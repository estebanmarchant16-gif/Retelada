-- =====================================================================
-- Retelada: planes de comprador (RF-05) — Básico, Plus y Premium
-- Ejecutar DESPUÉS de 09_planes_nivel.sql (en una consulta aparte).
--
-- Decisión del equipo: los planes aplican solo a cuentas de comprador
-- (restricción nivel_solo_comprador). Publicar sigue siendo gratis.
--
--  * Catálogo editable (tabla plan): precio y beneficios se cambian desde
--    Administración, sin tocar código. Un precio vacío = "por definir" y el
--    plan no se puede contratar todavía.
--  * Beneficios que se hacen cumplir en el servidor (no solo en la página):
--      radio_max_m           radio máximo de búsqueda en el mapa
--      reservas_simultaneas  reservas vigentes a la vez (pendientes o pagadas)
--      espera_nuevos_h       horas que espera el plan para ver y reservar un
--                            lote recién publicado (acceso anticipado)
--      ve_precio_referencia  ve el rango de precio de mercado del lote (núcleo 4)
--      prioridad_reclamos    orden de atención de sus reclamos
--      insignia              el vendedor ve que el comprador tiene plan
--  * Pago: un pago único por período (30 días por defecto) con Mercado Pago
--    Checkout Pro, por la misma Edge Function "mercadopago" (ruta /suscribir).
--    Pagar otra vez el mismo plan extiende el período. Subir de plan empieza
--    de inmediato y los días que quedaban del plan menor se corren para
--    después: no se pierden.
--  * El plan vigente se calcula desde la tabla suscripcion (fuente de verdad).
--    usuario.nivel es solo una copia para mostrar y se actualiza al activar
--    o vencer (suscripciones_vencer).
-- =====================================================================
set search_path = public, extensions;

-- ---------------------------------------------------------------------
-- 1. Catálogo de planes
-- ---------------------------------------------------------------------
create table if not exists plan (
    codigo                nivel_suscripcion primary key,
    nombre                varchar(30)  not null,
    descripcion           varchar(200) not null,
    orden                 smallint     not null unique,          -- 1 = Básico, 2 = Plus, 3 = Premium
    precio_mensual        integer,                               -- CLP por período; null = por definir
    duracion_dias         integer      not null default 30 check (duracion_dias between 1 and 366),
    radio_max_m           integer      not null check (radio_max_m between 500 and 20000),
    reservas_simultaneas  smallint     not null check (reservas_simultaneas between 1 and 50),
    espera_nuevos_h       smallint     not null default 0 check (espera_nuevos_h between 0 and 72),
    ve_precio_referencia  boolean      not null default false,
    prioridad_reclamos    smallint     not null default 0 check (prioridad_reclamos between 0 and 9),
    insignia              boolean      not null default false,
    disponible            boolean      not null default true,    -- se puede contratar
    actualizado_en        timestamptz  not null default now(),
    constraint plan_basico_gratis check ((codigo = 'free') = (precio_mensual is not distinct from 0)),
    constraint plan_precio_valido check (precio_mensual is null or precio_mensual >= 0)
);
comment on table plan is 'Planes de comprador (RF-05). Precio y beneficios editables por el administrador';

insert into plan (codigo, nombre, descripcion, orden, precio_mensual, radio_max_m, reservas_simultaneas,
                  espera_nuevos_h, ve_precio_referencia, prioridad_reclamos, insignia)
values
    ('free',    'Básico',  'Para empezar a comprar lotes en tu barrio.',
     1, 0,    5000, 1, 4, false, 0, false),
    ('plus',    'Plus',    'Para revendedores que compran todas las semanas.',
     2, null, 10000, 3, 1, true, 1, true),
    ('premium', 'Premium', 'Para talleres y recolectores que compran en volumen y quieren ver primero lo nuevo.',
     3, null, 20000, 6, 0, true, 2, true)
on conflict (codigo) do nothing;

create or replace function plan_tocar() returns trigger
language plpgsql as $$
begin
    new.actualizado_en := now();
    if new.codigo is distinct from old.codigo or new.orden is distinct from old.orden then
        raise exception 'El código y el orden de un plan no se cambian' using errcode = '42501';
    end if;
    return new;
