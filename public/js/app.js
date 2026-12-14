import { auth, authM } from "./firebase.js";
import * as store from "./store.js";
import { parseRoute } from "./router.js";
import { detailHTML, summaryHTML, catalogNavHTML, homeHTML, catalogPageHTML } from "./views.js";
import { summarize } from "./stats.js";
import { escapeHtml as h, formatPrice } from "./format.js";
import { APP } from "./config.js";
import { validateProduct, parsePrice, margin, MAX_PHOTOS, AVAILABILITY } from "./validation.js";
import { compressImage, resizeDataUrl } from "./images.js";
import { describeError } from "./errors.js";
import { buildProduct } from "./product.js";
import { initSettings } from "./settings-ui.js";
import { normalizeWhatsapp, resolveWhatsapp } from "./contact.js";
import { DEFAULT_CATALOGS, DEFAULT_CATALOG_ID, resolveCatalogs, catalogOf, slugify, uniqueSlug, normalizeIcon, validateCatalog } from "./catalogs.js";
import { iconHTML } from "./icons.js";
import { DEFAULT_FILTERS, parseFilterNumber } from "./filters.js";

const $app = document.getElementById("app");
let user = null, cache = null;
let filters = { ...DEFAULT_FILTERS };
let photos = [], editId = null, editingCatalogId = null;
let catalogsCache = null;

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
    else if (r.name === "admin") await showAdmin();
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
  document.title = `${p.name} · El Flamingo`;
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

/* ---------- Admin ---------- */
function loginHTML() {
  return `<form class="box login-box" id="login"><h2>Entrar al panel</h2>
    <label for="em">Correo</label><input id="em" type="email" required autocomplete="username">
    <label for="pw">Contraseña</label><input id="pw" type="password" required autocomplete="current-password">
    <p class="err" id="lerr"></p><button class="btn">Entrar</button></form>`;
}

