# Retelada — Guía para implementar todos los cambios (hasta la v0.7)

Para: Esteban · Actualizado: 20-11-2026 · Release del MVP: **2 de diciembre** · Presentación: **4 de diciembre**

Esta guía lleva la plataforma desde lo que tienes en línea hasta la **v0.7**, que es todo lo desarrollado:
cargo de 4 %, reservas, pago con Mercado Pago, mensajes, reclamos, recomendador, respaldo, planes, calificaciones y
reportes. **Reemplaza a los pasos 1 a 3e del paso a paso anterior**: no hace falta seguir ese documento.

Hazla **en orden**. Cada fase termina con una verificación. Si algo falla, toma una captura del error y pásala al
chat de desarrollo antes de seguir.

**Tiempo total estimado:** 3 a 4 horas, que puedes repartir en dos o tres sesiones (cada fase deja la página
funcionando).

---

## Índice

| Fase | Qué | Tiempo |
|---|---|---|
| 0 | Preparación y revisar qué está instalado | 15 min |
| 1 | Código nuevo en tu computador | 10 min |
| 2 | Base de datos: scripts 05 a 11 | 30 min |
| 3 | Mercado Pago: cuentas de prueba, Edge Function y webhook | 50 min |
| 4 | Probar todo en local | 60 min |
| 5 | Subir a GitHub | 10 min |
| 6 | Cloudflare (reemplaza a Vercel) | 30 min |
| 7 | Respaldo mensual | 15 min |
| 8 | Antes del release | 30 min |

---

## Fase 0 — Preparación (15 min)

1. **Proyecto fuera de Descargas.** Si la carpeta `retelada` sigue en Descargas, cierra VS Code, muévela a
   `Documentos` y ábrela de nuevo con *File → Open Folder*.
2. **npm en PowerShell.** Si `npm` da el error "la ejecución de scripts está deshabilitada", ejecuta una vez:
   ```
   Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
   ```
   y responde **S**. (Alternativa: usar `npm.cmd` en vez de `npm`.)
3. **Traer lo último de GitHub:** Source Control → menú **···** → *Pull*.
4. **Revisar qué scripts ya están en Supabase.** Supabase → **SQL Editor** → *New query* → pega esto y presiona **Run**:
   ```sql
   select
     to_regprocedure('calcular_comision(integer)') is not null                              as s05,
     to_regprocedure('reservar_lote(uuid)') is not null                                     as s06,
     to_regprocedure('enviar_mensaje(uuid,text)') is not null                               as s07,
     to_regprocedure('pago_resolver_mp(text,text,boolean,integer,text,text)') is not null   as s08,
     exists (select 1 from pg_enum where enumlabel = 'plus')                                 as s09,
     to_regclass('public.plan') is not null                                                 as s10,
     to_regprocedure('calificar(uuid,smallint,text)') is not null                           as s11;
   ```
   Anota el resultado. Cada columna en **true** es un script que ya está y **te lo saltas** en la fase 2.
   Lo normal es que salga todo en **false** (solo tienes 01 a 04).

---

## Fase 1 — Código nuevo (10 min)

1. Descarga **`retelada-v0.7-calificaciones-reportes.zip`** (trae todo lo desarrollado, no solo lo último).
2. Descomprímelo en una carpeta aparte (por ejemplo el Escritorio).
3. Copia **el contenido** de la carpeta `retelada` del zip **encima** de tu carpeta `retelada` y acepta reemplazar.
   - No toca tu `.env` (el zip no lo trae).
   - Trae una carpeta oculta **`.github`**: si no la ves, en el Explorador activa *Ver → Elementos ocultos*.
4. Si existe la carpeta `supabase/functions/webpay`, **bórrala**: la pasarela ahora es Mercado Pago.
5. En la terminal de VS Code:
   ```
   npm install
   npm run dev
   ```
   La página debe abrir en http://localhost:5173. Todavía puede fallar al reservar: falta la base de datos.

---

## Fase 2 — Base de datos (30 min)

Supabase → **SQL Editor**. Para **cada** script de la tabla, en orden:

1. Abre una consulta nueva (botón **+** / *New query*).
2. Abre el archivo en VS Code, selecciona todo (Ctrl+A), copia y pégalo en Supabase.
3. Presiona **Run** y espera **Success**. Si aparece el aviso de RLS, elige **"Run and enable RLS"**.

