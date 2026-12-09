const test = require('node:test');
const assert = require('node:assert/strict');

process.env.SUPABASE_URL = 'https://example.supabase.co';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'clave-de-prueba';
process.env.CATALOGO_SECRETO = 's'.repeat(40);

process.env.VERCEL_PROJECT_PRODUCTION_URL = 'ejemplo.vercel.app';

// Estas pruebas son del catálogo de Ventas: se activa como en marca.json.
const marca = require('../frontend/lib/marca.json');
marca.ventas.activado = true;

const c = require('../frontend/lib/catalogo');
const catalogo = require('../frontend/api/catalogo');
const TOKEN = 'T'.repeat(43);
const HUELLA = c.hash(TOKEN);

function respuesta(datos, status = 200) { return { ok: status < 300, status, json: async () => datos }; }
async function pedir(handler, req) {
  const res = { headers: {}, statusCode: 200, setHeader(n, v) { this.headers[n] = v; }, status(x) { this.statusCode = x; return this; }, json(d) { this.body = d; return this; }, send(d) { this.body = d; return this; } };
  await handler({ headers: {}, ...req }, res);
  return res;
}
// Simula Supabase: la tabla de cortos y las funciones del catálogo.
function conBase(opciones, fn) {
  const anterior = global.fetch; const llamadas = [];
  const tabla = new Map(opciones.cortos || []);
  global.fetch = async (url, init) => {
    const u = String(url); const cuerpo = init && init.body ? JSON.parse(init.body) : null; llamadas.push({ u, cuerpo, metodo: init && init.method });
    if (u.includes('/rest/v1/catalogo_cortos?corto=eq.')) { const k = u.split('corto=eq.')[1].split('&')[0]; return respuesta(tabla.has(k) ? [{ token_hash: tabla.get(k) }] : []); }
    if (u.includes('/rest/v1/catalogo_cortos?on_conflict')) { if (opciones.fallaTabla) return respuesta({ message: 'no existe' }, 404); tabla.set(cuerpo.corto, cuerpo.token_hash); return respuesta([], 201); }
    if (u.includes('/rest/v1/ventas_catalogo_links?activo=is.true')) return respuesta(opciones.fijo ? [{ token_hash: opciones.fijo }] : []);
    if (u.endsWith('/rpc/catalogo_limitar')) return respuesta(opciones.limite === true ? false : true);
    if (u.endsWith('/rpc/catalogo_publico')) return respuesta(cuerpo.p_codigo ? { ok: true, vehiculo: { codigo: cuerpo.p_codigo, fotos: [] }, opciones: {} } : { ok: true, vehiculos: [], opciones: {} });
    if (u.endsWith('/rpc/catalogo_consultar')) return respuesta({ ok: true });
    throw new Error('Llamada inesperada: ' + u);
  };
  return Promise.resolve(fn(llamadas, tabla)).finally(() => { global.fetch = anterior; });
}

test('el código corto es estable, de 10 caracteres válidos y distinto para cada link', () => {
  const a = c.cortoDe(HUELLA);
  assert.match(a, c.RE_CORTO);
  assert.equal(a, c.cortoDe(HUELLA));
  assert.notEqual(a, c.cortoDe(c.hash('otro-' + TOKEN)));
});

test('el corto no se puede deducir del link largo', () => {
  const corto = c.cortoDe(HUELLA);
  assert.ok(!TOKEN.toLowerCase().includes(corto) && !HUELLA.includes(corto));
});

test('al abrir un vehículo con el link largo se informa y registra su link corto', async () => {
  await conBase({}, async (llamadas, tabla) => {
    const res = await pedir(catalogo, { method: 'GET', query: { t: TOKEN, codigo: 'V-101' } });
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.corto, c.cortoDe(HUELLA));
    assert.equal(tabla.get(res.body.corto), HUELLA);
    assert.ok(!JSON.stringify(res.body).includes(TOKEN));
  });
});

test('con el link corto se ve el catálogo usando el link largo guardado', async () => {
  const corto = c.cortoDe(HUELLA);
  await conBase({ cortos: [[corto, HUELLA]] }, async (llamadas) => {
    const res = await pedir(catalogo, { method: 'GET', query: { c: corto, codigo: 'V-101' } });
    assert.equal(res.statusCode, 200);
    const publico = llamadas.find((l) => l.u.endsWith('/rpc/catalogo_publico'));
    assert.equal(publico.cuerpo.p_token_hash, HUELLA);
    assert.equal(publico.cuerpo.p_codigo, 'V-101');
  });
});

test('un corto que no existe se rechaza y cuenta como intento', async () => {
  await conBase({}, async (llamadas) => {
    const res = await pedir(catalogo, { method: 'GET', query: { c: 'abcdefghjk' } });
    assert.equal(res.statusCode, 404);
    assert.equal(res.body.linkInvalido, true);
    assert.ok(llamadas.some((l) => l.u.endsWith('/rpc/catalogo_limitar')));
    assert.ok(!llamadas.some((l) => l.u.endsWith('/rpc/catalogo_publico')));
  });
});

