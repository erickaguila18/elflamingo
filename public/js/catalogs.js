/* Catálogos (RF-13): lógica pura, sin DOM ni Firebase.
 * Una sola colección `products` y cada producto apunta a su catálogo con
 * `catalogId`. Los catálogos de fábrica existen siempre; los de Firestore
 * (colección `catalogs`) los sobrescriben por id y agregan los nuevos. */

export const DEFAULT_CATALOGS = [
  { id: "juguetes", name: "Juguetes", icon: "fi-rr-box", order: 1 },
  { id: "perfumes", name: "Perfumes", icon: "fi-rr-box", order: 2 },
  { id: "herramientas", name: "Herramientas", icon: "fi-rr-box", order: 3 },
];

export const DEFAULT_CATALOG_ID = "juguetes";

const DEFAULT_ICON = "fi-rr-box";
const ICON_RE = /^fi-(rr|br|sr|rs|bs|ss|tr|ts|brands)-[a-z0-9-]+$/;
const CATALOG_ID_RE = /^[a-z0-9-]{1,40}$/;

/* Un catálogo remoto es válido solo si trae id y nombre como textos no vacíos. */
function isValidRemote(c) {
  return Boolean(
    c &&
      typeof c === "object" &&
      typeof c.id === "string" &&
      c.id.trim() !== "" &&
      typeof c.name === "string" &&
      c.name.trim() !== ""
  );
}

/* Devuelve los catálogos efectivos: fábrica + remotos (con el mismo id
 * sobrescriben), ordenados por `order` y luego por `name`. Ignora entradas
 * inválidas. No muta DEFAULT_CATALOGS. */
export function resolveCatalogs(remote = []) {
  const byId = new Map(DEFAULT_CATALOGS.map((c) => [c.id, { ...c }]));

  if (Array.isArray(remote)) {
    for (const entry of remote) {
      if (!isValidRemote(entry)) continue;
      const id = entry.id.trim();
      const previous = byId.get(id);
      const order = Number.isFinite(entry.order)
        ? entry.order
        : previous?.order ?? Number.MAX_SAFE_INTEGER;
      byId.set(id, {
        id,
        name: entry.name.trim(),
        icon: normalizeIcon(entry.icon),
        order,
      });
    }
  }

  return [...byId.values()].sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, "es"));
}

/* Catálogo de un producto: su catalogId si es un texto no vacío; si no,
 * el catálogo predeterminado (juguetes). */
export function catalogOf(product) {
  const id = product?.catalogId;
  return typeof id === "string" && id.trim() !== "" ? id.trim() : DEFAULT_CATALOG_ID;
}

/* Id legible: minúsculas, sin acentos, cualquier cosa no alfanumérica a "-",
 * sin guiones repetidos ni en los extremos, máximo 40 caracteres. */
export function slugify(name) {
  const slug = String(name ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug.slice(0, 40).replace(/-+$/g, "");
}

/* Agrega -2, -3… hasta que el id no exista en existingIds. */
export function uniqueSlug(slug, existingIds = []) {
  const base = String(slug ?? "");
  if (!base) return "";
  const ids = new Set(Array.isArray(existingIds) ? existingIds : existingIds instanceof Set ? [...existingIds] : []);
  if (!ids.has(base)) return base;
  let n = 2;
  let candidate = `${base}-${n}`;
  while (ids.has(candidate)) candidate = `${base}-${++n}`;
  return candidate;
}

/* Acepta solo iconos del set de Flaticon (fi-rr-box, fi-br-star, …);
 * cualquier otro valor cae al icono predeterminado. */
export function normalizeIcon(value) {
  return typeof value === "string" && ICON_RE.test(value) ? value : DEFAULT_ICON;
}

/* El nombre de un catálogo debe tener entre 2 y 40 caracteres. */
export function validateCatalog(catalog = {}) {
  const errors = {};
  const name = catalog?.name;
  const clean = typeof name === "string" ? name.trim() : "";
  if (clean.length < 2 || clean.length > 40) {
    errors.name = "El nombre debe tener entre 2 y 40 caracteres.";
  }
  return { valid: Object.keys(errors).length === 0, errors };
}

export { CATALOG_ID_RE };
