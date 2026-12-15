import { auth, authM } from "./firebase.js";
import * as store from "./store.js";
import { parseRoute, ADMIN_TABS } from "./router.js";
import { summaryHTML } from "./views.js";
import { summarize } from "./stats.js";
import { escapeHtml as h, formatPrice, availabilityLabel } from "./format.js";
import { APP } from "./config.js";
import { validateProduct, parsePrice, margin, MAX_PHOTOS } from "./validation.js";
import { compressImage, resizeDataUrl } from "./images.js";
import { describeError } from "./errors.js";
import { buildProduct } from "./product.js";
import { normalizeWhatsapp, resolveWhatsapp } from "./contact.js";
import { DEFAULT_CATALOG_ID, catalogOf, slugify, uniqueSlug, normalizeIcon, validateCatalog } from "./catalogs.js";
import { iconHTML } from "./icons.js";
import { availabilityFor, normalizeStock, resolveStock } from "./stock.js";

/* RF-16: estado interno del panel admin. */
let currentCtx = null;
let photos = [], editId = null, editingCatalogId = null, editSold = 0;
let inventoryCatalog = "", inventoryQuery = "", inventoryLimit = 15;
const INVENTORY_PAGE = 15;

const TAB_LABELS = { resumen: "Resumen", crear: "Crear", inventario: "Inventario", catalogos: "Catálogos", sitio: "Sitio" };

function loginHTML() {
  return `<form class="box login-box" id="login"><h2>Entrar al panel</h2>
    <label for="em">Correo</label><input id="em" type="email" required autocomplete="username">
    <label for="pw">Contraseña</label><input id="pw" type="password" required autocomplete="current-password">
    <p class="err" id="lerr"></p><button class="btn">Entrar</button></form>`;
}

function panel(tab, activeTab, content) {
  return `<section class="admin-panel" id="panel-${tab}" role="tabpanel" aria-labelledby="tab-${tab}"${tab === activeTab ? "" : " hidden"}>${content}</section>`;
}

function tabsHTML(activeTab) {
  return `<div class="admin-tabs" role="tablist" aria-label="Secciones del panel">${ADMIN_TABS.map((tab) => {
    const selected = tab === activeTab;
    return `<button type="button" class="admin-tab${selected ? " active" : ""}" role="tab" id="tab-${tab}" data-admin-tab="${tab}" aria-selected="${selected}" aria-controls="panel-${tab}" tabindex="${selected ? "0" : "-1"}">${h(TAB_LABELS[tab])}</button>`;
  }).join("")}</div>`;
}

function activateTab(tab, { updateHash = true } = {}) {
  if (!ADMIN_TABS.includes(tab)) tab = "resumen";
  const app = currentCtx.app;
  app.querySelectorAll('[role="tab"]').forEach((btn) => {
    const selected = btn.dataset.adminTab === tab;
    btn.setAttribute("aria-selected", String(selected));
    btn.tabIndex = selected ? 0 : -1;
    btn.classList.toggle("active", selected);
  });
  app.querySelectorAll('[role="tabpanel"]').forEach((el) => {
    el.hidden = el.id !== `panel-${tab}`;
  });
  if (updateHash) {
    // RF-16: actualiza el hash sin disparar hashchange ni recargar los datos.
    const hash = tab === "resumen" ? "#/admin" : `#/admin/${tab}`;
    if (location.hash !== hash) history.replaceState(null, "", hash);
  }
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
    currentCtx.toast("Número guardado");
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
    currentCtx.resetCatalogsCache();
    currentCtx.toast(editing ? "Catálogo actualizado" : "Catálogo creado");
    await showAdmin(currentCtx);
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
  editSold = 0;
  photos = [];
  HTMLFormElement.prototype.reset.call(f());
  document.getElementById("ft").textContent = "Nuevo producto";
  const catalogSelect = document.getElementById("catalogId");
  if (catalogSelect) catalogSelect.value = DEFAULT_CATALOG_ID;
  drawSlots();
  updMargin();
  updStockPreview();
}
function updMargin() {
  const m = margin(parsePrice(fv("price")), parsePrice(fv("cost")));
  document.getElementById("mg").textContent = m === null ? "" : `Margen: ${m}%`;
}

