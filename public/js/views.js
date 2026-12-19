import { escapeHtml as h, formatPrice, availabilityLabel } from "./format.js";
import { APP } from "./config.js";
import { contactUrl } from "./contact.js";
import { catalogOf } from "./catalogs.js";
import { iconHTML } from "./icons.js";
import { DEFAULT_FILTERS, filterProducts, activeFilterCount } from "./filters.js";
import { needsFullLoad } from "./paging.js";
import { normalizeSocialUrl, detectNetwork } from "./site-settings.js";
import { canReserve, groupByProduct, statusLabel, waLinkForPhone } from "./reservations.js";

const money = (n) => formatPrice(n, APP);

// RF-28: nota de unidades vendidas antes del registro de ventas (estimadas).
function estimatedUnitsNote(n) {
  const count = typeof n === "number" && Number.isFinite(n) ? n : 0;
  if (count <= 0) return "";
  const text = count === 1
    ? "Incluye 1 pieza vendida antes del registro de ventas, calculada al precio de lista."
    : `Incluye ${count} piezas vendidas antes del registro de ventas, calculadas al precio de lista.`;
  return `<p class="summary-sub summary-estimated-note">${h(text)}</p>`;
}
const SORT_OPTIONS = [
  ["recent", "Más recientes"],
  ["price-asc", "Precio: menor a mayor"],
  ["price-desc", "Precio: mayor a menor"],
  ["name", "Nombre (A–Z)"],
];

/* Barra de catálogos (RF-13): «Todos» + un enlace por catálogo. */
export function catalogNavHTML(catalogs, activeId = null) {
  const list = Array.isArray(catalogs) ? catalogs : [];
  const active = !activeId;
  return `<nav class="catalog-nav" aria-label="Catálogos">
    <a class="catalog-link${active ? " active" : ""}" href="#/" data-catalog-id=""${active ? ' aria-current="page"' : ""}>Todos</a>
    ${list.map((c) => {
      const current = activeId === c.id;
      // Icono del catálogo: nombre validado por iconHTML/normalizeIcon (fi-rr-*/fi-br-*).
      return `<a class="catalog-link${current ? " active" : ""}" href="#/c/${encodeURIComponent(c.id)}" data-catalog-id="${h(c.id)}"${current ? ' aria-current="page"' : ""}>${iconHTML(c.icon)}${h(c.name)}</a>`;
    }).join("")}
  </nav>`;
}

/* Barra de búsqueda y filtros (RF-14): tipo, texto y botón Filtros con contador. */
export function searchBarHTML(catalogs = [], filters = DEFAULT_FILTERS) {
  const list = Array.isArray(catalogs) ? catalogs : [];
  const f = { ...DEFAULT_FILTERS, ...(filters ?? {}) };
  const count = activeFilterCount(f);
  const options = list.map((c) => `<option value="${h(c.id)}"${f.catalogId === c.id ? " selected" : ""}>${h(c.name)}</option>`).join("");
  return `<form class="filters-bar" id="filtersBar" role="search">
    <div class="filter-field">
      <label for="filterCatalog">Tipo</label>
      <select id="filterCatalog" name="catalogId">
        <option value=""${f.catalogId ? "" : " selected"}>Todos</option>${options}
      </select>
    </div>
    <div class="filter-field filter-grow">
      <label for="filterQ">Buscar</label>
      <input id="filterQ" name="q" type="search" value="${h(f.q)}" placeholder="Buscar producto" autocomplete="off">
    </div>
    <button class="btn" type="submit">Buscar</button>
    <button class="btn ghost" type="button" id="openFilters" aria-haspopup="dialog" aria-controls="filters">${iconHTML("fi-rr-settings-sliders")}Filtros${count ? ` <span class="filter-count" aria-label="${count} filtros activos">${count}</span>` : ""}</button>
  </form>`;
}

