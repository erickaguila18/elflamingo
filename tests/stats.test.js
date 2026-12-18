import test from "node:test";
import assert from "node:assert/strict";
import { summarize, summarizeByCatalog, investmentShares } from "../public/js/stats.js";
import { resolveCatalogs } from "../public/js/catalogs.js";

const priv = (entries) => entries;

test("ejemplo de la spec: A disponible 100/60 (stock 1) + B agotado 200/150 (stock 0)", () => {
  const products = [
    { id: "a", price: 100, availability: "disponible" },
    { id: "b", price: 200, availability: "agotado" },
  ];
  const r = summarize(products, priv({ a: { cost: 60 }, b: { cost: 150 } }));
  assert.deepEqual(r, {
    totalProducts: 2,
    available: 1,
    soldOut: 1,
    sold: 0,
    onRequest: 0,
    stockUnits: 1,
    soldUnits: 0,
    withCost: 2,
    withoutCost: 0,
    investment: 60,
    salesValue: 100,
    profit: 40,
    marginPct: 40,
    realizedProfit: 0,
    realizedFromSales: 0,
    realizedEstimated: 0,
    estimatedUnits: 0,
    pendingProfit: 40,
    byAvailability: {
      disponible: { count: 1, investment: 60, salesValue: 100, profit: 40 },
      agotado: { count: 1, investment: 0, salesValue: 0, profit: 0 },
      vendido: { count: 0, investment: 0, salesValue: 0, profit: 0 },
    },
  });
});

test("ejemplo por unidades: A 100/60 stock 3 sold 2 + B 200/150 stock 0 sold 1", () => {
  const products = [
    { id: "a", price: 100, availability: "disponible" },
    { id: "b", price: 200, availability: "disponible" },
  ];
  const r = summarize(products, priv({
    a: { cost: 60, stock: 3, sold: 2 },
    b: { cost: 150, stock: 0, sold: 1 },
  }));

  assert.equal(r.totalProducts, 2);
  assert.equal(r.available, 1, "A sigue disponible (stock 3)");
  assert.equal(r.soldOut, 0);
  assert.equal(r.sold, 1, "B se deriva vendido (stock 0, sold 1)");
  assert.equal(r.stockUnits, 3);
  assert.equal(r.soldUnits, 3);
  assert.equal(r.withCost, 2);
  assert.equal(r.withoutCost, 0);

  // inversión 5×60 + 1×150 = 450 · venta 5×100 + 1×200 = 700
  assert.equal(r.investment, 450);
  assert.equal(r.salesValue, 700);
  assert.equal(r.profit, 250);
  assert.equal(r.marginPct, 35.7);

  // realizada 2×40 + 1×50 = 130 · por realizar 3×40 = 120 · estimada 250
  assert.equal(r.realizedProfit, 130);
  assert.equal(r.pendingProfit, 120);
  assert.equal(r.realizedProfit + r.pendingProfit, 250);

  assert.deepEqual(r.byAvailability, {
    disponible: { count: 1, investment: 300, salesValue: 500, profit: 200 },
    agotado: { count: 0, investment: 0, salesValue: 0, profit: 0 },
    vendido: { count: 1, investment: 150, salesValue: 200, profit: 50 },
  });
});

test("catálogo vacío: todos los totales son 0 y el margen no se muestra", () => {
  const r = summarize([], {});
  assert.deepEqual(r, {
    totalProducts: 0,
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
    byAvailability: {
      disponible: { count: 0, investment: 0, salesValue: 0, profit: 0 },
      agotado: { count: 0, investment: 0, salesValue: 0, profit: 0 },
      vendido: { count: 0, investment: 0, salesValue: 0, profit: 0 },
    },
  });
  assert.deepEqual(summarize([]), r);
});

