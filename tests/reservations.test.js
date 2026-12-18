import test from "node:test";
import assert from "node:assert/strict";
import {
  RESERVATION_STATUSES,
  statusLabel,
  normalizePhone,
  reservationId,
  canReserve,
  validateReservationInput,
  buildReservation,
  groupByProduct,
  countNew,
  waLinkForPhone,
  allowReservation,
  reservationErrorMessage,
} from "../public/js/reservations.js";

test("RESERVATION_STATUSES y statusLabel", () => {
  assert.deepEqual(RESERVATION_STATUSES, ["nuevo", "contactado", "cerrado"]);
  assert.equal(statusLabel("nuevo"), "Nuevo");
  assert.equal(statusLabel("contactado"), "Contactado");
  assert.equal(statusLabel("cerrado"), "Cerrado");
  assert.equal(statusLabel("otro"), "");
  assert.equal(statusLabel(undefined), "");
  assert.equal(statusLabel(null), "");
});

test("normalizePhone: quita espacios, +, guiones, puntos y paréntesis", () => {
  assert.equal(normalizePhone("55 1234 5678"), "5512345678");
  assert.equal(normalizePhone("+52 (55) 1234-5678"), "525512345678");
  assert.equal(normalizePhone("+52.55.1234.5678"), "525512345678");
  assert.equal(normalizePhone(" 5512345678 "), "5512345678");
  assert.equal(normalizePhone(5512345678), "5512345678");
});

test("normalizePhone: quita ceros a la izquierda", () => {
  assert.equal(normalizePhone("05512345678"), "5512345678");
  assert.equal(normalizePhone("0005512345678"), "5512345678");
  assert.equal(normalizePhone("0052 55 1234 5678"), "525512345678");
});

test("normalizePhone: caracteres no numéricos o longitud fuera de 10 a 15 devuelve \"\"", () => {
  assert.equal(normalizePhone("55abcd5678"), "");
  assert.equal(normalizePhone("55 1234 567a"), "");
  assert.equal(normalizePhone("551234567"), "", "9 dígitos");
  assert.equal(normalizePhone("5512345678901234"), "", "16 dígitos");
  assert.equal(normalizePhone("551234567890123"), "551234567890123", "15 dígitos sí");
  assert.equal(normalizePhone(""), "");
  assert.equal(normalizePhone(null), "");
  assert.equal(normalizePhone(undefined), "");
  assert.equal(normalizePhone("0000000000"), "", "solo ceros");
});

test("reservationId: productId + \"_\" + teléfono normalizado", () => {
  assert.equal(reservationId("p1", "5512345678"), "p1_5512345678");
  assert.equal(reservationId("p1", "55 1234 5678"), "p1_5512345678");
  assert.equal(reservationId("p1", "+52 (55) 1234-5678"), "p1_525512345678");
  assert.equal(reservationId("abc", "05512345678"), "abc_5512345678");
});

test("canReserve: solo disponible o pedido", () => {
  assert.equal(canReserve({ availability: "disponible" }), true);
  assert.equal(canReserve({ availability: "pedido" }), true);
  assert.equal(canReserve({ availability: "agotado" }), false);
  assert.equal(canReserve({ availability: "vendido" }), false);
  assert.equal(canReserve({}), false);
  assert.equal(canReserve(null), false);
  assert.equal(canReserve(undefined), false);
});

test("validateReservationInput: datos válidos se normalizan y recortan", () => {
  assert.deepEqual(validateReservationInput({ phone: "55 1234 5678", name: "  Ana María  " }), {
    valid: true,
    errors: {},
    phone: "5512345678",
    name: "Ana María",
  });
  assert.deepEqual(validateReservationInput({ phone: "+52 55 1234 5678" }), {
    valid: true,
    errors: {},
    phone: "525512345678",
    name: "",
  });
  assert.equal(validateReservationInput({ phone: "5512345678", name: "a".repeat(60) }).valid, true, "60 caracteres sí");
});

test("validateReservationInput: teléfono inválido", () => {
  const r = validateReservationInput({ phone: "123", name: "Ana" });
  assert.equal(r.valid, false);
  assert.equal(r.phone, "");
  assert.deepEqual(r.errors, { phone: "Escribe un teléfono válido de 10 dígitos o más." });
  assert.equal(validateReservationInput({ phone: "55abc45678" }).valid, false);
  assert.equal(validateReservationInput({}).valid, false);
  assert.equal(validateReservationInput().valid, false);
});

