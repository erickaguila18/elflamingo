import test from "node:test";
import assert from "node:assert/strict";
import {
  validateSalePrice,
  validateSaleCost,
  buildSale,
  summarizeSales,
  rangeFor,
  salesToCsv,
  saleDelta,
  applyDelta,
  countersFromSales,
} from "../public/js/sales.js";

/* ---------- validateSalePrice ---------- */

test("validateSalePrice: precio válido como número y como texto con $ y comas", () => {
  assert.deepEqual(validateSalePrice(500), { valid: true, value: 500, error: "" });
  assert.deepEqual(validateSalePrice("500"), { valid: true, value: 500, error: "" });
  assert.deepEqual(validateSalePrice("$1,250.50"), { valid: true, value: 1250.5, error: "" });
});

test("validateSalePrice: el tope 10000000 es válido y pasarlo no", () => {
  assert.deepEqual(validateSalePrice(10000000), { valid: true, value: 10000000, error: "" });
  assert.deepEqual(validateSalePrice(10000001), {
    valid: false,
    value: 10000001,
    error: "Escribe un precio de venta mayor a 0.",
  });
});

test("validateSalePrice: 0, negativos y textos no numéricos son inválidos", () => {
  const msg = "Escribe un precio de venta mayor a 0.";
  assert.deepEqual(validateSalePrice(0), { valid: false, value: 0, error: msg });
  assert.deepEqual(validateSalePrice(-5), { valid: false, value: -5, error: msg });
  for (const v of ["", "abc", null, undefined]) {
    const r = validateSalePrice(v);
    assert.equal(r.valid, false, String(v));
    assert.ok(Number.isNaN(r.value), String(v));
    assert.equal(r.error, msg);
  }
});

/* ---------- validateSaleCost (RF-27) ---------- */

test("validateSaleCost: 0 o más es válido (número o texto), con el mensaje exacto si no", () => {
  const msg = "Escribe el costo real de este pedido (0 o más).";
  assert.deepEqual(validateSaleCost(0), { valid: true, value: 0, error: "" });
  assert.deepEqual(validateSaleCost(400), { valid: true, value: 400, error: "" });
  assert.deepEqual(validateSaleCost("400"), { valid: true, value: 400, error: "" });
  assert.deepEqual(validateSaleCost("$1,250.50"), { valid: true, value: 1250.5, error: "" });
  for (const v of [-1, "", "abc", null, undefined, NaN]) {
    const r = validateSaleCost(v);
    assert.equal(r.valid, false, String(v));
    assert.equal(r.error, msg);
  }
});

/* ---------- buildSale ---------- */

test("buildSale: ejemplo lista 550, vendido en 500, costo 400 → ganancia 100", () => {
  const sale = buildSale({
    id: "p1",
    product: { name: "Perfume X", price: 550, catalogId: "perfumes" },
    priv: { cost: 400 },
    salePrice: 500,
    note: "  Cliente frecuente  ",
  });
  assert.deepEqual(sale, {
    productId: "p1",
    productName: "Perfume X",
    catalogId: "perfumes",
    fulfillment: "stock",
    listPrice: 550,
    salePrice: 500,
    unitCost: 400,
    profit: 100,
    note: "Cliente frecuente",
    voided: false,
  });
  assert.ok(!("soldAt" in sale), "sin soldAt: lo pone store con serverTimestamp");
});

test("buildSale: sin salePrice usa el precio de lista; sin catalogId cae en juguetes", () => {
  const sale = buildSale({
    id: "p2",
    product: { name: "Pelota", price: 550 },
    priv: { cost: 400 },
  });
  assert.equal(sale.salePrice, 550);
  assert.equal(sale.listPrice, 550);
  assert.equal(sale.profit, 150);
  assert.equal(sale.catalogId, "juguetes");
  assert.equal(sale.note, "");
});

test("buildSale: sin costo (o costo no numérico) unitCost y profit son null", () => {
  const product = { name: "Pelota", price: 200 };
  for (const priv of [undefined, null, {}, { cost: "400" }, { cost: NaN }, { cost: Infinity }]) {
    const sale = buildSale({ id: "p3", product, priv, salePrice: 180 });
    assert.equal(sale.unitCost, null, String(priv?.cost));
    assert.equal(sale.profit, null, String(priv?.cost));
    assert.equal(sale.salePrice, 180);
  }
});

