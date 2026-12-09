// La foto se prepara localmente; Cancelar no modifica la foto guardada.
for (const modo of ['nuevo', 'editar']) {
  const prefijo = `foto-temporal-${modo}`;
  const input = document.getElementById(`input-${prefijo}`);
  const camara = document.getElementById(`btn-${prefijo}-camara`);
  const galeria = document.getElementById(`btn-${prefijo}-galeria`);
  const lista = document.getElementById(`${prefijo}-lista`);
  const form = modo === 'nuevo' ? formNuevoTemporal : formEditarTemporal;
  const error = modo === 'nuevo' ? errorNuevoTemporal : errorEditarTemporal;
  const botones = [camara, galeria];
  camara.addEventListener('click', () => dispararSelectorArchivo(input, true));
  galeria.addEventListener('click', () => dispararSelectorArchivo(input, false));
  input.addEventListener('change', async () => {
    const archivo = input.files[0];
    if (!archivo || form.hidden) return;
    const version = fotoTemporalVersion;
    const codigo = modo === 'editar' ? vehiculoTemporalActual?.codigo : null;
    const botonGuardar = form.querySelector('button[type="submit"]');
    const estabaDeshabilitado = botonGuardar.disabled;
    botonGuardar.disabled = true;
    error.textContent = '';
    marcarBotonesProcesando(botones, true, 'Procesando...');
    try {
      const recorte = await recortarFoto(archivo);
      if (!recorte) return;
      const original = await achicarOriginal(archivo).catch(() => null);
      if (version !== fotoTemporalVersion || form.hidden ||
          (modo === 'editar' && vehiculoTemporalActual?.codigo !== codigo)) return;
      fotoTemporalPendiente = recorte;
      fotoTemporalOriginal = original;
      lista.hidden = false;
    } catch (_) {
      if (version === fotoTemporalVersion && !form.hidden) error.textContent = 'No se pudo procesar la foto. Probá con otra.';
    } finally {
      input.value = '';
      marcarBotonesProcesando(botones, false);
      botonGuardar.disabled = estabaDeshabilitado;
    }
  });
}
