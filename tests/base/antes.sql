-- Simula lo que Supabase ya trae (roles y Storage). Correr ANTES de instalar.sql.
create role anon nologin; create role authenticated nologin; create role service_role nologin;
create schema storage; create table storage.buckets(id text primary key, name text, public boolean);
