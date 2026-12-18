import { normalizeStock } from "./stock.js";
import { dataUrlBytes } from "./images.js";

export const MIN_PHOTOS = 1;
export const MAX_PHOTOS = 4;
// RF-22: límites de peso para fotos comprimidas y originales.
export const MAX_PHOTO_BYTES = 700000;
export const MAX_ORIGINAL_BYTES = 20000000;
// RF-17: la disponibilidad pública se deriva de stock/sold; el admin ya no la elige.
// RF-27: "pedido" es la disponibilidad derivada de los productos bajo pedido.
export const AVAILABILITY = ["disponible", "agotado", "vendido", "pedido"];

// Vacío a efectos de RF-27: ausente, null, texto en blanco o NaN (parsePrice de vacío).
const isEmptyValue = (v) =>
  v === undefined || v === null || (typeof v === "string" && v.trim() === "") || (typeof v === "number" && Number.isNaN(v));

export function validatePhotos(photos) {
  const list = Array.isArray(photos) ? photos : [];
  for (let i = 0; i < list.length; i++) {
    if (dataUrlBytes(list[i]) > MAX_PHOTO_BYTES) {
      return {
        valid: false,
        error: `La foto ${i + 1} pesa demasiado: supera el máximo de 700 KB.`,
      };
    }
  }
  return { valid: true, error: "" };
}

export function parsePrice(v) {
  const n = Number(String(v ?? "").replace(/[$,\s]/g, ""));
  return Number.isFinite(n) && String(v ?? "").trim() !== "" ? n : NaN;
}

export function margin(price, cost) {
  if (!(price > 0) || !Number.isFinite(cost)) return null;
  return Math.round(((price - cost) / price) * 1000) / 10;
}

export function validateProduct(p, photoCount) {
  const errors = {};
  const name = (p.name ?? "").trim();
  if (name.length < 2 || name.length > 80) errors.name = "El nombre debe tener entre 2 y 80 caracteres.";
  if ((p.description ?? "").length > 2000) errors.description = "La descripción admite hasta 2000 caracteres.";
  // RF-27: bajo pedido no exige precio, costo ni existencias; si vienen con valor deben ser válidos.
  const preorder = p.fulfillment === "preorder";
  if (!preorder || !isEmptyValue(p.price)) {
    if (!(p.price > 0) || p.price > 10_000_000) errors.price = "Escribe un precio al público mayor a 0.";
  }
  if (!preorder || !isEmptyValue(p.cost)) {
    if (!(p.cost >= 0) || !Number.isFinite(p.cost)) errors.cost = "Escribe el precio de inversión (0 o más).";
  }
  if (!preorder || !isEmptyValue(p.stock)) {
    if (normalizeStock(p.stock) === null) errors.stock = "Las existencias deben ser un número entero de 0 o más.";
  }
  if (p.catalogId !== undefined && p.catalogId !== null && (typeof p.catalogId !== "string" || !/^[a-z0-9-]{1,40}$/.test(p.catalogId))) {
    errors.catalogId = "Elige un catálogo.";
  }
  if (photoCount < MIN_PHOTOS) errors.photos = "Agrega al menos 1 fotografía.";
  if (photoCount > MAX_PHOTOS) errors.photos = "El máximo es 4 fotografías.";
  return { valid: Object.keys(errors).length === 0, errors };
}
