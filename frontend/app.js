// Búsquedas (código/dueño/recientes): van a la API rápida de Vercel
// Las escrituras migradas también van a Vercel y Supabase.
const API_BUSCAR_URL = '/api/buscar';
const API_SESION_URL = '/api/sesion';
const API_AUTH_URL = '/api/auth';
const API_RESUMEN_URL = '/api/resumen';
const API_ESCRIBIR_URL = '/api/escribir';
const API_COMPROBANTE_URL = '/api/comprobante';
const API_FOTO_URL = '/api/foto';
const API_TEMPORALES_URL = '/api/temporales';
let restauracionEnCurso = null;
function mostrarEstadoAcceso(texto) {
  const estado = document.getElementById('estado-acceso');
  document.getElementById('estado-acceso-texto').textContent = texto;
  estado.hidden = false;
  document.querySelector('.contenedor').inert = true;
}
function ocultarEstadoAcceso() {
  document.getElementById('estado-acceso').hidden = true;
  document.querySelector('.contenedor').inert = false;
}

function restaurarSesionDispositivo() {
  if (!restauracionEnCurso) {
    restauracionEnCurso = (async () => {
      try {
        const respuesta = await window.fetch(API_SESION_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'restaurar' })
        });
        if (!respuesta.ok) return false;
        const empleado = await respuesta.json();
        if (!empleado.token) return false;
        sessionStorage.setItem('empleado', JSON.stringify(empleado));
        return true;
      } catch (err) { return false; }
    })().finally(() => { restauracionEnCurso = null; });
  }
  return restauracionEnCurso;
}

// Adjunta la sesión a todas las consultas y escrituras de la app.
async function apiFetch(url, opciones, reintento) {
  // Compartir únicamente lecturas idénticas que todavía están en curso.
  // Los guardados, archivos y búsquedas cancelables mantienen su pedido propio.
  const compartible = !reintento && (!opciones || Object.keys(opciones).length === 0) &&
    /^\/api\/(buscar|temporales|resumen)(\?|$)/.test(String(url));
  if (!compartible) return apiFetchSinCompartir(url, opciones, reintento);
  const pendientes = apiFetch.pendientes || (apiFetch.pendientes = new Map());
  const clave = JSON.stringify([(empleadoActual() || {}).token || '', String(url)]);
  let pedido = pendientes.get(clave);
  if (!pedido) {
    pedido = apiFetchSinCompartir(url, opciones, reintento)
      .finally(() => { if (pendientes.get(clave) === pedido) pendientes.delete(clave); });
    pendientes.set(clave, pedido);
  }
  const respuesta = await pedido;
  // Cada consumidor necesita su propio cuerpo para poder llamar a json().
  return respuesta.clone ? respuesta.clone() : respuesta;
}

async function apiFetchSinCompartir(url, opciones, reintento) {
  const urlOriginal = url;
  const empleado = empleadoActual();
  const token = empleado && empleado.token;
  const ajustes = { ...(opciones || {}) };
  if (String(url).startsWith(API_BUSCAR_URL) || String(url).startsWith(API_AUTH_URL) ||
             String(url).startsWith(API_RESUMEN_URL) || String(url).startsWith(API_ESCRIBIR_URL) ||
             String(url).startsWith(API_COMPROBANTE_URL) || String(url).startsWith(API_FOTO_URL) ||
             String(url).startsWith(API_TEMPORALES_URL) ||
             String(url).startsWith('/api/ventas')) {
    ajustes.headers = { ...(ajustes.headers || {}), Authorization: `Bearer ${token || ''}` };
  }
  const respuesta = await window.fetch(url, ajustes);
  if (respuesta.status === 401) {
    if (!reintento && await restaurarSesionDispositivo()) {
      return apiFetch(urlOriginal, opciones, true);
    }
    sessionStorage.removeItem('empleado');
    history.replaceState({ vista: 'buscar' }, '');
    mostrarVista('login');
    throw new Error('Sesión vencida. Volvé a ingresar.');
  }
  return respuesta;
}

const toast = document.getElementById('toast');
let toastTimeout = null;

// Oculta la vista de Cobros (la llaman todas las pantallas que se
// muestran en la tarjeta principal, para que nunca queden dos a la vez).
function ocultarCobros() {
  ['cobros-vista', 'stats-vista'].forEach((id) => {
    const vista = document.getElementById(id);
    if (vista) vista.hidden = true;
  });
}

function mostrarToast(mensaje) {
  toast.innerHTML = `<svg aria-hidden="true" focusable="false"><use href="#i-check" /></svg>${esc(mensaje)}`;
  toast.hidden = false;
  requestAnimationFrame(() => toast.classList.add('visible'));
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => {
    toast.classList.remove('visible');
    setTimeout(() => {
      toast.hidden = true;
    }, 200);
  }, 2500);
}

const vistaLogin = document.getElementById('vista-login');
const vistaFicha = document.getElementById('vista-ficha');
const formLogin = document.getElementById('form-login');
const errorLogin = document.getElementById('error-login');
const inputUsuario = document.getElementById('input-usuario');
const recordarUsuario = document.getElementById('recordar-usuario');
const mantenerSesion = document.getElementById('mantener-sesion');
const formCambioClave = document.getElementById('form-cambio-clave');
const errorCambioClave = document.getElementById('error-cambio-clave');
const CLAVE_USUARIO_RECORDADO = 'usuario-recordado';

function restaurarUsuarioRecordado() {
  try {
    const usuario = localStorage.getItem(CLAVE_USUARIO_RECORDADO);
    recordarUsuario.checked = Boolean(usuario);
    if (usuario) inputUsuario.value = usuario;
  } catch (err) {}
  // Cambiar .value desde código no emite input ni change.
  if (typeof actualizarSelectorLogin === 'function') actualizarSelectorLogin();
}

recordarUsuario.addEventListener('change', () => {
  if (!recordarUsuario.checked) {
    try { localStorage.removeItem(CLAVE_USUARIO_RECORDADO); } catch (err) {}
  }
});
restaurarUsuarioRecordado();
const nombreEmpleado = document.getElementById('nombre-empleado');
const avatarEmpleado = document.getElementById('avatar-empleado');
const btnLogout = document.getElementById('btn-logout');

const recientesSeccion = document.getElementById('recientes-seccion');
const recientesLista = document.getElementById('recientes-lista');

const btnMostrarClave = document.getElementById('btn-mostrar-clave');
const inputClave = document.getElementById('input-clave');
btnMostrarClave.addEventListener('click', () => {
  const mostrando = inputClave.type === 'text';
  inputClave.type = mostrando ? 'password' : 'text';
  btnMostrarClave.querySelector('use').setAttribute('href', mostrando ? '#i-ojo' : '#i-ojo-tachado');
  btnMostrarClave.setAttribute('aria-label', mostrando ? 'Mostrar contraseña' : 'Ocultar contraseña');
});

const formBuscar = document.getElementById('form-buscar');
const btnBuscar = formBuscar.querySelector('.btn-buscar');
const inputBusqueda = document.getElementById('input-busqueda');
const errorFicha = document.getElementById('error-ficha');
const ficha = document.getElementById('ficha');
const detalleVehiculo = document.getElementById('detalle-vehiculo');
const resultadosLista = document.getElementById('resultados-lista');
const btnVolverBuscar = document.getElementById('btn-volver-buscar');


const btnNuevo = document.getElementById('btn-nuevo');
const formNuevo = document.getElementById('form-nuevo');
const btnCancelarNuevo = document.getElementById('btn-cancelar-nuevo');
const errorNuevo = document.getElementById('error-nuevo');
const nDueno = document.getElementById('n-dueno');
const nTelefono = document.getElementById('n-telefono');
const nMarca = document.getElementById('n-marca');
const nModelo = document.getElementById('n-modelo');
const nColor = document.getElementById('n-color');
const nTipo = document.getElementById('n-tipo');
const nChasis = document.getElementById('n-chasis');
const nModo = document.getElementById('n-modo');
const nFechaInicio = document.getElementById('n-fecha-inicio');
const nFechaFin = document.getElementById('n-fecha-fin');
const nValor = document.getElementById('n-valor');
const nUbicacion = document.getElementById('n-ubicacion');
const nObservaciones = document.getElementById('n-observaciones');
const btnFotoNuevoCamara = document.getElementById('btn-foto-nuevo-camara');
const btnFotoNuevoGaleria = document.getElementById('btn-foto-nuevo-galeria');
const inputFotoNuevo = document.getElementById('input-foto-nuevo');
const fotoNuevoCargada = document.getElementById('foto-nuevo-cargada');

const fFoto = document.getElementById('f-foto');
const parFoto = document.getElementById('par-foto');
const btnFotoCamara = document.getElementById('btn-foto-camara');
const btnFotoGaleria = document.getElementById('btn-foto-galeria');
const inputFoto = document.getElementById('input-foto');
const errorFoto = document.getElementById('error-foto');

const btnInforme = document.getElementById('btn-informe');
const formInforme = document.getElementById('form-informe');
const btnCancelarInforme = document.getElementById('btn-cancelar-informe');
const errorInforme = document.getElementById('error-informe');
const eUbicacion = document.getElementById('e-ubicacion');
const switchRetiro = document.getElementById('switch-retiro');
const opcionGuarderia = document.getElementById('opcion-guarderia');
const opcionRetirado = document.getElementById('opcion-retirado');
const grupoRetiro = document.getElementById('grupo-retiro');
const eRetiradoPor = document.getElementById('e-retirado-por');
const eFechaEgreso = document.getElementById('e-fecha-egreso');
const informeAutorizadosLista = document.getElementById('informe-autorizados-lista');
const authNombre = document.getElementById('auth-nombre');
const authDni = document.getElementById('auth-dni');
const btnAgregarAutorizado = document.getElementById('btn-agregar-autorizado');
const errorAutorizado = document.getElementById('error-autorizado');
const fAutorizadosLista = document.getElementById('f-autorizados-lista');

const informeServiciosLista = document.getElementById('informe-servicios-lista');
const servicioDescripcion = document.getElementById('servicio-descripcion');
const btnAgregarServicio = document.getElementById('btn-agregar-servicio');
const errorServicio = document.getElementById('error-servicio');
const fServiciosLista = document.getElementById('f-servicios-lista');

const btnWaRetiro = document.getElementById('btn-wa-retiro');
const btnWaSaldo = document.getElementById('btn-wa-saldo');

const informeSaldo = document.getElementById('informe-saldo');
const pagoMonto = document.getElementById('pago-monto');
const btnFotoComprobante = document.getElementById('btn-foto-comprobante');
const inputComprobante = document.getElementById('input-comprobante');
const comprobanteCargado = document.getElementById('comprobante-cargado');
const btnAgregarPago = document.getElementById('btn-agregar-pago');
const errorPago = document.getElementById('error-pago');
const informePagosLista = document.getElementById('informe-pagos-lista');
const fPagosLista = document.getElementById('f-pagos-lista');

const btnEditarAdmin = document.getElementById('btn-editar-admin');
const formEditarAdmin = document.getElementById('form-editar-admin');
const btnCancelarAdmin = document.getElementById('btn-cancelar-admin');
const errorAdmin = document.getElementById('error-admin');
const aDueno = document.getElementById('a-dueno');
const aTelefono = document.getElementById('a-telefono');
const aMarca = document.getElementById('a-marca');
const aModelo = document.getElementById('a-modelo');
const aColor = document.getElementById('a-color');
const aTipo = document.getElementById('a-tipo');
const aChasis = document.getElementById('a-chasis');
const aObservaciones = document.getElementById('a-observaciones');
const aModo = document.getElementById('a-modo');
const aFechaInicio = document.getElementById('a-fecha-inicio');
const aFechaFin = document.getElementById('a-fecha-fin');
const aValor = document.getElementById('a-valor');
const btnAdminFotoCamara = document.getElementById('btn-admin-foto-camara');
const btnAdminFotoGaleria = document.getElementById('btn-admin-foto-galeria');

// --- Vehículos temporales (fichas provisorias con código temp…) ---
const btnNuevoTemporal = document.getElementById('btn-nuevo-temporal');
const formNuevoTemporal = document.getElementById('form-nuevo-temporal');
const btnCancelarNuevoTemporal = document.getElementById('btn-cancelar-nuevo-temporal');
const errorNuevoTemporal = document.getElementById('error-nuevo-temporal');
const tDueno = document.getElementById('t-dueno');
const tMarca = document.getElementById('t-marca');
const tModelo = document.getElementById('t-modelo');
const tTipo = document.getElementById('t-tipo');
const tFechaInicio = document.getElementById('t-fecha-inicio');

const btnVerTemporales = document.getElementById('btn-ver-temporales');
const temporalesLista = document.getElementById('temporales-lista');

const detalleTemporal = document.getElementById('detalle-temporal');
const fichaTemporal = document.getElementById('ficha-temporal');
const btnVolverTemporales = document.getElementById('btn-volver-temporales');
const ftFoto = document.getElementById('ft-foto');
const ftCodigo = document.getElementById('ft-codigo');
const ftDueno = document.getElementById('ft-dueno');
const ftMarca = document.getElementById('ft-marca');
const ftModelo = document.getElementById('ft-modelo');
const ftTipo = document.getElementById('ft-tipo');
const ftEstado = document.getElementById('ft-estado');
const ftFechaInicio = document.getElementById('ft-fecha-inicio');
const btnEditarTemporal = document.getElementById('btn-editar-temporal');
const btnConvertirTemporal = document.getElementById('btn-convertir-temporal');
const btnCerrarTemporal = document.getElementById('btn-cerrar-temporal');

const formEditarTemporal = document.getElementById('form-editar-temporal');
const etDueno = document.getElementById('et-dueno');
const etMarca = document.getElementById('et-marca');
const etModelo = document.getElementById('et-modelo');
const etTipo = document.getElementById('et-tipo');
const etFechaInicio = document.getElementById('et-fecha-inicio');
const etOpcionGuarderia = document.getElementById('et-opcion-guarderia');
const etOpcionRetirado = document.getElementById('et-opcion-retirado');
const btnCancelarEditarTemporal = document.getElementById('btn-cancelar-editar-temporal');
const errorEditarTemporal = document.getElementById('error-editar-temporal');

const formCerrarTemporal = document.getElementById('form-cerrar-temporal');
const ctFechaSalida = document.getElementById('ct-fecha-salida');
const ctMonto = document.getElementById('ct-monto');
const btnCancelarCerrarTemporal = document.getElementById('btn-cancelar-cerrar-temporal');
const errorCerrarTemporal = document.getElementById('error-cerrar-temporal');

let vehiculoTemporalActual = null;
let codigoTemporalAConvertir = null;

[nValor, aValor, pagoMonto, ctMonto].forEach(formatearInputMoneda);

let vehiculoActual = null;
let comprobantePendiente = null;
let comprobantePendienteTipo = null;
let fotoAltaPendiente = null;
let fotoTemporalPendiente = null;
let fotoTemporalOriginal = null;
let fotoTemporalVersion = 0;
let fotoAltaOriginal = null; // foto sin recortar, para poder re-encuadrar después

function textoBoton(boton, texto) {
  const span = boton.querySelector('.btn-texto');
  if (span) {
    span.textContent = texto;
  } else {
    boton.textContent = texto;
  }
}

// Deshabilita (o restaura) un par de botones "Sacar foto"/"Galería" que
// disparan el mismo input, mostrando un texto en común mientras procesan.
function marcarBotonesProcesando(botones, procesando, textoDurante) {
  botones.forEach((b) => {
    if (procesando) {
      b.dataset.textoOriginal = b.querySelector('.btn-texto').textContent;
      textoBoton(b, textoDurante);
    } else {
      textoBoton(b, b.dataset.textoOriginal || b.querySelector('.btn-texto').textContent);
    }
    b.disabled = procesando;
  });
}

// Elige cámara o galería para el mismo input de archivo: con cámara fuerza
// que se abra directo a sacar una foto; sin cámara deja elegir de la
// galería (o cualquier archivo, si el input acepta más que imágenes).
function dispararSelectorArchivo(input, conCamara) {
  if (conCamara) {
    input.setAttribute('capture', 'environment');
  } else {
    input.removeAttribute('capture');
  }
  input.click();
}

// Botones principales (guardar, crear, confirmar): mientras cargan quedan
// en su lugar con los tres puntos "de gelatina" saltando adentro, y si
// terminó bien se ponen verdes con un tilde un momento.
const SELECTOR_BOTON_GELATINA = '.barra-acciones button[type="submit"], .btn-confirmar, .personal-form button[type="submit"], #form-cambio-clave button[type="submit"]';

function iniciarCarga(boton, textoCarga) {
  const span = boton.querySelector('.btn-texto');
  boton.dataset.textoOriginal = span ? span.textContent : boton.textContent;
  boton.disabled = true;

  if (boton.matches(SELECTOR_BOTON_GELATINA) && !boton.classList.contains('btn-login')) {
    if (!boton.querySelector(':scope > .btn-gelatina-puntos')) {
      boton.insertAdjacentHTML('beforeend', '<span class="btn-gelatina-puntos" aria-hidden="true"><i></i><i></i><i></i></span>');
    }
    boton.setAttribute('aria-label', textoCarga);
    boton.classList.remove('btn-exito');
    boton.classList.add('btn-gelatina');
    return;
  }

  textoBoton(boton, textoCarga);
  const use = boton.querySelector('svg use');
  if (use) {
    boton.dataset.iconoOriginal = use.getAttribute('href');
    use.setAttribute('href', '#i-puntos');
    use.closest('svg').classList.add('cargando-puntos');
  }
}

function terminarCarga(boton) {
  boton.disabled = false;
  if (boton.classList.contains('btn-gelatina')) {
    boton.classList.remove('btn-gelatina');
    boton.removeAttribute('aria-label');
    // Si no quedó ningún error a la vista, terminó bien: tilde verde.
    const contenedor = boton.closest('form, .confirmar-panel, .hoja') || document;
    const hayError = [...contenedor.querySelectorAll('.error')].some((e) => e.textContent.trim() && e.offsetParent !== null);
    if (!hayError && boton.offsetParent !== null) {
      boton.classList.add('btn-exito');
      setTimeout(() => boton.classList.remove('btn-exito'), 900);
    }
    if (boton.dataset.textoOriginal) textoBoton(boton, boton.dataset.textoOriginal);
    return;
  }
  if (boton.dataset.textoOriginal) {
    textoBoton(boton, boton.dataset.textoOriginal);
  }

  const use = boton.querySelector('svg use');
  if (use && boton.dataset.iconoOriginal) {
    use.setAttribute('href', boton.dataset.iconoOriginal);
    use.closest('svg').classList.remove('girando', 'cargando-puntos');
  }
}

function iniciarCargaTarjeta(item) {
  item.disabled = true;
  item.classList.add('tarjeta-cargando');
  const svg = item.querySelector('.icono-flecha-reciente');
  const use = svg ? svg.querySelector('use') : null;
  if (use) {
    svg.dataset.iconoOriginal = use.getAttribute('href');
    use.setAttribute('href', '#i-puntos');
    svg.classList.add('cargando-puntos');
  }
}

function terminarCargaTarjeta(item) {
  item.disabled = false;
  item.classList.remove('tarjeta-cargando');
  const svg = item.querySelector('.icono-flecha-reciente');
  const use = svg ? svg.querySelector('use') : null;
  if (use && svg.dataset.iconoOriginal) {
    use.setAttribute('href', svg.dataset.iconoOriginal);
    svg.classList.remove('girando', 'cargando-puntos');
  }
}

function formatearMoneda(valor) {
  const numero = Number(valor) || 0;
  const formato = formatearMoneda.formato ||
    (formatearMoneda.formato = new Intl.NumberFormat('es-AR'));
  return '$' + formato.format(numero);
}

// Inputs de monto ($ + punto de miles mientras se escribe, ej "$100.000"
// en vez de "100000"): se guarda solo el número puro por dentro, el
// formato es solo visual.
function formatearInputMoneda(input) {
  input.addEventListener('input', () => {
    const digitos = input.value.replace(/\D/g, '');
    input.value = digitos ? formatearMoneda(digitos) : '';
  });
}

function valorMonedaComoNumero(input) {
  return Number(String(input.value).replace(/\D/g, '')) || 0;
}

function mostrarVista(vista) {
  vistaLogin.hidden = vista !== 'login';
  vistaFicha.hidden = vista !== 'ficha';
  document.body.classList.toggle('login-activo', vista === 'login');
  if (vista === 'login' && typeof actualizarSelectorLogin === 'function') actualizarSelectorLogin();
}

function cambiarVistaAnimada(fn) {
  if (!document.startViewTransition) {
    fn();
    return;
  }

  let aplicado = false;
  const aplicarUnaVez = () => {
    if (aplicado) return;
    aplicado = true;
    fn();
  };

  try {
    const transicion = document.startViewTransition(aplicarUnaVez);
    // Red de seguridad: si el navegador no llega a disparar el callback
    // (pestaña en segundo plano, algún caso raro), igual aplicamos el
    // cambio para que la app nunca quede trabada esperando la animación.
    setTimeout(aplicarUnaVez, 300);
    transicion.finished.catch(() => {});
  } catch (err) {
    aplicarUnaVez();
  }
}

const DURACION_DESPLIEGUE = 300;

// Despliega un panel (p. ej. el formulario de alta) con una animación de
// alto suave, en vez de aparecer de golpe. Técnica de max-height: funciona
// en cualquier navegador, sin depender de features nuevas. Si se pasa el
// botón que lo disparó, le agrega "activo" (para el ícono +/× y el
// resaltado) mientras el panel está abierto.
function desplegar(el, disparador) {
  el.hidden = false;
  el.style.overflow = 'hidden';
  el.style.maxHeight = '0px';
  el.offsetHeight; // fuerza reflow para que la transición arranque desde 0
  el.style.transition = `max-height ${DURACION_DESPLIEGUE}ms ease`;
  el.style.maxHeight = el.scrollHeight + 'px';
  if (disparador) disparador.classList.add('activo');

  setTimeout(() => {
    // Sin "none" el panel quedaría con una altura fija: si su contenido
    // cambia después (por ejemplo, errores de validación) se recortaría.
    el.style.maxHeight = 'none';
    // Y sin "overflow: hidden": si queda, la barra Editar / Informe (que
    // va pegada abajo) se calcula contra este panel y termina tapando el
    // último dato de la ficha.
    el.style.overflow = '';
  }, DURACION_DESPLIEGUE + 20);
}

// Inversa de desplegar(): pliega el panel y recién al terminar lo oculta.
function colapsar(el, disparador) {
  el.style.overflow = 'hidden';
  el.style.maxHeight = el.scrollHeight + 'px';
  el.offsetHeight;
  el.style.transition = `max-height ${DURACION_DESPLIEGUE}ms ease`;
  if (disparador) disparador.classList.remove('activo');

  requestAnimationFrame(() => {
    el.style.maxHeight = '0px';
  });

  setTimeout(() => {
    el.hidden = true;
    el.style.maxHeight = '';
    el.style.overflow = '';
    el.style.transition = '';
  }, DURACION_DESPLIEGUE + 20);
}

// Oculta sin animar (para los resets al cambiar de pantalla/modo, donde el
// usuario no está mirando el panel cerrarse) y limpia cualquier estilo
// inline que haya quedado de una animación anterior interrumpida.
function ocultarInstante(el, disparador) {
  el.hidden = true;
  el.style.maxHeight = '';
  el.style.overflow = '';
  el.style.transition = '';
  if (disparador) disparador.classList.remove('activo');
}

// Anima la tarjeta clickeada "desplegándose" hacia la ficha completa,
// y lleva la pantalla hasta ahí. Mismo mecanismo y misma red de
// seguridad que cambiarVistaAnimada, con el nombre de transición
// compartido entre la tarjeta y la ficha para que el navegador anime
// el cambio de tamaño/posición en vez de un corte seco.
// Evita que dos toques seguidos (o un doble-tap accidental en el celu)
// disparen dos View Transitions superpuestas -- document.startViewTransition
// tira error si ya hay una en curso, y eso podía dejar la ficha a mitad
// de camino (el código quedaba en el buscador pero no pasaba nada más).
let transicionFichaEnCurso = false;

function abrirFichaDesdeTarjeta(item, vehiculo) {
  if (transicionFichaEnCurso) return;

  const aplicar = () => {
    try {
      // La tarjeta suelta el nombre de la transición antes de que la
      // ficha lo tome: si los dos quedan visibles con el mismo nombre el
      // navegador cancela la animación.
      item.style.viewTransitionName = '';
      mostrarFicha(vehiculo);
      ficha.scrollIntoView({ behavior: 'smooth', block: 'start', inline: 'nearest' });
      detalleVehiculo.scrollLeft = 0;
    } catch (err) {
      // Si algo inesperado rompe acá, que se vea un mensaje en vez de
      // quedar en silencio -- esta parte corre dentro del callback de
      // la View Transition, fuera de cualquier try/catch de quien
      // llamó a abrirFichaDesdeTarjeta.
      errorFicha.textContent = 'No se pudo mostrar la ficha. Probá de nuevo.';
    }
  };

  if (!document.startViewTransition) {
    aplicar();
    return;
  }

  transicionFichaEnCurso = true;
  item.style.viewTransitionName = 'tarjeta-vehiculo-activa';
  ficha.style.viewTransitionName = 'tarjeta-vehiculo-activa';
  const limpiarNombres = () => {
    item.style.viewTransitionName = '';
    ficha.style.viewTransitionName = '';
  };

  let aplicado = false;
  const aplicarUnaVez = () => {
    if (aplicado) return;
    aplicado = true;
    aplicar();
    // Se libera acá (no cuando termina de animar): si la transición
    // nunca llega a resolver del todo, no queremos dejar bloqueados
    // los próximos toques para siempre.
    transicionFichaEnCurso = false;
  };

  try {
    const transicion = document.startViewTransition(aplicarUnaVez);
    setTimeout(aplicarUnaVez, 300);
    transicion.finished.catch(() => {}).finally(limpiarNombres);
  } catch (err) {
    aplicarUnaVez();
    limpiarNombres();
  }
}

// --- Ficha desplegable dentro de los resultados de búsqueda ---
// A diferencia de "recientes" (que navega a la ficha de pantalla
// completa con abrirFichaDesdeTarjeta), acá la misma ficha se mueve
// dentro de la lista de resultados y se despliega debajo de la
// tarjetita tocada, sin ocultar las demás. #detalle-vehiculo agrupa
// #ficha + #form-informe + #form-editar-admin (viven como hermanos en
// el HTML) para que los tres se muevan juntos.

let itemResultadoAbierto = null;

