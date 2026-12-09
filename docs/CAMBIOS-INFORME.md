# Retelada — Cambios de la plataforma que hay que llevar al informe

Proyecto de Título INACAP (TIHI84) · Esteban Marchant y Sebastián
Fecha: 20 de noviembre de 2026 · Estado de la plataforma: **v0.7**

Este documento reúne **todo lo que cambió al construir la plataforma** y que contradice o completa lo que dice el
informe. Está ordenado por tema; dentro de cada tema están los textos de reemplazo listos para pegar.

> **Importante:** este documento **reemplaza** a `retelada-correcciones-informe.md` (octubre 2026). Ese documento
> quedó desactualizado en dos puntos centrales: la comisión (decía 8 % con mínimo $500) y la pasarela de pago
> (decía Webpay Plus). Si ya aplicaste aquellas correcciones, revisa de nuevo las secciones 2 y 3 de aquí.

---

## Índice

1. Nombre del proyecto
2. Comisión / cargo de servicio **(cambió dos veces)**
3. Pasarela de pago: Mercado Pago **(reemplaza a Webpay Plus)**
4. Infraestructura: Supabase, Cloudflare Pages y respaldo
5. Modelo de datos: de 12 a 17 entidades
6. Planes de comprador: RF-05 pasa de dos niveles a tres
7. Núcleo 4 — Estimador de precio
8. Núcleo 3 — Recomendador
9. Reserva, crédito y reclamos: reglas nuevas
10. Seguridad y RNF
11. Alcance: qué quedó fuera del MVP
12. Casos de prueba ejecutados
13. Checklist de aplicación

---

## 1. Nombre del proyecto

Cambiar **RedCiclar → Retelada** en todo el documento (portada, encabezados, pies de página, figuras, diagramas y
anexos). El cambio se hizo en octubre de 2026 para poder usar un dominio adecuado.

También: el sitio publicado se migra a Cloudflare Pages (ver punto 4) y el
repositorio es privado en GitHub (`EstebanM-64/retelada`).

---

## 2. Comisión / cargo de servicio

### 2.1 La cifra cambió

| Versión | Fórmula | Vigencia |
|---|---|---|
| Informe original | 8 % cobrado **al vendedor** al concretar | — |
| Corrección de octubre | 8 %, mínimo $500, **al comprador al reservar** | superada |
| **Vigente (noviembre)** | **4 % del valor del lote, mínimo $1.500, tope $5.000, pagado por el comprador al reservar** | ✅ v0.5–v0.6 |

Se le llama **cargo de servicio** (o cargo de reserva), no "comisión", porque no es un porcentaje sobre una venta
concretada sino un cargo que asegura la reserva.

**Implementación:** función SQL `calcular_comision(monto)` = `least(5000, greatest(1500, round(monto * 0.04)))`,
más la restricción `comision_rn07` en la tabla `transaccion`, que impide guardar una transacción cuyo cargo no
corresponda a la fórmula. Es decir, **la regla RN-07 está garantizada por la base de datos**, no solo por la
aplicación.

**Ejemplos para el informe:** un lote de $25.000 paga $1.500 (el mínimo); uno de $80.000 paga $3.200 (el 4 %);
uno de $200.000 paga $5.000 (el tope).

### 2.2 Textos de reemplazo

**Resumen (párrafo inicial).**
> …un cargo de servicio del 4 % del valor del lote, con un mínimo de $1.500 y un tope de $5.000, que paga el
> comprador al reservar y que se restituye íntegramente si la transacción no se concreta por causa no imputable a él…

**Reglas de negocio, RN-01.**
> El cargo de servicio se cobra al comprador en el momento de reservar y se restituye íntegramente, mediante
> devolución al medio de pago o abono como crédito en la plataforma, cuando el retiro no se concreta por causa
> imputable al vendedor o cuando el Administrador acoge un reclamo porque el lote no corresponde a lo publicado.

**RN-07.**
> El cargo de servicio corresponde al 4 % del valor del lote publicado, con un mínimo de $1.500 y un máximo de
> $5.000 por transacción. El tope evita que los lotes de mayor valor soporten un cargo desproporcionado respecto
> del servicio prestado, que es el mismo en todos los casos.

**Marco teórico, mercados de dos lados** (se mantiene el texto de octubre, cambiando solo la cifra).
> Asimismo, la estructura de precios de Retelada, que cobra el cargo de servicio únicamente al comprador al momento
> de reservar, sin cargo para quien publica, es consistente con uno de los hallazgos centrales de esta teoría: en un
> mercado de dos lados, la estructura de precios (no solo su nivel) determina el volumen de transacciones, por lo que
> suele ser óptimo subsidiar al lado cuya participación es más escasa. En este caso ese lado es la oferta: hogares y
> almacenes que disponen de textiles en pequeñas cantidades y que no publicarían si debieran pagar por hacerlo. El
> comprador, en cambio, es un actor comercial (revendedor o taller) que obtiene un beneficio económico directo del
> lote y valora la reducción del tiempo de búsqueda, por lo que está en mejor posición para asumir el costo del
> servicio.

**Historia de usuario RF-04.**
> **RF-04: Confirmación de retiro y registro de la transacción.** Como comprador y vendedor, queremos coordinar el
> retiro y confirmar su realización, para que la transacción quede registrada en el historial de ambas partes.
>
> **Criterio de aceptación:** Dado que existe una reserva con el cargo de servicio ya pagado por el comprador
> (RF-21), cuando el comprador entrega su código de retiro de seis dígitos y el vendedor lo ingresa en la
> plataforma, entonces el sistema registra la transacción como concretada, marca la publicación como vendida, la
> incorpora al historial de ambos usuarios y habilita la calificación mutua (RF-08).

