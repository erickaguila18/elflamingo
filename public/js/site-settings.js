/* Ajustes del sitio (RF-18): lógica pura, sin DOM ni Firebase.
 * Se guardan en Firestore en site/settings y se cachean en localStorage
 * bajo SITE_KEY como un objeto JSON normalizado. */

export const SITE_KEY = "elflamingo.site";

export const DEFAULT_SITE = Object.freeze({
  siteName: "El Flamingo",
  footerText: "Desarrollado por Enkodo v1.0",
  mainColor: "#2f6bff",
  headerColor: "#0b1730",
  footerColor: "#0b1730",
  socials: [],
  showTopViewed: true,
  showViewCounts: false,
});

const MAX_SOCIALS = 8;
const isPlainObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);

/* Acepta "#rgb", "rgb", "#rrggbb" y "rrggbb"; devuelve "#rrggbb" en minúsculas o "". */
export function normalizeHex(value) {
  if (typeof value !== "string") return "";
  let hex = value.trim().toLowerCase();
  if (hex.startsWith("#")) hex = hex.slice(1);
  if (/^[0-9a-f]{3}$/.test(hex)) {
    hex = hex.split("").map((c) => c + c).join("");
  } else if (!/^[0-9a-f]{6}$/.test(hex)) {
    return "";
  }
  return `#${hex}`;
}

/* Luminancia relativa WCAG 2.x de un color #rrggbb. */
function luminance(hex) {
  const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const lin = rgb.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}

const LUMINANCE_LIGHT_TEXT = luminance("#ffffff");
const LUMINANCE_DARK_TEXT = luminance("#10162a");

/* Devuelve "#ffffff" o "#10162a", el que dé mayor contraste WCAG sobre `hex`. */
export function readableTextColor(hex) {
  const normalized = normalizeHex(hex);
  if (!normalized) return "#ffffff";
  const bg = luminance(normalized);
  const contrastWhite = (LUMINANCE_LIGHT_TEXT + 0.05) / (bg + 0.05);
  const contrastDark = (bg + 0.05) / (LUMINANCE_DARK_TEXT + 0.05);
  return contrastWhite >= contrastDark ? "#ffffff" : "#10162a";
}

/* Recorta espacios, antepone https:// si no hay esquema y valida que sea
 * una URL http(s) parseable con host. Devuelve el texto normalizado o "". */
export function normalizeSocialUrl(input) {
  if (typeof input !== "string") return "";
  let url = input.trim();
  if (!url) return "";
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(url)) url = `https://${url}`;
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return "";
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "";
  if (!parsed.hostname) return "";
  return url;
}

/* Redes reconocidas por dominio. Los iconos de marcas usan fi-brands-<red>;
 * cada nombre debe verificarse en flaticon.com/uicons. */
const NETWORKS = [
  // icono fi-brands-facebook: verificar nombre en flaticon.com/uicons
  { network: "facebook", label: "Facebook", icon: "fi-brands-facebook", domains: ["facebook.com", "fb.com", "fb.me"] },
  // icono fi-brands-instagram: verificar nombre en flaticon.com/uicons
  { network: "instagram", label: "Instagram", icon: "fi-brands-instagram", domains: ["instagram.com"] },
  // icono fi-brands-tiktok: verificar nombre en flaticon.com/uicons
  { network: "tiktok", label: "TikTok", icon: "fi-brands-tiktok", domains: ["tiktok.com"] },
  // icono fi-brands-youtube: verificar nombre en flaticon.com/uicons
  { network: "youtube", label: "YouTube", icon: "fi-brands-youtube", domains: ["youtube.com", "youtu.be"] },
  // icono fi-brands-x: verificar nombre en flaticon.com/uicons
  { network: "x", label: "X", icon: "fi-brands-x", domains: ["x.com", "twitter.com"] },
  // icono fi-brands-whatsapp: verificar nombre en flaticon.com/uicons
  { network: "whatsapp", label: "WhatsApp", icon: "fi-brands-whatsapp", domains: ["wa.me", "whatsapp.com"] },
  // icono fi-brands-telegram: verificar nombre en flaticon.com/uicons
  { network: "telegram", label: "Telegram", icon: "fi-brands-telegram", domains: ["t.me"] },
  // icono fi-brands-pinterest: verificar nombre en flaticon.com/uicons
  { network: "pinterest", label: "Pinterest", icon: "fi-brands-pinterest", domains: ["pinterest.com"] },
  // icono fi-brands-linkedin: verificar nombre en flaticon.com/uicons
  { network: "linkedin", label: "LinkedIn", icon: "fi-brands-linkedin", domains: ["linkedin.com"] },
];

