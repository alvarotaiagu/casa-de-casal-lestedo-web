/* LCP y peso en un móvil de gama media (Pixel 7 emulado, 4G lento, CPU ×4).
   Uso: node scripts/rendimiento.mjs [--origen <url>] [ruta …]   (3 pasadas por página)
   Sin rutas mide las de RUTAS: la portada (spec 001 CA-22 bis), la de cada
   idioma activo (spec 004 CA-29: /en/ y /fr/, de las rutas de
   datos/mapa-url.json), las dos interiores de la spec 002 (CA-23) y
   /reserva-aqui/ antes de pulsar (spec 003 CA-25).
   Con --origen <url> (spec 005 §5, CA-23) mide en esa web en vez de en este
   servidor local (http://localhost:8783), con los mismos umbrales y cortes:
   el día de publicar, --origen https://www.casadecasal.com. Las portadas de
   idioma son las de datos/dominio.json si <url> es su `origen`, y las de
   todos los idiomas activos si es otra (el ensayo, el escaparate). Corta
   también la analítica de Cloudflare Web Analytics, para no contar visitas
   falsas. Nunca contra una web que no sea la de Patricia. Sale con 1 si una pasada no cumple:
   LCP > 2,5 s; una petición a Mr Plan, RuralGest o YouTube (003 CA-25: sin
   pulsar no se carga nada de Mr Plan; aquí nunca sale a la red, se corta);
   una petición a Google Fonts o a los CDN de GSAP, Lenis y Three.js (005
   §3.4: las letras son de fuentes/ y las librerías de vendor/, que este
   servidor sirve como cualquier fichero; se corta);
   en la portada, una foto del carrusel de estancias que no es la
   primera antes del load; en una interior, una foto que no sea la de su
   portadilla y no vaya loading="lazy" antes del load (una lazy que Chrome
   adelanta dentro de su margen no cuenta, C-24), o la portadilla sin
   fetchpriority="high". Three.js (vendor/three-0.160.0/) se corta: el 3D del
   Pico no se pinta con Playwright. Nunca a la vez que verificar.mjs
   (../CLAUDE.md). */
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import zlib from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RE_MRPLAN } from './lib/mrplan.mjs';
import { leerMapa } from './lib/mapa-url.mjs';
import { cargarIdiomas, OTROS } from './lib/idiomas.mjs';
import { cargarDominio } from './lib/dominio.mjs';