**Tabla 4 (AS-IS vs TO-BE), fila "Generación de ingresos".**
> Cargo de servicio del 4 % (mínimo $1.500, tope $5.000) pagado por el comprador al reservar, vía Mercado Pago, más
> planes de suscripción para compradores frecuentes.

### 2.3 Impacto en la proyección de ingresos

⚠️ **Revisar los números del informe.** Si la proyección se calculó con 8 % sin tope, hay que rehacerla con 4 %,
mínimo $1.500 y tope $5.000. Con los precios de fardos del dataset (lotes de $20.000 a $120.000 aproximadamente),
**la mayoría de las transacciones cae en el mínimo o cerca del 4 % puro**, no en el tope. Ahora, además, hay una
segunda fuente de ingresos: los planes (punto 6).

---

## 3. Pasarela de pago: Mercado Pago reemplaza a Webpay Plus

### 3.1 La decisión y su justificación

La plataforma se construyó con **Mercado Pago Checkout Pro**. Razones, todas defendibles ante la comisión:

- Las credenciales y las **cuentas de prueba** se obtienen de inmediato con una cuenta personal; Webpay Plus exige
  gestiones comerciales con Transbank que no calzaban con el plazo del proyecto.
- Permite **probar el flujo completo** (pago aprobado, rechazado, abandonado y devolución) sin contrato comercial.
- Documentación y SDK amplios, y amplia adopción entre microempresarios y comercios en Chile, que es exactamente el
  perfil de los usuarios de Retelada.

### 3.2 Precisión importante para la defensa

**No se usa la función Marketplace / split de pagos de Mercado Pago.** Retelada cobra únicamente el cargo de
servicio a su propia cuenta; **el valor del lote se paga directo al vendedor al momento del retiro**, en efectivo o
por transferencia, fuera de la plataforma. Por lo tanto no se dividen pagos ni se exige que los vendedores tengan
cuenta de Mercado Pago, lo que baja mucho la barrera de entrada del lado de la oferta.

👉 Si el informe justifica la elección de la pasarela por el split de pagos, **hay que corregirlo**.

### 3.3 Textos de reemplazo

**Flujo de pago (solución propuesta).**
> …mientras que el cargo de servicio se cobra digitalmente al comprador mediante la pasarela Mercado Pago (Checkout
> Pro) en el momento de reservar el lote, lo que asegura la reserva y desincentiva las reservas que no se concretan.
> El valor del lote no pasa por la plataforma: se paga directamente al vendedor al momento del retiro.

**Integraciones / APIs.**
> **Mercado Pago (Checkout Pro):** integración vía API REST para el cobro del cargo de servicio al comprador,
> iniciada por el backend de Retelada al reservar un lote (Sprint 2). La plataforma crea una preferencia de pago por
> cada intento, con identificador externo propio, moneda CLP, modo binario (solo aprobado o rechazado) y expiración a
> los 15 minutos. El resultado se recibe por **webhook firmado** (HMAC-SHA256) y **nunca se confía en los parámetros
> de retorno**: el estado se consulta siempre a la API de Mercado Pago antes de registrarlo. Las devoluciones se
> emiten con clave de idempotencia. Se implementa manejo explícito de fallas transitorias (RNF-11).

**Si el informe nombra Webpay en otros lugares** (diagramas de secuencia, arquitectura, cadena de valor, anexos),
cambiar a Mercado Pago en todos.

### 3.4 Los tres mecanismos de consistencia (contenido nuevo, sirve para el capítulo técnico)

El informe pedía garantizar que el registro local y la pasarela no queden descuadrados. Se implementaron tres
mecanismos, y cada uno tiene su caso de prueba:

1. **Identificación unívoca.** Cada intento de pago tiene su propio identificador externo y el identificador del
   pago en Mercado Pago es único en la base de datos. Un aviso repetido no genera un segundo cobro (CP-35).
2. **Consulta antes de concluir.** El estado de un pago siempre se lee desde la API de Mercado Pago, nunca de lo que
   trae el navegador al volver. Si la pasarela no responde, la reserva queda pendiente y el comprador puede pedir
   que se revise.
3. **Compensación.** Si un pago llega cuando la reserva ya no se sostiene, o si llega un segundo cobro de la misma
   orden, o si el monto no coincide con el cargo calculado, la plataforma **devuelve automáticamente** el dinero y
   deja la devolución registrada, sin duplicarla (CP-36).

---

## 4. Infraestructura: Supabase, Cloudflare Pages y respaldo

### 4.1 Donde el informe dice AWS

**Dice:** la base de datos principal será AWS, con una instancia local de respaldo.

**Reemplazar por:**
> La plataforma se implementa sobre **Supabase**, una plataforma gestionada que provee PostgreSQL 16 con la extensión
> PostGIS, autenticación, almacenamiento de archivos y funciones de borde (Edge Functions) en un mismo servicio. Se
> optó por Supabase en lugar de AWS porque conserva el modelo relacional diseñado en el punto 7.1 —es el mismo motor
> PostgreSQL— y reduce el trabajo de infraestructura a configuración, lo que resulta adecuado para el alcance y el
> plazo del proyecto. La protección de los datos se implementa dentro del motor mediante *Row Level Security*,
> disparadores y funciones, de modo que las reglas de negocio no dependen del cliente.

