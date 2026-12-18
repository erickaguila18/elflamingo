# ADR 0013: totales de ventas guardados por producto en `products_private`

**Estado**: aceptada

## Contexto
Desde RF-25/ADR 0011 cada venta es un documento en `sales` con su precio real y su costo congelados, y el corte de caja suma esos documentos. Pero el Resumen (RF-10) seguía calculando la ganancia realizada como `(precio − costo actual) × sold`: valora las ventas al precio de lista y al costo de hoy, no a lo realmente cobrado, así que no cuadra con el corte de caja cuando hubo descuentos o cambió el costo. La alternativa natural —al abrir el panel, leer *todas* las ventas de `sales` y agregarlas por producto— haría que cada apertura del panel leyera la colección entera: en el plan Spark eso gasta lecturas sin parar (crece con el historial, no con el catálogo) y retrasa el Resumen. Tampoco sirve derivar los importes de `sold`: ese contador no dice a qué precio se vendió cada pieza ni si tenía costo conocido.

## Decisión
Guardar, junto a `stock`/`sold` en `products_private/{id}`, cuatro totales por producto de sus ventas registradas no anuladas (ver RF-28): `saleCount`, `saleRevenue`, `saleRevenueCosted` y `saleCost`. Son datos privados (solo admin, como el costo) y viven en el mismo documento que ya se lee con `listPrivate()`, así que el Resumen no necesita ninguna lectura extra:

- `sellOne` suma los incrementos de la venta (`saleDelta` de `sales.js`) y `voidSale` los resta, en la misma transacción que mueve `stock`/`sold` y crea/anula el documento en `sales`; los totales nunca bajan de 0. Las ventas sin costo conocido solo suman a `saleCount` y `saleRevenue`.
- El Resumen (`stats.js`) combina totales reales y existencias: lo vendido con registro vale `saleRevenueCosted − saleCost`; lo vendido antes del registro (unidades antiguas = `max(0, sold − saleCount)`) se valora al precio de lista y al costo actual, como hasta hoy. Un producto sin los totales (antiguo) se comporta exactamente como antes: todas sus unidades son antiguas.
- Como los totales son un caché derivado de `sales`, existe `recalculateSaleCounters()` en `store.js` para reconstruirlos desde los registros (lectura completa de `sales` + `writeBatch` en tandas de 400, dejando en 0 a quien ya no tenga ventas válidas), expuesto en la pestaña Ventas («Recalcular totales de ventas») por si algo no cuadra. La fuente de verdad sigue siendo `sales`; los totales solo evitan releerlo todo en cada apertura.

## Consecuencias
- El Resumen cuadra con el corte de caja para las ventas con costo (`realizedFromSales` = ganancia de `summarizeSales` sobre las mismas ventas), sin lecturas extra al abrir el panel: una sola lectura de `products_private`, como hoy.
- Cada venta/anulación hace una escritura merge más dentro de la transacción que ya existía: coste cero en Spark y sin riesgo de totales desincronizados con `stock`/`sold` (o se escribe todo o nada).
- Los totales pueden desincronizarse solo si se editan documentos a mano en la consola o quedan ventas antiguas sin totales; en ambos casos «Recalcular totales de ventas» los deja iguales a lo que dicen los registros. Las ventas anteriores al registro de ventas nunca tendrán totales: se siguen estimando al precio de lista (y la vista lo indica cuando hay unidades antiguas).
