/* Productos más vistos (RF-32): lógica pura, sin DOM ni Firebase.
 * El contador vive en product_stats/{id} (ver ADR 0015); aquí se decide
 * qué cuenta como una vista nueva en la sesión y qué productos entran
 * en la lista de más vistos. */

export const TOP_COUNT = 3;
export const MIN_VIEWS = 3;
export const VIEW_DELAY_MS = 2000;
export const TOP_ADMIN_COUNT = 5;

export const VIEWED_KEY = "elflamingo.viewed";

/* Lee la lista JSON de productos ya contados en esta sesión.
 * Cualquier fallo (sin storage, JSON roto, no es lista) devuelve []. */
function readViewed(storage) {
  const raw = storage.getItem(VIEWED_KEY);
  if (raw == null) return [];
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed)) return [];
  return parsed.filter((id) => typeof id === "string");
}

/* ¿Debe contarse una vista de `productId` en esta sesión?
 * - false si hay admin con sesión (`isAdmin`): el panel no infla el contador.
 * - false si el producto ya se contó en esta sesión.
 * - true en caso contrario; si el storage falla también true (es una ayuda
 *   contra recargas, no una barrera: ante la duda se cuenta la vista). */
export function shouldCountView(storage, productId, isAdmin) {
  if (isAdmin) return false;
  if (!productId) return false;
  try {
    return !readViewed(storage).includes(productId);
  } catch {
    return true;
  }
}

/* Marca el producto como ya contado en esta sesión. Idempotente y tolerante
 * a fallos: si el storage no está disponible simplemente no recuerda nada. */
export function markViewed(storage, productId) {
  if (!productId) return;
  try {
    let viewed = [];
    try {
      viewed = readViewed(storage);
    } catch {
      viewed = [];
    }
    if (viewed.includes(productId)) return;
    storage.setItem(VIEWED_KEY, JSON.stringify([...viewed, productId]));
  } catch {
    /* tolera fallos de storage */
  }
}

/* Elige los más vistos.
 * - `stats`: [{ id, views }]; `products`: productos públicos con id, name y availability.
 * - Solo entran productos con availability "disponible" o "pedido" y views >= minViews.
 * - Orden: views descendente y, en empate, nombre (colación "es").
 * - Ignora estadísticas sin producto (y productos sin estadísticas) y no muta la entrada.
 * - Devuelve [{ product, views, rank }] con rank empezando en 1. */
export function pickTop(stats, products, { count = TOP_COUNT, minViews = MIN_VIEWS } = {}) {
  const size = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : TOP_COUNT;
  const min = Number.isFinite(minViews) ? minViews : MIN_VIEWS;
  if (!Array.isArray(stats) || !Array.isArray(products) || size === 0) return [];

  const byId = new Map();
  for (const p of products) {
    if (p && p.id != null && !byId.has(p.id)) byId.set(p.id, p);
  }

  const candidates = [];
  for (const s of stats) {
    if (!s || s.id == null) continue;
    const product = byId.get(s.id);
    if (!product) continue;
    if (product.availability !== "disponible" && product.availability !== "pedido") continue;
    const views = s.views;
    if (!Number.isFinite(views) || views < min) continue;
    candidates.push({ product, views });
  }

  candidates.sort((a, b) => {
    if (b.views !== a.views) return b.views - a.views;
    return String(a.product.name ?? "").localeCompare(String(b.product.name ?? ""), "es");
  });

  return candidates.slice(0, size).map((c, i) => ({ product: c.product, views: c.views, rank: i + 1 }));
}
