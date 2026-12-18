import { readFile } from "node:fs/promises";
import { describe, it, before, after, beforeEach } from "node:test";
import {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails,
} from "@firebase/rules-unit-testing";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  serverTimestamp,
  setDoc,
  updateDoc,
} from "firebase/firestore";

// Proyecto ficticio: el emulador no valida credenciales reales.
const PROJECT_ID = "demo-elflamingo";
const ADMIN_UID = "admin-test-uid";
const OTHER_UID = "otro";

// Se sustituye el marcador en memoria: firestore.rules no se modifica.
const MARKER = "PEGA_AQUI_EL_UID_DEL_ADMIN";
const rules = (await readFile(new URL("../../firestore.rules", import.meta.url), "utf8")).replace(
  MARKER,
  ADMIN_UID,
);

let testEnv;

const visitorDb = () => testEnv.unauthenticatedContext().firestore();
const otherDb = () => testEnv.authenticatedContext(OTHER_UID).firestore();
const adminDb = () => testEnv.authenticatedContext(ADMIN_UID).firestore();

// Siembra sin reglas para poder probar después lecturas, updates y deletes,
// incluida la colección desconocida (que tampoco puede escribir el admin).
async function seed() {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, "products", "p1"), { name: "Producto 1", price: 10, availability: "disponible" });
    await setDoc(doc(db, "products", "ppedido"), { name: "Producto pedido", availability: "pedido" });
    await setDoc(doc(db, "products", "pvendido"), { name: "Producto vendido", availability: "vendido" });
    await setDoc(doc(db, "products", "pagotado"), { name: "Producto agotado", availability: "agotado" });
    await setDoc(doc(db, "products", "p1", "photos", "0"), { data: "foto", order: 0 });
    await setDoc(doc(db, "products_private", "p1"), { cost: 5, stock: 1, sold: 0 });
    await setDoc(doc(db, "site", "contact"), { whatsapp: "5215512345678" });
    await setDoc(doc(db, "site", "settings"), { siteName: "El Flamingo" });
    await setDoc(doc(db, "catalogs", "juguetes"), {
      name: "Juguetes",
      icon: "fi-rr-box",
      order: 1,
    });
    await setDoc(doc(db, "sales", "s1"), { productId: "p1", salePrice: 500, unitCost: 400, profit: 100, voided: false });
    await setDoc(doc(db, "reservations", "p1_5500000000"), {
      productId: "p1",
      productName: "Producto 1",
      phone: "5500000000",
      status: "nuevo",
      consent: true,
      createdAt: serverTimestamp(),
    });
    await setDoc(doc(db, "product_stats", "p1"), { views: 10 });
    await setDoc(doc(db, "otra", "x"), { name: "Desconocida" });
  });
}

// Intenta crear, actualizar (merge) y borrar en las colecciones públicas.
async function assertPublicWritesFail(db, label) {
  await assertFails(setDoc(doc(db, "products", "nuevo"), { name: "Nuevo" }), `${label}: crear products`);
  await assertFails(
    setDoc(doc(db, "products", "p1"), { price: 99 }, { merge: true }),
    `${label}: actualizar products`,
  );
  await assertFails(deleteDoc(doc(db, "products", "p1")), `${label}: borrar products`);

  await assertFails(
    setDoc(doc(db, "products", "p1", "photos", "1"), { data: "otra", order: 1 }),
    `${label}: crear photos`,
  );
  await assertFails(
    setDoc(doc(db, "products", "p1", "photos", "0"), { order: 1 }, { merge: true }),
    `${label}: actualizar photos`,
  );
  await assertFails(
    deleteDoc(doc(db, "products", "p1", "photos", "0")),
    `${label}: borrar photos`,
  );

  await assertFails(
    setDoc(doc(db, "site", "contact"), { whatsapp: "5215500000000" }),
    `${label}: escribir site/contact`,
  );
  await assertFails(
    setDoc(doc(db, "site", "contact"), { whatsapp: "5215500000001" }, { merge: true }),
    `${label}: actualizar site/contact`,
  );
  await assertFails(
    deleteDoc(doc(db, "site", "settings")),
    `${label}: borrar site/settings`,
  );

  await assertFails(
    setDoc(doc(db, "catalogs", "nuevo"), { name: "Nuevo", icon: "fi-rr-box", order: 2 }),
    `${label}: crear catalogs`,
  );
  await assertFails(
    setDoc(doc(db, "catalogs", "juguetes"), { name: "Otro" }, { merge: true }),
    `${label}: actualizar catalogs`,
  );
  await assertFails(deleteDoc(doc(db, "catalogs", "juguetes")), `${label}: borrar catalogs`);
}

