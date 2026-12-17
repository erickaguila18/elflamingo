# ADR 0010: pruebas de las reglas de Firestore con el emulador

**Estado**: aceptada

## Contexto
Las reglas de `firestore.rules` son la única seguridad del catálogo (RF-06, `AGENTS.md`): lectura pública de `products`, `products/{id}/photos`, `site` y `catalogs`; escritura solo del UID admin; `products_private` solo admin. Hasta ahora se verificaban a mano (T09/T10), sin una prueba automática que detecte una regla demasiado permisiva o un cambio que rompa la privacidad del precio de inversión. Como el plan es Spark y no hay backend propio, una prueba realista debe ejecutar las reglas contra Firebase.

## Decisión
- Se agregan **solo `devDependencies`** con versiones fijas (`npm install --save-dev --save-exact`): `@firebase/rules-unit-testing` y `firebase-tools`. La aplicación publicada no usa ninguna de las dos; no hay build ni dependencias de ejecución nuevas.
- Las pruebas de reglas **viven aparte de `npm test`** (`tests/rules/`) y se ejecutan con el script `test:rules` (`firebase emulators:exec --only firestore --project demo-elflamingo "node --test tests/rules/"`). `npm test` sigue siendo `node --test --experimental-test-module-mocks`, sin dependencias ni emulador, para que siga pasando en cualquier máquina.
- La prueba lee `firestore.rules`, sustituye **en memoria** el marcador `PEGA_AQUI_EL_UID_DEL_ADMIN` por `admin-test-uid`, inicializa el entorno con `initializeTestEnvironment` (proyecto `demo-elflamingo`) y usa `assertSucceeds` / `assertFails`. Nunca modifica el archivo de reglas ni despliega nada.
- El emulador de Firestore **necesita Java** (el de `firebase-tools`). Se documenta en README y en el workflow `rules.yml` (Node 22 + Temurin 21). Si no hay Java, `npm run test:rules` falla al arrancar el emulador; `npm test` sigue funcionando.
- El workflow `rules.yml` es separado de `test.yml` para no retrasar ni acoplar las pruebas unitarias a Java y al emulador.

## Consecuencias
- Cualquier cambio futuro en `firestore.rules` debe pasar `npm run test:rules`; es la red de seguridad de la privacidad del precio de inversión (coherente con ADR 0002, 0007 y 0009).
- Coste cero: el emulador es local y el proyecto `demo-elflamingo` no existe en Firebase real; no se consume cuota Spark.
- El repo gana `package-lock.json` y `node_modules/` (ya ignorado) como efectos de instalar las devDependencies. El CI usa `npm ci` cuando hay `package-lock.json` y, si falta, `npm install`.
- Las pruebas del SDK que hoy viven en `tests/store.test.js` con `mock.module` siguen pendientes de migrar; este ADR no las toca.
