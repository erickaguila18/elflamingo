# ADR 0014: apartados con id determinista y público solo-crear

**Estado**: aceptada

## Contexto
Un visitante sin iniciar sesión debe poder apartar un producto disponible o bajo pedido (RF-29), sin que eso lo reserve de verdad ni bloquee a otros teléfonos, y sin que nadie pueda leer los teléfonos de terceros. En el plan Spark no hay servidor propio: la única barrera real entre el navegador y Firestore son las reglas de seguridad. Dejar que el cliente genere ids al azar permitiría duplicados del mismo teléfono y producto (cada intento crearía un documento nuevo), y permitir cualquier lectura pública expondría datos personales (teléfono y nombre) de quien apartó.

## Decisión
El apartado vive en `reservations/{productId}_{phone}` (id determinista construido por `reservationId` en `reservations.js`) y las reglas solo permiten al público **crear** documentos que pasen `validReservation(id)`:

- El id debe coincidir exactamente con `productId + "_" + phone` del documento, así que un segundo apartado del mismo teléfono y producto intenta escribir sobre un documento existente: como el público no tiene permiso de actualizar, Firestore lo rechaza. No hace falta transacción ni lectura previa para evitar duplicados.
- Solo se aceptan los campos de la spec (`productId`, `productName`, `catalogId` opcional, `phone` de 10 a 15 dígitos, `name` opcional de hasta 60, `status` `"nuevo"`, `consent` `true` y `createdAt` igual a `request.time`), y el producto debe existir con `availability` `"disponible"` o `"pedido"` (comprobado con `get()` en la regla). Todo lo demás (campo extra, teléfono inválido, otro estado, producto vendido/agotado/inexistente) no entra.
- Leer, listar, actualizar y borrar queda solo para el admin (`isAdmin()`), igual que `sales` y `products_private`. Sin lectura pública no se enumeran teléfonos ajenos ni hay forma de saber qué productos apartó un número.

Código (_store.js_, módulo puro `reservations.js`): `createReservation` escribe con `setDoc` y `serverTimestamp`; `updateReservationStatus` solo acepta `nuevo`/`contactado`/`cerrado`; `deleteClosedReservations` borra los cerrados en tandas de 400; `watchNewReservations` escucha los `nuevo` para avisar al admin con el panel abierto. Crear un apartado no toca el producto: sigue disponible.

## Límites aceptados
- **Sin límite por IP**: contar intentos por IP exigiría un servidor (Cloud Functions) que no existe en el plan Spark gratuito. `allowReservation` limita a 5 por hora **por sesión/navegador** (`storage`, clave `elflamingo.reservations`) solo como ayuda para no duplicar envíos; alguien determinado puede crear apartados de teléfonos distintos desde otro navegador, y eso lo contienen el id determinista (una vez por teléfono y producto) y la revisión del admin.
- **Sin notificación push sin servidor**: nadie avisa al admin en el momento en que llega un apartado. El aviso es `watchNewReservations` con el panel abierto, y el resto es consultar `listReservations`/`countNew` al entrar. Una notificación real (correo o push) requeriría Cloud Functions de pago.

## Consecuencias
- Duplicados imposibles por diseño: el mismo teléfono no puede apartar dos veces el mismo producto, y el intento recibe `permission-denied`, que `reservationErrorMessage` traduce a «Si ya apartaste este producto con ese número, te contactaremos pronto.».
- La superficie pública es mínima y auditable: un solo `allow create` condicionado y ninguna lectura. El costo de un ataque de spam es crear documentos pequeños que el admin puede borrar (incluido `deleteClosedReservations` para la limpieza).
- El apartado es una señal blanda (intención de compra), no una reserva: el producto puede venderse o agotarse igual, y el admin lo confirma por teléfono antes de cerrar el trato.