async function assertPrivateDenied(db, label) {
  await assertFails(getDoc(doc(db, "products_private", "p1")), `${label}: leer products_private/p1`);
  await assertFails(getDocs(collection(db, "products_private")), `${label}: listar products_private`);
  await assertFails(
    setDoc(doc(db, "products_private", "p1"), { cost: 1 }, { merge: true }),
    `${label}: actualizar products_private`,
  );
  await assertFails(
    setDoc(doc(db, "products_private", "nuevo"), { cost: 1, stock: 1, sold: 0 }),
    `${label}: crear products_private`,
  );
  await assertFails(
    deleteDoc(doc(db, "products_private", "p1")),
    `${label}: borrar products_private`,
  );
}

// RF-29: apartado válido tal como lo escribe store.js (createdAt del servidor).
function validReservationData(overrides = {}) {
  return {
    productId: "p1",
    productName: "Producto 1",
    catalogId: "juguetes",
    phone: "5512345678",
    name: "Ana",
    status: "nuevo",
    consent: true,
    createdAt: serverTimestamp(),
    ...overrides,
  };
}

const SEEDED_RESERVATION = "p1_5500000000";

async function assertReservationsReadDenied(db, label) {
  await assertFails(getDoc(doc(db, "reservations", SEEDED_RESERVATION)), `${label}: leer reservations/${SEEDED_RESERVATION}`);
  await assertFails(getDocs(collection(db, "reservations")), `${label}: listar reservations`);
  await assertFails(
    setDoc(doc(db, "reservations", SEEDED_RESERVATION), { status: "contactado" }, { merge: true }),
    `${label}: actualizar reservations`,
  );
  await assertFails(deleteDoc(doc(db, "reservations", SEEDED_RESERVATION)), `${label}: borrar reservations`);
}

async function assertSalesDenied(db, label) {
  await assertFails(getDoc(doc(db, "sales", "s1")), `${label}: leer sales/s1`);
  await assertFails(getDocs(collection(db, "sales")), `${label}: listar sales`);
  await assertFails(setDoc(doc(db, "sales", "s2"), { salePrice: 1 }), `${label}: crear sales`);
  await assertFails(setDoc(doc(db, "sales", "s1"), { voided: true }, { merge: true }), `${label}: actualizar sales`);
  await assertFails(deleteDoc(doc(db, "sales", "s1")), `${label}: borrar sales`);
}

async function assertUnknownCollectionDenied(db, label) {
  await assertFails(getDoc(doc(db, "otra", "x")), `${label}: leer otra/x`);
  await assertFails(getDocs(collection(db, "otra")), `${label}: listar otra`);
  await assertFails(setDoc(doc(db, "otra", "y"), { name: "Y" }), `${label}: crear otra/y`);
  await assertFails(
    setDoc(doc(db, "otra", "x"), { name: "Z" }, { merge: true }),
    `${label}: actualizar otra/x`,
  );
  await assertFails(deleteDoc(doc(db, "otra", "x")), `${label}: borrar otra/x`);
}

// `npm test` (sin argumentos) también descubre este archivo; sin el emulador
// (FIRESTORE_EMULATOR_HOST, que define `firebase emulators:exec`) se omite.
const hasEmulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
const describeRules = hasEmulator ? describe : describe.skip;

