// =====================================================================
// Apartado VENTAS — stock de vehículos en venta (propios y a consignación)
// =====================================================================
// Backend: /api/ventas y tablas ventas_* en Supabase.
//
// Se apoya en funciones globales de app.js / ui/formato.js:
//   empleadoActual, esAdmin, apiFetch, esc, prolijo, formatearFecha,
//   hoyLocal, crearFotoMarca, iniciarCarga, terminarCarga, mostrarToast,
//   confirmarAccion, abrirHoja, cerrarHoja, linkWhatsapp, cambiarVistaAnimada.
//
// Cómo probarlo antes de que exista el backend: abrir la app con
// ?ventas=demo (queda activo en esa pestaña; ?ventas=off lo apaga).
// Un admin ve el selector y trabaja con datos de ejemplo en memoria.

// Codex: poner en true cuando /api/ventas esté publicado.
// Nombre del tipo de vehículo según marca.json (ej. ATV → Cuatriciclo).
const nombreTipo = (codigo) => (window.MARCA.tipos.find((t) => t.codigo === codigo) || {}).nombre || codigo || '';
const VENTAS_HABILITADO = true;
// El costo y la ganancia solo los ve (y carga) el admin.
const VENTAS_COSTO_SOLO_ADMIN = true;
const API_VENTAS_URL = '/api/ventas';
const VENTAS_MAX_FOTOS = 10;
const VENTAS_DIAS_ALERTA = 90;
const CLAVE_ULTIMA_AREA = 'ventas.ultimaArea';
const CLAVE_DOBLE_ACCESO = 'ventas.usuarioDobleAcceso';

const EXTRAS_COMUNES = ['Techo', 'Parabrisas', 'Malacate', 'Baúl', 'Luces LED', 'Barra de luces',
  'Audio', 'Puertas', 'Espejos', 'Paragolpes', 'Lona / cubre', 'Trailer', 'GPS', 'Cubiertas nuevas'];

const ventas = {
  demo: false,
  stock: [],
  cargado: false,
  cargando: null,
  versionDatos: 0,
  vista: 'stock',          // stock | reservas | vendidos | numeros | ficha | form
  vistaLista: 'stock',     // a qué lista vuelve la ficha
  filtro: 'todos',
  texto: '',
  actual: null,            // vehículo abierto en la ficha
  editando: null,          // vehículo que se está editando (null = alta)
  fotosForm: [],           // [{ id, url, blob, preview }]
  extrasForm: new Set(),
  propiedad: 'propio',
  areaElegidaLogin: null,
  formAbierto: false,      // el formulario de alta/edición está a la vista
  formOrigen: null,        // botón desde el que se abrió (edición)
  formInicial: '',         // para avisar si se descartan cambios
  areas: []
};

// ---------- Modo demostración ----------
(function leerModoDemo() {
  try {
    const param = new URLSearchParams(location.search).get('ventas');
    if (param === 'demo') sessionStorage.setItem('ventas.demo', '1');
    if (param === 'off') sessionStorage.removeItem('ventas.demo');
    ventas.demo = sessionStorage.getItem('ventas.demo') === '1';
  } catch (err) {}
})();

function ventasDisponible() {
  return VENTAS_HABILITADO || ventas.demo;
}

// ---------- Permisos y apartados ----------
// Codex: si /api/auth devuelve empleado.areas (['guarderia','ventas']),
// se usa eso. Si no, se deduce del rol.
function areasPermitidas(empleado) {
  if (!empleado) return [];
  if (Array.isArray(empleado.areas) && empleado.areas.length) {
    return empleado.areas.filter((a) => a === 'guarderia' || (a === 'ventas' && ventasDisponible()));
  }
  const rol = String(empleado.rol || '').toLowerCase();
  if (rol === 'admin') return ventasDisponible() ? ['guarderia', 'ventas'] : ['guarderia'];
  if (rol === 'ventas') return ['ventas'];
  return ['guarderia'];
}

function puedeVerCosto() {
  return !VENTAS_COSTO_SOLO_ADMIN || esAdmin(empleadoActual());
}

function usuarioDe(empleado) {
  return String((empleado && (empleado.usuario || empleado.nombre)) || '').trim().toLowerCase();
}

function leerUltimaArea(empleado) {
  try { return localStorage.getItem(`${CLAVE_ULTIMA_AREA}.${usuarioDe(empleado)}`); } catch (err) { return null; }
}

function guardarUltimaArea(area) {
  try { localStorage.setItem(`${CLAVE_ULTIMA_AREA}.${usuarioDe(empleadoActual())}`, area); } catch (err) {}
}

// Lo llama iniciarApp() de app.js justo después de mostrar la app.
// Devuelve 'solo-ventas' si el usuario no tiene nada de guardería.
function ventasAlIniciar(empleado) {
  reiniciarCatalogoVentas();
  const areas = areasPermitidas(empleado);
  ventas.areas = areas;
  try {
    if (areas.includes('guarderia') && areas.includes('ventas')) localStorage.setItem(CLAVE_DOBLE_ACCESO, usuarioDe(empleado));
    else if (localStorage.getItem(CLAVE_DOBLE_ACCESO) === usuarioDe(empleado)) localStorage.removeItem(CLAVE_DOBLE_ACCESO);
  } catch (err) {}

  let area = 'guarderia';
  if (areas.length === 1) area = areas[0];
  else if (areas.includes('ventas')) area = ventas.areaElegidaLogin || leerUltimaArea(empleado) || 'guarderia';
  ventas.areaElegidaLogin = null;

  const dobles = areas.length > 1;
  document.getElementById('btn-cambiar-area').hidden = !dobles;
  document.getElementById('v-nav-usuario-nombre').textContent = (empleado && empleado.nombre) || '';
  document.getElementById('v-nav-usuario-rol').textContent = typeof nombreRol === 'function' ? nombreRol(empleado && empleado.rol) : '';
  document.getElementById('v-nav-usuario-avatar').textContent = String((empleado && empleado.nombre) || '?').trim().charAt(0).toUpperCase();
  document.getElementById('v-demo').hidden = !ventas.demo;

  aplicarArea(area, { inicial: true });
  return area === 'ventas' && !areas.includes('guarderia') ? 'solo-ventas' : area;
}

function aplicarArea(area, opciones) {
  opciones = opciones || {};
  const enVentas = area === 'ventas';
  const hacer = () => {
    document.documentElement.classList.toggle('area-ventas', enVentas);
    document.getElementById('app-ventas').hidden = !enVentas;
    document.getElementById('texto-cambiar-area').textContent = enVentas ? 'Ir a Guardería' : 'Ir a Ventas';
    if (ventas.formAbierto) ocultarFormCapa({ instantaneo: true });
    window.scrollTo(0, 0);
    if (enVentas) {
      irVentas(ventas.vista === 'ficha' ? ventas.vistaLista : ventas.vista, { sinAnimar: true });
      burbujaVentasUbicada = false;
      requestAnimationFrame(posicionarBurbujaVentas);
      cargarStock();
    }
  };
  if (!opciones.inicial) {
    guardarUltimaArea(area);
    cerrarHoja({ sinFoco: true });
    if (typeof cambiarVistaAnimada === 'function') cambiarVistaAnimada(hacer); else hacer();
  } else {
    hacer();
  }
}

function areaActual() {
  return document.documentElement.classList.contains('area-ventas') ? 'ventas' : 'guarderia';
}

function cambiarDeArea() {
  if (ventas.areas.length < 2) return;
  aplicarArea(areaActual() === 'ventas' ? 'guarderia' : 'ventas');
}

// ---------- Selector del login ----------
// Solo aparece si el usuario escrito es uno que la última vez entró con
// acceso a los dos apartados (un empleado de un solo apartado nunca lo ve).
const loginArea = document.getElementById('login-area');
const loginAreaSelector = document.getElementById('login-area-selector');

function actualizarSelectorLogin() {
  let doble = '';
  try { doble = localStorage.getItem(CLAVE_DOBLE_ACCESO) || ''; } catch (err) {}
  const escrito = String(document.getElementById('input-usuario').value || '').trim().toLowerCase();
  const mostrar = ventasDisponible() && doble && escrito === doble;
  if (loginArea.hidden === !!mostrar) {
    loginArea.hidden = !mostrar;
    if (mostrar) {
      const ultima = (() => { try { return localStorage.getItem(`${CLAVE_ULTIMA_AREA}.${doble}`); } catch (err) { return null; } })();
      marcarAreaLogin(ultima === 'ventas' ? 'ventas' : 'guarderia');
    }
  }
  if (!mostrar && ventas.areaElegidaLogin) {
    // Sin selector, el login vuelve a verse como el de guardería.
    ventas.areaElegidaLogin = null;
    pintarLoginSegunArea('guarderia', false);
  }
}

// El texto chico de arriba del login ("Guardería de Vehículos") cambia
// según el apartado elegido, con un pequeño efecto de rodillo.
const ojoLogin = document.querySelector('#vista-login .login-ojo');
const TEXTO_OJO_GUARDERIA = ojoLogin ? ojoLogin.textContent : 'Guardería de Vehículos';
const TEXTO_OJO_VENTAS = 'Ventas de Vehículos';

function cambiarOjoLogin(texto, animar) {
  if (!ojoLogin || ojoLogin.textContent === texto) return;
  if (!animar || !ojoLogin.animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    ojoLogin.textContent = texto;
    return;
  }
  ojoLogin.animate({ transform: ['translateY(0)', 'translateY(-8px)'], opacity: [1, 0] }, { duration: 140, easing: 'ease-in' })
    .finished.then(() => {
      ojoLogin.textContent = texto;
      ojoLogin.animate({ transform: ['translateY(8px)', 'translateY(0)'], opacity: [0, 1] }, { duration: 260, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1.2)' });
    }).catch(() => { ojoLogin.textContent = texto; });
}

function pintarLoginSegunArea(area, animar) {
  const enVentas = area === 'ventas';
  document.querySelector('#form-login .btn-login').classList.toggle('btn-login-ventas', enVentas);
  if (ojoLogin) ojoLogin.classList.toggle('login-ojo-ventas', enVentas);
  cambiarOjoLogin(enVentas ? TEXTO_OJO_VENTAS : TEXTO_OJO_GUARDERIA, animar);
}

function marcarAreaLogin(area, animar) {
  const cambio = animar && ventas.areaElegidaLogin && ventas.areaElegidaLogin !== area;
  ventas.areaElegidaLogin = area;
  loginAreaSelector.classList.toggle('en-ventas', area === 'ventas');
  loginAreaSelector.querySelectorAll('[data-area]').forEach((b) => {
    const activa = b.dataset.area === area;
    b.classList.toggle('activa', activa);
    b.setAttribute('aria-checked', activa ? 'true' : 'false');
    if (activa && cambio) { b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); }
  });
  if (cambio && navigator.vibrate) { try { navigator.vibrate(8); } catch (err) {} }
  pintarLoginSegunArea(area, cambio);
}

loginAreaSelector.addEventListener('click', (e) => {
  if (Date.now() - (loginAreaSelector.deslizadoEn || 0) < 400) return;
  const b = e.target.closest('[data-area]');
  if (b) marcarAreaLogin(b.dataset.area, true);
});

// También se puede deslizar el dedo sobre el selector.
loginAreaSelector.addEventListener('pointerdown', (e) => { loginAreaSelector.inicioX = e.clientX; });
loginAreaSelector.addEventListener('pointerup', (e) => {
  if (loginAreaSelector.inicioX == null) return;
  const dx = e.clientX - loginAreaSelector.inicioX;
  loginAreaSelector.inicioX = null;
  if (Math.abs(dx) < 24) return;
  loginAreaSelector.deslizadoEn = Date.now();
  marcarAreaLogin(dx > 0 ? 'ventas' : 'guarderia', true);
});
loginAreaSelector.addEventListener('pointercancel', () => { loginAreaSelector.inicioX = null; });
document.getElementById('input-usuario').addEventListener('input', actualizarSelectorLogin);
document.getElementById('input-usuario').addEventListener('change', actualizarSelectorLogin);

function sincronizarSelectorLogin() {
  actualizarSelectorLogin();
  // Algunos navegadores autocompletan el usuario después de mostrar la página.
  // Son comprobaciones locales y acotadas; no hacen consultas al servidor.
  for (const demora of [100, 500, 1500]) setTimeout(actualizarSelectorLogin, demora);
}

// Con scripts defer, un timer de 0 ms puede adelantarse a app.js si aún
// se está descargando. DOMContentLoaded espera que terminen ambos scripts.
if (document.readyState === 'complete') sincronizarSelectorLogin();
else document.addEventListener('DOMContentLoaded', sincronizarSelectorLogin, { once: true });
window.addEventListener('pageshow', sincronizarSelectorLogin);
document.getElementById('input-usuario').addEventListener('focus', sincronizarSelectorLogin);

// ---------- Botones para cambiar de apartado ----------
// Se cambia desde Ajustes ("Ir a Ventas" / "Ir a Guardería").
document.getElementById('btn-cambiar-area').addEventListener('click', cambiarDeArea);
document.getElementById('v-btn-ajustes').addEventListener('click', (e) => {
  document.getElementById('btn-ajustes').click();
  disparadorHoja = e.currentTarget;
});
document.querySelectorAll('[data-v-cerrar-hoja]').forEach((b) => b.addEventListener('click', () => cerrarHoja()));

document.getElementById('btn-logout').addEventListener('click', () => {
  reiniciarCatalogoVentas();
  ++ventas.versionDatos;
  if (ventas.formAbierto) ocultarFormCapa({ instantaneo: true });
  document.documentElement.classList.remove('area-ventas');
  document.getElementById('app-ventas').hidden = true;
  ventas.stock = [];
  ventas.cargado = false;
  ventas.vista = 'stock';
  ventas.vistaLista = 'stock';
  setTimeout(actualizarSelectorLogin, 50);
});

// ---------- Formato ----------
function numeroDe(valor) {
  const n = Number(String(valor == null ? '' : valor).replace(/[^\d]/g, ''));
  return Number.isFinite(n) ? n : 0;
}

function dinero(monto, moneda) {
  if (monto === null || monto === undefined || monto === '') return '—';
  const n = Number(monto) || 0;
  return `${moneda === 'ARS' ? '$' : 'US$'} ${n.toLocaleString('es-AR')}`;
}

function normalizar(texto) {
  return String(texto || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
}

function nombreVehiculo(v) {
  // La marca se acomoda (POLARIS → Polaris); el modelo se respeta como se cargó (TRX 420 FA).
  return [v.marca ? prolijo(v.marca) : '', String(v.modelo || '').trim()].filter(Boolean).join(' ') || 'Vehículo';
}

function textoUso(v) {
  if (v.uso_valor === null || v.uso_valor === undefined || v.uso_valor === '') return '';
  return `${Number(v.uso_valor).toLocaleString('es-AR')} ${v.uso_unidad === 'hs' ? 'hs' : 'km'}`;
}

function textoCondicion(v) {
  return v.condicion === 'nuevo' ? 'Nuevo' : v.condicion === 'usado' ? 'Usado' : '';
}

function diasEnStock(v) {
  const desde = String(v.fecha_ingreso || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(desde)) return null;
  const hasta = String((v.venta && v.venta.fecha) || hoyLocal()).slice(0, 10);
  const ms = new Date(`${hasta}T12:00:00`) - new Date(`${desde}T12:00:00`);
  return Math.max(0, Math.round(ms / 86400000));
}

const ESTADOS = {
  disponible: ['v-badge-disponible', 'Disponible'],
  reservado: ['v-badge-reservado', 'Reservado'],
  vendido: ['v-badge-vendido', 'Vendido']
};

function badgeEstado(v) {
  const e = ESTADOS[v.estado] || ESTADOS.disponible;
  return `<span class="v-badge ${e[0]}">${e[1]}</span>`;
}

function fotoPortada(v) {
  return (v.fotos && v.fotos[0] && v.fotos[0].url) || '';
}

function imagenVehiculo(v, clase) {
  const url = fotoPortada(v);
  if (url) return `<img class="${clase}" src="${esc(url)}" alt="" loading="lazy" decoding="async" />`;
  const span = document.createElement('span');
  span.appendChild(crearFotoMarca(v.marca, v.tipo));
  span.firstChild.classList.add(clase, 'v-foto-marca');
  return span.innerHTML;
}

// ---------- Datos (API o demo) ----------
function nuevoIdOperacion() {
  if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => (Math.random() * 16 | 0).toString(16));
}

async function pedirVentas(url, opciones) {
  if (ventas.demo) return demoResponder(url, opciones);
  const resp = await apiFetch(url, opciones);
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || data.error) throw new Error(data.error || 'No se pudo conectar. Revisá tu conexión e intentá de nuevo.');
  return data;
}

async function accionVentas(action, datos) {
  if (ventas.demo) return pedirVentas(API_VENTAS_URL, {method:'POST',body:JSON.stringify({action,...datos})});
  const firma = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(datos)))),b=>b.toString(16).padStart(2,'0')).join('');
  const clave = 'ventas:'+action+':'+(datos.codigo || 'nuevo');
  const id = operacionPendiente(clave, firma).id;
  const resultado = await pedirVentas(API_VENTAS_URL, {
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,operacionId:id,...datos})
  });
  olvidarOperacion(clave);
  return resultado;
}

function guardarEnLista(v) {
  const i = ventas.stock.findIndex((x) => x.codigo === v.codigo);
  if (i >= 0) ventas.stock[i] = { ...ventas.stock[i], ...v };
  else ventas.stock.unshift(v);
}

async function cargarStock(opciones) {
  opciones = opciones || {};
  if (ventas.cargando) return ventas.cargando;
  if (ventas.cargado && !opciones.forzar) { pintarVistaActual(); return null; }
  if (!ventas.cargado) pintarEsqueleto();
  document.getElementById('v-error-lista').textContent = '';
  ventas.cargando = (async () => {
    const version = ventas.versionDatos;
    try {
      const data = await pedirVentas(`${API_VENTAS_URL}?lista=1`);
      if (version !== ventas.versionDatos) return;
      ventas.stock = data.resultados || [];
      ventas.cargado = true;
      refrescarConsultas();
      cargarCatalogo();
    } catch (err) {
      document.getElementById('v-error-lista').textContent = err.message;
      if (!ventas.cargado) document.getElementById('v-lista').innerHTML = '';
    } finally {
      ventas.cargando = null;
      pintarVistaActual();
    }
  })();
  return ventas.cargando;
}

// ---------- Navegación interna ----------
const VISTAS_LISTA = ['stock', 'reservas', 'vendidos'];
const vistaLista = document.getElementById('v-vista-lista');
const vistaNumeros = document.getElementById('v-vista-numeros');
const vistaFichaV = document.getElementById('v-vista-ficha');
const vistaConsultasV = document.getElementById('v-vista-consultas');
const formV = document.getElementById('v-form');
const navV = document.getElementById('v-nav');

