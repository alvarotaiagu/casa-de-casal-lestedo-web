/* --en-vivo: la web publicada, comprobada desde fuera (spec 005 §5, plan PD-4
   y PD-9). `node verificar.mjs --en-vivo <origen> [--dos-saltos-http]` llama a
   comprobarEnVivo con el fetch de Node; las pruebas, con un `pedir` falso y sin
   red (scripts/pruebas-dominio.mjs).
   Lo que se espera sale de la última subida (subidas/<AAAA-MM-DD-HHMM>.json, o
   subidas-ensayo/ en el ensayo: { "<fichero>": "<sha256>" }, el
   dominio-ficheros.json de esa subida, §3.14) y de datos/mapa-url.json, nunca
   de la dominio/ local, que puede ser más nueva. Los idiomas son los que tienen
   carpeta en la subida.
   Una petición cada vez, con `espera` ms entre ellas, y cada dirección se pide
   una sola vez (las respuestas se guardan). Las diez comprobaciones:
     1. páginas: cada «pagina» o «nueva» de la subida, 200, sin X-Robots-Tag ni
        noindex y con su canonical (en el ensayo, con los dos);
     2. redirecciones: cada 301 o 302 del mapa y los cuatro sitemaps viejos,
        con su código y Location = <origen><destino>;
     3. la versión única: las variantes del host y de http:// llegan a la
        portada, una 301 vieja desde http:// a su destino y una carpeta sin
        barra a la suya, en un salto de 301 (dos desde http:// con
        dosSaltosHttp) y sin volver a http://;
     4. la 404: una ruta que no existe y /wp-login.php, 404 con el 404.html;
     5. cabeceras: las cuatro de §3.7 en /, en una 301 y en la 404, sin
        repetir; Cache-Control y gzip. Lo de un bloque de htaccess.omitir
        no se mira;
     6. Content-Type de un avif, un webp, un woff2 y un js;
     7. robots.txt y sitemap.xml, 200, y cada loc del sitemap 200 sin saltar;
     8. las confirmacion.html de la subida, 200 y con noindex;
     9. http://<host>/.well-known/acme-challenge/… no salta a https://;
    10. el certificado caduca dentro de más de 21 días; si no, aviso.
   Además (fila «0»), cinco ficheros al azar de la subida con su sha256. */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { redirecciones } from './mapa-url.mjs';
import { OTROS, rutaEn } from './idiomas.mjs';

export const NOMBRES = {
  0: 'cinco ficheros de la subida, con su sha256',
  1: 'las páginas, 200 con su canonical',
  2: 'las redirecciones del mapa y los sitemaps viejos',
  3: 'la versión única, en un salto',
  4: 'la 404',
  5: 'cabeceras de seguridad, caché y gzip',
  6: 'Content-Type',
  7: 'robots.txt y sitemap.xml',
  8: 'las confirmacion.html, con noindex',
  9: 'Let\'s Encrypt sin saltar a https://',
  10: 'el certificado',
};
/* Las cabeceras de §3.7, con su valor exacto (una repetida sale «a, a»). */
export const SEGURIDAD = {
  'Strict-Transport-Security': 'max-age=15552000',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'SAMEORIGIN',
};
const SITEMAPS_VIEJOS = ['sitemap_index', 'page-sitemap', 'post-sitemap', 'wp-sitemap'].map((n) => `/${n}.xml`);
const TIPOS = [['.avif', /^image\/avif$/], ['.webp', /^image\/webp$/], ['.woff2', /^font\/woff2$/], ['.js', /^(text|application)\/javascript$/]];
const DIAS_CERTIFICADO = 21;
const MAX_SALTOS = 5;

