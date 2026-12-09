const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

process.env.SUPABASE_URL = 'https://example.supabase.co';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'clave-de-prueba';

const auth = require('../frontend/api/auth');

function hashClave(clave) {
  const sal = crypto.randomBytes(16);
  const hash = crypto.pbkdf2Sync(clave, sal, 600000, 32, 'sha256');
  return `pbkdf2_sha256$600000$${sal.toString('base64url')}$${hash.toString('base64url')}`;
}

async function pedir(action, body = {}, token = '') {
  const req = { method: 'POST', body: { action, ...body },
    headers: { authorization: token ? `Bearer ${token}` : '' } };
  const res = {
    statusCode: 200, headers: {},
    setHeader(key, value) { this.headers[key] = value; },
    status(code) { this.statusCode = code; return this; },
    json(data) { this.body = data; return this; }
  };
  await auth(req, res);
  return res;
}

// Simula rpc/cuentas_app_accion: la base recibe solo huellas de los tokens.
function simularCuentas(cuentas) {
  const sesiones = new Map();
  global.fetch = async (url, opciones) => {
    assert.ok(String(url).endsWith('/rest/v1/rpc/cuentas_app_accion'), 'solo habla con la base');
    const { p_accion: accion, p_datos: d } = JSON.parse(opciones.body);
    assert.equal(d.token, undefined, 'el token nunca viaja en claro');
    const sesion = sesiones.get(d._token_hash);
    const perfil = sesion && cuentas.get(sesion.usuario);
    const vigente = perfil && sesion.version === perfil.version ? perfil : null;
    const emitir = (u) => {
      sesiones.set(d._nuevo_hash, { usuario: u.usuario, version: u.version });
      return { ok: true, sesionEmitida: true, usuario: u.usuario, nombre: u.nombre, rol: u.rol, debeCambiar: u.debeCambiar };
    };
    let r;
    const u = cuentas.get(d.usuario);
    if (accion === 'prepararLoginAuth') r = u ? { ok: true, activo: u.activo, usuario: u.usuario, credencial: u.credencial } : { ok: false };
    else if (accion === 'intentosAuth') r = { ok: true };
    else if (accion === 'completarLoginAuth') r = u && d.esperado === u.credencial ? emitir(u) : { ok: false };
    else if (accion === 'verificarSesion') {
      r = vigente ? { ok: true, usuario: vigente.usuario, nombre: vigente.nombre, rol: vigente.rol, debeCambiar: vigente.debeCambiar }
        : { ok: false, sesionInvalida: true };
    } else if (accion === 'prepararCambioClaveAuth') {
      r = vigente ? { ok: true, usuario: vigente.usuario, credencial: vigente.credencial } : { ok: false, sesionInvalida: true };
    } else if (accion === 'cambiarClaveYRenovarAuth') {
      if (!vigente || d.esperado !== vigente.credencial) r = { ok: false, sesionInvalida: true };
      else { vigente.credencial = d.hash; vigente.version++; vigente.debeCambiar = false; r = emitir(vigente); }
    } else if (accion === 'listarUsuariosAuth') r = { ok: true, usuarios: [...cuentas.keys()] };
    else throw new Error('Acción inesperada ' + accion);
    return { ok: true, status: 200, json: async () => r };
  };
}

test('login, cambio de clave obligatorio e invalidación de la sesión anterior', async () => {
  const anterior = global.fetch;
  const cuentas = new Map([['ana', { usuario: 'ana', nombre: 'Ana', rol: 'admin',
    credencial: hashClave('clave-inicial'), activo: true, debeCambiar: true, version: 1 }]]);
  simularCuentas(cuentas);
  try {
    assert.equal((await pedir('login', { usuario: 'ana', clave: 'otra' })).statusCode, 401);
    const login = await pedir('login', { usuario: 'ana', clave: 'clave-inicial' });
    assert.equal(login.statusCode, 200);
    assert.match(login.body.token, /^[a-f0-9-]{72}$/);
    assert.equal(login.body.debeCambiar, true);
    // Con el cambio pendiente no puede usar funciones de admin.
    assert.equal((await pedir('listar', {}, login.body.token)).statusCode, 403);

    const cambio = await pedir('cambiarClave', { actual: 'clave-inicial', nueva: 'clave-nueva-1' }, login.body.token);
    assert.equal(cambio.statusCode, 200);
    assert.notEqual(cambio.body.token, login.body.token);
    assert.equal((await pedir('listar', {}, login.body.token)).statusCode, 401);
    assert.equal((await pedir('listar', {}, cambio.body.token)).statusCode, 200);
    assert.equal((await pedir('login', { usuario: 'ana', clave: 'clave-nueva-1' })).statusCode, 200);
  } finally { global.fetch = anterior; }
});

test('una contraseña guardada sin cifrar nunca se acepta', async () => {
  const anterior = global.fetch;
  simularCuentas(new Map([['beto', { usuario: 'beto', nombre: 'Beto', rol: 'empleado',
    credencial: 'texto-plano', activo: true, debeCambiar: false, version: 1 }]]));
  try {
    assert.equal((await pedir('login', { usuario: 'beto', clave: 'texto-plano' })).statusCode, 401);
  } finally { global.fetch = anterior; }
});

test('un empleado de guardería no puede gestionar cuentas', async () => {
  const anterior = global.fetch;
  simularCuentas(new Map([['cami', { usuario: 'cami', nombre: 'Cami', rol: 'guarderia',
    credencial: hashClave('clave-cami'), activo: true, debeCambiar: false, version: 1 }]]));
  try {
    const login = await pedir('login', { usuario: 'cami', clave: 'clave-cami' });
    assert.equal(login.statusCode, 200);
    assert.equal((await pedir('listar', {}, login.body.token)).statusCode, 403);
  } finally { global.fetch = anterior; }
});
