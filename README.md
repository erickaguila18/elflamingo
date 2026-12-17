# El Flamingo · catálogo de consulta

SPA (HTML + JS vanilla, módulos ES sin build) con galería de productos tipo marketplace, datos en **Firebase Firestore** y panel de administración. Todo en capas gratuitas (plan Spark de Firebase, GitHub Pages, CDN).

## Qué hace

- **Múltiples catálogos**: cada producto pertenece a un catálogo (por defecto «Juguetes», «Perfumes», «Herramientas» y los que crees después). Cada catálogo tiene su página `#/c/<id>` y la portada `#/` muestra todos.
- **Existencias y ventas**: cada producto tiene piezas en existencia y un contador privado de vendidas. «Registrar venta» descuenta una pieza y «Revertir venta» la devuelve; la disponibilidad (Disponible / Agotado / Vendido) se deriva sola.
- **Resumen financiero**: el panel muestra total de productos (disponibles, agotados y vendidos), piezas en existencia, piezas vendidas, inversión total, valor de venta y ganancia estimada con su margen %.
- **Panel por secciones**: Resumen, Crear, Inventario, Catálogos y Sitio, cada una con ruta propia (`#/admin`, `#/admin/crear`, `#/admin/inventario`, `#/admin/catalogos`, `#/admin/sitio`).
- **Sitio personalizable**: nombre del sitio, texto del pie de página, tres colores (principal, encabezado y pie) y redes sociales. También el botón de WhatsApp con mensaje prellenado (nombre, precio y enlace del producto).
- **Filtros y búsqueda**: por texto (sin distinguir mayúsculas ni acentos), tipo de producto, rango de precio, orden y «Ocultar vendidos», todo en el navegador.
- **Carga parcial**: la portada pide los productos de 12 en 12 con «Ver más productos» y solo lee el catálogo activo.
- **Tema y móvil**: tema claro, oscuro o Sistema; diseño adaptable con vista móvil específica para el catálogo público y el panel.

## 1. Ejecutar localmente

```bash
python3 server.py        # http://localhost:8000
npm test                 # pruebas (Node 20+, sin instalar dependencias)
```

## 2. Configurar Firebase (una sola vez, ~5 min)

1. En la consola de Firebase, proyecto `elflamingo-bd80c` → **Build > Firestore Database > Crear base de datos** (modo producción).
2. **Build > Authentication > Comenzar > Correo/contraseña (activar)**. En *Users* crea tu usuario admin y copia su **User UID**.
3. **Publicar las reglas de Firestore** (con mucha atención):
   - Abre `firestore.rules` del repo. El archivo lleva a propósito el marcador `PEGA_AQUI_EL_UID_DEL_ADMIN`.
   - **Sustituye ese marcador por tu UID real** (solo el UID, dentro de las comillas) y pega el contenido resultante en **Firestore > Reglas > Publicar**, o publica con `firebase deploy --only firestore:rules`.
   - **Nunca pegues el archivo tal cual en la consola**: si dejas el marcador, nadie podrá administrar los datos (ni siquiera tu usuario) y verás errores de permisos.
4. **Authentication > Settings > Authorized domains**: agrega tu dominio de GitHub Pages (`erickaguila18.github.io`) si publicas ahí.
5. Recomendado: en Google Cloud Console > Credenciales, restringe la API key a tus dominios (`localhost`, `erickaguila18.github.io`).
6. Entra a `http://localhost:8000/#/admin`, inicia sesión y crea tu primer producto.

> La config web de Firebase es pública por diseño; lo que protege tus datos son las reglas.

### Colecciones y permisos

