const CAMPOS_MOVIMIENTOS = 'movimientos(tipo,fecha,titulo,detalle,monto,empleado)';
const ORDEN_MOVIMIENTOS = '&movimientos.order=fecha.desc,id.desc&movimientos.limit=150';
const SELECT_FICHA = `*,pagos(id,fecha,monto,comprobante_url),autorizados(nombre,dni),servicios(fecha,descripcion),${CAMPOS_MOVIMIENTOS}`;

function conHistorial(vehiculo) {
  const { movimientos, ...datos } = vehiculo;
  if (Array.isArray(movimientos)) datos.historial = movimientos;
  return datos;
}

module.exports = { CAMPOS_MOVIMIENTOS, ORDEN_MOVIMIENTOS, SELECT_FICHA, conHistorial };
