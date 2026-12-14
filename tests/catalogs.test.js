import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_CATALOGS,
  DEFAULT_CATALOG_ID,
  resolveCatalogs,
  catalogOf,
  slugify,
  uniqueSlug,
  normalizeIcon,
  validateCatalog,
} from "../public/js/catalogs.js";

/* ---------- constantes ---------- */

test("catálogos y id predeterminados de fábrica", () => {
  assert.equal(DEFAULT_CATALOG_ID, "juguetes");
  assert.deepEqual(DEFAULT_CATALOGS, [
    { id: "juguetes", name: "Juguetes", icon: "fi-rr-box", order: 1 },
    { id: "perfumes", name: "Perfumes", icon: "fi-rr-box", order: 2 },
    { id: "herramientas", name: "Herramientas", icon: "fi-rr-box", order: 3 },
  ]);
});

/* ---------- resolveCatalogs ---------- */

test("resolveCatalogs sin remotos devuelve los de fábrica ordenados", () => {
  assert.deepEqual(resolveCatalogs(), DEFAULT_CATALOGS);
  assert.deepEqual(resolveCatalogs(null), DEFAULT_CATALOGS);
  assert.deepEqual(resolveCatalogs([]), DEFAULT_CATALOGS);
  assert.deepEqual(resolveCatalogs("no-es-lista"), DEFAULT_CATALOGS);
});

test("un catálogo remoto con el mismo id sobrescribe el de fábrica", () => {
  const result = resolveCatalogs([
    { id: "perfumes", name: "Perfumes finos", icon: "fi-rr-heart", order: 2 },
  ]);
  const perfumes = result.find((c) => c.id === "perfumes");
  assert.deepEqual(perfumes, { id: "perfumes", name: "Perfumes finos", icon: "fi-rr-heart", order: 2 });
  // los demás catálogos de fábrica no desaparecen
  assert.ok(result.some((c) => c.id === "juguetes"));
  assert.ok(result.some((c) => c.id === "herramientas"));
  assert.equal(result.length, 3);
});

test("un catálogo remoto nuevo se agrega sin hacer desaparecer a los de fábrica", () => {
  const result = resolveCatalogs([{ id: "libros", name: "Libros", icon: "fi-rr-book", order: 4 }]);
  assert.deepEqual(result.map((c) => c.id), ["juguetes", "perfumes", "herramientas", "libros"]);
  for (const id of ["juguetes", "perfumes", "herramientas"]) {
    assert.ok(result.some((c) => c.id === id), `sigue existiendo ${id}`);
  }
});

test("ordena por order y luego por name", () => {
  const result = resolveCatalogs([
    { id: "z", name: "Zeta", icon: "fi-rr-box", order: 1 },
    { id: "b", name: "Beta", icon: "fi-rr-box", order: 1 },
    { id: "a", name: "Alfa", icon: "fi-rr-box", order: 0 },
  ]);
  assert.deepEqual(result.map((c) => c.id), ["a", "b", "juguetes", "z", "perfumes", "herramientas"]);
});

test("ignora entradas inválidas", () => {
  const result = resolveCatalogs([
    null,
    "texto",
    42,
    {},
    { id: "", name: "Sin id" },
    { id: "   ", name: "Sin id" },
    { id: "sin-nombre", name: "" },
    { id: "sin-nombre-2", name: "   " },
    { id: "sin-nombre-3" },
    { name: "Sin id 2" },
  ]);
  assert.deepEqual(result, DEFAULT_CATALOGS);
});

test("si el remoto no trae order válido, conserva el de fábrica o va al final", () => {
  const override = resolveCatalogs([{ id: "perfumes", name: "Perfumes", icon: "fi-rr-box" }]);
  assert.equal(override.find((c) => c.id === "perfumes").order, 2);

  const added = resolveCatalogs([{ id: "nuevo", name: "Nuevo", icon: "fi-rr-box" }]);
  assert.equal(added[added.length - 1].id, "nuevo");
  assert.equal(added[added.length - 1].order, Number.MAX_SAFE_INTEGER);
});

test("un icono remoto inválido se reemplaza por el predeterminado", () => {
  const [c] = resolveCatalogs([{ id: "juguetes", name: "Juguetes", icon: "no-es-icono", order: 1 }]);
  assert.equal(c.icon, "fi-rr-box");
});

test("resolveCatalogs no muta DEFAULT_CATALOGS", () => {
  resolveCatalogs([{ id: "juguetes", name: "Otro nombre", icon: "fi-br-star", order: 9 }]);
  assert.equal(DEFAULT_CATALOGS[0].name, "Juguetes");
  assert.equal(DEFAULT_CATALOGS[0].icon, "fi-rr-box");
  assert.equal(DEFAULT_CATALOGS[0].order, 1);
});

/* ---------- catalogOf ---------- */

test("catalogOf usa el catalogId cuando es un texto no vacío", () => {
  assert.equal(catalogOf({ catalogId: "perfumes" }), "perfumes");
  assert.equal(catalogOf({ catalogId: "  perfumes  " }), "perfumes");
});

