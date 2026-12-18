/* Lógica pura: resumen financiero del catálogo para el panel admin (RF-10 + RF-17 + RF-28).
 * products: [{ id, price, availability }] · priv: { id: { cost, stock, sold,
 * saleCount, saleRevenue, saleRevenueCosted, saleCost } }.
 * Cada producto resuelve sus piezas con resolveStock (products_private o legacyStock).
 * Disponibilidad derivada: stock > 0 → "disponible"; 0 con sold > 0 → "vendido";
 * 0 con sold 0 → "agotado". byAvailability cuenta productos por esa disponibilidad.
 * Solo los productos con precio y costo numéricos válidos entran en el dinero
 * de existencias y unidades antiguas; los demás suman en withoutCost. Los
 * cálculos son por unidades, usando los totales de ventas registradas como
 * importes reales (RF-28) y valorando solo las unidades antiguas
 * (max(0, sold − saleCount)) al precio de lista y al costo actual:
 *   inversión = Σ (costo × stock + saleCost + costo × antiguas)
 *   venta = Σ (precio × stock + saleRevenueCosted + precio × antiguas)
 *   realizada con ventas = Σ (saleRevenueCosted − saleCost)
 *   realizada estimada = Σ (precio − costo) × antiguas
 *   por realizar = Σ (precio − costo) × stock.
 * Sin totales de ventas, saleCount es 0 y todo es antiguo: como antes.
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
    realizedFromSales: 0,
    realizedEstimated: 0,
    estimatedUnits: 0,
    pendingProfit: 0,
    byAvailability: { disponible: emptyBucket(), agotado: emptyBucket(), vendido: emptyBucket() },
  };

  // RF-28: totales de ventas registradas; ausentes o inválidos cuentan como 0.
  const counter = (entry, field) => (isValidNumber(entry[field]) && entry[field] > 0 ? entry[field] : 0);

  for (const p of list) {
    const entry = privateEntry(privMap, p?.id);
    const saleCount = counter(entry, "saleCount");
    const saleRevenueCosted = counter(entry, "saleRevenueCosted");
    const saleCost = counter(entry, "saleCost");

    // RF-27 + RF-28: bajo pedido cuenta en onRequest, fuera de existencias y
    // de withoutCost; sus ventas registradas sí entran en los importes con
    // sus totales reales y cuentan como piezas vendidas.
    if (fulfillmentOf(p) === "preorder") {
      summary.onRequest++;
      const { sold } = resolveStock(p, entry);
      summary.soldUnits += sold > 0 ? Math.min(sold, saleCount) : saleCount;
      summary.investment += saleCost;
      summary.salesValue += saleRevenueCosted;
      summary.realizedFromSales += saleRevenueCosted - saleCost;
      continue;
    }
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
      // Sin precio/costo actuales no hay existencias ni antiguas que valorar,
      // pero las ventas ya registradas con costo sí son importes reales.
      summary.investment += saleCost;
      summary.salesValue += saleRevenueCosted;
      bucket.investment += saleCost;
      bucket.salesValue += saleRevenueCosted;
      summary.realizedFromSales += saleRevenueCosted - saleCost;
      continue;
    }
    summary.withCost++;

    // RF-28: lo vendido sin registro (antiguo) se valora como antes; lo
    // registrado entra con sus importes reales. Sin totales, todo es antiguo.
    const estimated = Math.max(0, sold - saleCount);
    const investment = cost * stock + saleCost + cost * estimated;
    const salesValue = price * stock + saleRevenueCosted + price * estimated;
    summary.investment += investment;
    summary.salesValue += salesValue;
    bucket.investment += investment;
    bucket.salesValue += salesValue;

    summary.realizedFromSales += saleRevenueCosted - saleCost;
    summary.realizedEstimated += (price - cost) * estimated;
    summary.estimatedUnits += estimated;
    summary.pendingProfit += (price - cost) * stock;
  }

  summary.stockUnits = round2(summary.stockUnits);
  summary.soldUnits = round2(summary.soldUnits);
  summary.investment = round2(summary.investment);
  summary.salesValue = round2(summary.salesValue);
  summary.profit = round2(summary.salesValue - summary.investment);
  summary.marginPct = summary.salesValue === 0 ? null : round(summary.profit / summary.salesValue * 100, 1);
  summary.realizedFromSales = round2(summary.realizedFromSales);
  summary.realizedEstimated = round2(summary.realizedEstimated);
  summary.estimatedUnits = round2(summary.estimatedUnits);
  summary.realizedProfit = round2(summary.realizedFromSales + summary.realizedEstimated);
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
