# ADR 0015: contador de vistas por producto en colección separada, solo sumar 1

**Estado**: aceptada

## Contexto
El inicio debe mostrar los productos más vistos (RF-32) y el admin, en el Resumen, los 5 más vistos con sus cifras reales. Hace falta un contador por producto que el público pueda incrementar sin sesión, porque el visitante normal no está autenticado y no hay servidor propio en el plan Spark (sin Cloud Functions). Contar las vistas exige además no romper nada si Firestore rechaza una escritura: un detalle abierto no debe fallar porque no se pudo registrar la visita.

## Decisión
El contador vive en una colección separada `product_stats/{productId}` con un único campo `views`, no en el documento público `products/{id}`:

- **Colección separada**: así el contador no se mezcla con los datos del producto (nombre, precio, fotos, disponibilidad) y las reglas pueden restringir ese documento a un solo campo sin afectar a la escritura del catálogo, que sigue siendo solo admin. Una vista nunca toca el producto.
- **Solo sumar 1**: la regla pública permite crear el documento únicamente con `views == 1` (y solo si el producto existe en `products/{id}`) y actualizarlo únicamente cuando el nuevo `views` es exactamente `resource.data.views + 1`, sin campos extra; no puede restar, fijar otro valor ni borrar. El admin puede todo (`isAdmin()`). La lectura es pública porque el inicio y el Resumen necesitan las cifras. Esto acota el daño de un cliente manipulado: como mucho puede inflar un contador de uno en uno (igual que puede recargar la página), pero no puede poner 9999, vaciarlo ni romper el documento.
- **Cliente**: `store.registerView` escribe con `setDoc` + `increment(1)` y merge; `listTopStats` consulta `orderBy("views", "desc")` con límite; `getProductLite` lee solo el documento público para resolver nombre/disponibilidad sin bajar fotos. La lógica pura (qué cuenta como vista y qué productos entran en «Más vistos») vive en `popularity.js`: una vista a los 2 segundos (`VIEW_DELAY_MS`), una sola vez por sesión del navegador y producto (`elflamingo.viewed` en `sessionStorage`), nunca con sesión de admin, y `pickTop` solo con `disponible` o `pedido`, mínimo 3 vistas, hasta 3 (5 en el Resumen del admin), desempate por nombre.

## Límites aceptados
- **Sin servidor no hay conteo por IP ni anti-manipulación fuerte**: sin Cloud Functions no hay forma de rate-limitar por IP ni de verificar que una visita es real; las reglas solo pueden garantizar «de uno en uno y sin campos extra». El límite por sesión del navegador es solo una ayuda contra recargas accidentales. Esto se acepta porque «Más vistos» es una señal blanda de interés (como los apartados de RF-29), no una métrica para cobrar ni para decidir dinero.
- **Sin Google Analytics**: GA daría más detalle (fuentes, sesiones, embudos), pero introduce un tercero con cookies y cuenta de Analytics, exige consentimiento/aviso en muchos casos, no alimenta directamente un contador propio consultable desde Firestore/Spark para ordenar la portada, y la pregunta aquí es mínima («¿qué producto se ve más en este catálogo?»). Un contador propio de un campo es suficiente, gratis, privado y no necesita permisos ni scripts externos. Si algún día se necesita analítica de marketing, GA puede convivir; no sustituye al contador de la portada.

## Consecuencias
- La superficie pública queda acotada a un documento de un campo y a operaciones que solo suben el contador de uno en uno; cualquier otro valor, campo extra o borrado lo rechazan las reglas y la app debe seguir funcionando sin la vista registrada.
- El Resumen del admin muestra cifras reales del contador, que pueden diferir del tráfico total (solo cuentan detalles abiertos 2 segundos, una vez por sesión y sin admin).
- Un producto vendido o agotado puede seguir acumulando visitas en teoría, pero `pickTop` lo excluye de «Más vistos»: la sección solo recomienda lo que se puede comprar o pedir.
