import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { supabase } from '../supabase';
import { nivelAuth } from '../lib/mfa';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [usuario, setUsuario] = useState(null); // usuario de Supabase Auth
  const [perfil, setPerfil] = useState(null); // fila de la tabla usuario
  const [cargandoSesion, setCargandoSesion] = useState(true);
  const [perfilDe, setPerfilDe] = useState(null); // uid del perfil ya cargado
  const [planes, setPlanes] = useState([]); // catálogo de planes (tabla plan)
  const [miPlan, setMiPlan] = useState(null); // resultado de mi_plan(): plan vigente, vencimiento, reservas en uso
  // Nivel de autenticación (MFA). 'pendiente' = hay sesión, pero falta el segundo factor.
  const [nivel, setNivel] = useState({ actual: null, alcanzable: null, pendiente: false, activo: false });
  const [nivelDe, setNivelDe] = useState(null); // uid cuyo nivel ya se consultó

  const recargarNivelAuth = useCallback(async () => {
    const n = await nivelAuth();
    setNivel(n);
    return n;
  }, []);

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

  // El nivel se consulta por usuario: al ingresar, al verificar el segundo
  // factor y al inscribirlo o quitarlo (esas tres recargan a mano).
  useEffect(() => {
    if (!usuario) {
      setNivel({ actual: null, alcanzable: null, pendiente: false, activo: false });
      setNivelDe(null);
      return;
    }
    let vigente = true;
    // finally y no then: aunque la consulta falle, la página deja de esperar
    recargarNivelAuth()
      .catch(() => null)
      .finally(() => {
        if (vigente) setNivelDe(usuario.id);
      });
    return () => {
      vigente = false;
    };
  }, [usuario, recargarNivelAuth]);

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
    cargando:
      cargandoSesion ||
      (usuario != null && (perfilDe !== usuario.id || nivelDe !== usuario.id)),
    // MFA: 'mfaPendiente' bloquea las rutas protegidas hasta superar el segundo factor
    mfaPendiente: nivel.pendiente,
    mfaActivo: nivel.activo,
    recargarNivelAuth,
    esComprador: perfil?.rol === 'comprador',
    esVendedor: perfil?.rol === 'vendedor',
    esAdmin: perfil?.rol === 'admin',
    recargarPerfil,
    salir: () => supabase.auth.signOut(),
  };

  return <AuthContext.Provider value={valor}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
