import test, { mock } from "node:test";
import assert from "node:assert/strict";

// Mockea firebase.js antes de importar store.js (sin red ni SDK).
const TS = "__SERVER_TIMESTAMP__"; // centinela de serverTimestamp()

let calls = [];
let queries = [];
let docs = {};
let snapshotListeners = [];

const refPath = (s) => (typeof s === "string" ? s : s.path);
const collection = (_db, ...segs) => ({ path: segs.map(refPath).join("/") });
const doc = (...args) => {
  if (args.length === 1) return { path: `${args[0].path}/new1`, id: "new1" };
  const parts = args.slice(1).map(refPath);
  return { path: parts.join("/"), id: parts[parts.length - 1] };
};

const snapshot = (ref) => {
  const exists = Object.prototype.hasOwnProperty.call(docs, ref.path);
  return { exists: () => exists, data: () => docs[ref.path] };
};

// Consulta simulada: guarda las restricciones para poder inspeccionarlas.
const where = (...args) => ({ type: "where", args });
const orderBy = (...args) => ({ type: "orderBy", args });
const startAfter = (cursor) => ({ type: "startAfter", cursor });
const limit = (n) => ({ type: "limit", n });
const query = (ref, ...constraints) => {
  const q = { path: ref.path, constraints };
  queries.push(q);
  return q;
};

const readDocs = (ref) => {
  let list = Object.entries(docs)
    .filter(([path]) => path.startsWith(`${ref.path}/`) && path.split("/").length === ref.path.split("/").length + 1)
    .map(([path, data]) => ({ id: path.split("/").pop(), data: () => data }));
  const constraints = ref.constraints ?? [];
  const filters = constraints.filter((c) => c.type === "where");
  if (filters.length) {
    list = list.filter((d) =>
      filters.every((f) => {
        const v = d.data()[f.args[0]];
        const target = f.args[2];
        switch (f.args[1]) {
          case ">=": return v >= target;
          case "<=": return v <= target;
          case ">": return v > target;
          case "<": return v < target;
          default: return v === target;
        }
      }),
    );
  }
  const order = constraints.find((c) => c.type === "orderBy");
  if (order) {
    const [field, dir] = order.args;
    list = [...list].sort((a, b) => {
      const av = a.data()[field];
      const bv = b.data()[field];
      const cmp = av < bv ? -1 : av > bv ? 1 : 0;
      return dir === "desc" ? -cmp : cmp;
    });
  }
  const after = constraints.find((c) => c.type === "startAfter");
  if (after?.cursor) {
    const idx = list.findIndex((d) => d.id === after.cursor.id);
    if (idx >= 0) list = list.slice(idx + 1);
  }
  const page = constraints.find((c) => c.type === "limit");
  if (page) list = list.slice(0, page.n);
  return list;
};

const fakeBatch = () => ({
  update: (...a) => calls.push(["update", ...a]),
  set: (...a) => calls.push(["set", ...a]),
  delete: (...a) => calls.push(["delete", ...a]),
  commit: async () => { calls.push(["commit"]); },
});

const fakeTx = {
  get: async (ref) => snapshot(ref),
  set: (...a) => calls.push(["tx.set", ...a]),
};

const onSnapshot = (q, cb) => {
  const listener = { q, cb };
  snapshotListeners.push(listener);
  return () => {
    snapshotListeners = snapshotListeners.filter((l) => l !== listener);
    calls.push(["unsubscribe", q]);
  };
};

const firestoreStub = {
  collection,
  doc,
  getDocs: async (ref) => {
    const list = readDocs(ref);
    return { docs: list, forEach: (fn) => list.forEach(fn) };
  },
  getDoc: async (ref) => snapshot(ref),
  getCountFromServer: async (ref) => ({ data: () => ({ count: readDocs(ref).length }) }),
  setDoc: async (...a) => { calls.push(["setDoc", ...a]); },
  updateDoc: async (...a) => {
    calls.push(["updateDoc", ...a]);
    if (Object.prototype.hasOwnProperty.call(docs, a[0].path)) docs[a[0].path] = { ...docs[a[0].path], ...a[1] };
  },
  deleteDoc: async (...a) => { calls.push(["deleteDoc", ...a]); delete docs[a[0].path]; },
  onSnapshot,
  writeBatch: () => fakeBatch(),
  runTransaction: async (_db, fn) => fn(fakeTx),
  query,
  where,
  orderBy,
  startAfter,
  limit,
  serverTimestamp: () => TS,
  deleteField: () => "__DELETE_FIELD__",
  increment: (n) => ({ __increment: n }),
};

await mock.module(new URL("../public/js/firebase.js", import.meta.url).href, {
  namedExports: {
    db: { __fake: "db" },
    fsM: firestoreStub,
    ...firestoreStub,
  },
});

const store = await import("../public/js/store.js");

const reset = (initial = {}) => { calls = []; queries = []; docs = { ...initial }; snapshotListeners = []; };
// Dispara los listeners de onSnapshot con los documentos simulados actuales.
const emitSnapshots = () => { for (const l of [...snapshotListeners]) l.cb({ docs: readDocs(l.q) }); };
const writes = () => calls.filter((c) => c[0] === "tx.set");
const PRODUCT_KEYS = ["availability", "updatedAt"];

