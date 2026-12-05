import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import Preferencias from './Preferencias';
import { iniciales } from '../lib/constantes';

export default function Layout() {
  const { usuario, perfil, plan, esComprador, esVendedor, esAdmin, salir, mfaPendiente } = useAuth();
  // Mientras falte el segundo factor la sesión existe pero está a medio autenticar:
  // la barra no debe ofrecer las secciones privadas, que el guard bloquea igual.
  const dentro = usuario != null && !mfaPendiente;
  const navegar = useNavigate();

  const cerrarSesion = async () => {
    await salir();
    navegar('/');
  };

  return (
    <div className="app">
      <a href="#contenido" className="saltar">
        Saltar al contenido
      </a>
      <header className="cabecera">
        <div className="contenedor cabecera__fila">
          <Link to="/" className="marca">
            <img src="/favicon.svg" alt="" width="28" height="28" />
            Retelada
          </Link>
          <nav className="nav">
            <NavLink to="/mapa">Buscar lotes</NavLink>
            {dentro && esComprador && <NavLink to="/mis-reservas">Mis reservas</NavLink>}
            {(!dentro || (!esVendedor && !esAdmin)) && <NavLink to="/planes">Planes</NavLink>}
            {dentro && esVendedor && <NavLink to="/mi-tienda">Mi tienda</NavLink>}
            {dentro && esAdmin && <NavLink to="/admin">Administración</NavLink>}
            {dentro ? (
              <>
                <NavLink to="/cuenta" className="nav__usuario" title={`Mi cuenta (${usuario.email})`}>
                  <span className="avatar" aria-hidden="true">
                    {iniciales(perfil?.nombre)}
                  </span>
                  {perfil?.nombre?.split(' ')[0] ?? 'Mi cuenta'}
                </NavLink>
                {esComprador && plan && plan.codigo !== 'free' && (
                  <Link to="/planes" className="insignia insignia--plan" title="Tu plan">
                    {plan.nombre}
                  </Link>
                )}
                <button className="btn btn--texto" onClick={cerrarSesion}>
                  Salir
                </button>
              </>
            ) : (
              <>
                <NavLink to="/ingresar">Ingresar</NavLink>
                <Link to="/registro" className="btn btn--primario btn--chico">
                  Crear cuenta
                </Link>
              </>
            )}
            <Preferencias />
          </nav>
        </div>
      </header>
      {dentro && perfil?.estado === 'suspendido' && (
        <div className="banner-suspendido" role="alert">
          <div className="contenedor">
            Tu cuenta está suspendida por un reporte. No puedes publicar, reservar, calificar ni reportar. Si crees que es un
            error, escríbenos.
          </div>
        </div>
      )}
      <main className="principal" id="contenido">
        <Outlet />
      </main>
      <footer className="pie">
        <hr className="pespunte" />
        <div className="contenedor pie__cuerpo">
          <div className="pie__marca">
            <strong>Retelada</strong>
            <span>Marketplace de textiles de segunda mano por lote. Piloto en La Pintana.</span>
            <span>Proyecto de Título, INACAP.</span>
          </div>
          <nav className="pie__columna" aria-label="Explorar">
            <h2>Explorar</h2>
            <Link to="/mapa">Buscar lotes</Link>
            <Link to="/planes">Planes para compradores</Link>
            {dentro ? <Link to="/cuenta">Mi cuenta</Link> : <Link to="/registro">Crear cuenta</Link>}
          </nav>
          <nav className="pie__columna" aria-label="Información">
            <h2>Información</h2>
            <Link to="/terminos">Términos y condiciones</Link>
            <Link to="/terminos#reclamos">Reclamos y restituciones</Link>
            <Link to="/terminos#datos">Datos personales</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