function cerrarDetalleInline() {
  if (!itemResultadoAbierto) return;
  colapsar(detalleVehiculo);
  itemResultadoAbierto.classList.remove('activo');
  itemResultadoAbierto = null;
}

// Devuelve #detalle-vehiculo a su lugar original en el HTML (al final
// de #vista-ficha) y lo oculta sin animar. Hace falta llamarla antes de
// reconstruir #resultados-lista (si no, se borraría el contenedor) y
// antes de mostrar la ficha de pantalla completa de toda la vida (para
// que los dos modos no se pisen).
function restaurarDetalleASuLugar() {
  if (itemResultadoAbierto) {
    itemResultadoAbierto.classList.remove('activo');
    itemResultadoAbierto = null;
  }
  ocultarInstante(detalleVehiculo);
  vistaFicha.appendChild(detalleVehiculo);
}

function abrirDetalleInline(item, vehiculo) {
  if (navigator.vibrate) navigator.vibrate(15);

  if (itemResultadoAbierto === item) {
    cerrarDetalleInline();
    return;
  }

  if (itemResultadoAbierto) {
    itemResultadoAbierto.classList.remove('activo');
    ocultarInstante(detalleVehiculo);
  }

  vehiculoActual = vehiculo;
  pintarFicha(vehiculo);
  ficha.hidden = false;
  formInforme.hidden = true;
  formEditarAdmin.hidden = true;

  item.insertAdjacentElement('afterend', detalleVehiculo);
  item.classList.add('activo');
  itemResultadoAbierto = item;
  desplegar(detalleVehiculo);
}

function empleadoActual() {
  const guardado = sessionStorage.getItem('empleado');
  if (!guardado) return null;
  try {
    const empleado = JSON.parse(guardado);
    if (empleado && empleado.token) return empleado;
  } catch (err) {}
  sessionStorage.removeItem('empleado');
  return null;
}

function esAdmin(empleado) {
  return String((empleado || {}).rol || '').toLowerCase() === 'admin';
}

function puedeGestionarGuarderia(empleado) {
  return ['admin', 'guarderia'].includes(String((empleado || {}).rol || '').toLowerCase());
}

function nombreRol(rol) {
  const normalizado = String(rol || '').trim().toLowerCase();
  if (normalizado === 'admin') return 'Administrador';
  if (normalizado === 'guarderia') return 'Empleado de guardería';
  if (normalizado === 'ventas') return 'Ventas';
  return 'Empleado';
}

function iniciarApp(opciones) {
  opciones = opciones || {};

  const aplicar = () => {
    const empleado = empleadoActual();
    if (empleado && empleado.debeCambiar) {
      mostrarVista('login');
      formLogin.hidden = true;
      formCambioClave.hidden = false;
      return;
    }
    if (empleado) {
      formLogin.hidden = false;
      formCambioClave.hidden = true;
      nombreEmpleado.textContent = empleado.nombre;
      document.getElementById('nav-usuario-nombre').textContent = empleado.nombre || '';
      document.getElementById('nav-usuario-rol').textContent = nombreRol(empleado.rol);
      document.getElementById('nav-usuario-avatar').textContent = (empleado.nombre || '?').trim().charAt(0).toUpperCase();
      avatarEmpleado.textContent = (empleado.nombre || '?').trim().charAt(0).toUpperCase();
      btnNuevo.hidden = !puedeGestionarGuarderia(empleado);
      btnNuevoTemporal.hidden = !puedeGestionarGuarderia(empleado);
      document.getElementById('btn-personal').hidden = !esAdmin(empleado);
      mostrarVista('ficha');
      // Apartado Ventas (ventas/ventas.js): decide si se entra a Guardería
      // o a Ventas. Un usuario solo de ventas no carga nada de guardería.
      if (typeof ventasAlIniciar === 'function' && ventasAlIniciar(empleado) === 'solo-ventas') return;
      cargarInicio().finally(() => {
        setTimeout(() => {
          if ((empleadoActual() || {}).token === empleado.token) precargarResumen();
        }, 1000);
      });
    } else {
      formLogin.hidden = false;
      formCambioClave.hidden = true;
      mostrarVista('login');
    }
  };

  if (opciones.animar) {
    cambiarVistaAnimada(aplicar);
  } else {
    aplicar();
  }
}

formLogin.addEventListener('submit', async (e) => {
  e.preventDefault();
  errorLogin.textContent = '';

  const usuario = inputUsuario.value.trim();
  const clave = document.getElementById('input-clave').value;
  const btnIngresar = formLogin.querySelector('button[type="submit"]');
  iniciarCarga(btnIngresar, 'Ingresando...');
  // El botón se achica hasta volverse el círculo de flechas que giran.
  btnIngresar.classList.add('btn-login-cargando');

  try {
    const resp = await window.fetch(API_AUTH_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'login', usuario, clave, mantenerSesion: mantenerSesion.checked })
    });
    const data = await resp.json();

    if (data.error || !data.token) {
      errorLogin.textContent = data.error || 'El inicio de sesión todavía no está actualizado en el servidor.';
      return;
    }

    try {
      if (recordarUsuario.checked) localStorage.setItem(CLAVE_USUARIO_RECORDADO, usuario);
      else localStorage.removeItem(CLAVE_USUARIO_RECORDADO);
    } catch (err) {}
    let falloRecordatorio = false;
    // Compatibilidad si el navegador recibe app.js antes que la nueva función.
    if (!data.dispositivoProcesado) {
      const mantener = mantenerSesion.checked;
      const respuestaDispositivo = await window.fetch(API_SESION_URL, {
        method: mantener ? 'POST' : 'DELETE',
        ...(mantener ? {
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'recordar', token: data.token })
        } : {})
      });
      if (!respuestaDispositivo.ok) {
        if (!mantener) {
          errorLogin.textContent = 'No se pudo quitar la sesión recordada. Intentá de nuevo.';
          return;
        }
        falloRecordatorio = true;
      }
    }
    sessionStorage.setItem('empleado', JSON.stringify(data));
    formLogin.reset();
    restaurarUsuarioRecordado();
    iniciarApp({ animar: true });
    if (data.avisoDispositivo) mostrarToast(data.avisoDispositivo);
    else if (falloRecordatorio) mostrarToast('Ingresaste, pero este dispositivo no quedó recordado.');
  } catch (err) {
    errorLogin.textContent = 'No se pudo conectar. Revisá tu conexión e intentá de nuevo.';
  } finally {
    terminarCarga(btnIngresar);
    btnIngresar.classList.remove('btn-login-cargando');
  }
});

formCambioClave.addEventListener('submit', async (e) => {
  e.preventDefault();
  errorCambioClave.textContent = '';
  const actual = document.getElementById('clave-actual').value;
  const nueva = document.getElementById('clave-nueva').value;
  const confirmar = document.getElementById('clave-confirmar').value;
  if (nueva !== confirmar) {
    errorCambioClave.textContent = 'Las contraseñas nuevas no coinciden.';
    return;
  }
  const boton = formCambioClave.querySelector('button[type="submit"]');
  iniciarCarga(boton, 'Guardando...');
  try {
    const token = (empleadoActual() || {}).token || '';
    const respuesta = await window.fetch(API_AUTH_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ action: 'cambiarClave', actual, nueva })
    });
    const data = await respuesta.json();
    if (respuesta.ok && data.claveActualizada && data.requiereLogin) {
      sessionStorage.removeItem('empleado');
      formCambioClave.reset();
      iniciarApp();
      errorLogin.textContent = 'La contraseña se guardó. Ingresá con la nueva contraseña.';
      return;
    }
    if (!respuesta.ok || !data.token) {
      errorCambioClave.textContent = data.error || 'No se pudo cambiar la contraseña.';
      return;
    }
    sessionStorage.setItem('empleado', JSON.stringify(data));
    await window.fetch(API_SESION_URL, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'actualizar', token: data.token })
    }).catch(() => {});
    formCambioClave.reset();
    iniciarApp({ animar: true });
    mostrarToast('Contraseña actualizada');
  } catch (err) {
    errorCambioClave.textContent = 'No se pudo conectar. Intentá de nuevo.';
  } finally { terminarCarga(boton); }
});

// Cuando se muestra "Cambiar contraseña", la tarjeta deja de decir
// "Bienvenido / Iniciá sesión" y dice para qué está.
(() => {
  const tarjeta = formCambioClave.closest('.login-card');
  if (!tarjeta) return;
  const titulo = tarjeta.querySelector('.login-titulo');
  const sub = tarjeta.querySelector('.subtitulo');
  const originales = [titulo && titulo.textContent, sub && sub.textContent];
  const actualizar = () => {
    const cambiando = !formCambioClave.hidden;
    tarjeta.classList.toggle('cambiando-clave', cambiando);
    if (titulo) titulo.textContent = cambiando ? 'Cambiar contraseña' : originales[0];
    if (sub) sub.textContent = cambiando ? 'Para entrar a la app con tu usuario' : originales[1];
  };
  new MutationObserver(actualizar).observe(formCambioClave, { attributes: true, attributeFilter: ['hidden'] });
  actualizar();
})();

document.querySelectorAll('.btn-ojo-clave').forEach((boton) => {
  boton.addEventListener('click', () => {
    const input = boton.closest('.input-agrupado').querySelector('input');
    const mostrar = input.type === 'password';
    input.type = mostrar ? 'text' : 'password';
    boton.setAttribute('aria-label', mostrar ? 'Ocultar contraseña' : 'Mostrar contraseña');
    boton.querySelector('use').setAttribute('href', mostrar ? '#i-ojo-tachado' : '#i-ojo');
  });
});

document.getElementById('btn-cancelar-cambio').addEventListener('click', () => {
  if ((empleadoActual() || {}).debeCambiar) btnLogout.click();
  else {
    formCambioClave.reset();
    errorCambioClave.textContent = '';
    iniciarApp({ animar: true });
  }
});