/* Panel de filtros avanzados (RF-14). */
export function filterDialogHTML(filters = DEFAULT_FILTERS) {
  const f = { ...DEFAULT_FILTERS, ...(filters ?? {}) };
  const numberValue = (n) => (typeof n === "number" && Number.isFinite(n) ? String(n) : "");
  return `<dialog id="filters" aria-labelledby="filtersTitle">
    <h2 id="filtersTitle">Filtros</h2>
    <label for="minPrice">Precio mínimo</label>
    <input id="minPrice" type="text" inputmode="decimal" value="${h(numberValue(f.minPrice))}" placeholder="Sin límite">
    <label for="maxPrice">Precio máximo</label>
    <input id="maxPrice" type="text" inputmode="decimal" value="${h(numberValue(f.maxPrice))}" placeholder="Sin límite">
    <p class="hint">${h("Los productos bajo pedido no tienen precio y se ocultan al filtrar por precio.")}</p>
    <label for="sort">Ordenar por</label>
    <select id="sort">${SORT_OPTIONS.map(([value, label]) => `<option value="${value}"${f.sort === value ? " selected" : ""}>${label}</option>`).join("")}</select>
    <label class="check" for="hideSold"><input id="hideSold" type="checkbox"${f.hideSold ? " checked" : ""}> Ocultar vendidos</label>
    <div class="actions"><button type="button" class="btn ghost" id="clearFilters">Limpiar</button><button type="button" class="btn" id="applyFilters">Aplicar</button></div>
  </dialog>`;
}

function emptyResultsHTML(message) {
  return `<p class="msg">${h(message)}</p>
    <p class="filters-empty"><button type="button" class="btn ghost" id="clearFiltersEmpty">Limpiar filtros</button></p>`;
}

/* Pie de la lista (RF-19): botón para pedir otra tanda, «Cargando…» o el final. */
export function loadMoreHTML({ loading = false, done = false, hasItems = false } = {}) {
  const wrap = (content) => `<div class="load-more" aria-live="polite">${content}</div>`;
  if (loading) return wrap('<p class="msg">Cargando…</p>');
  if (!hasItems) return "";
  if (done) return wrap('<p class="msg">No hay más productos</p>');
  return wrap('<button type="button" class="btn ghost" id="loadMore">Ver más productos</button>');
}

/* Portada (RF-13, RF-14, RF-15, RF-19): tarjetas de catálogos con conteo + productos. */
export function homeHTML(catalogs, products = [], { filters = DEFAULT_FILTERS, counts, paging } = {}) {
  const list = Array.isArray(catalogs) ? catalogs : [];
  const all = Array.isArray(products) ? products : [];
  // counts desconocido: sin objeto se calcula de la lista cargada; con objeto,
  // un valor no numérico significa «todavía no hay conteo» y se oculta.
  const countFor = (c) => {
    if (counts === undefined) return all.filter((p) => catalogOf(p) === c.id).length;
    const value = counts?.[c.id];
    return typeof value === "number" && Number.isFinite(value) ? value : null;
  };
  const cards = list.map((c, i) => {
    const count = countFor(c);
    // Fondo pastel rotativo --p1…--p5; el icono sale del catálogo (validado).
    return `<a class="catalog-card p${(i % 5) + 1}" href="#/c/${encodeURIComponent(c.id)}">
      ${iconHTML(c.icon)}
      <h3>${h(c.name)}</h3>
      <p class="catalog-card-count" data-catalog-count="${h(c.id)}"${count === null ? " hidden" : ""}>${count === null ? "" : h(`${count} productos`)}</p>
    </a>`;
  }).join("");
  const items = filterProducts(all, filters);
  const empty = needsFullLoad(filters) || all.length
    ? "Ningún producto coincide con los filtros."
    : "Aún no hay productos en el catálogo.";
  return `<section class="hero" aria-labelledby="heroTitle">
    <h1 id="heroTitle" class="hero-title">Encuentra lo que buscas</h1>
    <p class="hero-sub">Explora nuestros catálogos y descubre productos para ti.</p>
  </section>
  <section class="catalog-section" aria-labelledby="catalogsTitle">
    <h2 id="catalogsTitle">Catálogos</h2>
    <div class="catalog-grid">${cards}</div>
  </section>
  <section class="catalog-section" aria-labelledby="allProductsTitle">
    <div class="section-head">
      <h2 id="allProductsTitle">Todos los productos</h2>
      <a class="see-all" href="#/">Ver todo →</a>
    </div>
    ${searchBarHTML(list, filters)}
    <p class="catalog-count" aria-live="polite">${h(String(items.length))} productos</p>
    ${items.length ? listHTML(items) : emptyResultsHTML(empty)}
    ${paging ? loadMoreHTML(paging) : ""}
  </section>
  ${filterDialogHTML(filters)}`;
}

/* Página de un catálogo (RF-13, RF-14, RF-19): nombre, filtros, conteo y grid.
 * `count` desconocido (null) omite «N productos». */
