-- =====================================================================
-- Retelada: calificaciones mutuas (RF-08) y reportes (RF-14, RN-03)
-- Ejecutar DESPUÉS de 01 a 10, en el SQL Editor de Supabase.
-- No requiere volver a desplegar la Edge Function.
--
-- CALIFICACIONES
--  * Comprador y vendedor se califican (1 a 5 estrellas y un comentario
--    opcional) solo cuando el retiro se concretó, dentro de 14 días desde
--    la entrega. Una calificación por parte; no se edita ni se borra.
--  * Calificación "a ciegas": la de cada parte se publica cuando ambas
--    calificaron o cuando vence el plazo. Así nadie califica en represalia
--    después de ver la nota que recibió.
--  * La reputación (promedio y cantidad) se calcula solo con calificaciones
--    publicadas. La del vendedor es pública; la del comprador la ven los
--    vendedores con los que tiene una reserva.
--
-- REPORTES
--  * Cualquier usuario activo reporta una publicación o un usuario con una
--    categoría y un motivo. Un reporte pendiente por persona y objetivo, y
--    como máximo 10 reportes al día por persona.
--  * Un usuario comprador solo se puede reportar si hubo una reserva con él
--    (evita reportes a ciegas); un vendedor, siempre.
--  * RN-03: con 3 reportes pendientes de personas distintas, un lote
--    publicado vuelve automáticamente a revisión (sale del mapa) hasta que
--    el administrador decida.
--  * El administrador descarta o aprueba. Al aprobar puede: no tomar medidas,
--    retirar el lote o suspender la cuenta (sus lotes vuelven a revisión).
--    La decisión se aplica a todos los reportes pendientes del mismo objetivo.
-- =====================================================================
set search_path = public, extensions;

-- =====================================================================
-- CALIFICACIONES (RF-08)
-- =====================================================================
create or replace function _plazo_calificar(p_retirada timestamptz) returns timestamptz
language sql immutable as $$ select p_retirada + interval '14 days' $$;

create index if not exists calificacion_evaluado_idx on calificacion (id_evaluado);

-- ¿La calificación ya es pública? (la otra parte calificó o venció el plazo)
create or replace function _calificacion_publica(p_id_transaccion uuid, p_id_evaluador uuid) returns boolean
language sql stable security definer set search_path = public as $$
    select exists (select 1 from calificacion o
                    where o.id_transaccion = p_id_transaccion and o.id_evaluador <> p_id_evaluador)
        or coalesce((select now() > _plazo_calificar(t.retirada_en) from transaccion t
                      where t.id_transaccion = p_id_transaccion), false);
$$;

-- Reputación de un usuario: solo calificaciones publicadas
create or replace function reputacion_usuario(p_id_usuario uuid)
returns table (promedio numeric, cantidad integer)
language sql stable security definer set search_path = public as $$
    select round(avg(c.puntaje)::numeric, 1), count(*)::integer
    from calificacion c
    where c.id_evaluado = p_id_usuario and _calificacion_publica(c.id_transaccion, c.id_evaluador);
$$;

-- Calificar a la otra parte de una reserva concretada
create or replace function calificar(p_id_transaccion uuid, p_puntaje smallint, p_comentario text default null)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
    v_uid  uuid := auth.uid();
    t      transaccion;
    v_vend uuid;
    v_otro uuid;
    v_id   uuid;
    v_com  text := nullif(btrim(coalesce(p_comentario, '')), '');
begin
    if v_uid is null or not exists (select 1 from usuario where id_usuario = v_uid and estado = 'activo') then
        raise exception 'Debes iniciar sesión con una cuenta activa' using errcode = '42501';
    end if;
    select * into t from transaccion where id_transaccion = p_id_transaccion;
    select id_vendedor into v_vend from publicacion where id_publicacion = t.id_publicacion;
    if not found or v_uid not in (t.id_comprador, v_vend) then
        raise exception 'Reserva no encontrada' using errcode = '42501';
    end if;
    if t.estado <> 'concretada' or t.retirada_en is null then
        raise exception 'Solo se califica cuando el retiro se concretó' using errcode = 'P0001';
    end if;
    if now() > _plazo_calificar(t.retirada_en) then
        raise exception 'El plazo para calificar esta reserva ya venció' using errcode = 'P0001';
    end if;
    if p_puntaje is null or p_puntaje not between 1 and 5 then
        raise exception 'Elige de 1 a 5 estrellas' using errcode = 'P0001';
    end if;
    if length(v_com) > 500 then
        raise exception 'El comentario puede tener hasta 500 caracteres' using errcode = 'P0001';
    end if;
    v_otro := case when v_uid = t.id_comprador then v_vend else t.id_comprador end;
    begin
        insert into calificacion (id_transaccion, id_evaluador, id_evaluado, puntaje, comentario)
        values (p_id_transaccion, v_uid, v_otro, p_puntaje, v_com)
        returning id_calificacion into v_id;
    exception when unique_violation then
        raise exception 'Ya calificaste esta reserva' using errcode = 'P0001';
    end;
    return v_id;
