import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import '@fontsource-variable/archivo/wdth.css';
import 'leaflet/dist/leaflet.css';
import './styles.css';
import App from './App';
import { AuthProvider } from './context/AuthContext';
import { renovar } from './lib/push';

// Service Worker: hace instalable la aplicación, la deja abrir sin conexión
// (RNF-06, RNF-09) y recibe los avisos push (RF-11). Se registra después de
// cargar para no competir por ancho de banda con la primera pintada.
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Sin Service Worker la aplicación funciona igual, solo pierde el modo
      // sin conexión y los avisos. No hay nada que mostrarle al usuario aquí.
    });
    // El navegador puede rotar la suscripción push por su cuenta
    navigator.serviceWorker.addEventListener('message', (e) => {
      if (e.data?.tipo === 'push-renovar') renovar().catch(() => {});
    });
  });
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <App />
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
);