export function catalogPageHTML(catalog, products = [], { filters = DEFAULT_FILTERS, catalogs = [], count, paging } = {}) {
  const all = Array.isArray(products) ? products : [];
  const options = Array.isArray(catalogs) ? [...catalogs] : [];
  if (catalog && !options.some((c) => c.id === catalog.id)) options.push(catalog);
  const items = filterProducts(all, filters);
  const name = catalog?.name ?? "";
  const empty = needsFullLoad(filters) || all.length
    ? "Ningún producto coincide con los filtros."
    : "Aún no hay productos en este catálogo.";
  const total = count === undefined
    ? items.length
    : typeof count === "number" && Number.isFinite(count) ? count : null;
  const countHTML = total === null
    ? ""
    : `<p class="catalog-count" aria-live="polite">${h(`${total} productos`)}</p>`;
  return `<section class="catalog-page" aria-labelledby="catalogTitle">
    <h1 id="catalogTitle">${h(name)}</h1>
    ${searchBarHTML(options, filters)}
    ${countHTML}
    ${items.length ? listHTML(items) : emptyResultsHTML(empty)}
    ${paging ? loadMoreHTML(paging) : ""}
  </section>
  ${filterDialogHTML(filters)}`;
}

/* Tarjeta de producto compartida (listHTML y «Más vistos», RF-32).
 * `badgeHTML` va sobre la foto y `footerHTML` tras el precio, dentro del enlace. */
function productCardHTML(p, badgeHTML = "", footerHTML = "") {
  // RF-27: bajo pedido nunca muestra precio (ni uno numérico por error).
  const preorder = p.fulfillment === "preorder" || p.availability === "pedido";
  const tag = preorder
    ? `<span class="tag tag-preorder" data-availability="pedido">${h("Bajo pedido")}</span>`
    : p.availability !== "disponible" ? `<span class="tag">${h(availabilityLabel(p.availability))}</span>` : "";
  return `
    <a class="tile" href="#/producto/${encodeURIComponent(p.id)}">
      <div class="ph"><img src="${h(p.thumb)}" alt="${h(p.name)}" loading="lazy">${tag}${badgeHTML}</div>
      <h3>${h(p.name)}</h3><span class="price">${preorder ? h("Precio por cotizar") : money(p.price)}</span>${footerHTML}
    </a>`;
}

export function listHTML(products, q = "") {
  const t = q.trim().toLowerCase();
  const items = t ? products.filter((p) => (p.name ?? "").toLowerCase().includes(t)) : products;
  if (!items.length) {
    return `<p class="msg">${products.length ? "Ningún producto coincide con tu búsqueda." : "Aún no hay productos en el catálogo."}</p>`;
  }
  return `<section class="grid">${items.map((p) => productCardHTML(p)).join("")}</section>`;
}

/* Sección «Más vistos» del inicio (RF-32): `items` es el resultado de
 * pickTop ([{ product, views, rank }]). Pinta las mismas tarjetas de
 * producto con una insignia del puesto y, solo si `showCounts` es true,
 * la etiqueta «N vista(s)». Sin ítems válidos devuelve "". */
export function topViewedHTML(items, { showCounts = false } = {}) {
  const list = (Array.isArray(items) ? items : []).filter((it) => it && it.product);
  if (!list.length) return "";
  const cards = list.map((it, i) => {
    const p = it.product;
    const rank = Number.isFinite(it.rank) && it.rank > 0 ? Math.floor(it.rank) : i + 1;
    const views = Number.isFinite(it.views) ? Math.floor(it.views) : 0;
    const badge = `<span class="top-rank top-viewed-rank" aria-label="Puesto ${h(String(rank))}">${h(String(rank))}</span>`;
    const footer = showCounts === true
      ? `<span class="top-viewed-views top-viewed-count">${h(`${views} ${views === 1 ? "vista" : "vistas"}`)}</span>`
      : "";
    return productCardHTML(p, badge, footer);
  }).join("");
  return `<section class="catalog-section top-viewed" aria-labelledby="topViewedTitle">
    <h2 id="topViewedTitle">Más vistos</h2>
    <div class="top-viewed-grid">${cards}</div>
  </section>`;
}