end $$;

-- Para las listas de reservas: estado de la calificación y la contraparte de cada reserva propia
create or replace function mis_calificaciones()
returns table (id_transaccion uuid, id_contraparte uuid, contraparte_es text, puede_calificar boolean,
               mi_puntaje smallint, plazo timestamptz, me_calificaron boolean)
language sql stable security definer set search_path = public as $$
    select t.id_transaccion,
           case when t.id_comprador = auth.uid() then p.id_vendedor else t.id_comprador end,
           case when t.id_comprador = auth.uid() then 'vendedor' else 'comprador' end,
           t.estado = 'concretada' and t.retirada_en is not null and now() <= _plazo_calificar(t.retirada_en)
             and mia.puntaje is null,
           mia.puntaje,
           case when t.retirada_en is not null then _plazo_calificar(t.retirada_en) end,
           exists (select 1 from calificacion o where o.id_transaccion = t.id_transaccion and o.id_evaluador <> auth.uid())
    from transaccion t
    join publicacion p on p.id_publicacion = t.id_publicacion
    left join calificacion mia on mia.id_transaccion = t.id_transaccion and mia.id_evaluador = auth.uid()
    where (t.id_comprador = auth.uid() or p.id_vendedor = auth.uid())
      and t.estado in ('reservada', 'concretada', 'no_concretada')
    order by t.reservada_en desc
    limit 200;
$$;

-- Comentarios publicados que recibió un vendedor (perfil público)
create or replace function calificaciones_de(p_id_usuario uuid)
returns table (puntaje smallint, comentario text, autor text, creada_en timestamptz)
language sql stable security definer set search_path = public as $$
    select c.puntaje, c.comentario::text, split_part(u.nombre, ' ', 1), c.creada_en
    from calificacion c
    join usuario u on u.id_usuario = c.id_evaluador
    where c.id_evaluado = p_id_usuario
      and (exists (select 1 from usuario v where v.id_usuario = p_id_usuario and v.rol = 'vendedor') or es_admin())
      and _calificacion_publica(c.id_transaccion, c.id_evaluador)
    order by c.creada_en desc
    limit 50;
$$;

-- Reputación de los compradores de las reservas que recibió el vendedor
create or replace function reputacion_compradores()
returns table (id_transaccion uuid, promedio numeric, cantidad integer)
language sql stable security definer set search_path = public as $$
    select t.id_transaccion, r.promedio, r.cantidad
    from transaccion t
    join publicacion p on p.id_publicacion = t.id_publicacion
    cross join lateral reputacion_usuario(t.id_comprador) r
    where p.id_vendedor = auth.uid()
      and t.estado in ('pendiente_pago', 'reservada', 'concretada', 'no_concretada');
$$;

-- La tabla ya no se lee directo: una calificación oculta no debe filtrarse
drop policy if exists calificacion_leer on calificacion;
create policy calificacion_leer on calificacion for select using (id_evaluador = auth.uid() or es_admin());
revoke all on calificacion from anon, authenticated;
grant select on calificacion to authenticated;

-- Vendedor público con su reputación (columnas nuevas al final)
create or replace view vendedor_publico as
    select u.id_usuario, u.nombre, u.vendedor_verificado,
           r.promedio as reputacion, r.cantidad as calificaciones
    from usuario u
    cross join lateral reputacion_usuario(u.id_usuario) r
    where u.rol = 'vendedor';
grant select on vendedor_publico to anon, authenticated;

