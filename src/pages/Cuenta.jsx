import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase } from '../supabase';
import { useAuth } from '../context/AuthContext';
import { mensajeError } from '../lib/errores';
import { clp, CONTACTO_EMAIL, iniciales, TIPOS_ACTOR } from '../lib/constantes';
import { LETRAS, NOMBRE_LETRA, usePreferencias } from '../lib/preferencias';
import DosPasos from '../components/DosPasos';
import Notificaciones from '../components/Notificaciones';
import PreferenciasBusqueda from '../components/PreferenciasBusqueda';

// Mi cuenta. Todo lo que se edita aquí usa columnas que ya existen en la tabla
// usuario (nombre, telefono, preferencias) o vive en el navegador (apariencia):
// no cambia el modelo de datos del informe.

// Solo el día: para "miembro desde" o "aceptados el" la hora no aporta
const dia = (iso) => new Date(iso).toLocaleDateString('es-CL', { day: 'numeric', month: 'long', year: 'numeric' });

const NOMBRE_ROL = { comprador: 'Comprador', vendedor: 'Vendedor', admin: 'Administrador' };

function nombreActor(rol, tipo) {
  const lista = TIPOS_ACTOR[rol] ?? [...TIPOS_ACTOR.comprador, ...TIPOS_ACTOR.vendedor];
  return lista.find(([v]) => v === tipo)?.[1] ?? tipo;
}

