import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import Preferencias from './Preferencias';

export default function Layout() {
  const { usuario, perfil, plan, esComprador, esVendedor, esAdmin, salir } = useAuth();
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
            {esComprador && <NavLink to="/mis-reservas">Mis reservas</NavLink>}
            {!esVendedor && !esAdmin && <NavLink to="/planes">Planes</NavLink>}
            {esVendedor && <NavLink to="/mi-tienda">Mi tienda</NavLink>}
            {esAdmin && <NavLink to="/admin">Administración</NavLink>}
            {usuario ? (
              <>
                <Link to="/seguridad" className="nav__usuario" title={`${usuario.email} · Seguridad de la cuenta`}>
                  {perfil?.nombre?.split(' ')[0] ?? 'Mi cuenta'}
                </Link>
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
      {perfil?.estado === 'suspendido' && (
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
        <div className="contenedor pie__fila">
          <span>Retelada · Piloto La Pintana · Proyecto de Título INACAP</span>
          <Link to="/terminos">Términos y condiciones</Link>
        </div>
      </footer>
    </div>
  );
}