describeRules("reglas de Firestore", () => {
  before(async () => {
    testEnv = await initializeTestEnvironment({
      projectId: PROJECT_ID,
      firestore: { rules, host: "127.0.0.1", port: 8080 },
    });
  });

  beforeEach(async () => {
    await testEnv.clearFirestore();
    await seed();
  });

  after(async () => {
    await testEnv.cleanup();
  });

  describe("visitante sin sesión", () => {
    it("puede leer products, photos, site y catalogs", async () => {
      const db = visitorDb();
      await assertSucceeds(getDoc(doc(db, "products", "p1")));
      await assertSucceeds(getDocs(collection(db, "products")));
      await assertSucceeds(getDoc(doc(db, "products", "p1", "photos", "0")));
      await assertSucceeds(getDocs(collection(db, "products", "p1", "photos")));
      await assertSucceeds(getDoc(doc(db, "site", "contact")));
      await assertSucceeds(getDoc(doc(db, "site", "settings")));
      await assertSucceeds(getDoc(doc(db, "catalogs", "juguetes")));
      await assertSucceeds(getDocs(collection(db, "catalogs")));
    });

    it("no puede crear, actualizar ni borrar en las colecciones públicas", async () => {
      await assertPublicWritesFail(visitorDb(), "visitante");
    });

    it("no puede leer, listar ni escribir products_private", async () => {
      await assertPrivateDenied(visitorDb(), "visitante");
    });

    it("no puede listar products_private con una consulta (getDocs)", async () => {
      await assertFails(getDocs(collection(visitorDb(), "products_private")));
    });

    it("no puede leer, listar ni escribir sales (RF-25)", async () => {
      await assertSalesDenied(visitorDb(), "visitante");
    });

    it("puede crear un apartado válido de un producto disponible (RF-29)", async () => {
      const db = visitorDb();
      await assertSucceeds(setDoc(doc(db, "reservations", "p1_5512345678"), validReservationData()));
    });

    it("puede crear un apartado válido de un producto bajo pedido, sin name ni catalogId (RF-29)", async () => {
      const db = visitorDb();
      const data = validReservationData({ productId: "ppedido", productName: "Producto pedido", phone: "5512345678" });
      delete data.name;
      delete data.catalogId;
      await assertSucceeds(setDoc(doc(db, "reservations", "ppedido_5512345678"), data));
    });

    it("un segundo apartado del mismo teléfono y producto se rechaza (RF-29)", async () => {
      const db = visitorDb();
      await assertSucceeds(setDoc(doc(db, "reservations", "p1_5512345678"), validReservationData()));
      await assertFails(setDoc(doc(db, "reservations", "p1_5512345678"), validReservationData()));
    });

    it("rechaza apartados inválidos (RF-29)", async () => {
      const db = visitorDb();
      const sinConsent = validReservationData({ phone: "5512000010" });
      delete sinConsent.consent;
      const sinCreatedAt = validReservationData({ phone: "5512000011" });
      delete sinCreatedAt.createdAt;
      const casos = [
        ["teléfono corto", "p1_55123", validReservationData({ phone: "55123" })],
        ["teléfono con letras", "p1_551234567a", validReservationData({ phone: "551234567a" })],
        ["teléfono de 16 dígitos", "p1_5512345678901234", validReservationData({ phone: "5512345678901234" })],
        ["campo extra", "p1_5512000001", validReservationData({ phone: "5512000001", extra: 1 })],
        ["id que no coincide", "p1_5512000002", validReservationData({ phone: "5512000003" })],
        ["estado distinto de nuevo", "p1_5512000004", validReservationData({ phone: "5512000004", status: "contactado" })],
        ["consent false", "p1_5512000005", validReservationData({ phone: "5512000005", consent: false })],
        ["sin consent", "p1_5512000010", sinConsent],
        ["createdAt del cliente", "p1_5512000006", validReservationData({ phone: "5512000006", createdAt: "2026-01-01T00:00:00Z" })],
        ["sin createdAt", "p1_5512000011", sinCreatedAt],
        ["producto vendido", "pvendido_5512000007", validReservationData({ productId: "pvendido", phone: "5512000007" })],
        ["producto agotado", "pagotado_5512000008", validReservationData({ productId: "pagotado", phone: "5512000008" })],
        ["producto inexistente", "pX_5512000009", validReservationData({ productId: "pX", phone: "5512000009" })],
        ["nombre de más de 60", "p1_5512000012", validReservationData({ phone: "5512000012", name: "a".repeat(61) })],
        ["productName de más de 120", "p1_5512000013", validReservationData({ phone: "5512000013", productName: "a".repeat(121) })],
        ["catalogId vacío", "p1_5512000014", validReservationData({ phone: "5512000014", catalogId: "" })],
      ];
      for (const [label, id, data] of casos) {
        await assertFails(setDoc(doc(db, "reservations", id), data), `visitante: apartado inválido (${label})`);
      }
    });

    it("no puede leer, listar, actualizar ni borrar reservations (RF-29)", async () => {
      await assertReservationsReadDenied(visitorDb(), "visitante");
    });

    it("puede leer product_stats (RF-32)", async () => {
      const db = visitorDb();
      await assertSucceeds(getDoc(doc(db, "product_stats", "p1")));
      await assertSucceeds(getDocs(collection(db, "product_stats")));
    });

    it("puede crear product_stats con views 1 si el producto existe (RF-32)", async () => {
      const db = visitorDb();
      await assertSucceeds(setDoc(doc(db, "product_stats", "ppedido"), { views: 1 }));
    });

    it("puede crear product_stats con increment(1), como registerView (RF-32)", async () => {
      const db = visitorDb();
      await assertSucceeds(setDoc(doc(db, "product_stats", "ppedido"), { views: increment(1) }, { merge: true }));
    });

    it("puede sumar exactamente 1 a views (RF-32)", async () => {
      const db = visitorDb();
      await assertSucceeds(updateDoc(doc(db, "product_stats", "p1"), { views: 11 }));
      await assertSucceeds(updateDoc(doc(db, "product_stats", "p1"), { views: increment(1) }));
    });

    it("no puede crear product_stats con views 5 (RF-32)", async () => {
      const db = visitorDb();
      await assertFails(setDoc(doc(db, "product_stats", "ppedido"), { views: 5 }));
    });

    it("no puede crear product_stats sin producto (RF-32)", async () => {
      const db = visitorDb();
      await assertFails(setDoc(doc(db, "product_stats", "fantasma"), { views: 1 }));
    });

    it("no puede sumar 2 ni restar a views (RF-32)", async () => {
      const db = visitorDb();
      await assertFails(updateDoc(doc(db, "product_stats", "p1"), { views: 12 }), "visitante: sumar 2");
      await assertFails(updateDoc(doc(db, "product_stats", "p1"), { views: 9 }), "visitante: restar 1");
      await assertFails(updateDoc(doc(db, "product_stats", "p1"), { views: 10 }), "visitante: fijar el mismo valor");
    });

    it("no puede añadir otro campo a product_stats (RF-32)", async () => {
      const db = visitorDb();
      await assertFails(updateDoc(doc(db, "product_stats", "p1"), { views: 11, extra: 1 }));
      await assertFails(setDoc(doc(db, "product_stats", "ppedido"), { views: 1, extra: 1 }));
    });

    it("no puede borrar product_stats (RF-32)", async () => {
      await assertFails(deleteDoc(doc(visitorDb(), "product_stats", "p1")));
    });
  });

  describe("usuario autenticado que no es admin", () => {
    it("puede leer las colecciones públicas", async () => {
      const db = otherDb();
      await assertSucceeds(getDoc(doc(db, "products", "p1")));
      await assertSucceeds(getDoc(doc(db, "products", "p1", "photos", "0")));
      await assertSucceeds(getDoc(doc(db, "site", "contact")));
      await assertSucceeds(getDoc(doc(db, "catalogs", "juguetes")));
    });

    it("no puede crear, actualizar ni borrar en las colecciones públicas", async () => {
      await assertPublicWritesFail(otherDb(), "otro");
    });

    it("no puede leer, listar ni escribir products_private", async () => {
      await assertPrivateDenied(otherDb(), "otro");
    });

    it("no puede leer, listar ni escribir sales (RF-25)", async () => {
      await assertSalesDenied(otherDb(), "otro");
    });

    it("puede crear un apartado válido pero no leer, listar, actualizar ni borrar reservations (RF-29)", async () => {
      const db = otherDb();
      await assertSucceeds(setDoc(doc(db, "reservations", "p1_5512345678"), validReservationData()));
      await assertReservationsReadDenied(db, "otro");
      await assertFails(
        setDoc(doc(db, "reservations", "pvendido_5512000007"), validReservationData({ productId: "pvendido", phone: "5512000007" })),
        "otro: apartado de producto vendido",
      );
    });

    it("puede leer product_stats, crear con views 1 y sumar 1, pero no más (RF-32)", async () => {
      const db = otherDb();
      await assertSucceeds(getDoc(doc(db, "product_stats", "p1")));
      await assertSucceeds(setDoc(doc(db, "product_stats", "ppedido"), { views: 1 }));
      await assertSucceeds(updateDoc(doc(db, "product_stats", "p1"), { views: 11 }));
      await assertFails(setDoc(doc(db, "product_stats", "pvendido"), { views: 5 }));
      await assertFails(updateDoc(doc(db, "product_stats", "p1"), { views: 13 }));
      await assertFails(deleteDoc(doc(db, "product_stats", "p1")));
    });
  });

  describe("admin", () => {
    it("puede leer y escribir products (con photos)", async () => {
      const db = adminDb();
      await assertSucceeds(
        setDoc(doc(db, "products", "p2"), { name: "Producto 2", price: 20 }),
      );
      await assertSucceeds(
        setDoc(doc(db, "products", "p2"), { price: 21 }, { merge: true }),
      );
      await assertSucceeds(
        setDoc(doc(db, "products", "p2", "photos", "0"), { data: "foto", order: 0 }),
      );
      await assertSucceeds(getDoc(doc(db, "products", "p2")));
      await assertSucceeds(getDoc(doc(db, "products", "p2", "photos", "0")));
      await assertSucceeds(deleteDoc(doc(db, "products", "p2", "photos", "0")));
      await assertSucceeds(deleteDoc(doc(db, "products", "p2")));
    });

    it("puede leer y escribir products_private", async () => {
      const db = adminDb();
      await assertSucceeds(getDoc(doc(db, "products_private", "p1")));
      await assertSucceeds(getDocs(collection(db, "products_private")));
      await assertSucceeds(
        setDoc(doc(db, "products_private", "p1"), { cost: 7 }, { merge: true }),
      );
      await assertSucceeds(
        setDoc(doc(db, "products_private", "p2"), { cost: 3, stock: 1, sold: 0 }),
      );
      await assertSucceeds(deleteDoc(doc(db, "products_private", "p2")));
    });

    it("puede leer y escribir site y catalogs", async () => {
      const db = adminDb();
      await assertSucceeds(getDoc(doc(db, "site", "contact")));
      await assertSucceeds(
        setDoc(doc(db, "site", "contact"), { whatsapp: "5215511111111" }),
      );
      await assertSucceeds(
        setDoc(doc(db, "site", "settings"), { siteName: "Nuevo" }, { merge: true }),
      );
      await assertSucceeds(getDoc(doc(db, "catalogs", "juguetes")));
      await assertSucceeds(
        setDoc(doc(db, "catalogs", "nuevo"), { name: "Nuevo", icon: "fi-rr-box", order: 2 }),
      );
      await assertSucceeds(
        setDoc(doc(db, "catalogs", "nuevo"), { name: "Renombrado" }, { merge: true }),
      );
      await assertSucceeds(deleteDoc(doc(db, "catalogs", "nuevo")));
    });

    it("puede leer y escribir sales (RF-25)", async () => {
      const db = adminDb();
      await assertSucceeds(getDoc(doc(db, "sales", "s1")));
      await assertSucceeds(getDocs(collection(db, "sales")));
      await assertSucceeds(setDoc(doc(db, "sales", "s2"), { productId: "p1", salePrice: 10 }));
      await assertSucceeds(setDoc(doc(db, "sales", "s1"), { voided: true }, { merge: true }));
      await assertSucceeds(deleteDoc(doc(db, "sales", "s2")));
    });

    it("puede leer, listar, actualizar y borrar reservations, y crear una válida (RF-29)", async () => {
      const db = adminDb();
      await assertSucceeds(getDoc(doc(db, "reservations", SEEDED_RESERVATION)));
      await assertSucceeds(getDocs(collection(db, "reservations")));
      await assertSucceeds(setDoc(doc(db, "reservations", "p1_5512345678"), validReservationData()));
      await assertSucceeds(
        setDoc(doc(db, "reservations", SEEDED_RESERVATION), { status: "contactado" }, { merge: true }),
      );
      await assertSucceeds(
        setDoc(doc(db, "reservations", SEEDED_RESERVATION), { status: "cerrado" }, { merge: true }),
      );
      await assertSucceeds(deleteDoc(doc(db, "reservations", SEEDED_RESERVATION)));
      await assertSucceeds(deleteDoc(doc(db, "reservations", "p1_5512345678")));
    });

    it("puede todo en product_stats (RF-32)", async () => {
      const db = adminDb();
      await assertSucceeds(getDoc(doc(db, "product_stats", "p1")));
      await assertSucceeds(getDocs(collection(db, "product_stats")));
      await assertSucceeds(setDoc(doc(db, "product_stats", "ppedido"), { views: 5 }));
      await assertSucceeds(setDoc(doc(db, "product_stats", "fantasma"), { views: 1 }));
      await assertSucceeds(updateDoc(doc(db, "product_stats", "p1"), { views: 99 }));
      await assertSucceeds(updateDoc(doc(db, "product_stats", "p1"), { views: 1, extra: 1 }));
      await assertSucceeds(deleteDoc(doc(db, "product_stats", "p1")));
      await assertSucceeds(deleteDoc(doc(db, "product_stats", "ppedido")));
    });

    it("no puede leer ni escribir una colección desconocida", async () => {
      await assertUnknownCollectionDenied(adminDb(), "admin");
    });
  });

  describe("colección desconocida", () => {
    it("deniega lectura y escritura al visitante", async () => {
      await assertUnknownCollectionDenied(visitorDb(), "visitante");
    });

    it("deniega lectura y escritura a un usuario autenticado", async () => {
      await assertUnknownCollectionDenied(otherDb(), "otro");
    });
  });
});
