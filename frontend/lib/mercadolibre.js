// Lee una publicación pública de MercadoLibre (Argentina) y devuelve los datos
// que sirven para precargar el formulario de Ventas. No usa la API oficial
// (pide registrar una app): lee la misma página que ve cualquier navegador.

const HOSTS_ML = /^(?:[a-z0-9-]+\.)*mercadolibre\.com\.ar$/i;
const HOSTS_CORTOS = /^(?:meli\.la|mercadolibre\.com\.ar)$/i;
const ID_FOTO = /^\d{3,9}-ML[A-Z]\d{5,15}_\d{4,8}$/;
const AGENTE = 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Mobile Safari/537.36';
const MAX_HTML = 6 * 1024 * 1024;
const MAX_DESCRIPCION = 600;
const TIPOS = [
  ['ATV', /\b(sportsman|outlander|renegade|scrambler|grizzly|kodiak|rincon|foreman|rubicon|fourtrax|trx|brute force|kfx|raptor|yfz|cforce|alterra|atv|cuatri)/i],
  ['UTV', /\b(rzr|ranger|general|polaris xpedition|maverick|defender|commander|wolverine|viking|rmax|yxz|teryx|krx|mule|pioneer|talon|zforce|uforce|hisun|utv|side ?by ?side)/i],
  ['MX', /\b(sx-?f?|exc|mc|tc|fc|crf|yz|kx|rm-?z|enduro|cross|motocross)\b/i]
];

const MARCAS = ['Polaris', 'Can-Am', 'Can Am', 'CanAm', 'Honda', 'Yamaha', 'Kawasaki', 'Arctic Cat', 'Segway', 'CFMoto', 'CF Moto',
  'KTM', 'Husqvarna', 'GasGas', 'Gas Gas', 'Suzuki', 'Hisun', 'Linhai', 'Odes', 'Beta', 'Sherco', 'TGB', 'Kymco', 'Corven', 'Motomel', 'Zanella', 'Gilera'];
const normalizarTexto = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[\s-]+/g, ' ').trim();

function errorPublico(mensaje, status = 400) {
  const e = new Error(mensaje);
  e.statusPublico = status;
  return e;
}

// Acepta el link copiado del navegador o de "Compartir" en la app de ML.
function validarLink(texto) {
  // También acepta solo el código de la publicación (MLA123… o MLA-123…).
  const codigo = /^\s*(?:MLA-?)?(\d{8,15})\s*$/i.exec(String(texto || ''));
  if (codigo) texto = `https://moto.mercadolibre.com.ar/MLA-${codigo[1]}`;
  const crudo = String(texto || '').trim().match(/https?:\/\/\S+/i);
  if (!crudo || crudo[0].length > 2000) throw errorPublico('Pegá el link completo de la publicación de MercadoLibre.');
  let url;
  try { url = new URL(crudo[0]); } catch (_) { throw errorPublico('El link no es válido.'); }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw errorPublico('El link no es válido.');
  url.protocol = 'https:';
  url.hash = '';
  if (!HOSTS_ML.test(url.hostname) && !HOSTS_CORTOS.test(url.hostname)) {
    throw errorPublico('El link tiene que ser de una publicación de MercadoLibre Argentina.');
  }
  url.username = ''; url.password = ''; url.port = '';
  return url;
}

// Sigue redirecciones a mano para no salir nunca de los dominios de ML.
async function descargarPagina(link) {
  let url = validarLink(link);
  for (let salto = 0; salto < 4; salto++) {
    const resp = await fetch(url, {
      redirect: 'manual',
      headers: { 'User-Agent': AGENTE, 'Accept': 'text/html', 'Accept-Language': 'es-AR,es;q=0.9' },
      signal: AbortSignal.timeout(15000)
    });
    if (resp.status >= 300 && resp.status < 400 && resp.headers.get('location')) {
      url = validarLink(new URL(resp.headers.get('location'), url).href);
      continue;
    }
    if (resp.status === 404) throw errorPublico('Esa publicación no existe o fue eliminada.', 404);
    if (!resp.ok) throw errorPublico('MercadoLibre no dejó leer la publicación. Probá de nuevo en un rato o cargalo a mano.', 502);
    const html = await resp.text();
    if (html.length > MAX_HTML) throw errorPublico('La página de MercadoLibre es demasiado grande.', 502);
    return html;
  }
  throw errorPublico('El link redirige demasiadas veces.', 502);
}

function decodificarJson(texto) {
  try { return JSON.parse(`"${texto}"`); } catch (_) { return ''; }
}

function textoDeAtributo(html, nombre) {
  const re = new RegExp(`"id":"${nombre}","text":"((?:[^"\\\\]|\\\\.){1,200})"`);
  const m = re.exec(html);
  return m ? decodificarJson(m[1]).trim() : '';
}

function datosEstructurados(html) {
  const re = /<script[^>]+type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g;
  let m;
  while ((m = re.exec(html))) {
    try {
      const d = JSON.parse(m[1]);
      if (d && (d.offers || d.brand) && d['@type'] !== 'BreadcrumbList') return d;
    } catch (_) {}
  }
  return {};
}