export function detailHTML(p, { pageUrl = "", whatsapp = APP.whatsapp, catalog = null } = {}) {
  const photos = p.photos?.length ? p.photos : [p.thumb];
  // RF-12: vendido → sin botón de WhatsApp; el resto de estados siguen igual.
  const sold = p.availability === "vendido";
  // RF-27: bajo pedido nunca muestra precio (ni uno numérico por error) y cotiza por WhatsApp.
  const preorder = p.fulfillment === "preorder" || p.availability === "pedido";
  const waProduct = preorder ? { ...p, availability: "pedido" } : p;
  const wa = sold ? "" : contactUrl(whatsapp, waProduct, { pageUrl, priceText: preorder ? "" : money(p.price) });
  const waLabel = preorder ? "Cotizar por WhatsApp" : p.availability === "disponible" ? "Preguntar por WhatsApp" : "Preguntar cuándo habrá";
  // RF-30: apartar desde el detalle, solo si el producto se puede apartar (RF-29).
  const reserveBtn = canReserve(p)
    ? `<button type="button" class="btn reserve" id="reserveBtn" data-product-id="${h(p.id)}">${h(p.availability === "pedido" ? "Pedirlo" : "Apartar")}</button>`
    : "";
  const waBtn = wa ? `<a class="btn wa" href="${h(wa)}" target="_blank" rel="noopener">${iconHTML("fi-brands-whatsapp")}${waLabel}</a>` : "";
  const actions = waBtn || reserveBtn ? `<div class="detail-actions">${waBtn}${reserveBtn}</div>` : "";
  const backHref = catalog ? `#/c/${encodeURIComponent(catalog.id)}` : "#/";
  const backLabel = catalog ? `Volver a ${h(catalog.name)}` : "Volver al catálogo";
  // Iconos: fi-rr-arrow-small-left (volver) y fi-brands-whatsapp (WhatsApp).
  return `<a href="${h(backHref)}" class="adm">${iconHTML("fi-rr-arrow-small-left")}${backLabel}</a>
  <article class="detail">
    <div>
      <div class="main-ph"><img id="mainPh" src="${h(photos[0])}" alt="${h(p.name)}"></div>
      ${photos.length > 1 ? `<div class="thumbs">${photos.map((s, i) => `<button data-thumb="${i}" aria-current="${i === 0}" aria-label="Foto ${i + 1}"><img src="${h(s)}" alt=""></button>`).join("")}</div>` : ""}
    </div>
    <div>
      <h1>${h(p.name)}</h1>
      ${preorder ? `<div class="price">${h("Precio por cotizar")}</div>
      <p class="preorder-note">${h("Este producto se consigue bajo pedido. Escríbenos para conocer el precio y el tiempo de entrega.")}</p>` : `<div class="price">${money(p.price)}</div>`}
      <p class="${preorder || p.availability === "disponible" ? "ok" : "bad"}">${h(preorder ? "Bajo pedido" : availabilityLabel(p.availability))}</p>
      ${sold ? `<p class="bad">Este producto ya fue vendido.</p>` : ""}
      <p class="desc">${h(p.description)}</p>
      ${actions}
    </div>
  </article>`;
}

/* Redes sociales del pie (RF-18): enlaces http(s), icono por red, aria-label y escape. */
export function socialsHTML(socials) {
  const list = Array.isArray(socials) ? socials : [];
  return list.map((raw) => {
    const url = normalizeSocialUrl(raw);
    if (!url) return "";
    const net = detectNetwork(url);
    return `<a class="social-link" href="${h(url)}" target="_blank" rel="noopener noreferrer" aria-label="${h(net.label)}">${iconHTML(net.icon)}</a>`;
  }).join("");
}

/* Menú móvil (RF-20): Admin/Panel según sesión, Configuración y redes sociales.
 * El botón #drawerSettings lo conecta app.js con el diálogo #settings existente. */
export function drawerHTML({ user = null, socials = [] } = {}) {
  const session = Boolean(user);
  const links = socialsHTML(socials);
  return `<nav class="drawer-nav" aria-label="Menú del sitio">
    <a class="drawer-link" href="#/admin">${iconHTML("fi-rr-user")}${h(session ? "Panel" : "Admin")}</a>
    <button type="button" class="drawer-link" id="drawerSettings">${iconHTML("fi-rr-settings")}${h("Configuración")}</button>
  </nav>
  ${links ? `<div class="drawer-socials">${links}</div>` : ""}`;
}

