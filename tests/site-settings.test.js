import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_SITE,
  SITE_KEY,
  normalizeHex,
  readableTextColor,
  normalizeSocialUrl,
  detectNetwork,
  addSocial,
  normalizeSite,
  loadSiteCache,
  saveSiteCache,
} from "../public/js/site-settings.js";

/* ---------- storage falso ---------- */
function fakeStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem(k) { return data.has(k) ? data.get(k) : null; },
    setItem(k, v) { data.set(k, String(v)); },
    removeItem(k) { data.delete(k); },
    data,
  };
}
const throwingStorage = {
  getItem() { throw new Error("localStorage no disponible"); },
  setItem() { throw new Error("localStorage no disponible"); },
};

/* ---------- constantes ---------- */
test("DEFAULT_SITE tiene los valores predeterminados pedidos", () => {
  assert.deepEqual(DEFAULT_SITE, {
    siteName: "El Flamingo",
    footerText: "Desarrollado por Enkodo v1.0",
    mainColor: "#2f6bff",
    headerColor: "#0b1730",
    footerColor: "#0b1730",
    socials: [],
    showTopViewed: true,
    showViewCounts: false,
  });
  assert.ok(Object.isFrozen(DEFAULT_SITE));
});

test("la clave de caché es 'elflamingo.site'", () => {
  assert.equal(SITE_KEY, "elflamingo.site");
});

/* ---------- normalizeHex ---------- */
test("normalizeHex acepta #rgb, rgb, #rrggbb y rrggbb y devuelve #rrggbb en minúsculas", () => {
  assert.equal(normalizeHex("#ABC"), "#aabbcc");
  assert.equal(normalizeHex("abc"), "#aabbcc");
  assert.equal(normalizeHex("#2F6BFF"), "#2f6bff");
  assert.equal(normalizeHex("2F6BFF"), "#2f6bff");
  assert.equal(normalizeHex("  #FfF  "), "#ffffff");
  assert.equal(normalizeHex("#000000"), "#000000");
});

test("normalizeHex devuelve '' para valores inválidos", () => {
  for (const bad of [
    "", "#", "red", "#12", "#1234", "#12345", "#1234567", "#gggggg",
    "12g", "##fff", "rgb(0,0,0)", "rgba(0,0,0,1)", null, undefined, 123, {}, [],
  ]) {
    assert.equal(normalizeHex(bad), "", `valor inválido: ${String(bad)}`);
  }
});

/* ---------- readableTextColor ---------- */
test("readableTextColor elige el texto de mayor contraste WCAG", () => {
  assert.equal(readableTextColor("#ffffff"), "#10162a");
  assert.equal(readableTextColor("#fff"), "#10162a");
  assert.equal(readableTextColor("#000000"), "#ffffff");
  assert.equal(readableTextColor("#000"), "#ffffff");
  assert.equal(readableTextColor("#0b1730"), "#ffffff");
  assert.equal(readableTextColor("#2f6bff"), "#ffffff");
  assert.equal(readableTextColor("#f7e9a0"), "#10162a");
});

test("readableTextColor siempre devuelve #ffffff o #10162a", () => {
  for (const color of ["#ffffff", "#000000", "#2f6bff", "#0b1730", "#777777", "#ffcc00", "invalido", "", null]) {
    assert.ok(["#ffffff", "#10162a"].includes(readableTextColor(color)), `color ${String(color)}`);
  }
});

/* ---------- normalizeSocialUrl ---------- */
test("normalizeSocialUrl recorta y antepone https:// si falta esquema", () => {
  assert.equal(normalizeSocialUrl("  instagram.com/mi  "), "https://instagram.com/mi");
  assert.equal(normalizeSocialUrl("www.facebook.com/pagina"), "https://www.facebook.com/pagina");
  assert.equal(normalizeSocialUrl("https://wa.me/5215555555555"), "https://wa.me/5215555555555");
  assert.equal(normalizeSocialUrl("http://ejemplo.com"), "http://ejemplo.com");
  assert.equal(normalizeSocialUrl("HTTPS://Ejemplo.com/Ruta"), "HTTPS://Ejemplo.com/Ruta");
});

