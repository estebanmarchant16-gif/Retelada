import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

// Protege una ruta: exige sesión y, opcionalmente, un rol.
// Es solo comodidad de interfaz: la seguridad real está en las políticas RLS de Supabase.
export default function RutaProtegida({ rol, children }) {
  const { usuario, perfil, cargando, mfaPendiente } = useAuth();
  const ubicacion = useLocation();

  if (cargando) return <div className="contenedor cargando">Cargando…</div>;
  if (!usuario) return <Navigate to="/ingresar" replace state={{ desde: ubicacion.pathname }} />;
  // Hay sesión, pero está a medio autenticar: falta el segundo factor (nivel aal1).
  // Sin esto el 2FA sería decorativo, porque signInWithPassword ya deja sesión.
  if (mfaPendiente) return <Navigate to="/ingresar" replace state={{ desde: ubicacion.pathname }} />;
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
