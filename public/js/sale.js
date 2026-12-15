// Lógica pura de venta: sin Firebase ni DOM. Construye los payloads para store.js.
// stock y sold viven solo en products_private; el producto público solo recibe availability.
import { availabilityFor } from "./stock.js";

// Registrar una venta o cambiar existencias: ambos payloads derivan la disponibilidad.
export function saleWrite(next, ts) {
  const { stock, sold } = next;
  return {
    product: { availability: availabilityFor(stock, sold), updatedAt: ts },
    priv: { stock, sold, soldAt: ts },
  };
}

// Cambio manual de existencias: no toca soldAt.
export function stockWrite(stock, sold, ts) {
  return {
    product: { availability: availabilityFor(stock, sold), updatedAt: ts },
    priv: { stock, sold },
  };
}

/* Compatibilidad con store.js (markSold/markAvailable, RF-12).
 * Se conservan para no romper el contrato actual de store.js; el modelo nuevo
 * usa saleWrite/stockWrite. */
export function soldUpdate(ts) {
  return {
    product: { availability: "vendido", updatedAt: ts },
    priv: { soldAt: ts },
  };
}

export function availableUpdate(ts, del) {
  return {
    product: { availability: "disponible", updatedAt: ts },
    priv: { soldAt: del },
  };
}
