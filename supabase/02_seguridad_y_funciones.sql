-- =====================================================================
-- Retelada: seguridad (RLS), funciones, vistas y Storage para Supabase
-- Ejecutar DESPUÉS de 01_esquema.sql, en el SQL Editor.
-- =====================================================================
set search_path = public, extensions;

-- ---------------------------------------------------------------------
-- Funciones auxiliares
-- ---------------------------------------------------------------------
-- ¿El usuario de la sesión es administrador? (security definer evita recursión de RLS)
create function es_admin() returns boolean
language sql stable security definer set search_path = public as $$
    select exists (
        select 1 from usuario
        where id_usuario = auth.uid() and rol = 'admin' and estado = 'activo'
    );
$$;

-- ¿La petición viene del navegador (API) y no del SQL Editor / backend?
create function es_peticion_api() returns boolean
language sql stable as $$
    select current_user in ('anon', 'authenticated');
$$;

-- ---------------------------------------------------------------------
-- Perfil automático al registrarse (datos enviados en signUp → metadata)
-- ---------------------------------------------------------------------
create function crear_perfil() returns trigger
language plpgsql security definer set search_path = public as $$
declare
    m      jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
    v_rol  rol_usuario;
    v_tipo tipo_actor;
begin
    -- Nadie puede registrarse como admin
    v_rol := case when m->>'rol' = 'vendedor' then 'vendedor' else 'comprador' end;

    if v_rol = 'vendedor' and m->>'tipo_actor' in ('vecino', 'almacen_comercio', 'recolector', 'taller', 'importador') then
        v_tipo := (m->>'tipo_actor')::tipo_actor;
    elsif v_rol = 'comprador' and m->>'tipo_actor' in ('taller', 'recolector', 'feria', 'almacen_comercio', 'persona') then
        v_tipo := (m->>'tipo_actor')::tipo_actor;
    else
        v_tipo := case when v_rol = 'vendedor' then 'vecino' else 'persona' end;
    end if;

    insert into usuario (id_usuario, rol, tipo_actor, nombre, email, telefono, preferencias, terminos_version)
    values (
        new.id,
        v_rol,
        v_tipo,
        left(coalesce(nullif(trim(m->>'nombre'), ''), split_part(new.email, '@', 1)), 120),
        lower(new.email),
        left(nullif(trim(m->>'telefono'), ''), 20),
        case when v_rol = 'comprador' and jsonb_typeof(m->'preferencias') = 'object'
             then m->'preferencias' else '{}'::jsonb end,
        left(coalesce(m->>'terminos_version', '1.0'), 10)
    );
    return new;
end $$;

create trigger al_crear_usuario_auth
    after insert on auth.users
    for each row execute function crear_perfil();

-- ---------------------------------------------------------------------
-- Protección de campos sensibles del perfil
-- ---------------------------------------------------------------------
create function proteger_usuario() returns trigger
language plpgsql set search_path = public as $$
begin
    new.actualizado_en := now();
    if es_peticion_api() and not es_admin() then
        if new.rol is distinct from old.rol
           or new.nivel is distinct from old.nivel
           or new.vendedor_verificado is distinct from old.vendedor_verificado
           or new.estado is distinct from old.estado
           or new.saldo_credito is distinct from old.saldo_credito
           or new.email is distinct from old.email
           or new.creado_en is distinct from old.creado_en then
            raise exception 'No puedes modificar ese dato de tu cuenta' using errcode = '42501';
        end if;
    end if;
    return new;
end $$;
create trigger usuario_proteger before update on usuario
    for each row execute function proteger_usuario();

-- ---------------------------------------------------------------------
-- Reglas de cambio de estado de una publicación
-- ---------------------------------------------------------------------
create function proteger_publicacion() returns trigger
language plpgsql set search_path = public as $$
declare
    otros_cambios boolean;
