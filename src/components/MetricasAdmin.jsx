import { useEffect, useState } from 'react';
import { supabase } from '../supabase';
import { clp } from '../lib/constantes';

// Panel de métricas de la plataforma (RF-19).
//
// Se separan dos cosas que el administrador lee distinto:
//   * Ahora mismo: lo que está vivo y pide atención hoy. No depende del período.
//   * En el período: lo que ocurrió entre dos fechas, con el período anterior
//     al lado para que se vea si sube o baja sin hacer la cuenta.
//
// El ingreso es neto: los cargos cobrados menos los restituidos por reclamos
// acogidos. El bruto daría una cifra que la plataforma no se queda.

const PERIODOS = [
  [7, '7 días'],
  [30, '30 días'],
  [90, '90 días'],
];

const entero = (n) => (n ?? 0).toLocaleString('es-CL');

// Variación respecto al período anterior. Sin base previa no se inventa un
// porcentaje: "sin comparación" es más honesto que un 100% engañoso.
function variacion(actual, previo) {
  if (!previo) return null;
  const pct = Math.round(((actual - previo) / previo) * 100);
  if (pct === 0) return { texto: 'igual que el período anterior', signo: 'igual' };
  return {
    texto: `${pct > 0 ? '+' : ''}${pct}% respecto al período anterior`,
    signo: pct > 0 ? 'sube' : 'baja',
  };
}

function Cifra({ rotulo, valor, nota, alerta }) {
  return (
    <div className={`panel${alerta ? ' panel--atencion' : ''}`}>
      <span className="tenue">{rotulo}</span>
      <strong>{valor}</strong>
      {nota && <span className="tenue chico">{nota}</span>}
    </div>
  );
}

// Gráfico de barras en SVG: son pocos días y una barra por día basta para ver
// la forma. No se trae una biblioteca de gráficos para esto.
function Serie({ datos }) {
  if (!datos.length) return null;
  const maximo = Math.max(1, ...datos.map((d) => d.transacciones));
  const ancho = 100 / datos.length;

  return (
    <div className="serie">
      <svg viewBox="0 0 100 28" preserveAspectRatio="none" role="img" aria-label="Transacciones concretadas por día">
        {datos.map((d, i) => (
          <rect
            key={d.dia}
            x={i * ancho + ancho * 0.15}
            y={28 - (d.transacciones / maximo) * 26}
            width={ancho * 0.7}
            height={Math.max((d.transacciones / maximo) * 26, d.transacciones ? 0.6 : 0)}
            rx="0.4"
          >
            <title>{`${d.dia}: ${d.transacciones} transacciones · ${clp(d.ingreso)}`}</title>
          </rect>
        ))}
      </svg>
      <div className="serie__pie tenue chico">
        <span>{datos[0]?.dia}</span>
        <span>{datos[datos.length - 1]?.dia}</span>
      </div>
    </div>
  );
}

export default function MetricasAdmin({ onError }) {
  const [dias, setDias] = useState(30);
  const [m, setM] = useState(null);
  const [serie, setSerie] = useState([]);
  const [cargando, setCargando] = useState(true);

  useEffect(() => {
    let vigente = true;
    setCargando(true);
    Promise.all([
      supabase.rpc('metricas_admin', { p_dias: dias }),
      supabase.rpc('metricas_admin_serie', { p_dias: dias }),
    ])
      .then(([resumen, diaria]) => {
        if (!vigente) return;
        if (resumen.error || diaria.error) {
          onError?.((resumen.error ?? diaria.error).message);
          return;
        }
        setM(resumen.data?.[0] ?? null);
        setSerie(diaria.data ?? []);
      })
      .finally(() => vigente && setCargando(false));
    return () => {
      vigente = false;
    };
  }, [dias, onError]);

  if (cargando && !m) return <p className="tenue">Cargando métricas…</p>;
  if (!m) return <p className="tenue">No hay métricas disponibles.</p>;

  const vTx = variacion(m.transacciones, m.transacciones_previo);
  const vIngreso = variacion(m.ingreso_neto, m.ingreso_neto_previo);

  return (
    <div className="metricas">
      <h2>Ahora mismo</h2>
      <p className="tenue">Lo que está vivo en la plataforma en este momento.</p>
      <div className="rejilla rejilla--3 indicadores metricas__ahora">
        <Cifra rotulo="Lotes publicados" valor={entero(m.lotes_publicados)} />
        <Cifra rotulo="Reservas en curso" valor={entero(m.reservas_en_curso)} />
        <Cifra
          rotulo="Lotes en revisión"
          valor={entero(m.lotes_en_revision)}
          alerta={m.lotes_en_revision > 0}
          nota={m.lotes_en_revision > 0 ? 'Esperan tu decisión' : null}
        />
        <Cifra
          rotulo="Reclamos abiertos"
          valor={entero(m.reclamos_abiertos)}
          alerta={m.reclamos_abiertos > 0}
          nota={m.reclamos_abiertos > 0 ? 'Plazo de 5 días hábiles' : null}
        />
        <Cifra
          rotulo="Reportes pendientes"
          valor={entero(m.reportes_pendientes)}
          alerta={m.reportes_pendientes > 0}
        />
        <Cifra
          rotulo="Vendedores sin verificar"
          valor={entero(m.vendedores_por_verificar)}
          nota="Con lotes vivos"
        />
      </div>

      <div className="metricas__cabecera">
        <h2>En el período</h2>
        <div className="grupo-opciones grupo-opciones--linea">
          {PERIODOS.map(([v, t]) => (
            <label key={v} className={`opcion${dias === v ? ' opcion--activa' : ''}`}>
              <input type="radio" name="periodo" value={v} checked={dias === v} onChange={() => setDias(v)} />
              {t}
            </label>
          ))}
        </div>
      </div>

      <div className="rejilla rejilla--4 indicadores">
        <Cifra rotulo="Transacciones concretadas" valor={entero(m.transacciones)} nota={vTx?.texto} />
        <Cifra rotulo="Ingreso neto por cargos" valor={clp(m.ingreso_neto)} nota={vIngreso?.texto} />
        <Cifra
          rotulo="Cargos restituidos"
          valor={clp(m.cargos_restituidos)}
          nota={m.cargos_restituidos > 0 ? 'Ya descontados del ingreso' : null}
        />
        <Cifra rotulo="Cuentas nuevas" valor={entero(m.cuentas_nuevas)} />
      </div>

      <h3>Transacciones por día</h3>
      <Serie datos={serie} />
      <p className="tenue chico">
        Se publicaron {entero(m.lotes_nuevos)} lotes en estos {m.dias} días. Pasa el cursor sobre una barra para ver el
        detalle del día.
      </p>
    </div>
  );
}