-- v_lote: misma definición que en 10, más la reputación del vendedor al final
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
                  where f.id_publicacion = p.id_publicacion), '{}') as fotos,
        v.reputacion          as reputacion_vendedor,
        v.calificaciones      as calificaciones_vendedor
    from publicacion p
    left join vendedor_publico v on v.id_usuario = p.id_vendedor
    left join lateral _referencia_lote(p.id_publicacion) r on true;
grant select on v_lote to anon, authenticated;

-- =====================================================================
-- REPORTES (RF-14, RN-03)
-- =====================================================================
alter table reporte add column if not exists categoria varchar(30) not null default 'otro';
alter table reporte add column if not exists resolucion varchar(300);
alter table reporte add column if not exists accion varchar(30);
alter table reporte drop constraint if exists reporte_categoria_valida;
alter table reporte add constraint reporte_categoria_valida check (categoria in
    ('material_prohibido', 'fotos_no_corresponden', 'datos_falsos', 'posible_fraude', 'trato_inadecuado', 'otro'));
alter table reporte drop constraint if exists reporte_accion_valida;
alter table reporte add constraint reporte_accion_valida check (accion is null or accion in
    ('lote_a_revision', 'ninguna', 'lote_retirado', 'usuario_suspendido', 'descartado'));
alter table reporte drop constraint if exists reporte_un_objetivo;
alter table reporte add constraint reporte_un_objetivo check ((id_publicacion is null) <> (id_usuario_reportado is null));
create unique index if not exists reporte_pendiente_uq on reporte
    (id_denunciante, coalesce(id_publicacion, id_usuario_reportado)) where estado = 'pendiente';
create index if not exists reporte_objetivo_idx on reporte (coalesce(id_publicacion, id_usuario_reportado), estado);

-- Reportar una publicación (p_id_publicacion) o un usuario (p_id_usuario)
create or replace function reportar(p_id_publicacion uuid, p_id_usuario uuid, p_categoria text, p_motivo text)
returns text
language plpgsql security definer set search_path = public as $$
declare
    v_uid    uuid := auth.uid();
    p        publicacion;
    v_motivo text := btrim(coalesce(p_motivo, ''));
    v_rol    rol_usuario;
    v_n      integer;
begin
    if v_uid is null or not exists (select 1 from usuario where id_usuario = v_uid and estado = 'activo') then
        raise exception 'Debes iniciar sesión con una cuenta activa' using errcode = '42501';
    end if;
    if (p_id_publicacion is null) = (p_id_usuario is null) then
        raise exception 'Indica qué quieres reportar' using errcode = 'P0001';
    end if;
    if length(v_motivo) < 10 or length(v_motivo) > 200 then
        raise exception 'Describe el motivo en 10 a 200 caracteres' using errcode = 'P0001';
    end if;
    if (select count(*) from reporte where id_denunciante = v_uid and creado_en > now() - interval '24 hours') >= 10 then
        raise exception 'Llegaste al máximo de 10 reportes por día' using errcode = 'P0001';
    end if;

    if p_id_publicacion is not null then
        select * into p from publicacion where id_publicacion = p_id_publicacion;
        if not found or not (p.estado in ('publicada', 'reservada', 'vendida')
                             or exists (select 1 from transaccion t where t.id_publicacion = p.id_publicacion
                                                                    and t.id_comprador = v_uid)) then
            raise exception 'Publicación no encontrada' using errcode = 'P0001';
        end if;
        if p.id_vendedor = v_uid then
            raise exception 'No puedes reportar tu propia publicación' using errcode = 'P0001';
        end if;
    else
        select rol into v_rol from usuario where id_usuario = p_id_usuario;
        if not found or v_rol = 'admin' then
            raise exception 'Usuario no encontrado' using errcode = 'P0001';
        end if;
        if p_id_usuario = v_uid then
            raise exception 'No puedes reportarte a ti mismo' using errcode = 'P0001';
        end if;
        -- Un comprador solo se reporta si hubo una reserva con él
        if v_rol = 'comprador' and not exists (
            select 1 from transaccion t join publicacion pu on pu.id_publicacion = t.id_publicacion
             where (t.id_comprador = p_id_usuario and pu.id_vendedor = v_uid)
                or (t.id_comprador = v_uid and pu.id_vendedor = p_id_usuario)) then
            raise exception 'Solo puedes reportar a un comprador con el que tuviste una reserva' using errcode = 'P0001';
        end if;
    end if;

    begin
        insert into reporte (id_denunciante, id_publicacion, id_usuario_reportado, categoria, motivo)
        values (v_uid, p_id_publicacion, p_id_usuario, coalesce(p_categoria, 'otro'), v_motivo);
    exception
        when unique_violation then
            raise exception 'Ya tienes un reporte pendiente sobre esto' using errcode = 'P0001';
        when check_violation then
            raise exception 'Categoría de reporte no válida' using errcode = 'P0001';
    end;

    -- RN-03: tres personas distintas con reportes pendientes → el lote vuelve a revisión
    if p_id_publicacion is not null and p.estado = 'publicada' then
        select count(distinct id_denunciante) into v_n from reporte
         where id_publicacion = p_id_publicacion and estado = 'pendiente';
        if v_n >= 3 then
            update publicacion set estado = 'en_revision' where id_publicacion = p_id_publicacion and estado = 'publicada';
            update reporte set accion = 'lote_a_revision' where id_publicacion = p_id_publicacion and estado = 'pendiente';
            return 'lote_a_revision';
        end if;
    end if;
    return 'registrado';