test("buildSale: costo 0 sí es costo; importes redondeados a 2 decimales", () => {
  const sale = buildSale({
    id: "p4",
    product: { name: "Redondo", price: 10.123 },
    priv: { cost: 1.234 },
    salePrice: 9.876,
  });
  assert.deepEqual(
    { listPrice: sale.listPrice, salePrice: sale.salePrice, unitCost: sale.unitCost, profit: sale.profit },
    { listPrice: 10.12, salePrice: 9.88, unitCost: 1.23, profit: 8.65 },
  );
  const gratis = buildSale({ id: "p5", product: { name: "Barato", price: 50 }, priv: { cost: 0 }, salePrice: 50 });
  assert.equal(gratis.unitCost, 0);
  assert.equal(gratis.profit, 50);
});

test("buildSale: la nota se recorta y se limita a 140 caracteres; salePrice texto se parsea", () => {
  const sale = buildSale({
    id: "p6",
    product: { name: "Largo", price: 100 },
    priv: { cost: 10 },
    salePrice: "90",
    note: `  ${"x".repeat(200)}  `,
  });
  assert.equal(sale.salePrice, 90);
  assert.equal(sale.note.length, 140);
  assert.equal(sale.note, "x".repeat(140));
});

test("buildSale: el id puede venir en el producto", () => {
  const sale = buildSale({ product: { id: "p9", name: "Sin id externo", price: 10 }, priv: { cost: 5 } });
  assert.equal(sale.productId, "p9");
});

test("RF-27 buildSale preorder: usa el unitCost dado, guarda fulfillment preorder y lista null sin precio", () => {
  const sale = buildSale({
    id: "p7",
    product: { name: "Bajo pedido", price: null, catalogId: "juguetes", fulfillment: "preorder" },
    priv: {},
    salePrice: 900,
    note: "Pedido",
    fulfillment: "preorder",
    unitCost: 600,
  });
  assert.equal(sale.fulfillment, "preorder");
  assert.equal(sale.unitCost, 600);
  assert.equal(sale.profit, 300);
  assert.equal(sale.listPrice, null);
  assert.equal(sale.salePrice, 900);
});

test("RF-27 buildSale: sin fulfillment explícito lo deriva del producto; por defecto stock", () => {
  assert.equal(buildSale({ id: "p8", product: { name: "X", fulfillment: "preorder" }, salePrice: 100, unitCost: 40 }).fulfillment, "preorder");
  assert.equal(buildSale({ id: "p8", product: { name: "X", price: 100 }, priv: { cost: 40 } }).fulfillment, "stock");
});

/* ---------- summarizeSales ---------- */

const CATALOGS = [
  { id: "juguetes", name: "Juguetes" },
  { id: "perfumes", name: "Perfumes" },
];

test("summarizeSales: ejemplo del corte, sin costo y con una anulada ignorada", () => {
  const sales = [
    { productId: "a", catalogId: "perfumes", salePrice: 1000, unitCost: 600, profit: 400, voided: false },
    { productId: "b", catalogId: "juguetes", salePrice: 500, unitCost: 400, profit: 100, voided: false },
    { productId: "c", catalogId: "juguetes", salePrice: 300, unitCost: null, profit: null, voided: false },
    { productId: "d", catalogId: "perfumes", salePrice: 9999, unitCost: 1, profit: 9998, voided: true },
  ];
  const s = summarizeSales(sales, CATALOGS);
  assert.equal(s.count, 3, "la anulada no cuenta");
  assert.equal(s.revenue, 1800, "la venta sin costo sí suma ingreso");
  assert.equal(s.cost, 1000);
  assert.equal(s.profit, 500);
  assert.equal(s.withoutCost, 1);
  // margen sobre los ingresos con costo: 500 / 1500 * 100 = 33,3
  assert.equal(s.marginPct, 33.3);
  // por catálogo sigue el orden de la lista de catálogos
  assert.deepEqual(s.byCatalog, [
    { id: "juguetes", name: "Juguetes", count: 2, revenue: 800, cost: 400, profit: 100 },
    { id: "perfumes", name: "Perfumes", count: 1, revenue: 1000, cost: 600, profit: 400 },
  ]);
});

