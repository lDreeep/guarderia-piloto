// Escrituras de Guardería (informe, pagos, edición, altas, bajas, fotos).
// La sesión, los permisos y el guardado se resuelven en una sola llamada a la
// base (lib/operaciones-sesion.js). Cada operación trae un id único, así un
// reintento no la duplica.
const { guardarConSesion } = require('../lib/operaciones-sesion');
const { anularPago } = require('../lib/anular-pago');

const ACCIONES = new Set(['agregarAutorizado', 'agregarServicio', 'guardar', 'agregarPago', 'anularPago',
  'editarDatosAdmin', 'crearVehiculo', 'subirFoto', 'eliminarVehiculo']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método no permitido' });
  const body = req.body || {};
  const token = /^Bearer ([a-f0-9-]{72})$/i.exec(req.headers.authorization || '');
  if (!token) return res.status(401).json({ error: 'Sesión vencida', sesionInvalida: true });
  if (!ACCIONES.has(body.action)) return res.status(400).json({ error: 'Acción desconocida' });
  if (body.action === 'anularPago') return anularPago(res, body, token[1]);
  if (!UUID.test(body.operacionId || '') ||
      (body.action !== 'crearVehiculo' && (!body.codigo || String(body.codigo).length > 80))) {
    return res.status(400).json({ error: 'Datos de operación inválidos' });
  }
  const inicio = Date.now();
  try {
    const resultado = await guardarConSesion(body, token[1]);
    res.setHeader('Server-Timing', `consulta;dur=${Date.now() - inicio}, total;dur=${Date.now() - inicio}`);
    return res.status(resultado.status).json(resultado.body);
  } catch (err) {
    if (err.statusPublico) return res.status(err.statusPublico).json({ error: err.message });
    console.error(`Error al guardar ${body.action} (${Date.now() - inicio} ms): ${err.message}`);
    return res.status(502).json({ error: 'No se pudo confirmar el guardado. Volvé a intentar; el reintento no duplicará esta operación.' });
  }
};
