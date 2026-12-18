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
      <div class="alert-fields"></div>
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
    fields: dialogEl.querySelector(".alert-fields"),
    close: dialogEl.querySelector(".alert-close"),
    cancel: dialogEl.querySelector(".alert-cancel"),
    confirm: dialogEl.querySelector(".alert-confirm"),
    fieldInputs: [],
  };
  refs.close.addEventListener("click", () => settle("dismiss"));
  refs.cancel.addEventListener("click", () => settle("cancel"));
  refs.confirm.addEventListener("click", () => settle("confirm"));
  dialogEl.addEventListener("click", (e) => {
    if (e.target === dialogEl) settle("dismiss");
  });
  // RF-26: Enter dentro de un campo de la alerta confirma.
  dialogEl.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && refs.fieldInputs.some((x) => x.input === e.target)) {
      e.preventDefault();
      settle("confirm");
    }
  });
  dialogEl.addEventListener("cancel", () => {
    // Esc: el diálogo se cierra solo; el "close" resuelve como dismiss.
    if (active) active.result = "dismiss";
  });
  dialogEl.addEventListener("close", () => {
    const job = active;
    if (!job) return;
    active = null;
    const result = job.result ?? "dismiss";
    // Con campos, showAlert devuelve además los valores introducidos (RF-26).
    job.resolve(job.alert.fields.length ? { result, values: job.values ?? collectValues() } : result);
    const opener = job.opener;
    if (opener && typeof opener.focus === "function" && opener.isConnected) {
      opener.focus({ preventScroll: true });
    }
    pump();
  });
  document.body.appendChild(dialogEl);
  return dialogEl;
}

function collectValues() {
  return Object.fromEntries((refs?.fieldInputs ?? []).map(({ id, input }) => [id, input.value]));
}

function settle(result) {
  if (!active) return;
  active.result = result;
  active.values = collectValues();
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
  // RF-26: campos del formulario; etiquetas con textContent y valores con .value.
  refs.fieldInputs = [];
  refs.fields.replaceChildren(...a.fields.map((field) => {
    const wrap = document.createElement("div");
    wrap.className = "alert-field";
    const label = document.createElement("label");
    label.textContent = field.label;
    const input = document.createElement("input");
    input.type = "text";
    input.dataset.field = field.id;
    input.setAttribute("aria-label", field.label);
    input.value = field.value;
    if (field.inputmode) input.setAttribute("inputmode", field.inputmode);
    if (field.autocomplete) input.setAttribute("autocomplete", field.autocomplete);
    if (field.maxlength !== null) input.maxLength = field.maxlength;
    input.required = field.required;
    label.appendChild(input);
    wrap.appendChild(label);
    refs.fieldInputs.push({ id: field.id, input });
    return wrap;
  }));
  refs.fields.hidden = a.fields.length === 0;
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
  // Sin showModal no hay campos editables: se devuelven los valores iniciales.
  job.resolve(a.fields.length ? { result, values: Object.fromEntries(a.fields.map((f) => [f.id, f.value])) } : result);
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
  // RF-26: con campos, el foco va al primer campo; si no, al botón principal.
  if (refs.fieldInputs.length) {
    refs.fieldInputs[0].input.focus();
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
    queue.push({ alert, resolve, opener: opener ?? null, result: null, values: null });
    pump();
  });
}

/* RF-26: pide valores con una alerta con campos; devuelve el objeto de
 * valores al confirmar o null si se cancela/cierra. */
export function promptFields(opts = {}) {
  const o = opts && typeof opts === "object" ? opts : {};
  return showAlert({
    ...o,
    confirmText: o.confirmText ?? "Confirmar",
    cancelText: o.cancelText ?? "Cancelar",
  }).then((res) => {
    if (typeof res === "string") return res === "confirm" ? {} : null;
    return res && res.result === "confirm" ? res.values ?? {} : null;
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
