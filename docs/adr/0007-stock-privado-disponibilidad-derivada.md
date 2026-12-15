# ADR 0007: existencias y ventas privadas, disponibilidad pública derivada

**Estado**: aceptada · **Fecha**: 2026-12-15 · **Contexto**: RF-10, RF-12, RF-17

## Contexto
Las reglas de Firestore son por documento, no por campo: si `stock` y `sold` vivieran en
`products/{id}`, cualquier visitante podría leer cuántas piezas quedan y cuántas se han
vendido. Ese dato es información de negocio del dueño y, combinado con el historial,
permite inferir rotación, márgenes y decisiones de compra. Tampoco conviene que el
visitante escriba `availability` a mano: el estado debe reflejar las piezas reales.

## Decisión
1. `stock` (entero ≥ 0) y `sold` (piezas vendidas) viven **solo** en
   `products_private/{id}`, junto con `cost` y `soldAt`. Esa colección es legible y
   escribible solo por el UID admin.
2. `products/{id}` conserva únicamente `availability`, que es un valor **derivado**:
   `stock > 0` → `disponible`; `stock = 0` y `sold > 0` → `vendido`;
   `stock = 0` y `sold = 0` → `agotado` (lógica pura en `stock.js`).
3. Toda venta o reversión ocurre en una **transacción** (`sellOne` / `undoOne`) que lee
   ambos documentos, calcula el siguiente estado con `resolveStock` + `sellOne`/`undoSale`
   y escribe `products` y `products_private` con `saleWrite`. Si la operación no es
   posible (sin existencias o sin ventas), devuelve `false` y no escribe nada.
4. Al guardar un producto, `saveProduct` escribe `{cost, stock}` en `products_private`
   sin tocar `sold` ni `soldAt` (salvo inicializar `sold` en 0 al crear) y publica
   `availability = availabilityFor(stock, sold real)`.
5. Productos antiguos sin `stock`/`sold` se interpretan con `legacyStock`: la
   disponibilidad previa equivale a `{1,0}` (disponible), `{0,0}` (agotado) o `{0,1}`
   (vendido).

## Consecuencias
- El público nunca ve piezas ni ventas; solo el estado necesario para la etiqueta y el
  botón de WhatsApp.
- El panel admin lee todas las piezas con `listPrivate()` (`{id: {cost, stock, sold}}`)
  y calcula el resumen por unidades con `summarize(list, priv)`.
- Registrar o revertir una venta requiere dos lecturas y dos escrituras atómicas; es más
  costoso que un `update` ciego, pero evita condiciones de carrera y estados imposibles.
- Cambiar existencias desde el formulario no altera el contador de ventas ni la fecha de
  venta.
