import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ADMIN = fs.readFileSync(path.join(ROOT, "public", "js", "admin.js"), "utf8");
const CSS = fs.readFileSync(path.join(ROOT, "public", "css", "styles.css"), "utf8");

const createForm = ADMIN.slice(ADMIN.indexOf("const createForm ="), ADMIN.indexOf("const inventoryPanel ="));
const mobileCss = CSS.slice(CSS.indexOf("@media(max-width:760px)"));

function tagFor(source, id) {
  const i = source.indexOf(`id="${id}"`);
  assert.ok(i >= 0, `no se encontró id="${id}"`);
  const start = source.lastIndexOf("<", i);
  const end = source.indexOf(">", i);
  return source.slice(start, end + 1);
}

test("RF-21: el formulario de Crear mantiene el orden de DOM pedido", () => {
  const ids = ["files", "name", "catalogId", "price", "cost", "stock", "description"];
  const positions = ids.map((id) => createForm.indexOf(`id="${id}"`));
  for (let i = 0; i < positions.length; i++) {
    assert.ok(positions[i] >= 0, `falta id="${ids[i]}" en el formulario`);
    if (i > 0) assert.ok(positions[i] > positions[i - 1], `${ids[i]} debe ir después de ${ids[i - 1]}`);
  }
});

test("RF-21: los campos usan los teclados y atributos indicados", () => {
  for (const id of ["price", "cost"]) {
    const tag = tagFor(createForm, id);
    assert.match(tag, /inputmode="decimal"/, `${id} inputmode decimal`);
    assert.match(tag, /enterkeyhint="next"/, `${id} enterkeyhint next`);
    assert.match(tag, /autocomplete="off"/, `${id} autocomplete off`);
  }
  const stock = tagFor(createForm, "stock");
  assert.match(stock, /inputmode="numeric"/, "stock inputmode numeric");
  assert.match(stock, /enterkeyhint="next"/, "stock enterkeyhint next");
  assert.match(stock, /autocomplete="off"/, "stock autocomplete off");

  for (const id of ["name", "description"]) {
    const tag = tagFor(createForm, id);
    assert.match(tag, /enterkeyhint="next"/, `${id} enterkeyhint next`);
    assert.match(tag, /autocomplete="off"/, `${id} autocomplete off`);
  }

  const wa = tagFor(ADMIN, "waNumber");
  assert.match(wa, /type="tel"/, "WhatsApp type tel");
  assert.match(wa, /enterkeyhint="next"/, "WhatsApp enterkeyhint next");
  assert.match(wa, /autocomplete="off"/, "WhatsApp autocomplete off");
});

test("RF-21: el campo de archivos conserva accept image/* y multiple sin capture", () => {
  const files = tagFor(createForm, "files");
  assert.match(files, /accept="image\/\*"/);
  assert.match(files, /\bmultiple\b/);
  assert.doesNotMatch(files, /\bcapture\b/);
});

test("RF-21: la barra de acción con Guardar está dentro del formulario", () => {
  const formEnd = createForm.indexOf("</form>");
  const bar = createForm.indexOf('class="form-actions"');
  const save = createForm.indexOf('id="save"');
  assert.ok(bar > 0, "hay contenedor form-actions");
  assert.ok(save > bar, "Guardar producto está en la barra de acción");
  assert.ok(save < formEnd, "la barra está dentro de </form>");
  assert.ok(createForm.indexOf("Guardar producto", save) < formEnd, "texto Guardar producto dentro del formulario");
});

test("RF-21: las pestañas usan iconHTML con comentarios de verificación", () => {
  assert.match(ADMIN, /iconHTML\(TAB_ICONS\[tab\]\)/, "tabsHTML pinta icono con iconHTML");
  for (const tab of ["resumen", "crear", "inventario", "catalogos", "sitio"]) {
    const re = new RegExp(`${tab}:\\s*"fi-rr-[a-z0-9-]+",\\s*//[^\\n]*flaticon\\.com/uicons`);
    assert.match(ADMIN, re, `icono y comentario de verificación para ${tab}`);
  }
});

