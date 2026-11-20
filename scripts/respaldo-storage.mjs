// Respaldo de los archivos de Supabase Storage (fotos de lotes y respaldos de origen).
// Uso:  node scripts/respaldo-storage.mjs <carpeta-destino>
// Requiere las variables SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY (la llave secreta: solo en GitHub Secrets).
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const BUCKETS = ['fotos-lotes', 'respaldos'];
const POR_PAGINA = 1000;

// Recorre un bucket completo (las carpetas vienen como elementos sin id) y devuelve las rutas de sus archivos
export async function listarArchivos(cliente, bucket, carpeta = '') {
  const rutas = [];
  for (let desde = 0; ; desde += POR_PAGINA) {
    const { data, error } = await cliente.storage
      .from(bucket)
      .list(carpeta, { limit: POR_PAGINA, offset: desde, sortBy: { column: 'name', order: 'asc' } });
    if (error) throw new Error(`No se pudo listar ${bucket}/${carpeta}: ${error.message}`);
    for (const item of data) {
      const ruta = carpeta ? `${carpeta}/${item.name}` : item.name;
      if (item.id === null) rutas.push(...(await listarArchivos(cliente, bucket, ruta)));
      else rutas.push(ruta);
    }
    if (data.length < POR_PAGINA) return rutas;
  }
}

export async function respaldar(cliente, destino, buckets = BUCKETS) {
  const resumen = {};
  for (const bucket of buckets) {
    const rutas = await listarArchivos(cliente, bucket);
    let bytes = 0;
    for (const ruta of rutas) {
      const { data, error } = await cliente.storage.from(bucket).download(ruta);
      if (error) throw new Error(`No se pudo descargar ${bucket}/${ruta}: ${error.message}`);
      const contenido = Buffer.from(await data.arrayBuffer());
      const archivo = path.join(destino, bucket, ruta);
      await mkdir(path.dirname(archivo), { recursive: true });
      await writeFile(archivo, contenido);
      bytes += contenido.length;
    }
    await mkdir(path.join(destino, bucket), { recursive: true }); // deja la carpeta aunque el bucket esté vacío
    resumen[bucket] = { archivos: rutas.length, bytes };
  }
  await writeFile(path.join(destino, 'resumen.json'), JSON.stringify({ fecha: new Date().toISOString(), resumen }, null, 2));
  return resumen;
}

// Solo se ejecuta al llamarlo desde la terminal (no al importarlo en las pruebas)
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const destino = process.argv[2];
  const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
  if (!destino || !SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    console.error('Uso: SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… node scripts/respaldo-storage.mjs <carpeta-destino>');
    process.exit(2);
  }
  const { createClient } = await import('@supabase/supabase-js');
  const cliente = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  try {
    const resumen = await respaldar(cliente, destino);
    for (const [bucket, r] of Object.entries(resumen)) {
      console.log(`${bucket}: ${r.archivos} archivos, ${(r.bytes / 1048576).toFixed(1)} MB`);
    }
  } catch (e) {
    console.error(e.message);
    process.exit(1); // un respaldo incompleto no debe publicarse como si estuviera bien
  }
}