test("producto antiguo sin stock: disponible → stock 1/sold 0; agotado → 0/0; vendido → 0/1", () => {
  const products = [
    { id: "a", price: 100, availability: "disponible" },
    { id: "b", price: 100, availability: "agotado" },
    { id: "c", price: 100, availability: "vendido" },
  ];
  const r = summarize(products, priv({ a: { cost: 60 }, b: { cost: 60 }, c: { cost: 60 } }));
  assert.equal(r.stockUnits, 1);
  assert.equal(r.soldUnits, 1);
  assert.equal(r.available, 1);
  assert.equal(r.soldOut, 1);
  assert.equal(r.sold, 1);
  // inversión: 60×1 + 60×0 + 60×1 = 120 · venta: 100×1 + 0 + 100×1 = 200
  assert.equal(r.investment, 120);
  assert.equal(r.salesValue, 200);
  assert.equal(r.profit, 80);
  assert.equal(r.realizedProfit, 40);
  assert.equal(r.pendingProfit, 40);
});

test("producto sin costo registrado: cuenta piezas pero no entra en los cálculos de dinero", () => {
  const products = [
    { id: "a", price: 100, availability: "disponible" },
    { id: "b", price: 200, availability: "agotado" },
  ];
  const r = summarize(products, priv({
    a: { cost: 60, stock: 2, sold: 0 },
    b: { stock: 5, sold: 4 }, // sin costo
  }));
  assert.equal(r.totalProducts, 2);
  assert.equal(r.stockUnits, 7);
  assert.equal(r.soldUnits, 4);
  assert.equal(r.withCost, 1);
  assert.equal(r.withoutCost, 1);
  assert.equal(r.investment, 120);
  assert.equal(r.salesValue, 200);
  assert.equal(r.profit, 80);
  assert.equal(r.marginPct, 40);
  // sigue contando en totalProducts y en su cubeta de disponibilidad derivada
  assert.equal(r.available, 2, "A y B tienen stock > 0");
  assert.deepEqual(r.byAvailability.disponible, { count: 2, investment: 120, salesValue: 200, profit: 80 });
});

test("costo inválido (NaN o texto): no entra en los cálculos de dinero, pero sí sus piezas", () => {
  const products = [
    { id: "a", price: 100, availability: "disponible" },
    { id: "b", price: 200, availability: "disponible" },
    { id: "c", price: 300, availability: "disponible" },
  ];
  const r = summarize(products, priv({
    a: { cost: 60, stock: 1, sold: 0 },
    b: { cost: NaN, stock: 2, sold: 1 },
    c: { cost: "abc", stock: 3, sold: 2 },
  }));
  assert.equal(r.totalProducts, 3);
  assert.equal(r.stockUnits, 6);
  assert.equal(r.soldUnits, 3);
  assert.equal(r.withCost, 1);
  assert.equal(r.withoutCost, 2);
  assert.equal(r.investment, 60);
  assert.equal(r.salesValue, 100);
  assert.equal(r.profit, 40);
});

test("sin costo numérico válido en todo el catálogo: totales de dinero 0 y margen null", () => {
  const products = [{ id: "a", price: 100, availability: "disponible" }];
  const r = summarize(products, priv({ a: { cost: NaN, stock: 2, sold: 1 } }));
  assert.equal(r.withoutCost, 1);
  assert.equal(r.stockUnits, 2);
  assert.equal(r.soldUnits, 1);
  assert.equal(r.investment, 0);
  assert.equal(r.salesValue, 0);
  assert.equal(r.profit, 0);
  assert.equal(r.marginPct, null);
});

test("precio numérico inválido: no entra en los cálculos de dinero", () => {
  const products = [
    { id: "a", price: NaN, availability: "disponible" },
    { id: "b", price: "100", availability: "disponible" },
  ];
  const r = summarize(products, priv({
    a: { cost: 60, stock: 1, sold: 0 },
    b: { cost: 60, stock: 1, sold: 0 },
  }));
  assert.equal(r.totalProducts, 2);
  assert.equal(r.withoutCost, 2);
  assert.equal(r.stockUnits, 2);
  assert.equal(r.investment, 0);
  assert.equal(r.salesValue, 0);
  assert.equal(r.profit, 0);
  assert.equal(r.marginPct, null);
});