function irVentas(destino, opciones) {
  opciones = opciones || {};
  if (destino === 'nuevo') { abrirFormVentas(null); return; }
  ventas.vista = destino;
  if (VISTAS_LISTA.includes(destino)) ventas.vistaLista = destino;
  const esLista = VISTAS_LISTA.includes(destino);
  vistaLista.hidden = !esLista;
  vistaNumeros.hidden = destino !== 'numeros';
  vistaFichaV.hidden = destino !== 'ficha';
  vistaConsultasV.hidden = destino !== 'consultas';
  document.getElementById('v-btn-catalogo').hidden = destino !== 'stock';
  document.getElementById('v-btn-ml-precios').hidden = destino !== 'stock' || !ventas.mlCorriendo;
  document.getElementById('btn-ml-ajustes').classList.toggle('ajuste-oculto', ventas.demo);
  if (destino !== 'stock') document.getElementById('v-ml-precios-resultado').hidden = true;
  navV.classList.toggle('v-nav-sin-activo', destino === 'consultas');
  document.getElementById('app-ventas').classList.toggle('v-en-detalle', destino === 'ficha');
  const titulos = { stock: 'Stock', reservas: 'Reservas', vendidos: 'Vendidos', numeros: 'Números', consultas: 'Consultas' };
  document.getElementById('v-titulo').textContent = titulos[destino] || 'Stock';
  if (!ventas.formAbierto) marcarNav(destino === 'ficha' ? ventas.vistaLista : destino === 'consultas' ? '' : destino);
  if (!opciones.sinScroll) window.scrollTo(0, 0);
  pintarVistaActual();
  if (!opciones.sinAnimar) {
    const el = esLista ? vistaLista : destino === 'numeros' ? vistaNumeros : destino === 'consultas' ? vistaConsultasV : null;
    if (el) { el.classList.remove('v-entrar'); void el.offsetWidth; el.classList.add('v-entrar'); }
  }
}

// --- Barra de abajo: es la misma de guardería (mismas clases), así que
// la burbuja se mueve igual: se le pasa la posición en --nav-x.
let burbujaVentasUbicada = false;

function posicionarBurbujaVentas() {
  const activo = navV.querySelector('.nav-item.activo');
  if (!activo || activo.offsetParent === null) return;
  const caja = navV.getBoundingClientRect();
  const boton = activo.getBoundingClientRect();
  if (!caja.width) return;
  const x = Math.round(boton.left - caja.left + boton.width / 2);
  if (!burbujaVentasUbicada) {
    navV.classList.add('nav-sin-anim');
    navV.style.setProperty('--nav-x', `${x}px`);
    requestAnimationFrame(() => requestAnimationFrame(() => navV.classList.remove('nav-sin-anim')));
    burbujaVentasUbicada = true;
  } else {
    navV.style.setProperty('--nav-x', `${x}px`);
  }
}

window.addEventListener('resize', () => {
  burbujaVentasUbicada = false;
  posicionarBurbujaVentas();
});

function marcarNav(destino) {
  navV.querySelectorAll('.nav-item').forEach((b) => {
    const activo = b.dataset.vIr === destino;
    b.classList.toggle('activo', activo);
    if (activo && destino !== 'nuevo') b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  posicionarBurbujaVentas();
}

navV.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-v-ir]');
  if (!b) return;
  const destino = b.dataset.vIr;
  if (ventas.formAbierto) {
    // Con el formulario abierto el + es una ✕ que lo cierra (como en guardería).
    if (destino === 'nuevo') { cerrarFormVentas(); return; }
    if (!(await puedeDescartarForm())) return;
    ocultarFormCapa({ hacia: b });
  }
  if (destino === 'stock' && ventas.vista === 'stock') ventas.filtro = 'todos';
  irVentas(destino);
});

function pintarVistaActual() {
  if (VISTAS_LISTA.includes(ventas.vista)) pintarLista();
  else if (ventas.vista === 'numeros') pintarNumeros();
  else if (ventas.vista === 'consultas') pintarConsultas();
  pintarSubtitulo();
  const reservas = ventas.stock.filter((v) => v.estado === 'reservado').length;
  const contador = document.getElementById('v-nav-reservas');
  contador.hidden = !reservas;
  contador.textContent = reservas;
}

function pintarSubtitulo() {
  const activos = ventas.stock.filter((v) => v.estado !== 'vendido').length;
  const sub = !ventas.cargado ? 'Cargando…'
    : ventas.vista === 'vendidos' ? (() => { const n = ventas.stock.filter((v) => v.estado === 'vendido').length; return `${n} ${n === 1 ? 'vendido' : 'vendidos'}`; })()
    : ventas.vista === 'consultas' ? (() => { const n = consultasNuevas().length; return n ? `${n} ${n === 1 ? 'nueva' : 'nuevas'} · desde el catálogo` : 'Desde el catálogo para clientes'; })()
    : ventas.vista === 'reservas' ? (() => { const n = ventas.stock.filter((v) => v.estado === 'reservado').length; return `${n} ${n === 1 ? 'reservado' : 'reservados'}`; })()
    : `${activos} ${activos === 1 ? 'vehículo' : 'vehículos'} en venta`;
  document.getElementById('v-subtitulo').textContent = sub;
}

// ---------- Lista ----------
const FILTROS = [
  ['todos', 'Todos', (v) => v.estado !== 'vendido'],
  ['disponible', 'Disponibles', (v) => v.estado === 'disponible'],
  ['reservado', 'Reservados', (v) => v.estado === 'reservado'],
  ['nuevo', 'Nuevos', (v) => v.estado !== 'vendido' && v.condicion === 'nuevo'],
  ['usado', 'Usados', (v) => v.estado !== 'vendido' && v.condicion === 'usado'],
  ['consignacion', 'Consignación', (v) => v.estado !== 'vendido' && v.propiedad === 'consignacion'],
  ['viejos', `+${VENTAS_DIAS_ALERTA} días`, (v) => v.estado !== 'vendido' && (diasEnStock(v) || 0) > VENTAS_DIAS_ALERTA]
];

function coincideTexto(v, texto) {
  if (!texto) return true;
  const campos = normalizar([v.codigo, v.marca, v.modelo, v.anio, v.color, v.chasis, v.motor, v.dueno_nombre,
    (v.extras || []).join(' '), textoCondicion(v)].join(' '));
  return normalizar(texto).split(' ').every((p) => campos.includes(p));
}

function vehiculosDeLaVista() {
  let lista = ventas.stock;
  if (ventas.vista === 'reservas') lista = lista.filter((v) => v.estado === 'reservado');
  else if (ventas.vista === 'vendidos') lista = lista.filter((v) => v.estado === 'vendido');
  else lista = lista.filter((FILTROS.find((f) => f[0] === ventas.filtro) || FILTROS[0])[2]);
  lista = lista.filter((v) => coincideTexto(v, ventas.texto));
  const orden = ventas.vista === 'vendidos'
    ? (a, b) => String((b.venta || {}).fecha || '').localeCompare(String((a.venta || {}).fecha || ''))
    : (a, b) => String(b.fecha_ingreso || '').localeCompare(String(a.fecha_ingreso || ''));
  return [...lista].sort(orden);
}

function pintarEsqueleto() {
  document.getElementById('v-lista').innerHTML = '<div class="v-card v-card-esqueleto"><span class="skeleton-bloque"></span></div>'.repeat(3);
}

function pintarResumen() {
  const mes = hoyLocal().slice(0, 7);
  const disp = ventas.stock.filter((v) => v.estado === 'disponible').length;
  const res = ventas.stock.filter((v) => v.estado === 'reservado').length;
  const vendMes = ventas.stock.filter((v) => v.estado === 'vendido' && String((v.venta || {}).fecha || '').startsWith(mes)).length;
  const tile = (n, t, filtro, dest) => `<button type="button" class="v-res${dest ? ' v-res-destacado' : ''}" data-v-filtro-rapido="${filtro}"><strong>${n}</strong><span>${t}</span></button>`;
  document.getElementById('v-resumen').innerHTML = ventas.cargado
    ? tile(disp, 'Disponibles', 'disponible') + tile(res, 'Reservados', 'reservas') + tile(vendMes, 'Vendidos (mes)', 'vendidos', true)
    : '';
}

function pintarFiltros() {
  const cont = document.getElementById('v-filtros');
  cont.hidden = ventas.vista !== 'stock';
  if (cont.hidden) return;
  cont.innerHTML = FILTROS.map(([clave, texto, fn]) => {
    const n = ventas.stock.filter(fn).length;
    if (clave === 'viejos' && !n) return '';
    return `<button type="button" role="tab" class="${ventas.filtro === clave ? 'activo' : ''}" data-v-filtro="${clave}" aria-selected="${ventas.filtro === clave}">${texto}<span>${n}</span></button>`;
  }).join('');
}

function tarjetaVehiculo(v, i) {
  const dias = diasEnStock(v);
  const viejo = v.estado !== 'vendido' && dias !== null && dias > VENTAS_DIAS_ALERTA;
  const detalle = [v.anio, textoCondicion(v), textoUso(v)].filter(Boolean).join(' · ');
  const precio = v.estado === 'vendido' && v.venta && v.venta.precio_final ? v.venta.precio_final : v.precio;
  return `<button type="button" class="v-card v-card-${esc(v.estado || 'disponible')}" data-v-codigo="${esc(v.codigo)}" style="--i:${i}">
    <span class="v-card-foto">${imagenVehiculo(v, 'v-card-img')}${badgeEstado(v)}${dias !== null ? `<span class="v-dias${viejo ? ' v-dias-alerta' : ''}">${v.estado === 'vendido' ? `Vendido en ${dias} d` : `${dias} ${dias === 1 ? 'día' : 'días'}`}</span>` : ''}</span>
    <span class="v-card-info">
      <span class="v-card-textos"><strong>${esc(nombreVehiculo(v))}</strong><span>${esc(detalle)}${v.propiedad === 'consignacion' ? ' · <em>Consignación</em>' : ''}</span></span>
      <span class="v-card-precio">${esc(dinero(precio, v.moneda))}<small>${esc(v.codigo)}</small></span>
    </span>
  </button>`;
}

// --- Forma de ver el stock: tarjetas grandes (4:3) o grilla de a dos.
// Se recuerda en este dispositivo.
const CLAVE_MODO_LISTA = 'ventas.modoLista';
let modoListaVentas = 'grande';
try { if (localStorage.getItem(CLAVE_MODO_LISTA) === 'grilla') modoListaVentas = 'grilla'; } catch (err) {}

function aplicarModoLista() {
  const grilla = modoListaVentas === 'grilla';
  document.getElementById('v-lista').classList.toggle('v-lista-grilla', grilla);
  const b = document.getElementById('v-btn-vista');
  b.classList.toggle('en-grilla', grilla);
  b.setAttribute('aria-pressed', grilla ? 'true' : 'false');
  b.setAttribute('aria-label', grilla ? 'Ver tarjetas grandes' : 'Ver en grilla de a dos');
}

document.getElementById('v-btn-vista').addEventListener('click', () => {
  modoListaVentas = modoListaVentas === 'grilla' ? 'grande' : 'grilla';
  try { localStorage.setItem(CLAVE_MODO_LISTA, modoListaVentas); } catch (err) {}
  const cambiar = () => { aplicarModoLista(); pintarLista(); };
  if (document.startViewTransition && !sinMovimiento()) document.startViewTransition(cambiar); else cambiar();
});
aplicarModoLista();

function pintarLista() {
  pintarResumen();
  pintarFiltros();
  const cont = document.getElementById('v-lista');
  if (!ventas.cargado) { if (!cont.children.length) pintarEsqueleto(); return; }
  const lista = vehiculosDeLaVista();
  if (!lista.length) {
    const vacio = ventas.texto ? 'No hay vehículos que coincidan con la búsqueda.'
      : ventas.vista === 'reservas' ? 'No hay vehículos reservados.'
      : ventas.vista === 'vendidos' ? 'Todavía no hay ventas registradas.'
      : 'No hay vehículos en esta lista. Tocá + para agregar uno.';
    cont.innerHTML = `<p class="v-vacio">${vacio}</p>`;
    return;
  }
  cont.innerHTML = lista.map(tarjetaVehiculo).join('');
}

document.getElementById('v-filtros').addEventListener('click', (e) => {
  const b = e.target.closest('[data-v-filtro]');
  if (!b) return;
  ventas.filtro = b.dataset.vFiltro;
  pintarLista();
});

document.getElementById('v-resumen').addEventListener('click', (e) => {
  const b = e.target.closest('[data-v-filtro-rapido]');
  if (!b) return;
  const f = b.dataset.vFiltroRapido;
  if (f === 'reservas' || f === 'vendidos') irVentas(f);
  else { ventas.filtro = f; irVentas('stock'); }
});

let temporizadorBuscarV = null;
document.getElementById('v-buscar').addEventListener('input', (e) => {
  clearTimeout(temporizadorBuscarV);
  temporizadorBuscarV = setTimeout(() => { ventas.texto = e.target.value.trim(); pintarLista(); }, 120);
});
document.getElementById('v-form-buscar').addEventListener('submit', (e) => {
  e.preventDefault();
  ventas.texto = document.getElementById('v-buscar').value.trim();
  pintarLista();
  document.getElementById('v-buscar').blur();
});

document.getElementById('v-lista').addEventListener('click', (e) => {
  const card = e.target.closest('[data-v-codigo]');
  if (card) abrirFichaVentas(card.dataset.vCodigo);
});

// ---------- Números ----------
function pintarNumeros() {
  if (!ventas.cargado) { vistaNumeros.innerHTML = ''; return; }
  const mes = hoyLocal().slice(0, 7);
  const activos = ventas.stock.filter((v) => v.estado !== 'vendido');
  const vendidosMes = ventas.stock.filter((v) => v.estado === 'vendido' && String((v.venta || {}).fecha || '').startsWith(mes));
  const sumaPor = (lista, campo) => lista.reduce((acc, v) => {
    const m = v.moneda === 'ARS' ? 'ARS' : 'USD';
    acc[m] = (acc[m] || 0) + (Number(campo(v)) || 0);
    return acc;
  }, {});
  const textoMonedas = (obj) => Object.keys(obj).length
    ? Object.entries(obj).filter(([, n]) => n).map(([m, n]) => dinero(n, m)).join(' + ') || dinero(0, 'USD')
    : dinero(0, 'USD');
  const valorStock = sumaPor(activos, (v) => v.precio);
  const facturado = sumaPor(vendidosMes, (v) => (v.venta || {}).precio_final || v.precio);
  const diasVenta = ventas.stock.filter((v) => v.estado === 'vendido').map(diasEnStock).filter((d) => d !== null);
  const promedio = diasVenta.length ? Math.round(diasVenta.reduce((a, b) => a + b, 0) / diasVenta.length) : null;
  const viejos = activos.filter((v) => (diasEnStock(v) || 0) > VENTAS_DIAS_ALERTA)
    .sort((a, b) => (diasEnStock(b) || 0) - (diasEnStock(a) || 0));
  const consignacion = activos.filter((v) => v.propiedad === 'consignacion').length;

  let ganancia = '';
  if (puedeVerCosto()) {
    const gan = sumaPor(vendidosMes, (v) => {
      const final = Number((v.venta || {}).precio_final || v.precio) || 0;
      if (v.propiedad === 'consignacion') return comisionDe(v, final);
      return v.costo ? final - Number(v.costo) : 0;
    });
    ganancia = `<div class="v-num v-num-verde"><span>Ganancia del mes</span><strong>${esc(textoMonedas(gan))}</strong><small>Propios: venta − costo · Consignación: comisión</small></div>`;
  }

  vistaNumeros.innerHTML = `
    <div class="v-numeros">
      <div class="v-num v-num-acento"><span>En venta ahora</span><strong>${activos.length}</strong><small>${consignacion} a consignación</small></div>
      <div class="v-num"><span>Vendidos este mes</span><strong>${vendidosMes.length}</strong><small>${promedio !== null ? `Tardan ${promedio} días en promedio` : 'Sin ventas todavía'}</small></div>
      <div class="v-num v-num-ancho"><span>Valor del stock (precio de venta)</span><strong>${esc(textoMonedas(valorStock))}</strong></div>
      <div class="v-num v-num-ancho"><span>Facturado este mes</span><strong>${esc(textoMonedas(facturado))}</strong></div>
      ${ganancia ? ganancia.replace('class="v-num ', 'class="v-num v-num-ancho ') : ''}
    </div>
    <section class="bloque"><h3 class="grupo-titulo">Hace más de ${VENTAS_DIAS_ALERTA} días en stock</h3>
      <div class="v-lista v-lista-compacta">${viejos.length ? viejos.map(tarjetaVehiculo).join('') : '<p class="v-vacio">Ninguno. Todo se está moviendo.</p>'}</div>
    </section>`;
}

vistaNumeros.addEventListener('click', (e) => {
  const card = e.target.closest('[data-v-codigo]');
  if (card) abrirFichaVentas(card.dataset.vCodigo);
});

function comisionDe(v, precioFinal) {
  const valor = Number(String(v.comision_valor || '').replace(',', '.')) || 0;
  if (v.comision_tipo === 'monto') return valor;
  if (v.comision_tipo === 'porcentaje') return Math.round((precioFinal || 0) * valor / 100);
  return 0;
}

// ---------- Ficha ----------
async function abrirFichaVentas(codigo) {
  const version = ventas.versionDatos;
  const resumen = ventas.stock.find((v) => v.codigo === codigo);
  if (resumen) { ventas.actual = resumen; pintarFichaVentas(resumen, { cargando: true }); }
  irVentas('ficha');
  try {
    const data = await pedirVentas(`${API_VENTAS_URL}?codigo=${encodeURIComponent(codigo)}`);
    if (version !== ventas.versionDatos) return;
    const v = data.vehiculo || data;
    if (!v || !v.codigo) throw new Error('No se encontró el vehículo');
    guardarEnLista(v);
    if (ventas.vista === 'ficha' && (!ventas.actual || ventas.actual.codigo === v.codigo)) {
      ventas.actual = v;
      pintarFichaVentas(v);
    }
  } catch (err) {
    if (!resumen) { mostrarToast(err.message); irVentas(ventas.vistaLista); }
  }
}

function filaDato(etiqueta, valor, extraClase) {
  if (valor === null || valor === undefined || valor === '') return '';
  return `<div class="fila fila-dato"><span class="fila-etiqueta">${esc(etiqueta)}</span><span class="fila-valor${extraClase ? ` ${extraClase}` : ''}">${valor}</span></div>`;
}

