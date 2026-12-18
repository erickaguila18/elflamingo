import test from "node:test";
import assert from "node:assert/strict";
import { validateProduct, parsePrice, margin, AVAILABILITY, MAX_PHOTO_BYTES, MAX_ORIGINAL_BYTES, validatePhotos } from "../public/js/validation.js";

const ok = { name: "Bolsa tejida", description: "Hecha a mano", price: 350, cost: 150, stock: 2 };

test("producto válido con 1 a 4 fotos", () => {
  for (const n of [1, 2, 3, 4]) assert.equal(validateProduct(ok, n).valid, true);
});
test("rechaza 0 y 5 fotografías", () => {
  assert.ok(validateProduct(ok, 0).errors.photos);
  assert.ok(validateProduct(ok, 5).errors.photos);
});
test("rechaza nombre corto, precio <= 0 y costo inválido", () => {
  const r = validateProduct({ ...ok, name: "a", price: 0, cost: NaN }, 1);
  assert.ok(r.errors.name && r.errors.price && r.errors.cost);
});
test("la disponibilidad ya no la elige el admin: no se valida availability", () => {
  assert.equal(validateProduct({ ...ok, availability: "quizá" }, 1).valid, true);
  assert.equal(validateProduct({ ...ok, availability: "vendido" }, 1).valid, true);
});

test("AVAILABILITY sigue disponible para las vistas públicas", () => {
  assert.deepEqual(AVAILABILITY, ["disponible", "agotado", "vendido", "pedido"]);
});

const preorder = { name: "Pedido especial", description: "", fulfillment: "preorder" };

test("RF-27 preorder: no exige precio, costo ni existencias (vacíos válidos)", () => {
  assert.equal(validateProduct(preorder, 1).valid, true);
  assert.equal(validateProduct({ ...preorder, price: null, cost: null, stock: null }, 1).valid, true);
  assert.equal(validateProduct({ ...preorder, price: "", cost: "", stock: "" }, 1).valid, true);
  assert.equal(validateProduct({ ...preorder, price: undefined, cost: undefined, stock: undefined }, 2).valid, true);
  assert.ok(validateProduct({ ...preorder, price: 0, cost: 0, stock: 0 }, 1).errors.price, "precio 0 con valor presente sigue siendo inválido si no es vacío");
});

test("RF-27 preorder: si precio, costo o existencias vienen con valor deben ser válidos", () => {
  assert.equal(validateProduct({ ...preorder, price: 350, cost: 150, stock: 2 }, 1).valid, true);
  const r = validateProduct({ ...preorder, price: 0, cost: -1, stock: "2.5" }, 1);
  assert.ok(r.errors.price && r.errors.cost && r.errors.stock);
  assert.ok(validateProduct({ ...preorder, price: "abc" }, 1).errors.price);
});

test("RF-27 preorder: sigue exigiendo nombre y fotos", () => {
  const r = validateProduct({ ...preorder, name: "a" }, 0);
  assert.ok(r.errors.name && r.errors.photos);
  assert.ok(validateProduct({ ...preorder, name: "Ok nombre" }, 5).errors.photos);
});

test("existencias: acepta enteros ≥ 0 y rechaza vacío, decimales, negativos y texto", () => {
  for (const stock of [0, 1, 12, "0", "12"]) {
    assert.equal(validateProduct({ ...ok, stock }, 1).valid, true, `stock válido: ${String(stock)}`);
  }
  for (const stock of [undefined, null, "", "  ", "2.5", 2.5, -1, "-1", "abc", NaN]) {
    const r = validateProduct({ ...ok, stock }, 1);
    assert.equal(r.valid, false, `stock inválido: ${String(stock)}`);
    assert.equal(r.errors.stock, "Las existencias deben ser un número entero de 0 o más.");
  }
});

test("catalogId es opcional y, si viene, debe ser un id válido", () => {
  assert.equal(validateProduct(ok, 1).valid, true);
  assert.equal(validateProduct({ ...ok, catalogId: "perfumes" }, 1).valid, true);
  assert.equal(validateProduct({ ...ok, catalogId: "herramientas-2" }, 1).valid, true);
  assert.equal(validateProduct({ ...ok, catalogId: null }, 1).valid, true);

  for (const catalogId of ["", "Perfumes", "con espacio", "a".repeat(41), "ñandú", 42]) {
    const r = validateProduct({ ...ok, catalogId }, 1);
    assert.equal(r.valid, false, `catalogId inválido: ${String(catalogId)}`);
    assert.equal(r.errors.catalogId, "Elige un catálogo.");
  }
});
test("parsePrice limpia símbolos y rechaza vacío", () => {
  assert.equal(parsePrice("$1,250.50"), 1250.5);
  assert.ok(Number.isNaN(parsePrice("")));
  assert.ok(Number.isNaN(parsePrice("abc")));
});
test("margin calcula porcentaje", () => {
  assert.equal(margin(200, 150), 25);
  assert.equal(margin(0, 10), null);
});

test("RF-22: constantes de tamaño de fotos", () => {
  assert.equal(MAX_PHOTO_BYTES, 700000);
  assert.equal(MAX_ORIGINAL_BYTES, 20000000);
});

test("RF-22: validatePhotos acepta fotos dentro del límite y lista vacía", () => {
  const ok = "data:image/jpeg;base64," + "A".repeat(1000);
  const exact = "data:image/jpeg;base64," + "A".repeat(933334); // 700000 bytes
  assert.deepEqual(validatePhotos([ok, exact]), { valid: true, error: "" });
  assert.deepEqual(validatePhotos([]), { valid: true, error: "" });
});

test("RF-22: validatePhotos rechaza una foto que excede 700 KB e indica cuál", () => {
  const ok = "data:image/jpeg;base64," + "A".repeat(1000);
  const tooBig = "data:image/jpeg;base64," + "A".repeat(933338); // 700003 bytes
  const res = validatePhotos([ok, tooBig]);
  assert.equal(res.valid, false);
  assert.match(res.error, /foto 2/i);
  assert.match(res.error, /700 KB/);
});