test("sellOne: transacción; resta stock, suma sold, deriva la disponibilidad y crea la venta con precio real", async () => {
  reset({
    "products/p1": { name: "Perfume X", price: 550, catalogId: "perfumes", availability: "disponible" },
    "products_private/p1": { cost: 400, stock: 2, sold: 1 },
  });

  const ok = await store.sellOne("p1", { salePrice: 500, note: "  Cliente frecuente  " });
  assert.equal(ok, true);

  const list = writes();
  assert.equal(list.length, 3, "escribe products, products_private y sales");
  const product = list.find((c) => c[1].path === "products/p1");
  const priv = list.find((c) => c[1].path === "products_private/p1");
  const sale = list.find((c) => c[1].path === "sales/new1");
  assert.ok(product && priv && sale, "products, products_private y sales");

  assert.deepEqual(Object.keys(product[2]).sort(), PRODUCT_KEYS.sort());
  assert.deepEqual(product[2], { availability: "disponible", updatedAt: TS });
  assert.deepEqual(product[3], { merge: true });
  assert.deepEqual(priv[2], { stock: 1, sold: 2, soldAt: TS, saleCount: 1, saleRevenue: 500, saleRevenueCosted: 500, saleCost: 400 });
  assert.deepEqual(priv[3], { merge: true });
  assert.deepEqual(sale[2], {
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
    soldAt: TS,
  });
});

test("sellOne: sin salePrice la venta guarda el precio de lista y, sin costo, unitCost/profit null", async () => {
  reset({
    "products/p1": { name: "Pelota", price: 200, availability: "disponible" },
    "products_private/p1": { stock: 1, sold: 0 },
  });

  assert.equal(await store.sellOne("p1"), true);
  const sale = writes().find((c) => c[1].path === "sales/new1");
  assert.deepEqual(sale[2], {
    productId: "p1",
    productName: "Pelota",
    catalogId: "juguetes",
    fulfillment: "stock",
    listPrice: 200,
    salePrice: 200,
    unitCost: null,
    profit: null,
    note: "",
    voided: false,
    soldAt: TS,
  });
});

test("sellOne: al llegar a 0 con ventas queda vendido", async () => {
  reset({
    "products/p1": { availability: "disponible" },
    "products_private/p1": { cost: 60, stock: 1, sold: 0 },
  });

  assert.equal(await store.sellOne("p1"), true);
  const product = writes().find((c) => c[1].path === "products/p1");
  assert.equal(product[2].availability, "vendido");
});

test("sellOne: con stock 0 devuelve false sin escribir", async () => {
  reset({
    "products/p1": { availability: "disponible" },
    "products_private/p1": { cost: 60, stock: 0, sold: 3 },
  });

  assert.equal(await store.sellOne("p1"), false);
  assert.equal(calls.length, 0);
});

test("sellOne: sin producto público devuelve false sin escribir", async () => {
  reset({ "products_private/p1": { cost: 60, stock: 2, sold: 0 } });
  assert.equal(await store.sellOne("p1"), false);
  assert.equal(calls.length, 0);
});

test("sellOne: producto antiguo sin stock se resuelve con legacyStock", async () => {
  reset({ "products/p1": { availability: "agotado" } });
  assert.equal(await store.sellOne("p1"), false, "agotado = stock 0");
  assert.equal(calls.length, 0);
});

test("voidSale: transacción; marca la venta, suma stock, resta sold y vuelve a disponible", async () => {
  reset({
    "sales/s1": { productId: "p1", productName: "Perfume X", salePrice: 500, unitCost: 400, profit: 100, voided: false },
    "products/p1": { availability: "vendido" },
    "products_private/p1": { cost: 60, stock: 0, sold: 2 },
  });

  assert.equal(await store.voidSale("s1"), true);
  const list = writes();
  assert.equal(list.length, 3, "escribe sales, products y products_private");
  const sale = list.find((c) => c[1].path === "sales/s1");
  const product = list.find((c) => c[1].path === "products/p1");
  const priv = list.find((c) => c[1].path === "products_private/p1");
  assert.deepEqual(sale[2], { voided: true, voidedAt: TS });
  assert.deepEqual(sale[3], { merge: true });
  assert.deepEqual(product[2], { availability: "disponible", updatedAt: TS });
  assert.deepEqual(priv[2], { stock: 1, sold: 1, soldAt: TS, saleCount: 0, saleRevenue: 0, saleRevenueCosted: 0, saleCost: 0 });
});

test("voidSale: una venta ya anulada devuelve false sin escribir", async () => {
  reset({
    "sales/s1": { productId: "p1", salePrice: 500, voided: true, voidedAt: "ayer" },
    "products/p1": { availability: "disponible" },
    "products_private/p1": { cost: 60, stock: 2, sold: 0 },
  });

  assert.equal(await store.voidSale("s1"), false);
  assert.equal(calls.length, 0);
});

test("voidSale: venta inexistente devuelve false sin escribir", async () => {
  reset({ "products/p1": { availability: "disponible" } });
  assert.equal(await store.voidSale("nope"), false);
  assert.equal(calls.length, 0);
});

