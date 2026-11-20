# Retelada: planes de comprador (v0.6, 16-11-2026)

Proyecto de Título INACAP (TIHI84). Este documento sirve para el desarrollo (Esteban) y para el informe (Sebastián).

## Decisión

Hay tres planes: **Básico** (gratis), **Plus** (pago) y **Premium** (pago, el más completo). Reemplazan la idea
anterior de solo Free / Premium (RF-05). Se mantiene la decisión del equipo: **los planes son solo para cuentas
de comprador**. Publicar sigue siendo gratis y **el cargo de reserva no cambia con el plan**: es igual para todos.

**Los precios aún no están definidos.** Se escriben en Administración → Planes. Mientras un precio esté vacío,
el plan aparece como "Precio por definir" y no se puede contratar.

## Beneficios propuestos (todos editables por el administrador)

| Beneficio | Básico | Plus | Premium |
|---|---|---|---|
| Radio máximo de búsqueda en el mapa | 5 km | 10 km | 20 km |
| Reservas vigentes a la vez | 1 | 3 | 6 |
| Acceso anticipado: horas de espera para ver y reservar un lote recién publicado | 4 h | 1 h | 0 h (de inmediato) |
| Precio de referencia de mercado del lote (estimador, núcleo 4) | No | Sí | Sí |
| Prioridad en la atención de reclamos | Normal | Con prioridad | Primero |
| Insignia "Comprador Plus / Premium" que ve el vendedor | No | Sí | Sí |

Son una **propuesta inicial**: el equipo puede cambiar cualquier número desde Administración sin tocar código.
Todos los beneficios se eligieron para que **no alteren el modelo de cobro** (comisión 4 %, mínimo $1.500, tope
$5.000) y para que **se puedan hacer cumplir en la base de datos**, no solo en la página.

Para el informe:
- El **acceso anticipado** genera valor para quien paga sin quitarle lotes al plan gratuito: el lote igual le aparece
  al Básico unas horas después.
- El **precio de referencia** vincula el plan pagado con el núcleo 4: el estimador ayuda al vendedor a publicar
  (gratis) y al comprador de pago a decidir.
- La **insignia** le indica al vendedor que el comprador es recurrente, lo que da confianza en el lado de la oferta.

## Cómo funciona el pago

- Se paga con **Mercado Pago Checkout Pro**, por la misma Edge Function `mercadopago` (ruta `/suscribir`).
- Es un **pago único por período** (30 días por defecto) y **no se renueva solo**. No se usa la API de suscripciones
  recurrentes de Mercado Pago: un pago único es más simple de probar y evita cobros automáticos no deseados.
- Si el comprador paga otra vez el mismo plan, los días **se suman al final**.
- Si **sube de plan** (de Plus a Premium), el nuevo empieza de inmediato y los días que le quedaban de Plus **se
  corren para después**: no se pierden.
- No puede **bajar de plan** mientras el plan superior esté vigente.
- Se aplican los mismos tres mecanismos de consistencia que en el cargo de reserva:
  1. **Identificación unívoca:** cada intento tiene su propia orden (`SUS…`) y el id del pago de Mercado Pago es único.
  2. **Consulta antes de concluir:** el estado siempre se lee de la API de Mercado Pago, nunca del retorno.
  3. **Compensación:** un pago que llega tarde activa igual el plan (no hay un lote en disputa). Un segundo cobro de
     la misma orden, o un pago por un monto distinto al precio, se devuelve automáticamente y sin duplicarse.
- El plan vigente se calcula por fecha desde la tabla `suscripcion`. `usuario.nivel` es solo una copia para mostrar.

## Dónde está en el código

| Pieza | Archivo |
|---|---|
| Nivel `plus` en el enum (se ejecuta solo) | `supabase/09_planes_nivel.sql` |
| Tabla `plan`, pago, activación, vencimiento y reglas de cada beneficio | `supabase/10_planes.sql` |
| Ruta `/suscribir`, pagos `SUS…` en webhook / retorno / conciliar | `supabase/functions/mercadopago/index.ts` |
| Página de planes | `src/pages/Planes.jsx` |
| Editor de precios y beneficios del admin | `src/components/PlanesAdmin.jsx` |
| Textos de beneficios | `src/lib/planes.js` |
| Avisos del plan en el mapa y el detalle del lote, insignia en la cabecera y en las reservas del vendedor | `Mapa.jsx`, `DetalleLote.jsx`, `Layout.jsx`, `ReservasRecibidas.jsx`, `ReclamosAdmin.jsx` |

**Funciones SQL:** `nivel_vigente`, `plan_actual`, `mi_plan`, `_activar_suscripcion`, `suscripciones_vencer`,
`suscripcion_iniciar`, `suscripcion_resolver_mp`, `suscripcion_registrar_devolucion`, `suscripcion_cerrar_intento`,
`suscripciones_por_conciliar`, `insignias_compradores` y `resumen_planes`. Además se redefinieron `buscar_lotes`,
`reservar_lote`, `reclamos_admin`, `v_lote` y `sugerir_precio`, cuya fórmula pasa a llamarse `_sugerir_precio_base`.

**Cambio de seguridad:** las columnas `precio_sugerido_kg`, `rango_sugerido_min` y `rango_sugerido_max` de
`publicacion` ya no se pueden leer directo desde la API. Solo se entregan, mediante `v_lote`, al vendedor del lote,
al administrador y a los planes que incluyen ese beneficio.

## Pruebas realizadas (base local + Mercado Pago simulado)

- **SQL** (`p10`), con resultados correctos en todos los casos:
  - Catálogo: lo lee cualquiera y solo lo edita el administrador; el Básico no puede tener precio.
  - El radio y la espera de lotes nuevos se aplican según el plan.
  - Límite de reservas a la vez.
  - El precio de referencia se oculta al Básico y a los visitantes; el vendedor sigue viendo su sugerencia y
    `crear_publicacion` la sigue guardando.
  - Pagos: rechazado y luego aprobado, aviso repetido, cobro duplicado, monto distinto, renovación de +30 días.
  - Subida a Premium con los días de Plus corridos, y bloqueo para bajar de plan.
  - Insignia, orden de los reclamos y vencimiento en cadena (Premium → Plus → Básico).
  - Permisos.
- **Edge Function:** 21 escenarios nuevos (S1–S10):
  - Preferencia, webhook, retorno a `/planes`, plan sin precio, vendedor, abandono y reintento.
  - Pago tardío de un intento cerrado, doble cobro, monto distinto con devolución diferida.
  - Subida de plan, conciliación de intentos viejos, vencimientos, Mercado Pago caído y sin sesión.
- **Regresión:** los 23 escenarios de reserva y pago siguen bien.
- **No probado contra los servicios reales:** falta que Esteban lo instale y lo pruebe con las cuentas de prueba.

## Pendiente

- Definir los precios de Plus y Premium y escribirlos en Administración → Planes.
- Revisar con el equipo los beneficios propuestos.
- Opcional: activar `pg_cron` para vencer las suscripciones cada hora (sin él igual funciona).
- Opcional, más adelante: renovación automática con la API de suscripciones de Mercado Pago, y aviso por correo
  antes del vencimiento.
