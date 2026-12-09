const test = require('node:test');
const assert = require('node:assert/strict');

const ml = require('../frontend/lib/mercadolibre');
const api = require('../frontend/api/ventas');

const HTML = `<html><head>
<script type="application/ld+json">{"@type":"BreadcrumbList","itemListElement":[]}</script>
<script type="application/ld+json">{"name":"Polaris Rzr Pro S 1000 Premium Turbo","offers":{"price":53180,"priceCurrency":"USD"},"brand":"Polaris","color":"Azul","@type":"Vehicle","itemCondition":"https://schema.org/NewCondition"}</script>
</head><body><script>window.__ESTADO__={"pictures":[{"id":"905838-MLA117879777175_092026","alt":"1"},{"id":"876327-MLA97192178576_112025","alt":"2"},{"id":"../../etc","alt":"mala"}],
"specs":[{"id":"Marca","text":"Polaris"},{"id":"Modelo","text":"Rzr Pro S 1000 Premium Turbo"},{"id":"Año","text":"2025"},{"id":"Kilómetros","text":"0 km"}],
"description":{"id":"description","type":"description","state":"VISIBLE","title":"Descripción","content":"Polaris Rzr\\nMotor turbo\\u002F181 CV"}}</script></body></html>`;

test('lee los datos de una publicación de MercadoLibre', () => {
  const d = ml.parsearPublicacion(HTML);
  assert.equal(d.marca, 'Polaris');
  assert.equal(d.modelo, 'Rzr Pro S 1000 Premium Turbo');
  assert.equal(d.anio, 2025);
  assert.equal(d.color, 'Azul');
  assert.equal(d.tipo, 'UTV');
  assert.equal(d.condicion, 'nuevo');
  assert.equal(d.uso_valor, 0);
  assert.equal(d.uso_unidad, 'km');
  assert.equal(d.moneda, 'USD');
  assert.equal(d.precio, 53180);
  assert.equal(d.descripcion_publica, 'Polaris Rzr\nMotor turbo/181 CV');
  assert.deepEqual(d.fotos, ['905838-MLA117879777175_092026', '876327-MLA97192178576_112025']);
});

test('recorta la descripción larga en un renglón completo', () => {
  const larga = Array.from({ length: 40 }, (_, i) => `Renglón número ${i} con algo de texto`).join('\\n');
  const d = ml.parsearPublicacion(HTML.replace('Polaris Rzr\\nMotor turbo\\u002F181 CV', larga));
  assert.ok(d.descripcion_publica.length <= 600);
  assert.match(d.descripcion_publica, /texto$/);
});

test('solo acepta links de MercadoLibre Argentina', () => {
  assert.equal(ml.validarLink('Mirá https://moto.mercadolibre.com.ar/MLA-1-x_JM#a').hostname, 'moto.mercadolibre.com.ar');
  assert.equal(ml.validarLink('https://meli.la/2abc').hostname, 'meli.la');
  for (const malo of ['https://evil.com/MLA-1', 'https://mercadolibre.com.ar.evil.com/', 'javascript:alert(1)', 'hola']) {
    assert.throws(() => ml.validarLink(malo));
  }
});

test('deduce el tipo por el modelo', () => {
  assert.equal(ml.deducirTipo('Sportsman 570'), 'ATV');
  assert.equal(ml.deducirTipo('Maverick X3 RS'), 'UTV');
  assert.equal(ml.deducirTipo('CRF 450R'), 'MX');
  assert.equal(ml.deducirTipo('Algo raro'), '');
});

test('la API pide sesión antes de salir a internet', async () => {
  const anterior = global.fetch;
  let llamadas = 0;
  global.fetch = async () => { llamadas++; throw new Error('No debería llegar aquí'); };
  try {
    const res = {
      headers: {}, setHeader(n, v) { this.headers[n] = v; },
      status(c) { this.statusCode = c; return this; }, json(d) { this.body = d; return this; }
    };
    await api({ method: 'GET', headers: {}, query: { mlLink: 'https://moto.mercadolibre.com.ar/MLA-1' } }, res);
    assert.equal(res.statusCode, 401);
    assert.equal(llamadas, 0);
  } finally { global.fetch = anterior; }
});

test('acepta solo el código de la publicación', () => {
  assert.equal(ml.validarLink('MLA4231924864').href, 'https://moto.mercadolibre.com.ar/MLA-4231924864');
  assert.equal(ml.validarLink(' mla-4231924864 ').href, 'https://moto.mercadolibre.com.ar/MLA-4231924864');
});

test('acepta el número solo, sin MLA', () => {
  assert.equal(ml.validarLink('1665706343').href, 'https://moto.mercadolibre.com.ar/MLA-1665706343');
});
