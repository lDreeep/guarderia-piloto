const { verificarSesion } = require('../lib/cuentas');
const { base } = require('../lib/dispositivo');
const { BUCKET, rutaComprobante, storage, urlStorage } = require('../lib/comprobantes');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método no permitido' });
  const token = /^Bearer ([a-f0-9-]{72})$/i.exec(req.headers.authorization || '');
  if (!token) return res.status(401).json({ error: 'Sesión vencida', sesionInvalida: true });
  const body = req.body || {};
  if (!['preparar', 'ver'].includes(body.action)) return res.status(400).json({ error: 'Acción inválida' });
  try {
    const sesion = await verificarSesion(token[1]);
    if (!sesion) {
      return res.status(401).json({ error: 'Sesión vencida', sesionInvalida: true });
    }
    if (String(sesion.rol || '').toLowerCase() === 'ventas') return res.status(403).json({error:'No tenés permiso para Guardería'});
    if (body.action === 'ver') {
      if (typeof body.referencia !== 'string' ||
          !/^sb-comprobante:[a-f0-9]{64}\/[a-f0-9-]{36}\.(pdf|jpg|png)$/.test(body.referencia)) {
        return res.status(400).json({ error: 'Comprobante inválido' });
      }
      const pagos = await base(`pagos?comprobante_url=eq.${encodeURIComponent(body.referencia)}&select=id&limit=1`);
      if (!pagos.length) return res.status(404).json({ error: 'Comprobante no encontrado' });
      const ruta = body.referencia.slice('sb-comprobante:'.length);
      const firmado = await storage(`object/sign/${BUCKET}/${ruta}`, { expiresIn: 120 });
      return res.status(200).json({ url: urlStorage(firmado.signedURL || firmado.signedUrl) });
    }
    const ruta = rutaComprobante(sesion.usuario, body.operacionId, body.tipo);
    if (!ruta || !body.codigo || String(body.codigo).length > 80 ||
        !Number.isInteger(body.tamano) || body.tamano < 1 || body.tamano > 10485760) {
      return res.status(400).json({ error: 'El comprobante debe ser PDF, JPG o PNG de hasta 10 MB' });
    }
    const vehiculos = await base(`vehiculos?codigo=eq.${encodeURIComponent(body.codigo)}&select=codigo,estado&limit=1`);
    if (!vehiculos.length || vehiculos[0].estado === 'baja') {
      return res.status(400).json({ error: 'Vehículo no encontrado' });
    }
    // Una ruta por operación. No permite sobrescribir un comprobante confirmado.
    const operaciones = await base(`operaciones_app?id=eq.${body.operacionId}&select=accion,codigo&limit=1`);
    if (operaciones.length) {
      if (operaciones[0].accion !== 'agregarPago' || operaciones[0].codigo !== body.codigo) {
        return res.status(409).json({ error: 'Identificador de operación reutilizado' });
      }
      return res.status(200).json({ confirmada: true });
    }
    const [carpeta, archivo] = ruta.split('/');
    const existentes = await storage(`object/list/${BUCKET}`, { prefix: carpeta, search: archivo, limit: 10 });
    if (existentes.some((objeto) => objeto.name === archivo)) {
      return res.status(200).json({ yaSubido: true });
    }
    const firmado = await storage(`object/upload/sign/${BUCKET}/${ruta}`, {});
    return res.status(200).json({ url: urlStorage(firmado.url) });
  } catch (err) {
    console.error(`Error de comprobante: ${err.message}`);
    return res.status(502).json({ error: 'No se pudo preparar el comprobante. Volvé a intentar.' });
  }
};