| Orden | Archivo | Qué agrega | Ojo |
|---|---|---|---|
| 1 | `supabase/05_cargo_y_credito.sql` | cargo 4 % (mín. $1.500, tope $5.000), crédito, estado "no concretada" | **No** uses un `05_comision.sql` antiguo (mínimo $500) |
| 2 | `supabase/06_reserva_y_pago.sql` | reservas, código de retiro, funciones de pago | |
| 3 | `supabase/07_mensajes_reclamos_recomendador.sql` | mensajes, reclamos y recomendador | |
| 4 | `supabase/08_mercado_pago.sql` | adapta los pagos a Mercado Pago | |
| 5 | `supabase/09_planes_nivel.sql` | agrega el nivel "plus" | **Ejecútalo SOLO**, en su propia consulta |
| 6 | `supabase/10_planes.sql` | planes Básico, Plus y Premium | En una consulta **nueva**, después del 09 |
| 7 | `supabase/11_calificaciones_y_reportes.sql` | calificaciones y reportes | |

> Si un script falla, **no sigas con el siguiente**. Copia el mensaje de error completo y pásalo al chat.
> El error más común es ejecutar el 09 y el 10 en la misma consulta: si pasa, ejecuta el 10 de nuevo en una consulta aparte.

**Verificación** (en el SQL Editor):
- [ ] Vuelve a ejecutar la consulta de la fase 0: ahora las 7 columnas deben salir en **true**.
- [ ] El cargo:
  ```sql
  select m, calcular_comision(m) from unnest(array[10000, 80000, 600000]) m;
  ```
  Debe dar **1500, 3200 y 5000**.
- [ ] Los planes:
  ```sql
  select codigo, nombre, precio_mensual, radio_max_m, reservas_simultaneas from plan order by orden;
  ```
  Deben salir Básico, Plus y Premium (Plus y Premium sin precio, es normal).

---

## Fase 3 — Mercado Pago (50 min)

### 3.1 Cuentas de prueba

1. Entra a **mercadopago.cl/developers** con tu cuenta personal → **Tus integraciones → Crear aplicación**.
   - Tipo: *Pagos online* → **Checkout Pro**. Nombre: `Retelada`.
2. Dentro de la aplicación → **Cuentas de prueba** → crea dos (país **Chile**):
   - una **Vendedor**,
   - una **Comprador** (ponle saldo, por ejemplo $100.000).

   Anota el **usuario y la contraseña** de cada una en un lugar seguro (no en GitHub).
3. Abre una **ventana de incógnito** y entra a **mercadopago.cl/developers** con la cuenta de prueba **Vendedor**.
4. Ahí crea **otra aplicación** (Checkout Pro) y copia su **Access Token** (empieza con `APP_USR-…`).
   Este es el token que va a usar Retelada: cobra "a nombre" de la cuenta de prueba vendedor.

### 3.2 Edge Function

1. Supabase → **Edge Functions**.
   - Si existe la función **`webpay`**, bórrala (menú de la función → *Delete*).
   - Si ya existe **`mercadopago`**, ábrela y reemplaza el código. Si no existe: **Deploy a new function → Via Editor**,
     nombre exacto **`mercadopago`**.
2. Borra el código de ejemplo, pega **todo** `supabase/functions/mercadopago/index.ts` y presiona **Deploy**.
3. En los **ajustes de la función**, **desactiva "Verify JWT"** y guarda. (Mercado Pago llama a la función sin
   sesión; si queda activado, los pagos nunca se confirman.)
4. **Edge Functions → Secrets** → agrega o actualiza:

   | Nombre | Valor |
   |---|---|
   | `SITE_URL` | La dirección pública de la página **sin `/` al final**. Si aún no publicas, deja `http://localhost:5173`; en la fase 6 la cambias por la de Cloudflare |
   | `MP_ACCESS_TOKEN` | El Access Token `APP_USR-…` del punto 3.1 |
   | `MP_WEBHOOK_SECRET` | Lo obtienes en el punto 3.3 |

   > `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` ya vienen incluidos; no los agregues.

### 3.3 Webhook