test("RF-21: cada fila de inventario tiene Registrar venta y menú ⋯ con las demás acciones", () => {
  const row = ADMIN.slice(ADMIN.indexOf("function productRowHTML"), ADMIN.indexOf("function renderInventory"));
  assert.match(row, /data-sell=/, "botón principal Registrar venta");
  assert.match(row, /Registrar venta/, "texto Registrar venta");
  assert.match(row, /<details class="row-menu"/, "menú details");
  assert.match(row, /⋯/, "símbolo de menú");
  assert.match(row, /data-edit=/, "Editar en el menú");
  assert.doesNotMatch(row, /data-undo=/, "sin Revertir venta: revertir es anular la venta (RF-25)");
  assert.match(row, /data-del=/, "Borrar en el menú");
  assert.match(row, /href="#\/producto\//, "Ver en el menú");
});

test("RF-21: los menús de fila se cierran al elegir una opción y al tocar fuera", () => {
  assert.match(ADMIN, /function closeRowMenus/, "función de cierre de menús");
  assert.match(ADMIN, /removeAttribute\("open"\)/, "quita el atributo open");
  assert.match(ADMIN, /document\.addEventListener\("click"/, "listener de clic fuera");
});

test("RF-21: CSS móvil con pestañas fijas, barra de guardar, tarjetas, resumen 2 columnas y Sitio en una columna", () => {
  assert.match(mobileCss, /\.admin-tabs\{[^}]*position:fixed/, "pestañas fijas abajo");
  assert.match(mobileCss, /\.admin-tabs\{[^}]*bottom:0/, "pestañas al fondo");
  assert.match(mobileCss, /\.admin-tabs\{[^}]*safe-area-inset-bottom/, "pestañas respetan safe area");
  assert.match(mobileCss, /\.admin-tab\{[^}]*flex-direction:column/, "pestaña con icono y etiqueta");
  assert.match(mobileCss, /\.form-actions\{[^}]*position:fixed/, "barra de acción fija");
  assert.match(mobileCss, /\.form-actions\{[^}]*safe-area-inset-bottom/, "barra de acción respeta safe area");
  assert.match(mobileCss, /\.admin-panel\{[^}]*padding-bottom/, "espacio inferior para no tapar contenido");
  assert.match(mobileCss, /\.arow\{[^}]*border-radius/, "filas de inventario como tarjetas");
  assert.match(mobileCss, /\.summary\{[^}]*repeat\(2,/, "resumen en 2 columnas");
  assert.match(mobileCss, /\.color-grid\{[^}]*grid-template-columns:1fr/, "colores en una columna");
  assert.match(mobileCss, /#pf[^{]*\{[^}]*font-size:16px/, "campos del formulario a 16 px");
  assert.match(mobileCss, /#pf[^{]*\{[^}]*min-height:44px/, "campos del formulario de 44 px");
});

test("RF-22: admin procesa fotos con los límites y deshabilita Guardar mientras muestra Procesando fotos…", () => {
  assert.match(ADMIN, /MAX_PHOTO_BYTES/, "usa MAX_PHOTO_BYTES");
  assert.match(ADMIN, /MAX_ORIGINAL_BYTES/, "usa MAX_ORIGINAL_BYTES");
  assert.match(ADMIN, /Procesando fotos…/, "texto de procesamiento");
  assert.match(ADMIN, /disabled\s*=\s*(?:true|busy|processing)/, "deshabilita Guardar durante el proceso");
});

test("RF-22: admin muestra errores por foto en [data-e=\"photos\"] y continúa con las demás", () => {
  assert.match(ADMIN, /\[data-e=["']photos["']\]/, "elemento de error de fotos");
  assert.match(ADMIN, /errors\.push/, "acumula errores por foto");
  assert.match(ADMIN, /for\s*\([^)]*files/, "recorre todas las fotos seleccionadas");
});

test("RF-22: Hacer portada mueve la foto al primer lugar y la miniatura sale de la primera", () => {
  assert.match(ADMIN, /Hacer portada/, "botón Hacer portada");
  assert.match(ADMIN, /data-cover=/, "marca de portada");
  assert.match(ADMIN, /photos\.unshift/, "mueve la foto al primer lugar");
  assert.match(ADMIN, /resizeDataUrl\(photos\[0\]\)/, "miniatura de la primera foto");
});

test("RF-22: onSave llama a validatePhotos antes de guardar", () => {
  const save = ADMIN.slice(ADMIN.indexOf("async function onSave(e)"), ADMIN.indexOf("export async function showAdmin"));
  const check = save.indexOf("validatePhotos(photos)");
  assert.ok(check >= 0, "llama a validatePhotos");
  assert.ok(check < save.indexOf("store.saveProduct"), "valida antes de guardar");
});

/* ---------- RF-26: captura de precio real y pestaña Ventas ---------- */

test("RF-26: Registrar venta abre promptFields con precio (decimal) y nota, valida y vende con importe", () => {
  const inv = ADMIN.slice(ADMIN.indexOf("function bindInventory"), ADMIN.indexOf("/* ---------- Ventas"));
  assert.match(inv, /promptFields\(/, "usa promptFields");
  assert.match(inv, /id:\s*"salePrice"[^}]*inputmode:\s*"decimal"/, "precio con teclado decimal");
  assert.match(inv, /id:\s*"note"/, "campo de nota");
  assert.match(inv, /validateSalePrice\(/, "valida con validateSalePrice");
  assert.match(inv, /store\.sellOne\([^)]*\{[^}]*salePrice:/, "sellOne con salePrice");
  assert.match(inv, /Venta registrada por/, "toast con importe");
});

test("RF-26: la pestaña Ventas usa rangeFor, listSales, summarizeSales, voidSale, CSV con BOM e imprimir", () => {
  assert.match(ADMIN, /ventas:\s*"Ventas"/, "etiqueta Ventas");
  const salesPanel = ADMIN.slice(ADMIN.indexOf("const salesPanel ="), ADMIN.indexOf("const route ="));
  for (const id of ["salesPeriod", "salesCatalog", "salesFrom", "salesTo", "salesCsv", "salesPrint", "salesReport"]) {
    assert.ok(salesPanel.includes(`id="${id}"`), `id ${id} en el panel`);
  }
  assert.ok(salesPanel.includes("Descargar CSV"), "botón CSV");
  assert.ok(salesPanel.includes("Imprimir corte"), "botón imprimir");
  assert.match(ADMIN, /rangeFor\(salesPeriod/, "rango con rangeFor");
  assert.match(ADMIN, /store\.listSales\(\{ start: range\.start, end: range\.end \}\)/, "consulta listSales por rango");
  assert.match(ADMIN, /summarizeSales\(/, "totales con summarizeSales");
  assert.match(ADMIN, /store\.voidSale\(/, "anulación con voidSale");
  assert.match(ADMIN, /salesToCsv\(/, "CSV con salesToCsv");
  assert.match(ADMIN, /\\uFEFF/, "BOM UTF-8 en el CSV");
  assert.match(ADMIN, /corte-\$\{/, "nombre corte-AAAA-MM-DD.csv");
  assert.match(ADMIN, /window\.print\(\)/, "imprimir con window.print");
  assert.match(ADMIN, /panel\("ventas"/, "panel ventas en showAdmin");
});

/* ---------- RF-27: interfaz bajo pedido ---------- */

test("RF-27: interruptor #preorder tras Catálogo, con etiqueta visible y ayuda, y precio/costo/existencias ocultables", () => {
  const tag = tagFor(createForm, "preorder");
  assert.match(tag, /type="checkbox"/, "checkbox");
  assert.ok(createForm.indexOf('id="catalogId"') < createForm.indexOf('id="preorder"'), "tras Catálogo");
  assert.ok(createForm.indexOf('id="preorder"') < createForm.indexOf('id="price"'), "antes de Precio");
  assert.match(createForm, /for="preorder"[^>]*>[\s\S]*?Producto bajo pedido \(sin precio ni existencias\)/, "etiqueta visible");
  assert.match(createForm, /class="hint"[^>]*>[^<]*[Ss]in precio/, "texto de ayuda");
  assert.ok(createForm.includes('id="priceCostFields"'), "bloque precio/costo");
  assert.ok(createForm.includes('id="stockField"'), "bloque existencias");
  assert.match(ADMIN, /getElementById\("priceCostFields"\)\.hidden\s*=\s*on/, "oculta precio/costo con hidden");
  assert.match(ADMIN, /getElementById\("stockField"\)\.hidden\s*=\s*on/, "oculta existencias con hidden");
  assert.match(ADMIN, /addEventListener\("change",\s*updPreorderFields\)/, "el interruptor reacciona al cambio");
});

test("RF-27: Se publicará como Bajo pedido al activar, interruptor activado al editar y preorder a buildProduct al guardar", () => {
  assert.match(ADMIN, /Se publicará como: \$\{preorder \? "Bajo pedido"/, "preview Bajo pedido");
  const edit = ADMIN.slice(ADMIN.indexOf("async function editProduct"), ADMIN.indexOf("async function onSave(e)"));
  assert.match(edit, /getElementById\("preorder"\)\.checked\s*=\s*fulfillmentOf\(p\) === "preorder"/, "al editar preorder aparece activado");
  const save = ADMIN.slice(ADMIN.indexOf("async function onSave(e)"), ADMIN.indexOf("export async function showAdmin"));
  assert.match(save, /buildProduct\(\{[^}]*preorder:\s*document\.getElementById\("preorder"\)\.checked/, "buildProduct recibe preorder");
});

test("RF-27: la fila de inventario preorder muestra Bajo pedido, Precio: — y Vendidas, sin existencias, y Registrar venta siempre habilitado", () => {
  const row = ADMIN.slice(ADMIN.indexOf("function productRowHTML"), ADMIN.indexOf("function renderInventory"));
  assert.match(row, /fulfillmentOf\(p\) === "preorder"/, "detecta preorder");
  assert.match(row, /Bajo pedido/, "etiqueta Bajo pedido");
  assert.match(row, /Precio: —/, "Precio: — en lugar del precio");
  assert.match(row, /Vendidas:/, "Vendidas: K");
  assert.match(row, /!preorder && stock === 0 \? " disabled"/, "sin disabled para preorder");
});

test("RF-27: Registrar venta preorder pide precio vacío y costo real obligatorios, valida ambos y vende con unitCost", () => {
  const inv = ADMIN.slice(ADMIN.indexOf("function bindInventory"), ADMIN.indexOf("/* ---------- Ventas"));
  assert.match(ADMIN, /validateSaleCost/, "importa validateSaleCost");
  assert.match(inv, /fulfillmentOf\(p\) === "preorder"/, "detecta preorder al vender");
  assert.match(inv, /id:\s*"unitCost"[^}]*label:\s*"Costo real"[^}]*inputmode:\s*"decimal"[^}]*required:\s*true/, "Costo real obligatorio decimal");
  assert.match(inv, /validateSaleCost\(/, "valida con validateSaleCost");
  assert.match(inv, /validateSalePrice\(/, "valida con validateSalePrice");
  assert.match(inv, /store\.sellOne\([^)]*\{[^}]*salePrice:[^}]*unitCost:/, "sellOne con salePrice, note y unitCost");
});

test("RF-27: estilos de la etiqueta bajo pedido y del interruptor (44 px)", () => {
  assert.match(CSS, /\.tag-preorder\{[^}]*var\(--blue\)/, "etiqueta con --blue");
  assert.match(CSS, /\.preorder-switch\{[^}]*min-height:44px/, "interruptor con área táctil >= 44px");
  assert.match(CSS, /#preorder\{/, "estilo del checkbox");
});

/* ---------- RF-31: pestaña Apartados ---------- */

test("RF-31: etiqueta e icono Apartados, insignia en la pestaña y menú móvil Más", () => {
  assert.match(ADMIN, /apartados:\s*"Apartados"/, "etiqueta Apartados");
  assert.match(ADMIN, /apartados:\s*"fi-rr-[a-z0-9-]+",\s*\/\/[^\n]*flaticon\.com\/uicons/, "icono Apartados verificado");
  assert.match(ADMIN, /panel\("apartados"/, "panel apartados en showAdmin");
  assert.ok(ADMIN.includes('id="adminMoreBtn"'), "botón Más en la barra móvil");
  assert.match(ADMIN, /id="adminMoreBtn"[^>]*aria-expanded="false"/, "Más con aria-expanded");
  assert.ok(ADMIN.includes('id="adminMoreSheet"'), "hoja de Más");
  assert.ok(ADMIN.includes("newReservationsBadgeHTML("), "insignia de nuevos en la pestaña");
  assert.ok(mobileCss.includes(".admin-more-sheet"), "estilos de la hoja en móvil");
});

test("RF-31: la pestaña Apartados carga, filtra y acciona con store (sin tocar el flujo de venta)", () => {
  const panel = ADMIN.slice(ADMIN.indexOf("const reservationsPanel ="), ADMIN.indexOf("const route ="));
  assert.ok(panel.includes('id="resFilter"'), "filtro de estado");
  for (const label of ["Nuevos", "Contactados", "Cerrados", "Todos"]) {
    assert.ok(panel.includes(`>${label}<`), `opción ${label}`);
  }
  assert.ok(panel.includes('id="resDeleteClosed"'), "botón Borrar cerrados");
  assert.ok(panel.includes("Borrar cerrados"), "texto Borrar cerrados");
  assert.ok(panel.includes('id="reservationsList"'), "lista de apartados");
  assert.match(ADMIN, /reservationsFilter = "nuevo"/, "filtro por defecto Nuevos");
  assert.match(ADMIN, /store\.listReservations\(\)/, "carga con listReservations");
  assert.match(ADMIN, /store\.updateReservationStatus\(/, "cambia estados con updateReservationStatus");
  assert.match(ADMIN, /store\.deleteReservation\(/, "borra con deleteReservation");
  assert.match(ADMIN, /store\.deleteClosedReservations\(\)/, "borra cerrados");
  assert.match(ADMIN, /reservationsHTML\(/, "pinta con reservationsHTML de views");
});

test("RF-31: Registrar venta desde un apartado reutiliza el flujo y cierra el apartado si se concreta", () => {
  const bind = ADMIN.slice(ADMIN.indexOf("function bindReservations"), ADMIN.indexOf("function bindAdmin"));
  assert.ok(bind.includes("data-reservation-sell"), "acción Registrar venta por apartado");
  assert.ok(bind.includes("registrarVenta("), "reutiliza el flujo de venta");
  assert.match(bind, /updateReservationStatus\([^)]*"cerrado"\)/, "marca cerrado tras vender");
  const helper = ADMIN.slice(ADMIN.indexOf("async function registrarVenta"), ADMIN.indexOf("/* ---------- Ventas"));
  assert.match(helper, /store\.sellOne\(/, "el helper compartido vende con sellOne");
  assert.match(helper, /promptFields\(/, "el helper compartido pide precio/costo");
});

test("RF-31: el Inventario etiqueta los productos con apartados nuevos y styles.css trae las tarjetas e insignias", () => {
  const row = ADMIN.slice(ADMIN.indexOf("function productRowHTML"), ADMIN.indexOf("function renderInventory"));
  assert.ok(row.includes("apartado(s)"), "etiqueta N apartado(s) en la fila");
  assert.match(CSS, /\.tab-badge/, "insignia");
  assert.match(CSS, /\.reservation-group/, "tarjeta por producto");
  assert.match(CSS, /\.reservation-row/, "fila de apartado");
  assert.match(mobileCss, /\.admin-more-sheet/, "hoja de Más en móvil");
  assert.match(mobileCss, /\.admin-more-btn/, "botón Más en la barra móvil");
});

test("RF-26: estilos del corte, anuladas, 6 pestañas a 360px y @media print", () => {
  assert.match(CSS, /\.sales-summary/, "tarjetas del corte");
  assert.match(CSS, /\.sales-table-wrap\{[^}]*overflow-x:auto/, "tabla con desplazamiento contenido");
  assert.match(CSS, /\.sales-row\.voided[^{]*\{[^}]*line-through/, "anuladas tachadas");
  assert.match(CSS, /\.sales-void\{[^}]*min-height:44px/, "Anular de 44px");
  assert.match(mobileCss, /\.sales-table/, "filas como tarjetas en móvil");
  const print = CSS.slice(CSS.indexOf("@media print"));
  assert.ok(print.length > 0, "existe @media print");
  assert.match(print, /sales-filters|\.sales-filters/, "oculta filtros al imprimir");
  assert.match(print, /\.admin-tabs/, "oculta pestañas al imprimir");
  assert.match(print, /display:none/, "oculta elementos al imprimir");
  assert.match(print, /#000|black|#fff|white/, "blanco y negro al imprimir");
});

/* ---------- RF-32: ajustes de «Más vistos» y tarjeta en el Resumen ---------- */

test("RF-32: la tarjeta de Sitio tiene los dos interruptores de Más vistos con sus etiquetas", () => {
  const siteCard = ADMIN.slice(ADMIN.indexOf("const siteCard ="), ADMIN.indexOf("// RF-13: botones para crear"));
  assert.ok(siteCard.includes('id="siteShowTopViewed"'), "interruptor de la sección");
  assert.ok(siteCard.includes("Mostrar la sección Más vistos en el inicio"), "etiqueta de la sección");
  assert.ok(siteCard.includes('id="siteShowViewCounts"'), "interruptor de las cifras");
  assert.ok(siteCard.includes("Mostrar el número de vistas"), "etiqueta de las cifras");
  assert.match(siteCard, /for="siteShowTopViewed"/, "label asociado a showTopViewed");
  assert.match(siteCard, /for="siteShowViewCounts"/, "label asociado a showViewCounts");
});

test("RF-32: los interruptores se cargan con fillSiteForm y se guardan con el resto de ajustes", () => {
  const fill = ADMIN.slice(ADMIN.indexOf("function fillSiteForm"), ADMIN.indexOf("async function onSaveSiteSettings"));
  assert.match(fill, /getElementById\("siteShowTopViewed"\)[^;]*\.checked\s*=\s*site\.showTopViewed/, "carga showTopViewed");
  assert.match(fill, /getElementById\("siteShowViewCounts"\)[^;]*\.checked\s*=\s*site\.showViewCounts/, "carga showViewCounts");
  const save = ADMIN.slice(ADMIN.indexOf("async function onSaveSiteSettings"), ADMIN.indexOf("function bindSiteSettings"));
  assert.match(save, /showTopViewed:\s*document\.getElementById\("siteShowTopViewed"\)\?\.checked/, "guarda showTopViewed");
  assert.match(save, /showViewCounts:\s*document\.getElementById\("siteShowViewCounts"\)\?\.checked/, "guarda showViewCounts");
  assert.match(save, /store\.saveSiteSettings\(site\)/, "se guarda con el resto de ajustes del sitio");
});

test("RF-32: el Resumen muestra la tarjeta Más vistos con los 5 primeros y cifras reales", () => {
  assert.match(ADMIN, /import\s*\{[^}]*\bTOP_ADMIN_COUNT\b[^}]*\}\s*from\s*"\.\/popularity\.js"/, "TOP_ADMIN_COUNT desde popularity.js");
  assert.ok(ADMIN.includes("store.listTopStats("), "lee las estadísticas con listTopStats");
  assert.ok(ADMIN.includes("Más vistos"), "tarjeta Más vistos");
  assert.ok(ADMIN.includes("Las vistas se cuentan una vez por visitante y sesión."), "texto informativo exacto");
  assert.ok(ADMIN.includes("Aún no hay vistas registradas."), "mensaje sin datos");
  const resumen = ADMIN.slice(ADMIN.indexOf("${panel(\"resumen\""), ADMIN.indexOf("${panel(\"crear\""));
  assert.ok(resumen.includes("topAdminCard") || resumen.includes("topViewedAdmin"), "la tarjeta va en la pestaña Resumen");
});