| Colección / documento | Contenido | Lectura | Escritura |
| --- | --- | --- | --- |
| `products/{id}` | Datos públicos del producto (nombre, descripción, precio de venta, `availability` derivada, miniatura, `catalogId`, fechas) | Cualquiera | Solo admin |
| `products/{id}/photos/{0..3}` | Fotos en base64 (se cargan solo en el detalle) | Cualquiera | Solo admin |
| `products_private/{id}` | Precio de inversión, `stock`, `sold` y `soldAt` | Solo admin | Solo admin |
| `site/{doc}` | `site/contact` (WhatsApp) y `site/settings` (nombre, pie, colores, redes) | Cualquiera | Solo admin |
| `catalogs/{id}` | Catálogos creados o editados (`name`, `icon`, `order`); los de fábrica viven en el código | Cualquiera | Solo admin |

### Privacidad del precio de inversión

El costo de inversión vive únicamente en `products_private/{id}` y solo lo puede leer el UID admin. Nunca se guarda en `products` ni llega al catálogo público. El visitante solo ve el precio al público y la disponibilidad.

## 3. Índice de Firestore

La carga por tandas consulta `products` filtrando por `catalogId` y ordenando por `createdAt` descendente. Ese par necesita un índice compuesto, declarado en `firestore.indexes.json` y registrado en `firebase.json`.

- Si al abrir el catálogo la consola del navegador muestra un enlace para crear un índice, ábrelo y pulsa **Crear** en la consola de Firebase.
- También puedes desplegarlo con `firebase deploy --only firestore:indexes`.
- El índice tarda unos minutos en construirse. **Mientras tanto (o si falta), la app no falla**: cae automáticamente al modo de carga completa y pagina en el navegador, sin mostrar error al visitante.

## 4. Panel de administración

Entra por `#/admin` con tu cuenta de Firebase Auth. Las pestañas son:

- **Resumen** (`#/admin`): tarjetas con productos (disponibles, agotados y vendidos), piezas en existencia y vendidas, inversión total, valor de venta y ganancia estimada con margen.
- **Crear** (`#/admin/crear`): formulario para crear o editar un producto (1 a 4 fotos, nombre, catálogo, precio al público, precio de inversión, existencias y descripción). Las fotos se comprimen en el navegador para poder subirlas desde el celular.
- **Inventario** (`#/admin/inventario`): lista de productos con filtro por catálogo y búsqueda por nombre; acciones Ver, Editar, Registrar venta / Revertir venta y Borrar. Muestra de 15 en 15 con «Mostrar más».
- **Catálogos** (`#/admin/catalogos`): tarjeta «Nuevo catálogo» y lista de catálogos con Editar. También permite asignar un catálogo a productos antiguos sin `catalogId`.
- **Sitio** (`#/admin/sitio`): contacto de WhatsApp y tarjeta «Apariencia y pie de página» (nombre, pie, colores con cuentagotas, vista previa y redes sociales).

### Cómo crear un catálogo

1. Abre **Panel → Catálogos**.
2. En la tarjeta **Nuevo catálogo** escribe el nombre y elige un icono; guarda.
3. El catálogo aparece en la barra pública y en la portada, con su dirección `#/c/<id>`.
4. Para añadir productos, ve a **Crear**, elige ese catálogo en el selector (o pulsa «Crear en <catálogo>») y guarda.

Los catálogos de fábrica (`juguetes`, `perfumes`, `herramientas`) siempre existen; puedes editar su nombre o icono, pero no borrarlos.

## 5. Probar en móvil y límites del plan gratuito

- En la misma red Wi-Fi, abre `http://<IP-de-tu-PC>:8000` desde el teléfono (o publica en GitHub Pages y ábrelo desde el móvil). La vista móvil se activa hasta 760 px de ancho: encabezado compacto con búsqueda y menú, catálogos en fichas horizontales, grid de 2 columnas, filtros a pantalla completa, botón de WhatsApp fijo en el detalle y barra inferior de pestañas en el panel.
- **Fotos en Firestore**: no se usa Firebase Storage (requiere plan de pago). Las fotos se comprimen en el navegador y se guardan en Firestore; cada documento pesa ~100–250 KB y el límite por documento es 1 MiB (ver ADR 0001).
- **Plan Spark**: ~1 GiB de datos y 50 000 lecturas diarias. Es suficiente para un catálogo pequeño o mediano; conviene no subir fotos innecesariamente grandes.

