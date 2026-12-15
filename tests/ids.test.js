import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PUBLIC = path.join(ROOT, "public");

function jsFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...jsFiles(full));
    else if (entry.isFile() && entry.name.endsWith(".js")) out.push(full);
  }
  return out;
}

function definedIds(source) {
  const ids = new Set();
  const re = /\bid\s*=\s*["']([^"']+)["']/g;
  let m;
  while ((m = re.exec(source))) {
    const value = m[1];
    if (value.includes("${")) continue; // id dinámico
    ids.add(value);
  }
  return ids;
}

function usedIds(source) {
  const ids = new Set();
  const re = /getElementById\(\s*(?:"([^"]*)"|'([^']*)'|`([^`]*)`)\s*\)/g;
  let m;
  while ((m = re.exec(source))) {
    const value = m[1] ?? m[2] ?? m[3] ?? "";
    if (!value || value.includes("${")) continue; // id dinámico
    ids.add(value);
  }
  return ids;
}

test("todos los ids usados con getElementById están definidos en el HTML o en plantillas JS", () => {
  const html = fs.readFileSync(path.join(PUBLIC, "index.html"), "utf8");
  const files = jsFiles(path.join(PUBLIC, "js"));
  const sources = [html, ...files.map((f) => fs.readFileSync(f, "utf8"))];

  const defined = new Set();
  for (const source of sources) for (const id of definedIds(source)) defined.add(id);

  const used = new Set();
  for (const file of files) {
    for (const id of usedIds(fs.readFileSync(file, "utf8"))) used.add(id);
  }

  const missing = [...used].filter((id) => !defined.has(id)).sort();
  assert.deepEqual(missing, [], `ids sin definir: ${missing.join(", ")}`);
});
