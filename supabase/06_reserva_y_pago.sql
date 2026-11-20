-- =====================================================================
-- Retelada: reserva del lote y cobro del cargo con Webpay Plus
-- Ejecutar DESPUÉS de 01 a 05, en el SQL Editor de Supabase.
--
--  * reservar_lote: reserva el lote completo, calcula el cargo (RN-07) y
--    descuenta el crédito disponible (RN-12). Dos compradores no pueden
--    reservar el mismo lote a la vez (CP-34).
--  * Funciones pago_*: las usa solo la Edge Function "webpay" (rol
--    service_role). Son idempotentes: una confirmación repetida de la
--    pasarela no genera dos pagos (CP-35) ni dos devoluciones (CP-36).
--  * El código de retiro y la dirección exacta solo se entregan al comprador
--    con la reserva pagada, mediante mis_reservas() (CP-37).
-- =====================================================================
set search_path = public, extensions;

alter table transaccion add column if not exists intentos_codigo smallint not null default 0;

-- Marca los cobros autorizados cuya reserva ya no se sostenía: son los únicos que se devuelven en la pasarela
alter table pago add column if not exists requiere_devolucion boolean not null default false;

-- Una sola anulación por pago (CP-36)
create unique index if not exists pago_anulacion_unica on pago (id_pago_original) where tipo = 'anulacion';

-- El vendedor no debe ver el código de retiro: la tabla se lee solo mediante funciones
revoke select on transaccion from authenticated, anon;

-- ---------------------------------------------------------------------
-- Interno: descartar una transacción (cancelada o expirada) y liberar el lote
-- ---------------------------------------------------------------------
create or replace function _descartar_transaccion(p_id uuid, p_estado estado_transaccion, p_motivo text)
returns boolean
language plpgsql security definer set search_path = public as $$
declare
    t         transaccion;
    v_credito integer;
begin
    select * into t from transaccion where id_transaccion = p_id for update;
    if not found or t.estado not in ('pendiente_pago', 'reservada') then
        return false;
    end if;

    update transaccion
       set estado = p_estado, cancelada_en = now(), motivo_cancelacion = left(p_motivo, 200)
     where id_transaccion = p_id;

    update publicacion set estado = 'publicada'
     where id_publicacion = t.id_publicacion and estado = 'reservada';

    -- Restitución como crédito: si no alcanzó a pagar, se devuelve el crédito usado;
    -- si ya había pagado, se restituye el cargo completo (RN-12).
    v_credito := case when t.estado = 'reservada' then t.comision else t.credito_aplicado end;
    if v_credito > 0 then
        insert into movimiento_credito (id_usuario, id_transaccion, tipo, monto, origen)
        values (t.id_comprador, p_id, 'abono', v_credito, 'cancelacion_reserva');
    end if;
    return true;
