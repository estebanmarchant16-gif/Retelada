import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { supabase } from '../supabase';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [usuario, setUsuario] = useState(null); // usuario de Supabase Auth
  const [perfil, setPerfil] = useState(null); // fila de la tabla usuario
  const [cargandoSesion, setCargandoSesion] = useState(true);
  const [perfilDe, setPerfilDe] = useState(null); // uid del perfil ya cargado

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setUsuario(data.session?.user ?? null);
      setCargandoSesion(false);
    });
    const { data } = supabase.auth.onAuthStateChange((_evento, sesion) => {
      setUsuario(sesion?.user ?? null);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const recargarPerfil = useCallback(async () => {
    if (!usuario) {
      setPerfil(null);
      return;
    }
    const { data, error } = await supabase.from('usuario').select('*').eq('id_usuario', usuario.id).maybeSingle();
    if (error) console.error(error);
    setPerfil(data ?? null);
    setPerfilDe(usuario.id);
  }, [usuario]);

  useEffect(() => {
    recargarPerfil();
  }, [recargarPerfil]);

  const valor = {
    usuario,
    perfil,
    cargando: cargandoSesion || (usuario != null && perfilDe !== usuario.id),
    esComprador: perfil?.rol === 'comprador',
    esVendedor: perfil?.rol === 'vendedor',
    esAdmin: perfil?.rol === 'admin',
    recargarPerfil,
    salir: () => supabase.auth.signOut(),
  };

  return <AuthContext.Provider value={valor}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