1. En la ventana de incógnito (cuenta de prueba **Vendedor**) → tu aplicación → **Webhooks → Configurar notificaciones**.
2. **Modo de prueba**, URL:
   ```
   https://<tu-proyecto>.supabase.co/functions/v1/mercadopago/webhook
   ```
   (`<tu-proyecto>` es lo que aparece en tu `VITE_SUPABASE_URL`.)
3. Evento: marca solo **Pagos**. Guarda.
4. Copia la **clave secreta** que aparece y guárdala como `MP_WEBHOOK_SECRET` en los Secrets de Supabase (punto 3.2).

**Verificación:**
- [ ] Si la pantalla del webhook tiene la opción **"Simular notificación"**, úsala. En Supabase → Edge Functions →
      `mercadopago` → **Logs** debe aparecer una llamada a `/webhook`. (Que diga "pago no disponible" es normal: el
      pago simulado no existe.)

---

## Fase 4 — Probar todo en local (60 min)

Necesitas **tres cuentas** de Retelada: un **vendedor**, un **comprador** y el **admin**. Usa dos navegadores (o uno
normal y uno de incógnito) para tener dos sesiones a la vez. Con `npm run dev` corriendo, abre http://localhost:5173.

> Para pagar en Mercado Pago, inicia sesión en el checkout con la **cuenta de prueba Comprador** (fase 3.1) y paga
> con su saldo. No uses tu cuenta real.

### 4.1 Base (2 min)
- [ ] Arriba a la derecha están **A−**, **A+** y el botón de sol/luna. Se mantienen al recargar.
- [ ] En el detalle de un lote dice **"Cargo de reserva"** con un monto en pesos (sin "8 %").

### 4.2 Planes (5 min) — como admin
- [ ] **Administración → Planes**: pon precios de prueba (Plus `1000`, Premium `2000`) y guarda.
      Los reales los cambian aquí mismo cuando los definan.
- [ ] Sin sesión, el menú muestra **Planes** con las tres tarjetas.

### 4.3 Reserva y pago (15 min) — como comprador
- [ ] Reserva un lote → se abre Mercado Pago → paga → vuelve a **"Pago aprobado"**.
- [ ] En **Mis reservas** aparecen el **código de 6 dígitos**, la dirección exacta y el teléfono del vendedor.
- [ ] Supabase → Edge Functions → `mercadopago` → **Logs**: aparece la llamada a `/webhook` con `resultado`.
      Si no aparece, revisa la URL del webhook (fase 3.3).
- [ ] Reserva otro lote y **sal del checkout sin pagar** → "Pago anulado"; en Mis reservas sigue el botón **Pagar**.
- [ ] Como comprador **Básico**, intenta reservar un segundo lote → debe decir *"Con el plan Básico puedes tener 1 reserva…"*.

### 4.4 Entrega, mensajes y calificación (10 min)
- [ ] Comprador y vendedor se escriben en **Mensajes** (Mis reservas / Mi tienda → Reservas recibidas).
- [ ] Como vendedor, en **Mi tienda → Reservas recibidas**, ingresa el código del comprador → "Entrega confirmada".
- [ ] Como comprador, aparece **"Calificar a …"** → elige estrellas, escribe un comentario y envía.
      Debe decir *"Se publica cuando la otra parte califique…"*.
- [ ] Como vendedor, califica al comprador. Ahora:
  - en el detalle de cualquier lote de ese vendedor aparece **★ 5,0 (1)** junto a su nombre;
  - al hacer clic en el nombre se abre su **perfil público** con el comentario.

### 4.5 Reclamo (5 min)
- [ ] Como comprador, en esa reserva presiona **"Reclamar la devolución del cargo"**.
- [ ] Como admin, **Administración → Reclamos** → acógelo **como crédito** → el comprador ve el crédito en Mis reservas.

### 4.6 Reportes (10 min)
- [ ] Como comprador, en el detalle de un lote → **⚑ Reportar esta publicación** → categoría y motivo → enviar.
- [ ] Como admin, **Administración → Reportes**: aparece el reporte. Escribe una resolución y presiona **Descartar**.
- [ ] Reporta de nuevo y esta vez presiona **Retirar lote**: el lote sale del mapa y el vendedor lo ve como rechazado
      con el motivo.
