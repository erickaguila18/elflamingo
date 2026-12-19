import test from "node:test";
import assert from "node:assert/strict";
import { summaryHTML, detailHTML, listHTML, catalogNavHTML, homeHTML, catalogPageHTML, searchBarHTML, filterDialogHTML, socialsHTML, loadMoreHTML, drawerHTML, catalogSummaryHTML, salesReportHTML, salesRowHTML, reservationsHTML, reservationRowHTML, newReservationsBadgeHTML, topViewedHTML } from "../public/js/views.js";
import { summarizeSales } from "../public/js/sales.js";
import { summarize, summarizeByCatalog, investmentShares } from "../public/js/stats.js";
import { resolveCatalogs } from "../public/js/catalogs.js";
import { formatPrice, escapeHtml } from "../public/js/format.js";
import { APP } from "../public/js/config.js";
import { DEFAULT_FILTERS } from "../public/js/filters.js";

const money = (n) => escapeHtml(formatPrice(n, APP));

// Criterio de aceptación RF-10 (spec): ejemplo A + B (1 pieza en existencia cada uno)
const A = { id: "a", price: 100, availability: "disponible" }; // costo 60
const B = { id: "b", price: 200, availability: "disponible" }; // costo 150
const PRIV_AB = {
  a: { cost: 60, stock: 1, sold: 0 },
  b: { cost: 150, stock: 1, sold: 0 },
};

// 2 productos, inversión 210, valor de venta 300, ganancia 90, margen 30% (RF-10)
const summaryAB = () => summarize([A, B], PRIV_AB);

test("aparecen los cuatro títulos", () => {
  const html = summaryHTML(summaryAB());
  for (const title of ["Productos", "Inversión total", "Valor de venta", "Ganancia estimada"]) {
    assert.ok(html.includes(title), `falta el título «${title}»`);
  }
});

test("los importes formateados del ejemplo A + B de la spec", () => {
  const html = summaryHTML(summaryAB());
  assert.ok(html.includes(money(210)), `inversión total formateada ${money(210)}`);
  assert.ok(html.includes(money(300)), `valor de venta formateada ${money(300)}`);
  assert.ok(html.includes(money(90)), `ganancia estimada formateada ${money(90)}`);
  assert.ok(html.includes("Margen: 30%"), "margen 30%");
});

test("Productos muestra N productos y M piezas en existencia · K vendidas", () => {
  const html = summaryHTML(summaryAB());
  assert.ok(html.includes("2 productos"), "2 productos");
  assert.ok(html.includes("2 piezas en existencia · 0 vendidas"), "2 piezas en existencia · 0 vendidas");
  assert.ok(!html.includes("disponibles"), "ya no muestra el desglose de disponibilidad");
});

test("Productos con existencias: 3 piezas en existencia · 3 vendidas", () => {
  const html = summaryHTML(summarize(
    [
      { id: "a", price: 100, availability: "disponible" },
      { id: "b", price: 200, availability: "disponible" },
    ],
    {
      a: { cost: 60, stock: 3, sold: 2 },
      b: { cost: 150, stock: 0, sold: 1 },
    }
  ));
  assert.ok(html.includes("2 productos"), "2 productos");
  assert.ok(html.includes("3 piezas en existencia · 3 vendidas"), "3 piezas en existencia · 3 vendidas");
});

/* ---------- ganancia realizada vs por realizar (RF-10 + RF-12) ---------- */

// A disponible 100/60 + B vendido 200/150 → total 90, realizada 50, por realizar 40, 1 vendido
const summarySold = () => summarize(
  [A, { id: "b", price: 200, availability: "vendido" }],
  { a: { cost: 60, stock: 1, sold: 0 }, b: { cost: 150, stock: 0, sold: 1 } }
);

test("ganancia estimada total + debajo 'Realizada: X · Por realizar: Y'", () => {
  const html = summaryHTML(summarySold());
  assert.ok(html.includes(money(90)), `ganancia estimada total formateada ${money(90)}`);
  assert.ok(
    html.includes(`Realizada: ${money(50)} · Por realizar: ${money(40)}`),
    "línea Realizada/Por realizar con importes formateados"
  );
  assert.ok(html.includes("Margen: 30%"), "el margen sigue apareciendo");
});

test("la línea de ganancia sale también sin vendidos (realizada 0, todo por realizar)", () => {
  const html = summaryHTML(summaryAB()); // sin vendidos: realizada 0, por realizar 90
  assert.ok(html.includes(`Realizada: ${money(0)} · Por realizar: ${money(90)}`));
});

test("Productos cuenta las piezas vendidas", () => {
  const html = summaryHTML(summarySold());
  assert.ok(html.includes("2 productos"), "2 productos");
  assert.ok(html.includes("1 piezas en existencia · 1 vendidas"), "1 pieza en existencia y 1 vendida");
});

test("la línea de 'sin costo' solo aparece cuando withoutCost > 0", () => {
  const complete = summaryHTML(summaryAB());
  assert.ok(!complete.includes("sin costo registrado"), "no aparece con todos los costos registrados");

  const missing = summaryHTML(summarize([A, B], { a: 60 })); // B sin costo en products_private
  assert.ok(
    missing.includes("1 producto(s) sin costo registrado, no incluidos en los importes"),
    "informa 1 producto sin costo"
  );

  const invalid = summaryHTML(summarize([A, B], { a: 60, b: "abc" })); // costo inválido
  assert.ok(invalid.includes("1 producto(s) sin costo registrado"), "el costo inválido también cuenta");
});

test("no aparece 'Margen' cuando marginPct es null", () => {
  // catálogo vacío → valor de venta 0 → marginPct null (RF-10)
  const empty = summaryHTML(summarize([], {}));
  assert.ok(!empty.includes("Margen"), "catálogo vacío no muestra margen");

  // sin costo válido → valor de venta 0 → marginPct null
  const noCost = summaryHTML(summarize([A], {}));
  assert.ok(!noCost.includes("Margen"), "sin costo no muestra margen");
});

test("nota pequeña 'Importes calculados con existencias y piezas vendidas'", () => {
  const html = summaryHTML(summaryAB());
  assert.ok(html.includes("Importes calculados con existencias y piezas vendidas"));
  assert.ok(!html.includes("Se cuenta 1 unidad por producto"), "ya no aparece la nota de 1 unidad");
});

