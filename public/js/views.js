import { escapeHtml as h, formatPrice, availabilityLabel } from "./format.js";
import { APP } from "./config.js";
import { contactUrl } from "./contact.js";
import { catalogOf } from "./catalogs.js";
import { iconHTML } from "./icons.js";

const money = (n) => formatPrice(n, APP);

/* Barra de catálogos (RF-13): «Todos» + un enlace por catálogo. */
export function catalogNavHTML(catalogs, activeId = null) {
  const list = Array.isArray(catalogs) ? catalogs : [];
  const active = !activeId;
  return `<nav class="catalog-nav" aria-label="Catálogos">
    <a class="catalog-link${active ? " active" : ""}" href="#/"${active ? ' aria-current="page"' : ""}>Todos</a>
    ${list.map((c) => {
      const current = activeId === c.id;
      // Icono del catálogo: nombre validado por iconHTML/normalizeIcon (fi-rr-*/fi-br-*).
      return `<a class="catalog-link${current ? " active" : ""}" href="#/c/${encodeURIComponent(c.id)}"${current ? ' aria-current="page"' : ""}>${iconHTML(c.icon)}${h(c.name)}</a>`;
    }).join("")}
  </nav>`;
}

/* Portada (RF-13, RF-15): portada, tarjetas de catálogos con conteo + todos los productos. */
export function homeHTML(catalogs, products = []) {
  const list = Array.isArray(catalogs) ? catalogs : [];
  const items = Array.isArray(products) ? products : [];
  const cards = list.map((c, i) => {
    const count = items.filter((p) => catalogOf(p) === c.id).length;
    // Fondo pastel rotativo --p1…--p5; el icono sale del catálogo (validado).
    return `<a class="catalog-card p${(i % 5) + 1}" href="#/c/${encodeURIComponent(c.id)}">
      ${iconHTML(c.icon)}
      <h3>${h(c.name)}</h3>
      <p>${h(String(count))} productos</p>
    </a>`;
  }).join("");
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
    ${listHTML(items)}
  </section>`;
}

/* Página de un catálogo (RF-13): nombre, conteo y grid. */
export function catalogPageHTML(catalog, products = []) {
  const items = Array.isArray(products) ? products : [];
  const name = catalog?.name ?? "";
  const body = items.length
    ? listHTML(items)
    : '<p class="msg">Aún no hay productos en este catálogo.</p>';
  return `<section class="catalog-page" aria-labelledby="catalogTitle">
    <h1 id="catalogTitle">${h(name)}</h1>
    <p class="catalog-count">${h(String(items.length))} productos</p>
    ${body}
  </section>`;
}


export function listHTML(products, q = "") {
  const t = q.trim().toLowerCase();
  const items = t ? products.filter((p) => (p.name ?? "").toLowerCase().includes(t)) : products;
  if (!items.length) {
    return `<p class="msg">${products.length ? "Ningún producto coincide con tu búsqueda." : "Aún no hay productos en el catálogo."}</p>`;
  }
  return `<section class="grid">${items.map((p) => `
    <a class="tile" href="#/producto/${encodeURIComponent(p.id)}">
      <div class="ph"><img src="${h(p.thumb)}" alt="${h(p.name)}" loading="lazy">${p.availability !== "disponible" ? `<span class="tag">${h(availabilityLabel(p.availability))}</span>` : ""}</div>
      <h3>${h(p.name)}</h3><span class="price">${money(p.price)}</span>
    </a>`).join("")}</section>`;
}

export function detailHTML(p, { pageUrl = "", whatsapp = APP.whatsapp, catalog = null } = {}) {
  const photos = p.photos?.length ? p.photos : [p.thumb];
  // RF-12: vendido → sin botón de WhatsApp; el resto de estados siguen igual.
  const sold = p.availability === "vendido";
  const wa = sold ? "" : contactUrl(whatsapp, p, { pageUrl, priceText: money(p.price) });
  const waLabel = p.availability === "disponible" ? "Preguntar por WhatsApp" : "Preguntar cuándo habrá";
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
      <div class="price">${money(p.price)}</div>
      <p class="${p.availability === "disponible" ? "ok" : "bad"}">${availabilityLabel(p.availability)}</p>
      ${sold ? `<p class="bad">Este producto ya fue vendido.</p>` : ""}
      <p class="desc">${h(p.description)}</p>
      ${wa ? `<a class="btn wa" href="${h(wa)}" target="_blank" rel="noopener">${iconHTML("fi-brands-whatsapp")}${waLabel}</a>` : ""}
    </div>
  </article>`;
}

/* Resumen del panel admin (RF-10): `s` es el resultado de summarize().
 * Cuatro tarjetas: Productos · Inversión total · Valor de venta · Ganancia estimada.
 * Todo texto dinámico por escapeHtml; importes con formatPrice + APP. */
export function summaryHTML(s) {
  const num = (n) => (typeof n === "number" && Number.isFinite(n) ? n : 0);
  const total = num(s?.totalProducts);
  const available = num(s?.available);
  const soldOut = num(s?.soldOut);
  const withoutCost = num(s?.withoutCost);
  const profit = num(s?.profit);
  const marginPct = s?.marginPct ?? null;
  const hasMargin = marginPct !== null && Number.isFinite(marginPct);
  const profitClass = profit > 0 ? " ok" : profit < 0 ? " bad" : "";

  const card = (title, value, sub = "", cls = "") => `
    <article class="summary-card">
      <h3 class="summary-title">${title}</h3>
      <p class="summary-value${cls}">${value}</p>${sub}
    </article>`;

  const cards = [
    card("Productos", h(String(total)), `<p class="summary-sub">${h(String(available))} disponibles · ${h(String(soldOut))} agotados</p>`),
    card("Inversión total", h(money(num(s?.investment)))),
    card("Valor de venta", h(money(num(s?.salesValue)))),
    card("Ganancia estimada", h(money(profit)), hasMargin ? `<p class="summary-sub">Margen: ${h(String(marginPct))}%</p>` : "", profitClass),
  ].join("");

  const withoutCostNote = withoutCost > 0
    ? `<p class="summary-warn">${h(String(withoutCost))} producto(s) sin costo registrado, no incluidos en los importes</p>`
    : "";

  return `<section class="summary" aria-label="Resumen del panel">
    ${cards}${withoutCostNote}
    <p class="summary-note">Se cuenta 1 unidad por producto</p>
  </section>`;
}
