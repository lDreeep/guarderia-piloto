// Utilidades compartidas de presentación. Cargar antes de app.js.
// No lee el DOM ni realiza peticiones. Mantiene los formatos de la app.

const PALABRAS_CHICAS = ['de', 'del', 'la', 'las', 'los', 'y', 'e'];
const NOMBRES_MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const NOMBRES_MES_LARGO = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const FORMATO_FECHA_LOCAL = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Argentina/Buenos_Aires', year: 'numeric', month: '2-digit', day: '2-digit'
});

function slugMarca(marca) {
  return String(marca || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function formatearFechaRelativa(valor) {
  if (!valor) return '';
  const fecha = new Date(valor);
  if (isNaN(fecha.getTime())) return '';

  const ahora = new Date();
  const hora = String(fecha.getHours()).padStart(2, '0') + ':' + String(fecha.getMinutes()).padStart(2, '0');

  if (fecha.toDateString() === ahora.toDateString()) return `Hoy, ${hora}`;

  const ayer = new Date(ahora);
  ayer.setDate(ahora.getDate() - 1);
  if (fecha.toDateString() === ayer.toDateString()) return `Ayer, ${hora}`;

  return formatearFecha(valor);
}

function soloFecha(valor) {
  if (!valor) return '';
  return String(valor).slice(0, 10);
}

function hoyLocal() {
  const partes = Object.fromEntries(FORMATO_FECHA_LOCAL.formatToParts(new Date()).map((p) => [p.type, p.value]));
  return `${partes.year}-${partes.month}-${partes.day}`;
}

function formatearFecha(valor) {
  if (!valor) return '-';
  // Una fecha sola ("2026-03-01", como la manda la base rápida y la
  // solapa Pagos) se lee tal cual: si se la convierte a Date la toma
  // como medianoche UTC y en Argentina se mostraba el día anterior.
  const soloDia = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(valor).trim());
  if (soloDia) return `${soloDia[3]}/${soloDia[2]}/${soloDia[1]}`;
  const fecha = new Date(valor);
  if (isNaN(fecha.getTime())) return String(valor);
  const dia = String(fecha.getDate()).padStart(2, '0');
  const mes = String(fecha.getMonth() + 1).padStart(2, '0');
  return `${dia}/${mes}/${fecha.getFullYear()}`;
}

function prolijo(texto) {
  const t = String(texto == null ? '' : texto);
  // Solo se toca si está todo en MAYÚSCULAS o todo en minúsculas
  // ("pepito", "can-am x3"); si alguien lo escribió mezclado, se respeta.
  if (!t || !/[A-Za-zÁÉÍÓÚÑáéíóúñ]/.test(t)) return t;
  if (t !== t.toUpperCase() && t !== t.toLowerCase()) return t;
  let primera = true;
  return t.replace(/[A-Za-zÁÉÍÓÚÜÑáéíóúüñ0-9]+/g, (p) => {
    const esPrimera = primera;
    primera = false;
    if (p.length === 1 || /\d/.test(p) || !/[AEIOUÁÉÍÓÚaeiouáéíóú]/.test(p)) return p.toUpperCase();
    const min = p.toLowerCase();
    if (!esPrimera && PALABRAS_CHICAS.includes(min)) return min;
    return min.charAt(0).toUpperCase() + min.slice(1);
  });
}

function linkWhatsapp(telefono, mensaje) {
  const limpio = String(telefono || '').replace(/[^0-9]/g, '');
  if (!limpio) return '';
  return `https://wa.me/${limpio}?text=${encodeURIComponent(mensaje)}`;
}

function esc(texto) {
  return String(texto == null ? '' : texto)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function nombreMes(clave, largo) {
  const n = Number(String(clave).slice(5, 7)) - 1;
  const nombre = (largo ? NOMBRES_MES_LARGO : NOMBRES_MES)[n] || clave;
  return largo ? `${nombre.charAt(0).toUpperCase()}${nombre.slice(1)} ${String(clave).slice(0, 4)}` : nombre;
}

function mesVecino(clave, delta) {
  const d = new Date(Number(clave.slice(0, 4)), Number(clave.slice(5, 7)) - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}
