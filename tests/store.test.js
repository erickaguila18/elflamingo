import test, { mock } from "node:test";
import assert from "node:assert/strict";

// Mockea firebase.js antes de importar store.js (sin red ni SDK).
const TS = "__SERVER_TIMESTAMP__"; // centinela de serverTimestamp()
const DEL = "__DELETE_FIELD__"; // centinela de deleteField()

let calls = [];
const fakeBatch = () => ({
  update: (...a) => calls.push(["update", ...a]),
  set: (...a) => calls.push(["set", ...a]),
  delete: (...a) => calls.push(["delete", ...a]),
  commit: async () => { calls.push(["commit"]); },
});

const firestoreStub = {
  collection: (_db, ...segs) => ({ path: segs.filter((s) => typeof s === "string").join("/") }),
  doc: (_db, ...segs) => ({ path: segs.filter((s) => typeof s === "string").join("/") }),
  getDocs: async () => ({ docs: [], forEach: () => {} }),
  getDoc: async () => ({ exists: () => false, data: () => ({}) }),
  setDoc: async () => {},
  writeBatch: () => fakeBatch(),
  query: (x) => x,
  orderBy: (...a) => a,
  serverTimestamp: () => TS,
  deleteField: () => DEL,
};

const firebaseExports = {
  db: { __fake: "db" },
  fsM: firestoreStub,
  ...firestoreStub,
};

await mock.module(new URL("../public/js/firebase.js", import.meta.url).href, { exports: firebaseExports });
await mock.module("./firebase.js", { exports: firebaseExports });

const store = await import("../public/js/store.js");