test("validateReservationInput: nombre largo (más de 60)", () => {
  const r = validateReservationInput({ phone: "5512345678", name: "a".repeat(61) });
  assert.equal(r.valid, false);
  assert.deepEqual(r.errors, { name: "El nombre admite hasta 60 caracteres." });
  assert.equal(r.phone, "5512345678");
});

test("validateReservationInput: teléfono y nombre inválidos a la vez", () => {
  const r = validateReservationInput({ phone: "12", name: "a".repeat(61) });
  assert.equal(r.valid, false);
  assert.deepEqual(r.errors, {
    phone: "Escribe un teléfono válido de 10 dígitos o más.",
    name: "El nombre admite hasta 60 caracteres.",
  });
});

test("buildReservation: campos de la spec sin createdAt, con nombre", () => {
  const data = buildReservation({
    product: { id: "p1", name: "  Bolsa artesanal  ", catalogId: "perfumes" },
    phone: "55 1234 5678",
    name: "  Ana  ",
  });
  assert.deepEqual(data, {
    productId: "p1",
    productName: "Bolsa artesanal",
    catalogId: "perfumes",
    phone: "5512345678",
    name: "Ana",
    status: "nuevo",
    consent: true,
  });
  assert.ok(!("createdAt" in data));
});

test("buildReservation: sin nombre no incluye name; sin catalogId usa catalogOf", () => {
  const data = buildReservation({
    product: { id: "p2", name: "Pelota", availability: "pedido" },
    phone: "5512345678",
    name: "   ",
  });
  assert.deepEqual(data, {
    productId: "p2",
    productName: "Pelota",
    catalogId: "juguetes",
    phone: "5512345678",
    status: "nuevo",
    consent: true,
  });
  assert.ok(!("name" in data));
});

test("buildReservation: productName recortado a 120 caracteres", () => {
  const data = buildReservation({
    product: { id: "p3", name: `  ${"a".repeat(130)}  ` },
    phone: "5512345678",
  });
  assert.equal(data.productName.length, 120);
  assert.equal(data.productName, "a".repeat(120));
});

test("groupByProduct: agrupa por producto ordenado por la fecha más reciente", () => {
  const older = new Date(2026, 0, 1, 10, 0, 0);
  const mid = new Date(2026, 0, 2, 10, 0, 0);
  const newer = new Date(2026, 0, 3, 10, 0, 0);
  const groups = groupByProduct([
    { productId: "p1", productName: "Bolsa vieja", phone: "551", createdAt: older },
    { productId: "p2", productName: "Pelota", phone: "552", createdAt: mid },
    { productId: "p1", productName: "Bolsa", phone: "553", createdAt: newer },
  ]);
  assert.equal(groups.length, 2);
  assert.deepEqual(groups.map((g) => g.productId), ["p1", "p2"]);
  assert.equal(groups[0].productName, "Bolsa", "nombre del apartado más reciente del grupo");
  assert.deepEqual(groups[0].items.map((i) => i.phone), ["553", "551"], "items de más reciente a más antiguo");
  assert.deepEqual(groups[1].items.map((i) => i.phone), ["552"]);
});

test("groupByProduct: acepta createdAt tipo Timestamp y fechas inválidas al final", () => {
  const groups = groupByProduct([
    { productId: "p1", productName: "Sin fecha", phone: "551", createdAt: null },
    { productId: "p2", productName: "Con fecha", phone: "552", createdAt: { seconds: 1767225600, nanoseconds: 0 } },
  ]);
  assert.deepEqual(groups.map((g) => g.productId), ["p2", "p1"]);
});

test("groupByProduct: vacío, no-array y entradas sin productId", () => {
  assert.deepEqual(groupByProduct([]), []);
  assert.deepEqual(groupByProduct(null), []);
  assert.deepEqual(groupByProduct(undefined), []);
  assert.deepEqual(groupByProduct([null, {}, { phone: "551" }]), []);
});

test("countNew: cuenta solo los de estado nuevo", () => {
  assert.equal(countNew([
    { status: "nuevo" },
    { status: "contactado" },
    { status: "nuevo" },
    { status: "cerrado" },
    {},
  ]), 2);
  assert.equal(countNew([]), 0);
  assert.equal(countNew(null), 0);
});

test("waLinkForPhone: 10 dígitos antepone el código de país por defecto", () => {
  assert.equal(
    waLinkForPhone("5512345678", "52", "Hola mundo"),
    "https://wa.me/525512345678?text=Hola%20mundo",
  );
  assert.equal(
    waLinkForPhone("55 1234 5678", "+52", "Hola"),
    "https://wa.me/525512345678?text=Hola",
  );
});