end $$;
drop trigger if exists plan_tocar on plan;
create trigger plan_tocar before update on plan for each row execute function plan_tocar();

alter table plan enable row level security;
drop policy if exists plan_leer on plan;
drop policy if exists plan_editar on plan;
create policy plan_leer   on plan for select using (true);
create policy plan_editar on plan for update using (es_admin()) with check (es_admin());
revoke all on plan from anon, authenticated;
grant select on plan to anon, authenticated;
grant update (nombre, descripcion, precio_mensual, duracion_dias, radio_max_m, reservas_simultaneas,
              espera_nuevos_h, ve_precio_referencia, prioridad_reclamos, insignia, disponible)
    on plan to authenticated;

-- ---------------------------------------------------------------------
-- 2. Suscripción y pago: qué plan se compró
-- ---------------------------------------------------------------------
alter table suscripcion add column if not exists nivel nivel_suscripcion;
update suscripcion set nivel = 'premium' where nivel is null;
alter table suscripcion alter column nivel set not null;
alter table suscripcion drop constraint if exists suscripcion_nivel_pagado;
alter table suscripcion add constraint suscripcion_nivel_pagado check (nivel <> 'free');
create index if not exists suscripcion_usuario_idx on suscripcion (id_usuario, estado, fin);
create unique index if not exists suscripcion_pago_uq on suscripcion (id_pago) where id_pago is not null;

alter table pago add column if not exists plan nivel_suscripcion;
alter table pago drop constraint if exists pago_suscripcion_con_plan;
alter table pago add constraint pago_suscripcion_con_plan check (tipo <> 'suscripcion' or plan is not null);

-- ---------------------------------------------------------------------
-- 3. Plan vigente
-- ---------------------------------------------------------------------
-- Nivel vigente de un usuario: el plan más alto con una suscripción activa en curso
create or replace function nivel_vigente(p_uid uuid) returns nivel_suscripcion
language sql stable security definer set search_path = public as $$
    select coalesce((
        select s.nivel from suscripcion s join plan pl on pl.codigo = s.nivel
        where s.id_usuario = p_uid and s.estado = 'activa' and s.inicio <= now() and s.fin > now()
        order by pl.orden desc limit 1), 'free');
$$;

-- Plan de quien hace la consulta (visitante = Básico; el administrador no tiene límites de búsqueda)
create or replace function plan_actual() returns setof plan
language sql stable security definer set search_path = public as $$
    select pl.* from plan pl
    where pl.codigo = case when es_admin() then 'premium'::nivel_suscripcion else nivel_vigente(auth.uid()) end;
$$;

-- Resumen para la página: plan vigente, hasta cuándo y cuántas reservas tiene en uso
create or replace function mi_plan()
returns table (codigo nivel_suscripcion, nombre varchar, vence_en timestamptz, siguiente nivel_suscripcion,
               siguiente_desde timestamptz, siguiente_hasta timestamptz, reservas_vigentes integer)
language sql stable security definer set search_path = public as $$
    with yo as (select nivel_vigente(auth.uid()) as nivel)
    select pl.codigo, pl.nombre,
           -- fin del período continuo del plan vigente (incluye renovaciones ya pagadas)
           (select max(s.fin) from suscripcion s
             where s.id_usuario = auth.uid() and s.estado = 'activa' and s.nivel = yo.nivel and s.fin > now()),
           sig.nivel, sig.inicio, sig.fin,
           (select count(*)::integer from transaccion t
             where t.id_comprador = auth.uid() and t.estado in ('pendiente_pago', 'reservada'))
    from yo
    join plan pl on pl.codigo = yo.nivel
    -- un plan menor que quedó en espera porque se subió de plan
    left join lateral (select s.nivel, s.inicio, s.fin from suscripcion s
                        where s.id_usuario = auth.uid() and s.estado = 'activa' and s.inicio > now()
                          and s.nivel <> yo.nivel
                        order by s.inicio limit 1) sig on true;
$$;

-- ---------------------------------------------------------------------
-- 4. Activación (uso interno)
-- ---------------------------------------------------------------------
create or replace function _activar_suscripcion(p_uid uuid, p_nivel nivel_suscripcion, p_id_pago uuid)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
    v_plan   plan;
    v_inicio timestamptz;
    v_fin    timestamptz;
    v_id     uuid;
    v_cursor timestamptz;
    v_resto  interval;
    s        record;
