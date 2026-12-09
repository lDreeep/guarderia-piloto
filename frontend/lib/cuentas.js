const crypto = require('node:crypto');
const { consultar } = require('./temporales');
const ACCIONES = new Set(['prepararLoginAuth','completarLoginAuth','intentosAuth','verificarSesion',
  'prepararCambioClaveAuth','cambiarClaveYRenovarAuth','confirmarCambioClaveAuth','leerUsuarioAuth','listarUsuariosAuth',
  'crearUsuarioAuth','guardarClaveAuth','cambiarEstadoUsuarioAuth','cambiarRolUsuarioAuth','logout','restaurarDispositivo']);
const huella = token => crypto.createHash('sha256').update(token).digest('hex');
async function pedirCuenta(body) {
  if (!ACCIONES.has(body.action)) throw new Error('Acción de cuentas desconocida');
  const { action, secreto, token, ...datos } = body;
  const nuevo = crypto.randomUUID() + crypto.randomUUID();
  // Estos valores proceden siempre del servidor, nunca de campos del navegador.
  datos._token_hash = /^[a-f0-9-]{72}$/i.test(token || '') ? huella(token) : null;
  datos._nuevo_hash = huella(nuevo);
  let respuesta;
  for (let intento = 0; intento < (action === 'cambiarClaveYRenovarAuth' ? 2 : 1); intento++) {
    try { respuesta = await consultar('rpc/cuentas_app_accion', {p_accion:action,p_datos:datos}); break; }
    catch (err) { if (intento === 1 || action !== 'cambiarClaveYRenovarAuth') throw err; }
  }
  if (!respuesta || typeof respuesta.ok !== 'boolean') throw new Error('Respuesta de cuentas incompleta');
  if (respuesta.sesionEmitida) {
    delete respuesta.sesionEmitida;
    respuesta.token = nuevo;
  }
  if (action !== 'restaurarDispositivo') delete respuesta.dispositivoVence;
  return respuesta;
}
// Devuelve la sesión vigente del token o null (vencida, revocada o con
// cambio de clave pendiente).
async function verificarSesion(token) {
  if (!/^[a-f0-9-]{72}$/i.test(token || '')) return null;
  const sesion = await pedirCuenta({ action: 'verificarSesion', token });
  return sesion && sesion.ok === true && sesion.debeCambiar !== true ? sesion : null;
}
module.exports = { ACCIONES, pedirCuenta, huella, verificarSesion };
