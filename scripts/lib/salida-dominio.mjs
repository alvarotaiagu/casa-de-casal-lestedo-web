/* La salida del dominio (spec 005 §3.2, plan PD-3, PD-4 y PD-6).
   `node construir.mjs --dominio [--ensayo] [--prueba <carpeta>]` hace, después
   de la construcción normal (que no cambia):
     - las comprobaciones del escaparate (§3.2, punto 2): antes de construir,
       comprobarEscaparate (documentos, rama master y HEAD = origin/master tras
       git fetch); después, comprobarArbolLimpio (git status --porcelain).
       Con --prueba no se hacen, y la salida va a esa carpeta;
     - la salida (hacerSalida), en este orden:
       1. copia la fuente a una carpeta temporal y construye allí con los
          idiomas del dominio (`idiomas` de datos/dominio.json; en el ensayo,
          todos los activos): los demás se ponen "activo": false en la copia
          y la 004 los construye como inactivos (PD-3);
       2. copia a <modo>.nuevo/ solo la lista blanca (§3.2, punto 4): las
          páginas, css/, js/, marca/, fuentes/, vendor/, img/terreno/,
          img/og.jpg, manifest.json, las fotos que nombra la salida (PD-6) y
          lo de conservar/ (§4);
       3. los huecos de T06 (HTML, sitemap.xml y robots.txt), T07 (.htaccess)
          y T08 (analítica), abajo;
       4. comprueba lo que de verdad hay (§3.2, punto 9): nada fuera de la
          lista blanca ni de lo que nunca va, cada foto nombrada y ninguna
          p28 (con --ensayo, aviso: C-56.2), cada referencia relativa dentro
          y ningún import() que no sea un literal;
       5. solo si todo pasa, cambia <modo>/ por <modo>.nuevo/ y escribe
          <modo>-version.txt y <modo>-ficheros.json. Si algo falla, <modo>/ y
          sus dos ficheros se quedan como estaban (PD-3).
   <modo> es «dominio» o, con --ensayo, «ensayo»: el ensayo nunca escribe en
   dominio/. Las rutas de las páginas salen de datos/mapa-url.json. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { cargarDominio, CARPETA_CONSERVAR } from './dominio.mjs';
import { cargarIdiomas, activos, OTROS, rutaEn } from './idiomas.mjs';
import { leerMapa, estaConstruida } from './mapa-url.mjs';
import { DOCUMENTOS } from './documentos.mjs';
import { nombresP28 } from './pendientes.mjs';

/* ---------- nombres ---------- */

/* Las carpetas y los ficheros de un modo, dentro de `base` (la raíz del
   escaparate, o la carpeta de --prueba). */
export function nombresSalida(base, modo) {
  return {
    carpeta: path.join(base, modo),
    nueva: path.join(base, `${modo}.nuevo`),
    vieja: path.join(base, `${modo}.viejo`),
    version: path.join(base, `${modo}-version.txt`),
    ficheros: path.join(base, `${modo}-ficheros.json`),
  };
}

