# Instalar la app para un cliente nuevo

Cada cliente tiene **su propio** proyecto de Supabase (la base de datos) y
**su propio** proyecto de Vercel (la página). Así los datos de un comercio
nunca se mezclan con los de otro.

Tiempo estimado: entre 45 minutos y 1 hora.

Vas a necesitar:

- Una cuenta de GitHub con acceso a este repositorio.
- Una cuenta de Supabase y otra de Vercel. Lo ideal es crearlas **a nombre
  del cliente**, así él paga su consumo y es dueño de sus datos.
- Node.js 20 o más nuevo, instalado en tu compu. Solo se usa para los
  pasos 2 y 4.
- El logo del cliente en PNG: una versión para fondo claro, otra blanca
  para fondo oscuro y el ícono cuadrado.

> **Precios a tener en cuenta.** Supabase tiene un plan gratis, pero no
> hace copias de seguridad y pausa el proyecto si pasa una semana sin uso.
> Para un cliente que paga conviene el plan **Pro** (unos USD 25 por mes).
> Vercel **Hobby** (el gratis) no permite uso comercial: el cliente necesita
> **Pro**, o tenés que publicarlo desde tu propia cuenta Pro.

---

## 1. Copiar el código

1. En GitHub, abrí este repositorio y tocá **Use this template → Create a
   new repository**. Si no aparece ese botón, hacé un **Fork**.
2. Ponele un nombre al repo, por ejemplo `guarderia-nombrecliente`, y
   elegí **Private**.
3. Descargalo a tu compu con GitHub Desktop (**File → Clone repository**) o
   con este comando en la terminal:

```bash
git clone https://github.com/TU-USUARIO/guarderia-nombrecliente.git
```

## 2. Poner la marca del cliente

1. Abrí `marca.json` y completá:
   - `nombre`: el nombre completo del comercio (aparece en los mensajes de
     WhatsApp y en el catálogo).
   - `nombreCorto`: hasta 20 letras (aparece debajo del ícono en el celular).
   - `ciudad`, `provincia` y `horarioCierre` (ej. `"20hs"`).
   - `colores`, en formato `#rrggbb`:
     - `principal`: el color de la marca.
     - `oscuro` y `claro`: el mismo color, un poco más oscuro y un poco más
       claro.
     - `paraModoOscuro`: una versión más clara, para que se lea sobre fondo
       negro.
     - `fondoOscuro`: un azul o gris muy oscuro (portada del catálogo).
   - `ubicaciones`: los lugares donde se guardan los vehículos, por ejemplo
     `["Galpón 1", "Galpón 2", "Taller"]`.
   - `tipos`: los tipos de vehículo que guarda o vende el cliente. Cada uno
     tiene `codigo` (lo que se guarda en la base: hasta 10 letras MAYÚSCULAS
     o números, ej. `"UTV"`), `nombre` (ej. `"Cuatriciclo"`), `plural` (ej.
     `"Cuatriciclos"`, para los filtros del catálogo) e `imagen` (opcional: el
     nombre de un archivo de `frontend/assets/tipos/` sin `.webp`). En la app
     se muestra el código; en el catálogo, el nombre. **No cambies el código
     de un tipo que ya tiene vehículos cargados**: los vehículos viejos
     quedarían con un código que no está en la lista.
   - `modosContrato`: las formas de cobrar la guardería, por ejemplo
     `["Mensual", "Semestral", "Anual"]`.
   - `ventas.ubicaciones`: dónde puede estar un vehículo en venta (se
     sugieren al cargarlo, pero se puede escribir otra), por ejemplo
     `["Salón", "Depósito", "Taller"]`.
   - Si no ponés `tipos`, `modosContrato` o `ventas.ubicaciones`, se usan
     esos mismos ejemplos.
   - `ventas.activado`: `true` si el cliente contrató Ventas y el catálogo
     público, `false` si no. Si es `true`, completá también `whatsapp`,
     `vendedores` (nombre y WhatsApp de cada uno, solo números con código de
     país) y, si los tiene, `instagram`, `mapa` y `tourLocal` (links que
     empiecen con `https://`).
2. Reemplazá estas imágenes en `frontend/assets/` **con el mismo nombre de
   archivo**:

   | Archivo | Qué es |
   |---|---|
   | `logo-completo.png` | Logo para fondo claro |
   | `logo-completo-blanco.png` | Logo blanco, para fondo oscuro |
   | `logo-isotipo.png` | Solo el símbolo del logo (cuadrado) |
   | `icono-blanco-192.png` y `icono-blanco-512.png` | Ícono de la app (192×192 y 512×512) |
   | `icon-maskable-512.png` | Ícono de 512×512 con margen (Android lo recorta en círculo) |
   | `icono-iphone-180.png` y `frontend/apple-touch-icon.png` | Ícono para iPhone (180×180) |
   | `login-fondo.jpg` | Foto de fondo de la pantalla de ingreso |
   | `local-frente.jpg` | Foto del local, solo para el catálogo de Ventas |
   | `logo-ig.png` | Foto de perfil de Instagram, solo para el catálogo |

