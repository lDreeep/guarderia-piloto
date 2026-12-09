// Generado por `npm run marca` a partir de marca.json. No editar a mano.
window.MARCA = Object.freeze({
  "nombre": "Guardería Demo",
  "nombreCorto": "Guardería",
  "ciudad": "Pinamar",
  "provincia": "Buenos Aires",
  "horarioCierre": "20hs",
  "ubicaciones": [
    "Galpón 1",
    "Galpón 2",
    "Taller"
  ],
  "tipos": [
    {
      "codigo": "UTV",
      "nombre": "UTV",
      "plural": "UTV",
      "imagen": "utv"
    },
    {
      "codigo": "ATV",
      "nombre": "Cuatriciclo",
      "plural": "Cuatriciclos",
      "imagen": "atv"
    },
    {
      "codigo": "MX",
      "nombre": "Moto",
      "plural": "Motos",
      "imagen": "mx"
    }
  ],
  "modosContrato": [
    "Mensual",
    "Semestral",
    "Anual"
  ],
  "ventas": {
    "activado": true,
    "ubicaciones": [
      "Salón",
      "Depósito",
      "Taller"
    ],
    "instagram": "",
    "mapa": "",
    "tourLocal": ""
  }
});

// Completa en la página los textos y listas que dependen de la marca.
(function () {
  const M = window.MARCA;
  document.querySelectorAll('[data-marca="nombre"]').forEach((el) => { el.textContent = M.nombre; });
  document.querySelectorAll('[data-marca="ciudad"]').forEach((el) => { el.textContent = M.ciudad + ', ' + M.provincia; });
  document.querySelectorAll('img[data-marca-alt]').forEach((el) => { el.alt = M.nombre; });
  document.querySelectorAll('select[data-marca="ubicaciones"]').forEach((sel) => {
    M.ubicaciones.forEach((u) => sel.add(new Option(u, u)));
  });
  document.querySelectorAll('select[data-marca="tipos"]').forEach((sel) => {
    // En la app interna se muestra el código (corto, entra en el selector); el catálogo usa el nombre.
    M.tipos.forEach((t) => sel.add(new Option(t.codigo, t.codigo)));
  });
  document.querySelectorAll('select[data-marca="modos"]').forEach((sel) => {
    M.modosContrato.forEach((x) => sel.add(new Option(x, x)));
  });
  document.querySelectorAll('datalist[data-marca="ubicaciones-ventas"]').forEach((lista) => {
    M.ventas.ubicaciones.forEach((u) => lista.appendChild(new Option(u)));
  });
  if (!M.ventas.activado) {
    document.documentElement.classList.add('sin-ventas');
    // Las opciones de una lista no se pueden ocultar con CSS en todos los celulares.
    document.querySelectorAll('option[data-solo-ventas]').forEach((op) => op.remove());
  }
})();