test("listSales: filtra por rango [start, end), ordena por soldAt desc y marca truncated al llegar al límite", async () => {
  reset({
    "sales/s1": { productId: "p1", salePrice: 100, soldAt: new Date(2026, 5, 10, 12, 0, 0) },
    "sales/s3": { productId: "p3", salePrice: 300, soldAt: new Date(2026, 5, 20, 12, 0, 0) },
    "sales/s2": { productId: "p2", salePrice: 200, soldAt: new Date(2026, 5, 17, 12, 0, 0) },
    "sales/s4": { productId: "p4", salePrice: 400, soldAt: new Date(2026, 4, 31, 12, 0, 0) },
  });

  const start = new Date(2026, 5, 1);
  const end = new Date(2026, 5, 18);
  const { items, truncated } = await store.listSales({ start, end, limit: 2 });

  const wheres = queries.at(-1).constraints.filter((c) => c.type === "where");
  assert.deepEqual(wheres.map((w) => w.args), [
    ["soldAt", ">=", start],
    ["soldAt", "<", end],
  ]);
  assert.deepEqual(constraint("orderBy")?.args, ["soldAt", "desc"]);
  assert.equal(constraint("limit")?.n, 2);

  assert.deepEqual(items.map((s) => s.id), ["s2", "s1"], "desc dentro del rango y limitado");
  assert.equal(truncated, true, "se alcanzó el límite");
  assert.ok(items[0].soldAt instanceof Date);
  assert.equal(items[0].soldAt.getTime(), new Date(2026, 5, 17, 12, 0, 0).getTime());
  assert.equal(items[0].salePrice, 200);
});

test("listSales: sin llegar al límite truncated es false y el límite por defecto es 500", async () => {
  reset({
    "sales/s1": { productId: "p1", soldAt: new Date(2026, 5, 10) },
    "sales/s2": { productId: "p2", soldAt: new Date(2026, 5, 12) },
  });

  const { items, truncated } = await store.listSales({ start: new Date(2026, 5, 1), end: new Date(2026, 5, 18) });

  assert.equal(constraint("limit")?.n, 500);
  assert.equal(truncated, false);
  assert.equal(items.length, 2);
  assert.ok(items.every((s) => s.soldAt instanceof Date), "soldAt siempre Date");
});

test("listSales: un soldAt tipo Timestamp se convierte a Date", async () => {
  reset({
    "sales/s1": { productId: "p1", soldAt: { toDate: () => new Date(2026, 5, 12, 8, 0, 0) } },
  });

  const { items } = await store.listSales({});
  assert.equal(items.length, 1);
  assert.ok(items[0].soldAt instanceof Date);
  assert.equal(items[0].soldAt.getTime(), new Date(2026, 5, 12, 8, 0, 0).getTime());
});

test("saveProduct: deriva availability y conserva sold/soldAt al editar", async () => {
  reset({
    "products_private/p1": { cost: 50, stock: 1, sold: 4, soldAt: "ayer" },
  });

  await store.saveProduct({
    id: "p1",
    data: { name: "Bolsa", description: "", price: 100 },
    cost: 60,
    stock: 3,
    photos: ["a"],
    thumb: "t",
  });

  const sets = calls.filter((c) => c[0] === "set");
  const product = sets.find((c) => c[1].path === "products/p1");
  const priv = sets.find((c) => c[1].path === "products_private/p1");
  assert.equal(product[2].availability, "disponible", "stock 3 → disponible");
  assert.deepEqual(priv[2], { cost: 60, stock: 3 }, "no toca sold ni soldAt");
  assert.ok(!("sold" in priv[2]));
  assert.ok(!("soldAt" in priv[2]));
  assert.ok(!("stock" in product[2]), "stock no va en products");
  assert.ok(!("sold" in product[2]), "sold no va en products");
});

test("saveProduct: stock 0 con sold > 0 publica vendido", async () => {
  reset({ "products_private/p1": { cost: 50, stock: 1, sold: 2 } });
  await store.saveProduct({ id: "p1", data: { price: 100 }, cost: 50, stock: 0, photos: ["a"], thumb: "t" });
  const product = calls.filter((c) => c[0] === "set").find((c) => c[1].path === "products/p1");
  assert.equal(product[2].availability, "vendido");
});

test("saveProduct: al crear inicializa sold en 0 y deriva la disponibilidad", async () => {
  reset();
  await store.saveProduct({ data: { price: 100 }, cost: 50, stock: 2, photos: ["a"], thumb: "t" });
  const sets = calls.filter((c) => c[0] === "set");
  const product = sets.find((c) => c[1].path === "products/new1");
  const priv = sets.find((c) => c[1].path === "products_private/new1");
  assert.equal(product[2].availability, "disponible");
  assert.deepEqual(priv[2], { cost: 50, stock: 2, sold: 0 });
});

/* ---------- RF-27: bajo pedido (mismo estilo de simulación) ---------- */

test("saveProduct preorder al crear: fulfillment preorder, pedido, price con deleteField, priv sin costo y stock 0", async () => {
  reset();
  await store.saveProduct({
    data: { name: "Único", description: "", price: null, fulfillment: "preorder" },
    cost: null,
    stock: 0,
    photos: ["a"],
    thumb: "t",
  });
  const sets = calls.filter((c) => c[0] === "set");
  const product = sets.find((c) => c[1].path === "products/new1");
  const priv = sets.find((c) => c[1].path === "products_private/new1");
  assert.equal(product[2].fulfillment, "preorder");
  assert.equal(product[2].availability, "pedido");
  assert.equal(product[2].price, "__DELETE_FIELD__");
  assert.ok(!("stock" in product[2]) && !("sold" in product[2]));
  assert.deepEqual(priv[2], { cost: "__DELETE_FIELD__", stock: 0, sold: 0 });
});

