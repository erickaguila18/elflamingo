import test from "node:test";
import assert from "node:assert/strict";
import { scaleDimensions, dataUrlBytes, compressionAttempts, compressImage } from "../public/js/images.js";

test("scaleDimensions conserva proporción y no agranda", () => {
  assert.deepEqual(scaleDimensions(1800, 900, 900), { width: 900, height: 450 });
  assert.deepEqual(scaleDimensions(300, 200, 900), { width: 300, height: 200 });
});
test("dataUrlBytes estima el tamaño", () => assert.equal(dataUrlBytes("data:image/jpeg;base64,AAAA"), 3));

test("RF-22: compressionAttempts prueba 900 px con 0.72, 0.55, 0.4 y luego reduce a 720 px", () => {
  assert.deepEqual(compressionAttempts(), [
    { maxSide: 900, quality: 0.72 },
    { maxSide: 900, quality: 0.55 },
    { maxSide: 900, quality: 0.4 },
    { maxSide: 720, quality: 0.72 },
    { maxSide: 720, quality: 0.55 },
    { maxSide: 720, quality: 0.4 },
  ]);
});

test("RF-22: compressImage rechaza un original de más de 20 MB", async () => {
  await assert.rejects(compressImage({ size: 20_000_001 }), /20 MB/);
});

test("RF-22: compressImage lanza un error reconocible si createImageBitmap falla", async () => {
  const prev = globalThis.createImageBitmap;
  globalThis.createImageBitmap = async () => { throw new Error("no se pudo decodificar"); };
  try {
    await assert.rejects(compressImage({ size: 1000 }), /Formato de imagen no compatible/);
  } finally {
    if (prev === undefined) delete globalThis.createImageBitmap;
    else globalThis.createImageBitmap = prev;
  }
});