begin
    select * into v_plan from plan where codigo = p_nivel;
    if not found or p_nivel = 'free' then
        raise exception 'Plan no válido' using errcode = 'P0001';
    end if;
    -- Una activación a la vez por usuario
    perform 1 from usuario where id_usuario = p_uid for update;

    -- Empieza al terminar lo ya pagado del mismo plan o de uno superior; si no hay, ahora
    select max(x.fin) into v_inicio
    from suscripcion x join plan pl on pl.codigo = x.nivel
    where x.id_usuario = p_uid and x.estado = 'activa' and x.fin > now() and pl.orden >= v_plan.orden;
    v_inicio := greatest(coalesce(v_inicio, now()), now());
    v_fin    := v_inicio + make_interval(days => v_plan.duracion_dias);

    insert into suscripcion (id_usuario, id_pago, inicio, fin, estado, nivel)
    values (p_uid, p_id_pago, v_inicio, v_fin, 'activa', p_nivel)
    returning id_suscripcion into v_id;

    -- Los días de un plan menor que se cruzan con el nuevo período se corren para después
    v_cursor := v_fin;
    for s in
        select x.id_suscripcion, x.inicio, x.fin
        from suscripcion x join plan pl on pl.codigo = x.nivel
        where x.id_usuario = p_uid and x.estado = 'activa' and pl.orden < v_plan.orden and x.fin > v_inicio
        order by pl.orden desc, x.inicio
        for update of x
    loop
        v_resto := s.fin - greatest(s.inicio, v_inicio);
        update suscripcion set inicio = v_cursor, fin = v_cursor + v_resto where id_suscripcion = s.id_suscripcion;
        v_cursor := v_cursor + v_resto;
    end loop;

    update usuario set nivel = nivel_vigente(p_uid) where id_usuario = p_uid and rol = 'comprador';
    return v_id;
end $$;

-- Vence las suscripciones terminadas y actualiza la copia usuario.nivel. Devuelve cuántas venció.
create or replace function suscripciones_vencer() returns integer
language plpgsql security definer set search_path = public as $$
declare
    n integer;
begin
    update suscripcion set estado = 'vencida' where estado = 'activa' and fin <= now();
    get diagnostics n = row_count;
    update usuario u set nivel = nivel_vigente(u.id_usuario)
     where u.rol = 'comprador' and u.nivel is distinct from nivel_vigente(u.id_usuario);
    return n;
end $$;

-- ---------------------------------------------------------------------
-- 5. Pago de un plan (solo la Edge Function, con service_role)
-- ---------------------------------------------------------------------
create or replace function suscripcion_iniciar(p_uid uuid, p_nivel nivel_suscripcion)
returns table (id_pago uuid, orden_compra text, monto integer, titulo text)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare
    v_plan   plan;
    v_actual plan;
    v_fin    timestamptz;
    v_id     uuid := gen_random_uuid();
    v_orden  text := 'SUS' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 20));
begin
    if not exists (select 1 from usuario u where u.id_usuario = p_uid and u.rol = 'comprador' and u.estado = 'activo') then
        raise exception 'Los planes son para cuentas de comprador' using errcode = '42501';
    end if;
    select * into v_plan from plan pl where pl.codigo = p_nivel;
    if not found or p_nivel = 'free' then
        raise exception 'Ese plan no se contrata' using errcode = 'P0001';
    end if;
    if not v_plan.disponible or v_plan.precio_mensual is null or v_plan.precio_mensual <= 0 then
        raise exception 'El plan % aún no está disponible para contratar', v_plan.nombre using errcode = 'P0001';
    end if;
    select * into v_actual from plan pl where pl.codigo = nivel_vigente(p_uid);
    if v_actual.orden > v_plan.orden then
        select max(s.fin) into v_fin from suscripcion s
         where s.id_usuario = p_uid and s.estado = 'activa' and s.nivel = v_actual.codigo;
        raise exception 'Tienes el plan % vigente hasta el %. Podrás contratar % cuando termine.',
            v_actual.nombre, to_char(v_fin at time zone 'America/Santiago', 'DD-MM-YYYY'), v_plan.nombre
            using errcode = 'P0001';
    end if;

    insert into pago (id_pago, id_usuario, tipo, plan, orden_compra, session_id, monto)
    values (v_id, p_uid, 'suscripcion', p_nivel, v_orden, p_uid::text, v_plan.precio_mensual);
    return query select v_id, v_orden, v_plan.precio_mensual,
                        'Plan ' || v_plan.nombre || ' Retelada (' || v_plan.duracion_dias || ' días)';
