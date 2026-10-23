import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const clave = import.meta.env.VITE_SUPABASE_KEY;

if (!url || !clave) {
  // Mensaje claro en vez de un error críptico
  console.error('Falta la configuración de Supabase: copia .env.example como .env y completa los valores.');
}

export const supabase = createClient(url ?? 'http://localhost', clave ?? 'sin-clave');

export const BUCKET_FOTOS = 'fotos-lotes';
export const BUCKET_RESPALDOS = 'respaldos';

// URL pública de una foto guardada en el bucket "fotos-lotes"
export const urlFoto = (ruta) => (ruta ? supabase.storage.from(BUCKET_FOTOS).getPublicUrl(ruta).data.publicUrl : null);
