import { Navigate, Routes, Route } from 'react-router-dom';
import Layout from './components/Layout';
import RutaProtegida from './components/RutaProtegida';
import Inicio from './pages/Inicio';
import Ingresar from './pages/Ingresar';
import Registro from './pages/Registro';
import Mapa from './pages/Mapa';
import DetalleLote from './pages/DetalleLote';
import MiTienda from './pages/MiTienda';
import MisReservas from './pages/MisReservas';
import PagoResultado from './pages/PagoResultado';
import Planes from './pages/Planes';
import Cuenta from './pages/Cuenta';
import Terminos from './pages/Terminos';
import Vendedor from './pages/Vendedor';
import Publicar from './pages/Publicar';
import Admin from './pages/Admin';
import NoEncontrado from './pages/NoEncontrado';

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Inicio />} />
        <Route path="ingresar" element={<Ingresar />} />
        <Route path="registro" element={<Registro />} />
        <Route path="mapa" element={<Mapa />} />
        <Route path="lote/:id" element={<DetalleLote />} />
        <Route path="pago/resultado" element={<PagoResultado />} />
        <Route path="planes" element={<Planes />} />
        <Route path="terminos" element={<Terminos />} />
        <Route path="vendedor/:id" element={<Vendedor />} />
        <Route
          path="mis-reservas"
          element={
            <RutaProtegida rol="comprador">
              <MisReservas />
            </RutaProtegida>
          }
        />
        <Route
          path="cuenta"
          element={
            <RutaProtegida>
              <Cuenta />
            </RutaProtegida>
          }
        />
        {/* Dirección antigua de la página de seguridad, ahora parte de Mi cuenta */}
        <Route path="seguridad" element={<Navigate to="/cuenta#seguridad" replace />} />
        <Route
          path="mi-tienda"
          element={
            <RutaProtegida rol="vendedor">
              <MiTienda />
            </RutaProtegida>
          }
        />
        <Route
          path="publicar"
          element={
            <RutaProtegida rol="vendedor">
              <Publicar />
            </RutaProtegida>
          }
        />
        <Route
          path="admin"
          element={
            <RutaProtegida rol="admin">
              <Admin />
            </RutaProtegida>
          }
        />
        <Route path="*" element={<NoEncontrado />} />
      </Route>
    </Routes>
  );
}