test("desglose por disponibilidad derivada: count, investment, salesValue, profit", () => {
  const products = [
    { id: "a", price: 100, availability: "disponible" },
    { id: "b", price: 50, availability: "agotado" },
    { id: "c", price: 200, availability: "vendido" },
  ];
  const r = summarize(products, priv({
    a: { cost: 60, stock: 2, sold: 0 },
    b: { cost: 20, stock: 0, sold: 0 },
    c: { cost: 150, stock: 0, sold: 3 },
  }));
  assert.equal(r.available, 1);
  assert.equal(r.soldOut, 1);
  assert.equal(r.sold, 1);
  assert.deepEqual(r.byAvailability.disponible, { count: 1, investment: 120, salesValue: 200, profit: 80 });
  assert.deepEqual(r.byAvailability.agotado, { count: 1, investment: 0, salesValue: 0, profit: 0 });
  assert.deepEqual(r.byAvailability.vendido, { count: 1, investment: 450, salesValue: 600, profit: 150 });
  assert.equal(r.investment, 570);
  assert.equal(r.salesValue, 800);
  assert.equal(r.profit, 230);
});

test("la disponibilidad se deriva de stock/sold aunque availability sea otro valor", () => {
  const products = [
    { id: "a", price: 100, availability: "vendido" }, // stock 2 → disponible
    { id: "b", price: 100, availability: "disponible" }, // stock 0 sold 2 → vendido
    { id: "c", price: 100, availability: "otro" }, // stock 0 sold 0 → agotado
  ];
  const r = summarize(products, priv({
    a: { cost: 50, stock: 2, sold: 0 },
    b: { cost: 50, stock: 0, sold: 2 },
    c: { cost: 50, stock: 0, sold: 0 },
  }));
  assert.equal(r.available, 1);
  assert.equal(r.sold, 1);
  assert.equal(r.soldOut, 1);
  assert.equal(r.stockUnits, 2);
  assert.equal(r.soldUnits, 2);
});

test("redondeo: 0.1 + 0.2 no deja errores de coma flotante", () => {
  const products = [
    { id: "a", price: 0.1, availability: "disponible" },
    { id: "b", price: 0.2, availability: "disponible" },
  ];
  const r = summarize(products, priv({
    a: { cost: 0, stock: 1, sold: 0 },
    b: { cost: 0, stock: 1, sold: 0 },
  }));
  assert.equal(r.salesValue, 0.3);
  assert.equal(r.profit, 0.3);
  assert.equal(r.marginPct, 100);
});

test("redondeo: importes a 2 decimales y margen a 1 decimal", () => {
  // 100/3 con costo 0 → valor de venta 33.33
  const r = summarize([{ id: "a", price: 100 / 3, availability: "disponible" }], priv({
    a: { cost: 0, stock: 1, sold: 0 },
  }));
  assert.equal(r.salesValue, 33.33);
  assert.equal(r.investment, 0);
  assert.equal(r.profit, 33.33);

  // profit 1 / salesValue 3 → 33.333... → 33.3
  const m = summarize([{ id: "x", price: 3, availability: "disponible" }], priv({
    x: { cost: 2, stock: 1, sold: 0 },
  }));
  assert.equal(m.profit, 1);
  assert.equal(m.marginPct, 33.3);
});

test("las piezas salen de stock/sold; un campo quantity suelto no se usa", () => {
  const products = [{ id: "a", price: 100, availability: "disponible", quantity: 5 }];
  const r = summarize(products, priv({ a: { cost: 60, stock: 4, sold: 1 } }));
  assert.equal(r.totalProducts, 1);
  assert.equal(r.stockUnits, 4);
  assert.equal(r.soldUnits, 1);
  assert.equal(r.investment, 300);
  assert.equal(r.salesValue, 500);
  assert.equal(r.profit, 200);
});

/* ---------- vendidos ---------- */