test('probar muchos cortos inexistentes termina bloqueado (429)', async () => {
  await conBase({ limite: true }, async () => {
    const res = await pedir(catalogo, { method: 'GET', query: { c: 'abcdefghjk' } });
    assert.equal(res.statusCode, 429);
  });
});

test('un corto mal formado ni siquiera consulta la base', async () => {
  await conBase({}, async (llamadas) => {
    for (const malo of ['corto', 'ABCDEFGHJK', 'abcdefghi0', 'abcdefghjk1', "ab';drop table"]) {
      const res = await pedir(catalogo, { method: 'GET', query: { c: malo } });
      assert.equal(res.statusCode, 404);
    }
    assert.equal(llamadas.length, 0);
  });
});

test('si la tabla de cortos todavía no existe, el catálogo sigue funcionando sin link corto', async () => {
  await conBase({ fallaTabla: true }, async () => {
    // Un link distinto, que el servidor todavía no tenga registrado.
    const res = await pedir(catalogo, { method: 'GET', query: { t: 'N'.repeat(43), codigo: 'V-101' } });
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.corto, undefined);
  });
});

test('una consulta enviada desde el link corto se guarda con el link correcto', async () => {
  const corto = c.cortoDe(HUELLA);
  await conBase({ cortos: [[corto, HUELLA]] }, async (llamadas) => {
    const res = await pedir(catalogo, { method: 'POST', body: { c: corto, codigo: 'V-101', tipo: 'consulta', nombre: 'Ana Pérez', telefono: '2257 55-1234', mensaje: 'Hola', operacionId: '3f2b8a4e-5c1d-4e7a-9b6f-1a2b3c4d5e6f' } });
    assert.equal(res.statusCode, 200);
    const guardada = llamadas.find((l) => l.u.endsWith('/rpc/catalogo_consultar'));
    assert.equal(guardada.cuerpo.p_token_hash, HUELLA);
  });
});

test('el link largo sigue funcionando como antes', async () => {
  await conBase({}, async (llamadas) => {
    const res = await pedir(catalogo, { method: 'GET', query: { t: TOKEN } });
    assert.equal(res.statusCode, 200);
    assert.equal(llamadas.find((l) => l.u.endsWith('/rpc/catalogo_publico')).cuerpo.p_token_hash, HUELLA);
    const mal = await pedir(catalogo, { method: 'GET', query: { t: 'corto' } });
    assert.equal(mal.statusCode, 404);
  });
});

test('la vista previa de WhatsApp funciona con el link corto y apunta al link corto', async () => {
  const og = require('../frontend/api/og');
  const corto = c.cortoDe(HUELLA);
  await conBase({ cortos: [[corto, HUELLA]] }, async () => {
    const res = await pedir(og, { method: 'GET', query: { c: corto, codigo: 'V-101' } });
    assert.equal(res.statusCode, 200);
    assert.match(res.body, new RegExp(`<meta property="og:url" content="https://[^"]+/c/${corto}/V-101"`));
    assert.ok(!res.body.includes(HUELLA) && !res.body.includes(TOKEN));
  });
});

test('con Ventas desactivado, el catálogo, la vista previa y la API de ventas responden 404', async () => {
  marca.ventas.activado = false;
  try {
    const anterior = global.fetch;
    global.fetch = async () => { throw new Error('No debería consultar la base'); };
    try {
      assert.equal((await pedir(catalogo, { method: 'GET', query: { t: TOKEN } })).statusCode, 404);
      assert.equal((await pedir(require('../frontend/api/og'), { method: 'GET', query: { t: TOKEN, codigo: 'V-101' } })).statusCode, 404);
      const ventas = await pedir(require('../frontend/api/ventas'), { method: 'GET', query: { lista: '1' },
        headers: { authorization: `Bearer ${'a'.repeat(72)}` } });
      assert.equal(ventas.statusCode, 404);
    } finally { global.fetch = anterior; }
  } finally { marca.ventas.activado = true; }
});

test('el catálogo fijo (/catalogo) usa el link activo y la vista previa apunta a /catalogo/<código>', async () => {
  await conBase({ fijo: HUELLA }, async (llamadas) => {
    const res = await pedir(catalogo, { method: 'GET', query: { fijo: '1', codigo: 'V-101' } });
    assert.equal(res.statusCode, 200);
    assert.equal(llamadas.find((l) => l.u.endsWith('/rpc/catalogo_publico')).cuerpo.p_token_hash, HUELLA);
    assert.equal(res.body.corto, undefined);
    const og = await pedir(require('../frontend/api/og'), { method: 'GET', query: { fijo: '1', codigo: 'V-101' } });
    assert.match(og.body, /<meta property="og:url" content="https:\/\/[^"]+\/catalogo\/V-101"/);
    assert.equal(og.headers['X-Robots-Tag'], undefined);
  });
});
