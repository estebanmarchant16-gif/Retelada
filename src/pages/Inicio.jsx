import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { CARGO, clp, COMUNA_PILOTO } from '../lib/constantes';
import Fardo from '../components/Fardo';

// Cada formato con su muestra de tela: el patrón de la muestra se define en
// styles.css (.muestra--<clave>).
const TIPOS = [
  ['fardo', 'Fardos sellados', 'De 20 a 60 kg, tal como vienen de la importadora.'],
  ['kilo', 'Ropa por kilo', 'Lotes desde 5 kg, se llevan completos.'],
  ['retazo', 'Retazos y tela de corte', 'Excedente de talleres y confección.'],
  ['blancos', 'Blancos y hogar', 'Sábanas, toallas, cortinas y similares.'],
];

const RESGUARDOS = [
  ['Código de retiro', 'La operación se cierra solo cuando entregas tu código de 6 dígitos al recibir el lote.'],
  ['Ubicación protegida', 'El mapa muestra cada punto desplazado unos 100 m. La dirección exacta llega al reservar.'],
  ['Cargo restituible', 'Si el lote no corresponde y tu reclamo se acoge, recuperas el cargo como crédito o devolución.'],
  ['Lotes revisados', 'Cada publicación pasa por revisión antes de aparecer, y se marca cuando el origen está verificado.'],
  ['Cuenta protegida', 'Verificación en dos pasos opcional y un captcha que frena las cuentas automáticas.'],
];

export default function Inicio() {
  const { usuario, esComprador, esVendedor } = useAuth();

  return (
    <>
      <section className="portada">
        <div className="contenedor portada__fila">
          <div className="portada__texto">
            <span className="etiqueta-colgante">Piloto en {COMUNA_PILOTO}</span>
            <h1 className="portada__titulo">Fardos y lotes de ropa usada, a minutos de tu taller.</h1>
            <p className="portada__bajada">
              Retelada conecta a quienes tienen textiles de segunda mano con revendedores, talleres y recolectores
              cercanos. Origen revisado, retiro coordinado y un reclamo que te respalda si el lote no corresponde.
            </p>
            <div className="acciones">
              {esVendedor ? (
                <>
                  <Link to="/publicar" className="btn btn--pespunte btn--grande">
                    Publicar un lote
                  </Link>
                  <Link to="/mi-tienda" className="btn btn--sobre-oscuro btn--grande">
                    Ir a mi tienda
                  </Link>
                </>
              ) : (
                <>
                  <Link to="/mapa" className="btn btn--pespunte btn--grande">
                    Ver lotes cerca
                  </Link>
                  {esComprador ? (
                    <Link to="/mis-reservas" className="btn btn--sobre-oscuro btn--grande">
                      Mis reservas
                    </Link>
                  ) : (
                    !usuario && (
                      <Link to="/registro" className="btn btn--sobre-oscuro btn--grande">
                        Quiero vender
                      </Link>
                    )
                  )}
                </>
              )}
            </div>
            {!usuario && <p className="portada__nota">Publicar no tiene costo. Buscar tampoco: puedes ver el mapa sin cuenta.</p>}
          </div>
          <div className="portada__ilustracion">
            <Fardo />
          </div>
        </div>
        <hr className="pespunte portada__costura" />
      </section>

      <section className="contenedor seccion">
        <h2 className="titulo-seccion">Qué se transa</h2>
        <ul className="muestras">
          {TIPOS.map(([clave, titulo, texto]) => (
            <li key={clave} className="muestra">
              <div className={`muestra__tela muestra--${clave}`} aria-hidden="true" />
              <div className="muestra__cuerpo">
                <h3>{titulo}</h3>
                <p>{texto}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="contenedor seccion caminos">
        <div className="camino">
          <h2 className="titulo-seccion">Si compras</h2>
          <ol className="pasos-numerados">
            <li>Filtra por formato, tipo de textil, calidad y distancia en el mapa.</li>
            <li>
              Reserva el lote completo pagando por Mercado Pago un cargo de {clp(CARGO.minimo)} a {clp(CARGO.tope)},
              que se restituye si el lote no corresponde.
            </li>
            <li>Recibe la dirección exacta y retira con tu código.</li>
          </ol>
          <p className="tenue chico">
            ¿Compras seguido? Con los planes Plus y Premium buscas más lejos, reservas varios lotes a la vez y ves
            primero lo nuevo. <Link to="/planes">Ver planes</Link>
          </p>
        </div>
        <div className="camino">
          <h2 className="titulo-seccion">Si vendes</h2>
          <ol className="pasos-numerados">
            <li>Publica el lote con fotos, peso y respaldo de origen.</li>
            <li>Retelada lo revisa y lo muestra a compradores cercanos.</li>
            <li>Entregas en tu punto de retiro. Publicar no tiene costo.</li>
          </ol>
        </div>
      </section>

      <section className="contenedor seccion">
        <h2 className="titulo-seccion">Lo que te protege</h2>
        <dl className="resguardos">
          {RESGUARDOS.map(([t, d]) => (
            <div key={t} className="resguardo">
              <dt>{t}</dt>
              <dd>{d}</dd>
            </div>
          ))}
        </dl>
      </section>

      {(!usuario || esComprador || esVendedor) && (
      <section className="banda">
        <div className="contenedor banda__fila">
          {esVendedor ? (
            <>
              <div>
                <h2 className="banda__titulo">¿Tienes un lote listo?</h2>
                <p>Publícalo hoy y aparece en el mapa de los compradores cercanos apenas se apruebe.</p>
              </div>
              <Link to="/publicar" className="btn btn--pespunte btn--grande">
                Publicar un lote
              </Link>
            </>
          ) : esComprador ? (
            <>
              <div>
                <h2 className="banda__titulo">Hay lotes nuevos cada día</h2>
                <p>Guarda tus preferencias de búsqueda y te mostramos primero lo que más te sirve.</p>
              </div>
              <Link to="/mapa" className="btn btn--pespunte btn--grande">
                Ver lotes cerca
              </Link>
            </>
          ) : (
            <>
              <div>
                <h2 className="banda__titulo">Crea tu cuenta en un minuto</h2>
                <p>Para comprar o para vender. Solo necesitas un correo.</p>
              </div>
              <Link to="/registro" className="btn btn--pespunte btn--grande">
                Crear cuenta
              </Link>
            </>
          )}
        </div>
      </section>
      )}
    </>
  );
}
