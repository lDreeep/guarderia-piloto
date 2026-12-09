// Actualización de la PWA sin cerrar sesiones ni descartar formularios.
(() => {
  if (!('serviceWorker' in navigator) || !(location.protocol === 'https:' || location.hostname === 'localhost')) return;
  let registro = null, comprobando = false, ultimaComprobacion = 0;
  let huboUso = false, recargando = false, aviso = false;
  let teniaControlador = !!navigator.serviceWorker.controller;
  for (const evento of ['pointerdown','keydown','input','submit']) {
    document.addEventListener(evento, () => { huboUso = true; }, { capture: true, once: true });
  }
  function versionControlador() {
    return new Promise((resolve) => {
      const worker = navigator.serviceWorker.controller;
      if (!worker) return resolve(null);
      const canal = new MessageChannel();
      const terminar = (v) => { clearTimeout(timer); canal.port1.close(); canal.port2.close(); resolve(v); };
      const timer = setTimeout(() => terminar(null), 2000);
      canal.port1.onmessage = (e) => terminar(/^guarderia-v\d+$/.test(e.data?.version) ? e.data.version : null);
      worker.postMessage({ tipo:'CONSULTAR_VERSION' }, [canal.port2]);
    });
  }
  navigator.serviceWorker.addEventListener('controllerchange', async () => {
    // Instalarla por primera vez no requiere volver a cargar la página.
    if (!teniaControlador) { teniaControlador = true; return; }
    if (recargando) return;
    const version = await versionControlador();
    if (!version || recargando) return;
    let yaAplicada = false;
    try { yaAplicada = sessionStorage.getItem('app.versionRecargada') === version; } catch (_) {}
    if (yaAplicada) return;
    const enFormulario = document.activeElement?.closest?.('form');
    if (!huboUso && !enFormulario) {
      recargando = true;
      try { sessionStorage.setItem('app.versionRecargada', version); } catch (_) {}
      location.reload();
    } else if (!aviso && typeof mostrarToast === 'function') {
      aviso = true;
      mostrarToast('Hay una actualización lista. Terminá lo que estás haciendo y recargá la app.');
    }
  });
  async function comprobar() {
    if (!registro || comprobando || document.hidden || Date.now()-ultimaComprobacion < 60000) return;
    comprobando = true;
    ultimaComprobacion = Date.now();
    try { await registro.update(); } catch (_) {} finally { comprobando = false; }
  }
  async function registrar() {
    try {
      registro = await navigator.serviceWorker.register('sw.js', { updateViaCache:'none' });
      await comprobar();
    } catch (_) { /* Sin conexión, la página sigue funcionando con lo disponible. */ }
  }
  if (document.readyState === 'complete') registrar();
  else window.addEventListener('load', registrar, { once:true });
  window.addEventListener('pageshow', comprobar);
  document.addEventListener('visibilitychange', comprobar);
})();
