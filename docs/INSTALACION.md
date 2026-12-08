# Retelada — Instalación completa desde cero

Para: Esteban · Versión de la plataforma: **v0.7** · Actualizado: 20-11-2026
Release del MVP: **2 de diciembre** · Presentación final: **4 de diciembre**

Esta guía parte de **cero**: computador sin nada instalado y proyecto de Supabase vacío. Al terminar vas a tener
la plataforma completa funcionando en tu computador y publicada en internet.

> **Si ya tienes el proyecto andando** (la página publicada con los scripts 01 a 04 ejecutados), no necesitas
> empezar de nuevo: salta a la **parte B** y luego sigue desde la **parte C**. Hay una consulta al inicio de la
> parte B que te dice exactamente qué te falta.

**Tiempo total desde cero:** 4 a 5 horas. Se puede repartir en varios días; cada parte deja algo funcionando.

---

## Índice

| Parte | Qué | Tiempo |
|---|---|---|
| **A** | Programas y cuentas que necesitas | 30 min |
| **B** | Base de datos en Supabase (scripts 01 a 11) | 40 min |
| **C** | Hacerla andar en tu computador | 20 min |
| **D** | Crear las cuentas (admin, vendedor, comprador) | 15 min |
| **E** | Mercado Pago | 50 min |
| **F** | Precios de los planes | 5 min |
| **G** | Probar todo en local | 60 min |
| **H** | Subir el código a GitHub | 20 min |
| **I** | Publicar en internet (Cloudflare Pages) | 30 min |
| **J** | Respaldo mensual automático | 15 min |
| **K** | Antes del release | 30 min |
| — | Problemas frecuentes | — |

---

# Parte A — Programas y cuentas (30 min)

### A.1 Programas