btnLogout.addEventListener('click', async () => {
  if (btnLogout.disabled) return;
  btnLogout.disabled = true;
  mostrarEstadoAcceso('Cerrando sesión…');
  try {
  let revocada = true;
  try {
    // Espera la confirmación del servidor antes de salir.
    const cerrarDispositivo = (async () => {
    const respuesta = await window.fetch(API_SESION_URL, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${(empleadoActual() || {}).token || ''}` }
    });
    if (!respuesta.ok) throw new Error('No se pudo cerrar la sesión del dispositivo');
    revocada = (await respuesta.json()).revocada !== false;
    })();
    await cerrarDispositivo;
  } catch (err) {
    mostrarToast('No se pudo cerrar la sesión del dispositivo. Intentá de nuevo.');
    return;
  }
  sessionStorage.removeItem('empleado');
  history.replaceState({ vista: 'buscar' }, '');
  formCambioClave.hidden = true;
  formLogin.hidden = false;
  cambiarVistaAnimada(() => mostrarVista('login'));
  if (!revocada) mostrarToast('Se cerró en este teléfono; la revocación remota queda pendiente.');
  } finally {
    ocultarEstadoAcceso();
    btnLogout.disabled = false;
  }
});

// --- Buscador unificado ---

formBuscar.addEventListener('submit', async (e) => {
  e.preventDefault();
  await buscar(inputBusqueda.value.trim());
});

async function buscar(valor) {
  errorFicha.textContent = '';
  restaurarDetalleASuLugar();
  ficha.hidden = true;
  formInforme.hidden = true;
  formEditarAdmin.hidden = true;
  ocultarInstante(formNuevo, btnNuevo);
  resultadosLista.hidden = true;
  resultadosLista.innerHTML = '';
  detalleTemporal.hidden = true;
  temporalesLista.hidden = true;

  if (!valor) return;
  clearTimeout(temporizadorBusquedaEnVivo);
  if (controladorBusquedaEnVivo) controladorBusquedaEnVivo.abort();
  const numeroBusqueda = ++versionBusqueda;

  iniciarCarga(btnBuscar, 'Buscando...');

  try {
    const resp = await apiFetch(`${API_BUSCAR_URL}?q=${encodeURIComponent(valor)}`);
    const data = await resp.json();
    if (numeroBusqueda !== versionBusqueda) return;

    if (data.error) {
      errorFicha.textContent = data.error;
      return;
    }

    if (data.codigoExacto) {
      const fichaResp = await apiFetch(`${API_BUSCAR_URL}?codigo=${encodeURIComponent(data.codigoExacto)}`);
      const completa = await fichaResp.json();
      if (numeroBusqueda !== versionBusqueda) return;
      if (!fichaResp.ok || completa.error) throw new Error(completa.error || 'No se pudo abrir la ficha');
      mostrarFicha(completa);
    } else {
      mostrarBusquedaUnificada(data, valor);
    }
  } catch (err) {
    if (numeroBusqueda === versionBusqueda) errorFicha.textContent = 'No se pudo conectar. Revisá tu conexión e intentá de nuevo.';
  } finally {
    terminarCarga(btnBuscar);
  }
}

// --- Búsqueda instantánea (mientras se escribe) ---
// A diferencia de buscar() (que dispara con Enter/"Buscar" y muestra
// errores), esta va afinando la lista sola a medida que se escribe, sin
// mensajes de error ni tocar el historial del navegador. Reutiliza
// mostrarResultados() para pintar, así que la ficha desplegable
// (acordeón) funciona igual acá que en una búsqueda normal.

function mostrarSkeletonResultados(cantidad) {
  restaurarDetalleASuLugar();
  ficha.hidden = true;
  formInforme.hidden = true;
  formEditarAdmin.hidden = true;
  detalleTemporal.hidden = true;
  temporalesLista.hidden = true;
  resultadosLista.innerHTML = '';
  for (let i = 0; i < cantidad; i++) {
    const div = document.createElement('div');
    div.className = 'resultado-item resultado-skeleton';
    div.innerHTML = `
      <span class="skeleton-bloque skeleton-foto"></span>
      <span class="resultado-info">
        <span class="skeleton-bloque skeleton-linea skeleton-linea-larga"></span>
        <span class="skeleton-bloque skeleton-linea skeleton-linea-corta"></span>
      </span>
    `;
    resultadosLista.appendChild(div);
  }
  resultadosLista.hidden = false;
}

const DEMORA_BUSQUEDA_EN_VIVO = 300;
const MINIMO_CARACTERES_EN_VIVO = 2;
let versionBusqueda = 0;
let temporizadorBusquedaEnVivo = null;
let controladorBusquedaEnVivo = null;

async function buscarEnVivo(valor) {
  if (controladorBusquedaEnVivo) controladorBusquedaEnVivo.abort();
  if (valor.length < (/^\d+$/.test(valor) ? 1 : MINIMO_CARACTERES_EN_VIVO)) return;

  controladorBusquedaEnVivo = new AbortController();
  const numeroBusqueda = ++versionBusqueda;
  mostrarSkeletonResultados(2);

  try {
    const resp = await apiFetch(`${API_BUSCAR_URL}?q=${encodeURIComponent(valor)}&vivo=1`, {
      signal: controladorBusquedaEnVivo.signal
    });
    const data = await resp.json();
    if (numeroBusqueda !== versionBusqueda) return;

    if (data.error) {
      restaurarDetalleASuLugar();
      resultadosLista.hidden = true;
      resultadosLista.innerHTML = '';
      return;
    }

    mostrarBusquedaUnificada(data, valor, { push: false });
    if (data.hayMas) {
      const aviso = document.createElement('p');
      aviso.className = 'vacio';
      aviso.textContent = 'Hay más resultados. Afiná la búsqueda o tocá Buscar para ver más.';
      resultadosLista.appendChild(aviso);
    }
  } catch (err) {
    if (err.name === 'AbortError') return;
    // Silencioso a propósito: mientras se escribe no se muestran
    // errores de conexión, para no interrumpir con un mensaje en rojo
    // algo que todavía se está tipeando.
  }
}

inputBusqueda.addEventListener('input', () => {
  versionBusqueda++;
  if (controladorBusquedaEnVivo) controladorBusquedaEnVivo.abort();
  clearTimeout(temporizadorBusquedaEnVivo);
  const valor = inputBusqueda.value.trim();
  errorFicha.textContent = '';

  if (!valor) {
    // Vaciar el campo oculta la lista al instante, sin esperar el
    // debounce -- no tiene sentido "afinar" una búsqueda que ya no
    // existe.
    if (controladorBusquedaEnVivo) controladorBusquedaEnVivo.abort();
    restaurarDetalleASuLugar();
    resultadosLista.hidden = true;
    resultadosLista.innerHTML = '';
    ficha.hidden = true;
    formInforme.hidden = true;
    formEditarAdmin.hidden = true;
    detalleTemporal.hidden = true;
    temporalesLista.hidden = true;
    cargarRecientes();
    return;
  }

  if (!/^\d+$/.test(valor) && valor.length < MINIMO_CARACTERES_EN_VIVO) {
    restaurarDetalleASuLugar();
    resultadosLista.hidden = true;
    resultadosLista.innerHTML = '';
    return;
  }
  recientesSeccion.hidden = true;
  temporizadorBusquedaEnVivo = setTimeout(() => buscarEnVivo(valor), DEMORA_BUSQUEDA_EN_VIVO);
});

function crearFotoVacia() {
  const span = document.createElement('span');
  span.className = 'reciente-foto reciente-foto-vacia';
  span.innerHTML = '<svg aria-hidden="true"><use href="#i-auto" /></svg>';
  return span;
}

function crearFotoMarca(marca, tipo) {
  const slug = slugMarca(marca);
  const slugM = slug === 'susuki' ? 'suzuki' : slug === 'gas-gas' ? 'gasgas' : slug;
  if (!slugM) return crearFotoVacia();

  const slugT = slugMarca(tipo);
  const candidatos = [];
  if (slugT) candidatos.push(`assets/marcas/${slugM}-${slugT}.png`);
  candidatos.push(`assets/marcas/${slugM}.png`);

  const img = document.createElement('img');
  img.alt = '';
  img.className = 'reciente-foto reciente-foto-marca';
  img.loading = 'lazy';
  img.decoding = 'async';

  let indice = 0;
  const probarSiguiente = () => {
    if (indice >= candidatos.length) {
      img.replaceWith(crearFotoVacia());
      return;
    }
    img.src = candidatos[indice++];
  };
  img.addEventListener('error', probarSiguiente);
  probarSiguiente();

  return img;
}

function mostrarResultados(resultados, opciones) {
  ocultarCobros();
  opciones = opciones || {};

  // Por si había una ficha desplegada inline de una búsqueda anterior:
  // se devuelve a su lugar antes de reconstruir la lista, si no se
  // borraría junto con el resto de #resultados-lista.
  restaurarDetalleASuLugar();

  resultadosLista.innerHTML = '';
  resultados.forEach((v, indice) => {
    const retirado = String(v.estado || '').toLowerCase().includes('retirado');
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'resultado-item';
    item.style.animationDelay = `${indice * 40}ms`;
    item.appendChild(miniaturaConDeuda(crearFotoMarca(v.marca, v.tipo), v));
    item.insertAdjacentHTML('beforeend', `
      <span class="resultado-info">
        <span class="resultado-dueno">${resaltarBusqueda(prolijo(v['dueño']) || '-', opciones.texto)}</span>
        <span class="resultado-sub">${resaltarBusqueda(prolijo(v.marca || ''), opciones.texto, true)} ${resaltarBusqueda(prolijo(v.modelo || ''), opciones.texto, true)}</span>
        <span class="resultado-codigo">Código ${resaltarBusqueda(v.codigo || '-', opciones.texto)}</span>
      </span>
      <span class="badge ${retirado ? 'badge-verde' : 'badge-celeste'}">${retirado ? 'Retirado' : 'En guardería'}</span>
      <svg class="icono-flecha-reciente" aria-hidden="true"><use href="#i-flecha-der" /></svg>
    `);
    item.addEventListener('click', () => abrirResultado(item, v));
    resultadosLista.appendChild(item);
  });

  ficha.hidden = true;
  formInforme.hidden = true;
  formEditarAdmin.hidden = true;
  detalleTemporal.hidden = true;
  resultadosLista.hidden = false;

  if (opciones.push !== false) {
    history.pushState({ vista: 'resultados', datos: resultados }, '');
  }
  vistaProfundidad = 'resultados';

  // En la computadora, si hay un solo resultado se abre directo al lado.
  if (esEscritorio() && resultados.length === 1) {
    const primero = resultadosLista.querySelector('.resultado-item');
    if (primero) abrirResultado(primero, resultados[0]);
  }
}

async function abrirResultado(item, vehiculo) {
  if (!item.isConnected) return;
  if (!vehiculo.resumen && itemResultadoAbierto === item && !esEscritorio()) {
    cerrarDetalleInline();
    return;
  }
  if (vehiculo.resumen) {
    iniciarCargaTarjeta(item);
    try {
      const resp = await apiFetch(`${API_BUSCAR_URL}?codigo=${encodeURIComponent(vehiculo.codigo)}`);
      const completo = await resp.json();
      if (!resp.ok || completo.error) throw new Error(completo.error || 'No se pudo abrir el vehículo');
      if (!item.isConnected) return;
      Object.assign(vehiculo, completo);
      delete vehiculo.resumen;
    } catch (err) {
      if (item.isConnected) errorFicha.textContent = 'No se pudo abrir la ficha. Intentá de nuevo.';
      return;
    } finally {
      terminarCargaTarjeta(item);
    }
  }
  if (!item.isConnected) return;
  if (esEscritorio()) abrirDetalleLateral(item, vehiculo);
  else abrirDetalleInline(item, vehiculo);
}

// --- Computadora: lista a la izquierda, ficha a la derecha ---
const consultaEscritorio = window.matchMedia ? window.matchMedia('(min-width: 1024px)') : null;

function esEscritorio() {
  return !!(consultaEscritorio && consultaEscritorio.matches);
}

function abrirDetalleLateral(item, vehiculo) {
  restaurarDetalleASuLugar();
  resultadosLista.querySelectorAll('.resultado-item.activo').forEach((x) => x.classList.remove('activo'));
  vehiculoActual = vehiculo;
  pintarFicha(vehiculo);
  detalleVehiculo.hidden = false;
  ficha.hidden = false;
  formInforme.hidden = true;
  formEditarAdmin.hidden = true;
  item.classList.add('activo');
}

// --- Vehículos recientes (últimos movimientos de todo el equipo) ---

let inicioEnCurso = null;
function cargarInicio() {
  const token = (empleadoActual() || {}).token;
  if (inicioEnCurso && inicioEnCurso.token === token) return inicioEnCurso.promesa;
  const pendiente = { token };
  pendiente.promesa = (async () => {
    try {
      const resp = await apiFetch(`${API_BUSCAR_URL}?inicio=1`);
      const data = await resp.json();
      if ((empleadoActual() || {}).token !== token) return;
      if (!resp.ok || !Array.isArray(data.recientes) || !Array.isArray(data.deudores)) {
        throw new Error(data.error || 'No se pudo cargar el inicio');
      }
      ultimosCobros = data.deudores;
      renderizarRecientes(data.recientes);
      recientesSeccion.hidden = !data.recientes.length;
      actualizarContadorCobros(data.deudores.length);
    } catch (err) {
      // La búsqueda sigue disponible si falla una precarga.
      if ((empleadoActual() || {}).token === token) recientesSeccion.hidden = true;
    }
  })().finally(() => { if (inicioEnCurso === pendiente) inicioEnCurso = null; });
  inicioEnCurso = pendiente;
  return pendiente.promesa;
}

async function cargarRecientes() {
  try {
    const resp = await apiFetch(`${API_BUSCAR_URL}?recientes=1`);
    const data = await resp.json();

    if (data.resultados && data.resultados.length) {
      renderizarRecientes(data.resultados);
      recientesSeccion.hidden = false;
    } else {
      recientesSeccion.hidden = true;
    }
  } catch (err) {
    recientesSeccion.hidden = true;
  }
}

// En las listas siempre va el ícono de la marca/tipo (PNG sin fondo):
// se lee más rápido que una foto chiquita y no gasta datos. La foto real
// se ve solo al abrir la ficha.
function crearFotoReciente(v) {
  return crearFotoMarca(v.marca, v.tipo);
}

// ¿El vehículo debe plata? Los resultados de búsqueda traen el saldo; los
// recientes no, así que se cruzan con la lista de Cobros.
function saldoVehiculo(v) {
  const propio = Number(v.monto_adeudado);
  if (!isNaN(propio) && v.monto_adeudado !== undefined && v.monto_adeudado !== null && v.monto_adeudado !== '') return propio;
  const deudor = (typeof ultimosCobros !== 'undefined' && Array.isArray(ultimosCobros))
    ? ultimosCobros.find((d) => String(d.codigo) === String(v.codigo)) : null;
  return deudor ? Number(deudor.monto_adeudado) || 0 : 0;
}

// Envuelve el ícono del vehículo y, si debe, le pone el puntito rojo.
function miniaturaConDeuda(icono, v) {
  const caja = document.createElement('span');
  caja.className = 'miniatura';
  caja.appendChild(icono);
  const saldo = saldoVehiculo(v);
  if (saldo > 0) {
    const punto = document.createElement('span');
    punto.className = 'punto-deuda';
    punto.title = `Debe ${formatearMoneda(saldo)}`;
    punto.setAttribute('aria-label', `Debe ${formatearMoneda(saldo)}`);
    caja.appendChild(punto);
  }
  return caja;
}

function renderizarRecientes(lista) {
  recientesLista.innerHTML = '';
  lista.forEach((v, indice) => {
    const retirado = String(v.estado || '').toLowerCase().includes('retirado');
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'reciente-item';
    item.style.animationDelay = `${indice * 40}ms`;
    item.appendChild(miniaturaConDeuda(crearFotoReciente(v), v));
    item.insertAdjacentHTML('beforeend', `
      <span class="reciente-info">
        <span class="reciente-codigo">${esc(v.codigo || '-')}</span>
        <span class="reciente-sub">${esc(prolijo(v.marca || ''))} ${esc(prolijo(v.modelo || ''))}</span>
      </span>
      <span class="reciente-estado">
        <span class="badge ${retirado ? 'badge-verde' : 'badge-celeste'}">${retirado ? 'Retirado' : 'En guardería'}</span>
        <span class="reciente-fecha">${esc(formatearFechaRelativa(v.fecha))}</span>
      </span>
      <svg class="icono-flecha-reciente" aria-hidden="true"><use href="#i-flecha-der" /></svg>
    `);
    item.addEventListener('click', async () => {
      versionBusqueda++;
      clearTimeout(temporizadorBusquedaEnVivo);
      if (controladorBusquedaEnVivo) controladorBusquedaEnVivo.abort();
      inputBusqueda.value = v.codigo;
      errorFicha.textContent = '';
      iniciarCargaTarjeta(item);

      try {
        const resp = await apiFetch(`${API_BUSCAR_URL}?codigo=${encodeURIComponent(v.codigo)}`);
        const data = await resp.json();

        if (data.error) {
          errorFicha.textContent = data.error;
          return;
        }

        abrirFichaDesdeTarjeta(item, data);
      } catch (err) {
        errorFicha.textContent = 'No se pudo conectar. Revisá tu conexión e intentá de nuevo.';
      } finally {
        terminarCargaTarjeta(item);
      }
    });
    recientesLista.appendChild(item);
  });
}

// --- Alta de vehículo nuevo ---

btnNuevo.addEventListener('click', () => {
  ocultarCobros();
  errorFicha.textContent = '';
  ficha.hidden = true;
  formInforme.hidden = true;
  formEditarAdmin.hidden = true;
  resultadosLista.hidden = true;
  detalleTemporal.hidden = true;
  temporalesLista.hidden = true;
  recientesSeccion.hidden = true;
  if (!formNuevoTemporal.hidden) colapsar(formNuevoTemporal, btnNuevoTemporal);
  codigoTemporalAConvertir = null;
  errorNuevo.textContent = '';
  formNuevo.reset();
  fotoAltaPendiente = null;
  fotoAltaOriginal = null;
  fotoNuevoCargada.hidden = true;
  desplegar(formNuevo, btnNuevo);
  formNuevo.scrollIntoView({ behavior: 'smooth', block: 'start' });
});

btnCancelarNuevo.addEventListener('click', () => {
  codigoTemporalAConvertir = null;
  colapsar(formNuevo, btnNuevo);
  cargarRecientes();
});

const botonesFotoNuevo = [btnFotoNuevoCamara, btnFotoNuevoGaleria];
btnFotoNuevoCamara.addEventListener('click', () => dispararSelectorArchivo(inputFotoNuevo, true));
btnFotoNuevoGaleria.addEventListener('click', () => dispararSelectorArchivo(inputFotoNuevo, false));

inputFotoNuevo.addEventListener('change', async () => {
  const archivo = inputFotoNuevo.files[0];
  if (!archivo) return;

  errorNuevo.textContent = '';
  marcarBotonesProcesando(botonesFotoNuevo, true, 'Procesando...');

  try {
    const recortada = await recortarFoto(archivo);
    if (!recortada) return; // canceló el recorte: queda como estaba
    fotoAltaPendiente = recortada;
    fotoAltaOriginal = await achicarOriginal(archivo).catch(() => null);
    fotoNuevoCargada.hidden = false;
  } catch (err) {
    errorNuevo.textContent = 'No se pudo procesar la foto. Intentá de nuevo.';
    fotoAltaPendiente = null;
    fotoAltaOriginal = null;
  } finally {
    marcarBotonesProcesando(botonesFotoNuevo, false);
    inputFotoNuevo.value = '';
  }
});

formNuevo.addEventListener('submit', async (e) => {
  e.preventDefault();
  errorNuevo.textContent = '';

  const btnGuardarNuevo = formNuevo.querySelector('button[type="submit"]');
  btnGuardarNuevo.disabled = true;
  textoBoton(btnGuardarNuevo, 'Guardando...');

  const empleadoNuevo = empleadoActual() || {};
  const payload = {
    action: 'crearVehiculo',
    usuario: empleadoNuevo.nombre || '',
    usuarioLogin: empleadoNuevo.usuario || '',
    'dueño': nDueno.value.trim(),
    telefono: nTelefono.value.trim(),
    marca: nMarca.value.trim(),
    modelo: nModelo.value.trim(),
    color: nColor.value.trim(),
    tipo: nTipo.value,
    chasis: nChasis.value.trim(),
    modo: nModo.value,
    fecha_inicio: nFechaInicio.value,
    fecha_fin: nFechaFin.value,
    valor: valorMonedaComoNumero(nValor),
    ubicacion: nUbicacion.value,
    observaciones: nObservaciones.value.trim()
  };
  if (codigoTemporalAConvertir) payload.temporalOrigen = codigoTemporalAConvertir;

  try {
    payload.operacionId = operacionPendiente('alta', JSON.stringify(payload)).id;
    const resp = await apiFetch(API_ESCRIBIR_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await resp.json();

    if (!resp.ok || data.error) {
      errorNuevo.textContent = data.error || 'No se pudo confirmar el alta. Volvé a intentar.';
      return;
    }

    let vehiculoFinal = data.vehiculo;
    // El alta ya está confirmada. Una falla posterior de la foto no debe
    // devolver al formulario y crear otro vehículo cuando se reintenta.
    olvidarOperacion('alta');
    let errorFotoAlta = '';
    let errorConversionAlta = '';

    if (fotoAltaPendiente) {
      try {
        const dataFoto = await guardarFotoVehiculo(data.vehiculo.codigo, fotoAltaPendiente,
          { originalBase64: fotoAltaOriginal });
        vehiculoFinal = dataFoto.vehiculo;
      } catch (err) { errorFotoAlta = err.message || 'No se pudo confirmar la foto'; }
    }

    fotoAltaPendiente = null;
    fotoAltaOriginal = null;

    if (data.temporalConvertido) {
      actualizarCacheTemporal({ codigo: data.temporalConvertido, situacion: 'convertido' });
      if (codigoTemporalAConvertir === payload.temporalOrigen) codigoTemporalAConvertir = null;
    } else if (payload.temporalOrigen) {
      const codigoConvertido = payload.temporalOrigen;
      if (codigoTemporalAConvertir === codigoConvertido) codigoTemporalAConvertir = null;
      errorConversionAlta = 'Falta confirmar la conversión del temporal; revisá la lista antes de repetir el alta';
    }

    ocultarInstante(formNuevo, btnNuevo);
    mostrarFicha(vehiculoFinal);
    if (errorFotoAlta || errorConversionAlta) errorFoto.textContent = `Vehículo creado. ${[
      errorFotoAlta ? `${errorFotoAlta}. Podés volver a elegir la misma foto desde esta ficha.` : '', errorConversionAlta
    ].filter(Boolean).join(' ')}`;
    mostrarToast(errorConversionAlta ? 'Vehículo creado; revisá el aviso' : errorFotoAlta ? 'Vehículo creado; falta confirmar la foto' : 'Vehículo creado');
    cargarRecientes();
  } catch (err) {
    errorNuevo.textContent = err.message || 'No se pudo confirmar el alta. Volvé a intentar.';
  } finally {
    btnGuardarNuevo.disabled = false;
    textoBoton(btnGuardarNuevo, 'Guardar y generar código');
  }
});

// --- Vehículos temporales (hoja aparte, sin pagos/autorizados/servicios) ---

async function guardarTemporal(payload) {
  const clave = `temporal:${payload.action}:${payload.codigo || 'nuevo'}`;
  const operacionId = operacionPendiente(clave, JSON.stringify(payload)).id;
  const resp = await apiFetch(API_TEMPORALES_URL, { method: 'POST',
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...payload, operacionId }) });
  const data = await resp.json();
  if (!resp.ok || data.error || data.ok !== true) throw new Error(data.error || 'No se pudo confirmar el guardado. Volvé a intentar con los mismos datos.');
  olvidarOperacion(clave);
  if (data.vehiculo) actualizarCacheTemporal(data.vehiculo);
  return data;
}

function actualizarCacheTemporal(v) {
  ++pedidoTemporalesId;
  if (v.situacion && v.situacion !== 'activo') temporalesFinalizados.add(v.codigo);
  if (ultimosTemporales) {
    ultimosTemporales = ultimosTemporales.filter((x) => x.codigo !== v.codigo);
    if (!v.situacion || v.situacion === 'activo') ultimosTemporales.unshift(v);
  }
  // Se vuelve a consultar al abrir estadísticas para incluir el cierre recién hecho.
  for (const mes of Object.keys(resumenTemporalesPorMes)) delete resumenTemporalesPorMes[mes];
}

btnNuevoTemporal.addEventListener('click', () => {
  ocultarCobros();
  errorFicha.textContent = '';
  ficha.hidden = true;
  formInforme.hidden = true;
  formEditarAdmin.hidden = true;
  resultadosLista.hidden = true;
  detalleTemporal.hidden = true;
  temporalesLista.hidden = true;
  recientesSeccion.hidden = true;
  if (!formNuevo.hidden) colapsar(formNuevo, btnNuevo);
  errorNuevoTemporal.textContent = '';
  formNuevoTemporal.reset();
  fotoTemporalPendiente = null;
  fotoTemporalOriginal = null;
  ++fotoTemporalVersion;
  document.getElementById('foto-temporal-nuevo-lista').hidden = true;
  desplegar(formNuevoTemporal, btnNuevoTemporal);
  formNuevoTemporal.scrollIntoView({ behavior: 'smooth', block: 'start' });
});

btnCancelarNuevoTemporal.addEventListener('click', () => {
  colapsar(formNuevoTemporal, btnNuevoTemporal);
  cargarRecientes();
});

formNuevoTemporal.addEventListener('submit', async (e) => {
  e.preventDefault();
  const versionFoto = fotoTemporalVersion;
  const fotoElegida = fotoTemporalPendiente;
  const originalElegida = fotoTemporalOriginal;
  errorNuevoTemporal.textContent = '';

  const btnGuardarTemporal = formNuevoTemporal.querySelector('button[type="submit"]');
  btnGuardarTemporal.disabled = true;
  textoBoton(btnGuardarTemporal, 'Guardando...');

  const empleadoNuevo = empleadoActual() || {};
  const payload = {
    action: 'crearVehiculoTemporal',
    usuario: empleadoNuevo.nombre || '',
    usuarioLogin: empleadoNuevo.usuario || '',
    'dueño': tDueno.value.trim(),
    marca: tMarca.value.trim(),
    modelo: tModelo.value.trim(),
    tipo: tTipo.value,
    fecha_ingreso: tFechaInicio.value,
    observaciones: document.getElementById('t-observaciones').value.trim()
  };

  try {
    const data = await guardarTemporal(payload);

    ocultarInstante(formNuevoTemporal, btnNuevoTemporal);
    if (data.vehiculo.situacion && data.vehiculo.situacion !== 'activo') {
      mostrarToast('El alta ya estaba registrada; este temporal ya fue cerrado o convertido');
      cargarYMostrarTemporales({ replace: true });
      return;
    }
    let vehiculoFinal = data.vehiculo;
    let errorFotoAlta = '';
    if (fotoElegida) {
      try {
        const foto = await guardarFotoVehiculo(vehiculoFinal.codigo, fotoElegida,
          { temporal: true, originalBase64: originalElegida });
        vehiculoFinal = foto.vehiculo;
        actualizarCacheTemporal(vehiculoFinal);
      } catch (err) { errorFotoAlta = err.message || 'No se pudo guardar la foto'; }
    }
    if (versionFoto !== fotoTemporalVersion) return;
    fotoTemporalPendiente = null;
    fotoTemporalOriginal = null;
    mostrarToast(`Vehículo temporal creado: código ${vehiculoFinal.codigo}`);
    mostrarFichaTemporal(vehiculoFinal);
    if (errorFotoAlta) document.getElementById('error-foto-temporal').textContent =
      `Vehículo creado. ${errorFotoAlta}. Podés volver a elegir la foto desde Editar datos.`;
  } catch (err) {
    errorNuevoTemporal.textContent = err.message || 'No se pudo confirmar el alta. Volvé a intentar con los mismos datos.';
  } finally {
    btnGuardarTemporal.disabled = false;
    textoBoton(btnGuardarTemporal, 'Guardar y generar código');
  }
});

// La pestaña se abre al instante: muestra la última lista que se cargó
// (o tarjetas "cargando" la primera vez) y la actualiza cuando llega la
// respuesta del servidor. Si mientras tanto te fuiste a otra pantalla, la
// respuesta tardía no te trae de vuelta.
let ultimosTemporales = null;
let pedidoTemporalesId = 0;
const temporalesFinalizados = new Set();

async function cargarYMostrarTemporales(opciones) {
  opciones = opciones || {};
  errorFicha.textContent = '';
  const id = ++pedidoTemporalesId;
  mostrarListaTemporales(ultimosTemporales || [], {
    cargando: !ultimosTemporales,
    replace: opciones.replace,
    push: opciones.push
  });

  try {
    const resp = await apiFetch(API_TEMPORALES_URL);
    const data = await resp.json();
    if (!resp.ok || data.error || !Array.isArray(data.resultados)) throw new Error(data.error || 'No se pudo cargar la lista');
    if (id !== pedidoTemporalesId) return;
    ultimosTemporales = data.resultados;
    if (temporalesLista.hidden) return;
    mostrarListaTemporales(ultimosTemporales, { replace: true });
  } catch (err) {
    if (id !== pedidoTemporalesId || temporalesLista.hidden) return;
    if (!ultimosTemporales) temporalesLista.innerHTML = '';
    errorFicha.textContent = 'No se pudo conectar. Revisá tu conexión e intentá de nuevo.';
  }
}

btnVerTemporales.addEventListener('click', () => cargarYMostrarTemporales());

function mostrarListaTemporales(lista, opciones) {
  ocultarCobros();
  opciones = opciones || {};

  restaurarDetalleASuLugar();
  detalleTemporal.hidden = true;
  ficha.hidden = true;
  formInforme.hidden = true;
  formEditarAdmin.hidden = true;
  resultadosLista.hidden = true;
  recientesSeccion.hidden = true;
  if (!formNuevo.hidden) ocultarInstante(formNuevo, btnNuevo);
  if (!formNuevoTemporal.hidden) ocultarInstante(formNuevoTemporal, btnNuevoTemporal);
  codigoTemporalAConvertir = null;

  temporalesLista.innerHTML = '';
  if (opciones.cargando) {
    for (let i = 0; i < 3; i++) {
      const div = document.createElement('div');
      div.className = 'resultado-item resultado-skeleton';
      div.innerHTML = `
        <span class="skeleton-bloque skeleton-foto"></span>
        <span class="resultado-info">
          <span class="skeleton-bloque skeleton-linea skeleton-linea-larga"></span>
          <span class="skeleton-bloque skeleton-linea skeleton-linea-corta"></span>
        </span>`;
      temporalesLista.appendChild(div);
    }
  } else if (!lista.length) {
    temporalesLista.innerHTML = '<p class="vacio">No hay vehículos temporales activos.</p>';
  } else {
    lista.forEach((v, indice) => {
      const retirado = String(v.estado || '').toLowerCase().includes('retirado');
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'resultado-item';
      item.style.animationDelay = `${indice * 40}ms`;
      item.appendChild(crearFotoMarca(v.marca, v.tipo));
      item.insertAdjacentHTML('beforeend', `
        <span class="resultado-info">
          <span class="resultado-dueno">${esc(prolijo(v['dueño']) || '-')}</span>
          <span class="resultado-sub">${esc(prolijo(v.marca || ''))} ${esc(prolijo(v.modelo || ''))}</span>
          <span class="resultado-codigo">Código ${esc(v.codigo || '-')}</span>
        </span>
        <span class="badge ${retirado ? 'badge-verde' : 'badge-celeste'}">${retirado ? 'Retirado' : 'En guardería'}</span>
        <svg class="icono-flecha-reciente" aria-hidden="true"><use href="#i-flecha-der" /></svg>
      `);
      item.addEventListener('click', () => mostrarFichaTemporal(v));
      temporalesLista.appendChild(item);
    });
  }

  temporalesLista.hidden = false;

  if (opciones.replace) {
    history.replaceState({ vista: 'temporales', datos: lista }, '');
  } else if (opciones.push !== false) {
    history.pushState({ vista: 'temporales', datos: lista }, '');
  }
  vistaProfundidad = 'temporales';
}

function pintarFichaTemporal(v) {
  vehiculoTemporalActual = v;
  btnConvertirTemporal.hidden = !puedeGestionarGuarderia(empleadoActual());
  const retirado = String(v.estado || '').toLowerCase().includes('retirado');

  document.getElementById('ft-resumen').textContent =
    [[v.marca, v.modelo].filter(Boolean).map(prolijo).join(' '), v.tipo].filter(Boolean).join(' · ');
  ftFoto.innerHTML = '';
  ftFoto.appendChild(crearFotoMarca(v.marca, v.tipo));
  const fotoReal = document.getElementById('ft-foto-real');
  document.getElementById('error-foto-temporal').textContent = '';
  fotoReal.dataset.fotoReferencia = '';
  fotoReal.hidden = !v.foto_url;
  ftFoto.hidden = !!v.foto_url;
  if (v.foto_url) {
    fotoReal.onerror = () => { fotoReal.hidden = true; ftFoto.hidden = false; };
    cargarFotoVehiculo(fotoReal, v.codigo, v.foto_url, true);
  } else {
    fotoReal.onerror = null;
    fotoReal.removeAttribute('src');
  }

  ftCodigo.textContent = v.codigo || '-';
  ftDueno.textContent = prolijo(v['dueño']) || '-';
  document.getElementById('ft-observaciones').textContent = v.observaciones || '';
  document.getElementById('ft-bloque-observaciones').hidden = !v.observaciones;
  ftMarca.textContent = prolijo(v.marca) || '-';
  ftModelo.textContent = prolijo(v.modelo) || '-';
  ftTipo.textContent = v.tipo || '-';
  ftEstado.innerHTML = `<span class="badge ${retirado ? 'badge-verde' : 'badge-celeste'}">${retirado ? 'Retirado' : 'En guardería'}</span>`;
  ftFechaInicio.textContent = formatearFecha(v.fecha_ingreso) || '-';
}

function mostrarFichaTemporal(v, opciones) {
  ocultarCobros();
  opciones = opciones || {};

  pintarFichaTemporal(v);
  ficha.hidden = true;
  formInforme.hidden = true;
  formEditarAdmin.hidden = true;
  resultadosLista.hidden = true;
  temporalesLista.hidden = true;
  recientesSeccion.hidden = true;
  detalleTemporal.hidden = false;
  fichaTemporal.hidden = false;
  formEditarTemporal.hidden = true;
  formCerrarTemporal.hidden = true;

  if (opciones.push !== false) {
    history.pushState({ vista: 'ficha-temporal', datos: v }, '');
  }
  vistaProfundidad = 'ficha-temporal';
}

btnVolverTemporales.addEventListener('click', () => {
  history.back();
});

const etFilaRetirado = document.getElementById('et-fila-retirado');

function setEstadoSwitchTemporal(retirado) {
  etOpcionGuarderia.classList.toggle('activa', !retirado);
  etOpcionRetirado.classList.toggle('activa', retirado);
  etFilaRetirado.setAttribute('aria-checked', retirado ? 'true' : 'false');
}

etFilaRetirado.addEventListener('click', () => {
  setEstadoSwitchTemporal(!etOpcionRetirado.classList.contains('activa'));
});

etOpcionGuarderia.addEventListener('click', () => setEstadoSwitchTemporal(false));
etOpcionRetirado.addEventListener('click', () => setEstadoSwitchTemporal(true));

btnEditarTemporal.addEventListener('click', () => {
  if (!vehiculoTemporalActual) return;

  fotoTemporalPendiente = null;
  fotoTemporalOriginal = null;
  ++fotoTemporalVersion;
  document.getElementById('foto-temporal-editar-lista').hidden = true;
  etDueno.value = vehiculoTemporalActual['dueño'] || '';
  etMarca.value = vehiculoTemporalActual.marca || '';
  etModelo.value = vehiculoTemporalActual.modelo || '';
  elegirOpcion(etTipo, vehiculoTemporalActual.tipo);
  etFechaInicio.value = soloFecha(vehiculoTemporalActual.fecha_ingreso);
  document.getElementById('et-observaciones').value = vehiculoTemporalActual.observaciones || '';
  setEstadoSwitchTemporal(String(vehiculoTemporalActual.estado || '').toLowerCase().includes('retirado'));

  errorEditarTemporal.textContent = '';
  fichaTemporal.hidden = true;
  formEditarTemporal.hidden = false;
  formEditarTemporal.scrollIntoView({ behavior: 'smooth', block: 'start' });
});

btnCancelarEditarTemporal.addEventListener('click', () => {
  fotoTemporalPendiente = null;
  fotoTemporalOriginal = null;
  ++fotoTemporalVersion;
  formEditarTemporal.hidden = true;
  fichaTemporal.hidden = false;
});

formEditarTemporal.addEventListener('submit', async (e) => {
  e.preventDefault();
  const versionFoto = fotoTemporalVersion;
  const fotoElegida = fotoTemporalPendiente;
  const originalElegida = fotoTemporalOriginal;
  errorEditarTemporal.textContent = '';

  const btnGuardarEditarTemporal = formEditarTemporal.querySelector('button[type="submit"]');
  btnGuardarEditarTemporal.disabled = true;
  textoBoton(btnGuardarEditarTemporal, 'Guardando...');

  const empleado = empleadoActual() || {};
  const payload = {
    action: 'editarVehiculoTemporal',
    codigo: vehiculoTemporalActual.codigo,
    usuario: empleado.nombre || '',
    usuarioLogin: empleado.usuario || '',
    'dueño': etDueno.value.trim(),
    marca: etMarca.value.trim(),
    modelo: etModelo.value.trim(),
    tipo: etTipo.value,
    fecha_ingreso: etFechaInicio.value,
    observaciones: document.getElementById('et-observaciones').value.trim(),
    estado: etOpcionRetirado.classList.contains('activa') ? 'retirado' : 'en guarderia'
  };

  try {
    const data = await guardarTemporal(payload);
    if (!vehiculoTemporalActual || vehiculoTemporalActual.codigo !== payload.codigo || detalleTemporal.hidden) return;
    if (data.vehiculo.situacion && data.vehiculo.situacion !== 'activo') {
      mostrarToast('Este temporal ya fue cerrado o convertido');
      cargarYMostrarTemporales({ replace: true });
      return;
    }

    let vehiculoFinal = data.vehiculo;
    let errorFotoEdicion = '';
    if (fotoElegida) {
      try {
        const foto = await guardarFotoVehiculo(payload.codigo, fotoElegida,
          { temporal: true, originalBase64: originalElegida });
        vehiculoFinal = foto.vehiculo;
        actualizarCacheTemporal(vehiculoFinal);
      } catch (err) { errorFotoEdicion = err.message || 'No se pudo guardar la foto'; }
    }
    if (versionFoto !== fotoTemporalVersion) return;
    fotoTemporalPendiente = null;
    fotoTemporalOriginal = null;
    if (!vehiculoTemporalActual || vehiculoTemporalActual.codigo !== payload.codigo || detalleTemporal.hidden) return;
    formEditarTemporal.hidden = true;
    pintarFichaTemporal(vehiculoFinal);
    if (errorFotoEdicion) document.getElementById('error-foto-temporal').textContent =
      `Datos guardados. ${errorFotoEdicion}. Volvé a elegir la foto desde Editar datos.`;
    history.replaceState({ vista: 'ficha-temporal', datos: vehiculoFinal }, '');
    fichaTemporal.hidden = false;
    mostrarToast('Datos actualizados');
  } catch (err) {
    errorEditarTemporal.textContent = err.message || 'No se pudo confirmar el guardado. Volvé a intentar con los mismos datos.';
  } finally {
    btnGuardarEditarTemporal.disabled = false;
    textoBoton(btnGuardarEditarTemporal, 'Guardar cambios');
  }
});

btnCerrarTemporal.addEventListener('click', () => {
  if (!vehiculoTemporalActual) return;

  ctFechaSalida.value = hoyLocal();
  ctMonto.value = '';
  errorCerrarTemporal.textContent = '';
  fichaTemporal.hidden = true;
  formCerrarTemporal.hidden = false;
  formCerrarTemporal.scrollIntoView({ behavior: 'smooth', block: 'start' });
});

// "Pasar a vehículo permanente": el cliente decidió quedarse mensual/
// anual en vez de la estadía corta. Se abre el alta normal precargada
// con lo que ya se sabe (dueño/marca/modelo/tipo) para que solo falte
// completar los datos de contrato; al guardar, se descarta el temporal
// sin dejar rastro (no fue una estadía corta real).
btnConvertirTemporal.addEventListener('click', () => {
  if (!vehiculoTemporalActual) return;

  codigoTemporalAConvertir = vehiculoTemporalActual.codigo;

  errorFicha.textContent = '';
  detalleTemporal.hidden = true;
  temporalesLista.hidden = true;
  resultadosLista.hidden = true;
  recientesSeccion.hidden = true;
  errorNuevo.textContent = '';
  formNuevo.reset();
  fotoAltaPendiente = null;
  fotoAltaOriginal = null;
  fotoNuevoCargada.hidden = true;
  nDueno.value = vehiculoTemporalActual['dueño'] || '';
  nMarca.value = vehiculoTemporalActual.marca || '';
  nModelo.value = vehiculoTemporalActual.modelo || '';
  nObservaciones.value = vehiculoTemporalActual.observaciones || '';
  elegirOpcion(nTipo, vehiculoTemporalActual.tipo);
  desplegar(formNuevo, btnNuevo);
  formNuevo.scrollIntoView({ behavior: 'smooth', block: 'start' });
});

btnCancelarCerrarTemporal.addEventListener('click', () => {
  formCerrarTemporal.hidden = true;
  fichaTemporal.hidden = false;
});

formCerrarTemporal.addEventListener('submit', async (e) => {
  e.preventDefault();
  errorCerrarTemporal.textContent = '';

  const btnConfirmarCierre = formCerrarTemporal.querySelector('button[type="submit"]');
  btnConfirmarCierre.disabled = true;
  textoBoton(btnConfirmarCierre, 'Guardando...');

  const empleado = empleadoActual() || {};
  const payload = {
    action: 'cerrarVehiculoTemporal',
    codigo: vehiculoTemporalActual.codigo,
    usuario: empleado.nombre || '',
    usuarioLogin: empleado.usuario || '',
    fechaSalida: ctFechaSalida.value,
    monto: valorMonedaComoNumero(ctMonto)
  };

  try {
    await guardarTemporal(payload);
    actualizarCacheTemporal({ codigo: payload.codigo, situacion: 'cerrado' });
    if (!vehiculoTemporalActual || vehiculoTemporalActual.codigo !== payload.codigo || detalleTemporal.hidden) return;

    formCerrarTemporal.hidden = true;
    mostrarToast('Guardería cerrada, registrada en Temporales');
    cargarYMostrarTemporales({ replace: true });
  } catch (err) {
    errorCerrarTemporal.textContent = err.message || 'No se pudo confirmar el cierre. Volvé a intentar con los mismos datos.';
  } finally {
    btnConfirmarCierre.disabled = false;
    textoBoton(btnConfirmarCierre, 'Confirmar y cerrar');
  }
});

// --- Foto del vehículo ---

const botonesFoto = [btnFotoCamara, btnFotoGaleria, btnAdminFotoCamara, btnAdminFotoGaleria];
btnFotoCamara.addEventListener('click', () => dispararSelectorArchivo(inputFoto, true));
btnFotoGaleria.addEventListener('click', () => dispararSelectorArchivo(inputFoto, false));
btnAdminFotoCamara.addEventListener('click', () => dispararSelectorArchivo(inputFoto, true));
btnAdminFotoGaleria.addEventListener('click', () => dispararSelectorArchivo(inputFoto, false));

inputFoto.addEventListener('change', async () => {
  const archivo = inputFoto.files[0];
  if (!archivo || !vehiculoActual) return;
  const codigoFoto = vehiculoActual.codigo;

  errorFoto.textContent = '';
  errorAdmin.textContent = '';
  let fotoBase64 = null;
  try {
    fotoBase64 = await recortarFoto(archivo);
  } catch (err) {
    errorFoto.textContent = 'No se pudo abrir la foto. Probá con otra.';
  }
  if (!fotoBase64) {
    inputFoto.value = '';
    return;
  }
  const original = await achicarOriginal(archivo).catch(() => null);
  inputFoto.value = '';
  if (!vehiculoActual || vehiculoActual.codigo !== codigoFoto) return;
  await subirFotoVehiculo(fotoBase64, { originalBase64: original });
});

async function guardarFotoVehiculo(codigo, fotoBase64, extra = {}) {
  const contenido = JSON.stringify([fotoBase64, extra.originalBase64 || '', extra.usarOriginalActual === true]);
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(contenido))),
    (b) => b.toString(16).padStart(2, '0')).join('');
  const clave = extra.temporal ? `foto-temporal:${codigo}` : `foto:${codigo}`;
  const operacionId = operacionPendiente(clave, JSON.stringify([(empleadoActual() || {}).usuario, codigo, hash])).id;
  const recorte = Uint8Array.from(atob(fotoBase64), (c) => c.charCodeAt(0));
  const original = extra.originalBase64 ? Uint8Array.from(atob(extra.originalBase64), (c) => c.charCodeAt(0)) : null;
  const preparar = await apiFetch(API_FOTO_URL, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'preparar', codigo, operacionId, tamano: recorte.length,
      ...(extra.temporal ? { temporal: true } : {}),
      conOriginal: !!original, tamanoOriginal: original ? original.length : undefined })
  });
  const subida = await preparar.json();
  if (!preparar.ok || subida.error) throw new Error(subida.error || 'No se pudo preparar la foto');
  if (!subida.confirmada) {
    if (!Array.isArray(subida.subidas)) throw new Error('Respuesta incompleta al preparar la foto');
    await Promise.all(subida.subidas.filter((s) => !s.yaSubido).map(async (s) => {
      const resp = await window.fetch(s.url, { method: 'PUT', headers: { 'Content-Type': 'image/jpeg' },
        body: s.clase === 'original' ? original : recorte, signal: AbortSignal.timeout(60000) });
      if (!resp.ok) throw new Error('No se pudo confirmar la subida de la foto. Volvé a intentar');
    }));
  }
  const resp = await apiFetch(extra.temporal ? API_TEMPORALES_URL : API_ESCRIBIR_URL, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: extra.temporal ? 'subirFotoTemporal' : 'subirFoto', codigo, operacionId,
      conOriginal: !!original, usarOriginalActual: extra.usarOriginalActual === true })
  });
  const data = await resp.json();
  if (!resp.ok || data.error || !data.vehiculo) throw new Error(data.error || 'No se pudo confirmar la foto. Volvé a intentar');
  olvidarOperacion(clave);
  return data;
}

// Sube una foto (ya recortada) del vehículo que está abierto y vuelve a
// mostrar su ficha con la foto nueva.
// extra: { originalBase64 } para una foto nueva, o { usarOriginalActual } cuando
// se re-encuadra una que ya tiene su original guardada.
async function subirFotoVehiculo(fotoBase64, extra = {}) {
  if (!vehiculoActual) return;
  const codigoFoto = vehiculoActual.codigo;
  errorFoto.textContent = '';
  errorAdmin.textContent = '';
  marcarBotonesProcesando(botonesFoto, true, 'Subiendo...');

  try {
    const data = await guardarFotoVehiculo(codigoFoto, fotoBase64, extra);
    if (!vehiculoActual || vehiculoActual.codigo !== codigoFoto) return;

    if (data.error) {
      errorFoto.textContent = errorAdmin.textContent = data.error;
    } else {
      mostrarFicha(data.vehiculo, { push: false });
      history.replaceState({ vista: 'ficha', datos: data.vehiculo }, '');
      mostrarToast('Foto actualizada');
      cargarRecientes();
    }
  } catch (err) {
    errorFoto.textContent = errorAdmin.textContent = err.message || 'No se pudo confirmar la foto. Intentá de nuevo.';
  } finally {
    marcarBotonesProcesando(botonesFoto, false);
  }
}

// --- Recortar la foto antes de guardarla ---
// Se abre una pantalla con un marco del mismo formato en que la app
// muestra la foto (16:10). Arrastrando se elige qué parte se ve, y con
// dos dedos (o la barra) se acerca. Se guarda solo lo que queda dentro
// del marco, así la foto se ve siempre como la dejaste.
const RECORTE_ANCHO = 1200;
const RECORTE_ALTO = 750;
let recortador = null;

function armarRecortador() {
  const fondo = document.createElement('div');
  fondo.className = 'recorte-fondo';
  fondo.hidden = true;
  fondo.setAttribute('role', 'dialog');
  fondo.setAttribute('aria-modal', 'true');
  fondo.setAttribute('aria-labelledby', 'recorte-titulo');
  fondo.innerHTML = `
    <div class="recorte-panel">
      <h2 class="recorte-titulo" id="recorte-titulo">Ajustá la foto</h2>
      <p class="recorte-ayuda">Arrastrá para elegir qué parte se ve. Con dos dedos o la barra, acercá.</p>
      <div class="recorte-marco">
        <img class="recorte-img" alt="Foto a recortar" draggable="false" />
        <span class="recorte-guia" aria-hidden="true"></span>
      </div>
      <label class="recorte-zoom">
        <svg aria-hidden="true" focusable="false"><use href="#i-buscar" /></svg>
        <input type="range" min="1" max="4" step="0.01" value="1" aria-label="Acercar" />
      </label>
      <div class="recorte-acciones">
        <button type="button" class="btn-cancelar recorte-cancelar">Cancelar</button>
        <button type="button" class="recorte-usar"><svg class="icono-btn" aria-hidden="true" focusable="false"><use href="#i-check" /></svg>Usar foto</button>
      </div>
    </div>`;
  document.body.appendChild(fondo);
  return {
    fondo,
    marco: fondo.querySelector('.recorte-marco'),
    img: fondo.querySelector('.recorte-img'),
    zoom: fondo.querySelector('.recorte-zoom input'),
    cancelar: fondo.querySelector('.recorte-cancelar'),
    usar: fondo.querySelector('.recorte-usar')
  };
}

function recortarFoto(archivo) {
  if (!recortador) recortador = armarRecortador();
  const r = recortador;

  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(archivo);
    const estado = { escala: 1, x: 0, y: 0, base: 1, ancho: 0, alto: 0 };
    const punteros = new Map();
    let pellizco = null;

    const medidas = () => {
      const caja = r.marco.getBoundingClientRect();
      return { W: caja.width, H: caja.height };
    };

    const limitar = () => {
      const { W, H } = medidas();
      const total = estado.base * estado.escala;
      const maxX = Math.max(0, (estado.ancho * total - W) / 2);
      const maxY = Math.max(0, (estado.alto * total - H) / 2);
      estado.x = Math.min(maxX, Math.max(-maxX, estado.x));
      estado.y = Math.min(maxY, Math.max(-maxY, estado.y));
    };

    const pintar = () => {
      limitar();
      const total = estado.base * estado.escala;
      r.img.style.width = `${estado.ancho * total}px`;
      r.img.style.height = `${estado.alto * total}px`;
      r.img.style.transform = `translate(-50%, -50%) translate(${estado.x}px, ${estado.y}px)`;
      r.zoom.value = String(estado.escala);
    };

    const cerrar = (resultado) => {
      r.fondo.hidden = true;
      document.body.classList.remove('recortando');
      r.marco.onpointerdown = r.marco.onpointermove = r.marco.onpointerup = r.marco.onpointercancel = null;
      r.zoom.oninput = r.cancelar.onclick = r.usar.onclick = r.fondo.onkeydown = null;
      URL.revokeObjectURL(url);
      resolve(resultado);
    };

    r.img.onload = () => {
      estado.ancho = r.img.naturalWidth;
      estado.alto = r.img.naturalHeight;
      r.fondo.hidden = false;
      document.body.classList.add('recortando');
      requestAnimationFrame(() => {
        const { W, H } = medidas();
        estado.base = Math.max(W / estado.ancho, H / estado.alto);
        estado.escala = 1;
        estado.x = 0;
        estado.y = 0;
        pintar();
        r.usar.focus();
      });
    };
    r.img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('No se pudo leer la foto'));
    };
    r.img.src = url;

    r.marco.onpointerdown = (e) => {
      r.marco.setPointerCapture(e.pointerId);
      punteros.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (punteros.size === 2) {
        const [a, b] = [...punteros.values()];
        pellizco = { distancia: Math.hypot(a.x - b.x, a.y - b.y), escala: estado.escala };
      }
    };
    r.marco.onpointermove = (e) => {
      const previo = punteros.get(e.pointerId);
      if (!previo) return;
      const actual = { x: e.clientX, y: e.clientY };
      punteros.set(e.pointerId, actual);
      if (punteros.size >= 2 && pellizco) {
        const [a, b] = [...punteros.values()];
        const distancia = Math.hypot(a.x - b.x, a.y - b.y);
        estado.escala = Math.min(4, Math.max(1, pellizco.escala * distancia / pellizco.distancia));
      } else if (punteros.size === 1) {
        estado.x += actual.x - previo.x;
        estado.y += actual.y - previo.y;
      }
      pintar();
    };
    r.marco.onpointerup = r.marco.onpointercancel = (e) => {
      punteros.delete(e.pointerId);
      if (punteros.size < 2) pellizco = null;
    };
    r.zoom.oninput = () => {
      estado.escala = Number(r.zoom.value);
      pintar();
    };
    r.fondo.onkeydown = (e) => {
      if (e.key === 'Escape') cerrar(null);
    };
    r.cancelar.onclick = () => cerrar(null);
    r.usar.onclick = () => {
      const { W, H } = medidas();
      const total = estado.base * estado.escala;
      const sx = (estado.ancho * total / 2 - estado.x - W / 2) / total;
      const sy = (estado.alto * total / 2 - estado.y - H / 2) / total;
      const canvas = document.createElement('canvas');
      canvas.width = RECORTE_ANCHO;
      canvas.height = RECORTE_ALTO;
      canvas.getContext('2d').drawImage(r.img, sx, sy, W / total, H / total, 0, 0, RECORTE_ANCHO, RECORTE_ALTO);
      cerrar(canvas.toDataURL('image/jpeg', 0.82).split(',')[1]);
    };
  });
}

// Copia de la foto completa (sin recortar), achicada a 1800 px del lado
// más largo, para guardarla como "original" y poder re-encuadrar después.
function achicarOriginal(archivo) {
  return createImageBitmap(archivo).then((bitmap) => {
    try {
      const escala = Math.min(1, 1800 / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(bitmap.width * escala);
      canvas.height = Math.round(bitmap.height * escala);
      canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/jpeg', 0.85).split(',')[1];
    } finally { bitmap.close(); }
  });
}

function comprimirImagen(archivo, anchoMaximo, calidad) {
  return createImageBitmap(archivo).then((bitmap) => {
    try {
      const escala = Math.min(1, anchoMaximo / bitmap.width);
      const ancho = Math.round(bitmap.width * escala);
      const alto = Math.round(bitmap.height * escala);

      const canvas = document.createElement('canvas');
      canvas.width = ancho;
      canvas.height = alto;
      canvas.getContext('2d').drawImage(bitmap, 0, 0, ancho, alto);

      const dataUrl = canvas.toDataURL('image/jpeg', calidad);
      return dataUrl.split(',')[1];
    } finally { bitmap.close(); }
  });
}

// Para archivos que no son imagen (ej. PDF): no se pueden "comprimir" con
// canvas, se suben tal cual en base64.
function leerArchivoBase64(archivo) {
  return new Promise((resolve, reject) => {
    const lector = new FileReader();
    lector.onload = () => resolve(lector.result.split(',')[1]);
    lector.onerror = reject;
    lector.readAsDataURL(archivo);
  });
}

const botonesFotoComprobante = [btnFotoComprobante];
btnFotoComprobante.addEventListener('click', () => inputComprobante.click());

async function manejarCambioComprobante(input) {
  const archivo = input.files[0];
  if (!archivo) return;

  errorPago.textContent = '';

  const esPdf = archivo.type === 'application/pdf';
  const esImagen = archivo.type.startsWith('image/');
  if (!esPdf && !esImagen) {
    errorPago.textContent = 'El comprobante debe ser una foto o un PDF.';
    input.value = '';
    return;
  }

  marcarBotonesProcesando(botonesFotoComprobante, true, 'Procesando...');

  try {
    comprobantePendiente = esPdf
      ? await leerArchivoBase64(archivo)
      : await comprimirImagen(archivo, 1000, 0.7);
    comprobantePendienteTipo = esPdf ? 'application/pdf' : 'image/jpeg';
    comprobanteCargado.hidden = false;
  } catch (err) {
    errorPago.textContent = 'No se pudo procesar el comprobante. Intentá de nuevo.';
    comprobantePendiente = null;
    comprobantePendienteTipo = null;
  } finally {
    marcarBotonesProcesando(botonesFotoComprobante, false);
    input.value = '';
  }
}

inputComprobante.addEventListener('change', () => manejarCambioComprobante(inputComprobante));

// --- Informe de vehículo (todos los empleados) ---

function setEstadoSwitch(retirado) {
  opcionGuarderia.classList.toggle('activa', !retirado);
  opcionRetirado.classList.toggle('activa', retirado);
  switchRetiro.classList.toggle('retirado', retirado);
  grupoRetiro.hidden = !retirado;
  document.getElementById('fila-retirado').setAttribute('aria-checked', retirado ? 'true' : 'false');
  actualizarBotonInforme();
}

function actualizarBotonInforme() {
  if (!vehiculoActual || formInforme.hidden) return;
  const retirado = opcionRetirado.classList.contains('activa');
  const antesRetirado = String(vehiculoActual.estado || '').toLowerCase().includes('retirado');
  const cambio = eUbicacion.value !== String(vehiculoActual.ubicacion || '') ||
    retirado !== antesRetirado || (retirado && (
      eRetiradoPor.value.trim() !== String(vehiculoActual.retirado_por || '').trim() ||
      eFechaEgreso.value !== soloFecha(vehiculoActual.fecha_egreso)));
  formInforme.querySelector('button[type="submit"]').disabled = !cambio;
}

formInforme.addEventListener('input', actualizarBotonInforme);
formInforme.addEventListener('change', actualizarBotonInforme);

opcionGuarderia.addEventListener('click', () => setEstadoSwitch(false));
opcionRetirado.addEventListener('click', () => setEstadoSwitch(true));

const filaRetirado = document.getElementById('fila-retirado');
filaRetirado.addEventListener('click', () => {
  setEstadoSwitch(!opcionRetirado.classList.contains('activa'));
});

// Elige la opción de un <select> sin importar mayúsculas ("TALLER" →
// "Taller"). Si el dato guardado no está entre las opciones, lo agrega
// en vez de dejar el campo vacío: así guardar nunca borra lo que había.
function elegirOpcion(select, valor) {
  const v = String(valor == null ? '' : valor).trim();
  if (!v) {
    select.value = '';
    return;
  }
  const opcion = [...select.options].find((o) => o.value.toLowerCase() === v.toLowerCase());
  if (opcion) {
    select.value = opcion.value;
    return;
  }
  select.add(new Option(prolijo(v), v));
  select.value = v;
}

btnInforme.addEventListener('click', () => {
  if (!vehiculoActual) return;

  elegirOpcion(eUbicacion, vehiculoActual.ubicacion);
  document.getElementById('informe-resumen').textContent =
    [`Código ${vehiculoActual.codigo || ''}`, prolijo(vehiculoActual['dueño'] || ''), [vehiculoActual.marca, vehiculoActual.modelo].filter(Boolean).map(prolijo).join(' ')].filter(Boolean).join(' · ');

  const estaRetirado = String(vehiculoActual.estado || '').toLowerCase().includes('retirado');
  setEstadoSwitch(estaRetirado);
  eRetiradoPor.value = vehiculoActual.retirado_por || '';
  eFechaEgreso.value = soloFecha(vehiculoActual.fecha_egreso) || hoyLocal();

  renderizarAutorizados(vehiculoActual.autorizados, informeAutorizadosLista);
  renderizarServicios(vehiculoActual.servicios, informeServiciosLista);
  authNombre.value = '';
  authDni.value = '';
  errorAutorizado.textContent = '';

  informeSaldo.textContent = formatearMoneda(vehiculoActual.monto_adeudado);
  informeSaldo.classList.toggle('valor-rojo', (Number(vehiculoActual.monto_adeudado) || 0) > 0);
  renderizarPagos(vehiculoActual.pagos, informePagosLista, { eliminar: true });
  pagoMonto.value = '';
  comprobantePendiente = null;
  comprobantePendienteTipo = null;
  comprobanteCargado.hidden = true;
  errorPago.textContent = '';

  errorInforme.textContent = '';
  ficha.hidden = true;
  formInforme.hidden = false;
  actualizarBotonInforme();
  formInforme.scrollIntoView({ behavior: 'smooth', block: 'start' });
});

btnCancelarInforme.addEventListener('click', () => {
  formInforme.hidden = true;
  ficha.hidden = false;
});

function renderizarPagos(lista, contenedorUl, opciones) {
  contenedorUl.innerHTML = '';
  // Solo admin y guardería pueden eliminar, y solo desde el Informe del vehículo.
  const puedeEliminar = !!(opciones && opciones.eliminar) && puedeGestionarGuarderia(empleadoActual());
  (lista || []).forEach((p) => {
    const li = document.createElement('li');
    const enlace = '';
    li.innerHTML = `<div><span class="pago-fecha">${esc(formatearFecha(p.fecha))}</span><span class="pago-monto">${esc(formatearMoneda(p.monto))}</span></div>${enlace}`;
    if (/^sb-comprobante:[a-f0-9]{64}\/[a-f0-9-]{36}\.(pdf|jpg|png)$/.test(p.comprobante_url || '')) {
      const boton = document.createElement('button');
      boton.type = 'button';
      boton.textContent = 'Ver comprobante';
      boton.addEventListener('click', async () => {
        // Abrir dentro del click evita que el navegador bloquee la pestaña.
        const ventana = window.open('about:blank', '_blank');
        if (ventana) ventana.opener = null;
        boton.disabled = true;
        try {
          const resp = await apiFetch(API_COMPROBANTE_URL, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'ver', referencia: p.comprobante_url })
          });
          const datos = await resp.json();
          if (!resp.ok || !datos.url || !/^https:\/\//.test(datos.url)) {
            throw new Error(datos.error || 'No se pudo abrir el comprobante');
          }
          if (ventana) ventana.location.replace(datos.url);
          else mostrarToast('Permití las ventanas emergentes para ver el comprobante');
        } catch (err) {
          if (ventana) ventana.close();
          mostrarToast(err.message);
        } finally { boton.disabled = false; }
      });
      li.appendChild(boton);
    }
    if (puedeEliminar && p.id) {
      const eliminar = document.createElement('button');
      eliminar.type = 'button';
      eliminar.className = 'pago-eliminar';
      eliminar.setAttribute('aria-label', `Eliminar el pago de ${formatearMoneda(p.monto)}`);
      eliminar.innerHTML = '<svg class="icono-btn" aria-hidden="true" focusable="false"><use href="#i-basura" /></svg>';
      eliminar.addEventListener('click', () => anularPagoInforme(p, eliminar));
      li.appendChild(eliminar);
    }
    contenedorUl.appendChild(li);
  });
}

// Pone en pantalla el saldo y los pagos que devolvió el servidor.
function repintarPagosEnPantalla(v) {
  const saldo = Number(v.monto_adeudado) || 0;
  informeSaldo.textContent = formatearMoneda(saldo);
  informeSaldo.classList.toggle('valor-rojo', saldo > 0);
  renderizarPagos(v.pagos, informePagosLista, { eliminar: true });
  renderizarPagos(v.pagos, fPagosLista);
  document.getElementById('f-pagado').textContent = formatearMoneda(v.pagado);
  document.getElementById('f-fecha-ultimo-pago').textContent = formatearFecha(v.fecha_ultimo_pago);
  const estadoPagoEl = document.getElementById('f-estado-pago');
  estadoPagoEl.textContent = saldo > 0 ? `Debe ${formatearMoneda(saldo)}` : 'Al día';
  estadoPagoEl.className = 'dato-valor badge ' + (saldo > 0 ? 'badge-rojo' : 'badge-verde');
  const mensajeSaldo = `Hola ${prolijo(v['dueño'] || '')}, te recordamos que tenés un saldo pendiente de ${formatearMoneda(saldo)} por la guardería de ${nombreVehiculoCliente(v)} en ${window.MARCA.nombre}.`;
  const linkSaldo = saldo > 0 ? linkWhatsapp(v.telefono, mensajeSaldo) : '';
  btnWaSaldo.href = linkSaldo || '#';
  btnWaSaldo.hidden = !linkSaldo;
}

// Eliminar (anular) un pago cargado por error o duplicado. No se borra de la base:
// queda marcado como ANULADO con quién y cuándo, y el saldo se recalcula.
let anulandoPago = false;
async function anularPagoInforme(p, boton) {
  if (!vehiculoActual || anulandoPago) return;
  const confirmado = await confirmarAccion({
    titulo: '¿Eliminar este pago?',
    texto: `Pago de ${formatearMoneda(p.monto)} del ${formatearFecha(p.fecha)}. El saldo del vehículo se va a recalcular y la baja queda registrada en el historial.`,
    confirmar: 'Eliminar pago', peligro: true, mantener: true, icono: 'i-basura'
  });
  if (!confirmado) return;
  anulandoPago = true;
  boton.disabled = true;
  const codigo = vehiculoActual.codigo;
  const clave = `anularPago:${codigo}:${p.id}`;
  try {
    const operacionId = operacionPendiente(clave, String(p.id)).id;
    const resp = await apiFetch(API_ESCRIBIR_URL, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'anularPago', codigo, operacionId, pagoId: p.id })
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || data.error || !data.vehiculo) {
      if (resp.status === 404) olvidarOperacion(clave);
      throw new Error(data.error || 'No se pudo eliminar el pago. Volvé a intentar.');
    }
    olvidarOperacion(clave);
    // Si el servidor no manda el historial, se conserva el que ya estaba en pantalla.
    vehiculoActual = { ...vehiculoActual, ...data.vehiculo };
    repintarPagosEnPantalla(vehiculoActual);
    mostrarToast('Pago eliminado');
    cargarRecientes();
  } catch (err) {
    mostrarToast(err.message || 'No se pudo eliminar el pago. Volvé a intentar.');
  } finally {
    anulandoPago = false;
    boton.disabled = false;
  }
}

btnAgregarPago.addEventListener('click', async () => {
  if (!vehiculoActual) return;

  const monto = Math.round(valorMonedaComoNumero(pagoMonto) * 100) / 100;
  errorPago.textContent = '';

  if (!Number.isFinite(monto) || monto <= 0 || monto > 1000000000) {
    errorPago.textContent = 'Ingresá un monto válido';
    return;
  }

  btnAgregarPago.disabled = true;

  try {
    const codigo = vehiculoActual.codigo;
    const comprobante = comprobantePendiente;
    const tipo = comprobante ? comprobantePendienteTipo : undefined;
    // El contenido no se guarda en sessionStorage; su huella identifica el
    // mismo pago en los reintentos, incluso si se vuelve a elegir el archivo.
    const hash = comprobante ? Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',
      new TextEncoder().encode(comprobante))), (b) => b.toString(16).padStart(2, '0')).join('') : '';
    const firma = JSON.stringify([(empleadoActual() || {}).usuario, codigo, monto, tipo, hash]);
    const operacionId = operacionPendiente('pago', firma).id;
    if (comprobante) {
      const binario = Uint8Array.from(atob(comprobante), (c) => c.charCodeAt(0));
      const preparar = await apiFetch(API_COMPROBANTE_URL, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'preparar', codigo, operacionId, tipo, tamano: binario.length })
      });
      const subida = await preparar.json();
      if (!preparar.ok || subida.error) throw new Error(subida.error || 'No se pudo preparar el comprobante');
      if (!subida.yaSubido && !subida.confirmada) {
        const archivo = await window.fetch(subida.url, {
          method: 'PUT', headers: { 'Content-Type': tipo }, body: binario,
          signal: AbortSignal.timeout(60000)
        });
        if (!archivo.ok) throw new Error('No se pudo confirmar la subida del comprobante. Volvé a intentar.');
      }
    }
    const resp = await apiFetch(API_ESCRIBIR_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'agregarPago',
        codigo, operacionId, monto,
        comprobanteTipo: tipo
      })
    });
    const data = await resp.json();

    if (!resp.ok || data.error) {
      errorPago.textContent = data.error || 'No se pudo confirmar el pago. Volvé a intentar.';
      return;
    }

    olvidarOperacion('pago');
    vehiculoActual = data.vehiculo;
    informeSaldo.textContent = formatearMoneda(data.vehiculo.monto_adeudado);
    renderizarPagos(data.vehiculo.pagos, informePagosLista, { eliminar: true });
    renderizarPagos(data.vehiculo.pagos, fPagosLista);
    pagoMonto.value = '';
    comprobantePendiente = null;
    comprobantePendienteTipo = null;
    comprobanteCargado.hidden = true;
    mostrarToast('Pago registrado');
    cargarRecientes();
  } catch (err) {
    errorPago.textContent = err.message || 'No se pudo confirmar el pago. Volvé a intentar.';
  } finally {
    btnAgregarPago.disabled = false;
  }
});

function renderizarAutorizados(lista, contenedorUl) {
  contenedorUl.innerHTML = '';
  (lista || []).forEach((a) => {
    const li = document.createElement('li');
    li.innerHTML = `${esc(a.nombre || '-')}${a.dni ? `<span class="autorizado-dni">DNI ${esc(a.dni)}</span>` : ''}`;
    contenedorUl.appendChild(li);
  });
}

function operacionPendiente(clave, firma) {
  let anterior = null;
  try { anterior = JSON.parse(sessionStorage.getItem(`operacion:${clave}`)); } catch (_) {}
  if (anterior && anterior.firma === firma && anterior.id) return anterior;
  const nueva = { firma, id: crypto.randomUUID() };
  try { sessionStorage.setItem(`operacion:${clave}`, JSON.stringify(nueva)); } catch (_) {}
  return nueva;
}

function olvidarOperacion(clave) {
  try { sessionStorage.removeItem(`operacion:${clave}`); } catch (_) {}
}

btnAgregarAutorizado.addEventListener('click', async () => {
  if (!vehiculoActual) return;

  const nombre = authNombre.value.trim();
  const dni = authDni.value.trim();
  errorAutorizado.textContent = '';

  if (!nombre) {
    errorAutorizado.textContent = 'Falta el nombre';
    return;
  }

  iniciarCarga(btnAgregarAutorizado, 'Agregando...');
  const firma = JSON.stringify([vehiculoActual.codigo, nombre, dni]);
  const pendiente = operacionPendiente('autorizado', firma);

  try {
    const resp = await apiFetch(API_ESCRIBIR_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'agregarAutorizado',
        codigo: vehiculoActual.codigo,
        operacionId: pendiente.id,
        nombre: nombre,
        dni: dni
      })
    });
    const data = await resp.json();

    if (data.error) {
      if (resp.status < 500) olvidarOperacion('autorizado');
      errorAutorizado.textContent = data.error;
      return;
    }

    olvidarOperacion('autorizado');
    vehiculoActual = data.vehiculo;
    renderizarAutorizados(data.vehiculo.autorizados, informeAutorizadosLista);
    renderizarAutorizados(data.vehiculo.autorizados, fAutorizadosLista);
    authNombre.value = '';
    authDni.value = '';
    mostrarToast('Autorizado agregado');
    cargarRecientes();
  } catch (err) {
    errorAutorizado.textContent = 'No se pudo conectar. Revisá tu conexión e intentá de nuevo.';
  } finally {
    terminarCarga(btnAgregarAutorizado);
  }
});

function renderizarServicios(lista, contenedorUl) {
  contenedorUl.innerHTML = '';
  (lista || []).forEach((s) => {
    const li = document.createElement('li');
    li.innerHTML = `<span class="servicio-fecha">${esc(formatearFecha(s.fecha))}</span><span class="servicio-descripcion">${esc(s.descripcion || '-')}</span>`;
    contenedorUl.appendChild(li);
  });
}

btnAgregarServicio.addEventListener('click', async () => {
  if (!vehiculoActual) return;

  const descripcion = servicioDescripcion.value.trim();
  errorServicio.textContent = '';

  if (!descripcion) {
    errorServicio.textContent = 'Falta la descripción';
    return;
  }

  iniciarCarga(btnAgregarServicio, 'Agregando...');
  const firma = JSON.stringify([vehiculoActual.codigo, descripcion]);
  const pendiente = operacionPendiente('servicio', firma);

  try {
    const resp = await apiFetch(API_ESCRIBIR_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'agregarServicio',
        codigo: vehiculoActual.codigo,
        operacionId: pendiente.id,
        descripcion: descripcion
      })
    });
    const data = await resp.json();

    if (data.error) {
      if (resp.status < 500) olvidarOperacion('servicio');
      errorServicio.textContent = data.error;
      return;
    }

    olvidarOperacion('servicio');
    vehiculoActual = data.vehiculo;
    renderizarServicios(data.vehiculo.servicios, informeServiciosLista);
    renderizarServicios(data.vehiculo.servicios, fServiciosLista);
    servicioDescripcion.value = '';
    mostrarToast('Servicio agregado');
    cargarRecientes();
  } catch (err) {
    errorServicio.textContent = 'No se pudo conectar. Revisá tu conexión e intentá de nuevo.';
  } finally {
    terminarCarga(btnAgregarServicio);
  }
});

formInforme.addEventListener('submit', async (e) => {
  e.preventDefault();
  errorInforme.textContent = '';

  const btnGuardarInforme = formInforme.querySelector('button[type="submit"]');
  iniciarCarga(btnGuardarInforme, 'Guardando...');

  const retirado = opcionRetirado.classList.contains('activa');
  const estabaRetirado = String(vehiculoActual.estado || '').toLowerCase().includes('retirado');
  const vuelve = !retirado && estabaRetirado;

  const payload = {
    action: 'guardar',
    codigo: vehiculoActual.codigo,
    usuario: (empleadoActual() || {}).nombre || '',
    ubicacion: eUbicacion.value,
    estado: retirado ? 'retirado' : 'en guarderia',
    retirado_por: retirado ? eRetiradoPor.value.trim() : '',
    fecha_egreso: retirado ? eFechaEgreso.value : ''
  };

  if (vuelve) {
    payload.fecha_ingreso = hoyLocal();
  }

  const firma = JSON.stringify([payload.codigo, payload.ubicacion, payload.estado,
    payload.retirado_por, payload.fecha_egreso, payload.fecha_ingreso || '']);
  payload.operacionId = operacionPendiente('informe', firma).id;

  try {
    const resp = await apiFetch(API_ESCRIBIR_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await resp.json();

    if (data.error) {
      if (resp.status < 500) olvidarOperacion('informe');
      errorInforme.textContent = data.error;
      return;
    }

    olvidarOperacion('informe');
    formInforme.hidden = true;
    mostrarFicha(data.vehiculo, { push: false });
    history.replaceState({ vista: 'ficha', datos: data.vehiculo }, '');
    mostrarToast('Informe guardado');
    cargarRecientes();
  } catch (err) {
    errorInforme.textContent = 'No se pudo conectar. Revisá tu conexión e intentá de nuevo.';
  } finally {
    terminarCarga(btnGuardarInforme);
  }
});

// --- Editar datos (solo admin) ---

btnEditarAdmin.addEventListener('click', () => {
  if (!vehiculoActual) return;

  aDueno.value = vehiculoActual['dueño'] || '';
  aTelefono.value = vehiculoActual.telefono || '';
  aMarca.value = vehiculoActual.marca || '';
  aModelo.value = vehiculoActual.modelo || '';
  aColor.value = vehiculoActual.color || '';
  elegirOpcion(aTipo, vehiculoActual.tipo);
  aChasis.value = vehiculoActual.chasis || '';
  aObservaciones.value = vehiculoActual.observaciones || '';
  elegirOpcion(aModo, vehiculoActual.modo);
  aFechaInicio.value = soloFecha(vehiculoActual.fecha_inicio);
  aFechaFin.value = soloFecha(vehiculoActual.fecha_fin);
  aValor.value = vehiculoActual.valor ? formatearMoneda(vehiculoActual.valor) : '';

  errorAdmin.textContent = '';
  ficha.hidden = true;
  formEditarAdmin.hidden = false;
  formEditarAdmin.scrollIntoView({ behavior: 'smooth', block: 'start' });
});

btnCancelarAdmin.addEventListener('click', () => {
  formEditarAdmin.hidden = true;
  ficha.hidden = false;
});

formEditarAdmin.addEventListener('submit', async (e) => {
  e.preventDefault();
  errorAdmin.textContent = '';

  const btnGuardarAdmin = formEditarAdmin.querySelector('button[type="submit"]');
  btnGuardarAdmin.disabled = true;
  textoBoton(btnGuardarAdmin, 'Guardando...');

  const empleado = empleadoActual() || {};
  const payload = {
    action: 'editarDatosAdmin',
    codigo: vehiculoActual.codigo,
    usuario: empleado.nombre || '',
    usuarioLogin: empleado.usuario || '',
    'dueño': aDueno.value.trim(),
    telefono: aTelefono.value.trim(),
    marca: aMarca.value.trim(),
    modelo: aModelo.value.trim(),
    color: aColor.value.trim(),
    tipo: aTipo.value,
    chasis: aChasis.value.trim(),
    observaciones: aObservaciones.value.trim(),
    modo: aModo.value,
    fecha_inicio: aFechaInicio.value,
    fecha_fin: aFechaFin.value,
    valor: valorMonedaComoNumero(aValor)
  };

  try {
    payload.operacionId = operacionPendiente('edicion', JSON.stringify(payload)).id;
    const resp = await apiFetch(API_ESCRIBIR_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await resp.json();

    if (!resp.ok || data.error) {
      errorAdmin.textContent = data.error || 'No se pudo confirmar el guardado. Volvé a intentar.';
      return;
    }

    olvidarOperacion('edicion');
    formEditarAdmin.hidden = true;
    mostrarFicha(data.vehiculo, { push: false });
    history.replaceState({ vista: 'ficha', datos: data.vehiculo }, '');
    mostrarToast('Datos actualizados');
    cargarRecientes();
  } catch (err) {
    errorAdmin.textContent = err.message || 'No se pudo confirmar el guardado. Volvé a intentar.';
  } finally {
    btnGuardarAdmin.disabled = false;
    textoBoton(btnGuardarAdmin, 'Guardar cambios');
  }
});

// Arma un link de WhatsApp con el mensaje ya escrito (el empleado lo revisa
// y lo manda a mano) — no manda nada solo. Limpia el teléfono de espacios,
// guiones, paréntesis y "+" para que quede solo números, como pide wa.me.
// Los datos suelen venir en MAYÚSCULAS ("BUSSOLO MATIAS"):
// para mostrarlos se pasan a "Bussolo Matias". Solo cambia cómo se ve,
// no lo que está guardado. Si el texto ya tiene minúsculas se respeta tal
// cual; siglas sin vocales o con números (RZR, XP1000, 4X4) y letras
// sueltas quedan en mayúscula.
// Cómo se nombra el vehículo en los mensajes al cliente: "tu Polaris RZR".
function nombreVehiculoCliente(v) {
  const texto = [v.marca, v.modelo].filter(Boolean).map(prolijo).join(' ').trim();
  return texto ? `tu ${texto}` : (v.tipo ? `tu ${v.tipo}` : 'tu vehículo');
}

const fotosPrivadas = new Map();
async function cargarFotoVehiculo(imagen, codigo, referencia, temporal = false) {
  const marca = `${temporal ? "temporal:" : ""}${codigo}:${referencia}`;
  imagen.dataset.fotoReferencia = marca;
  if (!String(referencia).startsWith('sb-foto:')) { imagen.src = referencia; return; }
  imagen.removeAttribute('src');
  const clave = `${(empleadoActual() || {}).token}:${marca}`;
  try {
    for (const [k, entrada] of fotosPrivadas) {
      if (entrada.vence <= Date.now()) fotosPrivadas.delete(k);
    }
    let cache = fotosPrivadas.get(clave);
    if (!cache || cache.vence <= Date.now()) {
      const promesa = (async () => {
        const resp = await apiFetch(API_FOTO_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'ver', codigo, ...(temporal ? { temporal: true } : {}) }) });
        const data = await resp.json();
        if (!resp.ok || data.error || !data.url) throw new Error(data.error || 'No se pudo cargar la foto');
        return data.url;
      })();
      cache = { promesa, vence: Date.now() + 9 * 60 * 1000 };
      // Evitar que una jornada larga acumule enlaces de todas las fichas abiertas.
      if (fotosPrivadas.size >= 100) fotosPrivadas.delete(fotosPrivadas.keys().next().value);
      fotosPrivadas.set(clave, cache);
    }
    const url = await cache.promesa;
    if (imagen.dataset.fotoReferencia === marca) imagen.src = url;
  } catch (_) {
    fotosPrivadas.delete(clave);
    if (imagen.dataset.fotoReferencia === marca && imagen.onerror) imagen.onerror();
  }
}

function pintarFicha(v) {
  vehiculoActual = v;

  if (v.foto_url) {
    // Si la foto no carga (sin conexión, link vencido, etc.) se muestra el
    // ícono de la marca como si no tuviera foto, en vez de un hueco.
    fFoto.onerror = () => {
      fFoto.hidden = true;
      parFoto.hidden = false;
      const icono = document.getElementById('f-icono');
      if (!icono.firstChild) icono.appendChild(crearFotoMarca(v.marca, v.tipo));
    };
    cargarFotoVehiculo(fFoto, v.codigo, v.foto_url);
    fFoto.hidden = false;
    parFoto.hidden = true;
  } else {
    fFoto.onerror = null;
    fFoto.dataset.fotoReferencia = '';
    fFoto.hidden = true;
    fFoto.src = '';
    parFoto.hidden = false;
  }

  // Sin foto: el ícono de la marca va grande a la derecha del código,
  // asomando por el borde y pasando por detrás de los grupos.
  const fIcono = document.getElementById('f-icono');
  fIcono.innerHTML = '';
  if (!v.foto_url) fIcono.appendChild(crearFotoMarca(v.marca, v.tipo));

  btnEditarAdmin.hidden = !puedeGestionarGuarderia(empleadoActual());

  renderizarAutorizados(v.autorizados, fAutorizadosLista);

  document.getElementById('f-codigo').textContent = v.codigo || '-';
  document.getElementById('f-dueno').textContent = prolijo(v['dueño']) || '-';
  const telEl = document.getElementById('f-telefono');
  telEl.textContent = v.telefono || '-';
  const linkTel = linkWhatsapp(v.telefono, `Hola ${prolijo(v['dueño'] || '')}, te escribimos de ${window.MARCA.nombre}.`);
  if (linkTel) telEl.href = linkTel;
  else telEl.removeAttribute('href');
  document.getElementById('f-resumen').textContent =
    [[v.marca, v.modelo].filter(Boolean).map(prolijo).join(' '), v.tipo].filter(Boolean).join(' · ');
  document.getElementById('f-marca').textContent = prolijo(v.marca) || '-';
  document.getElementById('f-modelo').textContent = prolijo(v.modelo) || '-';
  document.getElementById('f-color').textContent = prolijo(v.color) || '-';
  document.getElementById('f-tipo').textContent = v.tipo || '-';
  document.getElementById('f-chasis').textContent = v.chasis || '-';
  document.getElementById('f-ubicacion').textContent = prolijo(v.ubicacion) || '-';

  const estadoEl = document.getElementById('f-estado');
  const estaRetiradoBadge = String(v.estado || '').toLowerCase().includes('retirado');
  estadoEl.textContent = estaRetiradoBadge ? 'Retirado' : 'En guardería';
  estadoEl.className = 'dato-valor badge ' + (estaRetiradoBadge ? 'badge-verde' : 'badge-celeste');

  document.getElementById('f-fecha-ingreso').textContent = formatearFecha(v.fecha_ingreso);
  document.getElementById('f-retirado-por').textContent = prolijo(v.retirado_por) || '-';
  document.getElementById('f-fecha-egreso').textContent = formatearFecha(v.fecha_egreso);
  document.getElementById('fila-retirado-por').hidden = !estaRetiradoBadge;
  document.getElementById('fila-fecha-egreso').hidden = !estaRetiradoBadge;

  document.getElementById('f-observaciones').textContent = v.observaciones || '';
  document.getElementById('fila-observaciones').hidden = !v.observaciones;
  renderizarServicios(v.servicios, fServiciosLista);

  document.getElementById('f-modo').textContent = v.modo || '-';
  document.getElementById('f-fecha-inicio').textContent = formatearFecha(v.fecha_inicio);
  document.getElementById('f-fecha-fin').textContent = formatearFecha(v.fecha_fin);
  document.getElementById('f-valor').textContent = formatearMoneda(v.valor);
  document.getElementById('f-pagado').textContent = formatearMoneda(v.pagado);
  document.getElementById('f-fecha-ultimo-pago').textContent = formatearFecha(v.fecha_ultimo_pago);
  renderizarPagos(v.pagos, fPagosLista);
  pintarHistorial(v);

  const estadoPagoEl = document.getElementById('f-estado-pago');
  const saldo = Number(v.monto_adeudado) || 0;
  estadoPagoEl.textContent = saldo > 0 ? `Debe ${formatearMoneda(saldo)}` : 'Al día';
  estadoPagoEl.className = 'dato-valor badge ' + (saldo > 0 ? 'badge-rojo' : 'badge-verde');

  const mensajeRetiro = `Hola ${prolijo(v['dueño'] || '')}, te confirmamos que ${prolijo(v.retirado_por) || 'alguien'} retiró ${nombreVehiculoCliente(v)} de ${window.MARCA.nombre}. Recordá que la guardería cierra a las ${window.MARCA.horarioCierre}.`;
  const linkRetiro = estaRetiradoBadge ? linkWhatsapp(v.telefono, mensajeRetiro) : '';
  btnWaRetiro.href = linkRetiro || '#';
  btnWaRetiro.hidden = !linkRetiro;

  const mensajeSaldo = `Hola ${prolijo(v['dueño'] || '')}, te recordamos que tenés un saldo pendiente de ${formatearMoneda(saldo)} por la guardería de ${nombreVehiculoCliente(v)} en ${window.MARCA.nombre}.`;
  const linkSaldo = saldo > 0 ? linkWhatsapp(v.telefono, mensajeSaldo) : '';
  btnWaSaldo.href = linkSaldo || '#';
  btnWaSaldo.hidden = !linkSaldo;
}

// --- Historial del vehículo ---
// Por ahora se arma con lo que ya trae la ficha (ingreso, retiro, contrato,
// pagos y servicios). Si algún día la API manda v.historial (una lista de
// movimientos ya registrados), se usa esa directamente.
const ICONOS_HISTORIAL = { ingreso: 'i-casa', retiro: 'i-salir', pago: 'i-cobros', servicio: 'i-informe', contrato: 'i-reloj' };
let historialActual = [];

function claveFechaHistorial(valor) {
  if (!valor) return '';
  const t = String(valor).trim();
  const dmy = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(t);
  if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t;
  const d = new Date(t);
  if (isNaN(d.getTime())) return '';
  const dos = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}T${dos(d.getHours())}:${dos(d.getMinutes())}`;
}

function armarHistorial(v) {
  const eventos = [];
  const sumar = (tipo, fecha, titulo, detalle, monto) => {
    const clave = claveFechaHistorial(fecha);
    if (clave) eventos.push({ tipo, clave, fecha, titulo, detalle: detalle || '', monto });
  };
  if (Array.isArray(v.historial)) {
    v.historial.forEach((e) => sumar(ICONOS_HISTORIAL[e.tipo] ? e.tipo : 'servicio', e.fecha,
      e.titulo || '', [e.detalle, e.empleado && `cargó ${prolijo(e.empleado)}`].filter(Boolean).join(' · '), e.monto));
  } else {
    sumar('ingreso', v.fecha_ingreso, 'Ingresó a la guardería', v.ubicacion ? `Ubicación: ${prolijo(v.ubicacion)}` : '');
    if (String(v.estado || '').toLowerCase().includes('retirado')) {
      sumar('retiro', v.fecha_egreso, 'Retirado', v.retirado_por ? `Lo retiró ${prolijo(v.retirado_por)}` : '');
    }
    if (v.fecha_inicio) {
      sumar('contrato', v.fecha_inicio, v.modo ? `Contrato ${String(v.modo).toLowerCase()}` : 'Contrato',
        v.fecha_fin ? `Hasta ${formatearFecha(v.fecha_fin)}` : '');
    }
    (v.pagos || []).forEach((p) => sumar('pago', p.fecha, 'Pago', p.comprobante_url ? 'Con comprobante' : '', p.monto));
    (v.servicios || []).forEach((sv) => sumar('servicio', sv.fecha, sv.descripcion || 'Servicio', ''));
  }
  // Más nuevo arriba; si caen el mismo día, el orden de carga se respeta.
  return eventos.map((e, i) => ({ ...e, i })).sort((a, b) => (a.clave < b.clave ? 1 : a.clave > b.clave ? -1 : a.i - b.i));
}

function itemHistorial(e) {
  const li = document.createElement('li');
  li.className = `historial-item historial-${e.tipo}`;
  const monto = e.monto != null && e.monto !== '' ? ` <span class="historial-monto">${esc(formatearMoneda(e.monto))}</span>` : '';
  li.innerHTML = `<span class="historial-punto"><svg aria-hidden="true"><use href="#${ICONOS_HISTORIAL[e.tipo]}" /></svg></span>` +
    `<div class="historial-texto"><strong>${esc(e.titulo)}${monto}</strong>` +
    (e.detalle ? `<span>${esc(e.detalle)}</span>` : '') +
    `<time>${esc(formatearFecha(e.fecha))}</time></div>`;
  return li;
}

function pintarHistorial(v) {
  historialActual = armarHistorial(v);
  const lista = document.getElementById('f-historial-lista');
  lista.innerHTML = '';
  historialActual.slice(0, 3).forEach((e) => lista.appendChild(itemHistorial(e)));
  const total = historialActual.length;
  document.getElementById('historial-cantidad').textContent = total ? `${total} ${total === 1 ? 'movimiento' : 'movimientos'}` : '';
  document.getElementById('historial-mas').textContent = total > 3 ? `+${total - 3}` : '';
  document.getElementById('btn-historial').hidden = total <= 3;
  document.getElementById('historial-sub').textContent =
    [v.codigo, [v.marca, v.modelo].filter(Boolean).map(prolijo).join(' ')].filter(Boolean).join(' · ') +
    (v.fecha_ingreso ? ` · desde ${formatearFecha(v.fecha_ingreso)}` : '');
}

function pintarHistorialCompleto(filtro) {
  const cont = document.getElementById('historial-completo');
  cont.innerHTML = '';
  const lista = historialActual.filter((e) => filtro === 'todo' || e.tipo === filtro ||
    (filtro === 'movimiento' && (e.tipo === 'ingreso' || e.tipo === 'retiro')));
  if (!lista.length) {
    cont.innerHTML = '<p class="historial-vacio">No hay movimientos de este tipo.</p>';
    return;
  }
  let mes = '';
  let ul = null;
  lista.forEach((e) => {
    const clave = e.clave.slice(0, 7);
    if (clave !== mes) {
      mes = clave;
      const titulo = document.createElement('h3');
      titulo.className = 'historial-mes';
      titulo.textContent = nombreMes(clave, true);
      ul = document.createElement('ul');
      ul.className = 'historial-lista';
      cont.append(titulo, ul);
    }
    ul.appendChild(itemHistorial(e));
  });
}

document.getElementById('btn-historial').addEventListener('click', (ev) => {
  document.querySelectorAll('#historial-filtros button').forEach((b) => b.classList.toggle('activo', b.dataset.filtro === 'todo'));
  pintarHistorialCompleto('todo');
  const hoja = document.getElementById('hoja-historial');
  abrirHoja(hoja, ev.currentTarget);
  hoja.scrollTop = 0;
});

document.getElementById('historial-filtros').addEventListener('click', (ev) => {
  const boton = ev.target.closest('button[data-filtro]');
  if (!boton) return;
  document.querySelectorAll('#historial-filtros button').forEach((b) => b.classList.toggle('activo', b === boton));
  pintarHistorialCompleto(boton.dataset.filtro);
});

// --- Navegación (atrás del navegador / gesto de deslizar) ---

let vistaProfundidad = 'buscar';

function mostrarFicha(v, opciones) {
  ocultarCobros();
  opciones = opciones || {};
  // Si había una ficha desplegada inline en los resultados, se devuelve
  // #detalle-vehiculo a su lugar de siempre antes de usarla acá — los
  // dos modos comparten el mismo elemento, nunca se usan a la vez.
  restaurarDetalleASuLugar();
  pintarFicha(v);
  detalleVehiculo.hidden = false;
  ficha.hidden = false;
  formInforme.hidden = true;
  formEditarAdmin.hidden = true;
  resultadosLista.hidden = true;
  detalleTemporal.hidden = true;
  temporalesLista.hidden = true;

  if (opciones.push !== false) {
    history.pushState({ vista: 'ficha', datos: v }, '');
  }
  vistaProfundidad = 'ficha';
}

function volverABuscar() {
  ocultarCobros();
  ficha.hidden = true;
  formInforme.hidden = true;
  formEditarAdmin.hidden = true;
  resultadosLista.hidden = true;
  detalleTemporal.hidden = true;
  temporalesLista.hidden = true;
  errorFicha.textContent = '';
  inputBusqueda.value = '';
  vehiculoActual = null;
  cargarRecientes();
}

btnVolverBuscar.addEventListener('click', () => {
  history.back();
});

window.addEventListener('popstate', (e) => {
  if (!empleadoActual()) {
    mostrarVista('login');
    return;
  }
  const estado = e.state;

  if (estado && estado.vista === 'resultados') {
    mostrarResultados(estado.datos, { push: false });
  } else if (estado && estado.vista === 'ficha') {
    mostrarFicha(estado.datos, { push: false });
  } else if (estado && estado.vista === 'temporales') {
    mostrarListaTemporales((ultimosTemporales || estado.datos).filter((v) => !temporalesFinalizados.has(v.codigo)), { push: false });
  } else if (estado && estado.vista === 'ficha-temporal') {
    if (temporalesFinalizados.has(estado.datos.codigo)) cargarYMostrarTemporales({ push: false });
    else mostrarFichaTemporal((ultimosTemporales || []).find((v) => v.codigo === estado.datos.codigo) || estado.datos, { push: false });
  } else if (estado && estado.vista === 'cobros') {
    mostrarCobros(estado.datos, { push: false });
  } else if (estado && estado.vista === 'stats') {
    mostrarStats(estado.datos, { push: false });
  } else {
    vistaProfundidad = 'buscar';
    volverABuscar();
  }
});

document.querySelectorAll('svg.icono-btn').forEach((svg) => {
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
});

// --- Tema claro/oscuro ---

const CLAVE_TEMA = 'tema-preferido';
const btnTema = document.getElementById('btn-tema');
const iconoTema = document.getElementById('icono-tema');

function temaSistemaOscuro() {
  return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
}

function temaEfectivo() {
  let guardado = null;
  try {
    guardado = localStorage.getItem(CLAVE_TEMA);
  } catch (err) {}
  if (guardado === 'claro' || guardado === 'oscuro') return guardado;
  return temaSistemaOscuro() ? 'oscuro' : 'claro';
}

function actualizarIconoTema() {
  const oscuro = temaEfectivo() === 'oscuro';
  iconoTema.setAttribute('href', oscuro ? '#i-sol' : '#i-luna');
  const textoTema = document.getElementById('texto-tema');
  if (textoTema) textoTema.textContent = oscuro ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro';
}

actualizarIconoTema();

btnTema.addEventListener('click', () => {
  const nuevo = temaEfectivo() === 'oscuro' ? 'claro' : 'oscuro';
  try {
    localStorage.setItem(CLAVE_TEMA, nuevo);
  } catch (err) {}
  document.documentElement.setAttribute('data-tema', nuevo);
  actualizarIconoTema();
});

// --- Barra Editar / Informe de la ficha: cuando queda pegada arriba de
// la barra de abajo, se le pone un fondo que baja hasta el borde de la
// pantalla, para que no se vea el texto de la ficha pasando por el
// hueco entre las dos barras.
function marcarBarrasPegadas() {
  document.querySelectorAll('.ficha:not(form) > .barra-acciones').forEach((barra) => {
    if (barra.offsetParent === null) return;
    const bottom = parseFloat(getComputedStyle(barra).bottom) || 0;
    const r = barra.getBoundingClientRect();
    barra.classList.toggle('pegada', Math.abs(r.bottom - (window.innerHeight - bottom)) < 2);
  });
}

window.addEventListener('scroll', marcarBarrasPegadas, { passive: true });
window.addEventListener('resize', marcarBarrasPegadas);
new MutationObserver(() => requestAnimationFrame(marcarBarrasPegadas))
  .observe(document.getElementById('vista-ficha'), { subtree: true, attributes: true, attributeFilter: ['hidden'] });

// --- Eliminar (dar de baja) un vehículo: solo admin, desde Editar datos ---
// Pide confirmación con un botón que hay que mantener apretado ~2
// segundos: un toque sin querer nunca borra nada.
const confirmarBaja = document.getElementById('confirmar-baja');
const btnMantenerBaja = document.getElementById('btn-mantener-baja');
const textoMantenerBaja = btnMantenerBaja.querySelector('.btn-mantener-texto');
const errorBaja = document.getElementById('error-baja');
const DURACION_MANTENER = 1800;
let mantenerInicio = 0;
let mantenerFrame = 0;
let eliminando = false;

function ponerTextoMantener(texto) {
  textoMantenerBaja.textContent = texto;
  btnMantenerBaja.dataset.texto = texto;
}

function abrirConfirmarBaja() {
  if (!vehiculoActual) return;
  document.getElementById('confirmar-baja-codigo').textContent = vehiculoActual.codigo || '';
  const quien = [prolijo(vehiculoActual['dueño'] || ''), [vehiculoActual.marca, vehiculoActual.modelo].filter(Boolean).map(prolijo).join(' ')].filter(Boolean).join(' · ');
  document.getElementById('confirmar-baja-texto').textContent =
    `${quien ? quien + '. ' : ''}Deja de aparecer en la app. Queda guardado en el registro de bajas y sus pagos siguen contando en las estadísticas.`;
  errorBaja.textContent = '';
  eliminando = false;
  reiniciarMantener(false);
  ponerTextoMantener('Mantené apretado para eliminar');
  btnMantenerBaja.disabled = false;
  confirmarBaja.hidden = false;
  document.documentElement.classList.add('hoja-modal');
  requestAnimationFrame(() => confirmarBaja.classList.add('visible'));
}

function cerrarConfirmarBaja() {
  if (eliminando) return;
  cancelarAnimationFrame();
  confirmarBaja.classList.remove('visible');
  setTimeout(() => { confirmarBaja.hidden = true; }, 200);
  if (hojaFondo.hidden) document.documentElement.classList.remove('hoja-modal');
}

function cancelarAnimationFrame() {
  if (mantenerFrame) cancelAnimationFrame(mantenerFrame);
  mantenerFrame = 0;
}

function reiniciarMantener(animado) {
  cancelarAnimationFrame();
  mantenerInicio = 0;
  btnMantenerBaja.classList.toggle('volviendo', !!animado);
  btnMantenerBaja.style.setProperty('--progreso', '0');
}

function empezarMantener(e) {
  if (eliminando || btnMantenerBaja.disabled) return;
  if (e && e.type === 'pointerdown') {
    e.preventDefault();
    try { btnMantenerBaja.setPointerCapture(e.pointerId); } catch (err) {}
  }
  btnMantenerBaja.classList.remove('volviendo');
  mantenerInicio = performance.now();
  const paso = (ahora) => {
    const progreso = Math.min(1, (ahora - mantenerInicio) / DURACION_MANTENER);
    btnMantenerBaja.style.setProperty('--progreso', progreso.toFixed(3));
    if (progreso >= 1) {
      mantenerFrame = 0;
      if (navigator.vibrate) navigator.vibrate(30);
      eliminarVehiculoActual();
      return;
    }
    mantenerFrame = requestAnimationFrame(paso);
  };
  mantenerFrame = requestAnimationFrame(paso);
}

function soltarMantener() {
  if (eliminando || !mantenerInicio) return;
  reiniciarMantener(true);
}

btnMantenerBaja.addEventListener('pointerdown', empezarMantener);
['pointerup', 'pointercancel', 'lostpointercapture'].forEach((ev) => btnMantenerBaja.addEventListener(ev, soltarMantener));
btnMantenerBaja.addEventListener('contextmenu', (e) => e.preventDefault());
btnMantenerBaja.addEventListener('keydown', (e) => {
  if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
    e.preventDefault();
    empezarMantener();
  }
});
btnMantenerBaja.addEventListener('keyup', (e) => {
  if (e.key === ' ' || e.key === 'Enter') soltarMantener();
});

document.getElementById('btn-eliminar-vehiculo').addEventListener('click', abrirConfirmarBaja);
document.getElementById('btn-cancelar-baja').addEventListener('click', cerrarConfirmarBaja);
confirmarBaja.addEventListener('click', (e) => {
  if (e.target === confirmarBaja) cerrarConfirmarBaja();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !confirmarBaja.hidden) cerrarConfirmarBaja();
});

async function eliminarVehiculoActual() {
  if (!vehiculoActual || eliminando) return;
  eliminando = true;
  btnMantenerBaja.disabled = true;
  ponerTextoMantener('Eliminando...');
  errorBaja.textContent = '';
  const codigo = vehiculoActual.codigo;
  const empleado = empleadoActual() || {};

  try {
    const operacionId = operacionPendiente(`baja:${codigo}`, codigo).id;
    const resp = await apiFetch(API_ESCRIBIR_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'eliminarVehiculo',
        operacionId,
        codigo: codigo,
        usuario: empleado.nombre || '',
        usuarioLogin: empleado.usuario || ''
      })
    });
    const data = await resp.json();
    if (!resp.ok || data.error || data.ok !== true) throw new Error(data.error || 'No se pudo confirmar la baja. Volvé a intentar.');
    olvidarOperacion(`baja:${codigo}`);

    eliminando = false;
    confirmarBaja.classList.remove('visible');
    confirmarBaja.hidden = true;
    if (hojaFondo.hidden) document.documentElement.classList.remove('hoja-modal');
    formEditarAdmin.hidden = true;
    ultimosCobros = null;
    ultimoResumen = null;
    history.replaceState({ vista: 'buscar' }, '');
    vistaProfundidad = 'buscar';
    volverABuscar();
    detalleVehiculo.hidden = true;
    mostrarToast(`Vehículo ${codigo} eliminado`);
  } catch (err) {
    eliminando = false;
    btnMantenerBaja.disabled = false;
    ponerTextoMantener('Mantené apretado para eliminar');
    reiniciarMantener(true);
    errorBaja.textContent = err && err.message && err.message !== 'Failed to fetch'
      ? err.message
      : 'No se pudo conectar. Revisá tu conexión e intentá de nuevo.';
  }
}

// --- Instalar la app (PWA) ---
// El service worker (sw.js) la deja instalable y hace que abra rápido.
// En Android / compu aparece "Instalar la app" en Ajustes; en iPhone se
// explica cómo agregarla a la pantalla de inicio.
const btnInstalar = document.getElementById('btn-instalar');
let pedidoInstalacion = null;
const yaInstalada = () => window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
const esIphone = /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.MSStream;

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  pedidoInstalacion = e;
  btnInstalar.hidden = false;
});

