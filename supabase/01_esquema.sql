-- =====================================================================
-- Retelada: esquema para Supabase (PostgreSQL + PostGIS)
-- Versión 3, octubre 2026. Basado en retelada_modelo_datos.sql (v2).
--
-- Cómo usarlo: Supabase > SQL Editor > New query > pegar TODO > Run.
-- Se ejecuta una sola vez sobre un proyecto vacío.
--
-- Cambios respecto al modelo v2 (para el informe):
--   * usuario.id_usuario = id de Supabase Auth (auth.users). La contraseña la
--     gestiona Supabase Auth (bcrypt), por eso no hay password_hash.
--   * Los datos privados del punto de retiro (ubicación exacta, dirección y
--     respaldo de origen) pasan a la tabla publicacion_retiro, para poder
--     protegerlos con RLS (RF-22, RNF-02).
--   * foto_publicacion guarda la ruta en Storage (no la URL completa).
--   * Atributos de la publicación guiada (tallas, temporada, marca) y campos
--     del precio sugerido (núcleo 4); preferencias del comprador (núcleo 3);
--     tabla precio_referencia para el dataset del estimador.
--   * Seguridad con Row Level Security: cada consulta del navegador se filtra
--     según el usuario que la hace.
-- =====================================================================

create extension if not exists postgis with schema extensions;
set search_path = public, extensions;

-- ---------------------------------------------------------------------
-- Tipos enumerados
-- ---------------------------------------------------------------------
create type rol_usuario         as enum ('comprador', 'vendedor', 'admin');
create type tipo_actor          as enum ('vecino', 'almacen_comercio', 'feria', 'recolector',
                                         'taller', 'importador', 'persona', 'administracion');
create type nivel_suscripcion   as enum ('free', 'premium');
create type estado_usuario      as enum ('activo', 'suspendido', 'eliminado');

create type formato_lote        as enum ('fardo', 'por_kilo', 'clasificado');
create type tipo_textil         as enum ('ropa_adulto', 'ropa_infantil', 'mezclilla',
                                         'retazos', 'blancos_hogar', 'mixto');
create type calidad_lote        as enum ('crema', 'primera', 'segunda');
create type origen_lote         as enum ('importacion', 'donacion', 'excedente_confeccion',
                                         'recoleccion', 'familiar_sin_documentar');
create type temporada_lote      as enum ('verano', 'invierno', 'todo_el_anio');
create type estado_publicacion  as enum ('en_revision', 'publicada', 'reservada', 'pausada',
                                         'rechazada', 'caducada', 'vendida', 'eliminada');

create type estado_transaccion  as enum ('pendiente_pago', 'reservada', 'concretada',
                                         'cancelada', 'expirada');
create type tipo_pago           as enum ('cobro_comision', 'anulacion', 'suscripcion', 'anuncio');
create type estado_pago         as enum ('iniciado', 'aprobado', 'rechazado', 'anulado');
create type motivo_reclamo      as enum ('peso_no_coincide', 'calidad_no_coincide',
                                         'contenido_no_coincide', 'no_entregado', 'otro');
create type estado_reclamo      as enum ('ingresado', 'en_revision', 'acogido', 'rechazado');
create type modalidad_restitucion as enum ('devolucion', 'credito');
create type estado_reporte      as enum ('pendiente', 'aprobado', 'descartado');
create type estado_suscripcion  as enum ('activa', 'vencida', 'cancelada');
create type estado_anuncio      as enum ('pendiente_pago', 'activo', 'finalizado');
create type tipo_precio_ref     as enum ('compra', 'pedido', 'reventa');

