/* Apartados (RF-29): lógica pura, sin DOM ni Firebase.
 * Un visitante crea reservations/{productId}_{phone} sin iniciar sesión;
 * las reglas de Firestore solo le permiten crear (ver ADR 0014). */
import { catalogOf } from "./catalogs.js";
import { describeError } from "./errors.js";

export const RESERVATION_STATUSES = ["nuevo", "contactado", "cerrado"];

const STATUS_LABELS = { nuevo: "Nuevo", contactado: "Contactado", cerrado: "Cerrado" };

export function statusLabel(status) {
  return STATUS_LABELS[status] || "";
}

/* Normaliza un teléfono de apartado:
 * - quita espacios, "+", guiones, puntos y paréntesis;
 * - si quedan caracteres no numéricos devuelve "";
 * - quita ceros a la izquierda;
 * - acepta de 10 a 15 dígitos; si no, "". */
export function normalizePhone(input) {
  const cleaned = String(input ?? "").replace(/[\s+\-.()]/g, "");
  if (!/^\d+$/.test(cleaned)) return "";
  const digits = cleaned.replace(/^0+/, "");
  if (digits.length < 10 || digits.length > 15) return "";
  return digits;
}

/* Id determinista del apartado: productId + "_" + teléfono normalizado. */
export function reservationId(productId, phone) {
  return `${String(productId ?? "")}_${normalizePhone(phone)}`;
}

/* Solo se puede apartar un producto disponible o bajo pedido. */
export function canReserve(product) {
  return product?.availability === "disponible" || product?.availability === "pedido";
}

const PHONE_ERROR = "Escribe un teléfono válido de 10 dígitos o más.";
const NAME_ERROR = "El nombre admite hasta 60 caracteres.";

/* Valida la entrada del formulario de apartado. Devuelve los valores
 * normalizados (phone solo dígitos, name recortado) junto a los errores. */
export function validateReservationInput({ phone, name } = {}) {
  const errors = {};
  const cleanPhone = normalizePhone(phone);
  if (!cleanPhone) errors.phone = PHONE_ERROR;
  const cleanName = String(name ?? "").trim();
  if (cleanName.length > 60) errors.name = NAME_ERROR;
  return { valid: Object.keys(errors).length === 0, errors, phone: cleanPhone, name: cleanName };
}

/* Campos del apartado según la spec, sin createdAt (lo agrega store.js con
 * serverTimestamp). catalogId con catalogOf; productName recortado a 120;
 * name solo si no está vacío. */
export function buildReservation({ product, phone, name } = {}) {
  const cleanName = String(name ?? "").trim();
  const data = {
    productId: product?.id ?? null,
    productName: String(product?.name ?? "").trim().slice(0, 120),
    catalogId: catalogOf(product),
    phone: normalizePhone(phone),
    ...(cleanName ? { name: cleanName } : {}),
    status: "nuevo",
    consent: true,
  };
  return data;
}

function reservationDate(value) {
  if (value == null) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value.toDate === "function") {
    const d = value.toDate();
    return d instanceof Date && !Number.isNaN(d.getTime()) ? d : null;
  }
  if (Number.isFinite(value.seconds)) return new Date(value.seconds * 1000 + Math.floor((value.nanoseconds ?? 0) / 1e6));
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

const timeOf = (r) => {
  const d = reservationDate(r?.createdAt);
  return d ? d.getTime() : null;
};

/* Agrupa los apartados por producto: [{ productId, productName, items }].
 * Los grupos se ordenan por su apartado más reciente y dentro de cada grupo
 * los items van de más reciente a más antiguo. Las entradas sin productId
 * se ignoran. */
export function groupByProduct(reservations) {
  if (!Array.isArray(reservations)) return [];
  const groups = new Map();
  for (const r of reservations) {
    if (!r || !r.productId) continue;
    if (!groups.has(r.productId)) groups.set(r.productId, []);
    groups.get(r.productId).push(r);
  }
  const desc = (a, b) => {
    const ta = timeOf(a);
    const tb = timeOf(b);
    if (ta == null && tb == null) return 0;
    if (ta == null) return 1;
    if (tb == null) return -1;
    return tb - ta;
  };
  return [...groups.entries()]
    .map(([productId, items]) => {
      const sorted = [...items].sort(desc);
      return {
        productId,
        productName: sorted[0].productName ?? "",
        items: sorted,
        latest: timeOf(sorted[0]),
      };
    })
    .sort((a, b) => {
      if (a.latest == null && b.latest == null) return 0;
      if (a.latest == null) return 1;
      if (b.latest == null) return -1;
      return b.latest - a.latest;
    })
    .map(({ latest, ...g }) => g);
}

/* Cuántos apartados siguen en estado "nuevo". */
export function countNew(reservations) {
  if (!Array.isArray(reservations)) return 0;
  return reservations.filter((r) => r?.status === "nuevo").length;
}

/* Enlace de WhatsApp al teléfono del apartado: si el número tiene 10 dígitos
 * se antepone defaultCountryCode; si ya trae código de país no se duplica.
 * "" si el teléfono no es válido (10 a 15 dígitos tras normalizar). */
export function waLinkForPhone(phone, defaultCountryCode, text) {
  const digits = normalizePhone(phone);
  if (!digits) return "";
  let full = digits;
  if (digits.length === 10) {
    const cc = String(defaultCountryCode ?? "").replace(/\D/g, "").replace(/^0+/, "");
    if (cc) full = `${cc}${digits}`;
  }
  const msg = text == null ? "" : String(text);
  return msg ? `https://wa.me/${full}?text=${encodeURIComponent(msg)}` : `https://wa.me/${full}`;
}

const RESERVATIONS_KEY = "elflamingo.reservations";

/* Límite blando por sesión: guarda las marcas de tiempo de los apartados en
 * storage (clave elflamingo.reservations) y solo permite hasta `max` dentro
 * de la ventana `windowMs`. Si storage falla (lanza o no existe) permite:
 * es una ayuda contra envíos duplicados, no una barrera de seguridad. */
export function allowReservation(storage, nowMs, max = 5, windowMs = 3600000) {
  try {
    const now = nowMs instanceof Date ? nowMs.getTime() : Number(nowMs);
    const t = Number.isFinite(now) ? now : Date.now();
    const limitCount = Number.isFinite(max) && max > 0 ? Math.floor(max) : 5;
    const window = Number.isFinite(windowMs) && windowMs > 0 ? windowMs : 3600000;
    let stamps = [];
    try {
      const raw = storage.getItem(RESERVATIONS_KEY);
      const parsed = raw == null ? [] : JSON.parse(raw);
      if (Array.isArray(parsed)) stamps = parsed.filter((v) => Number.isFinite(v));
    } catch {
      stamps = [];
    }
    const fresh = stamps.filter((v) => t - v < window);
    if (fresh.length >= limitCount) {
      try { storage.setItem(RESERVATIONS_KEY, JSON.stringify(fresh)); } catch { /* permite */ }
      return false;
    }
    try { storage.setItem(RESERVATIONS_KEY, JSON.stringify([...fresh, t])); } catch { /* permite */ }
    return true;
  } catch {
    return true;
  }
}

/* Mensaje para el visitante cuando crear el apartado falla: un
 * permission-denied casi siempre es un apartado duplicado (mismo teléfono y
 * producto), que las reglas rechazan porque el público no puede actualizar. */
export function reservationErrorMessage(error) {
  if (error?.code === "permission-denied") {
    return "No pudimos registrar tu apartado. Si ya apartaste este producto con ese número, te contactaremos pronto.";
  }
  return describeError(error);
}
