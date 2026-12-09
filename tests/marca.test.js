const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const raiz = path.join(__dirname, '..');
const leer = (p) => fs.readFileSync(path.join(raiz, p), 'utf8');

test('los archivos de marca están al día con marca.json (si falla: npm run marca)', () => {
  const marca = JSON.parse(leer('marca.json'));
  const servidor = JSON.parse(leer('frontend/lib/marca.json'));
  assert.equal(servidor.nombre, marca.nombre);
  assert.equal(servidor.ventas.activado, marca.ventas.activado);
  assert.ok(leer('frontend/marca.css').includes(`--azul: ${marca.colores.principal.toLowerCase()};`));
  assert.ok(leer('frontend/marca.js').includes(JSON.stringify(marca.nombre)));
  assert.equal(JSON.parse(leer('frontend/manifest.json')).short_name, marca.nombreCorto);
});

test('el código no tiene el nombre de otro negocio escrito a mano', () => {
  const archivos = [];
  const recorrer = (dir) => fs.readdirSync(path.join(raiz, dir), { withFileTypes: true }).forEach((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (e.name !== 'assets') recorrer(p); }
    else if (/\.(js|html|css|json)$/.test(e.name)) archivos.push(p);
  });
  recorrer('frontend');
  for (const archivo of archivos) {
    assert.doesNotMatch(leer(archivo), /blueink|pinamar motorsport/i, archivo);
  }
});

test('tipos, modos y ubicaciones de Ventas salen de marca.json y no están fijos en el HTML', () => {
  const marca = JSON.parse(leer('marca.json'));
  const servidor = JSON.parse(leer('frontend/lib/marca.json'));
  const pagina = leer('frontend/marca.js');
  assert.deepEqual(servidor.tipos.map((t) => t.codigo), marca.tipos.map((t) => t.codigo));
  assert.ok(pagina.includes(JSON.stringify(marca.modosContrato[0])));
  assert.ok(pagina.includes(JSON.stringify(marca.ventas.ubicaciones[0])));
  const html = leer('frontend/index.html');
  assert.doesNotMatch(html, /<option value="(UTV|ATV|MX|Mensual|Semestral|Anual|Salón|Depósito)"/);
  assert.doesNotMatch(leer('frontend/catalogo/catalogo.js'), /Cuatriciclo/);
});

test('marca.js usa valores por defecto si un marca.json viejo no trae tipos ni modos', () => {
  const { execFileSync } = require('node:child_process');
  const os = require('node:os');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'marca-'));
  fs.mkdirSync(path.join(tmp, 'scripts'));
  fs.cpSync(path.join(raiz, 'frontend'), path.join(tmp, 'frontend'), { recursive: true });
  fs.copyFileSync(path.join(raiz, 'scripts/marca.js'), path.join(tmp, 'scripts/marca.js'));
  const marca = JSON.parse(leer('marca.json'));
  delete marca.tipos; delete marca.modosContrato; delete marca.ventas.ubicaciones;
  fs.writeFileSync(path.join(tmp, 'marca.json'), JSON.stringify(marca));
  try {
    execFileSync(process.execPath, [path.join(tmp, 'scripts/marca.js')], { stdio: 'pipe' });
    const servidor = JSON.parse(fs.readFileSync(path.join(tmp, 'frontend/lib/marca.json'), 'utf8'));
    assert.deepEqual(servidor.tipos.map((t) => t.codigo), ['UTV', 'ATV', 'MX']);
    const pagina = fs.readFileSync(path.join(tmp, 'frontend/marca.js'), 'utf8');
    assert.ok(pagina.includes('"Semestral"') && pagina.includes('"Depósito"'));
    // Un código con minúsculas o espacios se rechaza con un mensaje claro.
    marca.tipos = [{ codigo: 'utv x', nombre: 'UTV' }];
    fs.writeFileSync(path.join(tmp, 'marca.json'), JSON.stringify(marca));
    assert.throws(() => execFileSync(process.execPath, [path.join(tmp, 'scripts/marca.js')], { stdio: 'pipe' }), /MAYÚSCULAS/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
