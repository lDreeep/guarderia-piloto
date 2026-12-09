// Se carga antes de app.js; las funciones se ejecutan con la app ya iniciada.
function resaltarBusqueda(valor, consulta, marca = false) {
  const texto = String(valor ?? '');
  if (!consulta) return esc(texto);
  const normalizar = (v) => String(v).toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '');
  const posiciones = [];
  let normalizado = '';
  for (let i = 0; i < texto.length; i++) {
    let letra = normalizar(texto[i]);
    if (marca) letra = letra.replace(/[^a-z0-9]/g, '');
    for (const c of letra) { normalizado += c; posiciones.push(i); }
  }
  const resaltados = new Set();
  for (let palabra of normalizar(consulta).trim().split(/\s+/)) {
    if (marca) palabra = palabra.replace(/[^a-z0-9]/g, '');
    if (!palabra) continue;
    let desde = 0, inicio;
    while ((inicio = normalizado.indexOf(palabra, desde)) !== -1) {
      for (let i = posiciones[inicio]; i <= posiciones[inicio + palabra.length - 1]; i++) resaltados.add(i);
      desde = inicio + palabra.length;
    }
  }
  let html = '', abierto = false;
  for (let i = 0; i < texto.length; i++) {
    const coincide = resaltados.has(i);
    if (coincide !== abierto) html += coincide ? '<mark>' : '</mark>';
    abierto = coincide;
    html += esc(texto[i]);
  }
  return html + (abierto ? '</mark>' : '');
}

function mostrarBusquedaUnificada(data, texto, opciones = {}) {
  const filas = data.resultados || (data.codigo ? [data] : []);
  mostrarResultados(filas, { ...opciones, texto });
  if (!filas.length) {
    const aviso = document.createElement('p');
    aviso.className = 'vacio';
    aviso.textContent = 'No se encontraron vehículos';
    resultadosLista.appendChild(aviso);
  }
  if (!data.hayMas || (opciones.push === false && !opciones.paginando)) return;
  const version = versionBusqueda;
  const boton = document.createElement('button');
  boton.type = 'button';
  boton.className = 'btn-outline';
  boton.textContent = 'Ver más';
  boton.addEventListener('click', async () => {
    boton.disabled = true;
    boton.textContent = 'Cargando...';
    try {
      const resp = await apiFetch(`${API_BUSCAR_URL}?q=${encodeURIComponent(texto)}&desde=${data.siguiente}`);
      const siguiente = await resp.json();
      if (version !== versionBusqueda || !boton.isConnected) return;
      if (!resp.ok || siguiente.error || !Array.isArray(siguiente.resultados)) throw new Error('No se pudo cargar');
      const resultados = [...filas, ...siguiente.resultados];
      mostrarBusquedaUnificada({ ...siguiente, resultados }, texto, { push: false, paginando: true });
      history.replaceState({ vista: 'resultados', datos: resultados }, '');
    } catch (_) {
      if (version === versionBusqueda) {
        boton.disabled = false;
        boton.textContent = 'Reintentar cargar más';
      }
    }
  });
  resultadosLista.appendChild(boton);
}
