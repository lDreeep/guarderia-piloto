-- Actualización 2026-12-05: tipos de vehículo de Ventas configurables.
--
-- Antes la base solo aceptaba UTV, ATV o MX en ventas_vehiculos.tipo. Ahora
-- los tipos salen de marca.json (campo "tipos") y la base solo controla que
-- sea un código corto (1 a 10 letras mayúsculas o números). Los vehículos ya
-- cargados no cambian.
--
-- Cómo aplicarla: Supabase → SQL Editor → pegar todo este archivo → Run.
-- Se puede correr más de una vez sin problema.

begin;

alter table public.ventas_vehiculos drop constraint if exists ventas_vehiculos_tipo_check;
alter table public.ventas_vehiculos add constraint ventas_vehiculos_tipo_check check (tipo ~ '^[A-Z0-9]{1,10}$');

CREATE OR REPLACE FUNCTION public.ventas_sesion_app(p_token_hash text, p_accion text, p_id uuid DEFAULT NULL::uuid, p_codigo text DEFAULT NULL::text, p_datos jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare s jsonb;v public.ventas_vehiculos%rowtype;viejo public.ventas_vehiculos%rowtype;o public.ventas_operaciones%rowtype;
 d jsonb:=p_datos; es_admin boolean;actor text;nombre text;k text;t text;num bigint;f uuid;orden integer;
 tipo_mov text:='edicion';titulo text:='Datos editados';detalle text:='';r jsonb;hoy date:=(now() at time zone 'America/Argentina/Buenos_Aires')::date;
begin
 perform 1 from public.control_cuentas_app where singleton for share;
 perform 1 from public.sesiones_cuentas_app sc join public.cuentas_app u on u.usuario=sc.usuario
  where sc.token_hash=p_token_hash for share of sc,u;
 s:=public.cuentas_app_accion('verificarSesion',jsonb_build_object('_token_hash',p_token_hash));
 if s->>'ok' is distinct from 'true' or s->>'debeCambiar'='true' then return jsonb_build_object('ok',false,'sesionInvalida',true);end if;
 if s->>'rol' not in ('admin','ventas') then return jsonb_build_object('ok',false,'sinPermiso',true);end if;
 es_admin:=s->>'rol'='admin';actor:=s->>'usuario';nombre:=coalesce(s->>'nombre',actor);
 if p_accion='lista' then
  select coalesce(jsonb_agg(public.ventas_ficha_app(codigo,es_admin,false) order by actualizado_en desc,codigo),'[]'::jsonb) into r
   from public.ventas_vehiculos where estado<>'baja' and (estado<>'vendido' or (venta->>'fecha')::date>=hoy-interval '12 months');
  return jsonb_build_object('ok',true,'resultados',r);
 end if;
 if p_accion='ficha' then
  r:=public.ventas_ficha_app(p_codigo,es_admin);
  if r is null then raise exception 'No se encontró el vehículo';end if;
  return jsonb_build_object('ok',true,'vehiculo',r);
 end if;
 if p_id is null or d is null or jsonb_typeof(d)<>'object' or p_accion not in
  ('crear','editar','reservar','cancelarReserva','vender','reabrir','subirFoto','quitarFoto','ordenarFotos') then raise exception 'Datos de operación inválidos';end if;
 if p_accion='reabrir' and not es_admin then return jsonb_build_object('ok',false,'sinPermiso',true);end if;
 if not es_admin then d:=d-'costo';end if;
 insert into public.ventas_operaciones(id,actor,accion,codigo,datos) values(p_id,actor,p_accion,p_codigo,d) on conflict do nothing;
 if not found then
  select * into o from public.ventas_operaciones where id=p_id;
  if o.actor<>actor or o.accion<>p_accion or (p_accion<>'crear' and o.codigo is distinct from p_codigo) or o.datos<>d then
   raise exception 'Identificador de operación reutilizado';end if;
  -- Nunca devolver una instantánea con costo si cambiaron los permisos.
  if p_accion='subirFoto' then return jsonb_build_object('ok',true,'foto',o.resultado->'foto','repetida',true);end if;
  return jsonb_build_object('ok',true,'vehiculo',public.ventas_ficha_app(o.codigo,es_admin),'repetida',true);
 end if;
 if p_accion<>'crear' then
  select * into viejo from public.ventas_vehiculos where codigo=p_codigo and estado<>'baja' for update;
  if not found then raise exception 'No se encontró el vehículo';end if;
  v:=viejo;
  if v.estado='vendido' and not es_admin then raise exception 'No se puede modificar un vehículo vendido';end if;
 end if;
 if p_accion in ('crear','editar') then
  if exists(select 1 from jsonb_object_keys(d) x where x not in
   ('condicion','tipo','marca','modelo','anio','color','uso_valor','uso_unidad','chasis','motor','extras','papeles','ubicacion',
    'en_catalogo','descripcion_publica','observaciones','propiedad','origen','dueno_nombre','dueno_telefono','precio_minimo','comision_tipo','comision_valor','acuerdo_hasta','moneda','costo','precio','tour_url')) then raise exception 'Datos de vehículo inválidos';end if;
  for k,t in select key,value from jsonb_each_text(d) loop
   if k in ('precio','costo','precio_minimo','comision_valor','anio','uso_valor') then
    if d->k<>'null'::jsonb and (jsonb_typeof(d->k)<>'number' or t::numeric<0 or t::numeric>999999999999999 or scale(t::numeric)>2) then raise exception 'Monto o número inválido';end if;
    if k in ('anio','uso_valor') and d->k<>'null'::jsonb and scale(t::numeric)>0 then raise exception 'Ingresá un número entero';end if;
   elsif k='en_catalogo' then
 if jsonb_typeof(d->k) is distinct from 'boolean' then raise exception 'Catálogo inválido';end if;
 elsif k='descripcion_publica' then
 if d->k<>'null'::jsonb and (jsonb_typeof(d->k)<>'string' or length(t)>600) then raise exception 'Descripción pública inválida';end if;
 elsif k='extras' then
    if jsonb_typeof(d->k)<>'array' or jsonb_array_length(d->k)>50 or exists(select 1 from jsonb_array_elements(d->k) x where jsonb_typeof(x)<>'string' or length(x#>>'{}')>40) then raise exception 'Extras inválidos';end if;
   else
    if d->k<>'null'::jsonb and (jsonb_typeof(d->k)<>'string' or length(t)>case k when 'observaciones' then 2000 when 'dueno_nombre' then 100 when 'modelo' then 60 when 'papeles' then 60 when 'dueno_telefono' then 30 when 'color' then 30 when 'tour_url' then 300 else 40 end) then raise exception 'Texto inválido';end if;
   end if;
  end loop;
  if d->>'acuerdo_hasta'='' then d:=jsonb_set(d,'{acuerdo_hasta}','null');end if;
  v:=jsonb_populate_record(v,d);v.en_catalogo:=coalesce(v.en_catalogo,true); -- catalogo_campos_v1
  if nullif(trim(v.marca),'') is null or nullif(trim(v.modelo),'') is null or v.precio is null then raise exception 'Faltan marca, modelo o precio';end if;
  if v.condicion is null or v.condicion not in ('usado','nuevo') or v.tipo is null or v.tipo !~ '^[A-Z0-9]{1,10}$' or v.propiedad is null or v.propiedad not in ('propio','consignacion') or v.moneda is null or v.moneda not in ('USD','ARS') then raise exception 'Datos de vehículo inválidos';end if;
  if v.anio is not null and (v.anio<1970 or v.anio>extract(year from hoy)+1) then raise exception 'Año fuera de rango';end if;
  if v.uso_valor>9999999 or v.comision_tipo='porcentaje' and v.comision_valor>100 then raise exception 'Uso o comisión inválidos';end if;
  if v.propiedad='consignacion' then
   if nullif(trim(v.dueno_nombre),'') is null then raise exception 'Falta el nombre del dueño';end if;
   v.origen:=null;
  else
   v.dueno_nombre:=null;v.dueno_telefono:=null;v.precio_minimo:=null;v.comision_tipo:=null;v.comision_valor:=null;v.acuerdo_hasta:=null;
  end if;
  v.tour_url:=nullif(trim(v.tour_url),'');if v.tour_url is not null and v.tour_url !~* '^https://[^ ]+$' then raise exception 'El link del tour debe empezar con https://';end if;v.uso_unidad:=nullif(v.uso_unidad,'');v.chasis:=nullif(trim(v.chasis),'');v.comision_tipo:=nullif(v.comision_tipo,'');
  v.extras:=coalesce(v.extras,'{}');v.actualizado_en:=now();
  if p_accion='crear' then
   update public.ventas_control set ultimo=ultimo+1 where singleton returning ultimo into num;
   v.codigo:='V-'||num;v.estado:='disponible';v.fecha_ingreso:=hoy;v.creado_por:=nombre;
   insert into public.ventas_vehiculos select (v).*;
   tipo_mov:='ingreso';titulo:='Ingresó al stock';
  else
   if v.precio is distinct from viejo.precio or v.moneda is distinct from viejo.moneda then
    tipo_mov:='precio';titulo:='Precio cambiado a '||v.moneda||' '||v.precio;detalle:='antes '||viejo.moneda||' '||viejo.precio;
   end if;
   update public.ventas_vehiculos set
    condicion=v.condicion,tipo=v.tipo,marca=v.marca,modelo=v.modelo,anio=v.anio,color=v.color,uso_valor=v.uso_valor,uso_unidad=nullif(v.uso_unidad,''),
    chasis=v.chasis,motor=v.motor,extras=v.extras,papeles=v.papeles,ubicacion=v.ubicacion,observaciones=v.observaciones,en_catalogo=v.en_catalogo,descripcion_publica=v.descripcion_publica,
    propiedad=v.propiedad,origen=v.origen,dueno_nombre=v.dueno_nombre,dueno_telefono=v.dueno_telefono,precio_minimo=v.precio_minimo,
    comision_tipo=nullif(v.comision_tipo,''),comision_valor=v.comision_valor,acuerdo_hasta=v.acuerdo_hasta,moneda=v.moneda,costo=v.costo,precio=v.precio,tour_url=v.tour_url,actualizado_en=now() where codigo=v.codigo;
  end if;
 elsif p_accion in ('reservar','cancelarReserva','vender','reabrir') then
  if p_accion='reservar' then
   if v.estado<>'disponible' then raise exception 'El vehículo no está disponible';end if;
   if jsonb_typeof(d->'cliente') is distinct from 'string' or
     (d ? 'telefono' and d->'telefono'<>'null' and jsonb_typeof(d->'telefono')<>'string') or
     (d ? 'vence' and d->'vence'<>'null' and jsonb_typeof(d->'vence')<>'string') then raise exception 'Datos de reserva inválidos';end if;
   if exists(select 1 from jsonb_object_keys(d) x where x not in ('cliente','telefono','sena','vence')) or nullif(trim(d->>'cliente'),'') is null or length(d->>'cliente')>100 or length(d->>'telefono')>30 or jsonb_typeof(d->'sena') is distinct from 'number' or (d->>'sena')::numeric<0 or (d->>'sena')::numeric>999999999999999 then raise exception 'Datos de reserva inválidos';end if;
   if nullif(d->>'vence','') is not null and (d->>'vence' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or (d->>'vence')::date<hoy) then raise exception 'Revisá la fecha de vencimiento';end if;
   if scale((d->>'sena')::numeric)>2 then raise exception 'La seña admite hasta dos decimales';end if;
   v.estado:='reservado';v.reserva:=d||jsonb_build_object('fecha',hoy);tipo_mov:='reserva';titulo:='Vehículo reservado';
  elsif p_accion='cancelarReserva' then
   if v.estado<>'reservado' then raise exception 'El vehículo no está reservado';end if;
   v.estado:='disponible';v.reserva:=null;tipo_mov:='reserva';titulo:='Reserva liberada';
  elsif p_accion='vender' then
   if v.estado not in ('disponible','reservado') then raise exception 'El vehículo ya está vendido';end if;
   if jsonb_typeof(d->'comprador') is distinct from 'string' or jsonb_typeof(d->'fecha') is distinct from 'string' or
     exists(select 1 from jsonb_each(d) x where key in ('telefono','forma_pago','permuta') and value<>'null' and jsonb_typeof(value)<>'string') then raise exception 'Datos de venta inválidos';end if;
   if exists(select 1 from jsonb_object_keys(d) x where x not in ('precio_final','comprador','telefono','forma_pago','permuta','fecha')) or nullif(trim(d->>'comprador'),'') is null or length(d->>'comprador')>100 or length(d->>'telefono')>30 or length(d->>'permuta')>100 or length(d->>'forma_pago')>60 or jsonb_typeof(d->'precio_final') is distinct from 'number' or (d->>'precio_final')::numeric<0 or (d->>'precio_final')::numeric>999999999999999 then raise exception 'Datos de venta inválidos';end if;
   if nullif(d->>'fecha','') is null or d->>'fecha' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or (d->>'fecha')::date>hoy or (d->>'fecha')::date<v.fecha_ingreso then raise exception 'Fecha de venta inválida';end if;
   if scale((d->>'precio_final')::numeric)>2 or nullif(d->>'forma_pago','') is not null and d->>'forma_pago' not in ('contado','transferencia','financiado') then raise exception 'Datos de venta inválidos';end if;
   v.estado:='vendido';v.venta:=d;v.reserva:=null;tipo_mov:='venta';titulo:='Vehículo vendido';
  else
   if v.estado<>'vendido' then raise exception 'El vehículo no está vendido';end if;
   v.estado:='disponible';v.venta:=null;tipo_mov:='venta';titulo:='Volvió a estar disponible';
  end if;
  update public.ventas_vehiculos set estado=v.estado,reserva=v.reserva,venta=v.venta,actualizado_en=now() where codigo=v.codigo;
 else
  if p_accion='subirFoto' then
   if (select count(*) from public.ventas_fotos where codigo=v.codigo)>=10 then raise exception 'Máximo 10 fotos por vehículo';end if;
   t:=encode(sha256(convert_to(actor,'UTF8')),'hex')||'/'||p_id::text||'.'||(d->>'extension');
   if d->>'extension' is null or d->>'extension' not in ('jpg','png','webp') or not exists(select 1 from storage.objects where bucket_id='ventas-fotos' and name=t) then raise exception 'Foto no disponible';end if;
   select coalesce(max(fv.orden),-1)+1 into orden from public.ventas_fotos fv where codigo=v.codigo;
   insert into public.ventas_fotos(id,codigo,ruta,orden) values(p_id,v.codigo,t,orden);
   titulo:='Foto agregada';
  elsif p_accion='quitarFoto' then
   delete from public.ventas_fotos where id=(d->>'fotoId')::uuid and codigo=v.codigo;
   if not found then raise exception 'Foto no encontrada';end if;titulo:='Foto quitada';
  else
   if jsonb_typeof(d->'fotos') is distinct from 'array' or jsonb_array_length(d->'fotos')<>(select count(*) from public.ventas_fotos where codigo=v.codigo)
    or exists(select 1 from jsonb_array_elements_text(d->'fotos') x where not exists(select 1 from public.ventas_fotos where id::text=x and codigo=v.codigo))
    or (select count(distinct x) from jsonb_array_elements_text(d->'fotos') x)<>jsonb_array_length(d->'fotos') then raise exception 'Orden de fotos inválido';end if;
   update public.ventas_fotos vf set orden=a.n-1 from jsonb_array_elements_text(d->'fotos') with ordinality a(id,n) where vf.id::text=a.id and vf.codigo=v.codigo;
   titulo:='Fotos ordenadas';
  end if;
  update public.ventas_vehiculos set actualizado_en=now() where codigo=v.codigo;
 end if;
 insert into public.ventas_movimientos(codigo,tipo,titulo,detalle,empleado,operacion_id) values(v.codigo,tipo_mov,titulo,detalle,nombre,p_id);
 if p_accion='subirFoto' then r:=jsonb_build_object('ok',true,'foto',(select jsonb_build_object('id',id,'ruta',ruta) from public.ventas_fotos where id=p_id));
 else r:=jsonb_build_object('ok',true,'vehiculo',public.ventas_ficha_app(v.codigo,es_admin));end if;
 update public.ventas_operaciones set codigo=v.codigo,resultado=r where id=p_id;
 return r;
exception when unique_violation then raise exception 'Ya existe un vehículo con ese chasis';
 when data_exception or check_violation or not_null_violation then raise exception 'Datos inválidos. Revisá los campos';
end $function$
;

commit;