begin
    if not es_peticion_api() then
        return new;            -- SQL Editor / backend: sin restricciones
    end if;

    if es_admin() then
        -- Al aprobar o rechazar se registran la revisión y la vigencia automáticamente
        if new.estado = 'publicada' and old.estado = 'en_revision' then
            new.publicada_en := now();
            new.caduca_en    := now() + interval '72 hours';
            new.revisado_por := auth.uid();
            new.revisado_en  := now();
        elsif new.estado = 'rechazada' and old.estado <> 'rechazada' then
            new.revisado_por := auth.uid();
            new.revisado_en  := now();
        end if;
        return new;
    end if;

    -- Vendedor dueño: solo puede cambiar el estado o renovar la vigencia
    otros_cambios := (to_jsonb(new) - 'estado' - 'caduca_en' - 'precio_total')
                  <> (to_jsonb(old) - 'estado' - 'caduca_en' - 'precio_total');
    if otros_cambios then
        raise exception 'Solo puedes pausar, reactivar, retirar o renovar el lote' using errcode = '42501';
    end if;

    if new.estado is distinct from old.estado and not (
           (old.estado = 'publicada' and new.estado = 'pausada')
        or (old.estado = 'pausada'   and new.estado = 'publicada')
        or (old.estado in ('en_revision', 'publicada', 'pausada', 'rechazada') and new.estado = 'eliminada')
    ) then
        raise exception 'Cambio de estado no permitido (% → %)', old.estado, new.estado using errcode = '42501';
    end if;

    if new.caduca_en is distinct from old.caduca_en then
        if old.estado not in ('publicada', 'pausada') then
            raise exception 'Solo se renuevan lotes publicados' using errcode = '42501';
        end if;
        new.caduca_en := now() + interval '72 hours';   -- la renovación la calcula el servidor (RF-20)
    end if;

    -- Reactivar un lote vencido lo deja vigente otras 72 h
    if old.estado = 'pausada' and new.estado = 'publicada' and coalesce(new.caduca_en, now()) <= now() then
        new.caduca_en := now() + interval '72 hours';
    end if;
    return new;
end $$;
create trigger publicacion_proteger before update on publicacion
    for each row execute function proteger_publicacion();

-- ---------------------------------------------------------------------
-- Crear publicación (lote + retiro + fotos en una sola operación)
-- Ofusca la ubicación en el servidor para que no se pueda manipular.
-- ---------------------------------------------------------------------
create function crear_publicacion(
    p_id               uuid,
    p_titulo           text,
    p_descripcion      text,
    p_formato          formato_lote,
    p_tipo_textil      tipo_textil,
    p_calidad          calidad_lote,
    p_peso_kg          numeric,
    p_precio_kg        integer,
    p_origen           origen_lote,
    p_horario_retiro   text,
    p_lat              double precision,
    p_lng              double precision,
    p_direccion_retiro text,
    p_fotos            text[],
    p_respaldo_path    text default null,
    p_tallas           text[] default '{}',
    p_temporada        temporada_lote default null,
    p_marca            text default null
) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare
    v_uid     uuid := auth.uid();
    v_prefijo text;
    v_real    geography;
    v_publica geography;
    i         integer;