-- ---------------------------------------------------------------------
-- Usuario (perfil; la cuenta vive en auth.users)
-- ---------------------------------------------------------------------
create table usuario (
    id_usuario            uuid primary key references auth.users(id) on delete cascade,
    rol                   rol_usuario       not null,
    tipo_actor            tipo_actor        not null,
    nivel                 nivel_suscripcion not null default 'free',
    nombre                varchar(120)      not null,
    rut                   varchar(12)       unique,
    email                 varchar(254)      not null,
    telefono              varchar(20),
    comuna                varchar(60)       not null default 'La Pintana',
    ubicacion_referencia  geography(Point, 4326),
    radio_busqueda_m      integer           not null default 3000 check (radio_busqueda_m between 500 and 20000),
    preferencias          jsonb             not null default '{}'::jsonb,   -- núcleo 3: perfil declarado
    vendedor_verificado   boolean           not null default false,
    saldo_credito         integer           not null default 0 check (saldo_credito >= 0),
    terminos_version      varchar(10)       not null,
    terminos_aceptados_en timestamptz       not null default now(),
    estado                estado_usuario    not null default 'activo',
    creado_en             timestamptz       not null default now(),
    actualizado_en        timestamptz       not null default now(),
    constraint nivel_solo_comprador     check (rol = 'comprador' or nivel = 'free'),
    constraint verificado_solo_vendedor check (rol = 'vendedor' or vendedor_verificado = false)
);
create unique index usuario_email_uq on usuario (lower(email));

-- ---------------------------------------------------------------------
-- Umbrales por formato (RF-03)
-- ---------------------------------------------------------------------
create table umbral_formato (
    formato      formato_lote primary key,
    peso_min_kg  numeric(6,1) not null check (peso_min_kg > 0),
    peso_max_kg  numeric(6,1)          check (peso_max_kg is null or peso_max_kg >= peso_min_kg)
);
insert into umbral_formato values
    ('fardo',       20, 60),
    ('por_kilo',     5, null),
    ('clasificado',  5, null);

-- ---------------------------------------------------------------------
-- Publicación (lote) — datos visibles
-- ---------------------------------------------------------------------
create table publicacion (
    id_publicacion     uuid primary key default gen_random_uuid(),
    id_vendedor        uuid               not null references usuario(id_usuario),
    titulo             varchar(120)       not null check (length(titulo) >= 5),
    descripcion        text               not null check (length(descripcion) between 1 and 2000),
    formato            formato_lote       not null,
    tipo_textil        tipo_textil        not null,
    calidad            calidad_lote       not null,
    peso_kg            numeric(6,1)       not null check (peso_kg > 0),
    precio_kg          integer            not null check (precio_kg >= 100),
    precio_total       integer generated always as (round(peso_kg * precio_kg)::integer) stored,
    -- Publicación guiada (núcleos 3 y 4)
    tallas             text[]             not null default '{}' check (cardinality(tallas) <= 10),
    temporada          temporada_lote,
    marca_predominante varchar(60),
    precio_sugerido_kg integer,           -- núcleo 4 (se llenará con el estimador)
    rango_sugerido_min integer,
    rango_sugerido_max integer,
    version_modelo     varchar(20),
    -- Ubicación pública, desplazada 60–120 m del punto real (RNF-02)
    ubicacion_publica  geography(Point, 4326) not null,
    comuna             varchar(60)        not null default 'La Pintana',
    horario_retiro     varchar(120)       not null,
    -- Verificación de origen
    origen             origen_lote        not null,
    tiene_respaldo     boolean            not null default false,
    verificado         boolean            not null default false,
    revisado_por       uuid               references usuario(id_usuario),
    revisado_en        timestamptz,
    motivo_rechazo     varchar(200),
    -- Ciclo de vida
    estado             estado_publicacion not null default 'en_revision',
    creada_en          timestamptz        not null default now(),
    publicada_en       timestamptz,
    caduca_en          timestamptz,       -- publicada_en + 72 h (RNF-01), renovable (RF-20)
    constraint verificado_requiere_respaldo
        check (not verificado or (tiene_respaldo and origen <> 'familiar_sin_documentar')),
    constraint rechazo_con_motivo
        check (estado <> 'rechazada' or motivo_rechazo is not null)
);
create index publicacion_ubicacion_gix on publicacion using gist (ubicacion_publica);
create index publicacion_estado_idx    on publicacion (estado, caduca_en);
create index publicacion_vendedor_idx  on publicacion (id_vendedor);

-- Datos privados del retiro: solo vendedor y admin (luego, comprador con reserva pagada)
create table publicacion_retiro (
    id_publicacion   uuid primary key references publicacion(id_publicacion) on delete cascade,
    ubicacion_retiro geography(Point, 4326) not null,
    direccion_retiro varchar(200) not null,
    respaldo_path    varchar(300)            -- ruta en el bucket privado "respaldos"
);

