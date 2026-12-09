// Resumen general y de temporales. El token viaja solo como SHA-256; la RPC
// valida cuenta, vencimiento, revocación y versión de contraseña antes de
// consultar los datos.
const { consultar } = require('../lib/temporales');
const { huella } = require('../lib/cuentas');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'GET') return res.status(405).json({ error: 'Método no permitido' });
  const token = /^Bearer ([a-f0-9-]{72})$/i.exec(req.headers.authorization || '');
  if (!token) return res.status(401).json({ error: 'Sesión vencida', sesionInvalida: true });
  const query = req.query || {};
  const temporal = query.tipo === 'temporales';
  if (query.tipo && !temporal) return res.status(400).json({ error: 'Tipo de resumen inválido' });
  const mes = temporal ? String(query.mes || '') : '';
  if (temporal && !/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) {
    return res.status(400).json({ error: 'Mes inválido' });
  }
  res.setHeader('X-Resumen-Fuente', 'supabase');
  const inicio = Date.now();
  try {
    const resultado = await consultar('rpc/resumen_sesion_app', {
      p_token_hash: huella(token[1]), p_tipo: temporal ? 'temporales' : 'general',
      p_mes: temporal ? mes : null
    });
    res.setHeader('Server-Timing', `consulta;dur=${Date.now() - inicio}, total;dur=${Date.now() - inicio}`);
    if (resultado?.ok === false && resultado.sesionInvalida === true) {
      return res.status(401).json({ error: 'Sesión vencida', sesionInvalida: true });
    }
    if (resultado?.sinPermiso) return res.status(403).json({ error: 'No tenés permiso para Guardería' });
    const datos = resultado?.datos;
    if (resultado?.ok !== true || !datos || (temporal ? !Array.isArray(datos.porMes) :
      (!datos.ocupacion || !datos.plata || !datos.avisos || !datos.hoy))) {
      throw new Error('Resumen incompleto');
    }
    res.setHeader('X-Resumen-Desactualizado', '0');
    return res.status(200).json(datos);
  } catch (err) {
    console.error(`Error al cargar resumen ${temporal ? 'temporales:' + mes : 'general'}: ${err.message}`);
    return res.status(502).json({ error: 'No se pudo cargar el resumen. Intentá de nuevo.' });
  }
};
