// Modelo: products/{id} (+ /photos/{n}) público · products_private/{id} {cost, stock, sold} solo admin
import { db, fsM } from "./firebase.js";
import { availabilityFor, normalizeStock, resolveStock, sellOne as stockSellOne, undoSale } from "./stock.js";
import { saleWrite } from "./sale.js";
import { PAGE_SIZE } from "./paging.js";
const { collection, doc, getDocs, getDoc, setDoc, writeBatch, runTransaction, query, orderBy, where, limit, startAfter, getCountFromServer, serverTimestamp } = fsM;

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

// RF-10 + RF-17: lee toda la colección products_private (solo admin).
// Devuelve {id: {cost, stock, sold}}.
export async function listPrivate() {
  const snap = await getDocs(collection(db, "products_private"));
  return Object.fromEntries(snap.docs.map((d) => {
    const { cost, stock, sold } = d.data();
    return [d.id, { cost, stock, sold }];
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
  const body = {
    ...data,
    availability: availabilityFor(pieces, sold),
    thumb,
    photoCount: photos.length,
    updatedAt: serverTimestamp(),
  };
  if (!id) body.createdAt = serverTimestamp();
  batch.set(ref, body, { merge: true });
  // No se tocan sold ni soldAt de un producto existente; al crear se inicializa sold en 0.
  const priv = { cost, stock: pieces };
  if (!privSnap.exists()) priv.sold = 0;
  batch.set(privRef, priv, { merge: true });
  photos.forEach((p, i) => batch.set(doc(db, "products", ref.id, "photos", String(i)), { data: p, order: i }));
  await batch.commit();
  return ref.id;
}

// RF-17: registrar una venta. Transacción sobre products_private y products.
// Si no hay existencias (o el producto no existe) devuelve false sin escribir.
export async function sellOne(id) {
  return runTransaction(db, async (tx) => {
    const privRef = doc(db, "products_private", id);
    const productRef = doc(db, "products", id);
    const privSnap = await tx.get(privRef);
    const productSnap = await tx.get(productRef);
    if (!productSnap.exists()) return false;
    const current = resolveStock(productSnap.data(), privSnap.exists() ? privSnap.data() : {});
    const next = stockSellOne(current);
    if (!next) return false;
    const write = saleWrite(next, serverTimestamp());
    tx.set(productRef, write.product, { merge: true });
    tx.set(privRef, write.priv, { merge: true });
    return true;
  });
}

// RF-17: revertir una venta. Si no hay piezas vendidas devuelve false sin escribir.
export async function undoOne(id) {
  return runTransaction(db, async (tx) => {
    const privRef = doc(db, "products_private", id);
    const productRef = doc(db, "products", id);
    const privSnap = await tx.get(privRef);
    const productSnap = await tx.get(productRef);
    if (!productSnap.exists()) return false;
    const current = resolveStock(productSnap.data(), privSnap.exists() ? privSnap.data() : {});
    const next = undoSale(current);
    if (!next) return false;
    const write = saleWrite(next, serverTimestamp());
    tx.set(productRef, write.product, { merge: true });
    tx.set(privRef, write.priv, { merge: true });
    return true;
  });
}

export async function removeProduct(id) {
  const batch = writeBatch(db);
  (await getDocs(collection(db, "products", id, "photos"))).forEach((d) => batch.delete(d.ref));
  batch.delete(doc(db, "products_private", id));
  batch.delete(doc(db, "products", id));
  await batch.commit();
}
