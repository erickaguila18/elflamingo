import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeStock,
  availabilityFor,
  legacyStock,
  resolveStock,
  sellOne,
  undoSale,
  FULFILLMENTS,
  fulfillmentOf,
  sellPreorder,
  undoPreorder,
} from "../public/js/stock.js";

/* ---------- normalizeStock ---------- */

test("normalizeStock acepta enteros >= 0 como número y texto (con espacios)", () => {
  for (const [input, expected] of [
    [0, 0],
    [3, 3],
    ["0", 0],
    ["3", 3],
    [" 3 ", 3],
    ["  10  ", 10],
  ]) {
    assert.equal(normalizeStock(input), expected, `${JSON.stringify(input)} → ${expected}`);
  }
  assert.equal(normalizeStock(" 0 "), 0);
});

test("normalizeStock rechaza decimales, negativos, texto vacío y no numéricos", () => {
  for (const input of [3.5, -1, "-1", "3.5", "3,5", "abc", "1e3", "", "   ", null, undefined, true, false, {}, [], NaN, Infinity]) {
    assert.equal(normalizeStock(input), null, `${JSON.stringify(input)} → null`);
  }
});

/* ---------- availabilityFor ---------- */

test("availabilityFor: stock > 0 disponible; stock 0 con sold > 0 vendido; stock 0 con sold 0 agotado", () => {
  assert.equal(availabilityFor(3, 2), "disponible");
  assert.equal(availabilityFor(1, 0), "disponible");
  assert.equal(availabilityFor(0, 1), "vendido");
  assert.equal(availabilityFor(0, 5), "vendido");
  assert.equal(availabilityFor(0, 0), "agotado");
});

test("availabilityFor tolera valores en texto", () => {
  assert.equal(availabilityFor("2", "0"), "disponible");
  assert.equal(availabilityFor("0", "1"), "vendido");
  assert.equal(availabilityFor("0", "0"), "agotado");
});

/* ---------- legacyStock ---------- */

test("legacyStock: equivalente de los productos antiguos sin stock", () => {
  assert.deepEqual(legacyStock("disponible"), { stock: 1, sold: 0 });
  assert.deepEqual(legacyStock("agotado"), { stock: 0, sold: 0 });
  assert.deepEqual(legacyStock("vendido"), { stock: 0, sold: 1 });
});

test("legacyStock: un estado desconocido o ausente equivale a agotado", () => {
  assert.deepEqual(legacyStock("otro"), { stock: 0, sold: 0 });
  assert.deepEqual(legacyStock(undefined), { stock: 0, sold: 0 });
  assert.deepEqual(legacyStock(null), { stock: 0, sold: 0 });
});

/* ---------- resolveStock ---------- */

test("resolveStock usa priv.stock y priv.sold cuando ambos son válidos", () => {
  const product = { id: "a", availability: "disponible" };
  assert.deepEqual(resolveStock(product, { cost: 60, stock: 3, sold: 2 }), { stock: 3, sold: 2 });
  assert.deepEqual(resolveStock(product, { stock: "0", sold: "4" }), { stock: 0, sold: 4 });
});

test("resolveStock cae en legacyStock si faltan stock/sold o son inválidos", () => {
  assert.deepEqual(resolveStock({ availability: "disponible" }, {}), { stock: 1, sold: 0 });
  assert.deepEqual(resolveStock({ availability: "disponible" }, { cost: 60 }), { stock: 1, sold: 0 });
  assert.deepEqual(resolveStock({ availability: "agotado" }, undefined), { stock: 0, sold: 0 });
  assert.deepEqual(resolveStock({ availability: "vendido" }, { cost: 60 }), { stock: 0, sold: 1 });
  assert.deepEqual(resolveStock({ availability: "disponible" }, { stock: "x", sold: 2 }), { stock: 1, sold: 0 });
  assert.deepEqual(resolveStock({ availability: "vendido" }, { stock: 3, sold: -1 }), { stock: 0, sold: 1 });
  assert.deepEqual(resolveStock({ availability: "agotado" }, { stock: 2.5, sold: 1 }), { stock: 0, sold: 0 });
});

