const crypto = require('node:crypto');
const { consultar } = require('../lib/temporales');
const { huella } = require('../lib/cuentas');
const marca = require('../lib/marca.json');
const { UUID, storage, urlStorage } = require('../lib/comprobantes');
const ACCIONES_CATALOGO=new Set(['catalogoRenovar','catalogoGuardar','catalogoDesactivar','consultaEstado']);
const ACCIONES = new Set(['crear','editar','reservar','cancelarReserva','vender','reabrir','subirFoto','quitarFoto','ordenarFotos','eliminar',...ACCIONES_CATALOGO]);

function imagenVentas(valor) {
  if (typeof valor !== 'string' || valor.length > 2800000) throw new Error('La foto debe pesar menos de 2 MB');
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(valor);
  if (!m) throw new Error('La foto debe ser JPEG, PNG o WebP');
  const bytes = Buffer.from(m[2], 'base64');
  if (!bytes.length || bytes.length >= 2097152 || bytes.toString('base64') !== m[2]) throw new Error('La foto debe pesar menos de 2 MB');
  const valido = m[1] === 'image/jpeg' ? bytes.length>3 && bytes[0]===255 && bytes[1]===216 && bytes[2]===255
    : m[1] === 'image/png' ? bytes.subarray(0,8).toString('hex')==='89504e470d0a1a0a'
      : bytes.subarray(0,4).toString()==='RIFF' && bytes.subarray(8,12).toString()==='WEBP';
  if (!valido) throw new Error('El contenido de la foto no coincide con su formato');
  return { bytes, tipo:m[1], extension:({'image/jpeg':'jpg','image/png':'png','image/webp':'webp'})[m[1]] };
}

async function firmarFotos(datos) {
  const fotos = [...(datos.foto ? [datos.foto] : []), ...(datos.vehiculo?.fotos || []),
    ...(datos.resultados || []).flatMap(v => v.fotos || [])];
  // Limita la concurrencia para listas con muchas portadas.
  for (let i=0;i<fotos.length;i+=8) await Promise.all(fotos.slice(i,i+8).map(async foto => {
    const r=await storage(`object/sign/ventas-fotos/${foto.ruta}`,{expiresIn:3600});
    foto.url=urlStorage(r.signedURL || r.signedUrl);
    delete foto.ruta;
  }));
  return datos;
}

async function borrarFotosVentas(rutas) {
  const url=process.env.SUPABASE_URL,key=process.env.SUPABASE_SERVICE_ROLE_KEY;
  const headers={apikey:key,'Content-Type':'application/json'};
  if (!key.startsWith('sb_secret_')) headers.Authorization=`Bearer ${key}`;
  const r=await fetch(`${url}/storage/v1/object/ventas-fotos`,{method:'DELETE',headers,
    body:JSON.stringify({prefixes:rutas.filter(x=>typeof x==='string' && /^[a-f0-9]{64}\/[a-f0-9-]{36}\.(jpg|png|webp)$/.test(x))}),
    signal:AbortSignal.timeout(15000)});
  if (!r.ok) throw new Error(`Storage respondió ${r.status}`);
}

