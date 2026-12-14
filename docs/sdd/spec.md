# Especificación: catálogo El Flamingo
**Usuarios**: visitante (cualquiera con el link, solo lectura) · admin (1 cuenta Firebase Auth).

## Requisitos
- **RF-01 Catálogo**: el visitante ve una galería con foto, nombre, precio y etiqueta «Agotado» si aplica.
- **RF-02 Búsqueda**: filtra por nombre en el cliente, sin recargar.
- **RF-03 Detalle**: al hacer clic en un item ve nombre, descripción, precio, disponibilidad y todas sus fotos (1 a 4) con selector de miniaturas.
- **RF-04 Alta/edición/borrado**: el admin gestiona productos con: nombre, descripción, precio al público, precio de inversión, 1 a 4 fotos, disponibilidad (`disponible` | `agotado`).
- **RF-05 Margen**: el panel muestra el margen % = (precio − inversión) / precio.
- **RF-06 Privacidad**: el precio de inversión solo lo lee el admin.
- **RF-07 Enlace directo**: `#/producto/:id` es compartible.
- **RF-08 Botón de WhatsApp en el detalle del producto; abre el chat con un mensaje prellenado con el nombre, el precio y el enlace del producto.**
  - Sin número configurado, el botón no se muestra.
  - Con número válido, el enlace es `https://wa.me/<dígitos>?text=<mensaje codificado>` y se abre en pestaña nueva con `rel="noopener"`.
  - Si el producto está agotado, el mensaje y el texto del botón cambian ("Preguntar cuándo habrá").
  - El mensaje nunca incluye el precio de inversión.
  - El mensaje usa la palabra «producto» (nunca «juguete») para servir a cualquier catálogo.
- **RF-09 Configuración**: el visitante puede elegir tema Sistema, Claro u Oscuro desde un botón de configuración.
- **RF-10 Resumen del panel admin**: el admin ve el total de productos (con disponibles, agotados y vendidos), la inversión total, el valor de venta total y la ganancia estimada con su margen %. Cada producto cuenta como 1 unidad (no hay campo de cantidad). El resumen solo se ve con sesión de admin; la inversión proviene de `products_private`, que solo el admin puede leer. Solo los productos con precio numérico válido y costo numérico válido entran en los cálculos de dinero; los productos sin costo registrado (o con costo inválido) no entran y se informa cuántos hay. ganancia = valor de venta − inversión; margen % = ganancia / valor de venta * 100 redondeado a 1 decimal (no se muestra si el valor de venta es 0); importes redondeados a 2 decimales. La lógica vive en el módulo puro `stats.js` (`summarize`) y los costos se leen con `listCosts()` de `store.js`. Además de la ganancia estimada total, el resumen separa la ganancia realizada (`realizedProfit`, profit de los productos `vendido`) de la ganancia por realizar (`pendingProfit`, profit de los productos `disponible` y `agotado`); `sold` cuenta los productos vendidos; `byAvailability` tiene las cubetas `disponible`, `agotado` y `vendido`, y cualquier estado distinto de `disponible` y `vendido` va a `agotado`. `investment`, `salesValue`, `profit` y `marginPct` siguen incluyendo todos los productos con precio y costo válidos.
  - Presentación (T24): el admin ve el resumen arriba del panel, bajo el título «Panel» y antes del formulario, en cuatro tarjetas «Productos» (total con «N disponibles · N agotados · N vendidos»), «Inversión total», «Valor de venta» y «Ganancia estimada» (ganancia estimada total; debajo «Realizada: X · Por realizar: Y» con `realizedProfit`/`pendingProfit` formateados con `formatPrice`; «Margen: X%» solo si `marginPct` no es null); importes con `formatPrice`; si `withoutCost > 0` se informa «N producto(s) sin costo registrado, no incluidos en los importes»; nota «Se cuenta 1 unidad por producto»; la ganancia se pinta en `--ok` si es positiva y `--bad` si es negativa; HTML por `summaryHTML` en `views.js`; todo texto dinámico por `escapeHtml`.
- **RF-11 Contacto de WhatsApp configurable**: El admin configura el número de WhatsApp en el panel; se guarda en Firestore (colección `site`, documento `contact`, campo `whatsapp`) y de ahí lo lee el catálogo público; si no hay número guardado se usa el de `config.js`.
  - Un número inválido se rechaza con mensaje claro.
  - El visitante sin sesión puede leer el número pero no escribirlo.
  - Tras guardar, el botón del detalle usa el número nuevo.
