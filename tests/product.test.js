import test from "node:test";
import assert from "node:assert/strict";
import { buildProduct } from "../public/js/product.js";

const fields = {
  name: "  Bolsa tejida  ",
  description: "  Hecha a mano  ",
  price: "350",
  cost: "150",
  stock: "3",
};

test("recorta name y description y convierte price/cost con parsePrice", () => {
  assert.deepEqual(buildProduct(fields), {
    data: { name: "Bolsa tejida", description: "Hecha a mano", price: 350, fulfillment: "stock" },
    cost: 150,
    stock: 3,
  });
});

test("price y cost aceptan formato de moneda como en el formulario", () => {
  const r = buildProduct({ ...fields, price: "$1,250.50", cost: "$800" });
  assert.equal(r.data.price, 1250.5);
  assert.equal(r.cost, 800);
});

test("price o cost vacío/inválido queda NaN", () => {
  const empty = buildProduct({ ...fields, price: "", cost: "" });
  assert.ok(Number.isNaN(empty.data.price));
  assert.ok(Number.isNaN(empty.cost));
  const bad = buildProduct({ ...fields, price: "abc", cost: "abc" });
  assert.ok(Number.isNaN(bad.data.price));
  assert.ok(Number.isNaN(bad.cost));
});

test("name y description solo sin espacios sobrantes, sin tocar el resto", () => {
  const r = buildProduct({ ...fields, name: "\tNombre\n con  espacios ", description: "  línea\n\nsigue  " });
  assert.equal(r.data.name, "Nombre\n con  espacios");
  assert.equal(r.data.description, "línea\n\nsigue");
});

test("existencias: entero ≥ 0; vacío al crear equivale a 1", () => {
  assert.equal(buildProduct({ ...fields, stock: "0" }).stock, 0);
  assert.equal(buildProduct({ ...fields, stock: 0 }).stock, 0);
  assert.equal(buildProduct({ ...fields, stock: "12" }).stock, 12);
  assert.equal(buildProduct({ ...fields, stock: "" }).stock, 1);
  assert.equal(buildProduct({ ...fields, stock: undefined }).stock, 1);
  assert.equal(buildProduct({ ...fields, stock: "  " }).stock, 1);
});

test("existencias inválidas quedan null para que validateProduct las rechace", () => {
  for (const stock of ["2.5", "-1", "abc", 2.5, -3]) {
    assert.equal(buildProduct({ ...fields, stock }).stock, null, `stock inválido: ${String(stock)}`);
  }
});

test("data no incluye cost ni availability (precios privados y estado derivado)", () => {
  const r = buildProduct(fields);
  assert.ok(!("cost" in r.data));
  assert.ok(!("availability" in r.data));
  assert.deepEqual(Object.keys(r.data).sort(), ["description", "fulfillment", "name", "price"]);
  assert.deepEqual(Object.keys(r).sort(), ["cost", "data", "stock"]);
});

test("incluye catalogId cuando viene en los campos", () => {
  const r = buildProduct({ ...fields, catalogId: "  perfumes  " });
  assert.equal(r.data.catalogId, "perfumes");
  assert.deepEqual(Object.keys(r.data).sort(), ["catalogId", "description", "fulfillment", "name", "price"]);
});

test("RF-27 preorder: fields.preorder true → fulfillment preorder, price/cost null si vacíos, stock 0", () => {
  const r = buildProduct({ name: "  Único  ", description: "", price: "", cost: "", stock: "5", preorder: true });
  assert.deepEqual(r, {
    data: { name: "Único", description: "", price: null, fulfillment: "preorder" },
    cost: null,
    stock: 0,
  });
  const r2 = buildProduct({ name: "Único", price: undefined, cost: null, preorder: true, catalogId: "perfumes" });
  assert.equal(r2.data.price, null);
  assert.equal(r2.cost, null);
  assert.equal(r2.stock, 0);
  assert.equal(r2.data.fulfillment, "preorder");
});

test("RF-27 preorder: si precio o costo vienen con valor se conservan parseados", () => {
  const r = buildProduct({ ...fields, preorder: true, price: "$350", cost: "150" });
  assert.equal(r.data.price, 350);
  assert.equal(r.cost, 150);
  assert.equal(r.stock, 0);
});

test("RF-27 normal: preorder false/ausente → fulfillment stock", () => {
  assert.equal(buildProduct({ ...fields, preorder: false }).data.fulfillment, "stock");
  assert.equal(buildProduct(fields).data.fulfillment, "stock");
});

test("acepta catalogId como segundo argumento y no incluye vacíos", () => {
  assert.equal(buildProduct(fields, "herramientas").data.catalogId, "herramientas");
  assert.ok(!("catalogId" in buildProduct({ ...fields, catalogId: "   " }).data));
  assert.ok(!("catalogId" in buildProduct({ ...fields, catalogId: "" }).data));
});
