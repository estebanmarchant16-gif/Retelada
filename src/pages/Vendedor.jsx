import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { supabase } from '../supabase';
import { Verificado } from '../components/Insignias';
import { Puntaje, Reputacion } from '../components/Estrellas';
import Reportar from '../components/Reportar';
import { useAuth } from '../context/AuthContext';
import { CALIDADES, FORMATOS, clp } from '../lib/constantes';
import { dia } from '../lib/planes';

// Perfil público del vendedor: verificación, reputación (RF-08), comentarios y lotes publicados
export default function Vendedor() {
  const { id } = useParams();
  const { usuario } = useAuth();
  const [v, setV] = useState(null);
  const [comentarios, setComentarios] = useState([]);
  const [lotes, setLotes] = useState([]);
  const [estado, setEstado] = useState('cargando');

  useEffect(() => {
    let vivo = true;
    (async () => {
      const [{ data: vend }, { data: com }, { data: pubs }] = await Promise.all([
        supabase.from('vendedor_publico').select('*').eq('id_usuario', id).maybeSingle(),
        supabase.rpc('calificaciones_de', { p_id_usuario: id }),
        supabase
          .from('v_lote')
          .select('id_publicacion, titulo, formato, calidad, peso_kg, precio_total')
          .eq('id_vendedor', id)
          .eq('estado', 'publicada')
          .limit(20),
      ]);
      if (!vivo) return;
      if (!vend) return setEstado('no_existe');
      setV(vend);
      setComentarios(com ?? []);
      setLotes(pubs ?? []);
      setEstado('ok');
    })();
    return () => {
      vivo = false;
    };
  }, [id]);

  if (estado === 'cargando') return <div className="contenedor cargando">Cargando…</div>;
  if (estado === 'no_existe')
    return (
      <div className="contenedor seccion">
        <h1>Vendedor no encontrado</h1>
        <Link to="/mapa">Volver al mapa</Link>
      </div>
    );

  return (
    <div className="contenedor seccion perfil-vendedor">
      <h1>{v.nombre}</h1>
      <div className="fila-insignias">
        <Verificado si={v.vendedor_verificado} texto="Vendedor verificado" />
        <Reputacion promedio={v.reputacion} cantidad={v.calificaciones} />
      </div>

      <section>
        <h2>Lotes publicados</h2>
        {lotes.length === 0 && <p className="tenue">No tiene lotes disponibles ahora.</p>}
        <ul className="lista-simple">
          {lotes.map((l) => (
            <li key={l.id_publicacion}>
              <Link to={`/lote/${l.id_publicacion}`}>{l.titulo}</Link>
              <span className="tenue">
                {' '}
                · {FORMATOS[l.formato]} · {CALIDADES[l.calidad]} · {l.peso_kg} kg · {clp(l.precio_total)}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2>Lo que dicen sus compradores</h2>
        {comentarios.length === 0 && <p className="tenue">Aún no tiene calificaciones publicadas.</p>}
        <ul className="comentarios">
          {comentarios.map((c, i) => (
            <li key={i} className="panel">
              <Puntaje valor={c.puntaje} /> <strong>{c.autor}</strong> <span className="tenue chico">· {dia(c.creada_en)}</span>
              {c.comentario && <p>{c.comentario}</p>}
            </li>
          ))}
        </ul>
        <p className="tenue chico">
          Las calificaciones se publican cuando ambas partes calificaron o cuando vence el plazo de 14 días, para evitar
          represalias.
        </p>
      </section>

      {usuario?.id !== id && <Reportar idUsuario={id} etiqueta="Reportar a este vendedor" />}
    </div>
  );
}