test("normalizeSocialUrl rechaza esquemas peligrosos o no http(s)", () => {
  for (const bad of [
    "javascript:alert(1)",
    "JavaScript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "ftp://ejemplo.com/archivo",
    "file:///etc/passwd",
    "mailto:hola@ejemplo.com",
    "tel:+525555555555",
  ]) {
    assert.equal(normalizeSocialUrl(bad), "", `debe rechazar: ${bad}`);
  }
});

test("normalizeSocialUrl rechaza vacíos, no parseables y no strings", () => {
  for (const bad of ["", "   ", "http://", "https://", "://x", "http://exa mple.com", null, undefined, 42, {}, []]) {
    assert.equal(normalizeSocialUrl(bad), "", `debe rechazar: ${String(bad)}`);
  }
});

/* ---------- detectNetwork ---------- */
test("detectNetwork reconoce todas las redes por dominio, sin www ni m.", () => {
  const cases = [
    ["https://www.facebook.com/algo", "facebook", "Facebook", "fi-brands-facebook"],
    ["https://fb.com/algo", "facebook", "Facebook", "fi-brands-facebook"],
    ["https://fb.me/algo", "facebook", "Facebook", "fi-brands-facebook"],
    ["https://m.facebook.com/algo", "facebook", "Facebook", "fi-brands-facebook"],
    ["https://www.instagram.com/algo", "instagram", "Instagram", "fi-brands-instagram"],
    ["https://m.instagram.com/algo", "instagram", "Instagram", "fi-brands-instagram"],
    ["https://www.tiktok.com/@algo", "tiktok", "TikTok", "fi-brands-tiktok"],
    ["https://www.youtube.com/@algo", "youtube", "YouTube", "fi-brands-youtube"],
    ["https://youtu.be/algo", "youtube", "YouTube", "fi-brands-youtube"],
    ["https://m.youtube.com/watch?v=x", "youtube", "YouTube", "fi-brands-youtube"],
    ["https://x.com/algo", "x", "X", "fi-brands-x"],
    ["https://www.twitter.com/algo", "x", "X", "fi-brands-x"],
    ["https://wa.me/5215555555555", "whatsapp", "WhatsApp", "fi-brands-whatsapp"],
    ["https://www.whatsapp.com/channel/x", "whatsapp", "WhatsApp", "fi-brands-whatsapp"],
    ["https://t.me/canal", "telegram", "Telegram", "fi-brands-telegram"],
    ["https://www.pinterest.com/algo", "pinterest", "Pinterest", "fi-brands-pinterest"],
    ["https://www.linkedin.com/in/algo", "linkedin", "LinkedIn", "fi-brands-linkedin"],
  ];
  for (const [url, network, label, icon] of cases) {
    assert.deepEqual(detectNetwork(url), { network, label, icon }, url);
  }
});

test("detectNetwork con dominio desconocido devuelve icono genérico y dominio sin www/m.", () => {
  assert.deepEqual(detectNetwork("https://www.ejemplo.com/ruta"), {
    network: "link",
    label: "ejemplo.com",
    icon: "fi-rr-link",
  });
  assert.deepEqual(detectNetwork("https://m.ejemplo.com/ruta"), {
    network: "link",
    label: "ejemplo.com",
    icon: "fi-rr-link",
  });
  assert.deepEqual(detectNetwork("https://sub.ejemplo.com"), {
    network: "link",
    label: "sub.ejemplo.com",
    icon: "fi-rr-link",
  });
});

test("detectNetwork tolera URL sin esquema o inválida sin lanzar", () => {
  assert.deepEqual(detectNetwork("instagram.com/mi"), {
    network: "instagram",
    label: "Instagram",
    icon: "fi-brands-instagram",
  });
  assert.deepEqual(detectNetwork("no es url"), {
    network: "link",
    label: "",
    icon: "fi-rr-link",
  });
});

