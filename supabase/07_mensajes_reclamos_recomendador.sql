-- =====================================================================
-- Retelada: mensajes, reclamos y recomendador (núcleo 3)
-- Ejecutar DESPUÉS de 01 a 06, en el SQL Editor de Supabase.
--
--  * Mensajes (RF-18, RF-22): solo entre las partes de una reserva pagada.
--    El administrador puede leerlos como evidencia de un reclamo (RF-24).
--  * Reclamos (RF-23, RF-26): el comprador reclama dentro del plazo; el
--    administrador acoge (restituye el cargo como crédito o devolución en
--    Webpay) o rechaza. Un reclamo por reserva.
--  * Recomendador (RF-28, RN-11): ordena los lotes por afinidad con el perfil
--    del comprador (similitud coseno ponderada). Ordena, no filtra.
-- =====================================================================
set search_path = public, extensions;

-- ---------------------------------------------------------------------
-- Rol del usuario actual dentro de una reserva: 'comprador', 'vendedor' o null
-- ---------------------------------------------------------------------
create or replace function _rol_en_transaccion(p_id_transaccion uuid) returns text
language sql stable security definer set search_path = public as $$
    select case when t.id_comprador = auth.uid() then 'comprador'
                when p.id_vendedor  = auth.uid() then 'vendedor' end
    from transaccion t join publicacion p on p.id_publicacion = t.id_publicacion
    where t.id_transaccion = p_id_transaccion;
$$;
revoke execute on function _rol_en_transaccion(uuid) from public, anon;
grant execute on function _rol_en_transaccion(uuid) to authenticated;

-- ¿Se puede seguir escribiendo en la conversación de esta reserva?
-- Sí mientras está pagada y vigente, y después hasta que venza el plazo de reclamo.
create or replace function _conversacion_abierta(t transaccion) returns boolean
language sql stable as $$
    select t.estado = 'reservada'
        or (t.estado in ('concretada', 'no_concretada') and now() <= coalesce(t.fecha_limite_reclamo, now()));
$$;

-- =====================================================================
-- MENSAJES
-- =====================================================================
revoke select on mensaje from authenticated, anon;   -- se leen solo mediante mensajes_de()