/* RF-17: el estado público se deriva de las existencias; el admin no lo elige. */
function updStockPreview() {
  const el = document.getElementById("stockPreview");
  if (!el) return;
  const stock = normalizeStock(fv("stock")) ?? 0;
  el.textContent = `Se publicará como: ${availabilityLabel(availabilityFor(stock, editSold))}`;
}

/* ---------- Inventario (RF-16): filtro y paginación en memoria ---------- */
const normalizeSearch = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

function filteredInventory(list) {
  const q = normalizeSearch(inventoryQuery.trim());
  return list.filter((p) => {
    if (inventoryCatalog && catalogOf(p) !== inventoryCatalog) return false;
    if (q && !normalizeSearch(p.name).includes(q)) return false;
    return true;
  });
}

function productRowHTML(p, catalogs, priv) {
  const catalogId = catalogOf(p);
  const catalogName = catalogs.find((c) => c.id === catalogId)?.name ?? catalogId;
  const { stock, sold } = resolveStock(p, priv?.[p.id]);
  const sellBtn = `<button class="btn ghost" data-sell="${h(p.id)}"${stock === 0 ? " disabled" : ""}>${iconHTML("fi-rr-shopping-cart")}Registrar venta</button>`;
  const undoBtn = `<button class="btn ghost" data-undo="${h(p.id)}"${sold === 0 ? " disabled" : ""}>${iconHTML("fi-rr-undo")}Revertir venta</button>`;
  return `<div class="arow"><img src="${h(p.thumb)}" alt=""><div class="n"><strong>${h(p.name)}</strong><br><small>${formatPrice(p.price, APP)} · ${h(catalogName)} · Existencias: ${h(String(stock))} · Vendidas: ${h(String(sold))}</small></div>
      <a class="btn ghost" href="#/producto/${p.id}">Ver</a><button class="btn ghost" data-edit="${h(p.id)}">${iconHTML("fi-rr-edit")}Editar</button>${sellBtn}${undoBtn}<button class="btn danger" data-del="${h(p.id)}">${iconHTML("fi-rr-trash")}Borrar</button></div>`;
}

function renderInventory(list, catalogs, priv) {
  const container = document.getElementById("invList");
  const more = document.getElementById("invMore");
  if (!container || !more) return;
  const filtered = filteredInventory(list);
  const shown = filtered.slice(0, inventoryLimit);
  container.innerHTML = shown.map((p) => productRowHTML(p, catalogs, priv)).join("")
    || `<p class="msg">${list.length ? "Ningún producto coincide con los filtros." : "Todavía no hay productos. Crea el primero en la pestaña Crear."}</p>`;
  more.hidden = filtered.length <= inventoryLimit;
}

function bindTabs() {
  const tablist = currentCtx.app.querySelector('[role="tablist"]');
  if (!tablist) return;
  tablist.addEventListener("click", (e) => {
    const btn = e.target.closest('[role="tab"]');
    if (btn) activateTab(btn.dataset.adminTab);
  });
  tablist.addEventListener("keydown", (e) => {
    const tabs = [...tablist.querySelectorAll('[role="tab"]')];
    const idx = tabs.indexOf(document.activeElement);
    if (idx < 0) return;
    let next = null;
    if (e.key === "ArrowRight") next = (idx + 1) % tabs.length;
    else if (e.key === "ArrowLeft") next = (idx - 1 + tabs.length) % tabs.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = tabs.length - 1;
    if (next === null) return;
    e.preventDefault();
    tabs[next].focus();
    activateTab(tabs[next].dataset.adminTab);
  });
}

