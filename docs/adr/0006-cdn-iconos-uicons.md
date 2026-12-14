# ADR 0006: CDN de iconos Uicons con versión fijada

**Estado**: aceptada

## Contexto
El rediseño de la interfaz necesita un conjunto de iconos coherente y gratuito para la barra, el buscador, los catálogos, el detalle y el panel admin. El proyecto no usa bundler ni dependencias de npm (constitución: costo cero y simplicidad), así que los iconos deben llegar por CDN y no deben romper la app si la red falla.

Las opciones eran:
1. Cargar Uicons desde el CDN de Flaticon con una versión fijada.
2. Descargar los SVG al repositorio y servirlos localmente.
3. Seguir con SVG inline escritos a mano para cada icono.

## Decisión
Usar **Uicons desde el CDN de Flaticon con la versión `4.0.0` fijada**:

- `index.html` carga `uicons-regular-rounded` y `uicons-brands` desde `https://cdn-uicons.flaticon.com/4.0.0/…`. No se usa `latest` ni una URL sin versión: así una actualización del CDN no cambia el diseño por sorpresa.
- Los iconos se pintan con `iconHTML(name, extraClass = "")` de `icons.js` (módulo puro, sin DOM). El nombre se valida con `normalizeIcon` de `catalogs.js` y, si no es válido, cae en `fi-rr-box`.
- Cada icono lleva `aria-hidden="true"` y su control conserva texto visible o `aria-label`; el icono es decorativo.
- La hoja `uicons-brands` se usa solo para iconos de marca (`fi-brands-whatsapp`).
- El pie de página mantiene la atribución visible a Uicons/Flaticon.
- Si el CDN no responde, el texto de los botones y enlaces sigue visible y la app sigue siendo usable; ningún flujo depende de que el icono se dibuje.

## Consecuencias
- No se agregan dependencias de npm ni pasos de build; se mantiene el despliegue estático gratuito.
- La versión fijada protege el diseño; para actualizar hay que cambiar la URL y revisar los nombres de iconos usados (cada uso queda comentado en `views.js` y `app.js`).
- La app gana una petición de CSS externa; si falla, se degrada a texto sin bloquear la funcionalidad.
- Los iconos de marca quedan separados en su propia hoja, evitando cargar la fuente completa de marcas cuando no se usa.
- Los nombres de iconos deben existir en Uicons 4.0.0; si alguno no existe se ve en blanco, pero el texto del control permanece visible.
