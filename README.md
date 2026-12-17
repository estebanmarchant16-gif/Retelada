# Retelada — plataforma web

Marketplace geolocalizado de textiles de segunda mano (fardos y lotes por kilo). Piloto en La Pintana.
Proyecto de Título INACAP (TIHI84).

**Stack:** React 18 + Vite · Supabase (PostgreSQL + PostGIS, Auth, Storage) · Leaflet + OpenStreetMap ·
publicación en Cloudflare Pages.

## Qué funciona (v0.7)

| Módulo | Estado |
|---|---|
| Registro con rol (comprador / vendedor) y tipo de actor; perfil declarado del comprador (tipos, tallas, precio máx.) | ✅ |
| Ingreso, cierre de sesión, recuperar contraseña, confirmación de correo | ✅ |
| Publicar lote: umbral de peso por formato, 1–6 fotos (se reducen a 1600 px), atributos para el recomendador, origen con respaldo, punto de retiro en mapa | ✅ |
| Ubicación pública desplazada 60–120 m **en el servidor**; dirección exacta en tabla privada | ✅ |
| Búsqueda por distancia con PostGIS (`buscar_lotes`) + filtros por formato, tipo, calidad y verificación | ✅ |
| Detalle del lote con cargo de reserva (4 %, mínimo $1.500, tope $5.000) | ✅ |
| Mi tienda: indicadores, pausar / reactivar / retirar / renovar 72 h | ✅ |
| Admin: aprobar y verificar / aprobar sin verificar / rechazar con motivo; verificar vendedores | ✅ |
| **Reserva del lote**: cargo calculado, crédito aplicado, código de retiro, dirección exacta al pagar, confirmar entrega, cancelar, "no concretada" | ✅ |
| **Pago del cargo con Mercado Pago** (Checkout Pro, cuentas de prueba), con webhook firmado, consulta por API y devolución automática | ✅ integración |
| **Tema claro / oscuro y tamaño de letra** (A− / A+), guardados en el navegador | ✅ |
| **Mensajes** entre comprador y vendedor de una reserva pagada | ✅ |
| **Reclamos**: el comprador reclama dentro del plazo; el admin acoge (crédito o devolución por Mercado Pago) o rechaza | ✅ |
| **Recomendador (núcleo 3)**: ordena los lotes por afinidad con el perfil del comprador, sin filtrar | ✅ v1 |
| **Respaldo mensual** cifrado de base de datos y archivos (GitHub Actions) | ✅ falta configurar secretos |
| **Planes de comprador** Básico (gratis), Plus y Premium: precios y beneficios editables por el admin, pago por Mercado Pago, beneficios aplicados en la base de datos | ✅ precios por definir |
| **Calificaciones mutuas** (RF-08): 1–5 estrellas y comentario tras el retiro, a ciegas, reputación del vendedor y perfil público | ✅ |
| **Reportes** (RF-14, RN-03): de lotes y usuarios; 3 reportes sacan el lote del mapa; el admin descarta, retira el lote o suspende la cuenta | ✅ |
| Anuncios segmentados | ⏳ fuera del MVP |
| **Precio sugerido (núcleo 4)**: sugerencia por kg con rango y nivel de confianza al publicar; referencia de mercado en el detalle | ✅ v1 |

> **¿Instalación desde cero?** Sigue `docs/INSTALACION.md`: la guía paso a paso completa (programas, cuentas,
> los 11 scripts, Mercado Pago, publicación y respaldo). Lo de abajo es el resumen técnico.

## 1. Preparar Supabase (una sola vez)

1. **Base de datos.** En el panel de Supabase → **SQL Editor** → *New query*:
   ejecuta los scripts de `supabase/` **en orden, cada uno en su propia query**: `01_esquema.sql`,
   `02_seguridad_y_funciones.sql`, `03_estimador_precio.sql`, `04_datos_y_modelo_v1.sql`, `05_cargo_y_credito.sql`,
   `06_reserva_y_pago.sql`, `07_mensajes_reclamos_recomendador.sql`, `08_mercado_pago.sql`, `09_planes_nivel.sql`
   (**solo**, en una query aparte), `10_planes.sql` y `11_calificaciones_y_reportes.sql`.
   Deben terminar con "Success".
