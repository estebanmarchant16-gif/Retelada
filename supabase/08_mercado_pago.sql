-- =====================================================================
-- Retelada: la pasarela de pago pasa a ser Mercado Pago (Checkout Pro)
-- Ejecutar DESPUÉS de 01 a 07, en el SQL Editor de Supabase.
--
-- La tabla pago mantiene sus columnas; cambia lo que guardan:
--   orden_compra  → external_reference de Mercado Pago (una por intento, única)
--   session_id    → id de la transacción (igual que antes)
--   token_webpay  → id del PAGO en Mercado Pago (único; se conoce cuando el
--                   comprador paga, no al iniciar)
--   preferencia_id (nueva) → id de la preferencia de Checkout Pro
-- Las funciones de pago siguen siendo de uso exclusivo de la Edge Function.
-- =====================================================================
set search_path = public, extensions;

alter table pago add column if not exists preferencia_id varchar(80);
comment on column pago.orden_compra   is 'external_reference enviado a Mercado Pago (único por intento)';
comment on column pago.token_webpay   is 'ID del pago en Mercado Pago (único). Nombre heredado de la integración anterior';
comment on column pago.preferencia_id is 'ID de la preferencia de Checkout Pro';
comment on column pago.cod_autorizacion is 'Mercado Pago: status_detail del pago (p. ej. accredited)';

-- Intento abierto de una transacción: ahora se identifica por la orden (external_reference)
drop function if exists pago_pendiente(uuid, uuid);
create function pago_pendiente(p_id_transaccion uuid, p_uid uuid)
returns table (orden text, preferencia text, id_pasarela text, estado_transaccion estado_transaccion, monto integer)
language sql stable security definer set search_path = public as $$
    select pg.orden_compra::text, pg.preferencia_id::text, pg.token_webpay::text, t.estado, t.comision - t.credito_aplicado
    from transaccion t
    left join lateral (select * from pago x where x.id_transaccion = t.id_transaccion and x.tipo = 'cobro_comision'
                         and x.estado = 'iniciado' order by x.creado_en desc limit 1) pg on true
    where t.id_transaccion = p_id_transaccion and t.id_comprador = p_uid;
$$;

create or replace function pago_registrar_preferencia(p_id_pago uuid, p_preferencia text) returns void
language sql security definer set search_path = public as $$
    update pago set preferencia_id = left(p_preferencia, 80) where id_pago = p_id_pago and estado = 'iniciado';
$$;

-- Preferencias de intentos anteriores que siguen abiertas (para expirarlas en Mercado Pago)
create or replace function pago_preferencias_abiertas(p_id_transaccion uuid)
returns table (preferencia text, orden text)
language sql stable security definer set search_path = public as $$
    select preferencia_id::text, orden_compra::text from pago
    where id_transaccion = p_id_transaccion and tipo = 'cobro_comision' and estado = 'iniciado' and preferencia_id is not null;
$$;

-- Registra el resultado de un pago informado por Mercado Pago. Idempotente (CP-35).
-- Además de los resultados de pago_resolver, devuelve 'pago_duplicado' cuando llega un
-- segundo pago aprobado de una orden que ya tenía otro pago aprobado: ese segundo pago
-- hay que devolverlo en la pasarela.
create or replace function pago_resolver_mp(
    p_orden text, p_id_pasarela text, p_autorizado boolean,
    p_monto integer default null, p_detalle text default null, p_ultimos4 text default null
) returns text
language plpgsql security definer set search_path = public as $$
declare
    pg pago;
begin
    select * into pg from pago x where x.orden_compra = p_orden and x.tipo = 'cobro_comision' for update;
    if not found then
        return 'desconocido';
    end if;
    if pg.token_webpay is not null and pg.token_webpay <> p_id_pasarela then
        if pg.estado in ('aprobado', 'anulado') then
            return case when p_autorizado then 'pago_duplicado' else 'ya_registrado' end;
        end if;
        -- El pago anterior de este intento fue rechazado: se reemplaza por el nuevo
    end if;
    if pg.token_webpay is distinct from p_id_pasarela then
        begin
            update pago set token_webpay = left(p_id_pasarela, 64) where id_pago = pg.id_pago;
        exception when unique_violation then
            return 'ya_registrado';   -- ese pago ya quedó asociado a otro intento
        end;
    end if;
    return pago_resolver(p_id_pasarela, null, p_autorizado, p_monto, p_detalle, p_ultimos4);
end $$;

-- Conciliación: las reservas vencidas se resuelven por su orden (puede haber pago sin aviso)
drop function if exists pagos_por_conciliar();
create function pagos_por_conciliar()
returns table (accion text, id_transaccion uuid, orden text, id_pasarela text, monto integer)
language sql stable security definer set search_path = public as $$
    select case when pg.orden_compra is not null then 'resolver' else 'expirar' end,
           t.id_transaccion, pg.orden_compra::text, pg.token_webpay::text, pg.monto
    from transaccion t
    left join lateral (select * from pago x where x.id_transaccion = t.id_transaccion and x.tipo = 'cobro_comision'
                         and x.estado = 'iniciado' and x.preferencia_id is not null order by x.creado_en desc limit 1) pg on true
    where t.estado = 'pendiente_pago' and t.pago_expira_en < now()
    union all
    select 'devolver', t.id_transaccion, pg.orden_compra::text, pg.token_webpay::text, pg.monto
    from pago pg join transaccion t on t.id_transaccion = pg.id_transaccion
    where pg.tipo = 'cobro_comision' and pg.estado = 'aprobado' and pg.requiere_devolucion
    limit 30;
$$;

-- Un intento vencido sin pago: se cierra (y su reserva, si ya no tiene intentos abiertos, expira)
create or replace function pago_cerrar_intento(p_orden text) returns boolean
language plpgsql security definer set search_path = public as $$
declare
    pg pago;
begin
    select * into pg from pago x where x.orden_compra = p_orden and x.estado = 'iniciado' for update;
    if not found then
        return false;
    end if;
    update pago set estado = 'rechazado', confirmado_en = now() where id_pago = pg.id_pago;
    perform transaccion_expirar(pg.id_transaccion);
    return true;
end $$;

do $$
declare f text;
begin
    foreach f in array array[
        'pago_pendiente(uuid, uuid)', 'pago_registrar_preferencia(uuid, text)', 'pago_preferencias_abiertas(uuid)',
        'pago_resolver_mp(text, text, boolean, integer, text, text)', 'pagos_por_conciliar()', 'pago_cerrar_intento(text)']
    loop
        execute format('revoke execute on function %s from public, anon, authenticated', f);
        execute format('grant execute on function %s to service_role', f);
    end loop;
end $$;
