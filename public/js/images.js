export const PHOTO_MAX_SIDE = 900;
export const PHOTO_FALLBACK_SIDE = 720;
export const PHOTO_QUALITIES = [0.72, 0.55, 0.4];
// Valores por defecto equivalentes a los de validation.js; el admin pasa los límites
// como parámetros para evitar una importación circular.
const DEFAULT_MAX_PHOTO_BYTES = 700000;
const DEFAULT_MAX_ORIGINAL_BYTES = 20000000;

export function scaleDimensions(w, h, max) {
  const r = Math.min(1, max / Math.max(w, h));
  return { width: Math.max(1, Math.round(w * r)), height: Math.max(1, Math.round(h * r)) };
}

export function dataUrlBytes(url) {
  const b64 = String(url).split(",")[1] ?? "";
  return Math.floor((b64.length * 3) / 4);
}

/* RF-22: intentos puros de compresión para poder probar la decisión sin canvas. */
export function compressionAttempts({
  maxSide = PHOTO_MAX_SIDE,
  fallbackSide = PHOTO_FALLBACK_SIDE,
  qualities = PHOTO_QUALITIES,
} = {}) {
  return [
    ...qualities.map((quality) => ({ maxSide, quality })),
    ...qualities.map((quality) => ({ maxSide: fallbackSide, quality })),
  ];
}

function photoError(code, message) {
  const err = new Error(message);
  err.code = code;
  return err;
}

function draw(src, w, h, max, quality) {
  const { width, height } = scaleDimensions(w, h, max);
  const c = document.createElement("canvas");
  c.width = width; c.height = height;
  c.getContext("2d").drawImage(src, 0, 0, width, height);
  return c.toDataURL("image/jpeg", quality);
}

export async function compressImage(file, options = {}) {
  const opts = typeof options === "number" ? { maxSide: options } : options;
  const {
    maxOriginalBytes = DEFAULT_MAX_ORIGINAL_BYTES,
    maxPhotoBytes = DEFAULT_MAX_PHOTO_BYTES,
    maxSide = PHOTO_MAX_SIDE,
    fallbackSide = PHOTO_FALLBACK_SIDE,
  } = opts;

  if (Number(file?.size) > maxOriginalBytes) {
    throw photoError(
      "ORIGINAL_TOO_LARGE",
      "La foto original pesa más de 20 MB. Elige una más ligera.",
    );
  }

  let bmp;
  try {
    if (typeof createImageBitmap !== "function") throw new Error("createImageBitmap no disponible");
    bmp = await createImageBitmap(file);
  } catch {
    throw photoError("UNSUPPORTED_FORMAT", "Formato de imagen no compatible");
  }

  try {
    for (const attempt of compressionAttempts({ maxSide, fallbackSide })) {
      const out = draw(bmp, bmp.width, bmp.height, attempt.maxSide, attempt.quality);
      if (dataUrlBytes(out) <= maxPhotoBytes) return out;
    }
    throw photoError(
      "PHOTO_TOO_HEAVY",
      "La foto no se pudo comprimir por debajo de 700 KB. Prueba con otra.",
    );
  } finally {
    if (typeof bmp?.close === "function") bmp.close();
  }
}

export function resizeDataUrl(url, max = 360, quality = 0.7) {
  return new Promise((ok, fail) => {
    const img = new Image();
    img.onload = () => ok(draw(img, img.width, img.height, max, quality));
    img.onerror = fail;
    img.src = url;
  });
}
