const { base } = require('../lib/dispositivo');
const { verificarSesion } = require('../lib/cuentas');
const { storage, urlStorage, UUID } = require('../lib/comprobantes');
const { BUCKET_FOTOS, rutaFoto, rutaReferencia } = require('../lib/fotos');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método no permitido' });
  const token = /^Bearer ([a-f0-9-]{72})$/i.exec(req.headers.authorization || '');
  if (!token) return res.status(401).json({ error: 'Sesión vencida', sesionInvalida: true });
  const body = req.body || {};
  if (!['preparar', 'ver', 'original'].includes(body.action) || !body.codigo || String(body.codigo).length > 80) {
    return res.status(400).json({ error: 'Datos de foto inválidos' });
  }
  try {
    const sesion = await verificarSesion(token[1]);
    if (!sesion) {
      return res.status(401).json({ error: 'Sesión vencida', sesionInvalida: true });
    }
    if (String(sesion.rol || '').toLowerCase() === 'ventas') return res.status(403).json({error:'No tenés permiso para Guardería'});
    const tabla = body.temporal === true ? 'vehiculos_temporales' : 'vehiculos';
    const filas = await base(`${tabla}?codigo=eq.${encodeURIComponent(body.codigo)}&select=codigo,estado,foto_url,foto_original_path${body.temporal === true ? ',situacion' : ''}&limit=1`);
    const v = filas[0];
    if (!v || v.estado === 'baja' || (body.temporal === true && v.situacion !== 'activo')) return res.status(404).json({ error: 'Vehículo no encontrado' });
    if (body.action !== 'preparar') {
      const ruta = body.action === 'original' ? v.foto_original_path || rutaReferencia(v.foto_url) : rutaReferencia(v.foto_url);
      if (!ruta) return res.status(404).json({ error: 'Foto no encontrada' });
      const firmado = await storage(`object/sign/${BUCKET_FOTOS}/${ruta}`, { expiresIn: 600 });
      return res.status(200).json({ url: urlStorage(firmado.signedURL || firmado.signedUrl) });
    }
    const rol = String(sesion.rol || '').trim().toLowerCase();
    if (!UUID.test(body.operacionId || '') || !Number.isInteger(body.tamano) || body.tamano < 1 || body.tamano > 7340032 ||
        (body.conOriginal === true && (!Number.isInteger(body.tamanoOriginal) || body.tamanoOriginal < 1 || body.tamanoOriginal > 7340032))) {
      return res.status(400).json({ error: 'La foto debe ser JPG y pesar menos de 7 MB' });
    }
    const operaciones = await base(`operaciones_app?id=eq.${body.operacionId}&select=accion,codigo&limit=1`);
    if (operaciones.length) {
      if (operaciones[0].accion !== (body.temporal === true ? 'subirFotoTemporal' : 'subirFoto') || operaciones[0].codigo !== body.codigo) {
        return res.status(409).json({ error: 'Identificador de operación reutilizado' });
      }
      return res.status(200).json({ confirmada: true });
    }
    if (v.foto_url && !['admin', 'guarderia'].includes(rol)) {
      return res.status(403).json({ error: 'No tenés permiso para reemplazar la foto' });
    }
    const clases = body.conOriginal ? ['recorte', 'original'] : ['recorte'];
    const subidas = await Promise.all(clases.map(async (clase) => {
      const ruta = rutaFoto(sesion.usuario, body.operacionId, clase);
      const prefix = ruta.slice(0, ruta.lastIndexOf('/'));
      const archivo = clase + '.jpg';
      const existentes = await storage(`object/list/${BUCKET_FOTOS}`, { prefix, search: archivo, limit: 5 });
      if (existentes.some((o) => o.name === archivo)) return { clase, yaSubido: true };
      const firmado = await storage(`object/upload/sign/${BUCKET_FOTOS}/${ruta}`, {});
      return { clase, url: urlStorage(firmado.url) };
    }));
    return res.status(200).json({ subidas });
  } catch (err) {
    console.error(`Error de foto: ${err.message}`);
    return res.status(502).json({ error: 'No se pudo preparar la foto. Volvé a intentar.' });
  }
};