window.addEventListener('appinstalled', () => {
  pedidoInstalacion = null;
  btnInstalar.hidden = true;
  mostrarToast('App instalada');
});

if (esIphone && !yaInstalada()) btnInstalar.hidden = false;

btnInstalar.addEventListener('click', async () => {
  if (pedidoInstalacion) {
    pedidoInstalacion.prompt();
    const { outcome } = await pedidoInstalacion.userChoice.catch(() => ({}));
    if (outcome === 'accepted') btnInstalar.hidden = true;
    pedidoInstalacion = null;
    return;
  }
  cerrarHoja({ sinFoco: true });
  await confirmarAccion({
    titulo: 'Instalar en el iPhone',
    texto: 'En Safari tocá el botón Compartir (el cuadrado con la flecha hacia arriba) y elegí «Agregar a pantalla de inicio». Va a quedar como una app más.',
    confirmar: 'Entendido', icono: 'i-instalar'
  });
});

// --- Formularios en lista: Tipo y Modo como botones (segmento) ---
// El <select> sigue existiendo (oculto) para que el resto del código lo
// lea y lo escriba igual que siempre; los botones solo lo reflejan.
const valorSelect = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');

function armarSegmento(select) {
  // Tipos y modos salen de marca.json: con más de 4 opciones los botones no
  // entran en un celular, así que se deja la lista desplegable común.
  if ([...select.options].filter((o) => o.value).length > 4) return;
  const contenedor = document.createElement('span');
  contenedor.className = 'fila-segmento';
  contenedor.setAttribute('role', 'radiogroup');
  const botones = [...select.options].filter((o) => o.value).map((o) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'fila-segmento-opcion';
    b.textContent = o.textContent;
    b.dataset.valor = o.value;
    b.setAttribute('role', 'radio');
    b.addEventListener('click', (e) => {
      e.preventDefault();
      valorSelect.set.call(select, o.value);
      pintar();
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    contenedor.appendChild(b);
    return b;
  });
  const pintar = () => {
    const actual = valorSelect.get.call(select);
    botones.forEach((b) => {
      const activa = b.dataset.valor === actual;
      b.classList.toggle('activa', activa);
      b.setAttribute('aria-checked', activa ? 'true' : 'false');
    });
  };
  Object.defineProperty(select, 'value', {
    configurable: true,
    get() { return valorSelect.get.call(this); },
    set(v) { valorSelect.set.call(this, v); pintar(); }
  });
  select.addEventListener('change', pintar);
  if (select.form) select.form.addEventListener('reset', () => setTimeout(pintar, 0));
  select.hidden = true;
  select.after(contenedor);
  pintar();
}

document.querySelectorAll('select[data-segmento]').forEach(armarSegmento);

// --- Fechas vacías: en Android el campo de fecha vacío se ve como una
// pastilla azul sin texto. Se le pone "Elegir" encima mientras no tenga
// fecha (también cuando el código le cambia el valor o se limpia el form).
const valorInput = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');

document.querySelectorAll('.grupo .fila input[type="date"]').forEach((input) => {
  const aviso = document.createElement('span');
  aviso.className = 'fecha-vacia';
  aviso.textContent = 'Elegir';
  aviso.setAttribute('aria-hidden', 'true');
  input.after(aviso);
  const pintar = () => input.classList.toggle('sin-fecha', !valorInput.get.call(input));
  Object.defineProperty(input, 'value', {
    configurable: true,
    get() { return valorInput.get.call(this); },
    set(v) { valorInput.set.call(this, v); pintar(); }
  });
  input.addEventListener('input', pintar);
  input.addEventListener('change', pintar);
  if (input.form) input.form.addEventListener('reset', () => setTimeout(pintar, 0));
  pintar();
});

// --- Estilo del menú lateral (solo compu): oscuro, claro o compacto ---
const CLAVE_MENU = 'menu-lateral';
const opcionesMenu = document.querySelectorAll('.ajuste-menu-opcion');

function menuActual() {
  const valor = document.documentElement.getAttribute('data-menu');
  return valor === 'claro' || valor === 'compacto' ? valor : 'oscuro';
}

function marcarOpcionMenu() {
  const actual = menuActual();
  opcionesMenu.forEach((b) => {
    const activa = b.dataset.menu === actual;
    b.classList.toggle('activa', activa);
    b.setAttribute('aria-checked', activa ? 'true' : 'false');
  });
}

opcionesMenu.forEach((b) => {
  b.addEventListener('click', () => {
    const elegido = b.dataset.menu;
    if (elegido === 'oscuro') document.documentElement.removeAttribute('data-menu');
    else document.documentElement.setAttribute('data-menu', elegido);
    try {
      localStorage.setItem(CLAVE_MENU, elegido);
    } catch (err) {}
    marcarOpcionMenu();
  });
});

// En el menú compacto solo se ven los íconos: el nombre aparece al
// pasar el mouse.
document.querySelectorAll('#barra-nav .nav-item').forEach((item) => {
  const texto = item.querySelector('.nav-texto');
  if (texto && !item.title) item.title = texto.textContent.trim();
});

marcarOpcionMenu();

// --- Pull to refresh (deslizar hacia abajo para actualizar "recientes") ---
// Solo activo parado arriba de todo de la página y en la pantalla de
// inicio/búsqueda (vistaProfundidad === 'buscar') -- no tiene sentido
// mientras se mira una ficha o una lista de resultados.

const pullRefreshIndicador = document.getElementById('pull-refresh-indicador');
const UMBRAL_PULL_REFRESH = 120;

let pullInicioY = null;
let pullDeltaActual = 0;
let pullRefrescando = false;

function resetearPullVisual() {
  pullDeltaActual = 0;
  pullRefreshIndicador.style.height = '';
  pullRefreshIndicador.classList.remove('listo', 'girando');
  pullRefreshIndicador.querySelector('use').setAttribute('href', '#i-spinner');
}

document.addEventListener('touchstart', (e) => {
  // Con un cartel abierto (Avisos, Ajustes, Personal, Nuevo...) no se
  // puede "tirar para actualizar" la pantalla de atrás.
  const hayCartel = document.documentElement.classList.contains('hoja-modal') ||
    !document.getElementById('hoja-nuevo').hidden || menuNuevoAbierto;
  // En el apartado Ventas el "tirar para actualizar" de guardería no corre.
  const enVentas = document.documentElement.classList.contains('area-ventas');
  if (window.scrollY > 0 || vistaProfundidad !== 'buscar' || pullRefrescando || hayCartel || enVentas) {
    pullInicioY = null;
    return;
  }
  pullInicioY = e.touches[0].clientY;
}, { passive: true });

document.addEventListener('touchmove', (e) => {
  if (pullInicioY === null || pullRefrescando) return;

  const deltaY = e.touches[0].clientY - pullInicioY;
  if (deltaY <= 0) {
    resetearPullVisual();
    return;
  }

  e.preventDefault();
  pullDeltaActual = deltaY;
  const alto = Math.min(deltaY * 0.4, 56);
  pullRefreshIndicador.classList.toggle('listo', deltaY >= UMBRAL_PULL_REFRESH);
  pullRefreshIndicador.style.height = `${alto}px`;
}, { passive: false });

document.addEventListener('touchend', async () => {
  if (pullInicioY === null) return;
  const disparar = pullDeltaActual >= UMBRAL_PULL_REFRESH;
  pullInicioY = null;

  if (!disparar) {
    resetearPullVisual();
    return;
  }

  pullRefrescando = true;
  pullRefreshIndicador.style.height = '48px';
  pullRefreshIndicador.classList.add('girando');
  pullRefreshIndicador.querySelector('use').setAttribute('href', '#i-puntos');
  pullRefreshIndicador.classList.remove('listo');
  await cargarRecientes();
  pullRefrescando = false;
  resetearPullVisual();
});

// --- Barra de navegación de abajo (Inicio / + / Temporales) ---
// No reemplaza la lógica de pantallas de arriba: la "lee". Cada vez que
// algo se muestra u oculta dentro de la vista principal, se recalcula en
// qué pestaña estamos y si hay una ficha o formulario abierto (en ese
// caso la barra se esconde, para no tapar la barra de Guardar/Informe).

const barraNav = document.getElementById('barra-nav');
const navInicio = document.getElementById('nav-inicio');
const navTemporales = document.getElementById('nav-temporales');
const navNuevo = document.getElementById('nav-nuevo');
const hojaFondo = document.getElementById('hoja-fondo');
const hojaNuevo = document.getElementById('hoja-nuevo');
const busquedaCard = document.querySelector('.busqueda-card');
const ORDEN_TABS = ['inicio', 'temporales', 'cobros', 'stats'];
const navStats = document.getElementById('nav-stats');
const statsVista = document.getElementById('stats-vista');
const navCobros = document.getElementById('nav-cobros');
const navCobrosContador = document.getElementById('nav-cobros-contador');
const cobrosVista = document.getElementById('cobros-vista');
const cobrosLista = document.getElementById('cobros-lista');
let tabActual = 'inicio';
let recalculoPendiente = false;

function estaVisible(el) {
  return !!el && !el.hidden && el.offsetParent !== null;
}

function animarEntrada(elementos, clase) {
  elementos.forEach((el) => {
    if (!el) return;
    el.classList.remove('anim-der', 'anim-izq');
    void el.offsetWidth; // reinicia la animación aunque sea la misma clase
    el.classList.add(clase);
  });
}

function actualizarNav() {
  recalculoPendiente = false;

  const enDetalle = [
    ficha, formInforme, formEditarAdmin,
    fichaTemporal, formEditarTemporal, formCerrarTemporal,
    formNuevo, formNuevoTemporal
  ].some(estaVisible);
  document.body.classList.toggle('en-detalle', enDetalle);

  let tab = 'inicio';
  if (!statsVista.hidden) tab = 'stats';
  else if (!cobrosVista.hidden) tab = 'cobros';
  else if (!temporalesLista.hidden || !detalleTemporal.hidden) tab = 'temporales';

  // Alta de vehículo abierta: se esconde el buscador de arriba.
  document.body.classList.toggle('en-alta', estaVisible(formNuevo) || estaVisible(formNuevoTemporal));
  if (tab !== tabActual) {
    const clase = ORDEN_TABS.indexOf(tab) > ORDEN_TABS.indexOf(tabActual) ? 'anim-der' : 'anim-izq';
    tabActual = tab;
    document.body.classList.toggle('tab-temporales', tab === 'temporales');
    document.body.classList.toggle('tab-cobros', tab === 'cobros');
    document.body.classList.toggle('tab-stats', tab === 'stats');
    animarEntrada([busquedaCard, recientesSeccion], clase);
  }

  // Mientras se da de alta un vehículo, la burbuja se va a "Nuevo".
  const enAlta = document.body.classList.contains('en-alta');
  const marcado = (enAlta || menuNuevoAbierto) ? 'nuevo' : tab;
  navNuevo.classList.toggle('activo', marcado === 'nuevo');

  navInicio.classList.toggle('activo', marcado === 'inicio');
  navTemporales.classList.toggle('activo', marcado === 'temporales');
  if (tab === 'inicio') navInicio.setAttribute('aria-current', 'page'); else navInicio.removeAttribute('aria-current');
  if (tab === 'temporales') navTemporales.setAttribute('aria-current', 'page'); else navTemporales.removeAttribute('aria-current');
  navCobros.classList.toggle('activo', marcado === 'cobros');
  if (tab === 'cobros') navCobros.setAttribute('aria-current', 'page'); else navCobros.removeAttribute('aria-current');
  navStats.classList.toggle('activo', marcado === 'stats');
  if (tab === 'stats') navStats.setAttribute('aria-current', 'page'); else navStats.removeAttribute('aria-current');
  if (navStats.hidden !== btnNuevo.hidden) navStats.hidden = btnNuevo.hidden;
  // Solo se toca si cambia: escribir "hidden" igual dispara el observador
  // y quedaría recalculando en cada cuadro.
  if (navNuevo.hidden !== btnNuevo.hidden) navNuevo.hidden = btnNuevo.hidden;
  posicionarBurbuja();
}

// Burbuja de la barra: se desliza hasta la pestaña activa y la barra
// tiene una muesca curva debajo que la acompaña. La posición es una
// variable CSS (--nav-x) con la mitad horizontal de la pestaña activa.
let burbujaUbicada = false;

function posicionarBurbuja() {
  const activo = barraNav.querySelector('.nav-item.activo');
  if (!activo || activo.hidden || activo.offsetParent === null) return;
  const caja = barraNav.getBoundingClientRect();
  const boton = activo.getBoundingClientRect();
  if (!caja.width) return;
  const x = Math.round(boton.left - caja.left + boton.width / 2);
  if (!burbujaUbicada) {
    // La primera vez aparece directo en su lugar, sin viajar desde la izquierda.
    barraNav.classList.add('nav-sin-anim');
    barraNav.style.setProperty('--nav-x', `${x}px`);
    requestAnimationFrame(() => requestAnimationFrame(() => barraNav.classList.remove('nav-sin-anim')));
    burbujaUbicada = true;
  } else {
    barraNav.style.setProperty('--nav-x', `${x}px`);
  }
}

window.addEventListener('resize', () => {
  burbujaUbicada = false;
  posicionarBurbuja();
});

// Al cambiar de pestaña se sube arriba de todo AL INSTANTE y antes de
// cambiar el contenido. Con el desplazamiento suave, en Android la
// página se achicaba mientras todavía se estaba moviendo y la barra de
// abajo quedaba un momento desfasada hacia abajo.
function subirArribaAlInstante() {
  if (window.scrollY > 0) window.scrollTo(0, 0);
}

function programarActualizarNav() {
  if (recalculoPendiente) return;
  recalculoPendiente = true;
  requestAnimationFrame(actualizarNav);
}

new MutationObserver(programarActualizarNav).observe(vistaFicha, {
  subtree: true,
  childList: true,
  attributes: true,
  attributeFilter: ['hidden']
});

const hojaAjustes = document.getElementById('hoja-ajustes');
const hojaPersonal = document.getElementById('hoja-personal');
let disparadorHoja = null;

// Abre una hoja desde abajo (la del + o la de ajustes). Se cierra
// tocando el fondo oscuro o con Escape, y el foco vuelve al botón que
// la abrió.
// Celular: al tocar el +, la burbuja celeste de la barra viaja hasta el +
// y desde ahí se infla hacia arriba el menú con las dos opciones.
var menuNuevoAbierto = false; // var: se lee en actualizarNav, que puede correr antes de esta línea
let aperturaMenuNuevo = null;
const esCelularNav = () => window.matchMedia('(max-width: 1023px)').matches;

function ubicarSalidaMenuNuevo() {
  // La barra de Ventas también tiene .nav-burbuja: se busca la de guardería.
  const burbuja = barraNav.querySelector('.nav-burbuja');
  if (!burbuja || !esCelularNav()) return;
  const animacion = hojaNuevo.style.animation;
  hojaNuevo.style.animation = 'none';
  const caja = hojaNuevo.getBoundingClientRect();
  hojaNuevo.style.animation = animacion;
  const b = burbuja.getBoundingClientRect();
  if (!caja.width || !b.width) return;
  hojaNuevo.style.setProperty('--nuevo-dy', `${Math.round((b.top + b.height / 2) - (caja.top + caja.height / 2))}px`);
  hojaNuevo.style.setProperty('--nuevo-dx', `${Math.round((b.left + b.width / 2) - (caja.left + caja.width / 2))}px`);
  hojaNuevo.style.setProperty('--nuevo-sx', (b.width / caja.width).toFixed(3));
  hojaNuevo.style.setProperty('--nuevo-sy', (b.height / caja.height).toFixed(3));
}

// El menú de Nuevo es distinto: sale del + hacia arriba, sin oscurecer ni
// bloquear nada (la barra de abajo y la app siguen andando). Las demás
// hojas sí oscurecen el fondo y bloquean el scroll de la página.
function abrirHoja(hoja, disparador) {
  cerrarHoja({ sinFoco: true });
  disparadorHoja = disparador || null;
  const esMenuNuevo = hoja === hojaNuevo;
  hojaFondo.hidden = esMenuNuevo;
  document.documentElement.classList.toggle('hoja-modal', !esMenuNuevo);
  if (esMenuNuevo) {
    navNuevo.classList.add('nuevo-abierto');
    navNuevo.setAttribute('aria-expanded', 'true');
    hoja.classList.remove('cerrando');
    if (esCelularNav()) {
      // Primero viaja la burbuja; recién cuando llega al + sale el menú.
      menuNuevoAbierto = true;
      actualizarNav();
      clearTimeout(aperturaMenuNuevo);
      aperturaMenuNuevo = setTimeout(() => {
        if (!menuNuevoAbierto) return;
        hoja.hidden = false;
        ubicarSalidaMenuNuevo();
        const primero = hoja.querySelector('button');
        if (primero) primero.focus({ preventScroll: true });
      }, 320);
      return;
    }
  }
  hoja.hidden = false;
  const primero = hoja.querySelector('button');
  if (primero) primero.focus();
}

function cerrarHoja(opciones) {
  const hojaAvisos = document.getElementById('hoja-avisos');
  const hojaHistorial = document.getElementById('hoja-historial');
  const hojasVentas = [...document.querySelectorAll('.hoja-ventas')];
  const habiaAbierta = !hojaNuevo.hidden || !hojaAjustes.hidden || !hojaAvisos.hidden || !hojaPersonal.hidden || !hojaHistorial.hidden
    || hojasVentas.some((h) => !h.hidden);
  hojasVentas.forEach((h) => { h.hidden = true; });
  hojaFondo.hidden = true;
  document.documentElement.classList.remove('hoja-modal');
  hojaNuevo.hidden = true;
  hojaNuevo.classList.remove('cerrando');
  clearTimeout(aperturaMenuNuevo);
  if (menuNuevoAbierto) {
    menuNuevoAbierto = false;
    programarActualizarNav();
  }
  navNuevo.classList.remove('nuevo-abierto');
  navNuevo.setAttribute('aria-expanded', 'false');
  hojaAjustes.hidden = true;
  hojaAvisos.hidden = true;
  hojaHistorial.hidden = true;
  hojaPersonal.hidden = true;
  document.getElementById('personal-temporal').hidden = true;
  document.getElementById('personal-clave-temporal').textContent = '';
  if (habiaAbierta && disparadorHoja && !(opciones && opciones.sinFoco)) disparadorHoja.focus();
  if (!(opciones && opciones.sinFoco)) disparadorHoja = null;
}

navInicio.addEventListener('click', () => {
  cerrarHoja();
  subirArribaAlInstante();
  const yaEnInicio = tabActual === 'inicio' && !document.body.classList.contains('en-detalle')
    && resultadosLista.hidden;
  if (!yaEnInicio) {
    restaurarDetalleASuLugar();
    if (!formNuevo.hidden) ocultarInstante(formNuevo, btnNuevo);
    if (!formNuevoTemporal.hidden) ocultarInstante(formNuevoTemporal, btnNuevoTemporal);
    codigoTemporalAConvertir = null;
    volverABuscar();
    vistaProfundidad = 'buscar';
    history.pushState({ vista: 'buscar' }, '');
  }
});

navTemporales.addEventListener('click', () => {
  cerrarHoja();
  subirArribaAlInstante();
  ocultarCobros();
  cargarYMostrarTemporales();
});

// Cierra el menú de Nuevo con la animación inversa (vuelve al +).
let cierreMenuNuevo = null;
function cerrarMenuNuevo() {
  if (menuNuevoAbierto && hojaNuevo.hidden) {
    // Se cerró antes de que el menú llegara a salir: la burbuja vuelve.
    clearTimeout(aperturaMenuNuevo);
    menuNuevoAbierto = false;
    navNuevo.classList.remove('nuevo-abierto');
    navNuevo.setAttribute('aria-expanded', 'false');
    actualizarNav();
    return;
  }
  if (hojaNuevo.hidden || hojaNuevo.classList.contains('cerrando')) return;
  hojaNuevo.classList.add('cerrando');
  navNuevo.classList.remove('nuevo-abierto');
  navNuevo.setAttribute('aria-expanded', 'false');
  clearTimeout(cierreMenuNuevo);
  cierreMenuNuevo = setTimeout(() => {
    if (!hojaNuevo.classList.contains('cerrando')) return;
    hojaNuevo.hidden = true;
    hojaNuevo.classList.remove('cerrando');
    // El menú volvió a ser la burbuja: ahora ella vuelve a su pestaña.
    if (menuNuevoAbierto) {
      menuNuevoAbierto = false;
      actualizarNav();
    }
  }, 230);
}

navNuevo.setAttribute('aria-expanded', 'false');
navNuevo.addEventListener('click', () => {
  if (menuNuevoAbierto || (!hojaNuevo.hidden && !hojaNuevo.classList.contains('cerrando'))) cerrarMenuNuevo();
  else abrirHoja(hojaNuevo, navNuevo);
});

// Tocar en cualquier otro lado cierra el menú de Nuevo, pero el toque
// sigue funcionando normal (por ejemplo, ir a Cobros desde la barra).
document.addEventListener('pointerdown', (e) => {
  if ((hojaNuevo.hidden && !menuNuevoAbierto) || hojaNuevo.contains(e.target) || navNuevo.contains(e.target)) return;
  cerrarMenuNuevo();
}, true);
hojaFondo.addEventListener('click', () => cerrarHoja());
[hojaNuevo, hojaAjustes, hojaPersonal, document.getElementById('hoja-avisos')].forEach((hoja) => {
  hoja.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') cerrarHoja();
  });
});

