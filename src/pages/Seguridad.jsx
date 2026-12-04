import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { mensajeError } from '../lib/errores';
import { fecha } from '../lib/constantes';
import { inscribir, limpiarSinVerificar, listarFactores, quitar } from '../lib/mfa';
import CodigoMFA from '../components/CodigoMFA';

export default function Seguridad() {
  const { usuario, recargarNivelAuth } = useAuth();
  const [factores, setFactores] = useState(null); // null = cargando
  const [inscripcion, setInscripcion] = useState(null); // { id, qr, secreto }
  const [verSecreto, setVerSecreto] = useState(false);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');

  const cargar = useCallback(async () => {
    try {
      const f = await listarFactores();
      setFactores(f);
      return f;
    } catch (err) {
      setError(mensajeError(err));
      setFactores({ verificados: [], sinVerificar: [] });
      return null;
    }
  }, []);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const empezar = async () => {
    setError('');
    setAviso('');
    try {
      // Si quedaron inscripciones a medio terminar, se descartan antes de crear otra
      await limpiarSinVerificar();
      setInscripcion(await inscribir());
      setVerSecreto(false);
    } catch (err) {
      setError(mensajeError(err));
    }
  };

  const cancelar = async () => {
    setInscripcion(null);
    await limpiarSinVerificar();
    cargar();
  };

  const alVerificar = async () => {
    setInscripcion(null);
    setAviso('Verificación en dos pasos activada. Te pediremos un código cada vez que ingreses.');
    await recargarNivelAuth();
    cargar();
  };

  const desactivar = async (idFactor) => {
    setError('');
    setAviso('');
    try {
      await quitar(idFactor);
      setAviso('Verificación en dos pasos desactivada. Tu cuenta vuelve a usar solo la contraseña.');
      await recargarNivelAuth();
      cargar();
    } catch (err) {
      setError(mensajeError(err));
    }
  };

  const activo = (factores?.verificados.length ?? 0) > 0;

  return (
    <div className="contenedor seccion formulario-angosto">
      <h1>Seguridad de la cuenta</h1>
      <p className="tenue chico">{usuario?.email}</p>

      <section className="panel">
        <h2>Verificación en dos pasos</h2>
        <p>
          Además de tu contraseña, al ingresar te pediremos un código de 6 dígitos que genera una aplicación en tu
          teléfono. Si alguien descubre tu contraseña, no le alcanza para entrar.
        </p>

        {factores === null && <p className="cargando">Cargando…</p>}
        {error && <p className="alerta alerta--error">{error}</p>}
        {aviso && <p className="alerta alerta--ok">{aviso}</p>}

        {/* --- Estado: activo --- */}
        {factores && activo && !inscripcion && (
          <>
            <p className="alerta alerta--ok">
              <strong>Activada.</strong> Inscrita el {fecha(factores.verificados[0].created_at)}.
            </p>
            <button className="btn btn--peligro" onClick={() => desactivar(factores.verificados[0].id)}>
              Desactivar
            </button>
            <p className="nota">
              Si cambias de teléfono, desactívala antes y vuelve a inscribirla en el nuevo. Si ya perdiste el acceso a
              la aplicación, escríbenos: no podemos recuperar los códigos, pero podemos quitar el factor para que
              vuelvas a entrar con tu contraseña.
            </p>
          </>
        )}

        {/* --- Estado: inactivo --- */}
        {factores && !activo && !inscripcion && (
          <>
            <p className="alerta alerta--aviso">
              <strong>Desactivada.</strong> Tu cuenta entra solo con la contraseña.
            </p>
            <button className="btn btn--primario" onClick={empezar}>
              Activar verificación en dos pasos
            </button>
          </>
        )}

        {/* --- Estado: inscribiendo --- */}
        {inscripcion && (
          <div className="mfa-inscripcion">
            <ol className="pasos-mfa">
              <li>
                Instala una aplicación de autenticación si no tienes una. Sirven Google Authenticator, Microsoft
                Authenticator, Authy o 1Password, entre otras.
              </li>
              <li>
                Escanea este código con la aplicación:
                <div className="mfa-qr">
                  <img src={inscripcion.qr} alt="Código QR para la aplicación de autenticación" width="200" height="200" />
                </div>
                <button type="button" className="btn btn--texto" onClick={() => setVerSecreto((v) => !v)}>
                  {verSecreto ? 'Ocultar el código manual' : 'No puedo escanear el QR'}
                </button>
                {verSecreto && (
                  <>
                    <p className="chico">Escribe esta clave en la aplicación, eligiendo la opción de ingreso manual:</p>
                    <p className="pre mfa-secreto">{inscripcion.secreto}</p>
                  </>
                )}
              </li>
              <li>Escribe el código que muestra la aplicación. Cambia cada 30 segundos.</li>
            </ol>
            <CodigoMFA
              idFactor={inscripcion.id}
              textoBoton="Activar"
              onVerificado={alVerificar}
              autoFocus
            />
            <button type="button" className="btn btn--texto" onClick={cancelar}>
              Cancelar
            </button>
            <p className="nota">
              Guarda la clave manual en un lugar seguro, o deja la aplicación instalada en más de un dispositivo. Si
              pierdes el teléfono y no tienes respaldo, necesitarás escribirnos para recuperar el acceso.
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