test("summarizeSales RF-27: una venta preorder suma con su costo real como las demás", () => {
  const s = summarizeSales([
    { catalogId: "juguetes", fulfillment: "preorder", salePrice: 900, unitCost: 600, profit: 300, voided: false },
    { catalogId: "juguetes", fulfillment: "stock", salePrice: 100, unitCost: 40, profit: 60, voided: false },
  ], CATALOGS);
  assert.equal(s.count, 2);
  assert.equal(s.revenue, 1000);
  assert.equal(s.cost, 640);
  assert.equal(s.profit, 360);
  assert.equal(s.withoutCost, 0);
});

test("summarizeSales: sin ventas devuelve ceros y margen null", () => {
  assert.deepEqual(summarizeSales([], CATALOGS), {
    count: 0,
    revenue: 0,
    cost: 0,
    profit: 0,
    marginPct: null,
    withoutCost: 0,
    byCatalog: [],
  });
  assert.deepEqual(summarizeSales(null, CATALOGS).count, 0);
});

test("summarizeSales: solo ventas sin costo → margen null pero cuentan ingreso", () => {
  const s = summarizeSales(
    [{ catalogId: "juguetes", salePrice: 200, unitCost: null, profit: null, voided: false }],
    CATALOGS,
  );
  assert.equal(s.count, 1);
  assert.equal(s.revenue, 200);
  assert.equal(s.cost, 0);
  assert.equal(s.profit, 0);
  assert.equal(s.withoutCost, 1);
  assert.equal(s.marginPct, null);
});

test("summarizeSales: catálogo desconocido va al final con su id como nombre; sin catalogId es juguetes", () => {
  const s = summarizeSales(
    [
      { catalogId: "otros", salePrice: 10, unitCost: 5, profit: 5 },
      { salePrice: 20, unitCost: 5, profit: 15 },
    ],
    CATALOGS,
  );
  assert.deepEqual(s.byCatalog.map((c) => c.id), ["juguetes", "otros"]);
  assert.equal(s.byCatalog[1].name, "otros");
  assert.equal(s.byCatalog[0].count, 1);
});

test("summarizeSales: importes redondeados a 2 decimales", () => {
  const s = summarizeSales(
    [
      { catalogId: "juguetes", salePrice: 10.1, unitCost: 0.1, profit: 10 },
      { catalogId: "juguetes", salePrice: 10.1, unitCost: 0.1, profit: 10 },
    ],
    CATALOGS,
  );
  assert.equal(s.revenue, 20.2);
  assert.equal(s.cost, 0.2);
  assert.equal(s.profit, 20);
});

/* ---------- rangeFor ---------- */

// Fechas locales fijas: 17 de junio de 2026, 15:30:45 (las comparaciones usan
// el constructor local, así el resultado no depende de la zona horaria).
const NOW = new Date(2026, 5, 17, 15, 30, 45);

test("rangeFor today: de hoy 00:00 a mañana 00:00 (end exclusivo)", () => {
  const r = rangeFor("today", NOW);
  assert.ok(r.start instanceof Date && r.end instanceof Date);
  assert.equal(r.start.getTime(), new Date(2026, 5, 17).getTime());
  assert.equal(r.end.getTime(), new Date(2026, 5, 18).getTime());
});

test("rangeFor yesterday: el día anterior completo", () => {
  const r = rangeFor("yesterday", NOW);
  assert.equal(r.start.getTime(), new Date(2026, 5, 16).getTime());
  assert.equal(r.end.getTime(), new Date(2026, 5, 17).getTime());
});

test("rangeFor last7: hoy y los 6 días anteriores; cruza de mes", () => {
  const r = rangeFor("last7", NOW);
  assert.equal(r.start.getTime(), new Date(2026, 5, 11).getTime());
  assert.equal(r.end.getTime(), new Date(2026, 5, 18).getTime());
  const cruzado = rangeFor("last7", new Date(2026, 2, 2, 10, 0, 0));
  assert.equal(cruzado.start.getTime(), new Date(2026, 1, 24).getTime());
  assert.equal(cruzado.end.getTime(), new Date(2026, 2, 3).getTime());
});

test("rangeFor month: del día 1 del mes a mañana; en enero no se va a diciembre", () => {
  const r = rangeFor("month", NOW);
  assert.equal(r.start.getTime(), new Date(2026, 5, 1).getTime());
  assert.equal(r.end.getTime(), new Date(2026, 5, 18).getTime());
  const enero = rangeFor("month", new Date(2026, 0, 1, 0, 30, 0));
  assert.equal(enero.start.getTime(), new Date(2026, 0, 1).getTime());
  assert.equal(enero.end.getTime(), new Date(2026, 0, 2).getTime());
});

