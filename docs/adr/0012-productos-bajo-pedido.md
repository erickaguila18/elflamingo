# ADR 0012: productos bajo pedido con campo `fulfillment` y estado derivado `pedido`

**Estado**: aceptada

## Contexto
Algunos productos no se ofrecen con precio ni existencias: se cotizan por WhatsApp y solo cuando hay pedido se negocia un precio de venta y se conoce el costo real. El modelo actual (ADR 0007) deriva la disponibilidad pública solo de `stock`/`sold` y exige precio, costo y existencias al crear (RF-04, RF-17), así que un producto bajo pedido no se puede representar sin falsificar un precio, un costo o unas existencias que no existen. Además, al registrar su venta hay que guardar el costo real del pedido, que no es el costo de inversión del producto (que no tiene), y al anularla no hay pieza que devolver al inventario.

## Decisión
- El producto público guarda un campo `fulfillment` con dos valores posibles, `FULFILLMENTS = ["stock", "preorder"]` en `stock.js`: `stock` (el flujo normal, por defecto, incluidos los productos antiguos sin el campo) y `preorder` (bajo pedido). `fulfillmentOf(product)` devuelve `preorder` solo si el campo es exactamente `preorder`.
- `availability` sigue siendo un valor derivado, nunca elegido a mano: `availabilityFor(stock, sold, fulfillment)` devuelve `pedido` si el fulfillment es preorder, con independencia de `stock`/`sold`; en `stock` conserva las reglas de RF-17 (`disponible` / `vendido` / `agotado`). El estado `pedido` es, por tanto, un cuarto valor de la disponibilidad derivada y su etiqueta pública es «Bajo pedido».
- Un producto bajo pedido se crea sin precio (campo eliminado de `products` con `deleteField()`), sin costo (campo eliminado de `products_private`), con `stock` 0 y solo requiere nombre, catálogo y al menos 1 foto. Pasar de normal a preorder elimina precio y costo; pasar de preorder a normal vuelve a exigirlos (y las existencias).
- El tipo de pedido se guarda **también en cada venta** (`sales.fulfillment`, «preorder» en estos casos, «stock» por defecto), no solo en el producto. Registrar la venta de un pedido pide precio de venta y costo real, guarda ese costo en la venta (`unitCost`) y aplica `sellPreorder` (stock sigue 0, `sold` sube en 1); anularla aplica `undoPreorder` (`sold` baja en 1, sin devolver existencias).

## Por qué el fulfillment se guarda también en cada venta
La venta es un documento inmutable y congelado (ADR 0011): una vez creada, sus importes no dependen del estado actual del producto. Si el tipo viviera solo en el producto y este luego pasara de preorder a normal (o al revés), ya no se podría saber cómo revertir cada venta histórica: una venta normal al anularse devuelve 1 a `stock`, mientras que una de pedido no devuelve existencias. Guardar `fulfillment` en la venta hace la anulación (`voidSale`) y el corte de caja (columna «Tipo») independientes del estado actual del producto y correctos aunque el producto cambie de tipo o se borre después; el documento de venta conserva precios, costo y tipo.

## Consecuencias
- El sitio público nunca muestra precio ni costo de un pedido: etiqueta «Bajo pedido», «Precio por cotizar» y mensaje de cotización por WhatsApp sin precio.
- Los productos bajo pedido no entran en los importes del Resumen ni en el conteo de productos sin costo; el resumen los cuenta aparte (`onRequest`) y no aportan existencias.
- Con filtro de precio no aparecen y al ordenar por precio van al final, porque carecen de precio numérico.
- Sin dependencias ni servicios nuevos: solo campos nuevos en documentos existentes y borrado de campos con `deleteField()` (RF-27).
