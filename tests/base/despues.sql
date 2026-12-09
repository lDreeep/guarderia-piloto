-- Simula los permisos por defecto de Supabase. Correr DESPUÉS de instalar.sql.
grant usage on schema public to anon, authenticated, service_role;
grant all on all tables in schema public to anon, authenticated, service_role;
grant all on all sequences in schema public to anon, authenticated, service_role;
alter role service_role bypassrls;
create table storage.objects(bucket_id text, name text);
grant usage on schema storage to service_role;
grant all on storage.objects, storage.buckets to service_role;
insert into storage.objects select 'fotos-vehiculos', encode(sha256('emp'::bytea),'hex')||'/77777777-7777-4777-8777-777777777777/'||x
  from unnest(array['recorte.jpg','original.jpg']) x;