2. **Correo de confirmación.** En **Authentication → Sign In / Providers → Email**:
   - Durante el desarrollo conviene **desactivar "Confirm email"**: el correo gratuito de Supabase
     envía muy pocos correos por hora y se bloquea rápido al hacer pruebas.
   - Antes de la demo final, vuelvan a activarlo.
3. **URL del sitio.** En **Authentication → URL Configuration**:
   - *Site URL*: `http://localhost:5173` mientras desarrollan; después, la URL de Cloudflare Pages.
   - *Redirect URLs*: agrega ambas (`http://localhost:5173/**` y la dirección pública del sitio con `/**` al final).
4. **Claves.** Botón **Connect** (arriba) o **Project Settings → API Keys**: copia la *Project URL*
   y la clave **publishable** (o *anon*). Nunca uses la *secret* / *service_role* en la web.

Los buckets de fotos (`fotos-lotes`, público) y respaldos (`respaldos`, privado) los crea el script 02.

## 2. Ejecutar en el computador

Requisito: [Node.js 20 o superior](https://nodejs.org).

```bash
npm install
cp .env.example .env        # en Windows: copy .env.example .env
```

Completa `.env` con la URL y la clave del paso 1.4, y luego:

```bash
npm run dev                 # abre http://localhost:5173
```

## 3. Crear el usuario administrador

Nadie puede registrarse como admin desde la web. Regístrate normalmente y en el **SQL Editor** ejecuta:

```sql
update usuario set rol = 'admin', tipo_actor = 'administracion' where email = 'tu-correo@ejemplo.cl';
```

Cierra sesión y vuelve a entrar: aparece el menú **Administración**.

## 4. Publicar en internet: Cloudflare Pages

Se usa **Cloudflare Pages (plan gratuito)** porque permite uso comercial. El plan Hobby de Vercel es solo para uso
personal no comercial, y Retelada cobra un cargo por reserva. Es además el servicio declarado en el informe del
proyecto (punto 9.6 y Figuras 19 y 20), de modo que el repositorio y el informe digan lo mismo.

1. En <https://dash.cloudflare.com> → **Workers & Pages → Create → Pages → Connect to Git** → elige
   `EstebanM-64/retelada` (autoriza la app de Cloudflare en GitHub solo para ese repositorio).
2. Configuración de compilación: *Framework preset* **Vite**, comando `npm run build`, directorio de salida `dist`.
3. *Environment variables*: `VITE_SUPABASE_URL` y `VITE_SUPABASE_KEY` (los mismos valores del `.env`). Se leen al
   compilar, así que un cambio exige volver a publicar.
4. **Save and Deploy**. Queda en `https://<nombre>.pages.dev`; cada push a `main` vuelve a publicar, y cada rama o
   pull request obtiene su propia dirección de vista previa (el ambiente de pruebas que declara el informe).
5. Supabase → **Authentication → URL Configuration**: cambia la *Site URL* al dominio `.pages.dev` y agrega
   `https://<nombre>.pages.dev/**` a *Redirect URLs* (deja `http://localhost:5173/**`).
6. Supabase → **Edge Functions → Secrets** → cambia **`SITE_URL`** a la dirección nueva, **sin `/` al final**. Si no,
   después de pagar el comprador vuelve a la dirección antigua.
7. Prueba el flujo completo (registro, publicar, aprobar, mapa, reserva y pago) y recién entonces elimina el proyecto
   en Vercel.

Rutas de la aplicación: `public/_redirects` (`/*  /index.html  200`) hace que `/mapa`, `/mi-tienda` o `/lote/<id>`
funcionen al entrar directo o al recargar. Si el log de compilación advierte de un *infinite loop* por esa regla, es
una advertencia y no un error: Pages sirve igual `index.html` para cualquier ruta cuando el sitio no tiene `404.html`.

## 5. Captcha en los formularios de cuenta (Cloudflare Turnstile)

Protege registro, ingreso y recuperación de contraseña contra registros automatizados. Supabase valida el token en
el servidor, así que no basta con quitar el widget del navegador para saltárselo.

1. En <https://dash.cloudflare.com> → **Turnstile → Add widget manually**. Nombre: `Retelada`. Modo: **Managed**.
2. En *Hostnames* agrega `retelada.pages.dev`. **Agrega también `pages.dev`** si quieres que el captcha funcione en
   los despliegues de vista previa, que viven en subdominios como `a1b2c3d4.retelada.pages.dev`: Turnstile valida el
   nombre de host, y un hostname que no esté en la lista hace fallar la verificación. `localhost` ya está permitido.
3. Copia las dos claves. La **site key** es pública y va en el código; la **secret key** no sale de Supabase.
4. Supabase → **Authentication → Attack Protection** → activa *Enable CAPTCHA protection*, elige
   **Turnstile by Cloudflare** y pega la secret key.
5. Cloudflare Pages → el proyecto → **Settings → Variables and secrets** → agrega `VITE_TURNSTILE_SITE_KEY` con la
   site key, y vuelve a desplegar (las variables se leen al compilar).
6. En local, agrega la misma variable a tu `.env`. Para probar sin depender de la red, Cloudflare publica una clave
   que siempre aprueba: `1x00000000000000000000AA`.

Si `VITE_TURNSTILE_SITE_KEY` queda vacía, el widget no se dibuja y los formularios no envían token. Eso sirve para
desarrollo, pero si el captcha está activado en Supabase las llamadas serán rechazadas: o se configuran ambos lados,
o ninguno.

### Si el ingreso falla con "No pudimos verificar que eres una persona"

Mira primero el recuadro de Cloudflare en el formulario:

- **Dice "¡Operación exitosa!" y aun así falla.** El navegador obtuvo el token, pero Supabase no pudo validarlo: la
  *secret key* guardada en Supabase no corresponde al widget. En la consola del navegador el error aparece como
  `captcha protection: request disallowed (invalid-input-secret)`.
- **Dice "Clave de sitio no válida".** El valor de `VITE_TURNSTILE_SITE_KEY` no corresponde al widget, o se desplegó
  sin esa variable.

**Para recuperar el acceso ahora:** Supabase → Authentication → Attack Protection → apaga *Enable CAPTCHA protection*
y pulsa **Save changes** (sin guardar no surte efecto). El ingreso vuelve a funcionar en segundos, sin desplegar nada.

**Para arreglarlo:** en Cloudflare, Turnstile → el widget → **Rotate Secret Key**, copia la clave nueva y pégala de
inmediato en Supabase, en la misma pasada. Vuelve a activar la protección y guarda.

> **Rotar la secret key rompe el ingreso unas horas después, no al instante.** Cloudflare mantiene válida la clave
> anterior durante un período de gracia, así que el sitio sigue funcionando un rato y falla después, cuando ya nadie
> relaciona el fallo con la rotación. Cada vez que se rote, hay que actualizarla en Supabase en el mismo momento.
> Cloudflare solo permite rotarla una vez cada 2 horas: conviene hacerlo con los minutos para completar la secuencia.

El *site key* es público y vive en Cloudflare Pages; la *secret key* solo en Supabase. Si cambia el widget cambian
ambas, y hay que actualizar los dos lados.

## Reserva y pago con Mercado Pago (Checkout Pro)

**Por qué Mercado Pago:** credenciales de prueba inmediatas con una cuenta personal, sin contrato comercial para
probar el flujo completo, y una sola cuenta de cobro para la plataforma (Retelada solo cobra el cargo de reserva;
el valor del lote se paga directo al vendedor al retirar, así que no se necesita dividir pagos).

**1. Base de datos:** ejecuta `supabase/06_reserva_y_pago.sql` y luego `supabase/08_mercado_pago.sql` en el SQL Editor.

**2. Credenciales de Mercado Pago (ambiente de prueba):**
- Entra a <https://www.mercadopago.cl/developers> con una cuenta de Mercado Pago → **Tus integraciones → Crear aplicación**
  (producto: *Pagos online* → *Checkout Pro*).
- En la aplicación, **Cuentas de prueba** → crea una cuenta **vendedor** y una **comprador** (país Chile, con saldo).
- Entra a <https://www.mercadopago.cl/developers> **con la cuenta de prueba vendedor** (en otra ventana o navegador),
  crea ahí una aplicación y copia su **Access Token** (empieza con `APP_USR-`). Ese es el que usa la función.
- En esa misma aplicación → **Webhooks**: URL `https://<proyecto>.supabase.co/functions/v1/mercadopago/webhook`,
  evento **Pagos**; copia la **clave secreta** de webhooks.

**3. Edge Function `mercadopago`** (el servidor que habla con Mercado Pago; el navegador nunca ve el token):
- Panel de Supabase → **Edge Functions → Deploy a new function → Via Editor**. Nombre exacto: `mercadopago`.
  Pega todo `supabase/functions/mercadopago/index.ts` y presiona **Deploy**.
- En los ajustes de la función, **desactiva "Verify JWT"** (Mercado Pago llama al webhook y al retorno sin sesión).
- **Edge Functions → Secrets**: `SITE_URL` (dirección pública de la página, sin `/` final), `MP_ACCESS_TOKEN`
  y `MP_WEBHOOK_SECRET`.
- Por terminal: `npx supabase functions deploy mercadopago --no-verify-jwt` y
  `npx supabase secrets set SITE_URL=… MP_ACCESS_TOKEN=… MP_WEBHOOK_SECRET=…`.
- Si antes existía la función `webpay`, bórrala.

**4. Probar:** entra a la página como comprador y reserva; en el checkout paga con la **cuenta de prueba comprador**
(saldo) o con una tarjeta de prueba del país. Nombre del titular **APRO** = aprobado, **OTHE** = rechazado. Los
números de tarjeta de prueba están en Mercado Pago Developers → *Tarjetas de prueba* (sección Chile). No se cobra
dinero real.

**5. Producción:** la cuenta real de Mercado Pago de Retelada debe estar verificada; se reemplazan `MP_ACCESS_TOKEN`
y `MP_WEBHOOK_SECRET` por los de producción. El código no cambia. Mercado Pago cobra una comisión por cobro
(revisar la tarifa vigente de Checkout Pro en Chile).

**Cómo se mantiene la consistencia con la pasarela** (sección 5 del traspaso del informe):
1. Cada intento de pago tiene su propia `external_reference`; el id del pago de Mercado Pago es único en la base.
2. Nunca se confía en el aviso ni en los parámetros del retorno: el estado se lee de la API de pagos. Si la
   pasarela no responde, la reserva queda pendiente y bloqueada hasta resolverla.
3. Un pago aprobado se completa en diferido aunque el aviso llegue tarde (webhook, retorno, "Ya pagué, revisar" o
   `/conciliar`). Si la reserva ya no existe, el pago llega por un monto distinto o está duplicado, se devuelve en
   Mercado Pago con `X-Idempotency-Key` y queda registrado.
4. `binary_mode` evita pagos "pendientes" que dejarían el lote bloqueado; las preferencias expiran a los 15 minutos.

## Mensajes, reclamos y recomendador

Ejecuta `supabase/07_mensajes_reclamos_recomendador.sql` en el SQL Editor (después del 06). No hay que volver a
desplegar la Edge Function.

- **Mensajes:** solo entre el comprador y el vendedor de una reserva pagada, hasta que vence el plazo de reclamo.
  El administrador puede leerlos como evidencia de un reclamo. La pantalla se actualiza cada 10 segundos.
- **Reclamos:** un reclamo por reserva, solo si se retiró o no se concretó (no si el comprador canceló) y dentro del
  plazo. Si el admin lo acoge, el cargo vuelve como crédito o se devuelve por Mercado Pago; si el pago no
  admite la devolución, el admin puede pasarla a crédito.
- **Recomendador:** cada lote y cada comprador se representan como vectores sobre tipo de textil, tallas, calidad,
  formato y temporada. El perfil parte de lo declarado al registrarse y suma 0,5 por cada lote reservado o retirado.
  La afinidad es la similitud coseno ponderada (tipo ×3, tallas ×2), reducida si el precio supera el máximo declarado.
  `buscar_lotes_recomendados` devuelve siempre todos los lotes del radio: ordena, no filtra (RN-11).

## Planes de comprador (v0.6)

1. SQL Editor → ejecuta **solo** `supabase/09_planes_nivel.sql` (agrega el nivel `plus`).
2. En **otra consulta**, ejecuta `supabase/10_planes.sql`.
3. Vuelve a desplegar la Edge Function `mercadopago` con el `index.ts` nuevo (ruta `/suscribir`). Secretos sin cambios.
4. Administración → **Planes**: escribe el precio de Plus y de Premium. Mientras el precio esté vacío, el plan se
   muestra como "Precio por definir" y no se puede contratar.

| Beneficio (editable) | Básico | Plus | Premium | Dónde se aplica |
|---|---|---|---|---|
| Radio máximo de búsqueda | 5 km | 10 km | 20 km | `buscar_lotes` |
| Reservas vigentes a la vez | 1 | 3 | 6 | `reservar_lote` |
| Espera para ver y reservar lotes nuevos | 4 h | 1 h | 0 h | `buscar_lotes` y `reservar_lote` |
| Precio de referencia de mercado (núcleo 4) | — | ✓ | ✓ | `v_lote`, `sugerir_precio` (columnas cerradas en la tabla) |
| Prioridad de reclamos | 0 | 1 | 2 | orden de `reclamos_admin` |
| Insignia visible para el vendedor | — | ✓ | ✓ | `insignias_compradores` |

- Solo cuentas de **comprador** (decisión del equipo). El cargo de reserva no cambia con el plan.
- Pago único por período (30 días), sin renovación automática. Pagar otra vez el mismo plan suma días al final;
  subir de plan empieza de inmediato y los días del plan menor se corren para después. No se puede bajar de plan
  mientras el superior esté vigente.
- El plan vigente se calcula desde `suscripcion` por fecha; `/conciliar` resuelve pagos sin aviso, devuelve cobros
  duplicados o con monto distinto y vence suscripciones (opcional: `pg_cron`, al final del script 10).

## Calificaciones y reportes (v0.7)

Ejecuta `supabase/11_calificaciones_y_reportes.sql` en el SQL Editor (después del 10). No hay que tocar la Edge Function.

- **Calificaciones (RF-08):** comprador y vendedor se califican de 1 a 5 estrellas (comentario opcional) cuando el
  retiro se concretó, hasta 14 días después. Una por parte, sin edición. Son **a ciegas**: cada una se publica cuando
  ambas partes calificaron o al vencer el plazo, para evitar represalias. La reputación del vendedor aparece en el
  detalle del lote y en su perfil público (`/vendedor/:id`); la del comprador la ve el vendedor en sus reservas.
- **Reportes (RF-14, RN-03):** cualquier usuario activo reporta un lote o un usuario (categoría + motivo). Un comprador
  solo se puede reportar si hubo una reserva con él. Máximo 10 reportes al día y uno pendiente por objetivo.
  Con **3 personas distintas** reportando un lote publicado, el lote vuelve solo a revisión. En *Administración →
  Reportes* el admin descarta (el lote vuelve al mapa), aprueba sin medidas, retira el lote o suspende la cuenta
  (sus lotes vuelven a revisión). Una cuenta suspendida no puede publicar, reservar, calificar ni reportar.

## Respaldo mensual

`.github/workflows/respaldo-mensual.yml` exporta la base de datos y los archivos, los cifra y los guarda como release
privado del repositorio, conservando 6 meses. Configuración y restauración: `docs/RESPALDO.md`.

## Estimador de precio (núcleo 4)

**Instalarlo en Supabase (una vez):** en el SQL Editor ejecuta `supabase/03_estimador_precio.sql` y luego
`supabase/04_datos_y_modelo_v1.sql` (carga 130 precios de referencia y el modelo v1).

**Cómo funciona:**
- `ml/Retelada_estimador_precio.ipynb` (Colab) entrena una regresión Ridge sobre `log(precio por kg)` con
  formato, tipo, calidad, temporada, marca y peso; la compara contra una línea base (mediana por tipo y calidad)
  validando "dejando una importadora fuera"; calcula el rango (conformal, 80 %) y genera un SQL con los coeficientes.
- La tabla `modelo_precio` guarda cada versión; la función `sugerir_precio` calcula la sugerencia en la base de datos.
- Al publicar se guarda la sugerencia vigente junto al precio elegido; la vista `indicador_sugerencia` mide cuánto
  se alejan los vendedores del sugerido.

**Reentrenar:** agrega filas a `precio_referencia` (avisos con `tipo_precio = pedido`, ventas propias con
`transaccion`), expórtala a CSV desde el Table Editor, súbela al notebook en Colab, ejecútalo y pega el SQL que genera.

## Estructura

```
supabase/
  01_esquema.sql                  tablas, tipos y restricciones (modelo de datos v3)
  02_seguridad_y_funciones.sql    RLS, triggers, crear_publicacion, buscar_lotes, vistas, Storage
  03_estimador_precio.sql         modelo_precio, sugerir_precio, indicador_sugerencia (núcleo 4)
  04_datos_y_modelo_v1.sql        dataset inicial de precios y modelo v1
  05_cargo_y_credito.sql          cargo de servicio 4 % ($1.500–$5.000), crédito, estado no_concretada
  06_reserva_y_pago.sql           reserva, retiro con código, funciones de pago idempotentes
  07_mensajes_reclamos_recomendador.sql   mensajes, reclamos y recomendador (núcleo 3)
  08_mercado_pago.sql             pasarela Mercado Pago: preferencias, pagos por external_reference
  09_planes_nivel.sql             nivel 'plus' (ejecutar solo, antes del 10)
  10_planes.sql                   planes: catálogo, pago, activación, beneficios en el servidor
  11_calificaciones_y_reportes.sql  calificaciones mutuas a ciegas, reputación, reportes y suspensión
  functions/mercadopago/index.ts  Edge Function: Mercado Pago (iniciar, suscribir, webhook, retorno, verificar, conciliar)
scripts/respaldo-storage.mjs      descarga los buckets para el respaldo mensual
.github/workflows/respaldo-mensual.yml   respaldo mensual automático
docs/RESPALDO.md                  política de respaldo y pasos para restaurar
ml/
  Retelada_estimador_precio.ipynb notebook de Colab: entrenamiento, validación y exportación
  precios_referencia_v1.csv       dataset inicial (fuentes y fechas en cada fila)
src/
  supabase.js                     cliente de Supabase y URL de fotos
  context/AuthContext.jsx         sesión + perfil (tabla usuario)
  lib/constantes.js               catálogos, umbrales, cargo de reserva, formatos
  components/                     Layout, mapa, selector de punto, tarjetas, insignias
  pages/                          Inicio, Ingresar, Registro, Mapa, DetalleLote, Vendedor, Publicar, MiTienda, MisReservas, Planes, Admin
```

## Seguridad (cómo se protege cada dato)

- **Row Level Security** en todas las tablas: cada consulta del navegador se filtra según quién la hace.
- Lotes: los visitantes solo ven los `publicada`; el vendedor ve los suyos; el admin, todos.
- `publicacion_retiro` (dirección exacta y respaldo): solo vendedor dueño y admin.
- El vendedor solo puede pausar, reactivar, retirar o renovar; no puede autoaprobarse ni cambiar el precio
  de un lote ya enviado (trigger `proteger_publicacion`).
- El perfil se crea con un trigger al registrarse; el rol `admin` no se puede pedir desde la web, y nadie
  puede cambiarse el rol, el nivel ni la verificación (trigger `proteger_usuario`).
- Un lote solo puede quedar verificado si tiene respaldo y su origen no es "familiar sin documentar"
  (restricción `verificado_requiere_respaldo`).

Supabase muestra un aviso de "Security Definer View" en `vendedor_publico`: es intencional, la vista expone
solo nombre y verificación del vendedor (nunca correo ni teléfono).

## Ojo con el plan gratuito

- El proyecto se **pausa tras 7 días sin uso**. Se reactiva desde el panel (tarda unos minutos):
  háganlo antes de cada demo o presentación.
- Límites: 500 MB de base de datos, 1 GB de archivos y 5 GB de transferencia al mes. Las fotos se reducen
  antes de subirlas (~200–400 KB cada una).
- **Para operar en serio se necesita el plan de pago de Supabase** (US$25/mes por organización): el gratuito se
  suspende por inactividad y no tiene respaldos automáticos. Política comprometida en el informe: respaldo diario
  del proveedor (7 días) + exportación mensual del equipo (base de datos y ambos buckets, 6 meses, cifrada, fuera
  del proveedor). La exportación mensual está pendiente de implementar.


  ## 📄 Licencia y Disponibilidad Comercial

**Copyright © 2026 Esteban Marchant.** Todos los derechos reservados.

El código fuente de **Retelada** está disponible públicamente exclusivamente para **revisión técnica y demostración de portafolio**. No se permite su reproducción, distribución ni despliegue con fines comerciales sin autorización.

💼 **¿Interesado en adquirir este proyecto o solicitar una licencia comercial?**  
Este software está disponible para venta o licenciamiento a empresas. Puedes contactarme directamente en: **estebanmarchant16@gmail.com**

