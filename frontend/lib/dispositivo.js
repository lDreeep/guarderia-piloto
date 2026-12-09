const crypto = require('node:crypto');
const { solicitar } = require('./supabase');

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const COOKIE = '__Host-guarderia-dispositivo';

function tokenCookie(req) {
  const linea = req.headers.cookie || '';
  const entrada = linea.split(';').map((parte) => parte.trim())
    .find((parte) => parte.startsWith(COOKIE + '='));
  const token = entrada && entrada.slice(COOKIE.length + 1);
  return /^[a-f0-9]{64}$/.test(token || '') ? token : null;
}

function guardarCookie(res, token, segundos) {
  res.setHeader('Set-Cookie', `${COOKIE}=${token}; Max-Age=${segundos}; Path=/; Secure; HttpOnly; SameSite=Strict`);
}

function borrarCookie(res) {
  guardarCookie(res, '', 0);
}

function huella(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

async function base(ruta, metodo = 'GET', body, prefer = 'return=representation') {
  return solicitar(ruta, { metodo, datos: body, prefer, timeoutMs: 10000,
    config: { url: SUPABASE_URL, key: SUPABASE_SERVICE_ROLE_KEY },
    errorPublico: 'No se pudo consultar la base de datos' });
}

module.exports = { tokenCookie, guardarCookie, borrarCookie, huella, base };
