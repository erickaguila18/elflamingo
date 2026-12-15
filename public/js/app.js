import { auth, authM } from "./firebase.js";
import * as store from "./store.js";
import { parseRoute } from "./router.js";
import { detailHTML, catalogNavHTML, homeHTML, catalogPageHTML, socialsHTML } from "./views.js";
import { escapeHtml as h } from "./format.js";
import { APP } from "./config.js";
import { describeError } from "./errors.js";
import { initSettings } from "./settings-ui.js";
import { resolveWhatsapp } from "./contact.js";
import { DEFAULT_CATALOGS, resolveCatalogs, catalogOf } from "./catalogs.js";
import { iconHTML } from "./icons.js";
import { DEFAULT_FILTERS, parseFilterNumber } from "./filters.js";
import { showAdmin } from "./admin.js";
import { DEFAULT_SITE, normalizeSite, readableTextColor, loadSiteCache, saveSiteCache } from "./site-settings.js";

const $app = document.getElementById("app");
const $footer = document.getElementById("siteFooter");
let user = null, cache = null;
let filters = { ...DEFAULT_FILTERS };
let catalogsCache = null;
let currentSite = DEFAULT_SITE;

/* RF-18: aplica nombre, título, pie, redes y variables de color del sitio. */
export function applySite(site) {
  const s = normalizeSite(site);
  currentSite = s;
  document.title = `${s.siteName} · Catálogo`;
  const brand = document.getElementById("brandName");
  if (brand) brand.textContent = s.siteName;
  const footerText = document.getElementById("footerText");
  if (footerText) footerText.textContent = s.footerText;
  const footerSocials = document.getElementById("footerSocials");
  if (footerSocials) footerSocials.innerHTML = socialsHTML(s.socials);
  const style = document.documentElement.style;
  style.setProperty("--blue", s.mainColor);
  style.setProperty("--on-blue", readableTextColor(s.mainColor));
  style.setProperty("--navy", s.headerColor);
  style.setProperty("--on-navy", readableTextColor(s.headerColor));
  style.setProperty("--footer-bg", s.footerColor);
  style.setProperty("--footer-ink", readableTextColor(s.footerColor));
}

function getStorage() {
  try { return window.localStorage; } catch { return null; }
}

/* RF-18: primero la caché local; después Firestore (si falla, se queda la caché/predeterminados). */
async function initSite() {
  const storage = getStorage();
  applySite(loadSiteCache(storage));
  try {
    const remote = await store.getSiteSettings();
    const site = normalizeSite(remote);
    applySite(site);
    saveSiteCache(storage, site);
  } catch {
    // Sin conexión o sin permisos de lectura: se conserva lo aplicado desde la caché.
  }
}

const toast = (m) => { const t = document.getElementById("toast"); t.textContent = m; t.className = "on"; setTimeout(() => (t.className = ""), 2500); };
const products = async () => (cache ??= await store.listProducts());

/* RF-13: catálogos de Firestore superpuestos a los de fábrica; si falla, fábrica. */
async function loadCatalogs() {
  if (catalogsCache) return catalogsCache;
  try { catalogsCache = resolveCatalogs(await store.listCatalogs()); }
  catch { catalogsCache = DEFAULT_CATALOGS; }
  return catalogsCache;
}

async function render() {
  const r = parseRoute(location.hash);
  // RF-18: el pie público no se muestra en el panel admin.
  if ($footer) $footer.hidden = r.name === "admin";
  $app.innerHTML = '<p class="msg">Cargando…</p>';
  try {
    if (r.name === "list") {
      filters = { ...filters, catalogId: "" };
      const [list, catalogs] = await Promise.all([products(), loadCatalogs()]);
      $app.innerHTML = catalogNavHTML(catalogs, null) + homeHTML(catalogs, list, { filters });
      bindFilters({ catalogs, route: r.name });
    } else if (r.name === "catalog") {
      filters = { ...filters, catalogId: r.id };
      const [list, catalogs] = await Promise.all([products(), loadCatalogs()]);
      const catalog = catalogs.find((c) => c.id === r.id);
      const items = catalog ? list.filter((p) => catalogOf(p) === catalog.id) : [];
      $app.innerHTML = catalogNavHTML(catalogs, r.id) + (catalog
        ? catalogPageHTML(catalog, items, { filters, catalogs })
        : '<p class="msg">Catálogo no encontrado. <a href="#/">Ir al catálogo</a></p>');
      if (catalog) bindFilters({ catalogs, route: r.name });
    } else if (r.name === "detail") await showDetail(r.id);
    else if (r.name === "admin") await showAdmin({
      user,
      app: $app,
      toast,
      products,
      loadCatalogs,
      resetProductsCache: () => { cache = null; },
      resetCatalogsCache: () => { catalogsCache = null; },
      applySite,
    });
    else $app.innerHTML = '<p class="msg">Página no encontrada. <a href="#/">Ir al catálogo</a></p>';
  } catch (e) {
    console.error(e);
    const msg = describeError(e);
    $app.innerHTML = `<p class="msg error">${h(msg)}</p>`;
  }
}

