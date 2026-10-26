-- =====================================================================
-- Retelada: estimador de valor del lote (núcleo 4)
-- Ejecutar DESPUÉS de 01 y 02, en el SQL Editor de Supabase.
--
-- El modelo se entrena en Colab (ml/Retelada_estimador_precio.ipynb) y se
-- guarda aquí como coeficientes. La base de datos calcula la sugerencia con
-- ellos, sin servidor adicional.
-- =====================================================================
set search_path = public, extensions;

-- ---------------------------------------------------------------------
-- Dataset: columnas adicionales en precio_referencia
-- ---------------------------------------------------------------------
alter type tipo_precio_ref add value if not exists 'transaccion';   -- ventas propias (reentrenamiento)

alter table precio_referencia
    add column if not exists temporada temporada_lote,
    add column if not exists es_marca  boolean not null default false,
    add column if not exists incluir   boolean not null default true;   -- false = solo referencia, no entrena

-- ---------------------------------------------------------------------
-- Modelos entrenados (se guarda el historial; solo uno activo)
-- ---------------------------------------------------------------------
create table modelo_precio (
    id_modelo   serial primary key,
    version     varchar(40) not null unique,
    parametros  jsonb       not null,      -- intercepto, coef, q, soporte, métricas…
    activo      boolean     not null default false,
    creado_en   timestamptz not null default now()
);
create unique index modelo_precio_un_activo on modelo_precio (activo) where activo;

alter table modelo_precio enable row level security;
create policy modelo_leer on modelo_precio for select using (true);   -- los coeficientes no son sensibles
create policy modelo_admin on modelo_precio for all using (es_admin()) with check (es_admin());
grant select on modelo_precio to anon, authenticated;

-- ---------------------------------------------------------------------
-- Sugerencia de precio por kg con el modelo activo
--   log(precio_kg) = intercepto + Σ coef(categoría) + coef_marca·marca + coef_peso·ln(peso)
--   rango = exp(log ± q); confianza según ejemplos de ese tipo y calidad
-- ---------------------------------------------------------------------
create function sugerir_precio(
    p_formato   formato_lote,
    p_tipo      tipo_textil,
    p_calidad   calidad_lote,
    p_peso_kg   numeric,
    p_temporada temporada_lote default null,
    p_marca     boolean default false
) returns table (sugerido_kg integer, min_kg integer, max_kg integer, confianza text, version varchar)
language plpgsql stable security definer set search_path = public as $$
declare
    m       jsonb;
    v       varchar;
    z       double precision;
    q       double precision;
    n       integer;
    r       integer;
    conf    text;
begin
    select parametros, modelo_precio.version into m, v from modelo_precio where activo limit 1;
    if m is null or p_peso_kg is null or p_peso_kg <= 0 then
        return;   -- sin modelo o sin peso: no hay sugerencia
    end if;

    z := (m->>'intercepto')::float8
       + coalesce((m->'coef'->>('formato=' || p_formato))::float8, 0)
       + coalesce((m->'coef'->>('tipo_textil=' || p_tipo))::float8, 0)
       + coalesce((m->'coef'->>('calidad=' || p_calidad))::float8, 0)
       + coalesce((m->'coef'->>('temporada=' || coalesce(p_temporada::text, 'todo_el_anio')))::float8, 0)
       + coalesce((m->'coef'->>'es_marca')::float8, 0) * (case when p_marca then 1 else 0 end)
       + coalesce((m->'coef'->>'log_peso')::float8, 0) * ln(p_peso_kg::float8);

    n := coalesce((m->'soporte'->>(p_tipo || '|' || p_calidad))::int, 0);
    conf := case when n >= coalesce((m->>'n_alta')::int, 10) then 'alta'
                 when n >= coalesce((m->>'n_min')::int, 3)   then 'media'
                 else 'baja' end;
    q := (m->>'q')::float8 * (case when conf = 'baja' then 1.5 else 1 end);   -- poca evidencia: rango más amplio
    r := coalesce((m->>'redondeo')::int, 50);

    sugerido_kg := greatest(100, round(exp(z) / r) * r);
    min_kg      := greatest(100, round(exp(z - q) / r) * r);
    max_kg      := round(exp(z + q) / r) * r;
    confianza   := conf;
    version     := v;
    return next;
end $$;
grant execute on function sugerir_precio(formato_lote, tipo_textil, calidad_lote, numeric, temporada_lote, boolean)
    to anon, authenticated;

-- ---------------------------------------------------------------------
-- crear_publicacion: ahora guarda la sugerencia vigente al publicar,
-- para medir después cuánto se aleja el vendedor del precio sugerido.
-- (misma firma que en 02; se reemplaza)
-- ---------------------------------------------------------------------
create or replace function crear_publicacion(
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
    v_sug     record;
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
    v_publica := st_project(v_real, 60 + random() * 60, random() * 2 * pi());

    select * into v_sug
    from sugerir_precio(p_formato, p_tipo_textil, p_calidad, p_peso_kg, p_temporada, nullif(trim(p_marca), '') is not null);

    insert into publicacion (
        id_publicacion, id_vendedor, titulo, descripcion, formato, tipo_textil, calidad,
        peso_kg, precio_kg, tallas, temporada, marca_predominante, ubicacion_publica,
        horario_retiro, origen, tiene_respaldo,
        precio_sugerido_kg, rango_sugerido_min, rango_sugerido_max, version_modelo
    ) values (
        p_id, v_uid, trim(p_titulo), trim(p_descripcion), p_formato, p_tipo_textil, p_calidad,
        p_peso_kg, p_precio_kg, coalesce(p_tallas, '{}'), p_temporada, nullif(trim(p_marca), ''), v_publica,
        trim(p_horario_retiro), p_origen, p_respaldo_path is not null,
        v_sug.sugerido_kg, v_sug.min_kg, v_sug.max_kg, v_sug.version
    );

    insert into publicacion_retiro (id_publicacion, ubicacion_retiro, direccion_retiro, respaldo_path)
    values (p_id, v_real, trim(p_direccion_retiro), p_respaldo_path);

    insert into foto_publicacion (id_publicacion, ruta, orden)
    select p_id, ruta, orden::smallint
    from unnest(p_fotos) with ordinality as f(ruta, orden);

    return p_id;
end $$;

-- ---------------------------------------------------------------------
-- Indicador para el informe: ¿los vendedores siguen la sugerencia?
-- ---------------------------------------------------------------------
create view indicador_sugerencia with (security_invoker = true) as
    select
        version_modelo,
        count(*)                                                             as publicaciones,
        round(avg(abs(precio_kg - precio_sugerido_kg)::numeric / precio_sugerido_kg), 3) as desvio_medio,
        round(avg(case when precio_kg between rango_sugerido_min and rango_sugerido_max then 1 else 0 end), 3)
                                                                             as dentro_del_rango
    from publicacion
    where precio_sugerido_kg is not null
    group by version_modelo;
grant select on indicador_sugerencia to authenticated;   -- RLS: el admin ve todo; cada vendedor, lo suyo