begin
    if v_uid is null then
        raise exception 'Debes iniciar sesión' using errcode = '42501';
    end if;
    if not exists (select 1 from usuario where id_usuario = v_uid and rol = 'vendedor' and estado = 'activo') then
        raise exception 'Solo las cuentas de vendedor pueden publicar' using errcode = '42501';
    end if;

    v_prefijo := v_uid::text || '/' || p_id::text || '/';
    if coalesce(cardinality(p_fotos), 0) not between 1 and 6 then
        raise exception 'Agrega entre 1 y 6 fotos' using errcode = 'check_violation';
    end if;
    for i in 1 .. cardinality(p_fotos) loop
        if left(p_fotos[i], length(v_prefijo)) <> v_prefijo then
            raise exception 'Ruta de foto no válida' using errcode = '42501';
        end if;
    end loop;
    if p_respaldo_path is not null and left(p_respaldo_path, length(v_prefijo)) <> v_prefijo then
        raise exception 'Ruta de respaldo no válida' using errcode = '42501';
    end if;
    if p_lat not between -56 and -17 or p_lng not between -76 and -66 then
        raise exception 'El punto de retiro debe estar en Chile' using errcode = 'check_violation';
    end if;

    v_real    := st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography;
    -- RNF-02: desplazamiento aleatorio de 60 a 120 m en una dirección al azar
    v_publica := st_project(v_real, 60 + random() * 60, random() * 2 * pi());

    insert into publicacion (
        id_publicacion, id_vendedor, titulo, descripcion, formato, tipo_textil, calidad,
        peso_kg, precio_kg, tallas, temporada, marca_predominante, ubicacion_publica,
        horario_retiro, origen, tiene_respaldo
    ) values (
        p_id, v_uid, trim(p_titulo), trim(p_descripcion), p_formato, p_tipo_textil, p_calidad,
        p_peso_kg, p_precio_kg, coalesce(p_tallas, '{}'), p_temporada, nullif(trim(p_marca), ''), v_publica,
        trim(p_horario_retiro), p_origen, p_respaldo_path is not null
    );

    insert into publicacion_retiro (id_publicacion, ubicacion_retiro, direccion_retiro, respaldo_path)
    values (p_id, v_real, trim(p_direccion_retiro), p_respaldo_path);

    insert into foto_publicacion (id_publicacion, ruta, orden)
    select p_id, ruta, orden::smallint
    from unnest(p_fotos) with ordinality as f(ruta, orden);

    return p_id;
end $$;

-- ---------------------------------------------------------------------
-- Vistas de lectura
-- ---------------------------------------------------------------------
-- Datos públicos del vendedor (solo nombre y verificación; nunca correo ni teléfono)
create view vendedor_publico as
    select id_usuario, nombre, vendedor_verificado
    from usuario
    where rol = 'vendedor';

-- Lote con coordenadas, fotos y vendedor. security_invoker: respeta las políticas RLS
create view v_lote with (security_invoker = true) as
    select
        p.id_publicacion, p.id_vendedor, p.titulo, p.descripcion, p.formato, p.tipo_textil,
        p.calidad, p.peso_kg, p.precio_kg, p.precio_total, p.tallas, p.temporada,
        p.marca_predominante, p.precio_sugerido_kg, p.rango_sugerido_min, p.rango_sugerido_max,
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
    left join vendedor_publico v on v.id_usuario = p.id_vendedor;

-- Búsqueda geoespacial de lotes vigentes (RF de búsqueda por proximidad)
create function buscar_lotes(p_lat double precision, p_lng double precision, p_radio_m integer default null)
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
    where p.estado = 'publicada'
      and p.caduca_en > now()
      and (p_radio_m is null
           or st_dwithin(p.ubicacion_publica, st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography, p_radio_m))
    order by 13
    limit 200;
$$;

-- ---------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------
alter table usuario            enable row level security;
alter table umbral_formato     enable row level security;
alter table publicacion        enable row level security;
alter table publicacion_retiro enable row level security;
alter table foto_publicacion   enable row level security;
alter table transaccion        enable row level security;
alter table pago               enable row level security;
alter table mensaje            enable row level security;
alter table calificacion       enable row level security;
alter table reclamo            enable row level security;
alter table reporte            enable row level security;
alter table suscripcion        enable row level security;
alter table anuncio            enable row level security;
alter table precio_referencia  enable row level security;

-- Usuario: cada uno ve y edita su perfil; el admin, todos
create policy usuario_leer on usuario for select
    using (id_usuario = auth.uid() or es_admin());
create policy usuario_editar on usuario for update
    using (id_usuario = auth.uid() or es_admin())
    with check (id_usuario = auth.uid() or es_admin());

-- Umbrales: lectura pública
create policy umbral_leer on umbral_formato for select using (true);

-- Publicación: públicas las publicadas; el dueño ve las suyas; el admin, todas
create policy publicacion_leer on publicacion for select
    using (estado = 'publicada' or id_vendedor = auth.uid() or es_admin());
create policy publicacion_editar on publicacion for update
    using (id_vendedor = auth.uid() or es_admin())
    with check (id_vendedor = auth.uid() or es_admin());
-- (sin política de insert: se crea solo con crear_publicacion)