| Programa | Dónde | Para qué |
|---|---|---|
| **Node.js 20 o superior** | [nodejs.org](https://nodejs.org) (versión **LTS**) | Ejecutar la página en tu computador |
| **Visual Studio Code** | [code.visualstudio.com](https://code.visualstudio.com) | Editar el código |
| **Git** | [git-scm.com](https://git-scm.com) | Subir el código a GitHub |

Instala los tres con las opciones por defecto y **reinicia VS Code** al final.

Para comprobar que quedaron bien, abre VS Code → menú **Terminal → New Terminal** y escribe:

```
node -v
git --version
```

Deben responder con un número de versión (por ejemplo `v20.11.0`). Si dice "no se reconoce", cierra VS Code y
ábrelo de nuevo; si sigue igual, reinicia el computador.

### A.2 Permitir npm en PowerShell (solo Windows)

Si al usar `npm` aparece *"la ejecución de scripts está deshabilitada en este sistema"*, ejecuta una sola vez en la
terminal de VS Code:

```
Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
```

Responde **S**. (Si prefieres no cambiarlo, escribe `npm.cmd` en lugar de `npm` en todos los comandos.)

### A.3 Cuentas

| Cuenta | Dónde | Notas |
|---|---|---|
| **Supabase** | [supabase.com](https://supabase.com) | Entra con GitHub. Plan gratuito por ahora |
| **GitHub** | [github.com](https://github.com) | El repositorio es **privado** |
| **Cloudflare** | [dash.cloudflare.com](https://dash.cloudflare.com) | Plan gratuito, para publicar la página |
| **Mercado Pago** | [mercadopago.cl](https://www.mercadopago.cl) | Tu cuenta personal sirve: las pruebas se hacen con cuentas de prueba |

### A.4 El código

1. Descarga **`retelada-completo-v0.7.zip`**.
2. Descomprímelo en **Documentos** (no en Descargas: ahí los programas a veces tienen problemas de permisos).
   Te queda una carpeta `Documentos\retelada`.
3. Abre VS Code → **File → Open Folder** → elige esa carpeta `retelada`.
4. En el panel de la izquierda debes ver las carpetas `src`, `supabase`, `docs`, `ml`, `public` y `scripts`.

---

# Parte B — Base de datos en Supabase (40 min)

### B.1 Crear el proyecto

1. Entra a [supabase.com](https://supabase.com) → **New project**.
2. Datos:
   - **Name:** `retelada`
   - **Database Password:** genera una y **guárdala** (la vas a necesitar en la parte J; no se puede volver a ver).
   - **Region:** `West US (Oregon)` o `South America (São Paulo)`. Cualquiera sirve; después **no se puede cambiar**.
3. **Create new project** y espera 1 o 2 minutos.

> **Si ya tienes un proyecto creado**, sáltate este punto y ejecuta esta consulta en el **SQL Editor** para saber
> qué scripts te faltan:
> ```sql
> select
>   to_regclass('public.usuario') is not null                                            as s01,
>   to_regprocedure('buscar_lotes(double precision,double precision,integer)') is not null as s02,
>   to_regprocedure('sugerir_precio(formato_lote,tipo_textil,calidad_lote,numeric,temporada_lote,boolean)') is not null as s03,
>   exists (select 1 from modelo_precio where activo)                                    as s04,
>   to_regprocedure('calcular_comision(integer)') is not null                            as s05,
>   to_regprocedure('reservar_lote(uuid)') is not null                                   as s06,
>   to_regprocedure('enviar_mensaje(uuid,text)') is not null                             as s07,
>   to_regprocedure('pago_resolver_mp(text,text,boolean,integer,text,text)') is not null as s08,
>   exists (select 1 from pg_enum where enumlabel = 'plus')                              as s09,
>   to_regclass('public.plan') is not null                                               as s10,
>   to_regprocedure('calificar(uuid,smallint,text)') is not null                         as s11;
> ```
> Cada columna en **true** ya está instalada: sáltala en el punto B.2.

### B.2 Ejecutar los scripts

Supabase → menú de la izquierda → **SQL Editor**.

Para **cada** archivo de la tabla, en este orden exacto:

1. Presiona **+** (*New query*) para abrir una consulta **nueva**.
2. En VS Code abre el archivo, selecciona todo con **Ctrl+A** y copia con **Ctrl+C**.
3. Pega en Supabase y presiona **Run** (o Ctrl+Enter).
4. Espera a que diga **Success**. Si aparece un aviso sobre RLS, elige **"Run and enable RLS"**.

| # | Archivo | Qué instala |
|---|---|---|
| 1 | `supabase/01_esquema.sql` | Las 17 tablas, los tipos y las restricciones |
| 2 | `supabase/02_seguridad_y_funciones.sql` | Seguridad (RLS), publicar un lote, búsqueda en el mapa, carpetas de fotos |
| 3 | `supabase/03_estimador_precio.sql` | Estimador de precio (núcleo 4) |
| 4 | `supabase/04_datos_y_modelo_v1.sql` | Los 130 precios de referencia y el modelo entrenado |
| 5 | `supabase/05_cargo_y_credito.sql` | Cargo de 4 % (mín. $1.500, tope $5.000), crédito, estado "no concretada" |
| 6 | `supabase/06_reserva_y_pago.sql` | Reservas, código de retiro, funciones de pago |
| 7 | `supabase/07_mensajes_reclamos_recomendador.sql` | Mensajes, reclamos y recomendador (núcleo 3) |
| 8 | `supabase/08_mercado_pago.sql` | Adapta los pagos a Mercado Pago |
| 9 | `supabase/09_planes_nivel.sql` | ⚠️ **Va SOLO, en su propia consulta** |
| 10 | `supabase/10_planes.sql` | Planes Básico, Plus y Premium. En una consulta **nueva** |
| 11 | `supabase/11_calificaciones_y_reportes.sql` | Calificaciones mutuas y reportes |
| 12 | `supabase/12_notificaciones.sql` | Avisos push (RF-11). Antes hay que guardar dos secretos en Vault: ver `docs/NOTIFICACIONES.md` |
| 13 | `supabase/13_metricas.sql` | Panel de métricas del administrador (RF-19) |

> **El error más común** es ejecutar el 09 y el 10 juntos. PostgreSQL no permite usar un valor nuevo de una lista
> en la misma consulta donde se creó. Si te pasa, simplemente ejecuta el 10 solo en una consulta nueva.
>
> Si un script falla, **no sigas con el siguiente**: copia el mensaje de error completo y pásalo al chat de desarrollo.

### B.3 Configurar el inicio de sesión

1. **Authentication → Sign In / Providers → Email**: **desactiva "Confirm email"** mientras desarrollas.
   (El correo gratuito de Supabase manda muy pocos mensajes por hora y se bloquea al hacer pruebas. En la parte K
   lo vuelves a activar.)
2. **Authentication → URL Configuration**:
   - **Site URL:** `http://localhost:5173`
   - **Redirect URLs:** agrega `http://localhost:5173/**`

   El `/**` del final es obligatorio: sin él, los enlaces de confirmación y recuperación no funcionan.

### B.4 Copiar las claves

Botón **Connect** (arriba) o **Project Settings → API Keys**. Copia dos cosas:

- La **Project URL**: `https://xxxxx.supabase.co`
- La clave **publishable** (o *anon*): empieza con `sb_publishable_…` o `eyJ…`

> ⚠️ **Nunca** uses la clave **secret** / **service_role** (`sb_secret_…`) en la página ni la subas a GitHub.
> Esa clave salta todas las reglas de seguridad.

**Verificación de la parte B** (en el SQL Editor):

- [ ] La consulta de B.1 devuelve las **11 columnas en true**.
- [ ] El cargo de servicio:
  ```sql
  select m, calcular_comision(m) from unnest(array[10000, 80000, 600000]) m;
  ```
  Debe dar **1500, 3200 y 5000**.
- [ ] Los planes:
  ```sql
  select codigo, nombre, precio_mensual from plan order by orden;
  ```
  Deben salir Básico, Plus y Premium (los dos últimos sin precio: es lo correcto por ahora).

---

# Parte C — Hacerla andar en tu computador (20 min)

1. En VS Code, con la carpeta `retelada` abierta, abre la terminal (**Terminal → New Terminal**) y ejecuta:

   ```
   npm install
   ```

   Demora 1 o 2 minutos y crea la carpeta `node_modules`.

2. Crea el archivo de configuración. En la terminal:

   ```
   copy .env.example .env
   ```

   (En Mac o Linux: `cp .env.example .env`.)

3. Abre el archivo **`.env`** en VS Code y déjalo **exactamente** con estas dos líneas, con tus valores de B.4:

   ```
   VITE_SUPABASE_URL=https://xxxxx.supabase.co
   VITE_SUPABASE_KEY=sb_publishable_xxxxxxxxxxxx
   ```

   Sin comillas, sin espacios alrededor del `=` y sin líneas de más. Si copiaste todo el texto de la ventana
   *Connect* de Supabase, bórralo y deja solo estas dos líneas.

4. Levanta la página:

   ```
   npm run dev
   ```

   Abre <http://localhost:5173>.

**Verificación:**

- [ ] Se ve la portada de Retelada con el botón "Ver lotes cerca".
- [ ] En **Buscar lotes** aparece el mapa de La Pintana (vacío todavía).
- [ ] Arriba a la derecha están los botones **A−**, **A+** y el de sol/luna, y el tema se mantiene al recargar.

> Mientras `npm run dev` esté corriendo, esa terminal queda ocupada. Para usar otros comandos abre una segunda
> terminal con el botón **+**. Para detenerla: **Ctrl + C**.

---

# Parte D — Crear las cuentas (15 min)

Vas a necesitar tres: **admin**, **vendedor** y **comprador**. Usa tres correos distintos (sirve el truco de
`tucorreo+admin@gmail.com`, `tucorreo+vende@gmail.com`, etc., que llegan todos a tu casilla).

1. **Admin:** en la página, **Crear cuenta** → regístrate (cualquier rol). Luego, en el **SQL Editor** de Supabase:

   ```sql
   update usuario set rol = 'admin', tipo_actor = 'administracion' where email = 'tucorreo+admin@gmail.com';
   ```

   Cierra sesión en la página y vuelve a entrar: ahora aparece el menú **Administración**.

   > Nadie puede registrarse como administrador desde la web: es una regla de seguridad de la base de datos.

2. **Vendedor:** crea otra cuenta eligiendo rol **vendedor** y un tipo de actor (almacén, feria, vecino…).

3. **Comprador:** crea una tercera con rol **comprador**. Al registrarte te pregunta qué buscas (tipos de textil,
   tallas y precio máximo por kilo): **complétalo**, porque eso alimenta el recomendador.

4. **Publica lotes de prueba.** Con la cuenta de vendedor, publica 3 o 4 lotes (con fotos, peso, precio y marcando
   el punto de retiro en el mapa). Con la cuenta de admin, apruébalos en **Administración → Lotes por revisar**.

**Verificación:**

- [ ] Los lotes aprobados aparecen en el mapa.
- [ ] Al publicar, se muestra el **precio sugerido** por kilo con su rango.
- [ ] El admin ve el documento de respaldo del origen y puede "Aprobar y verificar" solo si el lote lo trae.

> **Consejo:** usa dos navegadores distintos (o uno normal y otro de incógnito) para tener dos sesiones abiertas a
> la vez y no andar cerrando sesión todo el rato.

---

# Parte E — Mercado Pago (50 min)

Retelada cobra el **cargo de reserva** (4 %, mínimo $1.500, tope $5.000) con Mercado Pago Checkout Pro. El valor
del lote **no** pasa por la plataforma: se paga directo al vendedor al retirar.

### E.1 Crear la aplicación y las cuentas de prueba

1. Entra a [mercadopago.cl/developers](https://www.mercadopago.cl/developers) con tu cuenta personal →
   **Tus integraciones → Crear aplicación**.
   - Tipo: *Pagos online* → **Checkout Pro**. Nombre: `Retelada`.
2. Dentro de la aplicación → **Cuentas de prueba** → crea **dos**, país **Chile**:
   - una **Vendedor**,
   - una **Comprador**, con saldo (por ejemplo $100.000).

   Anota usuario y contraseña de cada una en un lugar seguro (**nunca** en GitHub).
3. Abre una **ventana de incógnito** y entra a mercadopago.cl/developers con la cuenta de prueba **Vendedor**.
4. Ahí crea **otra aplicación** (Checkout Pro) y copia su **Access Token** (`APP_USR-…`).
   Ese es el token que usará Retelada: cobra "a nombre" de la cuenta de prueba vendedor.

### E.2 Instalar la Edge Function

1. Supabase → **Edge Functions → Deploy a new function → Via Editor**.
2. Nombre exacto: **`mercadopago`** (en minúsculas, sin espacios).
3. Borra el código de ejemplo, pega **todo** el contenido de `supabase/functions/mercadopago/index.ts` y presiona
   **Deploy**.
4. En los ajustes de la función, **desactiva "Verify JWT"** y guarda.

   > Esto es obligatorio: Mercado Pago llama a la función sin sesión iniciada. Si queda activado, los pagos nunca
   > se confirman y aparece el error "Missing authorization header".

5. **Edge Functions → Secrets** → agrega:

   | Nombre | Valor |
   |---|---|
   | `SITE_URL` | `http://localhost:5173` por ahora, **sin `/` al final**. En la parte I lo cambias por el link de Cloudflare |
   | `MP_ACCESS_TOKEN` | El Access Token `APP_USR-…` de E.1 punto 4 |
   | `MP_WEBHOOK_SECRET` | Lo obtienes en E.3 |

   > `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` ya vienen incluidos: no los agregues.
   >
   > Sí hay que agregar **`SB_SECRET_KEY`**, con la clave `sb_secret_…` de Project Settings → API Keys.
   > Sin ella, si el proyecto usa las llaves nuevas, al pagar sale "Debes iniciar sesión" aunque la sesión
   > esté iniciada: la función no logra identificar al usuario.

### E.3 Configurar el aviso de pagos (webhook)

1. En la ventana de incógnito (cuenta de prueba **Vendedor**) → tu aplicación → **Webhooks → Configurar notificaciones**.
2. En **modo de prueba**, pon la URL:

   ```
   https://<tu-proyecto>.supabase.co/functions/v1/mercadopago/webhook
   ```

   (`<tu-proyecto>` es lo mismo que está en tu `VITE_SUPABASE_URL`.)

3. Evento: marca solo **Pagos**. Guarda.
4. Copia la **clave secreta** que te muestra y guárdala como `MP_WEBHOOK_SECRET` en los Secrets de Supabase (E.2).

**Verificación:**

- [ ] Si la pantalla del webhook ofrece **"Simular notificación"**, úsala: en Supabase → Edge Functions →
      `mercadopago` → **Logs** debe aparecer una llamada a `/webhook`. Que responda "pago no disponible" es normal,
      porque el pago simulado no existe de verdad.

---

# Parte F — Precios de los planes (5 min)

Los planes Plus y Premium vienen **sin precio**, porque el equipo todavía no los define. Mientras tanto aparecen
como "Precio por definir" y no se pueden contratar.

Para probar, entra como **admin** → **Administración → Planes** → pon precios de prueba (Plus `1000`, Premium
`2000`) y guarda. Cuando definan los reales, se cambian en la misma pantalla, sin tocar código.

Ahí mismo puedes ajustar todos los beneficios: radio de búsqueda, reservas simultáneas, horas de espera para ver
lotes nuevos, si ve el precio de referencia, prioridad en reclamos e insignia.

---

# Parte G — Probar todo en local (60 min)

Con `npm run dev` corriendo y las tres cuentas listas. Para pagar, inicia sesión en el checkout de Mercado Pago con
la **cuenta de prueba Comprador** y paga con su saldo. **No uses tu cuenta real.**

### G.1 Reserva y pago (15 min) — comprador

- [ ] Reserva un lote → se abre Mercado Pago → paga → vuelves a **"Pago aprobado"**.
- [ ] En **Mis reservas** aparecen el **código de 6 dígitos**, la dirección exacta y el teléfono del vendedor.
- [ ] En Supabase → Edge Functions → `mercadopago` → **Logs** aparece la llamada a `/webhook` con un `resultado`.
      Si no aparece, revisa la URL del webhook (E.3).
- [ ] Reserva otro lote y **sal del checkout sin pagar** → "Pago anulado", y en Mis reservas sigue el botón **Pagar**.
- [ ] Con el plan Básico, intenta reservar un segundo lote al mismo tiempo → debe avisar
      *"Con el plan Básico puedes tener 1 reserva vigente a la vez…"*.

### G.2 Entrega, mensajes y calificación (15 min)

- [ ] Comprador y vendedor se escriben en **Mensajes** (Mis reservas / Mi tienda → Reservas recibidas).
- [ ] Como vendedor, en **Mi tienda → Reservas recibidas**, ingresa el código del comprador → "Entrega confirmada"
      y el lote queda vendido.
- [ ] Como comprador aparece **"Calificar a …"**: elige estrellas, escribe un comentario y envía. Debe decir
      *"Se publica cuando la otra parte califique…"*.
- [ ] Como vendedor, califica al comprador. Ahora:
      en el detalle de los lotes de ese vendedor sale **★ 5,0 (1)** junto a su nombre, y al hacer clic en el nombre
      se abre su **perfil público** con el comentario.

### G.3 Reclamo (5 min)

- [ ] Como comprador, en esa reserva presiona **"Reclamar la devolución del cargo"**.
- [ ] Como admin, **Administración → Reclamos** → acógelo **como crédito**.
- [ ] El comprador ve el crédito en Mis reservas y se le descuenta en la siguiente reserva.

### G.4 Reportes (10 min)

- [ ] Como comprador, en el detalle de un lote → **⚑ Reportar esta publicación** → categoría y motivo → enviar.
- [ ] Como admin, **Administración → Reportes**: escribe una resolución y presiona **Descartar**.
- [ ] Reporta otro lote y esta vez presiona **Retirar lote**: sale del mapa y el vendedor lo ve rechazado con el motivo.
- [ ] (Opcional) Suspende una cuenta de prueba: al entrar con ella sale el aviso rojo *"Tu cuenta está suspendida…"*
      y no puede reservar. Reactívala en **Reportes → Resueltos → Reactivar cuenta**.

### G.5 Planes (10 min) — comprador

- [ ] **Planes → Contratar Plus** → paga con la cuenta de prueba → vuelves a Planes con "Pago aprobado" y en el
      menú aparece la insignia **Plus**.
- [ ] Ahora en el detalle del lote ve el **rango de precio de referencia** y en el mapa puede buscar hasta 10 km.

### G.6 Recomendador (5 min)

- [ ] En **Buscar lotes** → "Mis preferencias de búsqueda" → marca un tipo y una talla y guarda: los lotes se
      reordenan, aparece "Afinidad N %" y el selector "Orden: recomendados para ti".
- [ ] Siguen apareciendo **todos** los lotes del radio: el recomendador ordena, no filtra.

---

# Parte H — Subir el código a GitHub (20 min)

### H.1 Configurar Git (una vez)

En la terminal:

```
git config --global user.name "Esteban Marchant"
git config --global user.email "tucorreo@ejemplo.cl"
```

### H.2 Verificar que el `.env` no se suba

```
git status
```

**No** debe aparecer `.env` en la lista (sí puede aparecer `.env.example`). El archivo `.gitignore` ya lo excluye.
Si llegara a aparecer, **detente** y avisa en el chat: esa clave no debe quedar en GitHub.

### H.3 Publicar el repositorio

1. En VS Code, panel **Source Control** (el ícono de las ramas) → **Publish to GitHub**.
2. Elige **Publish to GitHub private repository** con el nombre `retelada`.
3. Para cada cambio futuro: escribe un mensaje en el cuadro **Message** y presiona **Commit & Sync**.

> Si el commit "no pasa" y se abre un archivo llamado `COMMIT_EDITMSG`, es porque el cuadro del mensaje estaba
> vacío. Escribe el mensaje ahí, en la línea 1, y presiona Commit.
>
> Si GitHub rechaza el envío por el archivo `.github/workflows/respaldo-mensual.yml`, cierra sesión de GitHub en
> VS Code (ícono de cuenta, abajo a la izquierda), vuelve a entrar y **acepta el permiso "workflow"**.

---

# Parte I — Publicar en internet con Cloudflare Pages (30 min)

**Por qué Cloudflare y no Vercel:** el plan gratuito de Vercel es solo para uso personal no comercial, y Retelada
cobra un cargo por reserva. Cloudflare Pages es además el servicio declarado en el informe del proyecto.

1. [dash.cloudflare.com](https://dash.cloudflare.com) → **Workers & Pages → Create → Pages → Connect to Git**.
2. Autoriza GitHub con **"Only select repositories"** → elige `retelada`.
3. Configuración de compilación:

   | Campo | Valor |
   |---|---|
   | Framework preset | **Vite** |
   | Build command | `npm run build` |
   | Build output directory | `dist` |

4. **Environment variables** (los mismos valores del `.env`, sin comillas ni espacios):

   | Variable name | Value |
   |---|---|
   | `VITE_SUPABASE_URL` | `https://xxxxx.supabase.co` |
   | `VITE_SUPABASE_KEY` | tu clave `sb_publishable_…` |

   Ojo: *Variable name* es el nombre y *Value* es el valor. Es fácil invertirlos.

5. **Save and Deploy**. En 1 o 2 minutos te da un link tipo `https://retelada.pages.dev`.

6. Supabase → **Authentication → URL Configuration**:
   - **Site URL:** el link de Cloudflare.
   - **Redirect URLs:** agrega `https://<tu-link>.pages.dev/**` (deja también `http://localhost:5173/**`).

7. Supabase → **Edge Functions → Secrets** → cambia **`SITE_URL`** al link de Cloudflare, **sin `/` al final**.

   > Si te saltas este paso, después de pagar el comprador vuelve a la dirección antigua y se queda sin ver el resultado.

**Verificación:**

- [ ] Abre el link **desde el celular**, inicia sesión y busca lotes.
- [ ] Entra directo a `https://<tu-link>.pages.dev/mapa` y recarga con F5: no debe salir error 404.
- [ ] Haz una reserva y paga: al terminar debe volver al link de **Cloudflare**.
- [ ] Si en el log de compilación aparece una advertencia de **"infinite loop"** por `_redirects`, es una advertencia
      y no un error: el sitio funciona igual.

8. Avísale el link nuevo a Sebastián para el informe. Si tenías algo en Vercel, bórralo (Settings → *Delete Project*).

---

# Parte I.2 — Captcha en los formularios de cuenta (15 min)

**Por qué:** sin captcha, cualquiera puede crear cuentas de forma automatizada contra la API de Supabase, sin
siquiera abrir la página.

1. [dash.cloudflare.com](https://dash.cloudflare.com) → **Turnstile** (en el menú, bajo *Application security*) →
   **Add widget manually**.
2. Nombre: `Retelada`. **Widget Mode: Managed**.
3. **Hostnames:** agrega `retelada.pages.dev` y además `pages.dev`. El segundo es para que el captcha también
   funcione en los despliegues de vista previa, que usan subdominios con un código delante. Si falta, el captcha
   falla en las vistas previas aunque funcione en producción. `localhost` viene permitido de fábrica.
4. Al crear el widget te muestra dos claves:

   | Clave | Dónde va | ¿Es secreta? |
   |---|---|---|
   | **Site key** | Variable `VITE_TURNSTILE_SITE_KEY` en Cloudflare Pages y en tu `.env` | No. Viaja en el JavaScript |
   | **Secret key** | Supabase → Authentication → Attack Protection | **Sí.** Nunca en el repositorio |

5. Supabase → **Authentication → Attack Protection** → activa **Enable CAPTCHA protection**, proveedor
   **Turnstile by Cloudflare**, y pega la *secret key*. Guarda.
6. Cloudflare Pages → proyecto `retelada` → **Settings → Variables and secrets** → agrega
   `VITE_TURNSTILE_SITE_KEY` con la *site key*.
7. **Vuelve a desplegar** (Deployments → *Retry deployment* en el último, o haz cualquier push). Las variables se
   leen al compilar: si no redespliegas, el sitio sigue sin captcha.

**Verificación:**

- [ ] Abre `/registro`: debe aparecer el recuadro de verificación sobre el botón de crear cuenta.
- [ ] Crea una cuenta de prueba: debe funcionar igual que antes.
- [ ] Entra a `/ingresar` y comprueba que el recuadro también aparece ahí.
- [ ] Si sale "No pudimos verificar que eres una persona", revisa que la *secret key* de Supabase corresponda al
      mismo widget que la *site key*, y que el hostname esté en la lista del widget.

**Si el ingreso deja de funcionar más adelante.** Para recuperar el acceso de inmediato: Supabase → Authentication →
Attack Protection → apaga *Enable CAPTCHA protection* y pulsa **Save changes**. Después revisa la *secret key*: si
alguien la rotó en Cloudflare y no se actualizó en Supabase, el ingreso falla **unas horas después** de la rotación,
porque Cloudflare mantiene válida la clave anterior un rato. Rota la clave y pégala en Supabase en la misma pasada.

---

# Parte J — Respaldo mensual automático (15 min)

Guarda una copia cifrada de la base de datos y de las fotos, fuera de Supabase, todos los meses. El detalle está en
`docs/RESPALDO.md`.

1. GitHub → repositorio `retelada` → **Settings → Secrets and variables → Actions → New repository secret**.
   Crea los cuatro:

   | Nombre | De dónde sale |
   |---|---|
   | `SUPABASE_DB_URL` | Supabase → **Connect** → *Session pooler* → copia la URI y reemplaza `[YOUR-PASSWORD]` por la contraseña de la base de datos (la de B.1) |
   | `SUPABASE_URL` | El mismo valor de `VITE_SUPABASE_URL` |
   | `SUPABASE_SERVICE_ROLE_KEY` | Supabase → Project Settings → API Keys → la clave **secreta** (`sb_secret_…`) |
   | `RESPALDO_CLAVE` | Una frase larga que inventen. **Guárdenla los dos fuera de GitHub**: sin ella el respaldo no se puede abrir |

2. Pestaña **Actions → Respaldo mensual → Run workflow**.

**Verificación:**

- [ ] Termina en verde y en **Releases** aparece un archivo `retelada-respaldo-….tar.gz.gpg`.
- [ ] Si falla, copia el paso que salió en rojo y pásalo al chat de desarrollo.

---

# Parte K — Antes del release (1 y 2 de diciembre, 30 min)

- [ ] **Plan Pro de Supabase:** decidir con Sebastián si activarlo (Organization → Billing, US$25/mes). El plan
      gratuito **pausa el proyecto tras 7 días sin uso** y no tiene respaldos automáticos. Si siguen en el gratuito,
      entra a la página el día antes de cada presentación.
- [ ] Supabase → Authentication → Email: **volver a activar "Confirm email"**.
- [ ] Crear las cuentas de demo definitivas y guardar sus contraseñas en un lugar seguro.
- [ ] Publicar 5 o 6 lotes de ejemplo con fotos reales y aprobarlos.
- [ ] Definir los precios reales de Plus y Premium y ponerlos en **Administración → Planes**.
- [ ] Recorrer el flujo completo desde el celular: registro → publicar → aprobar → buscar → reservar → pagar →
      retirar con código → calificar.
- [ ] Confirmar que el `.env` no está en GitHub:
  ```
  git ls-files | findstr env
  ```
  Solo debe aparecer `.env.example`.
- [ ] Pasarle a Sebastián capturas de cada pantalla para el informe y la presentación.

---

# Problemas frecuentes

| Síntoma | Causa | Solución |
|---|---|---|
| `npm` no se reconoce / "ejecución de scripts deshabilitada" | PowerShell bloquea scripts | Parte A.2 |
| `git` no se reconoce | Git recién instalado | Reinicia VS Code; si sigue, reinicia el computador |
| La página carga en blanco o dice "Sin conexión con el servidor" | `.env` mal escrito | Deja solo las dos líneas `VITE_…`, sin comillas (parte C.3) y reinicia `npm run dev` |
| Script 10 falla con "unsafe use of new value" | Se ejecutaron el 09 y el 10 juntos | Ejecuta el 10 solo, en una consulta nueva |
| "permission denied for function …" en la página | Falta un script | Ejecuta la consulta de B.1 y revisa cuál quedó en false |
| Al volver de Mercado Pago: 401 o "Missing authorization header" | "Verify JWT" está activado | Parte E.2, punto 4 |
| Pagué pero la reserva sigue pendiente | El aviso del webhook no llega | Revisa la URL (E.3) y los Logs de la función. En Mis reservas usa **"Ya pagué, revisar"** |
| Después de pagar vuelve a localhost estando en internet | `SITE_URL` desactualizado | Parte I, punto 7 |
| "Falta configurar SITE_URL o MP_ACCESS_TOKEN" | Faltan secretos | Parte E.2, punto 5 |
| El enlace de confirmación de correo no funciona | Falta el `/**` en Redirect URLs | Parte B.3 |
| "Aprobar y verificar" aparece deshabilitado | El lote no trae documento de respaldo | Es correcto: usa "Aprobar sin verificar" |
| Al comprador Básico no le aparecen los lotes recién aprobados | Acceso anticipado: los ve 4 h después | Es el comportamiento esperado. Se ajusta en Administración → Planes |
| El proyecto de Supabase aparece pausado | 7 días sin uso en el plan gratuito | *Restore project* en el panel. Entra a la página una vez por semana |

---

# Qué trae la carpeta

```
retelada/
├── supabase/      los 11 scripts SQL, en orden, y la Edge Function de Mercado Pago
├── src/           el código de la página (React)
├── ml/            el estimador de precio: notebook de Colab y dataset
├── docs/          esta guía, el respaldo, los planes y los cambios para el informe
├── scripts/       descarga de fotos para el respaldo mensual
├── .github/       el respaldo mensual automático
├── public/        ícono y rutas
├── .env.example   plantilla de configuración (el .env real no se sube nunca)
└── README.md      resumen técnico de todo
```

**Documentos útiles dentro de `docs/`:**

- `GUIA-IMPLEMENTACION.md` — versión corta de esta guía, para quien ya tiene la página andando.
- `CAMBIOS-INFORME.md` — todo lo que cambió respecto al informe (para Sebastián).
- `PLANES.md` — detalle de los planes Básico, Plus y Premium.
- `RESPALDO.md` — política de respaldo y cómo restaurar una copia.

**Lo que quedó fuera del MVP:** anuncios segmentados (RF-06), evidencia fotográfica en los reclamos,
notificaciones por correo y renovación automática de los planes.
