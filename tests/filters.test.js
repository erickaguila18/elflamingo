import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_FILTERS,
  parseFilterNumber,
  filterProducts,
  activeFilterCount,
} from "../public/js/filters.js";

const PRODUCTS = [
  { id: "cafe", name: "Café con Leche", description: "Bebida caliente", price: 100, availability: "disponible", catalogId: "juguetes" },
  { id: "perfume", name: "Perfume Floral", description: "Aroma de jazmín", price: 250.5, availability: "vendido", catalogId: "perfumes" },
  { id: "martillo", name: "Martillo", description: "Herramienta de acero", price: 50, availability: "agotado" }, // sin catalogId
  { id: "cafetera", name: "Cafetera", description: "Para preparar café", price: 120, availability: "disponible", catalogId: "herramientas" },
  { id: "sin-precio", name: "Producto sin precio", description: "Precio pendiente", price: null, availability: "disponible", catalogId: "juguetes" },
];

const ids = (products) => products.map((p) => p.id);
const withFilters = (overrides = {}) => ({ ...DEFAULT_FILTERS, ...overrides });

test("DEFAULT_FILTERS tiene los valores esperados", () => {
  assert.deepEqual(DEFAULT_FILTERS, {
    q: "",
    catalogId: null,
    minPrice: null,
    maxPrice: null,
    sort: "recent",
    hideSold: false,
  });
});

/* ---------- búsqueda por texto ---------- */

test("el texto ignora mayúsculas y acentos y busca en el nombre", () => {
  assert.deepEqual(ids(filterProducts(PRODUCTS, withFilters({ q: "CAFE" }))), ["cafe", "cafetera"]);
  assert.deepEqual(ids(filterProducts(PRODUCTS, withFilters({ q: "café" }))), ["cafe", "cafetera"]);
});

test("el texto también busca en la descripción", () => {
  assert.deepEqual(ids(filterProducts(PRODUCTS, withFilters({ q: "JAZMIN" }))), ["perfume"]);
  assert.deepEqual(ids(filterProducts(PRODUCTS, withFilters({ q: "caliente" }))), ["cafe"]);
});

test("q vacío o solo espacios no filtra", () => {
  assert.deepEqual(ids(filterProducts(PRODUCTS, withFilters({ q: "   " }))), ids(PRODUCTS));
});

/* ---------- precio ---------- */

test("solo precio mínimo (extremo inclusivo)", () => {
  assert.deepEqual(ids(filterProducts(PRODUCTS, withFilters({ minPrice: 100 }))), ["cafe", "perfume", "cafetera"]);
});

test("solo precio máximo (extremo inclusivo)", () => {
  assert.deepEqual(ids(filterProducts(PRODUCTS, withFilters({ maxPrice: 100 }))), ["cafe", "martillo"]);
});

test("rango de precio inclusivo", () => {
  assert.deepEqual(ids(filterProducts(PRODUCTS, withFilters({ minPrice: 50, maxPrice: 100 }))), ["cafe", "martillo"]);
});

test("rango invertido no devuelve productos", () => {
  assert.deepEqual(filterProducts(PRODUCTS, withFilters({ minPrice: 200, maxPrice: 100 })), []);
});

test("con filtro de precio se excluyen los productos sin precio numérico", () => {
  assert.ok(!ids(filterProducts(PRODUCTS, withFilters({ minPrice: 0 }))).includes("sin-precio"));
});

/* ---------- catálogo ---------- */

test("catálogo vacío significa todos", () => {
  assert.deepEqual(ids(filterProducts(PRODUCTS, withFilters())), ids(PRODUCTS));
});

test("catalogId null significa todos (sin elegir)", () => {
  assert.deepEqual(ids(filterProducts(PRODUCTS, withFilters({ catalogId: null }))), ids(PRODUCTS));
});

test("filtra por catálogo y los productos sin catalogId cuentan como juguetes", () => {
  assert.deepEqual(ids(filterProducts(PRODUCTS, withFilters({ catalogId: "juguetes" }))), ["cafe", "martillo", "sin-precio"]);
  assert.deepEqual(ids(filterProducts(PRODUCTS, withFilters({ catalogId: "perfumes" }))), ["perfume"]);
});

/* ---------- ocultar vendidos ---------- */

