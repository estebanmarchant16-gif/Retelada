# Avisos push y aplicación instalable

Cubre dos cosas que el informe declara y que se implementaron juntas, porque
una depende de la otra: la aplicación instalable (RNF-06, RNF-09) y los avisos
de eventos de cuenta (RF-11).

El Service Worker es la pieza común. Es el archivo que el navegador deja
corriendo aparte de la página: permite abrir la aplicación sin conexión y es
también el único lugar donde se puede recibir un aviso push cuando la pestaña
está cerrada.

---

## 1. Qué quedó implementado

| Pieza | Archivo | Para qué |
| --- | --- | --- |
| Manifiesto | `public/manifest.webmanifest` | Nombre, iconos y colores con que el sistema instala la aplicación |
| Service Worker | `public/sw.js` | Caché para el modo sin conexión y recepción de los avisos |
| Cliente push | `src/lib/push.js` | Pide el permiso, suscribe el navegador y guarda la suscripción |
| Interfaz | `src/components/Notificaciones.jsx` | Sección *Avisos* dentro de Mi cuenta |
| Base de datos | `supabase/12_notificaciones.sql` | Guarda las suscripciones y dispara los avisos |
| Envío | `supabase/functions/notificar/index.ts` | Firma con VAPID, cifra el contenido y lo entrega |

**Eventos que generan un aviso**

| Evento | A quién le llega | Adónde lleva |
| --- | --- | --- |
| Una reserva queda pagada | Al vendedor del lote | `/mi-tienda` |
| El vendedor confirma el retiro | Al comprador | `/mis-reservas` |
| Mensaje nuevo en una reserva | A la contraparte | `/mis-reservas` |

El tercer caso del RF-11 —avisar al comprador Premium cuando aparece un lote
que calza con sus filtros guardados— **no está implementado**. Requiere evaluar
cada publicación nueva contra las preferencias de todos los compradores
Premium, y se dejó fuera del alcance del piloto.

---

## 2. Dónde se guarda la suscripción

Dentro de `usuario.preferencias`, bajo la clave `push`, como una lista:

    "push": [
      { "endpoint": "https://fcm.googleapis.com/fcm/send/...",
        "keys": { "p256dh": "...", "auth": "..." },
        "alta": "2026-12-07T23:10:00Z" }
    ]

**Por qué ahí y no en una tabla nueva.** El informe declara un modelo de 16
entidades y 149 campos. Agregar una tabla lo dejaría desactualizado, y el
informe ya está entregado. `preferencias` es `jsonb`, ya existe, y su propósito
declarado es guardar lo que el usuario configura: la suscripción calza sin
forzar nada.

Cada navegador produce una suscripción distinta, y el `endpoint` es único: por
eso es una lista y no un valor. El tope es de 5 equipos por persona; al superarlo
se descarta el más antiguo.

---

## 3. Por dónde viaja un aviso

1. Cambia el estado de una transacción (por el aviso de Mercado Pago, por el
   retorno del navegador o por la conciliación).
2. El disparador `avisar_transaccion` lo detecta y llama a `_push_enviar`.
3. `_push_enviar` lee de Vault la URL y la firma, y deja una petición HTTP en
   la cola de `pg_net`. **No espera la respuesta**: la transacción de negocio
   se cierra sin depender del aviso.
4. La Edge Function `notificar` valida la firma, lee las suscripciones de esa
   persona, firma cada mensaje con la clave privada VAPID, lo cifra y lo
   entrega al servicio push del navegador.
5. El Service Worker recibe el mensaje y muestra la notificación.

Si algo de esto falla, **la operación de negocio igual se completa**. Una
reserva pagada nunca se deshace porque el aviso no salió.

---

## 4. Instalación

### 4.1 Generar el par de claves VAPID

En tu equipo, dentro de la carpeta del proyecto:

    node scripts/generar-vapid.mjs

Imprime dos valores. La clave privada se genera en tu computador y no pasa por
ningún servicio de terceros.

### 4.2 Inventar la firma compartida

Es cualquier cadena larga y aleatoria; autentica a la base ante la función.
Sirve, por ejemplo, la que genera este comando:

    node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"

### 4.3 Secretos de la Edge Function

En Supabase → **Edge Functions** → **Secrets**, agrega:

| Nombre | Valor |
| --- | --- |
| `VAPID_KEYS` | El JSON completo que imprimió el script |
| `VAPID_SUBJECT` | `mailto:retelada@gmail.com` |
| `PUSH_SECRET` | La firma del paso 4.2 |

`SB_SECRET_KEY` ya está configurado desde la función de pagos.

### 4.4 Desplegar la función

En Supabase → **Edge Functions** → **Deploy a new function**, nómbrala
`notificar` y pega el contenido de `supabase/functions/notificar/index.ts`.

**Desactiva "Verify JWT"**, igual que en la función de pagos: la base la llama
sin sesión y se autentica con la firma.

### 4.5 Guardar la configuración en Vault

En el **SQL Editor**, reemplazando los dos valores:

    select vault.create_secret('https://TU-PROYECTO.supabase.co/functions/v1/notificar', 'push_url');
    select vault.create_secret('LA-FIRMA-DEL-PASO-4.2', 'push_secreto');

Si te equivocas y necesitas corregir uno:

    select vault.update_secret(id, 'nuevo valor') from vault.secrets where name = 'push_url';

### 4.6 Ejecutar el SQL

En el **SQL Editor**, pega y ejecuta `supabase/12_notificaciones.sql` completo.

### 4.7 Variable del sitio

En Cloudflare Pages → tu proyecto → **Settings** → **Environment variables**,
agrega `VITE_VAPID_PUBLIC_KEY` con la clave pública del paso 4.1, para los dos
entornos (producción y vista previa). Agrégala también a tu `.env` local.

**Hay que volver a desplegar** después: las variables `VITE_…` se incrustan al
compilar, así que un sitio ya construido no las toma.

---

## 5. Comprobar que quedó bien

1. Abre la página en el celular. El navegador debería ofrecer **instalar la
   aplicación** o **agregar a pantalla de inicio**.
2. Entra a **Mi cuenta → Avisos** y activa los avisos. El navegador pide
   permiso.
3. Pulsa **Enviar aviso de prueba**. Debería llegar la notificación en unos
   segundos. Esto recorre el camino completo: función de borde, servicio push
   y Service Worker.
4. Prueba el flujo real: reserva un lote con una cuenta y paga. El vendedor
   debería recibir *"Reservaron tu lote"*.

---

## 6. Si algo falla

| Síntoma | Causa probable | Qué hacer |
| --- | --- | --- |
| La sección dice "no están configurados" | Falta `VITE_VAPID_PUBLIC_KEY` o el sitio no se recompiló | Agrégala en Pages y vuelve a desplegar |
| "El navegador no pudo suscribirse" en Brave | Brave desactiva por defecto la mensajería push de Google | Activa "Usar servicios de Google para la mensajería push" en `brave://settings/privacy` y reinicia |
| El botón de activar no hace nada | Ventana de incógnito, o el Service Worker no se registró | Prueba en una ventana normal; revisa la consola |
| En iPhone no aparece la opción | iOS solo permite avisos si la aplicación está instalada | Agrégala a la pantalla de inicio y actívalos desde ahí |
| El aviso de prueba dice que falló | `VAPID_KEYS` mal pegado o la función sin desplegar | Revisa los registros de la función en Supabase |
| El aviso de prueba llega, pero los reales no | Falta el SQL, o Vault sin los secretos | Ejecuta `12_notificaciones.sql` y revisa `vault.decrypted_secrets` |
| Dejaron de llegar de un día para otro | La suscripción caducó | Vuelve a activarlos desde Mi cuenta |

Para ver si la base está intentando enviar, en el SQL Editor:

    select id, url, created from net._http_response order by created desc limit 10;

Si no hay filas, el disparador no se está ejecutando o `_push_enviar` salió
temprano por falta de configuración. Los avisos de `raise warning` quedan en
los registros de Postgres (**Logs** → **Postgres**).

---

## 7. Qué pasa si rotas las claves VAPID

Todos los navegadores suscritos dejan de recibir avisos y tienen que volver a
activarlos desde Mi cuenta. No hay forma de migrar suscripciones a un par
nuevo: la clave pública es parte de la suscripción que guardó el navegador.
Por eso conviene generarlas una sola vez y guardarlas bien.