/* ---------- addSocial ---------- */
test("addSocial agrega una URL válida normalizada y devuelve la red detectada", () => {
  const res = addSocial([], "  instagram.com/mi  ");
  assert.equal(res.ok, true);
  assert.equal(res.error, "");
  assert.deepEqual(res.socials, ["https://instagram.com/mi"]);
  assert.deepEqual(res.network, {
    network: "instagram",
    label: "Instagram",
    icon: "fi-brands-instagram",
  });
});

test("addSocial rechaza enlaces inválidos o peligrosos sin modificar la lista", () => {
  for (const bad of ["", "   ", "javascript:alert(1)", "data:text/html,x", "ftp://x.com", "http://"]) {
    const res = addSocial(["https://t.me/canal"], bad);
    assert.equal(res.ok, false, `debe rechazar: ${String(bad)}`);
    assert.equal(res.error, "invalid");
    assert.deepEqual(res.socials, ["https://t.me/canal"]);
  }
});

test("addSocial rechaza duplicados tras normalizar la URL", () => {
  const res = addSocial(["https://instagram.com/mi"], "instagram.com/mi");
  assert.equal(res.ok, false);
  assert.equal(res.error, "duplicate");
  assert.deepEqual(res.socials, ["https://instagram.com/mi"]);
});

test("addSocial respeta el máximo de 8 redes sociales", () => {
  const eight = addSocial(
    [
      "instagram.com/a",
      "facebook.com/a",
      "youtube.com/a",
      "x.com/a",
      "t.me/a",
      "wa.me/1",
      "pinterest.com/a",
      "linkedin.com/a",
    ],
    "tiktok.com/@a"
  );
  assert.equal(eight.ok, false);
  assert.equal(eight.error, "max");
  assert.equal(eight.socials.length, 8);
  assert.ok(!eight.socials.includes("https://tiktok.com/@a"));

  const added = addSocial(
    [
      "instagram.com/a",
      "facebook.com/a",
      "youtube.com/a",
      "x.com/a",
      "t.me/a",
      "wa.me/1",
      "pinterest.com/a",
    ],
    "linkedin.com/a"
  );
  assert.equal(added.ok, true);
  assert.equal(added.socials.length, 8);
  assert.equal(added.socials[7], "https://linkedin.com/a");
});

test("addSocial tolera una lista nula o con entradas basura", () => {
  const res = addSocial(null, "facebook.com/mi");
  assert.equal(res.ok, true);
  assert.deepEqual(res.socials, ["https://facebook.com/mi"]);

  const cleaned = addSocial(["javascript:alert(1)", "https://t.me/a", 42], "youtu.be/x");
  assert.equal(cleaned.ok, true);
  assert.deepEqual(cleaned.socials, ["https://t.me/a", "https://youtu.be/x"]);
});

test("addSocial no muta la lista original", () => {
  const original = ["https://t.me/a"];
  const res = addSocial(original, "https://facebook.com/mi");
  assert.deepEqual(original, ["https://t.me/a"]);
  assert.deepEqual(res.socials, ["https://t.me/a", "https://facebook.com/mi"]);
});

/* ---------- normalizeSite ---------- */
test("normalizeSite sin ajustes o con basura devuelve DEFAULT_SITE", () => {
  for (const raw of [null, undefined, "hola", 42, [], true]) {
    assert.deepEqual(normalizeSite(raw), DEFAULT_SITE, `raw: ${String(raw)}`);
  }
  assert.deepEqual(normalizeSite({}), DEFAULT_SITE);
});

test("normalizeSite normaliza un sitio completo válido", () => {
  const site = normalizeSite({
    siteName: "  Mi Tienda  ",
    footerText: "  Hecho con cariño  ",
    mainColor: "#ABC",
    headerColor: "0B1730",
    footerColor: "#ffffff",
    socials: ["instagram.com/mi", "https://www.facebook.com/mi"],
  });
  assert.deepEqual(site, {
    siteName: "Mi Tienda",
    footerText: "Hecho con cariño",
    mainColor: "#aabbcc",
    headerColor: "#0b1730",
    footerColor: "#ffffff",
    socials: ["https://instagram.com/mi", "https://www.facebook.com/mi"],
    showTopViewed: true,
    showViewCounts: false,
  });
});