Conviene mencionar que **se evaluaron alternativas** (Firebase, Azure for Students, Appwrite, Neon, Cloudflare R2) y
que Firebase se descartó porque desde 2024 exige plan de pago con tarjeta para usar Storage, que es indispensable
para las fotos de los lotes.

### 4.2 Hosting

> El frontend se publica como sitio estático. Durante el desarrollo se utilizó Vercel (plan Hobby) y para la
> operación se migra a **Cloudflare Pages**, porque el plan gratuito de Vercel no admite uso comercial.

### 4.3 Operación y costos (si el informe tiene un apartado de costos)

- El **plan gratuito de Supabase no sirve para producción**: pausa el proyecto tras 7 días sin uso y limita a 500 MB
  de base de datos, 1 GB de archivos y 5 GB de transferencia mensual. La operación real requiere el plan de pago
  (≈ US$25 al mes).
- Cloudflare Pages: gratis para este volumen.
- Dominio `retelada.cl`: opcional, ≈ $9.940 + IVA al año en NIC Chile.

### 4.4 Respaldo (RNF de continuidad)

Contenido nuevo que probablemente no está en el informe:

> La plataforma implementa una **exportación mensual automática de respaldo**, independiente del proveedor. Un
> proceso programado (GitHub Actions) exporta la base de datos completa y los dos repositorios de archivos (fotos de
> lotes y documentos de respaldo de origen), los cifra con AES-256 y los almacena fuera de Supabase, con una
> retención de seis meses. Esto evita que la continuidad del servicio dependa de un único proveedor y responde al
> requisito de resguardo de la información.

---

## 5. Modelo de datos: de 12 a 17 entidades

El informe (punto 7.1 y Figura 11) describe **doce entidades**. La implementación tiene **diecisiete tablas**.

### 5.1 Tabla comparativa

| Entidad | Estado | Para qué |
|---|---|---|
| Usuario | modificada | ver 5.2 |
| Publicación | modificada | ver 5.2 |
| FotoPublicación | igual | — |
| **UmbralFormato** | ya estaba en el modelo v2 | pesos mínimo y máximo por formato, parametrizables (RF-03) |
| **PublicaciónRetiro** | **nueva** | separa los datos privados del retiro (dirección exacta, ubicación real, documento de respaldo) para protegerlos con RLS |
| Transacción | modificada | ver 5.3 |
| Pago | modificada | ver 5.3 |
| Mensaje | igual | conversación entre las partes (RF-18, RF-22) |
| Calificación | igual | RF-08, calificación a ciegas (v0.7) |
| Reclamo | modificada | agrega modalidad de restitución (crédito o devolución) |
| Reporte | modificada | RF-14: agrega categoría, resolución y medida tomada (v0.7) |
| Suscripción | modificada | agrega el nivel de plan contratado |
| Anuncio | igual (fuera del MVP) | RF-06 |
| **MovimientoCrédito** | **nueva** | libro de abonos y consumos del crédito del comprador (RN-12, RF-12) |
| **PrecioReferencia** | **nueva** | dataset del estimador de precio (núcleo 4) |
| **ModeloPrecio** | **nueva** | versiones del modelo entrenado, con sus coeficientes |
| **Plan** | **nueva** | catálogo de planes con precios y beneficios editables (RF-05) |

### 5.2 Cambios en Usuario y Publicación

**Usuario**
- Ya **no existe `password_hash`**: la identidad la gestiona Supabase Auth, que almacena las contraseñas con bcrypt.
  El identificador del usuario en la plataforma **es** el identificador de Auth. Esto mantiene el cumplimiento de
  RNF-05 sin que la aplicación manipule contraseñas.
- Campo nuevo **`preferencias`**: lo que el comprador declara al registrarse (tipos de textil, tallas y precio
  máximo por kilo). Resuelve el **arranque en frío** del recomendador.
- Campo nuevo **`vector_perfil`**: representación numérica del comprador que usa el recomendador (punto 8).
- Campo **`saldo_credito`**: no se edita directamente; se calcula desde MovimientoCrédito y nunca puede ser negativo.

**Publicación**
- Guarda su **propio punto de retiro**, no el domicilio del vendedor, en dos versiones: la exacta (en
  PublicaciónRetiro) y la pública desplazada.
- Campos nuevos para los núcleos de ingeniería: `tallas`, `temporada`, `marca_predominante`, `precio_sugerido_kg`,
  `rango_sugerido_min`, `rango_sugerido_max` y `version_modelo`.
- Campo `tiene_respaldo` para la verificación de origen.

### 5.3 Cambios en Transacción y Pago

- **Transacción:** estado nuevo **`no_concretada`** (el vendedor no apareció o no entregó), columna
  **`fecha_limite_reclamo`** (RF-23), **`codigo_retiro`** de seis dígitos, **`credito_aplicado`** e
  **`intentos_codigo`** (se bloquea a los cinco intentos fallidos).
- **Pago:** se conservan las columnas, pero cambia lo que guardan al pasar a Mercado Pago: la orden de compra es el
  identificador externo de la preferencia y el "token" es el identificador del pago en Mercado Pago. Columnas nuevas
  para la preferencia, el plan contratado y la marca de devolución pendiente.

### 5.4 Texto de reemplazo del punto 7.1