test("saveProduct: pasar de normal a preorder elimina price y cost sin tocar sold ni soldAt", async () => {
  reset({
    "products/p1": { name: "Bolsa", price: 100 },
    "products_private/p1": { cost: 50, stock: 1, sold: 4, soldAt: "ayer" },
  });
  await store.saveProduct({
    id: "p1",
    data: { name: "Bolsa", description: "", price: null, fulfillment: "preorder" },
    cost: null,
    stock: 0,
    photos: ["a"],
    thumb: "t",
  });
  const sets = calls.filter((c) => c[0] === "set");
  const product = sets.find((c) => c[1].path === "products/p1");
  const priv = sets.find((c) => c[1].path === "products_private/p1");
  assert.equal(product[2].fulfillment, "preorder");
  assert.equal(product[2].availability, "pedido");
  assert.equal(product[2].price, "__DELETE_FIELD__");
  assert.deepEqual(priv[2], { cost: "__DELETE_FIELD__", stock: 0 }, "no toca sold ni soldAt");
});

test("saveProduct: pasar de preorder a normal escribe fulfillment stock con precio, costo y existencias", async () => {
  reset({
    "products/p1": { name: "Bolsa", fulfillment: "preorder", availability: "pedido" },
    "products_private/p1": { stock: 0, sold: 2 },
  });
  await store.saveProduct({
    id: "p1",
    data: { name: "Bolsa", description: "", price: 100, fulfillment: "stock" },
    cost: 60,
    stock: 3,
    photos: ["a"],
    thumb: "t",
  });
  const sets = calls.filter((c) => c[0] === "set");
  const product = sets.find((c) => c[1].path === "products/p1");
  const priv = sets.find((c) => c[1].path === "products_private/p1");
  assert.equal(product[2].fulfillment, "stock");
  assert.equal(product[2].price, 100);
  assert.equal(product[2].availability, "disponible");
  assert.deepEqual(priv[2], { cost: 60, stock: 3 });
});

test("sellOne preorder con costo real: no mueve stock, sigue pedido, sold +1 y venta con fulfillment preorder y ese costo", async () => {
  reset({
    "products/p1": { name: "Único", catalogId: "juguetes", fulfillment: "preorder", availability: "pedido" },
    "products_private/p1": { stock: 0, sold: 2 },
  });

  const ok = await store.sellOne("p1", { salePrice: 900, note: "Pedido", unitCost: 600 });
  assert.equal(ok, true);

  const list = writes();
  assert.equal(list.length, 3, "escribe products, products_private y sales");
  const product = list.find((c) => c[1].path === "products/p1");
  const priv = list.find((c) => c[1].path === "products_private/p1");
  const sale = list.find((c) => c[1].path === "sales/new1");
  assert.ok(product && priv && sale, "products, products_private y sales");
  assert.deepEqual(product[2], { availability: "pedido", updatedAt: TS });
  assert.deepEqual(priv[2], { stock: 0, sold: 3, soldAt: TS, saleCount: 1, saleRevenue: 900, saleRevenueCosted: 900, saleCost: 600 });
  assert.deepEqual(sale[2], {
    productId: "p1",
    productName: "Único",
    catalogId: "juguetes",
    fulfillment: "preorder",
    listPrice: null,
    salePrice: 900,
    unitCost: 600,
    profit: 300,
    note: "Pedido",
    voided: false,
    soldAt: TS,
  });
});

test("sellOne preorder sin costo real (o inválido) devuelve false sin escribir", async () => {
  reset({
    "products/p1": { name: "Único", fulfillment: "preorder", availability: "pedido" },
    "products_private/p1": { stock: 0, sold: 2 },
  });
  assert.equal(await store.sellOne("p1", { salePrice: 900 }), false);
  assert.equal(calls.length, 0);
  assert.equal(await store.sellOne("p1", { salePrice: 900, unitCost: -1 }), false);
  assert.equal(calls.length, 0);
});

test("voidSale preorder: resta 1 a sold y no devuelve existencias (sigue pedido)", async () => {
  reset({
    "sales/s1": { productId: "p1", productName: "Único", salePrice: 900, unitCost: 600, profit: 300, fulfillment: "preorder", voided: false },
    "products/p1": { name: "Único", fulfillment: "preorder", availability: "pedido" },
    "products_private/p1": { stock: 0, sold: 3 },
  });

  assert.equal(await store.voidSale("s1"), true);
  const list = writes();
  assert.equal(list.length, 3, "escribe sales, products y products_private");
  const sale = list.find((c) => c[1].path === "sales/s1");
  const product = list.find((c) => c[1].path === "products/p1");
  const priv = list.find((c) => c[1].path === "products_private/p1");
  assert.deepEqual(sale[2], { voided: true, voidedAt: TS });
  assert.deepEqual(product[2], { availability: "pedido", updatedAt: TS });
  assert.deepEqual(priv[2], { stock: 0, sold: 2, soldAt: TS, saleCount: 0, saleRevenue: 0, saleRevenueCosted: 0, saleCost: 0 });
});

