/* Lógica pura de alertas modales (RF-24), sin DOM ni Firebase. */

export const ALERT_TYPES = ["success", "info", "warning", "danger"];

const DEFAULT_TITLES = {
  success: "Listo",
  info: "Aviso",
  warning: "Revisa los datos",
  danger: "Algo salió mal",
};

const TYPE_ICONS = {
  success: "fi-rr-check", // verificar en flaticon.com/uicons
  info: "fi-rr-info", // verificar en flaticon.com/uicons
  warning: "fi-rr-triangle-warning", // verificar en flaticon.com/uicons
  danger: "fi-rr-cross-circle", // verificar en flaticon.com/uicons
};

export const FIELD_LABELS = {
  name: "Nombre",
  description: "Descripción",
  price: "Precio al público",
  cost: "Precio de inversión",
  stock: "Existencias",
  photos: "Fotografías",
  catalogId: "Catálogo",
};

/* Orden del formulario de Crear: Fotografías, Nombre, Catálogo, Precio
 * al público, Precio de inversión, Existencias y Descripción. */
const FIELD_ORDER = ["photos", "name", "catalogId", "price", "cost", "stock", "description"];

function cleanText(value) {
  return typeof value === "string" ? value.trim() : "";
}

export function normalizeAlert(opts) {
  const o = opts && typeof opts === "object" ? opts : {};
  const type = ALERT_TYPES.includes(o.type) ? o.type : "info";
  const items = Array.isArray(o.items)
    ? o.items.filter((x) => typeof x === "string" && x.trim() !== "").map((x) => x.trim()).slice(0, 12)
    : [];
  return {
    type,
    title: cleanText(o.title) || DEFAULT_TITLES[type],
    message: cleanText(o.message),
    items,
    confirmText: cleanText(o.confirmText) || "Aceptar",
    cancelText: cleanText(o.cancelText) || null,
    icon: TYPE_ICONS[type],
  };
}

function hasError(errors, field) {
  return Boolean(errors && typeof errors === "object" && errors[field]);
}

export function describeProductErrors(errors) {
  if (!errors || typeof errors !== "object") return [];
  const out = [];
  for (const field of FIELD_ORDER) {
    if (hasError(errors, field)) out.push(`${FIELD_LABELS[field]}: ${errors[field]}`);
  }
  for (const field of Object.keys(errors)) {
    if (!FIELD_ORDER.includes(field) && hasError(errors, field)) out.push(`${field}: ${errors[field]}`);
  }
  return out;
}

export function firstInvalidFieldId(errors) {
  if (!errors || typeof errors !== "object") return null;
  for (const field of FIELD_ORDER) {
    if (hasError(errors, field)) return field === "photos" ? "files" : field;
  }
  for (const field of Object.keys(errors)) {
    if (hasError(errors, field)) return field;
  }
  return null;
}
