import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { supabase } from '../supabase';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [usuario, setUsuario] = useState(null); // usuario de Supabase Auth
  const [perfil, setPerfil] = useState(null); // fila de la tabla usuario
  const [cargandoSesion, setCargandoSesion] = useState(true);
  const [perfilDe, setPerfilDe] = useState(null); // uid del perfil ya cargado
  const [planes, setPlanes] = useState([]); // catálogo de planes (tabla plan)
  const [miPlan, setMiPlan] = useState(null); // resultado de mi_plan(): plan vigente, vencimiento, reservas en uso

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

  // Catálogo de planes y plan vigente. Si la base de datos aún no tiene los planes (script 10),
  // queda vacío y la página funciona como antes.
  const cargarPlanes = useCallback(async (conSesion) => {
    const { data } = await supabase.from('plan').select('*').order('orden');
    setPlanes(data ?? []);
    if (!conSesion) return setMiPlan(null);
    const { data: mio, error } = await supabase.rpc('mi_plan');
    if (error) console.error(error);
    setMiPlan(mio?.[0] ?? null);
  }, []);

  const recargarPerfil = useCallback(async () => {
    if (!usuario) {
      setPerfil(null);
      cargarPlanes(false);
      return;
    }
    const [{ data, error }] = await Promise.all([
      supabase.from('usuario').select('*').eq('id_usuario', usuario.id).maybeSingle(),
      cargarPlanes(true),
    ]);
    if (error) console.error(error);
    setPerfil(data ?? null);
    setPerfilDe(usuario.id);
  }, [usuario, cargarPlanes]);

  useEffect(() => {
    recargarPerfil();
  }, [recargarPerfil]);

  // Plan vigente con sus beneficios (visitante y vendedor: Básico)
  const codigoPlan = miPlan?.codigo ?? 'free';
  const fichaPlan = planes.find((p) => p.codigo === codigoPlan);
  const plan = fichaPlan ? { ...fichaPlan, ...(miPlan ?? {}), codigo: codigoPlan } : null;

  const valor = {
    usuario,
    perfil,
    planes,
    plan,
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