-- Fotografías (RF-02: al menos una, se valida en crear_publicacion)
create table foto_publicacion (
    id_foto         uuid primary key default gen_random_uuid(),
    id_publicacion  uuid         not null references publicacion(id_publicacion) on delete cascade,
    ruta            varchar(300) not null,   -- ruta en el bucket público "fotos-lotes"
    orden           smallint     not null default 1,
    unique (id_publicacion, orden)
);

-- Valida el peso según el formato (RF-03)
create function validar_umbral_formato() returns trigger
language plpgsql set search_path = public as $$
declare u umbral_formato;
begin
    select * into u from umbral_formato where formato = new.formato;
    if new.peso_kg < u.peso_min_kg or (u.peso_max_kg is not null and new.peso_kg > u.peso_max_kg) then
        raise exception 'El peso % kg no cumple el umbral del formato % (% a % kg)',
            new.peso_kg, new.formato, u.peso_min_kg, coalesce(u.peso_max_kg::text, 'sin máximo')
            using errcode = 'check_violation';
    end if;
    return new;
end $$;
create trigger publicacion_umbral before insert or update of formato, peso_kg on publicacion
    for each row execute function validar_umbral_formato();

-- ---------------------------------------------------------------------
-- Transacción (reserva del lote completo)
-- ---------------------------------------------------------------------
create table transaccion (
    id_transaccion     uuid primary key default gen_random_uuid(),
    id_publicacion     uuid        not null references publicacion(id_publicacion),
    id_comprador       uuid        not null references usuario(id_usuario),
    monto_lote         integer     not null check (monto_lote > 0),
    comision           integer     not null,
    credito_aplicado   integer     not null default 0 check (credito_aplicado >= 0),
    codigo_retiro      char(6)     not null,
    estado             estado_transaccion not null default 'pendiente_pago',
    reservada_en       timestamptz not null default now(),
    pago_expira_en     timestamptz not null default now() + interval '15 minutes',
    pagada_en          timestamptz,
    retirada_en        timestamptz,
    cancelada_en       timestamptz,
    motivo_cancelacion varchar(200),
    constraint comision_rn07 check (comision = greatest(500, round(monto_lote * 0.08)::integer)),
    constraint credito_no_excede check (credito_aplicado <= comision)
);
create unique index transaccion_vigente_uq on transaccion (id_publicacion)
    where estado in ('pendiente_pago', 'reservada', 'concretada');
create index transaccion_comprador_idx on transaccion (id_comprador, estado);

-- ---------------------------------------------------------------------
-- Pago (Webpay Plus; nunca se guardan datos de tarjeta, RNF-13)
-- ---------------------------------------------------------------------
create table pago (
    id_pago            uuid primary key default gen_random_uuid(),
    id_usuario         uuid        not null references usuario(id_usuario),
    id_transaccion     uuid        references transaccion(id_transaccion),
    id_pago_original   uuid        references pago(id_pago),
    tipo               tipo_pago   not null,
    orden_compra       varchar(26) not null unique,
    session_id         varchar(61) not null,
    token_webpay       varchar(64) unique,
    monto              integer     not null check (monto > 0),
    estado             estado_pago not null default 'iniciado',
    cod_autorizacion   varchar(6),
    ultimos_4_digitos  char(4),
    creado_en          timestamptz not null default now(),
    confirmado_en      timestamptz,
    constraint pago_comision_con_transaccion
        check (tipo not in ('cobro_comision', 'anulacion') or id_transaccion is not null),
    constraint anulacion_con_original
        check (tipo <> 'anulacion' or id_pago_original is not null)
);
create index pago_transaccion_idx on pago (id_transaccion);

-- ---------------------------------------------------------------------
-- Mensaje (RF-18, RF-22)
-- ---------------------------------------------------------------------
create table mensaje (
    id_mensaje      uuid primary key default gen_random_uuid(),
    id_transaccion  uuid        not null references transaccion(id_transaccion),
    id_emisor       uuid        not null references usuario(id_usuario),
    contenido       text        not null check (length(contenido) between 1 and 2000),
    enviado_en      timestamptz not null default now(),
    leido_en        timestamptz
);
create index mensaje_transaccion_idx on mensaje (id_transaccion, enviado_en);

