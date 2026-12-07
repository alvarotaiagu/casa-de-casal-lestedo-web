/* El .htaccess del dominio (spec 005 §3.3, §3.7 y §3.2; plan PD-4).
   La salida del dominio (salida-dominio.mjs) lo escribe en <modo>.nuevo/.htaccess
   desde datos/mapa-url.json y datos/dominio.json. Lleva el aviso de «generado,
   no se edita» y seis bloques, en este orden y cada uno con su
   «# bloque: <nombre>» (BLOQUES_HTACCESS de dominio.mjs):
     1. basico: sin listados, index.html, sin la barra de mod_dir y la 404;
     2. tipos: avif, webp, woff2 y js;
     3. reescritura: acme-challenge, .php con la 404, los sitemaps viejos, las
        redirecciones del mapa (exactas y con destino absoluto: las 301, y las
        302 de las inglesas de 2020 si el inglés no está en la salida), la
        versión única (https_condicion o el host) y la barra final de las
        carpetas;
     4. seguridad: las cuatro cabeceras de §3.7 con «Header always set», sin
        includeSubDomains, preload ni Permissions-Policy; en el ensayo,
        además, X-Robots-Tag (§3.2);
     5. cache: no-cache por defecto, un año con ?v= y en vendor/ y fuentes/,
        una semana en img/ y marca/;
     6. compresion: mod_deflate.
   Un bloque de htaccess.omitir no sale (reescritura no se puede omitir: lo
   valida dominio.mjs). Sin <IfModule> a propósito: un módulo que falte da 500
   en el ensayo y ese bloque va a omitir (§3.9, punto 4), en vez de
   desaparecer sin avisar.
   El .htaccess y el _redirects de la raíz (textoRedirects y textoHtaccess de
   mapa-url.mjs, spec 001) no son estos y no cambian (CA-9). */
import fs from 'node:fs';
import path from 'node:path';
import { BLOQUES_HTACCESS } from './dominio.mjs';
import { redirecciones } from './mapa-url.mjs';

const AVISO = [
  '# Generado por construir.mjs --dominio desde datos/mapa-url.json y datos/dominio.json:',
  '# no se edita a mano (spec 005 §3.3). Para quitar un bloque: htaccess.omitir.',
];

const sinBarra = (r) => (r.length > 1 && r.endsWith('/') ? r.slice(0, -1) : r);
const escRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/* Lo que pide redirecciones() de mapa-url.mjs: el datos/idiomas.json mínimo
   con los idiomas de la salida activos. */
const comoIdiomasJson = (idiomas) => Object.fromEntries(idiomas.map((c) => [c, { activo: true }]));

function basico() {
  return [
    'Options -Indexes',
    'DirectoryIndex index.html',
    '# la barra final la pone reescritura (mod_dir, detrás del proxy, escribiría http://)',
    'DirectorySlash Off',
    'ErrorDocument 404 /404.html',
  ];
}

function tipos() {
  return [
    'AddType image/avif .avif',
    'AddType image/webp .webp',
    'AddType font/woff2 .woff2',
    'AddType text/javascript .js',
  ];
}

function reescritura({ mapa, idiomas, origen, httpsCondicion }) {
  const host = new URL(origen).host;
  const l = [
    'RewriteEngine On',
    '',
    '# Let\'s Encrypt',
    'RewriteRule ^\\.well-known/acme-challenge/ - [L]',
    '',
    '# PHP: la 404 propia (/wp-login.php, /xmlrpc.php, /index.php…)',
    'RewriteRule \\.php$ - [R=404,L]',
    '',
    '# los sitemaps del WordPress',
    `RewriteRule ^(sitemap_index|page-sitemap|post-sitemap|wp-sitemap)\\.xml$ ${origen}/sitemap.xml [R=301,L]`,
    '',
    '# las redirecciones de datos/mapa-url.json: exactas y con destino absoluto (un salto desde cualquier variante)',
  ];
  for (const r of redirecciones(mapa, comoIdiomasJson(idiomas))) {
    l.push(`RewriteRule ^${escRegex(sinBarra(r.ruta).slice(1))}/?$ ${origen}${r.destino} [R=${r.codigo},L]`);
  }
  l.push(
    '',
    '# la versión única: https y este host, con la misma ruta y la misma consulta',
    `RewriteCond ${httpsCondicion} [OR]`,
    // con puerto o sin él: un Host «…:443» no es otra web (sin esto, bucle de 301)
    `RewriteCond %{HTTP_HOST} !^${escRegex(host)}(:[0-9]+)?$ [NC]`,
    `RewriteRule ^ https://${host}%{REQUEST_URI} [R=301,L]`,
    '',
    '# la barra final de las carpetas',
    'RewriteCond %{REQUEST_FILENAME} -d',
    `RewriteRule ^(.*[^/])$ https://${host}/$1/ [R=301,L]`,
  );
  return l;
}

