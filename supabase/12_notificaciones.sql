-- =====================================================================
-- Retelada: notificaciones push de eventos de cuenta (RF-11)
-- Ejecutar DESPUÉS de 01 a 11, en el SQL Editor de Supabase.
--
-- DÓNDE VIVE LA SUSCRIPCIÓN
--  * Dentro de usuario.preferencias, que ya existe y es jsonb. El modelo de
--    datos del informe (16 entidades, 149 campos) no cambia: no se agregan
--    entidades ni columnas.
--  * Cada navegador produce una suscripción distinta, así que se guarda una
--    lista bajo la clave 'push'. Cada equipo se identifica por su endpoint,
--    que es único y lo asigna el servicio push del navegador.
--  * Tope de 5 equipos por persona: se conserva el más reciente y se descarta
--    el más antiguo, para que el jsonb no crezca sin límite.
--
-- CÓMO SALE EL AVISO
--  * La lógica vive en la base, como el resto del sistema. Un disparador sobre
--    transaccion detecta el cambio de estado y pide el envío con pg_net, que
--    hace la llamada HTTP sin bloquear la transacción que la originó.
--  * El envío real lo hace la Edge Function 'notificar': es la única que
--    conoce la clave privada VAPID, igual que las funciones de pago son las
--    únicas que conocen la credencial de Mercado Pago.
--  * La URL y la credencial se leen de Vault, no van escritas en el cuerpo de
--    ninguna función.
--
-- ANTES DE EJECUTAR: guarda los dos secretos (ver docs/NOTIFICACIONES.md)
--   select vault.create_secret('https://TU-PROYECTO.supabase.co/functions/v1/notificar', 'push_url');
--   select vault.create_secret('TU-CLAVE-SECRETA-LARGA', 'push_secreto');
-- =====================================================================
set search_path = public, extensions;

create extension if not exists pg_net with schema extensions;

