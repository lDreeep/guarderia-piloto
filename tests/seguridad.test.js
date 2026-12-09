const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const raiz = path.join(__dirname, '..');
const leer = (p) => fs.readFileSync(path.join(raiz, p), 'utf8');
const vercel = JSON.parse(leer('frontend/vercel.json'));

function cspDe(ruta) {
  const regla = vercel.headers.find((h) => h.source === ruta);
  assert.ok(regla, `falta la regla de headers para ${ruta}`);
  const csp = regla.headers.find((h) => h.key === 'Content-Security-Policy');
  assert.ok(csp, `falta la CSP en ${ruta}`);
  return Object.fromEntries(csp.value.split(';').map((d) => d.trim().split(/\s+/)).map(([k, ...v]) => [k, v]));
}

test('la app principal tiene CSP estricta (sin código dentro de la página)', () => {
  const csp = cspDe('/((?!api/|catalogo/|stock/|c/).*)');
  assert.deepEqual(csp['script-src'], ["'self'"]);
  assert.deepEqual(csp['object-src'], ["'none'"]);
  assert.deepEqual(csp['frame-ancestors'], ["'none'"]);
  assert.deepEqual(csp['base-uri'], ["'none'"]);
  assert.ok(!csp['style-src'].includes("'unsafe-inline'"));
});

test('la regla de la app no pisa las páginas del catálogo ni la API', () => {
  const re = /^\/((?!api\/|catalogo\/|stock\/|c\/).*)$/;
  for (const p of ['/', '/index.html', '/app.js', '/ventas/ventas.js', '/sw.js']) assert.match(p, re, p);
  for (const p of ['/api/auth', '/catalogo/index.html', '/stock/abc', '/c/abc/V-001']) assert.doesNotMatch(p, re, p);
  for (const ruta of ['/catalogo/:path*', '/c/:path*', '/stock/:path*']) assert.deepEqual(cspDe(ruta)['script-src'], ["'self'"]);
});

test('las páginas no tienen scripts ni eventos escritos dentro del HTML', () => {
  for (const archivo of ['frontend/index.html', 'frontend/catalogo/index.html']) {
    const html = leer(archivo);
    const scripts = html.match(/<script\b[^>]*>/gi) || [];
    for (const s of scripts) assert.match(s, /\bsrc=/, `${archivo}: ${s}`);
    assert.doesNotMatch(html, /\son[a-z]+\s*=/i, `${archivo} tiene un atributo on…=`);
    assert.doesNotMatch(html, /javascript:/i, archivo);
  }
});

test('esc() escapa los caracteres que permiten inyectar HTML', () => {
  const ctx = {};
  vm.runInNewContext(`${leer('frontend/ui/formato.js')}\nthis.esc = esc;`, ctx);
  assert.equal(ctx.esc(`<img src=x onerror="a('b')">&`), '&lt;img src=x onerror=&quot;a(&#39;b&#39;)&quot;&gt;&amp;');
  assert.equal(ctx.esc(null), '');
});