test("normalizeSite valida siteName de 2 a 60 caracteres", () => {
  assert.equal(normalizeSite({ siteName: "AB" }).siteName, "AB");
  assert.equal(normalizeSite({ siteName: "A".repeat(60) }).siteName, "A".repeat(60));
  assert.equal(normalizeSite({ siteName: "A" }).siteName, DEFAULT_SITE.siteName);
  assert.equal(normalizeSite({ siteName: "A".repeat(61) }).siteName, DEFAULT_SITE.siteName);
  assert.equal(normalizeSite({ siteName: "   x   " }).siteName, DEFAULT_SITE.siteName);
  assert.equal(normalizeSite({ siteName: 123 }).siteName, DEFAULT_SITE.siteName);
  assert.equal(normalizeSite({ siteName: null }).siteName, DEFAULT_SITE.siteName);
});

test("normalizeSite valida footerText de 0 a 120 y conserva etiquetas HTML como texto", () => {
  assert.equal(normalizeSite({ footerText: "" }).footerText, "");
  assert.equal(normalizeSite({ footerText: "B".repeat(120) }).footerText, "B".repeat(120));
  assert.equal(normalizeSite({ footerText: "B".repeat(121) }).footerText, DEFAULT_SITE.footerText);
  assert.equal(normalizeSite({ footerText: 42 }).footerText, DEFAULT_SITE.footerText);
  assert.equal(normalizeSite({ footerText: null }).footerText, DEFAULT_SITE.footerText);
  const html = '<b>hola</b><script>alert(1)</script>';
  assert.equal(normalizeSite({ footerText: html }).footerText, html);
});

test("normalizeSite reemplaza cada color inválido por su predeterminado", () => {
  const site = normalizeSite({
    mainColor: "rojo",
    headerColor: "#12",
    footerColor: "#gggggg",
  });
  assert.equal(site.mainColor, DEFAULT_SITE.mainColor);
  assert.equal(site.headerColor, DEFAULT_SITE.headerColor);
  assert.equal(site.footerColor, DEFAULT_SITE.footerColor);

  const partial = normalizeSite({ mainColor: "#f00", headerColor: "nope" });
  assert.equal(partial.mainColor, "#ff0000");
  assert.equal(partial.headerColor, DEFAULT_SITE.headerColor);
  assert.equal(partial.footerColor, DEFAULT_SITE.footerColor);
});

test("normalizeSite socials: máximo 8, solo URLs válidas, sin duplicados", () => {
  const site = normalizeSite({
    socials: [
      "instagram.com/a",
      "https://instagram.com/a", // duplicado tras normalizar
      "javascript:alert(1)",
      "data:text/html,x",
      "ftp://ejemplo.com",
      "facebook.com/a",
      "facebook.com/b",
      "youtube.com/a",
      "youtu.be/b",
      "x.com/a",
      "t.me/a",
      "wa.me/1",
      "pinterest.com/a",
      "linkedin.com/a",
      "tiktok.com/@a",
    ],
  });
  assert.deepEqual(site.socials, [
    "https://instagram.com/a",
    "https://facebook.com/a",
    "https://facebook.com/b",
    "https://youtube.com/a",
    "https://youtu.be/b",
    "https://x.com/a",
    "https://t.me/a",
    "https://wa.me/1",
  ]);
  assert.equal(site.socials.length, 8);
});

test("normalizeSite socials no array o no string se convierten en []", () => {
  assert.deepEqual(normalizeSite({ socials: "instagram.com/a" }).socials, []);
  assert.deepEqual(normalizeSite({ socials: {} }).socials, []);
  assert.deepEqual(normalizeSite({ socials: [null, 42, {}, "", "   "] }).socials, []);
});

