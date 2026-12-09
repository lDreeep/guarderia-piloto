const { huella } = require('./dispositivo');
const { UUID } = require('./comprobantes');
const BUCKET_FOTOS = 'fotos-vehiculos';
function rutaFoto(usuario, id, clase) {
  if (!usuario || !UUID.test(id || '') || !['recorte', 'original'].includes(clase)) return null;
  return `${huella(usuario)}/${id.toLowerCase()}/${clase}.jpg`;
}
function rutaReferencia(referencia) {
  return /^sb-foto:[a-f0-9]{64}\/[a-f0-9-]{36}\/(recorte|original)\.jpg$/.test(referencia || '')
    ? referencia.slice('sb-foto:'.length) : null;
}
module.exports = { BUCKET_FOTOS, rutaFoto, rutaReferencia };