-- Retiro: solo dueño y admin
create policy retiro_leer on publicacion_retiro for select
    using (es_admin() or exists (
        select 1 from publicacion p
        where p.id_publicacion = publicacion_retiro.id_publicacion and p.id_vendedor = auth.uid()));

-- Fotos: visibles si la publicación es visible para quien consulta
create policy foto_leer on foto_publicacion for select
    using (exists (select 1 from publicacion p where p.id_publicacion = foto_publicacion.id_publicacion));

-- Transacciones y relacionados: lectura para las partes y el admin (escritura en el próximo avance)
create policy transaccion_leer on transaccion for select
    using (id_comprador = auth.uid() or es_admin() or exists (
        select 1 from publicacion p
        where p.id_publicacion = transaccion.id_publicacion and p.id_vendedor = auth.uid()));
create policy pago_leer on pago for select using (id_usuario = auth.uid() or es_admin());
create policy mensaje_leer on mensaje for select
    using (es_admin() or exists (select 1 from transaccion t where t.id_transaccion = mensaje.id_transaccion));
create policy calificacion_leer on calificacion for select using (true);
create policy reclamo_leer on reclamo for select using (id_reclamante = auth.uid() or es_admin());
create policy reporte_leer on reporte for select using (id_denunciante = auth.uid() or es_admin());
create policy suscripcion_leer on suscripcion for select using (id_usuario = auth.uid() or es_admin());
create policy anuncio_leer on anuncio for select using (estado = 'activo' or id_anunciante = auth.uid() or es_admin());
create policy precio_ref_admin on precio_referencia for all using (es_admin()) with check (es_admin());

-- ---------------------------------------------------------------------
-- Permisos de los roles de la API (anon = visitante, authenticated = con sesión)
-- ---------------------------------------------------------------------
revoke all on all tables in schema public from anon, authenticated;
grant select on umbral_formato, publicacion, foto_publicacion, calificacion, anuncio,
                v_lote, vendedor_publico                     to anon, authenticated;
grant select on usuario, publicacion_retiro, transaccion, pago, mensaje, reclamo,
                reporte, suscripcion, precio_referencia      to authenticated;
grant update on usuario, publicacion                         to authenticated;
grant insert, update, delete on precio_referencia            to authenticated;

revoke execute on function crear_publicacion(uuid, text, text, formato_lote, tipo_textil, calidad_lote,
    numeric, integer, origen_lote, text, double precision, double precision, text, text[], text, text[],
    temporada_lote, text) from public, anon;
grant execute on function crear_publicacion(uuid, text, text, formato_lote, tipo_textil, calidad_lote,
    numeric, integer, origen_lote, text, double precision, double precision, text, text[], text, text[],
    temporada_lote, text) to authenticated;
grant execute on function buscar_lotes(double precision, double precision, integer) to anon, authenticated;
grant execute on function es_admin() to anon, authenticated;
revoke execute on function crear_perfil() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Storage: buckets y políticas
--   fotos-lotes: público, imágenes ≤ 5 MB, carpeta {uid}/{id_publicacion}/
--   respaldos:   privado, imagen o PDF ≤ 10 MB, solo dueño y admin
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
    ('fotos-lotes', 'fotos-lotes', true,  5242880,  array['image/jpeg', 'image/png', 'image/webp']),
    ('respaldos',   'respaldos',   false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do nothing;

create policy fotos_leer on storage.objects for select
    using (bucket_id = 'fotos-lotes');   -- el bucket es público; la API la usa al subir
create policy fotos_subir on storage.objects for insert to authenticated
    with check (bucket_id = 'fotos-lotes' and (storage.foldername(name))[1] = auth.uid()::text);
create policy fotos_borrar on storage.objects for delete to authenticated
    using (bucket_id = 'fotos-lotes' and ((storage.foldername(name))[1] = auth.uid()::text or public.es_admin()));

create policy respaldos_subir on storage.objects for insert to authenticated
    with check (bucket_id = 'respaldos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy respaldos_leer on storage.objects for select to authenticated
    using (bucket_id = 'respaldos' and ((storage.foldername(name))[1] = auth.uid()::text or public.es_admin()));
