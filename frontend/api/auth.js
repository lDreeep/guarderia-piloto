const crypto = require('node:crypto');
const { promisify } = require('node:util');
const { tokenCookie, borrarCookie, guardarCookie, huella } = require('../lib/dispositivo');
const { pedirCuenta: script } = require('../lib/cuentas');

const pbkdf2 = promisify(crypto.pbkdf2);
const ITERACIONES = 600000;

async function claveHash(clave) {
  const sal = crypto.randomBytes(16);
  const hash = await pbkdf2(clave, sal, ITERACIONES, 32, 'sha256');
  return `pbkdf2_sha256$${ITERACIONES}$${sal.toString('base64url')}$${hash.toString('base64url')}`;
}

async function coincideClave(clave, guardada) {
  const partes = /^pbkdf2_sha256\$(\d+)\$([A-Za-z0-9_-]{22})\$([A-Za-z0-9_-]{43})$/.exec(guardada || '');
  if (partes) {
    const iteraciones = Number(partes[1]);
    if (iteraciones !== ITERACIONES) return false;
    const esperada = Buffer.from(partes[3], 'base64url');
    const obtenida = await pbkdf2(clave, Buffer.from(partes[2], 'base64url'), iteraciones, 32, 'sha256');
    return crypto.timingSafeEqual(esperada, obtenida);
  }
  return false;
}

async function sesionDe(req) {
  const token = /^Bearer ([a-f0-9-]{72})$/i.exec(req.headers.authorization || '');
  if (!token) return null;
  const sesion = await script({ action: 'verificarSesion', token: token[1] });
  return sesion.ok ? { ...sesion, token: token[1] } : null;
}

// Las bajas, cambios de rol y de clave revocan sesiones y dispositivos
// dentro de la misma transacción de la base (rpc/cuentas_app_accion).

