/* Carga por tandas y catálogo inicial (RF-19): lógica pura, sin DOM ni Firebase. */

export const PAGE_SIZE = 12;

const isText = (value) => typeof value === "string" && value.trim() !== "";
const isNumber = (value) => typeof value === "number" && Number.isFinite(value);

/* Id del primer catálogo según el orden; "" si no hay ninguno válido. */
export function defaultCatalogId(catalogs) {
  const first = Array.isArray(catalogs) && catalogs.length ? catalogs[0] : null;
  const id = first?.id;
  return isText(id) ? id.trim() : "";
}

/* Catálogo efectivo: sin elegir (null/undefined) usa el primero; "" es Todos. */
export function effectiveCatalogId(filters, catalogs) {
  const value = filters?.catalogId;
  if (value === null || value === undefined) return defaultCatalogId(catalogs);
  return typeof value === "string" ? value : String(value);
}

/* Los filtros que no puede resolver Firestore obligan a cargar todo una vez
 * y filtrar en el navegador. El catálogo no cuenta: se resuelve con where. */
export function needsFullLoad(filters) {
  const f = filters ?? {};
  const text = typeof f.q === "string" ? f.q.trim() : "";
  return Boolean(
    text ||
      isNumber(f.minPrice) ||
      isNumber(f.maxPrice) ||
      (f.sort && f.sort !== "recent") ||
      f.hideSold
  );
}

/* Une una página nueva al estado sin repetir ids. No muta las entradas. */
export function mergePage(state, result) {
  const previous = Array.isArray(state?.items) ? state.items : [];
  const incoming = Array.isArray(result?.items) ? result.items : [];
  const seen = new Set();
  const items = [];

  const add = (item) => {
    const id = item?.id;
    if (id !== null && id !== undefined) {
      if (seen.has(id)) return;
      seen.add(id);
    }
    items.push(item);
  };

  previous.forEach(add);
  incoming.forEach(add);

  return {
    items,
    cursor: result?.cursor ?? null,
    done: Boolean(result?.done),
  };
}

/* Cuántos productos mostrar tras pulsar «Ver más» (sin pasarse del total). */
export function nextShown(shown, total, size = PAGE_SIZE) {
  const current = isNumber(shown) && shown > 0 ? Math.floor(shown) : 0;
  const max = isNumber(total) && total > 0 ? Math.floor(total) : 0;
  const step = isNumber(size) && size > 0 ? Math.floor(size) : PAGE_SIZE;
  return Math.min(max, current + step);
}

/* Productos antiguos sin un catalogId de texto válido. */
export function missingCatalog(products) {
  const list = Array.isArray(products) ? products : [];
  return list.filter((product) => !isText(product?.catalogId));
}