end $$;
revoke execute on function _descartar_transaccion(uuid, estado_transaccion, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Reservar un lote (comprador)
-- ---------------------------------------------------------------------
create or replace function reservar_lote(p_id_publicacion uuid)
returns table (id_transaccion uuid, monto_lote integer, cargo integer, credito_aplicado integer,
               a_pagar integer, estado estado_transaccion)
language plpgsql security definer set search_path = public as $$
declare
    v_uid     uuid := auth.uid();
    p         publicacion;
    v_cargo   integer;
    v_saldo   integer;
    v_credito integer;
    v_id      uuid := gen_random_uuid();
    v_codigo  text;
    v_estado  estado_transaccion;
begin
    if v_uid is null then
        raise exception 'Debes iniciar sesión' using errcode = '42501';
    end if;
    select u.saldo_credito into v_saldo from usuario u
     where u.id_usuario = v_uid and u.rol = 'comprador' and u.estado = 'activo' for update;
    if not found then
        raise exception 'Solo las cuentas de comprador pueden reservar' using errcode = '42501';
    end if;

    -- Bloquea el lote: una segunda reserva simultánea espera y luego lo encuentra reservado (CP-34)
    select * into p from publicacion pu where pu.id_publicacion = p_id_publicacion for update;
    if not found or p.estado <> 'publicada' or coalesce(p.caduca_en, now() + interval '1 hour') <= now() then
        raise exception 'Este lote ya no está disponible' using errcode = 'P0001';
    end if;

    v_cargo   := calcular_comision(p.precio_total);
    v_credito := least(v_saldo, v_cargo);
    v_estado  := case when v_cargo - v_credito = 0 then 'reservada' else 'pendiente_pago' end;
    v_codigo  := lpad((('x' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 6))::bit(24)::int % 1000000)::text, 6, '0');

    begin
        insert into transaccion (id_transaccion, id_publicacion, id_comprador, monto_lote, comision,
                                 credito_aplicado, codigo_retiro, estado, pagada_en, fecha_limite_reclamo)
        values (v_id, p.id_publicacion, v_uid, p.precio_total, v_cargo, v_credito, v_codigo, v_estado,
                case when v_estado = 'reservada' then now() end,
                -- RF-23: sin horario estructurado, 48 h contadas desde las 72 h posteriores a la reserva
                now() + interval '120 hours');
    exception when unique_violation then
        raise exception 'Este lote ya no está disponible' using errcode = 'P0001';
    end;

    if v_credito > 0 then
        insert into movimiento_credito (id_usuario, id_transaccion, tipo, monto, origen)
        values (v_uid, v_id, 'consumo', v_credito, 'aplicacion_reserva');
    end if;

    update publicacion set estado = 'reservada' where id_publicacion = p.id_publicacion;

    return query select v_id, p.precio_total, v_cargo, v_credito, v_cargo - v_credito, v_estado;
