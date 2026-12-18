/* Lógica pura de existencias (RF-17): sin DOM ni Firebase.
 * stock: entero >= 0 en products_private · sold: piezas vendidas en products_private.
 * La disponibilidad pública se deriva de stock/sold; el producto público nunca
 * recibe stock ni sold.
 */

// Acepta 3, "3" y " 3 "; rechaza decimales, negativos, texto, vacío y no enteros.
export function normalizeStock(value) {
  if (typeof value === "number") {
    return Number.isInteger(value) && value >= 0 ? value : null;
  }
  if (typeof value === "string") {
    const text = value.trim();
    if (!/^\d+$/.test(text)) return null;
    const n = Number(text);
    return Number.isSafeInteger(n) ? n : null;
  }
  return null;
}

// RF-27: tipo de cumplimiento del producto (público). "stock" por defecto.
export const FULFILLMENTS = ["stock", "preorder"];

export function fulfillmentOf(product) {
  return product?.fulfillment === "preorder" ? "preorder" : "stock";
}

// Disponibilidad derivada: preorder → pedido; si no, stock > 0 → disponible; 0/sold > 0 → vendido; 0/0 → agotado.
export function availabilityFor(stock, sold, fulfillment = "stock") {
  if (fulfillment === "preorder") return "pedido";
  const s = normalizeStock(stock) ?? 0;
  const v = normalizeStock(sold) ?? 0;
  if (s > 0) return "disponible";
  return v > 0 ? "vendido" : "agotado";
}

// Equivalencia para productos antiguos sin stock/sold.
export function legacyStock(availability) {
  if (availability === "disponible") return { stock: 1, sold: 0 };
  if (availability === "vendido") return { stock: 0, sold: 1 };
  return { stock: 0, sold: 0 };
}

// Prefiere las piezas privadas si ambas son válidas; si no, la regla antigua.
export function resolveStock(product, priv) {
  const stock = normalizeStock(priv?.stock);
  const sold = normalizeStock(priv?.sold);
  if (stock !== null && sold !== null) return { stock, sold };
  return legacyStock(product?.availability);
}

// Registrar venta: resta 1 a stock y suma 1 a sold (no con stock 0).
export function sellOne(entry) {
  const { stock, sold } = entry ?? {};
  const s = normalizeStock(stock);
  const v = normalizeStock(sold);
  if (s === null || v === null || s === 0) return null;
  return { stock: s - 1, sold: v + 1 };
}

// RF-27: venta bajo pedido: no mueve existencias (stock 0) y suma 1 a sold.
export function sellPreorder(entry) {
  const { sold } = entry ?? {};
  const v = normalizeStock(sold);
  if (v === null) return null;
  return { stock: 0, sold: v + 1 };
}

// RF-27: anular venta bajo pedido: stock sigue 0 y resta 1 a sold (no con sold 0).
export function undoPreorder(entry) {
  const { sold } = entry ?? {};
  const v = normalizeStock(sold);
  if (v === null || v === 0) return null;
  return { stock: 0, sold: v - 1 };
}

// Revertir venta: suma 1 a stock y resta 1 a sold (no con sold 0).
export function undoSale(entry) {
  const { stock, sold } = entry ?? {};
  const s = normalizeStock(stock);
  const v = normalizeStock(sold);
  if (s === null || v === null || v === 0) return null;
  return { stock: s + 1, sold: v - 1 };
}
