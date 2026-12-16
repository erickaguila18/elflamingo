/* Filtros del catálogo (RF-14): lógica pura, sin DOM ni Firebase. */
import { catalogOf } from "./catalogs.js";

export const DEFAULT_FILTERS = {
  q: "",
  catalogId: null,
  minPrice: null,
  maxPrice: null,
  sort: "recent",
  hideSold: false,
};

const MONEY_RE = /^\d{1,3}(?:,\d{3})*(?:\.\d+)?$|^\d+(?:\.\d+)?$/;
const DIACRITICS_RE = /[\u0300-\u036f]/g;

/* Texto normalizado para buscar: sin acentos y en minúsculas. */
function normalizeText(value) {
  return String(value ?? "").normalize("NFD").replace(DIACRITICS_RE, "").toLowerCase();
}

/* Convierte "$1,250.50" en 1250.5; vacío o inválido → null. */
export function parseFilterNumber(text) {
  if (text === null || text === undefined) return null;
  const clean = String(text).trim().replace(/^\$\s*/, "").replace(/\s+/g, "");
  if (!clean || !MONEY_RE.test(clean)) return null;
  const value = Number(clean.replace(/,/g, ""));
  return Number.isFinite(value) && value >= 0 ? value : null;
}

const hasNumber = (value) => typeof value === "number" && Number.isFinite(value);

function priceValue(product) {
  const raw = product?.price;
  if (raw === null || raw === undefined || raw === "") return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

function sortProducts(items, sort) {
  if (sort === "price-asc" || sort === "price-desc") {
    const direction = sort === "price-asc" ? 1 : -1;
    return items.sort((a, b) => {
      const pa = priceValue(a);
      const pb = priceValue(b);
      if (pa === null && pb === null) return 0;
      if (pa === null) return 1;
      if (pb === null) return -1;
      return (pa - pb) * direction;
    });
  }
  if (sort === "name") {
    return items.sort((a, b) => String(a?.name ?? "").localeCompare(String(b?.name ?? ""), "es"));
  }
  return items;
}

/* Aplica texto, catálogo, rango de precio, vendidos y orden. */
export function filterProducts(products, filters = DEFAULT_FILTERS) {
  const list = Array.isArray(products) ? products : [];
  const f = { ...DEFAULT_FILTERS, ...(filters ?? {}) };
  const text = normalizeText(f.q).trim();
  const catalogId = f.catalogId ?? ""; // null = sin elegir = Todos (RF-19)
  const hasMin = hasNumber(f.minPrice);
  const hasMax = hasNumber(f.maxPrice);

  const items = list.filter((product) => {
    if (text) {
      const haystack = normalizeText(`${product?.name ?? ""} ${product?.description ?? ""}`);
      if (!haystack.includes(text)) return false;
    }

    if (catalogId && catalogOf(product) !== catalogId) return false;

    if (hasMin || hasMax) {
      const price = priceValue(product);
      if (price === null) return false;
      if (hasMin && price < f.minPrice) return false;
      if (hasMax && price > f.maxPrice) return false;
    }

    if (f.hideSold && product?.availability === "vendido") return false;
    return true;
  });

  return sortProducts(items, f.sort);
}

/* Cuenta catálogo, precios, orden distinto de «recent» y ocultar vendidos.
 * El texto de búsqueda no cuenta; `catalogId: null` (sin elegir) tampoco. */
export function activeFilterCount(filters = DEFAULT_FILTERS) {
  const f = { ...DEFAULT_FILTERS, ...(filters ?? {}) };
  let count = 0;
  if (f.catalogId) count += 1;
  if (hasNumber(f.minPrice)) count += 1;
  if (hasNumber(f.maxPrice)) count += 1;
  if (f.sort && f.sort !== "recent") count += 1;
  if (f.hideSold) count += 1;
  return count;
}