test("listPrivate: devuelve {id: {cost, stock, sold, totales de ventas}} y listCosts sigue siendo alias", async () => {
  reset({
    "products_private/a": { cost: 60, stock: 3, sold: 2 },
    "products_private/b": { cost: 150, stock: 0, sold: 1 },
    "products_private/c": { cost: 10, stock: 1, sold: 1, saleCount: 1, saleRevenue: 90, saleRevenueCosted: 90, saleCost: 10 },
  });

  const expected = {
    a: { cost: 60, stock: 3, sold: 2, saleCount: 0, saleRevenue: 0, saleRevenueCosted: 0, saleCost: 0 },
    b: { cost: 150, stock: 0, sold: 1, saleCount: 0, saleRevenue: 0, saleRevenueCosted: 0, saleCost: 0 },
    c: { cost: 10, stock: 1, sold: 1, saleCount: 1, saleRevenue: 90, saleRevenueCosted: 90, saleCost: 10 },
  };
  assert.deepEqual(await store.listPrivate(), expected);
  assert.deepEqual(await store.listCosts(), expected);
});

/* ---------- RF-19: carga por tandas ---------- */

const constraint = (type) => queries.at(-1)?.constraints.find((c) => c.type === type);

test("listProductsPage: ordena por createdAt desc, limita y devuelve items, cursor y done", async () => {
  reset({
    "products/a": { name: "A", createdAt: 3 },
    "products/b": { name: "B", createdAt: 2 },
    "products/c": { name: "C", createdAt: 1 },
  });

  const page = await store.listProductsPage({ pageSize: 2 });

  const order = constraint("orderBy");
  assert.deepEqual(order?.args, ["createdAt", "desc"]);
  assert.equal(constraint("limit")?.n, 2);
  assert.equal(constraint("where"), undefined, "sin catálogo no filtra");
  assert.equal(constraint("startAfter"), undefined, "sin cursor no usa startAfter");

  assert.deepEqual(page.items.map((p) => p.id), ["a", "b"]);
  assert.equal(page.items[0].name, "A");
  assert.equal(page.cursor.id, "b", "cursor = último documento");
  assert.equal(page.done, false);
});

test("listProductsPage: con catalogId agrega where y trae solo ese catálogo", async () => {
  reset({
    "products/a": { name: "A", catalogId: "juguetes" },
    "products/b": { name: "B", catalogId: "perfumes" },
    "products/c": { name: "C", catalogId: "perfumes" },
  });

  const page = await store.listProductsPage({ catalogId: "perfumes", pageSize: 12 });

  assert.deepEqual(constraint("where")?.args, ["catalogId", "==", "perfumes"]);
  assert.deepEqual(page.items.map((p) => p.id), ["b", "c"]);
});

test("listProductsPage: startAfter continúa desde el cursor y done cuando hay menos de pageSize", async () => {
  reset({
    "products/a": { name: "A" },
    "products/b": { name: "B" },
    "products/c": { name: "C" },
  });

  const page = await store.listProductsPage({
    pageSize: 12,
    after: { id: "a", path: "products/a" },
  });

  assert.equal(constraint("startAfter")?.cursor.id, "a");
  assert.deepEqual(page.items.map((p) => p.id), ["b", "c"]);
  assert.equal(page.done, true, "3 documentos < 12");
  assert.equal(page.cursor.id, "c");
});

test("listProductsPage: una página vacía devuelve cursor null y done", async () => {
  reset();
  const page = await store.listProductsPage({ pageSize: 12 });
  assert.deepEqual(page.items, []);
  assert.equal(page.cursor, null);
  assert.equal(page.done, true);
});

test("countByCatalog y countAll usan getCountFromServer", async () => {
  reset({
    "products/a": { catalogId: "juguetes" },
    "products/b": { catalogId: "perfumes" },
    "products/c": { catalogId: "perfumes" },
  });

  assert.equal(await store.countByCatalog("perfumes"), 2);
  assert.deepEqual(constraint("where")?.args, ["catalogId", "==", "perfumes"]);
  assert.equal(await store.countAll(), 3);
});

test("assignCatalog: actualiza solo catalogId y devuelve cuántos actualizó", async () => {
  reset({ "products/a": { name: "A" }, "products/b": { name: "B" } });

  const updated = await store.assignCatalog(["a", "b", "a"], "juguetes");

  assert.equal(updated, 2);
  const updates = calls.filter((c) => c[0] === "update");
  assert.deepEqual(updates.map((c) => c[1].path), ["products/a", "products/b"]);
  for (const u of updates) assert.deepEqual(u[2], { catalogId: "juguetes" });
  assert.equal(updates.length, 2);
});

test("assignCatalog: escribe en tandas de 400", async () => {
  reset();
  const ids = Array.from({ length: 401 }, (_, i) => `p${i}`);

  const updated = await store.assignCatalog(ids, "juguetes");

  assert.equal(updated, 401);
  assert.equal(calls.filter((c) => c[0] === "update").length, 401);
  assert.equal(calls.filter((c) => c[0] === "commit").length, 2);
});

test("assignCatalog: sin ids no escribe ni falla", async () => {
  reset();
  assert.equal(await store.assignCatalog([], "juguetes"), 0);
  assert.equal(await store.assignCatalog(null, "juguetes"), 0);
  assert.equal(calls.length, 0);
});

/* ---------- RF-28: totales de ventas reales por producto ---------- */

