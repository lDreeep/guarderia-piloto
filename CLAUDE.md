# Proyecto: app de guardería de vehículos (versión para vender)

App para que los empleados de una guardería de vehículos (UTV, cuatriciclos,
motos) consulten y actualicen cada vehículo desde el celular: búsqueda por
código o dueño, ficha, pagos, informes, fotos y recordatorios por WhatsApp.
Opcional: módulo de Ventas con catálogo público.

Este repo es el **producto**. Cada cliente tiene una copia propia con su
`marca.json`, su Supabase y su Vercel. Ver `INSTALAR_CLIENTE.md`.

## Cómo trabajamos

- **Por fases.** Terminar y probar una fase antes de pasar a la siguiente.
  Esperar el OK del usuario entre fases.
- **Explicar antes de hacer** los cambios grandes (usar plan mode).
- **Git:** un commit al terminar cada fase. `npm test` tiene que pasar antes
  de cada commit.
- **El usuario no es programador experto.** Guiarlo paso a paso, en
  castellano, claro y concreto.
- **Mobile-first:** la app se usa desde el celular.
- **Nada específico de un cliente en el código.** Nombres, colores, textos de
  WhatsApp, ubicaciones y vendedores salen de `marca.json`. Un test lo
  controla.

## Stack

- **Base:** Supabase (Postgres). Todo el esquema está en
  `supabase/instalar.sql`: tablas, funciones (RPC), buckets privados y
  permisos. Las tablas tienen RLS sin políticas y las funciones solo las
  puede ejecutar `service_role`.
- **API:** funciones de Vercel en `frontend/api/*.js`, ayudantes en
  `frontend/lib/`. Mandan el token de sesión **como huella SHA-256** a una
  RPC que valida la sesión y hace la operación en la misma transacción
  (`consultar_sesion_app`, `guardar_sesion_app`, `resumen_sesion_app`,
  `cuentas_app_accion`, `ventas_sesion_app`, `anular_pago_sesion`).
- **Página:** HTML/CSS/JS sin framework (`frontend/index.html`, `app.js`,
  `ventas/`, `catalogo/`). PWA instalable (`sw.js`, `manifest.json`).
- **Seguridad del navegador:** `frontend/vercel.json` manda una CSP estricta
  a la app (`script-src 'self'`) y otra al catálogo. Nada de `<script>`
  dentro del HTML ni `onclick=`: el código va en archivos `.js`. Todo dato
  que se meta en `innerHTML` pasa por `esc()`. Lo controla
  `tests/seguridad.test.js`.
- **Archivos:** Supabase Storage privado (`fotos-vehiculos`,
  `comprobantes-pagos`, `ventas-fotos`), con links firmados que vencen.
- **Variables en Vercel:** `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (solo
  en el servidor, nunca en el navegador) y `CATALOGO_SECRETO` (solo con
  Ventas). La raíz del proyecto en Vercel es `frontend/`.

## Marca

`marca.json` → `npm run marca` (`scripts/marca.js`) genera
`frontend/marca.js` (`window.MARCA`), `frontend/marca.css` (colores),
`frontend/lib/marca.json` (servidor), el manifest y los títulos. Los
archivos generados se commitean. Logos e íconos: reemplazar los de
`frontend/assets/` con el mismo nombre.

`ventas.activado: false` oculta Ventas en la app (`[data-solo-ventas]`) y
hace que `/api/ventas`, `/api/catalogo` y `/api/og` respondan 404.

Tipos de vehículo (`tipos`), modos de contrato (`modosContrato`), ubicaciones
de guardería (`ubicaciones`) y de Ventas (`ventas.ubicaciones`) también salen
de `marca.json`; si faltan, `scripts/marca.js` usa los valores de siempre
(UTV/ATV/MX, Mensual/Semestral/Anual, Salón/Depósito/Taller). La base solo
controla que el tipo de Ventas sea un código corto (`^[A-Z0-9]{1,10}$`); el
alta de Ventas en la API valida contra `marca.json`.

## Cuentas y roles

- Login con usuario y contraseña (PBKDF2-SHA256, 600.000 vueltas), bloqueo
  temporal tras varios intentos fallidos, "mantener sesión" con cookie
  `HttpOnly` que rota.
- La primera cuenta admin se crea con `npm run crear-admin`. Las demás, desde
  la app (Ajustes → Gestionar personal).
- `admin`: todo, más gestionar cuentas. `guarderia`: editar datos, fotos,
  altas, bajas, temporales, anular pagos. `empleado`: consulta, informe,
  pagos, autorizados, servicios y primera foto. `ventas`: solo Ventas.

## Funcionalidad

- Búsqueda por código (numérico, desde 1001) o por dueño.
- Ficha con autorizados, contrato y saldo (en rojo si debe). Historial
  automático.
- Informe de vehículo, pagos con comprobante (foto o PDF), servicios, editar
  datos, alta con código automático, baja, anular pago, temporales.
- Recordatorios por WhatsApp con mensaje armado (la app no manda nada sola).
- Resumen de ocupación, cobranzas y deudas.
- Ventas (opcional): stock, reservas, importar de MercadoLibre, catálogo
  público con links cortos `/c/<código>` y vista previa para WhatsApp.

## Tests

- `npm test`: tests de la API con la base simulada, sin dependencias.
- `tests/base/`: prueba de `instalar.sql` en un Postgres 16 local con el
  flujo completo. Ver `tests/base/README.md`.

## Cambios en la base

Si se cambia una función o tabla, actualizar `supabase/instalar.sql` y
correr la prueba de `tests/base/`. Para clientes ya instalados, agregar
además `supabase/actualizar_AAAA-MM-DD.sql` con solo el cambio y avisarlo en
el commit.
