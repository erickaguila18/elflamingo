// Modelo: products/{id} (+ /photos/{n}) público · products_private/{id} {cost, stock, sold} solo admin
import { db, fsM } from "./firebase.js";
import { availabilityFor, normalizeStock, resolveStock, sellOne as stockSellOne, undoSale, fulfillmentOf, sellPreorder, undoPreorder } from "./stock.js";
import { saleWrite } from "./sale.js";
import { buildSale, validateSaleCost, saleDelta, applyDelta, countersFromSales } from "./sales.js";
import { PAGE_SIZE } from "./paging.js";
import { buildReservation, reservationId, RESERVATION_STATUSES } from "./reservations.js";
const { collection, doc, getDocs, getDoc, setDoc, writeBatch, runTransaction, query, orderBy, where, limit, startAfter, getCountFromServer, serverTimestamp, deleteField, onSnapshot, updateDoc, deleteDoc, increment } = fsM;

export async function listProducts() {
  const snap = await getDocs(query(collection(db, "products"), orderBy("createdAt", "desc")));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

// RF-19: una página de productos (12 por defecto). Con catalogId filtra con
// where; after es el último documento de la página anterior (startAfter).
export async function listProductsPage({ catalogId = "", pageSize = PAGE_SIZE, after = null } = {}) {
  const size = Number.isFinite(pageSize) && pageSize > 0 ? Math.floor(pageSize) : PAGE_SIZE;
  const constraints = [];
  if (catalogId) constraints.push(where("catalogId", "==", catalogId));
  constraints.push(orderBy("createdAt", "desc"));
  if (after) constraints.push(startAfter(after));
  constraints.push(limit(size));
  const snap = await getDocs(query(collection(db, "products"), ...constraints));
  const items = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  return {
    items,
    cursor: snap.docs.length ? snap.docs[snap.docs.length - 1] : null,
    done: items.length < size,
  };
}

// RF-19: conteos de las tarjetas de catálogo (no leen los documentos).
export async function countByCatalog(catalogId) {
  const snap = await getCountFromServer(query(collection(db, "products"), where("catalogId", "==", catalogId)));
  return snap.data().count;
}

export async function countAll() {
  const snap = await getCountFromServer(query(collection(db, "products")));
  return snap.data().count;
}

// RF-19: asigna un catálogo a productos antiguos en tandas de 400.
// Solo actualiza catalogId; devuelve cuántos documentos actualizó.
export async function assignCatalog(ids, catalogId) {
  const list = Array.isArray(ids)
    ? [...new Set(ids.filter((id) => typeof id === "string" && id.trim() !== "").map((id) => id.trim()))]
    : [];
  let updated = 0;
  for (let i = 0; i < list.length; i += 400) {
    const chunk = list.slice(i, i + 400);
    const batch = writeBatch(db);
    for (const id of chunk) batch.update(doc(db, "products", id), { catalogId });
    await batch.commit();
    updated += chunk.length;
  }
  return updated;
}

export async function getProduct(id) {
  const s = await getDoc(doc(db, "products", id));
  if (!s.exists()) return null;
  const ph = await getDocs(query(collection(db, "products", id, "photos"), orderBy("order")));
  return { id, ...s.data(), photos: ph.docs.map((d) => d.data().data) };
}

export async function getCost(id) {
  const s = await getDoc(doc(db, "products_private", id));
  return s.exists() ? s.data().cost : null;
}

// RF-10 + RF-17 + RF-28: lee toda la colección products_private (solo admin).
// Devuelve {id: {cost, stock, sold, saleCount, saleRevenue, saleRevenueCosted,
// saleCost}}; los cuatro totales de ventas van en 0 si faltan o no son numéricos.
export async function listPrivate() {
  const snap = await getDocs(collection(db, "products_private"));
  const num0 = (v) => (Number.isFinite(v) ? v : 0);
  return Object.fromEntries(snap.docs.map((d) => {
    const { cost, stock, sold, saleCount, saleRevenue, saleRevenueCosted, saleCost } = d.data();
    return [d.id, {
      cost, stock, sold,
      saleCount: num0(saleCount), saleRevenue: num0(saleRevenue),
      saleRevenueCosted: num0(saleRevenueCosted), saleCost: num0(saleCost),
    }];
  }));
}

// Alias de compatibilidad: antes devolvía {id: cost}; ahora incluye piezas.
export const listCosts = listPrivate;

// RF-11: número de WhatsApp público en site/contact; "" si no existe. Lectura pública.
export async function getContact() {
  const s = await getDoc(doc(db, "site", "contact"));
  return s.exists() ? (s.data().whatsapp ?? "") : "";
}

// RF-11: guarda el número normalizado (solo admin por reglas de Firestore).
export async function saveContact(number) {
  await setDoc(doc(db, "site", "contact"), { whatsapp: number, updatedAt: serverTimestamp() });
}

// RF-18: ajustes del sitio (site/settings); devuelve el objeto o null si no existe.
export async function getSiteSettings() {
  const s = await getDoc(doc(db, "site", "settings"));
  return s.exists() ? s.data() : null;
}

// RF-18: guarda los ajustes del sitio (solo admin por reglas de Firestore).
export async function saveSiteSettings(site) {
  await setDoc(doc(db, "site", "settings"), { ...site, updatedAt: serverTimestamp() });
}

// RF-13: catálogos públicos en la colección catalogs; devuelve [{id, ...datos}].
export async function listCatalogs() {
  const snap = await getDocs(collection(db, "catalogs"));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

// RF-13: crea o actualiza un catálogo (solo admin por reglas de Firestore).
export async function saveCatalog({ id, name, icon, order }) {
  const ref = id ? doc(db, "catalogs", id) : doc(collection(db, "catalogs"));
  const data = {};
  if (name !== undefined) data.name = name;
  if (icon !== undefined) data.icon = icon;
  if (order !== undefined) data.order = order;
  await setDoc(ref, data, { merge: true });
  return ref.id;
}

// RF-17: guarda datos públicos + costo y existencias privadas. La disponibilidad
// pública se deriva de stock y del sold real (0 si el documento privado no existe).
export async function saveProduct({ id, data, cost, stock, photos, thumb }) {
  const ref = id ? doc(db, "products", id) : doc(collection(db, "products"));
  const privRef = doc(db, "products_private", ref.id);
  const privSnap = await getDoc(privRef);
  const sold = privSnap.exists() ? (privSnap.data().sold ?? 0) : 0;
  const pieces = normalizeStock(stock) ?? 0;
  const batch = writeBatch(db);
  if (id) (await getDocs(collection(db, "products", id, "photos"))).forEach((d) => batch.delete(d.ref));
  // RF-27: bajo pedido sin precio público ni costo privado; availability "pedido".
  const preorder = fulfillmentOf(data) === "preorder";
  const body = {
    ...data,
    fulfillment: preorder ? "preorder" : "stock",
    ...(preorder ? { price: deleteField() } : {}),
    availability: preorder ? "pedido" : availabilityFor(pieces, sold),
    thumb,
    photoCount: photos.length,
    updatedAt: serverTimestamp(),
  };
  if (!id) body.createdAt = serverTimestamp();
  batch.set(ref, body, { merge: true });
  // No se tocan sold ni soldAt de un producto existente; al crear se inicializa sold en 0.
  const priv = preorder ? { cost: deleteField(), stock: 0 } : { cost, stock: pieces };
  if (!privSnap.exists()) priv.sold = 0;
  batch.set(privRef, priv, { merge: true });
  photos.forEach((p, i) => batch.set(doc(db, "products", ref.id, "photos", String(i)), { data: p, order: i }));
  await batch.commit();
  return ref.id;
}

// RF-17 + RF-25: registrar una venta. En una sola transacción descuenta la
// existencia (products_private y products), deriva la disponibilidad y crea el
// documento de la venta en sales con el precio realmente cobrado (salePrice; si
// no viene, el de lista) y el costo del momento. Si no hay existencias (o el
// producto no existe) devuelve false sin escribir nada.
export async function sellOne(id, { salePrice, note, unitCost } = {}) {
  return runTransaction(db, async (tx) => {
    const privRef = doc(db, "products_private", id);
    const productRef = doc(db, "products", id);
    const privSnap = await tx.get(privRef);
    const productSnap = await tx.get(productRef);
    if (!productSnap.exists()) return false;
    const product = productSnap.data();
    const privData = privSnap.exists() ? privSnap.data() : undefined;
    // RF-27: venta bajo pedido con costo real; sin costo válido, false sin escribir.
    if (fulfillmentOf(product) === "preorder") {
      const costCheck = validateSaleCost(unitCost);
      if (!costCheck.valid) return false;
      const current = resolveStock(product, privData ?? {});
      const next = sellPreorder({ sold: current.sold });
      if (!next) return false;
      const ts = serverTimestamp();
      const saleData = buildSale({ id, product, priv: privData, salePrice, note, fulfillment: "preorder", unitCost: costCheck.value });
      tx.set(productRef, { availability: "pedido", updatedAt: ts }, { merge: true });
      tx.set(privRef, { stock: 0, sold: next.sold, soldAt: ts, ...applyDelta(privData, saleDelta(saleData, 1)) }, { merge: true });
      const saleRef = doc(collection(db, "sales"));
      tx.set(saleRef, {
        ...saleData,
        soldAt: serverTimestamp(),
      });
      return true;
    }
    const current = resolveStock(product, privData ?? {});
    const next = stockSellOne(current);
    if (!next) return false;
    const write = saleWrite(next, serverTimestamp());
    const saleData = buildSale({
      id,
      product,
      priv: privData,
      salePrice,
      note,
      fulfillment: "stock",
    });
    tx.set(productRef, write.product, { merge: true });
    tx.set(privRef, { ...write.priv, ...applyDelta(privData, saleDelta(saleData, 1)) }, { merge: true });
    const saleRef = doc(collection(db, "sales"));
    tx.set(saleRef, {
      ...saleData,
      soldAt: serverTimestamp(),
    });
    return true;
  });
}

// RF-25: anular una venta concreta. En una sola transacción marca el documento
// de sales (voided/voidedAt), devuelve 1 a stock, resta 1 a sold del producto
// y recalcula la disponibilidad. Si la venta ya estaba anulada (o no existe)
// devuelve false sin escribir. Sustituye a undoOne.
export async function voidSale(saleId) {
  return runTransaction(db, async (tx) => {
    const saleRef = doc(db, "sales", saleId);
    const saleSnap = await tx.get(saleRef);
    if (!saleSnap.exists()) return false;
    const sale = saleSnap.data();
    if (sale.voided === true) return false;
    const productId = sale.productId;
    if (!productId) return false;
    const privRef = doc(db, "products_private", productId);
    const productRef = doc(db, "products", productId);
    const privSnap = await tx.get(privRef);
    const productSnap = await tx.get(productRef);
    if (!productSnap.exists()) return false;
    const privData = privSnap.exists() ? privSnap.data() : {};
    const current = resolveStock(productSnap.data(), privData);
    // RF-28: anular resta la venta de los totales del producto (nunca < 0).
    const counters = applyDelta(privData, saleDelta(sale, -1));
    // RF-27: anular una venta de pedido usa undoPreorder y no devuelve existencias.
    if (sale.fulfillment === "preorder") {
      const nextPre = undoPreorder({ sold: current.sold });
      if (!nextPre) return false;
      const ts = serverTimestamp();
      tx.set(saleRef, { voided: true, voidedAt: serverTimestamp() }, { merge: true });
      tx.set(productRef, { availability: "pedido", updatedAt: ts }, { merge: true });
      tx.set(privRef, { stock: 0, sold: nextPre.sold, soldAt: ts, ...counters }, { merge: true });
      return true;
    }
    const next = undoSale(current);
    if (!next) return false;
    const write = saleWrite(next, serverTimestamp());
    tx.set(saleRef, { voided: true, voidedAt: serverTimestamp() }, { merge: true });
    tx.set(productRef, write.product, { merge: true });
    tx.set(privRef, { ...write.priv, ...counters }, { merge: true });
    return true;
  });
}

// RF-25: ventas del corte de caja en [start, end), más recientes primero.
// Devuelve { items, truncated }; truncated es true cuando se alcanza el límite.
function saleDate(v) {
  if (v instanceof Date) return v;
  if (v && typeof v.toDate === "function") {
    const d = v.toDate();
    return d instanceof Date ? d : new Date(d);
  }
  if (v && Number.isFinite(v.seconds)) return new Date(v.seconds * 1000 + Math.floor((v.nanoseconds ?? 0) / 1e6));
  if (v == null) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

export async function listSales({ start, end, limit: pageLimit = 500 } = {}) {
  const size = Number.isFinite(pageLimit) && pageLimit > 0 ? Math.floor(pageLimit) : 500;
  const constraints = [];
  if (start) constraints.push(where("soldAt", ">=", start));
  if (end) constraints.push(where("soldAt", "<", end));
  constraints.push(orderBy("soldAt", "desc"));
  constraints.push(limit(size));
  const snap = await getDocs(query(collection(db, "sales"), ...constraints));
  const items = snap.docs.map((d) => {
    const data = d.data();
    return { id: d.id, ...data, soldAt: saleDate(data.soldAt) };
  });
  return { items, truncated: items.length >= size };
}

// RF-28: reconstruye los totales de ventas por producto desde los registros
// de sales (no anuladas). Escribe con merge en products_private los cuatro
// totales de todos los productos con ventas y deja en 0 los de quienes tenían
// totales distintos de 0 pero ya no tienen ventas válidas. Devuelve { updated }.
export async function recalculateSaleCounters() {
  const salesSnap = await getDocs(collection(db, "sales"));
  const counters = countersFromSales(salesSnap.docs.map((d) => ({ id: d.id, ...d.data() })));
  const priv = await listPrivate();
  const zero = { saleCount: 0, saleRevenue: 0, saleRevenueCosted: 0, saleCost: 0 };
  const targets = Object.entries(counters).map(([id, c]) => [id, c]);
  for (const [id, entry] of Object.entries(priv)) {
    if (Object.hasOwn(counters, id)) continue;
    if (entry.saleCount !== 0 || entry.saleRevenue !== 0 || entry.saleRevenueCosted !== 0 || entry.saleCost !== 0) {
      targets.push([id, { ...zero }]);
    }
  }
  let updated = 0;
  for (let i = 0; i < targets.length; i += 400) {
    const chunk = targets.slice(i, i + 400);
    const batch = writeBatch(db);
    for (const [id, c] of chunk) batch.set(doc(db, "products_private", id), c, { merge: true });
    await batch.commit();
    updated += chunk.length;
  }
  return { updated };
}

// RF-29: crea un apartado del público en reservations/<reservationId> con
// createdAt del servidor. El id determinista impide duplicados del mismo
// teléfono y producto (las reglas rechazan la segunda escritura).
export async function createReservation(product, { phone, name } = {}) {
  const data = buildReservation({ product, phone, name });
  const id = reservationId(data.productId, data.phone);
  await setDoc(doc(db, "reservations", id), { ...data, createdAt: serverTimestamp() });
  return id;
}

// RF-29: apartados más recientes primero (solo admin por reglas).
export async function listReservations({ limit: pageLimit = 200 } = {}) {
  const size = Number.isFinite(pageLimit) && pageLimit > 0 ? Math.floor(pageLimit) : 200;
  const snap = await getDocs(query(collection(db, "reservations"), orderBy("createdAt", "desc"), limit(size)));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

// RF-29: cambia el estado de un apartado; solo estados válidos, si no false sin escribir.
export async function updateReservationStatus(id, status) {
  if (!RESERVATION_STATUSES.includes(status)) return false;
  await updateDoc(doc(db, "reservations", id), { status });
  return true;
}

// RF-29: borra un apartado (solo admin por reglas).
export async function deleteReservation(id) {
  await deleteDoc(doc(db, "reservations", id));
  return true;
}

// RF-29: borra los apartados cerrados en tandas de 400. Devuelve cuántos borró.
export async function deleteClosedReservations() {
  const snap = await getDocs(query(collection(db, "reservations"), where("status", "==", "cerrado")));
  let deleted = 0;
  for (let i = 0; i < snap.docs.length; i += 400) {
    const chunk = snap.docs.slice(i, i + 400);
    const batch = writeBatch(db);
    for (const d of chunk) batch.delete(doc(db, "reservations", d.id));
    await batch.commit();
    deleted += chunk.length;
  }
  return deleted;
}

// RF-29: escucha en vivo los apartados nuevos (onSnapshot sin orderBy para no
// exigir índice). Llama a onChange({ items, added }) en cada snapshot, donde
// added son los documentos que no estaban en snapshots anteriores (el primer
// snapshot no marca ninguno como añadido). Devuelve la función para cancelar.
export function watchNewReservations(onChange) {
  const seen = new Set();
  let first = true;
  return onSnapshot(
    query(collection(db, "reservations"), where("status", "==", "nuevo"), limit(100)),
    (snap) => {
      const items = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      const added = first ? [] : items.filter((it) => !seen.has(it.id));
      for (const it of items) seen.add(it.id);
      first = false;
      onChange({ items, added });
    },
  );
}

// RF-32: registra una vista sumando 1 al contador del producto.
// En un documento nuevo el incremento crea views en 1; en uno existente
// suma exactamente 1 (las reglas rechazan cualquier otro cambio).
export async function registerView(productId) {
  await setDoc(doc(db, "product_stats", productId), { views: increment(1) }, { merge: true });
}

// RF-32: estadísticas más vistas primero. Devuelve [{ id, views }].
export async function listTopStats(limitValue = 6) {
  const size = Number.isFinite(limitValue) && limitValue > 0 ? Math.floor(limitValue) : 6;
  const snap = await getDocs(query(collection(db, "product_stats"), orderBy("views", "desc"), limit(size)));
  return snap.docs.map((d) => ({ id: d.id, views: d.data().views }));
}

// RF-32: lee solo el documento público del producto (sin fotos);
// null si no existe.
export async function getProductLite(id) {
  const s = await getDoc(doc(db, "products", id));
  if (!s.exists()) return null;
  return { id, ...s.data() };
}

export async function removeProduct(id) {
  const batch = writeBatch(db);
  (await getDocs(collection(db, "products", id, "photos"))).forEach((d) => batch.delete(d.ref));
  batch.delete(doc(db, "products_private", id));
  batch.delete(doc(db, "products", id));
  await batch.commit();
}
