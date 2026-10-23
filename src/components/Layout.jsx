import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function Layout() {
  const { usuario, perfil, esVendedor, esAdmin, salir } = useAuth();
  const navegar = useNavigate();

  const cerrarSesion = async () => {
    await salir();
    navegar('/');
  };

  return (
    <div className="app">
      <header className="cabecera">
        <div className="contenedor cabecera__fila">
          <Link to="/" className="marca">
            <img src="/favicon.svg" alt="" width="28" height="28" />
            Retelada
          </Link>
          <nav className="nav">
            <NavLink to="/mapa">Buscar lotes</NavLink>
            {esVendedor && <NavLink to="/mi-tienda">Mi tienda</NavLink>}
            {esAdmin && <NavLink to="/admin">Administración</NavLink>}
            {usuario ? (
              <>
                <span className="nav__usuario" title={usuario.email}>
                  {perfil?.nombre?.split(' ')[0] ?? 'Mi cuenta'}
                </span>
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
          </nav>
        </div>
      </header>
      <main className="principal">
        <Outlet />
      </main>
      <footer className="pie">
        <div className="contenedor">Retelada · Piloto La Pintana · Proyecto de Título INACAP</div>
      </footer>
    </div>
  );
}
