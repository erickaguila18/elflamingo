/* Iconos Uicons (RF-15): módulo puro, sin DOM ni Firebase.
 * El nombre se valida con normalizeIcon (catalogs.js); cualquier valor
 * inválido cae en fi-rr-box. extraClass es opcional y solo acepta clases
 * simples para no inyectar atributos. */
import { normalizeIcon } from "./catalogs.js";

const EXTRA_CLASS_RE = /^[A-Za-z0-9_-]+(?:\s+[A-Za-z0-9_-]+)*$/;

export function iconHTML(name, extraClass = "") {
  const icon = normalizeIcon(name);
  const extra = typeof extraClass === "string" ? extraClass.trim() : "";
  const classes = extra && EXTRA_CLASS_RE.test(extra) ? `fi ${icon} ${extra}` : `fi ${icon}`;
  return `<i class="${classes}" aria-hidden="true"></i>`;
}
