import { useEffect, useState } from 'react';
import { supabase } from '../supabase';
import { clp, validarPeso } from '../lib/constantes';

const TEXTO_CONFIANZA = {
  alta: 'Hay muchos lotes parecidos en nuestros datos.',
  media: 'Hay algunos lotes parecidos en nuestros datos.',
  baja: 'Tenemos pocos datos de este tipo de lote: tómalo solo como orientación.',
};

// Núcleo 4: precio de compra sugerido por kg, calculado en la base de datos con el modelo activo
export default function SugerenciaPrecio({ formato, tipo, calidad, peso, temporada, marca, precioActual, onUsar }) {
  const [sug, setSug] = useState(null);
  const [cargando, setCargando] = useState(false);
  const pesoValido = peso > 0 && !validarPeso(formato, peso);

  useEffect(() => {
    if (!pesoValido) {
      setSug(null);
      return;
    }
    let vigente = true;
    setCargando(true);
    const t = setTimeout(async () => {
      const { data, error } = await supabase.rpc('sugerir_precio', {
        p_formato: formato,
        p_tipo: tipo,
        p_calidad: calidad,
        p_peso_kg: peso,
        p_temporada: temporada || null,
        p_marca: Boolean(marca?.trim()),
      });
      if (!vigente) return;
      if (error) console.error(error);
      setSug(data?.[0] ?? null);
      setCargando(false);
    }, 400); // espera a que el vendedor termine de escribir
    return () => {
      vigente = false;
      clearTimeout(t);
    };
  }, [formato, tipo, calidad, peso, temporada, marca, pesoValido]);

  if (!pesoValido) {
    return <div className="sugerencia sugerencia--vacia">Ingresa el peso para ver un precio sugerido.</div>;
  }
  if (!sug) {
    return cargando ? <div className="sugerencia sugerencia--vacia">Calculando precio sugerido…</div> : null;
  }

  const fuera = precioActual > 0 && (precioActual < sug.min_kg || precioActual > sug.max_kg);
  return (
    <div className={`sugerencia sugerencia--${sug.confianza}`}>
      <div className="sugerencia__fila">
        <div>
          <span className="tenue chico">Precio sugerido por Retelada</span>
          <div className="sugerencia__valor">{clp(sug.sugerido_kg)} / kg</div>
          <span className="chico">
            Rango habitual: {clp(sug.min_kg)} – {clp(sug.max_kg)} por kg · total aprox. {clp(sug.sugerido_kg * peso)}
          </span>
        </div>
        <button type="button" className="btn btn--secundario btn--chico" onClick={() => onUsar(sug.sugerido_kg)}>
          Usar sugerido
        </button>
      </div>
      <p className="chico tenue">
        Confianza {sug.confianza}. {TEXTO_CONFIANZA[sug.confianza]} Basado en precios de compra de importadoras
        (modelo {sug.version}).
      </p>
      {fuera && (
        <p className="chico sugerencia__aviso">
          Tu precio está fuera del rango habitual. Puedes mantenerlo, pero revisa que el título, la calidad y las
          fotos lo justifiquen.
        </p>
      )}
    </div>
  );
}