test("sellOne sin costo: suma saleCount y saleRevenue, pero no los totales con costo", async () => {
  reset({
    "products/p1": { name: "Pelota", price: 200, availability: "disponible" },
    "products_private/p1": { stock: 1, sold: 0 },
  });

  assert.equal(await store.sellOne("p1"), true);
  const priv = writes().find((c) => c[1].path === "products_private/p1");
  assert.deepEqual(priv[2], { stock: 0, sold: 1, soldAt: TS, saleCount: 1, saleRevenue: 200, saleRevenueCosted: 0, saleCost: 0 });
});

test("sellOne: acumula los totales sobre los que ya había en products_private", async () => {
  reset({
    "products/p1": { name: "Perfume X", price: 550, availability: "disponible" },
    "products_private/p1": { cost: 400, stock: 2, sold: 1, saleCount: 1, saleRevenue: 500, saleRevenueCosted: 500, saleCost: 400 },
  });

  assert.equal(await store.sellOne("p1", { salePrice: 450 }), true);
  const priv = writes().find((c) => c[1].path === "products_private/p1");
  assert.deepEqual(priv[2], { stock: 1, sold: 2, soldAt: TS, saleCount: 2, saleRevenue: 950, saleRevenueCosted: 950, saleCost: 800 });
});

test("voidSale: resta la venta de los totales del producto", async () => {
  reset({
    "sales/s1": { productId: "p1", productName: "Perfume X", salePrice: 500, unitCost: 400, profit: 100, voided: false },
    "products/p1": { availability: "vendido" },
    "products_private/p1": { cost: 400, stock: 0, sold: 2, saleCount: 2, saleRevenue: 950, saleRevenueCosted: 950, saleCost: 800 },
  });

  assert.equal(await store.voidSale("s1"), true);
  const priv = writes().find((c) => c[1].path === "products_private/p1");
  assert.deepEqual(priv[2], { stock: 1, sold: 1, soldAt: TS, saleCount: 1, saleRevenue: 450, saleRevenueCosted: 450, saleCost: 400 });
});

test("voidSale preorder: también resta los totales del producto", async () => {
  reset({
    "sales/s1": { productId: "p1", productName: "Único", salePrice: 900, unitCost: 600, profit: 300, fulfillment: "preorder", voided: false },
    "products/p1": { name: "Único", fulfillment: "preorder", availability: "pedido" },
    "products_private/p1": { stock: 0, sold: 1, saleCount: 1, saleRevenue: 900, saleRevenueCosted: 900, saleCost: 600 },
  });

  assert.equal(await store.voidSale("s1"), true);
  const priv = writes().find((c) => c[1].path === "products_private/p1");
  assert.deepEqual(priv[2], { stock: 0, sold: 0, soldAt: TS, saleCount: 0, saleRevenue: 0, saleRevenueCosted: 0, saleCost: 0 });
});

test("recalculateSaleCounters: escribe los totales de sales y deja en 0 a quien ya no tiene ventas válidas", async () => {
  reset({
    "sales/s1": { productId: "a", productName: "A", salePrice: 500, unitCost: 400, voided: false },
    "sales/s2": { productId: "a", productName: "A", salePrice: 450, unitCost: 400, voided: false },
    "sales/s3": { productId: "a", productName: "A", salePrice: 9999, unitCost: 1, voided: true },
    "sales/s4": { productId: "b", productName: "B", salePrice: 200, unitCost: null, voided: false },
    "sales/s5": { productId: "c", productName: "C", salePrice: 300, unitCost: 200, voided: true },
    "products_private/a": { cost: 60, stock: 1, sold: 2, saleCount: 99, saleRevenue: 1, saleRevenueCosted: 1, saleCost: 1 },
    "products_private/b": { cost: 60, stock: 1, sold: 1 },
    "products_private/c": { stock: 0, sold: 1, saleCount: 1, saleRevenue: 300, saleRevenueCosted: 300, saleCost: 200 },
    "products_private/d": { cost: 10, stock: 1, sold: 0 },
  });

  assert.deepEqual(await store.recalculateSaleCounters(), { updated: 3 });
  const sets = calls.filter((c) => c[0] === "set");
  const byPath = Object.fromEntries(sets.map((c) => [c[1].path, c]));
  assert.deepEqual(Object.keys(byPath).sort(), ["products_private/a", "products_private/b", "products_private/c"]);
  assert.deepEqual(byPath["products_private/a"][2], { saleCount: 2, saleRevenue: 950, saleRevenueCosted: 950, saleCost: 800 });
  assert.deepEqual(byPath["products_private/a"][3], { merge: true });
  assert.deepEqual(byPath["products_private/b"][2], { saleCount: 1, saleRevenue: 200, saleRevenueCosted: 0, saleCost: 0 });
  assert.deepEqual(byPath["products_private/c"][2], { saleCount: 0, saleRevenue: 0, saleRevenueCosted: 0, saleCost: 0 }, "solo tenía una venta anulada");
  assert.equal(calls.filter((c) => c[0] === "commit").length, 1);
});

test("recalculateSaleCounters: sin ventas ni totales previos no escribe nada", async () => {
  reset({ "products_private/a": { cost: 60, stock: 1, sold: 0 } });
  assert.deepEqual(await store.recalculateSaleCounters(), { updated: 0 });
  assert.equal(calls.filter((c) => c[0] === "set").length, 0);
});