module.exports = async (req,res) => {
  // Importar desde MercadoLibre: vive acá para no pasar el límite de 12 funciones de Vercel Hobby.
  if (req.method==='GET' && req.query && (req.query.mlLink!==undefined || req.query.mlFoto!==undefined)) return require('../lib/mercadolibre-api')(req,res);
  res.setHeader('Cache-Control','private, no-store');
  if (!marca.ventas.activado) return res.status(404).json({error:'Ventas no está activado'});
  if (!['GET','POST'].includes(req.method)) return res.status(405).json({error:'Método no permitido'});
  const token=/^Bearer ([a-f0-9-]{72})$/i.exec(req.headers.authorization || '');
  if (!token) return res.status(401).json({error:'Sesión vencida',sesionInvalida:true});
  const b=req.body || {},q=req.query || {};
  let action=req.method==='GET' ? (q.catalogo==='1'?'catalogo':q.consultas==='1'?'consultas':q.codigo ? 'ficha':'lista') : b.action;
  const codigo=req.method==='GET' ? q.codigo : b.codigo;
  if ((codigo!==undefined && (typeof codigo!=='string' || !/^V-\d{3,12}$/.test(codigo))) ||
      (req.method==='GET' && !q.codigo && q.lista!=='1' && !['catalogo','consultas'].includes(action)) ||
      (req.method==='POST' && (!ACCIONES.has(action) || !UUID.test(b.operacionId || '') || (action!=='crear' && !ACCIONES_CATALOGO.has(action) && !codigo)))) {
    return res.status(400).json({error:'Datos de operación inválidos'});
  }
  const rpc = (accion,datos={},id=null) => consultar('rpc/ventas_sesion_app',{
    p_token_hash:huella(token[1]),p_accion:accion,p_id:id,p_codigo:codigo || null,p_datos:datos
  });
  const responder = async (r) => {
    if (r?.sesionInvalida) return res.status(401).json({error:'Sesión vencida',sesionInvalida:true});
    if (r?.sinPermiso) return res.status(403).json({error:'No tenés permiso para esta acción'});
    if (r?.ok!==true) throw new Error('Respuesta de ventas incompleta');
    return res.status(200).json(await firmarFotos(r));
  };
  try {
    if(ACCIONES_CATALOGO.has(action)||['catalogo','consultas'].includes(action)){
      const datos=action==='consultaEstado'?{consultaId:b.consultaId,estado:b.estado}:['catalogoRenovar','catalogoGuardar'].includes(action)?b.opciones:{};
      if(!datos||typeof datos!=='object'||Array.isArray(datos)||(action==='consultaEstado'&&!UUID.test(b.consultaId||'')))return res.status(400).json({error:'Datos inválidos'});
      return await responder(await require('../lib/catalogo').accionPrivada(token[1],action,req.method==='POST'?b.operacionId.toLowerCase():null,datos));
    }
    if (action==='eliminar') {
      const r=await consultar('rpc/ventas_eliminar_app',{
        p_token_hash:huella(token[1]),p_id:b.operacionId.toLowerCase(),p_codigo:codigo
      });
      // La ficha ya se borró: si falla el borrado de las fotos, solo queda espacio ocupado.
      if (r?.ok===true && Array.isArray(r.rutas) && r.rutas.length) {
        try { await borrarFotosVentas(r.rutas); } catch(_) { console.error('Ventas: no se pudieron borrar fotos'); }
      }
      if (r) delete r.rutas;
      return await responder(r);
    }
    let datos = ['crear','editar'].includes(action) ? b.datos : action==='reservar' ? b.reserva : action==='vender' ? b.venta
      : action==='quitarFoto' ? {fotoId:b.fotoId} : action==='ordenarFotos' ? {fotos:b.fotos} : {};
    if (action==='subirFoto') {
      const acceso=await rpc('ficha');
      if (acceso?.ok!==true) return responder(acceso);
      let imagen;
      try { imagen=imagenVentas(b.imagen); } catch(e) { return res.status(400).json({error:e.message}); }
      // La identidad real se consulta por el mismo sistema de cuentas.
      const sesion=await consultar('rpc/cuentas_app_accion',{p_accion:'verificarSesion',p_datos:{_token_hash:huella(token[1])}});
      if (!sesion?.ok || sesion.debeCambiar) return res.status(401).json({error:'Sesión vencida',sesionInvalida:true});
      if (!['admin','ventas'].includes(sesion.rol)) return res.status(403).json({error:'No tenés permiso para esta acción'});
      const path=`${huella(sesion.usuario)}/${b.operacionId.toLowerCase()}.${imagen.extension}`;
      const url=process.env.SUPABASE_URL,key=process.env.SUPABASE_SERVICE_ROLE_KEY;
      const headers={apikey:key,'Content-Type':imagen.tipo,'x-upsert':'false'};
      if (!key.startsWith('sb_secret_')) headers.Authorization=`Bearer ${key}`;
      const subida=await fetch(`${url}/storage/v1/object/ventas-fotos/${path}`,{method:'POST',headers,body:imagen.bytes,signal:AbortSignal.timeout(20000)});
      if (!subida.ok) {
        const error=await subida.json().catch(()=>({}));
        if (Number(error.statusCode)!==409 && error.error!=='Duplicate' && error.code!=='Duplicate' && subida.status!==409) throw new Error('No se pudo subir la foto');
      }
      datos={extension:imagen.extension,hash:crypto.createHash('sha256').update(imagen.bytes).digest('hex')};
    }
    if (!datos || typeof datos!=='object' || Array.isArray(datos)) return res.status(400).json({error:'Datos inválidos'});
    // Un vehículo nuevo tiene que ser de un tipo de marca.json. Al editar se
    // acepta también el que ya tenía (por si después se sacó de la lista).
    if (action==='crear' && !(marca.tipos||[]).some(t=>t.codigo===datos.tipo)) return res.status(400).json({error:'Elegí un tipo de vehículo válido'});
    return await responder(await rpc(action,datos,req.method==='POST'?b.operacionId.toLowerCase():null));
  } catch(e) {
    if (['P0001','22P02','22007','22008','23505','23514'].includes(e.codigo)) return res.status(400).json({error:e.message});
    console.error(`Ventas: ${e.codigo || 'conexión'}`);
    return res.status(502).json({error:'No se pudo confirmar la operación. Volvé a intentar con los mismos datos.'});
  }
};