end $$;

-- Intentos de pago de plan que siguen abiertos (se revisan antes de crear uno nuevo)
create or replace function suscripcion_intentos_abiertos(p_uid uuid)
returns table (orden text, preferencia text)
language sql stable security definer set search_path = public as $$
    select orden_compra::text, preferencia_id::text from pago
    where id_usuario = p_uid and tipo = 'suscripcion' and estado = 'iniciado'
    order by creado_en;
$$;

-- Registra el resultado de un pago de plan informado por Mercado Pago. Idempotente.
-- Devuelve: activada | ya_registrado | rechazado | pago_duplicado | requiere_devolucion | desconocido
-- Un pago aprobado que llega tarde (intento ya cerrado) igual activa el plan: no hay un lote en
-- disputa, así que lo correcto es entregar lo que se pagó.
create or replace function suscripcion_resolver_mp(
    p_orden text, p_id_pasarela text, p_autorizado boolean,
    p_monto integer default null, p_detalle text default null, p_ultimos4 text default null
) returns text
language plpgsql security definer set search_path = public as $$
declare
    pg pago;
begin
    select * into pg from pago x where x.orden_compra = p_orden and x.tipo = 'suscripcion' for update;
    if not found then
        return 'desconocido';
    end if;
    if pg.estado in ('aprobado', 'anulado') then
        if pg.token_webpay is distinct from p_id_pasarela then
            return case when p_autorizado then 'pago_duplicado' else 'ya_registrado' end;
        end if;
        return case when pg.requiere_devolucion then 'requiere_devolucion' else 'ya_registrado' end;
    end if;

    -- 'iniciado' o 'rechazado' (un pago anterior de este intento fue rechazado, o el intento se cerró)
    if pg.token_webpay is distinct from p_id_pasarela then
        begin
            update pago set token_webpay = left(p_id_pasarela, 64) where id_pago = pg.id_pago;
        exception when unique_violation then
            return 'ya_registrado';
        end;
    end if;

    if not p_autorizado then
        update pago set estado = 'rechazado', confirmado_en = coalesce(confirmado_en, now()),
                        cod_autorizacion = left(p_detalle, 6)
         where id_pago = pg.id_pago;
        return 'rechazado';
    end if;

    update pago set estado = 'aprobado', confirmado_en = now(), cod_autorizacion = left(p_detalle, 6),
                    ultimos_4_digitos = right(p_ultimos4, 4),
                    requiere_devolucion = (p_monto is distinct from pg.monto)
     where id_pago = pg.id_pago;
    if p_monto is distinct from pg.monto then
        return 'requiere_devolucion';     -- monto distinto al precio: no se activa, se devuelve
    end if;

    perform _activar_suscripcion(pg.id_usuario, pg.plan, pg.id_pago);
    return 'activada';
end $$;

-- Deja registrada la devolución en la pasarela de un pago de plan (duplicado o con monto distinto)
create or replace function suscripcion_registrar_devolucion(p_token text) returns text
language plpgsql security definer set search_path = public as $$
declare
    pg pago;
begin
    select * into pg from pago x where x.token_webpay = p_token and x.tipo = 'suscripcion' for update;
    if not found then
        return 'desconocido';
    end if;
    if pg.estado = 'anulado' then
        return 'ya_registrado';
    end if;
    if exists (select 1 from suscripcion s where s.id_pago = pg.id_pago) then
        return 'plan_activado';           -- un plan entregado no se devuelve por aquí
    end if;
    update pago set estado = 'anulado', requiere_devolucion = false where id_pago = pg.id_pago;
    return 'registrada';
end $$;