const require = createRequire('C:/Users/alvar/Desktop/WEBS NEGOCIOS/alvarotaiagu.github.io/');
const { chromium } = require('playwright');
const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
// --origen <url> (005 §5): mide en esa web; sin él, en el servidor local de abajo
const ARGS = process.argv.slice(2);
let ORIGEN = null;
if (ARGS.includes('--origen')) {
  const [, v] = ARGS.splice(ARGS.indexOf('--origen'), 2);
  ORIGEN = (v || '').replace(/\/+$/, '');
  if (!/^https?:\/\/[^/\s?#]+(\/[^\s?#]*)?$/.test(ORIGEN)) { console.error('--origen necesita la dirección de la web (http:// o https://, sin «?» ni «#»): --origen https://www.casadecasal.com'); process.exit(2); }
}
const BASE = ORIGEN || 'http://localhost:8783';
// las portadas: la castellana y la de cada idioma activo (004 CA-29), con su ruta del mapa (ninguna escrita a mano);
// en el dominio, solo los idiomas de datos/dominio.json (005 §4)
const IDIOMAS = cargarIdiomas(RAIZ);
const ACTIVOS = OTROS.filter((i) => IDIOMAS[i].activo === true);
const DOMINIO = ORIGEN ? cargarDominio(RAIZ, IDIOMAS) : null;
const MEDIDOS = DOMINIO && ORIGEN === DOMINIO.origen ? ACTIVOS.filter((i) => DOMINIO.idiomas.includes(i)) : ACTIVOS;
const portadaDe = (i) => leerMapa(RAIZ).find((e) => e.ruta === '/').rutas[i];
const PORTADAS = ['/', ...ACTIVOS.map(portadaDe)];
const RUTAS = ['/', ...MEDIDOS.map(portadaDe), '/casa-pequena-do-casal/', '/pazo-de-oca-v2/', '/reserva-aqui/'];
// Mr Plan y lo que carga (spec 003 §3.1, plan PD-8): desde un script nunca sale a la red; si se pide, se corta y es un fallo
const LCP_MAX = 2500;
// «index.html», «/index.html» o «entorno/» valen igual que «/» y «/entorno/»
const normal = (r) => { const x = '/' + r.replace(/\\/g, '/').replace(/^\/+/, ''); return x.replace(/(^|\/)index\.html$/, '$1'); };
const rutas = (ARGS.length ? ARGS : RUTAS).map(normal);
const TIPOS = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.avif': 'image/avif', '.woff2': 'font/woff2' };
const COMPRIMIBLES = /^(text\/(html|css|javascript|plain)|application\/(javascript|json|xml)|image\/svg\+xml)/;
// una carpeta sirve su index.html, como Pages
const fichero = (ruta) => path.join(RAIZ, ...(ruta.endsWith('/') ? ruta + 'index.html' : ruta).split('/').filter(Boolean));
const srv = http.createServer((req, res) => {
  let f;
  try { f = fichero(decodeURIComponent(req.url.split('?')[0])); } catch (e) { f = ''; }
  if (!(f === RAIZ || f.startsWith(RAIZ + path.sep)) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end('no'); return; }
  const tipo = TIPOS[path.extname(f)] || 'application/octet-stream';
  // C-66.2 (y C-59): gzip para lo que comprime el bloque `compresion` de la spec 005 §3.3
  if (COMPRIMIBLES.test(tipo) && /gzip/.test(req.headers['accept-encoding'] || '')) {
    res.writeHead(200, { 'Content-Type': tipo, 'Content-Encoding': 'gzip', 'Vary': 'Accept-Encoding' });
    fs.createReadStream(f).pipe(zlib.createGzip()).pipe(res);
    return;
  }
  res.writeHead(200, { 'Content-Type': tipo });
  fs.createReadStream(f).pipe(res);
});
/* El HTML de cada ruta: el de este repo, o con --origen el que sirve esa web
   (un agente genérico, sin cookies ni datos de nadie). */
async function htmlDe(ruta) {
  if (ORIGEN) {
    const r = await fetch(BASE + ruta, { headers: { 'User-Agent': 'rendimiento-casadecasal' } });
    if (!r.ok) throw new Error(`${BASE + ruta} responde ${r.status}`);
    return r.text();
  }
  const f = fichero(ruta);
  if (!fs.existsSync(f)) throw new Error(`No existe ${path.relative(RAIZ, f)} (¿falta node construir.mjs?)`);
  return fs.readFileSync(f, 'utf8');
}
/* Qué fotos puede pedir cada página antes del load: en la portada, del
   carrusel de estancias solo la primera (CA-22 bis de la 001); en una
   interior, solo la de su portadilla (CA-23 de la 002). */
const vigiladas = {};
for (const ruta of rutas) {
  const html = await htmlDe(ruta);
  if (PORTADAS.includes(ruta)) {
    const estancias = [...html.matchAll(/<figure class="estancias__foto[^"]*"[^>]*><picture data-foto="([^"]+)"/g)].map((m) => m[1]);
    if (!estancias.length) throw new Error(`No encuentro las fotos de estancias en ${ruta}`);
    vigiladas[ruta] = { portada: true, vigila: estancias, vale: [estancias[0]] };
  } else {
    const portadilla = /<figure class="portadilla__foto[^"]*"><picture data-foto="([^"]+)"/.exec(html);
    if (!portadilla) throw new Error(`No encuentro la foto de la portadilla en ${ruta}`);
    vigiladas[ruta] = { portada: false, vigila: null, vale: [portadilla[1]] };
  }
}
if (!ORIGEN) await new Promise((r) => srv.listen(8783, r));
const malas = [];
const b = await chromium.launch();   // un navegador, cerrado en el finally (../CLAUDE.md)
try {
for (const ruta of rutas) {
  const { portada, vigila, vale } = vigiladas[ruta];
  console.log(`\n${ruta}`);
  for (let n = 1; n <= 3; n++) {
    const ctx = await b.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true });
    // el 3D del Pico no se pinta con Playwright (../CLAUDE.md)
    await ctx.route(/\/vendor\/three-0\.160\.0\//, (r) => r.abort());
    // las letras son de fuentes/ y GSAP, Lenis y Three.js de vendor/ (spec 005 §3.4): una petición a Google Fonts o a los CDN se corta y es un fallo
    const aGoogle = [];
    await ctx.route(/fonts\.(googleapis|gstatic)\.com|cdnjs\.cloudflare\.com|cdn\.jsdelivr\.net/, (r) => { aGoogle.push(r.request().url()); return r.abort(); });
    const aMrPlan = [];
    await ctx.route((u) => RE_MRPLAN.test(u.hostname), (r) => { aMrPlan.push(r.request().url()); return r.abort(); });
    // la analítica (005 §3.5) se corta para no contar visitas falsas (005 §5); no es un fallo
    await ctx.route(/^https?:\/\/static\.cloudflareinsights\.com\//, (r) => r.abort());
    const page = await ctx.newPage();
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await page.addInitScript(() => {
      try { localStorage.setItem('casal-cookies', 'si'); } catch (e) {}
      window.__lcp = null; window.__long = [];
      new PerformanceObserver((l) => { const e = l.getEntries().pop(); window.__lcp = { t: e.startTime, url: e.url || e.element?.tagName }; }).observe({ type: 'largest-contentful-paint', buffered: true });
      new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__long.push(Math.round(e.duration)))).observe({ type: 'longtask', buffered: true });
    });
    let bytes = 0, reqs = 0;
    cdp.on('Network.loadingFinished', (e) => { bytes += e.encodedDataLength; reqs++; });
    const t0 = Date.now();
    await page.goto(BASE + ruta);
    await page.waitForFunction(() => document.documentElement.classList.contains('cortina-fuera'), null, { timeout: 30000 });
    const fuera = Date.now() - t0;
    await page.waitForLoadState('load');
    await page.waitForTimeout(800);
    const r = await page.evaluate(() => {
      const nav = performance.getEntriesByType('navigation')[0];
      // las fotos de img/fotos/ que empezaron a pedirse antes de acabar el load, con
      // su <img>: si va en diferido (loading="lazy") y a cuántos px del borde de abajo de la pantalla
      const fotos = performance.getEntriesByType('resource').filter((e) => e.startTime < (nav.loadEventEnd || performance.now()) && /\/img\/fotos\//.test(e.name)).map((e) => {
        const archivo = e.name.split('/').pop().split('?')[0];
        const img = [...document.images].find((i) => (i.currentSrc || i.src).split('?')[0].endsWith('/' + archivo));
        return { archivo, prio: img ? img.getAttribute('fetchpriority') : null, diferida: img ? img.loading === 'lazy' : null, bajo: img ? Math.round(img.getBoundingClientRect().top - innerHeight) : null };
      });
      return { lcp: window.__lcp, long: window.__long, fotos };
    });
    const nombre = (x) => x.archivo.replace(/-\d+\.(avif|webp|jpg)$/, '');
    // C-24 (a): en una interior, una foto lazy que Chrome adelanta no es fallo; una no lazy de más, sí
    const deMas = r.fotos.filter((x) => (vigila ? vigila.includes(nombre(x)) : true) && !vale.includes(nombre(x)) && (portada || !x.diferida));
    const sinPrio = portada ? [] : r.fotos.filter((x) => vale.includes(nombre(x)) && x.prio !== 'high');
    const lcp = r.lcp ? Math.round(r.lcp.t) : null;
    const bien = lcp !== null && lcp <= LCP_MAX && deMas.length === 0 && sinPrio.length === 0 && aMrPlan.length === 0 && aGoogle.length === 0;
    const verFoto = (x) => x.archivo + (vale.includes(nombre(x)) ? '' : ` (${x.diferida ? 'lazy' : 'NO lazy'}, ${x.bajo === null ? '?' : x.bajo > 0 ? x.bajo + ' px bajo la pantalla' : 'a la vista'})`);
    if (!bien) malas.push(`${ruta} pasada ${n}: LCP ${lcp} ms${deMas.length ? ', fotos de más antes del load: ' + deMas.map(verFoto).join(', ') : ''}${sinPrio.length ? ', portadilla sin fetchpriority alto' : ''}${aMrPlan.length ? ', peticiones a Mr Plan sin pulsar: ' + aMrPlan.join(', ') : ''}${aGoogle.length ? ', peticiones a Google Fonts o a los CDN: ' + aGoogle.join(', ') : ''}`);
    const fotosTxt = portada ? `estancias antes de load: ${r.fotos.filter((x) => vigila.includes(nombre(x))).map((x) => x.archivo).join(', ') || 'ninguna'}` : `fotos antes de load: ${r.fotos.map(verFoto).join(', ') || 'ninguna'}`;
    console.log(`pasada ${n}: LCP ${lcp} ms (${r.lcp ? String(r.lcp.url).split('/').pop() : '—'})${portada ? ` · portal fuera ${fuera} ms` : ''} · ${reqs} peticiones, ${(bytes / 1024).toFixed(0)} KB · tareas largas ${JSON.stringify(r.long)} · ${fotosTxt} · Mr Plan: ${aMrPlan.length}${bien ? '' : '  ← NO CUMPLE'}`);
    await ctx.close();
  }
}
} finally {
  await b.close(); if (!ORIGEN) srv.close();
}
if (malas.length) { console.log(`\nNo cumple (LCP ≤ ${LCP_MAX} ms, solo las fotos que tocan antes del load y nada de Mr Plan, Google Fonts ni los CDN):\n` + malas.map((m) => ' - ' + m).join('\n')); process.exit(1); }
console.log(`\nBien: LCP ≤ ${LCP_MAX} ms en las ${rutas.length * 3} pasadas, solo las fotos que tocan antes del load y ninguna petición a Mr Plan, Google Fonts ni los CDN.`);
