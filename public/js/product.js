/* Lógica pura: arma los datos de un producto desde los campos del formulario. */
import { parsePrice } from "./validation.js";

export function buildProduct(fields, catalogId) {
  const data = {
    name: (fields.name ?? "").trim(),
    description: (fields.description ?? "").trim(),
    price: parsePrice(fields.price),
    availability: fields.availability,
  };
  const catalog = (catalogId ?? fields.catalogId ?? "").toString().trim();
  if (catalog) data.catalogId = catalog;
  const cost = parsePrice(fields.cost);
  return { data, cost };
}
