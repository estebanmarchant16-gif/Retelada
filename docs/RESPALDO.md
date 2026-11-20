# Respaldo y restauración de Retelada

## Política (comprometida en el informe)

| Mecanismo | Responsable | Frecuencia | Retención |
|---|---|---|---|
| Respaldo automático de la base de datos | Supabase (plan de pago) | Diaria | 7 días |
| Exportación de base de datos y archivos | Equipo (GitHub Actions) | Mensual | 6 meses, cifrada, fuera de Supabase |

El segundo mecanismo es `.github/workflows/respaldo-mensual.yml`. El día 1 de cada mes:

1. Exporta la base de datos completa (roles, esquema y datos, incluidas las cuentas de usuario).
2. Descarga los dos buckets: `fotos-lotes` y `respaldos` (respaldos de origen).
3. Empaqueta todo y lo cifra con AES-256 usando la frase `RESPALDO_CLAVE`.
4. Comprueba que el archivo cifrado se puede abrir.
5. Lo publica como *Release* privado del repositorio (fuera de Supabase).
6. Borra los respaldos de más de 6 meses.

## Configuración (una sola vez)

En GitHub → repositorio → **Settings → Secrets and variables → Actions → New repository secret**:

| Secreto | De dónde sale |
|---|---|
| `SUPABASE_DB_URL` | Supabase → botón **Connect** → *Session pooler* → URI. Reemplaza `[YOUR-PASSWORD]` por la contraseña de la base de datos (Database → Settings permite restablecerla). Se usa el *pooler* porque los servidores de GitHub no tienen IPv6. |
| `SUPABASE_URL` | La misma del `.env`: `https://<proyecto>.supabase.co` |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase → Project Settings → API Keys → llave **secreta** (`sb_secret_…` o `service_role`). Nunca se pone en la página ni en el `.env` del frontend. |
| `RESPALDO_CLAVE` | Una frase larga inventada por ustedes. **Guárdenla en dos lugares fuera de GitHub** (por ejemplo, el gestor de contraseñas de cada uno): GitHub no permite volver a verla y sin ella el respaldo no se puede abrir. |

Primera prueba: pestaña **Actions → Respaldo mensual → Run workflow**. Al terminar, el archivo aparece en **Releases**.

GitHub desactiva las tareas programadas de un repositorio sin actividad durante 60 días; basta un commit o volver a
activarla en la pestaña Actions.

## Restaurar

1. Descarga el archivo `retelada-respaldo-AAAA-MM-DD.tar.gz.gpg` desde **Releases**.
2. Descífralo y descomprímelo (pide la frase):
   ```bash
   gpg --decrypt retelada-respaldo-AAAA-MM-DD.tar.gz.gpg | tar -xzf -
   ```
   Queda la carpeta `respaldo/` con `base-de-datos/` (roles.sql, esquema.sql, datos.sql) y `archivos/`.
3. Base de datos, sobre un proyecto de Supabase **nuevo y vacío** (con `psql` instalado):
   ```bash
   psql --single-transaction --variable ON_ERROR_STOP=1 \
     --file respaldo/base-de-datos/roles.sql \
     --file respaldo/base-de-datos/esquema.sql \
     --command 'SET session_replication_role = replica' \
     --file respaldo/base-de-datos/datos.sql \
     --dbname "<cadena de conexión del proyecto nuevo>"
   ```
4. Archivos: vuelve a subir `respaldo/archivos/fotos-lotes` y `respaldo/archivos/respaldos` a los buckets del mismo
   nombre, manteniendo las carpetas (Storage → Upload, o con la CLI de Supabase).
5. Vuelve a desplegar la Edge Function `mercadopago` y sus secretos, y actualiza `VITE_SUPABASE_URL` / `VITE_SUPABASE_KEY`
   en el hosting si el proyecto cambió.

Conviene ensayar la restauración una vez antes de operar con usuarios reales: un respaldo que nunca se ha restaurado
no está probado.