> El modelo de datos de Retelada, representado en la Figura 11, se implementa sobre PostgreSQL 16 con la extensión
> PostGIS y se organiza en torno a diecisiete entidades. El núcleo transaccional lo componen Usuario, Publicación,
> FotoPublicación, PublicaciónRetiro, UmbralFormato, Transacción, Pago, MovimientoCrédito, Mensaje, Calificación,
> Reclamo y Reporte; el modelo de negocio lo sostienen Plan, Suscripción y Anuncio; y los núcleos de ingeniería se
> apoyan en PrecioReferencia y ModeloPrecio.
>
> El Usuario separa su rol en la plataforma (comprador, vendedor o administrador) del tipo de actor que representa
> (vecino, almacén o comercio, feria, recolector, taller, importador), de modo que un mismo campo no mezcle dos
> dimensiones distintas. La identidad y las credenciales las gestiona el servicio de autenticación, por lo que la
> entidad no almacena contraseñas. El Usuario registra además las preferencias declaradas que alimentan el
> recomendador, el saldo de crédito derivado de cargos restituidos (RF-12) y la aceptación de los términos (RF-25).
>
> La Publicación describe el lote mediante su formato (fardo, por kilo o clasificado), tipo de textil, calidad, peso
> y precio por kilo, y conserva la sugerencia de precio vigente al momento de publicar junto con la versión del
> modelo que la generó, lo que permite evaluar después la adherencia de los vendedores a la sugerencia. Los datos
> privados del retiro —ubicación exacta, dirección y documento de respaldo de origen— se almacenan en la entidad
> separada PublicaciónRetiro, de modo que las políticas de seguridad a nivel de fila los restrinjan al vendedor
> dueño, al Administrador y al comprador con una reserva pagada. Los pesos mínimos y máximos de cada formato se
> parametrizan en UmbralFormato (RF-03).
>
> Cada Publicación admite como máximo una Transacción vigente, porque el lote se reserva completo; esta restricción
> se garantiza mediante un índice único parcial en la base de datos. La Transacción conserva el valor del lote, el
> cargo calculado según el RN-07, el crédito aplicado, el código de retiro de seis dígitos y las fechas de reserva,
> pago, retiro, cancelación y límite de reclamo. El Pago registra la orden, el identificador del pago en la pasarela,
> el detalle de autorización y los últimos cuatro dígitos informados por Mercado Pago, tanto para el cobro como para
> su eventual devolución; nunca se almacenan datos de tarjeta (RNF-13). MovimientoCrédito lleva el libro de abonos y
> consumos del crédito del comprador: sus registros son inmutables y el saldo del Usuario se deriva de ellos, por lo
> que no puede quedar descuadrado ni negativo.
>
> Los identificadores son de tipo UUID, las fechas se registran con hora y zona horaria y las ubicaciones se
> almacenan como geography(Point, 4326), lo que permite resolver las consultas de proximidad del mapa (RF-10)
> mediante índices espaciales.

### 5.5 Figura 11

Reemplazarla por el diagrama actualizado. Si no alcanza el tiempo para rehacerla completa, al menos agregar las
cinco entidades nuevas (PublicaciónRetiro, MovimientoCrédito, PrecioReferencia, ModeloPrecio y Plan) y marcarlas.

---

## 6. Planes de comprador: RF-05 cambia

### 6.1 Qué decía y qué dice ahora

**Decía:** suscripción Premium, con dos niveles (Free y Premium) para compradores.

**Dice ahora:** **tres planes** — Básico (gratuito), Plus (pago) y Premium (pago, el más completo). Se mantiene que
aplican **solo a cuentas de comprador** y que publicar es siempre gratis.

### 6.2 Texto de reemplazo de RF-05

> **RF-05: Planes de comprador.** La plataforma ofrece tres planes para las cuentas de comprador: Básico, gratuito;
> Plus y Premium, de pago. Los planes no modifican el cargo de servicio, que es idéntico para todos los compradores,
> sino que amplían las capacidades de búsqueda y gestión: el radio máximo de búsqueda en el mapa, la cantidad de
> reservas vigentes simultáneas, el acceso anticipado a los lotes recién publicados, la visibilidad del precio de
> referencia de mercado estimado por la plataforma, la prioridad en la atención de reclamos y una insignia visible
> para los vendedores. Los precios y los valores de cada beneficio se administran desde la plataforma, sin requerir
> cambios en el código.
>
> El cobro corresponde a un pago único por período, sin renovación automática. Si el comprador vuelve a pagar el
> mismo plan, los días se acumulan al final del período vigente; si contrata un plan superior, este comienza de
> inmediato y los días restantes del plan anterior se difieren para después, de modo que no se pierden.

### 6.3 Tabla de planes (propuesta; los precios están por definir)

| Beneficio | Básico | Plus | Premium |
|---|---|---|---|
| Precio | Gratis | **por definir** | **por definir** |
| Radio máximo de búsqueda | 5 km | 10 km | 20 km |
| Reservas vigentes simultáneas | 1 | 3 | 6 |
| Espera para ver y reservar lotes nuevos | 4 h | 1 h | 0 h |
| Precio de referencia de mercado del lote | — | ✓ | ✓ |
| Prioridad en reclamos | normal | con prioridad | primero |
| Insignia visible para el vendedor | — | ✓ | ✓ |

### 6.4 Justificación de los beneficios (útil para la defensa)