test("ejemplo spec vendido: A disponible 100/60 + B vendido 200/150 (antiguos)", () => {
  const products = [
    { id: "a", price: 100, availability: "disponible" },
    { id: "b", price: 200, availability: "vendido" },
  ];
  const r = summarize(products, priv({ a: { cost: 60 }, b: { cost: 150 } }));
  assert.equal(r.totalProducts, 2);
  assert.equal(r.available, 1);
  assert.equal(r.soldOut, 0);
  assert.equal(r.sold, 1);
  assert.equal(r.withCost, 2);
  assert.equal(r.withoutCost, 0);
  assert.equal(r.investment, 210);
  assert.equal(r.salesValue, 300);
  assert.equal(r.profit, 90);
  assert.equal(r.marginPct, 30);
  assert.equal(r.realizedProfit, 50);
  assert.equal(r.pendingProfit, 40);
  assert.deepEqual(r.byAvailability.vendido, { count: 1, investment: 150, salesValue: 200, profit: 50 });
  assert.deepEqual(r.byAvailability.disponible, { count: 1, investment: 60, salesValue: 100, profit: 40 });
  assert.deepEqual(r.byAvailability.agotado, { count: 0, investment: 0, salesValue: 0, profit: 0 });
});

test("catálogo sin vendidos: sold 0, cubeta vendido vacía y realizedProfit 0", () => {
  const products = [
    { id: "a", price: 100, availability: "disponible" },
    { id: "b", price: 200, availability: "agotado" },
  ];
  const r = summarize(products, priv({ a: { cost: 60 }, b: { cost: 150 } }));
  assert.equal(r.sold, 0);
  assert.equal(r.realizedProfit, 0);
  assert.equal(r.pendingProfit, 40); // A (stock 1) es lo único por realizar; B agotado tiene stock 0
  assert.deepEqual(r.byAvailability.vendido, { count: 0, investment: 0, salesValue: 0, profit: 0 });
});

test("vendido sin costo válido: no entra en dinero; sigue contando como vendido y sus piezas", () => {
  const products = [
    { id: "a", price: 100, availability: "disponible" },
    { id: "b", price: 200, availability: "vendido" },
  ];
  for (const entry of [
    { stock: 0, sold: 3 },
    { cost: NaN, stock: 0, sold: 3 },
    { cost: "abc", stock: 0, sold: 3 },
  ]) {
    const r = summarize(products, priv({ a: { cost: 60 }, b: entry }));
    assert.equal(r.sold, 1, `vendido cuenta con priv ${JSON.stringify(entry)}`);
    assert.equal(r.soldUnits, 3);
    assert.equal(r.withoutCost, 1);
    assert.equal(r.withCost, 1);
    assert.equal(r.investment, 60);
    assert.equal(r.salesValue, 100);
    assert.equal(r.profit, 40);
    assert.equal(r.realizedProfit, 0);
    assert.equal(r.pendingProfit, 40);
    assert.deepEqual(r.byAvailability.vendido, { count: 1, investment: 0, salesValue: 0, profit: 0 });
  }
});

test("estados sin stock distinto de 'disponible' y 'vendido' van a 'agotado'", () => {
  const products = [
    { id: "a", price: 100, availability: "agotado" },
    { id: "b", price: 100, availability: "otro" },
    { id: "c", price: 100 }, // sin availability
  ];
  const r = summarize(products, priv({ a: { cost: 50 }, b: { cost: 50 }, c: { cost: 50 } }));
  assert.equal(r.available, 0);
  assert.equal(r.sold, 0);
  assert.equal(r.soldOut, 3);
  assert.equal(r.byAvailability.agotado.count, 3);
  assert.equal(r.byAvailability.vendido.count, 0);
  assert.equal(r.realizedProfit, 0);
  assert.equal(r.pendingProfit, 0);
});

/* ---------- resumen por catálogo (RF-23) ---------- */

const CATALOGS = resolveCatalogs([]); // juguetes, perfumes, herramientas
const prodA23 = { id: "a", price: 550, availability: "disponible", catalogId: "juguetes" };
const prodB23 = { id: "b", price: 5050, availability: "disponible", catalogId: "herramientas" };
const priv23 = {
  a: { cost: 500, stock: 2, sold: 0 },
  b: { cost: 5000, stock: 2, sold: 0 },
};

