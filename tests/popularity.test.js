import test from "node:test";
import assert from "node:assert/strict";
import {
  TOP_COUNT,
  MIN_VIEWS,
  VIEW_DELAY_MS,
  TOP_ADMIN_COUNT,
  shouldCountView,
  markViewed,
  pickTop,
} from "../public/js/popularity.js";

/* ---------- storage falso ---------- */
function fakeStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem(k) { return data.has(k) ? data.get(k) : null; },
    setItem(k, v) { data.set(k, String(v)); },
    removeItem(k) { data.delete(k); },
    data,
  };
}
const throwingStorage = {
  getItem() { throw new Error("sessionStorage no disponible"); },
  setItem() { throw new Error("sessionStorage no disponible"); },
};

/* ---------- constantes ---------- */
test("las constantes tienen los valores pedidos", () => {
  assert.equal(TOP_COUNT, 3);
  assert.equal(MIN_VIEWS, 3);
  assert.equal(VIEW_DELAY_MS, 2000);
  assert.equal(TOP_ADMIN_COUNT, 5);
});

/* ---------- shouldCountView ---------- */
test("shouldCountView: true si aún no se contó en esta sesión", () => {
  assert.equal(shouldCountView(fakeStorage(), "p1", false), true);
  assert.equal(shouldCountView(fakeStorage(), "p1", undefined), true);
  assert.equal(shouldCountView(fakeStorage(), "p1"), true);
});

test("shouldCountView: false si ya se contó este producto en esta sesión", () => {
  const s = fakeStorage({ "elflamingo.viewed": JSON.stringify(["p1", "p2"]) });
  assert.equal(shouldCountView(s, "p1", false), false);
  assert.equal(shouldCountView(s, "p2", false), false);
  assert.equal(shouldCountView(s, "p3", false), true);
});

test("shouldCountView: false siempre que hay admin con sesión, aunque no se haya contado", () => {
  assert.equal(shouldCountView(fakeStorage(), "p1", true), false);
  const s = fakeStorage({ "elflamingo.viewed": "[]" });
  assert.equal(shouldCountView(s, "p1", true), false);
});

test("shouldCountView: si el storage falla devuelve true (y no lanza)", () => {
  assert.doesNotThrow(() => shouldCountView(throwingStorage, "p1", false));
  assert.equal(shouldCountView(throwingStorage, "p1", false), true);
  assert.equal(shouldCountView(null, "p1", false), true);
  assert.equal(shouldCountView(undefined, "p1", false), true);
});

test("shouldCountView: con admin devuelve false incluso si el storage falla", () => {
  assert.equal(shouldCountView(throwingStorage, "p1", true), false);
  assert.equal(shouldCountView(null, "p1", true), false);
});

test("shouldCountView: JSON corrupto o que no es lista se trata como no contado", () => {
  for (const raw of ["{oops", "{}", "42", '"p1"', "null"]) {
    const s = fakeStorage({ "elflamingo.viewed": raw });
    assert.equal(shouldCountView(s, "p1", false), true, raw);
  }
});

/* ---------- markViewed ---------- */
test("markViewed: agrega el producto a la lista JSON de la sesión", () => {
  const s = fakeStorage();
  markViewed(s, "p1");
  assert.deepEqual(JSON.parse(s.data.get("elflamingo.viewed")), ["p1"]);
  markViewed(s, "p2");
  assert.deepEqual(JSON.parse(s.data.get("elflamingo.viewed")), ["p1", "p2"]);
  // tras marcar, ya no se cuenta otra vez
  assert.equal(shouldCountView(s, "p1", false), false);
  assert.equal(shouldCountView(s, "p3", false), true);
});

test("markViewed: es idempotente (marcar dos veces no duplica)", () => {
  const s = fakeStorage();
  markViewed(s, "p1");
  markViewed(s, "p1");
  markViewed(s, "p1");
  assert.deepEqual(JSON.parse(s.data.get("elflamingo.viewed")), ["p1"]);
});

test("markViewed: conserva los productos ya marcados y tolera JSON corrupto", () => {
  const s = fakeStorage({ "elflamingo.viewed": JSON.stringify(["p0"]) });
  markViewed(s, "p1");
  assert.deepEqual(JSON.parse(s.data.get("elflamingo.viewed")), ["p0", "p1"]);

  const broken = fakeStorage({ "elflamingo.viewed": "{oops" });
  assert.doesNotThrow(() => markViewed(broken, "p1"));
  assert.deepEqual(JSON.parse(broken.data.get("elflamingo.viewed")), ["p1"]);
});

test("markViewed: tolera storage que falla o nulo sin lanzar", () => {
  assert.doesNotThrow(() => markViewed(throwingStorage, "p1"));
  assert.doesNotThrow(() => markViewed(null, "p1"));
  assert.doesNotThrow(() => markViewed(undefined, "p1"));
});

/* ---------- pickTop ---------- */
const prod = (id, name, availability = "disponible") => ({ id, name, availability });

test("pickTop: ejemplo 20, 10 y 2 con mínimo 3 muestra solo los dos primeros", () => {
  const products = [prod("a", "Alfa"), prod("b", "Beta"), prod("c", "Gamma")];
  const stats = [
    { id: "a", views: 20 },
    { id: "b", views: 10 },
    { id: "c", views: 2 },
  ];
  const top = pickTop(stats, products);
  assert.equal(top.length, 2);
  assert.deepEqual(top.map((t) => t.product.id), ["a", "b"]);
  assert.deepEqual(top.map((t) => t.views), [20, 10]);
  assert.deepEqual(top.map((t) => t.rank), [1, 2]);
  assert.equal(top[0].product, products[0]);
});

