# Retelada — plataforma web

Marketplace geolocalizado de textiles de segunda mano (fardos y lotes por kilo). Piloto en La Pintana.
Proyecto de Título INACAP (TIHI84).

**Stack:** React 18 + Vite · Supabase (PostgreSQL + PostGIS, Auth, Storage) · Leaflet + OpenStreetMap ·
publicación en Vercel o Netlify (gratis).

## Qué funciona (v0.2)

| Módulo | Estado |
|---|---|
| Registro con rol (comprador / vendedor) y tipo de actor; perfil declarado del comprador (tipos, tallas, precio máx.) | ✅ |
| Ingreso, cierre de sesión, recuperar contraseña, confirmación de correo | ✅ |
| Publicar lote: umbral de peso por formato, 1–6 fotos (se reducen a 1600 px), atributos para el recomendador, origen con respaldo, punto de retiro en mapa | ✅ |
| Ubicación pública desplazada 60–120 m **en el servidor**; dirección exacta en tabla privada | ✅ |
| Búsqueda por distancia con PostGIS (`buscar_lotes`) + filtros por formato, tipo, calidad y verificación | ✅ |
| Detalle del lote con comisión (8 %, mínimo $500) | ✅ |
| Mi tienda: indicadores, pausar / reactivar / retirar / renovar 72 h | ✅ |
| Admin: aprobar y verificar / aprobar sin verificar / rechazar con motivo; verificar vendedores | ✅ |
| Reserva con pago (Webpay), mensajes, disputas, calificaciones | ⏳ próximo avance |
| Precio sugerido (núcleo 4) y recomendador (núcleo 3) | ⏳ próximo avance (columnas ya creadas) |

## 1. Preparar Supabase (una sola vez)

1. **Base de datos.** En el panel de Supabase → **SQL Editor** → *New query*:
   pega el contenido de `supabase/01_esquema.sql` y presiona **Run**.
   Luego, en otra *query*, `supabase/02_seguridad_y_funciones.sql` → **Run**.
   Deben terminar con "Success. No rows returned".
2. **Correo de confirmación.** En **Authentication → Sign In / Providers → Email**:
   - Durante el desarrollo conviene **desactivar "Confirm email"**: el correo gratuito de Supabase
     envía muy pocos correos por hora y se bloquea rápido al hacer pruebas.
   - Antes de la demo final, vuelvan a activarlo.
3. **URL del sitio.** En **Authentication → URL Configuration**:
   - *Site URL*: `http://localhost:5173` mientras desarrollan; después, la URL de Vercel/Netlify.
   - *Redirect URLs*: agrega ambas (`http://localhost:5173/**` y `https://<tu-sitio>.vercel.app/**`).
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

## 4. Publicar en internet (gratis)

### Opción A: Vercel (recomendada)
1. Sube el proyecto a un repositorio de GitHub (sin el archivo `.env`, ya está en `.gitignore`).
2. En <https://vercel.com> → *Add New → Project* → importa el repositorio (Vercel detecta Vite).
3. En *Environment Variables* agrega `VITE_SUPABASE_URL` y `VITE_SUPABASE_KEY`.
4. *Deploy*. Cada `git push` vuelve a publicar solo.
5. Copia la URL resultante en Supabase (paso 1.3).

### Opción B: Netlify
Igual que Vercel: *Add new site → Import from Git*, comando `npm run build`, carpeta `dist`, y las mismas
variables de entorno. El archivo `public/_redirects` ya está incluido.

## Estructura

```
supabase/
  01_esquema.sql                  tablas, tipos y restricciones (modelo de datos v3)
  02_seguridad_y_funciones.sql    RLS, triggers, crear_publicacion, buscar_lotes, vistas, Storage
src/
  supabase.js                     cliente de Supabase y URL de fotos
  context/AuthContext.jsx         sesión + perfil (tabla usuario)
  lib/constantes.js               catálogos, umbrales, comisión, formatos
  components/                     Layout, mapa, selector de punto, tarjetas, insignias
  pages/                          Inicio, Ingresar, Registro, Mapa, DetalleLote, Publicar, MiTienda, Admin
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
