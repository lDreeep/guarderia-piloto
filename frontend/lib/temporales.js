// Consulta a la base (Supabase) con la clave privada del servidor.
const { solicitar } = require('./supabase');

async function consultar(ruta, datos) {
  return solicitar(ruta, { metodo: datos === undefined ? 'GET' : 'POST', datos });
}

module.exports = { consultar };