test("RF-23 ejemplo A y B: importes por catálogo, total y porcentajes 9,1 / 90,9", () => {
  const r = summarizeByCatalog([prodA23, prodB23], priv23, CATALOGS);
  // perfumes no tiene productos: se omite; rows sigue el orden de CATALOGS
  assert.deepEqual(r.rows.map((row) => row.catalog.id), ["juguetes", "herramientas"]);

  const juguetes = r.rows[0];
  assert.equal(juguetes.catalog.name, "Juguetes");
  assert.equal(juguetes.stats.investment, 1000); // 500 × 2
  assert.equal(juguetes.stats.profit, 100); // ganancia esperada: realizada 0 + por realizar 100
  assert.equal(juguetes.stats.realizedProfit + juguetes.stats.pendingProfit, 100);
  assert.equal(juguetes.stats.stockUnits, 2);
  assert.equal(juguetes.stats.soldUnits, 0);

  const herramientas = r.rows[1];
  assert.equal(herramientas.catalog.name, "Herramientas");
  assert.equal(herramientas.stats.investment, 10000); // 5000 × 2
  assert.equal(herramientas.stats.profit, 100);
  assert.equal(herramientas.stats.realizedProfit + herramientas.stats.pendingProfit, 100);

  assert.equal(r.total.investment, 11000);
  assert.equal(r.total.profit, 200);
  assert.equal(r.total.marginPct, 1.8);

  assert.deepEqual(investmentShares(r.rows), [
    { id: "juguetes", name: "Juguetes", percent: 9.1 },
    { id: "herramientas", name: "Herramientas", percent: 90.9 },
  ]);
});

test("RF-23 la suma de las inversiones por catálogo coincide con la inversión total", () => {
  const r = summarizeByCatalog([prodA23, prodB23], priv23, CATALOGS);
  const sum = r.rows.reduce((acc, row) => acc + row.stats.investment, 0);
  assert.equal(sum, r.total.investment);
  assert.equal(sum, 11000);
});

test("RF-23 un producto sin catalogId cuenta en juguetes", () => {
  const viejo = { id: "v", price: 100, availability: "disponible" }; // sin catalogId
  const r = summarizeByCatalog([viejo], { v: { cost: 60, stock: 1, sold: 0 } }, CATALOGS);
  assert.deepEqual(r.rows.map((row) => row.catalog.id), ["juguetes"]);
  assert.equal(r.rows[0].catalog.name, "Juguetes");
  assert.equal(r.rows[0].stats.investment, 60);
});

test("RF-23 un catalogId desconocido queda en «Otros» al final, con el id como nombre", () => {
  const fantasma = { id: "f", price: 100, availability: "disponible", catalogId: "fantasma" };
  const r = summarizeByCatalog([fantasma, prodA23], { ...priv23, f: { cost: 40, stock: 1, sold: 0 } }, CATALOGS);
  assert.deepEqual(r.rows.map((row) => row.catalog.id), ["juguetes", "fantasma"], "el desconocido va al final");
  const otros = r.rows.at(-1);
  assert.deepEqual(otros.catalog, { id: "fantasma", name: "fantasma", icon: "fi-rr-box" });
  assert.equal(otros.stats.investment, 40);
});

test("RF-23 un grupo con producto sin costo: se informa y no entra en los importes", () => {
  const sinCosto = { id: "s", price: 999, availability: "disponible", catalogId: "juguetes" };
  const r = summarizeByCatalog([prodA23, sinCosto], { a: priv23.a, s: { stock: 3, sold: 1 } }, CATALOGS);
  assert.equal(r.rows.length, 1);
  assert.equal(r.rows[0].stats.totalProducts, 2);
  assert.equal(r.rows[0].stats.withoutCost, 1);
  assert.equal(r.rows[0].stats.investment, 1000, "sin costo no suma inversión");
  assert.equal(r.rows[0].stats.stockUnits, 5, "pero sí sus piezas");
  assert.equal(r.total.withoutCost, 1);
});

test("RF-23 catálogo vacío: no aparece en rows", () => {
  const r = summarizeByCatalog([prodA23], priv23, CATALOGS);
  assert.deepEqual(r.rows.map((row) => row.catalog.id), ["juguetes"]);
});

test("RF-23 lista vacía: rows vacío, total en ceros y sin shares", () => {
  const r = summarizeByCatalog([], {}, CATALOGS);
  assert.deepEqual(r.rows, []);
  assert.equal(r.total.totalProducts, 0);
  assert.equal(r.total.investment, 0);
  assert.equal(r.total.marginPct, null);
  assert.deepEqual(investmentShares(r.rows), []);
});

