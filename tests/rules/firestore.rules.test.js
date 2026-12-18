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
  setDoc,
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
    await setDoc(doc(db, "products", "p1"), { name: "Producto 1", price: 10 });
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
