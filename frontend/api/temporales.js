// Vehículos temporales (fichas provisorias con código temp…).
const { consultar } = require('../lib/temporales');
const { huella } = require('../lib/cuentas');
const { guardarConSesion } = require('../lib/operaciones-sesion');
const ACCIONES = ['crearVehiculoTemporal', 'editarVehiculoTemporal', 'cerrarVehiculoTemporal', 'subirFotoTemporal'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  if (!['GET', 'POST'].includes(req.method)) return res.status(405).json({ error: 'Método no permitido' });
  const token = /^Bearer ([a-f0-9-]{72})$/i.exec(req.headers.authorization || '');
  if (!token) return res.status(401).json({ error: 'Sesión vencida', sesionInvalida: true });
  const body = req.body || {};
  if (req.method === 'POST' && !ACCIONES.includes(body.action)) return res.status(400).json({ error: 'Acción desconocida' });
  if (req.method === 'POST' && (!UUID.test(body.operacionId || '') ||
      (body.action !== 'crearVehiculoTemporal' && (typeof body.codigo !== 'string' || !body.codigo || body.codigo.length > 80)))) {
    return res.status(400).json({ error: 'Datos de operación inválidos' });
  }
  const inicio = Date.now();
  try {
    if (req.method === 'POST') {
      const r = await guardarConSesion(body, token[1]);
      res.setHeader('Server-Timing', `consulta;dur=${Date.now()-inicio}, total;dur=${Date.now()-inicio}`);
      return res.status(r.status).json(r.body);
    }
    const r = await consultar('rpc/consultar_sesion_app', { p_token_hash: huella(token[1]), p_consulta: { temporalesActivos: '1' } });
    res.setHeader('Server-Timing', `consulta;dur=${Date.now()-inicio}, total;dur=${Date.now()-inicio}`);
    if (r?.sinPermiso) return res.status(403).json({ error: 'No tenés permiso para Guardería' });
    if (r?.ok===false && r.sesionInvalida===true) return res.status(401).json({ error: 'Sesión vencida', sesionInvalida: true });
    if (r?.ok!==true || !Array.isArray(r.datos?.resultados)) throw new Error('Lista de temporales incompleta');
    return res.status(200).json(r.datos);
  } catch (err) {
    if (err.statusPublico) return res.status(err.statusPublico).json({ error: err.message });
    console.error(`Error de temporales (${Date.now() - inicio} ms): ${err.message}`);
    return res.status(502).json({ error: req.method === 'GET' ? 'No se pudo cargar la lista. Volvé a intentar.'
      : 'No se pudo confirmar el guardado. Volvé a intentar con los mismos datos; el reintento no duplicará esta operación.' });
  }
};