// Las fotos generan una línea por foto en el historial. Al dar de alta no se
// muestran (son parte del alta); después se juntan en una sola línea por día.
const ES_FOTO_HISTORIAL = /^fotos? (agregada|quitada|ordenadas)/i;
function historialResumido(lista) {
  const dia = (h) => String(h.fecha || '').slice(0, 10);
  const ingreso = lista.find((h) => h.tipo === 'ingreso');
  const resultado = [];
  lista.forEach((h) => {
    if (!ES_FOTO_HISTORIAL.test(h.titulo || '')) { resultado.push(h); return; }
    if (ingreso && dia(h) === dia(ingreso) && h.empleado === ingreso.empleado) return;
    const previo = resultado[resultado.length - 1];
    const grupo = previo && previo.fotos && dia(previo) === dia(h) && previo.empleado === h.empleado ? previo
      : resultado[resultado.push({ ...h, titulo: 'Fotos actualizadas', detalle: '', fotos: { agregada: 0, quitada: 0 } }) - 1];
    const accion = /agregada/i.test(h.titulo) ? 'agregada' : /quitada/i.test(h.titulo) ? 'quitada' : null;
    if (accion) grupo.fotos[accion]++;
    grupo.detalle = [['agregada', 'agregadas'], ['quitada', 'quitadas']]
      .filter(([k]) => grupo.fotos[k]).map(([k, pl]) => `${grupo.fotos[k]} ${grupo.fotos[k] === 1 ? k : pl}`).join(' · ');
  });
  return resultado;
}

function pintarFichaVentas(v, opciones) {
  opciones = opciones || {};
  const dias = diasEnStock(v);
  const viejo = v.estado !== 'vendido' && dias !== null && dias > VENTAS_DIAS_ALERTA;
  const fotos = (v.fotos || []).filter((f) => f && f.url);
  const galeria = fotos.length
    ? `<div class="v-galeria-pista" id="v-galeria-pista">${fotos.map((f) => `<img src="${esc(f.url)}" alt="" decoding="async" />`).join('')}</div>
       ${fotos.length > 1 ? `<button type="button" class="v-flecha v-flecha-izq" data-v-flecha="-1" aria-label="Foto anterior"><svg aria-hidden="true"><use href="#i-flecha-izq" /></svg></button><button type="button" class="v-flecha v-flecha-der" data-v-flecha="1" aria-label="Foto siguiente"><svg aria-hidden="true"><use href="#i-flecha-der" /></svg></button>` : ''}
       ${fotos.length > 1 ? `<span class="v-galeria-puntos" id="v-galeria-puntos">${fotos.map((_, i) => `<i class="${i ? '' : 'activo'}"></i>`).join('')}</span><span class="v-galeria-contador" id="v-galeria-contador">1 / ${fotos.length}</span>` : ''}`
    : `<div class="v-galeria-vacia">${imagenVehiculo(v, 'v-galeria-marca')}<span>Sin fotos todavía</span></div>`;

  const specs = [
    ['Año', v.anio], ['Uso', textoUso(v)], ['Tipo', nombreTipo(v.tipo)], ['Condición', textoCondicion(v)],
    ['Color', prolijo(v.color || '')], ['Papeles', v.papeles]
  ].filter(([, val]) => val).map(([t, val]) => `<div class="v-spec"><span>${esc(t)}</span><strong${t === 'Papeles' && /al d[ií]a/i.test(val) ? ' class="v-ok"' : ''}>${esc(val)}</strong></div>`).join('');

  let acciones = '';
  if (v.estado === 'disponible') {
    acciones = `<button type="button" class="v-accion" data-v-accion="reservar"><svg aria-hidden="true"><use href="#i-calendario" /></svg>Reservar</button>
      <button type="button" class="v-accion" data-v-accion="vender"><svg aria-hidden="true"><use href="#i-vendido" /></svg>Vendido</button>
      <button type="button" class="v-accion v-accion-wa" data-v-accion="compartir"><svg aria-hidden="true"><use href="#i-compartir" /></svg>Compartir</button>`;
  } else if (v.estado === 'reservado') {
    acciones = `<button type="button" class="v-accion" data-v-accion="cancelar-reserva"><svg aria-hidden="true"><use href="#i-cerrar" /></svg>Liberar</button>
      <button type="button" class="v-accion" data-v-accion="vender"><svg aria-hidden="true"><use href="#i-vendido" /></svg>Vendido</button>
      <button type="button" class="v-accion v-accion-wa" data-v-accion="compartir"><svg aria-hidden="true"><use href="#i-compartir" /></svg>Compartir</button>`;
  } else if (esAdmin(empleadoActual())) {
    acciones = `<button type="button" class="v-accion v-accion-ancha" data-v-accion="reabrir"><svg aria-hidden="true"><use href="#i-intercambio" /></svg>Volver a ponerlo en venta</button>`;
  }

  const reserva = v.estado === 'reservado' && v.reserva ? `
    <section class="bloque"><h3 class="grupo-titulo">Reserva</h3><div class="grupo">
      ${filaDato('Cliente', esc(prolijo(v.reserva.cliente || '')))}
      ${v.reserva.telefono ? `<div class="fila fila-dato"><span class="fila-etiqueta">WhatsApp</span><a class="fila-valor fila-link" href="${esc(linkWhatsapp(v.reserva.telefono, `Hola ${prolijo(v.reserva.cliente || '')}, te escribimos de ${window.MARCA.nombre} por la reserva de ${nombreVehiculo(v)}.`) || '#')}" target="_blank" rel="noopener">${esc(v.reserva.telefono)}</a></div>` : ''}
      ${filaDato('Seña', v.reserva.sena ? esc(dinero(v.reserva.sena, v.moneda)) : '')}
      ${filaDato('Reservado el', esc(formatearFecha(v.reserva.fecha)))}
      ${filaDato('Hasta', v.reserva.vence ? esc(formatearFecha(v.reserva.vence)) : '')}
    </div></section>` : '';

  const venta = v.estado === 'vendido' && v.venta ? `
    <section class="bloque"><h3 class="grupo-titulo">Venta</h3><div class="grupo">
      ${filaDato('Precio final', esc(dinero(v.venta.precio_final, v.moneda)))}
      ${filaDato('Comprador', esc(prolijo(v.venta.comprador || '')))}
      ${v.venta.telefono ? `<div class="fila fila-dato"><span class="fila-etiqueta">WhatsApp</span><a class="fila-valor fila-link" href="${esc(linkWhatsapp(v.venta.telefono, `Hola ${prolijo(v.venta.comprador || '')}, te escribimos de ${window.MARCA.nombre}.`) || '#')}" target="_blank" rel="noopener">${esc(v.venta.telefono)}</a></div>` : ''}
      ${filaDato('Forma de pago', esc({ contado: 'Contado', transferencia: 'Transferencia', financiado: 'Financiado' }[v.venta.forma_pago] || v.venta.forma_pago || ''))}
      ${filaDato('Permuta', esc(v.venta.permuta || ''))}
      ${filaDato('Fecha', esc(formatearFecha(v.venta.fecha)))}
    </div></section>` : '';

  let numeros = '';
  if (puedeVerCosto()) {
    const precioRef = Number((v.venta && v.venta.precio_final) || v.precio) || 0;
    const filas = [];
    if (v.propiedad === 'consignacion') {
      if (v.precio_minimo) filas.push(filaDato('Precio mínimo del dueño', esc(dinero(v.precio_minimo, v.moneda))));
      if (v.comision_tipo) {
        const com = comisionDe(v, precioRef);
        const det = v.comision_tipo === 'porcentaje' ? `${v.comision_valor}% · ${dinero(com, v.moneda)}` : dinero(com, v.moneda);
        filas.push(filaDato('Comisión', esc(det), 'v-ok'));
      }
    } else {
      filas.push(filaDato('Costo', v.costo ? esc(dinero(v.costo, v.moneda)) : '<span class="v-falta">Sin cargar</span>'));
      if (v.costo && precioRef) {
        const gan = precioRef - Number(v.costo);
        filas.push(filaDato(v.estado === 'vendido' ? 'Ganancia' : 'Ganancia estimada', `${esc(dinero(gan, v.moneda))} · ${Math.round(gan / Number(v.costo) * 100)}%`, gan >= 0 ? 'v-ok' : 'v-mal'));
      }
      filas.push(filaDato('Origen', esc({ compra: 'Compra', parte_de_pago: 'Parte de pago' }[v.origen] || '')));
    }
    const contenido = filas.filter(Boolean).join('');
    if (contenido) {
      numeros = `<section class="bloque"><h3 class="grupo-titulo">Números ${VENTAS_COSTO_SOLO_ADMIN ? '<span class="v-solo-admin"><svg aria-hidden="true"><use href="#i-candado" /></svg>Solo admin</span>' : ''}</h3><div class="grupo">${contenido}</div></section>`;
    }
  }

  const dueno = v.propiedad === 'consignacion' ? `
    <section class="bloque"><h3 class="grupo-titulo">Dueño · consignación</h3><div class="grupo">
      ${filaDato('Nombre', esc(prolijo(v.dueno_nombre || '')))}
      ${v.dueno_telefono ? `<div class="fila fila-dato"><span class="fila-etiqueta">WhatsApp</span><a class="fila-valor fila-link" href="${esc(linkWhatsapp(v.dueno_telefono, `Hola ${prolijo(v.dueno_nombre || '')}, te escribimos de ${window.MARCA.nombre} por tu ${nombreVehiculo(v)}.`) || '#')}" target="_blank" rel="noopener">${esc(v.dueno_telefono)}</a></div>` : ''}
      ${filaDato('Acuerdo hasta', v.acuerdo_hasta ? esc(formatearFecha(v.acuerdo_hasta)) : '')}
    </div></section>` : '';

  const extras = (v.extras || []).length ? `
    <section class="bloque"><h3 class="grupo-titulo">Extras</h3><div class="v-extras-ficha">${v.extras.map((x) => `<span>${esc(x)}</span>`).join('')}</div></section>` : '';

  const datos = [filaDato('N° chasis', esc(v.chasis || '')), filaDato('N° motor', esc(v.motor || '')),
    filaDato('Ubicación', esc(prolijo(v.ubicacion || ''))), filaDato('Ingresó', esc(formatearFecha(v.fecha_ingreso))),
    /^https:\/\//i.test(v.tour_url || '') ? filaDato('Tour 360', `<a href="${esc(v.tour_url)}" target="_blank" rel="noopener">Abrir tour</a>`) : ''].join('');

  const lineasHistorial = historialResumido(v.historial || []);
  const historial = lineasHistorial.length ? `
    <section class="bloque"><h3 class="grupo-titulo">Historial</h3><div class="grupo"><ul class="historial-lista">${lineasHistorial.slice(0, 12).map((h) => `
      <li class="historial-item historial-${esc(h.tipo === 'venta' ? 'pago' : h.tipo === 'ingreso' ? 'ingreso' : h.tipo === 'reserva' ? 'servicio' : 'contrato')}">
        <span class="historial-punto"><svg aria-hidden="true"><use href="#${h.tipo === 'venta' ? 'i-vendido' : h.tipo === 'ingreso' ? 'i-casa' : h.tipo === 'reserva' ? 'i-calendario' : h.tipo === 'precio' ? 'i-etiqueta' : 'i-lapiz'}" /></svg></span>
        <div class="historial-texto"><strong>${esc(h.titulo || '')}</strong>${h.detalle ? `<span>${esc(h.detalle)}</span>` : ''}<time>${esc(formatearFecha(h.fecha))}${h.empleado ? ` · ${esc(prolijo(h.empleado))}` : ''}</time></div>
      </li>`).join('')}</ul></div></section>` : '';

  vistaFichaV.innerHTML = `
    <div class="v-galeria">
      <button type="button" class="v-galeria-btn v-galeria-volver" data-v-accion="volver" aria-label="Volver"><svg aria-hidden="true"><use href="#i-flecha-izq" /></svg></button>
      <button type="button" class="v-galeria-btn v-galeria-compartir" data-v-accion="compartir" aria-label="Compartir"><svg aria-hidden="true"><use href="#i-compartir" /></svg></button>
      ${galeria}
    </div>
    <div class="v-ficha-titulos">
      <span class="v-ficha-codigo">${esc(v.codigo)}${v.fecha_ingreso ? ` · INGRESÓ ${esc(formatearFecha(v.fecha_ingreso))}` : ''}</span>
      <h2 class="v-ficha-nombre">${esc(nombreVehiculo(v))}</h2>
      <div class="v-ficha-chips">${badgeEstado(v)}${v.propiedad === 'consignacion' ? '<span class="v-badge v-badge-consignacion">Consignación</span>' : ''}${v.condicion === 'nuevo' ? '<span class="v-badge v-badge-nuevo">0 km</span>' : ''}${dias !== null && v.estado !== 'vendido' ? `<span class="v-badge ${viejo ? 'v-badge-alerta' : 'v-badge-gris'}">${dias} ${dias === 1 ? 'día' : 'días'} en stock</span>` : ''}</div>
    </div>
    <div class="v-precio-card">
      <div><span>${v.estado === 'vendido' ? 'Precio publicado' : 'Precio de venta'}</span><strong>${esc(dinero(v.precio, v.moneda))}</strong></div>
      ${v.estado !== 'vendido' ? '<button type="button" class="v-precio-editar" data-v-accion="editar" aria-label="Editar"><svg aria-hidden="true"><use href="#i-lapiz" /></svg></button>' : ''}
    </div>
    ${acciones ? `<div class="v-acciones">${acciones}</div>` : ''}
    ${specs ? `<div class="v-specs">${specs}</div>` : ''}
    ${reserva}${venta}${extras}${numeros}${dueno}
    <section class="bloque"><h3 class="grupo-titulo">Datos</h3><div class="grupo">${datos || '<p class="fila fila-texto">Sin datos cargados</p>'}</div></section>
    ${v.estado !== 'vendido' ? `<section class="bloque"><h3 class="grupo-titulo">Catálogo para clientes</h3><div class="grupo">
      ${filaDato('Se muestra', v.en_catalogo === false ? '<span class="v-falta">No, está oculto</span>' : 'Sí', v.en_catalogo === false ? '' : 'v-ok')}
      ${v.descripcion_publica ? `<p class="fila fila-texto">${esc(v.descripcion_publica)}</p>` : ''}</div></section>` : ''}
    ${v.observaciones ? `<section class="bloque"><h3 class="grupo-titulo">Observaciones internas</h3><div class="grupo"><p class="fila fila-texto">${esc(v.observaciones)}</p></div></section>` : ''}
    ${historial}
    ${opciones.cargando ? '<p class="v-cargando-ficha"><svg aria-hidden="true"><use href="#i-puntos" /></svg></p>' : ''}
    ${v.estado !== 'vendido' ? '<button type="button" class="v-btn-editar-grande" data-v-accion="editar"><svg aria-hidden="true"><use href="#i-lapiz" /></svg>Editar datos</button>' : ''}
    ${v.estado === 'vendido' && esAdmin(empleadoActual()) ? '<div class="grupo"><button type="button" class="fila fila-accion fila-peligro" data-v-accion="eliminar"><svg class="icono-btn" aria-hidden="true"><use href="#i-basura" /></svg>Eliminar vehículo permanentemente</button></div>' : ''}`;

  const pista = document.getElementById('v-galeria-pista');
  if (pista && fotos.length > 1) {
    pista.addEventListener('scroll', () => {
      const i = Math.round(pista.scrollLeft / pista.clientWidth);
      document.querySelectorAll('#v-galeria-puntos i').forEach((p, j) => p.classList.toggle('activo', j === i));
      const c = document.getElementById('v-galeria-contador');
      if (c) c.textContent = `${i + 1} / ${fotos.length}`;
    }, { passive: true });
    pista.addEventListener('scroll', () => actualizarFlechasVentas(pista), { passive: true });
    actualizarFlechasVentas(pista);
  }
}

// Flechas para pasar las fotos con el mouse (en el celular se desliza con el dedo).
function moverGaleriaVentas(direccion) {
  const pista = document.getElementById('v-galeria-pista');
  if (!pista || !pista.clientWidth) return;
  const actual = Math.round(pista.scrollLeft / pista.clientWidth);
  const destino = Math.max(0, Math.min(pista.children.length - 1, actual + direccion));
  pista.scrollTo({ left: destino * pista.clientWidth, behavior: sinMovimiento() ? 'auto' : 'smooth' });
}
function actualizarFlechasVentas(pista) {
  const izq = document.querySelector('[data-v-flecha="-1"]');
  const der = document.querySelector('[data-v-flecha="1"]');
  const i = Math.round(pista.scrollLeft / (pista.clientWidth || 1));
  if (izq) izq.disabled = i <= 0;
  if (der) der.disabled = i >= pista.children.length - 1;
}
document.addEventListener('click', (e) => {
  const flecha = e.target.closest && e.target.closest('[data-v-flecha]');
  if (flecha) moverGaleriaVentas(Number(flecha.dataset.vFlecha));
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
  if (e.target.matches && e.target.matches('input, textarea, select')) return;
  if (vistaFichaV.hidden || !document.getElementById('v-galeria-pista')) return;
  if (document.querySelector('.hoja:not([hidden]), .confirmar-fondo')) return;
  e.preventDefault();
  moverGaleriaVentas(e.key === 'ArrowRight' ? 1 : -1);
});

vistaFichaV.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-v-accion]');
  if (!b || !ventas.actual) return;
  const v = ventas.actual;
  const accion = b.dataset.vAccion;
  if (accion === 'volver') irVentas(ventas.vistaLista);
  else if (accion === 'editar') abrirFormVentas(v, b);
  else if (accion === 'compartir') abrirCompartir(v, b);
  else if (accion === 'eliminar') eliminarVehiculoVenta(v, b);
  else if (accion === 'reservar') abrirReservar(v, b);
  else if (accion === 'vender') abrirVender(v, b);
  else if (accion === 'cancelar-reserva') {
    const ok = await confirmarAccion({ titulo: '¿Liberar la reserva?', texto: `${nombreVehiculo(v)} vuelve a quedar disponible.`, confirmar: 'Liberar', icono: 'i-calendario' });
    if (ok) await ejecutarAccionFicha('cancelarReserva', { codigo: v.codigo }, 'Reserva liberada');
  } else if (accion === 'reabrir') {
    const ok = await confirmarAccion({ titulo: '¿Volver a ponerlo en venta?', texto: 'Se borra la venta registrada y queda disponible otra vez. Usalo solo si la venta se cayó o fue un error.', confirmar: 'Volver a ponerlo en venta', peligro: true, mantener: true, icono: 'i-intercambio' });
    if (ok) await ejecutarAccionFicha('reabrir', { codigo: v.codigo }, 'Vuelve a estar en venta');
  }
});

