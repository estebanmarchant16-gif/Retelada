import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const TIPOS = [
  ['Fardos sellados', 'De 20 a 60 kg, tal como vienen de la importadora.'],
  ['Ropa por kilo', 'Lotes desde 5 kg, se llevan completos.'],
  ['Retazos y tela de corte', 'Excedente de talleres y confección.'],
  ['Blancos y hogar', 'Sábanas, toallas, cortinas y similares.'],
];

export default function Inicio() {
  const { usuario, esVendedor } = useAuth();
  return (
    <>
      <section className="heroe">
        <div className="contenedor">
          <p className="antetitulo">Piloto en La Pintana</p>
          <h1>Fardos y lotes de ropa usada, a minutos de tu taller.</h1>
          <p className="heroe__bajada">
            Retelada conecta a quienes tienen textiles de segunda mano con revendedores, talleres y recolectores
            cercanos. Origen verificado, retiro coordinado y una política de disputas que te respalda.
          </p>
          <div className="acciones">
            <Link to="/mapa" className="btn btn--primario">
              Ver lotes cerca
            </Link>
            {!usuario && (
              <Link to="/registro" className="btn btn--secundario">
                Quiero vender
              </Link>
            )}
            {esVendedor && (
              <Link to="/publicar" className="btn btn--secundario">
                Publicar un lote
              </Link>
            )}
          </div>
        </div>
      </section>

      <section className="contenedor seccion">
        <h2>Qué se transa</h2>
        <div className="rejilla rejilla--4">
          {TIPOS.map(([t, d]) => (
            <div key={t} className="panel">
              <h3>{t}</h3>
              <p className="tenue">{d}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="contenedor seccion">
        <div className="rejilla rejilla--2">
          <div className="panel">
            <h2>Si compras</h2>
            <ol className="pasos">
              <li>Filtra por formato, tipo de textil, calidad y distancia en el mapa.</li>
              <li>Reserva el lote completo pagando por Mercado Pago un cargo de $1.500 a $5.000, que se devuelve si el lote no corresponde.</li>
              <li>Recibe la dirección exacta y retira con tu código.</li>
            </ol>
            <p className="tenue chico">
              ¿Compras seguido? Con los planes Plus y Premium buscas más lejos, reservas varios lotes a la vez y ves
              primero lo nuevo. <Link to="/planes">Ver planes</Link>
            </p>
          </div>
          <div className="panel">
            <h2>Si vendes</h2>
            <ol className="pasos">
              <li>Publica el lote con fotos, peso y respaldo de origen.</li>
              <li>Retelada lo revisa y lo muestra a compradores cercanos.</li>
              <li>Entregas en tu punto de retiro. Publicar no tiene costo.</li>
            </ol>
          </div>
        </div>
      </section>
    </>
  );
}