- **RF-12 Estado vendido**: el admin puede marcar un producto como vendido sin eliminarlo ni editarlo, y puede revertirlo. Disponibilidad: `disponible` | `agotado` | `vendido`.

  - Dado un producto disponible o agotado, cuando el admin pulsa «Marcar vendido» y confirma, entonces su disponibilidad pasa a «vendido» sin modificar nombre, descripción, precios ni fotos, y el producto no se borra.
  - Dado un producto vendido, el catálogo lo muestra con la etiqueta «Vendido» y el detalle indica «Este producto ya fue vendido», sin botón de WhatsApp.
  - Dado un producto vendido, el admin puede pulsar «Revertir» y vuelve a «disponible».
  - La fecha de venta se guarda solo en `products_private`, nunca en `products`.
- **RF-13 Múltiples catálogos**: cada producto pertenece a un catálogo (campo `catalogId`); cada catálogo tiene su página `#/c/<id>`; la portada `#/` muestra todos; los productos sin `catalogId` se consideran del catálogo «juguetes»; el admin puede crear catálogos nuevos y al crear un producto elige «Crear en <catálogo>».
  - Los catálogos de fábrica (`juguetes`, `perfumes`, `herramientas`) existen siempre; los catálogos remotos con el mismo `id` los sobrescriben (nombre, icono y orden) y los nuevos se agregan.
  - Los catálogos se ordenan por `order` y luego por `name`; se ignoran entradas inválidas.
  - El `id` de un catálogo nuevo se genera con `slugify` + `uniqueSlug` (máximo 40 caracteres).
  - El icono guardado se valida con `normalizeIcon`; si no es válido se usa el predeterminado `fi-rr-box`.
  - La lógica pura vive en `catalogs.js`; la colección de Firestore es `catalogs/{id}` (lectura pública, escritura solo admin).
- **RF-14 Filtros**: la portada y las páginas de catálogo muestran una barra de búsqueda con filtro por tipo de producto y un panel de filtros avanzados.
  - La búsqueda por texto ignora mayúsculas y acentos, y busca coincidencias en el nombre y en la descripción.
  - El filtro de tipo ofrece «Todos» o un catálogo; en una página de catálogo aparece ese catálogo seleccionado y cambiarlo navega a `#/c/<id>` o a `#/` para «Todos».
  - El precio acepta mínimo, máximo o ambos; un campo vacío significa sin límite y los extremos son inclusivos.
  - El orden puede ser por más recientes (`recent`), precio ascendente (`price-asc`), precio descendente (`price-desc`) o nombre (`name`), con la colación «es».
  - La casilla «Ocultar vendidos» excluye los productos con disponibilidad `vendido`.
  - El botón «Filtros» muestra cuántos filtros hay activos (catálogo, precio mínimo, precio máximo, orden distinto de «recent» y «Ocultar vendidos»); el texto de búsqueda no cuenta.
  - Si no hay resultados, se muestra un mensaje y el botón «Limpiar filtros».
  - Filtrar es en el cliente: no se vuelve a leer Firestore y el estado de los filtros se conserva en memoria al navegar.
- **RF-15 Identidad visual e iconos**: todo el sitio usa iconos Uicons (regular rounded) con `aria-hidden` y siempre acompañados de texto o `aria-label`; si el CDN de iconos falla, la app sigue siendo usable; el pie de página incluye la atribución a Uicons; los temas claro y oscuro se mantienen intactos.
  - Los iconos se pintan con `iconHTML(name)` de `icons.js`; el nombre se valida con `normalizeIcon` y un nombre inválido cae en `fi-rr-box`.
  - La hoja de iconos se carga con versión fijada `4.0.0` desde el CDN; la de marcas se usa solo para `fi-brands-*` (por ejemplo, WhatsApp).
  - Si la hoja de iconos no carga, el texto de cada control sigue visible y utilizable (el icono simplemente no se dibuja).
  - El CDN no introduce dependencias de build ni de npm; la atribución visible está en el pie de página.