function bindInventory(list, catalogs, priv) {
  const catalogSelect = document.getElementById("invCatalog");
  const queryInput = document.getElementById("invQ");
  const more = document.getElementById("invMore");
  const container = document.getElementById("invList");
  if (catalogSelect) {
    catalogSelect.value = inventoryCatalog;
    catalogSelect.addEventListener("change", () => {
      inventoryCatalog = catalogSelect.value;
      inventoryLimit = INVENTORY_PAGE;
      renderInventory(list, catalogs, priv);
    });
  }
  if (queryInput) {
    queryInput.addEventListener("input", () => {
      inventoryQuery = queryInput.value;
      inventoryLimit = INVENTORY_PAGE;
      renderInventory(list, catalogs, priv);
    });
  }
  more?.addEventListener("click", () => {
    inventoryLimit += INVENTORY_PAGE;
    renderInventory(list, catalogs, priv);
  });
  container?.addEventListener("click", async (e) => {
    const editBtn = e.target.closest("[data-edit]");
    if (editBtn) { await editProduct(editBtn.dataset.edit, priv); return; }
    const sellBtn = e.target.closest("[data-sell]");
    if (sellBtn) {
      if (!confirm("¿Registrar una venta de este producto?")) return;
      try {
        const ok = await store.sellOne(sellBtn.dataset.sell);
        currentCtx.toast(ok ? "Venta registrada" : "No se pudo registrar");
        if (ok) await showAdmin(currentCtx);
      } catch (err) { currentCtx.toast(describeError(err)); }
      return;
    }
    const undoBtn = e.target.closest("[data-undo]");
    if (undoBtn) {
      try {
        const ok = await store.undoOne(undoBtn.dataset.undo);
        currentCtx.toast(ok ? "Venta revertida" : "No se pudo registrar");
        if (ok) await showAdmin(currentCtx);
      } catch (err) { currentCtx.toast(describeError(err)); }
      return;
    }
    const delBtn = e.target.closest("[data-del]");
    if (delBtn) {
      if (!confirm("¿Borrar este producto? No se puede deshacer.")) return;
      await store.removeProduct(delBtn.dataset.del);
      currentCtx.toast("Producto borrado");
      await showAdmin(currentCtx);
    }
  });
  renderInventory(list, catalogs, priv);
}

function bindAdmin(catalogs, list, priv) {
  document.getElementById("out").addEventListener("click", () => authM.signOut(auth));
  document.getElementById("btnClear").addEventListener("click", resetForm);
  document.getElementById("waSave").addEventListener("click", onSaveContact);
  document.getElementById("catSave").addEventListener("click", () => onSaveCatalog(catalogs));
  document.getElementById("catCancel").addEventListener("click", resetCatalogForm);
  ["price", "cost"].forEach((id) => document.getElementById(id).addEventListener("input", updMargin));
  document.getElementById("stock").addEventListener("input", updStockPreview);
  document.getElementById("files").addEventListener("change", async (e) => {
    for (const file of e.target.files) {
      if (photos.length >= MAX_PHOTOS) { currentCtx.toast("Máximo 4 fotografías."); break; }
      try { photos.push(await compressImage(file)); } catch { currentCtx.toast("No se pudo leer una imagen."); }
    }
    e.target.value = ""; drawSlots();
  });
  f().addEventListener("submit", onSave);
  currentCtx.app.querySelectorAll("[data-create-in]").forEach((b) => b.addEventListener("click", () => startNewProduct(b.dataset.createIn)));
  currentCtx.app.querySelectorAll("[data-edit-catalog]").forEach((b) => b.addEventListener("click", () => editCatalog(b.dataset.editCatalog, catalogs)));
  bindTabs();
  bindInventory(list, catalogs, priv);
}

async function editProduct(id, priv) {
  const p = await store.getProduct(id);
  const entry = priv?.[id] ?? {};
  const { stock, sold } = resolveStock(p, entry);
  editId = id; editSold = sold; photos = [...p.photos];
  document.getElementById("ft").textContent = "Editar producto";
  ["name", "description"].forEach((k) => (document.getElementById(k).value = p[k] ?? ""));
  document.getElementById("price").value = p.price;
  document.getElementById("cost").value = entry.cost ?? "";
  document.getElementById("stock").value = stock;
  document.getElementById("catalogId").value = catalogOf(p);
  drawSlots(); updMargin(); updStockPreview();
  activateTab("crear");
  f().scrollIntoView({ behavior: "smooth" });
}

async function onSave(e) {
  e.preventDefault();
  const { data, cost, stock } = buildProduct({ name: fv("name"), description: fv("description"), price: fv("price"), cost: fv("cost"), stock: fv("stock"), catalogId: fv("catalogId") });
  const { valid, errors } = validateProduct({ ...data, cost, stock }, photos.length);
  document.querySelectorAll("[data-e]").forEach((el) => (el.textContent = errors[el.dataset.e] ?? ""));
  if (!valid) return;
  const btn = document.getElementById("save"); btn.disabled = true; btn.textContent = "Guardando…";
  try {
    const thumb = await resizeDataUrl(photos[0]);
    await store.saveProduct({ id: editId, data, cost, stock, photos, thumb });
    currentCtx.toast("Producto guardado"); await showAdmin(currentCtx);
  } catch (err) {
    console.error(err); currentCtx.toast("No se pudo guardar. ¿Tu UID está en las reglas?");
    btn.disabled = false; btn.textContent = "Guardar producto";
  }
}