3. En la carpeta del proyecto, corré:

```bash
npm run marca
```

   Tiene que terminar con `✓ Marca aplicada: ...`. Si hay un error en
   `marca.json`, el mensaje te dice qué campo corregir.

4. Corré los tests:

```bash
npm test
```

5. Guardá los cambios en GitHub: en GitHub Desktop, **Commit** y después
   **Push**.

## 3. Crear la base de datos (Supabase)

1. En [supabase.com](https://supabase.com), **New project**. Región:
   **South America (São Paulo)**. Guardá la contraseña de la base en un
   lugar seguro.
2. Esperá a que el proyecto termine de crearse (1 o 2 minutos).
3. Menú izquierdo → **SQL Editor** → **New query**.
4. Abrí `supabase/instalar.sql`, copiá **todo** el contenido, pegalo y
   tocá **Run**. Tiene que decir *Success. No rows returned*.
5. Andá a **Project Settings → API** y copiá estos dos datos:
   - **Project URL**: es tu `SUPABASE_URL`, algo como
     `https://abcd1234.supabase.co`.
   - La clave **secret** (empieza con `sb_secret_`) o, si no aparece, la
     **service_role**: es tu `SUPABASE_SERVICE_ROLE_KEY`.
     **Esta clave da acceso total a la base: no la pegues en ningún archivo
     del proyecto ni la mandes por WhatsApp.**

## 4. Crear el administrador

En la terminal, dentro de la carpeta del proyecto, corré esto (en una sola
línea, cambiando los dos valores):

```bash
SUPABASE_URL=https://abcd1234.supabase.co SUPABASE_SERVICE_ROLE_KEY=sb_secret_xxx npm run crear-admin
```

Te pide usuario, nombre y contraseña. Esa es la cuenta del dueño del
comercio. Después, desde la app, él crea las cuentas de sus empleados en
**Ajustes → Gestionar personal**.

## 5. Publicar la página (Vercel)

1. En [vercel.com](https://vercel.com), **Add New → Project** y elegí el
   repo del cliente.
2. En **Root Directory** tocá **Edit** y elegí la carpeta **`frontend`**.
   Este paso es importante.
3. En **Environment Variables** cargá:

   | Nombre | Valor |
   |---|---|
   | `SUPABASE_URL` | La Project URL del paso 3 |
   | `SUPABASE_SERVICE_ROLE_KEY` | La clave secreta del paso 3 |
   | `CATALOGO_SECRETO` | Solo si usa Ventas: un texto al azar de 40 caracteres o más (ver abajo) |

   Para generar `CATALOGO_SECRETO`:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

4. Tocá **Deploy**. En 1 o 2 minutos te da una dirección del tipo
   `guarderia-nombrecliente.vercel.app`.

## 6. Dominio propio (opcional)

En Vercel: **Settings → Domains → Add**, escribí el dominio (por ejemplo
`app.nombrecliente.com.ar`) y seguí las instrucciones para crear el registro
DNS donde está comprado el dominio (NIC.ar, DonWeb, etc.).

## 7. Probar antes de entregar

Desde el celular:

- [ ] Entrar con el administrador.
- [ ] Dar de alta un vehículo de prueba (código 1001) con foto.
- [ ] Registrar un pago con comprobante y ver que el saldo baja.
- [ ] Hacer un informe: pasarlo a "retirado" y probar el botón de WhatsApp.
- [ ] Buscar por código y por dueño.
- [ ] Ver el resumen (campanita y estadísticas).
- [ ] Crear un empleado, entrar con él y comprobar que **no** ve "Editar
      datos".
- [ ] Si tiene Ventas: cargar un vehículo en venta, compartir el catálogo
      y abrir el link desde otro celular.
- [ ] Instalar la app en la pantalla de inicio ("Agregar a inicio") y ver
      que aparece el ícono y el nombre del cliente.
- [ ] Dar de baja el vehículo de prueba.

## Actualizar a un cliente que ya tiene la app

Cuando mejorás la app en este repositorio:

1. En el repo del cliente, en GitHub: **Sync fork → Update branch**. Si lo
   creaste con *template*, hay que copiar los cambios a mano o pedirle a
   Claude que lo haga.
2. Vercel publica solo la versión nueva.
3. Si el cambio incluye algo nuevo en la base de datos, el commit lo va a
   decir y trae un archivo `.sql` para correr en el **SQL Editor** de ese
   cliente.