-- Cierra un intento de pago de plan sin pago (la preferencia vence a los 15 minutos)
create or replace function suscripcion_cerrar_intento(p_orden text) returns boolean
language sql security definer set search_path = public as $$
    with x as (
        update pago set estado = 'rechazado', confirmado_en = now()
         where orden_compra = p_orden and tipo = 'suscripcion' and estado = 'iniciado'
        returning 1)
    select exists (select 1 from x);
$$;

-- Trabajo pendiente: intentos abiertos con más de 20 minutos y devoluciones pendientes
create or replace function suscripciones_por_conciliar()
returns table (accion text, orden text, id_pasarela text)
language sql stable security definer set search_path = public as $$
    select 'resolver', orden_compra::text, token_webpay::text from pago
    where tipo = 'suscripcion' and estado = 'iniciado' and creado_en < now() - interval '20 minutes'
    union all
    select 'devolver', orden_compra::text, token_webpay::text from pago
    where tipo = 'suscripcion' and estado = 'aprobado' and requiere_devolucion and token_webpay is not null
    limit 30;
$$;

-- ---------------------------------------------------------------------
-- 6. Beneficio: radio de búsqueda y acceso anticipado a lotes nuevos
--    (misma firma que en 02; buscar_lotes_recomendados la usa, así que hereda las reglas)
-- ---------------------------------------------------------------------
create or replace function buscar_lotes(p_lat double precision, p_lng double precision, p_radio_m integer default null)
returns table (
    id_publicacion uuid, titulo varchar, formato formato_lote, tipo_textil tipo_textil,
    calidad calidad_lote, peso_kg numeric, precio_kg integer, precio_total integer,
    verificado boolean, lat double precision, lng double precision, foto_portada varchar,
    distancia_m double precision
)
language sql stable security invoker set search_path = public, extensions as $$
    select
        p.id_publicacion, p.titulo, p.formato, p.tipo_textil, p.calidad, p.peso_kg,
        p.precio_kg, p.precio_total, p.verificado,
        st_y(p.ubicacion_publica::geometry), st_x(p.ubicacion_publica::geometry),
        (select f.ruta from foto_publicacion f where f.id_publicacion = p.id_publicacion order by f.orden limit 1),
        st_distance(p.ubicacion_publica, st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography)
    from publicacion p
    cross join (select coalesce((select radio_max_m from plan_actual()), 20000) as radio_max,
                       coalesce((select espera_nuevos_h from plan_actual()), 0) as espera_h) pl
    where p.estado = 'publicada'
      and p.caduca_en > now()
      and (p.publicada_en is null or p.id_vendedor = auth.uid()
           or p.publicada_en <= now() - make_interval(hours => pl.espera_h))
      and st_dwithin(p.ubicacion_publica, st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography,
                     least(coalesce(nullif(p_radio_m, 0), pl.radio_max), pl.radio_max))
    order by 13
    limit 200;
$$;

-- ---------------------------------------------------------------------
-- 7. Beneficio: reservas simultáneas y acceso anticipado al reservar
--    (misma función que en 06, con dos validaciones nuevas)
-- ---------------------------------------------------------------------
create or replace function reservar_lote(p_id_publicacion uuid)
returns table (id_transaccion uuid, monto_lote integer, cargo integer, credito_aplicado integer,
               a_pagar integer, estado estado_transaccion)
language plpgsql security definer set search_path = public as $$
declare
    v_uid      uuid := auth.uid();
    p          publicacion;
    v_plan     plan;
    v_vigentes integer;
    v_cargo    integer;
    v_saldo    integer;
    v_credito  integer;
    v_id       uuid := gen_random_uuid();
    v_codigo   text;
    v_estado   estado_transaccion;
