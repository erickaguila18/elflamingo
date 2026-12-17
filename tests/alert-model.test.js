import test from "node:test";
import assert from "node:assert/strict";
import { ALERT_TYPES, FIELD_LABELS, normalizeAlert, describeProductErrors, firstInvalidFieldId } from "../public/js/alert-model.js";

test("RF-24: ALERT_TYPES son los cuatro tipos en orden", () => {
  assert.deepEqual(ALERT_TYPES, ["success", "info", "warning", "danger"]);
});

test("RF-24: normalizeAlert sin opciones usa los valores por defecto de info", () => {
  const expected = {
    type: "info",
    title: "Aviso",
    message: "",
    items: [],
    confirmText: "Aceptar",
    cancelText: null,
    icon: "fi-rr-info",
  };
  assert.deepEqual(normalizeAlert(), expected);
  assert.deepEqual(normalizeAlert(null), expected);
  assert.deepEqual(normalizeAlert(undefined), expected);
  assert.deepEqual(normalizeAlert("texto"), expected);
  assert.deepEqual(normalizeAlert(42), expected);
});

test("RF-24: normalizeAlert por tipo usa su título e icono por defecto", () => {
  const cases = [
    ["success", "Listo", "fi-rr-check"],
    ["info", "Aviso", "fi-rr-info"],
    ["warning", "Revisa los datos", "fi-rr-triangle-warning"],
    ["danger", "Algo salió mal", "fi-rr-cross-circle"],
  ];
  for (const [type, title, icon] of cases) {
    const a = normalizeAlert({ type });
    assert.equal(a.type, type);
    assert.equal(a.title, title);
    assert.equal(a.icon, icon);
    assert.equal(a.confirmText, "Aceptar");
    assert.equal(a.cancelText, null);
  }
});

test("RF-24: normalizeAlert con tipo inválido pasa a info", () => {
  for (const type of ["error", "", "SUCCESS", null, undefined, 3, {}]) {
    const a = normalizeAlert({ type });
    assert.equal(a.type, "info", `type=${String(type)}`);
    assert.equal(a.title, "Aviso");
    assert.equal(a.icon, "fi-rr-info");
  }
});

test("RF-24: normalizeAlert conserva título, mensaje y textos de botones dados", () => {
  const a = normalizeAlert({
    type: "danger",
    title: "¿Borrar?",
    message: "No se puede deshacer.",
    confirmText: "Confirmar",
    cancelText: "Cancelar",
  });
  assert.deepEqual(a, {
    type: "danger",
    title: "¿Borrar?",
    message: "No se puede deshacer.",
    items: [],
    confirmText: "Confirmar",
    cancelText: "Cancelar",
    icon: "fi-rr-cross-circle",
  });
});

test("RF-24: normalizeAlert ignora título/mensaje/botones vacíos o no texto y usa el defecto", () => {
  for (const bad of ["", "   ", null, undefined, 7, {}]) {
    const a = normalizeAlert({ type: "success", title: bad, message: bad, confirmText: bad, cancelText: bad });
    assert.equal(a.title, "Listo", `title=${String(bad)}`);
    assert.equal(a.message, "");
    assert.equal(a.confirmText, "Aceptar");
    assert.equal(a.cancelText, null);
  }
});

test("RF-24: normalizeAlert recorta espacios de textos", () => {
  const a = normalizeAlert({ title: "  Hola  ", message: "  detalle  ", confirmText: "  Sí  ", cancelText: "  No  " });
  assert.equal(a.title, "Hola");
  assert.equal(a.message, "detalle");
  assert.equal(a.confirmText, "Sí");
  assert.equal(a.cancelText, "No");
});

test("RF-24: normalizeAlert items solo textos, recortados, sin vacíos y máximo 12", () => {
  const many = Array.from({ length: 15 }, (_, i) => `Item ${i + 1}`);
  const a = normalizeAlert({ items: ["  uno  ", 2, null, "", "   ", {}, ...many] });
  assert.equal(a.items.length, 12);
  assert.equal(a.items[0], "uno");
  assert.equal(a.items[1], "Item 1");
  assert.equal(a.items[11], "Item 11");
  assert.ok(a.items.every((x) => typeof x === "string" && x.trim() !== ""));
});

