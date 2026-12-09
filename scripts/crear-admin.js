#!/usr/bin/env node
// Crea la PRIMERA cuenta de administrador en una base nueva.
// Las demás cuentas se crean desde la app (Ajustes → Gestionar personal).
//
// Uso (en la carpeta del proyecto):
//   SUPABASE_URL=https://xxxx.supabase.co SUPABASE_SERVICE_ROLE_KEY=... npm run crear-admin
//
// Pide usuario, nombre y contraseña. La contraseña se guarda cifrada
// (PBKDF2-SHA256, 600.000 vueltas), igual que las que se crean desde la app.
const crypto = require('node:crypto');
const readline = require('node:readline');

const ITERACIONES = 600000;

function claveHash(clave) {
  const sal = crypto.randomBytes(16);
  const hash = crypto.pbkdf2Sync(clave, sal, ITERACIONES, 32, 'sha256');
  return `pbkdf2_sha256$${ITERACIONES}$${sal.toString('base64url')}$${hash.toString('base64url')}`;
}

function preguntar(texto, oculto = false) {
  return new Promise((resolver) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (oculto) {
      // No muestra la contraseña mientras se escribe.
      rl._writeToOutput = (s) => { if (s.includes(texto)) rl.output.write(s); };
    }
    rl.question(texto, (respuesta) => {
      rl.close();
      if (oculto) process.stdout.write('\n');
      resolver(respuesta.trim());
    });
  });
}

async function main() {
  const url = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url) || !key) {
    console.error('\n✗ Faltan SUPABASE_URL (https://xxxx.supabase.co) y SUPABASE_SERVICE_ROLE_KEY.');
    console.error('  Ver INSTALAR_CLIENTE.md, paso "Crear el administrador".\n');
    process.exit(1);
  }

  const usuario = (await preguntar('Usuario para entrar (ej. admin): ')).toLowerCase();
  if (!/^[a-z0-9._-]{3,40}$/.test(usuario)) throw new Error('El usuario tiene que tener de 3 a 40 letras, números, punto o guion, sin espacios.');
  const nombre = await preguntar('Nombre que se muestra (ej. Juan Pérez): ');
  if (!nombre || nombre.length > 80) throw new Error('Escribí un nombre de hasta 80 letras.');
  const clave = await preguntar('Contraseña (mínimo 8 caracteres): ', true);
  if (clave.length < 8 || clave.length > 128) throw new Error('La contraseña tiene que tener entre 8 y 128 caracteres.');
  if (await preguntar('Repetí la contraseña: ', true) !== clave) throw new Error('Las contraseñas no coinciden.');

  const headers = { apikey: key, 'Content-Type': 'application/json' };
  if (!key.startsWith('sb_secret_')) headers.Authorization = `Bearer ${key}`;
  const respuesta = await fetch(`${url}/rest/v1/rpc/importar_cuentas_app`, {
    method: 'POST', headers, signal: AbortSignal.timeout(20000),
    body: JSON.stringify({ p_usuarios: [{ usuario, nombre, rol: 'admin', credencial: claveHash(clave),
      activo: true, debe_cambiar: false, credencial_version: crypto.randomUUID() }] })
  });
  const datos = await respuesta.json().catch(() => ({}));
  if (!respuesta.ok) throw new Error(datos.message || `Supabase respondió ${respuesta.status}. ¿Corriste supabase/instalar.sql?`);
  if (datos.yaPreparado) {
    console.log('\n! La base ya tenía cuentas: no se creó nada. Creá las cuentas nuevas desde la app.\n');
    return;
  }
  console.log(`\n✓ Administrador "${usuario}" creado. Ya podés entrar a la app.\n`);
}

main().catch((e) => { console.error(`\n✗ ${e.message}\n`); process.exit(1); });
