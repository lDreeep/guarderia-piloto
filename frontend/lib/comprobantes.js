const { huella } = require('./dispositivo');

const BUCKET = 'comprobantes-pagos';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TIPOS = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png' };

function rutaComprobante(usuario, id, tipo) {
  if (!UUID.test(id || '') || !TIPOS[tipo] || !usuario) return null;
  return `${huella(usuario)}/${id.toLowerCase()}.${TIPOS[tipo]}`;
}

async function storage(ruta, cuerpo) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const url = process.env.SUPABASE_URL;
  if (!key || !url) throw new Error('Storage sin configurar');
  const headers = { apikey: key, 'Content-Type': 'application/json' };
  if (!key.startsWith('sb_secret_')) headers.Authorization = `Bearer ${key}`;
  const resp = await fetch(`${url}/storage/v1/${ruta}`, {
    method: 'POST', headers, body: JSON.stringify(cuerpo), signal: AbortSignal.timeout(15000)
  });
  if (!resp.ok) throw new Error(`Storage respondió ${resp.status}`);
  return resp.json();
}

function urlStorage(ruta) {
  const base = new URL(process.env.SUPABASE_URL);
  if (typeof ruta !== 'string' || !ruta) throw new Error('URL de Storage inválida');
  const url = new URL(ruta.startsWith('/object/') ? `/storage/v1${ruta}` : ruta,
    `${base.origin}/storage/v1/`);
  if (url.origin !== base.origin || !url.pathname.startsWith('/storage/v1/')) {
    throw new Error('URL de Storage inválida');
  }
  return url.href;
}

module.exports = { BUCKET, UUID, TIPOS, rutaComprobante, storage, urlStorage };