let eliminandoVenta = false;
async function eliminarVehiculoVenta(v, boton) {
  if (!v || !esAdmin(empleadoActual()) || eliminandoVenta) return;
  eliminandoVenta = true;
  try {
    const ok = await confirmarAccion({titulo:`¿Eliminar ${v.codigo}?`,
      texto:`Se eliminará permanentemente ${nombreVehiculo(v)}, con sus fotos, reserva, venta e historial. No se puede deshacer.`,
      confirmar:'Eliminar',peligro:true,mantener:true,icono:'i-basura'});
    if (!ok) return;
    iniciarCarga(boton, 'Eliminando…');
    const data = await accionVentas('eliminar', {codigo:v.codigo});
    if (data.eliminado !== true) throw new Error('No se pudo confirmar la eliminación. Volvé a intentar.');
    ++ventas.versionDatos;
    ventas.stock = ventas.stock.filter(x => x.codigo !== v.codigo);
    ventas.actual = null;
    ventas.editando = null;
    ventas.fotosForm.forEach(f => { if (f.preview) URL.revokeObjectURL(f.preview); });
    ventas.fotosForm = [];
    await ocultarFormCapa({instantaneo:true});
    vistaFichaV.innerHTML = '';
    irVentas(ventas.vistaLista);
    pintarVistaActual();
    mostrarToast('Vehículo eliminado.');
  } catch (err) { mostrarToast(err.message); }
  finally { terminarCarga(boton); eliminandoVenta = false; }
}
document.getElementById('v-eliminar-vehiculo').addEventListener('click', e => eliminarVehiculoVenta(ventas.editando, e.currentTarget));

async function ejecutarAccionFicha(action, datos, mensajeOk) {
  try {
    const data = await accionVentas(action, datos);
    if (data.vehiculo) { guardarEnLista(data.vehiculo); ventas.actual = data.vehiculo; pintarFichaVentas(data.vehiculo); }
    pintarVistaActual();
    if (mensajeOk) mostrarToast(mensajeOk);
    return true;
  } catch (err) {
    mostrarToast(err.message);
    return false;
  }
}

// ---------- Compartir ----------
function textoParaCompartir(v) {
  const lineas = [
    `${nombreVehiculo(v)}${v.anio ? ` ${v.anio}` : ''}`,
    [textoCondicion(v), textoUso(v), v.color ? prolijo(v.color) : ''].filter(Boolean).join(' · '),
    (v.extras || []).length ? `Extras: ${v.extras.join(', ')}` : '',
    v.papeles ? `Papeles: ${v.papeles}` : '',
    `Precio: ${dinero(v.precio, v.moneda)}`,
    '',
    window.MARCA.nombre
  ];
  return lineas.filter((l, i) => l || i === lineas.length - 2).join('\n');
}

let compartiendoVehiculoVentas = false;
async function compartirVehiculo(v) {
  if (compartiendoVehiculoVentas) return;
  compartiendoVehiculoVentas = true;
  try {
    let texto = textoParaCompartir(v);
    if (!navigator.share) {
      if ((v.fotos || []).length) mostrarToast('Este navegador comparte solo el texto. Para enviar las fotos, usá Compartir desde el celular.');
      window.open(`https://wa.me/?text=${encodeURIComponent(texto)}`, '_blank', 'noopener');
      return;
    }
    let fotos = [];
    if (navigator.canShare) {
      // La lista solo trae portada; la ficha devuelve todas y renueva sus enlaces privados.
      const completo = ventas.demo ? v : (await pedirVentas(`${API_VENTAS_URL}?codigo=${encodeURIComponent(v.codigo)}`)).vehiculo;
      if (!completo) throw new Error('No se pudo cargar la ficha para compartir');
      texto = textoParaCompartir(completo);
      fotos = completo.fotos || [];
    }
    const datos = { title: nombreVehiculo(v), text: texto };
    if (fotos.length) {
      mostrarToast(`Preparando ${fotos.length} foto${fotos.length === 1 ? '' : 's'}…`);
      const archivos = await Promise.all(fotos.map(async (foto, i) => {
        const resp = await fetch(foto.url, { signal: AbortSignal.timeout(30000) });
        if (!resp.ok) throw new Error('No se pudo descargar una de las fotos');
        const blob = await resp.blob();
        const extension = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[blob.type];
        if (!extension || !blob.size) throw new Error('Una de las fotos no se pudo preparar');
        return new File([blob], `${v.codigo}-${String(i+1).padStart(2,'0')}.${extension}`, {type:blob.type});
      }));
      if (navigator.canShare({files:archivos})) datos.files = archivos;
      else mostrarToast('Este navegador no permite compartir estas fotos juntas. Se compartirá solo el texto.');
    } else if ((v.fotos || []).length && !navigator.canShare) {
      mostrarToast('Este navegador no permite adjuntar fotos. Se compartirá solo el texto.');
    }
    // Descargar varias fotos puede agotar la activación del toque inicial.
    if (navigator.userActivation?.isActive !== true) {
      const confirmar = await confirmarAccion({titulo:datos.files ? 'Fotos listas para compartir' : 'Compartir vehículo',
        texto:datos.files ? `Se compartirán ${datos.files.length} fotos y el texto del vehículo. Elegí WhatsApp en el siguiente paso.` : 'Se compartirá el texto del vehículo.',
        confirmar:'Compartir',icono:'i-compartir'});
      if (!confirmar) return;
    }
    await navigator.share(datos);
  } catch (err) {
    if (err?.name !== 'AbortError') mostrarToast('No se pudieron preparar todas las fotos o abrir Compartir. Volvé a intentar.');
  } finally {
    compartiendoVehiculoVentas = false;
  }
}

// ---------- Reservar / vender ----------
function abrirReservar(v, disparador) {
  const form = document.getElementById('v-form-reservar');
  form.reset();
  document.getElementById('v-error-reservar').textContent = '';
  document.getElementById('v-reservar-sub').textContent = `${v.codigo} · ${nombreVehiculo(v)} · ${dinero(v.precio, v.moneda)}`;
  document.getElementById('v-res-sena').placeholder = v.moneda === 'ARS' ? '$ 0' : 'US$ 0';
  abrirHoja(document.getElementById('v-hoja-reservar'), disparador);
}

function abrirVender(v, disparador) {
  const form = document.getElementById('v-form-vender');
  form.reset();
  document.getElementById('v-error-vender').textContent = '';
  document.getElementById('v-vender-sub').textContent = `${v.codigo} · ${nombreVehiculo(v)}`;
  document.getElementById('v-ven-precio').value = v.precio ? Number(v.precio).toLocaleString('es-AR') : '';
  document.getElementById('v-ven-precio').placeholder = v.moneda === 'ARS' ? '$ 0' : 'US$ 0';
  document.getElementById('v-ven-fecha').value = hoyLocal();
  if (v.estado === 'reservado' && v.reserva) {
    document.getElementById('v-ven-comprador').value = v.reserva.cliente || '';
    document.getElementById('v-ven-telefono').value = v.reserva.telefono || '';
  }
  abrirHoja(document.getElementById('v-hoja-vender'), disparador);
}

document.getElementById('v-form-reservar').addEventListener('submit', async (e) => {
  e.preventDefault();
  const v = ventas.actual;
  const error = document.getElementById('v-error-reservar');
  const cliente = document.getElementById('v-res-cliente').value.trim();
  if (!cliente) { error.textContent = 'Poné el nombre del cliente.'; return; }
  error.textContent = '';
  const boton = e.currentTarget.querySelector('button[type="submit"]');
  iniciarCarga(boton, 'Reservando...');
  try {
    const data = await accionVentas('reservar', {
      codigo: v.codigo,
      reserva: {
        cliente,
        telefono: document.getElementById('v-res-telefono').value.trim(),
        sena: numeroDe(document.getElementById('v-res-sena').value) || null,
        vence: document.getElementById('v-res-vence').value || null
      }
    });
    if (data.vehiculo) { guardarEnLista(data.vehiculo); ventas.actual = data.vehiculo; pintarFichaVentas(data.vehiculo); }
    if (ventas.consultaReservando) { marcarConsulta(ventas.consultaReservando, 'atendida', { silencioso: true }); ventas.consultaReservando = null; }
    pintarVistaActual();
  } catch (err) {
    error.textContent = err.message;
  } finally {
    terminarCarga(boton);
  }
  if (!error.textContent) setTimeout(() => { cerrarHoja(); mostrarToast('Reservado'); }, 450);
});

document.getElementById('v-form-vender').addEventListener('submit', async (e) => {
  e.preventDefault();
  const v = ventas.actual;
  const error = document.getElementById('v-error-vender');
  const precio = numeroDe(document.getElementById('v-ven-precio').value);
  const comprador = document.getElementById('v-ven-comprador').value.trim();
  const fecha = document.getElementById('v-ven-fecha').value;
  if (!precio) { error.textContent = 'Poné el precio final.'; return; }
  if (!comprador) { error.textContent = 'Poné el nombre del comprador.'; return; }
  if (!fecha) { error.textContent = 'Elegí la fecha de la venta.'; return; }
  error.textContent = '';
  const boton = e.currentTarget.querySelector('button[type="submit"]');
  iniciarCarga(boton, 'Guardando...');
  try {
    const data = await accionVentas('vender', {
      codigo: v.codigo,
      venta: {
        precio_final: precio,
        comprador,
        telefono: document.getElementById('v-ven-telefono').value.trim(),
        forma_pago: document.getElementById('v-ven-pago').value || null,
        permuta: document.getElementById('v-ven-permuta').value.trim() || null,
        fecha
      }
    });
    if (data.vehiculo) { guardarEnLista(data.vehiculo); ventas.actual = data.vehiculo; pintarFichaVentas(data.vehiculo); }
    pintarVistaActual();
  } catch (err) {
    error.textContent = err.message;
  } finally {
    terminarCarga(boton);
  }
  if (!error.textContent) setTimeout(() => { cerrarHoja(); mostrarToast('Venta registrada'); }, 450);
});

// ---------- Formulario de alta / edición ----------
const camposForm = {
  origen: 'v-origen', dueno_nombre: 'v-dueno', dueno_telefono: 'v-dueno-telefono', precio_minimo: 'v-precio-minimo',
  comision_tipo: 'v-comision-tipo', comision_valor: 'v-comision-valor', acuerdo_hasta: 'v-acuerdo-hasta',
  condicion: 'v-condicion', tipo: 'v-tipo', marca: 'v-marca', modelo: 'v-modelo', anio: 'v-anio', color: 'v-color',
  uso_valor: 'v-uso', uso_unidad: 'v-uso-unidad', chasis: 'v-chasis', motor: 'v-motor', moneda: 'v-moneda',
  costo: 'v-costo', precio: 'v-precio', papeles: 'v-papeles', ubicacion: 'v-ubicacion', observaciones: 'v-observaciones',
  descripcion_publica: 'v-descripcion-publica', tour_url: 'v-tour'
};
const CAMPOS_MONEDA = ['precio_minimo', 'costo', 'precio'];

function campoV(clave) { return document.getElementById(camposForm[clave]); }

function marcarPropiedad(prop) {
  ventas.propiedad = prop;
  document.querySelectorAll('#v-propiedad .v-prop').forEach((b) => {
    const activa = b.dataset.prop === prop;
    b.classList.toggle('activa', activa);
    b.setAttribute('aria-checked', activa ? 'true' : 'false');
  });
  document.getElementById('v-desp-consignacion').classList.toggle('abierto', prop === 'consignacion');
  document.getElementById('v-desp-propio').classList.toggle('abierto', prop !== 'consignacion');
  actualizarMargen();
}

document.getElementById('v-propiedad').addEventListener('click', (e) => {
  const b = e.target.closest('.v-prop');
  if (b) marcarPropiedad(b.dataset.prop);
});

function pintarExtras() {
  const todos = [...new Set([...EXTRAS_COMUNES, ...ventas.extrasForm])];
  document.getElementById('v-extras').innerHTML = todos.map((x) => `<button type="button" class="v-extra${ventas.extrasForm.has(x) ? ' activo' : ''}" data-extra="${esc(x)}" aria-pressed="${ventas.extrasForm.has(x)}">${ventas.extrasForm.has(x) ? '<svg aria-hidden="true"><use href="#i-check" /></svg>' : ''}${esc(x)}</button>`).join('');
}

document.getElementById('v-extras').addEventListener('click', (e) => {
  const b = e.target.closest('[data-extra]');
  if (!b) return;
  const x = b.dataset.extra;
  if (ventas.extrasForm.has(x)) ventas.extrasForm.delete(x); else ventas.extrasForm.add(x);
  pintarExtras();
});

function agregarExtra() {
  const input = document.getElementById('v-extra-texto');
  const texto = input.value.trim().replace(/\s+/g, ' ');
  if (!texto) return;
  const existente = [...EXTRAS_COMUNES, ...ventas.extrasForm].find((x) => normalizar(x) === normalizar(texto));
  ventas.extrasForm.add(existente || texto.charAt(0).toUpperCase() + texto.slice(1));
  input.value = '';
  pintarExtras();
}
document.getElementById('v-extra-agregar').addEventListener('click', agregarExtra);
document.getElementById('v-extra-texto').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { e.preventDefault(); agregarExtra(); }
});

function formatearCampoMoneda(input) {
  const n = numeroDe(input.value);
  input.value = n ? n.toLocaleString('es-AR') : '';
}
CAMPOS_MONEDA.forEach((c) => {
  campoV(c).addEventListener('input', (e) => { formatearCampoMoneda(e.target); actualizarMargen(); });
});
document.getElementById('v-ven-precio').addEventListener('input', (e) => formatearCampoMoneda(e.target));
document.getElementById('v-res-sena').addEventListener('input', (e) => formatearCampoMoneda(e.target));
campoV('moneda').addEventListener('change', actualizarMargen);
campoV('uso_valor').addEventListener('input', (e) => { const n = numeroDe(e.target.value); e.target.value = n || e.target.value === '0' ? n.toLocaleString('es-AR') : ''; });
campoV('anio').addEventListener('input', (e) => { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 4); });

function actualizarMargen() {
  const caja = document.getElementById('v-margen');
  const costo = numeroDe(campoV('costo').value);
  const precio = numeroDe(campoV('precio').value);
  const visible = puedeVerCosto() && ventas.propiedad !== 'consignacion' && costo > 0 && precio > 0;
  caja.hidden = !visible;
  if (!visible) return;
  const gan = precio - costo;
  caja.classList.toggle('v-margen-negativo', gan < 0);
  document.getElementById('v-margen-valor').textContent = `${dinero(gan, campoV('moneda').value || 'USD')} · ${Math.round(gan / costo * 100)}%`;
}

function abrirFormVentas(v, origen) {
  ventas.editando = v || null;
  document.getElementById('v-bloque-eliminar').hidden = !v || !esAdmin(empleadoActual());
  formV.reset();
  document.getElementById('v-error-form').textContent = '';
  document.getElementById('v-form-titulo').textContent = v ? `Editar ${v.codigo}` : 'Nuevo en stock';
  formV.querySelector('#v-form-guardar .btn-texto').textContent = v ? 'Guardar cambios' : 'Agregar al stock';
  const verCosto = puedeVerCosto();
  document.getElementById('v-fila-costo').hidden = !verCosto;
  document.getElementById('v-costo-aviso').hidden = !(verCosto && VENTAS_COSTO_SOLO_ADMIN);

  setTimeout(() => {
    const datos = v || { condicion: 'usado', tipo: window.MARCA.tipos[0].codigo, uso_unidad: 'km', moneda: 'USD', origen: 'compra' };
    Object.keys(camposForm).forEach((clave) => {
      const el = campoV(clave);
      let valor = datos[clave];
      if (valor === null || valor === undefined) valor = '';
      if (CAMPOS_MONEDA.includes(clave) || clave === 'uso_valor') valor = valor === '' ? '' : Number(valor).toLocaleString('es-AR');
      if (el.type === 'date') valor = String(valor).slice(0, 10);
      // Un tipo que ya no está en marca.json se conserva para no perderlo al editar.
      if (el.tagName === 'SELECT' && valor !== '' && ![...el.options].some((o) => o.value === String(valor))) el.add(new Option(String(valor), String(valor)));
      el.value = valor;
    });
    marcarPropiedad((v && v.propiedad) || 'propio');
    actualizarMargen();
    marcarEnCatalogo(!(v && v.en_catalogo === false));
    ventas.formInicial = firmaForm();
  }, 0);

  ventas.extrasForm = new Set((v && v.extras) || []);
  pintarExtras();
  document.getElementById('v-extra-texto').value = '';
  ventas.fotosForm.forEach((f) => { if (f.preview) URL.revokeObjectURL(f.preview); });
  ventas.fotosForm = ((v && v.fotos) || []).filter((f) => f && f.url).map((f) => ({ id: f.id, url: f.url }));
  pintarFotosForm();
  document.getElementById('v-fecha-ingreso').textContent = v && v.fecha_ingreso ? formatearFecha(v.fecha_ingreso) : 'Hoy · se pone sola';
  reiniciarImportarML(!v);
  mostrarFormCapa(v ? origen : null);
}

