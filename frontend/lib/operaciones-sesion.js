const { consultar } = require('./temporales');
const { huella } = require('./cuentas');
const { TIPOS } = require('./comprobantes');
const EDICION = ['dueño','telefono','marca','modelo','color','tipo','chasis','modo','fecha_inicio','fecha_fin','valor','observaciones'];
const ERRORES = new Set(['Vehículo no encontrado','Nombre o DNI inválido','Descripción inválida',
  'Datos de operación inválidos','Datos de informe inválidos','Datos de pago inválidos','Comprobante no disponible',
  'Datos de vehículo inválidos','Fotos inválidas','Foto no disponible','Temporal no disponible','Datos de temporal inválidos',
  'Datos de baja inválidos']);
function datosOperacion(body) {
  const accion = body.action;
  let campos;
  if (accion === 'eliminarVehiculo') return {};
  if (accion === 'agregarPago') {
    if (!Number.isFinite(body.monto) || body.monto <= 0 || body.monto > 1000000000 || body.comprobanteBase64 ||
      (body.comprobanteTipo && !Object.hasOwn(TIPOS,body.comprobanteTipo))) {
      const e=new Error('Datos de pago inválidos');e.statusPublico=400;throw e;
    }
    return {monto:body.monto,...(body.comprobanteTipo ? {comprobanteTipo:body.comprobanteTipo} : {})};
  }
  if (['subirFoto','subirFotoTemporal'].includes(accion)) return {conOriginal:body.conOriginal===true,usarOriginalActual:body.usarOriginalActual===true};
  if (accion === 'agregarAutorizado') campos=['nombre','dni'];
  else if (accion === 'agregarServicio') campos=['descripcion'];
  else if (['editarDatosAdmin','crearVehiculo'].includes(accion)) campos=[...EDICION,...(accion==='crearVehiculo'?['ubicacion']:[])];
  else if (accion === 'cerrarVehiculoTemporal') campos=['fechaSalida','monto'];
  else if (['crearVehiculoTemporal','editarVehiculoTemporal'].includes(accion)) campos=['dueño','marca','modelo','tipo','estado','fecha_ingreso','observaciones'];
  else campos=['ubicacion','estado','retirado_por','fecha_egreso','fecha_ingreso'];
  return Object.fromEntries(campos.filter(k=>body[k]!==undefined).map(k=>[k==='dueño'?'dueno':k,body[k]]));
}
async function guardarConSesion(body,token) {
  const convertir=body.action==='crearVehiculo' && body.temporalOrigen;
  if (convertir && (typeof body.temporalOrigen!=='string' || body.temporalOrigen.length>80)) {
    const e=new Error('Datos de temporal inválidos');e.statusPublico=400;throw e;
  }
  try {
    const r=await consultar('rpc/guardar_sesion_app',{
      p_token_hash:huella(token),p_id:body.operacionId,
      p_accion:convertir?'convertirTemporal':body.action,
      p_codigo:convertir?body.temporalOrigen:['crearVehiculo','crearVehiculoTemporal'].includes(body.action)?null:body.codigo,
      p_datos:datosOperacion(body)
    });
    if (r?.ok===false && r.sesionInvalida===true) return {status:401,body:{error:'Sesión vencida',sesionInvalida:true}};
    if (r?.ok===false && r.sinPermiso===true) return {status:403,body:{error:'No tenés permiso para esta acción'}};
    if (!r || r.ok!==true || !r.vehiculo) throw new Error('Respuesta incompleta al guardar');
    return {status:200,body:r};
  }catch(e){
    if (ERRORES.has(e.message)) e.statusPublico=400;
    if (['No tenés permiso para reemplazar la foto','Sin permiso para temporales'].includes(e.message)) e.statusPublico=403;
    throw e;
  }
}
module.exports={guardarConSesion};
