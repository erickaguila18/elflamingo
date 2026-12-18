/* Lógica pura: arma los datos de un producto desde los campos del formulario. */
import { parsePrice } from "./validation.js";
import { normalizeStock } from "./stock.js";

export function buildProduct(fields, catalogId) {
  // RF-27: bajo pedido si fields.preorder es true (o fulfillment preorder explícito).
  const preorder = fields.preorder === true || fields.fulfillment === "preorder";
  const isEmpty = (v) => v === undefined || v === null || String(v).trim() === "";
  const data = {
    name: (fields.name ?? "").trim(),
    description: (fields.description ?? "").trim(),
    price: preorder && isEmpty(fields.price) ? null : parsePrice(fields.price),
    fulfillment: preorder ? "preorder" : "stock",
  };
  const catalog = (catalogId ?? fields.catalogId ?? "").toString().trim();
  if (catalog) data.catalogId = catalog;
  const cost = preorder && isEmpty(fields.cost) ? null : parsePrice(fields.cost);
  // RF-27: bajo pedido sin existencias (0). RF-17: entero ≥ 0; vacío al crear equivale a 1.
  const rawStock = fields.stock;
  const stock = preorder
    ? 0
    : rawStock === undefined || rawStock === null || String(rawStock).trim() === ""
      ? 1
      : normalizeStock(rawStock);
  return { data, cost, stock };
}