- [ ] (Opcional) Suspende una cuenta de prueba: al entrar con ella aparece el aviso rojo *"Tu cuenta está
      suspendida…"* y no puede reservar. Reactívala desde **Reportes → Resueltos → Reactivar cuenta**.

### 4.7 Plan Plus (5 min) — como comprador
- [ ] **Planes → Contratar Plus** → paga con la cuenta de prueba → vuelve a Planes con *"Pago aprobado"* y en el menú
      aparece la insignia **Plus**.
- [ ] En el detalle de un lote ahora ve el **rango de precio de referencia**, y en el mapa puede elegir hasta 10 km.

### 4.8 Recomendador (3 min)
- [ ] En **Buscar lotes** → "Mis preferencias de búsqueda" → marca un tipo y una talla y guarda: los lotes se
      reordenan y aparece "Afinidad N %".

---

## Fase 5 — Subir a GitHub (10 min)

1. Antes de subir, verifica que el `.env` **no** se vaya a subir. En la terminal:
   ```
   git status
   ```
   **No** debe aparecer `.env` en la lista. (Sí puede aparecer `.env.example`.)
2. Source Control → escribe en el cuadro *Message*: `v0.7: reservas, Mercado Pago, planes, calificaciones y reportes`
   → **Commit & Sync**.
3. Si GitHub rechaza el push por el archivo `.github/workflows/respaldo-mensual.yml`, cierra sesión de GitHub en
   VS Code (ícono de cuenta abajo a la izquierda), vuelve a entrar y **acepta el permiso "workflow"**. Repite el Sync.

---

## Fase 6 — Cloudflare (30 min)

**Por qué:** el plan gratuito de Vercel no permite uso comercial, y Retelada cobra un cargo por reserva.

Elige **una** de las dos opciones. Las dos son gratuitas. Si nunca has usado la terminal, la B es más simple.

### Opción A — Workers (la que Cloudflare recomienda hoy)

1. **dash.cloudflare.com** → crea una cuenta gratuita.
2. En la carpeta del proyecto: `npm install`, después `npx wrangler login` (se abre el navegador, autorizas).
3. `npm run deploy`. Al terminar te da una dirección tipo `https://retelada.<algo>.workers.dev`.
4. Para que publique solo en cada push: **Workers & Pages → retelada → Settings → Builds → Connect**, elige el
   repositorio, comando de compilación `npm run build`, comando de despliegue `npx wrangler deploy`.
5. En **Settings → Variables and Secrets** agrega `VITE_SUPABASE_URL` y `VITE_SUPABASE_KEY`.

### Opción B — Pages (todo desde el panel)

1. **dash.cloudflare.com** → crea una cuenta gratuita.
2. **Workers & Pages → Create → Pages → Connect to Git** → autoriza GitHub con *Only select repositories* → `retelada`.
3. Configuración:

   | Campo | Valor |
   |---|---|
   | Framework preset | **Vite** |
   | Build command | `npm run build` |
   | Build output directory | `dist` |

4. **Environment variables** (cópialas de tu `.env`, sin espacios ni comillas):

   | Variable name | Value |
   |---|---|
   | `VITE_SUPABASE_URL` | `https://<tu-proyecto>.supabase.co` |
   | `VITE_SUPABASE_KEY` | tu clave `sb_publishable_…` |

   > Nunca pongas aquí la clave `sb_secret_…` / `service_role`.

5. **Save and Deploy**. Te da un link como `https://retelada.pages.dev`.

### Después, con cualquiera de las dos

6. Supabase → **Authentication → URL Configuration**:
   - **Site URL:** la dirección nueva.
   - **Redirect URLs:** agrégala con `/**` al final (deja `http://localhost:5173/**`).
7. Supabase → **Edge Functions → Secrets** → cambia **`SITE_URL`** a la dirección nueva (**sin `/` final**).
   Si no lo cambias, después de pagar te devolverá a la dirección antigua.

**Verificación:**
- [ ] Abre el link **desde el celular**, inicia sesión y busca lotes.
- [ ] Entra directo a `<tu-link>/mapa` y recarga (F5): no debe salir 404.
- [ ] Haz una reserva y paga: al terminar debe volver al link de **Cloudflare**.

