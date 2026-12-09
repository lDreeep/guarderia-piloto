const fs=require('node:fs');const path=require('node:path');
const {obtenerPublico,headersPagina}=require('../lib/catalogo');
const marca=require('../lib/marca.json');
const plantilla=fs.readFileSync(path.join(__dirname,'../catalogo/index.html'),'utf8');
const esc=t=>String(t??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
module.exports=async(req,res)=>{
 const fijo=req.query?.fijo==='1';
 headersPagina(res,fijo);res.setHeader('Content-Type','text/html; charset=utf-8');
 if(req.method!=='GET')return res.status(405).end();
 if(!marca.ventas.activado)return res.status(404).send('No encontrado');
 let metas='';
 try{
  const t=req.query?.t,corto=req.query?.c,codigo=req.query?.codigo;
  const r=await obtenerPublico(req,t,codigo,86400,corto,fijo);
  if(r?.limite){res.setHeader('Retry-After','60');return res.status(429).send(plantilla);}
  if(r?.ok&&r.vehiculo){
   const v=r.vehiculo,nombre=[v.marca,v.modelo,v.anio].filter(Boolean).join(' ');
   const precio=v.precio===null?'':`${v.moneda==='ARS'?'$':'US$'} ${Number(v.precio).toLocaleString('es-AR')}`;
   // Dominio de publicación configurado por Vercel, nunca el Host del visitante.
   const host=process.env.VERCEL_PROJECT_PRODUCTION_URL||process.env.VERCEL_URL||'';
   const origen=/^[a-z0-9.-]+$/i.test(host)?`https://${host}`:'';
   const url=fijo?`${origen}/catalogo/${encodeURIComponent(codigo)}`:t?`${origen}/stock/${encodeURIComponent(t)}/${encodeURIComponent(codigo)}`:`${origen}/c/${encodeURIComponent(corto)}/${encodeURIComponent(codigo)}`;
   const etiquetas={'og:type':'product','og:title':nombre,'og:description':[precio,v.descripcion||`Consultá por este vehículo en ${marca.nombreCorto}.`].filter(Boolean).join(' · '),'og:url':url};
   if(v.fotos[0]?.url)etiquetas['og:image']=v.fotos[0].url;
   metas=Object.entries(etiquetas).map(([p,v])=>`<meta property="${p}" content="${esc(v)}" />`).join('\n');
  }
 }catch(_){/* El formulario y la lista pueden recuperarse desde el endpoint. Sin datos privados en logs. */}
 return res.status(200).send(plantilla.replace('</head>',()=>metas+'\n</head>'));
};