test("RF-24: normalizeAlert items no lista queda vacío y no muta la entrada", () => {
  assert.deepEqual(normalizeAlert({ items: "uno" }).items, []);
  assert.deepEqual(normalizeAlert({ items: null }).items, []);
  const input = ["a", "b"];
  const a = normalizeAlert({ items: input });
  a.items.push("c");
  assert.deepEqual(input, ["a", "b"]);
});

test("RF-24: normalizeAlert siempre devuelve exactamente las claves pedidas", () => {
  assert.deepEqual(
    Object.keys(normalizeAlert({ type: "warning", icon: "fi-rr-x", extra: 1 })),
    ["type", "title", "message", "items", "confirmText", "cancelText", "icon"],
  );
  // El icono sale del tipo, no de una opción suelta.
  assert.equal(normalizeAlert({ type: "warning", icon: "fi-rr-x" }).icon, "fi-rr-triangle-warning");
});

test("RF-24: FIELD_LABELS tiene las etiquetas pedidas", () => {
  assert.deepEqual(FIELD_LABELS, {
    name: "Nombre",
    description: "Descripción",
    price: "Precio al público",
    cost: "Precio de inversión",
    stock: "Existencias",
    photos: "Fotografías",
    catalogId: "Catálogo",
  });
});

test("RF-24: describeProductErrors devuelve «Etiqueta: mensaje» en el orden del formulario", () => {
  const errors = {
    description: "desc",
    stock: "stock",
    cost: "costo",
    price: "precio",
    catalogId: "catálogo",
    name: "nombre",
    photos: "fotos",
  };
  assert.deepEqual(describeProductErrors(errors), [
    "Fotografías: fotos",
    "Nombre: nombre",
    "Catálogo: catálogo",
    "Precio al público: precio",
    "Precio de inversión: costo",
    "Existencias: stock",
    "Descripción: desc",
  ]);
});

test("RF-24: describeProductErrors sin errores o inválido devuelve []", () => {
  assert.deepEqual(describeProductErrors(), []);
  assert.deepEqual(describeProductErrors(null), []);
  assert.deepEqual(describeProductErrors({}), []);
  assert.deepEqual(describeProductErrors("error"), []);
  assert.deepEqual(describeProductErrors({ name: "", photos: null }), []);
});

test("RF-24: describeProductErrors convierte mensajes no texto a texto", () => {
  assert.deepEqual(describeProductErrors({ name: 42 }), ["Nombre: 42"]);
});

test("RF-24: describeProductErrors incluye campos desconocidos al final", () => {
  assert.deepEqual(describeProductErrors({ otro: "x", name: "n" }), ["Nombre: n", "otro: x"]);
});

test("RF-24: firstInvalidFieldId devuelve el primer campo en orden del formulario", () => {
  assert.equal(firstInvalidFieldId({ name: "n", photos: "p" }), "files");
  assert.equal(firstInvalidFieldId({ price: "p", name: "n" }), "name");
  assert.equal(firstInvalidFieldId({ description: "d", stock: "s", cost: "c", price: "p", catalogId: "cat" }), "catalogId");
  assert.equal(firstInvalidFieldId({ description: "d" }), "description");
  assert.equal(firstInvalidFieldId({ stock: "s" }), "stock");
});

test("RF-24: firstInvalidFieldId sin errores devuelve null", () => {
  assert.equal(firstInvalidFieldId(), null);
  assert.equal(firstInvalidFieldId(null), null);
  assert.equal(firstInvalidFieldId({}), null);
  assert.equal(firstInvalidFieldId({ name: "" }), null);
  assert.equal(firstInvalidFieldId("x"), null);
});

test("RF-24: firstInvalidFieldId con campo desconocido devuelve ese campo", () => {
  assert.equal(firstInvalidFieldId({ otro: "x" }), "otro");
});
