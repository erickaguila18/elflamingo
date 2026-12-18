/* Lógica pura: resumen financiero del catálogo para el panel admin (RF-10 + RF-17).
 * products: [{ id, price, availability }] · priv: { id: { cost, stock, sold } }.
 * Cada producto resuelve sus piezas con resolveStock (products_private o legacyStock).
 * Disponibilidad derivada: stock > 0 → "disponible"; 0 con sold > 0 → "vendido";
 * 0 con sold 0 → "agotado". byAvailability cuenta productos por esa disponibilidad.
 * Solo los productos con precio y costo numéricos válidos entran en el dinero;
 * los demás suman en withoutCost. Los cálculos son por unidades:
 *   inversión = Σ costo × (stock + sold) · venta = Σ precio × (stock + sold)
 *   realizada = Σ (precio − costo) × sold · por realizar = Σ (precio − costo) × stock.
 * Se admite { id: cost } por compatibilidad con el antiguo listCosts().
 */

import { availabilityFor, resolveStock, fulfillmentOf } from "./stock.js";
import { catalogOf, normalizeIcon, DEFAULT_CATALOGS } from "./catalogs.js";

const isValidNumber = (n) => typeof n === "number" && Number.isFinite(n);

function round(n, decimals) {
  const factor = 10 ** decimals;
  const r = Math.round((n + Number.EPSILON) * factor) / factor;
  return r === 0 ? 0 : r; // normaliza -0
}

const round2 = (n) => round(n, 2);

const BUCKETS = ["disponible", "agotado", "vendido"];

const emptyBucket = () => ({ count: 0, investment: 0, salesValue: 0, profit: 0 });

// Acepta { cost, stock, sold } y, por compatibilidad, un costo suelto.
const privateEntry = (priv, id) => {
  const value = priv?.[id];
  return value !== null && typeof value === "object" ? value : { cost: value };
};

export function summarize(products, priv = {}) {
  const list = Array.isArray(products) ? products : [];
  const privMap = priv ?? {};

  const summary = {
    totalProducts: list.length,
    available: 0,
    soldOut: 0,
    sold: 0,
    onRequest: 0,
    stockUnits: 0,
    soldUnits: 0,
    withCost: 0,
    withoutCost: 0,
    investment: 0,
    salesValue: 0,
    profit: 0,
    marginPct: null,
    realizedProfit: 0,
    pendingProfit: 0,
    byAvailability: { disponible: emptyBucket(), agotado: emptyBucket(), vendido: emptyBucket() },
  };

  for (const p of list) {
    // RF-27: bajo pedido solo cuenta en onRequest; fuera de existencias, importes y withoutCost.
    if (fulfillmentOf(p) === "preorder") {
      summary.onRequest++;
      continue;
    }
    const entry = privateEntry(privMap, p?.id);
    const { stock, sold } = resolveStock(p, entry);
    const key = availabilityFor(stock, sold);
    const bucket = summary.byAvailability[key];

    if (key === "disponible") summary.available++;
    else if (key === "vendido") summary.sold++;
    else summary.soldOut++;
    bucket.count++;

    summary.stockUnits += stock;
    summary.soldUnits += sold;

    const price = p?.price;
    const cost = entry.cost;
    if (!isValidNumber(price) || !isValidNumber(cost)) {
      summary.withoutCost++;
      continue;
    }
    summary.withCost++;

    const units = stock + sold;
    summary.investment += cost * units;
    summary.salesValue += price * units;
    bucket.investment += cost * units;
    bucket.salesValue += price * units;

    const unitProfit = price - cost;
    summary.realizedProfit += unitProfit * sold;
    summary.pendingProfit += unitProfit * stock;
  }

  summary.stockUnits = round2(summary.stockUnits);
  summary.soldUnits = round2(summary.soldUnits);
  summary.investment = round2(summary.investment);
  summary.salesValue = round2(summary.salesValue);
  summary.profit = round2(summary.salesValue - summary.investment);
  summary.marginPct = summary.salesValue === 0 ? null : round(summary.profit / summary.salesValue * 100, 1);
  summary.realizedProfit = round2(summary.realizedProfit);
  summary.pendingProfit = round2(summary.pendingProfit);

  for (const key of BUCKETS) {
    const b = summary.byAvailability[key];
    b.investment = round2(b.investment);
    b.salesValue = round2(b.salesValue);
    b.profit = round2(b.salesValue - b.investment);
  }

  return summary;
}

/* RF-23: resumen agrupado por catálogo. Agrupa con catalogOf (sin catalogId →
 * "juguetes"), llama a summarize por grupo y devuelve
 * { rows: [{ catalog: {id, name, icon}, stats }], total }, donde total es
 * summarize de todos los productos. rows sigue el orden de `catalogs` y deja
 * los catalogId desconocidos al final («Otros»), usando ese id como nombre;
 * omite los grupos sin productos. */
export function summarizeByCatalog(products, priv = {}, catalogs = DEFAULT_CATALOGS) {
  const list = Array.isArray(products) ? products : [];
  const catalogList = Array.isArray(catalogs) ? catalogs : [];

  const byId = new Map();
  const knownOrder = [];
  for (const c of catalogList) {
    if (!c || typeof c.id !== "string" || c.id.trim() === "") continue;
    const id = c.id.trim();
    if (byId.has(id)) continue;
    const name = typeof c.name === "string" && c.name.trim() !== "" ? c.name.trim() : id;
    byId.set(id, { id, name, icon: normalizeIcon(c.icon), products: [] });
    knownOrder.push(id);
  }

  const unknownOrder = [];
  for (const p of list) {
    const id = catalogOf(p);
    if (!byId.has(id)) {
      byId.set(id, { id, name: id, icon: normalizeIcon(undefined), products: [] });
      unknownOrder.push(id);
    }
    byId.get(id).products.push(p);
  }

  const rows = [...knownOrder, ...unknownOrder]
    .map((id) => byId.get(id))
    .filter((group) => group.products.length > 0)
    .map((group) => ({
      catalog: { id: group.id, name: group.name, icon: group.icon },
      stats: summarize(group.products, priv),
    }));

  return { rows, total: summarize(list, priv) };
}

/* RF-23: participación de cada fila en la inversión total, a 1 decimal.
 * Si la inversión total es 0, el porcentaje de cada fila es 0. */
export function investmentShares(rows) {
  const list = Array.isArray(rows) ? rows : [];
  const num = (n) => (typeof n === "number" && Number.isFinite(n) ? n : 0);
  const total = list.reduce((acc, row) => acc + num(row?.stats?.investment), 0);
  return list.map((row) => ({
    id: row?.catalog?.id ?? "",
    name: row?.catalog?.name ?? "",
    percent: total === 0 ? 0 : round((num(row?.stats?.investment) / total) * 100, 1),
  }));
}