test("RF-23 investmentShares con inversión total 0 devuelve percent 0", () => {
  const sinCosto = { id: "s", price: 100, availability: "disponible", catalogId: "juguetes" };
  const r = summarizeByCatalog([sinCosto], { s: { stock: 2, sold: 0 } }, CATALOGS);
  assert.deepEqual(investmentShares(r.rows), [{ id: "juguetes", name: "Juguetes", percent: 0 }]);
});

test("RF-27 preorder: cuenta onRequest; no aporta existencias, importes ni withoutCost", () => {
  const products = [
    { id: "a", price: 100, availability: "disponible" },
    { id: "p", availability: "pedido", fulfillment: "preorder" },
    { id: "p2", availability: "pedido", fulfillment: "preorder", price: 999 },
  ];
  const r = summarize(products, {
    a: { cost: 60, stock: 2, sold: 0 },
    p: { stock: 0, sold: 3 },
    p2: { cost: 500, stock: 5, sold: 2 },
  });
  assert.equal(r.totalProducts, 3);
  assert.equal(r.onRequest, 2);
  assert.equal(r.stockUnits, 2, "solo el normal aporta existencias");
  assert.equal(r.soldUnits, 0);
  assert.equal(r.withoutCost, 0, "los preorder sin costo no cuentan como sin costo");
  assert.equal(r.investment, 120);
  assert.equal(r.salesValue, 200);
  assert.equal(r.available, 1);
  assert.equal(r.byAvailability.disponible.count, 1);
});

test("RF-27 summarizeByCatalog cuenta los preorder en onRequest de su catálogo", () => {
  const normal = { id: "a", price: 100, availability: "disponible", catalogId: "juguetes" };
  const pedido = { id: "p", availability: "pedido", fulfillment: "preorder", catalogId: "perfumes" };
  const r = summarizeByCatalog([normal, pedido], { a: { cost: 60, stock: 1, sold: 0 }, p: { stock: 0, sold: 1 } }, CATALOGS);
  const perfumes = r.rows.find((row) => row.catalog.id === "perfumes");
  assert.equal(perfumes.stats.onRequest, 1);
  assert.equal(perfumes.stats.totalProducts, 1);
  assert.equal(perfumes.stats.investment, 0);
  assert.equal(r.rows.find((row) => row.catalog.id === "juguetes").stats.onRequest, 0);
  assert.equal(r.total.onRequest, 1);
});

/* ---------- totales de ventas reales (RF-28) ---------- */

const RF28_PRODUCTS = [
  { id: "a", price: 100, availability: "disponible", catalogId: "juguetes" },
  { id: "b", price: 200, availability: "vendido", catalogId: "herramientas" },
  { id: "c", availability: "pedido", fulfillment: "preorder", catalogId: "perfumes" },
];
const RF28_PRIV = {
  a: { cost: 60, stock: 1, sold: 2, saleCount: 2, saleRevenue: 190, saleRevenueCosted: 190, saleCost: 120 },
  b: { cost: 150, stock: 0, sold: 1 },
  c: { stock: 0, sold: 1, saleCount: 1, saleRevenue: 300, saleRevenueCosted: 300, saleCost: 200 },
};

test("RF-28 ejemplo A, B y C: importes reales, antiguas, bajo pedido y totales", () => {
  const r = summarize(RF28_PRODUCTS, RF28_PRIV);
  assert.equal(r.investment, 530); // A 180 + B 150 + C 200
  assert.equal(r.salesValue, 790); // A 290 + B 200 + C 300
  assert.equal(r.profit, 260);
  assert.equal(r.marginPct, 32.9);
  assert.equal(r.realizedFromSales, 170); // A 70 + C 100
  assert.equal(r.realizedEstimated, 50); // B antigua
  assert.equal(r.realizedProfit, 220);
  assert.equal(r.pendingProfit, 40);
  assert.equal(r.profit, r.realizedProfit + r.pendingProfit);
  assert.equal(r.stockUnits, 1);
  assert.equal(r.soldUnits, 4);
  assert.equal(r.estimatedUnits, 1);
  assert.equal(r.onRequest, 1);
  assert.deepEqual(r.byAvailability.disponible, { count: 1, investment: 180, salesValue: 290, profit: 110 });
  assert.deepEqual(r.byAvailability.vendido, { count: 1, investment: 150, salesValue: 200, profit: 50 });
});

