import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BUCKET_FOTOS, BUCKET_RESPALDOS, supabase } from '../supabase';
import { useAuth } from '../context/AuthContext';
import SelectorPunto from '../components/SelectorPunto';
import SugerenciaPrecio from '../components/SugerenciaPrecio';
import {
  CALIDADES,
  CENTRO_PILOTO,
  FORMATOS,
  ORIGENES,
  TALLAS,
  TEMPORADAS,
  TIPOS_TEXTIL,
  UMBRALES,
  calcularCargo,
  clp,
  validarPeso,
} from '../lib/constantes';
import { reducirImagen } from '../lib/imagenes';
import { mensajeError } from '../lib/errores';

const MAX_FOTOS = 6;
const MAX_MB = 5;

const INICIAL = {
  titulo: '',
  descripcion: '',
  formato: 'fardo',
  tipo_textil: 'ropa_adulto',
  calidad: 'primera',
  peso_kg: '',
  precio_kg: '',
  temporada: '',
  marca_predominante: '',
  origen: 'importacion',
  direccion_retiro: '',
  horario_retiro: '',
};

export default function Publicar() {
  const { usuario } = useAuth();
  const navegar = useNavigate();
  const [d, setD] = useState(INICIAL);
  const [tallas, setTallas] = useState([]);
  const [fotos, setFotos] = useState([]); // File[]
  const [respaldo, setRespaldo] = useState(null);
  const [punto, setPunto] = useState(null);
  const [error, setError] = useState('');
  const [progreso, setProgreso] = useState('');

  const cambiar = (campo) => (e) => setD({ ...d, [campo]: e.target.value });

  const peso = Number(d.peso_kg);
  const precioKg = Math.round(Number(d.precio_kg));
  const total = Math.round(peso * precioKg) || 0;
  const errorPeso = d.peso_kg ? validarPeso(d.formato, peso) : null;
  const umbral = UMBRALES[d.formato];

  const vistasFotos = useMemo(() => fotos.map((f) => URL.createObjectURL(f)), [fotos]);
  useEffect(() => () => vistasFotos.forEach((u) => URL.revokeObjectURL(u)), [vistasFotos]);

  const agregarFotos = (e) => {
    const nuevas = [...e.target.files].filter((f) => f.type.startsWith('image/'));
    const grandes = nuevas.filter((f) => f.size > 15 * 1024 * 1024);
    if (grandes.length) setError('Alguna foto pesa más de 15 MB y se omitió.');
    setFotos((prev) => [...prev, ...nuevas.filter((f) => f.size <= 15 * 1024 * 1024)].slice(0, MAX_FOTOS));
    e.target.value = '';
  };

  const enviar = async (e) => {
    e.preventDefault();
    setError('');
    if (errorPeso) return setError(errorPeso);
    if (!(precioKg >= 100)) return setError('El precio por kg debe ser al menos $100.');
    if (fotos.length === 0) return setError('Agrega al menos una foto del lote.');
    if (!punto) return setError('Marca en el mapa el punto de retiro.');
    if (d.origen !== 'familiar_sin_documentar' && !respaldo)
      return setError('Adjunta el respaldo de origen (boleta, guía o factura) o elige "Ropa familiar, sin documento".');

    const id = crypto.randomUUID();
    const carpeta = `${usuario.id}/${id}`;
    const subidas = []; // para limpiar si algo falla
    try {
      // 1. Fotos (reducidas) → bucket público
      const rutasFotos = [];
      for (let i = 0; i < fotos.length; i++) {
        setProgreso(`Subiendo foto ${i + 1} de ${fotos.length}…`);
        const blob = await reducirImagen(fotos[i]);
        if (blob.size > MAX_MB * 1024 * 1024) throw new Error(`La foto ${i + 1} sigue pesando más de ${MAX_MB} MB`);
        const ruta = `${carpeta}/foto-${i + 1}.jpg`;
        const { error: err } = await supabase.storage
          .from(BUCKET_FOTOS)
          .upload(ruta, blob, { contentType: blob.type || 'image/jpeg' });
        if (err) throw err;
        subidas.push([BUCKET_FOTOS, ruta]);
        rutasFotos.push(ruta);
      }

      // 2. Respaldo de origen → bucket privado (solo vendedor y admin)
      let rutaRespaldo = null;
      if (respaldo) {
        setProgreso('Subiendo respaldo de origen…');
        const ext = respaldo.name.split('.').pop().toLowerCase().slice(0, 5);
        rutaRespaldo = `${carpeta}/respaldo.${ext}`;
        const { error: err } = await supabase.storage
          .from(BUCKET_RESPALDOS)
          .upload(rutaRespaldo, respaldo, { contentType: respaldo.type });
        if (err) throw err;
        subidas.push([BUCKET_RESPALDOS, rutaRespaldo]);
      }

      // 3. Publicación + retiro + fotos en una sola operación del servidor.
      //    La ubicación pública se desplaza en el servidor (no se puede manipular desde aquí).
      setProgreso('Guardando publicación…');
      const { error: err } = await supabase.rpc('crear_publicacion', {
        p_id: id,
        p_titulo: d.titulo,
        p_descripcion: d.descripcion,
        p_formato: d.formato,
        p_tipo_textil: d.tipo_textil,
        p_calidad: d.calidad,
        p_peso_kg: peso,
        p_precio_kg: precioKg,
        p_origen: d.origen,
        p_horario_retiro: d.horario_retiro,
        p_lat: punto.lat,
        p_lng: punto.lng,
        p_direccion_retiro: d.direccion_retiro,
        p_fotos: rutasFotos,
        p_respaldo_path: rutaRespaldo,
        p_tallas: tallas,
        p_temporada: d.temporada || null,
        p_marca: d.marca_predominante,
      });
      if (err) throw err;
      navegar('/mi-tienda', { replace: true, state: { publicado: id } });
    } catch (err) {
      setError(err.code || err.statusCode ? mensajeError(err) : err.message);
      for (const [bucket, ruta] of subidas) await supabase.storage.from(bucket).remove([ruta]);
    } finally {
      setProgreso('');
    }
  };

  return (
    <div className="contenedor seccion">
      <h1>Publicar un lote</h1>
      <p className="tenue">Tu lote quedará en revisión. Te avisaremos cuando esté visible en el mapa.</p>

      <form onSubmit={enviar} className="publicar">
        <div className="formulario">
          <fieldset className="grupo">
            <legend>El lote</legend>
            <label>
              Título
              <input
                value={d.titulo}
                onChange={cambiar('titulo')}
                required
                minLength={5}
                maxLength={120}
                placeholder="Ej: Fardo de polerones de invierno, primera"
              />
            </label>
            <div className="fila-campos">
              <label>
                Formato
                <select value={d.formato} onChange={cambiar('formato')}>
                  {Object.entries(FORMATOS).map(([v, t]) => (
                    <option key={v} value={v}>
                      {t}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Tipo
                <select value={d.tipo_textil} onChange={cambiar('tipo_textil')}>
                  {Object.entries(TIPOS_TEXTIL).map(([v, t]) => (
                    <option key={v} value={v}>
                      {t}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Calidad
                <select value={d.calidad} onChange={cambiar('calidad')}>
                  {Object.entries(CALIDADES).map(([v, t]) => (
                    <option key={v} value={v}>
                      {t}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="fila-campos">
              <label>
                Peso (kg)
                <input
                  type="number"
                  step="0.1"
                  min={umbral.min}
                  max={umbral.max ?? undefined}
                  value={d.peso_kg}
                  onChange={cambiar('peso_kg')}
                  required
                />
                <small className={errorPeso ? 'error' : 'tenue'}>
                  {errorPeso ?? `${umbral.min}${umbral.max ? `–${umbral.max}` : '+'} kg para este formato`}
                </small>
              </label>
              <label>
                Precio por kg ($)
                <input type="number" step="10" min="100" value={d.precio_kg} onChange={cambiar('precio_kg')} required />
              </label>
            </div>
            <SugerenciaPrecio
              formato={d.formato}
              tipo={d.tipo_textil}
              calidad={d.calidad}
              peso={peso}
              temporada={d.temporada}
              marca={d.marca_predominante}
              onUsar={(v) => setD((prev) => ({ ...prev, precio_kg: String(v) }))}
            />
            <label>
              Descripción
              <textarea
                value={d.descripcion}
                onChange={cambiar('descripcion')}
                required
                maxLength={2000}
                rows={4}
                placeholder="Qué prendas trae, estado general, si hay manchas o roturas…"
              />
            </label>
          </fieldset>

          <fieldset className="grupo">
            <legend>Detalle (ayuda a mostrar tu lote a quien lo busca)</legend>
            <div className="chips">
              {TALLAS.map((t) => (
                <button
                  type="button"
                  key={t}
                  className={`chip${tallas.includes(t) ? ' chip--activo' : ''}`}
                  onClick={() => setTallas((p) => (p.includes(t) ? p.filter((x) => x !== t) : [...p, t]))}
                >
                  {t}
                </button>
              ))}
            </div>
            <div className="fila-campos">
              <label>
                Temporada
                <select value={d.temporada} onChange={cambiar('temporada')}>
                  <option value="">No aplica</option>
                  {Object.entries(TEMPORADAS).map(([v, t]) => (
                    <option key={v} value={v}>
                      {t}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Marca predominante (opcional)
                <input value={d.marca_predominante} onChange={cambiar('marca_predominante')} maxLength={60} />
              </label>
            </div>
          </fieldset>

          <fieldset className="grupo">
            <legend>Fotos ({fotos.length}/{MAX_FOTOS})</legend>
            <div className="fotos-subidas">
              {vistasFotos.map((src, i) => (
                <div key={src} className="foto-subida">
                  <img src={src} alt={`Foto ${i + 1}`} />
                  <button type="button" onClick={() => setFotos(fotos.filter((_, j) => j !== i))} aria-label="Quitar">
                    ×
                  </button>
                </div>
              ))}
              {fotos.length < MAX_FOTOS && (
                <label className="foto-agregar">
                  + Agregar
                  <input type="file" accept="image/*" multiple onChange={agregarFotos} hidden />
                </label>
              )}
            </div>
          </fieldset>

          <fieldset className="grupo">
            <legend>Origen</legend>
            <p className="tenue chico">
              Solo se aceptan textiles reutilizables. No se publican textiles sanitarios o contaminados, calzado,
              accesorios ni materiales que no sean textiles.
            </p>
            <label>
              ¿De dónde viene el lote?
              <select value={d.origen} onChange={cambiar('origen')}>
                {Object.entries(ORIGENES).map(([v, t]) => (
                  <option key={v} value={v}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
            {d.origen !== 'familiar_sin_documentar' && (
              <label>
                Respaldo (boleta, guía de despacho o factura · imagen o PDF)
                <input
                  type="file"
                  accept="image/*,application/pdf"
                  onChange={(e) => setRespaldo(e.target.files[0] ?? null)}
                />
                <small className="tenue">Solo lo ve el equipo de Retelada. Con respaldo, tu lote puede llevar el sello de origen verificado.</small>
              </label>
            )}
          </fieldset>

          <fieldset className="grupo">
            <legend>Punto de retiro</legend>
            <p className="tenue chico">
              Haz clic en el mapa. En el mapa público se mostrará desplazado unos 100 m; la dirección exacta solo se
              entrega a quien reserve.
            </p>
            <SelectorPunto centro={punto ?? CENTRO_PILOTO} punto={punto} onElegir={setPunto} />
            <label>
              Dirección de retiro
              <input
                value={d.direccion_retiro}
                onChange={cambiar('direccion_retiro')}
                required
                maxLength={200}
                placeholder="Calle, número, referencia"
              />
            </label>
            <label>
              Horario de retiro
              <input
                value={d.horario_retiro}
                onChange={cambiar('horario_retiro')}
                required
                maxLength={120}
                placeholder="Ej: lunes a viernes de 10 a 18 h"
              />
            </label>
          </fieldset>
        </div>

        <aside className="panel vista-previa">
          <h2>Vista previa</h2>
          <div className="vista-previa__foto">
            {vistasFotos[0] ? <img src={vistasFotos[0]} alt="" /> : <span>Sin foto</span>}
          </div>
          <strong>{d.titulo || 'Título del lote'}</strong>
          <p className="tenue">
            {FORMATOS[d.formato]} · {TIPOS_TEXTIL[d.tipo_textil]} · {CALIDADES[d.calidad]}
          </p>
          <p className="precio">{clp(total)}</p>
          <p className="tenue chico">
            {peso || 0} kg × {clp(precioKg)}/kg. Recibes el valor completo: el cargo de reserva ({clp(calcularCargo(total))})
            lo paga el comprador. Publicar no tiene costo.
          </p>
          {error && <p className="alerta alerta--error">{error}</p>}
          <button className="btn btn--primario btn--ancho" disabled={Boolean(progreso)}>
            {progreso || 'Enviar a revisión'}
          </button>
        </aside>
      </form>
    </div>
  );
}