test("waLinkForPhone: si ya trae código de país no lo duplica; codifica el texto", () => {
  assert.equal(
    waLinkForPhone("525512345678", "52", "¿Sigue disponible?"),
    `https://wa.me/525512345678?text=${encodeURIComponent("¿Sigue disponible?")}`,
  );
  assert.equal(
    waLinkForPhone("+52 (55) 1234-5678", "52", "Hola"),
    "https://wa.me/525512345678?text=Hola",
  );
});

test("waLinkForPhone: sin texto no agrega ?text= y con teléfono inválido devuelve \"\"", () => {
  assert.equal(waLinkForPhone("5512345678", "52"), "https://wa.me/525512345678");
  assert.equal(waLinkForPhone("5512345678", "52", ""), "https://wa.me/525512345678");
  assert.equal(waLinkForPhone("123", "52", "Hola"), "");
  assert.equal(waLinkForPhone("55abc4567", "52", "Hola"), "");
  assert.equal(waLinkForPhone(null, "52", "Hola"), "");
});

function fakeStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

test("allowReservation: permite hasta max en la ventana y luego rechaza", () => {
  const storage = fakeStorage();
  const now = 1000000;
  for (let i = 0; i < 5; i++) assert.equal(allowReservation(storage, now), true, `intento ${i + 1}`);
  assert.equal(allowReservation(storage, now), false, "6º intento dentro de la hora");
  assert.equal(allowReservation(storage, now + 1000), false);
});

test("allowReservation: guarda la cuenta con la clave elflamingo.reservations", () => {
  const storage = fakeStorage();
  assert.equal(allowReservation(storage, 5000), true);
  assert.ok(storage.map.has("elflamingo.reservations"));
  assert.deepEqual(JSON.parse(storage.map.get("elflamingo.reservations")), [5000]);
});

test("allowReservation: pasada la ventana vuelve a permitir (con max y window propios)", () => {
  const storage = fakeStorage();
  const t0 = 100000;
  assert.equal(allowReservation(storage, t0, 2, 1000), true);
  assert.equal(allowReservation(storage, t0, 2, 1000), true);
  assert.equal(allowReservation(storage, t0, 2, 1000), false);
  assert.equal(allowReservation(storage, t0 + 1001, 2, 1000), true);
  assert.equal(allowReservation(storage, t0 + 1001, 2, 1000), true);
  assert.equal(allowReservation(storage, t0 + 1001, 2, 1000), false, "la cuenta nueva también se llena");
});

test("allowReservation: marcas viejas precargadas no bloquean", () => {
  const storage = fakeStorage({ "elflamingo.reservations": JSON.stringify([0, 1, 2, 3, 4]) });
  assert.equal(allowReservation(storage, 10000000), true);
});

test("allowReservation: si storage falla (lanza) permite; null también", () => {
  const throwing = {
    getItem() { throw new Error("storage roto"); },
    setItem() { throw new Error("storage roto"); },
  };
  assert.equal(allowReservation(throwing, 1000), true);
  assert.equal(allowReservation(throwing, 1000), true);
  const setThrows = {
    getItem: () => null,
    setItem() { throw new Error("lleno"); },
  };
  assert.equal(allowReservation(setThrows, 1000), true);
  assert.equal(allowReservation(null, 1000), true);
  assert.equal(allowReservation(undefined, 1000), true);
});

test("allowReservation: JSON corrupto en storage se trata como cuenta vacía", () => {
  const storage = fakeStorage({ "elflamingo.reservations": "{no es json" });
  assert.equal(allowReservation(storage, 7000), true);
  assert.deepEqual(JSON.parse(storage.map.get("elflamingo.reservations")), [7000]);
});

test("reservationErrorMessage: permission-denied tiene mensaje propio", () => {
  assert.equal(
    reservationErrorMessage({ code: "permission-denied", message: "Missing or insufficient permissions." }),
    "No pudimos registrar tu apartado. Si ya apartaste este producto con ese número, te contactaremos pronto.",
  );
});

test("reservationErrorMessage: otros errores usan describeError", () => {
  assert.equal(
    reservationErrorMessage({ code: "unavailable", message: "offline" }),
    "Sin conexión con Firebase. Revisa tu internet e inténtalo de nuevo.",
  );
  assert.equal(
    reservationErrorMessage({ code: "algo/raro", message: "boom" }),
    "No se pudo cargar: boom",
  );
  assert.equal(reservationErrorMessage(null), "No se pudo cargar: error desconocido");
  assert.equal(reservationErrorMessage(new Error("falló")), "No se pudo cargar: falló");
});