test("rangeFor custom: from y to inclusivos, end es el día siguiente a to", () => {
  const r = rangeFor("custom", NOW, { from: "2026-06-01", to: "2026-06-10" });
  assert.equal(r.start.getTime(), new Date(2026, 5, 1).getTime());
  assert.equal(r.end.getTime(), new Date(2026, 5, 11).getTime());
  const unDia = rangeFor("custom", NOW, { from: "2026-06-17", to: "2026-06-17" });
  assert.equal(unDia.start.getTime(), new Date(2026, 5, 17).getTime());
  assert.equal(unDia.end.getTime(), new Date(2026, 5, 18).getTime());
});

test("rangeFor: rango invertido, preset desconocido y custom inválido devuelven null", () => {
  assert.equal(rangeFor("custom", NOW, { from: "2026-06-10", to: "2026-06-01" }), null);
  assert.equal(rangeFor("custom", NOW, { from: "2026-13-01", to: "2026-06-01" }), null);
  assert.equal(rangeFor("custom", NOW, { from: "2026-02-31", to: "2026-06-01" }), null);
  assert.equal(rangeFor("custom", NOW, { from: "17/06/2026", to: "2026-06-01" }), null);
  assert.equal(rangeFor("custom", NOW), null);
  assert.equal(rangeFor("siempre", NOW), null);
  assert.equal(rangeFor("today", new Date("no es fecha")), null);
});

/* ---------- salesToCsv ---------- */

test("salesToCsv: encabezados, comillas duplicadas, comas y saltos dentro de celdas", () => {
  const sales = [
    {
      productName: 'Perfume "X", grande',
      catalogId: "perfumes",
      listPrice: 550,
      salePrice: 500,
      unitCost: 400,
      profit: 100,
      note: "línea1\nlínea2",
      voided: false,
      soldAt: new Date(2026, 5, 17, 9, 5, 3),
    },
  ];
  const expected = [
    '"Fecha","Hora","Producto","Catálogo","Tipo","Precio de lista","Precio de venta","Costo","Ganancia","Nota","Anulada"',
    '"2026-06-17","09:05:03","Perfume ""X"", grande","Perfumes","Existencia","550","500","400","100","línea1\nlínea2","No"',
  ].join("\r\n");
  assert.equal(salesToCsv(sales, CATALOGS), expected);
});

test("salesToCsv: las anuladas se incluyen como Sí; sin costo/ganancia van vacías", () => {
  const sales = [
    {
      productName: "=2+2",
      catalogId: "juguetes",
      listPrice: 100,
      salePrice: 90,
      unitCost: null,
      profit: null,
      note: "@mención",
      voided: true,
      soldAt: new Date(2026, 5, 17, 23, 59, 59),
    },
    {
      productName: "+oferta",
      catalogId: "desconocido",
      listPrice: 10,
      salePrice: 5,
      unitCost: 55,
      profit: -50,
      note: "-nota",
      voided: false,
      soldAt: new Date(2026, 5, 18, 0, 0, 0),
    },
  ];
  const csv = salesToCsv(sales, CATALOGS);
  const rows = csv.split("\r\n");
  assert.equal(rows.length, 3);
  // fórmulas neutralizadas con apóstrofe; catálogo desconocido usa su id
  assert.equal(
    rows[1],
    `"2026-06-17","23:59:59","'=2+2","Juguetes","Existencia","100","90","","","'@mención","Sí"`,
  );
  assert.equal(
    rows[2],
    `"2026-06-18","00:00:00","'+oferta","desconocido","Existencia","10","5","55","'-50","'-nota","No"`,
  );
  assert.ok(csv.endsWith('"No"'), "sin salto de línea final");
});

test("salesToCsv: sin ventas solo va el encabezado; sin catalogs y sin fecha no rompe", () => {
  const header = '"Fecha","Hora","Producto","Catálogo","Tipo","Precio de lista","Precio de venta","Costo","Ganancia","Nota","Anulada"';
  assert.equal(salesToCsv([], CATALOGS), header);
  const csv = salesToCsv([{ productName: "Pelota", salePrice: 10 }]);
  assert.equal(csv.split("\r\n")[1], '"","","Pelota","juguetes","Existencia","","10","","","","No"');
});

