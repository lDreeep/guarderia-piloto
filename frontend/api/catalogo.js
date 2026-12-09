const {consultar}=require('../lib/temporales');
const c=require('../lib/catalogo');
const marca=require('../lib/marca.json');
module.exports=async(req,res)=>{
 c.headersPublicos(res);
 if(!['GET','POST'].includes(req.method))return res.status(405).json({error:'Método no permitido'});
 if(!marca.ventas.activado)return res.status(404).json({error:'No encontrado'});
 try{
  if(req.method==='GET'){
   const r=await c.obtenerPublico(req,req.query?.t,req.query?.codigo,undefined,req.query?.c,req.query?.fijo);
   if(c.errorPublico(res,r))return;
   if(r?.ok!==true)throw Error('Respuesta incompleta');
   return res.status(200).json(r);
  }
  // Limita también solicitudes inválidas, antes de validar el formulario.
  const ip=c.ipHash(req);
  if(!await consultar('rpc/catalogo_limitar',{p_clave:'post:'+ip,p_segundos:600,p_max:30}))return c.errorPublico(res,{limite:true});
  const b=req.body;
  if(!b||typeof b!=='object'||Array.isArray(b))return res.status(400).json({error:'Datos inválidos'});
  if(b.sitio)return res.status(200).json({ok:true});
  const acceso=await c.huellaAcceso(req,b.t,b.c,b.fijo);
  if(acceso.r)return c.errorPublico(res,acceso.r);
  if(typeof b.codigo!=='string'||!c.RE_CODIGO.test(b.codigo)||!c.UUID.test(b.operacionId||'')||
   !['consulta','reserva'].includes(b.tipo)||typeof b.nombre!=='string'||typeof b.mensaje!=='string'||b.mensaje.length>500||b.nombre.length>100)
   return res.status(400).json({error:'Revisá los datos de la consulta'});
  let telefono;
  try{telefono=c.normalizarTelefono(b.telefono);}catch(e){return res.status(400).json({error:e.message});}
  const nombre=b.nombre.trim().replace(/\s+/g,' ');
  if(nombre.length<2||nombre.length>80)return res.status(400).json({error:'Ingresá un nombre de 2 a 80 caracteres'});
  const r=await consultar('rpc/catalogo_consultar',{p_token_hash:acceso.hash,p_ip_hash:ip,p_id:b.operacionId.toLowerCase(),
   p_codigo:b.codigo,p_tipo:b.tipo,p_nombre:nombre,p_telefono:telefono,p_mensaje:b.mensaje.trim()});
  if(c.errorPublico(res,r))return;
  if(r?.ok!==true)throw Error('Respuesta incompleta');
  return res.status(200).json({ok:true});
 }catch(e){
  if(['P0001','22P02','23514'].includes(e.codigo))return res.status(400).json({error:'Revisá los datos. Si ya enviaste la consulta, no hace falta repetirla.'});
  // No imprimir tokens, mensajes ni teléfonos.
  console.error('Catálogo: operación no disponible');
  return res.status(502).json({error:'No pudimos conectar. Volvé a intentar en un momento.'});
 }
};