begin
    if v_uid is null then
        raise exception 'Debes iniciar sesión' using errcode = '42501';
    end if;
    select u.saldo_credito into v_saldo from usuario u
     where u.id_usuario = v_uid and u.rol = 'comprador' and u.estado = 'activo' for update;
    if not found then
        raise exception 'Solo las cuentas de comprador pueden reservar' using errcode = '42501';
    end if;

    -- Plan: cuántas reservas vigentes puede tener a la vez (el bloqueo de arriba evita carreras)
    select * into v_plan from plan where codigo = nivel_vigente(v_uid);
    select count(*) into v_vigentes from transaccion t
     where t.id_comprador = v_uid and t.estado in ('pendiente_pago', 'reservada');
    if v_plan.codigo is not null and v_vigentes >= v_plan.reservas_simultaneas then
        raise exception 'Con el plan % puedes tener % reserva(s) vigente(s) a la vez. Retira o cancela una, o mejora tu plan.',
            v_plan.nombre, v_plan.reservas_simultaneas using errcode = 'P0001';
    end if;

    -- Bloquea el lote: una segunda reserva simultánea espera y luego lo encuentra reservado (CP-34)
    select * into p from publicacion pu where pu.id_publicacion = p_id_publicacion for update;
    if not found or p.estado <> 'publicada' or coalesce(p.caduca_en, now() + interval '1 hour') <= now() then
        raise exception 'Este lote ya no está disponible' using errcode = 'P0001';
    end if;

    -- Acceso anticipado: los planes superiores reservan antes los lotes recién publicados
    if v_plan.espera_nuevos_h > 0 and p.publicada_en is not null
       and p.publicada_en > now() - make_interval(hours => v_plan.espera_nuevos_h) then
        raise exception 'Este lote es nuevo: con el plan % podrás reservarlo desde el % (hora de Chile).',
            v_plan.nombre,
            to_char((p.publicada_en + make_interval(hours => v_plan.espera_nuevos_h)) at time zone 'America/Santiago',
                    'DD-MM "a las" HH24:MI')
            using errcode = 'P0001';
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
-- 8. Beneficio: precio de referencia de mercado (núcleo 4) solo para
--    Plus y Premium. Lo ven también el vendedor del lote y el administrador.
--    Se cierra en la base de datos, no solo en la página:
--      * las columnas de la sugerencia dejan de ser legibles directamente,
--      * v_lote las muestra solo a quien corresponde,
--      * sugerir_precio queda para vendedores, administrador y planes con el beneficio.
-- ---------------------------------------------------------------------
create or replace function _puede_ver_referencia() returns boolean
language sql stable security definer set search_path = public as $$
    select coalesce(current_setting('role', true), 'none') not in ('anon', 'authenticated')   -- SQL Editor / backend
        or exists (select 1 from usuario u where u.id_usuario = auth.uid() and u.rol in ('vendedor', 'admin')
                     and u.estado = 'activo')
        or coalesce((select pl.ve_precio_referencia from plan_actual() pl), false);
$$;

create or replace function _referencia_lote(p_id_publicacion uuid)
returns table (precio_sugerido_kg integer, rango_sugerido_min integer, rango_sugerido_max integer)
language sql stable security definer set search_path = public as $$
    select p.precio_sugerido_kg, p.rango_sugerido_min, p.rango_sugerido_max
    from publicacion p
    where p.id_publicacion = p_id_publicacion
      and (p.id_vendedor = auth.uid() or _puede_ver_referencia());
$$;

create or replace view v_lote with (security_invoker = true) as
    select
        p.id_publicacion, p.id_vendedor, p.titulo, p.descripcion, p.formato, p.tipo_textil,
        p.calidad, p.peso_kg, p.precio_kg, p.precio_total, p.tallas, p.temporada,
        p.marca_predominante, r.precio_sugerido_kg, r.rango_sugerido_min, r.rango_sugerido_max,
        p.comuna, p.horario_retiro, p.origen, p.tiene_respaldo, p.verificado, p.motivo_rechazo,
        p.estado, p.creada_en, p.publicada_en, p.caduca_en,
        st_y(p.ubicacion_publica::geometry) as lat,
        st_x(p.ubicacion_publica::geometry) as lng,
        v.nombre              as nombre_vendedor,
        v.vendedor_verificado as vendedor_verificado,
        coalesce((select array_agg(f.ruta order by f.orden)
                  from foto_publicacion f
                  where f.id_publicacion = p.id_publicacion), '{}') as fotos
    from publicacion p
    left join vendedor_publico v on v.id_usuario = p.id_vendedor
    left join lateral _referencia_lote(p.id_publicacion) r on true;
grant select on v_lote to anon, authenticated;

