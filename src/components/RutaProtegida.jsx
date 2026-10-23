import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

// Protege una ruta: exige sesión y, opcionalmente, un rol.
// Es solo comodidad de interfaz: la seguridad real está en las políticas RLS de Supabase.
export default function RutaProtegida({ rol, children }) {
  const { usuario, perfil, cargando } = useAuth();
  const ubicacion = useLocation();

  if (cargando) return <div className="contenedor cargando">Cargando…</div>;
  if (!usuario) return <Navigate to="/ingresar" replace state={{ desde: ubicacion.pathname }} />;
  if (rol && perfil?.rol !== rol) {
    return (
      <div className="contenedor seccion">
        <h1>Sin acceso</h1>
        <p>Esta sección es solo para cuentas de tipo {rol}.</p>
      </div>
    );
  }
  return children;
}
