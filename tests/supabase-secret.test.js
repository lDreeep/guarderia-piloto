const test = require('node:test');
const assert = require('node:assert/strict');

process.env.SUPABASE_URL = 'https://example.supabase.co';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'sb_secret_clave-de-prueba';

const buscar = require('../frontend/api/buscar');

test('la clave privada nueva se envía solo en apikey', async () => {
  const anterior = global.fetch;
  let headers;
  global.fetch = async (url, opciones) => {
    headers = opciones.headers;
    return { ok: true, status: 200, json: async () => ({ ok: true, datos: { codigo: '1001' } }) };
  };
  try {
    const req = { method: 'GET', query: { codigo: '1001' },
      headers: { authorization: `Bearer ${'a'.repeat(72)}` } };
    const res = {
      statusCode: 200,
      setHeader() {},
      status(code) { this.statusCode = code; return this; },
      json(body) { this.body = body; return this; }
    };
    await buscar(req, res);
    assert.equal(res.statusCode, 200);
    assert.equal(headers.apikey, 'sb_secret_clave-de-prueba');
    assert.equal(headers.Authorization, undefined);
  } finally { global.fetch = anterior; }
});
