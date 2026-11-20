import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

// Página a la que vuelve el comprador después de Mercado Pago.
// El parámetro "r" solo decide qué mensaje mostrar: el estado real de la reserva
// está en la base de datos y se ve en Mis reservas.
const MENSAJES = {
  confirmada: {
    icono: '✅',
    titulo: 'Pago aprobado',
    texto: 'Tu reserva quedó confirmada. En Mis reservas están la dirección exacta y tu código de retiro.',
  },
  ya_registrado: {
    icono: '✅',
    titulo: 'Pago registrado',
    texto: 'Este pago ya estaba confirmado. Revisa tu reserva para ver la dirección y el código de retiro.',
  },
  rechazado: {
    icono: '❌',
    titulo: 'Pago rechazado',
    texto: 'Mercado Pago rechazó el pago. No se hizo ningún cobro y la reserva se liberó. Puedes volver a reservar el lote si sigue disponible.',
  },
  anulado: {
    icono: '↩️',
    titulo: 'Pago anulado',
    texto: 'Saliste de Mercado Pago sin pagar. No se hizo ningún cobro. Tu reserva sigue guardada por unos minutos: puedes pagarla desde Mis reservas.',
  },
  devuelto: {
    icono: '↩️',
    titulo: 'Cargo devuelto',
    texto: 'La reserva ya no estaba vigente cuando llegó el pago, así que devolvimos el cargo a tu medio de pago.',
  },
  devolucion_pendiente: {
    icono: '⏳',
    titulo: 'Devolución en proceso',
    texto: 'La reserva ya no estaba vigente cuando llegó el pago. La devolución del cargo quedó registrada y se completará automáticamente.',
  },
  pendiente: {
    icono: '⏳',
    titulo: 'Estamos confirmando tu pago',
    texto: 'Mercado Pago no respondió a tiempo. Tu reserva sigue guardada: entra a Mis reservas y presiona "Ya pagué, revisar". No pagues de nuevo.',
  },
  en_curso: {
    icono: '⏳',
    titulo: 'Pago sin terminar',
    texto: 'El pago aún no se completa. Tu reserva sigue guardada por unos minutos: puedes pagarla desde Mis reservas.',
  },
};
const DESCONOCIDO = {
  icono: '❔',
  titulo: 'No pudimos identificar el pago',
  texto: 'Revisa el estado de tu reserva en Mis reservas.',
};

export default function PagoResultado() {
  const [params] = useSearchParams();
  const { usuario } = useAuth();
  const m = MENSAJES[params.get('r')] ?? DESCONOCIDO;
  return (
    <div className="contenedor seccion resultado-pago">
      <div className="panel">
        <p className="icono" aria-hidden="true">
          {m.icono}
        </p>
        <h1>{m.titulo}</h1>
        <p>{m.texto}</p>
        <div className="acciones" style={{ justifyContent: 'center' }}>
          <Link to={usuario ? '/mis-reservas' : '/ingresar'} state={{ desde: '/mis-reservas' }} className="btn btn--primario">
            Ir a Mis reservas
          </Link>
          <Link to="/mapa" className="btn btn--secundario">
            Buscar lotes
          </Link>
        </div>
      </div>
    </div>
  );
}
