# Prueba de la base en un Postgres 16 local

Comprueba que `supabase/instalar.sql` arma una base que funciona: cuentas,
alta, pago (sin duplicar al reintentar), informe, autorizados, servicios,
edición, foto, búsqueda, resumen, temporales (alta y conversión), anular
pago, baja, ventas, cierre de sesión, y que la clave pública no puede
llamar a ninguna función.

```bash
createdb prueba
psql -d prueba -v ON_ERROR_STOP=1 -f tests/base/antes.sql -f supabase/instalar.sql -f tests/base/despues.sql
psql -d prueba -f tests/base/flujo.sql
```

El último comando tiene que terminar con
`ERROR: permission denied for function resumen_general_app` (es lo esperado:
la clave pública no tiene acceso). Antes de eso no tiene que haber errores.
