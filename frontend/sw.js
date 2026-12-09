// Copia local de la app. Las APIs y los datos privados nunca se cachean.
// HTML y código: internet sin caché HTTP; copia local solo al fallar la red.
// Una demora de internet no se interpreta como una versión vieja disponible.
const VERSION = 'guarderia-v48';
const NUCLEO = [
  './',
  './index.html',
  './style.css',
  './marca.css',
  './marca.js',
  './app.js',
  './ui/tema.js',
  './ui/formato.js',
  './ui/actualizaciones.js',
  './ui/busqueda.js',
  './ui/fotos-temporales.js',
  './ventas/ventas.js',
  './ventas/ventas.css',
  './manifest.json',
  './assets/logo-completo-blanco.png',
  './assets/logo-completo.png',
  './assets/logo-isotipo.png',
  './assets/login-fondo.jpg',
  './assets/icono-blanco-192.png',
  './assets/icono-iphone-180.png',
  './assets/icono-blanco-512.png'
];

self.addEventListener('install', (evento) => {
  evento.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    const esenciales = NUCLEO.filter((p) => !p.includes('/assets/'));
    // Si falla un archivo esencial, no se activa una instalación incompleta.
    await cache.addAll(esenciales.map((p) => new Request(p, { cache: 'reload' })));
    await Promise.allSettled(NUCLEO.filter((p) => p.includes('/assets/')).map((p) => cache.add(new Request(p, { cache: 'reload' }))));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (evento) => {
  evento.waitUntil((async () => {
    const claves = await caches.keys();
    await Promise.all(claves.filter((c) => c.startsWith('guarderia-v') && c !== VERSION).map((c) => caches.delete(c)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (evento) => {
  if (evento.data?.tipo === 'CONSULTAR_VERSION' && evento.ports?.[0]) evento.ports[0].postMessage({version:VERSION});
});

async function primeroInternet(pedido) {
  const cache = await caches.open(VERSION);
  try {
    const respuesta = await fetch(pedido, { cache: 'no-store' });
    if (respuesta.ok) {
      // Un fallo de almacenamiento no invalida una respuesta nueva de internet.
      try { await cache.put(pedido, respuesta.clone()); } catch (_) {}
      return respuesta;
    }
    if (respuesta.status < 500) return respuesta;
    const copia = await copiaLocal(cache, pedido);
    return copia || respuesta;
  } catch (err) {
    const guardada = await copiaLocal(cache, pedido);
    if (guardada) return guardada;
    throw err;
  }
}

async function copiaLocal(cache, pedido) {
  return await cache.match(pedido, { ignoreSearch: true }) ||
    (pedido.mode === 'navigate' ? await cache.match('./index.html') : null);
}

async function primeroGuardada(pedido, evento) {
  const cache = await caches.open(VERSION);
  const guardada = await cache.match(pedido);
  const actualizar = fetch(pedido).then(async (respuesta) => {
    if (respuesta && respuesta.ok) await cache.put(pedido, respuesta.clone());
    return respuesta;
  }).catch(() => guardada);
  evento.waitUntil(actualizar);
  return guardada || actualizar;
}

self.addEventListener('fetch', (evento) => {
  const pedido = evento.request;
  if (pedido.method !== 'GET') return;
  const url = new URL(pedido.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;
  // El catálogo público no pasa por la copia local de la app.
  if (url.pathname.startsWith('/stock/') || url.pathname.startsWith('/catalogo/')) return;

  if (url.pathname.includes('/assets/')) {
    evento.respondWith(primeroGuardada(pedido, evento));
    return;
  }
  if (pedido.mode === 'navigate' || /\.(html|css|js|json)$/.test(url.pathname) || url.pathname.endsWith('/')) {
    evento.respondWith(primeroInternet(pedido));
  }
});