/* Resumen del panel admin (RF-10): `s` es el resultado de summarize().
- Cuatro tarjetas: Productos · Inversión total · Valor de venta · Ganancia estimada.
- Productos: «N productos» y debajo «M piezas en existencia · K vendidas».
- Ganancia estimada: total + «Realizada: X · Por realizar: Y» (+ «Margen: X%»).
- Todo texto dinámico por escapeHtml; importes con formatPrice + APP. */
export function summaryHTML(s) {
  const num = (n) => (typeof n === "number" && Number.isFinite(n) ? n : 0);
  const total = num(s?.totalProducts);
  const stockUnits = num(s?.stockUnits);
  const soldUnits = num(s?.soldUnits);
  const onRequest = num(s?.onRequest);
  const withoutCost = num(s?.withoutCost);
  const profit = num(s?.profit);
  const realizedProfit = num(s?.realizedProfit);
  const pendingProfit = num(s?.pendingProfit);
  const marginPct = s?.marginPct ?? null;
  const hasMargin = marginPct !== null && Number.isFinite(marginPct);
  const profitClass = profit > 0 ? " ok" : profit < 0 ? " bad" : "";

  const card = (title, value, sub = "", cls = "") => `
    <article class="summary-card">
      <h3 class="summary-title">${title}</h3>
      <p class="summary-value${cls}">${value}</p>${sub}
    </article>`;

  const profitSub = `<p class="summary-sub">Realizada: ${h(money(realizedProfit))} · Por realizar: ${h(money(pendingProfit))}</p>`
    + (hasMargin ? `<p class="summary-sub">Margen: ${h(String(marginPct))}%</p>` : "")
    + estimatedUnitsNote(num(s?.estimatedUnits));

  const cards = [
    card("Productos", h(`${total} productos`), `<p class="summary-sub">${h(`${stockUnits} piezas en existencia · ${soldUnits} vendidas${onRequest > 0 ? ` · ${onRequest} bajo pedido` : ""}`)}</p>`),
    card("Inversión total", h(money(num(s?.investment)))),
    card("Valor de venta", h(money(num(s?.salesValue)))),
    card("Ganancia estimada", h(money(profit)), profitSub, profitClass),
  ].join("");

  const withoutCostNote = withoutCost > 0
    ? `<p class="summary-warn">${h(String(withoutCost))} producto(s) sin costo registrado, no incluidos en los importes</p>`
    : "";

  return `<section class="summary" aria-label="Resumen del panel">
    ${cards}${withoutCostNote}
    <p class="summary-note">Importes calculados con existencias y piezas vendidas</p>
  </section>`;
}

/* Resumen por catálogo (RF-23): `result` es summarizeByCatalog() y `shares`
 * es investmentShares(result.rows) (opcional: se deriva si falta).
 * - Barra de distribución de la inversión con leyenda y role="img".
 * - Una tarjeta por catálogo con productos: icono y nombre, Inversión,
 *   Ganancia esperada (realizada + por realizar), Margen %, barra de avance
 *   de la ganancia realizada sobre la esperada y piezas en existencia/vendidas.
 * - Los anchos (y porcentajes mostrados) se limitan entre 0 y 100.
 * - Todo texto dinámico por escapeHtml; importes con formatPrice + APP. */