const btnAjustes = document.getElementById('btn-ajustes');
btnAjustes.addEventListener('click', () => {
  const empleado = empleadoActual() || {};
  document.getElementById('hoja-usuario').textContent =
    `${empleado.nombre || ''} · ${nombreRol(empleado.rol).toLowerCase()}`;
  abrirHoja(hojaAjustes, btnAjustes);
});

document.getElementById('btn-cambiar-clave').addEventListener('click', () => {
  cerrarHoja({ sinFoco: true });
  errorCambioClave.textContent = '';
  formCambioClave.reset();
  formLogin.hidden = true;
  formCambioClave.hidden = false;
  mostrarVista('login');
});

const btnPersonal = document.getElementById('btn-personal');
const listaPersonal = document.getElementById('personal-lista');
const errorPersonal = document.getElementById('personal-error');
const temporalPersonal = document.getElementById('personal-temporal');
const claveTemporalPersonal = document.getElementById('personal-clave-temporal');

async function accionPersonal(action, datos = {}) {
  const respuesta = await apiFetch(API_AUTH_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, ...datos })
  });
  const resultado = await respuesta.json();
  if (!respuesta.ok || !resultado.ok) throw new Error(resultado.error || 'No se pudo completar la operación.');
  return resultado;
}

function mostrarTemporalPersonal(clave, nombre) {
  claveTemporalPersonal.textContent = clave;
  const titulo = temporalPersonal.querySelector('strong');
  if (titulo) titulo.textContent = nombre ? `Contraseña temporal de ${nombre}` : 'Contraseña temporal';
  let copiar = temporalPersonal.querySelector('.personal-copiar');
  if (!copiar) {
    copiar = document.createElement('button');
    copiar.type = 'button';
    copiar.className = 'personal-copiar';
    copiar.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(claveTemporalPersonal.textContent);
        mostrarToast('Contraseña copiada');
      } catch (err) {
        const rango = document.createRange();
        rango.selectNodeContents(claveTemporalPersonal);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(rango);
      }
    });
    claveTemporalPersonal.after(copiar);
  }
  copiar.textContent = 'Copiar';
  temporalPersonal.hidden = false;
  temporalPersonal.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