test("ganancia en clase ok si es positiva y bad si es negativa", () => {
  const positive = summaryHTML(summaryAB()); // ganancia 90
  assert.match(positive, /summary-value ok[^"]*"[^>]*>[^<]*<\/p>/);
  const negative = summaryHTML(summarize([A], { a: 500 })); // ganancia -400
  assert.ok(negative.includes("summary-value bad"), "ganancia negativa en bad");
});

/* ---------- detailHTML · botón de WhatsApp (RF-08) ---------- */

const WA_PRODUCT = { id: "p1", name: "Osito", description: "Suave", price: 100, availability: "disponible", photos: ["x"], thumb: "x" };
const WA_NUMBER = "+52 55 1234 5678";

test("detailHTML sin número no hay botón de WhatsApp", () => {
  const html = detailHTML(WA_PRODUCT, { whatsapp: "" });
  assert.ok(!html.includes("wa.me"), "no hay enlace wa.me");
  assert.ok(!html.includes("Preguntar por WhatsApp"), "no hay botón disponible");
  assert.ok(!html.includes("Preguntar cuándo habrá"), "no hay botón agotado");
});

test("detailHTML sin número válido no hay botón de WhatsApp", () => {
  const html = detailHTML(WA_PRODUCT, { whatsapp: "no-es-un-numero" });
  assert.ok(!html.includes("wa.me"));
  assert.ok(!html.includes("Preguntar"));
});

test("detailHTML con número hay enlace wa.me en pestaña nueva con rel=noopener", () => {
  const html = detailHTML(WA_PRODUCT, { whatsapp: WA_NUMBER, pageUrl: "https://x.test/#/producto/p1" });
  assert.ok(html.includes("https://wa.me/525512345678?text="), "enlace wa.me con dígitos y mensaje codificado");
  assert.ok(html.includes('target="_blank"'), "target=_blank");
  assert.ok(html.includes('rel="noopener"'), "rel=noopener");
  assert.ok(html.includes("Preguntar por WhatsApp"), "texto del botón disponible");
  assert.ok(!html.includes("Preguntar cuándo habrá"));
});

test("detailHTML producto agotado muestra 'Preguntar cuándo habrá'", () => {
  const html = detailHTML({ ...WA_PRODUCT, availability: "agotado" }, { whatsapp: WA_NUMBER });
  assert.ok(html.includes("Preguntar cuándo habrá"), "texto del botón agotado");
  assert.ok(!html.includes("Preguntar por WhatsApp"));
  assert.ok(html.includes("https://wa.me/525512345678?text="));
});

test("detailHTML el nombre con <script> aparece escapado", () => {
  const html = detailHTML({ ...WA_PRODUCT, name: "<script>alert(1)</script>" }, { whatsapp: WA_NUMBER });
  assert.ok(!html.includes("<script>"), "no hay etiqueta script sin escapar");
  assert.ok(html.includes("&lt;script&gt;"), "nombre escapado con escapeHtml");
  assert.ok(!html.includes(encodeURIComponent("<script>alert(1)</script>") + '"'), "el enlace no inyecta HTML");
});

test("detailHTML no incluye el precio de inversión en el mensaje de WhatsApp", () => {
  const html = detailHTML({ ...WA_PRODUCT, cost: 424242 }, { whatsapp: WA_NUMBER, pageUrl: "https://x.test" });
  assert.ok(!html.includes("424242"));
  assert.ok(!html.includes(encodeURIComponent("424242")));
});

/* ---------- estado vendido (RF-12) ---------- */

const SOLD = { id: "p1", name: "Osito", description: "Suave", price: 100, availability: "vendido", photos: ["x"], thumb: "x" };

test("listHTML producto vendido muestra etiqueta 'Vendido'", () => {
  const html = listHTML([SOLD]);
  assert.ok(html.includes('<span class="tag">Vendido</span>'), "etiqueta Vendido");
});

test("listHTML la etiqueta aparece para cualquier estado distinto de 'disponible'", () => {
  const tag = (a) => listHTML([{ ...SOLD, availability: a }]);
  assert.ok(tag("agotado").includes('<span class="tag">Agotado</span>'), "agotado → Agotado");
  assert.ok(tag("vendido").includes('<span class="tag">Vendido</span>'), "vendido → Vendido");
  assert.ok(!tag("disponible").includes('class="tag"'), "disponible → sin etiqueta");
});

test("detailHTML producto vendido muestra 'Este producto ya fue vendido.'", () => {
  const html = detailHTML(SOLD, { whatsapp: WA_NUMBER });
  assert.ok(html.includes("Este producto ya fue vendido."), "mensaje de vendido");
  assert.ok(!html.includes("Este juguete"), "no usa 'juguete'");
});

test("detailHTML producto vendido NO muestra botón de WhatsApp aunque haya número", () => {
  const html = detailHTML(SOLD, { whatsapp: WA_NUMBER, pageUrl: "https://x.test/#/producto/p1" });
  assert.ok(!html.includes("wa.me"), "no hay enlace wa.me");
  assert.ok(!html.includes("Preguntar"), "ningún botón de WhatsApp");
});

/* ---------- bajo pedido (RF-27, interfaz pública) ---------- */

// Con price numérico y cost «por error»: nunca deben aparecer.
const PRE = { ...WA_PRODUCT, price: 98765, cost: 424242, availability: "pedido", fulfillment: "preorder" };

test("RF-27 listHTML: etiqueta Bajo pedido y Precio por cotizar, sin ningún importe ni costo", () => {
  for (const p of [PRE, { ...PRE, fulfillment: undefined }, { ...PRE, availability: "disponible" }]) {
    const html = listHTML([p]);
    assert.ok(html.includes("Bajo pedido"), "etiqueta Bajo pedido");
    assert.ok(html.includes("tag-preorder"), "variante de etiqueta");
    assert.ok(html.includes("Precio por cotizar"), "precio por cotizar en lugar del precio");
    assert.ok(!html.includes("98765"), "sin el precio numérico");
    assert.ok(!html.includes(money(98765)), "sin el precio formateado");
    assert.ok(!html.includes("424242"), "sin el costo");
  }
});

test("RF-27 detailHTML: Precio por cotizar con su texto, botón Cotizar por WhatsApp y mensaje sin precio ni costo", () => {
  const html = detailHTML(PRE, { whatsapp: WA_NUMBER, pageUrl: "https://x.test/#/producto/p1" });
  assert.ok(html.includes("Precio por cotizar"), "bloque de precio por cotizar");
  assert.ok(html.includes("Este producto se consigue bajo pedido. Escríbenos para conocer el precio y el tiempo de entrega."), "texto de bajo pedido");
  assert.ok(html.includes("Cotizar por WhatsApp"), "botón de cotización");
  assert.ok(html.includes("Bajo pedido"), "etiqueta de disponibilidad");
  assert.ok(html.includes("https://wa.me/525512345678?text="), "enlace wa.me");
  assert.ok(!html.includes("98765") && !html.includes(money(98765)), "sin el precio en el HTML");
  assert.ok(!html.includes("424242"), "sin el costo en el HTML");
  const msg = decodeURIComponent(html.slice(html.indexOf("?text=") + 6, html.indexOf('"', html.indexOf("?text="))));
  assert.equal(msg, 'Hola, quisiera cotizar el producto "Osito". ¿Me das precio y tiempo de entrega?\nhttps://x.test/#/producto/p1');
  assert.ok(!msg.includes("98765") && !msg.includes("424242"), "sin precio ni costo en el mensaje");
});

test("RF-27 detailHTML sin WhatsApp: sigue Precio por cotizar y no aparece ningún importe", () => {
  const html = detailHTML({ ...PRE, availability: "disponible" }, { whatsapp: "" });
  assert.ok(html.includes("Precio por cotizar"));
  assert.ok(html.includes("Este producto se consigue bajo pedido."));
  assert.ok(!html.includes("wa.me"));
  assert.ok(!html.includes("98765"));
});

/* ---------- botón Apartar en el detalle (RF-30) ---------- */

test("RF-30 detailHTML: producto disponible muestra el botón «Apartar» con id y data-product-id", () => {
  const html = detailHTML(WA_PRODUCT, { whatsapp: "" });
  assert.ok(html.includes('id="reserveBtn"'), "id reserveBtn");
  assert.ok(html.includes('data-product-id="p1"'), "data-product-id con el id del producto");
  assert.ok(html.includes(">Apartar</button>"), "texto Apartar");
  assert.ok(!html.includes(">Pedirlo</button>"), "sin texto de pedido");
});

test("RF-30 detailHTML: producto bajo pedido muestra «Pedirlo» en lugar de «Apartar»", () => {
  for (const p of [PRE, { ...WA_PRODUCT, availability: "pedido" }]) {
    const html = detailHTML(p, { whatsapp: WA_NUMBER });
    assert.ok(html.includes('id="reserveBtn"'), "id reserveBtn");
    assert.ok(html.includes(">Pedirlo</button>"), "texto Pedirlo");
    assert.ok(!html.includes(">Apartar</button>"), "sin texto Apartar");
  }
});

test("RF-30 detailHTML: producto agotado o vendido no muestra el botón de apartado", () => {
  for (const p of [{ ...WA_PRODUCT, availability: "agotado" }, SOLD]) {
    const html = detailHTML(p, { whatsapp: WA_NUMBER });
    assert.ok(!html.includes("reserveBtn"), `sin reserveBtn con availability ${p.availability}`);
    assert.ok(!html.includes(">Apartar</button>"));
    assert.ok(!html.includes(">Pedirlo</button>"));
  }
});

test("RF-30 detailHTML: ningún dato del usuario se interpola sin escapar en el botón Apartar", () => {
  const evil = {
    ...WA_PRODUCT,
    id: 'p1" onclick="alert(1)',
    name: "<script>alert(1)</script>",
    description: '<img src=x onerror="alert(2)">',
  };
  const html = detailHTML(evil, { whatsapp: WA_NUMBER });
  assert.ok(!html.includes('<script>alert(1)</script>'), "nombre escapado");
  assert.ok(!html.includes('onclick="alert(1)"'), "el id no rompe el atributo");
  assert.ok(!html.includes('<img src=x onerror="alert(2)">'), "descripción escapada");
  assert.ok(html.includes('data-product-id="p1&quot; onclick=&quot;alert(1)"'), "data-product-id escapado con escapeHtml");
  assert.ok(html.includes("&lt;script&gt;"), "nombre como texto escapado");
});

test("RF-27 summaryHTML: · P bajo pedido solo cuando onRequest > 0", () => {
  const conPedido = summaryHTML({ ...summaryAB(), onRequest: 2 });
  assert.ok(conPedido.includes("2 piezas en existencia · 0 vendidas · 2 bajo pedido"), "tarjeta Productos con bajo pedido");
  const sinPedido = summaryHTML(summaryAB());
  assert.ok(!sinPedido.includes("bajo pedido"), "sin onRequest no se muestra");
});

test("RF-27 salesRowHTML: etiqueta Pedido solo cuando fulfillment es preorder", () => {
  const pedido = salesRowHTML({ ...SALES_RF26[0], fulfillment: "preorder" }, SALES_CATALOGS);
  assert.ok(pedido.includes("Pedido"), "etiqueta Pedido");
  assert.ok(pedido.includes("sales-preorder-tag"), "clase de la etiqueta");
  const normal = salesRowHTML(SALES_RF26[0], SALES_CATALOGS);
  assert.ok(!normal.includes("sales-preorder-tag"), "sin etiqueta en venta normal");
});

/* ---------- catálogos públicos (RF-13) ---------- */

const CATALOGS = [
  { id: "juguetes", name: "Juguetes", icon: "fi-rr-box", order: 1 },
  { id: "perfumes", name: "Perfumes", icon: "fi-br-star", order: 2 },
];
const P = (id, name, catalogId) => ({ id, name, price: 100, availability: "disponible", thumb: "x", catalogId });
const CATALOG_PRODUCTS = [
  P("p1", "Osito", "juguetes"),
  P("p2", "Perfume floral", "perfumes"),
  P("p3", "Producto viejo"), // sin catalogId → juguetes
];

test("catalogNavHTML muestra Todos y un enlace por catálogo con icono", () => {
  const html = catalogNavHTML(CATALOGS, null);
  assert.ok(html.includes('href="#/"'), "enlace Todos");
  assert.ok(html.includes('href="#/c/juguetes"'), "enlace Juguetes");
  assert.ok(html.includes('href="#/c/perfumes"'), "enlace Perfumes");
  assert.ok(html.includes('<i class="fi fi-rr-box" aria-hidden="true"></i>'), "icono normalizado");
  assert.ok(html.includes('<i class="fi fi-br-star" aria-hidden="true"></i>'), "icono remoto válido");
  assert.ok(html.includes('aria-current="page"'), "Todos activo en la portada");
});

test("catalogNavHTML marca el catálogo activo con aria-current", () => {
  const html = catalogNavHTML(CATALOGS, "perfumes");
  assert.match(html, /class="catalog-link active" href="#\/c\/perfumes"[^>]*aria-current="page"/);
  assert.ok(!/class="catalog-link active" href="#\/c\/juguetes"/.test(html));
  assert.ok(!/class="catalog-link active" href="#\/"[^>]*aria-current/.test(html), "Todos no está activo");
});

test("catalogNavHTML normaliza iconos inválidos y escapa nombres", () => {
  const html = catalogNavHTML([{ id: "x", name: '<script>alert(1)</script>', icon: "invalido" }], "x");
  assert.ok(html.includes("&lt;script&gt;alert(1)&lt;/script&gt;"), "nombre escapado");
  assert.ok(!html.includes("<script>"), "sin etiqueta script");
  assert.ok(html.includes('<i class="fi fi-rr-box" aria-hidden="true"></i>'), "icono inválido → fi-rr-box");
});

test("homeHTML muestra Catálogos con conteos y Todos los productos", () => {
  const html = homeHTML(CATALOGS, CATALOG_PRODUCTS);
  assert.ok(html.includes("Catálogos"), "sección Catálogos");
  assert.ok(html.includes("Todos los productos"), "sección Todos los productos");
  assert.ok(html.includes("Juguetes"), "tarjeta Juguetes");
  assert.ok(html.includes("Perfumes"), "tarjeta Perfumes");
  assert.ok(html.includes("2 productos"), "juguetes cuenta el producto sin catalogId");
  assert.ok(html.includes("1 productos"), "perfumes cuenta solo su producto");
  for (const name of ["Osito", "Perfume floral", "Producto viejo"]) {
    assert.ok(html.includes(name), `grid incluye ${name}`);
  }
});

test("homeHTML escapa nombres de catálogo y producto", () => {
  const html = homeHTML(
    [{ id: "x", name: "<b>Cat</b>", icon: "fi-rr-box", order: 1 }],
    [P("p1", "<script>alert(1)</script>", "x")]
  );
  assert.ok(html.includes("&lt;b&gt;Cat&lt;/b&gt;"), "nombre de catálogo escapado");
  assert.ok(html.includes("&lt;script&gt;alert(1)&lt;/script&gt;"), "nombre de producto escapado");
  assert.ok(!html.includes("<b>Cat</b>"), "sin HTML del catálogo");
  assert.ok(!html.includes("<script>"), "sin script del producto");
});

test("catalogPageHTML muestra nombre, conteo y grid", () => {
  const html = catalogPageHTML(CATALOGS[1], [CATALOG_PRODUCTS[1]]);
  assert.ok(html.includes("<h1"), "título");
  assert.ok(html.includes("Perfumes"), "nombre del catálogo");
  assert.ok(html.includes("1 productos"), "conteo");
  assert.ok(html.includes("Perfume floral"), "producto en el grid");
});

test("catalogPageHTML vacío muestra el mensaje específico", () => {
  const html = catalogPageHTML(CATALOGS[0], []);
  assert.ok(html.includes("Aún no hay productos en este catálogo."));
  assert.ok(!html.includes('class="grid"'), "no pinta grid vacío");
});

test("catalogPageHTML escapa el nombre del catálogo", () => {
  const html = catalogPageHTML({ id: "x", name: '<img src=x onerror="alert(1)">' }, []);
  assert.ok(html.includes("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;"), "nombre escapado");
  assert.ok(!html.includes("<img"), "sin etiqueta img");
});

/* ---------- carga por tandas (RF-19) ---------- */

test("loadMoreHTML con productos y sin terminar muestra el botón Ver más productos", () => {
  const html = loadMoreHTML({ hasItems: true });
  assert.ok(html.includes('aria-live="polite"'), "contenedor aria-live");
  assert.ok(html.includes('id="loadMore"'), "botón loadMore");
  assert.ok(html.includes("Ver más productos"), "texto del botón");
  assert.ok(!html.includes("Cargando…"), "no está cargando");
  assert.ok(!html.includes("No hay más productos"), "todavía hay más");
});

test("loadMoreHTML mientras carga muestra Cargando… sin botón", () => {
  const html = loadMoreHTML({ loading: true, hasItems: true });
  assert.ok(html.includes('aria-live="polite"'), "contenedor aria-live");
  assert.ok(html.includes("Cargando…"), "texto Cargando…");
  assert.ok(!html.includes('id="loadMore"'), "sin botón");
});

test("loadMoreHTML sin más productos muestra No hay más productos", () => {
  const html = loadMoreHTML({ hasItems: true, done: true });
  assert.ok(html.includes('aria-live="polite"'), "contenedor aria-live");
  assert.ok(html.includes("No hay más productos"), "texto final");
  assert.ok(!html.includes('id="loadMore"'), "sin botón");
});

test("loadMoreHTML sin productos no pinta nada", () => {
  assert.equal(loadMoreHTML({ hasItems: false }), "");
  assert.equal(loadMoreHTML(), "");
});

test("homeHTML con conteos desconocidos omite «N productos»", () => {
  const html = homeHTML(CATALOGS, CATALOG_PRODUCTS, { counts: { juguetes: null } });
  assert.ok(!html.includes("2 productos"), "no pinta el conteo de juguetes");
  assert.ok(!html.includes("1 productos"), "no pinta el conteo de perfumes");
  assert.ok(html.includes("Juguetes"), "la tarjeta sigue");
  assert.ok(html.includes("Perfumes"), "la otra tarjeta sigue");
  assert.match(html, /data-catalog-count="juguetes"[^>]*hidden/, "conteo oculto");
});

test("homeHTML usa los conteos recibidos", () => {
  const html = homeHTML(CATALOGS, CATALOG_PRODUCTS, { counts: { juguetes: 7, perfumes: 3 } });
  assert.ok(html.includes("7 productos"));
  assert.ok(html.includes("3 productos"));
  assert.ok(!html.includes("2 productos"), "no usa el conteo de la lista cargada");
});

test("homeHTML con paginación pinta el botón Ver más productos", () => {
  const html = homeHTML(CATALOGS, CATALOG_PRODUCTS, {
    filters: { ...DEFAULT_FILTERS, catalogId: "juguetes" },
    counts: { juguetes: 2, perfumes: 1 },
    paging: { hasItems: true },
  });
  assert.ok(html.includes("Ver más productos"), "botón de paginación");
  assert.ok(html.includes('id="loadMore"'), "id del botón");
});

test("catalogPageHTML con conteo desconocido omite «N productos»", () => {
  const html = catalogPageHTML(CATALOGS[1], [CATALOG_PRODUCTS[1]], { count: null });
  assert.ok(!/\d+ productos/.test(html), "sin conteo");
  assert.ok(html.includes("Perfume floral"), "producto en el grid");
});

test("catalogPageHTML usa el conteo recibido", () => {
  const html = catalogPageHTML(CATALOGS[1], [CATALOG_PRODUCTS[1]], { count: 9 });
  assert.ok(html.includes("9 productos"), "conteo total");
  assert.ok(!html.includes("1 productos"), "no usa los productos mostrados");
});

test("catalogPageHTML con paginación pinta el botón Ver más productos", () => {
  const html = catalogPageHTML(CATALOGS[1], [CATALOG_PRODUCTS[1]], { paging: { hasItems: true } });
  assert.ok(html.includes("Ver más productos"), "botón de paginación");
});

test("detailHTML con catálogo enlaza de vuelta a #/c/<id>", () => {
  const html = detailHTML(WA_PRODUCT, { catalog: CATALOGS[1] });
  assert.ok(html.includes('href="#/c/perfumes"'), "enlace al catálogo");
  assert.ok(html.includes("Volver a Perfumes"), "texto Volver a <nombre>");
});

test("detailHTML sin catálogo vuelve a la portada", () => {
  const html = detailHTML(WA_PRODUCT, {});
  assert.ok(html.includes('href="#/"'), "enlace a la portada");
  assert.ok(html.includes("Volver al catálogo"), "texto genérico");
});

/* ---------- barra y panel de filtros (RF-14) ---------- */

test("searchBarHTML muestra Todos, los catálogos y el campo de búsqueda", () => {
  const html = searchBarHTML(CATALOGS, { ...DEFAULT_FILTERS, q: "osito" });
  assert.ok(html.includes('id="filtersBar"'), "formulario de filtros");
  assert.ok(html.includes(">Todos</option>"), "opción Todos");
  assert.ok(html.includes(">Juguetes</option>"), "opción Juguetes");
  assert.ok(html.includes(">Perfumes</option>"), "opción Perfumes");
  assert.ok(html.includes('value="osito"'), "texto de búsqueda conservado");
  assert.ok(html.includes('type="submit"'), "botón de buscar");
  assert.ok(html.includes('id="openFilters"'), "botón Filtros");
  assert.ok(!html.includes("filter-count"), "sin filtros activos no hay contador");
});

test("searchBarHTML marca el catálogo seleccionado", () => {
  const html = searchBarHTML(CATALOGS, { ...DEFAULT_FILTERS, catalogId: "perfumes" });
  assert.match(html, /<option value="perfumes" selected>Perfumes<\/option>/);
  assert.ok(!/<option value="juguetes" selected>/.test(html), "solo uno seleccionado");
});

test("searchBarHTML muestra el contador de filtros activos sin contar el texto", () => {
  const html = searchBarHTML(CATALOGS, {
    ...DEFAULT_FILTERS,
    q: "osito",
    catalogId: "perfumes",
    minPrice: 10,
    sort: "price-asc",
    hideSold: true,
  });
  assert.match(html, /class="filter-count"[^>]*>4<\/span>/, "catálogo + mínimo + orden + ocultar = 4");
});

test("searchBarHTML escapa el texto de búsqueda y los nombres", () => {
  const html = searchBarHTML(
    [{ id: "x", name: '<b>Cat</b>' }],
    { ...DEFAULT_FILTERS, q: '"<script>alert(1)</script>' }
  );
  assert.ok(html.includes("&lt;b&gt;Cat&lt;/b&gt;"), "nombre de catálogo escapado");
  assert.ok(!html.includes("<b>Cat</b>"), "sin HTML del catálogo");
  assert.ok(!html.includes("<script>"), "sin script en la búsqueda");
});

test("filterDialogHTML contiene los campos, el orden y las acciones", () => {
  const html = filterDialogHTML({
    ...DEFAULT_FILTERS,
    minPrice: 50,
    maxPrice: 1250.5,
    sort: "price-desc",
    hideSold: true,
  });
  assert.ok(html.includes('<dialog id="filters"'), "dialog#filters");
  assert.ok(html.includes('<label for="minPrice">Precio mínimo</label>'), "etiqueta precio mínimo");
  assert.ok(html.includes('<label for="maxPrice">Precio máximo</label>'), "etiqueta precio máximo");
  assert.match(html, /id="minPrice"[^>]*value="50"/);
  assert.match(html, /id="maxPrice"[^>]*value="1250.5"/);
  assert.match(html, /<option value="price-desc" selected>Precio: mayor a menor<\/option>/);
  assert.match(html, /id="hideSold"[^>]*checked/);
  assert.ok(html.includes(">Limpiar</button>"), "botón Limpiar");
  assert.ok(html.includes(">Aplicar</button>"), "botón Aplicar");
});

test("filterDialogHTML por defecto: precios vacíos, orden reciente y sin ocultar vendidos", () => {
  const html = filterDialogHTML(DEFAULT_FILTERS);
  assert.match(html, /id="minPrice"[^>]*value=""/);
  assert.match(html, /id="maxPrice"[^>]*value=""/);
  assert.match(html, /<option value="recent" selected>Más recientes<\/option>/);
  assert.ok(!/id="hideSold"[^>]*checked/.test(html), "checkbox sin marcar");
});

test("RF-27 filterDialogHTML: ayuda de bajo pedido bajo los campos de precio", () => {
  const html = filterDialogHTML(DEFAULT_FILTERS);
  const help = "Los productos bajo pedido no tienen precio y se ocultan al filtrar por precio.";
  assert.ok(html.includes(help), "texto de ayuda");
  assert.ok(html.indexOf('id="maxPrice"') < html.indexOf(help), "después del precio máximo");
  assert.ok(html.indexOf(help) < html.indexOf('id="sort"'), "antes de Ordenar por");
});

/* ---------- redes sociales en el pie (RF-18) ---------- */

test("socialsHTML pinta enlaces seguros con target, rel, aria-label e icono de la red", () => {
  const html = socialsHTML([
    "https://www.instagram.com/mitienda",
    "facebook.com/mitienda",
  ]);
  assert.ok(html.includes('href="https://www.instagram.com/mitienda"'), "enlace Instagram");
  assert.ok(html.includes('href="https://facebook.com/mitienda"'), "enlace Facebook normalizado");
  assert.ok(html.includes('target="_blank"'), "abre en pestaña nueva");
  assert.ok(html.includes('rel="noopener noreferrer"'), "rel seguro");
  assert.ok(html.includes('aria-label="Instagram"'), "aria-label de Instagram");
  assert.ok(html.includes('aria-label="Facebook"'), "aria-label de Facebook");
  assert.ok(html.includes('<i class="fi fi-brands-instagram" aria-hidden="true"></i>'), "icono Instagram");
  assert.ok(html.includes('<i class="fi fi-brands-facebook" aria-hidden="true"></i>'), "icono Facebook");
});

test("socialsHTML usa icono genérico y dominio como etiqueta si la red no se reconoce", () => {
  const html = socialsHTML(["https://www.ejemplo.com/ruta"]);
  assert.ok(html.includes('aria-label="ejemplo.com"'), "etiqueta con el dominio");
  assert.ok(html.includes('<i class="fi fi-rr-link" aria-hidden="true"></i>'), "icono genérico de enlace");
});

test("socialsHTML descarta enlaces peligrosos o no http(s)", () => {
  const html = socialsHTML([
    "javascript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "ftp://ejemplo.com",
    "https://t.me/canal",
  ]);
  assert.ok(!html.includes("javascript:"), "sin javascript:");
  assert.ok(!html.includes("data:"), "sin data:");
  assert.ok(!html.includes("ftp://"), "sin ftp:");
  assert.ok(html.includes('href="https://t.me/canal"'), "conserva el enlace válido");
  assert.ok(html.includes('aria-label="Telegram"'), "solo un enlace");
});

test("socialsHTML escapa el enlace y no inyecta HTML", () => {
  const html = socialsHTML(['https://ejemplo.com/?x="><script>alert(1)</script>']);
  assert.ok(!html.includes("<script>"), "sin etiqueta script");
  assert.ok(html.includes("&lt;script&gt;"), "texto escapado");
  assert.ok(html.includes("&quot;&gt;"), "comillas escapadas");
});

test("socialsHTML con lista vacía o no array devuelve cadena vacía", () => {
  assert.equal(socialsHTML([]), "");
  assert.equal(socialsHTML(null), "");
  assert.equal(socialsHTML(undefined), "");
  assert.equal(socialsHTML("instagram.com/a"), "");
});

/* ---------- menú móvil (RF-20) ---------- */

test("drawerHTML sin sesión enlaza a Admin y no muestra Panel", () => {
  const html = drawerHTML({ user: null, socials: [] });
  assert.ok(html.includes('href="#/admin"'), "enlace al panel");
  assert.ok(html.includes("Admin"), "texto Admin");
  assert.ok(!html.includes(">Panel<"), "sin Panel sin sesión");
});

test("drawerHTML con sesión muestra Panel enlazado a #/admin", () => {
  const html = drawerHTML({ user: { uid: "u1" }, socials: [] });
  assert.ok(html.includes('href="#/admin"'), "enlace al panel");
  assert.ok(html.includes("Panel"), "texto Panel");
  assert.ok(!html.includes(">Admin<"), "sin Admin con sesión");
});

test("drawerHTML incluye el botón que abre Configuración", () => {
  const html = drawerHTML({ user: null, socials: [] });
  assert.ok(html.includes('id="drawerSettings"'), "botón de configuración");
  assert.ok(html.includes("Configuración"), "texto Configuración");
  assert.ok(html.includes("<button"), "es un botón");
});

test("drawerHTML pinta las redes sociales con socialsHTML y descarta enlaces peligrosos", () => {
  const html = drawerHTML({
    user: null,
    socials: ["https://www.instagram.com/mitienda", "javascript:alert(1)"],
  });
  assert.ok(html.includes('href="https://www.instagram.com/mitienda"'), "enlace válido");
  assert.ok(html.includes('aria-label="Instagram"'), "aria-label de la red");
  assert.ok(!html.includes("javascript:"), "sin enlaces peligrosos");
});

/* ---------- resumen por catálogo (RF-23) ---------- */

const CATALOGS23 = resolveCatalogs([]);
const PRODS23 = [
  { id: "a", price: 550, availability: "disponible", catalogId: "juguetes" },
  { id: "b", price: 5050, availability: "disponible", catalogId: "herramientas" },
];
const PRIV23 = { a: { cost: 500, stock: 2, sold: 0 }, b: { cost: 5000, stock: 2, sold: 0 } };
const byCatalogAB = () => summarizeByCatalog(PRODS23, PRIV23, CATALOGS23);

test("catalogSummaryHTML ejemplo A y B: título, barra con leyenda, tarjetas y porcentajes", () => {
  const result = byCatalogAB();
  const html = catalogSummaryHTML(result, investmentShares(result.rows));
  assert.ok(html.includes("Por catálogo"), "título de la sección");
  assert.ok(html.includes("Juguetes"), "tarjeta/leyenda Juguetes");
  assert.ok(html.includes("Herramientas"), "tarjeta/leyenda Herramientas");
  assert.ok(html.includes(money(1000)), `inversión Juguetes ${money(1000)}`);
  assert.ok(html.includes(money(10000)), `inversión Herramientas ${money(10000)}`);
  assert.ok(html.includes("Ganancia esperada"), "etiqueta de ganancia esperada");
  assert.ok(html.includes(money(100)), `ganancia esperada ${money(100)} en ambas tarjetas`);
  assert.ok(html.includes("Margen: 9.1%"), "margen Juguetes 9,1%");
  assert.ok(html.includes("Margen: 1%"), "margen Herramientas 1%");
  assert.ok(html.includes("9.1%"), "distribución 9,1%");
  assert.ok(html.includes("90.9%"), "distribución 90,9%");
  assert.ok(html.includes("2 piezas en existencia · 0 vendidas"), "piezas por catálogo");
  assert.match(html, /role="img"[^>]*aria-label="[^"]*9\.1%[^"]*90\.9%/, "barra de distribución role=img con resumen en aria-label");
  assert.ok(html.includes("catalog-progress"), "barra de avance de la ganancia realizada");
});

test("catalogSummaryHTML sin productos muestra el mensaje", () => {
  const html = catalogSummaryHTML(summarizeByCatalog([], {}, CATALOGS23), []);
  assert.ok(html.includes("Aún no hay productos para resumir."), "mensaje de vacío");
});

test("catalogSummaryHTML escapa nombres e iconos dinámicos", () => {
  const evil = '<script>alert(1)</script>';
  const result = {
    rows: [{
      catalog: { id: "x", name: evil, icon: 'x" onclick="alert(1)' },
      stats: summarize([A], { a: { cost: 60, stock: 1, sold: 0 } }),
    }],
    total: null,
  };
  const html = catalogSummaryHTML(result, [{ id: "x", name: evil, percent: 100 }]);
  assert.ok(!html.includes("<script>"), "sin script sin escapar");
  assert.ok(!html.includes("onclick"), "el icono inválido no inyecta atributos");
  assert.ok(html.includes("&lt;script&gt;alert(1)&lt;/script&gt;"), "nombre escapado");
  assert.ok(html.includes('<i class="fi fi-rr-box" aria-hidden="true"></i>'), "icono inválido → fi-rr-box");
});

test("catalogSummaryHTML omite el catálogo sin productos", () => {
  const result = byCatalogAB();
  const html = catalogSummaryHTML(result, investmentShares(result.rows));
  assert.ok(!html.includes("Perfumes"), "perfumes no tiene productos y no se muestra");
});

test("catalogSummaryHTML indica los productos sin costo de la tarjeta", () => {
  const sinCosto = { id: "s", price: 999, availability: "disponible", catalogId: "juguetes" };
  const result = summarizeByCatalog([PRODS23[0], sinCosto], { a: PRIV23.a, s: { stock: 1, sold: 0 } }, CATALOGS23);
  const html = catalogSummaryHTML(result, investmentShares(result.rows));
  assert.ok(html.includes("sin costo registrado"), "nota de sin costo");
  assert.ok(html.includes(money(1000)), "la inversión no incluye el producto sin costo");
});

test("catalogSummaryHTML limita los porcentajes fuera de rango entre 0 y 100", () => {
  const fakeStats = {
    investment: 100, profit: 100, marginPct: 50,
    realizedProfit: 500, pendingProfit: -400, // esperada 100 → avance 500% crudo
    stockUnits: 1, soldUnits: 0, withoutCost: 0,
  };
  const result = {
    rows: [
      { catalog: { id: "x", name: "Equis", icon: "fi-rr-box" }, stats: fakeStats },
      { catalog: { id: "y", name: "Ygriega", icon: "fi-rr-box" }, stats: fakeStats },
    ],
    total: null,
  };
  const html = catalogSummaryHTML(result, [
    { id: "x", name: "Equis", percent: 150 },
    { id: "y", name: "Ygriega", percent: -20 },
  ]);
  assert.ok(html.includes("width:100%"), "150% se limita a 100%");
  assert.ok(html.includes("width:0%"), "-20% se limita a 0%");
  assert.ok(!html.includes("width:150%"), "sin ancho 150%");
  assert.ok(!html.includes("width:-20%"), "sin ancho negativo");
  assert.ok(!html.includes("150%"), "sin porcentaje 150% visible");
});

test("drawerHTML escapa los textos dinámicos", () => {
  const html = drawerHTML({ user: "<script>alert(1)</script>", socials: [] });
  assert.ok(!html.includes("<script>"), "sin script inyectado");
  // El estado de sesión solo decide entre Admin y Panel; nunca pinta el objeto user.
  assert.ok(html.includes("Panel"), "con usuario truthy muestra Panel");
});

/* ---------- pestaña Ventas / corte de caja (RF-26) ---------- */

const SALES_CATALOGS = [
  { id: "juguetes", name: "Juguetes" },
  { id: "perfumes", name: "Perfumes" },
];
const SALE_FECHA = new Date(2026, 5, 17, 9, 5, 0);
const SALES_RF26 = [
  {
    id: "s1", productId: "p1", productName: "Perfume X", catalogId: "perfumes",
    listPrice: 550, salePrice: 500, unitCost: 400, profit: 100, note: "Cliente frecuente",
    soldAt: SALE_FECHA, voided: false,
  },
  {
    id: "s2", productId: "p2", productName: "Pelota", catalogId: "juguetes",
    listPrice: 200, salePrice: 200, unitCost: null, profit: null, note: "",
    soldAt: SALE_FECHA, voided: false,
  },
  {
    id: "s3", productId: "p3", productName: "<b>Perfume Y</b>", catalogId: "perfumes",
    listPrice: 999, salePrice: 999, unitCost: 1, profit: 998, note: "<script>alert(1)</script>",
    soldAt: SALE_FECHA, voided: true,
  },
];

test("salesReportHTML criterio RF-26: venta 500, lista 550, costo 400 → total 500, costo 400, ganancia 100", () => {
  const sales = [SALES_RF26[0]];
  const html = salesReportHTML({ summary: summarizeSales(sales, SALES_CATALOGS), sales, catalogs: SALES_CATALOGS, truncated: false });
  for (const label of ["Piezas vendidas", "Total vendido", "Costo", "Ganancia"]) {
    assert.ok(html.includes(label), `falta la tarjeta «${label}»`);
  }
  assert.ok(html.includes(money(500)), "total vendido 500");
  assert.ok(html.includes(money(400)), "costo 400");
  assert.ok(html.includes(money(100)), "ganancia 100");
  assert.ok(html.includes("Margen: 20%"), "margen 100/500");
  assert.ok(html.includes(money(550)), "precio de lista 550 en la fila");
  assert.ok(html.includes("Perfume X"), "producto en la fila");
  assert.ok(html.includes("17/06/2026 09:05"), "fecha y hora local");
});

test("salesReportHTML: subtotales por catálogo, sin costo con nota y «—»", () => {
  const html = salesReportHTML({ summary: summarizeSales(SALES_RF26, SALES_CATALOGS), sales: SALES_RF26, catalogs: SALES_CATALOGS, truncated: false });
  assert.ok(html.includes("Por catálogo"), "tabla de subtotales");
  assert.ok(html.includes(money(700)), "total 500 + 200, la anulada no suma");
  assert.ok(html.includes("sin costo registrado"), "nota de ventas sin costo");
  const row2 = salesRowHTML(SALES_RF26[1], SALES_CATALOGS);
  assert.ok(row2.includes("—"), "ganancia/costo sin costo como —");
  assert.ok(!row2.includes(money(200) + "</td>") || row2.split("—").length > 1, "celdas — presentes");
});

test("salesReportHTML: la anulada va tachada con etiqueta, no suma y sin botón Anular", () => {
  const html = salesReportHTML({ summary: summarizeSales(SALES_RF26, SALES_CATALOGS), sales: SALES_RF26, catalogs: SALES_CATALOGS, truncated: false });
  const row3 = salesRowHTML(SALES_RF26[2], SALES_CATALOGS);
  assert.ok(row3.includes("voided"), "clase voided en la fila");
  assert.ok(row3.includes("Anulada"), "etiqueta Anulada");
  assert.ok(!row3.includes("data-void"), "sin botón Anular en la anulada");
  assert.ok(html.includes('data-void="s1"'), "la vigente sí tiene Anular");
  assert.ok(html.includes(">Anular<"), "texto Anular");
});

test("salesReportHTML y salesRowHTML escapan nombres y notas", () => {
  const html = salesReportHTML({ summary: summarizeSales(SALES_RF26, SALES_CATALOGS), sales: SALES_RF26, catalogs: SALES_CATALOGS, truncated: false });
  assert.ok(!html.includes("<script>"), "sin script inyectado");
  assert.ok(!html.includes("<b>Perfume Y</b>"), "nombre escapado");
  assert.ok(html.includes("&lt;script&gt;alert(1)&lt;/script&gt;"), "nota escapada");
});

test("salesReportHTML: aviso de límite solo cuando truncated", () => {
  const conAviso = salesReportHTML({ summary: summarizeSales(SALES_RF26, SALES_CATALOGS), sales: SALES_RF26, catalogs: SALES_CATALOGS, truncated: true });
  assert.ok(conAviso.includes("Mostrando las primeras 500 ventas; acota el periodo"), "aviso de límite");
  const sinAviso = salesReportHTML({ summary: summarizeSales(SALES_RF26, SALES_CATALOGS), sales: SALES_RF26, catalogs: SALES_CATALOGS, truncated: false });
  assert.ok(!sinAviso.includes("Mostrando las primeras 500 ventas"), "sin aviso");
});

test("salesReportHTML: encabezado de impresión con periodo y fecha; vacío sin ventas", () => {
  const html = salesReportHTML({
    summary: summarizeSales([SALES_RF26[0]], SALES_CATALOGS),
    sales: [SALES_RF26[0]],
    catalogs: SALES_CATALOGS,
    truncated: false,
    periodLabel: "Hoy · 17/06/2026",
    printedAt: new Date(2026, 5, 17, 18, 30, 0),
  });
  assert.ok(html.includes("Corte de caja"), "título de impresión");
  assert.ok(html.includes("Hoy · 17/06/2026"), "periodo");
  assert.ok(html.includes("Impreso:"), "fecha de impresión");

  const vacio = salesReportHTML({ summary: summarizeSales([], SALES_CATALOGS), sales: [], catalogs: SALES_CATALOGS, truncated: false });
  assert.ok(vacio.includes("No hay ventas en este periodo"), "mensaje de vacío");
  assert.ok(vacio.includes(money(0)), "totales en cero");
});

test("salesRowHTML: columnas con data-label y botón Anular solo en vigentes", () => {
  const row = salesRowHTML(SALES_RF26[0], SALES_CATALOGS);
  for (const label of ["Fecha y hora", "Producto", "Catálogo", "Precio de lista", "Precio de venta", "Costo", "Ganancia", "Nota"]) {
    assert.ok(row.includes(`data-label="${label}"`), `data-label ${label}`);
  }
  assert.ok(row.includes("Cliente frecuente"), "nota");
  assert.ok(row.includes("Perfumes"), "catálogo resuelto");
});

/* ---------- nota de unidades antiguas (RF-28) ---------- */

test("RF-28 summaryHTML: nota singular con 1 unidad antigua y sin nota con 0", () => {
  const una = summaryHTML(summarize(
    [{ id: "b", price: 200, availability: "vendido" }],
    { b: { cost: 150, stock: 0, sold: 1 } },
  ));
  assert.ok(una.includes("Incluye 1 pieza vendida antes del registro de ventas, calculada al precio de lista."), "singular");
  assert.ok(!una.includes("piezas vendidas antes del registro"), "sin plural");

  const ninguna = summaryHTML(summaryAB());
  assert.ok(!ninguna.includes("antes del registro de ventas"), "con 0 no hay nota");
});

test("RF-28 summaryHTML: nota plural con varias unidades antiguas", () => {
  const html = summaryHTML(summarize(
    [{ id: "a", price: 100, availability: "disponible" }],
    { a: { cost: 60, stock: 1, sold: 3, saleCount: 1, saleRevenue: 90, saleRevenueCosted: 90, saleCost: 60 } },
  ));
  assert.ok(html.includes("Incluye 2 piezas vendidas antes del registro de ventas, calculadas al precio de lista."), "plural");
});

test("RF-28 catalogSummaryHTML: nota de unidades antiguas en la tarjeta del catálogo", () => {
  const productos = [
    { id: "a", price: 100, availability: "disponible", catalogId: "juguetes" },
    { id: "b", price: 200, availability: "vendido", catalogId: "herramientas" },
  ];
  const result = summarizeByCatalog(productos, {
    a: { cost: 60, stock: 1, sold: 2, saleCount: 2, saleRevenue: 190, saleRevenueCosted: 190, saleCost: 120 },
    b: { cost: 150, stock: 0, sold: 1 },
  }, CATALOGS23);
  const html = catalogSummaryHTML(result, investmentShares(result.rows));
  assert.ok(html.includes("Incluye 1 pieza vendida antes del registro de ventas, calculada al precio de lista."), "nota en Herramientas");
  assert.equal(html.split("antes del registro de ventas").length - 1, 1, "solo el catálogo con antiguas muestra la nota");
});

/* ---------- apartados en el panel (RF-31) ---------- */

const RES_FECHA = new Date(2026, 5, 17, 9, 5, 0);
const RESERVATIONS_RF31 = [
  {
    id: "p1_5511111111", productId: "p1", productName: "Bolsa", phone: "5511111111",
    name: "Ana", status: "nuevo", createdAt: RES_FECHA,
  },
  {
    id: "p1_5522222222", productId: "p1", productName: "Bolsa", phone: "5522222222",
    status: "nuevo", createdAt: new Date(2026, 5, 18, 10, 0, 0),
  },
  {
    id: "p2_5533333333", productId: "p2", productName: "Pelota", phone: "5533333333",
    name: "Luis", status: "contactado", createdAt: new Date(2026, 5, 19, 11, 30, 0),
  },
  {
    id: "p2_5544444444", productId: "p2", productName: "Pelota", phone: "5544444444",
    status: "cerrado", createdAt: new Date(2026, 5, 16, 8, 0, 0),
  },
];

test("RF-31 reservationsHTML: agrupa por producto con «N interesados» ordenado por el más reciente", () => {
  const html = reservationsHTML(RESERVATIONS_RF31, { siteName: "El Flamingo" });
  assert.ok(html.includes("Pelota"), "grupo Pelota");
  assert.ok(html.includes("Bolsa"), "grupo Bolsa");
  assert.ok(html.indexOf("Pelota") < html.indexOf("Bolsa"), "el grupo con el apartado más reciente va primero");
  assert.equal(html.split("2 interesados").length - 1, 2, "dos grupos con 2 interesados");
  assert.equal(html.split("data-reservation-id=").length - 1, 4, "las cuatro filas están");
});

test("RF-31 reservationsHTML: un solo interesado se anuncia en singular y la lista vacía avisa", () => {
  const html = reservationsHTML([RESERVATIONS_RF31[0]], { siteName: "El Flamingo" });
  assert.ok(html.includes("1 interesado<") || html.includes("1 interesado") && !html.includes("1 interesados"), "singular");
  assert.ok(reservationsHTML([], { siteName: "El Flamingo" }).includes("No hay apartados para mostrar."), "vacío");
  assert.ok(reservationsHTML(null).includes("No hay apartados para mostrar."), "null tolerado");
});

test("RF-31 reservationRowHTML: nuevo muestra nombre, tel:, fecha local, estado y todas las acciones", () => {
  const row = reservationRowHTML(RESERVATIONS_RF31[0], { siteName: "El Flamingo" });
  assert.ok(row.includes("Ana"), "nombre del interesado");
  assert.ok(row.includes('href="tel:5511111111"'), "enlace tel: solo dígitos");
  assert.ok(row.includes("5511111111"), "teléfono visible");
  assert.ok(row.includes("17/06/2026 09:05"), "fecha y hora local");
  assert.ok(row.includes("Nuevo"), "estado Nuevo");
  assert.ok(row.includes('data-reservation-contact="p1_5511111111"'), "botón Contactado con el id");
  assert.ok(row.includes(">Contactado<"), "texto Contactado");
  assert.ok(row.includes('data-reservation-close="p1_5511111111"'), "botón Cerrar con el id");
  assert.ok(row.includes(">Cerrar<"), "texto Cerrar");
  assert.ok(row.includes('data-reservation-sell="p1_5511111111"'), "botón Registrar venta con el id");
  assert.ok(row.includes(">Registrar venta<"), "texto Registrar venta");
  assert.ok(row.includes('data-reservation-delete="p1_5511111111"'), "botón Borrar con el id");
  assert.ok(row.includes(">Borrar<"), "texto Borrar");
  assert.ok(row.includes(">WhatsApp<"), "enlace WhatsApp");
});

test("RF-31 reservationRowHTML: el enlace de WhatsApp lleva el mensaje de la tienda con el código por defecto", () => {
  const row = reservationRowHTML(RESERVATIONS_RF31[0], { siteName: "El Flamingo", defaultCountryCode: "52" });
  const expectedText = 'Hola, te escribo de El Flamingo sobre tu apartado de "Bolsa"';
  assert.ok(row.includes(`href="https://wa.me/525511111111?text=${encodeURIComponent(expectedText)}"`), "wa.me con código de país y texto codificado");
  assert.ok(row.includes('target="_blank"') && row.includes('rel="noopener"'), "pestaña nueva segura");
});

test("RF-31 reservationRowHTML: contactado y cerrado ajustan las acciones según el estado", () => {
  const contactado = reservationRowHTML(RESERVATIONS_RF31[2], { siteName: "El Flamingo" });
  assert.ok(contactado.includes("Contactado"), "estado Contactado");
  assert.ok(!contactado.includes("data-reservation-contact"), "sin botón Contactado");
  assert.ok(contactado.includes("data-reservation-close"), "con Cerrar");
  assert.ok(contactado.includes("data-reservation-sell"), "con Registrar venta");

  const cerrado = reservationRowHTML(RESERVATIONS_RF31[3], { siteName: "El Flamingo" });
  assert.ok(cerrado.includes("Cerrado"), "estado Cerrado");
  assert.ok(!cerrado.includes("data-reservation-contact"), "sin Contactado");
  assert.ok(!cerrado.includes("data-reservation-close"), "sin Cerrar");
  assert.ok(!cerrado.includes("data-reservation-sell"), "sin Registrar venta");
  assert.ok(cerrado.includes("data-reservation-delete"), "con Borrar");
  assert.ok(cerrado.includes(">WhatsApp<"), "con WhatsApp");
});

test("RF-31 reservationRowHTML: sin nombre lo omite y el tel: quita el formato del teléfono", () => {
  const row = reservationRowHTML(
    { ...RESERVATIONS_RF31[1], phone: "+52 (55) 2222-2222" },
    { siteName: "El Flamingo" },
  );
  assert.ok(!row.includes("undefined"), "sin nombre no aparece undefined");
  assert.ok(row.includes('href="tel:525522222222"'), "tel: con solo dígitos");
});

test("RF-31 reservationsHTML: escapa nombre, producto y sitio; nada de HTML del usuario", () => {
  const evil = [{
    id: 'p1_551" onclick="alert(3)',
    productId: "p1",
    productName: "<script>alert(2)</script>",
    phone: "5511111111",
    name: "<script>alert(1)</script>",
    status: "nuevo",
    createdAt: RES_FECHA,
  }];
  const html = reservationsHTML(evil, { siteName: "<script>alert(4)</script>" });
  assert.ok(!html.includes("<script>alert(1)</script>"), "nombre escapado");
  assert.ok(!html.includes("<script>alert(2)</script>"), "producto escapado");
  assert.ok(!html.includes("<script>alert(4)</script>"), "el sitio solo va codificado en el enlace, nunca como HTML");
  assert.ok(!html.includes('onclick="alert(3)"'), "el id no rompe atributos");
  assert.ok(html.includes("&lt;script&gt;"), "escapado legible");
});

test("RF-31 newReservationsBadgeHTML: muestra el conteo y se oculta sin nuevos", () => {
  const tres = newReservationsBadgeHTML(3);
  assert.ok(tres.includes("data-reservations-badge"), "atributo para el listener");
  assert.ok(tres.includes(">3</span>"), "conteo 3");
  assert.ok(!tres.includes("hidden"), "visible con nuevos");
  for (const vacio of [0, -2, NaN, undefined]) {
    const html = newReservationsBadgeHTML(vacio);
    assert.ok(html.includes(">0</span>"), `conteo 0 con ${vacio}`);
    assert.ok(html.includes("hidden"), "oculta sin nuevos");
  }
  assert.ok(newReservationsBadgeHTML(2.9).includes(">2</span>"), "recorta decimales");
});

/* ---------- más vistos en el inicio (RF-32) ---------- */

const TOP1 = { id: "p1", name: "Alfa", price: 100, thumb: "t1", availability: "disponible" };
const TOP2 = { id: "p2", name: "Beta", price: 200, thumb: "t2", availability: "disponible" };
const TOP3 = { id: "p3", name: "Gamma", price: 300, thumb: "t3", availability: "disponible" };
const topItems = () => [
  { product: TOP1, views: 20, rank: 1 },
  { product: TOP2, views: 10, rank: 2 },
  { product: TOP3, views: 3, rank: 3 },
];

test("RF-32 topViewedHTML: sección «Más vistos» con las tarjetas de producto y los puestos 1, 2 y 3", () => {
  const html = topViewedHTML(topItems(), { showCounts: false });
  assert.ok(html.includes("Más vistos"), "título de la sección");
  for (const [rank, product] of [[1, TOP1], [2, TOP2], [3, TOP3]]) {
    assert.ok(html.includes(`href="#/producto/${product.id}"`), `enlace al detalle de ${product.id}`);
    assert.ok(html.includes(`>${rank}</span>`), `insignia con el puesto ${rank}`);
    assert.ok(html.includes(product.name), `nombre de ${product.name}`);
    assert.ok(html.includes("tile"), "misma tarjeta de producto que listHTML");
  }
  assert.ok(html.indexOf("Alfa") < html.indexOf("Beta") && html.indexOf("Beta") < html.indexOf("Gamma"), "en el orden de puestos recibido");
});

test("RF-32 topViewedHTML: con showCounts true muestra «N vistas» y sin él no muestra ninguna cifra", () => {
  const conCifras = topViewedHTML(topItems(), { showCounts: true });
  assert.ok(conCifras.includes("20 vistas"), "20 vistas");
  assert.ok(conCifras.includes("10 vistas"), "10 vistas");
  assert.ok(conCifras.includes("3 vistas"), "3 vistas");

  for (const opts of [{ showCounts: false }, {}, undefined]) {
    const sinCifras = topViewedHTML(topItems(), opts);
    assert.ok(!sinCifras.includes("vistas"), `sin etiqueta de vistas con ${JSON.stringify(opts)}`);
    assert.ok(!sinCifras.includes("20 vistas"), "sin la etiqueta de las 20 vistas");
  }
});

test("RF-32 topViewedHTML: una sola vista se escribe en singular", () => {
  const html = topViewedHTML([{ product: TOP1, views: 1, rank: 1 }], { showCounts: true });
  assert.ok(html.includes("1 vista"), "singular");
  assert.ok(!html.includes("1 vistas"), "sin plural incorrecto");
});

test("RF-32 topViewedHTML: sin ítems devuelve cadena vacía", () => {
  assert.equal(topViewedHTML([], { showCounts: true }), "");
  assert.equal(topViewedHTML([], { showCounts: false }), "");
  assert.equal(topViewedHTML(null), "");
  assert.equal(topViewedHTML(undefined), "");
});

test("RF-32 topViewedHTML: escapa el nombre del producto", () => {
  const evil = { ...TOP1, name: '<script>alert(1)</script>', thumb: 'x" onerror="alert(2)' };
  const html = topViewedHTML([{ product: evil, views: 5, rank: 1 }], { showCounts: true });
  assert.ok(!html.includes("<script>alert(1)</script>"), "nombre escapado");
  assert.ok(html.includes("&lt;script&gt;"), "escapado legible");
  assert.ok(!html.includes('onerror="alert(2)"'), "la foto no rompe atributos");
});

test("RF-32 topViewedHTML: un producto bajo pedido muestra «Precio por cotizar» y ningún precio", () => {
  const pedido = { ...PRE, id: "pp1", name: "Pedido especial" };
  const html = topViewedHTML([{ product: pedido, views: 9, rank: 1 }], { showCounts: true });
  assert.ok(html.includes("Precio por cotizar"), "precio por cotizar");
  assert.ok(html.includes("Bajo pedido"), "etiqueta bajo pedido");
  assert.ok(!html.includes("98765") && !html.includes(money(98765)), "sin el precio numérico ni formateado");
  assert.ok(!html.includes("424242"), "sin el costo");
});
