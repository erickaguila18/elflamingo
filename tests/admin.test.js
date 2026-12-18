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