// --- Confirmación con el diseño de la app (en vez de la ventanita gris
// del navegador). Devuelve true si la persona confirma. Con "mantener",
// el botón hay que dejarlo apretado ~1,5 s (para lo que no se deshace fácil).
function confirmarAccion(opciones) {
  const { titulo, texto, confirmar = 'Confirmar', peligro = false, mantener = false, icono = 'i-usuario' } = opciones;
  return new Promise((resolve) => {
    const fondo = document.createElement('div');
    fondo.className = 'confirmar-fondo';
    fondo.setAttribute('role', 'dialog');
    fondo.setAttribute('aria-modal', 'true');
    fondo.innerHTML = `
      <div class="confirmar-panel">
        <span class="confirmar-icono${peligro ? '' : ' confirmar-icono-azul'}" aria-hidden="true"><svg><use href="#${icono}" /></svg></span>
        <h2 class="confirmar-titulo"></h2>
        <p class="confirmar-texto"></p>
        <button type="button" class="${mantener ? 'btn-mantener' : 'btn-confirmar'}${peligro ? ' peligro' : ''}">${mantener ? '<span class="btn-mantener-relleno" aria-hidden="true"></span>' : ''}<span class="btn-mantener-texto"></span></button>
        <button type="button" class="btn-cancelar">Cancelar</button>
      </div>`;
    fondo.querySelector('.confirmar-titulo').textContent = titulo;
    fondo.querySelector('.confirmar-texto').textContent = texto || '';
    const boton = fondo.querySelector('.btn-mantener, .btn-confirmar');
    const textoBtn = mantener ? `Mantené apretado para ${confirmar.toLowerCase()}` : confirmar;
    boton.querySelector('.btn-mantener-texto').textContent = textoBtn;
    boton.dataset.texto = textoBtn;
    let terminado = false;
    const cerrar = (ok) => {
      if (terminado) return;
      terminado = true;
      cancelAnimationFrame(frame);
      document.removeEventListener('keydown', alTeclear, true);
      fondo.classList.remove('visible');
      setTimeout(() => fondo.remove(), 200);
      if (hojaFondo.hidden) document.documentElement.classList.remove('hoja-modal');
      resolve(ok);
    };
    const alTeclear = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); cerrar(false); }
    };
    let frame = 0;
    let inicio = 0;
    if (mantener) {
      const DURACION = 1500;
      const soltar = () => {
        if (!inicio || terminado) return;
        inicio = 0;
        cancelAnimationFrame(frame);
        boton.classList.add('volviendo');
        boton.style.setProperty('--progreso', '0');
      };
      boton.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        try { boton.setPointerCapture(e.pointerId); } catch (err) {}
        boton.classList.remove('volviendo');
        inicio = performance.now();
        const paso = (ahora) => {
          const progreso = Math.min(1, (ahora - inicio) / DURACION);
          boton.style.setProperty('--progreso', progreso.toFixed(3));
          if (progreso >= 1) {
            if (navigator.vibrate) navigator.vibrate(30);
            cerrar(true);
            return;
          }
          frame = requestAnimationFrame(paso);
        };
        frame = requestAnimationFrame(paso);
      });
      ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((ev) => boton.addEventListener(ev, soltar));
      boton.addEventListener('contextmenu', (e) => e.preventDefault());
    } else {
      boton.addEventListener('click', () => cerrar(true));
    }
    fondo.querySelector('.btn-cancelar').addEventListener('click', () => cerrar(false));
    fondo.addEventListener('click', (e) => { if (e.target === fondo) cerrar(false); });
    document.addEventListener('keydown', alTeclear, true);
    document.body.appendChild(fondo);
    document.documentElement.classList.add('hoja-modal');
    requestAnimationFrame(() => fondo.classList.add('visible'));
    (mantener ? fondo.querySelector('.btn-cancelar') : boton).focus({ preventScroll: true });
  });
}