const FALLBACK_NETWORK = Object.freeze({ network: "link", label: "", icon: "fi-rr-link" });

const matchesDomain = (host, domain) => host === domain || host.endsWith(`.${domain}`);

/* Detecta la red por el dominio (sin www ni m.). Desconocida → enlace genérico. */
export function detectNetwork(url) {
  const normalized = normalizeSocialUrl(url);
  if (!normalized) return { ...FALLBACK_NETWORK };
  let host;
  try {
    host = new URL(normalized).hostname.toLowerCase();
  } catch {
    return { ...FALLBACK_NETWORK };
  }
  let domain = host.replace(/\.+$/, "");
  while (/^(www|m)\./.test(domain)) domain = domain.replace(/^(www|m)\./, "");

  for (const entry of NETWORKS) {
    if (entry.domains.some((d) => matchesDomain(domain, d))) {
      return { network: entry.network, label: entry.label, icon: entry.icon };
    }
  }
  return { network: "link", label: domain, icon: "fi-rr-link" };
}

const normalizeText = (value, min, max, fallback) => {
  if (typeof value !== "string") return fallback;
  const clean = value.trim();
  return clean.length >= min && clean.length <= max ? clean : fallback;
};

/* Aplica los predeterminados a todo lo inválido.
 * siteName 2–60, footerText 0–120, colores normalizados, socials máx. 8 sin duplicados. */
export function normalizeSite(raw) {
  const r = isPlainObject(raw) ? raw : {};
  const color = (value, fallback) => normalizeHex(value) || fallback;
  const socials = [];
  if (Array.isArray(r.socials)) {
    const seen = new Set();
    for (const entry of r.socials) {
      if (socials.length >= MAX_SOCIALS) break;
      const url = normalizeSocialUrl(entry);
      if (!url || seen.has(url)) continue;
      seen.add(url);
      socials.push(url);
    }
  }
  return {
    siteName: normalizeText(r.siteName, 2, 60, DEFAULT_SITE.siteName),
    footerText: normalizeText(r.footerText, 0, 120, DEFAULT_SITE.footerText),
    mainColor: color(r.mainColor, DEFAULT_SITE.mainColor),
    headerColor: color(r.headerColor, DEFAULT_SITE.headerColor),
    footerColor: color(r.footerColor, DEFAULT_SITE.footerColor),
    socials,
    showTopViewed: typeof r.showTopViewed === "boolean" ? r.showTopViewed : DEFAULT_SITE.showTopViewed,
    showViewCounts: typeof r.showViewCounts === "boolean" ? r.showViewCounts : DEFAULT_SITE.showViewCounts,
  };
}

/* Agrega una red social a la lista admin: valida URL, detecta red y evita
 * duplicados y más de 8. Devuelve {ok, error, socials, network?} sin mutar. */
export function addSocial(socials, input) {
  const list = normalizeSite({ socials }).socials;
  const url = normalizeSocialUrl(input);
  if (!url) return { ok: false, error: "invalid", socials: list };
  if (list.includes(url)) return { ok: false, error: "duplicate", socials: list };
  if (list.length >= MAX_SOCIALS) return { ok: false, error: "max", socials: list };
  return { ok: true, error: "", socials: [...list, url], network: detectNetwork(url) };
}

/* Lee SITE_KEY del storage. Si storage falla, no hay valor o el JSON está roto, DEFAULT_SITE. */
export function loadSiteCache(storage) {
  try {
    const raw = storage.getItem(SITE_KEY);
    if (raw == null) return normalizeSite(DEFAULT_SITE);
    return normalizeSite(JSON.parse(raw));
  } catch {
    return normalizeSite(DEFAULT_SITE);
  }
}

/* Guarda SITE_KEY como JSON. Devuelve true si pudo; false si storage falla. */
export function saveSiteCache(storage, site) {
  try {
    storage.setItem(SITE_KEY, JSON.stringify(site));
    return true;
  } catch {
    return false;
  }
}
