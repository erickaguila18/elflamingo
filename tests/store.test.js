import test, { mock } from "node:test";
import assert from "node:assert/strict";

// Mockea firebase.js antes de importar store.js (sin red ni SDK).
const TS = "__SERVER_TIMESTAMP__"; // centinela de serverTimestamp()

let calls = [];
let queries = [];
let docs = {};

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
  const filter = constraints.find((c) => c.type === "where");
  if (filter) list = list.filter((d) => d.data()[filter.args[0]] === filter.args[2]);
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

const firestoreStub = {
  collection,
  doc,
  getDocs: async (ref) => {
    const list = readDocs(ref);
    return { docs: list, forEach: (fn) => list.forEach(fn) };
  },
  getDoc: async (ref) => snapshot(ref),
  getCountFromServer: async (ref) => ({ data: () => ({ count: readDocs(ref).length }) }),
  setDoc: async () => {},
  writeBatch: () => fakeBatch(),
  runTransaction: async (_db, fn) => fn(fakeTx),
  query,
  where,
  orderBy,
  startAfter,
  limit,
  serverTimestamp: () => TS,
  deleteField: () => "__DELETE_FIELD__",
};

await mock.module(new URL("../public/js/firebase.js", import.meta.url).href, {
  namedExports: {
    db: { __fake: "db" },
    fsM: firestoreStub,
    ...firestoreStub,
  },
});

const store = await import("../public/js/store.js");

const reset = (initial = {}) => { calls = []; queries = []; docs = { ...initial }; };
const writes = () => calls.filter((c) => c[0] === "tx.set");
const PRODUCT_KEYS = ["availability", "updatedAt"];

test("sellOne: transacción; resta stock, suma sold y deriva la disponibilidad", async () => {
  reset({
    "products/p1": { availability: "disponible" },
    "products_private/p1": { cost: 60, stock: 2, sold: 1 },
  });

  const ok = await store.sellOne("p1");
  assert.equal(ok, true);

  const list = writes();
  assert.equal(list.length, 2, "escribe los dos documentos");
  const product = list.find((c) => c[1].path === "products/p1");
  const priv = list.find((c) => c[1].path === "products_private/p1");
  assert.ok(product && priv, "products y products_private");

  assert.deepEqual(Object.keys(product[2]).sort(), PRODUCT_KEYS.sort());
  assert.deepEqual(product[2], { availability: "disponible", updatedAt: TS });
  assert.deepEqual(product[3], { merge: true });
  assert.deepEqual(priv[2], { stock: 1, sold: 2, soldAt: TS });
  assert.deepEqual(priv[3], { merge: true });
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

test("undoOne: transacción; suma stock, resta sold y vuelve a disponible", async () => {
  reset({
    "products/p1": { availability: "vendido" },
    "products_private/p1": { cost: 60, stock: 0, sold: 2 },
  });

  assert.equal(await store.undoOne("p1"), true);
  const product = writes().find((c) => c[1].path === "products/p1");
  const priv = writes().find((c) => c[1].path === "products_private/p1");
  assert.deepEqual(product[2], { availability: "disponible", updatedAt: TS });
  assert.deepEqual(priv[2], { stock: 1, sold: 1, soldAt: TS });
});

test("undoOne: con sold 0 devuelve false sin escribir", async () => {
  reset({
    "products/p1": { availability: "disponible" },
    "products_private/p1": { cost: 60, stock: 2, sold: 0 },
  });

  assert.equal(await store.undoOne("p1"), false);
  assert.equal(calls.length, 0);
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

test("listPrivate: devuelve {id: {cost, stock, sold}} y listCosts sigue siendo alias", async () => {
  reset({
    "products_private/a": { cost: 60, stock: 3, sold: 2 },
    "products_private/b": { cost: 150, stock: 0, sold: 1 },
  });

  const expected = {
    a: { cost: 60, stock: 3, sold: 2 },
    b: { cost: 150, stock: 0, sold: 1 },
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