const ROLES_PERSONAL = [['empleado', 'Empleado'], ['guarderia', 'Guardería'], ['ventas', 'Ventas'], ['admin', 'Admin']];
let personaAbierta = null;

// Personal: una lista simple (nombre, usuario, permisos, estado). Al tocar
// a alguien se despliegan sus opciones agrupadas: permisos como botones,
// "Restablecer contraseña" en azul y "Desactivar acceso" en rojo.
async function cargarPersonal() {
  errorPersonal.textContent = '';
  if (!listaPersonal.children.length) {
    listaPersonal.innerHTML = '<p class="personal-cargando">Cargando personal…</p>';
  }
  try {
    const resultado = await accionPersonal('listar');
    listaPersonal.replaceChildren();
    const yo = (empleadoActual() || {}).usuario;
    for (const persona of resultado.usuarios) {
      const nombreVisible = persona.nombre || persona.usuario;
      const esYo = persona.usuario === yo;
      const rolActual = String(persona.rol || '').trim().toLowerCase();
      const item = document.createElement('div');
      item.className = 'personal-item' + (persona.activo ? '' : ' inactivo');

      const fila = document.createElement('button');
      fila.type = 'button';
      fila.className = 'personal-fila';
      fila.setAttribute('aria-expanded', personaAbierta === persona.usuario ? 'true' : 'false');
      const etiquetas = [];
      if (!persona.activo) etiquetas.push('<span class="badge badge-gris">Inactivo</span>');
      else if (persona.debeCambiar) etiquetas.push('<span class="badge badge-celeste">Clave temporal</span>');
      if (esYo) etiquetas.push('<span class="badge badge-azul">Vos</span>');
      fila.innerHTML = `
        <span class="personal-avatar" aria-hidden="true">${esc(nombreVisible.trim().charAt(0).toUpperCase() || '?')}</span>
        <span class="personal-textos"><strong>${esc(nombreVisible)}</strong><small>${esc(persona.usuario)} · ${esc(nombreRol(persona.rol))}</small></span>
        <span class="personal-etiquetas">${etiquetas.join('')}</span>
        <svg class="personal-chevron" aria-hidden="true" focusable="false"><use href="#i-flecha-der" /></svg>`;

      const detalle = document.createElement('div');
      detalle.className = 'personal-detalle';
      detalle.hidden = personaAbierta !== persona.usuario;
      fila.addEventListener('click', () => {
        const abrir = detalle.hidden;
        listaPersonal.querySelectorAll('.personal-detalle').forEach((d) => { d.hidden = true; });
        listaPersonal.querySelectorAll('.personal-fila').forEach((f) => f.setAttribute('aria-expanded', 'false'));
        detalle.hidden = !abrir;
        fila.setAttribute('aria-expanded', abrir ? 'true' : 'false');
        personaAbierta = abrir ? persona.usuario : null;
      });

      const grupo = document.createElement('div');
      grupo.className = 'grupo';

      // Permisos como botones en la fila.
      const filaRol = document.createElement('div');
      filaRol.className = 'fila';
      filaRol.innerHTML = '<span class="fila-etiqueta">Permisos</span>';
      const segmento = document.createElement('span');
      segmento.className = 'fila-segmento';
      segmento.setAttribute('role', 'radiogroup');
      segmento.setAttribute('aria-label', `Permisos de ${nombreVisible}`);
      for (const [rol, texto] of ROLES_PERSONAL) {
        const opcion = document.createElement('button');
        opcion.type = 'button';
        opcion.className = 'fila-segmento-opcion' + (rol === rolActual ? ' activa' : '');
        opcion.setAttribute('role', 'radio');
        opcion.setAttribute('aria-checked', rol === rolActual ? 'true' : 'false');
        opcion.textContent = texto;
        opcion.disabled = esYo;
        opcion.addEventListener('click', async () => {
          if (rol === rolActual) return;
          const ok = await confirmarAccion({
            titulo: `¿Cambiar los permisos de ${nombreVisible}?`,
            texto: `Pasa a ${nombreRol(rol)}. Tendrá que volver a ingresar.`,
            confirmar: 'Cambiar permisos', icono: 'i-usuario'
          });
          if (!ok) return;
          segmento.querySelectorAll('button').forEach((b) => { b.disabled = true; });
          errorPersonal.textContent = '';
          try {
            const respuesta = await accionPersonal('rol', { usuario: persona.usuario, rol });
            mostrarToast(respuesta.revocadas === false ? 'Los permisos cambiaron; las sesiones anteriores ya no tienen acceso.' : 'Permisos actualizados');
            await cargarPersonal();
          } catch (err) {
            errorPersonal.textContent = err.message;
            segmento.querySelectorAll('button').forEach((b) => { b.disabled = esYo; });
          }
        });
        segmento.appendChild(opcion);
      }
      filaRol.appendChild(segmento);

      const restablecer = document.createElement('button');
      restablecer.type = 'button';
      restablecer.className = 'fila fila-accion';
      restablecer.innerHTML = '<svg class="icono-btn" aria-hidden="true" focusable="false"><use href="#i-candado" /></svg><span class="btn-texto">Restablecer contraseña</span>';
      restablecer.addEventListener('click', async () => {
        const ok = await confirmarAccion({
          titulo: `¿Nueva contraseña para ${nombreVisible}?`,
          texto: 'Se genera una contraseña temporal y se cierran sus sesiones abiertas. Al entrar va a tener que elegir una nueva.',
          confirmar: 'Generar contraseña', icono: 'i-candado'
        });
        if (!ok) return;
        iniciarCarga(restablecer, 'Generando…');
        errorPersonal.textContent = '';
        try {
          const respuesta = await accionPersonal('restablecer', { usuario: persona.usuario });
          await cargarPersonal();
          mostrarTemporalPersonal(respuesta.claveTemporal, nombreVisible);
          if (!respuesta.revocadas) mostrarToast('La contraseña cambió; las sesiones anteriores ya no tienen acceso.');
        } catch (err) {
          errorPersonal.textContent = err.message;
          terminarCarga(restablecer);
        }
      });

      const estado = document.createElement('button');
      estado.type = 'button';
      estado.className = 'fila fila-accion' + (persona.activo ? ' fila-peligro' : '');
      estado.innerHTML = `<svg class="icono-btn" aria-hidden="true" focusable="false"><use href="#${persona.activo ? 'i-salir' : 'i-check'}" /></svg><span class="btn-texto">${persona.activo ? 'Desactivar acceso' : 'Activar acceso'}</span>`;
      estado.disabled = esYo;
      estado.addEventListener('click', async () => {
        const ok = await confirmarAccion(persona.activo ? {
          titulo: `¿Desactivar a ${nombreVisible}?`,
          texto: 'No va a poder entrar a la app hasta que lo vuelvas a activar. No se borra nada.',
          confirmar: 'Desactivar', peligro: true, mantener: true, icono: 'i-salir'
        } : {
          titulo: `¿Activar a ${nombreVisible}?`,
          texto: 'Va a poder volver a entrar con su usuario.',
          confirmar: 'Activar', icono: 'i-check'
        });
        if (!ok) return;
        iniciarCarga(estado, persona.activo ? 'Desactivando…' : 'Activando…');
        errorPersonal.textContent = '';
        try {
          await accionPersonal('estado', { usuario: persona.usuario, activo: !persona.activo });
          mostrarToast(persona.activo ? `${nombreVisible} desactivado` : `${nombreVisible} activado`);
          await cargarPersonal();
        } catch (err) {
          errorPersonal.textContent = err.message;
          terminarCarga(estado);
        }
      });

      grupo.append(filaRol, restablecer, estado);
      detalle.appendChild(grupo);
      if (esYo) {
        const nota = document.createElement('p');
        nota.className = 'grupo-nota';
        nota.textContent = 'Es tu cuenta: tus permisos y tu acceso no se cambian desde acá.';
        detalle.appendChild(nota);
      }
      item.append(fila, detalle);
      listaPersonal.appendChild(item);
    }
  } catch (err) {
    listaPersonal.replaceChildren();
    errorPersonal.textContent = err.message;
  }
}

btnPersonal.addEventListener('click', () => {
  if (!esAdmin(empleadoActual())) return;
  abrirHoja(hojaPersonal, btnPersonal);
  cargarPersonal();
});

document.getElementById('form-crear-personal').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.currentTarget;
  const boton = form.querySelector('button[type="submit"]');
  errorPersonal.textContent = '';
  iniciarCarga(boton, 'Creando...');
  try {
    const resultado = await accionPersonal('crear', {
      nombre: document.getElementById('personal-nombre').value.trim(),
      usuario: document.getElementById('personal-usuario').value.trim().toLowerCase(),
      rol: document.getElementById('personal-rol').value
    });
    const nombreNuevo = document.getElementById('personal-nombre').value.trim();
    form.reset();
    await cargarPersonal();
    mostrarTemporalPersonal(resultado.claveTemporal, nombreNuevo);
  } catch (err) { errorPersonal.textContent = err.message; }
  finally { terminarCarga(boton); }
});

// Al salir se cierra la hoja (el cierre de sesión en sí ya lo hace el
// manejador de btnLogout de más arriba).
btnLogout.addEventListener('click', () => cerrarHoja({ sinFoco: true }));

document.getElementById('hoja-opcion-nuevo').addEventListener('click', () => {
  cerrarHoja({ sinFoco: true });
  ocultarCobros();
  btnNuevo.click();
});

document.getElementById('hoja-opcion-temporal').addEventListener('click', () => {
  cerrarHoja({ sinFoco: true });
  ocultarCobros();
  btnNuevoTemporal.click();
});

// --- Cobros: vehículos con saldo pendiente, del mayor al menor ---
// Pide la lista a la API de búsqueda (GET ?deudores=1). Cada fila abre la
// ficha del vehículo, y si tiene teléfono muestra el botón de WhatsApp
// con el mismo mensaje de recordatorio que la ficha.

function actualizarContadorCobros(cantidad) {
  navCobrosContador.textContent = cantidad > 99 ? '99+' : String(cantidad);
  navCobrosContador.hidden = !(cantidad > 0);
  navCobros.setAttribute('aria-label', cantidad > 0 ? `Cobros, ${cantidad} con saldo pendiente` : 'Cobros');
}

function mostrarSkeletonCobros() {
  cobrosLista.innerHTML = '';
  document.getElementById('cobros-resumen').hidden = true;
  for (let i = 0; i < 3; i++) {
    const div = document.createElement('div');
    div.className = 'resultado-item resultado-skeleton';
    div.innerHTML = `
      <span class="skeleton-bloque skeleton-foto"></span>
      <span class="resultado-info">
        <span class="skeleton-bloque skeleton-linea skeleton-linea-larga"></span>
        <span class="skeleton-bloque skeleton-linea skeleton-linea-corta"></span>
      </span>`;
    cobrosLista.appendChild(div);
  }
}

function prepararVistaCobros() {
  prepararVistaPanel(cobrosVista);
}

// Deja la tarjeta principal lista para mostrar un panel (Cobros o
// Estadísticas): oculta todo lo demás y muestra solo ese.
function prepararVistaPanel(vista) {
  ocultarCobros();
  restaurarDetalleASuLugar();
  ficha.hidden = true;
  formInforme.hidden = true;
  formEditarAdmin.hidden = true;
  resultadosLista.hidden = true;
  temporalesLista.hidden = true;
  detalleTemporal.hidden = true;
  recientesSeccion.hidden = true;
  if (!formNuevo.hidden) ocultarInstante(formNuevo, btnNuevo);
  if (!formNuevoTemporal.hidden) ocultarInstante(formNuevoTemporal, btnNuevoTemporal);
  codigoTemporalAConvertir = null;
  errorFicha.textContent = '';
  vista.hidden = false;
}

// Igual que Temporales: se abre al instante con lo último que se cargó
// (o tarjetas "cargando") y se actualiza cuando llega la respuesta.
let ultimosCobros = null;
let pedidoCobrosId = 0;

async function cargarYMostrarCobros() {
  const id = ++pedidoCobrosId;
  if (ultimosCobros) {
    mostrarCobros(ultimosCobros);
  } else {
    prepararVistaCobros();
    mostrarSkeletonCobros();
    history.pushState({ vista: 'cobros', datos: [] }, '');
    vistaProfundidad = 'cobros';
  }

  try {
    const resp = await apiFetch(`${API_BUSCAR_URL}?deudores=1`);
    const data = await resp.json();
    if (data.resultados) ultimosCobros = data.resultados;
    if (id !== pedidoCobrosId || cobrosVista.hidden) return;
    if (data.error) {
      cobrosLista.innerHTML = '';
      errorFicha.textContent = data.error;
      return;
    }
    mostrarCobros(ultimosCobros || [], { replace: true });
  } catch (err) {
    if (id !== pedidoCobrosId || cobrosVista.hidden) return;
    if (!ultimosCobros) cobrosLista.innerHTML = '';
    errorFicha.textContent = 'No se pudo conectar. Revisá tu conexión e intentá de nuevo.';
  }
}

function mostrarCobros(lista, opciones) {
  opciones = opciones || {};
  prepararVistaCobros();
  actualizarContadorCobros(lista.length);

  const total = lista.reduce((suma, v) => suma + (Number(v.monto_adeudado) || 0), 0);
  document.getElementById('cobros-total').textContent = formatearMoneda(total);
  document.getElementById('cobros-cantidad').textContent = lista.length === 1
    ? '1 vehículo con saldo pendiente'
    : `${lista.length} vehículos con saldo pendiente, del mayor al menor`;
  document.getElementById('cobros-resumen').hidden = lista.length === 0;

  cobrosLista.innerHTML = '';
  if (!lista.length) {
    cobrosLista.innerHTML = '<p class="vacio">No hay saldos pendientes: están todos al día.</p>';
  }

  lista.forEach((v, indice) => {
    const saldo = Number(v.monto_adeudado) || 0;
    const tarjeta = document.createElement('div');
    tarjeta.className = 'cobro-tarjeta';
    tarjeta.style.animationDelay = `${indice * 40}ms`;

    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'cobro-item';
    item.appendChild(crearFotoReciente(v));
    const info = document.createElement('span');
    info.className = 'resultado-info';
    const titulo = document.createElement('span');
    titulo.className = 'resultado-dueno';
    titulo.textContent = `${v.codigo || '-'} · ${prolijo(v['dueño']) || '-'}`;
    const sub = document.createElement('span');
    sub.className = 'resultado-sub';
    sub.textContent = `${prolijo(v.marca || '')} ${prolijo(v.modelo || '')}`.trim() || ' ';
    info.append(titulo, sub);
    const monto = document.createElement('span');
    monto.className = 'cobro-monto';
    monto.textContent = formatearMoneda(saldo);
    item.append(info, monto);

    item.addEventListener('click', async () => {
      iniciarCargaTarjeta(item);
      try {
        const resp = await apiFetch(`${API_BUSCAR_URL}?codigo=${encodeURIComponent(v.codigo)}`);
        const data = await resp.json();
        if (data.error) {
          errorFicha.textContent = data.error;
          return;
        }
        mostrarFicha(data);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } catch (err) {
        errorFicha.textContent = 'No se pudo conectar. Revisá tu conexión e intentá de nuevo.';
      } finally {
        terminarCargaTarjeta(item);
      }
    });
    tarjeta.appendChild(item);

    const mensaje = `Hola ${prolijo(v['dueño'] || '')}, te recordamos que tenés un saldo pendiente de ${formatearMoneda(saldo)} por la guardería de ${nombreVehiculoCliente(v)} en ${window.MARCA.nombre}.`;
    const link = linkWhatsapp(v.telefono, mensaje);
    if (link) {
      const wa = document.createElement('a');
      wa.className = 'btn-enlace btn-neutro btn-wa';
      wa.href = link;
      wa.target = '_blank';
      wa.rel = 'noopener';
      wa.innerHTML = '<svg class="icono-btn" aria-hidden="true" focusable="false"><use href="#i-mensaje" /></svg><span class="btn-texto">Recordar saldo por WhatsApp</span>';
      tarjeta.appendChild(wa);
    } else {
      const sinTel = document.createElement('span');
      sinTel.className = 'cobro-sin-telefono';
      sinTel.textContent = 'Sin teléfono cargado';
      tarjeta.appendChild(sinTel);
    }

    cobrosLista.appendChild(tarjeta);
  });

  if (opciones.replace) {
    history.replaceState({ vista: 'cobros', datos: lista }, '');
  } else if (opciones.push !== false) {
    history.pushState({ vista: 'cobros', datos: lista }, '');
  }
  vistaProfundidad = 'cobros';
}

navCobros.addEventListener('click', () => {
  cerrarHoja();
  subirArribaAlInstante();
  cargarYMostrarCobros();
});

// --- Estadísticas (solo admin) y campana de avisos (todos) ---
// Las dos usan el mismo resumen de Supabase. Las rutas anteriores siguen
// disponibles cuando no están activadas las migraciones correspondientes.

const statsContenido = document.getElementById('stats-contenido');
const avisosLista = document.getElementById('avisos-lista');
const btnAvisos = document.getElementById('btn-avisos');
const campanaContador = document.getElementById('campana-contador');
let ultimoResumen = null;
let pedidoStatsId = 0;

let resumenEnCurso = null;
let refrescoResumenEnCurso = null;

function respuestaResumen(urlApi) {
  return apiFetch(urlApi);
}

function refrescarResumen() {
  if (refrescoResumenEnCurso) return refrescoResumenEnCurso;
  const token = (empleadoActual() || {}).token;
  refrescoResumenEnCurso = (async () => {
    const resp = await apiFetch(`${API_RESUMEN_URL}?actualizar=1`);
    const data = await resp.json();
    if (!resp.ok || data.error || (empleadoActual() || {}).token !== token) return;
    ultimoResumen = data;
    actualizarCampana(data);
    if (!statsVista.hidden && !statsContenido.hidden) mostrarStats(data, { replace: true });
    if (!document.getElementById('hoja-avisos').hidden) pintarAvisos(data);
  })().catch(() => {}).finally(() => { refrescoResumenEnCurso = null; });
  return refrescoResumenEnCurso;
}

