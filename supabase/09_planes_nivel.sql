-- =====================================================================
-- Retelada: tercer nivel de plan (Plus) entre Básico (free) y Premium
-- Ejecutar SOLO este script, y DESPUÉS ejecutar 10_planes.sql en una
-- consulta aparte: PostgreSQL no permite usar un valor nuevo de un enum
-- dentro de la misma transacción en que se agrega.
-- =====================================================================
alter type nivel_suscripcion add value if not exists 'plus' before 'premium';
