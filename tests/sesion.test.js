const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

process.env.SUPABASE_URL = 'https://example.supabase.co';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'clave-de-prueba';

const sesion = require('../frontend/api/sesion');
const huella = (t) => crypto.createHash('sha256').update(t).digest('hex');
const COOKIE = '__Host-guarderia-dispositivo=';

async function pedir(method, body, cookie, token) {
  const req = { method, body, headers: { cookie: cookie || '', authorization: token ? `Bearer ${token}` : '' } };
  const res = {
    headers: {}, statusCode: 200,
    setHeader(nombre, valor) { this.headers[nombre] = valor; },
    status(codigo) { this.statusCode = codigo; return this; },
    json(datos) { this.body = datos; return this; }
  };
  await sesion(req, res);
  return res;
}

// Simula los dispositivos recordados dentro de rpc/cuentas_app_accion.
function simularDispositivos(dispositivos, versionActual = 'v1') {
  global.fetch = async (url, opciones) => {
    assert.ok(String(url).endsWith('/rpc/cuentas_app_accion'));
    const { p_accion: accion, p_datos: d } = JSON.parse(opciones.body);
    let r;
    if (accion === 'restaurarDispositivo') {
      const fila = dispositivos.get(d._dispositivo_hash);
      dispositivos.delete(d._dispositivo_hash);
      if (!fila || fila.version !== versionActual) r = { ok: false };
      else {
        dispositivos.set(d._dispositivo_nuevo, fila);
        r = { ok: true, sesionEmitida: true, usuario: 'ana', nombre: 'Ana', rol: 'admin',
          dispositivoVence: new Date(Date.now() + 86400000).toISOString() };
      }
    } else if (accion === 'logout') {
      dispositivos.delete(d._dispositivo_hash);
      r = { ok: true };
    } else throw new Error('Acción inesperada ' + accion);
    return { ok: true, status: 200, json: async () => r };
  };
}

test('no restaura un dispositivo sin cookie', async () => {
  const res = await pedir('POST', { action: 'restaurar' });
  assert.equal(res.statusCode, 401);
});

test('la base guarda solo la huella, la cookie rota en cada uso y se puede revocar', async () => {
  const anterior = global.fetch;
  const crudo = 'a'.repeat(64);
  const dispositivos = new Map([[huella(crudo), { usuario: 'ana', version: 'v1' }]]);
  simularDispositivos(dispositivos);
  try {
    const restaurada = await pedir('POST', { action: 'restaurar' }, COOKIE + crudo);
    assert.equal(restaurada.statusCode, 200);
    assert.match(restaurada.body.token, /^[a-f0-9-]{72}$/);
    assert.match(restaurada.headers['Set-Cookie'], /HttpOnly; SameSite=Strict/);
    const nueva = restaurada.headers['Set-Cookie'].split(';')[0];
    assert.notEqual(nueva, COOKIE + crudo);
    assert.equal(dispositivos.has(huella(crudo)), false);
    assert.equal(dispositivos.has(huella(nueva.slice(COOKIE.length))), true);

    // La cookie vieja ya no sirve.
    assert.equal((await pedir('POST', { action: 'restaurar' }, COOKIE + crudo)).statusCode, 401);

    const salida = await pedir('DELETE', null, nueva);
    assert.equal(salida.statusCode, 200);
    assert.equal(dispositivos.size, 0);
    assert.match(salida.headers['Set-Cookie'], /Max-Age=0/);
  } finally { global.fetch = anterior; }
});

test('borra la cookie local aunque falle la revocación remota', async () => {
  const anterior = global.fetch;
  global.fetch = async () => { throw new Error('Sin conexión'); };
  try {
    const res = await pedir('DELETE', null, COOKIE + 'a'.repeat(64));
    assert.equal(res.statusCode, 502);
    assert.match(res.headers['Set-Cookie'], /Max-Age=0/);
  } finally { global.fetch = anterior; }
});

test('rechaza un dispositivo recordado después de cambiar la contraseña', async () => {
  const anterior = global.fetch;
  const crudo = 'b'.repeat(64);
  simularDispositivos(new Map([[huella(crudo), { usuario: 'ana', version: 'v1' }]]), 'v2');
  try {
    const res = await pedir('POST', { action: 'restaurar' }, COOKIE + crudo);
    assert.equal(res.statusCode, 401);
    assert.match(res.headers['Set-Cookie'], /Max-Age=0/);
  } finally { global.fetch = anterior; }
});
