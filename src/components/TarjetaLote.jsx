import { Link } from 'react-router-dom';
import { CALIDADES, FORMATOS, TIPOS_TEXTIL, clp, formatoDistancia } from '../lib/constantes';
import { urlFoto } from '../supabase';
import { Verificado } from './Insignias';

export default function TarjetaLote({ lote, activa, onHover }) {
  const foto = urlFoto(lote.foto_portada);
  return (
    <Link
      to={`/lote/${lote.id_publicacion}`}
      className={`tarjeta-lote${activa ? ' tarjeta-lote--activa' : ''}`}
      onMouseEnter={() => onHover?.(lote.id_publicacion)}
      onMouseLeave={() => onHover?.(null)}
    >
      <div className="tarjeta-lote__foto">{foto ? <img src={foto} alt="" loading="lazy" /> : <span>Sin foto</span>}</div>
      <div className="tarjeta-lote__cuerpo">
        <div className="tarjeta-lote__titulo">{lote.titulo}</div>
        <div className="tarjeta-lote__meta">
          {FORMATOS[lote.formato]} · {TIPOS_TEXTIL[lote.tipo_textil]} · {CALIDADES[lote.calidad]}
        </div>
        <div className="tarjeta-lote__fila">
          <strong>{clp(lote.precio_total)}</strong>
          <span className="tenue">
            {lote.peso_kg} kg · {clp(lote.precio_kg)}/kg
          </span>
        </div>
        <div className="tarjeta-lote__fila">
          <span className="fila-insignias">
            <Verificado si={lote.verificado} />
            {lote.afinidad >= 0.4 && (
              <span className="insignia insignia--afin" title="Qué tanto se parece este lote a lo que buscas y reservas">
                Afinidad {Math.round(lote.afinidad * 100)} %
              </span>
            )}
          </span>
          {lote.distancia_m != null && <span className="tenue">a {formatoDistancia(lote.distancia_m)}</span>}
        </div>
      </div>
    </Link>
  );
}
