-- =====================================================================
-- Retelada: cargo de servicio y crédito (cambios del 12-11-2026)
-- Ejecutar DESPUÉS de 01 a 04, en el SQL Editor de Supabase.
-- Reemplaza al "05_comision.sql" del chat del informe (ese usaba mínimo $500;
-- NO ejecutarlo).
--
--  * Cargo de servicio (RN-07): 4 % del valor del lote, mínimo $1.500 y
--    tope $5.000, pagado por el comprador al reservar.
--  * Crédito (RN-12): tabla de movimientos; el saldo es su resultado y nunca
--    queda negativo.
--  * Transacción: estado 'no_concretada' (solo esa habilita reclamo) y
--    fecha_limite_reclamo (RF-23).
-- =====================================================================
set search_path = public, extensions;

-- ---------------------------------------------------------------------
-- 1. Cargo de servicio
-- ---------------------------------------------------------------------
create or replace function calcular_comision(p_monto_lote integer) returns integer
language sql immutable as $$
    select least(5000, greatest(1500, round(p_monto_lote * 0.04)::integer));
$$;
grant execute on function calcular_comision(integer) to anon, authenticated;

alter table transaccion drop constraint if exists comision_rn07;
alter table transaccion add constraint comision_rn07 check (comision = calcular_comision(monto_lote));

-- ---------------------------------------------------------------------
-- 2. Transacción: estado no_concretada y plazo de reclamo
-- ---------------------------------------------------------------------
alter type estado_transaccion add value if not exists 'no_concretada';
alter table transaccion add column if not exists fecha_limite_reclamo timestamptz;

-- ---------------------------------------------------------------------
-- 3. Movimientos de crédito (RN-12)
-- ---------------------------------------------------------------------
do $$ begin
    create type tipo_movimiento_credito as enum ('abono', 'consumo');
exception when duplicate_object then null; end $$;
do $$ begin
    create type origen_movimiento as enum ('cancelacion_reserva', 'reclamo_acogido', 'aplicacion_reserva');
exception when duplicate_object then null; end $$;

create table if not exists movimiento_credito (
    id_movimiento  uuid primary key default gen_random_uuid(),
    id_usuario     uuid not null references usuario(id_usuario),
    id_transaccion uuid not null references transaccion(id_transaccion),
    tipo           tipo_movimiento_credito not null,
    monto          integer not null check (monto > 0),
    origen         origen_movimiento not null,
    fecha          timestamptz not null default now(),
    -- Un abono nace de una restitución; un consumo, de aplicarlo a una reserva
    constraint origen_coherente check (
        (tipo = 'abono'   and origen in ('cancelacion_reserva', 'reclamo_acogido')) or
        (tipo = 'consumo' and origen = 'aplicacion_reserva'))
);
create index if not exists movimiento_credito_usuario_idx on movimiento_credito (id_usuario, fecha);

-- El saldo de usuario.saldo_credito se mantiene solo desde los movimientos.
-- Si un consumo lo dejara negativo, la restricción saldo_credito >= 0 rechaza la operación.
create or replace function aplicar_movimiento_credito() returns trigger
language plpgsql security definer set search_path = public as $$
begin
    update usuario
       set saldo_credito = saldo_credito + case when new.tipo = 'abono' then new.monto else -new.monto end
     where id_usuario = new.id_usuario;
    return new;
exception when check_violation then
    raise exception 'Crédito insuficiente: el saldo no puede quedar negativo' using errcode = 'check_violation';
end $$;

drop trigger if exists movimiento_credito_saldo on movimiento_credito;
create trigger movimiento_credito_saldo after insert on movimiento_credito
    for each row execute function aplicar_movimiento_credito();

-- Los movimientos no se editan ni se borran: son el registro contable del crédito
create or replace function movimiento_inmutable() returns trigger
language plpgsql as $$
begin
    raise exception 'Los movimientos de crédito no se modifican ni se eliminan' using errcode = '42501';
end $$;
drop trigger if exists movimiento_credito_inmutable on movimiento_credito;
create trigger movimiento_credito_inmutable before update or delete on movimiento_credito
    for each row execute function movimiento_inmutable();

alter table movimiento_credito enable row level security;
drop policy if exists movimiento_leer on movimiento_credito;
create policy movimiento_leer on movimiento_credito for select
    using (id_usuario = auth.uid() or es_admin());
grant select on movimiento_credito to authenticated;
-- Sin política de insert: los movimientos los crean las funciones de reserva y reclamo.

-- Vista de control: el saldo guardado debe coincidir con la suma de movimientos
create or replace view control_saldo_credito with (security_invoker = true) as
    select u.id_usuario, u.nombre, u.saldo_credito,
           coalesce(sum(case when m.tipo = 'abono' then m.monto else -m.monto end), 0)::integer as saldo_calculado
    from usuario u
    left join movimiento_credito m on m.id_usuario = u.id_usuario
    group by u.id_usuario, u.nombre, u.saldo_credito;
grant select on control_saldo_credito to authenticated;
