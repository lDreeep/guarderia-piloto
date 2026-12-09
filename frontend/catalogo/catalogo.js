// Catálogo público. Nombre, enlaces y colores vienen de marca.json (npm run marca).
// - Aislado de la app: no usa sesión ni tokens de empleados, solo el token del link.
// - Todo lo que muestra viene de /api/catalogo, que ya filtra los campos públicos.
// - Demo sin servidor: /catalogo/?demo=1 (o /stock/demo).
'use strict';

const API = '/api/catalogo';
const RE_TOKEN = /^[A-Za-z0-9_-]{16,64}$/;
const RE_CODIGO = /^V-\d{3,12}$/;
const RE_CORTO = /^[2-9a-hj-np-z]{10}$/;

const estado = {
  token: '', corto: '', cortoCompartir: '', modoRuta: false, demo: false, fijo: false,
  negocio: { nombre: window.MARCA.nombre, ciudad: window.MARCA.ciudad, whatsapp: '', vendedores: [] },
  opciones: { precios: true },
  vehiculos: [], cargado: false,
  tipo: '', cond: '', panelFiltros: false, busqueda: '', actual: null, tipoForm: 'consulta', enviando: false,
  scrollLista: 0
};

const $ = (id) => document.getElementById(id);
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sinMovimiento = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- Ruta ----------
function leerRuta() {
  const m = /^\/stock\/([^/]+)(?:\/([^/]+))?\/?$/.exec(location.pathname);
  const mc = /^\/c\/([^/]+)(?:\/([^/]+))?\/?$/.exec(location.pathname);
  const q = new URLSearchParams(location.search);
  const mf = /^\/catalogo(?:\/(?:index\.html)?|\/(V-\d{3,12}))?\/?$/.exec(location.pathname);
  let token, codigo;
  // Catálogo fijo (/catalogo y /catalogo/V-101): la dirección pública de siempre.
  if (mf && !q.get('t') && q.get('demo') !== '1') { estado.modoRuta = true; estado.fijo = true; return { token: '', codigo: mf[1] || (RE_CODIGO.test(q.get('v') || '') ? q.get('v') : '') }; }
  // Link corto (/c/<corto>/<código>): se entra con el corto, sin el link largo.
  if (mc) { estado.modoRuta = true; estado.corto = mc[1]; return { token: '', codigo: RE_CODIGO.test(mc[2] || '') ? mc[2] : '' }; }
  if (m) { estado.modoRuta = true; try { token = decodeURIComponent(m[1]); codigo = m[2] ? decodeURIComponent(m[2]) : ''; } catch (_) { token='';codigo=''; } }
  else { token = q.get('t') || ''; codigo = q.get('v') || ''; }
  if (q.get('demo') === '1' || token === 'demo') { estado.demo = true; token = 'demo'; }
  return { token, codigo: RE_CODIGO.test(codigo) ? codigo : '' };
}

function urlDe(codigo) {
  if (estado.fijo) return `/catalogo${codigo ? `/${codigo}` : ''}`;
  if (estado.modoRuta && estado.corto) return `/c/${encodeURIComponent(estado.corto)}${codigo ? `/${codigo}` : ''}`;
  if (estado.modoRuta) return `/stock/${encodeURIComponent(estado.token)}${codigo ? `/${codigo}` : ''}`;
  const q = new URLSearchParams();
  if (estado.demo) q.set('demo', '1'); else q.set('t', estado.token);
  if (codigo) q.set('v', codigo);
  return `${location.pathname}?${q}`;
}

