// Aplica el tema guardado antes de pintar la página, para que no se vea un
// parpadeo del tema equivocado al cargar. Va en un archivo aparte (y no
// dentro de index.html) porque la política de seguridad (CSP) no permite
// código escrito dentro de la página.
(function () {
  try {
    var guardado = localStorage.getItem('tema-preferido');
    if (guardado === 'claro' || guardado === 'oscuro') {
      document.documentElement.setAttribute('data-tema', guardado);
    }
    var menu = localStorage.getItem('menu-lateral');
    if (menu === 'claro' || menu === 'compacto') {
      document.documentElement.setAttribute('data-menu', menu);
    }
  } catch (err) {}
})();
