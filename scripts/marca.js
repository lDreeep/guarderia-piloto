#!/usr/bin/env node
// Aplica marca.json a la app: nombre, colores, ubicaciones, tipos de vehículo,
// modos de contrato y datos de Ventas.
// Uso: npm run marca   (después de editar marca.json)
//
// Genera o actualiza:
//   frontend/marca.js        datos públicos para la página (window.MARCA)
//   frontend/marca.css       colores
//   frontend/lib/marca.json  datos para el servidor (catálogo de Ventas)
//   frontend/manifest.json   nombre y color del ícono instalado
//   frontend/index.html y frontend/catalogo/index.html: título y color
const fs = require('node:fs');
const path = require('node:path');

const raiz = path.join(__dirname, '..');
const front = path.join(raiz, 'frontend');
const leer = (p) => fs.readFileSync(path.join(raiz, p), 'utf8');
const escribir = (p, texto) => fs.writeFileSync(path.join(raiz, p), texto);

function fallar(mensaje) {
  console.error(`\n✗ marca.json: ${mensaje}\n`);
  process.exit(1);
}

let m;
try { m = JSON.parse(leer('marca.json')); }
catch (e) { fallar(`no se pudo leer (${e.message}). Revisá comas y comillas.`); }

const texto = (v, campo, max = 80) => {
  if (typeof v !== 'string' || !v.trim() || v.length > max) fallar(`"${campo}" tiene que ser un texto de hasta ${max} letras.`);
  return v.trim();
};
const color = (v, campo) => {
  if (!/^#[0-9a-fA-F]{6}$/.test(v || '')) fallar(`"${campo}" tiene que ser un color como #0777b9.`);
  return v.toLowerCase();
};
const link = (v, campo) => {
  if (v === undefined || v === '') return '';
  if (typeof v !== 'string' || !/^https:\/\/\S+$/.test(v)) fallar(`"${campo}" tiene que empezar con https:// (o quedar vacío).`);
  return v;
};
const telefono = (v, campo) => {
  if (v === undefined || v === '') return '';
  if (!/^\d{8,15}$/.test(String(v))) fallar(`"${campo}" tiene que ser solo números con código de país, ej. 5492257123456.`);
  return String(v);
};

const marca = {
  nombre: texto(m.nombre, 'nombre'),
  nombreCorto: texto(m.nombreCorto, 'nombreCorto', 20),
  ciudad: texto(m.ciudad, 'ciudad', 40),
  provincia: texto(m.provincia, 'provincia', 40),
  horarioCierre: texto(m.horarioCierre, 'horarioCierre', 20)
};
const c = m.colores || {};
const colores = {
  principal: color(c.principal, 'colores.principal'),
  oscuro: color(c.oscuro, 'colores.oscuro'),
  claro: color(c.claro, 'colores.claro'),
  paraModoOscuro: color(c.paraModoOscuro, 'colores.paraModoOscuro'),
  fondoOscuro: color(c.fondoOscuro, 'colores.fondoOscuro')
};
if (!Array.isArray(m.ubicaciones) || !m.ubicaciones.length || m.ubicaciones.length > 30) {
  fallar('"ubicaciones" tiene que ser una lista, ej. ["Galpón 1", "Taller"].');
}
const ubicaciones = m.ubicaciones.map((u, i) => texto(u, `ubicaciones[${i}]`, 40));

// Valores por defecto para los marca.json de clientes instalados antes de que
// existieran estos campos: así siguen funcionando igual que antes.
const TIPOS_DEFECTO = [
  { codigo: 'UTV', nombre: 'UTV', plural: 'UTV', imagen: 'utv' },
  { codigo: 'ATV', nombre: 'Cuatriciclo', plural: 'Cuatriciclos', imagen: 'atv' },
  { codigo: 'MX', nombre: 'Moto', plural: 'Motos', imagen: 'mx' }
];
const MODOS_DEFECTO = ['Mensual', 'Semestral', 'Anual'];
const UBICACIONES_VENTAS_DEFECTO = ['Salón', 'Depósito', 'Taller'];

const listaTextos = (lista, campo, max) => {
  if (!Array.isArray(lista) || !lista.length || lista.length > 30) fallar(`"${campo}" tiene que ser una lista de 1 a 30 textos.`);
  const salida = lista.map((u, i) => texto(u, `${campo}[${i}]`, max));
  if (new Set(salida.map((x) => x.toLowerCase())).size !== salida.length) fallar(`"${campo}" tiene valores repetidos.`);
  return salida;
};

const tiposCrudos = m.tipos === undefined ? TIPOS_DEFECTO : m.tipos;
if (!Array.isArray(tiposCrudos) || !tiposCrudos.length || tiposCrudos.length > 12) {
  fallar('"tipos" tiene que ser una lista de 1 a 12 tipos, ej. [{ "codigo": "UTV", "nombre": "UTV", "plural": "UTV" }].');
}
const tipos = tiposCrudos.map((t, i) => {
  const campo = `tipos[${i}]`;
  if (!t || typeof t !== 'object') fallar(`"${campo}" tiene que tener codigo, nombre y plural.`);
  // El código es lo que se guarda en la base: corto, sin espacios ni acentos.
  if (typeof t.codigo !== 'string' || !/^[A-Z0-9]{1,10}$/.test(t.codigo)) {
    fallar(`"${campo}.codigo" tiene que ser de 1 a 10 letras MAYÚSCULAS o números, sin espacios ni acentos (ej. UTV).`);
  }
  const imagen = t.imagen === undefined || t.imagen === '' ? '' : t.imagen;
  if (imagen && !/^[a-z0-9-]{1,40}$/.test(imagen)) fallar(`"${campo}.imagen" tiene que ser el nombre de un archivo de frontend/assets/tipos/ sin ".webp" (ej. utv), o quedar vacío.`);
  if (imagen && !fs.existsSync(path.join(front, 'assets', 'tipos', `${imagen}.webp`))) fallar(`no existe frontend/assets/tipos/${imagen}.webp (lo pide "${campo}.imagen").`);
  return { codigo: t.codigo, nombre: texto(t.nombre, `${campo}.nombre`, 30), plural: texto(t.plural || t.nombre, `${campo}.plural`, 30), imagen };
});
if (new Set(tipos.map((t) => t.codigo)).size !== tipos.length) fallar('"tipos" tiene códigos repetidos.');

const modosContrato = listaTextos(m.modosContrato === undefined ? MODOS_DEFECTO : m.modosContrato, 'modosContrato', 30);
const v = m.ventas || {};
if (typeof v.activado !== 'boolean') fallar('"ventas.activado" tiene que ser true o false.');
if (!Array.isArray(v.vendedores || [])) fallar('"ventas.vendedores" tiene que ser una lista.');
const ventas = {
  activado: v.activado,
  ubicaciones: listaTextos(v.ubicaciones === undefined ? UBICACIONES_VENTAS_DEFECTO : v.ubicaciones, 'ventas.ubicaciones', 40),
  whatsapp: telefono(v.whatsapp, 'ventas.whatsapp'),
  vendedores: (v.vendedores || []).map((x, i) => ({
    nombre: texto(x && x.nombre, `ventas.vendedores[${i}].nombre`, 60),
    whatsapp: telefono(x && x.whatsapp, `ventas.vendedores[${i}].whatsapp`),
    foto: ''
  })),
  instagram: link(v.instagram, 'ventas.instagram'),
  mapa: link(v.mapa, 'ventas.mapa'),
  tourLocal: link(v.tourLocal, 'ventas.tourLocal')
};

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ');
const aviso = 'Generado por `npm run marca` a partir de marca.json. No editar a mano.';

// ---------- Página: datos públicos
const publico = { ...marca, ubicaciones, tipos, modosContrato,
  ventas: { activado: ventas.activado, ubicaciones: ventas.ubicaciones, instagram: ventas.instagram, mapa: ventas.mapa, tourLocal: ventas.tourLocal } };
escribir('frontend/marca.js', `// ${aviso}
window.MARCA = Object.freeze(${JSON.stringify(publico, null, 2)});

// Completa en la página los textos y listas que dependen de la marca.
(function () {
  const M = window.MARCA;
  document.querySelectorAll('[data-marca="nombre"]').forEach((el) => { el.textContent = M.nombre; });
  document.querySelectorAll('[data-marca="ciudad"]').forEach((el) => { el.textContent = M.ciudad + ', ' + M.provincia; });
  document.querySelectorAll('img[data-marca-alt]').forEach((el) => { el.alt = M.nombre; });
  document.querySelectorAll('select[data-marca="ubicaciones"]').forEach((sel) => {
    M.ubicaciones.forEach((u) => sel.add(new Option(u, u)));
  });
  document.querySelectorAll('select[data-marca="tipos"]').forEach((sel) => {
    // En la app interna se muestra el código (corto, entra en el selector); el catálogo usa el nombre.
    M.tipos.forEach((t) => sel.add(new Option(t.codigo, t.codigo)));
  });
  document.querySelectorAll('select[data-marca="modos"]').forEach((sel) => {
    M.modosContrato.forEach((x) => sel.add(new Option(x, x)));
  });
  document.querySelectorAll('datalist[data-marca="ubicaciones-ventas"]').forEach((lista) => {
    M.ventas.ubicaciones.forEach((u) => lista.appendChild(new Option(u)));
  });
  if (!M.ventas.activado) {
    document.documentElement.classList.add('sin-ventas');
    // Las opciones de una lista no se pueden ocultar con CSS en todos los celulares.
    document.querySelectorAll('option[data-solo-ventas]').forEach((op) => op.remove());
  }
})();
`);

// ---------- Colores
escribir('frontend/marca.css', `/* ${aviso} */
:root {
  --azul: ${colores.principal};
  --azul-oscuro: ${colores.oscuro};
  --azul-claro: ${colores.claro};
  --azul-rgb: ${rgb(colores.principal)};
  --azul-modo-oscuro: ${colores.paraModoOscuro};
  --azul-tinta: ${colores.fondoOscuro};
}
.sin-ventas [data-solo-ventas] { display: none !important; }
/* Flechita de las listas desplegables (no admite variables). */
.grupo .fila select {
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23${colores.principal.slice(1)}' stroke-width='2.4'%3E%3Cpath d='m9 6 6 6-6 6'/%3E%3C/svg%3E");
}
`);

// ---------- Servidor
escribir('frontend/lib/marca.json', JSON.stringify({
  _aviso: aviso,
  nombre: marca.nombre, nombreCorto: marca.nombreCorto, ciudad: marca.ciudad,
  tipos: tipos.map((t) => ({ codigo: t.codigo, nombre: t.nombre })),
  ventas: { activado: ventas.activado, whatsapp: ventas.whatsapp, vendedores: ventas.vendedores }
}, null, 2) + '\n');

// ---------- Manifest (ícono instalado en el celular)
const manifest = JSON.parse(leer('frontend/manifest.json'));
Object.assign(manifest, { name: marca.nombreCorto, short_name: marca.nombreCorto,
  theme_color: colores.principal, background_color: colores.fondoOscuro,
  description: `Guardería de vehículos de ${marca.nombre}` });
escribir('frontend/manifest.json', JSON.stringify(manifest, null, 2) + '\n');

// ---------- HTML
function reemplazar(archivo, cambios) {
  let html = leer(archivo);
  for (const [patron, nuevo] of cambios) {
    if (!patron.test(html)) fallar(`no se encontró ${patron} en ${archivo}`);
    html = html.replace(patron, nuevo);
  }
  escribir(archivo, html);
}
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
reemplazar('frontend/index.html', [
  [/<title>[^<]*<\/title>/, `<title>${esc(marca.nombreCorto)}</title>`],
  [/<meta name="theme-color" content="[^"]*" \/>/, `<meta name="theme-color" content="${colores.principal}" />`],
  [/<meta name="apple-mobile-web-app-title" content="[^"]*" \/>/, `<meta name="apple-mobile-web-app-title" content="${esc(marca.nombreCorto)}" />`]
]);
reemplazar('frontend/catalogo/index.html', [
  [/<title>[^<]*<\/title>/, `<title>Vehículos disponibles · ${esc(marca.nombre)}</title>`],
  [/<meta name="description" content="[^"]*" \/>/, `<meta name="description" content="Stock de vehículos de ${esc(marca.nombre)}." />`],
  [/<meta name="theme-color" content="[^"]*" \/>/, `<meta name="theme-color" content="${colores.fondoOscuro}" />`]
]);

console.log(`✓ Marca aplicada: ${marca.nombre}${ventas.activado ? ' (con Ventas)' : ' (sin Ventas)'}`);
console.log('  Logos e íconos: reemplazá los archivos de frontend/assets/ (ver INSTALAR_CLIENTE.md).');
