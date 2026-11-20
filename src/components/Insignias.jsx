import { ESTADOS_PUBLICACION, ESTADOS_TRANSACCION } from '../lib/constantes';

export function EstadoLote({ estado }) {
  return <span className={`insignia insignia--${estado}`}>{ESTADOS_PUBLICACION[estado] ?? estado}</span>;
}

export function EstadoReserva({ estado }) {
  return <span className={`insignia insignia--${estado}`}>{ESTADOS_TRANSACCION[estado] ?? estado}</span>;
}

export function Verificado({ si, texto = 'Origen verificado' }) {
  if (!si) return null;
  return (
    <span className="insignia insignia--verificado" title="Revisado por Retelada">
      ✓ {texto}
    </span>
  );
}