## 6. Publicar gratis

- **GitHub Pages**: Settings > Pages > Source: *GitHub Actions* (workflow `pages.yml`; requiere repo público en el plan gratuito).
- **Firebase Hosting**: `npm i -g firebase-tools && firebase login && firebase deploy --only hosting`.

## 7. Pruebas

```bash
npm test
```

Ejecuta las pruebas unitarias con `node --test` (sin dependencias). La lógica pura vive en módulos sin DOM ni Firebase.

> **Excepción documentada**: `tests/store.test.js` usa `mock.module` con `--experimental-test-module-mocks` (definido en el script `npm test`). No agregar otros usos; está pendiente migrar esas pruebas al emulador de Firebase o a inyección de dependencias. Lo que dependa de Firebase debe probarse con el emulador y la lógica pura en módulos sin Firebase.

### Pruebas de reglas

Las reglas de `firestore.rules` se prueban con el **emulador de Firestore** en `tests/rules/`, comprobando que el visitante solo lee el catálogo público, que un usuario autenticado que no es admin no puede escribir ni tocar `products_private`, y que el admin sí puede leer y escribir todo. Las pruebas sustituyen en memoria el marcador `PEGA_AQUI_EL_UID_DEL_ADMIN` por `admin-test-uid`; **no modifican** el archivo de reglas.

```bash
npm run test:rules
```

Requisitos:

- **Java** instalado (versión 21 o compatible), necesario para el emulador de Firestore.
- Dependencias de desarrollo instaladas (`npm ci` o `npm install`): `@firebase/rules-unit-testing` y `firebase-tools` viven en `devDependencies`; la app publicada no las usa.

`npm test` **no** ejecuta estas pruebas: solo corre las pruebas unitarias y no necesita Java ni el emulador. El workflow `rules.yml` ejecuta `npm run test:rules` en cada push y pull request (ver ADR 0010).

## 8. Git: ramas y publicación

Flujo de trabajo:

1. Crea una rama por funcionalidad desde `main` (por ejemplo `feat/nombre-corto` o `fix/...`).
2. Haz cambios, ejecuta `npm test` y confirma con mensajes en formato Conventional Commits.
3. Sube la rama y abre un **Pull Request hacia `main`**.
4. Al unirse el Pull Request a `main`, el workflow de GitHub Pages (`pages.yml`) se dispara solo y publica `public/`.

## 9. Desarrollo con SDD y agentes

Lee `AGENTS.md` / `CLAUDE.md` y `docs/sdd/` (constitución, spec, plan y tareas), además de las decisiones en `docs/adr/`. Comandos para Claude Code: `/spec`, `/implement`, `/review` (`.claude/commands/`).

## 10. Solución de problemas

- **Pantalla en blanco o la app no carga**: revisa la versión del SDK en `public/js/config.js` (`SDK_VERSION`); si el CDN ya no la sirve, cámbiala por una versión vigente.
- **«Sin permisos» / `permission-denied`**: casi siempre es el UID o las reglas. Verifica que publicaste `firestore.rules` con `PEGA_AQUI_EL_UID_DEL_ADMIN` sustituido por tu UID real y que iniciaste sesión con esa cuenta admin.
- **Error de índice en la consola**: falta el índice compuesto de `products` (`catalogId` ASC + `createdAt` DESC). Crea el índice con el enlace de la consola o `firebase deploy --only firestore:indexes`. Mientras no exista, la app sigue funcionando en modo de carga completa.
- **Cambios que no aparecen en GitHub Pages**: suele ser la caché del navegador o del servicio de Pages; recarga con `Ctrl + F5` (o borra la caché del sitio).

## Atribución

Iconos: [Uicons](https://www.flaticon.com/uicons) de [Flaticon](https://www.flaticon.com/).
