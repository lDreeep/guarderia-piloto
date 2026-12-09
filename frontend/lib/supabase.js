// Transporte privado del servidor. Nunca importar este módulo en la página.
async function solicitar(ruta, opciones = {}) {
  const { url, key } = opciones.config || {
    url: process.env.SUPABASE_URL, key: process.env.SUPABASE_SERVICE_ROLE_KEY
  };
  if (!url || !key) throw new Error('Supabase sin configurar');
  const headers = { apikey: key, 'Content-Type': 'application/json' };
  if (!key.startsWith('sb_secret_')) headers.Authorization = `Bearer ${key}`;
  if (opciones.prefer) headers.Prefer = opciones.prefer;
  const respuesta = await fetch(`${url}/rest/v1/${ruta}`, {
    method: opciones.metodo || 'GET', headers,
    signal: AbortSignal.timeout(opciones.timeoutMs || 15000),
    ...(opciones.datos === undefined ? {} : { body: JSON.stringify(opciones.datos) })
  });
  if (respuesta.status === 204 && respuesta.ok) return [];
  const resultado = await respuesta.json().catch(() => {
    if (respuesta.ok) throw new Error('Respuesta JSON inválida de Supabase');
    return {};
  });
  if (!respuesta.ok) {
    const error = new Error(opciones.errorPublico || resultado.message || `Supabase respondió ${respuesta.status}`);
    error.codigo = resultado.code;
    error.status = respuesta.status;
    throw error;
  }
  return resultado;
}

module.exports = { solicitar };
