// Lógica pura del registro de ventas y el corte de caja (RF-25): sin DOM ni Firebase.
// Cada venta queda congelada en su documento de `sales` (ver ADR 0011).
import { parsePrice } from "./validation.js";
import { catalogOf } from "./catalogs.js";

const PRICE_ERROR = "Escribe un precio de venta mayor a 0.";
const COST_ERROR = "Escribe el costo real de este pedido (0 o más).";
const round2 = (n) => Math.round(n * 100) / 100;
const round1 = (n) => Math.round(n * 10) / 10;
const money = (v) => (Number.isFinite(v) ? round2(v) : null);

// Precio real cobrado: válido si parsea, es > 0 y no pasa de 10000000.
export function validateSalePrice(value) {
  const n = parsePrice(value);
  const valid = n > 0 && n <= 10000000;
  return { valid, value: n, error: valid ? "" : PRICE_ERROR };
}

// RF-27: costo real de un pedido: válido si es un número de 0 o más.
export function validateSaleCost(value) {
  const n = parsePrice(value);
  const valid = Number.isFinite(n) && n >= 0;
  return { valid, value: n, error: valid ? "" : COST_ERROR };
}

// Datos de la venta sin soldAt (lo agrega store.js con serverTimestamp).
// unitCost/profit quedan null si el costo privado no es un número finito.
// RF-27: en preorder se usa el unitCost dado (costo real) y se guarda fulfillment ("stock" por defecto).
export function buildSale({ id, product, priv, salePrice, note, fulfillment, unitCost: givenCost } = {}) {
  const effectiveFulfillment = fulfillment !== undefined
    ? (fulfillment === "preorder" ? "preorder" : "stock")
    : (product?.fulfillment === "preorder" ? "preorder" : "stock");
  const noPrice = product?.price === null || product?.price === undefined || product?.price === "";
  const listPrice = noPrice ? null : money(Number(product?.price));
  const parsed = salePrice === undefined || salePrice === null || salePrice === "" ? NaN : parsePrice(salePrice);
  const finalSalePrice = money(Number.isFinite(parsed) ? parsed : (noPrice ? NaN : Number(product?.price)));
  let rawCost;
  if (effectiveFulfillment === "preorder") {
    rawCost = givenCost !== undefined ? givenCost : (typeof priv === "number" ? priv : priv?.cost);
    if (typeof rawCost === "string" || typeof rawCost === "number") rawCost = parsePrice(rawCost);
  } else {
    rawCost = typeof priv === "number" ? priv : priv?.cost;
  }
  const unitCost = Number.isFinite(rawCost) ? money(rawCost) : null;
  return {
    productId: id ?? product?.id ?? null,
    productName: product?.name ?? "",
    catalogId: catalogOf(product),
    fulfillment: effectiveFulfillment,
    listPrice,
    salePrice: finalSalePrice,
    unitCost,
    profit: unitCost === null || finalSalePrice === null ? null : round2(finalSalePrice - unitCost),
    note: String(note ?? "").trim().slice(0, 140),
    voided: false,
  };
}

// Corte de caja: ignora las anuladas. Las ventas sin costo cuentan en count y
// revenue (y en withoutCost) pero no en cost ni profit. El margen es sobre los
// ingresos de las ventas con costo.
export function summarizeSales(sales, catalogs = []) {
  const list = (Array.isArray(sales) ? sales : []).filter((s) => s && s.voided !== true);
  const names = new Map((Array.isArray(catalogs) ? catalogs : []).filter((c) => c?.id).map((c) => [c.id, c.name ?? c.id]));
  let revenue = 0;
  let cost = 0;
  let profit = 0;
  let revenueWithCost = 0;
  let withoutCost = 0;
  const groups = new Map();
  for (const s of list) {
    const salePrice = Number.isFinite(s.salePrice) ? s.salePrice : 0;
    const hasCost = Number.isFinite(s.unitCost);
    const saleProfit = hasCost ? (Number.isFinite(s.profit) ? s.profit : salePrice - s.unitCost) : 0;
    revenue += salePrice;
    if (hasCost) {
      cost += s.unitCost;
      profit += saleProfit;
      revenueWithCost += salePrice;
    } else {
      withoutCost++;
    }
    const cid = catalogOf(s);
    if (!groups.has(cid)) groups.set(cid, { id: cid, name: names.get(cid) ?? cid, count: 0, revenue: 0, cost: 0, profit: 0 });
    const g = groups.get(cid);
    g.count++;
    g.revenue += salePrice;
    if (hasCost) {
      g.cost += s.unitCost;
      g.profit += saleProfit;
    }
  }
  const knownOrder = (Array.isArray(catalogs) ? catalogs : []).map((c) => c?.id).filter((id) => groups.has(id));
  const unknown = [...groups.keys()].filter((id) => !knownOrder.includes(id));
  const byCatalog = [...knownOrder, ...unknown].map((id) => {
    const g = groups.get(id);
    return { id: g.id, name: g.name, count: g.count, revenue: round2(g.revenue), cost: round2(g.cost), profit: round2(g.profit) };
  });
  return {
    count: list.length,
    revenue: round2(revenue),
    cost: round2(cost),
    profit: round2(profit),
    marginPct: revenueWithCost > 0 ? round1((profit / revenueWithCost) * 100) : null,
    withoutCost,
    byCatalog,
  };
}