/* RF-16: `ctx` trae usuario, app, toast, products(), loadCatalogs() y reseteos de caché. */
export async function showAdmin(ctx) {
  currentCtx = ctx;
  const $app = ctx.app;
  if (!ctx.user) {
    $app.innerHTML = loginHTML();
    document.getElementById("login").addEventListener("submit", async (e) => {
      e.preventDefault();
      try { await authM.signInWithEmailAndPassword(auth, e.target.em.value, e.target.pw.value); }
      catch { document.getElementById("lerr").textContent = "Correo o contraseña incorrectos."; }
    });
    return;
  }
  ctx.resetProductsCache();
  const [list, priv, catalogs] = await Promise.all([ctx.products(), store.listPrivate(), ctx.loadCatalogs()]);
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
  const inventoryCatalogOptions = `<option value="">Todos</option>${catalogs.map((c) => `<option value="${h(c.id)}">${h(c.name)}</option>`).join("")}`;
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
  const createForm = `${createButtons}
    <form class="box" id="pf" novalidate>
      <h3 id="ft">Nuevo producto</h3>
      <label for="name">Nombre</label><input id="name" maxlength="80"><div class="err" data-e="name"></div>
      <label for="description">Descripción</label><textarea id="description" rows="4" maxlength="2000"></textarea><div class="err" data-e="description"></div>
      <div class="row"><div><label for="price">Precio al público (${APP.currency})</label><input id="price" inputmode="decimal"><div class="err" data-e="price"></div></div>
      <div><label for="cost">Precio de inversión</label><input id="cost" inputmode="decimal"><div class="err" data-e="cost"></div></div></div>
      <p id="mg" class="msg" style="padding:.3rem;text-align:left"></p>
      <label for="stock">Existencias</label><input id="stock" type="number" min="0" step="1" inputmode="numeric" value="1">
      <div class="err" data-e="stock"></div>
      <p id="stockPreview" class="msg" style="padding:.3rem;text-align:left"></p>
      <label for="catalogId">Catálogo</label><select id="catalogId">${catalogOptions}</select><div class="err" data-e="catalogId"></div>
      <label>Fotografías (1 a ${MAX_PHOTOS})</label><div class="slots" id="slots"></div>
      <input type="file" id="files" accept="image/*" multiple><div class="err" data-e="photos"></div>
      <p style="display:flex;gap:.6rem"><button class="btn" id="save">Guardar producto</button><button type="button" class="btn ghost" id="btnClear">Limpiar</button></p>
    </form>`;
  const inventoryPanel = `<div class="panel inventory-panel">
      <h3>Productos (${list.length})</h3>
      <div class="inventory-filters">
        <div class="filter-field"><label for="invCatalog">Catálogo</label><select id="invCatalog">${inventoryCatalogOptions}</select></div>
        <div class="filter-field filter-grow"><label for="invQ">Buscar por nombre</label><input id="invQ" type="search" value="${h(inventoryQuery)}" placeholder="Buscar producto" autocomplete="off"></div>
      </div>
      <div id="invList"></div>
      <p class="inventory-more"><button type="button" class="btn ghost" id="invMore" hidden>Mostrar más</button></p>
    </div>`;

  const route = parseRoute(location.hash);
  const activeTab = route.name === "admin" ? route.tab : "resumen";
  $app.innerHTML = `<div class="admin-head"><h2>Panel</h2><button class="btn ghost" id="out">Salir</button></div>
    ${tabsHTML(activeTab)}
    ${panel("resumen", activeTab, summaryHTML(summarize(list, priv)))}
    ${panel("crear", activeTab, createForm)}
    ${panel("inventario", activeTab, inventoryPanel)}
    ${panel("catalogos", activeTab, catalogCard)}
    ${panel("sitio", activeTab, contactCard)}`;
  bindAdmin(catalogs, list, priv);
  resetCatalogForm();
  resetForm();
  activateTab(activeTab, { updateHash: false });
}