end $$;

-- Listado para el administrador
create or replace function reportes_admin()
returns table (
    id_reporte uuid, estado estado_reporte, categoria text, motivo text, creado_en timestamptz,
    denunciante text, tipo text, id_publicacion uuid, titulo text, estado_publicacion estado_publicacion,
    id_reportado uuid, nombre_reportado text, rol_reportado rol_usuario, estado_reportado estado_usuario,
    pendientes_objetivo integer, accion text, resolucion text, revisado_en timestamptz
)
language sql stable security definer set search_path = public as $$
    select r.id_reporte, r.estado, r.categoria::text, r.motivo::text, r.creado_en,
           d.nombre::text,
           case when r.id_publicacion is not null then 'publicacion' else 'usuario' end,
           r.id_publicacion, p.titulo::text, p.estado,
           u.id_usuario, u.nombre::text, u.rol, u.estado,
           (select count(*)::integer from reporte x
             where coalesce(x.id_publicacion, x.id_usuario_reportado) = coalesce(r.id_publicacion, r.id_usuario_reportado)
               and x.estado = 'pendiente'),
           r.accion::text, r.resolucion::text, r.revisado_en
    from reporte r
    join usuario d on d.id_usuario = r.id_denunciante
    left join publicacion p on p.id_publicacion = r.id_publicacion
    join usuario u on u.id_usuario = coalesce(r.id_usuario_reportado, p.id_vendedor)
    where es_admin()
    order by (r.estado = 'pendiente') desc, 15 desc, r.creado_en
    limit 300;
$$;

