import { CONTACTO_EMAIL } from '../lib/constantes';

// Espacio publicitario segmentado (RF-06, RN-06).
//
// El módulo de contratación no está implementado: no hay flujo de compra ni
// anuncios reales cargados. Esto es la MAQUETA del espacio, que muestra dónde
// aparecería el anuncio, con qué formato y bajo qué segmentación.
//
// Deliberadamente NO inventa un comercio. Un anuncio de fantasía con nombre de
// negocio parecería real para quien no lee la etiqueta, y bastaría que el
// nombre coincidiera con un comercio existente para que el espacio diera a
// entender una relación comercial que no existe. En su lugar, el espacio se
// ofrece a sí mismo, que es lo que hace cualquier medio con inventario sin
// vender, y lleva encima la palabra "ejemplo".

export default function EspacioAnuncio({ comuna = 'La Pintana', tipo }) {
  const segmento = [comuna, tipo].filter(Boolean).join(' · ');

  return (
    <aside className="anuncio" aria-label="Ejemplo de espacio publicitario">
      <p className="anuncio__etiqueta">Espacio publicitario · ejemplo</p>
      <p className="anuncio__titular">Tu comercio textil, visto por quien está comprando ahora</p>
      <p className="anuncio__texto">
        Los anuncios se muestran solo a usuarios de la comuna y del tipo de textil que elija el anunciante, junto a los
        lotes que están mirando. No interrumpen la búsqueda ni se mezclan con los resultados.
      </p>
      <p className="anuncio__segmento">
        Segmentación de este espacio: <strong>{segmento}</strong>
      </p>
      <a className="btn btn--pespunte" href={`mailto:${CONTACTO_EMAIL}?subject=Quiero%20anunciar%20en%20Retelada`}>
        Quiero anunciar aquí
      </a>
      <p className="anuncio__nota tenue chico">
        Función planificada. Durante el piloto no se venden anuncios y este espacio no corresponde a ningún comercio.
      </p>
    </aside>
  );
}