test("RF-28 sin totales: todas las unidades vendidas son antiguas, como antes", () => {
  const r = summarize([{ id: "a", price: 100, availability: "disponible" }], { a: { cost: 60, stock: 3, sold: 2 } });
  assert.equal(r.realizedFromSales, 0);
  assert.equal(r.realizedEstimated, 80);
  assert.equal(r.realizedProfit, 80);
  assert.equal(r.estimatedUnits, 2);
  assert.equal(r.pendingProfit, 120);
  assert.equal(r.investment, 300);
  assert.equal(r.salesValue, 500);
});

test("RF-28 venta sin costo: cuenta como registrada pero no entra en los importes", () => {
  const r = summarize(
    [{ id: "a", price: 100, availability: "disponible" }],
    { a: { cost: 60, stock: 1, sold: 1, saleCount: 1, saleRevenue: 100, saleRevenueCosted: 0, saleCost: 0 } },
  );
  assert.equal(r.investment, 60);
  assert.equal(r.salesValue, 100);
  assert.equal(r.realizedFromSales, 0);
  assert.equal(r.realizedEstimated, 0);
  assert.equal(r.estimatedUnits, 0);
  assert.equal(r.pendingProfit, 40);
  assert.equal(r.profit, 40);
  assert.equal(r.soldUnits, 1);
});

test("RF-28 saleCount mayor que sold: no hay unidades antiguas ni negativos", () => {
  const r = summarize(
    [{ id: "a", price: 100, availability: "disponible" }],
    { a: { cost: 60, stock: 2, sold: 1, saleCount: 3, saleRevenue: 250, saleRevenueCosted: 250, saleCost: 180 } },
  );
  assert.equal(r.estimatedUnits, 0);
  assert.equal(r.realizedEstimated, 0);
  assert.equal(r.realizedFromSales, 70);
  assert.equal(r.investment, 300); // 60×2 + 180
  assert.equal(r.salesValue, 450); // 100×2 + 250
  assert.equal(r.pendingProfit, 80);
  assert.equal(r.profit, 150);
});

test("RF-28 summarizeByCatalog: los totales reales se reparten por catálogo y suman el total", () => {
  const r = summarizeByCatalog(RF28_PRODUCTS, RF28_PRIV, CATALOGS);
  const byId = Object.fromEntries(r.rows.map((row) => [row.catalog.id, row.stats]));
  assert.equal(byId.juguetes.investment, 180);
  assert.equal(byId.juguetes.realizedFromSales, 70);
  assert.equal(byId.juguetes.estimatedUnits, 0);
  assert.equal(byId.herramientas.investment, 150);
  assert.equal(byId.herramientas.realizedEstimated, 50);
  assert.equal(byId.herramientas.estimatedUnits, 1);
  assert.equal(byId.perfumes.investment, 200);
  assert.equal(byId.perfumes.salesValue, 300);
  assert.equal(byId.perfumes.realizedFromSales, 100);
  assert.equal(byId.perfumes.onRequest, 1);
  assert.equal(byId.perfumes.soldUnits, 1);
  assert.equal(r.rows.reduce((acc, row) => acc + row.stats.investment, 0), r.total.investment);
  assert.equal(r.rows.reduce((acc, row) => acc + row.stats.salesValue, 0), r.total.salesValue);
  assert.equal(r.total.realizedFromSales, 170);
  assert.equal(r.total.estimatedUnits, 1);
});

test("compatibilidad: un mapa { id: cost } se interpreta con legacyStock", () => {
  const products = [
    { id: "a", price: 100, availability: "disponible" },
    { id: "b", price: 200, availability: "vendido" },
  ];
  const r = summarize(products, { a: 60, b: 150 });
  assert.equal(r.stockUnits, 1);
  assert.equal(r.soldUnits, 1);
  assert.equal(r.investment, 210);
  assert.equal(r.salesValue, 300);
  assert.equal(r.realizedProfit, 50);
  assert.equal(r.pendingProfit, 40);
});