-- ---------------------------------------------------------------------
-- Alta de la suscripción de un navegador
-- ---------------------------------------------------------------------
create or replace function registrar_push(p_suscripcion jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
    v_endpoint text := p_suscripcion ->> 'endpoint';
    v_lista    jsonb;
begin
    if auth.uid() is null then
        raise exception 'Debes iniciar sesión' using errcode = '42501';
    end if;
    -- Una suscripción sin endpoint o sin claves no sirve para enviar nada
    if v_endpoint is null or p_suscripcion #>> '{keys,p256dh}' is null or p_suscripcion #>> '{keys,auth}' is null then
        raise exception 'Suscripción incompleta' using errcode = '22023';
    end if;

    select coalesce(jsonb_agg(s), '[]'::jsonb) into v_lista
      from usuario u, lateral jsonb_array_elements(coalesce(u.preferencias -> 'push', '[]'::jsonb)) s
     where u.id_usuario = auth.uid()
       and s ->> 'endpoint' is distinct from v_endpoint;   -- reemplaza la de este mismo equipo

    v_lista := coalesce(v_lista, '[]'::jsonb) || jsonb_build_object(
        'endpoint', v_endpoint,
        'keys',     p_suscripcion -> 'keys',
        'alta',     to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SSZ')
    );

    -- Tope de 5 equipos: se descartan los más antiguos
    if jsonb_array_length(v_lista) > 5 then
        v_lista := (select jsonb_agg(s) from (
            select s from jsonb_array_elements(v_lista) with ordinality t(s, n)
             order by n desc limit 5
        ) q);
    end if;

    update usuario
       set preferencias = jsonb_set(preferencias, '{push}', v_lista, true),
           actualizado_en = now()
     where id_usuario = auth.uid();
end $$;
revoke execute on function registrar_push(jsonb) from public, anon;
grant execute on function registrar_push(jsonb) to authenticated;

-- ---------------------------------------------------------------------
-- Baja de la suscripción de un navegador
-- ---------------------------------------------------------------------
create or replace function olvidar_push(p_endpoint text) returns void
language plpgsql security definer set search_path = public as $$
declare
    v_lista jsonb;
begin
    if auth.uid() is null then
        raise exception 'Debes iniciar sesión' using errcode = '42501';
    end if;

    select coalesce(jsonb_agg(s), '[]'::jsonb) into v_lista
      from usuario u, lateral jsonb_array_elements(coalesce(u.preferencias -> 'push', '[]'::jsonb)) s
     where u.id_usuario = auth.uid()
       and s ->> 'endpoint' is distinct from p_endpoint;

    update usuario
       set preferencias = jsonb_set(preferencias, '{push}', coalesce(v_lista, '[]'::jsonb), true),
           actualizado_en = now()
     where id_usuario = auth.uid();
end $$;
revoke execute on function olvidar_push(text) from public, anon;
grant execute on function olvidar_push(text) to authenticated;

-- ---------------------------------------------------------------------
-- ¿Tiene esta persona algún equipo suscrito? (lo consulta la interfaz)
-- ---------------------------------------------------------------------
create or replace function push_equipos() returns integer
language sql stable security definer set search_path = public as $$
    select coalesce(jsonb_array_length(preferencias -> 'push'), 0)
      from usuario where id_usuario = auth.uid()
$$;
revoke execute on function push_equipos() from public, anon;
grant execute on function push_equipos() to authenticated;

-- ---------------------------------------------------------------------
-- Baja desde el servidor: el servicio push responde 404 o 410 cuando la
-- suscripción caducó. La Edge Function informa de vuelta y se limpia.
-- ---------------------------------------------------------------------
create or replace function _push_caducada(p_usuario uuid, p_endpoint text) returns void
language plpgsql security definer set search_path = public as $$
begin
    update usuario
       set preferencias = jsonb_set(
               preferencias, '{push}',
               coalesce((select jsonb_agg(s)
                           from jsonb_array_elements(coalesce(preferencias -> 'push', '[]'::jsonb)) s
                          where s ->> 'endpoint' is distinct from p_endpoint), '[]'::jsonb),
               true)
     where id_usuario = p_usuario;
end $$;
revoke execute on function _push_caducada(uuid, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Envío: deja la llamada HTTP en la cola de pg_net y sigue.
-- Si falta la configuración no se cae la operación de negocio; solo no sale
-- el aviso. Una reserva pagada nunca debe fallar porque el push no salió.
-- ---------------------------------------------------------------------
create or replace function _push_enviar(
    p_usuario uuid, p_titulo text, p_cuerpo text, p_url text, p_tag text
) returns void
language plpgsql security definer set search_path = public, vault as $$
declare
    v_url      text;
    v_secreto  text;
begin
    select decrypted_secret into v_url     from vault.decrypted_secrets where name = 'push_url'     limit 1;
    select decrypted_secret into v_secreto from vault.decrypted_secrets where name = 'push_secreto' limit 1;
    if v_url is null or v_secreto is null then
        raise warning 'Notificaciones push sin configurar: faltan los secretos push_url o push_secreto';
        return;
    end if;

    -- No se envía nada a quien no tiene ningún equipo suscrito
    if coalesce((select jsonb_array_length(preferencias -> 'push') from usuario where id_usuario = p_usuario), 0) = 0 then
        return;
    end if;

    perform net.http_post(
        url     := v_url,
        headers := jsonb_build_object('Content-Type', 'application/json', 'X-Retelada-Firma', v_secreto),
        body    := jsonb_build_object(
                       'usuario', p_usuario,
                       'titulo',  p_titulo,
                       'cuerpo',  p_cuerpo,
                       'url',     p_url,
                       'tag',     p_tag),
        timeout_milliseconds := 8000
    );
exception when others then
    -- El aviso es accesorio: ningún fallo de red o de configuración puede
    -- deshacer la reserva o el retiro que lo originó.
    raise warning 'No se pudo encolar la notificación push: %', sqlerrm;
end $$;
revoke execute on function _push_enviar(uuid, text, text, text, text) from public, anon, authenticated;

-- =====================================================================
-- EVENTOS DEL RF-11
-- Un disparador sobre transaccion, para que el aviso salga por cualquier
-- camino que cambie el estado: el aviso de Mercado Pago, el retorno del
-- navegador o la conciliación posterior.
-- =====================================================================
create or replace function _avisar_transaccion() returns trigger
language plpgsql security definer set search_path = public as $$
declare
    v_vendedor uuid;
    v_titulo   varchar(140);
begin
    if new.estado is not distinct from old.estado then
        return new;
    end if;

    select p.id_vendedor, p.titulo into v_vendedor, v_titulo
      from publicacion p where p.id_publicacion = new.id_publicacion;

    -- Reserva pagada: se avisa al vendedor (es quien debe preparar el lote)
    if old.estado = 'pendiente_pago' and new.estado = 'reservada' then
        perform _push_enviar(
            v_vendedor,
            'Reservaron tu lote',
            v_titulo || ' quedó reservado. Coordina el retiro desde Mi tienda.',
            '/mi-tienda',
            'reserva-' || new.id_transaccion);

    -- Retiro confirmado: se avisa al comprador (se abre su plazo de reclamo)
    elsif old.estado = 'reservada' and new.estado = 'concretada' then
        perform _push_enviar(
            new.id_comprador,
            'Retiro confirmado',
            'El vendedor confirmó la entrega de ' || v_titulo || '. Tienes 48 horas para reclamar.',
            '/mis-reservas',
            'retiro-' || new.id_transaccion);
    end if;

    return new;
end $$;

drop trigger if exists avisar_transaccion on transaccion;
create trigger avisar_transaccion
    after update of estado on transaccion
    for each row execute function _avisar_transaccion();

-- ---------------------------------------------------------------------
-- Mensaje nuevo dentro de una reserva (RF-18): el aviso va a la contraparte.
-- ---------------------------------------------------------------------
create or replace function _avisar_mensaje() returns trigger
language plpgsql security definer set search_path = public as $$
declare
    v_destino uuid;
begin
    select case when new.id_emisor = t.id_comprador then p.id_vendedor else t.id_comprador end
      into v_destino
      from transaccion t join publicacion p on p.id_publicacion = t.id_publicacion
     where t.id_transaccion = new.id_transaccion;

    if v_destino is not null and v_destino <> new.id_emisor then
        perform _push_enviar(
            v_destino,
            'Mensaje nuevo',
            'Tienes un mensaje sobre una de tus reservas.',
            '/mis-reservas',
            'mensaje-' || new.id_transaccion);
    end if;
    return new;
end $$;

drop trigger if exists avisar_mensaje on mensaje;
create trigger avisar_mensaje
    after insert on mensaje
    for each row execute function _avisar_mensaje();
