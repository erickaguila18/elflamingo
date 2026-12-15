/* Lógica pura: arma los datos de un producto desde los campos del formulario. */
import { parsePrice } from "./validation.js";
import { normalizeStock } from "./stock.js";

export function buildProduct(fields, catalogId) {
  const data = {
    name: (fields.name ?? "").trim(),
    description: (fields.description ?? "").trim(),
    price: parsePrice(fields.price),
  };
  const catalog = (catalogId ?? fields.catalogId ?? "").toString().trim();
  if (catalog) data.catalogId = catalog;
  const cost = parsePrice(fields.cost);
  // RF-17: existencias enteras ≥ 0; vacío al crear equivale a 1.
  const rawStock = fields.stock;
  const stock = rawStock === undefined || rawStock === null || String(rawStock).trim() === ""
    ? 1
    : normalizeStock(rawStock);
  return { data, cost, stock };
}
