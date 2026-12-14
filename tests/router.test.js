import test from "node:test";
import assert from "node:assert/strict";
import { parseRoute } from "../public/js/router.js";

test("rutas conocidas", () => {
  assert.deepEqual(parseRoute(""), { name: "list" });
  assert.deepEqual(parseRoute("#/"), { name: "list" });
  assert.deepEqual(parseRoute("#/producto/abc%20d"), { name: "detail", id: "abc d" });
  assert.deepEqual(parseRoute("#/c/perfumes"), { name: "catalog", id: "perfumes" });
  assert.deepEqual(parseRoute("#/c/herramientas?x=1"), { name: "catalog", id: "herramientas" });
  assert.deepEqual(parseRoute("#/admin"), { name: "admin" });
});
test("ruta de catálogo sin id es desconocida", () => {
  assert.equal(parseRoute("#/c").name, "notfound");
  assert.equal(parseRoute("#/c/").name, "notfound");
});
test("ruta desconocida", () => assert.equal(parseRoute("#/x/y").name, "notfound"));