- Ninguno altera el modelo de cobro ni perjudica al vendedor.
- El **acceso anticipado** crea valor para quien paga sin quitarle lotes al plan gratuito: el lote igual aparece
  después para el plan Básico.
- El **precio de referencia** conecta el plan de pago con el núcleo 4: el estimador ayuda gratis a quien publica y de
  forma diferenciada a quien compra.
- La **insignia** entrega al vendedor una señal de que el comprador es recurrente, lo que refuerza la confianza del
  lado de la oferta.
- Todos los límites **se hacen cumplir en la base de datos**, no en la interfaz, por lo que no se pueden evadir
  manipulando el navegador.

👉 **Pendiente del equipo:** definir los precios de Plus y Premium. Si el informe tiene proyección de ingresos, los
planes son ahora una segunda fuente y deberían aparecer ahí.

---

## 7. Núcleo 4 — Estimador de precio

### 7.1 Qué hace

Sugiere al vendedor un **precio de compra por kilo** con un rango y un nivel de confianza (alta, media o baja), y al
comprador con plan de pago le muestra si el lote está bajo, dentro o sobre el rango de mercado.

### 7.2 Método

- **Regresión Ridge sobre el logaritmo del precio por kilo.** Variables: formato, tipo de textil, calidad,
  temporada, presencia de marca y logaritmo del peso.
- **Validación dejando una fuente fuera** (GroupKFold por importadora), que es la prueba exigente: mide si el modelo
  sirve con datos de un origen que no vio al entrenar.
- **Rango por predicción conformal** calibrado al 80 % de cobertura.
- Si hay menos de tres ejemplos del tipo y calidad consultados, la confianza es baja y el rango se amplía 1,5 veces.
- El entrenamiento es offline (Colab, pandas y scikit-learn); el modelo se exporta como coeficientes y la sugerencia
  se calcula **dentro de la base de datos**, sin un servidor adicional.

### 7.3 Dataset

130 registros de precios públicos de fardos de importadoras chilenas, revisados el 23-10-2026 (127 se usan para
entrenar). Fuentes: Importadora Kansas (67), red ChileFardos / Tienda TYC / Minifardo (31), Fardos de Ropa Premium
(12) y fardo.cl (17). Se excluyeron remates, calzado, carteras, juguetes y registros sin peso o sin calidad.

### 7.4 Resultados honestos (importante declararlos así)

| Validación | Modelo | Línea base (mediana por tipo y calidad) |
|---|---|---|
| Dejando una fuente fuera | MAE $1.339/kg (MAPE 35 %) | MAE $1.385/kg (MAPE 31 %) |
| Aleatoria | MAE $1.101/kg (MAPE 29 %) | MAE $1.181/kg (MAPE 27 %) |

**Con estos datos el modelo no supera claramente a la línea base:** mejora un 3 % en MAE y empeora en MAPE.

**Cómo plantearlo en el informe:** el aporte de ingeniería no es el puntaje del modelo, sino **la tubería completa y
verificable**: dataset trazable con fuente y fecha por registro, validación por fuente (no aleatoria), rango con
cobertura medida, confianza explícita cuando hay poca evidencia, versionado del modelo y un mecanismo de
reentrenamiento que incorpora las ventas reales de la plataforma. Declarar la limitación es más defendible que
presentar una métrica favorable obtenida con validación aleatoria.

**Efectos aprendidos** (sirven como hallazgo): la marca multiplica el precio por 2,32; calidad crema 1,37 frente a
segunda 0,68; mezclilla 1,31; blancos y hogar 0,78; retazos 0,54.

---

## 8. Núcleo 3 — Recomendador

> **RF-28 / RN-11.** El recomendador ordena los resultados de la búsqueda según la afinidad entre el lote y el
> perfil del comprador, **sin filtrar ninguno**: todos los lotes dentro del radio siguen siendo visibles y solo
> cambia su posición en la lista. Cada lote y cada comprador se representan como vectores sobre los mismos
> atributos —tipo de textil, tallas, calidad, formato y temporada— y la afinidad se calcula como la similitud
> coseno ponderada, donde el tipo de textil pesa el triple y las tallas el doble que los demás atributos. El perfil
> del comprador se inicializa con lo que declara al registrarse, lo que resuelve el problema de arranque en frío, y
> se refina sumando cada lote que reserva o retira. La afinidad se reduce proporcionalmente cuando el precio por
> kilo supera el máximo declarado por el comprador.

El informe clasifica RF-28 como "Debería" y lo señala como primer candidato a posponerse. **Ya está implementado**,
así que conviene actualizar ese párrafo.

---

## 9. Reserva, crédito y reclamos: reglas nuevas

Estas decisiones se tomaron al implementar y **deben quedar en el informe** porque son reglas de negocio:

1. **Reserva de lote completo.** Una publicación admite como máximo una transacción vigente, garantizado por índice
   único en la base de datos. Quien quiere vender por kilo publica un lote en formato "por kilo" con el peso que
   decida, y el comprador lo toma completo.
2. **Código de retiro de seis dígitos.** El comprador lo recibe al pagar y el vendedor lo ingresa para confirmar la
   entrega. Se bloquea tras **cinco intentos fallidos**, caso en el cual interviene el Administrador.
3. **La dirección exacta se libera solo al pagar.** Antes de eso el comprador ve únicamente la ubicación aproximada.
4. **Si el comprador cancela una reserva ya pagada**, el cargo se restituye como **crédito** en la plataforma, no
   como devolución al medio de pago.