create or replace function enviar_mensaje(p_id_transaccion uuid, p_contenido text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
    t    transaccion;
    v_id uuid;
begin
    if _rol_en_transaccion(p_id_transaccion) is null then
        raise exception 'Reserva no encontrada' using errcode = '42501';
    end if;
    select * into t from transaccion where id_transaccion = p_id_transaccion;
    if not _conversacion_abierta(t) then
        raise exception 'La conversación de esta reserva está cerrada' using errcode = 'P0001';
    end if;
    if length(trim(coalesce(p_contenido, ''))) = 0 then
        raise exception 'Escribe un mensaje' using errcode = 'P0001';
    end if;
    if (select count(*) from mensaje where id_transaccion = p_id_transaccion) >= 300 then
        raise exception 'Esta conversación alcanzó el máximo de mensajes' using errcode = 'P0001';
    end if;
    insert into mensaje (id_transaccion, id_emisor, contenido)
    values (p_id_transaccion, auth.uid(), left(trim(p_contenido), 2000))
    returning id_mensaje into v_id;
    return v_id;
end $$;
revoke execute on function enviar_mensaje(uuid, text) from public, anon;
grant execute on function enviar_mensaje(uuid, text) to authenticated;

-- Devuelve la conversación y marca como leídos los mensajes de la otra parte
create or replace function mensajes_de(p_id_transaccion uuid)
returns table (id_mensaje uuid, mio boolean, emisor text, contenido text, enviado_en timestamptz, leido boolean)
language plpgsql security definer set search_path = public as $$
declare
    v_rol text := _rol_en_transaccion(p_id_transaccion);
begin
    if v_rol is null and not es_admin() then
        raise exception 'Reserva no encontrada' using errcode = '42501';
    end if;
    if v_rol is not null then
        update mensaje m set leido_en = now()
         where m.id_transaccion = p_id_transaccion and m.id_emisor <> auth.uid() and m.leido_en is null;
    end if;
    return query
        select m.id_mensaje, m.id_emisor = auth.uid(), u.nombre::text, m.contenido, m.enviado_en, m.leido_en is not null
        from mensaje m join usuario u on u.id_usuario = m.id_emisor
        where m.id_transaccion = p_id_transaccion
        order by m.enviado_en;
end $$;
revoke execute on function mensajes_de(uuid) from public, anon;
grant execute on function mensajes_de(uuid) to authenticated;

-- =====================================================================
-- RECLAMOS
-- =====================================================================
create unique index if not exists reclamo_uno_por_transaccion on reclamo (id_transaccion);

create or replace function ingresar_reclamo(p_id_transaccion uuid, p_motivo motivo_reclamo, p_descripcion text)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
    t    transaccion;
    v_id uuid;
begin
    select * into t from transaccion where id_transaccion = p_id_transaccion and id_comprador = auth.uid();
    if not found then
        raise exception 'Reserva no encontrada' using errcode = '42501';
    end if;
    -- Solo reclama quien retiró el lote o quien no pudo retirarlo; no quien canceló (RF-23)
    if t.estado not in ('concretada', 'no_concretada') then
        raise exception 'Esta reserva no admite reclamo' using errcode = 'P0001';
    end if;
    if now() > coalesce(t.fecha_limite_reclamo, now()) then
        raise exception 'El plazo para reclamar ya venció' using errcode = 'P0001';
    end if;
    if length(trim(coalesce(p_descripcion, ''))) < 10 then
        raise exception 'Describe el problema con al menos 10 caracteres' using errcode = 'P0001';
    end if;
    begin
        insert into reclamo (id_transaccion, id_reclamante, motivo, descripcion)
        values (p_id_transaccion, auth.uid(), p_motivo, left(trim(p_descripcion), 2000))
        returning id_reclamo into v_id;
    exception when unique_violation then
        raise exception 'Ya existe un reclamo para esta reserva' using errcode = 'P0001';
    end;
    return v_id;
end $$;
revoke execute on function ingresar_reclamo(uuid, motivo_reclamo, text) from public, anon;
grant execute on function ingresar_reclamo(uuid, motivo_reclamo, text) to authenticated;

-- Listado para el administrador
drop function if exists reclamos_admin();
create function reclamos_admin()
returns table (
    id_reclamo uuid, estado estado_reclamo, motivo motivo_reclamo, descripcion text, ingresado_en timestamptz,
    respondido_en timestamptz, resolucion text, modalidad modalidad_restitucion,
    id_transaccion uuid, estado_transaccion estado_transaccion, nota_transaccion text,
    monto_lote integer, cargo integer, pagado_webpay integer, retirada_en timestamptz,
    titulo text, comprador text, vendedor text,
    devolucion text   -- 'pendiente' | 'hecha' | null: estado de la devolución en Webpay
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
                    and pg.estado in ('aprobado', 'anulado') limit 1) end
    from reclamo r
    join transaccion t on t.id_transaccion = r.id_transaccion
    join publicacion p on p.id_publicacion = t.id_publicacion
    join usuario c on c.id_usuario = t.id_comprador
    join usuario v on v.id_usuario = p.id_vendedor
    where es_admin()
    order by (r.estado in ('ingresado', 'en_revision')) desc, r.ingresado_en;
$$;
revoke execute on function reclamos_admin() from public, anon;
grant execute on function reclamos_admin() to authenticated;

-- Resolver un reclamo (administrador).
--   Acogido con 'credito'    → el cargo completo vuelve como crédito (RN-12).
--   Acogido con 'devolucion' → lo pagado en Webpay se devuelve a la tarjeta (lo ejecuta la función
--                              webpay/conciliar) y la parte pagada con crédito vuelve como crédito.
-- Devuelve: rechazado | credito | devolucion
create or replace function resolver_reclamo(
    p_id_reclamo uuid, p_acoger boolean, p_modalidad modalidad_restitucion, p_resolucion text
) returns text
language plpgsql security definer set search_path = public as $$
declare
    r         reclamo;
    t         transaccion;
    v_pago    uuid;
    v_modo    modalidad_restitucion := p_modalidad;
    v_credito integer;
begin
    if not es_admin() then
        raise exception 'Solo el administrador resuelve reclamos' using errcode = '42501';
    end if;
    if length(trim(coalesce(p_resolucion, ''))) < 10 then
        raise exception 'Escribe la resolución (se le muestra al comprador)' using errcode = 'P0001';
    end if;
    select * into r from reclamo where id_reclamo = p_id_reclamo for update;
    if not found or r.estado not in ('ingresado', 'en_revision') then
        raise exception 'El reclamo no existe o ya fue resuelto' using errcode = 'P0001';
    end if;

    if not p_acoger then
        update reclamo set estado = 'rechazado', resolucion = trim(p_resolucion), resuelto_por = auth.uid(),
                           respondido_en = now()
         where id_reclamo = p_id_reclamo;
        return 'rechazado';
    end if;

    select * into t from transaccion where id_transaccion = r.id_transaccion for update;
    select pg.id_pago into v_pago from pago pg
     where pg.id_transaccion = t.id_transaccion and pg.tipo = 'cobro_comision' and pg.estado = 'aprobado' limit 1;
    if v_modo is null or v_pago is null then
        v_modo := 'credito';   -- sin cobro en Webpay no hay nada que devolver a la tarjeta
    end if;

    if v_modo = 'devolucion' then
        update pago set requiere_devolucion = true where id_pago = v_pago;
        v_credito := t.credito_aplicado;
    else
        v_credito := t.comision;
    end if;
    if v_credito > 0 then
        insert into movimiento_credito (id_usuario, id_transaccion, tipo, monto, origen)
        values (t.id_comprador, t.id_transaccion, 'abono', v_credito, 'reclamo_acogido');
    end if;

    update reclamo set estado = 'acogido', modalidad_restitucion = v_modo, resolucion = trim(p_resolucion),
                       resuelto_por = auth.uid(), respondido_en = now()
     where id_reclamo = p_id_reclamo;
    return v_modo::text;
end $$;
revoke execute on function resolver_reclamo(uuid, boolean, modalidad_restitucion, text) from public, anon;
grant execute on function resolver_reclamo(uuid, boolean, modalidad_restitucion, text) to authenticated;

-- Si Webpay no permite devolver a esa tarjeta (la devolución sigue "pendiente"), el administrador
-- puede restituir ese monto como crédito. No se restituye dos veces: solo actúa si el cobro sigue aprobado.
create or replace function reclamo_devolucion_a_credito(p_id_reclamo uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare
    r  reclamo;
    t  transaccion;
    pg pago;
begin
    if not es_admin() then
        raise exception 'Solo el administrador resuelve reclamos' using errcode = '42501';
    end if;
    select * into r from reclamo where id_reclamo = p_id_reclamo for update;
    if not found or r.estado <> 'acogido' or r.modalidad_restitucion <> 'devolucion' then
        raise exception 'El reclamo no tiene una devolución pendiente' using errcode = 'P0001';
    end if;
    select * into t from transaccion where id_transaccion = r.id_transaccion;
    select * into pg from pago x
     where x.id_transaccion = t.id_transaccion and x.tipo = 'cobro_comision'
       and x.estado = 'aprobado' and x.requiere_devolucion
     for update;
    if not found then
        raise exception 'La devolución ya se hizo en Webpay' using errcode = 'P0001';
    end if;
    update pago set requiere_devolucion = false where id_pago = pg.id_pago;
    insert into movimiento_credito (id_usuario, id_transaccion, tipo, monto, origen)
    values (t.id_comprador, t.id_transaccion, 'abono', pg.monto, 'reclamo_acogido');
    update reclamo set modalidad_restitucion = 'credito',
                       resolucion = resolucion || ' (Restituido como crédito: la tarjeta no admitió la devolución.)'
     where id_reclamo = p_id_reclamo;
    return true;
end $$;
revoke execute on function reclamo_devolucion_a_credito(uuid) from public, anon;
grant execute on function reclamo_devolucion_a_credito(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- Listados de reservas: se agregan mensajes sin leer, conversación y reclamo
-- (cambia el tipo de retorno, por eso se eliminan y se crean de nuevo)
-- ---------------------------------------------------------------------
drop function if exists mis_reservas();
create function mis_reservas()
returns table (
    id_transaccion uuid, estado estado_transaccion, monto_lote integer, cargo integer, credito_aplicado integer,
    a_pagar integer, reservada_en timestamptz, pago_expira_en timestamptz, pagada_en timestamptz,
    retirada_en timestamptz, fecha_limite_reclamo timestamptz, motivo text,
    codigo_retiro text, direccion_retiro text, lat double precision, lng double precision,
    id_publicacion uuid, titulo text, formato formato_lote, peso_kg numeric, foto text, horario_retiro text,
    nombre_vendedor text, telefono_vendedor text,
    mensajes_sin_leer integer, puede_escribir boolean, tiene_mensajes boolean,
    puede_reclamar boolean, reclamo_estado estado_reclamo, reclamo_resolucion text, reclamo_modalidad modalidad_restitucion
)
language sql stable security definer set search_path = public, extensions as $$
    select t.id_transaccion, t.estado, t.monto_lote, t.comision, t.credito_aplicado,
           t.comision - t.credito_aplicado, t.reservada_en, t.pago_expira_en, t.pagada_en,
           t.retirada_en, t.fecha_limite_reclamo, t.motivo_cancelacion::text,
           case when t.estado = 'reservada' then t.codigo_retiro::text end,
           case when t.estado = 'reservada' then r.direccion_retiro::text end,
           case when t.estado = 'reservada' then st_y(r.ubicacion_retiro::geometry) end,
           case when t.estado = 'reservada' then st_x(r.ubicacion_retiro::geometry) end,
           p.id_publicacion, p.titulo::text, p.formato, p.peso_kg,
           (select f.ruta::text from foto_publicacion f where f.id_publicacion = p.id_publicacion order by f.orden limit 1),
           p.horario_retiro::text, v.nombre::text,
           case when t.estado = 'reservada' then v.telefono::text end,
           (select count(*)::integer from mensaje m where m.id_transaccion = t.id_transaccion
              and m.id_emisor <> t.id_comprador and m.leido_en is null),
           _conversacion_abierta(t),
           exists (select 1 from mensaje m where m.id_transaccion = t.id_transaccion),
           t.estado in ('concretada', 'no_concretada') and now() <= coalesce(t.fecha_limite_reclamo, now()) and rc.id_reclamo is null,
           rc.estado, rc.resolucion, rc.modalidad_restitucion
    from transaccion t
    join publicacion p on p.id_publicacion = t.id_publicacion
    join usuario v on v.id_usuario = p.id_vendedor
    left join publicacion_retiro r on r.id_publicacion = p.id_publicacion
    left join reclamo rc on rc.id_transaccion = t.id_transaccion
    where t.id_comprador = auth.uid()
    order by t.reservada_en desc
    limit 100;
$$;
revoke execute on function mis_reservas() from public, anon;
grant execute on function mis_reservas() to authenticated;

drop function if exists reservas_recibidas();
create function reservas_recibidas()
returns table (
    id_transaccion uuid, estado estado_transaccion, monto_lote integer, reservada_en timestamptz,
    pagada_en timestamptz, retirada_en timestamptz, motivo text, bloqueada boolean,
    id_publicacion uuid, titulo text, foto text, nombre_comprador text, telefono_comprador text,
    mensajes_sin_leer integer, puede_escribir boolean, tiene_mensajes boolean, reclamo_estado estado_reclamo
)
language sql stable security definer set search_path = public as $$
    select t.id_transaccion, t.estado, t.monto_lote, t.reservada_en, t.pagada_en, t.retirada_en,
           t.motivo_cancelacion::text, t.intentos_codigo >= 5,
           p.id_publicacion, p.titulo::text,
           (select f.ruta::text from foto_publicacion f where f.id_publicacion = p.id_publicacion order by f.orden limit 1),
           c.nombre::text,
           case when t.estado = 'reservada' then c.telefono::text end,
           (select count(*)::integer from mensaje m where m.id_transaccion = t.id_transaccion
              and m.id_emisor <> p.id_vendedor and m.leido_en is null),
           _conversacion_abierta(t),
           exists (select 1 from mensaje m where m.id_transaccion = t.id_transaccion),
           (select rc.estado from reclamo rc where rc.id_transaccion = t.id_transaccion)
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
-- RECOMENDADOR BASADO EN CONTENIDO (núcleo 3)
--
-- Cada lote y cada comprador se representan como un vector sobre los mismos
-- atributos: tipo de textil, tallas, calidad, formato y temporada.
--   * Vector del lote: 1 en cada atributo que tiene.
--   * Perfil del comprador: lo que declaró al registrarse (arranque en frío)
--     más 0,5 por cada lote que reservó o retiró (se refina con cada compra).
--   * Afinidad: similitud coseno ponderada (el tipo de textil pesa 3, las
--     tallas 2 y el resto 1), ajustada si el precio supera su máximo declarado.
-- =====================================================================
alter table usuario add column if not exists vector_perfil jsonb not null default '{}'::jsonb;

create or replace function vector_lote(
    p_formato formato_lote, p_tipo tipo_textil, p_calidad calidad_lote, p_tallas text[], p_temporada temporada_lote
) returns jsonb
language sql immutable as $$
    select jsonb_build_object('tipo:' || p_tipo, 1, 'formato:' || p_formato, 1, 'calidad:' || p_calidad, 1)
        || case when p_temporada is null then '{}'::jsonb else jsonb_build_object('temporada:' || p_temporada, 1) end
        || coalesce((select jsonb_object_agg('talla:' || t, 1) from unnest(p_tallas) t), '{}'::jsonb);
$$;

-- Peso de cada grupo de atributos en la similitud
create or replace function peso_atributo(p_clave text) returns double precision
language sql immutable as $$
    select case split_part(p_clave, ':', 1) when 'tipo' then 3.0 when 'talla' then 2.0 else 1.0 end;
$$;

-- Similitud coseno ponderada entre dos vectores dispersos (jsonb clave → valor). null si alguno está vacío.
create or replace function similitud_coseno(a jsonb, b jsonb) returns double precision
language sql immutable as $$
    with va as (select key, value::text::float8 v from jsonb_each(a)),
         vb as (select key, value::text::float8 v from jsonb_each(b)),
         n  as (select (select sum(peso_atributo(key) * v * v) from va) na,
                       (select sum(peso_atributo(key) * v * v) from vb) nb,
                       (select coalesce(sum(peso_atributo(va.key) * va.v * vb.v), 0) from va join vb using (key)) punto)
    select case when na > 0 and nb > 0 then punto / (sqrt(na) * sqrt(nb)) end from n;
$$;

create or replace function calcular_vector_perfil(p_uid uuid, p_preferencias jsonb) returns jsonb
language sql stable security definer set search_path = public as $$
    with declarado as (
        select 'tipo:' || x as clave, 1.0 as valor
          from jsonb_array_elements_text(case when jsonb_typeof(p_preferencias->'tipos_textil') = 'array'
                                              then p_preferencias->'tipos_textil' else '[]'::jsonb end) x
        union all
        select 'talla:' || x, 1.0
          from jsonb_array_elements_text(case when jsonb_typeof(p_preferencias->'tallas') = 'array'
                                              then p_preferencias->'tallas' else '[]'::jsonb end) x
    ), comprado as (
        select e.key as clave, 0.5 * e.value::text::float8 as valor
          from transaccion t
          join publicacion p on p.id_publicacion = t.id_publicacion
          cross join lateral jsonb_each(vector_lote(p.formato, p.tipo_textil, p.calidad, p.tallas, p.temporada)) e
         where t.id_comprador = p_uid and t.estado in ('reservada', 'concretada')
    ), suma as (
        select clave, round(sum(valor)::numeric, 3) as valor
          from (select * from declarado union all select * from comprado) s group by clave
    )
    select coalesce(jsonb_object_agg(clave, valor), '{}'::jsonb) from suma;
$$;
revoke execute on function calcular_vector_perfil(uuid, jsonb) from public, anon, authenticated;

-- El perfil se recalcula solo: al cambiar las preferencias y con cada reserva o retiro
create or replace function actualizar_vector_perfil() returns trigger
language plpgsql security definer set search_path = public as $$
begin
    new.vector_perfil := case when new.rol = 'comprador'
                              then calcular_vector_perfil(new.id_usuario, new.preferencias) else '{}'::jsonb end;
    return new;
end $$;
drop trigger if exists usuario_vector_perfil on usuario;
create trigger usuario_vector_perfil before insert or update on usuario
    for each row execute function actualizar_vector_perfil();

create or replace function refrescar_perfil_comprador() returns trigger
language plpgsql security definer set search_path = public as $$
begin
    update usuario set actualizado_en = now() where id_usuario = new.id_comprador;
    return new;
end $$;
drop trigger if exists transaccion_refresca_perfil on transaccion;
create trigger transaccion_refresca_perfil after insert or update of estado on transaccion
    for each row execute function refrescar_perfil_comprador();

update usuario set actualizado_en = now() where rol = 'comprador';   -- calcula el perfil de las cuentas existentes

-- Búsqueda con afinidad. Devuelve TODOS los lotes del radio (RN-11: ordena, no filtra).
-- afinidad es null si no hay sesión de comprador o el perfil está vacío: en ese caso el orden es por distancia.
create or replace function buscar_lotes_recomendados(p_lat double precision, p_lng double precision, p_radio_m integer default null)
returns table (
    id_publicacion uuid, titulo varchar, formato formato_lote, tipo_textil tipo_textil,
    calidad calidad_lote, peso_kg numeric, precio_kg integer, precio_total integer,
    verificado boolean, lat double precision, lng double precision, foto_portada varchar,
    distancia_m double precision, tallas text[], temporada temporada_lote, afinidad double precision
)
language sql stable security definer set search_path = public, extensions as $$
    with yo as (
        select u.vector_perfil, nullif(u.preferencias->>'precio_kg_max', '')::numeric as precio_max
          from usuario u where u.id_usuario = auth.uid() and u.rol = 'comprador'
    )
    select b.id_publicacion, b.titulo, b.formato, b.tipo_textil, b.calidad, b.peso_kg, b.precio_kg, b.precio_total,
           b.verificado, b.lat, b.lng, b.foto_portada, b.distancia_m, p.tallas, p.temporada,
           (select round((similitud_coseno(yo.vector_perfil, vector_lote(p.formato, p.tipo_textil, p.calidad, p.tallas, p.temporada))
                          * case when yo.precio_max is null or b.precio_kg <= yo.precio_max then 1.0
                                 else yo.precio_max / b.precio_kg end)::numeric, 3)::float8
              from yo)
    from buscar_lotes(p_lat, p_lng, p_radio_m) b
    join publicacion p on p.id_publicacion = b.id_publicacion
    order by 16 desc nulls last, b.distancia_m;
$$;
grant execute on function buscar_lotes_recomendados(double precision, double precision, integer) to anon, authenticated;
grant execute on function vector_lote(formato_lote, tipo_textil, calidad_lote, text[], temporada_lote) to anon, authenticated;
grant execute on function similitud_coseno(jsonb, jsonb) to anon, authenticated;
grant execute on function peso_atributo(text) to anon, authenticated;