function seguridad({ ensayo }) {
  const l = [
    '# las de §3.7, también en las 301 y en la 404',
    'Header always set Strict-Transport-Security "max-age=15552000"',
    'Header always set X-Content-Type-Options "nosniff"',
    'Header always set Referrer-Policy "strict-origin-when-cross-origin"',
    'Header always set X-Frame-Options "SAMEORIGIN"',
  ];
  // aquí y no aparte: seguridad solo se omite si Header da 500 (§3.9, punto 4), y entonces tampoco iría
  if (ensayo) l.push('# el ensayo no se indexa (§3.2)', 'Header always set X-Robots-Tag "noindex, nofollow"');
  return l;
}

function cache() {
  const anio = 'Header set Cache-Control "public, max-age=31536000, immutable"';
  return [
    '# por defecto: los HTML, manifest.json, robots.txt, sitemap.xml y css/ y js/ sin ?v=',
    'Header set Cache-Control "no-cache"',
    '# CSS y JS con su huella (C-66.5: solo en css/ y js/)',
    '<If "%{REQUEST_URI} =~ m#^/(css|js)/# && %{QUERY_STRING} =~ /(^|&)v=/">',
    `  ${anio}`,
    '</If>',
    '# la versión va en la ruta',
    '<If "%{REQUEST_URI} =~ m#^/(vendor|fuentes)/#">',
    `  ${anio}`,
    '</If>',
    '# una foto cambiada con el mismo nombre tarda como mucho una semana en verse',
    '<If "%{REQUEST_URI} =~ m#^/(img|marca)/#">',
    '  Header set Cache-Control "public, max-age=604800"',
    '</If>',
  ];
}

function compresion() {
  return ['AddOutputFilterByType DEFLATE text/html text/css text/javascript application/javascript application/json application/xml image/svg+xml text/plain'];
}

const BLOQUES = { basico, tipos, reescritura, seguridad, cache, compresion };

/* El texto del .htaccess. `mapa`, el de datos/mapa-url.json; `idiomas`, los
   de la salida (["es", …]); `origen`, el del dominio o el del ensayo
   (https://<host>); `httpsCondicion` y `omitir`, los de datos/dominio.json;
   `ensayo`, si es el del ensayo. */
export function textoHtaccessDominio({ mapa, idiomas, origen, httpsCondicion, omitir = [], ensayo = false }) {
  const opciones = { mapa, idiomas, origen, httpsCondicion, ensayo };
  const partes = [AVISO.join('\n')];
  for (const nombre of BLOQUES_HTACCESS) {
    if (omitir.includes(nombre)) continue;
    partes.push([`# bloque: ${nombre}`, ...BLOQUES[nombre](opciones)].join('\n'));
  }
  return partes.join('\n\n') + '\n';
}

/* Escribe .htaccess en la carpeta de la salida que se está haciendo (el ctx
   de salida-dominio.mjs). */
export function escribirHtaccessDominio(ctx) {
  const texto = textoHtaccessDominio({
    mapa: ctx.mapa,
    idiomas: ctx.idiomas,
    origen: ctx.origen,
    httpsCondicion: ctx.dominio.https_condicion,
    omitir: ctx.dominio.htaccess.omitir,
    ensayo: ctx.ensayo,
  });
  fs.writeFileSync(path.join(ctx.carpeta, '.htaccess'), texto);
  if (ctx.ensayo && ctx.dominio.htaccess.omitir.includes('seguridad')) {
    ctx.avisos.push('.htaccess: con «seguridad» en htaccess.omitir, el ensayo sale sin X-Robots-Tag (queda el noindex de cada página, §3.2)');
  }
}
