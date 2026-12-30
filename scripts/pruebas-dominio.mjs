/* Pruebas de la spec 005 · Publicación en casadecasal.com (§10, plan PD-2):
   los criterios «build», «estático» y «Node» de la tabla «Qué tarea activa
   cada prueba» de specs/005-publicacion/tasks.md, y las reglas con número de
   esa tabla (§3.2, §3.6, §3.7, §3.14, §5, PD-8, PD-11).
   Se ejecutan desde scripts/pruebas-build.mjs (import './pruebas-dominio.mjs'),
   así que `node construir.mjs && node --test scripts/pruebas-build.mjs`
   también las corre.
   - Nombre de cada prueba: «005 CA-n · …» (o «005 §3.2 · …», «005 PD-n · …»),
     con el mismo principio que su fila de la tabla. Un criterio que activan
     dos tareas va en dos pruebas con el mismo «005 CA-n», cada una bajo el
     comentario de su tarea.
   - El código ya está escrito y no se ejecuta (todo): la tarea que lo activa
     cambia `todo(` por `test(` en su grupo, y escribe solo bajo su
     comentario. Donde el mensaje, la forma de un fichero o la función los
     decide la tarea, lo dice un comentario `// T0N:`; si lo hace de otra
     forma, cambia la prueba, no lo que comprueba. Donde un conflicto abierto
     puede cambiar lo que se espera, lo dice `// C-56.n` (DECISIONES.md).
   - La salida del dominio se prueba siempre con `--prueba <carpeta>`, en una
     copia (PD-2): en el taller, `--dominio` falla a propósito (§3.2).
   - Las copias que construyen el dominio llevan las fotos como enlaces
     duros (no se copian 119 MB): ninguna prueba escribe en una foto.
   - Lo que necesita navegador está en verificar.mjs como
     pendiente('005 CA-n', …) (T03). CA-16 lo mide scripts/rendimiento.mjs
     (T03). CA-17 a CA-26 se hacen en la publicación (T14-T19). */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { execFileSync, spawnSync } from 'node:child_process';
import { leerMapa, estaConstruida } from './lib/mapa-url.mjs';
import { DOCUMENTOS } from './lib/documentos.mjs';
import { clavesDe } from './lib/claves.mjs';

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

/* Un criterio sin activar: test.todo sin función, para que su código no se
   ejecute (construye copias o usa librerías que aún no existen). */
const todo = (nombre, _fn) => test.todo(nombre);

/* Las librerías nuevas de la 005 (PD-4) se importan dentro de cada prueba: un
   import de arriba de un fichero que aún no existe rompería todas. */
const lib = (f) => new URL(`./lib/${f}`, import.meta.url);

/* ---------- datos de la spec ---------- */

/* datos/dominio.json tal como lo da la spec, §4. */
const DOMINIO_SPEC = {
  _nota: 'Publicación en casadecasal.com (spec 005). Tras cambiarlo: node construir.mjs --dominio.',
  origen: 'https://www.casadecasal.com',
  ensayo: 'https://ensayo.casadecasal.com',
  idiomas: ['es', 'en', 'fr'],
  https_condicion: '%{SERVER_PORT} !=443',
  htaccess: { omitir: [] },
  conservar: [],
  analitica: { token: null },
};
const ORIGEN = DOMINIO_SPEC.origen;
const ORIGEN_ENSAYO = DOMINIO_SPEC.ensayo;
const IDIOMAS = ['es', 'en', 'fr'];
/* Un token de prueba: 32 caracteres hexadecimales (§4). */
const TOKEN = '0123456789abcdef0123456789abcdef';
/* El fragmento de §3.5, literal. */
const fragmento = (token) => `<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token": "${token}"}'></script>`;
/* Los cuatro nombres de máquina que ninguna página nombra después de la 005 (§3.4, CA-10). */
const RE_LETRAS_GOOGLE = /fonts\.googleapis\.com|fonts\.gstatic\.com/;
const RE_CDN = /cdnjs\.cloudflare\.com|cdn\.jsdelivr\.net/;
/* Los seis bloques del .htaccess del dominio, en su orden (§3.3). */
const BLOQUES = ['basico', 'tipos', 'reescritura', 'seguridad', 'cache', 'compresion'];
/* robots.txt de §3.2, punto 7, literal; y el del ensayo. */
const ROBOTS = 'User-agent: *\nAllow: /\n\nSitemap: https://www.casadecasal.com/sitemap.xml\n';
const ROBOTS_ENSAYO = 'User-agent: *\nAllow: /\n';
/* Los cinco ficheros de vendor/ (§3.4), con la URL de la que se copian hoy. */
const VENDOR = {
  'vendor/gsap-3.12.5/gsap.min.js': 'https://cdnjs.cloudflare.com/ajax/libs/gsap/3.12.5/gsap.min.js',
  'vendor/gsap-3.12.5/ScrollTrigger.min.js': 'https://cdnjs.cloudflare.com/ajax/libs/gsap/3.12.5/ScrollTrigger.min.js',
  'vendor/lenis-1.0.42/lenis.min.js': 'https://cdn.jsdelivr.net/npm/@studio-freight/lenis@1.0.42/dist/lenis.min.js',
  'vendor/three-0.160.0/three.module.min.js': 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js',
  'vendor/three-0.160.0/addons/controls/OrbitControls.js': 'https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/controls/OrbitControls.js',
};

/* ---------- copias y construcción (PD-2: copiadas de pruebas-idiomas.mjs) ---------- */

/* Copia de `origen` (por defecto, el repo) en un directorio temporal, sin
   .git ni las salidas del dominio. Se borra al terminar las pruebas.
   - Sin `completa`: sin fotos (solo fotos.json) ni marca/, como la de la 004:
     vale para la construcción normal.
   - Con `completa`: con img/ y marca/, que la salida del dominio necesita
     (lista blanca y referencias, §3.2). Las fotos van como enlaces duros
     (mismo disco que os.tmpdir()); si no se puede, se copian.
   Los documentos (DECISIONES.md, SDD.md, specs/) van en las dos: la copia es
   un taller, no un escaparate (CA-2, CA-3). */
const temporales = [];
const SALIDAS = /^(dominio|ensayo|subidas)/;   // dominio/, dominio.nuevo/, dominio-version.txt, subidas-ensayo/…
function copiaTemporal(origen = RAIZ, { completa = false } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'casal-dominio-'));
  temporales.push(dir);
  const fuera = new Set(['.git', 'node_modules', 'pruebas', ...(completa ? [] : ['marca'])]);
  fs.cpSync(origen, dir, {
    recursive: true,
    filter: (src) => {
      const rel = path.relative(origen, src).split(path.sep);
      if (fuera.has(rel[0]) || SALIDAS.test(rel[0])) return false;
      // las fotos: solo fotos.json; con `completa`, las demás van con enlaces duros (abajo)
      if (rel[0] === 'img' && rel[1] === 'fotos') return rel.length === 2 || rel[2] === 'fotos.json';
      if (rel[0] === 'img' && !completa) return rel.length === 1;
      return true;
    },
  });
  if (completa) {
    const de = path.join(origen, 'img', 'fotos');
    for (const f of fs.readdirSync(de).filter((x) => x !== 'fotos.json')) {
      try { fs.linkSync(path.join(de, f), path.join(dir, 'img', 'fotos', f)); }
      catch (e) { fs.copyFileSync(path.join(de, f), path.join(dir, 'img', 'fotos', f)); }
    }
  }
  return dir;
}
const carpetaTemporal = (nombre = 'casal-dominio-') => { const d = fs.mkdtempSync(path.join(os.tmpdir(), nombre)); temporales.push(d); return d; };
after(() => { for (const d of temporales) fs.rmSync(d, { recursive: true, force: true }); });

/* Ejecuta construir.mjs en `dir` con `args`. Devuelve { ok, salida }, con
   stdout y stderr. */
