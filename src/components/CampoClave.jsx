import { useId, useState } from 'react';

// Input de contraseña con botón para mostrar/ocultar el texto.
// Mismas props que un <input>, pero sin necesidad de pasar type.
export default function CampoClave({ value, onChange, autoComplete = 'current-password', ...resto }) {
  const [visible, setVisible] = useState(false);
  const id = useId();

  return (
    <div className="campo-clave">
      <input
        id={id}
        type={visible ? 'text' : 'password'}
        value={value}
        onChange={onChange}
        autoComplete={autoComplete}
        {...resto}
      />
      <button
        type="button"
        className="campo-clave__boton"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'}
        aria-pressed={visible}
        tabIndex={-1}
      >
        {visible ? 'Ocultar' : 'Mostrar'}
      </button>
    </div>
  );
}