// El formulario es una capa encima de la pantalla: el fondo se desenfoca y
// las partes del formulario salen del + (o del botón que lo abrió). La barra
// queda visible encima, con la burbuja en "Nuevo".
const esCelularVentas = () => window.matchMedia('(max-width: 1023px)').matches;
const sinMovimiento = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function centroDe(el) {
  if (!el || el.offsetParent === null) return null;
  const r = el.getBoundingClientRect();
  if (!r.width) return null;
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

// Animación del formulario (elegida en la maqueta: "desenfoque + salen del +"):
// 1) la pantalla de atrás se desenfoca como vidrio esmerilado;
// 2) cada parte del formulario sale volando desde el + hasta su lugar.
// Al cerrar es lo mismo al revés: las partes vuelven al botón y el fondo se aclara.
const DESENFOQUE = 'blur(14px) brightness(0.6) saturate(1.1)';

function fondoDetrasDelForm() {
  return [...document.querySelectorAll('#app-ventas > .v-cab, #app-ventas > .v-vista:not([hidden])')];
}

function partesDelForm() {
  // Solo las partes que se ven en pantalla vuelan; las de más abajo aparecen sin moverse.
  const alto = window.innerHeight;
  return [...formV.children].filter((el) => !el.hidden && el.offsetParent !== null && el.getBoundingClientRect().top < alto);
}

function animarEntradaForm(punto) {
  if (sinMovimiento() || !formV.animate) return Promise.resolve();
  const fondo = fondoDetrasDelForm();
  const colorFondo = getComputedStyle(formV).backgroundColor;
  const anims = [];
  fondo.forEach((el) => anims.push(el.animate({ filter: ['none', DESENFOQUE] }, { duration: 280, easing: 'ease-out', fill: 'both' })));
  anims.push(formV.animate({ backgroundColor: ['rgba(0,0,0,0)', 'rgba(0,0,0,0)', colorFondo] }, { duration: 760, easing: 'ease-in', fill: 'both' }));
  partesDelForm().forEach((el, i) => {
    const r = el.getBoundingClientRect();
    const dx = punto ? punto.x - (r.left + r.width / 2) : 0;
    const dy = punto ? punto.y - (r.top + r.height / 2) : 40;
    anims.push(el.animate(
      { transform: [`translate(${dx}px, ${dy}px) scale(0.15)`, 'translate(0, 0) scale(1)'], opacity: [0, 1] },
      { duration: 520, delay: 240 + Math.min(i, 8) * 45, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1.1)', fill: 'both' }
    ));
  });
  return Promise.all(anims.map((a) => a.finished)).catch(() => {}).then(() => anims.forEach((a) => a.cancel()));
}

function animarSalidaForm(punto) {
  if (sinMovimiento() || !formV.animate) return Promise.resolve();
  const fondo = fondoDetrasDelForm();
  const colorFondo = getComputedStyle(formV).backgroundColor;
  const anims = [];
  const partes = partesDelForm().reverse();
  partes.forEach((el, i) => {
    const r = el.getBoundingClientRect();
    const dx = punto ? punto.x - (r.left + r.width / 2) : 0;
    const dy = punto ? punto.y - (r.top + r.height / 2) : 40;
    anims.push(el.animate(
      { transform: ['translate(0, 0) scale(1)', `translate(${dx}px, ${dy}px) scale(0.15)`], opacity: [1, 0] },
      { duration: 360, delay: Math.min(i, 8) * 30, easing: 'cubic-bezier(0.5, 0, 0.75, 0.2)', fill: 'both' }
    ));
  });
  anims.push(formV.animate({ backgroundColor: [colorFondo, 'rgba(0,0,0,0)'] }, { duration: 260, easing: 'ease-out', fill: 'both' }));
  fondo.forEach((el) => anims.push(el.animate({ filter: [DESENFOQUE, DESENFOQUE, 'none'] }, { duration: 560, easing: 'ease-out', fill: 'both' })));
  return Promise.all(anims.map((a) => a.finished)).catch(() => {}).then(() => anims);
}

let aperturaFormVentas = null;
function mostrarFormCapa(origen) {
  ventas.formAbierto = true;
  ventas.formOrigen = origen || null;
  clearTimeout(aperturaFormVentas);
  const esNuevo = !origen;
  if (esNuevo) marcarNav('nuevo');
  navV.querySelector('.nav-item-nuevo').classList.add('nuevo-abierto');
  // En el celular primero viaja la burbuja hasta el +; recién ahí arranca.
  const espera = esNuevo && esCelularVentas() && !sinMovimiento() ? 300 : 0;
  aperturaFormVentas = setTimeout(() => {
    if (!ventas.formAbierto) return;
    const punto = esNuevo
      ? centroDe(esCelularVentas() ? navV.querySelector('.nav-burbuja') : navV.querySelector('.nav-item-nuevo'))
      : centroDe(origen);
    formV.hidden = false;
    formV.scrollTop = 0;
    document.documentElement.classList.add('v-form-abierto');
    animarEntradaForm(punto);
  }, espera);
}

async function ocultarFormCapa(opciones) {
  opciones = opciones || {};
  clearTimeout(aperturaFormVentas);
  if (!ventas.formAbierto) return;
  ventas.formAbierto = false;
  navV.querySelector('.nav-item-nuevo').classList.remove('nuevo-abierto');
  const destinoBarra = ventas.vista === 'ficha' ? ventas.vistaLista : ventas.vista;
  if (formV.hidden) { marcarNav(destinoBarra); return; }
  // Las partes vuelven volando al + (o al botón que lo abrió, o a la
  // pestaña que se tocó). Se calcula antes de que la burbuja se mueva.
  let punto = null;
  if (!opciones.instantaneo) {
    if (opciones.hacia) punto = centroDe(opciones.hacia);
    else if (ventas.formOrigen) punto = centroDe(ventas.formOrigen);
    else punto = centroDe(esCelularVentas() ? navV.querySelector('.nav-burbuja') : navV.querySelector('.nav-item-nuevo'));
  }
  if (!ventas.formOrigen || opciones.hacia) marcarNav(opciones.hacia ? opciones.hacia.dataset.vIr : destinoBarra);
  let anims = [];
  if (!opciones.instantaneo) anims = await animarSalidaForm(punto);
  if (ventas.formAbierto) { anims.forEach((a) => a.cancel()); return; }
  formV.hidden = true;
  anims.forEach((a) => a.cancel());
  document.documentElement.classList.remove('v-form-abierto');
  if (!opciones.hacia) marcarNav(ventas.vista === 'ficha' ? ventas.vistaLista : ventas.vista);
}

function firmaForm() {
  try { return JSON.stringify([leerFormVentas(), ventas.fotosForm.map((f) => f.id || f.preview)]); } catch (err) { return ''; }
}

async function puedeDescartarForm() {
  if (!ventas.formInicial || firmaForm() === ventas.formInicial) return true;
  return confirmarAccion({
    titulo: '¿Descartar los cambios?',
    texto: 'Lo que cargaste en este formulario no se va a guardar.',
    confirmar: 'Descartar', peligro: true, icono: 'i-basura'
  });
}

async function cerrarFormVentas() {
  if (!(await puedeDescartarForm())) return;
  ocultarFormCapa();
}
document.getElementById('v-form-cancelar').addEventListener('click', cerrarFormVentas);
document.getElementById('v-form-cancelar-arriba').addEventListener('click', cerrarFormVentas);

// --- Fotos del formulario ---
function pintarFotosForm() {
  const cont = document.getElementById('v-fotos');
  const n = ventas.fotosForm.length;
  document.getElementById('v-contador-fotos').textContent = n ? `${n} / ${VENTAS_MAX_FOTOS}` : '';
  const minis = ventas.fotosForm.map((f, i) => `
    <div class="v-foto-mini${i === 0 ? ' portada' : ''}" data-i="${i}">
      <button type="button" class="v-foto-tocar" data-foto-portada="${i}" aria-label="${i === 0 ? 'Portada' : 'Hacer portada'}"><img src="${esc(f.preview || f.url)}" alt="" /></button>
      ${i === 0 ? '<span class="v-foto-estrella"><svg aria-hidden="true"><use href="#i-estrella" /></svg>Portada</span>' : ''}
      <button type="button" class="v-foto-quitar" data-foto-quitar="${i}" aria-label="Quitar foto"><svg aria-hidden="true"><use href="#i-cerrar" /></svg></button>
    </div>`).join('');
  const agregar = n < VENTAS_MAX_FOTOS ? `
    <button type="button" class="v-foto-agregar" data-foto-fuente="camara"><svg aria-hidden="true"><use href="#i-camara" /></svg>Sacar foto</button>
    <button type="button" class="v-foto-agregar" data-foto-fuente="galeria"><svg aria-hidden="true"><use href="#i-galeria" /></svg>Galería</button>` : '';
  cont.innerHTML = minis + agregar;
}

document.getElementById('v-fotos').addEventListener('click', (e) => {
  const fuente = e.target.closest('[data-foto-fuente]');
  if (fuente) { document.getElementById(fuente.dataset.fotoFuente === 'camara' ? 'v-foto-camara' : 'v-foto-galeria').click(); return; }
  const quitar = e.target.closest('[data-foto-quitar]');
  if (quitar) {
    const [f] = ventas.fotosForm.splice(Number(quitar.dataset.fotoQuitar), 1);
    if (f && f.preview) URL.revokeObjectURL(f.preview);
    pintarFotosForm();
    return;
  }
  const portada = e.target.closest('[data-foto-portada]');
  if (portada && portada.dataset.fotoPortada !== '0') {
    const [f] = ventas.fotosForm.splice(Number(portada.dataset.fotoPortada), 1);
    ventas.fotosForm.unshift(f);
    pintarFotosForm();
  }
});

// Achica la foto antes de subirla (lado mayor 1600 px, JPEG 82%):
// una foto de celular de 4-8 MB queda en ~300 KB.
async function comprimirFotoVentas(archivo) {
  const LADO = 1600;
  let fuente;
  try { fuente = await createImageBitmap(archivo, { imageOrientation: 'from-image' }); } catch (err) {
    fuente = await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = URL.createObjectURL(archivo);
    });
  }
  const ancho = fuente.width || fuente.naturalWidth;
  const alto = fuente.height || fuente.naturalHeight;
  const escala = Math.min(1, LADO / Math.max(ancho, alto));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(ancho * escala);
  canvas.height = Math.round(alto * escala);
  canvas.getContext('2d').drawImage(fuente, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b || archivo), 'image/jpeg', 0.82));
}

async function agregarFotos(archivos) {
  const libres = VENTAS_MAX_FOTOS - ventas.fotosForm.length;
  const lista = [...archivos].filter((a) => /^image\//.test(a.type)).slice(0, libres);
  if (archivos.length > libres) mostrarToast(`Máximo ${VENTAS_MAX_FOTOS} fotos por vehículo`);
  for (const archivo of lista) {
    try {
      const blob = await comprimirFotoVentas(archivo);
      ventas.fotosForm.push({ blob, preview: URL.createObjectURL(blob) });
      pintarFotosForm();
    } catch (err) {
      mostrarToast('No se pudo leer una de las fotos');
    }
  }
}
['v-foto-camara', 'v-foto-galeria'].forEach((id) => {
  document.getElementById(id).addEventListener('change', async (e) => {
    await agregarFotos(e.target.files || []);
    e.target.value = '';
  });
});

// ---------- Importar desde MercadoLibre (solo en el alta) ----------
// El servidor lee la publicación y devuelve los datos; las fotos se piden de a
// una por el mismo servidor y se suben después igual que las de la galería.
const NOTA_ML = 'Con un código completa este formulario. Pegá varios (cada uno queda en su burbuja) y los carga todos directo al stock.';

function notaML(texto, clase) {
  const nota = document.getElementById('v-ml-nota');
  nota.textContent = texto;
  nota.className = 'grupo-nota' + (clase ? ' ' + clase : '');
}

function reiniciarImportarML(visible) {
  document.getElementById('v-bloque-ml').hidden = !visible || ventas.demo;
  document.getElementById('v-ml-link').value = '';
  chipsML = [];
  pintarChipsML();
  notaML(NOTA_ML);
}

function ponerCampoV(clave, valor) {
  if (valor === null || valor === undefined || valor === '') return false;
  const el = campoV(clave);
  if (el.tagName === 'SELECT' && ![...el.options].some((o) => o.value === String(valor))) return false;
  el.value = CAMPOS_MONEDA.includes(clave) || clave === 'uso_valor' ? Number(valor).toLocaleString('es-AR') : String(valor);
  return true;
}

// Descarga y achica las fotos de una publicación (sin repetidas).
async function descargarFotosML(ids, maximo, seguir) {
  const blobs = [];
  const vistas = new Set();
  for (const id of ids) {
    if (blobs.length >= maximo || (seguir && !seguir())) break;
    try {
      const resp = await apiFetch(`/api/ventas?mlFoto=${encodeURIComponent(id)}`);
      if (!resp.ok) continue;
      const original = await resp.blob();
      // ML a veces repite la misma foto con otro nombre.
      const huellaFoto = `${original.size}:${original.type}`;
      if (vistas.has(huellaFoto)) continue;
      vistas.add(huellaFoto);
      // Si ya es un JPEG liviano se sube tal cual, sin volver a comprimirlo (pierde calidad).
      blobs.push(original.type === 'image/jpeg' && original.size < 1800000 ? original : await comprimirFotoVentas(original));
    } catch (err) { /* una foto que falla no frena las demás */ }
  }
  return blobs;
}

async function leerPublicacionML(entrada) {
  const resp = await apiFetch(`/api/ventas?mlLink=${encodeURIComponent(entrada)}`);
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || !data.vehiculo) throw new Error(data.error || 'No se pudo leer la publicación. Revisá tu conexión e intentá de nuevo.');
  return data.vehiculo;
}

// Cada renglón (o cada link/código pegado) es una publicación.
function entradasML(texto) {
  const partes = String(texto || '').match(/https?:\/\/[^\s,;]+|\b(?:MLA-?)?\d{8,15}\b/gi) || [];
  const vistas = new Set();
  return partes.filter((p) => {
    const codigo = /MLA-?(\d{6,15})/i.exec(p) || /^(\d{8,15})$/.exec(p);
    const clave = codigo ? codigo[1] : p;
    if (vistas.has(clave)) return false;
    vistas.add(clave);
    return true;
  });
}

function numeroML(texto) {
  const m = /MLA-?(\d{6,15})/i.exec(String(texto || '')) || /^(\d{8,15})$/.exec(String(texto || '').trim());
  return m ? m[1] : '';
}

function linkLimpioML(d, entrada) {
  const n = numeroML(d.codigo_ml) || numeroML(entrada);
  return n ? `https://moto.mercadolibre.com.ar/MLA-${n}` : entrada;
}

// ¿Ya está en el stock? Por el código de ML guardado, o por marca + modelo + precio.
function yaEstaEnStock(d) {
  const n = numeroML(d.codigo_ml);
  return ventas.stock.find((v) => v.estado !== 'vendido' && (
    (n && JSON.stringify(v).includes(n)) ||
    (normalizar(v.marca) === normalizar(d.marca) && normalizar(v.modelo) === normalizar(d.modelo) && Number(v.precio) === Number(d.precio))));
}

async function importarUnoML(entrada) {
  const boton = document.getElementById('v-ml-importar');
  boton.querySelector('.btn-texto').textContent = 'Leyendo…';
  notaML('Leyendo la publicación de MercadoLibre…');
  const d = await leerPublicacionML(entrada);
  let completados = 0;
  ['condicion', 'tipo', 'marca', 'modelo', 'anio', 'color', 'uso_valor', 'uso_unidad', 'moneda', 'precio', 'descripcion_publica']
    .forEach((clave) => { if (ponerCampoV(clave, d[clave])) completados++; });
  const link = linkLimpioML(d, entrada);
  const obs = campoV('observaciones');
  if (!obs.value.includes(numeroML(link) || link)) obs.value = (obs.value ? obs.value.trim() + '\n' : '') + `Publicado en MercadoLibre: ${link}`.slice(0, 2000);
  marcarPropiedad('propio');
  actualizarMargen();
  boton.querySelector('.btn-texto').textContent = 'Fotos…';
  notaML(`Datos listos. Trayendo fotos (${Math.min(d.fotos.length, VENTAS_MAX_FOTOS)})…`);
  const libres = Math.max(0, VENTAS_MAX_FOTOS - ventas.fotosForm.length);
  const blobs = await descargarFotosML(d.fotos || [], libres, () => !formV.hidden && !ventas.editando);
  if (!formV.hidden && !ventas.editando) {
    blobs.forEach((blob) => ventas.fotosForm.push({ blob, preview: URL.createObjectURL(blob) }));
    pintarFotosForm();
  }
  const faltan = ['ubicación', 'papeles'].concat(puedeVerCosto() ? ['costo'] : []);
  notaML(`Listo: ${completados} datos y ${blobs.length} ${blobs.length === 1 ? 'foto' : 'fotos'}. Revisá el tipo y completá ${faltan.join(', ')}.`, 'v-ml-ok');
}

// Carga varias publicaciones de una, directo al stock (nuevas y propias).
async function importarVariasML(entradas) {
  const boton = document.getElementById('v-ml-importar');
  const textoBoton = boton.querySelector('.btn-texto');
  textoBoton.textContent = 'Cargando…';
  notaML('Revisando lo que ya está en el stock…');
  await cargarStock({ forzar: true });
  const cargados = [];
  const repetidos = [];
  const fallidos = [];
  const fallidas = [];
  for (let i = 0; i < entradas.length; i++) {
    const entrada = entradas[i];
    const paso = `${i + 1} de ${entradas.length}`;
    let nombre = numeroML(entrada) ? `MLA${numeroML(entrada)}` : entrada.slice(0, 40);
    try {
      notaML(`Cargando ${paso}: leyendo ${nombre}…`);
      const d = await leerPublicacionML(entrada);
      nombre = [d.marca, d.modelo].filter(Boolean).join(' ') || nombre;
      const existente = yaEstaEnStock(d);
      if (existente) { repetidos.push(`${nombre} (ya es ${existente.codigo})`); continue; }
      if (!d.precio) throw new Error('la publicación no tiene precio');
      const datos = {
        propiedad: 'propio', origen: 'compra', extras: [], en_catalogo: true,
        condicion: d.condicion || 'nuevo', tipo: d.tipo || null, marca: d.marca || null, modelo: d.modelo || null,
        anio: d.anio || null, color: d.color || null, uso_valor: d.uso_valor ?? 0, uso_unidad: d.uso_unidad || 'km',
        moneda: d.moneda || 'USD', precio: d.precio, descripcion_publica: d.descripcion_publica || null,
        observaciones: `Publicado en MercadoLibre: ${linkLimpioML(d, entrada)}`,
        chasis: null, motor: null, papeles: null, ubicacion: null,
        dueno_nombre: null, dueno_telefono: null, precio_minimo: null, comision_tipo: null, comision_valor: null, acuerdo_hasta: null
      };
      if (!d.marca || !d.modelo) throw new Error('no se encontró marca o modelo');
      notaML(`Cargando ${paso}: guardando ${nombre}…`);
      const r = await accionVentas('crear', { datos });
      let v = r.vehiculo;
      if (!v || !v.codigo) throw new Error('el servidor no devolvió el vehículo');
      guardarEnLista(v);
      notaML(`Cargando ${paso}: fotos de ${nombre}…`);
      const blobs = await descargarFotosML(d.fotos || [], VENTAS_MAX_FOTOS);
      const ids = [];
      for (const blob of blobs) {
        try {
          const f = await accionVentas('subirFoto', { codigo: v.codigo, imagen: await blobADataUrl(blob) });
          if (f.foto && f.foto.id) ids.push(f.foto.id);
        } catch (err) { /* sigue con las demás fotos */ }
      }
      if (ids.length) {
        const o = await accionVentas('ordenarFotos', { codigo: v.codigo, fotos: ids }).catch(() => null);
        if (o && o.vehiculo) v = o.vehiculo;
      }
      guardarEnLista(v);
      cargados.push(`${v.codigo} ${nombre}${ids.length < blobs.length ? ` (${ids.length} de ${blobs.length} fotos)` : ''}`);
    } catch (err) {
      fallidos.push(`${nombre}: ${err.message}`);
      fallidas.push(entrada);
    }
  }
  pintarVistaActual();
  const partes = [`Cargados: ${cargados.length}.`];
  if (repetidos.length) partes.push(`Ya estaban (no se repitieron): ${repetidos.length}.`);
  if (fallidos.length) partes.push(`No se pudieron cargar (${fallidos.length}):\n• ${fallidos.join('\n• ')}`);
  notaML(partes.join(' '), fallidos.length ? 'v-ml-error' : 'v-ml-ok');
  if (cargados.length) mostrarToast(`${cargados.length} ${cargados.length === 1 ? 'vehículo agregado' : 'vehículos agregados'} al stock`);
  return fallidas;
}