function claveNuevaValida(clave) {
  return typeof clave === 'string' && clave.length >= 8 && clave.length <= 128;
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método no permitido' });
  const body = req.body || {};
  try {
    if (body.action === 'login') {
      const inicioLogin = Date.now();
      const usuario = String(body.usuario || '').trim();
      const clave = body.clave;
      if (!usuario || usuario.length > 100 || typeof clave !== 'string' || clave.length > 256) {
        return res.status(400).json({ error: 'Usuario o contraseña incorrectos' });
      }
      const perfil = await script({ action: 'prepararLoginAuth', usuario });
      const tiempoPerfil = Date.now() - inicioLogin;
      if (perfil.bloqueado) return res.status(429).json({ error: 'Demasiados intentos. Esperá 15 minutos.' });
      // Una respuesta incompleta o de configuración nunca cuenta como clave incorrecta.
      if ((perfil.ok !== true && perfil.ok !== false) ||
          (perfil.ok === true && (typeof perfil.credencial !== 'string' || !perfil.credencial ||
            typeof perfil.usuario !== 'string' || typeof perfil.activo !== 'boolean'))) {
        throw Object.assign(new Error('Perfil de autenticación incompleto'), { codigo: 'RESPUESTA_CUENTAS' });
      }
      const valida = perfil.ok && perfil.activo && await coincideClave(clave, perfil.credencial);
      const tiempoClave = Date.now() - inicioLogin - tiempoPerfil;
      if (!valida) {
        await script({ action: 'intentosAuth', usuario, resultado: 'fallo' });
        return res.status(401).json({ error: 'Usuario o contraseña incorrectos' });
      }
      const dispositivoNuevo = body.mantenerSesion === true ? crypto.randomBytes(32).toString('hex') : null;
      const dispositivoAnterior = tokenCookie(req);
      const sesion = await script({ action: 'completarLoginAuth', usuario: perfil.usuario, esperado: perfil.credencial,
        ...(typeof body.mantenerSesion === 'boolean' ? {
          mantenerSesion: body.mantenerSesion,
          _dispositivo_hash: dispositivoAnterior ? huella(dispositivoAnterior) : null,
          _dispositivo_nuevo: dispositivoNuevo ? huella(dispositivoNuevo) : null
        } : {}) });
      const tiempoSesion = Date.now() - inicioLogin - tiempoPerfil - tiempoClave;
      if (sesion.bloqueado) return res.status(429).json({ error: 'Demasiados intentos. Esperá 15 minutos.' });
      if (!sesion.ok) return res.status(401).json({ error: 'No se pudo iniciar sesión' });
      if (typeof body.mantenerSesion === 'boolean') {
        if (dispositivoNuevo) guardarCookie(res, dispositivoNuevo, 30 * 24 * 60 * 60);
        else borrarCookie(res);
        sesion.dispositivoProcesado = true;
      }
      res.setHeader('Server-Timing', `perfil;dur=${tiempoPerfil}, clave;dur=${tiempoClave}, ` +
        `sesion;dur=${tiempoSesion}, total;dur=${Date.now() - inicioLogin}`);
      return res.status(200).json(sesion);
    }

    if (body.action === 'cambiarClave') {
      if (typeof body.actual !== 'string' || !claveNuevaValida(body.nueva)) {
        return res.status(400).json({ error: 'La nueva contraseña debe tener entre 8 y 128 caracteres' });
      }
      if (body.nueva === body.actual) {
        return res.status(400).json({ error: 'Elegí una contraseña distinta de la actual' });
      }
      const token = /^Bearer ([a-f0-9-]{72})$/i.exec(req.headers.authorization || '');
      if (!token) return res.status(401).json({ error: 'Sesión vencida', sesionInvalida: true });
      const perfil = await script({ action: 'prepararCambioClaveAuth', token: token[1] });
      if (perfil.sesionInvalida) return res.status(401).json({ error: 'Sesión vencida', sesionInvalida: true });
      if (perfil.ok !== true || typeof perfil.credencial !== 'string' || !perfil.usuario) {
        throw Object.assign(new Error('No se pudo leer la cuenta para cambiar la clave'), { codigo: 'RESPUESTA_CUENTAS' });
      }
      if (!(await coincideClave(body.actual, perfil.credencial))) {
        return res.status(403).json({ error: 'La contraseña actual es incorrecta' });
      }
      const hash = await claveHash(body.nueva);
      let guardado;
      try {
        guardado = await script({ action: 'cambiarClaveYRenovarAuth', usuario: perfil.usuario, token: token[1],
          hash, esperado: perfil.credencial, versionNueva: crypto.randomUUID() });
      } catch (err) {
        // Una respuesta perdida no permite asumir que falló la escritura.
        try {
          const estado = await script({ action: 'confirmarCambioClaveAuth', usuario: perfil.usuario,
            token: token[1], hash, esperado: perfil.credencial });
          if (estado.ok && (estado.credencial === hash || estado.claveActualizada === true)) {
            return res.status(200).json({ ok: true, claveActualizada: true, requiereLogin: true });
          }
          if (estado.ok && (estado.credencial === perfil.credencial || estado.mismaAnterior === true)) {
            return res.status(502).json({ error: 'El cambio no se guardó. Tu contraseña actual sigue vigente.', codigo: 'CAMBIO_NO_GUARDADO' });
          }
        } catch (_) {}
        return res.status(502).json({ error: 'No se pudo confirmar el cambio. Esperá a que se restablezca la conexión antes de volver a intentar.', codigo: 'CAMBIO_SIN_CONFIRMAR' });
      }
      if (guardado.sesionInvalida) return res.status(401).json(guardado);
      if (!guardado.ok) return res.status(409).json({ error: guardado.error || 'No se pudo cambiar la contraseña' });
      return res.status(200).json(guardado);
    }

    const sesion = await sesionDe(req);
    if (!sesion) return res.status(401).json({ error: 'Sesión vencida', sesionInvalida: true });

    if (sesion.rol.toLowerCase() !== 'admin' || sesion.debeCambiar) {
      return res.status(403).json({ error: 'Solo un administrador puede gestionar cuentas' });
    }
    if (body.action === 'listar') {
      const lista = await script({ action: 'listarUsuariosAuth', token: sesion.token });
      return res.status(200).json(lista);
    }
    if (body.action === 'crear') {
      const temporal = crypto.randomBytes(18).toString('base64url');
      const hash = await claveHash(temporal);
      const creado = await script({ action: 'crearUsuarioAuth', token: sesion.token, usuario: body.usuario,
        nombre: body.nombre, rol: body.rol, hash });
      if (!creado.ok) return res.status(400).json({ error: creado.error });
      return res.status(200).json({ ok: true, usuario: creado.usuario, claveTemporal: temporal });
    }
    if (body.action === 'restablecer') {
      const temporal = crypto.randomBytes(18).toString('base64url');
      const hash = await claveHash(temporal);
      const guardado = await script({ action: 'guardarClaveAuth', token: sesion.token, usuario: body.usuario,
        hash, debeCambiar: true });
      if (!guardado.ok) return res.status(400).json({ error: guardado.error });
      return res.status(200).json({ ok: true, claveTemporal: temporal, revocadas: true });
    }
    if (body.action === 'estado') {
      if (body.usuario === sesion.usuario && body.activo === false) {
        return res.status(400).json({ error: 'No podés desactivar tu propia cuenta' });
      }
      const actualizado = await script({ action: 'cambiarEstadoUsuarioAuth',
        token: sesion.token, usuario: body.usuario, activo: body.activo });
      if (!actualizado.ok) return res.status(400).json({ error: actualizado.error });
      return res.status(200).json({ ok: true, revocadas: true });
    }
    if (body.action === 'rol') {
      if (body.usuario === sesion.usuario) {
        return res.status(400).json({ error: 'No podés cambiar tu propio rol' });
      }
      const actualizado = await script({ action: 'cambiarRolUsuarioAuth',
        token: sesion.token, usuario: body.usuario, rol: body.rol });
      if (!actualizado.ok) return res.status(400).json({ error: actualizado.error });
      return res.status(200).json({ ok: true, revocadas: true });
    }
    return res.status(400).json({ error: 'Acción desconocida' });
  } catch (err) {
    const accion = ['login', 'cambiarClave', 'listar', 'crear', 'restablecer',
      'estado', 'rol'].includes(body.action) ? body.action : 'desconocida';
    console.error(`Error de cuentas en ${accion}: ${err.message}`);
    const errores = {
      RESPUESTA_CUENTAS: 'El sistema de cuentas devolvió una respuesta incompleta. No se contó como contraseña incorrecta.'
    };
    return res.status(502).json({ error: errores[err.codigo] || 'No se pudo comunicar con el sistema de cuentas. No se contó como contraseña incorrecta.',
      codigo: err.codigo || 'ERROR_CUENTAS', ...(err.etapa ? { etapa: err.etapa } : {}) });
  }
};
