import { Link } from 'react-router-dom';
import {
  CARGO,
  clp,
  CONTACTO_EMAIL,
  COMUNA_PILOTO,
  HORAS_VIGENCIA,
  TERMINOS_VERSION,
  UMBRALES,
} from '../lib/constantes';

// Fecha de la versión vigente de los términos. Al cambiar el texto, sube
// TERMINOS_VERSION en lib/constantes.js y actualiza también esta fecha.
const VIGENTE_DESDE = '4 de diciembre de 2026';

export default function Terminos() {
  return (
    <div className="contenedor seccion legal">
      <h1>Términos y condiciones de uso</h1>
      <p className="tenue chico">
        Versión {TERMINOS_VERSION} · vigente desde el {VIGENTE_DESDE}
      </p>

      <div className="alerta alerta--info" role="note">
        <strong>En corto:</strong> Retelada es un sitio que conecta a quien vende lotes de ropa o tela con quien los
        quiere comprar. La compraventa es entre ustedes dos, en persona. Nosotros cobramos un cargo de servicio por
        reservar, y no participamos de la venta ni del traslado del lote.
      </div>

      <nav aria-label="Contenido" className="legal__indice">
        <ol>
          <li><a href="#quienes">1. Quiénes somos y qué hace Retelada</a></li>
          <li><a href="#cuenta">2. Tu cuenta</a></li>
          <li><a href="#publicar">3. Publicar un lote</a></li>
          <li><a href="#reservar">4. Reservar, pagar y retirar</a></li>
          <li><a href="#cargo">5. Cargo de servicio</a></li>
          <li><a href="#reclamos">6. Reclamos y restituciones</a></li>
          <li><a href="#conducta">7. Conducta, reportes y suspensión</a></li>
          <li><a href="#datos">8. Datos personales</a></li>
          <li><a href="#responsabilidad">9. Responsabilidad</a></li>
          <li><a href="#cambios">10. Cambios y término</a></li>
          <li><a href="#contacto">11. Ley aplicable y contacto</a></li>
        </ol>
      </nav>

      <section id="quienes">
        <h2>1. Quiénes somos y qué hace Retelada</h2>
        <p>
          Retelada es una plataforma digital que permite a personas y pequeños negocios ofrecer y encontrar lotes de ropa
          y textiles usados o excedentes. Actualmente opera como <strong>piloto en la comuna de {COMUNA_PILOTO}</strong>, en
          el marco de un proyecto de título de INACAP.
        </p>
        <p>
          Retelada actúa exclusivamente como <strong>intermediario tecnológico</strong>. No somos vendedores, compradores,
          consignatarios ni transportistas de los lotes publicados. No tomamos posesión de la mercadería, no la
          inspeccionamos, no la pesamos y no garantizamos su existencia, su peso, su calidad, su origen ni su contenido.
          El contrato de compraventa se celebra directa y únicamente entre el vendedor y el comprador.
        </p>
        <p>
          Esto significa que el precio del lote <strong>no se paga a través de Retelada</strong>: lo acuerdan y lo pagan
          ustedes directamente al momento del retiro, por el medio que elijan. Lo único que se paga en el sitio es el
          cargo de servicio descrito en la sección 5.
        </p>
      </section>

      <section id="cuenta">
        <h2>2. Tu cuenta</h2>
        <p>
          Para publicar o reservar necesitas crear una cuenta. Al hacerlo declaras que:
        </p>
        <ul>
          <li>tienes al menos 18 años y capacidad legal para contratar;</li>
          <li>los datos que entregas son veraces y están actualizados;</li>
          <li>usarás la cuenta personalmente y no la cederás ni la compartirás.</li>
        </ul>
        <p>
          Eres responsable de la confidencialidad de tu contraseña y de toda la actividad realizada desde tu cuenta.
          Debes avisarnos si crees que alguien accedió a ella sin tu autorización. Para ingresar debes confirmar tu
          correo electrónico.
        </p>
        <p>
          Al registrarte eliges un rol, comprador o vendedor, que determina qué puedes hacer en el sitio. Guardamos la
          versión de estos términos que aceptaste y la fecha en que lo hiciste.
        </p>
      </section>

      <section id="publicar">
        <h2>3. Publicar un lote</h2>
        <p>
          El vendedor es el único responsable del contenido de su publicación y de la veracidad de lo que declara:
          formato, peso, calidad, origen, temporada, precio, fotografías y punto de retiro aproximado.
        </p>
        <p>Reglas de publicación:</p>
        <ul>
          <li>
            Las publicaciones tienen una vigencia de <strong>{HORAS_VIGENCIA} horas</strong>. Al vencer caducan
            automáticamente y dejan de mostrarse.
          </li>
          <li>
            El peso debe respetar los umbrales por formato: fardo sellado entre {UMBRALES.fardo.min} y{' '}
            {UMBRALES.fardo.max} kg; por kilo y clasificado, desde {UMBRALES.por_kilo.min} kg.
          </li>
          <li>
            Las publicaciones pueden pasar por revisión antes de aparecer, y pueden ser rechazadas o devueltas a revisión.
          </li>
        </ul>
        <p>No se permite publicar:</p>
        <ul>
          <li>mercadería robada, falsificada o de procedencia ilícita;</li>
          <li>artículos cuya venta esté prohibida o restringida por la ley chilena;</li>
          <li>ropa en condiciones insalubres o que represente un riesgo sanitario;</li>
          <li>publicaciones engañosas, duplicadas o con fotografías que no correspondan al lote ofrecido;</li>
          <li>datos de contacto en el texto o las imágenes para eludir el sitio y su cargo de servicio.</li>
        </ul>
        <p>
          Al publicar nos autorizas a mostrar el texto y las imágenes del lote dentro de Retelada mientras la
          publicación esté activa. Las imágenes siguen siendo tuyas; declaras tener derecho a usarlas.
        </p>
        <p>
          Si vendes de forma habitual, con fines comerciales, eres tú quien debe cumplir las obligaciones tributarias,
          sanitarias y de protección al consumidor que correspondan a tu actividad. Retelada no emite documentos
          tributarios por la compraventa del lote.
        </p>
      </section>

      <section id="reservar">
        <h2>4. Reservar, pagar y retirar</h2>
        <p>
          Al reservar un lote, este queda bloqueado para ti y deja de estar disponible para otras personas. La reserva
          genera un <strong>código de retiro de 6 dígitos</strong> que debes mostrar al vendedor al momento de recibir el
          lote. Solo con ese código la operación se marca como retirada.
        </p>
        <p>
          La reserva queda activa una vez pagado el cargo de servicio. Si no se completa el pago, la reserva queda
          pendiente y puede expirar, liberando el lote.
        </p>
        <p>
          El lugar, la fecha y la hora del retiro los acuerdan directamente comprador y vendedor a través de los mensajes
          del sitio. Retelada no coordina, no acompaña ni supervisa el encuentro, y no interviene en el pago del precio
          del lote.
        </p>
        <p>
          Puedes cancelar una reserva antes del retiro. El tratamiento del cargo de servicio en caso de cancelación se
          explica en la sección 5.
        </p>
        <div className="alerta alerta--aviso" role="note">
          <strong>Seguridad en el retiro:</strong> te recomendamos acordar lugares públicos y con luz, no asistir solo,
          avisar a alguien de confianza, revisar el lote antes de pagar y no transferir dinero por adelantado a personas
          que no conoces. Retelada no verifica la identidad de los usuarios más allá de su correo electrónico.
        </div>
      </section>

      <section id="cargo">
        <h2>5. Cargo de servicio</h2>
        <p>
          Retelada cobra un <strong>cargo de servicio</strong> por el uso de la plataforma, equivalente al{' '}
          <strong>{Math.round(CARGO.tasa * 100)}% del valor del lote</strong>, con un mínimo de {clp(CARGO.minimo)} y un
          máximo de {clp(CARGO.tope)}. Lo paga el comprador al momento de reservar, y es independiente del precio del
          lote, que se paga directamente al vendedor.
        </p>
        <p>
          El pago del cargo se procesa a través de <strong>Mercado Pago</strong>. Retelada no almacena ni accede a los
          datos de tu tarjeta: los administra la pasarela de pago conforme a sus propios términos.
        </p>
        <p>
          Cuando una reserva no llega a concretarse por causas ajenas al comprador, o cuando un reclamo es acogido, el
          cargo puede restituirse como <strong>crédito</strong> para usar en una próxima reserva, o como{' '}
          <strong>devolución</strong> por la misma vía de pago. La modalidad la determina Retelada al resolver el caso.
          Los créditos no son canjeables por dinero, no se transfieren a otra persona y solo se aplican al cargo de
          servicio de futuras reservas.
        </p>
        <p>
          Algunas funciones del sitio se agrupan en planes, que pueden ser gratuitos o de pago y que definen límites como
          la cantidad de reservas activas. Las condiciones de cada plan se muestran en la página de{' '}
          <Link to="/planes">Planes</Link> al momento de contratarlo. Un plan de pago vigente se mantiene hasta su fecha
          de vencimiento.
        </p>
      </section>

      <section id="reclamos">
        <h2>6. Reclamos y restituciones</h2>
        <p>
          Si el lote no te fue entregado, o si el peso, la calidad o el contenido no corresponden a lo publicado, puedes
          presentar un reclamo desde tus reservas.
        </p>
        <p>
          El reclamo debe presentarse <strong>dentro del plazo</strong> que el sitio indica en cada reserva. Vencido ese
          plazo el sistema ya no admite reclamos. El plazo se calcula desde la reserva y contempla el tiempo previsto
          para coordinar y efectuar el retiro.
        </p>
        <p>
          Retelada revisa el reclamo con la información disponible: la publicación, los mensajes entre las partes, el
          estado del código de retiro y los antecedentes que aporten ambos. El resultado puede ser:
        </p>
        <ul>
          <li>
            <strong>Acogido:</strong> se restituye el cargo de servicio, como crédito o como devolución, según la
            sección 5.
          </li>
          <li>
            <strong>Rechazado:</strong> no se restituye el cargo. Se te informa el motivo de la decisión.
          </li>
        </ul>
        <p>
          Esta revisión es un mecanismo interno de la plataforma y se refiere <strong>únicamente al cargo de
          servicio</strong>. Retelada no resuelve el conflicto de fondo entre comprador y vendedor sobre el lote ni sobre
          el precio pagado por él, y su decisión no es un arbitraje ni una sentencia.
        </p>
        <p>
          Nada de lo anterior limita tus derechos legales. Conservas íntegramente las acciones que la ley chilena te
          concede frente a la otra parte, incluidas las del Servicio Nacional del Consumidor cuando corresponda, y los
          tribunales de justicia.
        </p>
      </section>

      <section id="conducta">
        <h2>7. Conducta, reportes y suspensión</h2>
        <p>Al usar Retelada te comprometes a no:</p>
        <ul>
          <li>acosar, amenazar, discriminar o agredir a otros usuarios, dentro o fuera del sitio;</li>
          <li>suplantar la identidad de otra persona u organización;</li>
          <li>publicar información falsa, o calificaciones y reportes que no correspondan a una operación real;</li>
          <li>intentar vulnerar la seguridad del sitio, extraer datos de forma automatizada o sobrecargar el servicio;</li>
          <li>usar los datos de contacto de otros usuarios para fines distintos de la operación acordada.</li>
        </ul>
        <p>
          Cualquier usuario puede reportar una publicación o una persona. Cuando una publicación acumula reportes de
          varias personas distintas, vuelve automáticamente a revisión mientras se evalúa.
        </p>
        <p>
          Si incumples estos términos podemos <strong>suspender tu cuenta</strong>. Una cuenta suspendida no puede
          publicar, reservar, calificar ni reportar, aunque conserva el acceso a su historial. En casos graves o
          reiterados podemos eliminarla. Te informaremos la suspensión y podrás pedir una revisión escribiéndonos.
        </p>
      </section>

      <section id="datos">
        <h2>8. Datos personales</h2>
        <p>
          Tratamos tus datos personales conforme a la legislación chilena sobre protección de la vida privada. Al crear
          tu cuenta y usar el sitio recogemos:
        </p>
        <ul>
          <li>tu nombre o razón social, correo electrónico y, si lo entregas, tu teléfono;</li>
          <li>el tipo de actor y el rol que declaras, y tus preferencias de búsqueda;</li>
          <li>un punto aproximado de retiro de los lotes que publicas, no tu dirección exacta;</li>
          <li>las publicaciones, reservas, mensajes, calificaciones, reclamos y reportes que generas;</li>
          <li>el estado de los pagos del cargo de servicio, sin datos de tarjeta.</li>
        </ul>
        <p>
          Usamos estos datos para operar el sitio: mostrar lotes cerca de ti, ordenar resultados según tus preferencias,
          permitir el contacto entre las partes de una operación, procesar el cargo de servicio, resolver reclamos y
          prevenir usos indebidos.
        </p>
        <p>
          Lo que se muestra a otros usuarios es tu nombre, tu tipo de actor, tus calificaciones y el contenido de tus
          publicaciones. Tu correo y tu teléfono no se publican; el contacto ocurre por los mensajes del sitio o por los
          datos que tú decidas compartir en una conversación.
        </p>
        <p>
          Compartimos datos solo con quienes necesitamos para funcionar: el proveedor de infraestructura y base de datos,
          y la pasarela de pago. No vendemos tus datos ni los cedemos para publicidad de terceros.
        </p>
        <p>
          Puedes pedirnos en cualquier momento acceder a tus datos, corregirlos, eliminarlos o que dejemos de usarlos,
          escribiendo al contacto de la sección 11. Algunos registros asociados a operaciones y reclamos pueden
          conservarse el tiempo necesario para responder por ellos.
        </p>
        <p>
          Como este es un piloto académico, los datos agregados y anonimizados de uso pueden emplearse en el informe y la
          evaluación del proyecto de título. Esa información no permite identificarte.
        </p>
      </section>

      <section id="responsabilidad">
        <h2>9. Responsabilidad</h2>
        <p>
          Retelada se ofrece tal como está, en una etapa de piloto. Hacemos nuestro mejor esfuerzo por mantener el sitio
          disponible y correcto, pero no garantizamos que funcione sin interrupciones ni errores, ni que los lotes
          publicados se vendan o se retiren.
        </p>
        <p>
          No respondemos por el cumplimiento de la compraventa entre usuarios, por la calidad, el peso, el origen o la
          legalidad de los lotes, por lo que ocurra durante el retiro, ni por los acuerdos que las partes tomen fuera del
          sitio. La responsabilidad de Retelada frente a ti por el uso de la plataforma no excederá el monto del cargo de
          servicio asociado a la operación reclamada.
        </p>
        <p>
          Esta limitación no se aplica al dolo ni a la culpa grave, ni a los derechos que la ley chilena declara
          irrenunciables.
        </p>
      </section>

      <section id="cambios">
        <h2>10. Cambios y término</h2>
        <p>
          Podemos modificar estos términos para corregir errores, reflejar cambios en el sitio o cumplir la ley. Cuando
          el cambio sea relevante publicaremos una nueva versión con su fecha y te pediremos aceptarla al ingresar. Si no
          la aceptas, podrás seguir viendo tu historial pero no realizar nuevas operaciones.
        </p>
        <p>
          Puedes dejar de usar Retelada y pedir el cierre de tu cuenta cuando quieras. Las reservas en curso y los
          reclamos abiertos deben resolverse antes del cierre. También podemos dejar de operar el sitio, avisando con la
          antelación que sea razonable.
        </p>
      </section>

      <section id="contacto">
        <h2>11. Ley aplicable y contacto</h2>
        <p>
          Estos términos se rigen por la ley chilena. Cualquier controversia se someterá a los tribunales competentes de
          Santiago de Chile, sin perjuicio de las normas que protegen al consumidor y que permiten recurrir ante el
          Servicio Nacional del Consumidor.
        </p>
        <p>
          Para consultas sobre estos términos, tus datos personales o una suspensión, escríbenos a{' '}
          <a href={`mailto:${CONTACTO_EMAIL}`}>{CONTACTO_EMAIL}</a>.
        </p>
      </section>

      <p className="tenue chico">
        Al crear una cuenta en Retelada declaras haber leído y aceptado esta versión {TERMINOS_VERSION} de los términos y
        condiciones. <Link to="/registro">Volver al registro</Link>.
      </p>
    </div>
  );
}