export default function Cuenta() {
  const { usuario, perfil, plan, esComprador, esVendedor, salir } = useAuth();

  const secciones = [
    ['perfil', 'Perfil'],
    esComprador && ['busqueda', 'Preferencias de búsqueda'],
    (esComprador || esVendedor) && ['plan', esComprador ? 'Plan y crédito' : 'Estado de vendedor'],
    ['notificaciones', 'Avisos'],
    ['apariencia', 'Apariencia'],
    ['seguridad', 'Seguridad'],
    ['datos', 'Tus datos'],
  ].filter(Boolean);

  return (
    <div className="contenedor seccion cuenta">
      <header className="cuenta__cabecera">
        <span className="avatar avatar--grande" aria-hidden="true">
          {iniciales(perfil?.nombre)}
        </span>
        <div>
          <h1>Mi cuenta</h1>
          <p className="tenue">
            {perfil?.nombre}, {(NOMBRE_ROL[perfil?.rol] ?? perfil?.rol)?.toLowerCase()} (
            {nombreActor(perfil?.rol, perfil?.tipo_actor)?.toLowerCase()})
          </p>
        </div>
      </header>

      <div className="cuenta__cuerpo">
        <nav className="cuenta__indice" aria-label="Secciones de la cuenta">
          <ul>
            {secciones.map(([id, t]) => (
              <li key={id}>
                <a href={`#${id}`}>{t}</a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="cuenta__secciones">
          <Perfil />
          {esComprador && (
            <section id="busqueda" className="cuenta__seccion">
              <h2>Preferencias de búsqueda</h2>
              <p className="tenue">
                Elige lo que buscas y el mapa te muestra primero los lotes que más calzan. Siempre ves todos los lotes.
              </p>
              <PreferenciasBusqueda comoSeccion />
            </section>
          )}
          {esComprador && (
            <section id="plan" className="cuenta__seccion">
              <h2>Plan y crédito</h2>
              <dl className="ficha-cuenta">
                <div>
                  <dt>Plan actual</dt>
                  <dd>
                    {plan?.nombre ?? 'Básico'}
                    {plan?.vence_en && <span className="tenue">, vigente hasta el {dia(plan.vence_en)}</span>}
                  </dd>
                </div>
                {plan?.reservas_simultaneas != null && (
                  <div>
                    <dt>Reservas en uso</dt>
                    <dd>
                      {plan.reservas_vigentes ?? 0} de {plan.reservas_simultaneas}
                    </dd>
                  </div>
                )}
                <div>
                  <dt>Crédito disponible</dt>
                  <dd>
                    <span className="saldo-credito">{clp(perfil?.saldo_credito ?? 0)}</span>
                    <span className="tenue chico"> Se descuenta solo del cargo de tu próxima reserva.</span>
                  </dd>
                </div>
              </dl>
              <Link to="/planes" className="btn btn--secundario btn--chico">
                Ver planes
              </Link>
            </section>
          )}
          {esVendedor && (
            <section id="plan" className="cuenta__seccion">
              <h2>Estado de vendedor</h2>
              {perfil?.vendedor_verificado ? (
                <p className="alerta alerta--ok">
                  <strong>Vendedor verificado.</strong> Tus lotes muestran la marca de origen verificado.
                </p>
              ) : (
                <p className="alerta alerta--info">
                  Aún no estás verificado. La verificación la otorga Retelada tras revisar el respaldo de origen de tus
                  publicaciones; no tienes que pedirla.
                </p>
              )}
              <Link to="/mi-tienda" className="btn btn--secundario btn--chico">
                Ir a mi tienda
              </Link>
            </section>
          )}
          <Notificaciones />
          <Apariencia />
          <section id="seguridad" className="cuenta__seccion">
            <h2>Seguridad</h2>
            <CambiarClave />
            <hr className="cuenta__separador" />
            <DosPasos />
          </section>
          <TusDatos usuario={usuario} perfil={perfil} salir={salir} />
        </div>
      </div>
    </div>
  );
}

function Perfil() {
  const { usuario, perfil, recargarPerfil } = useAuth();
  const [nombre, setNombre] = useState(perfil?.nombre ?? '');
  const [telefono, setTelefono] = useState(perfil?.telefono ?? '');
  const [estado, setEstado] = useState('');
  const [error, setError] = useState('');

  const sinCambios = nombre.trim() === (perfil?.nombre ?? '') && telefono.trim() === (perfil?.telefono ?? '');

  const guardar = async (e) => {
    e.preventDefault();
    setError('');
    setEstado('');
    const n = nombre.trim();
    if (n.length < 3) return setError('El nombre debe tener al menos 3 caracteres.');
    const t = telefono.trim();
    if (t && !/^[+\d\s()-]{8,20}$/.test(t)) return setError('Revisa el teléfono: solo números, espacios y el signo +.');
    setEstado('Guardando…');
    const { error: err } = await supabase
      .from('usuario')
      .update({ nombre: n, telefono: t || null })
      .eq('id_usuario', usuario.id);
    if (err) {
      setEstado('');
      return setError(mensajeError(err));
    }
    await recargarPerfil();
    setEstado('Cambios guardados.');
  };

  return (
    <section id="perfil" className="cuenta__seccion">
      <h2>Perfil</h2>
      <form className="formulario" onSubmit={guardar}>
        <div className="fila-campos">
          <label>
            Nombre o razón social
            <input value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={100} required />
          </label>
          <label>
            Teléfono (opcional)
            <input type="tel" value={telefono} onChange={(e) => setTelefono(e.target.value)} maxLength={20} placeholder="+56 9 …" />
          </label>
        </div>
        <p className="nota">
          Tu teléfono no se muestra a otros usuarios. La coordinación del retiro se hace por los mensajes de la reserva.
        </p>
        <dl className="ficha-cuenta">
          <div>
            <dt>Correo</dt>
            <dd>{usuario?.email}</dd>
          </div>
          <div>
            <dt>Comuna</dt>
            <dd>{perfil?.comuna}</dd>
          </div>
          <div>
            <dt>Miembro desde</dt>
            <dd>{perfil?.creado_en ? dia(perfil.creado_en) : '—'}</dd>
          </div>
        </dl>
        {error && <p className="alerta alerta--error">{error}</p>}
        <div className="acciones">
          <button className="btn btn--primario" disabled={sinCambios || estado === 'Guardando…'}>
            {estado === 'Guardando…' ? 'Guardando…' : 'Guardar cambios'}
          </button>
          {estado && estado !== 'Guardando…' && (
            <span className="tenue chico" role="status">
              {estado}
            </span>
          )}
        </div>
      </form>
    </section>
  );
}

function Apariencia() {
  const { tema, letra, fijarTema, fijarLetra } = usePreferencias();
  return (
    <section id="apariencia" className="cuenta__seccion">
      <h2>Apariencia</h2>
      <p className="tenue">Se guarda en este navegador y se aplica al instante.</p>
      <div className="opciones-apariencia">
        <fieldset className="grupo-opciones">
          <legend>Tema</legend>
          {[
            ['claro', 'Claro'],
            ['oscuro', 'Oscuro'],
          ].map(([v, t]) => (
            <label key={v} className={`opcion${tema === v ? ' opcion--activa' : ''}`}>
              <input type="radio" name="tema" value={v} checked={tema === v} onChange={() => fijarTema(v)} />
              <span className={`opcion__muestra opcion__muestra--${v}`} aria-hidden="true" />
              {t}
            </label>
          ))}
        </fieldset>
        <fieldset className="grupo-opciones">
          <legend>Tamaño de letra</legend>
          {LETRAS.map((v) => (
            <label key={v} className={`opcion${letra === v ? ' opcion--activa' : ''}`}>
              <input type="radio" name="letra" value={v} checked={letra === v} onChange={() => fijarLetra(v)} />
              <span className={`opcion__letra opcion__letra--${v}`} aria-hidden="true">
                Aa
              </span>
              {NOMBRE_LETRA[v]}
            </label>
          ))}
        </fieldset>
      </div>
    </section>
  );
}

function CambiarClave() {
  const [clave, setClave] = useState('');
  const [repetir, setRepetir] = useState('');
  const [estado, setEstado] = useState('');
  const [error, setError] = useState('');

  const cambiar = async (e) => {
    e.preventDefault();
    setError('');
    setEstado('');
    if (clave.length < 8) return setError('La contraseña nueva debe tener al menos 8 caracteres.');
    if (clave !== repetir) return setError('Las dos contraseñas no coinciden.');
    setEstado('Guardando…');
    const { error: err } = await supabase.auth.updateUser({ password: clave });
    if (err) {
      setEstado('');
      return setError(mensajeError(err));
    }
    setClave('');
    setRepetir('');
    setEstado('Contraseña cambiada. Úsala la próxima vez que ingreses.');
  };

  return (
    <form className="formulario" onSubmit={cambiar}>
      <h3>Cambiar contraseña</h3>
      <div className="fila-campos">
        <label>
          Contraseña nueva
          <input type="password" value={clave} onChange={(e) => setClave(e.target.value)} autoComplete="new-password" minLength={8} />
        </label>
        <label>
          Repite la contraseña nueva
          <input type="password" value={repetir} onChange={(e) => setRepetir(e.target.value)} autoComplete="new-password" minLength={8} />
        </label>
      </div>
      {error && <p className="alerta alerta--error">{error}</p>}
      <div className="acciones">
        <button className="btn btn--secundario" disabled={!clave || estado === 'Guardando…'}>
          {estado === 'Guardando…' ? 'Guardando…' : 'Cambiar contraseña'}
        </button>
        {estado && estado !== 'Guardando…' && (
          <span className="tenue chico" role="status">
            {estado}
          </span>
        )}
      </div>
    </form>
  );
}

function TusDatos({ usuario, perfil, salir }) {
  const navegar = useNavigate();
  const cerrarSesion = async () => {
    await salir();
    navegar('/');
  };
  // RNF-08: cualquier usuario puede solicitar la eliminación de su cuenta y sus
  // datos (Ley N° 21.719). La solicitud se envía por correo con los datos que
  // Retelada necesita para identificar la cuenta.
  const asunto = 'Solicitud de eliminación de cuenta';
  const cuerpo = [
    'Solicito la eliminación de mi cuenta de Retelada y de mis datos personales, conforme a la Ley N° 21.719.',
    '',
    `Correo de la cuenta: ${usuario?.email ?? ''}`,
    `Identificador: ${usuario?.id ?? ''}`,
    `Nombre: ${perfil?.nombre ?? ''}`,
  ].join('\n');
  const enlace = `mailto:${CONTACTO_EMAIL}?subject=${encodeURIComponent(asunto)}&body=${encodeURIComponent(cuerpo)}`;

  return (
    <section id="datos" className="cuenta__seccion">
      <h2>Tus datos</h2>
      <dl className="ficha-cuenta">
        <div>
          <dt>Términos aceptados</dt>
          <dd>
            Versión {perfil?.terminos_version}
            {perfil?.terminos_aceptados_en && <span className="tenue">, el {dia(perfil.terminos_aceptados_en)}</span>}.{' '}
            <Link to="/terminos">Leer los términos</Link>
          </dd>
        </div>
      </dl>

      <div className="zona-eliminar">
        <h3>Eliminar tu cuenta</h3>
        <p>
          Puedes pedir que eliminemos tu cuenta y tus datos personales. Las reservas en curso y los reclamos abiertos
          deben cerrarse antes. Los registros de operaciones pueden conservarse el tiempo que la ley exige, sin datos que
          te identifiquen más allá de lo necesario.
        </p>
        <a href={enlace} className="btn btn--peligro btn--chico">
          Solicitar eliminación de la cuenta
        </a>
        <p className="nota">
          Se abrirá tu correo con la solicitud ya escrita, dirigida a {CONTACTO_EMAIL}. Respondemos desde ese mismo correo.
        </p>
      </div>

      <button type="button" className="btn btn--secundario" onClick={cerrarSesion}>
        Cerrar sesión
      </button>
    </section>
  );
}
