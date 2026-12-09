// Anular un pago de la guardería (solo admin y guardería; lo decide la base).
// El pago no se borra: pasa a "pagos_anulados" y el saldo se recalcula.
const { consultar } = require('./temporales');
const { huella } = require('./cuentas');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ERRORES = new Set(['Pago no encontrado', 'Vehículo no encontrado', 'Datos de operación inválidos',
  'Identificador de operación reutilizado']);

async function anularPago(res, body, token) {
  const pagoId = Number(body.pagoId);
  if (!UUID.test(body.operacionId || '') || typeof body.codigo !== 'string' || !body.codigo || body.codigo.length > 80 ||
      !Number.isSafeInteger(pagoId) || pagoId <= 0) {
    return res.status(400).json({ error: 'Datos de operación inválidos' });
  }
  try {
    const r = await consultar('rpc/anular_pago_sesion', {
      p_token_hash: huella(token), p_id: body.operacionId.toLowerCase(), p_codigo: body.codigo, p_pago_id: pagoId
    });
    if (r?.sesionInvalida) return res.status(401).json({ error: 'Sesión vencida', sesionInvalida: true });
    if (r?.sinPermiso) return res.status(403).json({ error: 'No tenés permiso para eliminar pagos' });
    if (r?.ok !== true || !r.vehiculo) throw new Error('Respuesta incompleta al anular');
    return res.status(200).json(r);
  } catch (e) {
    if (ERRORES.has(e.message)) return res.status(e.message === 'Pago no encontrado' ? 404 : 400).json({ error: e.message === 'Pago no encontrado'
      ? 'Ese pago ya no existe. Actualizá la ficha para ver los pagos al día.' : e.message });
    console.error(`Error al anular pago (${e.codigo || 'conexión'}): ${e.message}`);
    return res.status(502).json({ error: 'No se pudo confirmar. Volvé a intentar; el reintento no anulará dos veces.' });
  }
}

module.exports = { anularPago };
