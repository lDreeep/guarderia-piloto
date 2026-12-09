const test = require('node:test');
const assert = require('node:assert/strict');

process.env.SUPABASE_URL = 'https://example.supabase.co';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'clave-de-prueba';

const escribir = require('../frontend/api/escribir');
const token = 'a'.repeat(72);
const operacionId = '3f2b8a4e-5c1d-4e7a-9b6f-1a2b3c4d5e6f';

async function pedir(body, authorization = `Bearer ${token}`) {
  const res = {
    headers: {}, statusCode: 200,
    setHeader(n, v) { this.headers[n] = v; },
    status(c) { this.statusCode = c; return this; },
    json(d) { this.body = d; return this; }
  };
  await escribir({ method: 'POST', headers: { authorization }, body }, res);
  return res;
}

async function conSupabase(respuesta, fn) {
  const anterior = global.fetch;
  const llamadas = [];
  global.fetch = async (url, opciones) => {
    llamadas.push({ url: String(url), cuerpo: opciones && opciones.body ? JSON.parse(opciones.body) : null });
    return typeof respuesta === 'function' ? respuesta(url) : respuesta;
  };
  try { return await fn(llamadas); } finally { global.fetch = anterior; }
}
const json = (datos, status = 200) => ({ ok: status < 300, status, json: async () => datos });

test('anular un pago exige sesión', async () => {
  const res = await pedir({ action: 'anularPago', codigo: '1001', operacionId, pagoId: 5 }, '');
  assert.equal(res.statusCode, 401);
});

test('rechaza datos incompletos antes de consultar la base', async () => {
  await conSupabase(json({}), async (llamadas) => {
    for (const malo of [{ pagoId: 0 }, { pagoId: 'x' }, { pagoId: 5, operacionId: 'no-es-uuid' }, { pagoId: 5, codigo: '' }]) {
      const res = await pedir({ action: 'anularPago', codigo: '1001', operacionId, ...malo });
      assert.equal(res.statusCode, 400);
    }
    assert.equal(llamadas.length, 0);
  });
});

test('anula con la sesión del usuario y devuelve la ficha', async () => {
  await conSupabase(json({ ok: true, vehiculo: { codigo: '1001', pagos: [] } }), async (llamadas) => {
    const res = await pedir({ action: 'anularPago', codigo: '1001', operacionId, pagoId: 5 });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body.vehiculo.pagos, []);
    assert.match(llamadas[0].url, /rpc\/anular_pago_sesion$/);
    assert.equal(llamadas[0].cuerpo.p_pago_id, 5);
    assert.equal(llamadas[0].cuerpo.p_codigo, '1001');
    assert.notEqual(llamadas[0].cuerpo.p_token_hash, token, 'no se manda el token, solo su huella');
  });
});

test('un empleado sin permiso recibe 403 y una sesión vencida, 401', async () => {
  await conSupabase(json({ ok: false, sinPermiso: true }), async () => {
    const res = await pedir({ action: 'anularPago', codigo: '1001', operacionId, pagoId: 5 });
    assert.equal(res.statusCode, 403);
  });
  await conSupabase(json({ ok: false, sesionInvalida: true }), async () => {
    const res = await pedir({ action: 'anularPago', codigo: '1001', operacionId, pagoId: 5 });
    assert.equal(res.statusCode, 401);
    assert.equal(res.body.sesionInvalida, true);
  });
});

test('si el pago ya no existe lo avisa sin romper', async () => {
  await conSupabase(json({ message: 'Pago no encontrado', code: 'P0001' }, 400), async () => {
    const res = await pedir({ action: 'anularPago', codigo: '1001', operacionId, pagoId: 5 });
    assert.equal(res.statusCode, 404);
    assert.match(res.body.error, /ya no existe/);
  });
});