/* RF-14: eventos de la barra y el panel de filtros. Filtrar usa la caché. */
function bindFilters({ catalogs, route }) {
  const bar = document.getElementById("filtersBar");
  const dialog = document.getElementById("filters");
  if (!bar || !dialog) return;

  const qInput = document.getElementById("filterQ");
  const catalogSelect = document.getElementById("filterCatalog");

  bar.addEventListener("submit", (e) => {
    e.preventDefault();
    filters = { ...filters, q: qInput.value };
    render();
  });

  catalogSelect.addEventListener("change", () => {
    const id = catalogSelect.value;
    filters = { ...filters, catalogId: id };
    const next = id ? `#/c/${encodeURIComponent(id)}` : "#/";
    if (location.hash === next) render();
    else location.hash = next;
  });

  document.getElementById("openFilters")?.addEventListener("click", () => dialog.showModal());

  document.getElementById("clearFilters")?.addEventListener("click", () => {
    document.getElementById("minPrice").value = "";
    document.getElementById("maxPrice").value = "";
    document.getElementById("sort").value = "recent";
    document.getElementById("hideSold").checked = false;
  });

  document.getElementById("applyFilters")?.addEventListener("click", () => {
    filters = {
      ...filters,
      minPrice: parseFilterNumber(document.getElementById("minPrice").value),
      maxPrice: parseFilterNumber(document.getElementById("maxPrice").value),
      sort: document.getElementById("sort").value,
      hideSold: document.getElementById("hideSold").checked,
    };
    dialog.close();
    render();
  });

  document.getElementById("clearFiltersEmpty")?.addEventListener("click", () => {
    filters = { ...DEFAULT_FILTERS };
    dialog.close();
    if (route === "catalog") location.hash = "#/";
    else render();
  });
}

async function showDetail(id) {
  const [p, catalogs] = await Promise.all([store.getProduct(id), loadCatalogs()]);
  if (!p) { $app.innerHTML = '<p class="msg">Este producto ya no existe. <a href="#/">Ver catálogo</a></p>'; return; }
  document.title = `${p.name} · ${currentSite.siteName}`;
  // RF-11: número de WhatsApp desde Firestore (site/contact); si falla, el de config.js
  let whatsapp = APP.whatsapp;
  try { whatsapp = resolveWhatsapp(await store.getContact(), APP.whatsapp); }
  catch { whatsapp = APP.whatsapp; }
  // RF-13: enlace de vuelta al catálogo del producto
  const catalog = catalogs.find((c) => c.id === catalogOf(p)) ?? null;
  $app.innerHTML = detailHTML(p, { pageUrl: location.href.split("#")[0] + "#/producto/" + encodeURIComponent(p.id), whatsapp, catalog });
  $app.querySelectorAll("[data-thumb]").forEach((b) => b.addEventListener("click", () => {
    document.getElementById("mainPh").src = p.photos[b.dataset.thumb];
    $app.querySelectorAll("[data-thumb]").forEach((x) => x.setAttribute("aria-current", x === b));
  }));
}

/* ---------- Arranque ---------- */
window.addEventListener("hashchange", render);
initSettings();
initSite();
authM.onAuthStateChanged(auth, (u) => {
  const was = !!user; user = u;
  document.getElementById("adminLink").innerHTML = `${iconHTML("fi-rr-user")}${u ? "Panel" : "Admin"}`;
  if (was !== !!u || !cache) render();
});