const ficheroDeRuta = (ruta) => (ruta.endsWith('/') ? ruta.slice(1) + 'index.html' : ruta.slice(1));
const esPagina = (e) => !!e && (e.accion === 'pagina' || e.accion === 'nueva');
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
const noindex = (html) => /<meta\b[^>]*\bname\s*=\s*["']?robots\b[^>]*\bcontent\s*=\s*["'][^"']*noindex/i.test(html);
const canonicals = (html) => [...html.matchAll(/<link\b[^>]*\brel\s*=\s*["']?canonical\b[^>]*>/gi)]
  .map((m) => ((/\bhref\s*=\s*"([^"]*)"/i.exec(m[0]) || [])[1] ?? '').replace(/&amp;/g, '&'));

/* La subida más nueva de `carpeta` (subidas/ o subidas-ensayo/): la ruta del
   último <AAAA-MM-DD-HHMM>.json por nombre, o null si no hay ninguna. */
export function ultimaSubida(carpeta) {
  if (!fs.existsSync(carpeta)) return null;
  const lista = fs.readdirSync(carpeta).filter((f) => /^\d{4}-\d{2}-\d{2}-\d{4}\.json$/.test(f)).sort();
  return lista.length ? path.join(carpeta, lista.at(-1)) : null;
}

/* Los idiomas de una subida: el castellano y los que tienen carpeta. */
export const idiomasDeLaSubida = (subida) => ['es', ...OTROS.filter((i) => Object.keys(subida).some((f) => f.startsWith(i + '/')))];

/* Las diez comprobaciones. `origen`: https://<host>, sin barra; `subida`: {
   fichero: sha256 }; `mapa`: el de datos/mapa-url.json; `pedir(url, { method,
   headers })`: una Response sin seguir las redirecciones; `certificado(host)`:
   los días que le quedan; `ensayo`: si es el del ensayo; `omitir`: los
   bloques de htaccess.omitir. Devuelve [{ punto, nombre, ok, aviso, detalle }]
   (detalle: lo que falla, o un resumen si pasa). */
export async function comprobarEnVivo({ origen, subida, mapa, pedir, certificado, dosSaltosHttp = false, espera = 200, ensayo = false, omitir = [] }) {
  const url0 = new URL(origen);
  const host = url0.host;
  const apex = host.replace(/^www\./, '');
  const hosts = new Set([host, apex]);
  const idiomas = idiomasDeLaSubida(subida);
  const enSubida = (ruta) => Object.hasOwn(subida, ficheroDeRuta(ruta));
  const paginas = mapa.filter(esPagina).flatMap((e) => idiomas.map((i) => rutaEn(e, i))).filter((r) => r && enSubida(r));
  const indexables = paginas.filter((r) => r.endsWith('/'));
  const confirmaciones = paginas.filter((r) => !r.endsWith('/'));
  const comoJson = Object.fromEntries(idiomas.map((c) => [c, { activo: true }]));
  const redir = redirecciones(mapa, comoJson).map((r) => ({ ruta: r.ruta, destino: origen + r.destino, codigo: Number(r.codigo) }));
  const noExiste = `/no-existe-${crypto.randomBytes(5).toString('hex')}/`;

  // una petición cada vez, con `espera` entre ellas; cada dirección (con sus cabeceras), una vez
  const guardadas = new Map();
  let pedidas = 0;
  async function get(url, headers = {}) {
    const clave = url + ' ' + JSON.stringify(headers);
    if (guardadas.has(clave)) return guardadas.get(clave);
    if (pedidas++ && espera) await dormir(espera);
    let x;
    try {
      const r = await pedir(url, { method: 'GET', headers });
      const cuerpo = Buffer.from(await r.arrayBuffer());
      x = { status: r.status, headers: r.headers, cuerpo, texto: cuerpo.toString('utf8') };
    } catch (e) {
      x = { status: 0, headers: new Headers(), cuerpo: Buffer.alloc(0), texto: '', error: e.message };
    }
    guardadas.set(clave, x);
    return x;
  }
  const estado = (r) => (r.error ? `sin respuesta (${r.error})` : String(r.status));
  const filas = [];
  const fila = (punto, fallos, resumen, aviso = false) => filas.push({ punto, nombre: NOMBRES[punto], ok: !fallos.length, aviso, detalle: fallos.length ? fallos : resumen });
  async function punto(n, fn) {
    try { await fn(); } catch (e) { fila(n, [`no se ha podido comprobar: ${e.message}`]); }
  }

  // 0. cinco ficheros al azar de la subida, con su sha256 (el .htaccess no se sirve)
  await punto(0, async () => {
    const lista = Object.keys(subida).filter((f) => f !== '.htaccess');
    const elegidos = [];
    while (elegidos.length < Math.min(5, lista.length)) {
      const f = lista[crypto.randomInt(lista.length)];
      if (!elegidos.includes(f)) elegidos.push(f);
    }
    const fallos = [];
    for (const f of elegidos) {
      const r = await get(`${origen}/${encodeURI(f)}`);
      if (r.status !== 200) fallos.push(`/${f}: ${estado(r)}`);
      else if (sha256(r.cuerpo) !== subida[f]) fallos.push(`/${f}: el que sirve no es el de la subida (otro sha256)`);
    }
    fila(0, fallos, elegidos.map((f) => '/' + f).join(', '));
  });

  // 1. las páginas indexables: 200, su canonical y, en el dominio, sin noindex ni X-Robots-Tag
  await punto(1, async () => {
    const fallos = [];
    for (const ruta of indexables) {
      const r = await get(origen + ruta);
      if (r.status !== 200) { fallos.push(`${ruta}: ${estado(r)}`); continue; }
      const xrt = r.headers.get('x-robots-tag');
      if (!ensayo && xrt) fallos.push(`${ruta}: lleva X-Robots-Tag: ${xrt}`);
      if (ensayo && !omitir.includes('seguridad') && !/noindex/i.test(xrt || '')) fallos.push(`${ruta}: en el ensayo tiene que llevar X-Robots-Tag con noindex`);
      if (!ensayo && noindex(r.texto)) fallos.push(`${ruta}: lleva noindex`);
      if (ensayo && !noindex(r.texto)) fallos.push(`${ruta}: en el ensayo tiene que llevar noindex`);
      const c = canonicals(r.texto);
      if (c.length !== 1 || c[0] !== origen + ruta) fallos.push(`${ruta}: su canonical tiene que ser ${origen + ruta} y es ${c.length ? c.join(', ') : 'ninguna'}`);
    }
    if (!indexables.length) fallos.push('la subida no tiene ninguna página del mapa');
    fila(1, fallos, `${indexables.length} páginas (${idiomas.join(', ')})`);
  });

  // 2. las redirecciones del mapa y los sitemaps viejos
  await punto(2, async () => {
    const fallos = [];
    const lista = [...redir, ...SITEMAPS_VIEJOS.map((ruta) => ({ ruta, destino: `${origen}/sitemap.xml`, codigo: 301 }))];
    for (const x of lista) {
      const r = await get(origen + x.ruta);
      const loc = r.headers.get('location');
      if (r.status !== x.codigo || loc !== x.destino) fallos.push(`${x.ruta}: ${estado(r)} → ${loc || '(sin Location)'}, y tiene que ser ${x.codigo} → ${x.destino}`);
    }
    fila(2, fallos, `${lista.length} redirecciones`);
  });

  // 3. la versión única (§3.3, regla 5) y la barra final (regla 6)
  await punto(3, async () => {
    const portada = origen + '/';
    const casos = [[`http://${host}/`, portada]];
    if (!ensayo && apex !== host) {
      casos.unshift([`http://${apex}/`, portada]);
      casos.push([`https://${apex}/`, portada]);
      const vieja = redir.find((x) => x.codigo === 301);
      if (vieja) casos.push([`http://${apex}${vieja.ruta}`, vieja.destino]);
    }
    const carpeta = indexables.find((r) => r !== '/' && !idiomas.slice(1).some((i) => r === `/${i}/`));
    if (carpeta) casos.push([origen + carpeta.slice(0, -1), origen + carpeta]);
    const fallos = [];
    for (const [desde, hasta] of casos) {
      const saltos = [];
      let url = desde, problema = null;
      for (;;) {
        const r = await get(url);
        if (r.status < 300 || r.status > 399) { if (r.error) problema = `sin respuesta en ${url} (${r.error})`; break; }
        const loc = r.headers.get('location');
        if (!loc) { problema = `${url} da ${r.status} sin Location`; break; }
        const sig = new URL(loc, url).href;
        saltos.push({ de: url, a: sig, status: r.status });
        if (!hosts.has(new URL(sig).host)) { problema = `${url} salta fuera de la web (${sig})`; break; }
        if (saltos.length >= MAX_SALTOS) { problema = `más de ${MAX_SALTOS} saltos`; break; }
        url = sig;
      }
      const camino = [desde, ...saltos.map((s) => `${s.status} ${s.a}`)].join(' → ');
      const permitidos = dosSaltosHttp && desde.startsWith('http:') ? 2 : 1;
      if (problema) fallos.push(`${camino}: ${problema}`);
      else if (url !== hasta) fallos.push(`${camino}: tiene que llegar a ${hasta}`);
      else if (saltos.some((s) => s.status !== 301)) fallos.push(`${camino}: cada salto tiene que ser 301`);
      else if (saltos.some((s) => s.de.startsWith('https:') && s.a.startsWith('http:'))) fallos.push(`${camino}: vuelve a http:// después de https://`);
      else if (!saltos.length || saltos.length > permitidos) fallos.push(`${camino}: ${saltos.length} saltos y tiene que ser ${permitidos === 1 ? 'uno' : 'uno o dos (--dos-saltos-http)'}`);
    }
    fila(3, fallos, `${casos.length} variantes`);
  });

  // 4. la 404 propia, con el 404.html de la subida
  await punto(4, async () => {
    const fallos = [];
    for (const ruta of [noExiste, '/wp-login.php']) {
      const r = await get(origen + ruta);
      if (r.status !== 404) fallos.push(`${ruta}: ${estado(r)}, y tiene que ser 404`);
      else if (subida['404.html'] ? sha256(r.cuerpo) !== subida['404.html'] : !r.texto.includes('Volver a la portada')) fallos.push(`${ruta}: da 404 pero no con el 404.html de la subida`);
    }
    fila(4, fallos, `${noExiste} y /wp-login.php`);
  });

  // 5. cabeceras de seguridad (en /, en una 301 y en la 404), caché y gzip
  await punto(5, async () => {
    const fallos = [];
    const mirado = [];
    if (!omitir.includes('seguridad')) {
      const muestras = [['/', origen + '/'], ['la 404', origen + noExiste]];
      if (redir[0]) muestras.splice(1, 0, [`la 301 de ${redir[0].ruta}`, origen + redir[0].ruta]);
      for (const [que, url] of muestras) {
        const r = await get(url);
        for (const [k, v] of Object.entries(SEGURIDAD)) {
          const hay = r.headers.get(k);
          if (hay !== v) fallos.push(`${que}: ${k} ${hay === null ? 'no está' : `es «${hay}»${hay.includes(',') ? ' (repetida)' : ''}`}, y tiene que ser «${v}»`);
        }
      }
      mirado.push('seguridad');
    }
    if (!omitir.includes('cache')) {
      const vendor = Object.keys(subida).sort().find((f) => f.startsWith('vendor/') && f.endsWith('.js'));
      const casos = [['un HTML (/)', '/', 'no-cache']];
      if (subida['js/pico3d.js']) casos.push(['js/pico3d.js sin ?v=', '/js/pico3d.js', 'no-cache']);
      else fallos.push('js/pico3d.js no está en la subida');
      if (subida['css/estilos.css']) casos.push(['css/estilos.css?v=…', `/css/estilos.css?v=${subida['css/estilos.css'].slice(0, 8)}`, 'immutable']);
      else fallos.push('css/estilos.css no está en la subida');
      if (vendor) casos.push([vendor, '/' + encodeURI(vendor), 'immutable']);
      else fallos.push('ningún .js de vendor/ en la subida');
      for (const [que, ruta, quiere] of casos) {
        const r = await get(origen + ruta);
        const cc = r.headers.get('cache-control') || '';
        const bien = quiere === 'no-cache' ? /(^|,)\s*no-cache\s*(,|$)/i.test(cc) && !/immutable/i.test(cc) : /\bimmutable\b/i.test(cc);
        if (r.status !== 200 || !bien) fallos.push(`${que}: ${estado(r)}, Cache-Control «${cc || '(ninguna)'}», y tiene que llevar ${quiere}`);
      }
      mirado.push('cache');
    }
    if (!omitir.includes('compresion')) {
      const r = await get(origen + '/', { 'Accept-Encoding': 'gzip' });
      if (!/\bgzip\b/i.test(r.headers.get('content-encoding') || '')) fallos.push(`/ con Accept-Encoding: gzip llega con Content-Encoding «${r.headers.get('content-encoding') || '(ninguna)'}»`);
      mirado.push('compresion');
    }
    fila(5, fallos, mirado.length ? mirado.join(', ') : 'nada: los tres bloques están en htaccess.omitir');
  });

  // 6. Content-Type de un fichero de cada tipo
  await punto(6, async () => {
    const fallos = [];
    const vistos = [];
    for (const [ext, re] of TIPOS) {
      const f = Object.keys(subida).sort().find((x) => x.endsWith(ext));
      if (!f) { fallos.push(`ningún ${ext} en la subida`); continue; }
      const r = await get(`${origen}/${encodeURI(f)}`);
      const ct = (r.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      if (r.status !== 200 || !re.test(ct)) fallos.push(`/${f}: ${estado(r)}, Content-Type «${ct || '(ninguno)'}»`);
      vistos.push(`${ext} ${ct}`);
    }
    fila(6, fallos, vistos.join(', '));
  });

  // 7. robots.txt, sitemap.xml y cada loc del sitemap, 200 sin saltar
  await punto(7, async () => {
    const fallos = [];
    const robots = await get(origen + '/robots.txt');
    if (robots.status !== 200) fallos.push(`/robots.txt: ${estado(robots)}`);
    let locs = [];
    if (!ensayo && !subida['sitemap.xml']) fallos.push('sitemap.xml: el dominio lleva sitemap y la subida no lo tiene');
    if (subida['sitemap.xml']) {
      const sm = await get(origen + '/sitemap.xml');
      if (sm.status !== 200) fallos.push(`/sitemap.xml: ${estado(sm)}`);
      else {
        locs = [...sm.texto.matchAll(/<loc>([^<]*)<\/loc>/g)].map((m) => m[1].trim().replace(/&amp;/g, '&'));
        if (!locs.length) fallos.push('/sitemap.xml: no tiene ningún <loc>');
      }
      for (const loc of locs) {
        if (!loc.startsWith(origen + '/')) { fallos.push(`${loc}: el sitemap nombra una dirección de fuera de ${origen}`); continue; }
        const r = await get(loc);
        if (r.status !== 200) fallos.push(`${loc}: ${estado(r)}${r.headers.get('location') ? ' → ' + r.headers.get('location') : ''}`);
      }
    }
    fila(7, fallos, subida['sitemap.xml'] ? `robots.txt y ${locs.length} loc` : 'robots.txt (sin sitemap: la subida no lo lleva)');
  });

  // 8. las confirmacion.html de la subida: 200 y con noindex
  await punto(8, async () => {
    const fallos = [];
    for (const ruta of confirmaciones) {
      const r = await get(origen + ruta);
      if (r.status !== 200) fallos.push(`${ruta}: ${estado(r)}`);
      else if (!noindex(r.texto)) fallos.push(`${ruta}: sin noindex`);
    }
    if (!confirmaciones.length) fallos.push('la subida no tiene ninguna confirmacion.html');
    fila(8, fallos, confirmaciones.join(', '));
  });

  // 9. Let's Encrypt: el reto por http:// no salta a https://
  await punto(9, async () => {
    const url = `http://${host}/.well-known/acme-challenge/prueba`;
    const r = await get(url);
    const loc = r.headers.get('location');
    const fallos = [];
    if (r.error) fallos.push(`${url}: ${estado(r)}`);
    else if (r.status >= 300 && r.status < 400 && loc && new URL(loc, url).protocol === 'https:') fallos.push(`${url}: ${r.status} → ${loc} (Let's Encrypt no podría renovar el certificado)`);
    fila(9, fallos, `${url}: ${r.status}`);
  });

  // 10. el certificado: menos de 21 días es un aviso (con HSTS, uno caducado deja fuera a todos)
  await punto(10, async () => {
    const dias = Math.floor(await certificado(host));
    if (dias > DIAS_CERTIFICADO) fila(10, [], `caduca dentro de ${dias} días`);
    else fila(10, [], `caduca dentro de ${dias} días (${DIAS_CERTIFICADO} o menos): renuévalo, con HSTS uno caducado deja fuera a los visitantes`, true);
  });

  return filas;
}