/* ---------- RF-29: apartados ---------- */

test("createReservation: escribe en reservations/<productId>_<phone> con buildReservation y createdAt del servidor", async () => {
  reset();
  const id = await store.createReservation(
    { id: "p1", name: "  Bolsa artesanal  ", catalogId: "perfumes", availability: "disponible" },
    { phone: "55 1234 5678", name: "  Ana  " },
  );
  assert.equal(id, "p1_5512345678");
  const sets = calls.filter((c) => c[0] === "setDoc");
  assert.equal(sets.length, 1);
  assert.equal(sets[0][1].path, "reservations/p1_5512345678");
  assert.deepEqual(sets[0][2], {
    productId: "p1",
    productName: "Bolsa artesanal",
    catalogId: "perfumes",
    phone: "5512345678",
    name: "Ana",
    status: "nuevo",
    consent: true,
    createdAt: TS,
  });
  assert.equal(sets[0].length, 3, "setDoc sin opciones");
});

test("createReservation: sin nombre no incluye name y el catálogo sale de catalogOf aunque sea pedido", async () => {
  reset();
  const id = await store.createReservation(
    { id: "p2", name: "Único", availability: "pedido" },
    { phone: "+52 (55) 1234-5678", name: "   " },
  );
  assert.equal(id, "p2_525512345678");
  const data = calls.find((c) => c[0] === "setDoc")[2];
  assert.deepEqual(data, {
    productId: "p2",
    productName: "Único",
    catalogId: "juguetes",
    phone: "525512345678",
    status: "nuevo",
    consent: true,
    createdAt: TS,
  });
  assert.ok(!("name" in data));
});

test("listReservations: ordena por createdAt desc, limita y trae solo reservations", async () => {
  reset({
    "reservations/p1_551": { productId: "p1", createdAt: 1 },
    "reservations/p1_552": { productId: "p1", createdAt: 3 },
    "reservations/p2_553": { productId: "p2", createdAt: 2 },
    "products/p1": { name: "No entra", createdAt: 99 },
  });

  const items = await store.listReservations({ limit: 2 });
  assert.equal(queries.at(-1).path, "reservations");
  assert.deepEqual(constraint("orderBy")?.args, ["createdAt", "desc"]);
  assert.equal(constraint("limit")?.n, 2);
  assert.deepEqual(items.map((r) => r.id), ["p1_552", "p2_553"]);
  assert.equal(items[0].productId, "p1");
});

test("listReservations: el límite por defecto es 200", async () => {
  reset({ "reservations/p1_551": { productId: "p1", createdAt: 1 } });
  const items = await store.listReservations();
  assert.equal(constraint("limit")?.n, 200);
  assert.equal(items.length, 1);
});

test("updateReservationStatus: actualiza con updateDoc solo el status", async () => {
  reset({ "reservations/p1_5512345678": { productId: "p1", status: "nuevo" } });
  assert.equal(await store.updateReservationStatus("p1_5512345678", "contactado"), true);
  const updates = calls.filter((c) => c[0] === "updateDoc");
  assert.equal(updates.length, 1);
  assert.equal(updates[0][1].path, "reservations/p1_5512345678");
  assert.deepEqual(updates[0][2], { status: "contactado" });
  assert.equal(docs["reservations/p1_5512345678"].status, "contactado");
  for (const status of ["nuevo", "cerrado"]) {
    assert.equal(await store.updateReservationStatus("p1_5512345678", status), true, status);
  }
});

test("updateReservationStatus: estado inválido devuelve false sin escribir", async () => {
  reset({ "reservations/p1_5512345678": { productId: "p1", status: "nuevo" } });
  assert.equal(await store.updateReservationStatus("p1_5512345678", "archivado"), false);
  assert.equal(await store.updateReservationStatus("p1_5512345678", ""), false);
  assert.equal(await store.updateReservationStatus("p1_5512345678", undefined), false);
  assert.equal(await store.updateReservationStatus("p1_5512345678", null), false);
  assert.equal(calls.length, 0);
  assert.equal(docs["reservations/p1_5512345678"].status, "nuevo");
});

test("deleteReservation: borra con deleteDoc el documento indicado", async () => {
  reset({ "reservations/p1_5512345678": { productId: "p1", status: "cerrado" } });
  assert.equal(await store.deleteReservation("p1_5512345678"), true);
  const deletes = calls.filter((c) => c[0] === "deleteDoc");
  assert.equal(deletes.length, 1);
  assert.equal(deletes[0][1].path, "reservations/p1_5512345678");
  assert.ok(!("reservations/p1_5512345678" in docs));
});

test("deleteClosedReservations: borra solo los cerrados y devuelve cuántos", async () => {
  reset({
    "reservations/p1_551": { productId: "p1", status: "cerrado" },
    "reservations/p1_552": { productId: "p1", status: "nuevo" },
    "reservations/p2_553": { productId: "p2", status: "contactado" },
    "reservations/p2_554": { productId: "p2", status: "cerrado" },
  });
  assert.equal(await store.deleteClosedReservations(), 2);
  assert.deepEqual(constraint("where")?.args, ["status", "==", "cerrado"]);
  const deletes = calls.filter((c) => c[0] === "delete");
  assert.deepEqual(deletes.map((c) => c[1].path).sort(), ["reservations/p1_551", "reservations/p2_554"]);
  assert.equal(calls.filter((c) => c[0] === "commit").length, 1);
});