/* ---------- sellOne ---------- */

test("sellOne resta 1 a stock y suma 1 a sold", () => {
  assert.deepEqual(sellOne({ stock: 3, sold: 2 }), { stock: 2, sold: 3 });
  assert.deepEqual(sellOne({ stock: 1, sold: 0 }), { stock: 0, sold: 1 });
});

test("sellOne no se puede con stock 0 ni con datos inválidos", () => {
  assert.equal(sellOne({ stock: 0, sold: 2 }), null);
  assert.equal(sellOne({ stock: 0, sold: 0 }), null);
  assert.equal(sellOne({ stock: "x", sold: 0 }), null);
  assert.equal(sellOne({ stock: 2, sold: -1 }), null);
  assert.equal(sellOne(null), null);
});

/* ---------- undoSale ---------- */

test("undoSale suma 1 a stock y resta 1 a sold", () => {
  assert.deepEqual(undoSale({ stock: 2, sold: 3 }), { stock: 3, sold: 2 });
  assert.deepEqual(undoSale({ stock: 0, sold: 1 }), { stock: 1, sold: 0 });
});

test("undoSale no se puede con sold 0 ni con datos inválidos", () => {
  assert.equal(undoSale({ stock: 3, sold: 0 }), null);
  assert.equal(undoSale({ stock: 0, sold: 0 }), null);
  assert.equal(undoSale({ stock: 3, sold: "x" }), null);
  assert.equal(undoSale({ stock: -1, sold: 1 }), null);
  assert.equal(undoSale(undefined), null);
});

/* ---------- bajo pedido (RF-27) ---------- */

test("FULFILLMENTS es [stock, preorder] y fulfillmentOf solo acepta preorder exacto", () => {
  assert.deepEqual(FULFILLMENTS, ["stock", "preorder"]);
  assert.equal(fulfillmentOf({ fulfillment: "preorder" }), "preorder");
  assert.equal(fulfillmentOf({ fulfillment: "stock" }), "stock");
  assert.equal(fulfillmentOf({}), "stock");
  assert.equal(fulfillmentOf({ fulfillment: "otro" }), "stock");
  assert.equal(fulfillmentOf(null), "stock");
  assert.equal(fulfillmentOf(undefined), "stock");
});

test("availabilityFor con preorder devuelve pedido siempre; sin el tercer argumento sigue RF-17", () => {
  assert.equal(availabilityFor(0, 0, "preorder"), "pedido");
  assert.equal(availabilityFor(3, 2, "preorder"), "pedido");
  assert.equal(availabilityFor(0, 5, "preorder"), "pedido");
  assert.equal(availabilityFor(1, 0, "stock"), "disponible");
  assert.equal(availabilityFor(0, 1), "vendido");
  assert.equal(availabilityFor(0, 0, "otro"), "agotado");
});

test("sellPreorder no cambia existencias (stock 0) y suma 1 a sold", () => {
  assert.deepEqual(sellPreorder({ sold: 0 }), { stock: 0, sold: 1 });
  assert.deepEqual(sellPreorder({ sold: 4 }), { stock: 0, sold: 5 });
  assert.deepEqual(sellPreorder({ stock: 9, sold: 2 }), { stock: 0, sold: 3 });
});

test("undoPreorder resta 1 a sold sin devolver existencias; con sold 0 devuelve null", () => {
  assert.deepEqual(undoPreorder({ sold: 3 }), { stock: 0, sold: 2 });
  assert.deepEqual(undoPreorder({ sold: 1 }), { stock: 0, sold: 0 });
  assert.equal(undoPreorder({ sold: 0 }), null);
  assert.equal(undoPreorder({ sold: "x" }), null);
  assert.equal(undoPreorder(undefined), null);
});