5. **Si el pago es rechazado o abandonado**, la reserva se descarta y el lote vuelve al mapa.
6. **Estado `no_concretada`:** el comprador puede reportar que el retiro no se concretó. Solo los estados
   "concretada" y "no concretada" habilitan reclamo; una reserva que el propio comprador canceló, no.
7. **Plazo de reclamo (RF-23):** 120 horas desde la reserva por defecto, y 48 horas desde la confirmación del
   retiro. Se usa un plazo y no un horario estructurado porque el horario de retiro es texto libre.
8. **RN-12, restitución:** el Administrador que acoge un reclamo elige entre **abonar el cargo como crédito** o
   **devolverlo al medio de pago**. Si la devolución no es posible, puede convertirla en crédito. Los movimientos de
   crédito son inmutables y el saldo nunca queda negativo.
9. **Vigencia de la publicación (RNF-01):** 72 horas, renovable por el vendedor (RF-20).
10. **RN-10:** se eliminó el aviso "tu precio está fuera del rango sugerido" para no desincentivar la publicación. La
    sugerencia se muestra, pero no se advierte al vendedor si se aparta de ella.
11. **RN-02 (materiales excluidos):** reescribirla para el nicho textil. Propuesta:
    > Solo se admiten textiles en los formatos y tipos definidos por la plataforma. Quedan excluidos los textiles
    > sanitarios o contaminados, los que presenten riesgo biológico y cualquier material que no sea textil.
12. **RF-02, título de la historia de usuario:** "Publicación de materiales en venta" → **"Publicación de lotes
    textiles"**.

---

## 10. Seguridad y requisitos no funcionales

Contenido para el capítulo de seguridad; buena parte es más fuerte de lo que declara el informe:

- **La protección está en la base de datos, no en la aplicación.** Se usa *Row Level Security*, disparadores y
  funciones con privilegios acotados. Aunque alguien manipule el navegador o llame directamente a la API, no puede
  saltarse las reglas.
- **Nadie puede cambiarse el rol, el nivel de plan, el saldo de crédito ni la verificación** de su propia cuenta: un
  disparador lo impide.
- **El vendedor no puede autoaprobar ni verificar su lote**, ni cambiar el precio de una publicación ya enviada a
  revisión. Solo puede pausar, reactivar, retirar o renovar.
- **"Verificado" exige documento de respaldo** y un origen distinto de "familiar sin documentar"; es a la vez regla
  de negocio y restricción en la base de datos.
- **RNF-02, ofuscación de la ubicación:** el informe habla de 100 metros. La implementación desplaza el punto
  público **entre 60 y 120 metros en una dirección aleatoria, calculado en el servidor**. Conviene actualizar la
  cifra y destacar que el cálculo no ocurre en el navegador, por lo que la ubicación real nunca viaja al cliente.
- **RNF-05, contraseñas:** las gestiona Supabase Auth con bcrypt; la aplicación nunca las manipula.
- **RNF-13:** no se almacenan datos de tarjeta. Solo se guardan el identificador del pago, el detalle de
  autorización y los últimos cuatro dígitos que informa la pasarela.
- **Archivos:** cada usuario solo puede subir a su propia carpeta; fotos de máximo 5 MB y documentos de respaldo de
  máximo 10 MB. El repositorio de documentos de respaldo es privado y se accede con enlaces temporales de 10
  minutos.

---

## 10 bis. Monitoreo de disponibilidad (RNF-03) — v0.8

El informe compromete una disponibilidad igual o superior al 98 % en horario diurno e identifica UptimeRobot para
la verificación externa. Quedó configurado el 9 de diciembre de 2026, con dos monitores cada 5 minutos y alertas
por correo a `retelada@gmail.com`:

| Monitor | Qué comprueba | Tipo |
|---|---|---|
| Retelada — sitio web | `https://retelada.pages.dev` contiene la palabra «Retelada» | Keyword |
| Supabase — autenticación y base | `/rest/v1/plan?select=codigo&limit=1` devuelve 200 | HTTP(s) |

**Por qué Keyword y no HTTP en el sitio.** Cloudflare puede responder 200 entregando una página rota o vacía. Un
monitor que solo mira el código de respuesta contaría eso como disponible. Buscando una palabra que debe estar en
el HTML inicial se detecta también el caso en que el sitio responde pero no sirve. La palabra está en el `<title>`
y en las etiquetas del manifiesto, que sí viajan en el HTML: UptimeRobot no ejecuta JavaScript.

**Por qué una consulta a la tabla `plan` y no el endpoint de salud.** Dos razones. La primera es de cobertura:
`/auth/v1/health` solo confirma que el servicio de autenticación está vivo, mientras que la consulta recorre la
puerta de enlace, la API REST, PostgreSQL y las políticas de seguridad por fila, y devuelve un dato real. Si
cualquiera de esas capas falla, el monitor lo detecta. La segunda es práctica: el plan gratuito envía peticiones
HEAD y no permite cambiar el método, y `/auth/v1/health` solo acepta GET, de modo que respondía 405. La tabla
`plan` se eligió porque su política de lectura es pública —cualquier visitante la consulta al abrir la página de
planes—, así que el monitor no necesita credenciales de usuario ni expone nada que no sea ya visible. La clave
que lleva la URL es la publicable, que viaja en el JavaScript del sitio.

