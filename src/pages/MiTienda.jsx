import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { supabase, urlFoto } from '../supabase';
import { useAuth } from '../context/AuthContext';
import { EstadoLote, Verificado } from '../components/Insignias';
import ReservasRecibidas from '../components/ReservasRecibidas';
import { FORMATOS, HORAS_VIGENCIA, clp, fecha } from '../lib/constantes';
import { mensajeError } from '../lib/errores';

export default function MiTienda() {
  const { usuario, perfil } = useAuth();
  const { state } = useLocation();
  const [lotes, setLotes] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');

  const cargar = useCallback(async () => {
    const { data, error: err } = await supabase
      .from('v_lote')
      .select('*')
      .eq('id_vendedor', usuario.id)
      .neq('estado', 'eliminada')
      .order('creada_en', { ascending: false });
    if (err) setError(mensajeError(err));
    else setLotes(data);
    setCargando(false);
  }, [usuario.id]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const actualizar = async (id, cambios) => {
    setError('');
    const { error: err } = await supabase.from('publicacion').update(cambios).eq('id_publicacion', id);
    if (err) setError(mensajeError(err));
    cargar();
  };

  // El servidor fija la nueva vigencia en 72 h desde ahora (RF-20)
  const renovar = (id) => actualizar(id, { caduca_en: new Date().toISOString() });

  const retirar = (id) => {
    if (window.confirm('¿Retirar este lote? Dejará de mostrarse y no se puede deshacer.')) {
      actualizar(id, { estado: 'eliminada' });
    }
  };

  const publicados = lotes.filter((l) => l.estado === 'publicada');
  const enRevision = lotes.filter((l) => l.estado === 'en_revision');
  const valorPublicado = publicados.reduce((s, l) => s + (l.precio_total ?? 0), 0);

  return (
    <div className="contenedor seccion">
      <div className="encabezado-seccion">
        <h1>Mi tienda</h1>
        <Link to="/publicar" className="btn btn--primario">
          Publicar lote
        </Link>
      </div>

      {state?.publicado && (
        <p className="alerta alerta--ok">Lote enviado a revisión. Lo verás en el mapa cuando sea aprobado.</p>
      )}
      {perfil?.vendedor_verificado && <p className="alerta alerta--info">Tu cuenta de vendedor está verificada.</p>}
      {error && <p className="alerta alerta--error">{error}</p>}

      <div className="rejilla rejilla--3 indicadores">
        <div className="panel">
          <span className="tenue">Publicados</span>
          <strong>{publicados.length}</strong>
        </div>
        <div className="panel">
          <span className="tenue">En revisión</span>
          <strong>{enRevision.length}</strong>
        </div>
        <div className="panel">
          <span className="tenue">Valor publicado</span>
          <strong>{clp(valorPublicado)}</strong>
        </div>
      </div>

      <ReservasRecibidas onCambio={cargar} />

      <h2>Mis lotes</h2>
      {cargando && <p className="tenue">Cargando…</p>}
      {!cargando && lotes.length === 0 && (
        <div className="vacio">
          <p>Aún no publicas lotes.</p>
          <Link to="/publicar">Publica el primero</Link>
        </div>
      )}
      <div className="tabla-lotes">
        {lotes.map((l) => {
          const caducado = l.estado === 'publicada' && l.caduca_en && Date.parse(l.caduca_en) < Date.now();
          return (
            <div key={l.id_publicacion} className="fila-lote">
              <div className="fila-lote__foto">{l.fotos?.[0] && <img src={urlFoto(l.fotos[0])} alt="" />}</div>
              <div className="fila-lote__info">
                <Link to={`/lote/${l.id_publicacion}`}>
                  <strong>{l.titulo}</strong>
                </Link>
                <span className="tenue">
                  {FORMATOS[l.formato]} · {l.peso_kg} kg · {clp(l.precio_total)}
                </span>
                <span className="fila-insignias">
                  <EstadoLote estado={caducado ? 'caducada' : l.estado} />
                  <Verificado si={l.verificado} />
                </span>
                {l.estado === 'rechazada' && <span className="error chico">Motivo: {l.motivo_rechazo}</span>}
                {l.estado === 'publicada' && (
                  <span className="tenue chico">Visible hasta {fecha(l.caduca_en)}</span>
                )}
              </div>
              <div className="fila-lote__acciones">
                {l.estado === 'publicada' && (
                  <>
                    <button className="btn btn--secundario btn--chico" onClick={() => renovar(l.id_publicacion)}>
                      Renovar {HORAS_VIGENCIA} h
                    </button>
                    <button className="btn btn--secundario btn--chico" onClick={() => actualizar(l.id_publicacion, { estado: 'pausada' })}>
                      Pausar
                    </button>
                  </>
                )}
                {l.estado === 'pausada' && (
                  <button className="btn btn--secundario btn--chico" onClick={() => actualizar(l.id_publicacion, { estado: 'publicada' })}>
                    Reactivar
                  </button>
                )}
                {['en_revision', 'publicada', 'pausada', 'rechazada'].includes(l.estado) && (
                  <button className="btn btn--texto btn--chico" onClick={() => retirar(l.id_publicacion)}>
                    Retirar
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