test("catalogOf cae en juguetes si falta o no es válido", () => {
  assert.equal(catalogOf({}), DEFAULT_CATALOG_ID);
  assert.equal(catalogOf(null), DEFAULT_CATALOG_ID);
  assert.equal(catalogOf(undefined), DEFAULT_CATALOG_ID);
  assert.equal(catalogOf({ catalogId: "" }), DEFAULT_CATALOG_ID);
  assert.equal(catalogOf({ catalogId: "   " }), DEFAULT_CATALOG_ID);
  assert.equal(catalogOf({ catalogId: 42 }), DEFAULT_CATALOG_ID);
  assert.equal(catalogOf({ catalogId: null }), DEFAULT_CATALOG_ID);
});

/* ---------- slugify ---------- */

test("slugify pasa a minúsculas y quita acentos", () => {
  assert.equal(slugify("Juguetes"), "juguetes");
  assert.equal(slugify("Perfumes Árabes"), "perfumes-arabes");
  assert.equal(slugify("Ñandú y Muñecas"), "nandu-y-munecas");
});

test("slugify convierte lo no alfanumérico en guiones simples", () => {
  assert.equal(slugify("  Hola, mundo!!  "), "hola-mundo");
  assert.equal(slugify("a---b__c"), "a-b-c");
  assert.equal(slugify("---Extremos---"), "extremos");
  assert.equal(slugify("¡¿Qué?! (sí)"), "que-si");
});

test("slugify recorta a 40 caracteres sin dejar guion al final", () => {
  const result = slugify("a".repeat(50));
  assert.equal(result.length, 40);
  assert.equal(result, "a".repeat(40));

  const spaced = slugify(`${"b".repeat(39)} c`);
  assert.equal(spaced, "b".repeat(39));
});

test("slugify tolera valores vacíos o no texto", () => {
  assert.equal(slugify(""), "");
  assert.equal(slugify(null), "");
  assert.equal(slugify(undefined), "");
  assert.equal(slugify("!!! ___"), "");
});

/* ---------- uniqueSlug ---------- */

test("uniqueSlug devuelve el slug si no existe", () => {
  assert.equal(uniqueSlug("perfumes", []), "perfumes");
  assert.equal(uniqueSlug("perfumes", ["juguetes"]), "perfumes");
  assert.equal(uniqueSlug("perfumes", null), "perfumes");
});

test("uniqueSlug agrega -2, -3… si ya existe", () => {
  assert.equal(uniqueSlug("perfumes", ["perfumes"]), "perfumes-2");
  assert.equal(uniqueSlug("perfumes", ["perfumes", "perfumes-2"]), "perfumes-3");
  assert.equal(uniqueSlug("perfumes", ["perfumes-2", "perfumes"]), "perfumes-3");
});

test("uniqueSlug acepta un Set y tolera slug vacío", () => {
  assert.equal(uniqueSlug("perfumes", new Set(["perfumes"])), "perfumes-2");
  assert.equal(uniqueSlug("", ["x"]), "");
});

/* ---------- normalizeIcon ---------- */

test("normalizeIcon acepta las familias de iconos válidas", () => {
  for (const icon of ["fi-rr-box", "fi-br-star", "fi-sr-home", "fi-rs-user", "fi-ts-tag", "fi-brands-whatsapp"]) {
    assert.equal(normalizeIcon(icon), icon);
  }
  assert.equal(normalizeIcon("fi-brands-whatsapp"), "fi-brands-whatsapp");
});

test("normalizeIcon devuelve el predeterminado si el icono es inválido", () => {
  for (const icon of ["", "box", "fi-xx-box", "fi-rr-", "FI-RR-BOX", "fi-rr-Box", " fi-rr-box", "fi_rr_box", null, undefined, 42]) {
    assert.equal(normalizeIcon(icon), "fi-rr-box", `icono inválido: ${String(icon)}`);
  }
});

/* ---------- validateCatalog ---------- */

test("validateCatalog acepta nombres de 2 a 40 caracteres", () => {
  assert.equal(validateCatalog({ name: "Li" }).valid, true);
  assert.equal(validateCatalog({ name: "Libros" }).valid, true);
  assert.equal(validateCatalog({ name: "x".repeat(40) }).valid, true);
  assert.equal(validateCatalog({ name: "  Juguetes  " }).valid, true);
});

test("validateCatalog rechaza nombres demasiado cortos o largos", () => {
  for (const name of ["", " ", "a", "x".repeat(41), "  a  "]) {
    const r = validateCatalog({ name });
    assert.equal(r.valid, false, `nombre inválido: "${name}"`);
    assert.ok(r.errors.name, "hay error en name");
  }
});

test("validateCatalog rechaza nombre faltante o que no es texto", () => {
  for (const input of [undefined, null, {}, { name: 42 }, { name: null }]) {
    const r = validateCatalog(input);
    assert.equal(r.valid, false);
    assert.ok(r.errors.name);
  }
});

test("validateCatalog no valida el icono (se normaliza aparte)", () => {
  assert.equal(validateCatalog({ name: "Libros", icon: "cualquiera" }).valid, true);
});