**Sobre los incidentes del primer día.** El historial registra dos incidentes el 9 de diciembre, con códigos 401 y
405. No fueron caídas del servicio: son los dos intentos de configuración descritos arriba. Conviene decirlo si
alguien mira la página de estado.

**Sentry**, que el informe también nombra para el registro de errores, quedó fuera del alcance: requiere agregar
una dependencia al cliente y no se justificaba antes del cierre.

---

## 11. Alcance: qué quedó fuera del MVP

Para la sección de alcance, conviene declararlo explícitamente:

| Requisito | Estado |
|---|---|
| RF-08 Calificaciones mutuas | ✅ implementado en v0.7 (ver sección 11 bis) |
| RF-14 Reportes de publicaciones o usuarios | ✅ implementado en v0.7 (ver sección 11 bis) |
| RF-06 Anuncios segmentados | entidad modelada, **fuera del MVP** |
| RF-09 Capa de puntos de recepción | ✅ implementada en v0.8, con un hallazgo (ver sección 11 ter) |
| RF-11 Notificaciones push | ✅ implementadas en v0.8, salvo el aviso por filtros guardados |
| RF-19 Panel de métricas | ✅ implementado en v0.8 |
| Evidencia fotográfica en reclamos | fuera del MVP |
| Notificaciones por correo | fuera del MVP |
| Renovación automática de planes | fuera del MVP (el pago es único por período) |

También conviene mencionar que, respecto del informe, **se redujo el alcance de materiales** a textiles de segunda
mano (fardos y lotes por kilo) por recomendación docente, lo que dejó fuera cobre, cables, aceites, pilas,
baterías, neumáticos y chatarra electrónica.

---

## 11 ter. Puntos de recepción de textiles (RF-09) — v0.8

La capa informativa está implementada: se activa desde el mapa, los puntos se dibujan como rombos para
distinguirlos de los lotes sin depender del color, y cada uno muestra ubicación, horario, materiales que recibe
y cuáles no, más la distancia desde donde está mirando el usuario (CP-23).

**El hallazgo:** al levantar los datos reales se constató que **no existe ningún punto de recepción de textiles
en La Pintana**. Los puntos limpios de la comuna reciben papel, envases plásticos y latas; el punto textil más
cercano está en Recoleta, a más de 20 km, y cobra por kilo recibido.

El RF-09 se redactó suponiendo que esos puntos existían en la comuna. No existen. Conviene decirlo en el informe
y en la defensa, porque **refuerza el planteamiento del problema** en vez de debilitarlo: un vecino de La Pintana
que quiere deshacerse de textiles no tiene dónde hacerlo cerca, y la alternativa formal más próxima le cobra. Ese
vacío es parte de lo que empuja el textil al microbasural, que es justamente lo que la plataforma busca evitar.

Texto sugerido para el informe:

> **RF-09: Capa de puntos de recepción.** El mapa incorpora una capa informativa, activable por el usuario, con
> los puntos de recepción de residuos relevantes para el nicho. Cada punto indica su ubicación, horario, los
> materiales que recibe y los que no, y se representa con una forma distinta a la de los lotes transables para
> evitar confundir información con oferta. El levantamiento de datos realizado en diciembre de 2026 constató que
> ninguno de los puntos de La Pintana recibe textiles, y que el punto de recepción textil más cercano se ubica en
> la comuna de Recoleta. La capa expone esa brecha de forma explícita.

Los datos están en `src/lib/puntosRecepcion.js` y conviene revisarlos antes de abrir el piloto, porque los
horarios cambian.

---

## 11 bis. Calificaciones (RF-08) y reportes (RF-14, RN-03) — v0.7

### Texto para RF-08

> **RF-08: Calificación mutua.** Una vez confirmado el retiro, comprador y vendedor pueden calificarse mutuamente con
> un puntaje de una a cinco estrellas y un comentario opcional, dentro de los catorce días siguientes a la entrega.
> Cada parte califica una sola vez por transacción y la calificación no puede modificarse. Las calificaciones son
> **a ciegas**: la de cada parte se publica cuando ambas han calificado o cuando vence el plazo, de modo que ninguna
> pueda calificar en represalia después de conocer la nota recibida. La reputación —promedio y cantidad de
> calificaciones publicadas— del vendedor es pública y se muestra en el detalle de cada lote y en su perfil; la del
> comprador la ven los vendedores con los que tiene una reserva.

Para la defensa: la calificación a ciegas es el mismo mecanismo que usan plataformas de dos lados como Airbnb, y
responde a un problema conocido de los sistemas de reputación (la reciprocidad y las represalias inflan las notas).

### Texto para RF-14 y RN-03

> **RF-14: Reportes.** Cualquier usuario activo puede reportar una publicación o a otro usuario, eligiendo una
> categoría (material prohibido, fotos que no corresponden, datos falsos, posible fraude, trato inadecuado u otro) y
> describiendo el motivo. El reporte es confidencial. Un comprador solo puede ser reportado por alguien con quien tuvo
> una reserva, cada usuario puede mantener un único reporte pendiente por publicación o usuario y emitir hasta diez
> reportes al día, lo que limita el abuso del mecanismo. El Administrador revisa los reportes y puede descartarlos,
> aprobarlos sin medidas, retirar la publicación o suspender la cuenta; la decisión se aplica a todos los reportes
> pendientes sobre el mismo objetivo y queda registrada con su fundamento.
>
> **RN-03: Retiro preventivo.** Cuando una publicación vigente acumula reportes pendientes de tres usuarios distintos,
> sale automáticamente del mapa y vuelve a revisión hasta que el Administrador resuelva. Si los reportes se
> descartan, la publicación vuelve a mostrarse con su vigencia renovada. Una cuenta suspendida no puede publicar,
> reservar, calificar ni reportar, y sus publicaciones vuelven a revisión.