test("deleteClosedReservations: escribe en tandas de 400", async () => {
  const initial = {};
  for (let i = 0; i < 401; i++) initial[`reservations/p${i}_55`] = { productId: `p${i}`, status: "cerrado" };
  reset(initial);
  assert.equal(await store.deleteClosedReservations(), 401);
  assert.equal(calls.filter((c) => c[0] === "delete").length, 401);
  assert.equal(calls.filter((c) => c[0] === "commit").length, 2);
});

test("deleteClosedReservations: sin cerrados no escribe nada", async () => {
  reset({ "reservations/p1_551": { productId: "p1", status: "nuevo" } });
  assert.equal(await store.deleteClosedReservations(), 0);
  assert.equal(calls.filter((c) => c[0] === "delete").length, 0);
  assert.equal(calls.filter((c) => c[0] === "commit").length, 0);
});

test("watchNewReservations: where status nuevo con limit 100 y sin orderBy; added solo tras el primer snapshot", async () => {
  reset({
    "reservations/p1_551": { productId: "p1", phone: "551", status: "nuevo" },
    "reservations/p1_552": { productId: "p1", phone: "552", status: "contactado" },
  });

  const events = [];
  const unsubscribe = store.watchNewReservations((e) => events.push(e));
  assert.equal(typeof unsubscribe, "function", "devuelve la función para cancelar");
  assert.equal(queries.at(-1).path, "reservations");
  assert.deepEqual(constraint("where")?.args, ["status", "==", "nuevo"]);
  assert.equal(constraint("limit")?.n, 100);
  assert.equal(constraint("orderBy"), undefined, "sin orderBy");

  emitSnapshots();
  assert.equal(events.length, 1);
  assert.deepEqual(events[0].items.map((r) => r.id), ["p1_551"], "solo los nuevo");
  assert.deepEqual(events[0].added, [], "el primer snapshot no marca añadidos");

  docs["reservations/p2_553"] = { productId: "p2", phone: "553", status: "nuevo" };
  emitSnapshots();
  assert.equal(events.length, 2);
  assert.deepEqual(events[1].items.map((r) => r.id), ["p1_551", "p2_553"]);
  assert.deepEqual(events[1].added, [{ id: "p2_553", productId: "p2", phone: "553", status: "nuevo" }]);

  emitSnapshots();
  assert.equal(events.length, 3);
  assert.deepEqual(events[2].added, [], "sin cambios no hay añadidos");

  unsubscribe();
  assert.equal(calls.filter((c) => c[0] === "unsubscribe").length, 1);
  docs["reservations/p2_554"] = { productId: "p2", phone: "554", status: "nuevo" };
  emitSnapshots();
  assert.equal(events.length, 3, "cancelada la suscripción ya no avisa");
});

/* ---------- RF-32: contador de vistas ---------- */

test("registerView: setDoc en product_stats/<id> con increment(1) y merge true", async () => {
  reset();
  await store.registerView("p1");
  const sets = calls.filter((c) => c[0] === "setDoc");
  assert.equal(sets.length, 1);
  assert.equal(sets[0][1].path, "product_stats/p1");
  assert.deepEqual(sets[0][2], { views: { __increment: 1 } });
  assert.deepEqual(sets[0][3], { merge: true });
});

test("listTopStats: ordena por views desc, limita y devuelve [{ id, views }]", async () => {
  reset({
    "product_stats/a": { views: 2 },
    "product_stats/b": { views: 20 },
    "product_stats/c": { views: 10 },
    "products/a": { name: "No entra", views: 999 },
  });

  const items = await store.listTopStats(2);
  assert.equal(queries.at(-1).path, "product_stats");
  assert.deepEqual(constraint("orderBy")?.args, ["views", "desc"]);
  assert.equal(constraint("limit")?.n, 2);
  assert.deepEqual(items, [
    { id: "b", views: 20 },
    { id: "c", views: 10 },
  ]);
});

test("listTopStats: el límite por defecto es 6", async () => {
  reset({ "product_stats/a": { views: 1 } });
  const items = await store.listTopStats();
  assert.equal(constraint("limit")?.n, 6);
  assert.deepEqual(items, [{ id: "a", views: 1 }]);
});

test("getProductLite: lee solo products/<id>, sin fotos, y devuelve null si no existe", async () => {
  reset({
    "products/p1": { name: "Alfa", price: 100, availability: "disponible" },
    "products/p1/photos/0": { data: "foto", order: 0 },
    "products_private/p1": { cost: 60, stock: 1, sold: 0 },
  });

  const lite = await store.getProductLite("p1");
  assert.deepEqual(lite, { id: "p1", name: "Alfa", price: 100, availability: "disponible" });
  assert.ok(!("photos" in lite));

  assert.equal(await store.getProductLite("nope"), null);
});

test("getProductLite: no consulta la subcolección de fotos", async () => {
  reset({
    "products/p1": { name: "Alfa", availability: "disponible" },
    "products/p1/photos/0": { data: "foto", order: 0 },
  });
  await store.getProductLite("p1");
  assert.equal(queries.length, 0, "solo getDoc al documento, sin getDocs a photos");
});
