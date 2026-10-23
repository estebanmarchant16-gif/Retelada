// Reduce una foto a máx. 1600 px de lado y la convierte a JPEG (~80 %).
// Ahorra almacenamiento y datos móviles; si algo falla, devuelve el archivo original.
export async function reducirImagen(archivo, ladoMax = 1600, calidad = 0.8) {
  if (!archivo.type.startsWith('image/') || archivo.type === 'image/gif') return archivo;
  try {
    const bitmap = await createImageBitmap(archivo);
    const escala = Math.min(1, ladoMax / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * escala);
    canvas.height = Math.round(bitmap.height * escala);
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((ok) => canvas.toBlob(ok, 'image/jpeg', calidad));
    return blob ?? archivo;
  } catch {
    return archivo;
  }
}