test("normalizeSite no muta el objeto de entrada", () => {
  const raw = { siteName: " Tienda ", socials: ["instagram.com/a"] };
  normalizeSite(raw);
  assert.deepEqual(raw, { siteName: " Tienda ", socials: ["instagram.com/a"] });
});

test("normalizeSite: showTopViewed y showViewCounts solo aceptan booleanos reales (RF-32)", () => {
  assert.equal(normalizeSite({ showTopViewed: true }).showTopViewed, true);
  assert.equal(normalizeSite({ showTopViewed: false }).showTopViewed, false);
  assert.equal(normalizeSite({ showViewCounts: true }).showViewCounts, true);
  assert.equal(normalizeSite({ showViewCounts: false }).showViewCounts, false);
  for (const bad of ["true", "false", 1, 0, null, undefined, {}, []]) {
    assert.equal(normalizeSite({ showTopViewed: bad }).showTopViewed, true, `showTopViewed: ${String(bad)}`);
    assert.equal(normalizeSite({ showViewCounts: bad }).showViewCounts, false, `showViewCounts: ${String(bad)}`);
  }
});

/* ---------- caché en storage ---------- */
test("loadSiteCache: sin valor guardado devuelve DEFAULT_SITE", () => {
  assert.deepEqual(loadSiteCache(fakeStorage()), DEFAULT_SITE);
  assert.deepEqual(loadSiteCache(fakeStorage({ "elflamingo.site": null })), DEFAULT_SITE);
});

test("loadSiteCache: lee, parsea y normaliza el JSON guardado", () => {
  const stored = {
    ...DEFAULT_SITE,
    siteName: "Tienda",
    mainColor: "#ABC",
    socials: ["instagram.com/a"],
  };
  const s = fakeStorage({ "elflamingo.site": JSON.stringify(stored) });
  assert.deepEqual(loadSiteCache(s), {
    ...DEFAULT_SITE,
    siteName: "Tienda",
    mainColor: "#aabbcc",
    socials: ["https://instagram.com/a"],
  });
  const broken = fakeStorage({ "elflamingo.site": "{oops" });
  assert.deepEqual(loadSiteCache(broken), DEFAULT_SITE);
  const wrong = fakeStorage({ "elflamingo.site": "null" });
  assert.deepEqual(loadSiteCache(wrong), DEFAULT_SITE);
  const badFields = fakeStorage({ "elflamingo.site": '{"siteName":"x","mainColor":"red"}' });
  assert.deepEqual(loadSiteCache(badFields), DEFAULT_SITE);
});

test("loadSiteCache tolera storage nulo o que lanza error", () => {
  assert.doesNotThrow(() => loadSiteCache(throwingStorage));
  assert.deepEqual(loadSiteCache(throwingStorage), DEFAULT_SITE);
  assert.deepEqual(loadSiteCache(null), DEFAULT_SITE);
  assert.deepEqual(loadSiteCache(undefined), DEFAULT_SITE);
});

test("saveSiteCache guarda JSON bajo 'elflamingo.site' y devuelve true", () => {
  const s = fakeStorage();
  const site = normalizeSite({ siteName: "Tienda", mainColor: "#123" });
  assert.equal(saveSiteCache(s, site), true);
  assert.equal(s.data.get("elflamingo.site"), JSON.stringify(site));
  assert.deepEqual(loadSiteCache(s), site);
});

test("saveSiteCache tolera storage que falla o datos no serializables", () => {
  assert.doesNotThrow(() => saveSiteCache(throwingStorage, DEFAULT_SITE));
  assert.equal(saveSiteCache(throwingStorage, DEFAULT_SITE), false);
  assert.equal(saveSiteCache(null, DEFAULT_SITE), false);
  assert.equal(saveSiteCache(undefined, DEFAULT_SITE), false);
  const s = fakeStorage();
  const circular = { ...DEFAULT_SITE };
  circular.self = circular;
  assert.equal(saveSiteCache(s, circular), false);
  assert.equal(saveSiteCache(s, { n: 10n }), false);
});