end $$;
revoke execute on function reservar_lote(uuid) from public, anon;
grant execute on function reservar_lote(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- Cancelar una reserva (comprador)
-- ---------------------------------------------------------------------
create or replace function cancelar_reserva(p_id_transaccion uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
    if not exists (select 1 from transaccion where id_transaccion = p_id_transaccion and id_comprador = auth.uid()) then
        raise exception 'Reserva no encontrada' using errcode = '42501';
    end if;
    return _descartar_transaccion(p_id_transaccion, 'cancelada', 'Cancelada por el comprador');
end $$;
revoke execute on function cancelar_reserva(uuid) from public, anon;
grant execute on function cancelar_reserva(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- Confirmar el retiro con el código del comprador (vendedor)
-- Devuelve 'ok', 'codigo_incorrecto' o 'bloqueado' (5 intentos fallidos).
-- ---------------------------------------------------------------------
create or replace function confirmar_retiro(p_id_transaccion uuid, p_codigo text) returns text
language plpgsql security definer set search_path = public as $$
declare
    t transaccion;
    p publicacion;
begin
    select * into t from transaccion where id_transaccion = p_id_transaccion for update;
    if found then
        select * into p from publicacion where id_publicacion = t.id_publicacion;
    end if;
    if t.id_transaccion is null or p.id_vendedor is distinct from auth.uid() then
        raise exception 'Reserva no encontrada' using errcode = '42501';
    end if;
    if t.estado <> 'reservada' then
        raise exception 'La reserva no está pagada o ya fue cerrada' using errcode = 'P0001';
    end if;
    if t.intentos_codigo >= 5 then
        return 'bloqueado';
    end if;
    if t.codigo_retiro <> trim(p_codigo) then
        update transaccion set intentos_codigo = intentos_codigo + 1 where id_transaccion = p_id_transaccion;
        return case when t.intentos_codigo + 1 >= 5 then 'bloqueado' else 'codigo_incorrecto' end;
    end if;

    update transaccion
       set estado = 'concretada', retirada_en = now(), fecha_limite_reclamo = now() + interval '48 hours'
     where id_transaccion = p_id_transaccion;
    update publicacion set estado = 'vendida' where id_publicacion = t.id_publicacion;

    -- Precio real de venta: alimenta el reentrenamiento del estimador (núcleo 4)
    insert into precio_referencia (fuente, fecha, formato, tipo_textil, calidad, temporada, es_marca, peso_kg,
                                   unidad_original, precio_original, precio_kg, tipo_precio, notas)
    values ('retelada', current_date, p.formato, p.tipo_textil, p.calidad, p.temporada,
            p.marca_predominante is not null, p.peso_kg, 'lote', p.precio_total, p.precio_kg, 'transaccion',
            'Transacción concretada ' || p_id_transaccion);
    return 'ok';
end $$;
revoke execute on function confirmar_retiro(uuid, text) from public, anon;
grant execute on function confirmar_retiro(uuid, text) to authenticated;

-- ---------------------------------------------------------------------
-- Informar que el retiro no se concretó (comprador o vendedor).
-- Solo este estado habilita el reclamo; la restitución se resuelve ahí.
-- ---------------------------------------------------------------------
create or replace function reportar_no_concretada(p_id_transaccion uuid, p_motivo text) returns boolean
language plpgsql security definer set search_path = public as $$
declare
    t transaccion;
    v_vendedor uuid;
begin
    select * into t from transaccion where id_transaccion = p_id_transaccion for update;
    if found then
        select id_vendedor into v_vendedor from publicacion where id_publicacion = t.id_publicacion;
    end if;
    if t.id_transaccion is null or auth.uid() is null or auth.uid() not in (t.id_comprador, v_vendedor) then
        raise exception 'Reserva no encontrada' using errcode = '42501';
    end if;
    if t.estado <> 'reservada' then
        raise exception 'Solo se puede informar sobre una reserva pagada y vigente' using errcode = 'P0001';
    end if;
    if length(trim(coalesce(p_motivo, ''))) < 5 then
        raise exception 'Describe brevemente qué pasó' using errcode = 'P0001';
    end if;

    update transaccion
       set estado = 'no_concretada', cancelada_en = now(),
           motivo_cancelacion = left((case when auth.uid() = t.id_comprador then 'Comprador: ' else 'Vendedor: ' end) || trim(p_motivo), 200),
           fecha_limite_reclamo = greatest(fecha_limite_reclamo, now() + interval '48 hours')
     where id_transaccion = p_id_transaccion;
    update publicacion set estado = 'pausada' where id_publicacion = t.id_publicacion and estado = 'reservada';
    return true;
end $$;
revoke execute on function reportar_no_concretada(uuid, text) from public, anon;
grant execute on function reportar_no_concretada(uuid, text) to authenticated;

-- ---------------------------------------------------------------------
-- Listados (reemplazan la lectura directa de la tabla transaccion)
-- ---------------------------------------------------------------------
create or replace function mis_reservas()
returns table (
    id_transaccion uuid, estado estado_transaccion, monto_lote integer, cargo integer, credito_aplicado integer,
    a_pagar integer, reservada_en timestamptz, pago_expira_en timestamptz, pagada_en timestamptz,
    retirada_en timestamptz, fecha_limite_reclamo timestamptz, motivo text,
    codigo_retiro text, direccion_retiro text, lat double precision, lng double precision,
    id_publicacion uuid, titulo text, formato formato_lote, peso_kg numeric, foto text, horario_retiro text,
    nombre_vendedor text, telefono_vendedor text
)
language sql stable security definer set search_path = public, extensions as $$
    select t.id_transaccion, t.estado, t.monto_lote, t.comision, t.credito_aplicado,
           t.comision - t.credito_aplicado, t.reservada_en, t.pago_expira_en, t.pagada_en,
           t.retirada_en, t.fecha_limite_reclamo, t.motivo_cancelacion::text,
           -- Datos sensibles: solo con la reserva pagada y vigente (RF-22, CP-37)
           case when t.estado = 'reservada' then t.codigo_retiro::text end,
           case when t.estado = 'reservada' then r.direccion_retiro::text end,
           case when t.estado = 'reservada' then st_y(r.ubicacion_retiro::geometry) end,
           case when t.estado = 'reservada' then st_x(r.ubicacion_retiro::geometry) end,
           p.id_publicacion, p.titulo::text, p.formato, p.peso_kg,
           (select f.ruta::text from foto_publicacion f where f.id_publicacion = p.id_publicacion order by f.orden limit 1),
           p.horario_retiro::text, v.nombre::text,
           case when t.estado = 'reservada' then v.telefono::text end
    from transaccion t
    join publicacion p on p.id_publicacion = t.id_publicacion
    join usuario v on v.id_usuario = p.id_vendedor
    left join publicacion_retiro r on r.id_publicacion = p.id_publicacion
    where t.id_comprador = auth.uid()
    order by t.reservada_en desc
    limit 100;
$$;
revoke execute on function mis_reservas() from public, anon;
grant execute on function mis_reservas() to authenticated;

create or replace function reservas_recibidas()
returns table (
    id_transaccion uuid, estado estado_transaccion, monto_lote integer, reservada_en timestamptz,
    pagada_en timestamptz, retirada_en timestamptz, motivo text, bloqueada boolean,
    id_publicacion uuid, titulo text, foto text, nombre_comprador text, telefono_comprador text
)
language sql stable security definer set search_path = public as $$
    select t.id_transaccion, t.estado, t.monto_lote, t.reservada_en, t.pagada_en, t.retirada_en,
           t.motivo_cancelacion::text, t.intentos_codigo >= 5,
           p.id_publicacion, p.titulo::text,
           (select f.ruta::text from foto_publicacion f where f.id_publicacion = p.id_publicacion order by f.orden limit 1),
           c.nombre::text,
           case when t.estado = 'reservada' then c.telefono::text end
    from transaccion t
    join publicacion p on p.id_publicacion = t.id_publicacion
    join usuario c on c.id_usuario = t.id_comprador
    where p.id_vendedor = auth.uid()
      and t.estado in ('pendiente_pago', 'reservada', 'concretada', 'no_concretada')
    order by t.reservada_en desc
    limit 100;
$$;
revoke execute on function reservas_recibidas() from public, anon;
grant execute on function reservas_recibidas() to authenticated;

-- =====================================================================
-- Pago con Webpay Plus — funciones para la Edge Function (service_role)
-- =====================================================================

-- Intento de pago aún abierto de una transacción (para consultarlo antes de crear otro)
create or replace function pago_pendiente(p_id_transaccion uuid, p_uid uuid)
returns table (token text, estado_transaccion estado_transaccion)
language sql stable security definer set search_path = public as $$
    select (select pg.token_webpay::text from pago pg
             where pg.id_transaccion = t.id_transaccion and pg.estado = 'iniciado' and pg.token_webpay is not null
             order by pg.creado_en desc limit 1),
           t.estado
    from transaccion t
    where t.id_transaccion = p_id_transaccion and t.id_comprador = p_uid;
$$;

-- Crea un intento de pago con su propia orden de compra (identificación unívoca)
create or replace function pago_iniciar(p_id_transaccion uuid, p_uid uuid)
returns table (id_pago uuid, orden_compra text, session_id text, monto integer)
language plpgsql security definer set search_path = public as $$
declare
    t       transaccion;
    v_id    uuid := gen_random_uuid();
    v_orden text := 'RT' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 20));
begin
    select * into t from transaccion tr where tr.id_transaccion = p_id_transaccion for update;
    if not found or t.id_comprador <> p_uid then
        raise exception 'Reserva no encontrada' using errcode = '42501';
    end if;
    if t.estado <> 'pendiente_pago' then
        raise exception 'Esta reserva ya no está pendiente de pago' using errcode = 'P0001';
    end if;

    -- Los intentos anteriores quedan cerrados: la Edge Function ya consultó que no fueron autorizados
    -- y nunca confirma (commit) un intento que no esté "iniciado".
    update pago pg set estado = 'rechazado', confirmado_en = now()
     where pg.id_transaccion = p_id_transaccion and pg.estado = 'iniciado';

    update transaccion tr set pago_expira_en = greatest(tr.pago_expira_en, now() + interval '15 minutes')
     where tr.id_transaccion = p_id_transaccion;

    insert into pago (id_pago, id_usuario, id_transaccion, tipo, orden_compra, session_id, monto)
    values (v_id, p_uid, p_id_transaccion, 'cobro_comision', v_orden, p_id_transaccion::text,
            t.comision - t.credito_aplicado);
    return query select v_id, v_orden, p_id_transaccion::text, t.comision - t.credito_aplicado;
end $$;

create or replace function pago_registrar_token(p_id_pago uuid, p_token text) returns void
language sql security definer set search_path = public as $$
    update pago set token_webpay = p_token where id_pago = p_id_pago and estado = 'iniciado';
$$;

-- Estado local de un intento, por token o por orden de compra
create or replace function pago_consultar(p_token text, p_orden text default null)
returns table (id_pago uuid, estado estado_pago, token text, monto integer, id_transaccion uuid,
               estado_transaccion estado_transaccion)
language sql stable security definer set search_path = public as $$
    select pg.id_pago, pg.estado, pg.token_webpay::text, pg.monto, pg.id_transaccion, t.estado
    from pago pg join transaccion t on t.id_transaccion = pg.id_transaccion
    where pg.tipo = 'cobro_comision'
      and ((p_token is not null and pg.token_webpay = p_token) or (p_token is null and pg.orden_compra = p_orden))
    limit 1;
$$;

-- Registra el resultado informado por la pasarela. Idempotente (CP-35).
-- Devuelve: confirmada | ya_registrado | rechazado | requiere_devolucion | anulado | desconocido
create or replace function pago_resolver(
    p_token text, p_orden text, p_autorizado boolean,
    p_monto integer default null, p_cod_autorizacion text default null, p_ultimos4 text default null
) returns text
language plpgsql security definer set search_path = public as $$
declare
    pg pago;
    t  transaccion;
begin
    select * into pg from pago x
     where x.tipo = 'cobro_comision'
       and ((p_token is not null and x.token_webpay = p_token) or (p_token is null and x.orden_compra = p_orden))
     for update;
    if not found then
        return 'desconocido';
    end if;
    if pg.estado = 'anulado' then
        return 'anulado';
    end if;

    if p_autorizado then
        if pg.estado = 'aprobado' then
            return case when pg.requiere_devolucion then 'requiere_devolucion' else 'ya_registrado' end;
        end if;

        update pago set estado = 'aprobado', confirmado_en = now(),
                        cod_autorizacion = left(p_cod_autorizacion, 6), ultimos_4_digitos = right(p_ultimos4, 4)
         where id_pago = pg.id_pago;

        select * into t from transaccion where id_transaccion = pg.id_transaccion for update;
        if t.estado = 'pendiente_pago' and p_monto is not distinct from pg.monto then
            -- Completa la reserva aunque el plazo local haya vencido: el cobro ya está autorizado
            update transaccion set estado = 'reservada', pagada_en = now() where id_transaccion = t.id_transaccion;
            return 'confirmada';
        end if;
        -- La reserva ya no puede sostenerse (cancelada, expirada o monto distinto): hay que restituir
        update pago set requiere_devolucion = true where id_pago = pg.id_pago;
        return 'requiere_devolucion';
    end if;

    if pg.estado = 'aprobado' then
        return 'ya_registrado';   -- un aviso tardío de rechazo no deshace un cobro confirmado
    end if;
    update pago set estado = 'rechazado', confirmado_en = now() where id_pago = pg.id_pago and estado = 'iniciado';
    perform _descartar_transaccion(pg.id_transaccion, 'cancelada', 'Pago rechazado o abandonado');
    return 'rechazado';
end $$;

-- Deja registrada la devolución hecha en la pasarela. No se duplica (CP-36).
create or replace function pago_registrar_devolucion(p_token text, p_cod_autorizacion text default null) returns text
language plpgsql security definer set search_path = public as $$
declare
    pg pago;
begin
    select * into pg from pago x where x.token_webpay = p_token and x.tipo = 'cobro_comision' for update;
    if not found then
        return 'desconocido';
    end if;
    if pg.estado = 'anulado' then
        return 'ya_registrado';
    end if;
    if pg.estado <> 'aprobado' then
        return 'no_aprobado';
    end if;
    insert into pago (id_usuario, id_transaccion, id_pago_original, tipo, orden_compra, session_id, monto,
                      estado, cod_autorizacion, confirmado_en)
    values (pg.id_usuario, pg.id_transaccion, pg.id_pago, 'anulacion',
            'AN' || substr(pg.orden_compra, 3), pg.session_id, pg.monto, 'aprobado', left(p_cod_autorizacion, 6), now());
    update pago set estado = 'anulado' where id_pago = pg.id_pago;
    return 'registrada';
end $$;

-- Trabajo pendiente de conciliación:
--   resolver → reserva vencida con un intento abierto: consultar la pasarela por token
--   expirar  → reserva vencida sin intento abierto: se libera el lote
--   devolver → cobro autorizado cuando la reserva ya no se sostenía y que aún no tiene devolución
--              (una reserva pagada que el comprador cancela después se restituye como crédito, no aquí)
create or replace function pagos_por_conciliar()
returns table (accion text, id_transaccion uuid, token text, monto integer)
language sql stable security definer set search_path = public as $$
    select case when pg.token_webpay is not null then 'resolver' else 'expirar' end,
           t.id_transaccion, pg.token_webpay::text, pg.monto
    from transaccion t
    left join lateral (select * from pago x where x.id_transaccion = t.id_transaccion and x.estado = 'iniciado'
                         and x.token_webpay is not null order by x.creado_en desc limit 1) pg on true
    where t.estado = 'pendiente_pago' and t.pago_expira_en < now()
    union all
    select 'devolver', t.id_transaccion, pg.token_webpay::text, pg.monto
    from pago pg join transaccion t on t.id_transaccion = pg.id_transaccion
    where pg.tipo = 'cobro_comision' and pg.estado = 'aprobado' and pg.requiere_devolucion
    limit 30;
$$;

create or replace function transaccion_expirar(p_id_transaccion uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
    if not exists (select 1 from transaccion where id_transaccion = p_id_transaccion
                    and estado = 'pendiente_pago' and pago_expira_en < now()) then
        return false;
    end if;
    update pago set estado = 'rechazado', confirmado_en = now()
     where id_transaccion = p_id_transaccion and estado = 'iniciado';
    return _descartar_transaccion(p_id_transaccion, 'expirada', 'No se completó el pago a tiempo');
end $$;

do $$
declare f text;
begin
    foreach f in array array[
        'pago_pendiente(uuid, uuid)', 'pago_iniciar(uuid, uuid)', 'pago_registrar_token(uuid, text)',
        'pago_consultar(text, text)', 'pago_resolver(text, text, boolean, integer, text, text)',
        'pago_registrar_devolucion(text, text)', 'pagos_por_conciliar()', 'transaccion_expirar(uuid)']
    loop
        execute format('revoke execute on function %s from public, anon, authenticated', f);
        execute format('grant execute on function %s to service_role', f);
    end loop;
end $$;
