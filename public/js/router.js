export const ADMIN_TABS = ["resumen", "crear", "inventario", "apartados", "ventas", "catalogos", "sitio"];

export function parseRoute(hash = "") {
  const path = String(hash).replace(/^#\/?/, "").split("?")[0];
  const [a, b] = path.split("/").filter(Boolean);
  if (!a) return { name: "list" };
  if (a === "producto" && b) return { name: "detail", id: decodeURIComponent(b) };
  if (a === "c" && b) return { name: "catalog", id: decodeURIComponent(b) };
  if (a === "admin") {
    const tab = b && ADMIN_TABS.includes(b) ? b : "resumen";
    return { name: "admin", tab };
  }
  return { name: "notfound" };
}