// Cada código o link pegado queda en su propia burbuja (no hace falta separar con coma).
let chipsML = [];
const claveML = (e) => numeroML(e) || e;

function pintarChipsML() {
  const caja = document.getElementById('v-ml-caja');
  const input = document.getElementById('v-ml-link');
  caja.querySelectorAll('.v-ml-chip').forEach((c) => c.remove());
  chipsML.forEach((e, i) => {
    const chip = document.createElement('span');
    chip.className = 'v-ml-chip';
    const n = numeroML(e);
    chip.innerHTML = `<span>${esc(n ? 'MLA' + n : e.replace(/^https?:\/\//, '').slice(0, 28) + '…')}</span><button type="button" data-quitar-ml="${i}" aria-label="Quitar ${esc(n || e)}"><svg aria-hidden="true"><use href="#i-cerrar" /></svg></button>`;
    caja.insertBefore(chip, input);
  });
  input.placeholder = chipsML.length ? 'Pegá otro…' : 'Pegá el link o el código de la publicación';
  actualizarBotonML();
}

// Pasa a burbujas lo que ya está completo. Si "todo" es false, deja el último
// pedazo en el campo porque la persona puede estar escribiéndolo.
function absorberML(todo) {
  const input = document.getElementById('v-ml-link');
  const texto = input.value;
  if (!texto.trim()) { actualizarBotonML(); return; }
  const pedazos = texto.split(/[\s,;]+/);
  const ultimo = todo || /[\s,;]$/.test(texto) ? '' : pedazos.pop();
  const sobra = [];
  pedazos.filter(Boolean).forEach((p) => {
    const e = entradasML(p)[0];
    if (!e) { sobra.push(p); return; }
    if (!chipsML.some((c) => claveML(c) === claveML(e))) chipsML.push(e);
  });
  const nuevoValor = [...sobra, ultimo].filter(Boolean).join(' ');
  if (input.value !== nuevoValor) input.value = nuevoValor;
  pintarChipsML();
}

async function importarDesdeML() {
  const input = document.getElementById('v-ml-link');
  const boton = document.getElementById('v-ml-importar');
  absorberML(true);
  const entradas = [...chipsML];
  if (!entradas.length) { notaML('Pegá el link o el código de la publicación.', 'v-ml-error'); input.focus(); return; }
  boton.disabled = true;
  input.disabled = true;
  document.getElementById('v-ml-caja').classList.add('bloqueada');
  try {
    if (entradas.length === 1) await importarUnoML(entradas[0]);
    else {
      const fallidas = await importarVariasML(entradas);
      // Quedan solo las que fallaron, para reintentarlas.
      chipsML = chipsML.filter((c) => fallidas.includes(c));
    }
  } catch (err) {
    notaML(err.message, 'v-ml-error');
  }
  boton.disabled = false;
  input.disabled = false;
  document.getElementById('v-ml-caja').classList.remove('bloqueada');
  pintarChipsML();
}

function actualizarBotonML() {
  const pendiente = entradasML(document.getElementById('v-ml-link').value)
    .filter((e) => !chipsML.some((c) => claveML(c) === claveML(e))).length;
  const n = chipsML.length + pendiente;
  document.querySelector('#v-ml-importar .btn-texto').textContent = n > 1 ? `Cargar ${n}` : 'Importar';
}

document.getElementById('v-ml-importar').addEventListener('click', importarDesdeML);
const inputML = document.getElementById('v-ml-link');
inputML.addEventListener('input', (e) => absorberML(e.inputType === 'insertFromPaste'));
inputML.addEventListener('blur', () => absorberML(true));
inputML.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { e.preventDefault(); absorberML(true); }
  else if (e.key === 'Backspace' && !inputML.value && chipsML.length) { chipsML.pop(); pintarChipsML(); }
});
document.getElementById('v-ml-caja').addEventListener('click', (e) => {
  const quitar = e.target.closest('[data-quitar-ml]');
  if (quitar) {
    if (inputML.disabled) return;
    chipsML.splice(Number(quitar.dataset.quitarMl), 1);
    pintarChipsML();
    inputML.focus();
  } else if (e.target === e.currentTarget) inputML.focus();
});

// ---------- Actualizar precios desde MercadoLibre ----------
// Revisa los vehículos del stock que vinieron de ML (código guardado en las
// observaciones) y actualiza precio y moneda si cambiaron en la publicación.
const LINK_ML_EN_TEXTO = /mercadolibre\.com\.ar\/MLA-?(\d{6,15})/i;

async function codigoMLDe(v) {
  const enLista = LINK_ML_EN_TEXTO.exec(JSON.stringify(v));
  if (enLista) return enLista[1];
  if (Object.prototype.hasOwnProperty.call(v, 'observaciones')) return '';
  // La lista no trae las observaciones: se mira la ficha completa.
  const f = await pedirVentas(`${API_VENTAS_URL}?codigo=${encodeURIComponent(v.codigo)}`);
  const m = LINK_ML_EN_TEXTO.exec(JSON.stringify(f.vehiculo || {}));
  return m ? m[1] : '';
}

// Ancho real de una foto ya guardada (0 si no se pudo medir).
function anchoFoto(url) {
  return new Promise((resolve) => {
    const img = new Image();
    const fin = (w) => { clearTimeout(t); resolve(w); };
    const t = setTimeout(() => fin(0), 15000);
    img.onload = () => fin(img.naturalWidth || 0);
    img.onerror = () => fin(0);
    img.src = url;
  });
}

const ANCHO_MINIMO_FOTO = 900;

// ¿Las fotos son chicas (importadas antes en 500 px) o no tiene fotos?
async function fotosParaMejorar(v) {
  const fotos = (v.fotos || []).filter((f) => f && f.url);
  if (!fotos.length) return true;
  // Alcanza con medir la portada: las importadas antes son todas del mismo tamaño.
  const w = await anchoFoto(fotos[0].url);
  return w > 0 && w < ANCHO_MINIMO_FOTO;
}

// Baja primero las fotos nuevas; solo si llegaron, quita TODAS las viejas y sube las nuevas
// en el orden de MercadoLibre. La lista del stock trae solo la portada, así que las fotos
// viejas se piden siempre a la ficha completa, y al final se comprueba que no sobre ninguna.
async function fichaCompletaVentas(codigo) {
  const f = (await pedirVentas(`${API_VENTAS_URL}?codigo=${encodeURIComponent(codigo)}`)).vehiculo;
  if (!f) throw new Error('no se pudo cargar la ficha');
  return f;
}

async function reemplazarFotosML(v, d) {
  const blobs = await descargarFotosML(d.fotos || [], VENTAS_MAX_FOTOS);
  if (!blobs.length) throw new Error('no se pudieron bajar las fotos de MercadoLibre');
  const viejas = ((await fichaCompletaVentas(v.codigo)).fotos || []).map((f) => f.id).filter(Boolean);
  for (const id of viejas) await accionVentas('quitarFoto', { codigo: v.codigo, fotoId: id });
  const ids = [];
  for (const blob of blobs) {
    try {
      const r = await accionVentas('subirFoto', { codigo: v.codigo, imagen: await blobADataUrl(blob) });
      if (r.foto && r.foto.id) ids.push(r.foto.id);
    } catch (err) { /* sigue con las demás */ }
  }
  if (!ids.length) throw new Error('no se pudieron subir las fotos nuevas');
  // Si quedó alguna que no es de esta tanda, se quita para que el orden sea exacto.
  let ficha = await fichaCompletaVentas(v.codigo);
  for (const f of (ficha.fotos || []).filter((x) => x.id && !ids.includes(x.id))) {
    await accionVentas('quitarFoto', { codigo: v.codigo, fotoId: f.id });
  }
  const o = await accionVentas('ordenarFotos', { codigo: v.codigo, fotos: ids });
  ficha = o.vehiculo || ficha;
  return { vehiculo: ficha, cantidad: ids.length };
}

async function actualizarPreciosML() {
  const boton = document.getElementById('v-btn-ml-precios');
  const estado = document.getElementById('v-ml-precios-estado');
  const resultado = document.getElementById('v-ml-precios-resultado');
  const textoOriginal = 'Precios y fotos de tus publicaciones';
  const mostrar = (texto, clase) => { resultado.textContent = texto; resultado.className = 'v-ml-precios-resultado' + (clase ? ' ' + clase : ''); resultado.hidden = false; };
  if (ventas.mlCorriendo) return;
  ventas.mlCorriendo = true;
  boton.hidden = false;
  boton.disabled = true;
  resultado.hidden = true;
  estado.textContent = 'Revisando el stock…';
  const cambios = [];
  const fotosMejoradas = [];
  const errores = [];
  let revisados = 0;
  try {
    await cargarStock({ forzar: true });
    const candidatos = ventas.stock.filter((v) => v.estado !== 'vendido');
    for (let i = 0; i < candidatos.length; i++) {
      const v = candidatos[i];
      const nombre = nombreVehiculo(v) || v.codigo;
      estado.textContent = `Revisando ${i + 1} de ${candidatos.length}: ${nombre}…`;
      try {
        const n = await codigoMLDe(v);
        if (!n) continue;
        revisados++;
        const d = await leerPublicacionML(`MLA${n}`);
        if (!d.precio || !d.moneda) throw new Error('la publicación no muestra precio');
        if (Number(d.precio) !== Number(v.precio) || d.moneda !== v.moneda) {
          const r = await accionVentas('editar', { codigo: v.codigo, datos: { precio: d.precio, moneda: d.moneda } });
          if (r.vehiculo) guardarEnLista(r.vehiculo);
          cambios.push(`${v.codigo} ${nombre}: ${dinero(v.precio, v.moneda)} → ${dinero(d.precio, d.moneda)}`);
        }
        estado.textContent = `Revisando ${i + 1} de ${candidatos.length}: fotos de ${nombre}…`;
        let conFotos = ventas.stock.find((x) => x.codigo === v.codigo) || v;
        if (!conFotos.fotos) conFotos = (await pedirVentas(`${API_VENTAS_URL}?codigo=${encodeURIComponent(v.codigo)}`)).vehiculo || v;
        if (await fotosParaMejorar(conFotos)) {
          estado.textContent = `Revisando ${i + 1} de ${candidatos.length}: mejorando fotos de ${nombre}…`;
          const r = await reemplazarFotosML(conFotos, d);
          guardarEnLista(r.vehiculo);
          fotosMejoradas.push(`${v.codigo} ${nombre} (${r.cantidad} ${r.cantidad === 1 ? 'foto' : 'fotos'})`);
        }
      } catch (err) {
        errores.push(`${v.codigo} ${nombre}: ${err.message}`);
      }
    }
    pintarVistaActual();
    if (!revisados && !errores.length) {
      mostrar('No hay vehículos en el stock que hayan venido de MercadoLibre.');
    } else {
      const partes = [`Revisados: ${revisados}. ${cambios.length ? `Cambiaron ${cambios.length}:` : 'Ningún precio cambió.'}`];
      if (cambios.length) partes.push('• ' + cambios.join('\n• '));
      if (fotosMejoradas.length) partes.push(`Fotos mejoradas (${fotosMejoradas.length}):\n• ${fotosMejoradas.join('\n• ')}`);
      if (errores.length) partes.push(`No se pudieron revisar (${errores.length}):\n• ${errores.join('\n• ')}`);
      mostrar(partes.join('\n'), errores.length ? 'error' : 'ok');
      if (cambios.length || fotosMejoradas.length) mostrarToast('Actualizado desde MercadoLibre');
    }
  } catch (err) {
    mostrar(err.message, 'error');
  }
  boton.disabled = false;
  boton.hidden = true;
  ventas.mlCorriendo = false;
  estado.textContent = textoOriginal;
}

// "Actualizar desde MercadoLibre" vive en Ajustes y solo se ve en Ventas.
document.getElementById('btn-ml-ajustes').addEventListener('click', () => {
  cerrarHoja();
  if (ventas.vista !== 'stock') irVentas('stock');
  actualizarPreciosML();
});

function blobADataUrl(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = reject;
    r.readAsDataURL(blob);
  });
}

function leerFormVentas() {
  const datos = { propiedad: ventas.propiedad, extras: [...ventas.extrasForm] };
  Object.keys(camposForm).forEach((clave) => {
    const el = campoV(clave);
    let valor = String(el.value || '').trim();
    if (CAMPOS_MONEDA.includes(clave) || clave === 'uso_valor') valor = valor === '' ? null : numeroDe(valor);
    else if (clave === 'anio') valor = valor ? Number(valor) : null;
    else valor = valor || null;
    datos[clave] = valor;
  });
  if (datos.propiedad === 'consignacion') datos.origen = null;
  else ['dueno_nombre', 'dueno_telefono', 'precio_minimo', 'comision_tipo', 'comision_valor', 'acuerdo_hasta'].forEach((c) => { datos[c] = null; });
  if (!puedeVerCosto()) delete datos.costo;
  datos.en_catalogo = document.getElementById('v-en-catalogo').getAttribute('aria-checked') === 'true';
  // El link del tour: se completa el https:// si falta. Solo se envía si hay uno o si hay que borrar el anterior.
  if (datos.tour_url) datos.tour_url = /^https?:\/\//i.test(datos.tour_url) ? datos.tour_url.replace(/^http:\/\//i, 'https://') : `https://${datos.tour_url}`;
  if (!datos.tour_url && !(ventas.editando && ventas.editando.tour_url)) delete datos.tour_url;
  return datos;
}

function validarFormVentas(d) {
  if (!d.marca) return ['Falta la marca.', 'marca'];
  if (!d.modelo) return ['Falta el modelo.', 'modelo'];
  if (d.anio && (d.anio < 1970 || d.anio > new Date().getFullYear() + 1)) return ['Revisá el año.', 'anio'];
  if (!d.precio) return ['Falta el precio de venta.', 'precio'];
  if (d.tour_url && !/^https:\/\/[^\s]+\.[^\s]+$/i.test(d.tour_url)) return ['El link del tour no parece válido. Pegá el link completo.', 'tour_url'];
  if (d.propiedad === 'consignacion' && !d.dueno_nombre) return ['Falta el nombre del dueño (consignación).', 'dueno_nombre'];
  return null;
}

