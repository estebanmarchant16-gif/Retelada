-- =====================================================================
-- Retelada: panel de métricas del administrador (RF-19)
-- Ejecutar DESPUÉS de 01 a 12, en el SQL Editor de Supabase.
--
-- El requisito pide publicaciones activas, reservas, transacciones
-- concretadas, ingresos por cargos de servicio, alertas de verificación y
-- reclamos pendientes, con el detalle acotado al período seleccionado.
--
-- Dos naturalezas distintas, y la distinción importa al leer el panel:
--  * Estado actual (no depende del período): lo que está vivo ahora mismo
--    —lotes publicados, reservas en curso, reclamos y reportes abiertos,
--    lotes esperando revisión—. Es lo que exige atención hoy.
--  * Acumulado del período: lo que ocurrió entre dos fechas —transacciones
--    concretadas, ingreso neto, cuentas nuevas—. Es lo que mide el avance.
--
-- El ingreso se informa NETO: los cargos aprobados menos los restituidos por
-- reclamos acogidos. Informar el bruto sobreestimaría el ingreso real de la
-- plataforma, porque una parte vuelve al comprador (RF-23, RN-12).
--
-- No agrega entidades ni campos: todo se calcula sobre las tablas que ya
-- existen. El modelo del informe (16 entidades, 149 campos) no cambia.
-- =====================================================================
set search_path = public, extensions;

create or replace function metricas_admin(p_dias integer default 30)
returns table (
    -- Estado actual
    lotes_publicados     integer,
    lotes_en_revision    integer,
    reservas_en_curso    integer,
    reclamos_abiertos    integer,
    reportes_pendientes  integer,
    vendedores_por_verificar integer,
    -- Acumulado del período
    dias                 integer,
    transacciones        integer,
    ingreso_neto         integer,
    cargos_restituidos   integer,
    cuentas_nuevas       integer,
    lotes_nuevos         integer,
    -- Referencia: el mismo acumulado del período inmediatamente anterior,
    -- para que el administrador vea si sube o baja sin hacer la cuenta.
    transacciones_previo integer,
    ingreso_neto_previo  integer
)
language sql stable security definer set search_path = public as $$
with ventana as (
    select greatest(coalesce(p_dias, 30), 1) as d
),
limites as (
    select now() - make_interval(days => d)     as desde,
           now() - make_interval(days => d * 2) as desde_previo,
           now() - make_interval(days => d)     as hasta_previo,
           d
      from ventana
)
select
    (select count(*)::integer from publicacion where estado = 'publicada'),
    (select count(*)::integer from publicacion where estado = 'en_revision'),
    (select count(*)::integer from transaccion where estado in ('pendiente_pago', 'reservada')),
    (select count(*)::integer from reclamo   where estado in ('ingresado', 'en_revision')),
    (select count(*)::integer from reporte   where estado = 'pendiente'),
    -- Alertas de verificación: vendedores con lotes vivos y sin verificar
    (select count(distinct u.id_usuario)::integer
       from usuario u join publicacion p on p.id_vendedor = u.id_usuario
      where u.rol = 'vendedor' and not u.vendedor_verificado
        and p.estado in ('publicada', 'en_revision')),

    (select d from limites),
    (select count(*)::integer from transaccion t, limites l
      where t.estado = 'concretada' and t.retirada_en >= l.desde),
    -- Ingreso neto del período: cargos aprobados menos devoluciones hechas
    (select coalesce(sum(case when pg.tipo = 'cobro_comision' then pg.monto
                              when pg.tipo = 'anulacion'      then -pg.monto end), 0)::integer
       from pago pg, limites l
      where pg.estado in ('aprobado', 'anulado') and pg.confirmado_en >= l.desde
        and pg.tipo in ('cobro_comision', 'anulacion')),
    (select coalesce(sum(pg.monto), 0)::integer
       from pago pg, limites l
      where pg.tipo = 'anulacion' and pg.estado = 'aprobado' and pg.confirmado_en >= l.desde),
    (select count(*)::integer from usuario u, limites l where u.creado_en >= l.desde),
    (select count(*)::integer from publicacion p, limites l where p.creada_en >= l.desde),

    (select count(*)::integer from transaccion t, limites l
      where t.estado = 'concretada' and t.retirada_en >= l.desde_previo and t.retirada_en < l.hasta_previo),
    (select coalesce(sum(case when pg.tipo = 'cobro_comision' then pg.monto
                              when pg.tipo = 'anulacion'      then -pg.monto end), 0)::integer
       from pago pg, limites l
      where pg.estado in ('aprobado', 'anulado')
        and pg.confirmado_en >= l.desde_previo and pg.confirmado_en < l.hasta_previo
        and pg.tipo in ('cobro_comision', 'anulacion'))
where es_admin();
$$;
revoke execute on function metricas_admin(integer) from public, anon;
grant execute on function metricas_admin(integer) to authenticated;

-- ---------------------------------------------------------------------
-- Serie diaria para el gráfico: transacciones e ingreso por día.
-- Se devuelven todos los días del período, incluso los vacíos, para que la
-- línea no se dibuje saltando fechas sin datos.
-- ---------------------------------------------------------------------
create or replace function metricas_admin_serie(p_dias integer default 30)
returns table (dia date, transacciones integer, ingreso integer)
language sql stable security definer set search_path = public as $$
    select d::date,
           (select count(*)::integer from transaccion t
             where t.estado = 'concretada' and t.retirada_en::date = d::date),
           (select coalesce(sum(case when pg.tipo = 'cobro_comision' then pg.monto
                                     when pg.tipo = 'anulacion'      then -pg.monto end), 0)::integer
              from pago pg
             where pg.estado in ('aprobado', 'anulado') and pg.tipo in ('cobro_comision', 'anulacion')
               and pg.confirmado_en::date = d::date)
      from generate_series(
               current_date - (greatest(coalesce(p_dias, 30), 1) - 1),
               current_date,
               interval '1 day') d
     where es_admin()
     order by d;
$$;
revoke execute on function metricas_admin_serie(integer) from public, anon;
grant execute on function metricas_admin_serie(integer) to authenticated;