function construir(dir = RAIZ, args = []) {
  const r = spawnSync(process.execPath, [path.join(dir, 'construir.mjs'), ...args], { cwd: dir, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return { ok: r.status === 0, salida: String(r.stdout || '') + String(r.stderr || '') };
}

/* Ejecuta otro script de la copia (verificar.mjs, scripts/registro-404.mjs…).
   `input` va por la entrada estándar. */
function ejecutar(dir, script, args = [], { input } = {}) {
  const r = spawnSync(process.execPath, [path.join(dir, ...script.split('/')), ...args], { cwd: dir, encoding: 'utf8', input, maxBuffer: 64 * 1024 * 1024 });
  return { estado: r.status, salida: String(r.stdout || '') + String(r.stderr || '') };
}

const leer = (rel, dir = RAIZ) => fs.readFileSync(path.join(dir, ...rel.split('/')), 'utf8');
const leerJSON = (rel, dir = RAIZ) => JSON.parse(leer(rel, dir));
const existe = (rel, dir = RAIZ) => fs.existsSync(path.join(dir, ...rel.split('/')));
const escribir = (rel, texto, dir) => {
  const f = path.join(dir, ...rel.split('/'));
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, texto);
};
const escribirJSON = (rel, datos, dir) => escribir(rel, JSON.stringify(datos, null, 2) + '\n', dir);
const cambiarJSON = (rel, cambiar, dir) => { const d = leerJSON(rel, dir); cambiar(d); escribirJSON(rel, d, dir); };
/* Mete `trozo` justo después de `ancla` en un fichero de la copia; falla si no está el ancla. */
function meter(rel, ancla, trozo, dir) {
  const t = leer(rel, dir);
  assert.ok(t.includes(ancla), `${rel}: no está «${ancla}»`);
  escribir(rel, t.replace(ancla, ancla + trozo), dir);
}
/* Cambia un fichero con `cambiar(texto)` mientras corre `fn`, y lo deja como
   estaba (aunque `fn` falle). */
function conCambio(fichero, cambiar, fn) {
  const antes = fs.readFileSync(fichero);
  const nuevo = cambiar(antes.toString('utf8'));
  assert.notEqual(nuevo, antes.toString('utf8'), `${fichero}: el cambio de la prueba no cambia nada`);
  fs.writeFileSync(fichero, nuevo);
  try { return fn(); } finally { fs.writeFileSync(fichero, antes); }
}
const git = (dir, ...args) => execFileSync('git', ['-c', 'user.name=prueba', '-c', 'user.email=prueba@ejemplo.invalid', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=', '-c', 'core.autocrlf=false', '-c', 'init.defaultBranch=master', ...args], { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const sha = (alg, buf) => crypto.createHash(alg).update(buf);
/* ¿`apuntado` es el sha384 de `buf`? En hexadecimal, en base64 o como SRI
   («sha384-…»). T02: la forma la elige quien escribe scripts/vendor.json. */
function esSha384(buf, apuntado) {
  const hex = sha('sha384', buf).digest('hex');
  const b64 = sha('sha384', buf).digest('base64');
  return [hex, b64, `sha384-${b64}`].includes(apuntado);
}

/* Todos los ficheros de `dir` (también los ocultos), con «/» y ordenados. */
function ficherosDe(dir) {
  return fs.readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((d) => d.isFile())
    .map((d) => path.relative(dir, path.join(d.parentPath ?? d.path, d.name)).split(path.sep).join('/'))
    .sort();
}

/* ---------- la salida del dominio (PD-2) ---------- */

/* Escribe datos/dominio.json en la copia (el de §4 con `dominio` encima: cada
   clave se cambia entera) y construye `--dominio --prueba <prueba>`, con
   `args` (p. ej. ['--ensayo']). Devuelve { ok, salida, base, carpeta,
   version, ficheros }.
   T05: «--prueba <dir> se salta las tres comprobaciones del escaparate y
   escribe la salida en esa carpeta». Aquí se entiende que <dir> hace de raíz
   del escaparate: dentro van dominio/ (o ensayo/) y, a su lado,
   dominio-version.txt y dominio-ficheros.json (o ensayo-…). Si T05 lo hace de
   otra forma, cambia solo estas rutas. */
function salidaDominio(dir, { dominio = {}, args = [], prueba = path.join(dir, 'salida') } = {}) {
  escribirJSON('datos/dominio.json', { ...structuredClone(DOMINIO_SPEC), ...dominio }, dir);
  const r = construir(dir, ['--dominio', '--prueba', prueba, ...args]);
  const modo = args.includes('--ensayo') ? 'ensayo' : 'dominio';
  return {
    ...r,
    base: prueba,
    carpeta: path.join(prueba, modo),
    version: path.join(prueba, `${modo}-version.txt`),
    ficheros: path.join(prueba, `${modo}-ficheros.json`),
  };
}

/* C-56.2: §3.2 hace fallar --dominio con una foto p28 que entre, y hoy entran
   15 (P-28). Las pruebas que necesitan una salida buena la hacen en una copia
   sin las marcas p28; la que prueba el fallo marca una a propósito. */
function sinP28(dir) {
  cambiarJSON('img/fotos/fotos.json', (fotos) => { for (const f of fotos) delete f.p28; }, dir);
  return dir;
}

/* La copia completa sin p28, y su salida del dominio y del ensayo con el
   dominio.json de §4, se hacen una vez y las comparten las pruebas de T05 a
   T07 y T12 (no las cambian; las que cambian algo lo deshacen). */
let compartida, salidaComp, ensayoComp;
const copiaCompartida = () => (compartida ??= sinP28(copiaTemporal(RAIZ, { completa: true })));
const conSalida = () => {
  if (!salidaComp) {
    salidaComp = salidaDominio(copiaCompartida());
    assert.ok(salidaComp.ok, 'la salida del dominio de la copia debería construirse:\n' + salidaComp.salida);
  }
  return salidaComp;
};
const conEnsayo = () => {
  if (!ensayoComp) {
    ensayoComp = salidaDominio(copiaCompartida(), { args: ['--ensayo'], prueba: path.join(copiaCompartida(), 'salida-ensayo') });
    assert.ok(ensayoComp.ok, 'la salida del ensayo de la copia debería construirse:\n' + ensayoComp.salida);
  }
  return ensayoComp;
};

/* ---------- rutas, páginas y referencias ---------- */

/* Ruta de la web → fichero: «/» → index.html, «/en/rooms/» →
   en/rooms/index.html, «/en/confirmacion.html» → en/confirmacion.html. */
const salidaDe = (ruta) => (ruta.endsWith('/') ? ruta.slice(1) + 'index.html' : ruta.slice(1));
/* Fichero → ruta de la web (lo contrario). */
const rutaDe = (rel) => '/' + rel.replace(/(^|\/)index\.html$/, '$1');
const rutaEnIdioma = (e, i) => (i === 'es' ? e.ruta : e.rutas[i]);

/* Las páginas construidas de un idioma, en el orden de mapa-url.json: las
   «pagina» o «nueva» con fuente (en `dir`). */
const entradasConstruidas = (dir, mapa = leerMapa(dir)) => mapa.filter((e) => (e.accion === 'pagina' || e.accion === 'nueva') && estaConstruida(e.ruta, dir, mapa));
/* Los HTML que la lista blanca pide en la salida (§3.2, punto 4): index.html,
   404.html, confirmacion.html y la página de cada entrada construida, en
   cada idioma del dominio. */
function paginasEsperadas(dir, idiomas) {
  const lista = new Set(['index.html', '404.html', 'confirmacion.html']);
  for (const e of entradasConstruidas(dir)) for (const i of idiomas) lista.add(salidaDe(rutaEnIdioma(e, i)));
  return lista;
}
/* PD-7: indexable = todo index.html de la salida (no lo son las
   confirmacion.html ni la 404). */
const esIndexable = (rel) => /(^|\/)index\.html$/.test(rel);
const esExcepcionNoindex = (rel) => rel === '404.html' || /(^|\/)confirmacion\.html$/.test(rel);
const htmlDe = (carpeta) => ficherosDe(carpeta).filter((f) => f.endsWith('.html'));

/* Los atributos de una etiqueta (`<a href="x" lang="en">`): { href: 'x', lang: 'en' }. */
function atributos(tag) {
  const a = {};
  for (const m of tag.replace(/^<[a-z0-9-]+/i, '').matchAll(/([^\s"'=<>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g)) a[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4] ?? '';
  return a;
}
/* El HTML sin el contenido de los <script> ni de los <style>, con los mismos saltos de línea. */
const sinScripts = (html) => html.replace(/(<(script|style)\b[^>]*>)([\s\S]*?)(<\/\2>)/gi, (m, a, _n, dentro, b) => a + dentro.replace(/[^\n]/g, '') + b);
const etiquetas = (html, nombre) => [...sinScripts(html).matchAll(new RegExp(`<${nombre}\\b[^>]*>`, 'gi'))].map((m) => ({ tag: m[0], atrs: atributos(m[0]), i: m.index }));
const metaProp = (html, prop) => etiquetas(html, 'meta').filter((t) => t.atrs.property === prop).map((t) => t.atrs.content);
const metaNombre = (html, nombre) => etiquetas(html, 'meta').filter((t) => t.atrs.name === nombre).map((t) => t.atrs.content);
const canonicals = (html) => etiquetas(html, 'link').filter((t) => (t.atrs.rel || '').split(/\s+/).includes('canonical')).map((t) => t.atrs.href);
const hreflangs = (html) => etiquetas(html, 'link').filter((t) => t.atrs.rel === 'alternate' && 'hreflang' in t.atrs).map((t) => t.atrs);
const llevaNoindex = (html) => metaNombre(html, 'robots').some((c) => /noindex/i.test(c));

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', laquo: '«', raquo: '»', euro: '€', ndash: '–', mdash: '—' };
const desentidades = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => (e[0] === '#'
  ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10))
  : ENT[e.toLowerCase()] ?? m));
const espacios = (s) => s.replace(/[\s  ]+/g, ' ').trim();
/* Texto visible: sin scripts, estilos ni comentarios, sin etiquetas. */
const plano = (html) => espacios(desentidades(html
  .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
  .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
  .replace(/<!--[\s\S]*?-->/g, ' ')
  .replace(/<[^>]+>/g, ' ')));
const descripcionDe = (html) => desentidades(metaNombre(html, 'description')[0] || '');
/* Los JSON-LD de una página, en plano (también los que van en @graph o en lista). */
function jsonLDs(html) {
  const lista = [];
  const meterLD = (x) => { if (Array.isArray(x)) x.forEach(meterLD); else if (x && x['@graph']) meterLD(x['@graph']); else if (x) lista.push(x); };
  for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) meterLD(JSON.parse(m[1]));
  return lista;
}
const ldsDeTipo = (html, tipo) => jsonLDs(html).filter((x) => [].concat(x['@type']).includes(tipo));

/* Lo que no es un fichero de la web: otro esquema (https:, mailto:, tel:,
   data:…), «//», un ancla o un hueco {{…}} (PD-6). */
const NO_ES_FICHERO = /^(?:[a-z][a-z0-9+.-]*:|\/\/|#|\{\{)/i;
/* Las referencias de un fichero de la salida (PD-6), con su línea:
   - HTML: href, src, srcset y poster; el importmap; el JS de los <script
     type="module">; las url() de los <style> y de los style="…";
   - CSS: url();
   - JS: import … from '…', import '…', export … from '…' e import('…').
   Los nombres sueltos del JS («three», «three/addons/…») los resuelve el
   importmap: no son ficheros. Un import() que no es un literal no sale aquí:
   lo para la construcción (§3.2, PD-6). */
function referenciasDe(rel, texto) {
  const refs = [];
  const linea = (i) => texto.slice(0, i).split('\n').length;
  const deCss = (css, base) => { for (const m of css.matchAll(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g)) refs.push({ ref: m[2].trim(), linea: linea(base + m.index) }); };
  const deJs = (js, base) => {
    for (const m of js.matchAll(/\b(?:import|export)\s[^'"`;]*?\bfrom\s*(['"])([^'"]+)\1|\bimport\s*(['"])([^'"]+)\3|\bimport\(\s*(['"])([^'"]+)\5\s*\)/g)) {
      refs.push({ ref: m[2] ?? m[4] ?? m[6], linea: linea(base + m.index), js: true });
    }
  };
  const ext = path.posix.extname(rel);
  if (ext === '.css') deCss(texto, 0);
  else if (ext === '.js') deJs(texto, 0);
  else if (ext === '.html') {
    for (const m of texto.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
      const a = atributos('<script' + m[1] + '>');
      const ini = m.index + m[0].indexOf('>') + 1;
      if (a.type === 'importmap') for (const v of Object.values(JSON.parse(m[2]).imports || {})) refs.push({ ref: v, linea: linea(m.index), prefijo: v.endsWith('/') });
      else if (a.type === 'module') deJs(m[2], ini);
    }
    for (const m of texto.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) deCss(m[1], m.index);
    const sin = sinScripts(texto).replace(/<!--[\s\S]*?-->/g, (c) => c.replace(/[^\n]/g, ' '));
    for (const m of sin.matchAll(/\sstyle\s*=\s*"([^"]*)"/gi)) deCss(desentidades(m[1]), m.index);
    for (const m of sin.matchAll(/\s(href|src|srcset|poster)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) {
      const v = desentidades(m[2] ?? m[3]);
      const urls = /srcset/i.test(m[1]) ? v.split(',').map((c) => c.trim().split(/\s+/)[0]) : [v.trim()];
      for (const u of urls) if (u) refs.push({ ref: u, linea: linea(m.index) });
    }
  }
  return refs.filter((r) => r.ref && !NO_ES_FICHERO.test(r.ref) && !(r.js && !/^\.{0,2}\//.test(r.ref)));
}
/* ¿La referencia `ref` del fichero `rel` resuelve a algo de `carpeta`? Las
   que empiezan por «/» (la 404, §3.4 y PD-6), desde la raíz de la salida; una
   carpeta, por su index.html; un prefijo del importmap, por la carpeta. */
function resuelve(carpeta, rel, { ref, prefijo }) {
  let limpio = ref.replace(/[?#].*$/, '');
  if (!limpio) return true;   // «?v=…» o «#…» de la misma página
  try { limpio = decodeURIComponent(limpio); } catch (e) { /* se queda como está */ }
  const destino = limpio.startsWith('/') ? limpio.slice(1) : path.posix.normalize(path.posix.join(path.posix.dirname(rel), limpio));
  if (destino === '..' || destino.startsWith('../')) return false;
  const f = path.join(carpeta, ...destino.split('/').filter(Boolean));
  if (prefijo) return fs.existsSync(f) && fs.statSync(f).isDirectory();
  if (!fs.existsSync(f)) return false;
  return fs.statSync(f).isFile() || fs.existsSync(path.join(f, 'index.html'));
}

/* ---------- @font-face ---------- */

/* Las reglas @font-face de una hoja: { subconjunto (el comentario de Google
   de encima, «latin» o «latin-ext»), familia, estilo, peso, rango (el
   unicode-range sin espacios), display, url }. */
function fontFaces(css) {
  const reglas = [];
  for (const m of css.matchAll(/(?:\/\*\s*([a-z-]+)\s*\*\/\s*)?@font-face\s*\{([^}]*)\}/g)) {
    const p = {};
    for (const d of m[2].split(';')) { const i = d.indexOf(':'); if (i > 0) p[d.slice(0, i).trim().toLowerCase()] = d.slice(i + 1).trim(); }
    reglas.push({
      subconjunto: m[1] || null,
      familia: (p['font-family'] || '').replace(/['"]/g, '').trim(),
      estilo: p['font-style'] || 'normal',
      peso: p['font-weight'] || '400',
      rango: (p['unicode-range'] || '').replace(/\s+/g, '').toUpperCase(),
      display: p['font-display'],
      url: /url\(\s*['"]?([^'")]+)['"]?\s*\)/.exec(p.src || '')?.[1],
    });
  }
  return reglas;
}
const claveFuente = (r) => `${r.familia}|${r.estilo}|${r.peso}|${r.rango}`;
/* Las reglas de scripts/fuentes-google.css de los subconjuntos que se sirven (§3.4). */
const reglasGoogle = () => fontFaces(leer('scripts/fuentes-google.css')).filter((r) => r.subconjunto === 'latin' || r.subconjunto === 'latin-ext');
const slug = (s) => s.toLowerCase().replace(/\s+/g, '-');
/* Comprueba que `reglas` son, regla a regla, las de Google (familia, estilo,
   peso y unicode-range), con font-display: swap y su url() con `prefijo`
   a fuentes/<familia>-<estilo>-<subconjunto>.woff2 (§3.4). */
function comprobarComoGoogle(reglas, prefijo, donde) {
  const google = reglasGoogle();
  assert.ok(google.length >= 4, 'scripts/fuentes-google.css tiene las reglas latin y latin-ext');
  assert.deepEqual(reglas.map(claveFuente).sort(), google.map(claveFuente).sort(), `${donde}: las mismas reglas que Google`);
  for (const r of reglas) {
    const g = google.find((x) => claveFuente(x) === claveFuente(r));
    assert.equal(r.display, 'swap', `${donde}: ${claveFuente(r)} con font-display: swap`);
    assert.equal(r.url, `${prefijo}fuentes/${slug(r.familia)}-${r.estilo}-${g.subconjunto}.woff2`, `${donde}: ${claveFuente(r)}`);
    assert.ok(existe(`fuentes/${slug(r.familia)}-${r.estilo}-${g.subconjunto}.woff2`), `${r.url} existe`);
  }
}

/* ---------- la web construida ---------- */

/* Los HTML de la construcción normal (el repo): las páginas de cada idioma, la
   404 y las confirmacion.html; el CSS y el JS de la web (css/, js/ y, desde
   T03, vendor/). */
function ficherosDeLaWeb(dir = RAIZ) {
  const lista = [];
  for (const sub of ['css', 'js', 'vendor']) if (existe(sub, dir)) lista.push(...ficherosDe(path.join(dir, sub)).filter((f) => /\.(css|js)$/.test(f)).map((f) => `${sub}/${f}`));
  const mapa = leerMapa(dir);
  const html = new Set(['404.html']);
  for (const e of entradasConstruidas(dir, mapa)) for (const i of IDIOMAS) { const r = rutaEnIdioma(e, i); if (existe(salidaDe(r), dir)) html.add(salidaDe(r)); }
  return [...html, ...lista];
}
/* Las fuentes de las páginas (lo que se edita): parciales, *.src.html y paginas/. */
function fuentesDeLaWeb(dir = RAIZ) {
  const html = (d) => (existe(d, dir) ? fs.readdirSync(path.join(dir, d)).filter((f) => f.endsWith('.html')).map((f) => `${d}/${f}`) : []);
  return [...fs.readdirSync(dir).filter((f) => f.endsWith('.src.html')), ...html('paginas'), ...html('parciales')];
}

/* Las páginas de reserva (sin analítica, §3.5 y PD-8), sacadas del mapa: la
   entrada /reserva-aqui/ y las de fichero (confirmacion.html), con sus rutas. */
function paginasDeReserva(dir = RAIZ) {
  const mapa = leerMapa(dir);
  const reserva = mapa.find((e) => e.ruta === '/reserva-aqui/');
  const fichero = mapa.filter((e) => (e.accion === 'pagina' || e.accion === 'nueva') && !e.ruta.endsWith('/'));
  return new Set([reserva, ...fichero].flatMap((e) => IDIOMAS.map((i) => salidaDe(rutaEnIdioma(e, i)))));
}
/* El fichero de una página del mapa en un idioma: legal('/cookies/', 'en') → en/cookies/index.html. */
const paginaDe = (ruta, idioma, dir = RAIZ) => salidaDe(rutaEnIdioma(leerMapa(dir).find((e) => e.ruta === ruta), idioma));

/* Las redirecciones del mapa como las espera el dominio, con los idiomas
   `idiomas`: [{ ruta, destino, codigo }] (004 §3.2: las inglesas de 2020, con
   301 a /en/ si el inglés está, y con 302 a la castellana si no). */
function redireccionesDominio(mapa, idiomas) {
  return mapa.filter((e) => e.accion === '301').map((e) => {
    if (!e.idioma) return { ruta: e.ruta, destino: e.destino, codigo: '301' };
    if (!idiomas.includes(e.idioma)) return { ruta: e.ruta, destino: e.destino, codigo: '302' };
    return { ruta: e.ruta, destino: mapa.find((x) => x.ruta === e.destino).rutas[e.idioma], codigo: '301' };
  });
}

/* ---------- el .htaccess del dominio ---------- */

/* Los bloques de un .htaccess generado: [{ nombre, texto }], en su orden. */
function bloquesHtaccess(texto) {
  const marcas = [...texto.matchAll(/^# bloque: ([a-z]+)\s*$/gm)];
  return marcas.map((m, k) => ({ nombre: m[1], texto: texto.slice(m.index, k + 1 < marcas.length ? marcas[k + 1].index : texto.length) }));
}
/* Las RewriteRule de un texto: [{ patron, destino, banderas, i }]. */
const reglasRewrite = (texto) => [...texto.matchAll(/^\s*RewriteRule\s+(\S+)\s+(\S+)(?:\s+\[([^\]]*)\])?\s*$/gm)]
  .map((m) => ({ patron: m[1], destino: m[2], banderas: (m[3] || '').split(',').map((b) => b.trim()), i: m.index, linea: m[0].trim() }));
/* La regla del mapa para una ruta: la que casa con la ruta (sin la barra de
   delante, con y sin la final) y con ningún otra ruta del mapa. */
function reglaDeRuta(reglas, ruta) {
  const sin = ruta.replace(/^\//, '');
  const formas = [sin, sin.replace(/\/$/, '')].filter(Boolean);
  return reglas.find((r) => {
    if (!r.patron.startsWith('^') || !r.patron.endsWith('$')) return false;
    let re;
    try { re = new RegExp(r.patron); } catch (e) { return false; }
    return formas.every((f) => re.test(f));
  });
}

/* ======================================================================
   Bloque 1 · Letras y librerías
   ====================================================================== */

// T02 · las letras desde la propia web

test('005 CA-10 · (letras) en la construcción normal, ningún HTML, CSS ni JS (la 404 incluida, y tampoco las fuentes: parciales, *.src.html y paginas/) nombra fonts.googleapis.com ni fonts.gstatic.com', () => {
  // la salida del dominio sale de los mismos ficheros; la mira además verificar.mjs --dominio, punto 7 (CA-15, T10)
  const malos = [...ficherosDeLaWeb(), ...fuentesDeLaWeb()].filter((f) => RE_LETRAS_GOOGLE.test(leer(f)));
  assert.deepEqual(malos, []);
  assert.doesNotMatch(leer('parciales/head.html'), /rel="preconnect"/, 'fuera los dos preconnect de head.html');
});

test('005 CA-11 · (fuentes/) cada fichero de fuentes/ tiene el sha384 de scripts/vendor.json, con su origen en scripts/fuentes-google.css, y fuentes/OFL.txt está al lado', () => {
  const vendor = leerJSON('scripts/vendor.json');
  assert.ok(Array.isArray(vendor), 'scripts/vendor.json es una lista (§4)');
  const google = leer('scripts/fuentes-google.css');
  const woff2 = ficherosDe(path.join(RAIZ, 'fuentes')).filter((f) => f.endsWith('.woff2')).map((f) => `fuentes/${f}`);
  assert.ok(woff2.length >= 4, 'los woff2 de las dos familias, latin y latin-ext');
  assert.ok(existe('fuentes/OFL.txt'), 'la licencia SIL Open Font License');
  assert.match(leer('fuentes/OFL.txt'), /SIL OPEN FONT LICENSE/i);
  const deFuentes = vendor.filter((v) => v.fichero.startsWith('fuentes/'));
  assert.deepEqual(deFuentes.map((v) => v.fichero).filter((f) => f.endsWith('.woff2')).sort(), woff2, 'una entrada por woff2 de fuentes/');
  for (const v of deFuentes) {
    assert.ok(existe(v.fichero), `${v.fichero} existe`);
    assert.match(v.origen, /^https:\/\//, `${v.fichero}: origen https://…`);
    if (v.fichero.endsWith('.woff2')) assert.ok(google.includes(v.origen), `${v.fichero}: su origen es una url() de scripts/fuentes-google.css`);
    assert.ok(esSha384(fs.readFileSync(path.join(RAIZ, ...v.fichero.split('/'))), v.sha384), `${v.fichero}: el sha384 no coincide con scripts/vendor.json`);
  }
  // Hanken Grotesk es variable: los tres pesos comparten fichero por subconjunto, como en Google
  const hanken = fontFaces(leer('css/estilos.css')).filter((r) => r.familia === 'Hanken Grotesk');
  assert.equal(new Set(hanken.map((r) => r.url)).size, 2, 'Hanken Grotesk: un fichero por subconjunto (latin y latin-ext)');
});

test('005 CA-12 · los @font-face de css/estilos.css son, regla a regla (familia, estilo, peso y unicode-range), los latin y latin-ext de scripts/fuentes-google.css, al principio de la hoja, con url(../fuentes/…) y font-display: swap; la 404 los lleva en su <style> con url(/fuentes/…)', () => {
  const css = leer('css/estilos.css');
  comprobarComoGoogle(fontFaces(css), '../', 'css/estilos.css');
  // al principio: antes de cualquier otra regla
  const sinComentarios = css.replace(/\/\*[\s\S]*?\*\//g, '').trimStart();
  assert.ok(sinComentarios.startsWith('@font-face'), 'los @font-face van al principio de css/estilos.css');
  const ultimaFuente = sinComentarios.lastIndexOf('@font-face');
  assert.ok(!/[^{}]*\{/.test(sinComentarios.slice(0, ultimaFuente).replace(/@font-face\s*\{[^}]*\}/g, '')), 'ninguna otra regla entre los @font-face');
  // la 404: en la fuente y en la construida
  for (const rel of ['404.src.html', '404.html']) {
    const estilos = [...leer(rel).matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]).join('\n');
    comprobarComoGoogle(fontFaces(estilos), '/', rel);
  }
});

test('005 §3.2 · la portada precarga los dos woff2 latin de Instrument Serif (normal e italic), con as="font", type="font/woff2" y crossorigin, en cada idioma', () => {
  const latin = fontFaces(leer('css/estilos.css')).filter((r) => r.familia === 'Instrument Serif' && /-latin\.woff2$/.test(r.url));
  const esperados = latin.map((r) => r.url.replace(/^\.\.\//, '')).sort();
  assert.deepEqual(esperados, ['fuentes/instrument-serif-italic-latin.woff2', 'fuentes/instrument-serif-normal-latin.woff2']);   // T02: los nombres de §3.4
  for (const rel of ['index.html', 'en/index.html', 'fr/index.html'].filter((r) => existe(r))) {
    const pre = etiquetas(leer(rel), 'link').filter((t) => t.atrs.rel === 'preload' && t.atrs.as === 'font');
    for (const t of pre) {
      assert.equal(t.atrs.type, 'font/woff2', `${rel}: ${t.tag}`);
      assert.ok('crossorigin' in t.atrs, `${rel}: ${t.tag} lleva crossorigin`);
    }
    const precargados = pre.map((t) => path.posix.normalize(path.posix.join(path.posix.dirname(rel), t.atrs.href))).sort();
    assert.deepEqual(precargados, esperados, `${rel}: precarga los dos latin de Instrument Serif`);
  }
  assert.match(leer('index.src.html'), /<link rel="preload" as="font" type="font\/woff2" crossorigin href="\{\{raiz\}\}fuentes\//, 'index.src.html, con {{raiz}}');
});

// T03 · las librerías desde la propia web

test('005 CA-10 · (librerías) en la construcción normal, ningún HTML, CSS ni JS (vendor/ incluido) ni ninguna fuente nombra cdnjs.cloudflare.com ni cdn.jsdelivr.net; GSAP, Lenis y Three.js se piden a vendor/', () => {
  const malos = [...ficherosDeLaWeb(), ...fuentesDeLaWeb()].filter((f) => RE_CDN.test(leer(f)));
  assert.deepEqual(malos, []);
  // a dónde apuntan ahora (§3.4)
  assert.match(leer('parciales/scripts-portada.html'), /src="\{\{raiz\}\}vendor\/gsap-3\.12\.5\/gsap\.min\.js"/);
  assert.match(leer('parciales/scripts-portada.html'), /src="\{\{raiz\}\}vendor\/gsap-3\.12\.5\/ScrollTrigger\.min\.js"/);
  assert.match(leer('parciales/scripts.html'), /<!--lenis--><script src="\{\{raiz\}\}vendor\/lenis-1\.0\.42\/lenis\.min\.js" defer><\/script><!--\/lenis-->/);
  const mapaImport = JSON.parse(/<script type="importmap">([\s\S]*?)<\/script>/.exec(leer('index.src.html'))[1]).imports;
  assert.deepEqual(mapaImport, { three: '{{raiz}}vendor/three-0.160.0/three.module.min.js', 'three/addons/': '{{raiz}}vendor/three-0.160.0/addons/' });
  // T03: {{raiz}} es «./» en la portada castellana (construir.mjs); el importmap no admitiría «vendor/…» sin ./ delante
  const construido = JSON.parse(/<script type="importmap">([\s\S]*?)<\/script>/.exec(leer('index.html'))[1]).imports;
  assert.deepEqual(construido, { three: './vendor/three-0.160.0/three.module.min.js', 'three/addons/': './vendor/three-0.160.0/addons/' });
});

test('005 CA-11 · (vendor/) los cinco ficheros de §3.4 están en vendor/ con el sha384 y la URL de origen de scripts/vendor.json, cada librería con su licencia al lado, y vendor.json no nombra ningún fichero que no exista', () => {
  const vendor = leerJSON('scripts/vendor.json');
  const js = ficherosDe(path.join(RAIZ, 'vendor')).filter((f) => f.endsWith('.js')).map((f) => `vendor/${f}`);
  assert.deepEqual(js, Object.keys(VENDOR).sort(), 'los cinco de §3.4 y ningún otro');
  for (const [fichero, origen] of Object.entries(VENDOR)) {
    const v = vendor.find((x) => x.fichero === fichero);
    assert.ok(v, `${fichero}: falta en scripts/vendor.json`);
    assert.equal(v.origen, origen, `${fichero}: copiado de la URL de hoy`);
    assert.ok(esSha384(fs.readFileSync(path.join(RAIZ, ...fichero.split('/'))), v.sha384), `${fichero}: el sha384 no coincide con scripts/vendor.json`);
  }
  for (const v of vendor) assert.ok(existe(v.fichero), `scripts/vendor.json: ${v.fichero} no existe`);
  // la licencia de cada librería, en su carpeta (T03: LICENSE en Lenis y Three.js, LICENSE.txt en GSAP), y cada fichero de vendor/ en vendor.json con su sha384
  const deVendor = ficherosDe(path.join(RAIZ, 'vendor')).map((f) => `vendor/${f}`);
  assert.deepEqual(vendor.filter((v) => v.fichero.startsWith('vendor/')).map((v) => v.fichero).sort(), deVendor, 'una entrada de scripts/vendor.json por fichero de vendor/');
  for (const f of deVendor) {
    const v = vendor.find((x) => x.fichero === f);
    assert.match(v.origen, /^https:\/\//, `${f}: origen https://…`);
    assert.ok(esSha384(fs.readFileSync(path.join(RAIZ, ...f.split('/'))), v.sha384), `${f}: el sha384 no coincide con scripts/vendor.json`);
  }
  for (const carpeta of ['vendor/gsap-3.12.5', 'vendor/lenis-1.0.42', 'vendor/three-0.160.0']) {
    assert.ok(fs.readdirSync(path.join(RAIZ, ...carpeta.split('/'))).some((f) => /licen[cs]e/i.test(f)), `${carpeta}: su licencia al lado`);
  }
});

/* ======================================================================
   Bloque 2 · La salida del dominio
   ====================================================================== */

// T04 · datos/dominio.json y el .gitignore

test('005 CA-1 · datos/dominio.json es el de §4 y la construcción pasa con él (y con «%{HTTPS} !=on», «%{HTTP:X-Forwarded-Proto} !=https» y un conservar que existe); en copias, falla y dice cuál con: origen acabado en /, con http:// o con ruta; ensayo acabado en /; idiomas sin "es" delante, con uno repetido, con uno que no existe o con uno inactivo; https_condicion distinta de las tres (D-030); omitir ["reescritura"] o un bloque que no existe; conservar sin / delante o que no está en conservar/; un token de 31 caracteres o que no es hexadecimal', () => {
  assert.deepEqual(leerJSON('datos/dominio.json'), DOMINIO_SPEC, 'datos/dominio.json es el de §4');
  const conDominio = (dominio, antes) => {
    const dir = copiaTemporal();
    escribirJSON('datos/dominio.json', { ...structuredClone(DOMINIO_SPEC), ...dominio }, dir);
    if (antes) antes(dir);
    return construir(dir);
  };
  // los buenos
  let r = conDominio({});
  assert.ok(r.ok, `con el de §4 debería pasar:\n${r.salida}`);
  for (const otra of ['%{HTTPS} !=on', '%{HTTP:X-Forwarded-Proto} !=https']) {
    r = conDominio({ https_condicion: otra });
    assert.ok(r.ok, `con la https_condicion ${otra} debería pasar:\n${r.salida}`);
  }
  r = conDominio({ conservar: ['/google0123456789abcdef.html'] }, (dir) => escribir('conservar/google0123456789abcdef.html', 'google-site-verification: google0123456789abcdef.html\n', dir));
  assert.ok(r.ok, `con un conservar que está en conservar/ debería pasar:\n${r.salida}`);
  // los malos: uno por copia, y el mensaje dice cuál (T04: el texto lo elige la tarea; aquí, el nombre del campo)
  const MALOS = [
    ['origen acabado en /', { origen: 'https://www.casadecasal.com/' }, /origen/],
    ['origen con http://', { origen: 'http://www.casadecasal.com' }, /origen/],
    ['origen con ruta', { origen: 'https://www.casadecasal.com/web' }, /origen/],
    ['ensayo acabado en /', { ensayo: 'https://ensayo.casadecasal.com/' }, /ensayo/],
    ['idiomas sin "es" delante', { idiomas: ['en', 'es', 'fr'] }, /idiomas/],
    ['idiomas con uno repetido', { idiomas: ['es', 'en', 'en'] }, /idiomas/],
    ['idiomas con uno que no existe', { idiomas: ['es', 'pt'] }, /idiomas[\s\S]*pt|pt[\s\S]*idiomas/],
    ['https_condicion distinta', { https_condicion: '%{HTTPS} off' }, /https_condicion/],
    ['https_condicion con otro puerto', { https_condicion: '%{SERVER_PORT} 80' }, /https_condicion/],
    ['omitir reescritura', { htaccess: { omitir: ['reescritura'] } }, /reescritura/],
    ['omitir un bloque que no existe', { htaccess: { omitir: ['cabeceras'] } }, /omitir[\s\S]*cabeceras|cabeceras[\s\S]*omitir/],
    ['conservar sin / delante', { conservar: ['google0123456789abcdef.html'] }, /conservar/],
    ['conservar que no está en conservar/', { conservar: ['/google0123456789abcdef.html'] }, /conservar[\s\S]*google0123456789abcdef|google0123456789abcdef[\s\S]*conservar/],
    ['token de 31 caracteres', { analitica: { token: TOKEN.slice(1) } }, /token/],
    ['token que no es hexadecimal', { analitica: { token: 'z'.repeat(32) } }, /token/],
  ];
  for (const [caso, dominio, re] of MALOS) {
    r = conDominio(dominio);
    assert.ok(!r.ok, `${caso}: la construcción debería fallar`);
    assert.match(r.salida, re, `${caso}: dice cuál`);
  }
  // un idioma de dominio.idiomas que no es activo en idiomas.json
  r = conDominio({}, (dir) => cambiarJSON('datos/idiomas.json', (d) => { d.fr.activo = false; }, dir));
  assert.ok(!r.ok, 'con el francés inactivo y en dominio.idiomas, la construcción debería fallar');
  assert.match(r.salida, /idiomas[\s\S]*\bfr\b|\bfr\b[\s\S]*idiomas/, 'dice cuál');
});

test('005 §3.7 · el .gitignore lleva las salidas y los ficheros de credenciales, y git los ignora de verdad', () => {
  const lineas = leer('.gitignore').split(/\r?\n/).map((l) => l.trim());
  const LISTA = ['dominio/', 'ensayo/', 'dominio.nuevo/', 'ensayo.nuevo/', 'dominio-version.txt', 'dominio-ficheros.json', 'ensayo-version.txt', 'ensayo-ficheros.json',
    'subidas/', 'subidas-ensayo/', '.vscode/sftp.json', 'sftp-config.json', '.ftpconfig', '*.ppk', '*.pem', '.env'];
  for (const x of LISTA) assert.ok(lineas.includes(x), `.gitignore: falta «${x}»`);
  // y git los ignora (con --no-index: aunque alguno llegara a estar en git)
  const EJEMPLOS = ['dominio/index.html', 'ensayo/index.html', 'dominio.nuevo/index.html', 'ensayo.nuevo/index.html', 'dominio-version.txt', 'dominio-ficheros.json',
    'ensayo-version.txt', 'ensayo-ficheros.json', 'subidas/2026-12-20-0930.json', 'subidas-ensayo/2026-12-15-1000.json', '.vscode/sftp.json', 'sftp-config.json',
    '.ftpconfig', 'clave.ppk', 'scripts/clave.pem', '.env'];
  const noIgnorados = EJEMPLOS.filter((f) => spawnSync('git', ['check-ignore', '-q', '--no-index', f], { cwd: RAIZ }).status !== 0);
  assert.deepEqual(noIgnorados, [], 'git no los ignora');
});

// T05 · construir.mjs --dominio: dónde, copia y lista blanca

test('005 CA-2 · construir.mjs --dominio falla en una carpeta con DECISIONES.md, SDD.md o specs/ («se hace en el escaparate»), con cambios sin commitear, en otra rama que master y con HEAD distinto de origin/master; con --prueba <dir>, construye en esa carpeta', () => {
  // la copia del taller lleva DECISIONES.md: falla y dice dónde se hace
  let r = construir(copiaTemporal(), ['--dominio']);
  assert.ok(!r.ok, 'en una carpeta con DECISIONES.md debería fallar');
  assert.match(r.salida, /la salida del dominio se hace en el escaparate/);
  // un escaparate de prueba: sin documentos (el de verdad tampoco tiene CLAUDE.md), construido, con git y un origin/master al día
  const esc = copiaTemporal();
  for (const d of ['DECISIONES.md', 'SDD.md', 'CLAUDE.md', 'specs']) fs.rmSync(path.join(esc, d), { recursive: true, force: true });
  assert.ok(construir(esc).ok, 'la construcción normal del escaparate de prueba');
  git(esc, 'init', '-q', '-b', 'master');
  git(esc, 'add', '-A');
  git(esc, 'commit', '-q', '-m', 'escaparate de prueba');
  const remoto = carpetaTemporal('casal-dominio-remoto-');
  git(remoto, 'init', '-q', '--bare');
  git(esc, 'remote', 'add', 'origin', remoto);
  git(esc, 'push', '-q', 'origin', 'master');
  const dominio = () => construir(esc, ['--dominio']);
  // T05: los mensajes de las tres comprobaciones del escaparate (§3.2, punto 2) los elige la tarea; aquí, lo que nombran
  for (const doc of ['SDD.md', 'specs/005-publicacion/spec.md', 'DECISIONES.md']) {
    escribir(doc, '# prueba\n', esc);
    r = dominio();
    fs.rmSync(path.join(esc, doc.split('/')[0]), { recursive: true, force: true });
    assert.ok(!r.ok, `con ${doc} debería fallar`);
    assert.match(r.salida, /la salida del dominio se hace en el escaparate/, `con ${doc}`);
  }
  // cambios sin commitear
  r = conCambio(path.join(esc, 'js', 'main.js'), (t) => t + '\n// un cambio sin commitear\n', dominio);
  assert.ok(!r.ok, 'con cambios sin commitear debería fallar');
  assert.match(r.salida, /git status|sin commitear/);
  // otra rama
  git(esc, 'checkout', '-q', '-b', 'otra');
  r = dominio();
  git(esc, 'checkout', '-q', 'master');
  assert.ok(!r.ok, 'en otra rama que master debería fallar');
  assert.match(r.salida, /\bmaster\b/);
  // HEAD por delante de origin/master
  git(esc, 'commit', '-q', '--allow-empty', '-m', 'sin subir');
  r = dominio();
  git(esc, 'reset', '-q', '--hard', 'origin/master');
  assert.ok(!r.ok, 'con HEAD distinto de origin/master debería fallar');
  assert.match(r.salida, /origin\/master/);
  // con --prueba: construye en esa carpeta aunque haya documentos, y nunca en la raíz
  const s = conSalida();
  assert.ok(fs.existsSync(path.join(s.carpeta, 'index.html')), 'la salida está en la carpeta de --prueba');
  assert.ok(!existe('dominio', copiaCompartida()), 'y no en la raíz de la copia');
});

test('005 CA-3 · la salida del dominio tiene solo lo de la lista blanca: todas sus páginas, ningún *.src.html, datos/, scripts/, parciales/, paginas/, traducciones/, README.md, _redirects, construir.mjs, img/fotos/fotos.json, fichero oculto (salvo .htaccess) ni de DOCUMENTOS; cada foto es referenciada y ninguna es p28 (con una p28 que entra, falla y la nombra); toda referencia relativa de sus HTML, CSS y JS resuelve dentro', () => {
  const s = conSalida();
  const dir = copiaCompartida();
  const lista = ficherosDe(s.carpeta);
  const paginas = paginasEsperadas(dir, DOMINIO_SPEC.idiomas);
  for (const p of paginas) assert.ok(lista.includes(p), `falta ${p}`);
  const conservar = new Set(DOMINIO_SPEC.conservar.map((c) => c.slice(1)));
  const enListaBlanca = (f) => paginas.has(f) || conservar.has(f)
    || /^css\/[^/]+\.css$/.test(f) || /^js\/[^/]+\.js$/.test(f) || /^marca\/[^/]+\.(png|svg|ico)$/.test(f)
    || /^fuentes\/[^/]+\.woff2$/.test(f) || f === 'fuentes/OFL.txt'
    || /^vendor\/.+\.js$/.test(f) || /^vendor\/[^/]+\/[^/]*licen[cs]e[^/]*$/i.test(f)
    || f.startsWith('img/terreno/') || f === 'img/og.jpg' || f === 'manifest.json'
    || /^img\/fotos\/[^/]+\.(avif|webp|jpg)$/.test(f)
    || ['.htaccess', 'robots.txt', 'sitemap.xml'].includes(f);
  assert.deepEqual(lista.filter((f) => !enListaBlanca(f)), [], 'fuera de la lista blanca');
  // lo que no va, mirado aparte (no se confía solo en la lista de arriba)
  const NO_VA = /(^|\/)[^/]+\.src\.html$|^(datos|scripts|parciales|paginas|traducciones|specs|pruebas|node_modules)\/|^(README\.md|PENDIENTES\.md|_redirects|construir\.mjs|verificar\.mjs|versionar\.mjs)$|^img\/fotos\/fotos\.json$|(^|\/)(desktop\.ini|Thumbs\.db)$/i;
  assert.deepEqual(lista.filter((f) => NO_VA.test(f)), []);
  assert.deepEqual(lista.filter((f) => f !== '.htaccess' && f.split('/').some((x) => x.startsWith('.'))), [], 'ficheros ocultos');
  const esDoc = (f) => DOCUMENTOS.some((d) => (d.endsWith('/') ? f.startsWith(d) : f === d || f.endsWith('/' + d)));
  assert.deepEqual(lista.filter(esDoc), [], 'documentos');
  // las fotos: cada una referenciada por algún HTML, CSS o JS de la salida (en cualquier formato, PD-6), ninguna p28
  const textos = lista.filter((f) => /\.(html|css|js)$/.test(f)).map((f) => fs.readFileSync(path.join(s.carpeta, ...f.split('/')), 'utf8')).join('\n');
  const fotos = lista.filter((f) => f.startsWith('img/fotos/'));
  assert.ok(fotos.length > 0, 'la salida lleva fotos');
  const tallo = (f) => path.posix.basename(f).replace(/\.(avif|webp|jpg)$/, '');
  // T05 (C-58): js/main.js pide las fotos del plano con el nombre y los anchos del JSON incrustado
  // (`img/fotos/${x.foto}-${w}.jpg`): esas las nombra el HTML por sus datos
  const deDatos = new Set();
  const mirarDatos = (o) => {
    if (Array.isArray(o)) o.forEach(mirarDatos);
    else if (o && typeof o === 'object') {
      if (typeof o.foto === 'string' && Array.isArray(o.anchos)) for (const w of o.anchos) deDatos.add(`${o.foto}-${w}.jpg`);
      Object.values(o).forEach(mirarDatos);
    }
  };
  for (const m of textos.matchAll(/<script\b[^>]*\btype="application\/json"[^>]*>([\s\S]*?)<\/script>/g)) mirarDatos(JSON.parse(m[1]));
  assert.deepEqual(fotos.filter((f) => !textos.includes(`${tallo(f)}.`) && !deDatos.has(path.posix.basename(f))), [], 'fotos que ningún fichero nombra');
  // «ninguna es p28»: la copia compartida no tiene marcas p28 (C-56.2), así que aquí no se puede mirar
  // en la salida buena; lo prueba el caso de abajo, que marca a propósito una foto que entra.
  // toda referencia relativa resuelve a un fichero de la salida
  const rotas = [];
  for (const f of lista.filter((x) => /\.(html|css|js)$/.test(x))) {
    for (const ref of referenciasDe(f, fs.readFileSync(path.join(s.carpeta, ...f.split('/')), 'utf8'))) {
      if (!resuelve(s.carpeta, f, ref)) rotas.push(`${f}:${ref.linea}: ${ref.ref}`);
    }
  }
  assert.deepEqual(rotas, [], 'referencias que no resuelven dentro de la salida');
  // una foto p28 que entra: falla y la nombra. C-56.2 (decidido, (a)): con --ensayo entra y es un aviso.
  const usada = fotos[0];
  const nombre = tallo(usada).replace(/-\d+$/, '');
  const marcarP28 = (t) => JSON.stringify(JSON.parse(t).map((x) => (x.nombre === nombre ? { ...x, p28: true } : x)), null, 1);
  const fotosJson = path.join(dir, 'img', 'fotos', 'fotos.json');
  let r = conCambio(fotosJson, marcarP28, () => salidaDominio(dir, { prueba: path.join(dir, 'salida-p28') }));
  assert.ok(!r.ok, `con ${nombre} p28 la salida debería fallar`);
  assert.match(r.salida, new RegExp(`${escRe(nombre)}[\\s\\S]*p28|p28[\\s\\S]*${escRe(nombre)}`), 'dice qué foto');
  assert.ok(!existe('salida-p28/dominio', dir) && !existe('salida-p28/dominio.nuevo', dir), 'y no deja salida');
  r = conCambio(fotosJson, marcarP28, () => salidaDominio(dir, { args: ['--ensayo'], prueba: path.join(dir, 'salida-p28-ensayo') }));
  assert.ok(r.ok, `con --ensayo, una p28 es un aviso (C-56.2):\n${r.salida}`);
  assert.match(r.salida, new RegExp(`aviso[\\s\\S]*${escRe(nombre)}[\\s\\S]*p28`), 'y lo dice');
  assert.ok(existe(`salida-p28-ensayo/ensayo/${usada}`, dir), 'la foto entra en el ensayo');
});

test('005 CA-6 · (sin fr/) con "idiomas": ["es", "en"] en una copia: no hay fr/ ni js/fr.js en la salida, ningún hreflang="fr" ni enlace del selector a /fr/; la construcción normal de la copia sí tiene fr/, y su datos/idiomas.json no cambia', () => {
  const dir = copiaCompartida();
  const idiomasAntes = leer('datos/idiomas.json', dir);
  const s = salidaDominio(dir, { dominio: { idiomas: ['es', 'en'] }, prueba: path.join(dir, 'salida-es-en') });
  assert.ok(s.ok, s.salida);
  const lista = ficherosDe(s.carpeta);
  assert.deepEqual(lista.filter((f) => f.startsWith('fr/') || f === 'js/fr.js'), [], 'nada del francés en la salida');
  assert.ok(lista.some((f) => f.startsWith('en/')), 'el inglés sí');
  for (const f of htmlDe(s.carpeta)) {
    const html = fs.readFileSync(path.join(s.carpeta, ...f.split('/')), 'utf8');
    assert.deepEqual(hreflangs(html).filter((h) => h.hreflang === 'fr'), [], `${f}: hreflang="fr"`);
    const aFr = etiquetas(html, 'a').filter((t) => t.atrs.hreflang === 'fr' || /(^|\/)fr\//.test(new URL(t.atrs.href || '', `${ORIGEN}/${f}`).pathname.slice(1)));
    assert.deepEqual(aFr.map((t) => t.tag), [], `${f}: un enlace a /fr/`);
  }
  // la construcción normal (paso 1, §3.2) no cambia: la copia sigue con fr/ y con su idiomas.json (PD-3)
  assert.ok(existe('fr/index.html', dir), 'la construcción normal de la copia tiene fr/');
  assert.equal(leer('datos/idiomas.json', dir), idiomasAntes, 'datos/idiomas.json de la copia no cambia');
});

test('005 §3.2 · dominio/ no se queda a medias si falla (PD-3): con una salida buena hecha antes y una referencia rota en una fuente, la construcción falla y la salida anterior, su *-version.txt y su *-ficheros.json siguen igual', () => {
  const dir = copiaCompartida();
  const prueba = path.join(dir, 'salida-medias');
  const buena = salidaDominio(dir, { prueba });
  assert.ok(buena.ok, buena.salida);
  const foto = (b) => Object.fromEntries(ficherosDe(b).map((f) => [f, sha('sha256', fs.readFileSync(path.join(b, ...f.split('/')))).digest('hex')]));
  const antes = foto(prueba);
  // una referencia que no resuelve en la salida (§3.2, punto 9)
  const r = conCambio(path.join(dir, 'paginas', 'contactar.src.html'), (t) => t.replace('<main id="principal">', '<main id="principal"><img src="img/no-existe.jpg" alt="">'),
    () => salidaDominio(dir, { prueba }));
  assert.ok(!r.ok, 'con una referencia rota debería fallar');
  assert.match(r.salida, /no-existe\.jpg/, 'dice cuál');
  // T05: si la construcción deja dominio.nuevo/ al fallar, no cuenta: aquí se mira la salida de antes
  const despues = foto(prueba);
  for (const k of Object.keys(despues)) if (k.startsWith('dominio.nuevo/')) delete despues[k];
  assert.deepEqual(despues, antes, 'la salida anterior sigue igual');
  // y la construcción normal de la copia vuelve a su estado
  assert.ok(construir(dir).ok);
});

test('005 §3.2 · un import() no literal falla (PD-6) y dice el fichero y la línea', () => {
  const dir = copiaCompartida();
  const main = path.join(dir, 'js', 'main.js');
  let linea;   // T05: la línea donde queda de verdad (main.js acaba en salto de línea)
  const r = conCambio(main, (t) => {
    const nuevo = t.replace(/\n?$/, '\nconst cual = \'./pico3d.js\'; import(cual);\n');
    linea = nuevo.split('\n').findIndex((l) => l.includes('import(cual)')) + 1;
    return nuevo;
  }, () => salidaDominio(dir, { prueba: path.join(dir, 'salida-import') }));
  assert.ok(!r.ok, 'un import() con una variable debería hacer fallar la salida');
  assert.match(r.salida, /js[\\/]main\.js/, 'dice el fichero');
  assert.match(r.salida, new RegExp(`\\b${linea}\\b`), `dice la línea (${linea})`);
  assert.match(r.salida, /import\(/, 'dice qué');
});

// T06 · los cambios de HTML, sitemap.xml y robots.txt

test('005 CA-4 · en la salida del dominio solo las confirmacion.html de los idiomas del dominio y 404.html llevan noindex; con --ensayo lo llevan todas', () => {
  const s = conSalida();
  const html = htmlDe(s.carpeta);
  assert.deepEqual(html.filter((f) => esExcepcionNoindex(f)).sort(), ['404.html', 'confirmacion.html', 'en/confirmacion.html', 'fr/confirmacion.html']);
  for (const f of html) {
    const conNoindex = llevaNoindex(fs.readFileSync(path.join(s.carpeta, ...f.split('/')), 'utf8'));
    assert.equal(conNoindex, esExcepcionNoindex(f), `${f}: ${conNoindex ? 'con' : 'sin'} noindex`);
  }
  const e = conEnsayo();
  for (const f of htmlDe(e.carpeta)) assert.ok(llevaNoindex(fs.readFileSync(path.join(e.carpeta, ...f.split('/')), 'utf8')), `ensayo: ${f} sin noindex`);
});

test('005 CA-5 · cada página indexable de la salida del dominio tiene una sola canonical, igual a https://www.casadecasal.com + su ruta con barra final, un og:url igual y og:image absoluta', () => {
  const s = conSalida();
  const indexables = htmlDe(s.carpeta).filter(esIndexable);
  assert.ok(indexables.length > 50, 'las páginas de los tres idiomas');
  for (const f of indexables) {
    const html = fs.readFileSync(path.join(s.carpeta, ...f.split('/')), 'utf8');
    const url = ORIGEN + rutaDe(f);
    assert.ok(url.endsWith('/'), `${f}: ${url} con barra final`);
    assert.deepEqual(canonicals(html), [url], `${f}: una sola canonical`);
    assert.deepEqual(metaProp(html, 'og:url'), [url], `${f}: og:url igual a la canonical`);
    assert.deepEqual(metaProp(html, 'og:image'), [`${ORIGEN}/img/og.jpg`], `${f}: og:image absoluta`);
  }
  assert.deepEqual(canonicals(fs.readFileSync(path.join(s.carpeta, 'index.html'), 'utf8')), ['https://www.casadecasal.com/']);
  assert.deepEqual(canonicals(fs.readFileSync(path.join(s.carpeta, 'en', 'index.html'), 'utf8')), ['https://www.casadecasal.com/en/']);
});

test('005 CA-6 · (absolutos y recíprocos) los hreflang de la salida del dominio son absolutos, recíprocos (si A apunta a B, B apunta a A), con x-default a la castellana, solo de los idiomas del dominio, y cada uno es una página que existe en la salida', () => {
  const s = conSalida();
  const lista = new Set(ficherosDe(s.carpeta));
  const de = (url) => salidaDe(new URL(url).pathname);
  let vistas = 0;
  for (const f of htmlDe(s.carpeta)) {
    const alts = hreflangs(fs.readFileSync(path.join(s.carpeta, ...f.split('/')), 'utf8'));
    if (!alts.length) continue;
    vistas++;
    const yo = ORIGEN + rutaDe(f);
    for (const h of alts) {
      assert.ok(h.href.startsWith(ORIGEN + '/'), `${f}: hreflang="${h.hreflang}" ${h.href} no es absoluto`);
      assert.ok(lista.has(de(h.href)), `${f}: ${h.href} no está en la salida`);
    }
    assert.deepEqual(alts.map((h) => h.hreflang).filter((l) => l !== 'x-default').map((l) => l.slice(0, 2)).filter((l) => !DOMINIO_SPEC.idiomas.includes(l)), [], `${f}: un idioma que no es del dominio`);
    const xdef = alts.filter((h) => h.hreflang === 'x-default');
    assert.equal(xdef.length, 1, `${f}: un x-default`);
    const es = alts.find((h) => h.hreflang === 'es');
    assert.ok(es && xdef[0].href === es.href, `${f}: x-default a la castellana`);
    assert.ok(alts.some((h) => h.href === yo), `${f}: se nombra a sí misma`);
    for (const h of alts.filter((x) => x.href !== yo && x.hreflang !== 'x-default')) {
      const otra = hreflangs(fs.readFileSync(path.join(s.carpeta, ...de(h.href).split('/')), 'utf8'));
      assert.ok(otra.some((x) => x.href === yo), `${h.href} no apunta a ${yo} (no es recíproco)`);
    }
  }
  assert.ok(vistas > 50, 'mira de verdad los hreflang');
});

test('005 CA-7 · el LodgingBusiness de la portada lleva url (https://www.casadecasal.com/) e image absolutas; cada TouristAttraction lleva url igual a su canonical e image absoluta a un .jpg que existe en la salida', () => {
  const s = conSalida();
  const portada = fs.readFileSync(path.join(s.carpeta, 'index.html'), 'utf8');
  const [lb] = ldsDeTipo(portada, 'LodgingBusiness');
  assert.ok(lb, 'la portada lleva su LodgingBusiness');
  assert.equal(lb.url, `${ORIGEN}/`);
  assert.equal(lb.image, `${ORIGEN}/img/og.jpg`, 'la de og:image');
  let atracciones = 0;
  for (const f of htmlDe(s.carpeta)) {
    const html = fs.readFileSync(path.join(s.carpeta, ...f.split('/')), 'utf8');
    for (const ta of ldsDeTipo(html, 'TouristAttraction')) {
      atracciones++;
      assert.equal(ta.url, canonicals(html)[0], `${f}: url igual a su canonical`);
      const img = [].concat(ta.image)[0];
      assert.match(img || '', new RegExp(`^${escRe(ORIGEN)}/.+\\.jpg$`), `${f}: image absoluta a un .jpg`);
      assert.ok(fs.existsSync(path.join(s.carpeta, ...new URL(img).pathname.slice(1).split('/'))), `${f}: ${img} no está en la salida`);
    }
  }
  assert.ok(atracciones > 0, 'mira de verdad las TouristAttraction');
});

/* sitemap.xml bien formado, sin analizador: la declaración, las etiquetas
   equilibradas y ningún «&» suelto. */
function xmlBienFormado(xml) {
  assert.match(xml, /^<\?xml version="1\.0" encoding="UTF-8"\?>\s*<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/, 'declaración y urlset');
  const pila = [];
  for (const m of xml.replace(/^<\?xml[^>]*\?>/, '').matchAll(/<(\/?)([A-Za-z][\w:.-]*)([^>]*?)(\/?)>/g)) {
    if (m[4]) continue;
    if (!m[1]) pila.push(m[2]);
    else assert.equal(pila.pop(), m[2], `</${m[2]}> sin abrir`);
  }
  assert.deepEqual(pila, [], 'etiquetas sin cerrar');
  assert.doesNotMatch(xml, /&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-f]+);)/i, 'un & sin escapar');
}

test('005 CA-8 · sitemap.xml es XML válido y sus loc son exactamente las páginas indexables de los idiomas del dominio, absolutas, por idiomas y en el orden de mapa-url.json (PD-7), sin confirmacion.html, sin la 404 y sin lastmod; robots.txt es el literal de §3.2; con --ensayo, robots.txt sin Disallow ni Sitemap y sin sitemap.xml', () => {
  const s = conSalida();
  const dir = copiaCompartida();
  const xml = fs.readFileSync(path.join(s.carpeta, 'sitemap.xml'), 'utf8');
  xmlBienFormado(xml);
  assert.doesNotMatch(xml, /<lastmod>/, 'sin lastmod');
  const locs = [...xml.matchAll(/<url>\s*<loc>([^<]*)<\/loc>\s*<\/url>/g)].map((m) => desentidades(m[1]));
  const entradas = entradasConstruidas(dir).filter((e) => e.ruta.endsWith('/'));
  const esperados = DOMINIO_SPEC.idiomas.flatMap((i) => entradas.map((e) => ORIGEN + rutaEnIdioma(e, i)));
  assert.deepEqual(locs, esperados, 'las indexables, por idiomas (ES, EN, FR) y en el orden del mapa');
  assert.deepEqual(locs.map((l) => salidaDe(new URL(l).pathname)).sort(), htmlDe(s.carpeta).filter(esIndexable).sort(), 'las mismas que las indexables de la salida');
  assert.equal(fs.readFileSync(path.join(s.carpeta, 'robots.txt'), 'utf8').replace(/\r\n/g, '\n'), ROBOTS, 'robots.txt de §3.2');
  const e = conEnsayo();
  const robots = fs.readFileSync(path.join(e.carpeta, 'robots.txt'), 'utf8').replace(/\r\n/g, '\n');
  assert.equal(robots, ROBOTS_ENSAYO, 'robots.txt del ensayo');
  assert.doesNotMatch(robots, /Disallow|Sitemap/);
  assert.ok(!fs.existsSync(path.join(e.carpeta, 'sitemap.xml')), 'el ensayo no lleva sitemap.xml');
});

test('005 §3.2 · los cambios de HTML fallan con la página en vez de adivinar (PD-5): sin el noindex, con dos og:image, una indexable sin og:image, una canonical o un og:url que ya vienen, un hreflang con otra forma, un TouristAttraction sin foto JPG; y una excepción conserva su noindex', async () => {
  const { cambiarPagina } = await import(lib('salida-dominio.mjs'));
  const NOINDEX = '<meta name="robots" content="noindex,nofollow">';
  const OG = '<meta property="og:image" content="../img/og.jpg">';
  const pagina = ({ cabeza = `${NOINDEX}\n${OG}\n<link rel="alternate" hreflang="es" href="../entorno/">`, cuerpo = '<img src="../img/fotos/x-800.jpg" alt="">' } = {}) => `<!DOCTYPE html><html><head>\n${cabeza}\n</head><body>${cuerpo}</body></html>`;
  const ctx = { origen: ORIGEN, ensayo: false };
  const bien = cambiarPagina(pagina(), 'entorno/index.html', ctx);
  assert.deepEqual(canonicals(bien), [`${ORIGEN}/entorno/`]);
  assert.ok(!llevaNoindex(bien), 'la indexable pierde el noindex');
  assert.deepEqual(hreflangs(bien).map((h) => h.href), [`${ORIGEN}/entorno/`]);
  const ensayo = cambiarPagina(pagina(), 'entorno/index.html', { origen: ORIGEN_ENSAYO, ensayo: true });
  assert.ok(llevaNoindex(ensayo) && canonicals(ensayo)[0] === `${ORIGEN_ENSAYO}/entorno/`, 'el ensayo conserva el noindex, con su origen');
  const conf = cambiarPagina(pagina({ cabeza: `${NOINDEX}\n${OG}` }), 'en/confirmacion.html', ctx);
  assert.ok(llevaNoindex(conf) && !canonicals(conf).length && !metaProp(conf, 'og:url').length, 'la excepción, con noindex y sin canonical ni og:url');
  assert.deepEqual(metaProp(conf, 'og:image'), [`${ORIGEN}/img/og.jpg`]);
  const falla = (html, rel, re) => assert.throws(() => cambiarPagina(html, rel, ctx), re);
  falla(pagina({ cabeza: OG }), 'entorno/index.html', /noindex/);
  falla(pagina({ cabeza: `${NOINDEX}\n${OG}\n${OG}` }), 'entorno/index.html', /og:image/);
  falla(pagina({ cabeza: NOINDEX }), 'entorno/index.html', /og:image/);
  falla(pagina({ cabeza: `${NOINDEX}\n${OG}\n<link rel="canonical" href="/x/">` }), 'entorno/index.html', /canonical/);
  falla(pagina({ cabeza: `${NOINDEX}\n${OG}\n<meta property="og:url" content="/x/">` }), 'entorno/index.html', /og:url/);
  falla(pagina({ cabeza: `${NOINDEX}\n${OG}\n<link hreflang="en" rel="alternate" href="../en/">` }), 'entorno/index.html', /hreflang/);
  const ld = `${NOINDEX}\n${OG}\n<script type="application/ld+json">{"@type":"TouristAttraction","name":"X"}</script>`;
  falla(pagina({ cabeza: ld, cuerpo: '<img src="../img/fotos/x-800.webp" alt="">' }), 'pico-sacro-v2/index.html', /JPG/);
  const conLd = cambiarPagina(pagina({ cabeza: ld }), 'pico-sacro-v2/index.html', ctx);
  assert.deepEqual(ldsDeTipo(conLd, 'TouristAttraction')[0], { '@type': 'TouristAttraction', name: 'X', url: `${ORIGEN}/pico-sacro-v2/`, image: `${ORIGEN}/img/fotos/x-800.jpg` });
  const lb = (extra = '') => `${NOINDEX}
${OG}
<script type="application/ld+json">
{"@type":"LodgingBusiness","name":"Casa de Casal"${extra}}
</script>`;
  assert.deepEqual(ldsDeTipo(cambiarPagina(pagina({ cabeza: lb() }), 'index.html', ctx), 'LodgingBusiness')[0], { '@type': 'LodgingBusiness', name: 'Casa de Casal', url: `${ORIGEN}/`, image: `${ORIGEN}/img/og.jpg` });
  falla(pagina({ cabeza: lb(',"url":"https://otra.example/"') }), 'index.html', /url/);
  falla(pagina({ cabeza: `${NOINDEX}
${OG}
<script type='application/ld+json'>{}</script>` }), 'index.html', /JSON-LD/);
});

// T07 · el .htaccess del dominio

/* Lo que pide CA-9 a un .htaccess del dominio con `origen`, las reglas de
   `redirecciones` y los bloques que no están en `omitir`. */
function comprobarHtaccess(texto, { origen, https, redirecciones, omitir = [], ensayo = false }) {
  const host = new URL(origen).host;
  assert.match(texto.split('\n').slice(0, 5).join('\n'), /generado[\s\S]*no se edita/i, 'el aviso de «generado, no se edita» arriba');
  const bloques = bloquesHtaccess(texto);
  assert.deepEqual(bloques.map((b) => b.nombre), BLOQUES.filter((b) => !omitir.includes(b)), 'los bloques, en su orden');
  const b = Object.fromEntries(bloques.map((x) => [x.nombre, x.texto]));
  const lineas = (t) => t.split(/\r?\n/).map((l) => l.trim().replace(/\s+/g, ' '));
  const tiene = (t, l, donde) => assert.ok(lineas(t).includes(l), `${donde}: falta «${l}»`);
  if (b.basico) for (const l of ['Options -Indexes', 'DirectoryIndex index.html', 'DirectorySlash Off', 'ErrorDocument 404 /404.html']) tiene(b.basico, l, 'basico');
  if (b.tipos) for (const l of ['AddType image/avif .avif', 'AddType image/webp .webp', 'AddType font/woff2 .woff2', 'AddType text/javascript .js']) tiene(b.tipos, l, 'tipos');
  // reescritura: sus reglas, en este orden
  const re = b.reescritura;
  tiene(re, 'RewriteEngine On', 'reescritura');
  const reglas = reglasRewrite(re);
  const pos = (linea) => { const r = reglas.find((x) => x.linea.replace(/\s+/g, ' ') === linea); assert.ok(r, `reescritura: falta «${linea}»`); return r.i; };
  const acme = pos('RewriteRule ^\\.well-known/acme-challenge/ - [L]');
  const php = pos('RewriteRule \\.php$ - [R=404,L]');
  const viejos = pos(`RewriteRule ^(sitemap_index|page-sitemap|post-sitemap|wp-sitemap)\\.xml$ ${origen}/sitemap.xml [R=301,L]`);
  assert.ok(acme < php && php < viejos, 'acme-challenge, .php y los sitemaps viejos, en ese orden');
  const delMapa = [];
  for (const r of redirecciones) {
    const regla = reglaDeRuta(reglas, r.ruta);
    assert.ok(regla, `reescritura: falta la regla de ${r.ruta}`);
    assert.equal(regla.destino, origen + r.destino, `${r.ruta}: destino absoluto`);
    assert.ok(regla.banderas.includes(`R=${r.codigo}`) && regla.banderas.includes('L'), `${r.ruta}: [R=${r.codigo},L]`);
    assert.ok(!reglaDeRuta([regla], r.ruta + 'x/'), `${r.ruta}: la regla es exacta (no hereda el resto de la ruta)`);
    delMapa.push(regla.i);
  }
  assert.ok(Math.min(...delMapa) > viejos, 'las del mapa, después de las fijas');
  // la versión única: la https_condicion de dominio.json o el host, con 301 a origen + REQUEST_URI
  const unica = reglas.find((r) => r.destino === `https://${host}%{REQUEST_URI}`);
  assert.ok(unica && unica.banderas.includes('R=301'), 'la regla de la versión única');
  assert.ok(lineas(re).includes(`RewriteCond ${https} [OR]`), `la condición de HTTPS («${https}») de dominio.json`);
  // T07: el host, escapado como expresión de Apache (www\.casadecasal\.com)
  assert.ok(lineas(re).some((l) => l.startsWith('RewriteCond %{HTTP_HOST} ') && l.includes(escRe(host))), `RewriteCond %{HTTP_HOST} con el host ${host}`);
  assert.ok(unica.i > Math.max(...delMapa), 'la versión única, después de las del mapa (un salto desde cualquier variante)');
  // la barra final de las carpetas, con REQUEST_FILENAME -d y 301 a https://<host>/…/
  assert.ok(lineas(re).includes('RewriteCond %{REQUEST_FILENAME} -d'), 'la barra final mira si es una carpeta');
  const barra = reglas.find((r) => r.i > unica.i && r.destino.startsWith(`https://${host}/`) && r.destino.endsWith('/') && r.banderas.includes('R=301'));
  assert.ok(barra, 'la regla de la barra final, la última');
  // seguridad: las cuatro de §3.7 con Header always set, sin includeSubDomains, preload ni Permissions-Policy
  if (b.seguridad) {
    for (const l of ['Header always set Strict-Transport-Security "max-age=15552000"', 'Header always set X-Content-Type-Options "nosniff"',
      'Header always set Referrer-Policy "strict-origin-when-cross-origin"', 'Header always set X-Frame-Options "SAMEORIGIN"']) tiene(b.seguridad, l, 'seguridad');
  }
  assert.doesNotMatch(texto, /includeSubDomains|preload|Permissions-Policy/i);
  if (ensayo) assert.ok(lineas(texto).includes('Header always set X-Robots-Tag "noindex, nofollow"'), 'el ensayo lleva X-Robots-Tag');
  else assert.doesNotMatch(texto, /X-Robots-Tag/);
  // caché: las cuatro reglas de §3.3
  if (b.cache) {
    const c = b.cache;
    assert.match(c, /Header (?:always )?set Cache-Control "no-cache"/, 'cache: no-cache por defecto');
    const si = (cond) => { const m = new RegExp(`<If "${escRe(cond)}">([\\s\\S]*?)</If>`).exec(c); assert.ok(m, `cache: falta <If "${cond}">`); return m[1]; };
    assert.match(si('%{REQUEST_URI} =~ m#^/(css|js)/# && %{QUERY_STRING} =~ /(^|&)v=/'), /Cache-Control "public, max-age=31536000, immutable"/);
    assert.match(si('%{REQUEST_URI} =~ m#^/(vendor|fuentes)/#'), /Cache-Control "public, max-age=31536000, immutable"/);
    assert.match(si('%{REQUEST_URI} =~ m#^/(img|marca)/#'), /Cache-Control "public, max-age=604800"/);
  }
  if (b.compresion) {
    const tipos = lineas(b.compresion).filter((l) => l.startsWith('AddOutputFilterByType DEFLATE ')).flatMap((l) => l.split(' ').slice(2));
    for (const t of ['text/html', 'text/css', 'text/javascript', 'application/javascript', 'application/json', 'application/xml', 'image/svg+xml', 'text/plain']) assert.ok(tipos.includes(t), `compresion: falta ${t}`);
  }
}

test('005 CA-9 · el .htaccess de la salida tiene el aviso y los seis bloques de §3.3 en su orden con su «# bloque:», cada regla de reescritura (acme-challenge, .php, sitemaps viejos, una por cada 301 del mapa y por cada 302 con el inglés fuera, la versión única con la https_condicion y la barra final), las cabeceras de seguridad sin includeSubDomains ni Permissions-Policy y las cuatro de caché; con omitir ["compresion"] ese bloque no sale; el del ensayo, con su host y X-Robots-Tag; el .htaccess y el _redirects de la raíz siguen con RedirectMatch y sin RewriteRule ni Header', () => {
  const mapa = leerMapa(RAIZ);
  const s = conSalida();
  comprobarHtaccess(fs.readFileSync(path.join(s.carpeta, '.htaccess'), 'utf8'), { origen: ORIGEN, https: DOMINIO_SPEC.https_condicion, redirecciones: redireccionesDominio(mapa, DOMINIO_SPEC.idiomas) });
  const e = conEnsayo();
  comprobarHtaccess(fs.readFileSync(path.join(e.carpeta, '.htaccess'), 'utf8'), { origen: ORIGEN_ENSAYO, https: DOMINIO_SPEC.https_condicion, redirecciones: redireccionesDominio(mapa, IDIOMAS), ensayo: true });
  // con omitir ["compresion"], la otra https_condicion y solo el castellano: sin ese bloque, y las inglesas de 2020 con 302
  const dir = copiaCompartida();
  const o = salidaDominio(dir, { dominio: { idiomas: ['es'], https_condicion: '%{HTTPS} !=on', htaccess: { omitir: ['compresion'] } }, prueba: path.join(dir, 'salida-omitir') });
  assert.ok(o.ok, o.salida);
  const redir = redireccionesDominio(mapa, ['es']);
  assert.ok(redir.some((r) => r.codigo === '302'), 'con el inglés fuera, las inglesas de 2020 van con 302');
  comprobarHtaccess(fs.readFileSync(path.join(o.carpeta, '.htaccess'), 'utf8'), { origen: ORIGEN, https: '%{HTTPS} !=on', redirecciones: redir, omitir: ['compresion'] });
  // los de la raíz (001 §3.2) no cambian: los usan las pruebas de la 001 y la 004, y no se suben
  const raiz = leer('.htaccess');
  assert.match(raiz, /^RedirectMatch /m);
  assert.doesNotMatch(raiz, /RewriteRule|^\s*Header\b/m);
  assert.doesNotMatch(leer('_redirects'), /RewriteRule|Header/);
});

/* ======================================================================
   Bloque 3 · Analítica y legales
   ====================================================================== */

// T08 · data-si y el fragmento de la analítica

/* Una frase en un bloque data-si de una copia (en /contactar/), con su
   traducción para que el diccionario estricto de la 004 no falle. */
const FRASE_SI = 'Frase de prueba que solo sale con la analítica.';
function conBloqueSi(dir, condicion = 'analitica', frase = FRASE_SI) {
  meter('paginas/contactar.src.html', '<main id="principal">', `\n<p data-si="${condicion}">${frase}</p>`, dir);
  cambiarJSON('traducciones/en.json', (d) => { d[frase] = 'Test sentence that only shows with analytics.'; }, dir);
  cambiarJSON('traducciones/fr.json', (d) => { d[frase] = 'Phrase de test qui ne sort qu’avec l’analyse.'; }, dir);
  return dir;
}

test('005 CA-13 · (data-si y fragmento) con token null, ni cloudflareinsights en ningún fichero ni ningún bloque data-si construido, y el diccionario de la 004 tiene las frases de esos bloques sin darlas por sobrantes; con un token de prueba, el bloque se ve sin el atributo y el fragmento está justo antes de </body> en todas las páginas de la salida del dominio, la 404 incluida, salvo /reserva-aqui/, confirmacion.html y sus versiones de cada idioma; nunca en la construcción normal ni en el ensayo', () => {
  // el repo, con token null
  assert.equal(leerJSON('datos/dominio.json').analitica.token, null);
  const web = ficherosDeLaWeb();
  assert.deepEqual(web.filter((f) => /cloudflareinsights/.test(leer(f))), [], 'cloudflareinsights en la construcción normal');
  assert.deepEqual(web.filter((f) => f.endsWith('.html') && /\sdata-si\s*=/.test(leer(f))), [], 'un data-si construido');
  // en una copia con un bloque data-si y token null: sale del diccionario, no de la página
  const dir = conBloqueSi(sinP28(copiaTemporal(RAIZ, { completa: true })));
  const r = construir(dir);
  assert.ok(r.ok, r.salida);
  assert.ok(!r.salida.includes(FRASE_SI), 'la construcción no la da por sobrante');
  assert.ok(clavesDe(dir).includes(FRASE_SI), 'la frase está entre las claves del diccionario (delta a la 004 §3.3, punto 11)');
  for (const i of IDIOMAS) assert.doesNotMatch(leer(paginaDe('/contactar/', i, dir), dir), /Frase de prueba|Test sentence|Phrase de test|data-si/, `${i}: sin token, el bloque no sale`);
  // con token: el bloque sale sin el atributo, y el fragmento solo en la salida del dominio
  const s = salidaDominio(dir, { dominio: { analitica: { token: TOKEN } } });
  assert.ok(s.ok, s.salida);
  const contactar = leer(paginaDe('/contactar/', 'es', dir), dir);
  assert.ok(contactar.includes(FRASE_SI) && !/\sdata-si\s*=/.test(contactar), 'con token, el bloque se ve en la construcción normal, sin data-si');
  assert.deepEqual(ficherosDeLaWeb(dir).filter((f) => /cloudflareinsights/.test(leer(f, dir))), [], 'nunca en la construcción normal');
  const reserva = paginasDeReserva(dir);
  const frag = new RegExp(`${escRe(fragmento(TOKEN))}\\s*</body>`);
  for (const f of htmlDe(s.carpeta)) {
    const html = fs.readFileSync(path.join(s.carpeta, ...f.split('/')), 'utf8');
    const n = html.split('cloudflareinsights').length - 1;
    if (reserva.has(f)) assert.equal(n, 0, `${f}: una página de reserva no lleva analítica`);
    else {
      assert.equal(n, 1, `${f}: el fragmento, una vez`);
      assert.match(html, frag, `${f}: el fragmento de §3.5, justo antes de </body>`);
    }
  }
  assert.ok(fs.readFileSync(path.join(s.carpeta, '404.html'), 'utf8').includes(fragmento(TOKEN)), 'la 404 lo lleva');
  const e = salidaDominio(dir, { dominio: { analitica: { token: TOKEN } }, args: ['--ensayo'], prueba: path.join(dir, 'salida-ensayo') });
  assert.ok(e.ok, e.salida);
  assert.deepEqual(ficherosDe(e.carpeta).filter((f) => /\.(html|js|css)$/.test(f) && /cloudflareinsights/.test(fs.readFileSync(path.join(e.carpeta, ...f.split('/')), 'utf8'))), [], 'nunca en el ensayo');
});

test('005 PD-8 · un data-si desconocido hace fallar la construcción, y dice cuál', () => {
  const dir = conBloqueSi(copiaTemporal(), 'otra', 'Frase de prueba con una condición que no existe.');
  const r = construir(dir);
  assert.ok(!r.ok, 'con data-si="otra" la construcción debería fallar');
  assert.match(r.salida, /data-si[\s\S]*otra|otra[\s\S]*data-si/);
});

// T09 · los legales

/* Las tres líneas de §3.6 con data-si="analitica", por un trozo de su castellano. */
const LINEAS_ANALITICA = [
  ['/cookies/', 'cuenta las visitas sin cookies y sin guardar nada en tu navegador'],
  ['/privacidad/', 'Con Cloudflare, que cuenta las visitas de la web sin cookies'],
  ['/privacidad/', 'Para contar las visitas, sin cookies, nuestro interés legítimo en saber cuánta gente visita la web y qué páginas lee.'],
];
/* El texto de una clave o de su traducción, como sale en la página (sin etiquetas ni marcas). */
const textoDe = (s) => espacios(desentidades(s.replace(/<[^>]+>/g, ' ')));

test('005 CA-13 · (líneas en tres idiomas) con un token de prueba en una copia, las líneas de §3.6 salen en cookies y privacidad en castellano, inglés y francés (con su traducción del diccionario); sin token, ninguna sale y ningún legal construido lleva data-si', () => {
  const en = leerJSON('traducciones/en.json');
  const fr = leerJSON('traducciones/fr.json');
  const dic = { en, fr };
  // cada línea, con su clave y su traducción (T09: en el mismo commit, 004 §3.3, punto 13)
  const lineas = LINEAS_ANALITICA.map(([pagina, trozo]) => {
    const clave = Object.keys(en).find((k) => textoDe(k).includes(trozo));
    assert.ok(clave, `traducciones/en.json: ninguna clave tiene «${trozo}»`);
    for (const i of ['en', 'fr']) assert.ok(dic[i][clave], `traducciones/${i}.json: falta «${clave}»`);
    return { pagina, trozo, textos: { es: trozo, en: textoDe(en[clave]), fr: textoDe(fr[clave]) } };
  });
  const legales = ['/aviso-legal/', '/privacidad/', '/cookies/', '/accesibilidad/'];
  // sin token (el repo): ninguna sale, ningún data-si
  for (const { pagina, textos } of lineas) {
    for (const i of IDIOMAS) assert.ok(!plano(leer(paginaDe(pagina, i))).includes(textos[i]), `${i} ${pagina}: sin token no sale «${textos[i]}»`);
  }
  for (const p of legales) for (const i of IDIOMAS) assert.doesNotMatch(leer(paginaDe(p, i)), /\sdata-si\s*=/, `${i} ${p}: un data-si construido`);
  // con token, en la construcción normal de una copia (§3.5: con token, también en el escaparate)
  const dir = copiaTemporal();
  escribirJSON('datos/dominio.json', { ...structuredClone(DOMINIO_SPEC), analitica: { token: TOKEN } }, dir);
  const r = construir(dir);
  assert.ok(r.ok, r.salida);
  for (const { pagina, textos } of lineas) {
    for (const i of IDIOMAS) assert.ok(plano(leer(paginaDe(pagina, i, dir), dir)).includes(textos[i]), `${i} ${pagina}: con token sale «${textos[i]}»`);
  }
  assert.match(plano(leer(paginaDe('/cookies/', 'es', dir), dir)), /Cloudflare Web Analytics : cuenta las visitas sin cookies/, 'la línea de Cloudflare, con su nombre en negrita delante');
});

/* La description de /cookies/ de §3.6, literal, con «propia» (C-56.1,
   decidido el 2026-12-07: (a), 149 caracteres). */
const DESCRIPCION_COOKIES = 'Qué guarda esta web en tu navegador (ninguna cookie propia de análisis ni de publicidad) y qué servicios de terceros usa, como Google Maps o Mr Plan.';
const LARGO_DESCRIPCION_COOKIES = 149;
/* El primer párrafo de una página después de su <h1> (o de un <h2> con ese texto). */
function primerParrafoTras(html, ancla) {
  const i = html.search(ancla);
  assert.ok(i >= 0, `no está ${ancla}`);
  const m = /<p\b[^>]*>([\s\S]*?)<\/p>/.exec(html.slice(i));
  return m ? textoDe(m[1]) : '';
}

test('005 CA-14 · cookies ya no tiene las líneas «Google Fonts» ni «Librerías» (en la de Mr Plan, «Google Fonts» sigue), no nombra cdnjs ni jsDelivr, tiene el párrafo «Las letras y los programas de la web…» y su description es la de §3.6; en privacidad, «Con quién se comparten» empieza por «Con IONOS, que aloja esta web, y con Dinahosting, que aloja el correo…» (D-030); accesibilidad no nombra el «Real Decreto 1112/2018» (tampoco en su description) y empieza por «Casa de Casal quiere que todo el mundo pueda usar esta web»', () => {
  const cookies = leer(paginaDe('/cookies/', 'es'));
  assert.doesNotMatch(cookies, /<li>\s*<b>Google Fonts<\/b>/, 'fuera la línea de Google Fonts');
  assert.doesNotMatch(cookies, /<b>Librerías<\/b>/, 'fuera la línea de Librerías');
  assert.match(cookies, /<b>Mr Plan<\/b>[^<]*las letras de Google Fonts/, 'la de Mr Plan sigue con Google Fonts');
  assert.doesNotMatch(plano(cookies), /cdnjs|jsdelivr/i);
  assert.ok(plano(cookies).includes('Las letras y los programas de la web (GSAP, Lenis y Three.js), el relieve y la foto aérea del IGN están en esta misma web: no se piden a otros servidores.'), 'el párrafo nuevo');
  assert.equal(descripcionDe(cookies), DESCRIPCION_COOKIES, 'la description de §3.6 (C-56.1)');
  const privacidad = leer(paginaDe('/privacidad/', 'es'));
  assert.match(primerParrafoTras(privacidad, /<h2>Con quién se comparten<\/h2>/), /^Con IONOS, que aloja esta web, y con Dinahosting, que aloja el correo de Casa de Casal\. Los dos tratan esos datos por nuestra cuenta, como encargados del tratamiento\./);
  const accesibilidad = leer(paginaDe('/accesibilidad/', 'es'));
  // C-56.3 (decidido, (a)): la description tampoco lo nombra
  assert.doesNotMatch(accesibilidad, /Real Decreto 1112\/2018/, 'ni en el texto ni en la description');
  assert.match(primerParrafoTras(accesibilidad, /<\/h1>/), /^Casa de Casal quiere que todo el mundo pueda usar esta web\. No está obligada por ley/);
  // hasta la revisión a mano (P-49), la declaración dice que no está hecha, sin «PENDIENTE» a la vista (D-037)
  assert.doesNotMatch(accesibilidad, /data-pendiente|PENDIENTE/);
  assert.ok(plano(accesibilidad).includes('La revisión completa a mano, con teclado y lector de pantalla, aún no está hecha'));
});

test('005 §3.6 · la description de cookies, 149 caracteres: la de §3.6 en scripts/legales.mjs y en /cookies/ construida (C-56.1)', () => {
  assert.equal([...DESCRIPCION_COOKIES].length, LARGO_DESCRIPCION_COOKIES);
  assert.ok(leer('scripts/legales.mjs').includes(`descripcion: '${DESCRIPCION_COOKIES}'`), 'scripts/legales.mjs');
  assert.equal(descripcionDe(leer(paginaDe('/cookies/', 'es'))), DESCRIPCION_COOKIES, '/cookies/ construida');
});

/* ======================================================================
   Bloque 4 · Herramientas
   ====================================================================== */

// T10 · verificar.mjs --dominio ampliado y --publicar

/* Quita de las fuentes de una copia el material pendiente (data-pendiente,
   fotos p28 y los «PENDIENTE» de los legales), para que --dominio pase. T10:
   si queda material pendiente por otro lado, se quita aquí. */
function sinMaterialPendiente(dir) {
  const html = (d) => fs.readdirSync(path.join(dir, d)).filter((f) => f.endsWith('.html')).map((f) => `${d}/${f}`);
  const fuentes = ['index.src.html', 'confirmacion.src.html', '404.src.html', ...html('paginas'), ...html('parciales'), 'scripts/legales.mjs'].filter((f) => existe(f, dir));
  for (const f of fuentes) {
    escribir(f, leer(f, dir)
      .replace(/<p class="aviso"[^>]*>PENDIENTE:[\s\S]*?<\/p>\n?/g, '')
      .replace(/\sdata-pendiente(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?(?=[\s/>])/g, ''), dir);
  }
  return sinP28(dir);
}

test('005 CA-15 · verificar.mjs --dominio --carpeta <salida> falla y dice qué pasa con: un data-pendiente, una foto p28, un idioma del dominio sin visto bueno, «PENDIENTE» en un legal, una salida que no existe, de otro commit o del modo ensayo, un noindex de más o de menos, uno de los hosts de CA-10, una 301 del mapa sin su regla; sin nada de eso, pasa; con --ensayo, los tres primeros son avisos; --publicar falla con un .vscode/sftp.json o un .env en git', () => {
  const dir = sinMaterialPendiente(copiaTemporal(RAIZ, { completa: true }));
  // las fotos, fuera de git: la salida las toma de la carpeta (PD-3), y así el commit es pequeño
  escribir('.gitignore', leer('.gitignore', dir) + '\n/img/fotos/*\n!/img/fotos/fotos.json\n', dir);
  assert.ok(construir(dir).ok);
  git(dir, 'init', '-q', '-b', 'master');
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'prueba');
  const commit = git(dir, 'rev-parse', 'HEAD');
  const visto = { fecha: '2026-12-20', quien: 'Patricia', commit };
  cambiarJSON('datos/idiomas.json', (d) => { d.en.visto_bueno = visto; d.fr.visto_bueno = visto; }, dir);
  const s = salidaDominio(dir);
  assert.ok(s.ok, s.salida);
  const e = salidaDominio(dir, { args: ['--ensayo'], prueba: path.join(dir, 'salida-ensayo') });
  assert.ok(e.ok, e.salida);
  const verificar = (carpeta, args = []) => ejecutar(dir, 'verificar.mjs', ['--dominio', '--carpeta', carpeta, ...args]);
  const en = (salida, rel) => path.join(salida.carpeta, ...rel.split('/'));
  const falla = (v, re, caso) => { assert.notEqual(v.estado, 0, `${caso}: --dominio debería fallar:\n${v.salida}`); assert.match(v.salida, re, `${caso}: dice qué pasa`); };
  // sin nada: pasa
  let v = verificar(s.carpeta);
  assert.equal(v.estado, 0, `sin nada pendiente debería pasar:\n${v.salida}`);
  // una foto de la salida y su nombre en fotos.json
  const foto = ficherosDe(s.carpeta).find((f) => f.startsWith('img/fotos/'));
  const nombre = path.posix.basename(foto).replace(/\.(avif|webp|jpg)$/, '').replace(/-\d+$/, '');
  const fotosJson = path.join(dir, 'img', 'fotos', 'fotos.json');
  const conP28 = (t) => JSON.stringify(JSON.parse(t).map((x) => (x.nombre === nombre ? { ...x, p28: true } : x)), null, 1);
  const idiomasJson = path.join(dir, 'datos', 'idiomas.json');
  const sinVistoFr = (t) => { const d = JSON.parse(t); d.fr.visto_bueno = null; return JSON.stringify(d, null, 2); };
  const conPendiente = (t) => t.replace('</main>', '<span data-pendiente="P-99">[un dato que falta]</span></main>');
  const conPENDIENTE = (t) => t.replace('</main>', '<p class="aviso">PENDIENTE: un dato de prueba</p></main>');
  // T10: los mensajes los elige la tarea; aquí, lo que nombran
  conCambio(en(s, 'contactar/index.html'), conPendiente, () => falla(verificar(s.carpeta), /P-99/, 'un data-pendiente'));
  conCambio(fotosJson, conP28, () => falla(verificar(s.carpeta), new RegExp(escRe(nombre)), 'una foto p28'));
  conCambio(idiomasJson, sinVistoFr, () => falla(verificar(s.carpeta), /\bfr\b/, 'el francés sin visto bueno'));
  conCambio(en(s, 'aviso-legal/index.html'), conPENDIENTE, () => falla(verificar(s.carpeta), /PENDIENTE/, '«PENDIENTE» en un legal'));
  falla(verificar(path.join(dir, 'no-existe')), /node construir\.mjs --dominio/, 'una salida que no existe');
  conCambio(s.version, (t) => { assert.ok(t.includes(commit), `${s.version} lleva el commit`); return t.split(commit).join('0'.repeat(40)); },
    () => falla(verificar(s.carpeta), /node construir\.mjs --dominio/, 'una salida de otro commit'));
  falla(verificar(e.carpeta), /ensayo/, 'una salida del modo ensayo sin --ensayo');
  conCambio(en(s, 'tu-habitacion/index.html'), (t) => t.replace('<head>', '<head>\n<meta name="robots" content="noindex,nofollow">'),
    () => falla(verificar(s.carpeta), /noindex[\s\S]*tu-habitacion|tu-habitacion[\s\S]*noindex/, 'un noindex de más'));
  conCambio(en(s, '404.html'), (t) => t.replace(/<meta name="robots"[^>]*>\n?/, ''),
    () => falla(verificar(s.carpeta), /noindex[\s\S]*404|404[\s\S]*noindex/, 'un noindex de menos'));
  conCambio(en(s, 'contactar/index.html'), (t) => t.replace('</head>', '<link rel="preconnect" href="https://fonts.googleapis.com">\n</head>'),
    () => falla(verificar(s.carpeta), /fonts\.googleapis\.com/, 'una referencia a un host de CA-10'));
  conCambio(en(s, '.htaccess'), (t) => {
    const lineas = t.split('\n');
    const fuera = lineas.filter((l) => { const r = reglasRewrite(l)[0]; return r && reglaDeRuta([r], '/inicio/') && !reglaDeRuta([r], '/inicio-v2/'); });
    assert.equal(fuera.length, 1, 'la regla de /inicio/');
    return lineas.filter((l) => !fuera.includes(l)).join('\n');
  }, () => falla(verificar(s.carpeta), /\/inicio\//, 'una 301 del mapa sin su regla'));
  // con --ensayo, el material pendiente y el visto bueno son avisos: pasa y los dice
  v = verificar(e.carpeta, ['--ensayo']);
  assert.equal(v.estado, 0, `el ensayo limpio debería pasar:\n${v.salida}`);
  conCambio(en(e, 'contactar/index.html'), conPendiente, () => conCambio(en(e, 'aviso-legal/index.html'), conPENDIENTE, () => conCambio(fotosJson, conP28, () => conCambio(idiomasJson, sinVistoFr, () => {
    v = verificar(e.carpeta, ['--ensayo']);
    assert.equal(v.estado, 0, `con --ensayo, el material pendiente es aviso:\n${v.salida}`);
    for (const re of [/P-99/, /PENDIENTE/, new RegExp(escRe(nombre)), /\bfr\b/]) assert.match(v.salida, re, 'dice el aviso');
    assert.match(v.salida, /aviso/i);
  }))));
  // el visto bueno sobre la salida (004 §3.10 con la 005; antes en 004 CA-30, PD-13): una clave de fr.json cambiada
  // después del visto bueno pasa y la lista como aviso
  const frJson = path.join(dir, 'traducciones', 'fr.json');
  conCambio(frJson, (t) => { const d = JSON.parse(t); const k = Object.keys(d)[0]; d[k] += ' (cambiada)'; return JSON.stringify(d, null, 2) + '\n'; }, () => {
    v = verificar(s.carpeta);
    assert.equal(v.estado, 0, `con una clave cambiada debería pasar:\n${v.salida}`);
    assert.match(v.salida, /AVISO.*fr: 1 clave nueva o cambiada desde el visto bueno del 2026-12-20/, 'la lista como aviso');
  });
  // un visto bueno de un commit que no está en el repo (es del taller): avisa, sin fallar
  conCambio(idiomasJson, (t) => { const d = JSON.parse(t); d.fr.visto_bueno = { ...d.fr.visto_bueno, commit: '0'.repeat(40) }; return JSON.stringify(d, null, 2); }, () => {
    v = verificar(s.carpeta);
    assert.equal(v.estado, 0, `con un commit del visto bueno que no está en el repo debería pasar:\n${v.salida}`);
    assert.match(v.salida, /AVISO.*fr:.*no se puede comparar aquí.*traducir\.mjs --desde-visto-bueno fr/);
  });
  // el francés fuera del dominio y sin visto bueno: pasa (se publica sin él, 004 §3.10 con la 005)
  const sinFr = salidaDominio(dir, { dominio: { idiomas: ['es', 'en'] }, prueba: path.join(dir, 'salida-es-en') });
  assert.ok(sinFr.ok, sinFr.salida);
  conCambio(idiomasJson, sinVistoFr, () => {
    v = verificar(sinFr.carpeta);
    assert.equal(v.estado, 0, `con el francés fuera del dominio debería pasar:\n${v.salida}`);
  });
  // --publicar: en un repo de prueba (git init en una carpeta temporal), con un fichero de credenciales en git
  const rep = copiaTemporal();
  git(rep, 'init', '-q', '-b', 'master');
  git(rep, 'add', '-A');
  git(rep, 'commit', '-q', '-m', 'prueba');
  git(rep, 'branch', 'base');
  const publicar = () => ejecutar(rep, 'verificar.mjs', ['--publicar', 'base']);
  v = publicar();
  assert.equal(v.estado, 0, `sin credenciales, --publicar debería pasar:\n${v.salida}`);
  for (const f of ['.env', '.vscode/sftp.json']) {
    escribir(f, f === '.env' ? 'CLAVE=inventada-de-prueba\n' : '{ "host": "sftp.ejemplo.invalid" }\n', rep);
    git(rep, 'add', '-f', f);   // el .gitignore los ignora (T04): a propósito
    git(rep, 'commit', '-q', '-m', `chore: ${f} de prueba`);
    v = publicar();
    assert.notEqual(v.estado, 0, `con ${f} en git, --publicar debería fallar`);
    assert.match(v.salida, new RegExp(escRe(f)), `dice cuál (${f})`);
    // cada caso, desde el mismo historial limpio
    git(rep, 'reset', '-q', '--hard', 'base');
    fs.rmSync(path.join(rep, f), { force: true });
  }
});

// C-78.1 · la regla de los commits, y los ganchos de git que la miran en local (C-78.3 b)

test('C-78.1 · verificar.mjs --publicar <base> falla, y dice cuál, con un commit que no es «docs:» y toca DECISIONES.md y con uno «docs:» que toca código; con uno de cada, pasa; y los ganchos .githooks/commit-msg y pre-push paran el commit mezclado y el push que lo lleva, y dejan pasar los buenos', () => {
  const rep = copiaTemporal();
  git(rep, 'init', '-q', '-b', 'master');
  git(rep, 'add', '-A');
  git(rep, 'commit', '-q', '-m', 'prueba');
  git(rep, 'branch', 'base');
  const publicar = () => ejecutar(rep, 'verificar.mjs', ['--publicar', 'base']);
  const commit = (asunto, ficheros) => {
    for (const f of ficheros) fs.appendFileSync(path.join(rep, ...f.split('/')), '\n');
    git(rep, 'add', ...ficheros);
    git(rep, 'commit', '-q', '-m', asunto);
  };
  // uno de cada, separados: pasa
  commit('fix: un cambio de código', ['robots.txt']);
  commit('docs: una decisión', ['DECISIONES.md', 'README.md']);
  let v = publicar();
  assert.equal(v.estado, 0, `un commit de código y uno «docs:» deberían pasar:\n${v.salida}`);
  assert.match(v.salida, /2 commits mirados/);
  // los dos casos de C-78.1: cada uno falla y nombra el commit y el fichero
  const casos = [
    ['Visto bueno de prueba', ['robots.txt', 'DECISIONES.md'], /«Visto bueno de prueba»: no es «docs:» y toca documentos: DECISIONES\.md/],
    ['docs: una nota de prueba', ['DECISIONES.md', 'robots.txt'], /«docs: una nota de prueba»: es «docs:» y toca código: robots\.txt/],
  ];
  for (const [asunto, ficheros, re] of casos) {
    const antes = git(rep, 'rev-parse', 'HEAD');
    commit(asunto, ficheros);
    v = publicar();
    assert.equal(v.estado, 1, `con «${asunto}» (${ficheros.join(' y ')}), --publicar debería salir con 1:\n${v.salida}`);
    assert.match(v.salida, re);
    git(rep, 'reset', '-q', '--hard', antes);
  }
  // C-78.3 (b): los ganchos de .githooks/, con commits de verdad en un repo temporal
  const conGanchos = (...a) => {
    const r = spawnSync('git', ['-c', 'user.name=prueba', '-c', 'user.email=prueba@ejemplo.invalid', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=.githooks', '-c', 'core.autocrlf=false', ...a], { cwd: rep, encoding: 'utf8' });
    return { estado: r.status, salida: String(r.stdout || '') + String(r.stderr || '') };
  };
  const preparar = (ficheros) => { for (const f of ficheros) fs.appendFileSync(path.join(rep, ...f.split('/')), '\n'); git(rep, 'add', ...ficheros); };
  git(rep, 'reset', '-q', '--hard', 'base');
  // commit-msg: el mezclado se rechaza y dice qué sobra; el de código y el «docs:» pasan
  preparar(['robots.txt', 'DECISIONES.md']);
  let g = conGanchos('commit', '-q', '-m', 'Visto bueno de prueba');
  assert.equal(g.estado, 1, `commit-msg debería parar un commit que no es «docs:» y toca DECISIONES.md:\n${g.salida}`);
  assert.match(g.salida, /no es «docs:» y toca documentos: DECISIONES\.md/);
  assert.equal(git(rep, 'rev-parse', 'HEAD'), git(rep, 'rev-parse', 'base'), 'el commit parado no se crea');
  g = conGanchos('commit', '-q', '-m', 'docs: una nota de prueba');
  assert.equal(g.estado, 1, `commit-msg debería parar un «docs:» que toca código:\n${g.salida}`);
  assert.match(g.salida, /es «docs:» y toca código: robots\.txt/);
  git(rep, 'restore', '--staged', 'DECISIONES.md');
  g = conGanchos('commit', '-q', '-m', 'fix: un cambio de código');
  assert.equal(g.estado, 0, `commit-msg debería dejar pasar un commit de código:\n${g.salida}`);
  preparar(['DECISIONES.md', 'README.md']);
  g = conGanchos('commit', '-q', '-m', 'docs: una decisión');
  assert.equal(g.estado, 0, `commit-msg debería dejar pasar un commit «docs:»:\n${g.salida}`);
  // un merge no se mira (aunque su asunto no sea «docs:» y traiga documentos)
  git(rep, 'checkout', '-q', '-b', 'lateral', 'base');
  preparar(['SDD.md']);
  git(rep, 'commit', '-q', '-m', 'docs: lateral');
  git(rep, 'checkout', '-q', 'master');
  g = conGanchos('merge', '--no-ff', '-q', '-m', 'Merge de prueba', 'lateral');
  assert.equal(g.estado, 0, `commit-msg no debería mirar los merges:\n${g.salida}`);
  // pre-push: contra origin/master; corta con un commit malo (hecho sin ganchos) y deja pasar con los buenos
  const remoto = carpetaTemporal('casal-remoto-');
  execFileSync('git', ['init', '-q', '--bare', remoto]);
  git(rep, 'remote', 'add', 'origin', remoto);
  git(rep, 'push', '-q', 'origin', 'base:master');
  git(rep, 'fetch', '-q', 'origin');
  g = conGanchos('push', 'origin', 'master:buenas');
  assert.equal(g.estado, 0, `pre-push debería dejar subir commits buenos:\n${g.salida}`);
  commit('Visto bueno de prueba', ['robots.txt', 'DECISIONES.md']);   // sin ganchos: un commit que se cuela
  g = conGanchos('push', 'origin', 'master:malas');
  assert.equal(g.estado, 1, `pre-push debería cortar el push con un commit mezclado:\n${g.salida}`);
  assert.match(g.salida, /no es «docs:» y toca documentos: DECISIONES\.md/);
  assert.equal(conGanchos('push', 'origin', 'base:otra').estado, 0, 'pre-push mira lo que se sube, no HEAD: base está bien aunque HEAD lleve un commit malo');
  assert.equal(conGanchos('push', '--no-verify', 'origin', 'master:malas').estado, 0, '--no-verify se salta el gancho');
  // los ganchos son sh con finales de línea LF (con CRLF no arrancan en Git para Windows)
  for (const h of ['commit-msg', 'pre-push']) assert.doesNotMatch(leer(`.githooks/${h}`), /\r/, `.githooks/${h} con CRLF`);
  assert.match(leer('.gitattributes'), /^\.githooks\/\* text eol=lf$/m);
  assert.ok(!fs.existsSync(path.join(RAIZ, '.github', 'workflows', 'commits.yml')), 'sin flujo de Actions: GitHub no lo ejecuta (C-78.3)');
});

// T11 · verificar.mjs --en-vivo <origen>

const sha256 = (s) => sha('sha256', s).digest('hex');
const SEGURIDAD = {
  'Strict-Transport-Security': 'max-age=15552000',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'SAMEORIGIN',
};
const TIPO = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.woff2': 'font/woff2', '.avif': 'image/avif', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.txt': 'text/plain', '.xml': 'application/xml' };
/* Una web falsa que responde como el dominio subido (§3.3 y §5): con `romper`
   = n, falla el punto n de --en-vivo y solo ese. Devuelve { pedir, subida,
   mapa }: pedir(url, { method, headers }) da una Response, sin red (PD-9).
   La subida (subidas/<x>.json) es dominio-ficheros.json: { "<fichero>":
   "<sha256>" }. T05 y T11: si su forma es otra, se cambia solo aquí. */
function webFalsa({ romper = 0, origen = ORIGEN } = {}) {
  const host = new URL(origen).host;
  const apex = host.replace(/^www\./, '');
  const mapa = leerMapa(RAIZ);
  const entradas = mapa.filter((e) => e.accion === 'pagina' || e.accion === 'nueva');
  const ficheros = new Map();
  const pagina = (ruta, noindex) => `<!DOCTYPE html><html lang="es"><head>${noindex ? '<meta name="robots" content="noindex,nofollow">' : `<link rel="canonical" href="${origen}${ruta}">`}</head><body><p>${ruta}</p></body></html>`;
  const indexables = entradas.flatMap((e) => IDIOMAS.map((i) => rutaEnIdioma(e, i))).filter((r) => r.endsWith('/'));
  for (const r of indexables) ficheros.set(salidaDe(r), pagina(r, false));
  for (const e of entradas.filter((x) => !x.ruta.endsWith('/'))) for (const i of IDIOMAS) ficheros.set(salidaDe(rutaEnIdioma(e, i)), pagina(rutaEnIdioma(e, i), romper !== 8));
  ficheros.set('404.html', '<!DOCTYPE html><html lang="es"><head><meta name="robots" content="noindex,nofollow"></head><body><a href="/">Volver a la portada</a></body></html>');
  ficheros.set('css/estilos.css', 'body{margin:0}');
  ficheros.set('js/main.js', "import('./pico3d.js');");
  ficheros.set('js/pico3d.js', 'export const pico = 1;');
  ficheros.set('vendor/gsap-3.12.5/gsap.min.js', '/* gsap */');
  ficheros.set('fuentes/instrument-serif-normal-latin.woff2', 'wOF2 de prueba');
  ficheros.set('img/fotos/portada-casa-480.avif', 'avif de prueba');
  ficheros.set('img/fotos/portada-casa-480.webp', 'webp de prueba');
  ficheros.set('img/fotos/portada-casa-480.jpg', 'jpg de prueba');
  ficheros.set('robots.txt', ROBOTS);
  const locs = indexables.map((r) => origen + r).concat(romper === 7 ? [`${origen}/inicio/`] : []);
  ficheros.set('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${locs.map((l) => `  <url><loc>${l}</loc></url>`).join('\n')}\n</urlset>\n`);
  ficheros.set('.htaccess', '# bloque: basico\n');
  const subida = Object.fromEntries([...ficheros].map(([f, c]) => [f, sha256(c)]));
  const redir = redireccionesDominio(mapa, IDIOMAS);
  const sinBarra = (r) => r.replace(/(.)\/$/, '$1');
  const roto = { 1: indexables[1], 2: redir[0].ruta };
  async function pedir(url, op = {}) {
    const u = new URL(url);
    const ruta = decodeURIComponent(u.pathname);
    const cab = new Headers();
    for (const [k, val] of Object.entries(SEGURIDAD)) if (!(romper === 5 && k === 'X-Frame-Options')) cab.set(k, val);
    const responder = (status, cuerpo = '', extra = {}) => { for (const [k, val] of Object.entries(extra)) cab.set(k, val); return new Response(cuerpo, { status, headers: cab }); };
    const saltar = (destino) => responder(301, '', { Location: destino, 'Content-Type': 'text/html; charset=utf-8' });
    const no = () => responder(404, ficheros.get('404.html'), { 'Content-Type': TIPO['.html'], 'Cache-Control': 'no-cache' });
    // reescritura, en el orden de §3.3
    if (ruta.startsWith('/.well-known/acme-challenge/')) return romper === 9 && u.protocol === 'http:' ? saltar(`https://${host}${ruta}`) : no();
    if (ruta.endsWith('.php')) return romper === 4 && ruta === '/wp-login.php' ? responder(200, '<p>WordPress</p>', { 'Content-Type': TIPO['.html'] }) : no();
    if (/^\/(sitemap_index|page-sitemap|post-sitemap|wp-sitemap)\.xml$/.test(ruta)) return saltar(`${origen}/sitemap.xml`);
    const r = redir.find((x) => ruta === x.ruta || ruta === sinBarra(x.ruta));
    if (r) return responder(Number(r.codigo), '', { Location: romper === 2 && r.ruta === roto[2] ? `${origen}/otra/` : origen + r.destino });
    if (u.protocol === 'http:' || u.host !== host) {
      // romper 3: dos saltos desde http://casadecasal.com/ (primero a https://casadecasal.com/)
      if (romper === 3 && u.protocol === 'http:' && u.host === apex) return saltar(`https://${apex}${ruta}${u.search}`);
      return saltar(`https://${host}${ruta}${u.search}`);
    }
    if (!ruta.endsWith('/') && ficheros.has(ruta.slice(1) + '/index.html')) return saltar(`${origen}${ruta}/`);
    const f = ruta.endsWith('/') ? ruta.slice(1) + 'index.html' : ruta.slice(1);
    if (f === '.htaccess') return responder(403, 'Forbidden', { 'Content-Type': 'text/html' });
    if (!ficheros.has(f)) return no();
    const ext = path.posix.extname(f);
    const cache = (/^\/(css|js)\//.test(ruta) && /(^|&)v=/.test(u.search.slice(1))) || /^\/(vendor|fuentes)\//.test(ruta) ? 'public, max-age=31536000, immutable'
      : /^\/(img|marca)\//.test(ruta) ? 'public, max-age=604800' : 'no-cache';
    const extra = { 'Content-Type': romper === 6 && ext === '.woff2' ? 'application/octet-stream' : TIPO[ext] || 'application/octet-stream', 'Cache-Control': cache };
    if (ext === '.html' && /gzip/.test(new Headers(op.headers || {}).get('accept-encoding') || '')) extra['Content-Encoding'] = 'gzip';
    if (romper === 1 && f === salidaDe(roto[1])) extra['X-Robots-Tag'] = 'noindex, nofollow';
    return responder(200, ficheros.get(f), extra);
  }
  return { pedir, subida, mapa };
}

test('005 §5 · --en-vivo: las diez comprobaciones con respuestas falsas, una por fallo (PD-9): una web buena pasa las diez; cada fallo de los puntos 1 a 9 hace fallar su comprobación; con --dos-saltos-http, los dos saltos desde http:// valen; un certificado que caduca en menos de 21 días es aviso; sin red', async () => {
  // T11: la forma de la librería. comprobarEnVivo({ origen, subida, mapa, pedir, certificado, dosSaltosHttp, espera })
  // da [{ punto: 1…10, ok, aviso, detalle }]. `espera` son los ms entre peticiones (200 en verificar.mjs; 0 aquí)
  // y `certificado(host)` los días que le quedan (node:tls en verificar.mjs).
  const { comprobarEnVivo } = await import(lib('en-vivo.mjs'));
  const correr = async (romper, op = {}) => {
    const w = webFalsa({ romper });
    const filas = await comprobarEnVivo({ origen: ORIGEN, subida: w.subida, mapa: w.mapa, pedir: w.pedir, certificado: async () => 90, dosSaltosHttp: false, espera: 0, ...op });
    const fila = (p) => filas.find((f) => f.punto === p);
    for (let p = 1; p <= 10; p++) assert.ok(fila(p), `falta la comprobación ${p}`);
    return fila;
  };
  // la web buena
  let fila = await correr(0);
  for (let p = 1; p <= 10; p++) assert.equal(fila(p).ok, true, `web buena: la ${p} debería pasar (${JSON.stringify(fila(p).detalle)})`);
  // un fallo por punto
  const QUE = { 1: 'una página con X-Robots-Tag', 2: 'una 301 con otro Location', 3: 'dos saltos desde http://casadecasal.com/', 4: '/wp-login.php con 200',
    5: 'sin X-Frame-Options', 6: 'el woff2 sin font/woff2', 7: 'un loc del sitemap que redirige', 8: 'una confirmacion.html sin noindex', 9: 'acme-challenge redirige a https://' };
  for (let p = 1; p <= 9; p++) {
    fila = await correr(p);
    assert.equal(fila(p).ok, false, `${QUE[p]}: la comprobación ${p} debería fallar`);
  }
  // --dos-saltos-http: los dos saltos valen (§3.9, paso 5)
  fila = await correr(3, { dosSaltosHttp: true });
  assert.equal(fila(3).ok, true, 'con --dos-saltos-http, dos saltos desde http:// pasan');
  // el certificado: con 10 días es un aviso, no un fallo (punto 10)
  fila = await correr(0, { certificado: async () => 10 });
  assert.notEqual(fila(10).ok, false, 'un certificado de 10 días no es un fallo');
  assert.equal(fila(10).aviso, true, 'es un aviso');
});

// T12 · --cambios, rendimiento.mjs --origen, registro-404.mjs y copia-wordpress.mjs

test('005 §3.14 · --cambios: orden de subida y solo se borra lo de la subida anterior (PD-10): sin volver a construir, lista lo nuevo o cambiado (lo que no es HTML ni .htaccess, después los HTML y al final el .htaccess) y, aparte, para borrar solo lo que estaba en esa subida y ya no está', () => {
  const s = conSalida();
  const dir = copiaCompartida();
  // T05/T12: dominio-ficheros.json y subidas/<x>.json, { "<fichero>": "<sha256>" } (si es otra forma, se cambia aquí)
  const actual = JSON.parse(fs.readFileSync(s.ficheros, 'utf8'));
  const anterior = { ...actual };
  delete anterior['manifest.json'];                         // nuevo
  anterior['css/estilos.css'] = '0'.repeat(64);             // cambiado
  delete anterior['index.html'];                            // HTML nuevo
  delete anterior['.htaccess'];                             // el .htaccess, al final
  anterior['viejo/pagina.html'] = 'f'.repeat(64);           // estaba y ya no está: se borra
  const fichero = path.join(carpetaTemporal('casal-subidas-'), '2026-12-20-0930.json');
  fs.writeFileSync(fichero, JSON.stringify(anterior, null, 2));
  const antes = { version: fs.readFileSync(s.version, 'utf8'), mtime: fs.statSync(path.join(s.carpeta, 'index.html')).mtimeMs };
  // T12: con --prueba, --cambios mira la salida de esa carpeta (como T05, sin las comprobaciones de git)
  const r = construir(dir, ['--dominio', '--cambios', fichero, '--prueba', s.base]);
  assert.ok(r.ok, r.salida);
  assert.equal(fs.readFileSync(s.version, 'utf8'), antes.version, 'no vuelve a construir');
  assert.equal(fs.statSync(path.join(s.carpeta, 'index.html')).mtimeMs, antes.mtime, 'no vuelve a construir');
  const lineas = r.salida.split(/\r?\n/).map((l) => l.trim());
  // T12: una línea por fichero; aquí vale con que el fichero salga como palabra suelta en su línea
  const nombra = (l, f) => new RegExp(`(^|[\\s"'\`(])${escRe(f)}($|[\\s"'\`,:;)])`).test(l);
  const donde = (f) => lineas.findIndex((l) => nombra(l, f));
  for (const f of ['manifest.json', 'css/estilos.css', 'index.html', '.htaccess', 'viejo/pagina.html']) assert.ok(donde(f) >= 0, `--cambios no lista ${f}:\n${r.salida}`);
  assert.ok(donde('manifest.json') < donde('index.html') && donde('css/estilos.css') < donde('index.html'), 'lo que no es HTML, antes que los HTML');
  assert.ok(donde('index.html') < donde('.htaccess'), 'el .htaccess, al final');
  const borrar = lineas.findIndex((l) => /borrar/i.test(l));
  assert.ok(borrar > donde('.htaccess') && donde('viejo/pagina.html') > borrar, 'lo que hay que borrar, aparte y después');
  for (const f of ['robots.txt', 'sitemap.xml']) assert.equal(donde(f), -1, `${f} no ha cambiado: no se lista`);
  // para borrar, solo lo que estaba en la subida anterior y ya no está: nada de la salida de ahora
  assert.deepEqual(Object.keys(actual).filter((f) => lineas.slice(borrar + 1).some((l) => nombra(l, f))), [], 'solo se borra lo de la subida anterior');
  // T12: la misma subida que la salida: nada que subir ni borrar
  const igual = path.join(path.dirname(fichero), 'igual.json');
  fs.writeFileSync(igual, JSON.stringify(actual));
  const nada = construir(dir, ['--dominio', '--cambios', igual, '--prueba', s.base]);
  assert.ok(nada.ok, nada.salida);
  for (const f of Object.keys(actual)) assert.equal(nada.salida.split(/\r?\n/).findIndex((l) => nombra(l.trim(), f)), -1, `sin cambios no lista ${f}`);
  // T12: PD-10, falla si <modo>-version.txt no es del commit actual (y no lista nada)
  conCambio(s.version, (t) => t.replace(/^commit: .*$/m, 'commit: 0000000000000000000000000000000000000000'), () => {
    const viejo = construir(dir, ['--dominio', '--cambios', fichero, '--prueba', s.base]);
    assert.equal(viejo.ok, false, 'con la salida de otro commit, --cambios falla');
    assert.match(viejo.salida, /node construir\.mjs --dominio/, 'y dice que se construya antes');
    assert.ok(!viejo.salida.includes('viejo/pagina.html'), 'sin listar nada');
  });
  // T12: una subida del ensayo no vale para el dominio
  const deEnsayo = path.join(carpetaTemporal('casal-subidas-'), 'subidas-ensayo');
  fs.mkdirSync(deEnsayo);
  fs.copyFileSync(fichero, path.join(deEnsayo, '2026-12-20-0930.json'));
  const mezcla = construir(dir, ['--dominio', '--cambios', path.join(deEnsayo, '2026-12-20-0930.json'), '--prueba', s.base]);
  assert.equal(mezcla.ok, false, 'una subida de subidas-ensayo/ con el dominio falla');
  assert.match(mezcla.salida, /subidas-ensayo/);
  // T12: --cambios sin --dominio es un argumento raro
  const suelto = construir(dir, ['--cambios', fichero]);
  assert.equal(suelto.ok, false);
  assert.match(suelto.salida, /--cambios sin --dominio/);
});

test('005 §3.14 · --cambios con --ensayo: lo mismo con ensayo-ficheros.json (PD-10)', () => {
  const e = conEnsayo();
  const dir = copiaCompartida();
  const actual = JSON.parse(fs.readFileSync(e.ficheros, 'utf8'));
  const anterior = { ...actual };
  delete anterior['robots.txt'];
  anterior['viejo/otra.html'] = 'a'.repeat(64);
  const subidas = path.join(carpetaTemporal('casal-subidas-'), 'subidas-ensayo');
  fs.mkdirSync(subidas);
  const fichero = path.join(subidas, '2026-12-18-1200.json');
  fs.writeFileSync(fichero, JSON.stringify(anterior));
  const r = construir(dir, ['--dominio', '--ensayo', '--cambios', fichero, '--prueba', e.base]);
  assert.ok(r.ok, r.salida);
  const lineas = r.salida.split(/\r?\n/).map((l) => l.trim());
  assert.ok(lineas.includes('robots.txt'), `lista robots.txt:\n${r.salida}`);
  assert.ok(lineas.indexOf('viejo/otra.html') > lineas.findIndex((l) => /borrar/i.test(l)), 'y aparte, para borrar, viejo/otra.html');
  assert.match(r.salida, /--cambios: ensayo\//);
});

/* Una línea de registro de Apache, formato combinado, con una IP de documentación (PD-11). */
const lineaRegistro = (ip, ruta, estado) => `${ip} - - [20/Dec/2026:09:45:12 +0100] "GET ${ruta} HTTP/1.1" ${estado} 1234 "-" "NavegadorDePrueba/1.0 (prueba)"`;

test('005 §5 · registro-404.mjs: sin ruido, sin IP, falla con otro formato; saca solo ruta y número de visitas, ordenadas, y no escribe nada en disco', () => {
  const dir = carpetaTemporal('casal-registro-');
  const registro = path.join(dir, 'access.log');
  const lineas = [
    lineaRegistro('192.0.2.1', '/vieja-pagina/', 404), lineaRegistro('192.0.2.2', '/vieja-pagina/', 404), lineaRegistro('192.0.2.3', '/vieja-pagina/', 404),
    lineaRegistro('192.0.2.4', '/otra-vieja/', 404),
    lineaRegistro('192.0.2.5', '/', 200), lineaRegistro('192.0.2.6', '/tu-habitacion/', 200),
    // el ruido de ataques (§5)
    lineaRegistro('192.0.2.7', '/wp-login.php', 404), lineaRegistro('192.0.2.8', '/xmlrpc.php', 404), lineaRegistro('192.0.2.9', '/.env', 404),
    lineaRegistro('192.0.2.10', '/wp-admin/install.php', 404), lineaRegistro('192.0.2.11', '/wp-admin/', 404), lineaRegistro('192.0.2.12', '/shell.php', 404),
  ];
  fs.writeFileSync(registro, lineas.join('\n') + '\n');
  const r = ejecutar(RAIZ, 'scripts/registro-404.mjs', [registro]);
  assert.equal(r.estado, 0, r.salida);
  const vieja = r.salida.indexOf('/vieja-pagina/');
  const otra = r.salida.indexOf('/otra-vieja/');
  assert.ok(vieja >= 0 && otra > vieja, 'las dos, ordenadas por visitas');
  assert.match(r.salida, /\/vieja-pagina\/\D*3\b|\b3\D*\/vieja-pagina\//, 'con su número de visitas');
  for (const ruido of ['wp-login', 'xmlrpc', '.env', 'wp-admin', 'shell.php', '/tu-habitacion/']) assert.ok(!r.salida.includes(ruido), `no saca ${ruido}`);
  assert.doesNotMatch(r.salida, /192\.0\.2\.|NavegadorDePrueba/, 'ni IP ni agentes');
  assert.deepEqual(fs.readdirSync(dir), ['access.log'], 'no escribe nada en disco');
  // otro formato: falla y dice qué línea no entiende
  fs.writeFileSync(registro, lineas[0] + '\nesto no es una línea del registro combinado\n');
  const malo = ejecutar(RAIZ, 'scripts/registro-404.mjs', [registro]);
  assert.notEqual(malo.estado, 0);
  assert.match(malo.salida, /esto no es una línea del registro combinado|línea 2/);
  // T12: dice el número de la línea, pero no la pega: en un registro de verdad llevaría una IP
  fs.writeFileSync(registro, lineas[0] + '\n192.0.2.99 esto no es del formato combinado NavegadorDePrueba\n');
  const conIp = ejecutar(RAIZ, 'scripts/registro-404.mjs', [registro]);
  assert.notEqual(conIp.estado, 0);
  assert.match(conIp.salida, /línea 2/);
  assert.doesNotMatch(conIp.salida, /192\.0\.2\.|NavegadorDePrueba/, 'sin pegar la línea que no entiende');
  // T12: lo que va detrás de «?» no sale (puede llevar datos de quien visita); la ruta cuenta igual
  fs.writeFileSync(registro, [lineaRegistro('192.0.2.20', '/vieja-pagina/?correo=inventado%40ejemplo.invalid', 404), lineaRegistro('192.0.2.21', '/vieja-pagina/', 404)].join('\r\n') + '\r\n');
  const conQuery = ejecutar(RAIZ, 'scripts/registro-404.mjs', [registro]);
  assert.equal(conQuery.estado, 0, conQuery.salida);
  assert.match(conQuery.salida, /\b2\D*\/vieja-pagina\//, 'las dos, en la misma ruta (también con CRLF)');
  assert.doesNotMatch(conQuery.salida, /correo|inventado/);
  // T12 (revisión): la misma ruta con %C3%B1 y con el \xc3\xb1 con que Apache escribe los bytes no ASCII cuenta junta
  fs.writeFileSync(registro, [lineaRegistro('192.0.2.30', '/viajar-con-ni%C3%B1os/', 404), lineaRegistro('192.0.2.31', '/viajar-con-ni\\xc3\\xb1os/', 404), lineaRegistro('192.0.2.32', '/viajar-con-ni%c3%b1os/', 404)].join('\n') + '\n');
  const conEnie = ejecutar(RAIZ, 'scripts/registro-404.mjs', [registro]);
  assert.equal(conEnie.estado, 0, conEnie.salida);
  assert.match(conEnie.salida, /\b3\D*\/viajar-con-niños\//, `las tres, juntas:\n${conEnie.salida}`);
  // C-66.3: un carácter de control en la ruta (ESC, DEL) sale como \xhh, nunca en bruto
  fs.writeFileSync(registro, [lineaRegistro('192.0.2.40', '/vieja\\x1b[31m-roja/', 404), lineaRegistro('192.0.2.41', '/vieja\\x7f-borrada/', 404)].join('\n') + '\n');
  const conControl = ejecutar(RAIZ, 'scripts/registro-404.mjs', [registro]);
  assert.equal(conControl.estado, 0, conControl.salida);
  assert.doesNotMatch(conControl.salida, /[\u0000-\u0008\u000b-\u001f\u007f]/, 'ningún carácter de control en bruto');
  assert.ok(conControl.salida.includes('/vieja\\x1b[31m-roja/') && conControl.salida.includes('/vieja\\x7f-borrada/'), `salen como \\xhh:\n${conControl.salida}`);
  assert.doesNotMatch(leer('scripts/registro-404.mjs'), /writeFile|createWriteStream|appendFile/, 'no escribe en disco');
});

test('005 §5 · registro-404.mjs: el registro de Ionos (D-030), con el X-Forwarded-For al final y en .gz, sale igual y sin IP; una línea rota sigue fallando', () => {
  const dir = carpetaTemporal('casal-registro-ionos-');
  // Ionos anonimiza la IP de la línea y añade el X-Forwarded-For al final (IP de documentación, PD-11)
  const ionos = (n, ruta, estado) => `${lineaRegistro(`192.0.2.0`, ruta, estado)} 203.0.113.${n}`;
  const lineas = [ionos(1, '/vieja-pagina/', 404), ionos(2, '/vieja-pagina/', 404), ionos(3, '/', 200), ionos(4, '/wp-login.php', 404),
    `${lineaRegistro('192.0.2.0', '/otra-vieja/', 404)} "203.0.113.5, 198.51.100.6"`];
  const plano = path.join(dir, 'access.log');
  fs.writeFileSync(plano, lineas.join('\n') + '\n');
  const gz = path.join(dir, 'access.log.51.gz');
  fs.writeFileSync(gz, zlib.gzipSync(lineas.join('\n') + '\n'));
  for (const f of [plano, gz]) {
    const r = ejecutar(RAIZ, 'scripts/registro-404.mjs', [f]);
    assert.equal(r.estado, 0, `${path.basename(f)}:\n${r.salida}`);
    assert.match(r.salida, /\b2\D*\/vieja-pagina\//, `${path.basename(f)}: las dos de /vieja-pagina/`);
    assert.ok(r.salida.includes('/otra-vieja/'), `${path.basename(f)}: también con dos IP entre comillas`);
    assert.doesNotMatch(r.salida, /wp-login|192\.0\.2\.|203\.0\.113\.|198\.51\.100\.|NavegadorDePrueba/, `${path.basename(f)}: ni ruido, ni IP, ni agentes`);
  }
  assert.deepEqual(fs.readdirSync(dir).sort(), ['access.log', 'access.log.51.gz'], 'no escribe nada en disco (tampoco al descomprimir)');
  // una línea rota sigue haciéndolo fallar, también dentro del .gz
  fs.writeFileSync(gz, zlib.gzipSync(lineas[0] + '\n192.0.2.0 - - esto no es del combinado 203.0.113.9\n'));
  const rota = ejecutar(RAIZ, 'scripts/registro-404.mjs', [gz]);
  assert.notEqual(rota.estado, 0);
  assert.match(rota.salida, /línea 2/);
  assert.doesNotMatch(rota.salida, /192\.0\.2\.|203\.0\.113\./, 'sin pegar la línea');
  // un .gz que no es gzip falla sin enseñar nada
  fs.writeFileSync(gz, lineas[0] + '\n');
  const noGz = ejecutar(RAIZ, 'scripts/registro-404.mjs', [gz]);
  assert.notEqual(noGz.estado, 0);
  assert.doesNotMatch(noGz.salida, /192\.0\.2\.|203\.0\.113\./);
});

/* 7-Zip: el del PATH o el de Program Files (PD-11). */
function buscar7z() {
  for (const c of ['7z', 'C:\\Program Files\\7-Zip\\7z.exe']) {
    const r = spawnSync(c, ['i'], { encoding: 'utf8' });
    if (!r.error && r.status === 0) return c;
  }
  return null;
}

/* T12: la contraseña la pide 7-Zip (PD-11) cada vez que abre la copia (dos
   por .7z: la lista y el SQL). Con todas las líneas de golpe por la tubería, el
   primer 7z se las lee todas (lee con búfer) y el segundo se queda sin nada;
   así que aquí la prueba hace de quien teclea: escribe la contraseña cada vez
   que el script avisa «7-Zip pide la contraseña», y no antes. Devuelve
   { estado, salida, pedidas }. */
async function copiaConClave(carpeta, clave) {
  const { spawn } = await import('node:child_process');
  return new Promise((resolver) => {
    const hijo = spawn(process.execPath, [path.join(RAIZ, 'scripts', 'copia-wordpress.mjs'), carpeta], { cwd: RAIZ, stdio: ['pipe', 'pipe', 'pipe'] });
    let salida = '', dadas = 0;
    hijo.stdin.on('error', () => {});   // si el script ya ha salido
    const oir = (t) => {
      salida += t;
      for (const pedidas = (salida.match(/7-Zip pide la contraseña/g) || []).length; dadas < pedidas; dadas++) hijo.stdin.write(clave + '\n');
    };
    hijo.stdout.setEncoding('utf8');
    hijo.stderr.setEncoding('utf8');
    hijo.stdout.on('data', oir);
    hijo.stderr.on('data', oir);
    const reloj = setTimeout(() => { salida += '\n(la prueba lo corta a los 60 s: ¿7-Zip espera una contraseña que no se le da?)'; hijo.kill(); }, 60000);
    hijo.on('close', (estado) => { clearTimeout(reloj); hijo.stdin.destroy(); resolver({ estado, salida, pedidas: dadas }); });
  });
}

test('005 §5 · copia-wordpress.mjs: tablas y filas; falla sin SQL, sin …posts/…options o con un fichero sin cifrar (con 7-Zip), sin enseñar el contenido ni escribir en disco', async () => {
  const siete = buscar7z();
  assert.ok(siete, 'No encuentro 7-Zip: lo busco como «7z» en el PATH y en C:\\Program Files\\7-Zip\\7z.exe (PD-11)');
  const CLAVE = 'ClaveDePrueba-005';   // de prueba, escrita aquí (PD-11)
  const SECRETO = 'fila-inventada-que-no-se-imprime';
  const sql = (tablas) => tablas.map(([t, filas]) => `CREATE TABLE \`${t}\` (\`id\` int, \`valor\` text);\nINSERT INTO \`${t}\` VALUES ${filas.map((_, k) => `(${k + 1},'${SECRETO}')`).join(',')};\n`).join('\n');
  /* Hace una copia cifrada en una carpeta nueva: { carpeta, antes }. */
  const copia = (contenido, { nombresCifrados = true } = {}) => {
    const trabajo = carpetaTemporal('casal-copia-trabajo-');
    const carpeta = carpetaTemporal('casal-copia-');
    for (const [f, t] of Object.entries(contenido)) escribir(f, t, trabajo);
    execFileSync(siete, ['a', `-p${CLAVE}`, ...(nombresCifrados ? ['-mhe=on'] : []), path.join(carpeta, 'copia-2026-12-15.7z'), ...new Set(Object.keys(contenido).map((f) => f.split('/')[0]))],{ cwd: trabajo, stdio: 'ignore' });
    return carpeta;
  };
  const WP = { 'wordpress/wp-config.php': "<?php define('DB_PASSWORD', 'inventada');\n", 'wordpress/index.php': '<?php // nada\n' };
  // T12: la contraseña la pide 7-Zip (PD-11); aquí se le da cada vez que la pide (copiaConClave, arriba)
  const correr = (carpeta) => copiaConClave(carpeta, CLAVE);
  // la buena: tablas con su prefijo y sus filas, sin enseñar nada de dentro
  const buena = copia({ ...WP, 'volcado.sql': sql([['cdc_posts', [1, 2]], ['cdc_options', [1]], ['cdc_users', [1, 2, 3]]]) });
  const lista = fs.readdirSync(buena);
  let r = await correr(buena);
  assert.equal(r.estado, 0, r.salida);
  assert.equal(r.pedidas, 2, 'la pide 7-Zip dos veces: la lista y el SQL');
  assert.match(r.salida, /volcado\.sql/, 'lista los ficheros');
  assert.match(r.salida, /wp-config\.php/);
  assert.match(r.salida, /cdc_posts\D*2\b/, 'las filas de cada tabla');
  assert.match(r.salida, /cdc_options\D*1\b/);
  assert.match(r.salida, /cdc_users\D*3\b/);
  assert.ok(!r.salida.includes(SECRETO) && !r.salida.includes('inventada') && !r.salida.includes(CLAVE), 'no enseña el contenido ni la contraseña');
  assert.deepEqual(fs.readdirSync(buena), lista, 'no escribe nada en la carpeta');
  // sin SQL
  r = await correr(copia(WP));
  assert.notEqual(r.estado, 0, 'sin SQL debería fallar');
  assert.match(r.salida, /SQL|\.sql/i);
  // sin …posts ni …options
  r = await correr(copia({ ...WP, 'volcado.sql': sql([['cdc_users', [1]]]) }));
  assert.notEqual(r.estado, 0, 'sin …posts ni …options debería fallar');
  assert.match(r.salida, /posts/);
  assert.match(r.salida, /options/);
  // T12: el volcado como .sql.gz también vale (se descomprime en memoria), y las tablas de un INSERT con columnas y de varias líneas
  const gz = (await import('node:zlib')).gzipSync(`-- Volcado inventado\n/*!40101 SET NAMES utf8mb4 */;\nCREATE TABLE IF NOT EXISTS \`cdc_posts\` (\`id\` int);\nINSERT INTO \`cdc_posts\` (\`id\`, \`texto\`) VALUES\n(1, 'una ''coma-secreta'', y un ; dentro'),\n(2, 'otra (con paréntesis) y \\\\'),\n(3, '${SECRETO}');\nCREATE TABLE \`cdc_options\` (\`id\` int);\n`);
  const conGz = (() => { const t = carpetaTemporal('casal-copia-trabajo-'); const c = carpetaTemporal('casal-copia-'); escribir('wordpress/index.php', '<?php\n', t); fs.writeFileSync(path.join(t, 'volcado.sql.gz'), gz); execFileSync(siete, ['a', `-p${CLAVE}`, '-mhe=on', path.join(c, 'copia.7z'), 'wordpress', 'volcado.sql.gz'], { cwd: t, stdio: 'ignore' }); return c; })();
  r = await correr(conGz);
  assert.equal(r.estado, 0, r.salida);
  assert.match(r.salida, /cdc_posts\D*3\b/, 'tres filas, con comas, punto y coma y paréntesis dentro de las cadenas');
  assert.match(r.salida, /cdc_options\D*0\b/, 'una tabla sin filas, con 0');
  assert.ok(!r.salida.includes(SECRETO) && !r.salida.includes('coma-secreta'), 'sin enseñar nada de dentro');
  // T12: con los nombres sin cifrar (sin -mhe=on) falla sin pedir la contraseña
  r = await correr(copia({ ...WP, 'volcado.sql': sql([['cdc_posts', [1]], ['cdc_options', [1]]]) }, { nombresCifrados: false }));
  assert.notEqual(r.estado, 0, 'sin -mhe=on debería fallar');
  assert.match(r.salida, /-mhe=on/);
  assert.equal(r.pedidas, 0, 'sin pedir la contraseña');
  // un fichero sin cifrar al lado
  fs.writeFileSync(path.join(buena, 'volcado.sql'), sql([['cdc_posts', [1]]]));
  r = await correr(buena);
  assert.notEqual(r.estado, 0, 'con un fichero sin cifrar debería fallar');
  assert.match(r.salida, /volcado\.sql/, 'dice cuál');
  assert.equal(r.pedidas, 0, 'T12: lo mira antes de pedir la contraseña');
});

test('005 §5 · rendimiento.mjs --origen corta Mr Plan y cloudflareinsights (estático): lee --origen, corta static.cloudflareinsights.com y Mr Plan, y mide con los mismos umbrales', () => {
  const src = leer('scripts/rendimiento.mjs');
  assert.match(src, /--origen/, 'lee --origen');
  const i = src.search(/static\.cloudflareinsights\.com|cloudflareinsights/);
  assert.ok(i >= 0, 'nombra static.cloudflareinsights.com');
  assert.match(src.slice(i, i + 400), /abort\(/, 'y la corta (route … abort)');
  assert.match(src, /RE_MRPLAN|mrplan\.es/, 'corta Mr Plan igual');
  assert.match(src, /\b2500\b|\b2\.5\b/, 'el umbral del LCP sigue (2,5 s)');
});

test('005 PD-11 · la contraseña nunca va en los argumentos ni en el entorno de 7z (estático): sin -p (C-64), la consola heredada y ningún env propio; el script no la lee ni la guarda', () => {
  const src = leer('scripts/copia-wordpress.mjs');
  // C-64: con «-p» y nada detrás, 7-Zip 23 usa una contraseña vacía y no pregunta («Wrong password?»);
  // sin -p, la pide él mismo, que es lo que quiere PD-11. Así que T12 lanza 7z sin -p
  assert.doesNotMatch(src, /['"`]-p['"`]/, 'sin -p: con -p vacío 7-Zip no pide la contraseña (C-64)');
  assert.doesNotMatch(src, /['"`]-p[^'"`\s,\]]+/, 'ningún -p con la contraseña pegada');
  assert.doesNotMatch(src, /['"`]-p['"`]\s*\+|`-p\$\{/, 'ni -p más algo');
  assert.match(src, /stdio\s*:\s*(?:'inherit'|"inherit"|\[\s*['"]inherit['"])/, 'con la consola heredada, para que la pida 7-Zip');
  assert.doesNotMatch(src, /\benv\s*:/, 'sin un entorno propio para 7z');
  assert.doesNotMatch(src, /readline|process\.stdin|question\(/, 'el script no lee la contraseña: la pide 7-Zip');
  assert.doesNotMatch(src, /writeFile|createWriteStream|appendFile/, 'no escribe nada en disco');
});

// C-66.7 · el gzip del servidor de rendimiento.mjs y los caracteres de control del código

/* Los ficheros de código: los de texto de scripts/ (con sus subcarpetas), los
   .mjs de la raíz y js/. Por extensión, para no leer un binario que alguien
   deje en scripts/ (un .pyc, una captura). */
const CODIGO = /\.(mjs|cjs|js|json|py|css|ps1|sh)$/;
const ficherosDeCodigo = () => [
  ...ficherosDe(path.join(RAIZ, 'scripts')).filter((f) => CODIGO.test(f)).map((f) => `scripts/${f}`),
  ...fs.readdirSync(RAIZ).filter((f) => /\.mjs$/.test(f)),
  ...ficherosDe(path.join(RAIZ, 'js')).filter((f) => CODIGO.test(f)).map((f) => `js/${f}`),
];

test('005 C-66.7 · ningún fichero de código lleva caracteres de control (0x00-0x08, 0x0b, 0x0c, 0x0e-0x1f, 0x7f): un \\b mal escrito se queda en un 0x08 que no se ve en el diff', () => {
  const ficheros = ficherosDeCodigo();
  assert.ok(ficheros.includes('scripts/rendimiento.mjs') && ficheros.includes('construir.mjs') && ficheros.includes('js/main.js'), 'mira scripts/, la raíz y js/');
  const malos = [];
  for (const f of ficheros) {
    const buf = fs.readFileSync(path.join(RAIZ, ...f.split('/')));
    let linea = 1;
    for (const b of buf) {
      if (b === 0x0a) linea++;
      else if (b <= 0x08 || b === 0x0b || b === 0x0c || (b >= 0x0e && b <= 0x1f) || b === 0x7f) malos.push(`${f}:${linea} (0x${b.toString(16).padStart(2, '0')})`);
    }
  }
  assert.deepEqual(malos, [], `caracteres de control en el código (escribe \\b, \\x08… como secuencia de escape):\n${malos.join('\n')}`);
});

test('005 C-66.7 · el servidor local de rendimiento.mjs comprime en gzip (C-66.2): HTML, CSS, JS, SVG y JSON con «Accept-Encoding: gzip, deflate, br, zstd»; nunca sin pedirlo ni las fotos', async () => {
  const { crearServidor } = await import(new URL('./servidor-local.mjs', import.meta.url));
  // rendimiento.mjs usa este servidor, no uno suyo
  const src = leer('scripts/rendimiento.mjs');
  assert.match(src, /import\s*\{[^}]*\bcrearServidor\b[^}]*\}\s*from\s*'\.\/servidor-local\.mjs'/, 'rendimiento.mjs importa crearServidor de scripts/servidor-local.mjs');
  assert.match(src, /crearServidor\(RAIZ\)/, 'y sirve el repo con él');
  assert.doesNotMatch(src, /http\.createServer/, 'sin otro servidor propio');
  // una carpeta con un fichero de cada tipo
  const dir = carpetaTemporal('casal-gzip-');
  const texto = 'Casa de Casal · '.repeat(200);
  const ficheros = { 'index.html': `<!doctype html><p>${texto}</p>`, 'css/a.css': `p{content:"${texto}"}`, 'js/a.js': `const t = ${JSON.stringify(texto)};`, 'img/a.svg': `<svg xmlns="http://www.w3.org/2000/svg"><title>${texto}</title></svg>`, 'datos/a.json': JSON.stringify({ texto }) };
  for (const [f, t] of Object.entries(ficheros)) escribir(f, t, dir);
  const foto = Buffer.alloc(4096, 7);
  fs.writeFileSync(path.join(dir, 'img', 'a.avif'), foto);
  const srv = crearServidor(dir);
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const { gunzipSync } = await import('node:zlib');
  const http = await import('node:http');
  /* Pide `ruta` con `cabeceras` y devuelve { estado, cabeceras, cuerpo } sin descomprimir. */
  const pedir = (ruta, cabeceras = {}) => new Promise((resolver, fallar) => {
    http.get({ host: '127.0.0.1', port: srv.address().port, path: ruta, headers: cabeceras }, (res) => {
      const trozos = [];
      res.on('data', (t) => trozos.push(t));
      res.on('end', () => resolver({ estado: res.statusCode, cabeceras: res.headers, cuerpo: Buffer.concat(trozos) }));
    }).on('error', fallar);
  });
  try {
    const CHROME = { 'Accept-Encoding': 'gzip, deflate, br, zstd' };
    for (const [ruta, f] of [['/', 'index.html'], ['/css/a.css', 'css/a.css'], ['/js/a.js', 'js/a.js'], ['/img/a.svg', 'img/a.svg'], ['/datos/a.json', 'datos/a.json']]) {
      const r = await pedir(ruta, CHROME);
      assert.equal(r.estado, 200, ruta);
      assert.equal(r.cabeceras['content-encoding'], 'gzip', `${ruta} sale sin gzip`);
      assert.match(r.cabeceras.vary || '', /Accept-Encoding/i, `${ruta}: Vary: Accept-Encoding`);
      assert.equal(gunzipSync(r.cuerpo).toString('utf8'), ficheros[f], `${ruta}: descomprimido es el fichero`);
      assert.ok(r.cuerpo.length < Buffer.byteLength(ficheros[f]), `${ruta}: pesa menos comprimido`);
    }
    assert.equal((await pedir('/js/a.js', { 'Accept-Encoding': 'gzip' })).cabeceras['content-encoding'], 'gzip', 'con «gzip» solo, también');
    // sin pedirlo, pidiendo solo otra cosa o rechazándolo (q=0), sin gzip
    for (const cabeceras of [{}, { 'Accept-Encoding': 'br' }, { 'Accept-Encoding': 'identity' }, { 'Accept-Encoding': 'gzip;q=0, identity' }]) {
      const r = await pedir('/js/a.js', cabeceras);
      assert.equal(r.cabeceras['content-encoding'], undefined, `sin gzip con ${JSON.stringify(cabeceras)}`);
      assert.equal(r.cuerpo.toString('utf8'), ficheros['js/a.js']);
    }
    // las fotos ya van comprimidas: tal cual
    const avif = await pedir('/img/a.avif', CHROME);
    assert.equal(avif.cabeceras['content-encoding'], undefined, 'una foto, sin gzip');
    assert.deepEqual(avif.cuerpo, foto);
    assert.equal((await pedir('/no-existe.js', CHROME)).estado, 404);
  } finally {
    await new Promise((r) => srv.close(r));
  }
});
