# ADR 0008: ajustes del sitio en un documento de Firestore con caché en localStorage

**Estado**: aceptada

## Contexto
RF-18 permite personalizar el sitio (nombre, texto del pie, tres colores y redes sociales) sin tocar el código ni redeployar. Los ajustes son públicos para todos los visitantes, pero solo el admin debe poder cambiarlos. El proyecto ya tiene una regla `site/{doc}` (lectura pública, escritura admin) y no usa Storage ni backend propio (plan Spark). Además, el sitio debe pintar el nombre, los colores y el pie sin esperar siempre a la red y debe seguir funcionando si Firestore falla.

## Decisión
Guardar todos los ajustes juntos en un solo documento de Firestore, `site/settings`:
- Contenido: `{ siteName, footerText, mainColor, headerColor, footerColor, socials: [url...], updatedAt }`.
- La regla existente `site/{doc}` da lectura pública y escritura solo al admin; no se crean reglas nuevas.
- `store.js` expone `getSiteSettings()` (devuelve el objeto o `null`) y `saveSiteSettings(site)` (`setDoc` con `updatedAt: serverTimestamp()`).
- La lógica pura y la validación viven en `site-settings.js`: `normalizeHex`, `readableTextColor`, `normalizeSocialUrl`, `detectNetwork`, `normalizeSite`. Cualquier valor inválido cae a `DEFAULT_SITE`; las URLs solo aceptan `http`/`https`; el contraste del texto sobre colores se calcula con luminancia relativa WCAG.
- El resultado normalizado se cachea en `localStorage` bajo la clave `elflamingo.site` con `loadSiteCache`/`saveSiteCache` y `try/catch` (igual que `settings.js`).
- Al iniciar, `app.js` aplica primero la caché (`applySite(loadSiteCache(...))`), luego pide `getSiteSettings()` dentro de `try/catch`, normaliza el resultado, lo aplica y actualiza la caché. Si Firestore falla o no hay documento, se usan los predeterminados.
- El texto del pie y del nombre se pinta con `textContent` (nunca como HTML); las redes se pintan con `socialsHTML` usando `escapeHtml`, `iconHTML` y atributos `rel="noopener noreferrer"`.

## Consecuencias
- Un solo documento y una sola lectura pública (`site/settings`) para toda la personalización; cabe de sobra en Firestore y la regla existente ya lo protege.
- El sitio pinta la personalización de inmediato con la caché y se actualiza en segundo plano; si Firestore falla conserva caché o predeterminados sin romper la vista.
- Cambiar los ajustes no requiere desplegar; en el futuro la tarjeta del panel admin solo necesita llamar a `saveSiteSettings`.
- La caché es por navegador; un visitante nuevo ve los predeterminados hasta que responde Firestore.
- Los ajustes son públicos por diseño; no deben contener datos privados (el precio de inversión sigue solo en `products_private`).