export function catalogSummaryHTML(result, shares) {
  const num = (n) => (typeof n === "number" && Number.isFinite(n) ? n : 0);
  const clampPct = (n) => {
    const v = num(n);
    return Math.min(100, Math.max(0, v));
  };
  const pctText = (n) => h(String(clampPct(n)));
  const rows = Array.isArray(result?.rows) ? result.rows : [];

  if (!rows.length) {
    return `<section class="catalog-summary" aria-label="Por catálogo">
    <h3 class="catalog-summary-title">Por catálogo</h3>
    <p class="msg">Aún no hay productos para resumir.</p>
  </section>`;
  }

  // Participación por fila: se busca por id en shares; si falta, por posición;
  // si shares no viene, se deriva de la inversión de las filas.
  const given = Array.isArray(shares) ? shares : null;
  const totalInvestment = rows.reduce((acc, row) => acc + num(row?.stats?.investment), 0);
  const effectiveShares = rows.map((row, i) => {
    const id = row?.catalog?.id ?? "";
    const name = row?.catalog?.name ?? "";
    const found = given?.find((s) => s?.id === id) ?? given?.[i];
    if (found) return { id: found.id ?? id, name: found.name ?? name, percent: found.percent };
    return {
      id,
      name,
      percent: totalInvestment === 0 ? 0 : (num(row?.stats?.investment) / totalInvestment) * 100,
    };
  });

  const segClass = (i) => `seg-${(i % 5) + 1}`;
  const segments = effectiveShares.map((s, i) =>
    `<span class="investment-segment ${segClass(i)}" style="width:${pctText(s.percent)}%" aria-hidden="true"></span>`
  ).join("");
  const ariaLabel = `Distribución de la inversión: ${effectiveShares.map((s) => `${h(String(s.name ?? ""))} ${pctText(s.percent)}%`).join(", ")}`;
  const legend = effectiveShares.map((s, i) =>
    `<li><span class="investment-dot ${segClass(i)}" aria-hidden="true"></span>${h(String(s.name ?? ""))} ${pctText(s.percent)}%</li>`
  ).join("");

  const cards = rows.map((row, i) => {
    const catalog = row?.catalog ?? {};
    const s = row?.stats ?? {};
    const realized = num(s.realizedProfit);
    const expected = realized + num(s.pendingProfit);
    const marginPct = s.marginPct ?? null;
    const hasMargin = marginPct !== null && Number.isFinite(marginPct);
    const advance = expected > 0 ? clampPct((realized / expected) * 100) : 0;
    const withoutCost = num(s.withoutCost);
    const withoutCostNote = withoutCost > 0
      ? `<p class="catalog-summary-warn">${h(String(withoutCost))} producto(s) sin costo registrado, no incluidos en los importes</p>`
      : "";
    return `<article class="catalog-summary-card p${(i % 5) + 1}">
      <h4 class="catalog-summary-name">${iconHTML(catalog.icon)}${h(String(catalog.name ?? ""))}</h4>
      <p class="catalog-summary-row"><span>Inversión</span><strong>${h(money(num(s.investment)))}</strong></p>
      <p class="catalog-summary-row"><span>Ganancia esperada</span><strong>${h(money(expected))}</strong></p>
      ${hasMargin ? `<p class="summary-sub">Margen: ${h(String(marginPct))}%</p>` : ""}
      <div class="catalog-progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${h(String(Math.round(advance * 10) / 10))}" aria-label="Avance de la ganancia realizada"><span class="catalog-progress-fill" style="width:${pctText(advance)}%"></span></div>
      <p class="summary-sub">${h(`${num(s.stockUnits)} piezas en existencia · ${num(s.soldUnits)} vendidas`)}</p>
      ${estimatedUnitsNote(num(s.estimatedUnits))}
      ${withoutCostNote}
    </article>`;
  }).join("");

  return `<section class="catalog-summary" aria-label="Por catálogo">
    <h3 class="catalog-summary-title">Por catálogo</h3>
    <div class="investment-distribution">
      <div class="investment-bar" role="img" aria-label="${ariaLabel}">${segments}</div>
      <ul class="investment-legend">${legend}</ul>
    </div>
    <div class="catalog-summary-grid">${cards}
    </div>
  </section>`;
}

/* ---------- Pestaña Ventas / corte de caja (RF-26) ---------- */

const pad2 = (n) => String(n).padStart(2, "0");

