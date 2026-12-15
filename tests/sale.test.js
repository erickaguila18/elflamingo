import test from "node:test";
import assert from "node:assert/strict";
import { saleWrite, stockWrite } from "../public/js/sale.js";

// La forma del payload no debe depender del valor de ts.
const FALSY = [undefined, null, false, 0, "", NaN];

const PRODUCT_KEYS = ["availability", "updatedAt"];
const NEVER_IN_PRODUCT = [
  "name",
  "description",
  "price",
  "thumb",
  "photos",
  "fotos",
  "photoCount",
  "createdAt",
  "cost",
  "stock",
  "sold",
  "soldAt",
];

function assertSameValue(actual, expected, msg) {
  assert.ok(Object.is(actual, expected), msg ?? `esperado ${String(expected)}, recibido ${String(actual)}`);
}

function assertPublicProduct(product, availability, ts) {
  assert.deepEqual(Object.keys(product).sort(), [...PRODUCT_KEYS].sort(), "product solo tiene availability y updatedAt");
  assert.equal(product.availability, availability);
  assertSameValue(product.updatedAt, ts, "updatedAt debe ser exactamente ts");
  for (const key of NEVER_IN_PRODUCT) {
    assert.ok(!(key in product), `no debe haber ${key} en product`);
  }
}

/* ---------- saleWrite ---------- */

test("saleWrite: disponibilidad derivada de stock/sold y piezas en priv con soldAt", () => {
  assert.deepEqual(saleWrite({ stock: 3, sold: 2 }, "ts"), {
    product: { availability: "disponible", updatedAt: "ts" },
    priv: { stock: 3, sold: 2, soldAt: "ts" },
  });
  assert.deepEqual(saleWrite({ stock: 1, sold: 0 }, "ts"), {
    product: { availability: "disponible", updatedAt: "ts" },
    priv: { stock: 1, sold: 0, soldAt: "ts" },
  });
  assert.deepEqual(saleWrite({ stock: 0, sold: 1 }, "ts"), {
    product: { availability: "vendido", updatedAt: "ts" },
    priv: { stock: 0, sold: 1, soldAt: "ts" },
  });
  assert.deepEqual(saleWrite({ stock: 0, sold: 0 }, "ts"), {
    product: { availability: "agotado", updatedAt: "ts" },
    priv: { stock: 0, sold: 0, soldAt: "ts" },
  });
});

test("saleWrite: el producto público nunca recibe stock, sold ni soldAt", () => {
  for (const ts of FALSY) {
    const { product, priv } = saleWrite({ stock: 2, sold: 5 }, ts);
    assertPublicProduct(product, "disponible", ts);
    assert.deepEqual(Object.keys(priv).sort(), ["sold", "soldAt", "stock"]);
    assert.equal(priv.stock, 2);
    assert.equal(priv.sold, 5);
    assertSameValue(priv.soldAt, ts, "soldAt debe ser exactamente ts");
  }
});

/* ---------- stockWrite ---------- */

test("stockWrite: guarda stock y sold sin tocar soldAt", () => {
  assert.deepEqual(stockWrite(3, 2, "ts"), {
    product: { availability: "disponible", updatedAt: "ts" },
    priv: { stock: 3, sold: 2 },
  });
  assert.deepEqual(stockWrite(0, 0, "ts"), {
    product: { availability: "agotado", updatedAt: "ts" },
    priv: { stock: 0, sold: 0 },
  });
  assert.deepEqual(stockWrite(0, 4, "ts"), {
    product: { availability: "vendido", updatedAt: "ts" },
    priv: { stock: 0, sold: 4 },
  });
});

test("stockWrite: el producto público no recibe piezas y priv no toca soldAt", () => {
  for (const ts of FALSY) {
    const { product, priv } = stockWrite(5, 1, ts);
    assertPublicProduct(product, "disponible", ts);
    assert.deepEqual(Object.keys(priv).sort(), ["sold", "stock"]);
    assert.equal(priv.stock, 5);
    assert.equal(priv.sold, 1);
    assert.ok(!("soldAt" in priv), "soldAt no se toca");
  }
});