-- Las columnas de la sugerencia ya no se leen directo de la tabla (el resto, igual que antes)
do $$
declare cols text;
begin
    select string_agg(quote_ident(column_name), ', ' order by ordinal_position) into cols
    from information_schema.columns
    where table_schema = 'public' and table_name = 'publicacion'
      and column_name not in ('precio_sugerido_kg', 'rango_sugerido_min', 'rango_sugerido_max');
    execute 'revoke select on publicacion from anon, authenticated';
    execute format('grant select (%s) on publicacion to anon, authenticated', cols);
end $$;

-- El indicador del informe lee esas columnas: pasa a ejecutarse con permisos del dueño,
-- manteniendo la regla de antes (el administrador ve todo; cada vendedor, lo suyo).
drop view if exists indicador_sugerencia;
create view indicador_sugerencia as
    select
        version_modelo,
        count(*)                                                             as publicaciones,
        round(avg(abs(precio_kg - precio_sugerido_kg)::numeric / precio_sugerido_kg), 3) as desvio_medio,
        round(avg(case when precio_kg between rango_sugerido_min and rango_sugerido_max then 1 else 0 end), 3)
                                                                             as dentro_del_rango
    from publicacion
    where precio_sugerido_kg is not null
      and (not es_peticion_api() or es_admin() or id_vendedor = auth.uid())
    group by version_modelo;
revoke all on indicador_sugerencia from anon, authenticated;
grant select on indicador_sugerencia to authenticated;

-- sugerir_precio: la fórmula queda en _sugerir_precio_base; la función pública revisa el permiso
do $$
begin
    if to_regprocedure('_sugerir_precio_base(formato_lote, tipo_textil, calidad_lote, numeric, temporada_lote, boolean)') is null then
        alter function sugerir_precio(formato_lote, tipo_textil, calidad_lote, numeric, temporada_lote, boolean)
            rename to _sugerir_precio_base;
    end if;
end $$;
revoke execute on function _sugerir_precio_base(formato_lote, tipo_textil, calidad_lote, numeric, temporada_lote, boolean)
    from public, anon, authenticated;

create or replace function sugerir_precio(
    p_formato   formato_lote,
    p_tipo      tipo_textil,
    p_calidad   calidad_lote,
    p_peso_kg   numeric,
    p_temporada temporada_lote default null,
    p_marca     boolean default false
) returns table (sugerido_kg integer, min_kg integer, max_kg integer, confianza text, version varchar)
language sql stable security definer set search_path = public as $$
    select * from _sugerir_precio_base(p_formato, p_tipo, p_calidad, p_peso_kg, p_temporada, p_marca)
    where _puede_ver_referencia();
$$;
revoke execute on function sugerir_precio(formato_lote, tipo_textil, calidad_lote, numeric, temporada_lote, boolean) from public;
grant execute on function sugerir_precio(formato_lote, tipo_textil, calidad_lote, numeric, temporada_lote, boolean)
    to anon, authenticated;

-- ---------------------------------------------------------------------
-- 9. Beneficio: insignia del comprador (la ve el vendedor en sus reservas)
-- ---------------------------------------------------------------------
create or replace function insignias_compradores()
returns table (id_transaccion uuid, plan text)
language sql stable security definer set search_path = public as $$
    select t.id_transaccion, pl.nombre::text
    from transaccion t
    join publicacion p on p.id_publicacion = t.id_publicacion
    join plan pl on pl.codigo = nivel_vigente(t.id_comprador)
    where p.id_vendedor = auth.uid() and pl.insignia
      and t.estado in ('pendiente_pago', 'reservada', 'concretada', 'no_concretada');
$$;