test("pickTop: un producto vendido no se muestra aunque tenga muchas vistas", () => {
  const products = [prod("a", "Alfa", "vendido"), prod("b", "Beta"), prod("c", "Gamma", "pedido")];
  const stats = [
    { id: "a", views: 100 },
    { id: "b", views: 5 },
    { id: "c", views: 4 },
  ];
  const top = pickTop(stats, products);
  assert.deepEqual(top.map((t) => t.product.id), ["b", "c"], "vendido fuera; disponible y pedido sí");
});

test("pickTop: solo entran disponible y pedido (agotado y otros quedan fuera)", () => {
  const products = [
    prod("a", "Alfa", "agotado"),
    prod("b", "Beta", "vendido"),
    prod("c", "Gamma", "otra"),
    prod("d", "Delta"),
    prod("e", "Épsilon", "pedido"),
  ];
  const stats = products.map((p) => ({ id: p.id, views: 50 }));
  const top = pickTop(stats, products);
  assert.deepEqual(top.map((t) => t.product.id), ["d", "e"]);
});

test("pickTop: ordena por vistas descendente con TOP_COUNT por defecto (3)", () => {
  const products = [prod("a", "Alfa"), prod("b", "Beta"), prod("c", "Gamma"), prod("d", "Delta"), prod("e", "Épsilon")];
  const stats = [
    { id: "e", views: 3 },
    { id: "d", views: 40 },
    { id: "c", views: 30 },
    { id: "b", views: 20 },
    { id: "a", views: 10 },
  ];
  const top = pickTop(stats, products);
  assert.deepEqual(top.map((t) => t.product.id), ["d", "c", "b"]);
  assert.deepEqual(top.map((t) => t.rank), [1, 2, 3]);
});

test("pickTop: el empate en vistas se resuelve por nombre", () => {
  const products = [prod("a", "Zorro"), prod("b", "Ábaco"), prod("c", "Mesa")];
  const stats = [
    { id: "a", views: 10 },
    { id: "b", views: 10 },
    { id: "c", views: 10 },
  ];
  const top = pickTop(stats, products);
  assert.deepEqual(top.map((t) => t.product.name), ["Ábaco", "Mesa", "Zorro"]);
});

test("pickTop: respeta count y minViews personalizados (p. ej. el Resumen admin con 5)", () => {
  const products = [prod("a", "Alfa"), prod("b", "Beta"), prod("c", "Gamma"), prod("d", "Delta")];
  const stats = [
    { id: "a", views: 10 },
    { id: "b", views: 9 },
    { id: "c", views: 2 },
    { id: "d", views: 1 },
  ];
  assert.deepEqual(pickTop(stats, products, { count: TOP_ADMIN_COUNT, minViews: 1 }).map((t) => t.product.id), ["a", "b", "c", "d"]);
  assert.deepEqual(pickTop(stats, products, { count: 1 }).map((t) => t.product.id), ["a"]);
  assert.deepEqual(pickTop(stats, products, { minViews: 10 }).map((t) => t.product.id), ["a"]);
  assert.deepEqual(pickTop(stats, products, { count: 0 }), []);
});

test("pickTop: ignora estadísticas sin producto y productos sin estadísticas", () => {
  const products = [prod("a", "Alfa"), prod("b", "Beta")];
  const stats = [
    { id: "fantasma", views: 999 },
    { id: "a", views: 5 },
  ];
  const top = pickTop(stats, products);
  assert.deepEqual(top.map((t) => t.product.id), ["a"]);
});

test("pickTop: views en el mínimo exacto entran; por debajo no", () => {
  const products = [prod("a", "Alfa"), prod("b", "Beta")];
  const stats = [
    { id: "a", views: 3 },
    { id: "b", views: 2 },
  ];
  assert.deepEqual(pickTop(stats, products).map((t) => t.product.id), ["a"]);
});

test("pickTop: sin candidatos devuelve [] (la sección no aparece)", () => {
  assert.deepEqual(pickTop([], []), []);
  assert.deepEqual(pickTop([{ id: "a", views: 1 }], [prod("a", "Alfa")]), []);
  assert.deepEqual(pickTop(null, null), []);
  assert.deepEqual(pickTop(undefined, undefined), []);
});

test("pickTop: ignora vistas no numéricas o no finitas", () => {
  const products = [prod("a", "Alfa"), prod("b", "Beta"), prod("c", "Gamma"), prod("d", "Delta")];
  const stats = [
    { id: "a", views: "muchas" },
    { id: "b", views: NaN },
    { id: "c", views: Infinity },
    { id: "d", views: 5 },
  ];
  assert.deepEqual(pickTop(stats, products).map((t) => t.product.id), ["d"]);
});

test("pickTop: no muta la entrada", () => {
  const products = [prod("b", "Beta"), prod("a", "Alfa")];
  const stats = [
    { id: "a", views: 5 },
    { id: "b", views: 50 },
  ];
  const statsCopy = stats.map((s) => ({ ...s }));
  const productsCopy = products.map((p) => ({ ...p }));
  pickTop(stats, products);
  assert.deepEqual(stats, statsCopy);
  assert.deepEqual(products, productsCopy);
});