// RF-28: incrementos de los totales por producto de una venta. sign 1 suma,
// -1 resta (anulación). Sin unitCost numérico la venta solo aporta a
// saleCount y saleRevenue; las otras dos quedan en 0.
export function saleDelta(sale, sign = 1) {
  const s = sign === -1 ? -1 : 1;
  const revenue = Number.isFinite(sale?.salePrice) ? sale.salePrice : 0;
  const hasCost = Number.isFinite(sale?.unitCost);
  return {
    saleCount: s,
    saleRevenue: round2(s * revenue),
    saleRevenueCosted: hasCost ? round2(s * revenue) : 0,
    saleCost: hasCost ? round2(s * sale.unitCost) : 0,
  };
}

// RF-28: aplica un delta a unos contadores: redondea a 2 decimales y
// ningún total queda por debajo de 0. Valores no numéricos cuentan como 0.
export function applyDelta(counters, delta) {
  const num = (v) => (Number.isFinite(v) ? v : 0);
  const add = (field) => Math.max(0, round2(num(counters?.[field]) + num(delta?.[field])));
  return {
    saleCount: add("saleCount"),
    saleRevenue: add("saleRevenue"),
    saleRevenueCosted: add("saleRevenueCosted"),
    saleCost: add("saleCost"),
  };
}

// RF-28: agrupa las ventas no anuladas por productId y devuelve
// { [productId]: contadores }. Las ventas sin productId se ignoran.
export function countersFromSales(sales) {
  const out = {};
  for (const sale of Array.isArray(sales) ? sales : []) {
    if (!sale || sale.voided === true || !sale.productId) continue;
    out[sale.productId] = applyDelta(out[sale.productId], saleDelta(sale, 1));
  }
  return out;
}

const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const nextDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);

function parseDay(text) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(typeof text === "string" ? text : "");
  if (!m) return null;
  const [, y, mo, d] = m;
  const date = new Date(Number(y), Number(mo) - 1, Number(d));
  // Rechaza fechas que el constructor "corrige" (p. ej. 2026-02-31).
  if (date.getFullYear() !== Number(y) || date.getMonth() !== Number(mo) - 1 || date.getDate() !== Number(d)) return null;
  return date;
}

// Rangos de preset como [start, end) con límites de día locales; end exclusivo.
export function rangeFor(preset, now, custom) {
  const ref = now instanceof Date ? now : new Date(now);
  if (Number.isNaN(ref.getTime())) return null;
  const today = startOfDay(ref);
  switch (preset) {
    case "today":
      return { start: today, end: nextDay(today) };
    case "yesterday": {
      const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
      return { start, end: today };
    }
    case "last7": {
      return { start: new Date(today.getFullYear(), today.getMonth(), today.getDate() - 6), end: nextDay(today) };
    }
    case "month":
      return { start: new Date(today.getFullYear(), today.getMonth(), 1), end: nextDay(today) };
    case "custom": {
      const start = parseDay(custom?.from);
      const endDay = parseDay(custom?.to);
      if (!start || !endDay || start > endDay) return null;
      return { start, end: nextDay(endDay) };
    }
    default:
      return null;
  }
}

const pad2 = (n) => String(n).padStart(2, "0");

function toDate(value) {
  if (value == null) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value.toDate === "function") {
    const d = value.toDate();
    return d instanceof Date && !Number.isNaN(d.getTime()) ? d : null;
  }
  if (Number.isFinite(value.seconds)) return new Date(value.seconds * 1000);
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

function csvCell(text) {
  let s = String(text ?? "");
  // Anti-fórmulas de Excel: antepone un apóstrofe si empieza con = + - @.
  if (/^[=+\-@]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

// Exportación CSV en español; las anuladas se incluyen marcadas "Sí".
export function salesToCsv(sales, catalogs = []) {
  const names = new Map((Array.isArray(catalogs) ? catalogs : []).filter((c) => c?.id).map((c) => [c.id, c.name ?? c.id]));
  const header = ["Fecha", "Hora", "Producto", "Catálogo", "Tipo", "Precio de lista", "Precio de venta", "Costo", "Ganancia", "Nota", "Anulada"];
  const rows = (Array.isArray(sales) ? sales : []).map((s) => {
    const d = toDate(s?.soldAt);
    const cid = catalogOf(s);
    const num = (v) => (Number.isFinite(v) ? String(v) : "");
    return [
      d ? `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}` : "",
      d ? `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}` : "",
      s?.productName ?? "",
      names.get(cid) ?? cid,
      s?.fulfillment === "preorder" ? "Pedido" : "Existencia",
      num(s?.listPrice),
      num(s?.salePrice),
      num(s?.unitCost),
      num(s?.profit),
      s?.note ?? "",
      s?.voided === true ? "Sí" : "No",
    ];
  });
  return [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
}