-- ---------------------------------------------------------------------
-- Calificación mutua (RF-08)
-- ---------------------------------------------------------------------
create table calificacion (
    id_calificacion uuid primary key default gen_random_uuid(),
    id_transaccion  uuid        not null references transaccion(id_transaccion),
    id_evaluador    uuid        not null references usuario(id_usuario),
    id_evaluado     uuid        not null references usuario(id_usuario),
    puntaje         smallint    not null check (puntaje between 1 and 5),
    comentario      varchar(500),
    creada_en       timestamptz not null default now(),
    unique (id_transaccion, id_evaluador),
    check (id_evaluador <> id_evaluado)
);

-- ---------------------------------------------------------------------
-- Reclamo (RF-23, RF-24, RF-26, RN-08)
-- ---------------------------------------------------------------------
create table reclamo (
    id_reclamo            uuid primary key default gen_random_uuid(),
    id_transaccion        uuid        not null references transaccion(id_transaccion),
    id_reclamante         uuid        not null references usuario(id_usuario),
    motivo                motivo_reclamo not null,
    descripcion           text        not null,
    estado                estado_reclamo not null default 'ingresado',
    modalidad_restitucion modalidad_restitucion,
    resolucion            text,
    resuelto_por          uuid        references usuario(id_usuario),
    ingresado_en          timestamptz not null default now(),
    respondido_en         timestamptz,
    constraint acogido_con_modalidad
        check (estado <> 'acogido' or modalidad_restitucion is not null)
);
create unique index reclamo_abierto_uq on reclamo (id_transaccion)
    where estado in ('ingresado', 'en_revision');

-- ---------------------------------------------------------------------
-- Reporte / denuncia (RF-14, RN-03)
-- ---------------------------------------------------------------------
create table reporte (
    id_reporte           uuid primary key default gen_random_uuid(),
    id_denunciante       uuid         not null references usuario(id_usuario),
    id_publicacion       uuid         references publicacion(id_publicacion),
    id_usuario_reportado uuid         references usuario(id_usuario),
    motivo               varchar(200) not null,
    estado               estado_reporte not null default 'pendiente',
    revisado_por         uuid         references usuario(id_usuario),
    creado_en            timestamptz  not null default now(),
    revisado_en          timestamptz,
    check (id_publicacion is not null or id_usuario_reportado is not null)
);

-- ---------------------------------------------------------------------
-- Suscripción Premium (RF-05) y anuncio segmentado (RF-06, RN-06)
-- ---------------------------------------------------------------------
create table suscripcion (
    id_suscripcion  uuid primary key default gen_random_uuid(),
    id_usuario      uuid        not null references usuario(id_usuario),
    id_pago         uuid        references pago(id_pago),
    inicio          timestamptz not null,
    fin             timestamptz not null,
    estado          estado_suscripcion not null default 'activa',
    check (fin > inicio)
);

create table anuncio (
    id_anuncio      uuid primary key default gen_random_uuid(),
    id_anunciante   uuid         not null references usuario(id_usuario),
    id_pago         uuid         references pago(id_pago),
    titulo          varchar(80)  not null,
    imagen_url      varchar(500),
    comuna          varchar(60)  not null default 'La Pintana',
    tipo_textil     tipo_textil,
    fecha_inicio    date         not null,
    duracion_dias   integer      not null check (duracion_dias > 0),
    monto           integer      not null check (monto > 0),
    estado          estado_anuncio not null default 'pendiente_pago'
);

-- ---------------------------------------------------------------------
-- Precios de referencia externos (dataset del estimador, núcleo 4)
-- ---------------------------------------------------------------------
create table precio_referencia (
    id_precio          uuid primary key default gen_random_uuid(),
    fuente             varchar(80)  not null,          -- importadora, Yapo, Marketplace, terreno
    url_fuente         varchar(500),
    fecha              date         not null,
    formato            formato_lote,
    tipo_textil        tipo_textil,
    calidad            calidad_lote,
    peso_kg            numeric(7,2),
    unidad_original    varchar(30)  not null,          -- fardo, kg, docena…
    precio_original    integer      not null check (precio_original > 0),
    precio_kg          integer      not null check (precio_kg > 0),   -- normalizado
    tipo_precio        tipo_precio_ref not null,
    notas              text,
    creado_en          timestamptz  not null default now()
);
