const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

process.env.SUPABASE_URL = 'https://example.supabase.co';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'clave-de-prueba';

const buscar = require('../frontend/api/buscar');
const token = 'a'.repeat(72);

async function pedir(query, authorization, method = 'GET') {
  const req = { query, method, headers: { authorization } };
  const res = {
    headers: {}, statusCode: 200,
    setHeader(nombre, valor) { this.headers[nombre] = valor; },
    status(codigo) { this.statusCode = codigo; return this; },
    json(datos) { this.body = datos; return this; }
  };
  await buscar(req, res);
  return res;
}

function simular(respuesta) {
  const llamadas = [];
  global.fetch = async (url, opciones = {}) => {
    llamadas.push({ url: String(url), opciones, cuerpo: JSON.parse(opciones.body || 'null') });
    return { ok: true, status: 200, json: async () => respuesta };
  };
  return llamadas;
}

test('rechaza una búsqueda sin sesión antes de consultar la base', async () => {
  const anterior = global.fetch;
  let llamadas = 0;
  global.fetch = async () => { llamadas++; throw new Error('No debería llegar aquí'); };
  try {
    const res = await pedir({ codigo: '1001' });
    assert.equal(res.statusCode, 401);
    assert.equal(res.body.sesionInvalida, true);
    assert.equal(llamadas, 0);
  } finally { global.fetch = anterior; }
});

test('consulta en una sola llamada, con la huella del token y la clave privada', async () => {
  const anterior = global.fetch;
  const llamadas = simular({ ok: true, datos: { codigo: '1001', 'dueño': 'Ana' } });
  try {
    const res = await pedir({ codigo: '1001' }, `Bearer ${token}`);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.codigo, '1001');
    assert.equal(llamadas.length, 1);
    assert.ok(llamadas[0].url.endsWith('/rpc/consultar_sesion_app'));
    assert.equal(llamadas[0].cuerpo.p_token_hash, crypto.createHash('sha256').update(token).digest('hex'));
    assert.equal(llamadas[0].cuerpo.p_consulta.excluirTemporales, true);
    assert.equal(llamadas[0].opciones.headers.apikey, 'clave-de-prueba');
  } finally { global.fetch = anterior; }
});

test('una sesión vencida o con cambio de clave pendiente no devuelve datos', async () => {
  const anterior = global.fetch;
  simular({ ok: false, sesionInvalida: true });
  try {
    const res = await pedir({ dueno: 'ana' }, `Bearer ${token}`);
    assert.equal(res.statusCode, 401);
    assert.equal(res.body.sesionInvalida, true);
  } finally { global.fetch = anterior; }
});

test('el rol ventas no puede buscar en Guardería', async () => {
  const anterior = global.fetch;
  simular({ ok: false, sinPermiso: true });
  try {
    assert.equal((await pedir({ codigo: '1001' }, `Bearer ${token}`)).statusCode, 403);
  } finally { global.fetch = anterior; }
});