8. Cuando todo funcione, borra el proyecto en Vercel (Settings → *Delete Project*) y **pásale el link nuevo a Sebastián**.

---

## Fase 7 — Respaldo mensual (15 min)

Detalle en `docs/RESPALDO.md`.

1. GitHub → repositorio → **Settings → Secrets and variables → Actions → New repository secret**. Crea los 4:

   | Nombre | De dónde sale |
   |---|---|
   | `SUPABASE_DB_URL` | Supabase → **Connect** → *Session pooler* → copia la URI y reemplaza `[YOUR-PASSWORD]` por la contraseña de la base de datos |
   | `SUPABASE_URL` | Igual que tu `VITE_SUPABASE_URL` |
   | `SUPABASE_SERVICE_ROLE_KEY` | Supabase → Settings → API Keys → la llave **secreta** (`sb_secret_…`) |
   | `RESPALDO_CLAVE` | Una frase larga que inventen. **Guárdenla los dos fuera de GitHub**: sin ella el respaldo no se puede abrir |

2. Pestaña **Actions → Respaldo mensual → Run workflow**.

**Verificación:**
- [ ] Termina en verde y en **Releases** aparece un archivo `retelada-respaldo-….tar.gz.gpg`.
- [ ] Si falla, copia el paso en rojo y pásalo al chat de desarrollo.

---

## Fase 8 — Antes del release (1 y 2 de diciembre, 30 min)

- [ ] **Supabase Pro:** decidir con Sebastián si activarlo unos días antes (Organization → Billing, US$25/mes). Si
      siguen en el plan gratuito, entrar a la página el día anterior a la presentación: el proyecto se pausa tras 7
      días sin uso.
- [ ] Supabase → Authentication → Email: **volver a activar "Confirm email"**.
- [ ] Crear las cuentas de demo (comprador, vendedor y admin) y guardar sus contraseñas en un lugar seguro.
- [ ] Publicar 5 o 6 lotes de ejemplo con fotos reales y aprobarlos.
- [ ] Recorrer el flujo completo desde el celular: registro → publicar → aprobar → buscar → reservar → pagar →
      retirar con código → calificar.
- [ ] Definir los precios reales de Plus y Premium y ponerlos en **Administración → Planes**.
- [ ] Revisar que el `.env` no esté en GitHub:
  ```
  git ls-files | findstr env
  ```
  Solo debe aparecer `.env.example`.
- [ ] Pasarle a Sebastián capturas de cada pantalla para el informe y la presentación.

---

## Si algo falla

| Síntoma | Causa probable | Solución |
|---|---|---|
| Al volver de Mercado Pago: error 401 o "Missing authorization header" | "Verify JWT" está activado | Fase 3.2, punto 3 |
| Pagué pero la reserva sigue "pendiente" | El webhook no llega | Revisa la URL del webhook (3.3) y los Logs de la función. En Mis reservas usa **"Ya pagué, revisar"** |
| Después de pagar vuelve a una dirección antigua o a localhost | `SITE_URL` no corresponde | Actualiza el secreto `SITE_URL` (fase 6, punto 7) |
| "Falta configurar SITE_URL o MP_ACCESS_TOKEN" | Faltan secretos | Fase 3.2, punto 4 |
| Script 10 da error de "unsafe use of new value" | Se ejecutaron 09 y 10 juntos | Ejecuta el 10 solo, en una consulta nueva |
| "permission denied for function …" desde la página | Falta un script | Revisa con la consulta de la fase 0 |
| En el mapa no aparecen lotes recién aprobados para un comprador Básico | Es el acceso anticipado: el Básico los ve 4 h después | Normal. Se ajusta en Administración → Planes (horas de espera) |
| `npm` no se reconoce o da error de scripts | PowerShell bloquea scripts | Fase 0, punto 2 |
| GitHub rechaza el push por `.github/workflows` | Falta el permiso "workflow" | Fase 5, punto 3 |

---

## Qué quedó fuera (para tenerlo claro)

Anuncios segmentados (RF-06), evidencia fotográfica en reclamos, notificaciones por correo y renovación automática de
planes. Todo lo demás del MVP está desarrollado; lo que falta es instalarlo y probarlo contra los servicios reales,
que es justamente esta guía.
