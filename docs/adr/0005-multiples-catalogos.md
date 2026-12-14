# ADR 0005: múltiples catálogos con una sola colección `products`

**Estado**: aceptada

## Contexto
El catálogo nació con una sola temática (juguetes), pero el dueño quiere vender también perfumes, herramientas y los catálogos que cree después. Se necesita que cada producto pertenezca a un catálogo, que exista una página por catálogo (`#/c/<id>`) y que la portada siga mostrando todo. El proyecto usa el plan Spark de Firestore (sin Storage) y JS vanilla sin build; la simplicidad y el costo cero son prioritarios.

Las opciones eran:
1. Una colección `products` con un campo `catalogId` y otra colección `catalogs` con los metadatos.
2. Una subcolección por catálogo (`catalogs/{id}/products/{productId}`).
3. Una colección `categories` con el mismo enfoque que (1).

## Decisión
Usar una **sola colección `products`** y un campo opcional `catalogId`:

- `products/{id}` guarda `catalogId` junto al resto de campos públicos. Un producto sin `catalogId` (datos antiguos) se considera del catálogo `juguetes`, el predeterminado.
- `catalogs/{id}` guarda `{name, icon, order}`. La lectura es pública y la escritura solo del admin, con una única regla nueva (`match /catalogs/{id}`), sin tocar el UID admin.
- Los catálogos de fábrica (`juguetes`, `perfumes`, `herramientas`) están en `catalogs.js` (`DEFAULT_CATALOGS`) y **siempre existen**. `resolveCatalogs(remote)` parte de ellos y superpone los remotos por `id`: un remoto con el mismo `id` cambia nombre/icono/orden y uno nuevo se agrega. Crear un catálogo nunca hace desaparecer a los de fábrica.
- La portada `#/` consulta todos los productos; `#/c/<id>` filtra por `catalogId` sin cambiar la forma de leer Firestore.
- `slugify` + `uniqueSlug` generan el `id` legible y estable; `normalizeIcon` valida el icono guardado y cae en `fi-rr-box` si es inválido.

## Consecuencias
- Una sola consulta a `products` sirve para la portada y para cualquier catálogo; el filtrado es en el cliente (el catálogo es pequeño y ya se cachea).
- Los productos antiguos no necesitan migración: sin `catalogId` pertenecen a `juguetes`.
- Los catálogos de fábrica no se pueden borrar y no dependen de que exista el documento en Firestore; un Firestore vacío sigue mostrando los tres catálogos.
- Las subcolecciones por catálogo habrían complicado la lectura de la portada (una consulta por catálogo) y el mover productos entre catálogos; se descartan.
- El costo en Firestore es una lectura extra de la colección `catalogs`; sigue dentro de la cuota Spark.
- `catalogId` es opcional en `validateProduct` para no romper productos existentes; si viene, debe cumplir `/^[a-z0-9-]{1,40}$/`.