formV.addEventListener('submit', async (e) => {
  e.preventDefault();
  const error = document.getElementById('v-error-form');
  const datos = leerFormVentas();
  const problema = validarFormVentas(datos);
  if (problema) {
    error.textContent = problema[0];
    const el = campoV(problema[1]);
    if (el) { el.focus({ preventScroll: true }); el.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
    return;
  }
  error.textContent = '';
  const boton = document.getElementById('v-form-guardar');
  iniciarCarga(boton, 'Guardando...');
  const editando = ventas.editando;
  try {
    const res = editando
      ? await accionVentas('editar', { codigo: editando.codigo, datos })
      : await accionVentas('crear', { datos });
    let v = res.vehiculo;
    if (!v || !v.codigo) throw new Error('El servidor no devolvió el vehículo guardado');
    // Un fallo de fotos posterior al alta debe reintentar sobre este vehículo.
    ventas.editando = v;

    // Fotos: primero se quitan las borradas, después se suben las nuevas
    // (de a una) y al final se guarda el orden (la primera es la portada).
    const originales = ((editando && editando.fotos) || []).map((f) => f.id).filter(Boolean);
    const quedan = new Set(ventas.fotosForm.map((f) => f.id).filter(Boolean));
    for (const id of originales.filter((id) => !quedan.has(id))) {
      const quitada = await accionVentas('quitarFoto', { codigo: v.codigo, fotoId: id });
      if (quitada.vehiculo) v = quitada.vehiculo;
      ventas.editando = v;
    }
    const nuevas = ventas.fotosForm.filter((f) => f.blob);
    if (nuevas.length) mostrarToast(nuevas.length === 1 ? 'Subiendo la foto…' : `Subiendo ${nuevas.length} fotos…`);
    for (const f of nuevas) {
      const r = await accionVentas('subirFoto', { codigo: v.codigo, imagen: await blobADataUrl(f.blob) });
      if (!r.foto || !r.foto.id) throw new Error('Una foto no se pudo guardar. Los datos sí quedaron guardados.');
      f.id = r.foto.id;
      f.url = r.foto.url;
      delete f.blob;
    }
    const orden = ventas.fotosForm.map((f) => f.id).filter(Boolean);
    const ordenOriginal = originales.filter((id) => quedan.has(id));
    if (nuevas.length || orden.join() !== ordenOriginal.join()) {
      const r = await accionVentas('ordenarFotos', { codigo: v.codigo, fotos: orden });
      if (r.vehiculo) v = r.vehiculo;
    }
    guardarEnLista(v);
    ventas.actual = v;
    ventas.editando = null;
    terminarCarga(boton);
    setTimeout(() => {
      ventas.formOrigen = null;
      irVentas('ficha');
      pintarFichaVentas(v);
      pintarVistaActual();
      ocultarFormCapa();
      mostrarToast(editando ? 'Cambios guardados' : `${v.codigo} agregado al stock`);
    }, 500);
    return;
  } catch (err) {
    error.textContent = err.message;
  }
  terminarCarga(boton);
});

// =====================================================================
// MODO DEMOSTRACIÓN — responde como lo hará /api/ventas, en memoria.
// No guarda nada. Sirve para probar el diseño antes del backend.
// =====================================================================
const demoDatos = (() => {
  const hoy = new Date();
  const hace = (d) => { const f = new Date(hoy); f.setDate(f.getDate() - d); return f.toISOString().slice(0, 10); };
  const foto = (marca, id) => [{ id, url: `assets/marcas/${marca}.png` }];
  return [
    { codigo: 'V-101', estado: 'disponible', condicion: 'usado', tipo: 'UTV', marca: 'Polaris', modelo: 'RZR Pro R', anio: 2023, color: 'Gris', uso_valor: 1850, uso_unidad: 'km', chasis: '3NSR1E992PH100211', motor: '', extras: ['Techo', 'Parabrisas', 'Audio', 'Luces LED'], papeles: 'Al día', ubicacion: 'Salón', propiedad: 'propio', origen: 'parte_de_pago', moneda: 'USD', costo: 26000, precio: 32500, descripcion_publica: 'Service de los 1.500 km hecho en concesionario. Cubiertas al 70%. Siempre guardado bajo techo.', fecha_ingreso: hace(45), fotos: foto('polaris-utv', 'f1'), observaciones: 'Service de 1.500 km hecho. Cubiertas al 70%.' },
    { codigo: 'V-102', estado: 'reservado', condicion: 'nuevo', tipo: 'UTV', marca: 'Can-Am', modelo: 'Maverick X3 RS', anio: 2025, color: 'Naranja', uso_valor: 0, uso_unidad: 'km', chasis: '3JBVXAW43RK000512', extras: ['Malacate'], papeles: 'Sin patentar', ubicacion: 'Depósito', propiedad: 'propio', origen: 'compra', moneda: 'USD', costo: 35500, precio: 41900, fecha_ingreso: hace(8), fotos: foto('can-am-utv', 'f2'), reserva: { cliente: 'Juan Perez', telefono: '5492254000000', sena: 2000, fecha: hace(2), vence: hace(-5) } },
    { codigo: 'V-103', estado: 'disponible', condicion: 'usado', tipo: 'ATV', marca: 'Honda', modelo: 'TRX 420 FA', anio: 2021, color: 'Rojo', uso_valor: 3200, uso_unidad: 'km', chasis: '1HFTE40J4M4100231', extras: ['Malacate', 'Baúl', 'Lona / cubre'], papeles: 'Al día', ubicacion: 'Salón', propiedad: 'consignacion', dueno_nombre: 'Ana Gomez', dueno_telefono: '5492254412233', precio_minimo: 7000, comision_tipo: 'porcentaje', comision_valor: 8, acuerdo_hasta: hace(-20), moneda: 'USD', precio: 7800, fecha_ingreso: hace(96), fotos: foto('honda-atv', 'f3') },
    { codigo: 'V-104', estado: 'vendido', condicion: 'usado', tipo: 'UTV', marca: 'Yamaha', modelo: 'YXZ 1000R', anio: 2022, color: 'Azul', uso_valor: 120, uso_unidad: 'hs', chasis: 'JY4AM12Y0NC000123', extras: ['Techo', 'Puertas'], papeles: 'Al día', ubicacion: 'Salón', propiedad: 'propio', origen: 'compra', moneda: 'USD', costo: 18000, precio: 21000, fecha_ingreso: hace(40), fotos: foto('yamaha-utv', 'f4'), venta: { precio_final: 20500, comprador: 'Martin Lopez', forma_pago: 'transferencia', fecha: hace(3) } },
    { codigo: 'V-105', estado: 'disponible', condicion: 'usado', tipo: 'UTV', marca: 'Kawasaki', modelo: 'Teryx KRX 1000', anio: 2022, uso_valor: 210, uso_unidad: 'hs', chasis: 'JKBRSFA1XNB500321', extras: [], papeles: 'Falta formulario 08', ubicacion: 'Taller', propiedad: 'propio', origen: 'compra', moneda: 'USD', costo: 20000, precio: 24900, fecha_ingreso: hace(15), fotos: foto('kawasaki-utv', 'f5') },
    { codigo: 'V-106', estado: 'disponible', condicion: 'usado', tipo: 'ATV', marca: 'Polaris', modelo: 'Sportsman 570', anio: 2020, uso_valor: 4100, uso_unidad: 'km', chasis: '4XASEA574LA000777', extras: ['Malacate'], papeles: 'Al día', propiedad: 'propio', origen: 'parte_de_pago', moneda: 'ARS', costo: 6500000, precio: 7900000, fecha_ingreso: hace(130), fotos: foto('polaris-atv', 'f6') }
  ].map((v) => ({ ...v, historial: [
    ...(v.venta ? [{ tipo: 'venta', fecha: v.venta.fecha, titulo: 'Vendido', detalle: `${dinero(v.venta.precio_final, v.moneda)} · ${v.venta.comprador}`, empleado: 'Nico' }] : []),
    ...(v.reserva ? [{ tipo: 'reserva', fecha: v.reserva.fecha, titulo: 'Reservado', detalle: `${v.reserva.cliente} · seña ${dinero(v.reserva.sena, v.moneda)}`, empleado: 'Nico' }] : []),
    { tipo: 'ingreso', fecha: v.fecha_ingreso, titulo: v.propiedad === 'consignacion' ? 'Ingresó a consignación' : 'Ingresó al stock', detalle: '', empleado: 'Nico' }
  ] }));
})();

function demoResponder(url, opciones) {
  return new Promise((resolve, reject) => setTimeout(() => {
    try {
      const u = new URL(url, location.origin);
      const quitarCosto = (v) => { if (puedeVerCosto()) return v; const c = { ...v }; delete c.costo; return c; };
      if (!opciones || !opciones.method || opciones.method === 'GET') {
        if (u.searchParams.get('catalogo') === '1') { resolve({ ok: true, catalogo: { ...demoCatalogo } }); return; }
        if (u.searchParams.get('consultas') === '1') { resolve({ ok: true, consultas: JSON.parse(JSON.stringify(demoConsultas)) }); return; }
        if (u.searchParams.get('codigo')) {
          const v = demoDatos.find((x) => x.codigo === u.searchParams.get('codigo'));
          if (!v) throw new Error('No se encontró el vehículo');
          resolve({ vehiculo: quitarCosto(JSON.parse(JSON.stringify(v)) ) });
        } else {
          resolve({ resultados: demoDatos.map((v) => quitarCosto(JSON.parse(JSON.stringify(v)))) });
        }
        return;
      }
      const cuerpo = JSON.parse(opciones.body);
      const hoy = hoyLocal();
      const quien = (empleadoActual() || {}).nombre || '';
      let v = demoDatos.find((x) => x.codigo === cuerpo.codigo);
      const hist = (tipo, titulo, detalle) => v.historial.unshift({ tipo, fecha: hoy, titulo, detalle: detalle || '', empleado: quien });
      const respCatalogo = demoAccionCatalogo(cuerpo);
      if (respCatalogo) { resolve(respCatalogo); return; }
      switch (cuerpo.action) {
        case 'eliminar':
          if (!esAdmin(empleadoActual())) throw new Error('No tenés permiso para esta acción');
          for (let i=demoDatos.length-1;i>=0;i--) if (demoDatos[i].codigo===cuerpo.codigo) demoDatos.splice(i,1);
          resolve({ok:true,eliminado:true});
          return;
        case 'crear': {
          const n = Math.max(100, ...demoDatos.map((x) => Number(String(x.codigo).replace(/\D/g, '')) || 0)) + 1;
          v = { ...cuerpo.datos, codigo: `V-${n}`, estado: 'disponible', fecha_ingreso: hoy, fotos: [], historial: [] };
          hist('ingreso', v.propiedad === 'consignacion' ? 'Ingresó a consignación' : 'Ingresó al stock');
          demoDatos.unshift(v);
          break;
        }
        case 'editar': {
          const precioAntes = v.precio;
          Object.assign(v, cuerpo.datos);
          if (precioAntes !== v.precio) hist('precio', `Precio cambiado a ${dinero(v.precio, v.moneda)}`, `antes ${dinero(precioAntes, v.moneda)}`);
          else hist('edicion', 'Datos editados');
          break;
        }
        case 'reservar':
          v.estado = 'reservado'; v.reserva = { ...cuerpo.reserva, fecha: hoy };
          hist('reserva', 'Reservado', `${cuerpo.reserva.cliente}${cuerpo.reserva.sena ? ` · seña ${dinero(cuerpo.reserva.sena, v.moneda)}` : ''}`);
          break;
        case 'cancelarReserva':
          v.estado = 'disponible'; hist('reserva', 'Reserva liberada', v.reserva ? v.reserva.cliente : ''); v.reserva = null;
          break;
        case 'vender':
          v.estado = 'vendido'; v.venta = { ...cuerpo.venta }; v.reserva = null;
          hist('venta', 'Vendido', `${dinero(cuerpo.venta.precio_final, v.moneda)} · ${cuerpo.venta.comprador}`);
          break;
        case 'reabrir':
          v.estado = 'disponible'; v.venta = null; hist('edicion', 'Volvió a estar en venta');
          break;
        case 'subirFoto': {
          const foto = { id: `demo-${Date.now()}-${Math.random().toString(16).slice(2)}`, url: cuerpo.imagen };
          v.fotos = [...(v.fotos || []), foto];
          resolve({ ok: true, foto });
          return;
        }
        case 'quitarFoto':
          v.fotos = (v.fotos || []).filter((f) => f.id !== cuerpo.fotoId);
          break;
        case 'ordenarFotos':
          v.fotos = cuerpo.fotos.map((id) => (v.fotos || []).find((f) => f.id === id)).filter(Boolean);
          break;
        default:
          throw new Error('Acción desconocida');
      }
      resolve({ ok: true, vehiculo: quitarCosto(JSON.parse(JSON.stringify(v))) });
    } catch (err) {
      reject(err);
    }
  }, 450));
}

// =====================================================================
// Catálogo para clientes (link público) y consultas que llegan desde ahí.
// La página pública vive en /catalogo/ y no comparte nada con la app:
// acá solo se administra el link y se leen las consultas.
// =====================================================================
ventas.catalogo = null;          // { activo, token, dias, vence, mostrarReservados, mostrarPrecios }
ventas.catalogoCargando = null;
ventas.catalogoError = '';
ventas.consultas = [];
ventas.consultasCargadas = false;
ventas.consultasCargando = null;
ventas.consultasVistas = new Set();
ventas.filtroConsultas = 'nuevas';
ventas.consultaReservando = null;
ventas.compartiendo = null;
ventas.versionCatalogo = 0;
ventas.consultasError = '';
ventas.catalogoGuardando = false;

function reiniciarCatalogoVentas() {
  ++ventas.versionCatalogo;
  ventas.catalogo=null;ventas.catalogoCargando=null;ventas.catalogoError='';ventas.catalogoGuardando=false;
  ventas.consultas=[];ventas.consultasCargando=null;ventas.consultasCargadas=false;ventas.consultasError='';
  ventas.consultasVistas=new Set();ventas.consultaReservando=null;ventas.compartiendo=null;
  if(typeof pintarBadgeConsultas==='function')pintarBadgeConsultas();
}

const hojaCatalogo = document.getElementById('v-hoja-catalogo');
const cuerpoCatalogo = document.getElementById('v-cat-cuerpo');
const hojaCompartir = document.getElementById('v-hoja-compartir');

function marcarEnCatalogo(activo) {
  document.getElementById('v-en-catalogo').setAttribute('aria-checked', activo ? 'true' : 'false');
}
document.getElementById('v-en-catalogo').addEventListener('click', (e) => {
  marcarEnCatalogo(e.currentTarget.getAttribute('aria-checked') !== 'true');
});

// ---------- Link del catálogo ----------
function urlCatalogo(codigo) {
  const c = ventas.catalogo;
  if (!c || !c.activo || !c.token) return '';
  // En la demo no hay servidor que resuelva /stock/…: se usa la página directa.
  if (ventas.demo) return `${location.origin}/catalogo/?demo=1${codigo ? `&v=${codigo}` : ''}`;
  return `${location.origin}/catalogo${codigo ? `/${codigo}` : ''}`;
}
const linkCorto = (url) => url.replace(/^https?:\/\//, '');

function vehiculosEnCatalogo() {
  const c = ventas.catalogo || {};
  return ventas.stock.filter((v) => v.en_catalogo !== false &&
    (v.estado === 'disponible' || (v.estado === 'reservado' && c.mostrarReservados !== false))).length;
}

async function cargarCatalogo(opciones) {
  opciones = opciones || {};
  if (ventas.catalogoCargando) return ventas.catalogoCargando;
  if (ventas.catalogo && !opciones.forzar) return ventas.catalogo;
  ventas.catalogoError = '';
  ventas.catalogoCargando = (async () => {
    const version=ventas.versionCatalogo;
    try {
      const data = await pedirVentas(`${API_VENTAS_URL}?catalogo=1`);
      if(version!==ventas.versionCatalogo)return;
      ventas.catalogo = data.catalogo || { activo: false };
    } catch (err) {
      if(version!==ventas.versionCatalogo)return;
      ventas.catalogoError = err.message;
    } finally {
      if(version!==ventas.versionCatalogo)return;
      ventas.catalogoCargando = null;
      pintarBotonCatalogo();
      if (!hojaCatalogo.hidden) pintarHojaCatalogo();
    }
    return ventas.catalogo;
  })();
  return ventas.catalogoCargando;
}

function textoVence(c) {
  if (!c || !c.vence) return 'no vence';
  return `vence el ${formatearFecha(String(c.vence).slice(0, 10))}`;
}

function pintarBotonCatalogo() {
  const c = ventas.catalogo;
  const btn = document.getElementById('v-btn-catalogo');
  btn.classList.toggle('v-cc-activo', !!(c && c.activo));
}

function pintarHojaCatalogo() {
  const c = ventas.catalogo;
  if (!c) {
    cuerpoCatalogo.innerHTML = ventas.catalogoError
      ? `<div class="v-cat-vacio"><p>${esc(ventas.catalogoError)}</p><button type="button" class="v-cat-boton" data-v-cat="reintentar">Volver a intentar</button></div>`
      : '<div class="v-cat-cargando"><svg class="icono-spinner" aria-hidden="true"><use href="#i-spinner" /></svg>Cargando…</div>';
    return;
  }
  if (!c.activo) {
    cuerpoCatalogo.innerHTML = `<div class="v-cat-vacio">
      <span class="v-cat-vacio-icono"><svg aria-hidden="true"><use href="#i-link" /></svg></span>
      <strong>El catálogo todavía no está publicado</strong>
      <p>Publicalo una vez y queda siempre en la misma dirección. El cliente ve fotos, precios y datos públicos, y puede consultar o pedir una reserva.</p>
      <button type="button" class="v-cat-boton" data-v-cat="crear"><span class="btn-texto">Publicar catálogo</span></button>
    </div>`;
    return;
  }
  const url = urlCatalogo();
  const n = vehiculosEnCatalogo();
  const dias = c.dias === undefined ? null : c.dias;
  cuerpoCatalogo.innerHTML = `
    <div class="v-cat-link">
      <svg aria-hidden="true"><use href="#i-candado" /></svg>
      <span class="v-cat-url" title="${esc(url)}">${esc(linkCorto(url))}</span>
      <button type="button" class="v-cat-copiar" data-v-cat="copiar">Copiar</button>
    </div>
    <div class="v-cat-acciones">
      <button type="button" class="v-cat-accion v-cat-wa" data-v-cat="whatsapp"><svg aria-hidden="true"><use href="#i-whatsapp" /></svg>WhatsApp</button>
      <button type="button" class="v-cat-accion" data-v-cat="compartir"><svg aria-hidden="true"><use href="#i-compartir" /></svg>Compartir</button>
      <button type="button" class="v-cat-accion" data-v-cat="ver"><svg aria-hidden="true"><use href="#i-ojo" /></svg>Ver como cliente</button>
    </div>
    <div class="grupo v-cat-opciones">
      <button type="button" class="fila fila-switch" data-v-cat="reservados" role="switch" aria-checked="${c.mostrarReservados !== false}"><span class="fila-etiqueta">Mostrar reservados<small>Aparecen con la etiqueta "Reservado"</small></span><span class="interruptor" aria-hidden="true"></span></button>
      <button type="button" class="fila fila-switch" data-v-cat="precios" role="switch" aria-checked="${c.mostrarPrecios !== false}"><span class="fila-etiqueta">Mostrar precios<small>Apagado dice "Consultar precio"</small></span><span class="interruptor" aria-hidden="true"></span></button>
    </div>
    <p class="v-cat-nota"><svg aria-hidden="true"><use href="#i-escudo" /></svg><span>${n} ${n === 1 ? 'vehículo visible' : 'vehículos visibles'} · el link es siempre el mismo.</span></p>`;
  // Los links de antes vencían: el catálogo fijo queda sin vencimiento.
  if (c.dias !== null && !ventas.catalogoGuardando && !ventas.demo && !ventas.sinVenceIntentado) { ventas.sinVenceIntentado = true; guardarOpcionesCatalogo({ dias: null }); }
}

function abrirCatalogo(disparador) {
  pintarHojaCatalogo();
  abrirHoja(hojaCatalogo, disparador);
  cargarCatalogo();
}
document.getElementById('v-btn-catalogo').addEventListener('click', (e) => abrirCatalogo(e.currentTarget));

const textoCatalogo = () => `Hola! Te paso los vehículos que tenemos disponibles en ${window.MARCA.nombre}. Podés ver fotos y precios, y consultar desde ahí:\n${urlCatalogo()}`;

async function guardarOpcionesCatalogo(cambios) {
  if(ventas.catalogoGuardando)return;
  ventas.catalogoGuardando=true;
  const version=ventas.versionCatalogo;
  const antes = { ...ventas.catalogo };
  Object.assign(ventas.catalogo, cambios);
  pintarHojaCatalogo();
  try {
    const data = await accionVentas('catalogoGuardar', { opciones: {
      mostrarReservados: ventas.catalogo.mostrarReservados !== false,
      mostrarPrecios: ventas.catalogo.mostrarPrecios !== false,
      dias: ventas.catalogo.dias === undefined ? null : ventas.catalogo.dias
    } });
    if(version!==ventas.versionCatalogo)return;
    if (data.catalogo) ventas.catalogo = data.catalogo;
  } catch (err) {
    if(version!==ventas.versionCatalogo)return;
    ventas.catalogo = antes;
    mostrarToast(err.message);
  }
  ventas.catalogoGuardando=false;
  pintarHojaCatalogo();
  pintarBotonCatalogo();
}

async function crearLinkCatalogo(boton) {
  if(ventas.catalogoGuardando)return false;
  ventas.catalogoGuardando=true;
  const version=ventas.versionCatalogo;
  if (boton) iniciarCarga(boton, 'Creando…');
  try {
    const actual = ventas.catalogo || {};
    const data = await accionVentas('catalogoRenovar', { opciones: {
      mostrarReservados: actual.mostrarReservados !== false,
      mostrarPrecios: actual.mostrarPrecios !== false,
      dias: null
    } });
    if(version!==ventas.versionCatalogo)return false;
    ventas.catalogo = data.catalogo;
    return true;
  } catch (err) {
    if(version!==ventas.versionCatalogo)return false;
    mostrarToast(err.message);
    return false;
  } finally {
    if(version!==ventas.versionCatalogo)return false;
    ventas.catalogoGuardando=false;
    if (boton && boton.isConnected) terminarCarga(boton);
    pintarBotonCatalogo();
    if (!hojaCatalogo.hidden) pintarHojaCatalogo();
  }
}

async function copiarTexto(texto) {
  try { await navigator.clipboard.writeText(texto); return true; }
  catch (_) {
    const area = document.createElement('textarea');
    area.value = texto; area.setAttribute('readonly', ''); area.style.cssText = 'position:fixed;opacity:0';
    document.body.appendChild(area); area.select();
    const ok = document.execCommand && document.execCommand('copy');
    area.remove();
    return !!ok;
  }
}

cuerpoCatalogo.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-v-cat]');
  if (!b || b.disabled || ventas.catalogoGuardando) return;
  const accion = b.dataset.vCat;
  const c = ventas.catalogo;
  if (accion === 'reintentar') { cargarCatalogo({ forzar: true }); pintarHojaCatalogo(); return; }
  if (accion === 'crear') {
    if (await crearLinkCatalogo(b)) { mostrarToast('Link creado'); if (navigator.vibrate) navigator.vibrate(10); }
    return;
  }
  if (!c || !c.activo) return;
  const url = urlCatalogo();
  if (accion === 'copiar') {
    if (await copiarTexto(url)) {
      b.textContent = 'Copiado'; b.classList.add('v-cat-copiado');
      setTimeout(() => { if (b.isConnected) { b.textContent = 'Copiar'; b.classList.remove('v-cat-copiado'); } }, 1600);
    } else mostrarToast('No se pudo copiar. Mantené apretado el link para copiarlo.');
  } else if (accion === 'whatsapp') {
    window.open(`https://wa.me/?text=${encodeURIComponent(textoCatalogo())}`, '_blank', 'noopener');
  } else if (accion === 'compartir') {
    if (navigator.share) {
      try { await navigator.share({ title: `Vehículos disponibles · ${window.MARCA.nombreCorto}`, text: textoCatalogo().replace(`\n${url}`, ''), url }); } catch (_) { /* cancelado */ }
    } else if (await copiarTexto(url)) mostrarToast('Link copiado');
  } else if (accion === 'ver') {
    window.open(url, '_blank', 'noopener');
  } else if (accion === 'reservados') {
    guardarOpcionesCatalogo({ mostrarReservados: b.getAttribute('aria-checked') !== 'true' });
  } else if (accion === 'precios') {
    guardarOpcionesCatalogo({ mostrarPrecios: b.getAttribute('aria-checked') !== 'true' });
  } else if (accion === 'vence') {
    const dias = b.dataset.dias ? Number(b.dataset.dias) : null;
    if (dias !== (c.dias === undefined ? null : c.dias)) guardarOpcionesCatalogo({ dias });
  } else if (accion === 'renovar') {
    const ok = await confirmarAccion({ titulo: '¿Generar un link nuevo?', texto: 'El link actual deja de funcionar: quien lo tenga va a ver "link no disponible". Las consultas que ya llegaron no se pierden.', confirmar: 'Generar link nuevo', icono: 'i-link' });
    if (ok && await crearLinkCatalogo(b)) mostrarToast('Link nuevo listo. El anterior ya no funciona.');
  } else if (accion === 'desactivar') {
    const ok = await confirmarAccion({ titulo: '¿Desactivar el link?', texto: 'Nadie más va a poder ver el catálogo con este link. Después podés crear uno nuevo.', confirmar: 'Desactivar', peligro: true, icono: 'i-candado' });
    if (!ok) return;
    const version=ventas.versionCatalogo;
    ventas.catalogoGuardando=true;
    try {
      const data = await accionVentas('catalogoDesactivar', {});
      if(version!==ventas.versionCatalogo)return;
      ventas.catalogo = data.catalogo || { ...c, activo: false, token: null };
      mostrarToast('Link desactivado');
    } catch (err) { if(version===ventas.versionCatalogo)mostrarToast(err.message); }
    finally { if(version===ventas.versionCatalogo)ventas.catalogoGuardando=false; }
    if(version!==ventas.versionCatalogo)return;
    pintarHojaCatalogo();
    pintarBotonCatalogo();
  }
});