// ---------- Datos ----------
async function pedir(params, opciones) {
  if (estado.demo) return demo(params, opciones);
  const acceso = estado.fijo ? { fijo: '1' } : estado.corto ? { c: estado.corto } : { t: estado.token };
  const url = opciones ? API : `${API}?${new URLSearchParams({ ...acceso, ...params })}`;
  let resp;
  try {
    resp = await fetch(url, { ...(opciones || {}), credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer' });
  } catch (_) {
    throw Object.assign(new Error('No hay conexión. Revisá internet y volvé a intentar.'), { red: true });
  }
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || data.ok === false || data.error) {
    throw Object.assign(new Error(data.error || 'No se pudo cargar. Volvé a intentar en un rato.'), {
      linkInvalido: !!data.linkInvalido || resp.status === 404 && !params.codigo,
      noDisponible: !!data.vehiculoNoDisponible, estado: resp.status
    });
  }
  if (data.corto) estado.cortoCompartir = data.corto;
  return data;
}

function aplicarDatosGenerales(data) {
  if (data.negocio) estado.negocio = { ...estado.negocio, ...data.negocio };
  if (data.opciones) estado.opciones = { ...estado.opciones, ...data.opciones };
  $('c-pie-ciudad').textContent = estado.negocio.ciudad ? `${estado.negocio.ciudad}, Buenos Aires` : '';
  const wa = linkWa(estado.negocio.whatsapp, 'Hola! Vi el catálogo de vehículos y quería hacer una consulta.');
  $('c-wa-flotante').href = wa || '#';
  $('c-wa-flotante').dataset.ok = wa ? '1' : '';
}

async function cargarLista() {
  pintarEsqueleto();
  try {
    const data = await pedir({});
    aplicarDatosGenerales(data);
    estado.vehiculos = Array.isArray(data.vehiculos) ? data.vehiculos : [];
    estado.cargado = true;
    pintarFiltros();
    pintarLista();
  } catch (err) {
    if (err.linkInvalido) mostrarEstado('Este link ya no está disponible', 'Pedile a quien te lo mandó un link nuevo para ver los vehículos.');
    else mostrarEstado('No pudimos cargar el catálogo', err.message, true);
  }
}

// ---------- Formato ----------
const prolijo = (t) => String(t || '').trim().toLowerCase().replace(/(^|[\s-])\S/g, (c) => c.toUpperCase());
const nombre = (v) => [prolijo(v.marca), String(v.modelo || '').trim()].filter(Boolean).join(' ') || 'Vehículo';
const dinero = (n, moneda) => `${moneda === 'ARS' ? '$' : 'US$'} ${Number(n || 0).toLocaleString('es-AR')}`;
const uso = (v) => (v.uso_valor === null || v.uso_valor === undefined || v.uso_valor === '') ? '' : `${Number(v.uso_valor).toLocaleString('es-AR')} ${v.uso_unidad === 'hs' ? 'hs' : 'km'}`;
const condicion = (v) => v.condicion === 'nuevo' ? '0 km' : v.condicion === 'usado' ? 'Usado' : '';
const tipoTexto = (t) => (window.MARCA.tipos.find((x) => x.codigo === t) || {}).nombre || t || '';
const fotos = (v) => (v.fotos || []).filter((f) => f && f.url);

// Solo se usan links https:// (nunca "javascript:" ni otros esquemas).
const enlaceSeguro = (u) => (typeof u === 'string' && /^https:\/\/[^\s]+$/i.test(u.trim()) ? u.trim() : '');
// Enlaces del negocio: son iguales para todos los vehículos.
const ENLACES = {
  instagram: enlaceSeguro(window.MARCA.ventas.instagram),
  mapa: enlaceSeguro(window.MARCA.ventas.mapa),
  tourLocal: enlaceSeguro(window.MARCA.ventas.tourLocal)
};
// "https://www.instagram.com/mi_local/" → "@mi_local"
const arrobaInstagram = (u) => { const m = /instagram\.com\/([^/?#]+)/i.exec(u || ''); return m ? '@' + m[1] : 'Instagram'; };

// ---------- Contactar un vendedor ----------
// Un botón que despliega hacia arriba una fila deslizable con la foto de cada vendedor; cada uno abre su WhatsApp.
const iniciales = (n) => String(n || '').trim().split(/\s+/).slice(0, 2).map((p) => p.charAt(0).toUpperCase()).join('');
function mensajeVendedor(vendedor, v) {
  const primero = String(vendedor.nombre || '').trim().split(/\s+/)[0];
  const texto = `Hola ${primero}! Vi el ${nombre(v)} en el catálogo de ${window.MARCA.nombreCorto} y quería hacer una consulta.`;
  // Link corto al vehículo: WhatsApp muestra la vista previa con su foto. Si no hay, va sin link.
  if (estado.fijo) return `${texto}\n${location.origin}/catalogo/${v.codigo}`;
  const corto = estado.corto || estado.cortoCompartir;
  return RE_CORTO.test(corto || '') ? `${texto}\n${location.origin}/c/${corto}/${v.codigo}` : texto;
}
function bloqueVendedores(v) {
  const lista = (estado.negocio.vendedores || []).filter((x) => x && x.nombre && linkWa(x.whatsapp, 'x'));
  // Sin vendedores cargados se mantiene el formulario de consulta de antes.
  if (!lista.length) return '<button type="button" class="c-btn c-btn-secundario" data-form="consulta"><svg><use href="#ic-mensaje" /></svg>Consultar</button>';
  const items = lista.map((x) => {
    const foto = typeof x.foto === 'string' && /^\/assets\/[\w./-]+$/.test(x.foto) ? x.foto : '';
    const avatar = foto ? `<img class="c-vend-av" src="${esc(foto)}" alt="" loading="lazy" decoding="async" />` : `<span class="c-vend-av c-vend-ini" aria-hidden="true">${esc(iniciales(x.nombre))}</span>`;
    return `<li><a class="c-vend-item" href="${esc(linkWa(x.whatsapp, mensajeVendedor(x, v)))}" target="_blank" rel="noopener" aria-label="Escribir por WhatsApp a ${esc(x.nombre)}"><span class="c-vend-foto">${avatar}<svg class="c-vend-wa"><use href="#ic-wa" /></svg></span><span class="c-vend-nombre">${esc(x.nombre)}</span></a></li>`;
  }).join('');
  return `<div class="c-vend" id="c-vend"><button type="button" class="c-btn c-btn-secundario c-vend-btn" id="c-vend-btn" aria-haspopup="true" aria-expanded="false" aria-controls="c-vend-lista"><svg class="c-vend-ico"><use href="#ic-persona" /></svg><span class="c-vend-txt">Contactar un vendedor</span><svg class="c-vend-flecha" aria-hidden="true"><use href="#ic-atras" /></svg></button><ul class="c-vend-lista" id="c-vend-lista" hidden>${items}</ul></div>`;
}
function alternarVendedores(abrir) {
  const lista = $('c-vend-lista'), boton = $('c-vend-btn');
  if (!lista || !boton) return;
  const abierto = typeof abrir === 'boolean' ? abrir : lista.hidden;
  lista.hidden = !abierto;
  boton.setAttribute('aria-expanded', String(abierto));
}
document.addEventListener('click', (e) => {
  const lista = $('c-vend-lista');
  if (lista && !lista.hidden && !e.target.closest('#c-vend')) alternarVendedores(false);
});

// Bloque de enlaces: tour del vehículo (si tiene) + Instagram + mapa, y el tour del local a lo largo.
function bloqueEnlaces(v, lista, a) {
  const tour = enlaceSeguro(v.tour_url);
  // Una foto distinta de la portada (la tercera, o la segunda) para que no se repita.
  const elegida = lista[2] || lista[1] || lista[0];
  const foto = elegida ? `<img src="${esc(elegida.url)}" alt="" loading="lazy" decoding="async" />` : '';
  const ig = `<a class="c-t c-t-mini c-t-ig" href="${esc(ENLACES.instagram)}" target="_blank" rel="noopener" aria-label="Instagram de ${esc(window.MARCA.nombreCorto)}"><span class="c-t-chipig"><svg><use href="#ic-instagram" /></svg></span><span class="c-t-av"><span><img src="/assets/logo-ig.png" alt="" loading="lazy" decoding="async" /></span></span><span class="c-t-txt"><strong>Instagram</strong><small>${esc(arrobaInstagram(ENLACES.instagram))}</small></span></a>`;
  const mapa = `<a class="c-t c-t-mini c-t-mapa" href="${esc(ENLACES.mapa)}" target="_blank" rel="noopener" aria-label="Cómo llegar al local"><img src="/assets/local-frente.jpg" alt="Frente del local" loading="lazy" decoding="async" /><span class="c-t-pin"><svg><use href="#ic-ubicacion" /></svg></span><span class="c-t-txt"><strong>Cómo llegar</strong><small>Del Lenguado 2034</small></span></a>`;
  const grande = tour ? `<a class="c-t c-t-tour" href="${esc(tour)}" target="_blank" rel="noopener" aria-label="Ver tour virtual 360 de este vehículo">${foto}<span class="c-t-360"><b>360°</b></span><span class="c-t-txt"><small>Entrá al vehículo</small><strong>Tour virtual</strong></span><span class="c-t-go"><svg><use href="#ic-play" /></svg></span></a>` : '';
  const local = `<a class="c-local" href="${esc(ENLACES.tourLocal)}" target="_blank" rel="noopener" aria-label="Tour virtual 360 de nuestro local"><span class="c-local-ico"><svg><use href="#ic-local" /></svg></span><span class="c-t-txt"><strong>Conocé nuestro local</strong><small>Tour virtual 360° · Pinamar</small></span><span class="c-local-360">360°</span></a>`;
  // Los enlaces del negocio que no estén cargados en marca.json no se muestran.
  const mini = (ENLACES.instagram ? ig : '') + (ENLACES.mapa ? mapa : '');
  if (!tour && !mini && !ENLACES.tourLocal) return '';
  return `<div class="c-enlaces ${a}"><div class="c-enlaces-grid${tour ? ' c-con-tour' : ''}">${tour ? grande : ''}${mini}</div>${ENLACES.tourLocal ? local : ''}</div>`;
}
const esRender = (url) => /\/assets\/marcas\//.test(url);
const precioDe = (v) => estado.opciones.precios !== false && v.precio ? dinero(v.precio, v.moneda) : '';

function imgTag(v, clase, extra) {
  const f = fotos(v)[0];
  const url = f ? f.url : `/assets/marcas/${String(v.marca || '').toLowerCase().replace(/\s+/g, '-')}-${String(v.tipo || 'utv').toLowerCase()}.png`;
  return `<img src="${esc(url)}" alt="${esc(nombre(v))}" class="${esRender(url) ? 'c-render ' : ''}${clase || ''}" decoding="async" ${extra || ''} />`;
}

function linkWa(numero, texto) {
  const n = String(numero || '').replace(/\D/g, '');
  if (n.length < 8) return '';
  return `https://wa.me/${n}?text=${encodeURIComponent(texto)}`;
}

// ---------- Lista ----------
// Filtros por tipo: salen de marca.json (código, nombre en plural e imagen).
const TIPOS = window.MARCA.tipos.map((t) => [t.codigo, t.plural, t.imagen]);
const CONDICIONES = [['', 'Todos'], ['nuevo', '0 km'], ['usado', 'Usados']];

// "Elegí por tipo": solo los tipos que tienen vehículos, y solo si hay más de uno.
function pintarTipos() {
  const hay = TIPOS.filter(([t]) => estado.vehiculos.some((v) => v.tipo === t));
  $('c-tipos').hidden = hay.length < 2;
  $('c-tipos-fila').style.setProperty('--n', hay.length);
  $('c-tipos-fila').innerHTML = hay.map(([t, txt, img]) =>
    `<button type="button" class="c-tipo" data-tipo="${t}" aria-pressed="${estado.tipo === t}">${img ? `<img src="/assets/tipos/${img}.webp" alt="" loading="lazy" decoding="async" />` : ''}<span>${esc(txt)}</span></button>`).join('');
}

// Condición (0 km / usados): solo si hay de las dos. Se abre con el botón del buscador.
function pintarFiltros() {
  pintarTipos();
  const hay = CONDICIONES.filter(([c]) => !c || estado.vehiculos.some((v) => v.condicion === c));
  const util = hay.length > 2;
  $('c-filtros').innerHTML = util ? hay.map(([c, txt]) =>
    `<button type="button" class="c-filtro" role="tab" data-cond="${c}" aria-selected="${estado.cond === c}">${txt}</button>`).join('') : '';
  $('c-filtros-btn').hidden = !util || $('c-buscador').hidden;
  $('c-filtros').hidden = !util || !estado.panelFiltros;
  $('c-filtros-btn').setAttribute('aria-expanded', String(!$('c-filtros').hidden));
  $('c-filtros-btn').classList.toggle('c-activo', !!estado.cond);
}

function pintarEsqueleto() {
  $('c-cantidad').textContent = '';
  $('c-grilla').innerHTML = Array.from({ length: 3 }, () =>
    `<div class="c-card c-esqueleto"><div class="c-card-foto"></div><div class="c-card-texto"><div class="c-linea" style="width:60%"></div><div class="c-linea" style="width:40%"></div><div class="c-linea" style="width:35%;height:20px;margin-top:14px"></div></div></div>`).join('');
}

// ---------- Buscador ----------
const normalizar = (t) => String(t ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
const SINONIMOS_TIPO = { UTV: 'utv side by side', ATV: 'atv cuatriciclo cuatriciclos cuatri', MX: 'mx moto motos motocross' };
const SINONIMOS_COND = { nuevo: 'nuevo 0km 0 km', usado: 'usado usada' };
function textoBusqueda(v) {
  if (v._busqueda) return v._busqueda;
  const codigo = String(v.codigo || '');
  return (v._busqueda = normalizar([codigo, codigo.replace(/-/g, ''), v.marca, v.modelo, v.anio, v.color,
    SINONIMOS_TIPO[v.tipo] || v.tipo, SINONIMOS_COND[v.condicion] || v.condicion, ...(v.extras || [])].join(' ')));
}
function coincideBusqueda(v) {
  const palabras = normalizar(estado.busqueda).split(' ').filter(Boolean);
  if (!palabras.length) return true;
  const texto = textoBusqueda(v);
  return palabras.every((p) => texto.includes(p));
}

function pintarLista(opciones) {
  opciones = opciones || {};
  const lista = estado.vehiculos.filter((v) => (!estado.tipo || v.tipo === estado.tipo) && (!estado.cond || v.condicion === estado.cond) && coincideBusqueda(v))
    .sort((a, b) => (a.estado === 'reservado') - (b.estado === 'reservado'));
  const buscando = !!normalizar(estado.busqueda);
  // Título "Todo el stock" con el total. El renglón de cantidad solo aparece al filtrar o buscar.
  const total = estado.vehiculos.length;
  $('c-sec-stock').hidden = !total;
  $('c-stock-n').textContent = total;
  const filtrando = !!(estado.tipo || estado.cond);
  // El buscador solo tiene sentido cuando hay varios vehículos.
  $('c-buscador').hidden = total < 4;
  $('c-filtros-btn').hidden = $('c-buscador').hidden || !$('c-filtros').innerHTML;
  $('c-cantidad').textContent = !filtrando && !buscando ? '' : `${lista.length} ${lista.length === 1 ? 'resultado' : 'resultados'}`;
  if (!lista.length) {
    const titulo = !estado.vehiculos.length ? 'Por ahora no hay vehículos publicados'
      : buscando ? `No encontramos “${esc(estado.busqueda.trim())}”` : 'No hay vehículos con este filtro';
    const ayuda = buscando ? 'Probá con otra marca o modelo, o escribinos por WhatsApp y te ayudamos a encontrarlo.' : 'Escribinos por WhatsApp y te avisamos cuando entre algo.';
    const limpiar = estado.vehiculos.length && (buscando || filtrando) ? '<button type="button" class="c-btn c-btn-secundario c-limpiar" data-limpiar>Quitar filtros y búsqueda</button>' : '';
    $('c-grilla').innerHTML = `<div class="c-vacio"><strong>${titulo}</strong>${ayuda}${limpiar}</div>`;
    return;
  }
  $('c-grilla').innerHTML = lista.map((v, i) => {
    const res = v.estado === 'reservado';
    const chip = res ? '<span class="c-chip c-reservado">Reservado</span>' : v.condicion === 'nuevo' ? '<span class="c-chip c-nuevo">0 km</span>' : v.condicion === 'usado' ? '<span class="c-chip">Usado</span>' : '';
    const n = v.cantidad_fotos || fotos(v).length;
    const det = [v.anio, uso(v), tipoTexto(v.tipo), n > 1 ? `${n} fotos` : ''].filter(Boolean).join(' · ');
    const precio = precioDe(v);
    return `<button type="button" class="c-card${opciones.sinAnimar ? '' : ' c-anim'}${res ? ' c-es-reservado' : ''}" style="--i:${Math.min(i, 8)}" data-codigo="${esc(v.codigo)}">
      <div class="c-card-foto">${imgTag(v, '', 'loading="lazy"')}</div>
      <div class="c-card-fila"><div class="c-card-iz"><div class="c-card-nombre">${esc(nombre(v))}</div><div class="c-card-det">${esc(det)}</div>${chip ? `<div class="c-card-pills">${chip}</div>` : ''}</div>
      ${precio ? `<span class="c-precio">${esc(precio)}</span>` : '<span class="c-precio-consultar">Consultar</span>'}</div></button>`;
  }).join('');
}

$('c-buscador').addEventListener('submit', (e) => { e.preventDefault(); $('c-buscar').blur(); });
$('c-buscar').addEventListener('input', (e) => {
  estado.busqueda = e.target.value;
  $('c-buscar-borrar').hidden = !e.target.value;
  pintarLista({ sinAnimar: true });
});
$('c-buscar-borrar').addEventListener('click', () => {
  $('c-buscar').value = '';
  estado.busqueda = '';
  $('c-buscar-borrar').hidden = true;
  pintarLista({ sinAnimar: true });
  $('c-buscar').focus();
});

// Lleva la vista al principio del stock (después de elegir un filtro).
function irAlStock() {
  $('c-sec-stock').scrollIntoView({ behavior: sinMovimiento() ? 'auto' : 'smooth', block: 'start' });
}
$('c-tipos-fila').addEventListener('click', (e) => {
  const b = e.target.closest('[data-tipo]');
  if (!b) return;
  estado.tipo = estado.tipo === b.dataset.tipo ? '' : b.dataset.tipo;
  pintarFiltros();
  pintarLista({ sinAnimar: true });
  if (estado.tipo) irAlStock();
});
$('c-filtros').addEventListener('click', (e) => {
  const b = e.target.closest('[data-cond]');
  if (!b) return;
  estado.cond = b.dataset.cond;
  pintarFiltros();
  pintarLista({ sinAnimar: true });
});
$('c-filtros-btn').addEventListener('click', () => {
  estado.panelFiltros = !estado.panelFiltros;
  pintarFiltros();
});
// "Ver 0 km" de la portada: filtra los 0 km (si hay) y baja al stock.
$('c-ver-0km').addEventListener('click', () => {
  if (estado.vehiculos.some((v) => v.condicion === 'nuevo')) { estado.cond = 'nuevo'; estado.tipo = ''; estado.panelFiltros = true; pintarFiltros(); pintarLista({ sinAnimar: true }); }
  irAlStock();
});
if (ENLACES.mapa) $('c-llegar').href = ENLACES.mapa; else $('c-llegar').hidden = true;

$('c-grilla').addEventListener('click', (e) => {
  if (e.target.closest('[data-limpiar]')) {
    estado.tipo = ''; estado.cond = ''; estado.busqueda = '';
    $('c-buscar').value = ''; $('c-buscar-borrar').hidden = true;
    pintarFiltros(); pintarLista({ sinAnimar: true });
    return;
  }
  const card = e.target.closest('[data-codigo]');
  if (!card) return;
  const v = estado.vehiculos.find((x) => x.codigo === card.dataset.codigo);
  if (v) abrirFicha(v, { desde: card });
});

// ---------- Vistas ----------
function mostrarVista(cual) {
  $('c-vista-lista').hidden = cual !== 'lista';
  $('c-vista-ficha').hidden = cual !== 'ficha';
  $('c-vista-estado').hidden = cual !== 'estado';
  $('c-wa-flotante').hidden = cual !== 'lista' || !$('c-wa-flotante').dataset.ok;
}

function conTransicion(cambio, fotoOrigen) {
  if (!document.startViewTransition || sinMovimiento()) { cambio(); return; }
  if (fotoOrigen) fotoOrigen.style.viewTransitionName = 'c-foto';
  const t = document.startViewTransition(() => {
    if (fotoOrigen) fotoOrigen.style.viewTransitionName = '';
    cambio();
  });
  t.finished.finally(() => document.querySelectorAll('[style*="view-transition-name"]').forEach((el) => { el.style.viewTransitionName = ''; }));
}

function mostrarEstado(titulo, texto, reintentar, verCatalogo) {
  accionEstado = verCatalogo ? 'catalogo' : 'reintentar';
  $('c-estado-reintentar').textContent = verCatalogo ? 'Ver todos los vehículos' : 'Volver a intentar';
  reintentar = reintentar || verCatalogo;
  $('c-estado-titulo').textContent = titulo;
  $('c-estado-texto').textContent = texto;
  $('c-estado-reintentar').hidden = !reintentar;
  mostrarVista('estado');
}
let accionEstado = 'reintentar';
$('c-estado-reintentar').addEventListener('click', () => {
  if (accionEstado === 'catalogo') { volverALista(); return; }
  mostrarVista('lista'); iniciar();
});

// ---------- Ficha ----------
async function abrirFicha(v, opciones) {
  opciones = opciones || {};
  if (!opciones.sinHistorial) history.pushState({ codigo: v.codigo }, '', urlDe(v.codigo));
  estado.scrollLista = window.scrollY;
  estado.actual = v;
  const foto = opciones.desde ? opciones.desde.querySelector('.c-card-foto img') : null;
  conTransicion(() => { pintarFicha(v); mostrarVista('ficha'); window.scrollTo(0, 0); }, foto);
  document.title = `${nombre(v)} · ${estado.negocio.nombre}`;
  // La lista trae solo la portada: la ficha pide todas las fotos.
  {
    try {
      const data = await pedir({ codigo: v.codigo });
      if (data.negocio || data.opciones) aplicarDatosGenerales(data);
      if (!data.vehiculo) return;
      const completo = { ...v, ...data.vehiculo, completo: true };
      const i = estado.vehiculos.findIndex((x) => x.codigo === v.codigo);
      if (i >= 0) estado.vehiculos[i] = completo;
      if (estado.actual && estado.actual.codigo === v.codigo) { estado.actual = completo; pintarFicha(completo, { sinAnimar: true }); }
    } catch (err) {
      if (err.linkInvalido) mostrarEstado('Este link ya no está disponible', 'Pedile a quien te lo mandó un link nuevo.');
      else if (err.noDisponible || err.estado === 404) mostrarEstado('Este vehículo ya no está publicado', 'Puede que se haya vendido. Mirá el resto del stock.', false, true);
      else if (!estado.actual || !estado.actual.marca) mostrarEstado('No pudimos cargar el vehículo', err.message, true);
    }
  }
}

function pintarFicha(v, opciones) {
  opciones = opciones || {};
  if (!v.marca && !v.modelo) {
    // Entró directo por el link de un vehículo: esqueleto hasta que llegan los datos.
    $('c-vista-ficha').innerHTML = `<article class="c-ficha c-esqueleto"><div class="c-galeria"><div class="c-galeria-pista c-card-foto"></div></div>
      <div class="c-info"><div class="c-linea" style="width:70%;height:26px"></div><div class="c-linea" style="width:45%"></div><div class="c-linea" style="height:76px;border-radius:20px;margin-top:16px"></div></div></article>`;
    return;
  }
  const lista = fotos(v);
  const pista = lista.length
    ? lista.map((f, i) => `<img src="${esc(f.url)}" alt="${esc(nombre(v))} · foto ${i + 1}" class="${esRender(f.url) ? 'c-render' : ''}" data-i="${i}" ${i ? 'loading="lazy"' : 'style="view-transition-name:c-foto"'} decoding="async" />`).join('')
    : imgTag(v, '', 'style="view-transition-name:c-foto"');
  const res = v.estado === 'reservado';
  const precio = precioDe(v);
  const specs = [['Año', v.anio], ['Uso', uso(v)], ['Tipo', tipoTexto(v.tipo)], ['Condición', condicion(v)], ['Color', prolijo(v.color)], ['Fotos', lista.length || '']]
    .filter(([, x]) => x !== '' && x !== null && x !== undefined)
    .map(([t, x]) => `<div class="c-spec"><span>${t}</span><strong>${esc(x)}</strong></div>`).join('');
  const extras = (v.extras || []).filter(Boolean);
  const a = (i) => opciones.sinAnimar ? '' : `c-anim" style="--i:${i}`;
  $('c-vista-ficha').innerHTML = `<article class="c-ficha">
    <div class="c-galeria">
      <div class="c-galeria-pista" id="c-galeria-pista">${pista}</div>
      <button type="button" class="c-galeria-btn c-volver" id="c-volver" aria-label="Volver al catálogo"><svg><use href="#ic-atras" /></svg></button>
      <button type="button" class="c-galeria-btn c-compartir" id="c-compartir" aria-label="Compartir"><svg><use href="#ic-compartir" /></svg></button>
      ${lista.length > 1 ? `<span class="c-puntos" id="c-puntos">${lista.map((_, i) => `<i class="${i ? '' : 'activo'}"></i>`).join('')}</span><span class="c-contador" id="c-contador">1 / ${lista.length}</span>` : ''}
      ${lista.length > 1 ? `<button type="button" class="c-flecha c-flecha-izq" data-flecha="-1" aria-label="Foto anterior"><svg><use href="#ic-atras" /></svg></button><button type="button" class="c-flecha c-flecha-der" data-flecha="1" aria-label="Foto siguiente"><svg><use href="#ic-atras" /></svg></button>` : ''}
    </div>
    <div class="c-info">
      <h1 class="c-ficha-nombre ${a(0)}">${esc(nombre(v))}</h1>
      <p class="c-ficha-det ${a(1)}">${esc([v.anio, condicion(v), uso(v)].filter(Boolean).join(' · '))}</p>
      <div class="c-precio-card ${a(2)}"><div><small>Precio</small><strong>${precio ? esc(precio) : 'Consultar'}</strong></div><span class="c-estado-chip${res ? ' c-reservado' : ''}">${res ? 'Reservado' : 'Disponible'}</span></div>
      ${specs ? `<div class="c-specs ${a(3)}">${specs}</div>` : ''}
      ${extras.length ? `<h2 class="c-bloque-titulo ${a(4)}">Incluye</h2><div class="c-extras ${a(4)}">${extras.map((x) => `<span>${esc(x)}</span>`).join('')}</div>` : ''}
      ${bloqueEnlaces(v, lista, a(5))}
      ${v.descripcion ? `<h2 class="c-bloque-titulo ${a(5)}">Descripción</h2><p class="c-texto ${a(5)}">${esc(v.descripcion)}</p>` : ''}
      ${v.papeles_al_dia ? `<div class="c-garantia ${a(6)}"><svg><use href="#ic-escudo" /></svg><div><strong>Papeles al día</strong><span>Listo para transferir</span></div></div>` : ''}
      <p class="c-codigo">Código ${esc(v.codigo)}</p>
      <div class="c-barra">
        ${bloqueVendedores(v)}
        ${res ? '' : '<button type="button" class="c-btn c-btn-primario c-btn-reservar" data-form="reserva"><svg><use href="#ic-calendario" /></svg>Reservar</button>'}
      </div>
    </div></article>`;
  const pistaEl = $('c-galeria-pista');
  if (lista.length > 1) pistaEl.addEventListener('scroll', () => {
    const i = Math.round(pistaEl.scrollLeft / pistaEl.clientWidth);
    $('c-puntos').querySelectorAll('i').forEach((p, j) => p.classList.toggle('activo', i === j));
    $('c-contador').textContent = `${i + 1} / ${lista.length}`;
  }, { passive: true });
  if (lista.length > 1) {
    pistaEl.addEventListener('scroll', () => actualizarFlechas(pistaEl), { passive: true });
    actualizarFlechas(pistaEl);
  }
}

// ---------- Flechas de las galerías (en la compu no se puede deslizar con el dedo) ----------
function moverGaleria(pista, direccion) {
  if (!pista || !pista.clientWidth) return;
  const n = pista.children.length;
  const actual = Math.round(pista.scrollLeft / pista.clientWidth);
  const destino = Math.max(0, Math.min(n - 1, actual + direccion));
  pista.scrollTo({ left: destino * pista.clientWidth, behavior: sinMovimiento() ? 'auto' : 'smooth' });
}
// Las flechas apagan su lado cuando se llega a la primera o a la última foto.
function actualizarFlechas(pista) {
  const cont = pista.parentElement;
  const izq = cont.querySelector('[data-flecha="-1"]');
  const der = cont.querySelector('[data-flecha="1"]');
  const i = Math.round(pista.scrollLeft / (pista.clientWidth || 1));
  if (izq) izq.disabled = i <= 0;
  if (der) der.disabled = i >= pista.children.length - 1;
}

$('c-vista-ficha').addEventListener('click', (e) => {
  if (e.target.closest('#c-vend-btn')) { alternarVendedores(); return; }
  if (e.target.closest('.c-vend-item')) { setTimeout(() => alternarVendedores(false), 0); return; }
  const flecha = e.target.closest('[data-flecha]');
  if (flecha) { moverGaleria($('c-galeria-pista'), Number(flecha.dataset.flecha)); return; }
  if (e.target.closest('#c-volver')) { volverALista(true); return; }
  if (e.target.closest('#c-compartir')) { compartir(estado.actual); return; }
  const f = e.target.closest('[data-form]');
  if (f) { abrirForm(f.dataset.form); return; }
  const img = e.target.closest('#c-galeria-pista img');
  if (img && fotos(estado.actual).length) abrirVisor(Number(img.dataset.i) || 0);
});

function volverALista(desdeBoton) {
  // Si se llegó desde la lista, volver con el botón atrás del navegador mantiene el historial prolijo.
  if (desdeBoton && history.state && history.state.codigo) { history.back(); return; }
  history.replaceState(null, '', urlDe(''));
  irALista();
}

function irALista() {
  const codigo = estado.actual && estado.actual.codigo;
  estado.actual = null;
  document.title = `Vehículos disponibles · ${estado.negocio.nombre}`;
  conTransicion(() => {
    mostrarVista('lista');
    if (!estado.cargado) { cargarLista(); return; }
    window.scrollTo(0, estado.scrollLista);
    const destino = codigo && $('c-grilla').querySelector(`[data-codigo="${codigo}"] .c-card-foto img`);
    if (destino && document.startViewTransition && !sinMovimiento()) destino.style.viewTransitionName = 'c-foto';
  });
}

window.addEventListener('popstate', () => {
  cerrarForm(true); cerrarVisor();
  const { codigo } = leerRuta();
  if (codigo) {
    const v = estado.vehiculos.find((x) => x.codigo === codigo) || { codigo };
    abrirFicha(v, { sinHistorial: true });
  } else irALista();
});

async function compartir(v) {
  if (!v) return;
  const url = new URL(urlDe(v.codigo), location.origin).href;
  const precio = precioDe(v);
  const texto = `${nombre(v)}${v.anio ? ` ${v.anio}` : ''}${precio ? ` · ${precio}` : ''}`;
  try {
    if (navigator.share) { await navigator.share({ title: nombre(v), text: texto, url }); return; }
    await navigator.clipboard.writeText(`${texto}\n${url}`);
    toast('Link copiado');
  } catch (err) {
    if (err && err.name === 'AbortError') return;
    window.open(`https://wa.me/?text=${encodeURIComponent(`${texto}\n${url}`)}`, '_blank', 'noopener');
  }
}

// ---------- Visor de fotos ----------
function abrirVisor(inicio) {
  const lista = fotos(estado.actual);
  $('c-visor-pista').innerHTML = lista.map((f, i) => `<img src="${esc(f.url)}" alt="Foto ${i + 1}" decoding="async" />`).join('');
  $('c-visor').hidden = false;
  document.body.style.overflow = 'hidden';
  const pista = $('c-visor-pista');
  requestAnimationFrame(() => { pista.scrollLeft = pista.clientWidth * inicio; actualizarVisor(); });
  $('c-visor-cerrar').focus({ preventScroll: true });
}
function actualizarVisor() {
  const pista = $('c-visor-pista');
  const n = pista.children.length;
  $('c-visor-contador').textContent = n > 1 ? `${Math.round(pista.scrollLeft / pista.clientWidth) + 1} / ${n}` : '';
  const i = Math.round(pista.scrollLeft / (pista.clientWidth || 1));
  $('c-visor-izq').hidden = $('c-visor-der').hidden = n < 2;
  $('c-visor-izq').disabled = i <= 0;
  $('c-visor-der').disabled = i >= n - 1;
}
function cerrarVisor() {
  if ($('c-visor').hidden) return;
  $('c-visor').hidden = true;
  document.body.style.overflow = '';
}
$('c-visor-pista').addEventListener('scroll', actualizarVisor, { passive: true });
$('c-visor-cerrar').addEventListener('click', cerrarVisor);
$('c-visor-izq').addEventListener('click', () => moverGaleria($('c-visor-pista'), -1));
$('c-visor-der').addEventListener('click', () => moverGaleria($('c-visor-pista'), 1));

// ---------- Formulario ----------
let ultimoFoco = null;

function abrirForm(tipo) {
  const v = estado.actual;
  if (!v) return;
  if (idOperacion.contexto !== `${v.codigo}:${tipo}`) { idOperacion.actual=null;idOperacion.contexto=`${v.codigo}:${tipo}`; }
  estado.tipoForm = tipo;
  ultimoFoco = document.activeElement;
  const reserva = tipo === 'reserva';
  $('c-hoja-titulo').textContent = reserva ? 'Quiero reservarlo' : 'Consultar';
  $('c-hoja-sub').textContent = reserva
    ? 'Dejanos tus datos y te escribimos por WhatsApp para coordinar la seña. Todavía no se reserva: lo confirmamos con vos.'
    : 'Dejanos tus datos y te respondemos por WhatsApp.';
  const precio = precioDe(v);
  $('c-mini').innerHTML = `${imgTag(v)}<div><b>${esc(nombre(v))}</b><span>${esc([v.anio, precio].filter(Boolean).join(' · '))}</span></div>`;
  $('c-mensaje').placeholder = reserva ? '¿Cuándo lo podés venir a ver?' : '¿Acepta permuta? ¿Se puede financiar?';
  $('c-error').textContent = '';
  document.querySelectorAll('.c-campo').forEach((c) => c.classList.remove('c-invalido'));
  $('c-hoja-form').hidden = false;
  $('c-hoja-exito').hidden = true;
  $('c-velo').hidden = false; $('c-hoja').hidden = false;
  $('c-velo').classList.remove('c-saliendo'); $('c-hoja').classList.remove('c-saliendo');
  document.body.style.overflow = 'hidden';
  setTimeout(() => { if (!$('c-nombre').value) $('c-nombre').focus({ preventScroll: true }); }, 380);
}

function cerrarForm(instantaneo) {
  if ($('c-hoja').hidden || estado.enviando) return;
  const terminar = () => {
    $('c-velo').hidden = true; $('c-hoja').hidden = true;
    document.body.style.overflow = '';
    if (ultimoFoco && ultimoFoco.focus) ultimoFoco.focus({ preventScroll: true });
  };
  if (instantaneo || sinMovimiento()) { terminar(); return; }
  $('c-velo').classList.add('c-saliendo'); $('c-hoja').classList.add('c-saliendo');
  setTimeout(terminar, 290);
}

$('c-velo').addEventListener('click', () => cerrarForm());
$('c-hoja-cerrar').addEventListener('click', () => cerrarForm());
$('c-exito-volver').addEventListener('click', () => cerrarForm());
document.addEventListener('keydown', (e) => {
  // Flechas del teclado: pasan las fotos del visor o, si no está abierto, las de la ficha.
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    if (e.target.matches && e.target.matches('input, textarea, select')) return;
    const direccion = e.key === 'ArrowRight' ? 1 : -1;
    if (!$('c-visor').hidden) { e.preventDefault(); moverGaleria($('c-visor-pista'), direccion); return; }
    if (!$('c-hoja').hidden) return;
    const pista = $('c-galeria-pista');
    if (pista && !$('c-vista-ficha').hidden) { e.preventDefault(); moverGaleria(pista, direccion); }
    return;
  }
  if (e.key !== 'Escape') return;
  const vend = $('c-vend-lista');
  if (vend && !vend.hidden) { alternarVendedores(false); $('c-vend-btn').focus(); return; }
  if (!$('c-visor').hidden) cerrarVisor(); else cerrarForm();
});

// Deslizar la hoja hacia abajo la cierra (celular).
(() => {
  const hoja = $('c-hoja');
  let y0 = null, dy = 0;
  hoja.addEventListener('touchstart', (e) => { if (hoja.scrollTop <= 0 && !e.target.closest('input,textarea')) { y0 = e.touches[0].clientY; dy = 0; } }, { passive: true });
  hoja.addEventListener('touchmove', (e) => {
    if (y0 === null) return;
    dy = Math.max(0, e.touches[0].clientY - y0);
    hoja.style.transform = `translateY(${dy}px)`;
  }, { passive: true });
  hoja.addEventListener('touchend', () => {
    if (y0 === null) return;
    y0 = null; hoja.style.transform = '';
    if (dy > 110) cerrarForm();
  });
})();

function telefonoValido(t) {
  const d = String(t || '').replace(/\D/g, '');
  return d.length >= 8 && d.length <= 15;
}

$('c-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (estado.enviando) return;
  const nombreTxt = $('c-nombre').value.trim().replace(/\s+/g, ' ');
  const tel = $('c-telefono').value.trim();
  const mensaje = $('c-mensaje').value.trim();
  document.querySelectorAll('.c-campo').forEach((c) => c.classList.remove('c-invalido'));
  let error = '';
  if (nombreTxt.length < 2) { error = 'Poné tu nombre.'; $('c-nombre').closest('.c-campo').classList.add('c-invalido'); $('c-nombre').focus(); }
  else if (!telefonoValido(tel)) { error = 'Revisá el número de WhatsApp (con código de área).'; $('c-telefono').closest('.c-campo').classList.add('c-invalido'); $('c-telefono').focus(); }
  $('c-error').textContent = error;
  if (error) return;

  const boton = $('c-enviar');
  estado.enviando = true;
  boton.classList.add('c-cargando'); boton.disabled = true;
  try {
    await pedir({}, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...(estado.fijo ? { fijo: '1' } : estado.corto ? { c: estado.corto } : { t: estado.token }), codigo: estado.actual.codigo, tipo: estado.tipoForm,
        nombre: nombreTxt, telefono: tel, mensaje, sitio: $('c-sitio').value,
        operacionId: idOperacion()
      })
    });
    idOperacion.actual = null;
    const primero = nombreTxt.split(' ')[0];
    $('c-exito-titulo').textContent = `¡Listo, ${primero}!`;
    $('c-exito-texto').textContent = `Recibimos tu ${estado.tipoForm === 'reserva' ? 'pedido de reserva' : 'consulta'} por el ${nombre(estado.actual)}. Te escribimos por WhatsApp a la brevedad.`;
    $('c-hoja-form').hidden = true;
    $('c-hoja-exito').hidden = false;
    $('c-mensaje').value = '';
    if (navigator.vibrate) navigator.vibrate(12);
  } catch (err) {
    $('c-error').textContent = err.estado === 429 ? 'Mandaste varias consultas seguidas. Esperá un rato y volvé a intentar.' : err.message;
  } finally {
    estado.enviando = false;
    boton.classList.remove('c-cargando'); boton.disabled = false;
  }
});

