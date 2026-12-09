\set ON_ERROR_STOP 1
set role service_role;
select importar_cuentas_app('[{"usuario":"admin","nombre":"Admin","rol":"admin","credencial":"pbkdf2_sha256$600000$AAAAAAAAAAAAAAAAAAAAAA$BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB","activo":true,"debe_cambiar":false,"credencial_version":"v1"},{"usuario":"emp","nombre":"Emple","rol":"empleado","credencial":"pbkdf2_sha256$600000$CCCCCCCCCCCCCCCCCCCCCC$DDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD","activo":true,"debe_cambiar":false,"credencial_version":"v1"}]');
select cuentas_app_accion('completarLoginAuth', jsonb_build_object('usuario','admin','esperado','pbkdf2_sha256$600000$AAAAAAAAAAAAAAAAAAAAAA$BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB','_nuevo_hash',repeat('a',64)))->>'ok' as login_admin;
select cuentas_app_accion('completarLoginAuth', jsonb_build_object('usuario','emp','esperado','pbkdf2_sha256$600000$CCCCCCCCCCCCCCCCCCCCCC$DDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD','_nuevo_hash',repeat('e',64)))->>'ok' as login_emp;
select cuentas_app_accion('verificarSesion', jsonb_build_object('_token_hash',repeat('a',64)))->>'rol' as rol;
-- alta
select (guardar_sesion_app(repeat('a',64),'11111111-1111-4111-8111-111111111111','crearVehiculo',null,
  '{"dueno":"Juan Perez","telefono":"5492257","marca":"Can-Am","modelo":"Maverick","tipo":"UTV","ubicacion":"Taller","valor":50000,"modo":"Mensual"}'))->'vehiculo'->>'codigo' as alta;
-- empleado no puede dar de alta
select guardar_sesion_app(repeat('e',64),'11111111-1111-4111-8111-111111111112','crearVehiculo',null,'{"dueno":"x"}')->>'sinPermiso' as emp_sin_permiso;
-- pago, informe, autorizado, servicio, edición
select guardar_sesion_app(repeat('e',64),'22222222-2222-4222-8222-222222222222','agregarPago','1001','{"monto":20000}')->'vehiculo'->>'monto_adeudado' as saldo;
select guardar_sesion_app(repeat('e',64),'22222222-2222-4222-8222-222222222222','agregarPago','1001','{"monto":20000}')->>'repetida' as reintento_no_duplica;
select guardar_sesion_app(repeat('e',64),'33333333-3333-4333-8333-333333333333','guardar','1001','{"ubicacion":"Taller","estado":"retirado","retirado_por":"Ana","fecha_egreso":"2026-12-04"}')->'vehiculo'->>'estado' as informe;
select guardar_sesion_app(repeat('e',64),'44444444-4444-4444-8444-444444444444','agregarAutorizado','1001','{"nombre":"Ana","dni":"123"}')->>'ok' as autorizado;
select guardar_sesion_app(repeat('e',64),'55555555-5555-4555-8555-555555555555','agregarServicio','1001','{"descripcion":"Cambio de batería"}')->>'ok' as servicio;
select guardar_sesion_app(repeat('a',64),'66666666-6666-4666-8666-666666666666','editarDatosAdmin','1001','{"valor":60000}')->'vehiculo'->>'monto_adeudado' as saldo_editado;
select guardar_sesion_app(repeat('e',64),'77777777-7777-4777-8777-777777777777','subirFoto','1001','{"conOriginal":true}')->'vehiculo'->>'foto_url' like 'sb-foto:%' as foto;
-- búsqueda y resumen
select jsonb_array_length(consultar_sesion_app(repeat('e',64),'{"q":"juan","excluirTemporales":true}')->'datos'->'resultados') as busqueda;
select consultar_sesion_app(repeat('e',64),'{"codigo":"1001"}')->'datos'->>'dueño' as ficha;
select resumen_sesion_app(repeat('e',64),'general')->'datos'->'plata' as resumen;
-- temporales
select guardar_sesion_app(repeat('a',64),'88888888-8888-4888-8888-888888888888','crearVehiculoTemporal',null,'{"dueno":"Turista","marca":"Honda","modelo":"X","tipo":"ATV","estado":"en guarderia","fecha_ingreso":"2026-12-01"}')->'vehiculo'->>'codigo' as temporal;
select jsonb_array_length(consultar_sesion_app(repeat('e',64),'{"temporalesActivos":"1"}')->'datos'->'resultados') as temporales_activos;
select guardar_sesion_app(repeat('a',64),'99999999-9999-4999-8999-999999999999','convertirTemporal','temp01','{"dueno":"Turista","valor":1000,"ubicacion":"Chile"}')->>'temporalConvertido' as convertido;
select resumen_sesion_app(repeat('e',64),'temporales','2026-12')->>'ok' as resumen_temp;
-- anular pago y baja
select anular_pago_sesion(repeat('a',64),'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','1001',(select id from pagos limit 1))->'vehiculo'->>'monto_adeudado' as saldo_anulado;
select guardar_sesion_app(repeat('a',64),'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','eliminarVehiculo','1001','{}')->>'ok' as baja;
select count(*) as despues_baja from jsonb_array_elements(consultar_sesion_app(repeat('e',64),'{"q":"juan","excluirTemporales":true}')->'datos'->'resultados');
-- ventas
select ventas_sesion_app(repeat('a',64),'crear','cccccccc-cccc-4ccc-8ccc-cccccccccccc',null,'{"condicion":"usado","tipo":"UTV","marca":"Polaris","modelo":"RZR","propiedad":"propio","moneda":"USD","precio":15000}')->'vehiculo'->>'codigo' as venta;
select ventas_eliminar_app(repeat('a',64),'dddddddd-dddd-4ddd-8ddd-dddddddddddd','V-101') as venta_eliminada;
-- tipo propio de un cliente (sale de marca.json): la base acepta cualquier código corto
select ventas_sesion_app(repeat('a',64),'crear','eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',null,'{"condicion":"usado","tipo":"MOTO","marca":"Honda","modelo":"XR","propiedad":"propio","moneda":"USD","precio":5000}')->'vehiculo'->>'tipo' as venta_tipo_propio;
-- y rechaza un código con espacios o minúsculas
do $$ begin
  perform ventas_sesion_app(repeat('a',64),'crear','ffffffff-ffff-4fff-8fff-ffffffffffff',null,'{"condicion":"usado","tipo":"moto x","marca":"Honda","modelo":"XR","propiedad":"propio","moneda":"USD","precio":5000}');
  raise exception 'FALLA: aceptó un tipo inválido';
exception when others then
  if sqlerrm like 'FALLA:%' then raise; end if;
  raise notice 'tipo inválido rechazado: %', sqlerrm;
end $$;
-- logout
select cuentas_app_accion('logout', jsonb_build_object('_token_hash',repeat('e',64)))->>'ok' as logout;
select consultar_sesion_app(repeat('e',64),'{"codigo":"1002"}')->>'sesionInvalida' as tras_logout;
reset role;
set role anon;
select resumen_general_app();