function saleDateValue(v) {
  if (v == null) return null;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v;
  if (typeof v.toDate === "function") {
    const d = v.toDate();
    return d instanceof Date && !Number.isNaN(d.getTime()) ? d : null;
  }
  if (Number.isFinite(v.seconds)) return new Date(v.seconds * 1000);
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

const fmtDateTime = (v) => {
  const d = saleDateValue(v);
  return d ? `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()} ${pad2(d.getHours())}:${pad2(d.getMinutes())}` : "—";
};

const saleMoney = (v) => (Number.isFinite(v) ? money(v) : "—");

function catalogNameFor(catalogs, id) {
  if (typeof catalogs === "string") return catalogs;
  if (Array.isArray(catalogs)) return catalogs.find((c) => c?.id === id)?.name ?? id;
  if (catalogs && typeof catalogs === "object") return catalogs.name ?? id;
  return id;
}

/* Una fila de la tabla de ventas: fecha y hora locales, producto, catálogo,
 * precios de lista y de venta, costo, ganancia y nota. Sin costo, costo y
 * ganancia van como «—». La anulada lleva la clase `voided`, la etiqueta
 * «Anulada» y ningún botón; la vigente lleva el botón Anular (data-void).
 * Cada celda lleva data-label para las tarjetas móviles. */
export function salesRowHTML(sale, catalogs = []) {
  const s = sale ?? {};
  const voided = s.voided === true;
  const cid = catalogOf(s);
  const cell = (label, html) => `<td data-label="${h(label)}">${html}</td>`;
  const preorderTag = s.fulfillment === "preorder" ? ` <span class="sales-preorder-tag">${h("Pedido")}</span>` : "";
  const product = `${h(String(s.productName ?? ""))}${preorderTag}${voided ? ` <span class="sales-voided-tag">${h("Anulada")}</span>` : ""}`;
  const action = !voided && s.id != null && s.id !== ""
    ? `<button type="button" class="btn ghost sales-void" data-void="${h(String(s.id))}">Anular</button>`
    : "";
  return `<tr class="sales-row${voided ? " voided" : ""}">
    ${cell("Fecha y hora", h(fmtDateTime(s.soldAt)))}
    ${cell("Producto", product)}
    ${cell("Catálogo", h(String(catalogNameFor(catalogs, cid))))}
    ${cell("Precio de lista", h(saleMoney(s.listPrice)))}
    ${cell("Precio de venta", h(saleMoney(s.salePrice)))}
    ${cell("Costo", h(saleMoney(s.unitCost)))}
    ${cell("Ganancia", h(saleMoney(s.profit)))}
    ${cell("Nota", s.note ? h(String(s.note)) : "—")}
    ${cell("Acción", action)}
  </tr>`;
}

/* Corte de caja (RF-26): tarjetas de totales, subtotales por catálogo y la
 * lista de ventas. `truncated` avisa cuando se alcanzó el límite de 500.
 * El encabezado «Corte de caja» (periodo y fecha de impresión) solo se ve
 * al imprimir (clase print-only). */
export function salesReportHTML({ summary, sales, catalogs = [], truncated = false, periodLabel = "", printedAt = null } = {}) {
  const num = (n) => (typeof n === "number" && Number.isFinite(n) ? n : 0);
  const list = Array.isArray(sales) ? sales : [];
  const profit = num(summary?.profit);
  const marginPct = summary?.marginPct ?? null;
  const hasMargin = marginPct !== null && Number.isFinite(marginPct);
  const profitClass = profit > 0 ? " ok" : profit < 0 ? " bad" : "";
  const card = (title, value, sub = "", cls = "") => `
    <article class="summary-card">
      <h3 class="summary-title">${title}</h3>
      <p class="summary-value${cls}">${value}</p>${sub}
    </article>`;
  const cards = [
    card("Piezas vendidas", h(String(num(summary?.count)))),
    card("Total vendido", h(money(num(summary?.revenue)))),
    card("Costo", h(money(num(summary?.cost)))),
    card("Ganancia", h(money(profit)), hasMargin ? `<p class="summary-sub">Margen: ${h(String(marginPct))}%</p>` : "", profitClass),
  ].join("");

  const withoutCost = num(summary?.withoutCost);
  const withoutNote = withoutCost > 0
    ? `<p class="summary-warn sales-warn">${h(String(withoutCost))} venta(s) sin costo registrado, no incluida(s) en costo ni ganancia</p>`
    : "";
  const truncatedNote = truncated ? `<p class="sales-truncated" role="alert">Mostrando las primeras 500 ventas; acota el periodo</p>` : "";

  const byCatalog = Array.isArray(summary?.byCatalog) ? summary.byCatalog : [];
  const subtotals = byCatalog.length
    ? `<section class="sales-by-catalog" aria-label="Subtotales por catálogo">
        <h3>Por catálogo</h3>
        <div class="sales-table-wrap"><table class="sales-subtotals">
          <thead><tr><th>Catálogo</th><th>Piezas</th><th>Total vendido</th><th>Costo</th><th>Ganancia</th></tr></thead>
          <tbody>${byCatalog.map((c) => `<tr>
            <td data-label="Catálogo">${h(String(c.name ?? c.id ?? ""))}</td>
            <td data-label="Piezas">${h(String(num(c.count)))}</td>
            <td data-label="Total vendido">${h(saleMoney(c.revenue))}</td>
            <td data-label="Costo">${h(saleMoney(c.cost))}</td>
            <td data-label="Ganancia">${h(saleMoney(c.profit))}</td>
          </tr>`).join("")}</tbody>
        </table></div>
      </section>`
    : "";

  const table = list.length
    ? `<div class="sales-table-wrap"><table class="sales-table">
        <thead><tr><th>Fecha y hora</th><th>Producto</th><th>Catálogo</th><th>Precio de lista</th><th>Precio de venta</th><th>Costo</th><th>Ganancia</th><th>Nota</th><th>Acción</th></tr></thead>
        <tbody>${list.map((s) => salesRowHTML(s, catalogs)).join("")}</tbody>
      </table></div>`
    : `<p class="msg">No hay ventas en este periodo.</p>`;

  const printHeader = `<div class="sales-print-header print-only">
      <h2>Corte de caja</h2>
      ${periodLabel ? `<p>${h(String(periodLabel))}</p>` : ""}
      ${printedAt ? `<p>Impreso: ${h(fmtDateTime(printedAt))}</p>` : ""}
    </div>`;

  return `<section class="sales-report" aria-label="Corte de caja">
    ${printHeader}
    <section class="summary sales-summary" aria-label="Totales del corte">${cards}</section>
    ${withoutNote}
    ${truncatedNote}
    ${subtotals}
    <section class="sales-list" aria-label="Ventas del periodo">
      <h3>Ventas</h3>
      ${table}
    </section>
  </section>`;
}

/* ---------- Apartados en el panel (RF-31) ---------- */

/* Insignia con el conteo de apartados nuevos; el listener de app.js la
 * actualiza por [data-reservations-badge]. Sin nuevos queda oculta. */
export function newReservationsBadgeHTML(count = 0) {
  const n = Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
  return `<span class="tab-badge" data-reservations-badge${n ? "" : " hidden"}>${h(String(n))}</span>`;
}

/* Una fila de apartado: nombre (si hay), teléfono tel:, fecha local, estado
 * y acciones según el estado. El WhatsApp va al teléfono del interesado con
 * el mensaje de la tienda; todo texto dinámico va escapado. */
export function reservationRowHTML(r, { siteName = "", defaultCountryCode = APP.defaultCountryCode } = {}) {
  const item = r ?? {};
  const telDigits = String(item.phone ?? "").replace(/\D/g, "");
  const waText = `Hola, te escribo de ${siteName} sobre tu apartado de "${item.productName ?? ""}"`;
  const waLink = waLinkForPhone(item.phone, defaultCountryCode, waText);
  const id = h(String(item.id ?? ""));
  const actionBtn = (attr, label, cls = "btn ghost") =>
    `<button type="button" class="${cls}" data-reservation-${attr}="${id}">${h(label)}</button>`;
  const actions = [
    waLink ? `<a class="btn ghost" href="${h(waLink)}" target="_blank" rel="noopener">WhatsApp</a>` : "",
    item.status === "nuevo" ? actionBtn("contact", "Contactado") : "",
    item.status !== "cerrado" ? actionBtn("close", "Cerrar") : "",
    item.status !== "cerrado" ? actionBtn("sell", "Registrar venta") : "",
    actionBtn("delete", "Borrar", "btn danger"),
  ].join("");
  return `<article class="reservation-row" data-reservation-id="${id}">
    <div class="reservation-main">
      ${item.name ? `<strong class="reservation-name">${h(item.name)}</strong>` : ""}
      <a class="reservation-phone" href="tel:${telDigits}">${h(String(item.phone ?? ""))}</a>
      <time class="reservation-date">${h(fmtDateTime(item.createdAt))}</time>
      <span class="reservation-status">${h(statusLabel(item.status))}</span>
    </div>
    <div class="reservation-actions">${actions}</div>
  </article>`;
}

/* Lista de apartados agrupada por producto (groupByProduct), cada grupo con
 * su «N interesado(s)» y sus filas. Sin apartados, mensaje de vacío. */
export function reservationsHTML(reservations, { siteName = "", defaultCountryCode = APP.defaultCountryCode } = {}) {
  const groups = groupByProduct(reservations);
  if (!groups.length) return `<p class="msg">No hay apartados para mostrar.</p>`;
  const opts = { siteName, defaultCountryCode };
  return `<section class="reservations-list" aria-label="Apartados">${groups.map((g) => {
    const n = g.items.length;
    const interesados = n === 1 ? "1 interesado" : `${n} interesados`;
    return `<article class="reservation-group">
      <h4 class="reservation-product">${h(g.productName || g.productId)}</h4>
      <p class="reservation-count">${h(interesados)}</p>
      ${g.items.map((r) => reservationRowHTML(r, opts)).join("")}
    </article>`;
  }).join("")}</section>`;
}