// Un mismo envío reintentado conserva su id: el servidor no lo duplica.
function idOperacion() {
  if (!idOperacion.actual) idOperacion.actual = crypto.randomUUID ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); });
  return idOperacion.actual;
}
['c-nombre', 'c-telefono', 'c-mensaje'].forEach((id) => $(id).addEventListener('input', () => { idOperacion.actual = null; }));

// ---------- Toast ----------
let toastTimer;
function toast(texto) {
  const t = $('c-toast');
  t.textContent = texto; t.hidden = false;
  t.style.animation = 'none'; void t.offsetWidth; t.style.animation = '';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 2400);
}

// ---------- Demo ----------
function demo(params, opciones) {
  const V = [
    { codigo: 'V-101', estado: 'disponible', condicion: 'usado', tipo: 'UTV', marca: 'Polaris', modelo: 'RZR Pro R', anio: 2023, color: 'Gris', uso_valor: 1850, uso_unidad: 'km', extras: ['Techo', 'Parabrisas', 'Audio', 'Luces LED'], papeles_al_dia: true, tour_url: 'https://my.matterport.com/show/?m=Ng6oJejSkAv', moneda: 'USD', precio: 32500, descripcion: 'Service de los 1.500 km hecho en concesionario. Cubiertas al 70%. Nunca volcó, siempre guardado bajo techo.', fotos: [{ url: '/assets/login-fondo.jpg' }, { url: '/assets/marcas/polaris-utv.png' }, { url: '/assets/login-fondo.jpg' }] },
    { codigo: 'V-102', estado: 'reservado', condicion: 'nuevo', tipo: 'UTV', marca: 'Can-Am', modelo: 'Maverick X3 RS', anio: 2025, color: 'Naranja', uso_valor: 0, uso_unidad: 'km', extras: ['Malacate'], papeles_al_dia: false, moneda: 'USD', precio: 41900, fotos: [{ url: '/assets/marcas/can-am-utv.png' }] },
    { codigo: 'V-103', estado: 'disponible', condicion: 'usado', tipo: 'ATV', marca: 'Honda', modelo: 'TRX 420 FA', anio: 2021, color: 'Rojo', uso_valor: 3200, uso_unidad: 'km', extras: ['Malacate', 'Baúl'], papeles_al_dia: true, moneda: 'USD', precio: 7800, descripcion: 'Muy cuidado, uso recreativo. Se entrega con service hecho.', fotos: [{ url: '/assets/marcas/honda-atv.png' }] },
    { codigo: 'V-105', estado: 'disponible', condicion: 'usado', tipo: 'UTV', marca: 'Kawasaki', modelo: 'Teryx KRX 1000', anio: 2022, uso_valor: 210, uso_unidad: 'hs', extras: [], moneda: 'USD', precio: 24900, fotos: [{ url: '/assets/marcas/kawasaki-utv.png' }] },
    { codigo: 'V-107', estado: 'disponible', condicion: 'nuevo', tipo: 'MX', marca: 'KTM', modelo: '250 SX-F', anio: 2025, color: 'Naranja', uso_valor: 0, uso_unidad: 'hs', extras: [], moneda: 'USD', precio: 11900, fotos: [{ url: '/assets/marcas/ktm-mx.png' }] }
  ];
  const general = { ok: true, negocio: { nombre: window.MARCA.nombre, ciudad: window.MARCA.ciudad, whatsapp: '5490000000000', vendedores: [{ nombre: 'Vendedor de prueba', whatsapp: '5490000000001' }] }, opciones: { precios: true } };
  return new Promise((ok, mal) => setTimeout(() => {
    if (opciones) {
      const b = JSON.parse(opciones.body);
      if (b.sitio) return ok({ ok: true }); // el bot cree que salió bien
      return ok({ ok: true });
    }
    if (params.codigo) {
      const v = V.find((x) => x.codigo === params.codigo);
      return v ? ok({ ...general, vehiculo: v }) : mal(Object.assign(new Error('Este vehículo ya no está publicado'), { noDisponible: true, estado: 404 }));
    }
    ok({ ...general, vehiculos: V.map((v) => ({ ...v, fotos: v.fotos.slice(0, 1), cantidad_fotos: v.fotos.length })) });
  }, opciones ? 900 : 450));
}

// ---------- Inicio ----------
function iniciar() {
  const { token, codigo } = leerRuta();
  estado.token = token;
  if (!estado.demo && !estado.fijo && !RE_TOKEN.test(token) && !RE_CORTO.test(estado.corto)) {
    mostrarEstado('Este link no es válido', 'Revisá que se haya copiado completo o pedí uno nuevo.');
    return;
  }
  if (codigo) {
    // Entró directo a un vehículo (link compartido por WhatsApp): se abre la ficha,
    // y al volver se carga el resto del catálogo.
    history.replaceState(null, '', urlDe(codigo));
    abrirFicha({ codigo }, { sinHistorial: true });
    if (!estado.cargado) pedir({}).then((d) => { aplicarDatosGenerales(d); estado.vehiculos = d.vehiculos || []; estado.cargado = true; pintarFiltros(); pintarLista(); }).catch(() => {});
  } else {
    mostrarVista('lista');
    cargarLista();
  }
}

iniciar();