## Criterios de aceptación
- Dado un visitante sin sesión, cuando consulta `products_private`, entonces Firestore rechaza la lectura (RF-06).
- Dado el formulario con 0 o 5 fotos, cuando guarda, entonces ve un error y no se escribe nada (RF-04).
- Dado precio ≤ 0 o nombre < 2 caracteres, entonces se bloquea el guardado con mensaje claro.
- Dado un nombre con `<script>`, entonces se muestra como texto (sin ejecutarse).
- Dado un producto agotado, entonces la galería lo marca y el detalle dice «Agotado».
- Dado un id inexistente en la URL, entonces se muestra «Este producto ya no existe».
- Dado el panel admin, cuando se abre, entonces el formulario se limpia sin errores en la consola.
- Dada la preferencia "Sistema", cuando el dispositivo cambia entre claro y oscuro, entonces la app lo sigue sin recargar (RF-09).
- Dada la preferencia "Oscuro" o "Claro", cuando se recarga la página, entonces se conserva sin parpadeo de color (RF-09).
- Dado que localStorage no está disponible, entonces la app funciona con el tema "Sistema" y sin errores (RF-09).
- Dada cualquier ruta, el enlace Admin y el botón de configuración permanecen alineados a la derecha del encabezado, con o sin buscador.
- Dado el producto A (precio 100, costo 60, disponible) y el producto B (precio 200, costo 150, agotado), entonces el resumen muestra 2 productos, inversión 210, valor de venta 300, ganancia 90 y margen 30% (RF-10).
- Dados el producto A (precio 100, costo 60, disponible) y el B (precio 200, costo 150, vendido), el resumen muestra 2 productos (1 disponible, 0 agotados, 1 vendido), ganancia realizada 50, ganancia por realizar 40 y ganancia estimada total 90 (RF-10 + RF-12).
- Dado un producto sin costo registrado (o con costo inválido, p. ej. NaN o texto), entonces no entra en los cálculos de dinero y se informa cuántos hay así (RF-10).
- Dado un catálogo vacío, entonces todos los totales son 0 y el margen no se muestra (RF-10).
- Dado el panel admin, cuando se abre, entonces bajo el título «Panel» y antes del formulario aparecen las tarjetas «Productos», «Inversión total», «Valor de venta» y «Ganancia estimada» con los totales de `summarize(list, costs)`, con productos y costos cargados en paralelo con `Promise.all([products(), store.listCosts()])`, y se recalcula al volver a ejecutar `showAdmin` tras guardar o borrar (RF-10).
- Dado un producto vendido, entonces la galería lo marca con «Vendido», el detalle dice «Este producto ya fue vendido» y no muestra botón de WhatsApp (RF-12).
- Dado un enlace `#/c/<id>` con un catálogo inexistente, entonces se muestra «Catálogo no encontrado» (RF-13).
- Dados los catálogos de fábrica, cuando el admin crea uno nuevo, entonces `juguetes`, `perfumes` y `herramientas` siguen existiendo (RF-13).
- Dado un catálogo con un icono inválido, cuando se guarda, entonces se usa el icono predeterminado `fi-rr-box` (RF-13).
- Dado un producto sin `catalogId`, entonces pertenece al catálogo «juguetes» y la portada `#/` sigue mostrando todos los productos (RF-13).
- Dada la portada `#/`, entonces muestra la barra «Todos» + un enlace por catálogo, la sección «Catálogos» con el conteo «N productos» y la sección «Todos los productos» con el grid (RF-13).
- Dada la página `#/c/<id>`, entonces el enlace del catálogo queda activo (`aria-current`) y se muestran su nombre, conteo y productos; el detalle ofrece «Volver a <nombre>» (RF-13).
- Dado el panel admin, entonces hay un botón «Crear en <catálogo>» por catálogo, un selector de catálogo en el formulario y una tarjeta «Nuevo catálogo» para crear o editar nombre e icono sin borrar catálogos (RF-13).
- Dado un texto de búsqueda con mayúsculas o sin acentos (p. ej. «CAFE»), entonces coincide con productos cuyo nombre o descripción contenga «Café» o «café» (RF-14).
- Dado solo un precio mínimo, solo un máximo o ambos, entonces se incluyen los productos cuyo precio cae dentro del rango (extremos inclusivos); un rango invertido no devuelve productos y un campo vacío no limita (RF-14).
- Dado el filtro de tipo, entonces «Todos» no filtra y un catálogo incluye los productos de ese catálogo, incluidos los que no tienen `catalogId` cuando es «juguetes» (RF-14).
- Dado «Ocultar vendidos», entonces se excluyen los productos con disponibilidad `vendido` (RF-14).
- Dado un orden, entonces «recent» conserva el orden recibido y «price-asc», «price-desc» y «name» ordenan según el precio o el nombre en «es» (RF-14).
- Dado el botón «Filtros», entonces muestra el número de filtros activos sin contar el texto de búsqueda; sin filtros activos no muestra contador (RF-14).
- Dado que ningún producto coincide, entonces se muestra un mensaje y el botón «Limpiar filtros» (RF-14).
- Dado cualquier icono del sitio, entonces se pinta con Uicons regular rounded, lleva `aria-hidden="true"` y está acompañado de texto visible o de un `aria-label` en su control (RF-15).
- Dado `iconHTML("x\" onclick=\"")`, entonces el nombre no se inyecta: se usa `fi-rr-box` y el HTML no contiene `onclick` (RF-15).
- Dado que el CDN de iconos no responde, entonces los botones y enlaces siguen mostrando su texto y la app sigue siendo usable (RF-15).
- Dado el pie de página, entonces incluye la atribución a Uicons; los temas claro y oscuro conservan contraste y estilos (RF-15).

## Fuera de alcance (v1)
Carrito, pagos, múltiples admins, paginación.
