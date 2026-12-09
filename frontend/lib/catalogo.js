const crypto = require('node:crypto');
const {consultar} = require('./temporales');
const {solicitar} = require('./supabase');
const {storage,urlStorage,UUID} = require('./comprobantes');
const RE_TOKEN=/^[A-Za-z0-9_-]{22,64}$/;
const RE_CODIGO=/^V-\d{3,12}$/;
// Link corto: /c/<10 letras o números>/<código>. Equivale al link secreto largo (hereda su
// vencimiento y opciones) pero es más corto. Se calcula con un secreto del servidor, por lo
// que nadie puede deducirlo a partir del link largo, y se guarda su equivalencia en una tabla.
const ALFABETO_CORTO='23456789abcdefghjklmnpqrstuvwxyz';
const RE_CORTO=/^[2-9a-hj-np-z]{10}$/;
const cortosListos=new Map();
// Datos del negocio y vendedores ("Contactar un vendedor"): se cargan en
// marca.json y se aplican con `npm run marca`.
const marca=require('./marca.json');
const negocio={nombre:marca.nombre,ciudad:marca.ciudad,whatsapp:marca.ventas.whatsapp,vendedores:marca.ventas.vendedores};
function clave(){
 const secreto=process.env.CATALOGO_SECRETO;
 if(!secreto || secreto.length<32) throw Error('Catálogo sin configurar');
 return crypto.createHmac('sha256',secreto).update('catalogo.v1').digest();
}
function cifrarToken(token){
 const iv=crypto.randomBytes(12),c=crypto.createCipheriv('aes-256-gcm',clave(),iv);
 const datos=Buffer.concat([c.update(token,'utf8'),c.final()]);
 return Buffer.concat([iv,c.getAuthTag(),datos]).toString('base64url');
}
function descifrarToken(texto){
 const b=Buffer.from(texto,'base64url'),c=crypto.createDecipheriv('aes-256-gcm',clave(),b.subarray(0,12));
 c.setAuthTag(b.subarray(12,28));return Buffer.concat([c.update(b.subarray(28)),c.final()]).toString('utf8');
}
const hash=t=>crypto.createHash('sha256').update(t).digest('hex');
function cortoDe(tokenHash){
 const b=crypto.createHmac('sha256',clave()).update('corto:'+tokenHash).digest();
 let r='';for(let i=0;i<10;i++)r+=ALFABETO_CORTO[b[i]%32];
 return r;
}
// Registra (una sola vez por instancia) la equivalencia corto -> link y devuelve el corto.
async function asegurarCorto(tokenHash){
 if(cortosListos.has(tokenHash))return cortosListos.get(tokenHash);
 const corto=cortoDe(tokenHash);
 await solicitar('catalogo_cortos?on_conflict=corto',{metodo:'POST',prefer:'resolution=ignore-duplicates,return=minimal',datos:{corto,token_hash:tokenHash}});
 cortosListos.set(tokenHash,corto);
 return corto;
}
// Devuelve la huella del link largo, null si no existe, o {limite:true} si se prueban muchos.
async function resolverCorto(req,corto){
 if(typeof corto!=='string'||!RE_CORTO.test(corto))return null;
 const filas=await consultar('catalogo_cortos?corto=eq.'+corto+'&select=token_hash&limit=1');
 if(Array.isArray(filas)&&filas[0]?.token_hash)return filas[0].token_hash;
 // Un corto que no existe cuenta como intento: se limita por IP para que no se pueda adivinar.
 const permitido=await consultar('rpc/catalogo_limitar',{p_clave:'corto:'+ipHash(req),p_segundos:60,p_max:20});
 return permitido?null:{limite:true};
}
function ipHash(req){
 // Vercel reemplaza X-Forwarded-For; fuera de Vercel usar solo la conexión directa.
 const ip=process.env.VERCEL ? String(req.headers['x-forwarded-for']||'').split(',')[0].trim() : req.socket?.remoteAddress||'local';
 return crypto.createHmac('sha256',clave()).update('ip:'+ip).digest('hex');
}
function normalizarTelefono(valor){
 if(typeof valor!=='string' || valor.length>40 || !/^[+\d\s().-]+$/.test(valor))throw Error('Revisá el número de WhatsApp');
 let d=valor.replace(/\D/g,'').replace(/^00/,'');
 if(d.startsWith('54')){
  d=d.slice(2);if(d.startsWith('9'))d=d.slice(1);
  if(d.length===10)d='549'+d;else throw Error('Revisá el código de área del WhatsApp');
 } else if(valor.trim().startsWith('+') || valor.trim().startsWith('00')) {
  // Número internacional explícito: conservar su país.
 } else {
  d=d.replace(/^0/,'');
  if(d.length===12){const m=/^(\d{2,4})15(\d{6,8})$/.exec(d);if(m)d=m[1]+m[2];}
  if(d.length!==10)throw Error('Ingresá WhatsApp con código de área');
  d='549'+d;
 }
 if(!/^[1-9]\d{7,14}$/.test(d))throw Error('Revisá el número de WhatsApp');
 return d;
}
function headersPublicos(res,indexable){
 res.setHeader('Cache-Control','no-store');if(!indexable)res.setHeader('X-Robots-Tag','noindex, nofollow');
 res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Content-Type-Options','nosniff');
}
function headersPagina(res,indexable){
 headersPublicos(res,indexable);res.setHeader('X-Frame-Options','DENY');
 res.setHeader('Content-Security-Policy',"default-src 'self'; img-src 'self' https://*.supabase.co data:; connect-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'; script-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'");
}
function errorPublico(res,r){
 if(r?.limite){res.setHeader('Retry-After','60');return res.status(429).json({error:'Hay demasiados pedidos. Esperá un momento y volvé a intentar.'});}
 if(r?.linkInvalido)return res.status(404).json({error:'Este link ya no está disponible',linkInvalido:true});
 if(r?.vehiculoNoDisponible)return res.status(404).json({error:'Este vehículo no está disponible',vehiculoNoDisponible:true});
 return null;
}
async function firmarPublicas(r,segundos=3600){
 const lista=r.vehiculo?[r.vehiculo]:r.vehiculos||[];
 const fotos=lista.flatMap(v=>v.fotos||[]);
 for(let i=0;i<fotos.length;i+=8)await Promise.all(fotos.slice(i,i+8).map(async f=>{
  const firmado=await storage('object/sign/ventas-fotos/'+f.ruta,{expiresIn:segundos});
  f.url=urlStorage(firmado.signedURL||firmado.signedUrl);delete f.ruta;
 }));
 return {...r,negocio};
}
// Catálogo fijo (/catalogo): usa el link activo más reciente. Se guarda un momento
// en memoria para no consultar la base en cada visita.
let fijoCache={hash:null,hasta:0};
async function huellaFija(){
 if(Date.now()<fijoCache.hasta)return fijoCache.hash;
 const filas=await consultar('ventas_catalogo_links?activo=is.true&order=creado_en.desc&limit=1&select=token_hash');
 const h=Array.isArray(filas)&&filas[0]?.token_hash||null;
 fijoCache={hash:h,hasta:Date.now()+30000};
 return h;
}
// Se entra con el catálogo fijo, el link largo (t) o el corto (corto).
async function accesoPublico(req,t,corto,fijo){
 if(fijo===true||fijo==='1'){const h=await huellaFija();return h?{hash:h,fijo:true}:{r:{linkInvalido:true}};}
 if(typeof t==='string'&&t){return RE_TOKEN.test(t)?{hash:hash(t),esLargo:true}:{r:{linkInvalido:true}};}
 if(typeof corto==='string'&&corto){
  const h=await resolverCorto(req,corto);
  if(h&&h.limite)return{r:h};
  return h?{hash:h}:{r:{linkInvalido:true}};
 }
 return{r:{linkInvalido:true}};
}
async function obtenerPublico(req,t,codigo,segundos=3600,corto,fijo){
 const acceso=await accesoPublico(req,t,corto,fijo);
 if(acceso.r)return acceso.r;
 if(codigo!==undefined&&(typeof codigo!=='string'||!RE_CODIGO.test(codigo)))return{vehiculoNoDisponible:true};
 const r=await consultar('rpc/catalogo_publico',{p_token_hash:acceso.hash,p_codigo:codigo||null,p_ip_hash:ipHash(req)});
 if(r?.ok!==true)return r;
 const salida=await firmarPublicas(r,segundos);
 // Al abrir un vehículo se informa su link corto, para compartirlo. Si la tabla todavía
 // no existe o falla, simplemente no hay link corto (no se rompe nada).
 if(codigo&&!acceso.fijo){try{salida.corto=await asegurarCorto(acceso.hash);}catch(_){}}
 return salida;
}
// Huella del link para guardar consultas, con el link largo o el corto.
async function huellaAcceso(req,t,corto,fijo){
 const acceso=await accesoPublico(req,t,corto,fijo);
 return acceso.hash?{hash:acceso.hash}:{r:acceso.r};
}
async function accionPrivada(token,accion,id,datos={}){
 const args={p_token_hash:hash(token),p_accion:accion,p_id:id,p_datos:datos};
 if(accion==='catalogoRenovar'){
  const nuevo=crypto.randomBytes(32).toString('base64url');
  args.p_nuevo_hash=hash(nuevo);args.p_nuevo_cifrado=cifrarToken(nuevo);
 }
 const r=await consultar('rpc/ventas_catalogo_app',args);
 if(r?.catalogo?.token_cifrado){
  const c=r.catalogo;
  // Rotar el secreto exige generar un link nuevo; el público sigue buscando por hash.
  try{c.token=c.activo?descifrarToken(c.token_cifrado):null;}catch(_){c.activo=false;c.token=null;}
  delete c.token_cifrado;
 }
 return r;
}
module.exports={RE_TOKEN,RE_CODIGO,RE_CORTO,cortoDe,asegurarCorto,resolverCorto,huellaAcceso,UUID,negocio,hash,ipHash,normalizarTelefono,headersPublicos,headersPagina,errorPublico,obtenerPublico,accionPrivada,cifrarToken,descifrarToken};