const conBarras = (rel) => rel.split(path.sep).join('/');
const leerTexto = (f) => fs.readFileSync(f, 'utf8');
const git = (raiz, ...args) => execFileSync('git', args, { cwd: raiz, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const errorGit = (e) => String(e.stderr || e.message || e).trim().split(/\r?\n/)[0];

/* ---------- §3.2, punto 2: dónde se construye ---------- */

const ESCAPARATE = '../casa-de-casal-lestedo-web';

/* Antes de la construcción normal: en la raíz no hay documentos internos, la
   rama es master y, después de git fetch, HEAD es origin/master. Lanza un
   error con lo que falla. */
export function comprobarEscaparate(raiz) {
  const docs = DOCUMENTOS.filter((d) => d !== 'CLAUDE.md').filter((d) => fs.existsSync(path.join(raiz, ...d.split('/').filter(Boolean))));
  if (docs.length) throw new Error(`la salida del dominio se hace en el escaparate (${ESCAPARATE}), no aquí: en esta carpeta hay ${docs.join(', ')}. Para probarla en una copia: --prueba <carpeta>`);
  let rama;
  try { rama = git(raiz, 'rev-parse', '--abbrev-ref', 'HEAD'); } catch (e) { throw new Error(`no puedo leer la rama con git (${errorGit(e)}): la salida del dominio se hace en el escaparate, en master`); }
  if (rama !== 'master') throw new Error(`la rama es «${rama}» y la salida del dominio se hace desde master (git checkout master)`);
  try { git(raiz, 'fetch', '--quiet', 'origin'); } catch (e) { throw new Error(`git fetch origin ha fallado (${errorGit(e)}): sin él no sé si HEAD es origin/master`); }
  let head, remoto;
  try { head = git(raiz, 'rev-parse', 'HEAD'); remoto = git(raiz, 'rev-parse', 'origin/master'); } catch (e) { throw new Error(`no puedo leer HEAD ni origin/master (${errorGit(e)})`); }
  if (head !== remoto) throw new Error(`HEAD (${head.slice(0, 7)}) no es origin/master (${remoto.slice(0, 7)}): sube o baja lo que falte (git push o git pull) antes de hacer la salida`);
}

/* Después de la construcción normal: git status --porcelain vacío. Con
   core.autocrlf, git marca «M» ficheros que la construcción reescribe con el
   mismo contenido; esos no cuentan (git diff --quiet HEAD lo confirma). Lo
   demás (sin seguimiento, borrado, cambiado de verdad) sí. */
export function comprobarArbolLimpio(raiz) {
  let estado;
  try { estado = execFileSync('git', ['-c', 'core.quotepath=false', 'status', '--porcelain', '--untracked-files=all'], { cwd: raiz, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { throw new Error(`git status ha fallado (${errorGit(e)})`); }
  const sucios = [];
  for (const l of estado.split(/\r?\n/).filter(Boolean)) {
    const xy = l.slice(0, 2);
    const fichero = l.slice(3);
    if (xy === ' M') {
      const r = spawnSync('git', ['-c', 'core.quotepath=false', 'diff', '--quiet', 'HEAD', '--', fichero.replace(/^"|"$/g, '')], { cwd: raiz });
      if (r.status === 0) continue;   // mismo contenido: solo la fecha del fichero
    }
    sucios.push(l);
  }
  if (sucios.length) {
    throw new Error('después de la construcción normal, git status --porcelain no está vacío: hay cambios sin commitear, o los HTML commiteados no salen de sus fuentes (construye, revisa y commitea antes):\n'
      + sucios.slice(0, 20).map((l) => '      ' + l).join('\n') + (sucios.length > 20 ? `\n      … y ${sucios.length - 20} más` : ''));
  }
}

/* ---------- PD-3: la copia ---------- */

const FUERA_DE_LA_COPIA = new Set(['node_modules', 'pruebas']);
const RE_SALIDA = /^(dominio|ensayo|subidas)/;   // dominio/, dominio.nuevo/, dominio-version.txt, subidas-ensayo/…
// una carpeta de --prueba de otra vez, dentro de la raíz: no se copia
const esCarpetaDeSalida = (dir) => ['dominio', 'ensayo', 'dominio-version.txt', 'ensayo-version.txt'].some((x) => fs.existsSync(path.join(dir, x)));

/* Copia la fuente de `raiz` a una carpeta temporal, sin .git ni lo oculto,
   node_modules, pruebas, las salidas, la carpeta `base` ni las fotos (solo
   fotos.json: la construcción no las lee y la salida las toma de `raiz`). */
function copiarFuente(raiz, base) {
  const copia = fs.mkdtempSync(path.join(os.tmpdir(), 'casal-salida-'));
  const baseAbs = path.resolve(base);
  try {
    fs.cpSync(raiz, copia, {
      recursive: true,
      filter: (src) => {
        const rel = path.relative(raiz, src);
        if (!rel) return true;
        if (!path.relative(baseAbs, src)) return false;   // la misma carpeta (en Windows, sin mirar mayúsculas)
        const partes = rel.split(path.sep);
        if (partes.length === 1) {
          const p = partes[0];
          if (p.startsWith('.') || FUERA_DE_LA_COPIA.has(p) || RE_SALIDA.test(p)) return false;
          if (fs.statSync(src).isDirectory() && esCarpetaDeSalida(src)) return false;
        }
        if (partes[0] === 'img' && partes[1] === 'fotos' && partes.length === 3) return partes[2] === 'fotos.json';
        return true;
      },
    });
  } catch (e) { fs.rmSync(copia, { recursive: true, force: true }); throw e; }   // no dejar la carpeta temporal a medias
  return copia;
}

/* En la copia, "activo": false a cada idioma activo que no sale (PD-3, paso 2). */
function dejarIdiomas(copia, idiomasSalida) {
  const f = path.join(copia, 'datos', 'idiomas.json');
  const d = JSON.parse(leerTexto(f));
  for (const c of OTROS) if (d[c] && d[c].activo === true && !idiomasSalida.includes(c)) d[c].activo = false;
  fs.writeFileSync(f, JSON.stringify(d, null, 2) + '\n');
}

/* La construcción normal en la copia (nunca --pseudo). */
function construirCopia(copia, idiomasSalida) {
  const r = spawnSync(process.execPath, [path.join(copia, 'construir.mjs')], { cwd: copia, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) {
    const salida = (String(r.stdout || '') + String(r.stderr || '')).trim().split(/\r?\n/).filter((l) => !/ → .* KB\)$/.test(l));
    throw new Error(`la construcción con los idiomas de la salida (${idiomasSalida.join(', ')}) ha fallado en la copia:\n` + salida.map((l) => '      ' + l).join('\n'));
  }
}

/* ---------- §3.2, punto 4: la lista blanca ---------- */

const OCULTO = (nombre) => nombre.startsWith('.') || /^(desktop\.ini|thumbs\.db)$/i.test(nombre);
const RE_FOTO = /\.(avif|webp|jpe?g|png)$/i;
const RE_LICENCIA = /(^|[-_.])(licen[cs]e|copying|ofl)([-_.]|$)/i;
/* Las carpetas que van enteras, con las extensiones que se copian (§3.2,
   punto 4). img/terreno/ va entera. */
const CARPETAS = [
  { dir: 'css', vale: (f) => /\.css$/.test(f) },
  { dir: 'js', vale: (f) => /\.js$/.test(f) },
  { dir: 'marca', vale: (f) => /\.(png|svg|ico)$/.test(f) },
  { dir: 'fuentes', vale: (f) => /\.woff2$/.test(f) || RE_LICENCIA.test(path.posix.basename(f)) },
  { dir: 'vendor', vale: (f) => /\.js$/.test(f) || RE_LICENCIA.test(path.posix.basename(f)) },
  { dir: 'img/terreno', vale: () => true },
];
const SUELTOS = ['img/og.jpg', 'manifest.json'];
/* Los que genera la salida (T06 y T07). */
export const GENERADOS = ['.htaccess', 'robots.txt', 'sitemap.xml'];

/* Los ficheros (no ocultos) de una carpeta, con «/», relativos a `raiz`. */
function ficherosBajo(raiz, dir) {
  const d = path.join(raiz, ...dir.split('/'));
  if (!fs.existsSync(d)) return [];
  const lista = [];
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    if (OCULTO(e.name)) continue;
    const rel = `${dir}/${e.name}`;
    if (e.isDirectory()) lista.push(...ficherosBajo(raiz, rel));
    else if (e.isFile()) lista.push(rel);
  }
  return lista;
}

/* Todos los ficheros de una carpeta (también los ocultos), con «/» y ordenados. */
export function ficherosDe(dir) {
  return fs.readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((d) => d.isFile())
    .map((d) => conBarras(path.relative(dir, path.join(d.parentPath ?? d.path, d.name))))
    .sort();
}

/* Ruta de la web → fichero: «/» → index.html, «/en/rooms/» → en/rooms/index.html. */
const ficheroDeRuta = (ruta) => (ruta.endsWith('/') ? ruta.slice(1) + 'index.html' : ruta.slice(1));

/* Los HTML de la salida (§3.2, punto 4): index.html, 404.html,
   confirmacion.html y la página de cada entrada «pagina» o «nueva» del mapa
   que tiene fuente, en cada idioma de la salida. */
export function paginasDeLaSalida(raiz, idiomas, mapa = leerMapa(raiz)) {
  const lista = new Set(['index.html', '404.html', 'confirmacion.html']);
  for (const e of mapa.filter((x) => x && (x.accion === 'pagina' || x.accion === 'nueva') && estaConstruida(x.ruta, raiz, mapa))) {
    for (const i of idiomas) lista.add(ficheroDeRuta(rutaEn(e, i)));
  }
  return lista;
}

const copiar = (de, a) => { fs.mkdirSync(path.dirname(a), { recursive: true }); fs.copyFileSync(de, a); };
const en = (dir, rel) => path.join(dir, ...rel.split('/'));

/* Copia a ctx.carpeta la lista blanca: páginas, carpetas, sueltos y
   conservar/, de la construcción de la copia; las fotos, aparte (fotos()). */
function copiarListaBlanca(ctx) {
  for (const p of ctx.paginas) {
    if (!fs.existsSync(en(ctx.copia, p))) { ctx.errores.push(`${p}: falta en la construcción (es una página de la salida)`); continue; }
    copiar(en(ctx.copia, p), en(ctx.carpeta, p));
  }
  for (const { dir, vale } of CARPETAS) for (const f of ficherosBajo(ctx.copia, dir).filter(vale)) copiar(en(ctx.copia, f), en(ctx.carpeta, f));
  for (const f of SUELTOS) {
    if (fs.existsSync(en(ctx.copia, f))) copiar(en(ctx.copia, f), en(ctx.carpeta, f));
    else ctx.errores.push(`${f}: falta (va en la salida, §3.2)`);
  }
  for (const r of ctx.dominio.conservar) {
    const rel = r.slice(1);
    if (fs.existsSync(en(ctx.carpeta, rel)) || GENERADOS.includes(rel)) { ctx.errores.push(`conservar: ${r} choca con un fichero de la salida`); continue; }
    copiar(en(ctx.raiz, `${CARPETA_CONSERVAR}/${rel}`), en(ctx.carpeta, rel));
  }
}

/* ---------- PD-6: fotos y referencias ---------- */

const RE_RUTA_FOTO = /img\/fotos\/([A-Za-z0-9._-]+)/g;
/* Las fotos que el JS pide con su nombre y sus anchos, sacados de los datos
   incrustados (js/main.js: `${R}img/fotos/${x.foto}-${w}.jpg`, con el
   <script type="application/json" id="datos-habitaciones">). Es la única ruta
   de foto que se construye en el JS: otra hace fallar la salida (abajo). */
const RUTA_FOTO_JS = 'img/fotos/${x.foto}-${w}.jpg';
function fotosDeDatos(html) {
  const nombres = [];
  const mirar = (o) => {
    if (Array.isArray(o)) o.forEach(mirar);
    else if (o && typeof o === 'object') {
      if (typeof o.foto === 'string' && Array.isArray(o.anchos)) for (const w of o.anchos) if (Number.isInteger(w)) nombres.push(`${o.foto}-${w}.jpg`);
      Object.values(o).forEach(mirar);
    }
  };
  for (const m of html.matchAll(/<script\b[^>]*\btype="application\/json"[^>]*>([\s\S]*?)<\/script>/gi)) {
    try { mirar(JSON.parse(m[1])); } catch (e) { /* lo mira la construcción */ }
  }
  return nombres;
}

/* Las fotos de img/fotos/ que nombra algún HTML, CSS o JS de `carpeta` (en
   cualquier formato, también dentro de un JSON o un content=), más las de
   los datos incrustados. Solo las que existen en `dirFotos`; nunca fotos.json. */
export function fotosNombradas(carpeta, dirFotos, faltan = null) {
  const nombres = new Set();
  for (const f of ficherosDe(carpeta).filter((x) => /\.(html|css|js)$/.test(x))) {
    const t = leerTexto(en(carpeta, f));
    for (const m of t.matchAll(RE_RUTA_FOTO)) nombres.add(m[1]);
    if (f.endsWith('.html')) for (const n of fotosDeDatos(t)) nombres.add(n);
  }
  const hay = (n) => fs.existsSync(path.join(dirFotos, n)) && fs.statSync(path.join(dirFotos, n)).isFile();
  const fotos = [...nombres].filter((n) => n !== 'fotos.json' && RE_FOTO.test(n));
  if (faltan) faltan.push(...fotos.filter((n) => !hay(n)).sort());   // nombradas y que no están en img/fotos/ (§3.2, punto 9)
  return fotos.filter(hay).sort();
}

const linea = (texto, i) => texto.slice(0, i).split('\n').length;
const ATRS = (tag) => {
  const a = {};
  for (const m of tag.replace(/^<[a-z0-9-]+/i, '').matchAll(/([^\s"'=<>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g)) a[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4] ?? '';
  return a;
};
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const desentidades = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => (e[0] === '#'
  ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10))
  : ENT[e.toLowerCase()] ?? m));
// lo de dentro de <script> y <style>, y los comentarios, en blanco (con los mismos saltos de línea)
const enBlanco = (s) => s.replace(/[^\n]/g, ' ');
const sinScriptsNiComentarios = (html) => html
  .replace(/(<(script|style)\b[^>]*>)([\s\S]*?)(<\/\2>)/gi, (m, a, _n, dentro, b) => a + enBlanco(dentro) + b)
  .replace(/<!--[\s\S]*?-->/g, enBlanco);

/* Lo que no es un fichero de la web (PD-6): otro esquema (https:, mailto:,
   tel:, data:…), «//», un ancla o un hueco {{…}}. */
const NO_ES_FICHERO = /^(?:[a-z][a-z0-9+.-]*:|\/\/|#|\{\{)/i;
const RE_IMPORT = /\b(?:import|export)\s[^'"`;]*?\bfrom\s*(['"])([^'"]+)\1|\bimport\s*(['"])([^'"]+)\3/g;
const RE_IMPORT_DINAMICO = /(?<![.\w$])import\s*\(/g;
const LITERAL = /^\s*(?:'([^'\\\n]*)'|"([^"\\\n]*)"|`([^`\\$]*)`)\s*\)/;

/* Las referencias de un fichero (PD-6): [{ ref, linea, prefijo?, js? }], y
   los import() que no son un literal: [{ linea, trozo }].
   - HTML: href, src, srcset, imagesrcset y poster; los valores del importmap;
     el JS de sus <script> (no los JSON); las url() de sus <style> y style="…";
   - CSS: url();
   - JS: import … from '…', import '…', export … from '…' e import('…').
   Los nombres sueltos del JS («three», «three/addons/…») los resuelve el
   importmap: no son ficheros. */
export function referenciasDe(rel, texto) {
  const refs = [];
  const malos = [];
  const deCss = (css, base) => { for (const m of css.matchAll(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g)) refs.push({ ref: m[2].trim(), linea: linea(texto, base + m.index) }); };
  const deJs = (js, base) => {
    for (const m of js.matchAll(RE_IMPORT)) refs.push({ ref: m[2] ?? m[4], linea: linea(texto, base + m.index), js: true });
    for (const m of js.matchAll(RE_IMPORT_DINAMICO)) {
      const resto = js.slice(m.index + m[0].length);
      const lit = LITERAL.exec(resto);
      if (lit) refs.push({ ref: lit[1] ?? lit[2] ?? lit[3], linea: linea(texto, base + m.index), js: true });
      else malos.push({ linea: linea(texto, base + m.index), trozo: (m[0] + resto.split('\n')[0]).slice(0, 60) });
    }
  };
  const ext = path.posix.extname(rel);
  if (ext === '.css') deCss(texto, 0);
  else if (ext === '.js') deJs(texto, 0);
  else if (ext === '.html') {
    for (const m of texto.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
      const a = ATRS('<script' + m[1] + '>');
      const ini = m.index + m[0].indexOf('>') + 1;
      const tipo = (a.type || '').toLowerCase();
      if (tipo === 'importmap') {
        let mapa = {};
        try { mapa = JSON.parse(m[2]); } catch (e) { malos.push({ linea: linea(texto, m.index), trozo: 'el importmap no es JSON' }); }
        for (const v of Object.values(mapa.imports || {})) refs.push({ ref: v, linea: linea(texto, m.index), prefijo: v.endsWith('/') });
      } else if (!tipo || tipo === 'module' || /javascript/.test(tipo)) deJs(m[2], ini);
    }
    for (const m of texto.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) deCss(m[1], m.index + m[0].indexOf('>') + 1);
    const sin = sinScriptsNiComentarios(texto);
    for (const m of sin.matchAll(/\sstyle\s*=\s*"([^"]*)"/gi)) deCss(desentidades(m[1]), m.index);
    for (const m of sin.matchAll(/\s(href|src|srcset|imagesrcset|poster)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) {
      const v = desentidades(m[2] ?? m[3]);
      const urls = /srcset$/i.test(m[1]) ? v.split(',').map((c) => c.trim().split(/\s+/)[0]) : [v.trim()];
      for (const u of urls) if (u) refs.push({ ref: u, linea: linea(texto, m.index) });
    }
  }
  return { refs: refs.filter((r) => r.ref && !NO_ES_FICHERO.test(r.ref) && !(r.js && !/^\.{0,2}\//.test(r.ref))), malos };
}

/* ¿La referencia del fichero `rel` resuelve a algo de `carpeta`? Las que
   empiezan por «/» (la 404, §3.4), desde la raíz de la salida; una carpeta,
   por su index.html; un prefijo del importmap, por la carpeta. */
export function resuelve(carpeta, rel, { ref, prefijo }) {
  let limpio = ref.replace(/[?#].*$/, '');
  if (!limpio) return true;   // «?v=…» o «#…» de la misma página
  try { limpio = decodeURIComponent(limpio); } catch (e) { /* se queda como está */ }
  const destino = limpio.startsWith('/') ? limpio.slice(1) : path.posix.normalize(path.posix.join(path.posix.dirname(rel), limpio));
  if (destino === '..' || destino.startsWith('../')) return false;
  const f = path.join(carpeta, ...destino.split('/').filter(Boolean));
  if (!fs.existsSync(f)) return false;
  if (prefijo) return fs.statSync(f).isDirectory();
  return fs.statSync(f).isFile() || fs.existsSync(path.join(f, 'index.html'));
}

/* Las referencias rotas y los import() no literales de los HTML, CSS y JS de
   `carpeta`, y las rutas de foto construidas en el JS que no son la de
   RUTA_FOTO_JS: una línea por fallo. */
export function referenciasRotas(carpeta) {
  const fallos = [];
  for (const f of ficherosDe(carpeta).filter((x) => /\.(html|css|js)$/.test(x))) {
    const texto = leerTexto(en(carpeta, f));
    const { refs, malos } = referenciasDe(f, texto);
    for (const r of refs) if (!resuelve(carpeta, f, r)) fallos.push(`${f}, l. ${r.linea}: «${r.ref}» no está en la salida`);
    for (const m of malos) fallos.push(`${f}, l. ${m.linea}: un import() que no es un literal («${m.trozo}…»): no se puede saber qué fichero pide (PD-6)`);
    if (f.endsWith('.js')) {
      for (const m of texto.matchAll(/img\/fotos\/\$\{/g)) {
        if (!texto.startsWith(RUTA_FOTO_JS, m.index)) fallos.push(`${f}, l. ${linea(texto, m.index)}: construye la ruta de una foto de una forma que la salida no sabe seguir (solo «${RUTA_FOTO_JS}», con los datos incrustados; PD-6)`);
      }
    }
  }
  return fallos;
}

/* ---------- §3.2, punto 9: lo que hay de verdad ---------- */

/* Lo que nunca va, mirado aparte de la lista blanca (no se confía en la copia). */
const NO_VA = /(^|\/)[^/]+\.src\.html$|^(datos|scripts|parciales|paginas|traducciones|specs|pruebas|node_modules|conservar)\/|^(README\.md|PENDIENTES\.md|_redirects|construir\.mjs|verificar\.mjs|versionar\.mjs)$|^img\/fotos\/fotos\.json$|(^|\/)(desktop\.ini|thumbs\.db)$/i;
const esDocumento = (f) => DOCUMENTOS.some((d) => (d.endsWith('/') ? f.startsWith(d) || f.includes('/' + d) : f === d || f.endsWith('/' + d)));

/* ¿Está `f` en la lista blanca de §3.2, punto 4? `paginas`, el Set de
   paginasDeLaSalida; `conservar`, las rutas de datos/dominio.json; `fotos`,
   las de fotosNombradas. */
export function enListaBlanca(f, { paginas, conservar = [], fotos = [] }) {
  if (paginas.has(f) || conservar.includes('/' + f) || GENERADOS.includes(f) || SUELTOS.includes(f)) return true;
  if (f.startsWith('img/fotos/')) return fotos.includes(f.slice('img/fotos/'.length));
  return CARPETAS.some(({ dir, vale }) => f.startsWith(dir + '/') && vale(f));
}

/* Los fallos de lo que hay en `carpeta`: fuera de la lista blanca, lo que
   nunca va, ocultos (salvo .htaccess) y documentos. */
export function fueraDeLaListaBlanca(carpeta, lista) {
  const fallos = [];
  for (const f of ficherosDe(carpeta)) {
    if (f !== '.htaccess' && f.split('/').some(OCULTO)) fallos.push(`${f}: un fichero oculto o de sistema no va en la salida`);
    else if (NO_VA.test(f) || esDocumento(f)) fallos.push(`${f}: no va nunca en la salida (§3.2, punto 4)`);
    else if (!enListaBlanca(f, lista)) fallos.push(`${f}: no está en la lista blanca (§3.2, punto 4)`);
  }
  return fallos;
}

/* ---------- §3.2, punto 8: *-version.txt y *-ficheros.json ---------- */

function ahora() {
  const d = new Date();
  const dos = (n) => String(Math.abs(n)).padStart(2, '0');
  const off = -d.getTimezoneOffset();
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}T${dos(d.getHours())}:${dos(d.getMinutes())}:${dos(d.getSeconds())}${off < 0 ? '-' : '+'}${dos(Math.trunc(off / 60))}:${dos(off % 60)}`;
}
function commitDe(raiz) {
  try { return git(raiz, 'rev-parse', 'HEAD'); } catch (e) { return '(sin git)'; }
}
/* El texto de <modo>-version.txt: una línea «clave: valor» por dato. */
export function textoVersion({ modo, commit, fecha, origen, idiomas, analitica }) {
  return [`modo: ${modo}`, `commit: ${commit}`, `fecha: ${fecha}`, `origen: ${origen}`, `idiomas: ${idiomas.join(' ')}`, `analitica: ${analitica ? 'sí' : 'no'}`].join('\n') + '\n';
}
/* Lo contrario: { modo, commit, fecha, origen, idiomas: [...], analitica }. */
export function leerVersion(texto) {
  const d = {};
  for (const l of texto.split(/\r?\n/)) { const i = l.indexOf(': '); if (i > 0) d[l.slice(0, i)] = l.slice(i + 2); }
  return { ...d, idiomas: (d.idiomas || '').split(' ').filter(Boolean), analitica: d.analitica === 'sí' };
}
/* { "<fichero>": "<sha256>" } de cada fichero de `carpeta`, ordenados por ruta (§3.14). */
export function huellas(carpeta) {
  const o = {};
  for (const f of ficherosDe(carpeta)) o[f] = crypto.createHash('sha256').update(fs.readFileSync(en(carpeta, f))).digest('hex');
  return o;
}

/* ---------- la salida ---------- */

const esperar = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
// Windows: un antivirus o el explorador pueden tener la carpeta un momento
function renombrar(de, a) {
  for (let i = 0; ; i++) {
    try { fs.renameSync(de, a); return; } catch (e) { if (i >= 4 || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) throw e; esperar(250); }
  }
}

/* Cambia <modo>/ por <modo>.nuevo/: la de antes pasa a <modo>.viejo/, la
   nueva ocupa su sitio y la vieja se borra. Si el segundo paso falla, la de
   antes vuelve. */
function cambiarCarpeta(n) {
  fs.rmSync(n.vieja, { recursive: true, force: true });
  const habia = fs.existsSync(n.carpeta);
  if (habia) renombrar(n.carpeta, n.vieja);
  try { renombrar(n.nueva, n.carpeta); } catch (e) {
    if (habia) renombrar(n.vieja, n.carpeta);
    throw new Error(`no he podido poner ${path.basename(n.nueva)}/ en el sitio de ${path.basename(n.carpeta)}/ (${e.code || e.message}); ${path.basename(n.carpeta)}/ sigue como estaba`);
  }
  try { fs.rmSync(n.vieja, { recursive: true, force: true }); } catch (e) { /* se borra la próxima vez */ }
}

/* Hace la salida del dominio o del ensayo. `raiz`: la de construir.mjs (ya
   construida); `ensayo`; `prueba`: la carpeta de --prueba, o null. Devuelve
   { modo, carpeta, ficheros, fotos, idiomas, avisos }; lanza un error con la
   lista de fallos si algo no pasa. */
export function hacerSalida(opciones) {
  const { raiz, ensayo = false, prueba = null } = opciones;
  if (opciones.cambios) return listarCambios(opciones);   // T12, abajo

  if (!prueba) comprobarArbolLimpio(raiz);
  const modo = ensayo ? 'ensayo' : 'dominio';
  const base = prueba || raiz;
  const n = nombresSalida(base, modo);
  const idiomasJson = cargarIdiomas(raiz);
  const dominio = cargarDominio(raiz, idiomasJson);
  const idiomas = ensayo ? activos(idiomasJson) : dominio.idiomas;
  fs.mkdirSync(base, { recursive: true });
  fs.rmSync(n.nueva, { recursive: true, force: true });
  const copia = copiarFuente(raiz, base);
  try {
    dejarIdiomas(copia, idiomas);
    construirCopia(copia, idiomas);
    const mapa = leerMapa(copia);
    const ctx = {
      raiz, copia, modo, ensayo, dominio, idiomas, mapa,
      origen: ensayo ? dominio.ensayo : dominio.origen,
      carpeta: n.nueva,
      paginas: paginasDeLaSalida(copia, idiomas, mapa),
      analitica: false,
      errores: [],
      avisos: [],
    };
    fs.mkdirSync(ctx.carpeta, { recursive: true });
    copiarListaBlanca(ctx);
    if (!ctx.errores.length) {
      cambiarHtml(ctx);        // T06, abajo
      escribirHtaccess(ctx);   // T07, abajo
      ponerAnalitica(ctx);     // T08, abajo
    }
    // las fotos, de lo que nombra la salida ya cambiada; las p28 no van al dominio (§3.2, punto 4; en el ensayo, aviso: C-56.2)
    const dirFotos = path.join(raiz, 'img', 'fotos');
    const sinFoto = [];
    const fotos = fotosNombradas(ctx.carpeta, dirFotos, sinFoto);
    for (const n of sinFoto) ctx.errores.push(`img/fotos/${n}: la salida la nombra (en un meta, un JSON o los datos incrustados) y no está en img/fotos/`);
    const p28 = nombresP28(JSON.parse(leerTexto(path.join(copia, 'img', 'fotos', 'fotos.json'))));
    const conP28 = new Map();
    for (const f of fotos) {
      const nombre = f.replace(RE_FOTO, '').replace(/-\d+$/, '');
      if (p28.has(nombre)) conP28.set(nombre, [...(conP28.get(nombre) || []), f]);
      copiar(path.join(dirFotos, f), en(ctx.carpeta, `img/fotos/${f}`));
    }
    for (const [nombre, fs_] of conP28) {
      (ensayo ? ctx.avisos : ctx.errores).push(`la foto «${nombre}» es p28 (P-28: puede ser de otra web)${ensayo ? ': en el ensayo entra, en el dominio no' : ' y no puede ir al dominio'} (${fs_.length} ficheros: img/fotos/${fs_[0]}…)`);
    }
    // §3.2, punto 9: lo que hay de verdad, no lo que se ha copiado
    if (!ctx.errores.length) {
      ctx.errores.push(...fueraDeLaListaBlanca(ctx.carpeta, { paginas: ctx.paginas, conservar: dominio.conservar, fotos }));
      ctx.errores.push(...referenciasRotas(ctx.carpeta));
    }
    if (ctx.errores.length) throw new Error(ctx.errores.join('\n  - '));
    const lista = huellas(ctx.carpeta);
    cambiarCarpeta(n);
    fs.writeFileSync(n.ficheros, JSON.stringify(lista, null, 2) + '\n');
    fs.writeFileSync(n.version, textoVersion({ modo, commit: commitDe(raiz), fecha: ahora(), origen: ctx.origen, idiomas, analitica: ctx.analitica }));
    return { modo, carpeta: n.carpeta, ficheros: Object.keys(lista).length, fotos: fotos.length, idiomas, avisos: ctx.avisos };
  } catch (e) {
    fs.rmSync(n.nueva, { recursive: true, force: true });
    throw e;
  } finally {
    fs.rmSync(copia, { recursive: true, force: true });
  }
}

/* ---------- huecos de las tareas siguientes ----------
   Cada uno recibe `ctx`: { raiz, copia, modo, ensayo, dominio, idiomas, mapa,
   origen, carpeta (la <modo>.nuevo/ que se está haciendo), paginas,
   analitica, errores, avisos }. Un fallo va a ctx.errores (con la página):
   la salida no se escribe. Sus import, aquí debajo de cada uno. */

// T06 · cambios de HTML, sitemap.xml y robots.txt
/* §3.2, puntos 5 a 7 y 9; plan PD-5 y PD-7. Sin analizador (PD-5): cada
   cambio busca un patrón exacto de nuestro <head> y, si no lo encuentra las
   veces que toca, falla con la página en vez de adivinar. Las rutas salen de
   ctx.paginas y ctx.mapa (datos/mapa-url.json), nunca escritas aquí.
   - Indexable (PD-7): todo index.html de la salida; las demás páginas (las de
     fichero, como confirmacion.html, y 404.html) son las excepciones.
   - Dominio: las indexables pierden el noindex y ganan canonical y og:url;
     las excepciones lo conservan. Ensayo: el noindex se queda en todas, con
     el origen del ensayo, y no hay sitemap.xml. */
import { CODIGOS } from './idiomas.mjs';

const NOINDEX = '<meta name="robots" content="noindex,nofollow">';
const RE_OG_IMAGE = /<meta property="og:image" content="([^"]*)">/g;
const RE_HREFLANG = /<link rel="alternate" hreflang="([^"]+)" href="([^"]*)">/g;
const RE_LINK_HREFLANG = /<link\b[^>]*\bhreflang\s*=/gi;
const RE_CANONICAL = /<link\b[^>]*\brel\s*=\s*["']?canonical\b/gi;
const RE_OG_URL = /<meta\b[^>]*\bproperty\s*=\s*["']?og:url\b/gi;
const RE_LD = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g;
const RE_LD_CUALQUIERA = /<script\b[^>]*\btype\s*=\s*["']?application\/ld\+json/gi;
const RE_IMG = /<img\b[^>]*>/gi;
const RE_JPG_FOTO = /(^|\/)img\/fotos\/[^/?#]+\.jpe?g$/i;

export const esIndexable = (rel) => rel === 'index.html' || rel.endsWith('/index.html');
/* La dirección de una página de la salida: «index.html» → «<origen>/»,
   «en/rooms/index.html» → «<origen>/en/rooms/», «en/confirmacion.html» →
   «<origen>/en/confirmacion.html». */
export const direccionDe = (origen, rel) => origen + '/' + rel.replace(/(^|\/)index\.html$/, '$1');
const cuantas = (texto, re) => [...texto.matchAll(re)].length;
const escXml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
const absoluta = (ref, base) => new URL(ref, base).href;
// la foto del JSON-LD: absoluta y sin consulta ni ancla (un «?v=…» no es parte de la foto)
const fotoAbsoluta = (ref, base) => { const u = new URL(ref, base); u.search = ''; u.hash = ''; return u.href; };

/* La primera foto JPG de img/fotos/ del cuerpo de la página (el src de su
   primer <img> que lo sea), absoluta contra `direccion`; null si no hay. */
function primeraFotoJpg(cuerpo, direccion) {
  for (const m of sinScriptsNiComentarios(cuerpo).matchAll(RE_IMG)) {
    const src = desentidades(ATRS(m[0]).src || '').trim();
    if (src && !NO_ES_FICHERO.test(src) && RE_JPG_FOTO.test(src.replace(/[?#].*$/, ''))) return fotoAbsoluta(src, direccion);
  }
  return null;
}

/* Los nodos de un JSON-LD: el objeto, cada uno de una lista y los de @graph. */
function nodosLD(x, lista = []) {
  if (Array.isArray(x)) x.forEach((y) => nodosLD(y, lista));
  else if (x && typeof x === 'object') { lista.push(x); if (x['@graph']) nodosLD(x['@graph'], lista); }
  return lista;
}
const esDeTipo = (nodo, tipo) => [].concat(nodo['@type']).includes(tipo);

/* El JSON-LD de la página (§3.2, punto 5): el LodgingBusiness gana url (el
   origen + «/») e image (la de og:image); cada TouristAttraction, url (su
   canonical) e image (la primera foto JPG de la página). Se lee con
   JSON.parse y se vuelve a escribir con JSON.stringify (PD-5), con sangría si
   venía en varias líneas. Devuelve el HTML o lanza el fallo. */
function cambiarJsonLD(html, { ctx, canonical, ogImage, cuerpo, direccion }) {
  if (cuantas(html, RE_LD) !== cuantas(html, RE_LD_CUALQUIERA)) throw new Error('un <script> de JSON-LD con otra forma que <script type="application/ld+json"> (PD-5)');
  return html.replace(RE_LD, (bloque, dentro) => {
    let datos;
    try { datos = JSON.parse(dentro); } catch (e) { throw new Error(`un JSON-LD que no es JSON (${e.message})`); }
    let cambia = false;
    for (const nodo of nodosLD(datos)) {
      let url, image;
      if (esDeTipo(nodo, 'LodgingBusiness')) {
        if (!ogImage) throw new Error('el LodgingBusiness necesita el og:image de la página para su image');
        url = ctx.origen + '/';
        image = ogImage;
      } else if (esDeTipo(nodo, 'TouristAttraction')) {
        if (!canonical) throw new Error('un TouristAttraction en una página que no es indexable (no tiene canonical para su url)');
        url = canonical;
        image = primeraFotoJpg(cuerpo, direccion);
        if (!image) throw new Error('el TouristAttraction necesita una foto JPG de img/fotos/ en la página (un <img src="…jpg">) para su image');
      } else continue;
      for (const k of ['url', 'image']) if (k in nodo) throw new Error(`el ${nodo['@type']} ya trae «${k}» en la fuente: la pone la salida del dominio (§3.2, punto 5)`);
      nodo.url = url;
      nodo.image = image;
      cambia = true;
    }
    if (!cambia) return bloque;
    const varias = dentro.trim().includes('\n');
    const json = JSON.stringify(datos, null, varias ? 2 : undefined).replace(/</g, '\\u003c');
    const delante = dentro.match(/^\s*/)[0];
    const detras = dentro.match(/\s*$/)[0];
    return `<script type="application/ld+json">${delante}${json}${detras}</script>`;
  });
}

/* Cambia una página (§3.2, punto 5). Devuelve el HTML nuevo o lanza el
   fallo (sin la página: la pone quien llama). */
export function cambiarPagina(html, rel, ctx) {
  const indexable = esIndexable(rel);
  const direccion = direccionDe(ctx.origen, rel);
  const partes = html.split('</head>');
  if (partes.length !== 2) throw new Error(`</head> sale ${partes.length - 1} veces y tiene que salir una (PD-5)`);
  let [cabeza, cuerpo] = partes;

  // noindex: el patrón exacto, una vez, en todas (también en el ensayo)
  const noindex = cabeza.split(NOINDEX).length - 1;
  if (noindex !== 1) throw new Error(`«${NOINDEX}» sale ${noindex} veces en el <head> y tiene que salir una (PD-5)`);
  if (cuantas(html, RE_CANONICAL)) throw new Error('ya trae una canonical: la pone la salida del dominio (§3.2, punto 5)');
  if (cuantas(html, RE_OG_URL)) throw new Error('ya trae un og:url: lo pone la salida del dominio (§3.2, punto 5)');

  // og:image a absoluta; las indexables la llevan siempre
  const og = [...cabeza.matchAll(RE_OG_IMAGE)];
  if (og.length > 1 || (indexable && og.length !== 1)) throw new Error(`<meta property="og:image" content="…"> sale ${og.length} veces en el <head> y tiene que salir una (PD-5)`);
  const ogImage = og.length ? absoluta(desentidades(og[0][1]), direccion) : null;

  // canonical y og:url (solo las indexables); en el dominio, sin noindex
  const canonical = indexable ? direccion : null;
  if (indexable) {
    const conCanonical = `<link rel="canonical" href="${escXml(canonical)}">`;
    cabeza = cabeza.replace(NOINDEX, () => (ctx.ensayo ? `${NOINDEX}\n${conCanonical}` : conCanonical));
  }
  if (ogImage) {
    cabeza = cabeza.replace(RE_OG_IMAGE, () => (indexable ? `<meta property="og:url" content="${escXml(canonical)}">\n` : '')
      + `<meta property="og:image" content="${escXml(ogImage)}">`);
  }

  // hreflang: cada href, absoluto contra la dirección de la página
  if (cuantas(html, RE_LINK_HREFLANG) !== cuantas(cabeza, RE_HREFLANG)) throw new Error('un <link hreflang> con otra forma que <link rel="alternate" hreflang="…" href="…"> o fuera del <head> (PD-5)');
  cabeza = cabeza.replace(RE_HREFLANG, (_m, lang, href) => `<link rel="alternate" hreflang="${lang}" href="${escXml(absoluta(desentidades(href), direccion))}">`);

  return cambiarJsonLD(cabeza + '</head>' + cuerpo, { ctx, canonical, ogImage, cuerpo, direccion });
}

/* sitemap.xml (§3.2, punto 6; PD-7): las indexables de cada idioma de la
   salida, por idiomas (ES, EN, FR) y en el orden de mapa-url.json, sin
   lastmod. */
export function textoSitemap({ origen, idiomas, mapa, paginas }) {
  const locs = [];
  for (const i of CODIGOS.filter((c) => idiomas.includes(c))) {
    for (const e of mapa.filter((x) => x && (x.accion === 'pagina' || x.accion === 'nueva'))) {
      const ruta = rutaEn(e, i);
      if (!ruta) continue;
      const rel = ficheroDeRuta(ruta);
      if (esIndexable(rel) && paginas.has(rel)) locs.push(direccionDe(origen, rel));
    }
  }
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    + locs.map((l) => `  <url><loc>${escXml(l)}</loc></url>\n`).join('')
    + '</urlset>\n';
}

/* robots.txt (§3.2, punto 7, y el del ensayo): sin Disallow, para que Google
   vea el noindex de las que lo llevan. */
export const textoRobots = ({ origen, ensayo }) => (ensayo ? 'User-agent: *\nAllow: /\n' : `User-agent: *\nAllow: /\n\nSitemap: ${origen}/sitemap.xml\n`);

/* Lo que pide §3.2, punto 9, a lo ya escrito: cada indexable con una sola
   canonical (la suya) y, en el dominio, sin noindex; cada excepción (y en el
   ensayo, todas) con noindex; cada hreflang, absoluto y a una página de la
   salida; el sitemap, exactamente las indexables. Una línea por fallo. */
export function comprobarHtml(ctx) {
  const fallos = [];
  const hay = new Set(ficherosDe(ctx.carpeta));
  // solo las páginas: lo de conservar/ (p. ej. el HTML de verificación de Search Console) va tal cual
  const paginas = [...ctx.paginas].filter((f) => hay.has(f)).sort();
  const indexables = paginas.filter(esIndexable);
  for (const f of paginas) {
    const html = leerTexto(en(ctx.carpeta, f));
    const cabeza = html.split('</head>')[0];
    const conNoindex = cabeza.includes(NOINDEX);
    const canon = [...html.matchAll(/<link rel="canonical" href="([^"]*)">/g)].map((m) => desentidades(m[1]));
    if (esIndexable(f)) {
      if (canon.length !== 1 || canon[0] !== direccionDe(ctx.origen, f)) fallos.push(`${f}: es indexable y se queda sin su canonical (${canon.length} canonical)`);
      if (conNoindex && !ctx.ensayo) fallos.push(`${f}: es indexable y se queda con noindex`);
    } else if (canon.length) fallos.push(`${f}: no es indexable y lleva canonical`);
    if ((!esIndexable(f) || ctx.ensayo) && !conNoindex) fallos.push(`${f}: se queda sin noindex (${ctx.ensayo ? 'en el ensayo lo llevan todas' : 'es una de las excepciones'})`);
    for (const m of cabeza.matchAll(RE_HREFLANG)) {
      const href = desentidades(m[2]);
      if (!href.startsWith(ctx.origen + '/')) { fallos.push(`${f}: hreflang="${m[1]}" ${href} no es absoluto en ${ctx.origen}`); continue; }
      if (!hay.has(ficheroDeRuta(new URL(href).pathname))) fallos.push(`${f}: hreflang="${m[1]}" ${href} no es una página de la salida`);
    }
  }
  if (!ctx.ensayo) {
    const locs = [...leerTexto(en(ctx.carpeta, 'sitemap.xml')).matchAll(/<loc>([^<]*)<\/loc>/g)].map((m) => ficheroDeRuta(new URL(desentidades(m[1])).pathname));
    const faltan = indexables.filter((f) => !locs.includes(f));
    const sobran = locs.filter((f) => !indexables.includes(f));
    if (faltan.length) fallos.push(`sitemap.xml: le faltan indexables de la salida (${faltan.slice(0, 5).join(', ')}${faltan.length > 5 ? '…' : ''}): ¿una página que no es del mapa?`);
    if (sobran.length) fallos.push(`sitemap.xml: nombra páginas que no son indexables de la salida (${sobran.slice(0, 5).join(', ')})`);
  }
  return fallos;
}

function cambiarHtml(ctx) {
  for (const rel of [...ctx.paginas].sort()) {
    const f = en(ctx.carpeta, rel);
    if (!fs.existsSync(f)) continue;   // ya está en ctx.errores (copiarListaBlanca)
    try { fs.writeFileSync(f, cambiarPagina(leerTexto(f), rel, ctx)); } catch (e) { ctx.errores.push(`${rel}: ${e.message}`); }
  }
  if (ctx.errores.length) return;
  if (!ctx.ensayo) fs.writeFileSync(en(ctx.carpeta, 'sitemap.xml'), textoSitemap(ctx));
  fs.writeFileSync(en(ctx.carpeta, 'robots.txt'), textoRobots(ctx));
  ctx.errores.push(...comprobarHtml(ctx));
}

// T07 · .htaccess del dominio

import { escribirHtaccessDominio } from './htaccess-dominio.mjs';
function escribirHtaccess(ctx) { escribirHtaccessDominio(ctx); }

// T08 · fragmento de la analítica
/* §3.5 y PD-8. Con analitica.token y fuera del ensayo, el fragmento de
   Cloudflare Web Analytics va justo antes de </body> en cada página de la
   salida (ctx.paginas: la 404 sí; lo de conservar/ no, va tal cual), menos
   las de reserva: la entrada /reserva-aqui/ de mapa-url.json y las de fichero
   (confirmacion.html), en cada idioma de la salida. Sin token o en el ensayo,
   nada. ctx.analitica dice si lo lleva (<modo>-version.txt). */
import { RUTAS_JS } from './idiomas.mjs';

export const fragmentoAnalitica = (token) => `<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token": "${token}"}'></script>`;

/* Las páginas de reserva de la salida, que nunca llevan analítica. */
export function paginasSinAnalitica(mapa, idiomas) {
  const paginas = mapa.filter((e) => e && (e.accion === 'pagina' || e.accion === 'nueva'));
  const reserva = paginas.find((e) => e.ruta === RUTAS_JS.reservas);
  const deFichero = paginas.filter((e) => !e.ruta.endsWith('/'));
  return new Set([reserva, ...deFichero].filter(Boolean).flatMap((e) => idiomas.map((i) => rutaEn(e, i)).filter(Boolean).map(ficheroDeRuta)));
}

function ponerAnalitica(ctx) {
  const token = ctx.dominio.analitica.token;
  if (ctx.ensayo || token === null) return;
  const sin = paginasSinAnalitica(ctx.mapa, ctx.idiomas);
  const fragmento = fragmentoAnalitica(token);
  for (const rel of [...ctx.paginas].sort()) {
    const f = en(ctx.carpeta, rel);
    if (sin.has(rel) || !fs.existsSync(f)) continue;   // si no existe, ya está en ctx.errores (copiarListaBlanca)
    const html = leerTexto(f);
    if (html.includes('cloudflareinsights')) { ctx.errores.push(`${rel}: ya nombra cloudflareinsights: el fragmento de la analítica lo pone la salida del dominio (§3.5)`); continue; }
    const n = html.split('</body>').length - 1;
    if (n !== 1) { ctx.errores.push(`${rel}: </body> sale ${n} veces y tiene que salir una para poner la analítica delante (§3.5)`); continue; }
    fs.writeFileSync(f, html.replace('</body>', `${fragmento}\n</body>`));
  }
  if (!ctx.errores.length) ctx.analitica = true;
}

// T12 · --cambios
/* §3.14, punto 3, y plan PD-10: `node construir.mjs --dominio --cambios
   <subida.json>` (con --ensayo, lo mismo con ensayo/) compara
   <modo>-ficheros.json, el de la última salida, con el de una subida
   anterior (subidas/AAAA-MM-DD-HHMM.json, una copia de aquel; las del ensayo
   en subidas-ensayo/), sin volver a construir. Falla si <modo>-version.txt
   no es del modo pedido ni del commit actual. Devuelve
   { modo, subir: { otros, html, htaccess }, borrar, lineas }:
   - subir, en el orden de §3.14: lo nuevo o con otro sha256 que no es HTML ni
     .htaccess, después los HTML y al final el .htaccess (así una página nueva
     nunca pide un CSS que aún no está);
   - borrar: solo lo que estaba en esa subida y ya no está. Lo que nunca vino
     de una subida (.well-known/, cgi-bin/, lo que pone Dinahosting) no sale.
   `lineas` es lo que imprime construir.mjs: un fichero por línea, y ningún
   nombre de fichero de la web en los títulos. */
const RE_SHA256 = /^[0-9a-f]{64}$/;
function leerHuellas(f, nombre) {
  let d;
  try { d = JSON.parse(leerTexto(f)); } catch (e) { throw new Error(`${nombre} no es un JSON (${e.message})`); }
  if (!d || typeof d !== 'object' || Array.isArray(d)) throw new Error(`${nombre} no es una lista de subida: { "<fichero>": "<sha256>" }, como ${path.basename(f).startsWith('ensayo') ? 'ensayo' : 'dominio'}-ficheros.json`);
  const malas = Object.entries(d).filter(([k, v]) => !k || k.startsWith('/') || k.includes('\\') || k.split('/').includes('..') || typeof v !== 'string' || !RE_SHA256.test(v));
  if (malas.length) throw new Error(`${nombre}: ${malas.length === 1 ? 'una entrada no es' : `${malas.length} entradas no son`} «"<fichero>": "<sha256>"» (${JSON.stringify(malas[0][0])})`);
  return d;
}

function listarCambios({ raiz, ensayo = false, prueba = null, cambios }) {
  const modo = ensayo ? 'ensayo' : 'dominio';
  const n = nombresSalida(prueba || raiz, modo);
  const construye = `node construir.mjs --dominio${ensayo ? ' --ensayo' : ''}`;
  const subidas = ensayo ? 'subidas-ensayo' : 'subidas';
  const subida = path.resolve(cambios);
  const nombreSubida = path.basename(subida);
  // una subida del dominio no vale para el ensayo, ni al revés
  const de = path.basename(path.dirname(subida));
  if ((de === 'subidas' || de === 'subidas-ensayo') && de !== subidas) throw new Error(`${nombreSubida} es de ${de}/ y aquí se mira ${modo}/: ${ensayo ? 'el ensayo va con subidas-ensayo/' : 'el dominio va con subidas/ (el ensayo, con --ensayo)'}`);
  if (!fs.existsSync(subida) || !fs.statSync(subida).isFile()) throw new Error(`no encuentro ${cambios}: la subida anterior es la copia de ${path.basename(n.ficheros)} que se guardó en ${subidas}/ (§3.14, punto 5)`);
  for (const f of [n.carpeta, n.version, n.ficheros]) if (!fs.existsSync(f)) throw new Error(`falta ${path.basename(f)}${f === n.carpeta ? '/' : ''}: haz antes ${construye}`);
  const version = leerVersion(leerTexto(n.version));
  if (version.modo !== modo) throw new Error(`${path.basename(n.version)} es del modo ${version.modo || '(ninguno)'} y se pide el ${modo}: haz antes ${construye}`);
  const head = commitDe(raiz);
  if (version.commit !== head) throw new Error(`${modo}/ es del commit ${String(version.commit).slice(0, 7)} y el actual es ${head.slice(0, 7)}: haz antes ${construye} y node verificar.mjs --dominio${ensayo ? ' --ensayo' : ''}`);
  const actual = leerHuellas(n.ficheros, path.basename(n.ficheros));
  const anterior = leerHuellas(subida, nombreSubida);
  const orden = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  const cambiados = Object.keys(actual).filter((f) => anterior[f] !== actual[f]).sort(orden);
  const subir = {
    otros: cambiados.filter((f) => f !== '.htaccess' && !f.endsWith('.html')),
    html: cambiados.filter((f) => f.endsWith('.html')),
    htaccess: cambiados.filter((f) => f === '.htaccess'),
  };
  const borrar = Object.keys(anterior).filter((f) => !(f in actual)).sort(orden);
  const lineas = [`--cambios: ${modo}/ (commit ${String(version.commit).slice(0, 7)}, ${version.fecha}) frente a la subida ${nombreSubida}`];
  const grupo = (titulo, lista) => { if (lista.length) lineas.push(`  ${titulo} (${lista.length}):`, ...lista.map((f) => `      ${f}`)); };
  if (cambiados.length) {
    lineas.push(`Subir por SFTP, en este orden (${cambiados.length}):`);
    grupo('1. Lo que no es HTML ni «.htaccess»', subir.otros);
    grupo('2. Los HTML', subir.html);
    grupo('3. Al final, el «.htaccess»', subir.htaccess);
  } else lineas.push('Nada nuevo ni cambiado que subir.');
  if (borrar.length) lineas.push(`Después, borrar del servidor (${borrar.length}), solo esto: estaba en la subida ${nombreSubida} y ya no está:`, ...borrar.map((f) => `      ${f}`));
  else lineas.push('Nada que borrar del servidor.');
  if (cambiados.length || borrar.length) lineas.push(`Al acabar (§3.14, puntos 5 y 6): copia ${path.basename(n.ficheros)} a ${subidas}/AAAA-MM-DD-HHMM.json y node verificar.mjs --en-vivo ${version.origen}`);
  return { modo, subir, borrar, lineas };
}
