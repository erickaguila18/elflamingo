/* Alertas modales estilo Bootstrap (RF-24), sin Bootstrap.
 * Un solo <dialog> reutilizable creado desde una plantilla; las alertas
 * seguidas se encolan. Todo texto del usuario va con textContent. */
import { normalizeAlert } from "./alert-model.js";

const ALERT_TEMPLATE = `<dialog id="alertDialog" class="alert-dialog" role="alertdialog" aria-labelledby="alertTitle" aria-describedby="alertBody">
  <div class="alert-box">
    <div class="alert-header">
      <span class="alert-icon" aria-hidden="true"><i class="fi fi-rr-info" aria-hidden="true"></i></span>
      <h2 class="alert-title" id="alertTitle"></h2>
      <button type="button" class="btn ghost alert-close" aria-label="Cerrar">×</button>
    </div>
    <div class="alert-body" id="alertBody">
      <p class="alert-message"></p>
      <ul class="alert-items"></ul>
    </div>
    <div class="alert-footer">
      <button type="button" class="btn ghost alert-cancel">Cancelar</button>
      <button type="button" class="btn alert-confirm">Aceptar</button>
    </div>
  </div>
</dialog>`;

let dialogEl = null;
let refs = null;
const queue = [];
let active = null;

function ensureDialog() {
  if (dialogEl) return dialogEl;
  const wrap = document.createElement("div");
  wrap.innerHTML = ALERT_TEMPLATE;
  dialogEl = wrap.querySelector("dialog");
  refs = {
    icon: dialogEl.querySelector(".alert-icon i"),
    title: dialogEl.querySelector(".alert-title"),
    message: dialogEl.querySelector(".alert-message"),
    items: dialogEl.querySelector(".alert-items"),
    close: dialogEl.querySelector(".alert-close"),
    cancel: dialogEl.querySelector(".alert-cancel"),
    confirm: dialogEl.querySelector(".alert-confirm"),
  };
  refs.close.addEventListener("click", () => settle("dismiss"));
  refs.cancel.addEventListener("click", () => settle("cancel"));
  refs.confirm.addEventListener("click", () => settle("confirm"));
  dialogEl.addEventListener("click", (e) => {
    if (e.target === dialogEl) settle("dismiss");
  });
  dialogEl.addEventListener("cancel", () => {
    // Esc: el diálogo se cierra solo; el "close" resuelve como dismiss.
    if (active) active.result = "dismiss";
  });
  dialogEl.addEventListener("close", () => {
    const job = active;
    if (!job) return;
    active = null;
    job.resolve(job.result ?? "dismiss");
    const opener = job.opener;
    if (opener && typeof opener.focus === "function" && opener.isConnected) {
      opener.focus({ preventScroll: true });
    }
    pump();
  });
  document.body.appendChild(dialogEl);
  return dialogEl;
}

function settle(result) {
  if (!active) return;
  active.result = result;
  if (dialogEl && dialogEl.open) dialogEl.close();
}

function render(a) {
  dialogEl.className = `alert-dialog alert-${a.type}`;
  dialogEl.dataset.type = a.type;
  refs.icon.className = `fi ${a.icon}`;
  refs.title.textContent = a.title;
  refs.message.textContent = a.message;
  refs.message.hidden = !a.message;
  refs.items.replaceChildren(...a.items.map((text) => {
    const li = document.createElement("li");
    li.textContent = text;
    return li;
  }));
  refs.items.hidden = a.items.length === 0;
  refs.cancel.textContent = a.cancelText ?? "Cancelar";
  refs.cancel.hidden = !a.cancelText;
  refs.confirm.textContent = a.confirmText;
  refs.confirm.classList.toggle("danger", a.type === "danger" && Boolean(a.cancelText));
}

/* Respaldo para navegadores sin showModal (RF-24). */
function fallback(job) {
  const a = job.alert;
  const text = [a.title, a.message, ...a.items].filter(Boolean).join("\n");
  let result = "confirm";
  if (typeof window !== "undefined" && typeof window.confirm === "function" && a.cancelText) {
    result = window.confirm(text) ? "confirm" : "cancel";
  } else if (typeof window !== "undefined" && typeof window.alert === "function") {
    window.alert(text);
    result = "confirm";
  }
  job.resolve(result);
  const opener = job.opener;
  if (opener && typeof opener.focus === "function" && opener.isConnected) {
    opener.focus({ preventScroll: true });
  }
}

function pump() {
  if (active || !queue.length) return;
  const job = queue.shift();
  active = job;
  const dialog = ensureDialog();
  render(job.alert);
  if (typeof dialog.showModal !== "function") {
    active = null;
    fallback(job);
    pump();
    return;
  }
  try {
    dialog.showModal();
  } catch {
    active = null;
    fallback(job);
    pump();
    return;
  }
  const focusDangerCancel = job.alert.type === "danger" && Boolean(job.alert.cancelText);
  (focusDangerCancel ? refs.cancel : refs.confirm).focus();
}

export function showAlert(opts) {
  const alert = normalizeAlert(opts);
  const opener = opts && typeof opts === "object" && opts.opener
    ? opts.opener
    : (typeof document !== "undefined" ? document.activeElement : null);
  return new Promise((resolve) => {
    queue.push({ alert, resolve, opener: opener ?? null, result: null });
    pump();
  });
}

export function confirmAction(opts = {}) {
  const o = opts && typeof opts === "object" ? opts : {};
  return showAlert({
    ...o,
    confirmText: o.confirmText ?? "Confirmar",
    cancelText: o.cancelText ?? "Cancelar",
  }).then((result) => result === "confirm");
}
