// GET /api/ventas?mlLink=<url>      → datos para precargar el alta de Ventas.
// GET /api/ventas?mlFoto=<id>      → una foto de esa publicación (para que el
//                                     navegador la suba después como las demás).
const { verificarSesion } = require('./cuentas');
const { descargarPagina, parsearPublicacion, descargarFoto } = require('./mercadolibre');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'GET') return res.status(405).json({ error: 'Método no permitido' });
  const token = /^Bearer ([a-f0-9-]{72})$/i.exec(req.headers.authorization || '');
  if (!token) return res.status(401).json({ error: 'Sesión vencida', sesionInvalida: true });
  const q = req.query || {};
  if ((typeof q.mlLink !== 'string') === (typeof q.mlFoto !== 'string')) return res.status(400).json({ error: 'Datos inválidos' });
  try {
    const sesion = await verificarSesion(token[1]);
    if (!sesion) return res.status(401).json({ error: 'Sesión vencida', sesionInvalida: true });
    if (typeof q.mlFoto === 'string') {
      const foto = await descargarFoto(q.mlFoto);
      res.setHeader('Content-Type', foto.tipo);
      return res.status(200).send(foto.bytes);
    }
    const datos = parsearPublicacion(await descargarPagina(q.mlLink));
    return res.status(200).json({ ok: true, vehiculo: datos });
  } catch (e) {
    if (e.statusPublico) return res.status(e.statusPublico).json({ error: e.message });
    return res.status(502).json({ error: 'No se pudo leer la publicación de MercadoLibre. Probá de nuevo o cargalo a mano.' });
  }
};