test("hideSold oculta los productos vendidos", () => {
  assert.deepEqual(ids(filterProducts(PRODUCTS, withFilters({ hideSold: true }))), ["cafe", "martillo", "cafetera", "sin-precio"]);
});

/* ---------- orden ---------- */

const SORTABLE = [
  { id: "b", name: "Beta", price: 20, availability: "disponible" },
  { id: "a", name: "Alfa", price: 30, availability: "disponible" },
  { id: "c", name: "Gamma", price: 10, availability: "disponible" },
];

test("recent conserva el orden recibido", () => {
  assert.deepEqual(ids(filterProducts(SORTABLE, withFilters({ sort: "recent" }))), ["b", "a", "c"]);
});

test("price-asc ordena de menor a mayor", () => {
  assert.deepEqual(ids(filterProducts(SORTABLE, withFilters({ sort: "price-asc" }))), ["c", "b", "a"]);
});

test("price-desc ordena de mayor a menor", () => {
  assert.deepEqual(ids(filterProducts(SORTABLE, withFilters({ sort: "price-desc" }))), ["a", "b", "c"]);
});

test("name ordena con localeCompare en español", () => {
  assert.deepEqual(ids(filterProducts(SORTABLE, withFilters({ sort: "name" }))), ["a", "b", "c"]);
});

test("RF-27 sin precio numérico va al final en price-asc y en price-desc, y no aparece con filtro de precio", () => {
  const list = [
    { id: "pedido", name: "Bajo pedido", availability: "pedido", fulfillment: "preorder" },
    { id: "barato", name: "Barato", price: 10, availability: "disponible" },
    { id: "caro", name: "Caro", price: 99, availability: "disponible" },
    { id: "sin-precio", name: "Sin precio", price: null, availability: "disponible" },
  ];
  assert.deepEqual(ids(filterProducts(list, withFilters({ sort: "price-asc" }))), ["barato", "caro", "pedido", "sin-precio"]);
  assert.deepEqual(ids(filterProducts(list, withFilters({ sort: "price-desc" }))), ["caro", "barato", "pedido", "sin-precio"]);
  assert.deepEqual(ids(filterProducts(list, withFilters({ minPrice: 0 }))), ["barato", "caro"]);
  assert.deepEqual(ids(filterProducts(list, withFilters({ maxPrice: 1000 }))), ["barato", "caro"]);
});

/* ---------- contador de filtros activos ---------- */

test("activeFilterCount no cuenta el texto de búsqueda", () => {
  assert.equal(activeFilterCount(DEFAULT_FILTERS), 0);
  assert.equal(activeFilterCount(withFilters({ q: "cafe" })), 0);
});

test("activeFilterCount cuenta catálogo, precios, orden y hideSold", () => {
  assert.equal(activeFilterCount(withFilters({ catalogId: "perfumes" })), 1);
  assert.equal(activeFilterCount(withFilters({ minPrice: 0 })), 1);
  assert.equal(activeFilterCount(withFilters({ maxPrice: 100 })), 1);
  assert.equal(activeFilterCount(withFilters({ sort: "price-asc" })), 1);
  assert.equal(activeFilterCount(withFilters({ hideSold: true })), 1);
  assert.equal(
    activeFilterCount(withFilters({
      q: "cafe",
      catalogId: "perfumes",
      minPrice: 0,
      maxPrice: 100,
      sort: "name",
      hideSold: true,
    })),
    5
  );
});

test("activeFilterCount con sort recent no suma", () => {
  assert.equal(activeFilterCount(withFilters({ sort: "recent" })), 0);
});

test("activeFilterCount no cuenta catalogId null (sin elegir)", () => {
  assert.equal(activeFilterCount(withFilters({ catalogId: null })), 0);
});

/* ---------- parseFilterNumber ---------- */

test("parseFilterNumber acepta formato de moneda", () => {
  assert.equal(parseFilterNumber("$1,250.50"), 1250.5);
  assert.equal(parseFilterNumber(" $ 2,000 "), 2000);
  assert.equal(parseFilterNumber("12.5"), 12.5);
  assert.equal(parseFilterNumber("0"), 0);
});

test("parseFilterNumber devuelve null para vacío o inválido", () => {
  for (const value of [undefined, null, "", "   ", "abc", "-5", "1,2,3", "$"]) {
    assert.equal(parseFilterNumber(value), null, `valor ${JSON.stringify(value)}`);
  }
});