test("salesToCsv RF-27: la columna Tipo dice Pedido en preorder y Existencia en el resto", () => {
  const csv = salesToCsv([
    { productName: "Pedido", catalogId: "juguetes", fulfillment: "preorder", salePrice: 900, unitCost: 600, profit: 300 },
    { productName: "Normal", catalogId: "juguetes", salePrice: 100, unitCost: 40, profit: 60 },
  ], CATALOGS);
  const [header, ...rows] = csv.split("\r\n");
  const tipoIdx = header.split(",").indexOf('"Tipo"');
  assert.ok(tipoIdx >= 0, "el encabezado lleva Tipo");
  assert.equal(rows[0].split(",")[tipoIdx], '"Pedido"');
  assert.equal(rows[1].split(",")[tipoIdx], '"Existencia"');
});

/* ---------- saleDelta / applyDelta / countersFromSales (RF-28) ---------- */

test("saleDelta: venta con costo aporta a los cuatro totales; con signo -1 los resta", () => {
  const sale = { productId: "a", salePrice: 500, unitCost: 400, voided: false };
  assert.deepEqual(saleDelta(sale, 1), { saleCount: 1, saleRevenue: 500, saleRevenueCosted: 500, saleCost: 400 });
  assert.deepEqual(saleDelta(sale, -1), { saleCount: -1, saleRevenue: -500, saleRevenueCosted: -500, saleCost: -400 });
});

test("saleDelta: venta sin costo (null o no numérico) solo aporta a saleCount y saleRevenue", () => {
  for (const unitCost of [null, undefined, "400", NaN]) {
    assert.deepEqual(
      saleDelta({ productId: "a", salePrice: 200, unitCost }, 1),
      { saleCount: 1, saleRevenue: 200, saleRevenueCosted: 0, saleCost: 0 },
      `unitCost ${String(unitCost)}`,
    );
  }
  assert.deepEqual(saleDelta({ salePrice: 50, unitCost: 0 }, 1), { saleCount: 1, saleRevenue: 50, saleRevenueCosted: 50, saleCost: 0 });
});

test("applyDelta: suma con redondeo a 2 decimales y nunca baja de 0", () => {
  assert.deepEqual(
    applyDelta({ saleCount: 1, saleRevenue: 10.1, saleRevenueCosted: 10.1, saleCost: 0.1 }, { saleCount: 1, saleRevenue: 10.1, saleRevenueCosted: 10.1, saleCost: 0.1 }),
    { saleCount: 2, saleRevenue: 20.2, saleRevenueCosted: 20.2, saleCost: 0.2 },
  );
  assert.deepEqual(
    applyDelta({ saleCount: 0, saleRevenue: 100, saleRevenueCosted: 100, saleCost: 60 }, { saleCount: -1, saleRevenue: -500, saleRevenueCosted: -500, saleCost: -400 }),
    { saleCount: 0, saleRevenue: 0, saleRevenueCosted: 0, saleCost: 0 },
    "ningún total queda por debajo de 0",
  );
  assert.deepEqual(applyDelta(null, saleDelta({ salePrice: 90, unitCost: 40 }, 1)), { saleCount: 1, saleRevenue: 90, saleRevenueCosted: 90, saleCost: 40 });
  assert.deepEqual(applyDelta({}, { saleCount: 1, saleRevenue: 5, saleRevenueCosted: 0, saleCost: 0 }), { saleCount: 1, saleRevenue: 5, saleRevenueCosted: 0, saleCost: 0 });
});

test("countersFromSales: agrupa por productId las ventas no anuladas, con y sin costo", () => {
  const counters = countersFromSales([
    { productId: "a", salePrice: 500, unitCost: 400, voided: false },
    { productId: "a", salePrice: 450, unitCost: 400, voided: false },
    { productId: "a", salePrice: 9999, unitCost: 1, voided: true },
    { productId: "b", salePrice: 200, unitCost: null, voided: false },
    { productId: "b", salePrice: 100, unitCost: 60 },
    { salePrice: 10, unitCost: 5, voided: false },
  ]);
  assert.deepEqual(counters, {
    a: { saleCount: 2, saleRevenue: 950, saleRevenueCosted: 950, saleCost: 800 },
    b: { saleCount: 2, saleRevenue: 300, saleRevenueCosted: 100, saleCost: 60 },
  });
  assert.deepEqual(countersFromSales([]), {});
  assert.deepEqual(countersFromSales(null), {});
});
