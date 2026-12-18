# ADR 0011: cada venta es un documento en `sales`; los contadores del producto se conservan

**Estado**: aceptada

## Contexto
Hasta hoy el hecho de una venta solo deja rastro en los contadores: `products_private/{id}` guarda `stock`, `sold` y `soldAt` (la fecha de la última venta, ADR 0009). Eso basta para la disponibilidad derivada (RF-17), pero no para un corte de caja: no se sabe a qué precio se cobró cada pieza (el precio de lista puede negociarse), cuánto costó en su momento, ni qué ganancia dejó. Además, «Revertir venta» (`undoOne`) deshace la *última* venta sin identificarla: si el precio de costo cambió entremedio, el resumen miente.

## Decisión
Cada «Registrar venta» crea un documento nuevo en la colección `sales/{id}` (solo admin, ver RF-25), en la misma transacción que descuenta la existencia:

- El documento congela el hecho: `productId`, `productName`, `catalogId` (con `catalogOf`), `listPrice`, `salePrice` (precio real; por defecto el de lista), `unitCost` (costo privado del momento, o `null`), `profit` (`salePrice − unitCost`, o `null`), `note` (máx. 140), `soldAt` (`serverTimestamp`) y `voided: false`. Cambiar después el precio o el costo del producto no reescribe la venta.
- Los contadores del producto se conservan tal cual: `stock`/`sold` siguen viviendo solo en `products_private/{id}` y la `availability` pública se sigue derivando de ellos (RF-17, ADR 0007). El resumen del panel (RF-10) no cambia.
- Anular una venta es marcar su documento (`voided: true`, `voidedAt`) y, en la misma transacción, devolver 1 a `stock`, restar 1 a `sold` y recalcular la disponibilidad. No se puede anular dos veces. Esto sustituye a `undoOne`: revertir ya no es «la última venta del producto», sino una venta concreta e identificable.
- La colección `sales` es privada por completo (`allow read, write: if isAdmin()`): precio real, costo y ganancia por venta nunca son legibles por el público (constitución 3, RF-06).

## Consecuencias
- El corte de caja (pestaña Ventas, RF-26) se calcula sumando documentos de `sales` del rango elegido, sin depender del precio ni del costo actuales de los productos; las ventas anuladas se excluyen de los totales pero quedan en el historial y en el CSV marcadas «Sí».
- Coste cero: una escritura extra por venta dentro de la cuota Spark; sin Storage ni servicios nuevos.
- `products_private.soldAt` sigue guardando la fecha de la última venta (ADR 0009): útil como atajo, pero la fuente de verdad del historial es `sales`.
- Borrar un producto no borra sus ventas: el documento de venta conserva `productName`, precios y costo, así que el corte sigue siendo correcto aunque el producto ya no exista.
