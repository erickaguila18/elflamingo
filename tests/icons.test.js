import test from "node:test";
import assert from "node:assert/strict";
import { iconHTML } from "../public/js/icons.js";

test("iconHTML pinta un nombre válido con aria-hidden", () => {
  assert.equal(iconHTML("fi-rr-search"), '<i class="fi fi-rr-search" aria-hidden="true"></i>');
  assert.equal(iconHTML("fi-rr-edit"), '<i class="fi fi-rr-edit" aria-hidden="true"></i>');
});

test("iconHTML acepta iconos de marcas (fi-brands-*)", () => {
  assert.equal(iconHTML("fi-brands-whatsapp"), '<i class="fi fi-brands-whatsapp" aria-hidden="true"></i>');
});

test("iconHTML con clase extra válida la agrega", () => {
  assert.equal(
    iconHTML("fi-rr-box", "big muted"),
    '<i class="fi fi-rr-box big muted" aria-hidden="true"></i>'
  );
});

test("iconHTML con nombre inválido cae en fi-rr-box", () => {
  for (const name of ["invalido", "", "fi-rr-", "fi-zz-search", null, undefined, 42]) {
    assert.equal(iconHTML(name), '<i class="fi fi-rr-box" aria-hidden="true"></i>', `nombre ${String(name)}`);
  }
});

test("iconHTML no permite inyectar atributos con el nombre", () => {
  const html = iconHTML('x" onclick="');
  assert.ok(!html.includes("onclick"), "no aparece onclick");
  assert.ok(!html.includes('x" onclick'), "no aparece el nombre crudo");
  assert.equal(html, '<i class="fi fi-rr-box" aria-hidden="true"></i>');
});

test("iconHTML ignora una clase extra con comillas o espacios raros", () => {
  const html = iconHTML("fi-rr-box", 'x" onclick="alert(1)');
  assert.ok(!html.includes("onclick"), "no aparece onclick");
  assert.equal(html, '<i class="fi fi-rr-box" aria-hidden="true"></i>');
});