async function showAdmin() {
  if (!user) {
    $app.innerHTML = loginHTML();
    document.getElementById("login").addEventListener("submit", async (e) => {
      e.preventDefault();
      try { await authM.signInWithEmailAndPassword(auth, e.target.em.value, e.target.pw.value); }
      catch { document.getElementById("lerr").textContent = "Correo o contraseña incorrectos."; }
    });
    return;
  }
  cache = null;
  const [list, costs, catalogs] = await Promise.all([products(), store.listCosts(), loadCatalogs()]);
  // RF-11: número actual de WhatsApp (site/contact); respaldo config.js; si falla la lectura, vacío
  let currentWa = "";
  try { currentWa = resolveWhatsapp(await store.getContact(), APP.whatsapp); }
  catch { currentWa = APP.whatsapp; }
  const contactCard = `<section class="contact-card" id="contactCard" aria-label="Contacto de WhatsApp">
      <h3>Contacto de WhatsApp</h3>
      <label for="waNumber">Número de WhatsApp</label>
      <input type="text" id="waNumber" inputmode="tel" autocomplete="off" value="${h(currentWa)}" placeholder="código de país + número, sin + ni espacios. Ej. 52XXXXXXXXXX">
      <p class="err" id="waErr" role="alert"></p>
      <p class="contact-actions"><button type="button" class="btn" id="waSave">Guardar</button></p>
    </section>`;
  // RF-13: botones para crear un producto directamente en un catálogo (icono fi-rr-plus)
  const createButtons = `<section class="catalog-create-row" aria-label="Crear producto en un catálogo">
      <h3>Crear producto en</h3>
      <div class="catalog-create-buttons">${catalogs.map((c) => `<button type="button" class="btn ghost" data-create-in="${h(c.id)}">${iconHTML("fi-rr-plus")}Crear en ${h(c.name)}</button>`).join("")}</div>
    </section>`;
  const catalogOptions = catalogs.map((c) => `<option value="${h(c.id)}">${h(c.name)}</option>`).join("");
  // Iconos: el del catálogo (validado) y fi-rr-edit.
  const catalogRows = catalogs.map((c) => `<div class="catalog-admin-row">
      ${iconHTML(c.icon)}
      <span class="n">${h(c.name)}</span>
      <button type="button" class="btn ghost" data-edit-catalog="${h(c.id)}">${iconHTML("fi-rr-edit")}Editar</button>
    </div>`).join("");
  const catalogCard = `<section class="catalog-form" id="catalogCard" aria-label="Nuevo catálogo">
      <h3 id="catalogFormTitle">Nuevo catálogo</h3>
      <label for="catName">Nombre</label><input id="catName" maxlength="40">
      <div class="err" data-ce="name"></div>
      <label for="catIcon">Icono</label><input id="catIcon" value="fi-rr-box" autocomplete="off">
      <p class="hint">Clase de Uicons, por ejemplo fi-rr-box. Busca la tuya en flaticon.com/uicons</p>
      <p class="err" id="catErr" role="alert"></p>
      <p class="catalog-form-actions"><button type="button" class="btn" id="catSave">Crear catálogo</button><button type="button" class="btn ghost" id="catCancel">Cancelar</button></p>
      <h4>Catálogos existentes</h4>
      <div class="catalog-admin-list">${catalogRows}</div>
    </section>`;
  $app.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center"><h2>Panel</h2><button class="btn ghost" id="out">Salir</button></div>
    ${summaryHTML(summarize(list, costs))}
    ${contactCard}
    ${createButtons}
    <form class="box" id="pf" novalidate>
      <h3 id="ft">Nuevo producto</h3>
      <label for="name">Nombre</label><input id="name" maxlength="80"><div class="err" data-e="name"></div>
      <label for="description">Descripción</label><textarea id="description" rows="4" maxlength="2000"></textarea><div class="err" data-e="description"></div>
      <div class="row"><div><label for="price">Precio al público (${APP.currency})</label><input id="price" inputmode="decimal"><div class="err" data-e="price"></div></div>
      <div><label for="cost">Precio de inversión</label><input id="cost" inputmode="decimal"><div class="err" data-e="cost"></div></div></div>
      <p id="mg" class="msg" style="padding:.3rem;text-align:left"></p>
      <label for="availability">Disponibilidad</label><select id="availability">${AVAILABILITY.map((a) => `<option>${a}</option>`).join("")}</select>
      <label for="catalogId">Catálogo</label><select id="catalogId">${catalogOptions}</select><div class="err" data-e="catalogId"></div>
      <label>Fotografías (1 a ${MAX_PHOTOS})</label><div class="slots" id="slots"></div>
      <input type="file" id="files" accept="image/*" multiple><div class="err" data-e="photos"></div>
      <p style="display:flex;gap:.6rem"><button class="btn" id="save">Guardar producto</button><button type="button" class="btn ghost" id="btnClear">Limpiar</button></p>
    </form>
    ${catalogCard}
    <div class="panel"><h3>Productos (${list.length})</h3>${list.map((p) => {
      const catalogId = catalogOf(p);
      const catalogName = catalogs.find((c) => c.id === catalogId)?.name ?? catalogId;
      const soldBtn = p.availability === "vendido"
        ? `<button class="btn ghost" data-unsold="${h(p.id)}">${iconHTML("fi-rr-undo")}Revertir</button>`
        : `<button class="btn ghost" data-sold="${h(p.id)}">${iconHTML("fi-rr-check")}Marcar vendido</button>`;
      return `<div class="arow"><img src="${h(p.thumb)}" alt=""><div class="n"><strong>${h(p.name)}</strong><br><small>${formatPrice(p.price, APP)} · ${p.availability} · ${h(catalogName)}</small></div>
      <a class="btn ghost" href="#/producto/${p.id}">Ver</a><button class="btn ghost" data-edit="${p.id}">${iconHTML("fi-rr-edit")}Editar</button>${soldBtn}<button class="btn danger" data-del="${p.id}">${iconHTML("fi-rr-trash")}Borrar</button></div>`;
    }).join("") || '<p class="msg">Todavía no hay productos. Crea el primero arriba.</p>'}</div>`;
  bindAdmin(catalogs);
  resetCatalogForm();
  resetForm();
}

/* RF-11: guardar número de WhatsApp del admin en site/contact */
async function onSaveContact() {
  const input = document.getElementById("waNumber");
  const err = document.getElementById("waErr");
  const n = normalizeWhatsapp(input.value);
  if (!n) {
    err.textContent = "Número inválido: usa código de país + número (11 a 15 dígitos), sin '+' ni espacios. Ej. 52XXXXXXXXXX.";
    return;
  }
  err.textContent = "";
  try {
    await store.saveContact(n);
    input.value = n;
    toast("Número guardado");
  } catch (e) {
    err.textContent = describeError(e);
  }
}

const f = () => document.getElementById("pf");
const fv = (id) => document.getElementById(id).value;

/* RF-13: formulario de catálogo (crear nuevo o editar uno existente). */
function resetCatalogForm() {
  editingCatalogId = null;
  const title = document.getElementById("catalogFormTitle");
  const save = document.getElementById("catSave");
  if (!title || !save) return;
  document.getElementById("catName").value = "";
  document.getElementById("catIcon").value = "fi-rr-box";
  title.textContent = "Nuevo catálogo";
  save.textContent = "Crear catálogo";
  document.querySelectorAll("[data-ce]").forEach((el) => (el.textContent = ""));
  document.getElementById("catErr").textContent = "";
}

function editCatalog(id, catalogs) {
  const c = catalogs.find((x) => x.id === id);
  if (!c) return;
  editingCatalogId = id;
  document.getElementById("catalogFormTitle").textContent = "Editar catálogo";
  document.getElementById("catSave").textContent = "Guardar catálogo";
  document.getElementById("catName").value = c.name;
  document.getElementById("catIcon").value = normalizeIcon(c.icon);
  document.getElementById("catErr").textContent = "";
  document.getElementById("catalogCard").scrollIntoView({ behavior: "smooth" });
}

async function onSaveCatalog(catalogs) {
  const name = document.getElementById("catName").value;
  const iconInput = document.getElementById("catIcon").value;
  const { valid, errors } = validateCatalog({ name, icon: iconInput });
  document.querySelectorAll("[data-ce]").forEach((el) => (el.textContent = errors[el.dataset.ce] ?? ""));
  if (!valid) return;

  const cleanName = name.trim();
  const icon = normalizeIcon(iconInput.trim());
  const editing = editingCatalogId;
  const existing = catalogs.map((c) => c.id);
  const base = slugify(cleanName) || "catalogo";
  const id = editing || uniqueSlug(base, existing);
  const current = catalogs.find((c) => c.id === id);
  const order = current?.order ?? Math.max(0, ...catalogs.map((c) => c.order || 0)) + 1;
  const err = document.getElementById("catErr");
  err.textContent = "";

  try {
    await store.saveCatalog({ id, name: cleanName, icon, order });
    catalogsCache = null;
    toast(editing ? "Catálogo actualizado" : "Catálogo creado");
    await showAdmin();
  } catch (e) {
    err.textContent = describeError(e);
  }
}

function startNewProduct(catalogId) {
  resetForm();
  document.getElementById("catalogId").value = catalogId;
  f().scrollIntoView({ behavior: "smooth" });
}

function drawSlots() {
  document.getElementById("slots").innerHTML = photos.map((s, i) => `<div class="slot"><img src="${h(s)}" alt=""><button type="button" data-rm="${i}" aria-label="Quitar foto">×</button></div>`).join("");
  document.querySelectorAll("[data-rm]").forEach((b) => b.addEventListener("click", () => { photos.splice(+b.dataset.rm, 1); drawSlots(); }));
}
function resetForm() {
  editId = null;
  photos = [];
  HTMLFormElement.prototype.reset.call(f());
  document.getElementById("ft").textContent = "Nuevo producto";
  const catalogSelect = document.getElementById("catalogId");
  if (catalogSelect) catalogSelect.value = DEFAULT_CATALOG_ID;
  drawSlots();
  updMargin();
}
function updMargin() {
  const m = margin(parsePrice(fv("price")), parsePrice(fv("cost")));
  document.getElementById("mg").textContent = m === null ? "" : `Margen: ${m}%`;
}

function bindAdmin(catalogs) {
  document.getElementById("out").addEventListener("click", () => authM.signOut(auth));
  document.getElementById("btnClear").addEventListener("click", resetForm);
  document.getElementById("waSave").addEventListener("click", onSaveContact);
  document.getElementById("catSave").addEventListener("click", () => onSaveCatalog(catalogs));
  document.getElementById("catCancel").addEventListener("click", resetCatalogForm);
  ["price", "cost"].forEach((id) => document.getElementById(id).addEventListener("input", updMargin));
  document.getElementById("files").addEventListener("change", async (e) => {
    for (const file of e.target.files) {
      if (photos.length >= MAX_PHOTOS) { toast("Máximo 4 fotografías."); break; }
      try { photos.push(await compressImage(file)); } catch { toast("No se pudo leer una imagen."); }
    }
    e.target.value = ""; drawSlots();
  });
  f().addEventListener("submit", onSave);
  $app.querySelectorAll("[data-create-in]").forEach((b) => b.addEventListener("click", () => startNewProduct(b.dataset.createIn)));
  $app.querySelectorAll("[data-edit-catalog]").forEach((b) => b.addEventListener("click", () => editCatalog(b.dataset.editCatalog, catalogs)));
  $app.querySelectorAll("[data-edit]").forEach((b) => b.addEventListener("click", () => editProduct(b.dataset.edit)));
  $app.querySelectorAll("[data-sold]").forEach((b) => b.addEventListener("click", async () => {
    if (!confirm("¿Marcar este producto como vendido? No se borra ni se edita.")) return;
    try { await store.markSold(b.dataset.sold); toast("Producto marcado como vendido"); await showAdmin(); }
    catch (e) { toast(describeError(e)); }
  }));
  $app.querySelectorAll("[data-unsold]").forEach((b) => b.addEventListener("click", async () => {
    try { await store.markAvailable(b.dataset.unsold); toast("Producto disponible de nuevo"); await showAdmin(); }
    catch (e) { toast(describeError(e)); }
  }));
  $app.querySelectorAll("[data-del]").forEach((b) => b.addEventListener("click", async () => {
    if (!confirm("¿Borrar este producto? No se puede deshacer.")) return;
    await store.removeProduct(b.dataset.del); toast("Producto borrado"); showAdmin();
  }));
}

async function editProduct(id) {
  const [p, cost] = await Promise.all([store.getProduct(id), store.getCost(id)]);
  editId = id; photos = [...p.photos];
  document.getElementById("ft").textContent = "Editar producto";
  ["name", "description", "availability"].forEach((k) => (document.getElementById(k).value = p[k] ?? ""));
  document.getElementById("price").value = p.price; document.getElementById("cost").value = cost ?? "";
  document.getElementById("catalogId").value = catalogOf(p);
  drawSlots(); updMargin(); f().scrollIntoView({ behavior: "smooth" });
}

async function onSave(e) {
  e.preventDefault();
  const { data, cost } = buildProduct({ name: fv("name"), description: fv("description"), price: fv("price"), cost: fv("cost"), availability: fv("availability"), catalogId: fv("catalogId") });
  const { valid, errors } = validateProduct({ ...data, cost }, photos.length);
  document.querySelectorAll("[data-e]").forEach((el) => (el.textContent = errors[el.dataset.e] ?? ""));
  if (!valid) return;
  const btn = document.getElementById("save"); btn.disabled = true; btn.textContent = "Guardando…";
  try {
    const thumb = await resizeDataUrl(photos[0]);
    await store.saveProduct({ id: editId, data, cost, photos, thumb });
    toast("Producto guardado"); await showAdmin();
  } catch (err) {
    console.error(err); toast("No se pudo guardar. ¿Tu UID está en las reglas?");
    btn.disabled = false; btn.textContent = "Guardar producto";
  }
}

/* ---------- Arranque ---------- */
window.addEventListener("hashchange", render);
initSettings();
authM.onAuthStateChanged(auth, (u) => {
  const was = !!user; user = u;
  document.getElementById("adminLink").innerHTML = `${iconHTML("fi-rr-user")}${u ? "Panel" : "Admin"}`;
  if (was !== !!u || !cache) render();
});