function pedirResumen() {
  const token = (empleadoActual() || {}).token;
  if (resumenEnCurso && resumenEnCurso.token === token) return resumenEnCurso.promesa;
  const pendiente = { token };
  pendiente.promesa = (async () => {
    const resp = await respuestaResumen(API_RESUMEN_URL);
    const data = await resp.json();
    if (!resp.ok || data.error) throw new Error(data.error || 'No se pudo cargar el resumen');
    if ((empleadoActual() || {}).token !== token) throw new Error('La sesión cambió');
    ultimoResumen = data;
    actualizarCampana(data);
    if (resp.headers.get('X-Resumen-Desactualizado') === '1') refrescarResumen();
    return data;
  })().finally(() => { if (resumenEnCurso === pendiente) resumenEnCurso = null; });
  resumenEnCurso = pendiente;
  return pendiente.promesa;
}

async function abrirFichaPorCodigo(codigo, disparador) {
  if (disparador) disparador.disabled = true;
  try {
    const resp = await apiFetch(`${API_BUSCAR_URL}?codigo=${encodeURIComponent(codigo)}`);
    const data = await resp.json();
    if (data.error) {
      errorFicha.textContent = data.error;
      return;
    }
    cerrarHoja({ sinFoco: true });
    ocultarCobros();
    mostrarFicha(data);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  } catch (err) {
    errorFicha.textContent = 'No se pudo conectar. Revisá tu conexión e intentá de nuevo.';
  } finally {
    if (disparador) disparador.disabled = false;
  }
}

function barrasHtml(filas, formato) {
  const max = Math.max(1, ...filas.map((f) => f.valor));
  return filas.map((f) => `
    <div class="barra-fila" title="${esc(f.etiqueta)}: ${esc(formato(f.valor))}">
      <span class="barra-etiqueta">${esc(f.etiqueta)}</span>
      <span class="barra-pista"><span class="barra-relleno" style="width:${Math.round(Number(f.valor) / max * 100) || 0}%"></span></span>
      <span class="barra-valor">${esc(formato(f.valor))}</span>
    </div>`).join('');
}

function mostrarSkeletonStats() {
  statsContenido.innerHTML = `
    <div class="stats-grilla">
      ${'<div class="stat-tile"><span class="skeleton-bloque skeleton-linea skeleton-linea-corta"></span><span class="skeleton-bloque" style="height:28px;width:60%;margin-top:10px"></span></div>'.repeat(4)}
    </div>`;
}

function mostrarStats(r, opciones) {
  opciones = opciones || {};
  prepararVistaPanel(statsVista);
  if (!r) {
    mostrarSkeletonStats();
    return;
  }

  const o = r.ocupacion;
  const p = r.plata;
  const a = r.avisos;
  const meses = p.porMes.map((m) => {
    const numero = Number(m.clave.slice(5, 7)) - 1;
    return { etiqueta: NOMBRES_MES[numero] || m.clave, valor: Number(m.total) || 0 };
  });
  const ubicaciones = o.porUbicacion.map((u) => ({ etiqueta: u.nombre, valor: u.cantidad }));
  const movimientos = r.hoy.ultimos.map((m) => `
    <li><span class="mov-hora">${esc(m.hora)}</span><span class="mov-texto"><span><strong>${esc(m.codigo)}</strong> · ${esc(m.campo)}${m.nuevo ? ` → ${esc(m.nuevo)}` : ''}</span><span class="mov-usuario">${esc(m.usuario)}</span></span></li>`).join('');

  statsContenido.innerHTML = `
    <div class="stats-grilla">
      <div class="stat-tile">
        <span class="stat-label">En guardería</span>
        <span class="stat-numero">${esc(o.enGuarderia)}</span>
        <span class="stat-sub">${esc(o.retirados)} retirados · ${esc(o.temporales)} temporales</span>
      </div>
      <div class="stat-tile">
        <span class="stat-label">Cobrado este mes</span>
        <span class="stat-numero stat-numero-chico">${esc(formatearMoneda(p.cobradoMes))}</span>
        <span class="stat-sub">${esc(p.pagosMes)} ${p.pagosMes === 1 ? 'pago' : 'pagos'}</span>
      </div>
      <button type="button" class="stat-tile stat-tile-boton" id="stat-deuda">
        <span class="stat-label">Deuda total</span>
        <span class="stat-numero stat-numero-chico stat-rojo">${esc(formatearMoneda(p.deudaTotal))}</span>
        <span class="stat-sub">${esc(p.deudores)} ${p.deudores === 1 ? 'deudor' : 'deudores'} · ver cobros</span>
      </button>
      <button type="button" class="stat-tile stat-tile-boton" id="stat-contratos">
        ${a.cantidadVencidos ? `<span class="stat-label">Contratos vencidos</span>
        <span class="stat-numero stat-rojo">${esc(a.cantidadVencidos)}</span>
        <span class="stat-sub">${esc(a.cantidadPorVencer)} ${a.cantidadPorVencer === 1 ? 'vence' : 'vencen'} en 30 días</span>` : `<span class="stat-label">Contratos</span>
        <span class="stat-numero">${esc(a.cantidadPorVencer)}</span>
        <span class="stat-sub">vencen en 30 días</span>`}
      </button>
    </div>
    <div class="stat-bloque">
      <h3 class="stat-bloque-titulo">Vehículos en guardería por ubicación</h3>
      ${ubicaciones.length ? barrasHtml(ubicaciones, (v) => String(v)) : '<p class="vacio">No hay vehículos en guardería.</p>'}
    </div>
    <div class="stat-bloque">
      <h3 class="stat-bloque-titulo">Cobrado por mes</h3>
      ${barrasHtml(meses, formatearMoneda)}
    </div>
    <div class="stat-bloque">
      <h3 class="stat-bloque-titulo">Hoy · ${esc(r.hoy.movimientos)} ${r.hoy.movimientos === 1 ? 'movimiento' : 'movimientos'}</h3>
      ${movimientos ? `<ul class="mov-lista">${movimientos}</ul>` : '<p class="vacio">Todavía no hubo movimientos hoy.</p>'}
    </div>
    <p class="stat-pie">Actualizado ${esc(r.actualizado)} hs</p>`;

  document.getElementById('stat-deuda').addEventListener('click', () => {
    subirArribaAlInstante();
    cargarYMostrarCobros();
  });
  document.getElementById('stat-contratos').addEventListener('click', () => abrirAvisos(document.getElementById('stat-contratos')));

  if (opciones.replace) {
    history.replaceState({ vista: 'stats', datos: r }, '');
  } else if (opciones.push !== false) {
    history.pushState({ vista: 'stats', datos: r }, '');
  }
  vistaProfundidad = 'stats';
}

async function cargarYMostrarStats() {
  const id = ++pedidoStatsId;
  errorFicha.textContent = '';
  if (ultimoResumen) {
    mostrarStats(ultimoResumen);
  } else {
    mostrarStats(null);
    history.pushState({ vista: 'stats', datos: null }, '');
    vistaProfundidad = 'stats';
  }
  try {
    const data = await pedirResumen();
    if (id !== pedidoStatsId || statsVista.hidden) return;
    mostrarStats(ultimoResumen || data, { replace: true });
  } catch (err) {
    if (id !== pedidoStatsId || statsVista.hidden) return;
    if (!ultimoResumen) statsContenido.innerHTML = '';
    errorFicha.textContent = err.message && err.message !== 'Failed to fetch'
      ? err.message
      : 'No se pudo conectar. Revisá tu conexión e intentá de nuevo.';
  }
}

navStats.addEventListener('click', () => {
  cerrarHoja();
  subirArribaAlInstante();
  cargarYMostrarStats();
});

function actualizarCampana(r) {
  const a = r.avisos;
  const cantidad = a.cantidadVencidos + a.cantidadPorVencer + a.cantidadAfuera;
  campanaContador.textContent = cantidad > 99 ? '99+' : String(cantidad);
  campanaContador.hidden = cantidad === 0;
  btnAvisos.setAttribute('aria-label', cantidad ? `Avisos, ${cantidad}` : 'Avisos');
}

function grupoAvisos(titulo, items, cantidad, tipo, detalle) {
  if (!items.length) return '';
  const extra = cantidad > items.length ? `<p class="aviso-mas">y ${esc(cantidad - items.length)} más</p>` : '';
  // Contratos vencidos o por vencer: al lado, un botón para avisarle al
  // cliente por WhatsApp con el mensaje ya armado.
  const conWhatsapp = tipo === 'vencido' || tipo === 'por-vencer';
  return `
    <h3 class="avisos-grupo">${esc(titulo)} <span>${esc(cantidad)}</span></h3>
    ${items.map((it) => `
      <div class="aviso-fila">
        <button type="button" class="aviso-item" data-codigo="${esc(it.codigo)}">
          <span class="aviso-punto aviso-${tipo}" aria-hidden="true"></span>
          <span class="aviso-textos">
            <span class="aviso-titulo">${esc(it.codigo)} · ${esc(prolijo(it['dueño']) || '-')}</span>
            <span class="aviso-detalle">${esc(detalle(it))}</span>
          </span>
          ${conWhatsapp ? '' : '<svg class="icono-flecha-reciente" aria-hidden="true" focusable="false"><use href="#i-flecha-der" /></svg>'}
        </button>
        ${conWhatsapp ? `<button type="button" class="aviso-wa" data-codigo="${esc(it.codigo)}" data-tipo="${tipo}" data-fecha="${esc(it.fecha_fin || '')}" aria-label="Avisar a ${esc(prolijo(it['dueño']) || 'el cliente')} por WhatsApp"><svg aria-hidden="true" focusable="false"><use href="#i-mensaje" /></svg></button>` : ''}
      </div>`).join('')}
    ${extra}`;
}

// Arma el mensaje del contrato y abre WhatsApp. El teléfono y el
// vehículo se piden al tocar (el resumen de avisos no los trae).
async function avisarContratoPorWhatsapp(boton) {
  // Se abre la pestaña ya, en el mismo toque: si se espera a la búsqueda
  // algunos celulares bloquean la ventana nueva.
  const ventana = window.open('', '_blank');
  const icono = boton.querySelector('use');
  boton.disabled = true;
  if (icono) icono.setAttribute('href', '#i-puntos');
  try {
    const resp = await apiFetch(`${API_BUSCAR_URL}?codigo=${encodeURIComponent(boton.dataset.codigo)}`);
    const v = await resp.json();
    if (!resp.ok || v.error) throw new Error(v.error || 'No se encontró el vehículo');
    const nombre = prolijo(v['dueño'] || '');
    const fecha = boton.dataset.fecha;
    const mensaje = boton.dataset.tipo === 'vencido'
      ? `Hola ${nombre}, te escribimos de ${window.MARCA.nombre}. El contrato de guardería de ${nombreVehiculoCliente(v)} venció el ${fecha}. ¿Querés renovarlo? Avisanos y lo dejamos listo.`
      : `Hola ${nombre}, te escribimos de ${window.MARCA.nombre} para recordarte que el contrato de guardería de ${nombreVehiculoCliente(v)} vence el ${fecha}. ¿Querés renovarlo?`;
    const link = linkWhatsapp(v.telefono, mensaje);
    if (!link) {
      if (ventana) ventana.close();
      mostrarToast(`${nombre || 'Este cliente'} no tiene teléfono cargado`);
      return;
    }
    if (ventana) ventana.location.href = link;
    else window.location.href = link;
  } catch (err) {
    if (ventana) ventana.close();
    mostrarToast(err.message || 'No se pudo armar el mensaje');
  } finally {
    boton.disabled = false;
    if (icono) icono.setAttribute('href', '#i-mensaje');
  }
}

function pintarAvisos(r) {
  if (!r) {
    avisosLista.innerHTML = '<div class="resultado-item resultado-skeleton"><span class="resultado-info"><span class="skeleton-bloque skeleton-linea skeleton-linea-larga"></span><span class="skeleton-bloque skeleton-linea skeleton-linea-corta"></span></span></div>';
    return;
  }
  const a = r.avisos;
  const html =
    grupoAvisos('Contratos vencidos', a.vencidos, a.cantidadVencidos, 'vencido',
      (it) => `Venció el ${it.fecha_fin} (hace ${-it.dias} ${-it.dias === 1 ? 'día' : 'días'})`) +
    grupoAvisos('Contratos por vencer', a.porVencer, a.cantidadPorVencer, 'por-vencer',
      (it) => it.dias === 0 ? `Vence hoy (${it.fecha_fin})` : `Vence el ${it.fecha_fin} (en ${it.dias} ${it.dias === 1 ? 'día' : 'días'})`) +
    grupoAvisos('Retirados, todavía afuera', a.afuera, a.cantidadAfuera, 'afuera',
      (it) => `Lo retiró ${prolijo(it.retirado_por) || 'alguien'}${it.fecha_egreso ? ` el ${it.fecha_egreso}` : ''}`);
  avisosLista.innerHTML = html || '<p class="vacio">No hay avisos: contratos al día y ningún vehículo afuera.</p>';
  avisosLista.querySelectorAll('.aviso-item').forEach((b) => {
    b.addEventListener('click', () => abrirFichaPorCodigo(b.dataset.codigo, b));
  });
  avisosLista.querySelectorAll('.aviso-wa').forEach((b) => {
    b.addEventListener('click', () => avisarContratoPorWhatsapp(b));
  });
}

async function abrirAvisos(disparador) {
  pintarAvisos(ultimoResumen);
  abrirHoja(document.getElementById('hoja-avisos'), disparador || btnAvisos);
  try {
    const data = await pedirResumen();
    if (!document.getElementById('hoja-avisos').hidden) pintarAvisos(ultimoResumen || data);
  } catch (err) {
    if (!ultimoResumen) avisosLista.innerHTML = '<p class="vacio">No se pudieron cargar los avisos. Probá de nuevo en un rato.</p>';
  }
}

btnAvisos.addEventListener('click', () => abrirAvisos(btnAvisos));

// Al entrar se pide el resumen en segundo plano, para el numerito de la
// campana (y para que Estadísticas abra con datos).
async function precargarResumen() {
  if (!empleadoActual()) return;
  try {
    await pedirResumen();
  } catch (err) {}
}

// --- Ajustar el encuadre de una foto ya subida (Editar datos) ---
// Se pide un link firmado de la foto original, se abre el mismo
// recortador y se sube como foto nueva.
const fotoAdmin = document.getElementById('foto-admin');
const fotoAdminVista = document.getElementById('foto-admin-vista');
const btnAjustarFoto = document.getElementById('btn-ajustar-foto');

function actualizarFotoAdmin() {
  const url = vehiculoActual && vehiculoActual.foto_url;
  fotoAdmin.hidden = !url;
  if (url) cargarFotoVehiculo(fotoAdminVista, vehiculoActual.codigo, url);
}

btnEditarAdmin.addEventListener('click', actualizarFotoAdmin);

btnAjustarFoto.addEventListener('click', async () => {
  if (!vehiculoActual || !vehiculoActual.foto_url) return;
  const codigoFoto = vehiculoActual.codigo;
  errorAdmin.textContent = '';
  iniciarCarga(btnAjustarFoto, 'Abriendo foto...');
  let archivo = null;
  try {
    const resp = await apiFetch(API_FOTO_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'original', codigo: codigoFoto }) });
    const data = await resp.json();
    if (data.error) {
      errorAdmin.textContent = data.error;
      return;
    }
    const foto = await window.fetch(data.url, { signal: AbortSignal.timeout(30000) });
    if (!foto.ok) throw new Error('No se pudo abrir la foto original');
    archivo = await foto.blob();
  } catch (err) {
    errorAdmin.textContent = 'No se pudo abrir la foto. Revisá tu conexión e intentá de nuevo.';
    return;
  } finally {
    terminarCarga(btnAjustarFoto);
  }

  let recortada = null;
  if (!vehiculoActual || vehiculoActual.codigo !== codigoFoto) return;
  try {
    recortada = await recortarFoto(archivo);
  } catch (err) {
    errorAdmin.textContent = 'No se pudo abrir la foto.';
  }
  if (!recortada || !vehiculoActual || vehiculoActual.codigo !== codigoFoto) return;

  iniciarCarga(btnAjustarFoto, 'Guardando...');
  try {
    await subirFotoVehiculo(recortada, { usarOriginalActual: true });
  } finally {
    terminarCarga(btnAjustarFoto);
  }
});

// Computadora: la tecla "/" lleva al buscador (si no estás escribiendo).
document.addEventListener('keydown', (e) => {
  if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
  const destino = e.target;
  if (destino && (destino.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(destino.tagName))) return;
  if (vistaFicha.hidden) return;
  e.preventDefault();
  if (tabActual !== 'inicio') navInicio.click();
  setTimeout(() => inputBusqueda.focus(), 50);
});

// --- Estadísticas: General | Temporales ---
// "Temporales" muestra lo que pasó en un mes con las estadías cortas que
// ya cerraron, con ◀ ▶ para ver otros
// meses. Usa la misma caché privada del resumen general.
const statsSegmento = document.getElementById('stats-segmento');
const statsVerGeneral = document.getElementById('stats-ver-general');
const statsVerTemporales = document.getElementById('stats-ver-temporales');
const statsTemporales = document.getElementById('stats-temporales');

const resumenTemporalesPorMes = {};
const refrescosStatsTemporales = new Map();
let mesTemporales = null;
let pedidoTemporalesStatsId = 0;

// La gota del selector: misma forma que la de Código/Dueño.
function animarGotaEn(indicador, dx) {
  if (!indicador.animate || Math.abs(dx) < 1) return;
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const gota = dx < 0 ? '35% 65% 65% 35% / 50% 50% 50% 50%' : '65% 35% 35% 65% / 50% 50% 50% 50%';
  indicador.getAnimations().forEach((a) => a.cancel());
  indicador.animate([
    { transform: `translateX(${dx}px) scale(1, 1)`, borderRadius: '12px', offset: 0 },
    { transform: `translateX(${dx * 0.78}px) scale(0.62, 0.84)`, borderRadius: gota, offset: 0.28 },
    { transform: `translateX(${dx * 0.3}px) scale(0.5, 0.8)`, borderRadius: '50%', offset: 0.55 },
    { transform: 'translateX(0) scale(1.06, 0.95)', borderRadius: '16px', offset: 0.82 },
    { transform: 'translateX(0) scale(1, 1)', borderRadius: '12px', offset: 1 }
  ], { duration: 440, easing: 'cubic-bezier(0.45, 0, 0.25, 1)' });
}

function elegirVistaStats(modo) {
  const temporales = modo === 'temporales';
  if (statsVerTemporales.classList.contains('activo') === temporales) return;
  const indicador = statsSegmento.querySelector('.segmento-indicador');
  const antes = indicador.getBoundingClientRect().left;
  statsVerGeneral.classList.toggle('activo', !temporales);
  statsVerTemporales.classList.toggle('activo', temporales);
  statsVerGeneral.setAttribute('aria-pressed', String(!temporales));
  statsVerTemporales.setAttribute('aria-pressed', String(temporales));
  animarGotaEn(indicador, antes - indicador.getBoundingClientRect().left);
  statsContenido.hidden = temporales;
  statsTemporales.hidden = !temporales;
  if (temporales) cargarStatsTemporales(mesTemporales);
  else if (ultimoResumen) mostrarStats(ultimoResumen, { replace: true });
}

statsVerGeneral.addEventListener('click', () => elegirVistaStats('general'));
statsVerTemporales.addEventListener('click', () => elegirVistaStats('temporales'));

function skeletonStatsTemporales() {
  statsTemporales.innerHTML = `
    <div class="stats-grilla">
      ${'<div class="stat-tile"><span class="skeleton-bloque skeleton-linea skeleton-linea-corta"></span><span class="skeleton-bloque" style="height:28px;width:60%;margin-top:10px"></span></div>'.repeat(4)}
    </div>`;
}

function pintarStatsTemporales(r) {
  const anteriorDeshabilitado = !r.primerMes || r.mes <= r.primerMes;
  const ultimoMes = r.ultimoMes && r.ultimoMes > r.mesActual ? r.ultimoMes : r.mesActual;
  const siguienteDeshabilitado = r.mes >= ultimoMes;
  const serie = r.porMes.map((m) => ({ etiqueta: `${nombreMes(m.clave)} (${m.cantidad})`, valor: Number(m.facturado) || 0 }));
  const tipos = r.porTipo.map((t) => ({ etiqueta: t.tipo, valor: t.cantidad, facturado: t.facturado }));
  const filas = r.estadias.map((e) => {
    const vehiculo = [e.marca, e.modelo].filter(Boolean).map(prolijo).join(' ') || e.tipo || '-';
    return `
      <li class="estadia-fila">
        <span class="estadia-fecha">${esc(e.fecha)}</span>
        <span class="estadia-textos">
          <span class="estadia-dueno">${esc(prolijo(e['dueño']) || '-')}</span>
          <span class="estadia-sub">${esc(vehiculo)}${e.codigo ? ` · ${esc(e.codigo)}` : ''} · ${esc(e.dias)} ${e.dias === 1 ? 'día' : 'días'}</span>
          ${e.nota ? `<span class="estadia-nota">${esc(e.nota)}</span>` : ''}
        </span>
        <span class="estadia-monto">${esc(formatearMoneda(e.monto))}</span>
      </li>`;
  }).join('');

  statsTemporales.innerHTML = `
    <div class="mes-selector">
      <button type="button" class="mes-flecha" id="mes-anterior" aria-label="Mes anterior" ${anteriorDeshabilitado ? 'disabled' : ''}><svg aria-hidden="true" focusable="false"><use href="#i-flecha-izq" /></svg></button>
      <span class="mes-nombre" aria-live="polite">${esc(nombreMes(r.mes, true))}</span>
      <button type="button" class="mes-flecha" id="mes-siguiente" aria-label="Mes siguiente" ${siguienteDeshabilitado ? 'disabled' : ''}><svg aria-hidden="true" focusable="false"><use href="#i-flecha-der" /></svg></button>
    </div>
    <div class="stats-grilla">
      <div class="stat-tile">
        <span class="stat-label">Estadías cerradas</span>
        <span class="stat-numero">${esc(r.cantidad)}</span>
        <span class="stat-sub">${esc(r.activos)} ${r.activos === 1 ? 'activo' : 'activos'} ahora</span>
      </div>
      <div class="stat-tile">
        <span class="stat-label">Facturado</span>
        <span class="stat-numero stat-numero-chico">${esc(formatearMoneda(r.facturado))}</span>
        <span class="stat-sub">promedio ${esc(formatearMoneda(r.promedioPagado))} por estadía</span>
      </div>
      <div class="stat-tile">
        <span class="stat-label">Promedio de estadía</span>
        <span class="stat-numero">${esc(String(r.promedioDias).replace('.', ','))}</span>
        <span class="stat-sub">${r.promedioDias === 1 ? 'día' : 'días'}</span>
      </div>
      <div class="stat-tile">
        <span class="stat-label">Histórico</span>
        <span class="stat-numero stat-numero-chico">${esc(formatearMoneda(r.historico.facturado))}</span>
        <span class="stat-sub">${esc(r.historico.cantidad)} estadías en total</span>
      </div>
    </div>
    <div class="stat-bloque">
      <h3 class="stat-bloque-titulo">Facturado por mes <span class="stat-bloque-nota">(entre paréntesis, estadías)</span></h3>
      ${barrasHtml(serie, formatearMoneda)}
    </div>
    <div class="stat-bloque">
      <h3 class="stat-bloque-titulo">Por tipo</h3>
      ${tipos.length ? barrasHtml(tipos, (v) => `${v} ${v === 1 ? 'estadía' : 'estadías'}`) : '<p class="vacio">Sin estadías este mes.</p>'}
    </div>
    <div class="stat-bloque stat-bloque-ancho">
      <h3 class="stat-bloque-titulo">Estadías de ${esc(nombreMes(r.mes, true).toLowerCase())}</h3>
      ${filas ? `<ul class="estadias-lista">${filas}</ul>` : '<p class="vacio">No se cerró ninguna estadía temporal este mes.</p>'}
    </div>
    <p class="stat-pie">Cada estadía aparece en el mes de su fecha de salida. El histórico incluye todos los meses.</p>`;

  const anterior = document.getElementById('mes-anterior');
  const siguiente = document.getElementById('mes-siguiente');
  anterior.addEventListener('click', () => cargarStatsTemporales(mesVecino(r.mes, -1)));
  siguiente.addEventListener('click', () => cargarStatsTemporales(mesVecino(r.mes, 1)));
}

function refrescarStatsTemporales(clave) {
  if (refrescosStatsTemporales.has(clave)) return refrescosStatsTemporales.get(clave);
  const token = (empleadoActual() || {}).token;
  const promesa = (async () => {
    const resp = await apiFetch(`${API_RESUMEN_URL}?tipo=temporales&mes=${encodeURIComponent(clave)}&actualizar=1`);
    const data = await resp.json();
    if (!resp.ok || data.error || (empleadoActual() || {}).token !== token) return;
    resumenTemporalesPorMes[clave] = data;
    if (mesTemporales === clave && !statsTemporales.hidden) pintarStatsTemporales(data);
  })().catch(() => {}).finally(() => refrescosStatsTemporales.delete(clave));
  refrescosStatsTemporales.set(clave, promesa);
  return promesa;
}

async function cargarStatsTemporales(mes) {
  const id = ++pedidoTemporalesStatsId;
  const clave = mes || mesTemporales || hoyLocal().slice(0, 7);
  mesTemporales = clave;
  if (resumenTemporalesPorMes[clave]) pintarStatsTemporales(resumenTemporalesPorMes[clave]);
  else skeletonStatsTemporales();
  try {
    const resp = await respuestaResumen(
      `${API_RESUMEN_URL}?tipo=temporales&mes=${encodeURIComponent(clave)}`);
    const data = await resp.json();
    if (!resp.ok || data.error) throw new Error(data.error || 'No se pudo cargar la estadística');
    if (!data.porMes) throw new Error('No se pudo cargar la estadística');
    resumenTemporalesPorMes[clave] = data;
    if (resp.headers.get('X-Resumen-Desactualizado') === '1') refrescarStatsTemporales(clave);
    if (id !== pedidoTemporalesStatsId || statsTemporales.hidden) return;
    pintarStatsTemporales(resumenTemporalesPorMes[clave] || data);
  } catch (err) {
    if (id !== pedidoTemporalesStatsId || statsTemporales.hidden) return;
    if (!resumenTemporalesPorMes[clave]) {
      statsTemporales.innerHTML = `<p class="vacio">${esc(err.message && err.message !== 'Failed to fetch' ? err.message : 'No se pudo conectar. Revisá tu conexión e intentá de nuevo.')}</p>`;
    }
  }
}

async function iniciarConSesion() {
  mostrarEstadoAcceso('Comprobando tu acceso…');
  try {
    if (!empleadoActual()) await restaurarSesionDispositivo();
    iniciarApp();
  } finally { ocultarEstadoAcceso(); }
}

iniciarConSesion();
programarActualizarNav();