function fotosDe(html) {
  const inicio = html.indexOf('"pictures":[');
  if (inicio < 0) return [];
  const fin = html.indexOf(']', inicio);
  const ids = [...html.slice(inicio, fin).matchAll(/"id":"([^"]+)"/g)].map((m) => m[1]).filter((id) => ID_FOTO.test(id));
  return [...new Set(ids)];
}

function descripcionDe(html) {
  const m = /"id":"description","type":"description"[^]*?"content":"((?:[^"\\]|\\.)*)"/.exec(html);
  if (!m) return '';
  const texto = decodificarJson(m[1]).replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim();
  if (texto.length <= MAX_DESCRIPCION) return texto;
  // Corta en el último renglón completo para no dejar una frase a medias.
  const corte = texto.slice(0, MAX_DESCRIPCION);
  const ultimo = corte.lastIndexOf('\n');
  return (ultimo > 200 ? corte.slice(0, ultimo) : corte.slice(0, MAX_DESCRIPCION - 1) + '…').trim();
}

// Solo se proponen los tipos que el negocio tiene cargados en marca.json.
const TIPOS_MARCA = new Set((require('./marca.json').tipos || []).map((t) => t.codigo));

function deducirTipo(...textos) {
  const t = textos.join(' ');
  const hallado = TIPOS.find(([codigo, re]) => TIPOS_MARCA.has(codigo) && re.test(t));
  return hallado ? hallado[0] : '';
}

function numero(texto) {
  const n = Number(String(texto || '').replace(/[^\d]/g, ''));
  return Number.isFinite(n) ? n : null;
}

function parsearPublicacion(html) {
  const ld = datosEstructurados(html);
  const oferta = Array.isArray(ld.offers) ? ld.offers[0] || {} : ld.offers || {};
  const titulo = String(ld.name || '').trim();
  const marcaFicha = textoDeAtributo(html, 'Marca') || String(ld.brand && ld.brand.name || ld.brand || '').trim();
  const modeloFicha = textoDeAtributo(html, 'Modelo');
  // Algunas publicaciones no traen "Marca" o "Modelo": se sacan del título.
  const marcaTitulo = MARCAS.find((m) => normalizarTexto(titulo).startsWith(normalizarTexto(m)) ||
    normalizarTexto(modeloFicha).startsWith(normalizarTexto(m)));
  const marca = marcaFicha || marcaTitulo || '';
  const sinMarca = (t) => marca && normalizarTexto(t).startsWith(normalizarTexto(marca)) ? t.slice(marca.length).trim() : t.trim();
  const modelo = sinMarca(modeloFicha) || sinMarca(titulo);
  if (!titulo && !marca && !modelo) throw errorPublico('No se encontraron datos de un vehículo en esa página. ¿Es el link de una publicación?', 422);

  const anio = numero(textoDeAtributo(html, 'Año'));
  const km = textoDeAtributo(html, 'Kilómetros');
  const horas = textoDeAtributo(html, 'Horas') || textoDeAtributo(html, 'Horas de uso');
  const moneda = String(oferta.priceCurrency || '').toUpperCase();
  const precio = Number(oferta.price);
  const condicionLd = String(ld.itemCondition || '');

  const sku = /^MLA-?(\d{6,15})$/i.exec(String(ld.sku || ld.productID || ''));
  return {
    codigo_ml: sku ? `MLA${sku[1]}` : '',
    titulo,
    marca: marca.slice(0, 40),
    modelo: modelo.slice(0, 60),
    anio: anio && anio >= 1970 && anio <= new Date().getFullYear() + 1 ? anio : null,
    color: String(ld.color || textoDeAtributo(html, 'Color') || '').slice(0, 30),
    tipo: deducirTipo(modelo, titulo),
    // Se toma como 0 km por defecto; se respeta si ML dice otra cosa.
    condicion: /UsedCondition/i.test(condicionLd) ? 'usado' : 'nuevo',
    uso_valor: horas ? numero(horas) : km ? numero(km) : 0,
    uso_unidad: horas ? 'hs' : 'km',
    moneda: moneda === 'USD' || moneda === 'ARS' ? moneda : '',
    precio: Number.isFinite(precio) && precio > 0 ? Math.round(precio) : null,
    descripcion_publica: descripcionDe(html),
    fotos: fotosDe(html)
  };
}

async function descargarFoto(id) {
  if (!ID_FOTO.test(String(id || ''))) throw errorPublico('Foto inválida.');
  const resp = await fetch(`https://http2.mlstatic.com/D_NQ_NP_${id}-F.jpg`, {
    headers: { 'User-Agent': AGENTE }, signal: AbortSignal.timeout(15000)
  });
  if (!resp.ok) throw errorPublico('No se pudo traer la foto de MercadoLibre.', 502);
  const tipo = String(resp.headers.get('content-type') || '').split(';')[0];
  if (!/^image\/(webp|jpeg|png)$/.test(tipo)) throw errorPublico('La foto de MercadoLibre tiene un formato raro.', 502);
  const bytes = Buffer.from(await resp.arrayBuffer());
  if (bytes.length > 4 * 1024 * 1024) throw errorPublico('La foto de MercadoLibre es demasiado grande.', 502);
  return { tipo, bytes };
}

module.exports = { validarLink, descargarPagina, parsearPublicacion, descargarFoto, deducirTipo, ID_FOTO };