-- ---------------------------------------------------------------------
-- 10. Beneficio: prioridad en reclamos (misma función que en 07, ordenada por plan)
-- ---------------------------------------------------------------------
drop function if exists reclamos_admin();
create function reclamos_admin()
returns table (
    id_reclamo uuid, estado estado_reclamo, motivo motivo_reclamo, descripcion text, ingresado_en timestamptz,
    respondido_en timestamptz, resolucion text, modalidad modalidad_restitucion,
    id_transaccion uuid, estado_transaccion estado_transaccion, nota_transaccion text,
    monto_lote integer, cargo integer, pagado_webpay integer, retirada_en timestamptz,
    titulo text, comprador text, vendedor text,
    devolucion text,       -- 'pendiente' | 'hecha' | null: estado de la devolución en la pasarela
    plan_comprador text    -- plan vigente del comprador (Básico, Plus, Premium)
)
language sql stable security definer set search_path = public as $$
    select r.id_reclamo, r.estado, r.motivo, r.descripcion, r.ingresado_en, r.respondido_en, r.resolucion,
           r.modalidad_restitucion, t.id_transaccion, t.estado, t.motivo_cancelacion::text,
           t.monto_lote, t.comision,
           coalesce((select pg.monto from pago pg where pg.id_transaccion = t.id_transaccion
                      and pg.tipo = 'cobro_comision' and pg.estado in ('aprobado', 'anulado') limit 1), 0),
           t.retirada_en, p.titulo::text, c.nombre::text, v.nombre::text,
           case when r.modalidad_restitucion = 'devolucion' then
                (select case when pg.estado = 'anulado' then 'hecha' when pg.requiere_devolucion then 'pendiente' end
                   from pago pg where pg.id_transaccion = t.id_transaccion and pg.tipo = 'cobro_comision'
                    and pg.estado in ('aprobado', 'anulado') limit 1) end,
           pl.nombre::text
    from reclamo r
    join transaccion t on t.id_transaccion = r.id_transaccion
    join publicacion p on p.id_publicacion = t.id_publicacion
    join usuario c on c.id_usuario = t.id_comprador
    join usuario v on v.id_usuario = p.id_vendedor
    join plan pl on pl.codigo = nivel_vigente(c.id_usuario)
    where es_admin()
    order by (r.estado in ('ingresado', 'en_revision')) desc, pl.prioridad_reclamos desc, r.ingresado_en;
$$;

-- ---------------------------------------------------------------------
-- 11. Administración: suscripciones por plan
-- ---------------------------------------------------------------------
create or replace function resumen_planes()
returns table (codigo nivel_suscripcion, nombre varchar, activas integer, ingresos_30d integer)
language sql stable security definer set search_path = public as $$
    select pl.codigo, pl.nombre,
           (select count(distinct s.id_usuario)::integer from suscripcion s
             where s.nivel = pl.codigo and s.estado = 'activa' and s.inicio <= now() and s.fin > now()),
           (select coalesce(sum(pg.monto), 0)::integer from pago pg
             where pg.tipo = 'suscripcion' and pg.plan = pl.codigo and pg.estado = 'aprobado'
               and not pg.requiere_devolucion and pg.confirmado_en > now() - interval '30 days')
    from plan pl
    where es_admin()
    order by pl.orden;
$$;

-- ---------------------------------------------------------------------
-- 12. Permisos de las funciones
-- ---------------------------------------------------------------------
do $$
declare f text;
begin
    -- uso interno o solo de la Edge Function (service_role)
    foreach f in array array[
        '_activar_suscripcion(uuid, nivel_suscripcion, uuid)', 'suscripciones_vencer()',
        'suscripcion_iniciar(uuid, nivel_suscripcion)', 'suscripcion_intentos_abiertos(uuid)',
        'suscripcion_resolver_mp(text, text, boolean, integer, text, text)',
        'suscripcion_registrar_devolucion(text)', 'suscripcion_cerrar_intento(text)',
        'suscripciones_por_conciliar()', 'nivel_vigente(uuid)']
    loop
        execute format('revoke execute on function %s from public, anon, authenticated', f);
        execute format('grant execute on function %s to service_role', f);
    end loop;
    -- consultas de la página
    foreach f in array array['plan_actual()', 'mi_plan()', '_puede_ver_referencia()', '_referencia_lote(uuid)']
    loop
        execute format('grant execute on function %s to anon, authenticated', f);
    end loop;
    foreach f in array array['insignias_compradores()', 'reclamos_admin()', 'resumen_planes()']
    loop
        execute format('revoke execute on function %s from public, anon', f);
        execute format('grant execute on function %s to authenticated', f);
    end loop;
end $$;

-- ---------------------------------------------------------------------
-- (Opcional) vencer suscripciones cada hora con pg_cron
-- (Database → Extensions → pg_cron). Sin esto igual funciona: el plan
-- vigente se calcula por fecha y la Edge Function vence en cada /conciliar.
-- select cron.schedule('vencer-planes', '7 * * * *', $$select suscripciones_vencer()$$);
-- ---------------------------------------------------------------------
