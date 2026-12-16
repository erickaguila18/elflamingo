import test from "node:test";
import assert from "node:assert/strict";
import {
  PAGE_SIZE,
  defaultCatalogId,
  effectiveCatalogId,
  needsFullLoad,
  mergePage,
  nextShown,
  missingCatalog,
} from "../public/js/paging.js";

const CATALOGS = [
  { id: "juguetes", name: "Juguetes", order: 1 },
  { id: "perfumes", name: "Perfumes", order: 2 },
];

/* ---------- PAGE_SIZE ---------- */

test("PAGE_SIZE es 12", () => {
  assert.equal(PAGE_SIZE, 12);
});

/* ---------- defaultCatalogId ---------- */

test("defaultCatalogId devuelve el id del primer catálogo", () => {
  assert.equal(defaultCatalogId(CATALOGS), "juguetes");
});

test("defaultCatalogId devuelve \"\" sin catálogos o con una lista inválida", () => {
  assert.equal(defaultCatalogId([]), "");
  assert.equal(defaultCatalogId(null), "");
  assert.equal(defaultCatalogId(undefined), "");
  assert.equal(defaultCatalogId("juguetes"), "");
});

test("defaultCatalogId devuelve \"\" si el primero no tiene id válido", () => {
  assert.equal(defaultCatalogId([{}]), "");
  assert.equal(defaultCatalogId([{ id: "   " }]), "");
  assert.equal(defaultCatalogId([{ id: 42 }]), "");
});

/* ---------- effectiveCatalogId ---------- */

test("effectiveCatalogId usa el primer catálogo cuando no se ha elegido", () => {
  assert.equal(effectiveCatalogId({ catalogId: null }, CATALOGS), "juguetes");
  assert.equal(effectiveCatalogId({}, CATALOGS), "juguetes");
  assert.equal(effectiveCatalogId(null, CATALOGS), "juguetes");
});

test("effectiveCatalogId respeta Todos (\"\") y el catálogo elegido", () => {
  assert.equal(effectiveCatalogId({ catalogId: "" }, CATALOGS), "");
  assert.equal(effectiveCatalogId({ catalogId: "perfumes" }, CATALOGS), "perfumes");
});

/* ---------- needsFullLoad ---------- */

const withFilters = (overrides = {}) => ({
  q: "",
  catalogId: null,
  minPrice: null,
  maxPrice: null,
  sort: "recent",
  hideSold: false,
  ...overrides,
});

test("needsFullLoad es false con los filtros por defecto y con solo catálogo", () => {
  assert.equal(needsFullLoad(withFilters()), false);
  assert.equal(needsFullLoad(withFilters({ catalogId: "perfumes" })), false);
  assert.equal(needsFullLoad(null), false);
});

test("needsFullLoad es true con texto de búsqueda", () => {
  assert.equal(needsFullLoad(withFilters({ q: "cafe" })), true);
  assert.equal(needsFullLoad(withFilters({ q: "  " })), false, "solo espacios no cuenta");
});

test("needsFullLoad es true con precio mínimo o máximo, incluido 0", () => {
  assert.equal(needsFullLoad(withFilters({ minPrice: 0 })), true);
  assert.equal(needsFullLoad(withFilters({ minPrice: 100 })), true);
  assert.equal(needsFullLoad(withFilters({ maxPrice: 0 })), true);
  assert.equal(needsFullLoad(withFilters({ maxPrice: 250 })), true);
});

test("needsFullLoad es true con orden distinto de recent", () => {
  assert.equal(needsFullLoad(withFilters({ sort: "price-asc" })), true);
  assert.equal(needsFullLoad(withFilters({ sort: "price-desc" })), true);
  assert.equal(needsFullLoad(withFilters({ sort: "name" })), true);
  assert.equal(needsFullLoad(withFilters({ sort: "recent" })), false);
});

test("needsFullLoad es true con ocultar vendidos", () => {
  assert.equal(needsFullLoad(withFilters({ hideSold: true })), true);
  assert.equal(needsFullLoad(withFilters({ hideSold: false })), false);
});

/* ---------- mergePage ---------- */

test("mergePage une las páginas y descarta ids duplicados", () => {
  const state = { items: [{ id: "a" }, { id: "b" }], cursor: "c1", done: false };
  const result = { items: [{ id: "b" }, { id: "c" }], cursor: "c2", done: false };
  assert.deepEqual(mergePage(state, result), {
    items: [{ id: "a" }, { id: "b" }, { id: "c" }],
    cursor: "c2",
    done: false,
  });
});

test("mergePage parte de un estado vacío y toma cursor y done del resultado", () => {
  const merged = mergePage({ items: [], cursor: null, done: false }, {
    items: [{ id: "a" }],
    cursor: "c1",
    done: true,
  });
  assert.deepEqual(merged, { items: [{ id: "a" }], cursor: "c1", done: true });
});

test("mergePage tolera estados o resultados incompletos sin romperse", () => {
  assert.deepEqual(mergePage(null, null), { items: [], cursor: null, done: false });
  assert.deepEqual(mergePage({ items: [{ id: "a" }] }, { items: [{ id: "a" }] }), {
    items: [{ id: "a" }],
    cursor: null,
    done: false,
  });
});

test("mergePage no muta el estado recibido", () => {
  const state = { items: [{ id: "a" }], cursor: "c1", done: false };
  const result = { items: [{ id: "b" }], cursor: "c2", done: false };
  mergePage(state, result);
  assert.deepEqual(state.items, [{ id: "a" }]);
  assert.equal(state.cursor, "c1");
  assert.equal(result.items.length, 1);
});

/* ---------- nextShown ---------- */

test("nextShown suma una página de 12", () => {
  assert.equal(nextShown(0, 100), 12);
  assert.equal(nextShown(12, 100), 24);
  assert.equal(nextShown(12, 100, 5), 17);
});

test("nextShown no pasa del total y contempla listas cortas", () => {
  assert.equal(nextShown(90, 100), 100);
  assert.equal(nextShown(0, 5), 5);
  assert.equal(nextShown(12, 12), 12);
  assert.equal(nextShown(0, 0), 0);
});

test("nextShown tolera valores inválidos", () => {
  assert.equal(nextShown(-5, 100), 12);
  assert.equal(nextShown(0, Number.NaN), 0);
  assert.equal(nextShown(0, 100, Number.NaN), 12);
});

/* ---------- missingCatalog ---------- */

test("missingCatalog deja los productos sin catalogId texto válido", () => {
  const products = [
    { id: "a", catalogId: "juguetes" },
    { id: "b" },
    { id: "c", catalogId: "" },
    { id: "d", catalogId: "   " },
    { id: "e", catalogId: 42 },
    { id: "f", catalogId: null },
  ];
  assert.deepEqual(missingCatalog(products).map((p) => p.id), ["b", "c", "d", "e", "f"]);
});

test("missingCatalog con una lista inválida devuelve []", () => {
  assert.deepEqual(missingCatalog(null), []);
  assert.deepEqual(missingCatalog(undefined), []);
  assert.deepEqual(missingCatalog("productos"), []);
});