-- Suspender una cuenta: no puede publicar, reservar, calificar ni reportar; sus lotes vuelven a revisión
create or replace function _suspender_usuario(p_id_usuario uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
    if exists (select 1 from usuario where id_usuario = p_id_usuario and rol = 'admin') then
        raise exception 'No se puede suspender a un administrador' using errcode = 'P0001';
    end if;
    update usuario set estado = 'suspendido' where id_usuario = p_id_usuario and estado = 'activo';
    update publicacion set estado = 'en_revision'
     where id_vendedor = p_id_usuario and estado in ('publicada', 'pausada');
end $$;

-- Resolver un reporte (y todos los pendientes del mismo objetivo)
--   p_decision: 'descartar' | 'aprobar'
--   p_accion (al aprobar): 'ninguna' | 'lote_retirado' | 'usuario_suspendido'
create or replace function resolver_reporte(p_id_reporte uuid, p_decision text, p_accion text, p_resolucion text)
returns text
language plpgsql security definer set search_path = public as $$
declare
    r        reporte;
    v_obj    uuid;
    v_lote   publicacion;
    v_usr    uuid;
    v_texto  text := nullif(btrim(coalesce(p_resolucion, '')), '');
    v_accion text;
    v_oculto boolean;
begin
    if not es_admin() then
        raise exception 'Solo el administrador resuelve reportes' using errcode = '42501';
    end if;
    select * into r from reporte where id_reporte = p_id_reporte for update;
    if not found or r.estado <> 'pendiente' then
        raise exception 'El reporte no existe o ya fue resuelto' using errcode = 'P0001';
    end if;
    if v_texto is null or length(v_texto) < 5 then
        raise exception 'Escribe brevemente la resolución' using errcode = 'P0001';
    end if;
    v_obj := coalesce(r.id_publicacion, r.id_usuario_reportado);
    if r.id_publicacion is not null then
        select * into v_lote from publicacion where id_publicacion = r.id_publicacion for update;
        v_usr := v_lote.id_vendedor;
    else
        v_usr := r.id_usuario_reportado;
    end if;
    v_oculto := exists (select 1 from reporte where coalesce(id_publicacion, id_usuario_reportado) = v_obj
                         and estado = 'pendiente' and accion = 'lote_a_revision');

    if p_decision = 'descartar' then
        v_accion := 'descartado';
        -- Si el lote salió del mapa solo por los reportes, vuelve a publicarse con su vigencia completa
        if v_oculto and v_lote.estado = 'en_revision' then
            update publicacion set estado = 'publicada', caduca_en = greatest(caduca_en, now() + interval '72 hours')
             where id_publicacion = v_lote.id_publicacion;
        end if;
    elsif p_decision = 'aprobar' then
        v_accion := coalesce(p_accion, 'ninguna');
        if v_accion = 'lote_retirado' then
            if r.id_publicacion is null then
                raise exception 'Este reporte no es sobre un lote' using errcode = 'P0001';
            end if;
            if exists (select 1 from transaccion where id_publicacion = v_lote.id_publicacion
                        and estado in ('pendiente_pago', 'reservada')) then
                raise exception 'El lote tiene una reserva vigente: resuélvela antes de retirarlo' using errcode = 'P0001';
            end if;
            if v_lote.estado not in ('vendida', 'eliminada') then
                update publicacion set estado = 'rechazada', motivo_rechazo = left('Retirado por reporte: ' || v_texto, 200)
                 where id_publicacion = v_lote.id_publicacion;
            end if;
        elsif v_accion = 'usuario_suspendido' then
            perform _suspender_usuario(v_usr);
        elsif v_accion = 'ninguna' then
            if v_oculto and v_lote.estado = 'en_revision' then
                update publicacion set estado = 'publicada', caduca_en = greatest(caduca_en, now() + interval '72 hours')
                 where id_publicacion = v_lote.id_publicacion;
            end if;
        else
            raise exception 'Medida no válida' using errcode = 'P0001';
        end if;
    else
        raise exception 'Decisión no válida' using errcode = 'P0001';
    end if;

    update reporte
       set estado = case when p_decision = 'descartar' then 'descartado' else 'aprobado' end::estado_reporte,
           accion = v_accion, resolucion = left(v_texto, 300), revisado_por = auth.uid(), revisado_en = now()
     where coalesce(id_publicacion, id_usuario_reportado) = v_obj and estado = 'pendiente';
    return v_accion;
end $$;

-- Reactivar una cuenta suspendida (sus lotes quedan en revisión para aprobarlos uno a uno)
create or replace function reactivar_usuario(p_id_usuario uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
    if not es_admin() then
        raise exception 'Solo el administrador reactiva cuentas' using errcode = '42501';
    end if;
    update usuario set estado = 'activo' where id_usuario = p_id_usuario and estado = 'suspendido';
    return found;
end $$;

-- ---------------------------------------------------------------------
-- Permisos
-- ---------------------------------------------------------------------
do $$
declare f text;
begin
    foreach f in array array['_calificacion_publica(uuid, uuid)', '_suspender_usuario(uuid)']
    loop
        execute format('revoke execute on function %s from public, anon, authenticated', f);
    end loop;
    foreach f in array array['reputacion_usuario(uuid)', 'calificaciones_de(uuid)', '_plazo_calificar(timestamptz)']
    loop
        execute format('grant execute on function %s to anon, authenticated', f);
    end loop;
    foreach f in array array[
        'calificar(uuid, smallint, text)', 'mis_calificaciones()', 'reputacion_compradores()',
        'reportar(uuid, uuid, text, text)', 'reportes_admin()', 'resolver_reporte(uuid, text, text, text)',
        'reactivar_usuario(uuid)']
    loop
        execute format('revoke execute on function %s from public, anon', f);
        execute format('grant execute on function %s to authenticated', f);
    end loop;
end $$;
