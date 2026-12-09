// Búsqueda de vehículos. La sesión y la consulta se resuelven en una sola
// llamada a la base (rpc/consultar_sesion_app): sin sesión vigente no
// se devuelve ningún dato.
const { huella } = require('../lib/cuentas');
const { consultar } = require('../lib/temporales');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'GET') return res.status(405).json({ error: 'Método no permitido' });
  const token = /^Bearer ([a-f0-9-]{72})$/i.exec(req.headers.authorization || '');
  if (!token) return res.status(401).json({ error: 'Sesión vencida o inválida', sesionInvalida: true });
  const query = req.query || {};
  if ((query.q !== undefined && (typeof query.q !== 'string' || !query.q.trim() || query.q.length>100)) ||
      (query.desde !== undefined && (typeof query.desde !== 'string' || !/^\d{1,6}$/.test(query.desde) || Number(query.desde)>100000)) ||
      (query.codigo && (typeof query.codigo !== 'string' || query.codigo.length > 40)) ||
      (query.dueno && (typeof query.dueno !== 'string' || query.dueno.length > 100))) {
    return res.status(400).json({ error: 'Búsqueda inválida' });
  }
  if (query.q === undefined && !query.codigo && !query.dueno && !query.recientes && !query.deudores && !query.inicio) {
    return res.status(400).json({ error: 'Falta el parámetro codigo o dueno' });
  }
  const inicio = Date.now();
  try {
    const consulta = Object.fromEntries(['q','desde','codigo','dueno','vivo','inicio','deudores','recientes']
      .filter(k => query[k] !== undefined).map(k => [k, query[k]]));
    // inicio/deudores/recientes son banderas.
    for (const k of ['inicio','deudores','recientes']) if (consulta[k]) consulta[k]='1';
    consulta.excluirTemporales = true;
    const r = await consultar('rpc/consultar_sesion_app', { p_token_hash: huella(token[1]), p_consulta: consulta });
    res.setHeader('Server-Timing', `consulta;dur=${Date.now()-inicio}, total;dur=${Date.now()-inicio}`);
    if (r?.sinPermiso) return res.status(403).json({ error: 'No tenés permiso para Guardería' });
    if (r?.ok===false && r.sesionInvalida===true) return res.status(401).json({ error: 'Sesión vencida o inválida', sesionInvalida: true });
    if (r?.ok!==true || !r.datos || typeof r.datos!=='object' || Array.isArray(r.datos)) throw new Error('Respuesta de búsqueda incompleta');
    return res.status(200).json(r.datos);
  } catch (_) {
    return res.status(502).json({ error: 'No se pudo conectar con la base de datos. Intentá de nuevo.' });
  }
};