### Modelo de datos

- **Calificación:** sin cambios de estructura. La tabla ya no se lee directamente desde la API, para que una
  calificación aún oculta no se filtre; la reputación se entrega mediante funciones.
- **Reporte:** agrega `categoria`, `resolucion` y `accion` (medida tomada), y exige exactamente un objetivo
  (publicación o usuario).

### Casos de prueba (ejecutados en la base local)

| Caso | Resultado |
|---|---|
| Calificar una reserva no concretada, fuera de plazo, ajena, con puntaje fuera de rango o por segunda vez | rechazado ✅ |
| Calificación a ciegas: no cuenta en la reputación hasta que la otra parte califica o vence el plazo | ✅ |
| Reporte sin objetivo, con motivo corto, categoría inválida, duplicado, propio, a uno mismo, al admin o a un comprador sin reserva | rechazado ✅ |
| Tres reportes de personas distintas sacan el lote del mapa; al descartar vuelve con la vigencia renovada | ✅ |
| Retirar un lote con reserva vigente | rechazado ✅ |
| Suspender una cuenta: sus lotes vuelven a revisión y no puede reportar ni sacarlos de revisión | ✅ |
| Solo el administrador ve y resuelve reportes y reactiva cuentas | ✅ |

---

## 12. Casos de prueba ejecutados

Sirven para el capítulo de pruebas. Todos se ejecutaron sobre PostgreSQL 16 local con la pasarela simulada.

| Caso | Qué verifica | Resultado |
|---|---|---|
| CP-31 | Cálculo del cargo en sus tres tramos: $1.500 (mínimo), $3.200 (4 %) y $5.000 (tope) | ✅ |
| CP-32 | Aplicación de crédito sin que el saldo quede negativo | ✅ |
| CP-33 | Entrega del código de retiro y la dirección exacta solo con la reserva pagada | ✅ |
| CP-34 | Ocho reservas simultáneas sobre el mismo lote: solo una prospera | ✅ |
| CP-35 | Aviso de pago repetido: no genera un segundo cobro | ✅ |
| CP-36 | Devolución única, con reintento si la pasarela falla | ✅ |
| CP-37 | Un tercero no accede al código, la dirección ni los mensajes de una reserva ajena | ✅ |

Además: 23 escenarios de la pasarela de pago (webhook firmado, repetido y con firma inválida; retorno anterior al
aviso; rechazo; abandono; reintento con preferencia expirada; pago tardío duplicado; pasarela caída; conciliación de
reservas vencidas; monto manipulado) y 21 escenarios de planes. Mensajes, reclamos y recomendador también se
probaron: terceros no leen mensajes, y se rechazan los reclamos fuera de plazo, duplicados o de reservas canceladas.

⚠️ **Declarar la limitación:** las pruebas se ejecutaron contra la base de datos local y pasarelas simuladas. Al
cierre de este documento **falta ejecutar las pruebas contra el Supabase real y contra Mercado Pago con cuentas de
prueba**.

---

## 13. Checklist de aplicación

- [ ] RedCiclar → Retelada en todo el documento, incluidas figuras y anexos
- [ ] Comisión: 4 %, mínimo $1.500, tope $5.000, al comprador al reservar (resumen, RN-01, RN-07, RF-04, RF-21, Tabla 4, marco teórico)
- [ ] Rehacer la proyección de ingresos con la fórmula nueva y agregar los planes
- [ ] Webpay Plus → Mercado Pago en todo el documento (y quitar cualquier mención al split de pagos)
- [ ] AWS → Supabase; agregar Cloudflare Pages y el respaldo mensual cifrado
- [ ] Punto 7.1: reemplazar el párrafo del modelo de datos (diecisiete entidades) y actualizar la Figura 11
- [ ] Punto 8.1: actualizar la lista de entidades del dominio de datos
- [ ] RF-05: tres planes en lugar de dos niveles
- [ ] RF-28: ya está implementado; corregir el párrafo que lo señala como candidato a posponerse
- [ ] RN-02: reescribirla para el nicho textil
- [ ] RF-02: cambiar el título de la historia de usuario
- [ ] RNF-02: 100 m → 60 a 120 m, calculado en el servidor
- [ ] Agregar las reglas nuevas del punto 9 (código de retiro, crédito, plazos de reclamo, estado no concretada)
- [ ] Agregar el capítulo de resultados del estimador con las cifras honestas
- [ ] Agregar RF-08 (calificación a ciegas) y RF-14 / RN-03 (reportes y retiro preventivo) con los textos de la sección 11 bis
- [ ] Declarar el alcance: anuncios segmentados fuera del MVP
- [ ] Agregar la tabla de casos de prueba y su limitación

---

## Documentos de referencia en el proyecto

- `retelada-planes.md` — detalle de los planes (v0.6)
- `retelada-nucleo4-estimador.md` — detalle del estimador
- `retelada-nucleo3-recomendador.md` — detalle del recomendador
- `retelada-bitacora-plataforma-web.md` — bitácora completa del desarrollo
- `retelada-modelo-datos-revision.md` — decisiones del modelo de datos
- `retelada-correcciones-informe.md` — **superado por este documento**
