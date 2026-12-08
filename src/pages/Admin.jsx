import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BUCKET_RESPALDOS, supabase, urlFoto } from '../supabase';
import { Verificado } from '../components/Insignias';
import ReclamosAdmin from '../components/ReclamosAdmin';
import PlanesAdmin from '../components/PlanesAdmin';
import ReportesAdmin from '../components/ReportesAdmin';
import MetricasAdmin from '../components/MetricasAdmin';
import { CALIDADES, FORMATOS, ORIGENES, TIPOS_ACTOR, TIPOS_TEXTIL, clp, fecha } from '../lib/constantes';
import { mensajeError } from '../lib/errores';

const NOMBRE_ACTOR = Object.fromEntries([...TIPOS_ACTOR.comprador, ...TIPOS_ACTOR.vendedor]);

function LoteEnRevision({ lote, onListo, onError }) {
  const [abierto, setAbierto] = useState(false);
  const [privado, setPrivado] = useState(null);
  const [urlRespaldo, setUrlRespaldo] = useState(null);
  const [motivo, setMotivo] = useState('');
  const [trabajando, setTrabajando] = useState(false);

  useEffect(() => {
    if (!abierto || privado) return;
    (async () => {
      const { data, error } = await supabase
        .from('publicacion_retiro')
        .select('direccion_retiro, respaldo_path')
        .eq('id_publicacion', lote.id_publicacion)
        .maybeSingle();
      if (error) return onError(mensajeError(error));
      setPrivado(data ?? {});
      if (data?.respaldo_path) {
        // Enlace temporal (10 min) al documento privado
        const { data: firmado } = await supabase.storage.from(BUCKET_RESPALDOS).createSignedUrl(data.respaldo_path, 600);
        setUrlRespaldo(firmado?.signedUrl ?? null);
      }
    })();
  }, [abierto, privado, lote.id_publicacion, onError]);

  const puedeVerificar = lote.tiene_respaldo && lote.origen !== 'familiar_sin_documentar';

  // La fecha de publicación, la vigencia de 72 h y quién revisó las registra la base de datos
  const revisar = async (cambios) => {
    setTrabajando(true);
    const { error } = await supabase.from('publicacion').update(cambios).eq('id_publicacion', lote.id_publicacion);
    setTrabajando(false);
    if (error) return onError(mensajeError(error));
    onListo();
  };

  const rechazar = () => {
    if (motivo.trim().length < 5) return onError('Escribe el motivo del rechazo (se le muestra al vendedor).');
    revisar({ estado: 'rechazada', motivo_rechazo: motivo.trim() });
  };

  return (
    <div className="panel revision">
      <div className="revision__cabecera">
        <div className="fila-lote__foto">{lote.fotos?.[0] && <img src={urlFoto(lote.fotos[0])} alt="" />}</div>
        <div className="fila-lote__info">
          <strong>{lote.titulo}</strong>
          <span className="tenue">
            {lote.nombre_vendedor} · {FORMATOS[lote.formato]} · {lote.peso_kg} kg · {clp(lote.precio_total)}
          </span>
          <span className="tenue chico">Enviado {fecha(lote.creada_en)}</span>
        </div>
        <button className="btn btn--secundario btn--chico" onClick={() => setAbierto(!abierto)}>
          {abierto ? 'Cerrar' : 'Revisar'}
        </button>
      </div>

      {abierto && (
        <div className="revision__cuerpo">
          <div className="miniaturas">
            {lote.fotos?.map((ruta) => (
              <a key={ruta} href={urlFoto(ruta)} target="_blank" rel="noreferrer">
                <img src={urlFoto(ruta)} alt="" />
              </a>
            ))}
          </div>
          <dl className="ficha">
            <dt>Tipo / calidad</dt>
            <dd>
              {TIPOS_TEXTIL[lote.tipo_textil]} · {CALIDADES[lote.calidad]}
            </dd>
            <dt>Precio por kg</dt>
            <dd>{clp(lote.precio_kg)}</dd>
            <dt>Origen declarado</dt>
            <dd>{ORIGENES[lote.origen]}</dd>
            <dt>Respaldo</dt>
            <dd>
              {urlRespaldo ? (
                <a href={urlRespaldo} target="_blank" rel="noreferrer">
                  Ver documento
                </a>
              ) : (
                'Sin respaldo'
              )}
            </dd>
            <dt>Dirección de retiro</dt>
            <dd>{privado?.direccion_retiro ?? '…'}</dd>
          </dl>
          <p className="pre">{lote.descripcion}</p>
          <div className="acciones">
            <button
              className="btn btn--primario btn--chico"
              disabled={trabajando || !puedeVerificar}
              title={puedeVerificar ? '' : 'Requiere respaldo de origen'}
              onClick={() => revisar({ estado: 'publicada', verificado: true })}
            >
              Aprobar y verificar
            </button>
            <button
              className="btn btn--secundario btn--chico"
              disabled={trabajando}
              onClick={() => revisar({ estado: 'publicada', verificado: false })}
            >
              Aprobar sin verificar
            </button>
          </div>
          <div className="rechazo">
            <input
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              placeholder="Motivo del rechazo (ej: fotos no corresponden al lote)"
              maxLength={200}
            />
            <button className="btn btn--peligro btn--chico" disabled={trabajando} onClick={rechazar}>
              Rechazar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function Admin() {
  const [pestana, setPestana] = useState('resumen');
  const [pendientes, setPendientes] = useState([]);
  const [vendedores, setVendedores] = useState([]);
  const [reclamosAbiertos, setReclamosAbiertos] = useState(0);
  const [reportesAbiertos, setReportesAbiertos] = useState(0);
  const [error, setError] = useState('');

  const cargarPendientes = useCallback(async () => {
    const { data, error: err } = await supabase
      .from('v_lote')
      .select('*')
      .eq('estado', 'en_revision')
      .order('creada_en', { ascending: true });
    if (err) setError(mensajeError(err));
    else setPendientes(data);
  }, []);

  const cargarVendedores = useCallback(async () => {
    const { data, error: err } = await supabase
      .from('usuario')
      .select('id_usuario, nombre, email, telefono, tipo_actor, vendedor_verificado')
      .eq('rol', 'vendedor')
      .order('creado_en', { ascending: false });
    if (err) setError(mensajeError(err));
    else setVendedores(data);
  }, []);

  useEffect(() => {
    if (pestana === 'lotes') cargarPendientes();
    else if (pestana === 'usuarios') cargarVendedores();
  }, [pestana, cargarPendientes, cargarVendedores]);

  const verificarVendedor = async (id, valor) => {
    const { error: err } = await supabase.from('usuario').update({ vendedor_verificado: valor }).eq('id_usuario', id);
    if (err) setError(mensajeError(err));
    cargarVendedores();
  };

  return (
    <div className="contenedor seccion">
      <h1>Administración</h1>
      <div className="pestanas" role="tablist">
        <button role="tab" aria-selected={pestana === 'resumen'} onClick={() => setPestana('resumen')}>
          Resumen
        </button>
        <button role="tab" aria-selected={pestana === 'lotes'} onClick={() => setPestana('lotes')}>
          Lotes por revisar ({pendientes.length})
        </button>
        <button role="tab" aria-selected={pestana === 'reclamos'} onClick={() => setPestana('reclamos')}>
          Reclamos{reclamosAbiertos > 0 && ` (${reclamosAbiertos})`}
        </button>
        <button role="tab" aria-selected={pestana === 'reportes'} onClick={() => setPestana('reportes')}>
          Reportes{reportesAbiertos > 0 && ` (${reportesAbiertos})`}
        </button>
        <button role="tab" aria-selected={pestana === 'usuarios'} onClick={() => setPestana('usuarios')}>
          Vendedores
        </button>
        <button role="tab" aria-selected={pestana === 'planes'} onClick={() => setPestana('planes')}>
          Planes
        </button>
      </div>
      {error && <p className="alerta alerta--error">{error}</p>}

      {pestana === 'resumen' && <MetricasAdmin onError={setError} />}

      {pestana === 'lotes' && (
        <div className="lista-revision">
          {pendientes.length === 0 && <p className="vacio">No hay lotes esperando revisión.</p>}
          {pendientes.map((l) => (
            <LoteEnRevision key={l.id_publicacion} lote={l} onListo={cargarPendientes} onError={setError} />
          ))}
        </div>
      )}

      {pestana === 'reclamos' && <ReclamosAdmin onError={setError} onCantidad={setReclamosAbiertos} />}

      {pestana === 'planes' && <PlanesAdmin onError={setError} />}

      {pestana === 'reportes' && <ReportesAdmin onError={setError} onCantidad={setReportesAbiertos} />}

      {pestana === 'usuarios' && (
        <div className="tabla-lotes">
          {vendedores.length === 0 && <p className="vacio">Aún no hay vendedores registrados.</p>}
          {vendedores.map((v) => (
            <div key={v.id_usuario} className="fila-lote">
              <div className="fila-lote__info">
                <strong>{v.nombre}</strong>
                <span className="tenue">
                  {v.email} · {v.telefono || 'sin teléfono'} · {NOMBRE_ACTOR[v.tipo_actor] ?? v.tipo_actor}
                </span>
                <Verificado si={v.vendedor_verificado} texto="Vendedor verificado" />
              </div>
              <div className="fila-lote__acciones">
                <button
                  className="btn btn--secundario btn--chico"
                  onClick={() => verificarVendedor(v.id_usuario, !v.vendedor_verificado)}
                >
                  {v.vendedor_verificado ? 'Quitar verificación' : 'Verificar vendedor'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      <p className="tenue chico">
        <Link to="/mapa">Ver el mapa público</Link>
      </p>
    </div>
  );
}
