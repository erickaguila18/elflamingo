import test from "node:test";
import assert from "node:assert/strict";
import { parseRoute, ADMIN_TABS } from "../public/js/router.js";

test("rutas conocidas", () => {
  assert.deepEqual(parseRoute(""), { name: "list" });
  assert.deepEqual(parseRoute("#/"), { name: "list" });
  assert.deepEqual(parseRoute("#/producto/abc%20d"), { name: "detail", id: "abc d" });
  assert.deepEqual(parseRoute("#/c/perfumes"), { name: "catalog", id: "perfumes" });
  assert.deepEqual(parseRoute("#/c/herramientas?x=1"), { name: "catalog", id: "herramientas" });
  assert.deepEqual(parseRoute("#/admin"), { name: "admin", tab: "resumen" });
});

test("pestañas del panel admin", () => {
  assert.deepEqual(ADMIN_TABS, ["resumen", "crear", "inventario", "apartados", "ventas", "catalogos", "sitio"]);
  assert.deepEqual(parseRoute("#/admin/apartados"), { name: "admin", tab: "apartados" });
  for (const tab of ADMIN_TABS) {
    assert.deepEqual(parseRoute(`#/admin/${tab}`), { name: "admin", tab });
  }
  assert.deepEqual(parseRoute("#/admin/resumen"), { name: "admin", tab: "resumen" });
  assert.deepEqual(parseRoute("#/admin/crear?x=1"), { name: "admin", tab: "crear" });
  assert.deepEqual(parseRoute("#/admin/desconocida"), { name: "admin", tab: "resumen" });
  assert.deepEqual(parseRoute("#/admin/"), { name: "admin", tab: "resumen" });
});
test("ruta de catálogo sin id es desconocida", () => {
  assert.equal(parseRoute("#/c").name, "notfound");
  assert.equal(parseRoute("#/c/").name, "notfound");
});
test("ruta desconocida", () => assert.equal(parseRoute("#/x/y").name, "notfound"));
