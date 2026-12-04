import { useState } from 'react';
import { mensajeError } from '../lib/errores';
import { verificar } from '../lib/mfa';

// Campo de código de 6 dígitos con su botón. Lo usan el ingreso (desafío) y
// la página de seguridad (cierre de la inscripción).
export default function CodigoMFA({ idFactor, textoBoton = 'Verificar', onVerificado, autoFocus = false }) {
  const [codigo, setCodigo] = useState('');
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);

  const enviar = async (e) => {
    e.preventDefault();
    setError('');
    if (codigo.replace(/\s/g, '').length !== 6) return setError('El código tiene 6 dígitos.');
    setEnviando(true);
    try {
      await verificar(idFactor, codigo);
      setCodigo('');
      await onVerificado();
    } catch (err) {
      setError(mensajeError(err));
    } finally {
      setEnviando(false);
    }
  };

  return (
    <form onSubmit={enviar} className="formulario">
      <label>
        Código de 6 dígitos
        <input
          value={codigo}
          onChange={(e) => setCodigo(e.target.value.replace(/[^\d\s]/g, '').slice(0, 7))}
          inputMode="numeric"
          autoComplete="one-time-code"
          placeholder="000000"
          className="campo-codigo"
          required
          autoFocus={autoFocus}
        />
      </label>
      {error && <p className="alerta alerta--error">{error}</p>}
      <button className="btn btn--primario" disabled={enviando}>
        {enviando ? 'Verificando…' : textoBoton}
      </button>
    </form>
  );
}