// ---------- Compartir un vehículo (link a su ficha o fotos sueltas) ----------
function abrirCompartir(v, disparador) {
  ventas.compartiendo = v;
  document.getElementById('v-compartir-sub').textContent = `${v.codigo} · ${nombreVehiculo(v)}`;
  const linkBtn = document.getElementById('v-compartir-link');
  const oculto = v.en_catalogo === false;
  linkBtn.disabled = oculto || v.estado === 'vendido';
  document.getElementById('v-compartir-link-nota').textContent = oculto
    ? 'Está oculto del catálogo. Activalo desde Editar datos.'
    : 'Se abre con fotos, precio y botón para consultar.';
  abrirHoja(hojaCompartir, disparador);
  cargarCatalogo();
}

hojaCompartir.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-v-compartir]');
  const v = ventas.compartiendo;
  if (!b || b.disabled || !v) return;
  cerrarHoja();
  if (b.dataset.vCompartir === 'fotos') { compartirVehiculo(v); return; }
  if (!ventas.catalogo) await cargarCatalogo();
  if (!ventas.catalogo || !ventas.catalogo.activo) {
    const ok = await confirmarAccion({ titulo: 'Primero, el link del catálogo', texto: 'Para mandar la ficha de un vehículo hace falta tener el catálogo activo. ¿Lo creamos ahora? Vence a los 30 días.', confirmar: 'Crear link', icono: 'i-link' });
    if (!ok || !(await crearLinkCatalogo())) return;
  }
  if(v.estado==='reservado' && ventas.catalogo.mostrarReservados===false){
    mostrarToast('Este vehículo está reservado y el catálogo oculta los reservados. Activá Mostrar reservados para compartir su link.');
    return;
  }
  const url = urlCatalogo(v.codigo);
  const texto = `${nombreVehiculo(v)}${v.anio ? ` ${v.anio}` : ''}${ventas.catalogo.mostrarPrecios !== false && v.precio ? ` · ${dinero(v.precio, v.moneda)}` : ''}`;
  if (navigator.share) {
    try { await navigator.share({ title: nombreVehiculo(v), text: texto, url }); return; }
    catch (err) { if (err && err.name === 'AbortError') return; }
  }
  window.open(`https://wa.me/?text=${encodeURIComponent(`${texto}\n${url}`)}`, '_blank', 'noopener');
});

// ---------- Consultas ----------
const consultasNuevas = () => ventas.consultas.filter((c) => c.estado !== 'atendida');

function telefonoParaWa(t) {
  // Los clientes escriben el número como les sale: se arma el formato internacional argentino.
  let d = String(t || '').replace(/\D/g, '').replace(/^0+/, '');
  if (!d) return '';
  if (d.length > 10) return d.startsWith('54') && !d.startsWith('549') && d.length === 12 ? '549' + d.slice(2) : d;
  if (!d.startsWith('54')) d = `549${d}`;
  return d;
}

function haceCuanto(iso) {
  const f = new Date(iso);
  if (Number.isNaN(f.getTime())) return '';
  const min = Math.round((Date.now() - f.getTime()) / 60000);
  const hora = f.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });
  if (min < 1) return 'Recién';
  if (min < 60) return `Hace ${min} min`;
  const hoy = new Date(); const ayer = new Date(); ayer.setDate(hoy.getDate() - 1);
  if (f.toDateString() === hoy.toDateString()) return `Hoy ${hora}`;
  if (f.toDateString() === ayer.toDateString()) return `Ayer ${hora}`;
  return f.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' });
}

function pintarBadgeConsultas() {
  const n = consultasNuevas().length;
  const badge = document.getElementById('v-consultas-contador');
  const anterior = badge.textContent;
  badge.hidden = !n;
  badge.textContent = n > 9 ? '9+' : String(n);
  if (n && anterior !== badge.textContent) { badge.classList.remove('v-pop'); void badge.offsetWidth; badge.classList.add('v-pop'); }
  document.getElementById('v-btn-consultas').setAttribute('aria-label', n ? `Consultas de clientes: ${n} nuevas` : 'Consultas de clientes');
}

async function refrescarConsultas() {
  if (ventas.consultasCargando) return ventas.consultasCargando;
  ventas.consultasCargando = (async () => {
    const version=ventas.versionCatalogo;
    try {
      const data = await pedirVentas(`${API_VENTAS_URL}?consultas=1`);
      if(version!==ventas.versionCatalogo)return;
      ventas.consultasError='';
      const lista = Array.isArray(data.consultas) ? data.consultas : [];
      const nuevas = lista.filter((c) => c.estado !== 'atendida' && !ventas.consultasVistas.has(c.id));
      lista.forEach((c) => ventas.consultasVistas.add(c.id));
      ventas.consultas = lista;
      if (ventas.consultasCargadas && nuevas.length) {
        const c = nuevas[0];
        mostrarToast(nuevas.length > 1 ? `${nuevas.length} consultas nuevas del catálogo` : `${c.tipo === 'reserva' ? 'Pedido de reserva' : 'Consulta'} de ${prolijo(c.nombre || '')}`);
        if (navigator.vibrate) navigator.vibrate([12, 60, 12]);
      }
      ventas.consultasCargadas = true;
    } catch (err) {
      if(version!==ventas.versionCatalogo)return;
      ventas.consultasError=err.message;
    } finally {
      if(version!==ventas.versionCatalogo)return;
      ventas.consultasCargando = null;
      pintarBadgeConsultas();
      if (ventas.vista === 'consultas') { pintarConsultas(); pintarSubtitulo(); }
    }
  })();
  return ventas.consultasCargando;
}

const enVentasVisible = () => document.visibilityState === 'visible' && document.getElementById('vista-login').hidden && document.documentElement.classList.contains('area-ventas') && ventas.cargado;
setInterval(() => { if (enVentasVisible()) refrescarConsultas(); }, 60000);
document.addEventListener('visibilitychange', () => { if (enVentasVisible()) refrescarConsultas(); });

document.getElementById('v-btn-consultas').addEventListener('click', () => {
  if (ventas.vista === 'consultas') { irVentas(ventas.vistaLista); return; }
  irVentas('consultas');
  refrescarConsultas();
});

function datosVehiculoConsulta(c) {
  const v = ventas.stock.find((x) => x.codigo === c.codigo);
  return { v, info: v || c.vehiculo || { codigo: c.codigo } };
}

function pintarConsultas() {
  const nuevas = consultasNuevas();
  const lista = ventas.filtroConsultas === 'nuevas' ? nuevas : ventas.consultas;
  const cab = `<div class="v-cons-cab">
    <button type="button" class="v-cons-volver" data-v-cons="volver" aria-label="Volver"><svg aria-hidden="true"><use href="#i-flecha-izq" /></svg></button>
    <div class="v-cons-seg" role="tablist" aria-label="Filtrar consultas">
      <button type="button" role="tab" data-v-cons-filtro="nuevas" aria-selected="${ventas.filtroConsultas === 'nuevas'}">Nuevas${nuevas.length ? ` <span>${nuevas.length}</span>` : ''}</button>
      <button type="button" role="tab" data-v-cons-filtro="todas" aria-selected="${ventas.filtroConsultas === 'todas'}">Todas</button>
    </div></div>`;
  if (!ventas.consultasCargadas) {
    if(ventas.consultasError){vistaConsultasV.innerHTML=`${cab}<div class="v-cons-vacio"><p>${esc(ventas.consultasError)}</p><button type="button" class="v-cat-boton" data-v-cons="reintentar">Volver a intentar</button></div>`;return;}
    vistaConsultasV.innerHTML = `${cab}<div class="v-cons-lista">${'<div class="v-cons v-cons-esqueleto"><i></i><i></i><i></i></div>'.repeat(2)}</div>`;
    return;
  }
  if (!lista.length) {
    vistaConsultasV.innerHTML = `${cab}<div class="v-cons-vacio">
      <span class="v-cat-vacio-icono"><svg aria-hidden="true"><use href="#i-campana" /></svg></span>
      <strong>${ventas.filtroConsultas === 'nuevas' && ventas.consultas.length ? 'Todo al día' : 'Todavía no hay consultas'}</strong>
      <p>Cuando un cliente consulte o pida una reserva desde el catálogo, aparece acá con su nombre y WhatsApp.</p>
      <button type="button" class="v-cat-boton" data-v-cons="catalogo"><svg aria-hidden="true"><use href="#i-link" /></svg>Compartir catálogo</button>
    </div>`;
    return;
  }
  vistaConsultasV.innerHTML = cab + `<div class="v-cons-lista">${lista.map((c, i) => {
    const { v, info } = datosVehiculoConsulta(c);
    const nueva = c.estado !== 'atendida';
    const reserva = c.tipo === 'reserva';
    const nombreCliente = prolijo(c.nombre || '');
    const wa = linkWhatsapp(telefonoParaWa(c.telefono), `Hola ${nombreCliente.split(' ')[0]}! Te escribimos de ${window.MARCA.nombre} por tu ${reserva ? 'pedido de reserva' : 'consulta'} del ${nombreVehiculo(info)}.`);
    const puedeReservar = v && v.estado === 'disponible';
    const detalle = [nombreVehiculo(info), info.precio ? dinero(info.precio, info.moneda) : '', c.codigo].filter(Boolean).join(' · ');
    return `<article class="v-cons${nueva ? ' v-cons-nueva' : ''}" style="--i:${Math.min(i, 6)}" data-consulta="${esc(c.id)}">
      <div class="v-cons-top"><span class="v-cons-tipo${reserva ? ' v-cons-reserva' : ''}">${reserva ? 'Quiere reservar' : 'Consulta'}</span><span class="v-cons-hora">${esc(haceCuanto(c.fecha))}</span></div>
      <strong class="v-cons-nombre">${esc(nombreCliente)}</strong>
      <button type="button" class="v-cons-veh" data-v-cons="ficha"${v ? '' : ' disabled'}>${v ? imagenVehiculo(v, 'v-cons-foto') : ''}<span>${esc(detalle)}${v && v.estado !== 'disponible' ? ` · <em>${v.estado === 'reservado' ? 'reservado' : 'vendido'}</em>` : ''}</span></button>
      ${c.mensaje ? `<p class="v-cons-msg">“${esc(c.mensaje)}”</p>` : ''}
      <div class="v-cons-bts">
        ${wa ? `<a class="v-cons-bt v-cons-wa" href="${esc(wa)}" target="_blank" rel="noopener"><svg aria-hidden="true"><use href="#i-whatsapp" /></svg>WhatsApp</a>` : ''}
        ${puedeReservar ? '<button type="button" class="v-cons-bt v-cons-res" data-v-cons="reservar">Reservar</button>' : ''}
        <button type="button" class="v-cons-bt" data-v-cons="${nueva ? 'atendida' : 'nueva'}">${nueva ? 'Atendida' : 'Marcar nueva'}</button>
      </div>
    </article>`;
  }).join('')}</div>`;
}

async function marcarConsulta(id, estadoNuevo, opciones) {
  opciones = opciones || {};
  const c = ventas.consultas.find((x) => x.id === id);
  if (!c || c.estado === estadoNuevo) return;
  const anterior = c.estado;
  const tarjeta = vistaConsultasV.querySelector(`[data-consulta="${CSS.escape(id)}"]`);
  c.estado = estadoNuevo;
  pintarBadgeConsultas();
  const repintar = () => { if (ventas.vista === 'consultas') { pintarConsultas(); pintarSubtitulo(); } };
  if (tarjeta && ventas.filtroConsultas === 'nuevas' && estadoNuevo === 'atendida' && !sinMovimiento()) {
    tarjeta.classList.add('v-cons-saliendo');
    setTimeout(repintar, 320);
  } else repintar();
  try {
    await accionVentas('consultaEstado', { consultaId: id, estado: estadoNuevo });
    if (!opciones.silencioso && estadoNuevo === 'atendida') mostrarToast('Consulta atendida');
  } catch (err) {
    c.estado = anterior;
    pintarBadgeConsultas();
    repintar();
    mostrarToast(err.message);
  }
}

vistaConsultasV.addEventListener('click', (e) => {
  const filtro = e.target.closest('[data-v-cons-filtro]');
  if (filtro) { ventas.filtroConsultas = filtro.dataset.vConsFiltro; pintarConsultas(); return; }
  const b = e.target.closest('[data-v-cons]');
  if (!b) return;
  const accion = b.dataset.vCons;
  if(accion==='reintentar'){refrescarConsultas();return;}
  if (accion === 'volver') { irVentas(ventas.vistaLista); return; }
  if (accion === 'catalogo') { abrirCatalogo(b); return; }
  const tarjeta = b.closest('[data-consulta]');
  const c = tarjeta && ventas.consultas.find((x) => x.id === tarjeta.dataset.consulta);
  if (!c) return;
  if (accion === 'atendida' || accion === 'nueva') { marcarConsulta(c.id, accion); return; }
  const { v } = datosVehiculoConsulta(c);
  if (!v) return;
  if (accion === 'ficha') { abrirFichaVentas(v.codigo); return; }
  if (accion === 'reservar') {
    if (v.estado !== 'disponible') { mostrarToast('Este vehículo ya no está disponible'); return; }
    ventas.actual = v;
    ventas.consultaReservando = c.id;
    abrirReservar(v, b);
    document.getElementById('v-res-cliente').value = prolijo(c.nombre || '');
    document.getElementById('v-res-telefono').value = c.telefono || '';
  }
});
// Si se cierra la hoja de reservar sin confirmar, la consulta no queda marcada.
document.getElementById('v-hoja-reservar').addEventListener('click', (e) => {
  if (e.target.closest('[data-v-cerrar-hoja]')) ventas.consultaReservando = null;
});

// ---------- Demo ----------
const demoCatalogo = { activo: true, token: 'demo', dias: 30, vence: (() => { const f = new Date(); f.setDate(f.getDate() + 30); return f.toISOString().slice(0, 10); })(), mostrarReservados: true, mostrarPrecios: true };
const demoConsultas = (() => {
  const hace = (min) => new Date(Date.now() - min * 60000).toISOString();
  return [
    { id: 'c-1', tipo: 'reserva', estado: 'nueva', nombre: 'Juan Pérez', telefono: '2254 55-1234', mensaje: '¿Se puede ver el sábado?', codigo: 'V-101', fecha: hace(3) },
    { id: 'c-2', tipo: 'consulta', estado: 'nueva', nombre: 'martín lópez', telefono: '11 4567-8901', mensaje: '¿Acepta permuta por una moto?', codigo: 'V-103', fecha: hace(60 * 20) },
    { id: 'c-3', tipo: 'consulta', estado: 'atendida', nombre: 'Laura Gómez', telefono: '2267 41-2233', mensaje: '', codigo: 'V-105', fecha: hace(60 * 50) }
  ];
})();

function demoAccionCatalogo(cuerpo) {
  switch (cuerpo.action) {
    case 'catalogoGuardar': {
      const o = cuerpo.opciones || {};
      Object.assign(demoCatalogo, { mostrarReservados: o.mostrarReservados, mostrarPrecios: o.mostrarPrecios, dias: o.dias });
      const f = new Date(); f.setDate(f.getDate() + (o.dias || 0));
      demoCatalogo.vence = o.dias ? f.toISOString().slice(0, 10) : null;
      return { ok: true, catalogo: { ...demoCatalogo } };
    }
    case 'catalogoRenovar': {
      Object.assign(demoCatalogo, { activo: true, token: 'demo' });
      return demoAccionCatalogo({ action: 'catalogoGuardar', opciones: cuerpo.opciones || {} });
    }
    case 'catalogoDesactivar':
      Object.assign(demoCatalogo, { activo: false, token: null, vence: null });
      return { ok: true, catalogo: { ...demoCatalogo } };
    case 'consultaEstado': {
      const c = demoConsultas.find((x) => x.id === cuerpo.consultaId);
      if (c) c.estado = cuerpo.estado;
      return { ok: true };
    }
    default:
      return null;
  }
}
