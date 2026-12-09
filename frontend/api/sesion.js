// Cierre de sesión y "recordar este dispositivo". La cookie del dispositivo
// es HttpOnly; la base guarda solo su huella y la renueva en cada uso.
const crypto = require('node:crypto');
const { tokenCookie, guardarCookie, borrarCookie, huella } = require('../lib/dispositivo');
const { pedirCuenta } = require('../lib/cuentas');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  const anterior = tokenCookie(req);
  try {
    if (req.method === 'DELETE') {
      const token = /^Bearer ([a-f0-9-]{72})$/i.exec(req.headers.authorization || '');
      // La cookie local se borra aunque la base no responda.
      borrarCookie(res);
      const resultado = await pedirCuenta({ action: 'logout', token: token?.[1],
        _dispositivo_hash: anterior ? huella(anterior) : null });
      return res.status(200).json(resultado);
    }
    if (req.method !== 'POST') return res.status(405).json({ error: 'Método no permitido' });
    const accion = req.body?.action;
    // El login y el cambio de clave ya dejan el dispositivo recordado desde
    // la base; estas acciones solo responden OK para la página.
    if (['refrescarEscritura', 'actualizar', 'recordar'].includes(accion)) return res.status(200).json({ ok: true });
    if (accion !== 'restaurar') return res.status(400).json({ error: 'Acción desconocida' });
    if (!anterior) return res.status(401).json({ error: 'No hay dispositivo recordado' });
    const nuevo = crypto.randomBytes(32).toString('hex');
    const sesion = await pedirCuenta({ action: 'restaurarDispositivo',
      _dispositivo_hash: huella(anterior), _dispositivo_nuevo: huella(nuevo) });
    if (!sesion.ok || !sesion.token) {
      borrarCookie(res);
      return res.status(401).json({ error: 'El dispositivo ya no tiene acceso' });
    }
    const segundos = Math.max(0, Math.floor((Date.parse(sesion.dispositivoVence) - Date.now()) / 1000));
    guardarCookie(res, nuevo, segundos);
    delete sesion.dispositivoVence;
    return res.status(200).json(sesion);
  } catch (err) {
    return res.status(502).json({ error: 'No se pudo verificar el dispositivo' });
  }
};
