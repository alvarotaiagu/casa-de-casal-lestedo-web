/* Pruebas de la construcción de la spec 004 · Inglés y francés (§10, plan
   PD-2): los criterios «build» y «estático» de la tabla «Qué tarea activa
   cada prueba» de specs/004-idiomas/tasks.md, y las reglas con número de esa
   tabla (§3.2, §3.4, PD-5, PD-6, PD-10).
   Se ejecutan desde scripts/pruebas-build.mjs (import './pruebas-idiomas.mjs'),
   así que `node construir.mjs && node --test scripts/pruebas-build.mjs`
   también las corre.
   - Nombre de cada prueba: «004 CA-n · …» (o «004 §3.2 · …», «004 PD-n · …»).
     Un criterio que activan dos tareas va en dos pruebas con el mismo
     «004 CA-n», cada una bajo el comentario de su tarea.
   - El código ya está escrito y no se ejecuta (todo): la tarea que lo activa
     cambia `todo(` por `test(` en su grupo, y escribe solo bajo su
     comentario. Donde el marcado, el mensaje o la función los decide la
     tarea, lo dice un comentario `// T0N:`; si lo hace de otra forma, cambia
     la prueba, no lo que comprueba.
   - Lo que se prueba en inglés o en francés antes de T15 va en una copia
     construida con `--pseudo` (PD-6), nunca activando los idiomas en el repo
     (PD-4). Las de T15 miran la construcción de verdad.
   - Las pruebas de la librería del motor (scripts/lib/unidades.mjs: §3.3.4,
     PD-3, CA-33 y la parte de Node de CA-7) no van aquí: van en
     scripts/pruebas-unidades.mjs (T02, T03).
   - Lo que necesita navegador está en verificar.mjs como
     pendiente('004 CA-n', …) (T16, T17). CA-29 lo mide
     scripts/rendimiento.mjs (T18). */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { execFileSync, spawnSync } from 'node:child_process';
import { leerMapa } from './lib/mapa-url.mjs';
import { piscinaCorta, piscinaLarga } from './lib/datos-casa.mjs';
import { pendientesDeLaWeb } from './lib/pendientes.mjs';
import { literales, comprobar as comprobarCadenas } from './cadenas.mjs';

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

/* Un criterio sin activar: test.todo sin función, para que su código no se
   ejecute (construye copias o usa librerías que aún no existen). */
const todo = (nombre, _fn) => test.todo(nombre);

/* Las librerías nuevas de la 004 (PD-8) se importan dentro de cada prueba: un
   import de arriba de un fichero que aún no existe rompería todas. */
const lib = (f) => new URL(`./lib/${f}`, import.meta.url);

/* ---------- copias y construcción (PD-2: copiadas de pruebas-build.mjs) ---------- */

/* Copia de `origen` (por defecto, el repo) en un directorio temporal: sin
   .git, sin las fotos (solo fotos.json) y sin lo que no se construye. Se borra
   al terminar las pruebas. Con `origen` otra copia, la clona tal cual. */
const temporales = [];
function copiaTemporal(origen = RAIZ) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'casal-idiomas-'));
  temporales.push(dir);
  const fuera = new Set(['.git', 'node_modules', 'pruebas', 'specs', 'marca']);
  fs.cpSync(origen, dir, {
    recursive: true,
    filter: (src) => {
      const rel = path.relative(origen, src).split(path.sep);
      if (fuera.has(rel[0])) return false;
      if (rel[0] === 'img') return rel.length === 1 || (rel[1] === 'fotos' && (rel.length === 2 || rel[2] === 'fotos.json'));
      return true;
    },
  });
  return dir;
}
after(() => { for (const d of temporales) fs.rmSync(d, { recursive: true, force: true }); });

/* Ejecuta construir.mjs en `dir` con `args` (p. ej. ['--pseudo']). Devuelve
   { ok, salida }, con stdout y stderr: los avisos de una construcción que pasa
   también cuentan (CA-31). */
function construir(dir = RAIZ, args = []) {
  const r = spawnSync(process.execPath, [path.join(dir, 'construir.mjs'), ...args], { cwd: dir, encoding: 'utf8' });
  return { ok: r.status === 0, salida: String(r.stdout || '') + String(r.stderr || '') };
}

/* Ejecuta otro script de la copia (verificar.mjs, scripts/traducir.mjs). */
function ejecutar(dir, script, args = []) {
  const r = spawnSync(process.execPath, [path.join(dir, ...script.split('/')), ...args], { cwd: dir, encoding: 'utf8' });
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
/* Cambia un JSON de la copia con `cambiar(datos)`. */
const cambiarJSON = (rel, cambiar, dir) => { const d = leerJSON(rel, dir); cambiar(d); escribirJSON(rel, d, dir); };
/* Mete `trozo` justo después de `ancla` en un fichero de la copia; falla si no está el ancla. */
function meter(rel, ancla, trozo, dir) {
  const t = leer(rel, dir);
  assert.ok(t.includes(ancla), `${rel}: no está «${ancla}»`);
  escribir(rel, t.replace(ancla, ancla + trozo), dir);
}

/* datos/idiomas.json tal como lo da la spec, §3.1 (con los dos activos). */
const IDIOMAS_SPEC = {
  _nota: 'Idiomas de la web (spec 004 §3.1). El castellano siempre está activo. Tras cambiarlo: node construir.mjs.',
  es: { nombre: 'Español', corto: 'ES', lang: 'es', og: 'es_ES' },
  en: { nombre: 'English', corto: 'EN', lang: 'en-GB', og: 'en_GB', activo: true, visto_bueno: null },
  fr: { nombre: 'Français', corto: 'FR', lang: 'fr', og: 'fr_FR', activo: true, visto_bueno: null },
};
const LANG = { es: 'es', en: 'en-GB', fr: 'fr' };
const OG = { es: 'es_ES', en: 'en_GB', fr: 'fr_FR' };
const IDIOMAS = ['es', 'en', 'fr'];
const OTROS = ['en', 'fr'];

/* Escribe datos/idiomas.json en la copia con los cambios pedidos encima del
   que tenga (o del de la spec, si aún no existe): { en: false } cambia solo
   `activo`; { fr: { visto_bueno: … } } mezcla el objeto. */
function ponerIdiomas(dir, cambios = {}) {
  const idiomas = existe('datos/idiomas.json', dir) ? leerJSON('datos/idiomas.json', dir) : structuredClone(IDIOMAS_SPEC);
  for (const [k, v] of Object.entries(cambios)) idiomas[k] = typeof v === 'boolean' ? { ...idiomas[k], activo: v } : { ...idiomas[k], ...v };
  escribirJSON('datos/idiomas.json', idiomas, dir);
  // con la 005: datos/dominio.json solo lleva idiomas activos (005 §4), o la construcción falla
  if (existe('datos/dominio.json', dir)) cambiarJSON('datos/dominio.json', (d) => { d.idiomas = ['es', ...OTROS.filter((i) => idiomas[i] && idiomas[i].activo === true)]; }, dir);
  return idiomas;
}

/* Las pruebas con --pseudo miran el motor sin diccionario (PD-6): desde T11,
   traducciones/en.json y fr.json ya traen traducciones de verdad, que mandarían
   sobre la pseudotraducción. En la copia se quitan; iguales.json se queda. Las
   pruebas que preparan su propia copia (con su diccionario) no lo usan. */
function sinDiccionario(dir) {
  for (const i of OTROS) fs.rmSync(path.join(dir, 'traducciones', `${i}.json`), { force: true });
  return dir;
}

/* Construye `dir` con --pseudo (PD-6) y los idiomas activos que se pidan; sin
   `dir`, en una copia nueva sin el diccionario de verdad. Devuelve { dir, ok, salida }. */
function construirPseudo(dir = sinDiccionario(copiaTemporal()), cambios = { en: true, fr: true }) {
  ponerIdiomas(dir, cambios);
  return { dir, ...construir(dir, ['--pseudo']) };
}

/* La copia con los dos idiomas activos y --pseudo se construye una vez y la
   comparten las pruebas de T06 a T09. */
let pseudo2;
const conPseudo = () => {
  if (!pseudo2) {
    pseudo2 = construirPseudo();
    assert.ok(pseudo2.ok, 'la copia con --pseudo y los dos idiomas debería construirse:\n' + pseudo2.salida);
  }
  return pseudo2.dir;
};

/* La pseudotraducción de una clave (PD-6), de unidades.mjs (T03). */
const pseudoDe = async () => (await import(lib('unidades.mjs'))).pseudo;   // T03: pseudo(clave, idioma)

/* Escribe en traducciones/<idioma>.json de `dir` el diccionario completo de
   esa carpeta, con la pseudotraducción de cada clave: lo que rellena
   --pseudo, pero escrito, para construir sin --pseudo (CA-6, CA-7, CA-14,
   CA-32). Devuelve las claves.
   Sin --pseudo, la construcción mira que cada description traducida tenga de
   70 a 160 caracteres (§3.4): la de una description castellana más larga se
   recorta por una palabra, con «…» (hoy, la de la portada). */
async function diccionarioPseudo(dir, idiomas = OTROS) {
  // T07: la misma recogida de claves que usa la construcción para el estricto
  // (unidades de todas las fuentes, de los JSON incrustados y de t()), que
  // T10 usa también en traducir.mjs: unidadesDe(dir) y clavesDe(dir) de
  // claves.mjs (construir.mjs --claves de esa carpeta, y las claves de t() de
  // sus js/*.js).
  const { unidadesDe } = await import(lib('claves.mjs'));
  const pseudo = await pseudoDe();
  const { unidades, t } = unidadesDe(dir);
  const claves = [...new Set([...unidades, ...t].map((u) => u.clave))];
  const descripciones = new Set(unidades.filter((u) => u.meta === 'description').map((u) => u.clave));
  const recortar = (s) => ([...s].length <= 160 ? s : [...s].slice(0, 159).join('').replace(/\s+\S*$/, '') + '…');
  const traducir = (k, idioma) => (descripciones.has(k) ? recortar(pseudo(k, idioma)) : pseudo(k, idioma));
  for (const idioma of idiomas) escribirJSON(`traducciones/${idioma}.json`, Object.fromEntries(claves.map((k) => [k, traducir(k, idioma)])), dir);
  return claves;
}

/* ---------- las rutas de §3.2 ---------- */

/* La tabla de §3.2: las 27 páginas en los tres idiomas (28 hasta D-028, que quita /manjares-gallegos/). */
const TABLA = [
  ['/', '/en/', '/fr/'],
  ['/tu-habitacion/', '/en/rooms/', '/fr/chambres/'],
  ['/pico-sacro-v2/', '/en/pico-sacro/', '/fr/pico-sacro/'],
  ['/entorno/', '/en/surroundings/', '/fr/environs/'],
  ['/casa-pequena-do-casal/', '/en/casa-pequena/', '/fr/casa-pequena/'],
  ['/desayunos-artesanos/', '/en/breakfast/', '/fr/petit-dejeuner/'],
  ['/piscina-de-agua-salada/', '/en/saltwater-pool/', '/fr/piscine-eau-salee/'],
  ['/viajar-con-ninos/', '/en/with-children/', '/fr/avec-enfants/'],
  ['/tus-rincones-favoritos/', '/en/favourite-corners/', '/fr/coins-preferes/'],
  ['/que-necesitas/', '/en/faq/', '/fr/questions-frequentes/'],
  ['/servicios/', '/en/amenities/', '/fr/services/'],
  ['/experiencias/', '/en/experiences/', '/fr/experiences/'],
  ['/nuestro-camino/', '/en/our-story/', '/fr/notre-histoire/'],
  ['/via-de-la-plata-v2/', '/en/via-de-la-plata/', '/fr/via-de-la-plata/'],
  ['/ruta-molinos-vedra-v2/', '/en/vedra-watermills/', '/fr/moulins-de-vedra/'],
  ['/fervenza-del-rio-toxa-v2/', '/en/toxa-waterfall/', '/fr/cascade-du-toxa/'],
  ['/pazo-de-oca-v2/', '/en/pazo-de-oca/', '/fr/pazo-de-oca/'],
  ['/pazo-de-ortigueira-v2/', '/en/pazo-de-ortigueira/', '/fr/pazo-de-ortigueira/'],
  ['/monasterio-de-carboeiro-v2/', '/en/carboeiro-monastery/', '/fr/monastere-de-carboeiro/'],
  ['/contactar/', '/en/contact/', '/fr/contact/'],
  ['/condiciones-de-reserva/', '/en/booking-conditions/', '/fr/conditions-de-reservation/'],
  ['/reserva-aqui/', '/en/book/', '/fr/reserver/'],
  ['/confirmacion.html', '/en/confirmacion.html', '/fr/confirmacion.html'],
  ['/aviso-legal/', '/en/legal-notice/', '/fr/mentions-legales/'],
  ['/privacidad/', '/en/privacy/', '/fr/confidentialite/'],
  ['/cookies/', '/en/cookies/', '/fr/cookies/'],
  ['/accesibilidad/', '/en/accessibility/', '/fr/accessibilite/'],
].map(([es, en, fr]) => ({ es, en, fr }));
const LEGALES = ['/aviso-legal/', '/privacidad/', '/cookies/', '/accesibilidad/'];
const CONDICIONES = '/condiciones-de-reserva/';
const esConfirmacion = (fila) => fila.es === '/confirmacion.html';

/* Las siete inglesas de 2020 (§3.2): dirección vieja, destino castellano y,
   con el inglés activo, adónde van. */
const INGLESAS_2020 = [
  ['/home/', '/', '/en/'],
  ['/prices/', '/tu-habitacion/', '/en/rooms/'],
  ['/sourrandings/', '/entorno/', '/en/surroundings/'],
  ['/contact/', '/contactar/', '/en/contact/'],
  ['/amenities/', '/servicios/', '/en/amenities/'],
  ['/experiences/', '/experiencias/', '/en/experiences/'],
  ['/terms-of-use-privacy-and-cookies/', '/aviso-legal/', '/en/legal-notice/'],
];

/* Ruta de la web → fichero de la salida: «/» → index.html, «/en/rooms/» →
   en/rooms/index.html, «/en/confirmacion.html» → en/confirmacion.html. */
const salidaDe = (ruta) => (ruta.endsWith('/') ? ruta.slice(1) + 'index.html' : ruta.slice(1));
/* Fichero de la salida → ruta de la web (lo contrario). */
const rutaDe = (rel) => '/' + rel.replace(/(^|\/)index\.html$/, '$1');
/* La fila de §3.2 de un fichero de la salida, en cualquier idioma. */
const filaDe = (rel) => TABLA.find((f) => IDIOMAS.some((i) => salidaDe(f[i]) === rel));

/* Un href o src relativo, resuelto desde el fichero `rel`: { ruta, consulta, ancla }. */
function resolver(rel, href) {
  const u = new URL(href.replace(/&amp;/g, '&'), 'http://casal.prueba/' + rel);
  let ruta = u.pathname;
  try { ruta = decodeURIComponent(ruta); } catch (e) { /* se queda como está */ }
  return { ruta, consulta: u.search, ancla: u.hash };
}
const EXTERNO = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i;   // https:, mailto:, tel:, data:, javascript:, //…

/* Los HTML de `dir`: los castellanos (index.html, <slug>/index.html, 404.html
   y confirmacion.html) y todos los de en/ y fr/. */
function htmlBajo(dir, sub) {
  const base = path.join(dir, sub);
  if (!fs.existsSync(base)) return [];
  return fs.readdirSync(base, { recursive: true }).filter((f) => f.endsWith('.html')).map((f) => `${sub}/${f.split(path.sep).join('/')}`).sort();
}
function paginasGeneradas(dir = RAIZ) {
  const lista = ['index.html'];
  const pag = path.join(dir, 'paginas');
  if (fs.existsSync(pag)) for (const f of fs.readdirSync(pag).filter((x) => x.endsWith('.src.html')).sort()) lista.push(f.slice(0, -'.src.html'.length) + '/index.html');
  if (existe('404.src.html', dir)) lista.push('404.html');
  if (existe('confirmacion.html', dir)) lista.push('confirmacion.html');
  return [...lista, ...htmlBajo(dir, 'en'), ...htmlBajo(dir, 'fr')];
}
const idiomaDe = (rel) => (rel.startsWith('en/') ? 'en' : rel.startsWith('fr/') ? 'fr' : 'es');

/* ---------- leer el HTML ---------- */

/* Los atributos de una etiqueta (`<a href="x" lang="en">`): { href: 'x', lang: 'en' }. */
function atributos(tag) {
  const a = {};
  for (const m of tag.replace(/^<[a-z0-9-]+/i, '').matchAll(/([^\s"'=<>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g)) a[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4] ?? '';
  return a;
}
/* Las etiquetas de apertura `nombre` de un HTML, con sus atributos y su posición. */
const etiquetas = (html, nombre) => [...html.matchAll(new RegExp(`<${nombre}\\b[^>]*>`, 'gi'))].map((m) => ({ tag: m[0], atrs: atributos(m[0]), i: m.index }));
const atrsHtml = (html) => etiquetas(html, 'html')[0].atrs;
const metaProp = (html, prop) => etiquetas(html, 'meta').filter((t) => t.atrs.property === prop).map((t) => t.atrs.content);
const metaNombre = (html, nombre) => etiquetas(html, 'meta').filter((t) => t.atrs.name === nombre).map((t) => t.atrs.content);
const hreflangs = (html) => etiquetas(html, 'link').filter((t) => t.atrs.rel === 'alternate' && 'hreflang' in t.atrs).map((t) => t.atrs);

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', laquo: '«', raquo: '»', euro: '€', ndash: '–', mdash: '—' };
const desentidades = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => (e[0] === '#'
  ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10))
  : ENT[e.toLowerCase()] ?? m));
const espacios = (s) => s.replace(/[\s  ]+/g, ' ').trim();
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
const ldDeTipo = (html, tipo) => jsonLDs(html).find((x) => [].concat(x['@type']).includes(tipo));
/* Los <script src> de una página, en orden, sin ?v=: [{ src, defer }]. */
const scriptsDe = (html) => etiquetas(html, 'script').filter((t) => 'src' in t.atrs).map((t) => ({ src: t.atrs.src.replace(/\?.*$/, ''), conV: /\?v=/.test(t.atrs.src), defer: 'defer' in t.atrs }));
/* El HTML sin el contenido de los <script> (JS y JSON incrustado), que no son etiquetas de la página. */
const sinScripts = (html) => html.replace(/(<script\b[^>]*>)[\s\S]*?(<\/script>)/gi, '$1$2');
/* Los enlaces <a href> de una página, con sus atributos. */
const enlacesDe = (html) => etiquetas(sinScripts(html), 'a').filter((t) => 'href' in t.atrs);
/* Las rutas de recursos de una página: CSS, JS, fotos y marca (src, srcset, <link href> que no es alternate, og:image). */
function recursosDe(pagina) {
  const html = sinScripts(pagina);
  const lista = [];
  for (const m of html.matchAll(/\b(src|srcset|poster)\s*=\s*"([^"]*)"/gi)) {
    const urls = /srcset/i.test(m[1]) ? m[2].split(',').map((c) => c.trim().split(/\s+/)[0]) : [m[2].trim()];
    lista.push(...urls.filter(Boolean));
  }
  for (const t of etiquetas(html, 'link')) if (t.atrs.href && t.atrs.rel !== 'alternate' && t.atrs.rel !== 'preconnect' && t.atrs.rel !== 'dns-prefetch') lista.push(t.atrs.href);
  lista.push(...metaProp(html, 'og:image'));
  return lista.filter((u) => !EXTERNO.test(u));
}
const RE_EUROS = /\d(?:\s|&nbsp;|&#160;| | )?(?:€|&euro;|EUR\b)/;
const MESES = (lang) => {
  const f = new Intl.DateTimeFormat(lang, { month: 'long', timeZone: 'UTC' });
  return (mmdd) => f.format(Date.UTC(2001, Number(mmdd.slice(0, 2)) - 1, 15));
};

/* ---------- comprobaciones que se repiten (pseudo y construcción real) ---------- */

/* CA-2: 27 páginas en en/ y 27 en fr/, justo en sus rutas, y ninguna más. */
function comprobarCA2(dir) {
  for (const i of OTROS) {
    const esperadas = TABLA.map((f) => salidaDe(f[i])).sort();
    assert.equal(esperadas.length, 27);
    assert.deepEqual(htmlBajo(dir, i), esperadas, `${i}/: las 27 páginas de §3.2 y ninguna más`);
  }
}

/* CA-11: los enlaces de página de en/ y fr/ van a su idioma (salvo los que
   llevan hreflang: el selector y la nota de los legales); los recursos
   existen; ningún enlace interno de los tres idiomas va a una 301. */
function comprobarCA11(dir) {
  const mapa = leerMapa(dir);
  const r301 = new Set(mapa.filter((e) => e.accion === '301').flatMap((e) => [e.ruta, e.ruta.replace(/\/$/, '')]));
  const rutas = Object.fromEntries(IDIOMAS.map((i) => [i, new Set(TABLA.map((f) => f[i]))]));
  const todas = new Set(TABLA.flatMap((f) => IDIOMAS.map((i) => f[i])));
  const malos = [];
  for (const rel of paginasGeneradas(dir).filter((r) => r !== '404.html')) {
    const html = leer(rel, dir);
    const idioma = idiomaDe(rel);
    for (const { atrs } of enlacesDe(html)) {
      if (!atrs.href || EXTERNO.test(atrs.href)) continue;
      // un ancla de la misma página (#principal) se resuelve a su fichero: …/index.html es la ruta …/
      const ruta = resolver(rel, atrs.href).ruta.replace(/\/index\.html$/, '/');
      if (r301.has(ruta)) malos.push(`${rel}: ${atrs.href} va a una 301 (${ruta})`);
      if (idioma === 'es' || 'hreflang' in atrs) continue;   // el selector y la nota de los legales llevan hreflang (§3.4, excepciones)
      const esPagina = todas.has(ruta) || ruta.endsWith('/') || ruta.endsWith('.html');
      if (esPagina && !rutas[idioma].has(ruta)) malos.push(`${rel}: ${atrs.href} va a ${ruta}, que no es una ruta de /${idioma}/`);
    }
    for (const u of recursosDe(html)) {
      const { ruta } = resolver(rel, u);
      // la copia no lleva marca/ ni img/ salvo fotos.json (copiaTemporal): los que existen en el repo cuentan
      if (!existe(ruta.slice(1), dir) && !(/^\/(?:img|marca)\//.test(ruta) && existe(ruta.slice(1)))) malos.push(`${rel}: el recurso ${u} (${ruta}) no existe`);
    }
  }
  assert.deepEqual(malos, []);
}

/* Las etiquetas del mapa de alrededores de una página, en orden. */
const etiquetasMapa = (html) => [...html.matchAll(/<text class="alr-mapa__etq"[^>]*>([\s\S]*?)<\/text>/g)]
  .flatMap((m) => [...m[1].matchAll(/<tspan\b[^>]*>([\s\S]*?)<\/tspan>/g)].map((t) => desentidades(t[1])));

/* Los selectores de idioma de una página (T09: <nav class="idiomas">). Cada uno con su
   etiqueta: «Idioma», «Idioma, en el menú» e «Idioma, en el pie», traducidas (con
   --pseudo, pseudotraducidas); dos con la misma no se distinguen (axe landmark-unique). */
const RE_NAV = /<nav\b[^>]*>[\s\S]*?<\/nav>/g;
const ETIQUETAS_SELECTOR = ['Idioma', 'Idioma, en el menú', 'Idioma, en el pie'];
const selectoresDe = (html) => [...html.matchAll(RE_NAV)].map((m) => m[0]).filter((n) => /^<nav class="idiomas"/.test(n));

/* ======================================================================
   Bloque 2 · Datos y construcción
   ====================================================================== */

// T04 · idiomas.json, las rutas traducidas y las inglesas de 2020
test('004 CA-1 · datos/idiomas.json es el de §3.1 (nombre, corto, lang y og; activo true o false; visto_bueno null u objeto) y su _nota no hace fallar nada; con copias malas falla la construcción: sin fr, con activo "si", con visto_bueno { fecha: "ayer" }, con un visto_bueno sin commit, con una clave pt y con mrplan.json sin idiomas.fr', () => {
  const idiomas = leerJSON('datos/idiomas.json');
  assert.equal(typeof idiomas._nota, 'string', 'lleva su _nota');
  assert.deepEqual(Object.keys(idiomas).filter((k) => !k.startsWith('_')).sort(), ['en', 'es', 'fr']);
  const lo = ({ nombre, corto, lang, og }) => ({ nombre, corto, lang, og });
  for (const i of IDIOMAS) assert.deepEqual(lo(idiomas[i]), lo(IDIOMAS_SPEC[i]), i);
  for (const i of OTROS) {
    assert.equal(typeof idiomas[i].activo, 'boolean', `${i}.activo`);   // false hasta T15 (PD-4)
    const vb = idiomas[i].visto_bueno;
    assert.ok(vb === null || (/^\d{4}-\d{2}-\d{2}$/.test(vb.fecha) && vb.quien && /^[0-9a-f]{40}$/.test(vb.commit)), `${i}.visto_bueno`);
  }
  // una nota más («_…») no hace fallar nada
  const conNota = copiaTemporal();
  cambiarJSON('datos/idiomas.json', (d) => { d._otra = 'Una nota de prueba.'; }, conNota);
  assert.ok(construir(conNota).ok, 'una clave «_…» es una nota y no cuenta');
  const casos = [
    ['sin fr', (dir) => cambiarJSON('datos/idiomas.json', (d) => { delete d.fr; }, dir), /\bfr\b/],
    ['con activo "si"', (dir) => cambiarJSON('datos/idiomas.json', (d) => { d.en.activo = 'si'; }, dir), /activo/],
    ['con visto_bueno { fecha: "ayer" }', (dir) => cambiarJSON('datos/idiomas.json', (d) => { d.fr.visto_bueno = { fecha: 'ayer' }; }, dir), /visto_bueno|fecha/],
    ['con un visto_bueno sin commit', (dir) => cambiarJSON('datos/idiomas.json', (d) => { d.fr.visto_bueno = { fecha: '2026-12-20', quien: 'Patricia' }; }, dir), /commit/],
    ['con una clave pt', (dir) => cambiarJSON('datos/idiomas.json', (d) => { d.pt = { nombre: 'Português', corto: 'PT', lang: 'pt', og: 'pt_PT', activo: false, visto_bueno: null }; }, dir), /\bpt\b/],
  ];
  for (const [que, cambiar, re] of casos) {
    const dir = copiaTemporal();
    cambiar(dir);
    const r = construir(dir);
    assert.equal(r.ok, false, `${que}: debería fallar`);
    assert.match(r.salida, re, `${que}: el error lo nombra`);
  }
  // mrplan.json sin idiomas.fr solo falla con el francés activo (§3.1); con --pseudo, para no pedir diccionario
  const dir = copiaTemporal();
  cambiarJSON('datos/mrplan.json', (m) => { delete m.idiomas.fr; }, dir);
  const r = construirPseudo(dir, { en: false, fr: true });
  assert.equal(r.ok, false, 'mrplan.json sin idiomas.fr: debería fallar');
  assert.match(r.salida, /idiomas\.fr|idiomas[\s\S]*\bfr\b/, 'mrplan.json sin idiomas.fr: el error lo nombra');
});

test('004 CA-3 · cada entrada pagina o nueva de mapa-url.json tiene rutas.en y rutas.fr iguales a la tabla de §3.2; con copias malas falla la construcción: sin rutas.fr, con una ruta repetida, con una ruta igual a una ruta del mapa, con /en/Rooms/, con rutas en una 301 y con idioma "es"', () => {
  const mapa = leerMapa();
  const paginas = mapa.filter((e) => e.accion === 'pagina' || e.accion === 'nueva');
  assert.equal(paginas.length, 27);
  for (const e of paginas) {
    const fila = TABLA.find((f) => f.es === e.ruta);
    assert.ok(fila, `${e.ruta}: no está en la tabla de §3.2`);
    assert.deepEqual(e.rutas, { en: fila.en, fr: fila.fr }, `${e.ruta}: rutas`);
  }
  const entrada = (m, ruta) => m.find((e) => e.ruta === ruta);
  const casos = [
    ['sin rutas.fr', (m) => { delete entrada(m, '/tu-habitacion/').rutas.fr; }, /rutas\.fr|\bfr\b/],
    ['con una ruta repetida', (m) => { entrada(m, '/entorno/').rutas.en = '/en/rooms/'; }, /\/en\/rooms\//],
    // ninguna ruta vieja empieza por /en/: se añade una 301 de prueba que choca con una ruta inglesa
    ['con una ruta igual a una ruta del mapa', (m) => { m.push({ ruta: '/en/rooms/', accion: '301', destino: '/tu-habitacion/', spec: '004', nota: 'prueba' }); }, /\/en\/rooms\//],
    ['con /en/Rooms/', (m) => { entrada(m, '/tu-habitacion/').rutas.en = '/en/Rooms/'; }, /\/en\/Rooms\//],
    ['con rutas en una 301', (m) => { entrada(m, '/inicio/').rutas = { en: '/en/inicio/', fr: '/fr/inicio/' }; }, /\/inicio\/[\s\S]*rutas|rutas[\s\S]*\/inicio\//],
    ['con idioma "es"', (m) => { entrada(m, '/home/').idioma = 'es'; }, /idioma/],
  ];
  for (const [que, cambiar, re] of casos) {
    const dir = copiaTemporal();
    cambiarJSON('datos/mapa-url.json', cambiar, dir);
    const r = construir(dir);
    assert.equal(r.ok, false, `${que}: debería fallar`);
    assert.match(r.salida, re, `${que}: el error lo nombra`);
  }
});

test('004 CA-4 · las siete inglesas de 2020 son 301 con idioma "en" y el destino de §3.2, y no queda ninguna pendiente; con el inglés activo (textoHtaccess y textoRedirects), .htaccess tiene 33 RedirectMatch 301 y _redirects 64 líneas 301, y /sourrandings/ y /sourrandings van a /en/surroundings/ en los dos', async () => {
  const mapa = leerMapa();
  assert.deepEqual(mapa.filter((e) => e.accion === 'pendiente').map((e) => e.ruta), []);
  for (const [ruta, destino] of INGLESAS_2020) {
    const e = mapa.find((x) => x.ruta === ruta);
    assert.deepEqual([e.accion, e.destino, e.idioma], ['301', destino, 'en'], ruta);
  }
  // T04: textoHtaccess(mapa, idiomas) y textoRedirects(mapa, idiomas), con idiomas el de idiomas.json
  const { textoHtaccess, textoRedirects } = await import(lib('mapa-url.mjs'));
  const idiomas = structuredClone(IDIOMAS_SPEC);   // el inglés activo
  const lineas = (t) => t.split(/\r?\n/).filter((l) => l.trim() && !l.startsWith('#'));
  const htaccess = lineas(textoHtaccess(mapa, idiomas)).filter((l) => l.startsWith('RedirectMatch'));
  const redirects = lineas(textoRedirects(mapa, idiomas));
  assert.equal(htaccess.filter((l) => l.startsWith('RedirectMatch 301 ')).length, 33, '.htaccess: 33 RedirectMatch 301');
  assert.equal(htaccess.length, 33, '.htaccess: ningún 302 con el inglés activo');
  assert.equal(redirects.filter((l) => l.endsWith(' 301')).length, 64, '_redirects: 64 líneas 301');
  assert.equal(redirects.length, 64, '_redirects: ningún 302 con el inglés activo');
  for (const [ruta, , en] of INGLESAS_2020) {
    assert.ok(htaccess.includes(`RedirectMatch 301 ^${ruta.replace(/\/$/, '')}/?$ ${en}`), `.htaccess: ${ruta} → ${en}`);
    for (const forma of [ruta, ruta.replace(/\/$/, '')]) assert.ok(redirects.includes(`${forma} ${en} 301`), `_redirects: ${forma} → ${en}`);
  }
  assert.ok(redirects.includes('/sourrandings/ /en/surroundings/ 301') && redirects.includes('/sourrandings /en/surroundings/ 301'));
});

test('004 CA-5 · (redirecciones) con el inglés inactivo, .htaccess tiene 25 RedirectMatch 301 y 8 RedirectMatch 302, y _redirects 48 líneas 301 y 16 302; /sourrandings/ va con 302 a /entorno/ y /home/ a /', async () => {
  const mapa = leerMapa();
  // T04: textoHtaccess(mapa, idiomas) y textoRedirects(mapa, idiomas)
  const { textoHtaccess, textoRedirects } = await import(lib('mapa-url.mjs'));
  const idiomas = structuredClone(IDIOMAS_SPEC);
  idiomas.en.activo = false;
  const lineas = (t) => t.split(/\r?\n/).filter((l) => l.trim() && !l.startsWith('#'));
  const htaccess = lineas(textoHtaccess(mapa, idiomas)).filter((l) => l.startsWith('RedirectMatch'));
  const redirects = lineas(textoRedirects(mapa, idiomas));
  assert.equal(htaccess.filter((l) => l.startsWith('RedirectMatch 301 ')).length, 25, '.htaccess: 25 RedirectMatch 301');
  assert.equal(htaccess.filter((l) => l.startsWith('RedirectMatch 302 ')).length, 8, '.htaccess: 8 RedirectMatch 302');
  assert.equal(redirects.filter((l) => l.endsWith(' 301')).length, 48, '_redirects: 48 líneas 301');
  assert.equal(redirects.filter((l) => l.endsWith(' 302')).length, 16, '_redirects: 16 líneas 302');
  for (const [ruta, destino] of INGLESAS_2020) {
    assert.ok(htaccess.includes(`RedirectMatch 302 ^${ruta.replace(/\/$/, '')}/?$ ${destino}`), `.htaccess: ${ruta} → ${destino} (302)`);
    for (const forma of [ruta, ruta.replace(/\/$/, '')]) assert.ok(redirects.includes(`${forma} ${destino} 302`), `_redirects: ${forma} → ${destino} (302)`);
  }
  assert.ok(htaccess.includes('RedirectMatch 302 ^/sourrandings/?$ /entorno/'));
  assert.ok(htaccess.includes('RedirectMatch 302 ^/home/?$ /'));
});

test('D-028 · /manjares-gallegos/ y sus rutas inglesa y francesa son 301 a /desayunos-artesanos/ (con idioma en y fr); con los dos idiomas activos van a /en/breakfast/ y /fr/petit-dejeuner/, y con el inglés inactivo la inglesa va con 302 a /desayunos-artesanos/', async () => {
  const mapa = leerMapa();
  const QUITADAS = [
    ['/manjares-gallegos/', undefined, '/desayunos-artesanos/'],
    ['/en/galician-produce/', 'en', '/en/breakfast/'],
    ['/fr/produits-galiciens/', 'fr', '/fr/petit-dejeuner/'],
  ];
  for (const [ruta, idioma] of QUITADAS) {
    const e = mapa.find((x) => x.ruta === ruta);
    assert.ok(e, `falta ${ruta}`);
    assert.deepEqual([e.accion, e.destino, e.idioma, 'rutas' in e], ['301', '/desayunos-artesanos/', idioma, false], ruta);
  }
  assert.ok(!mapa.some((e) => e.rutas && Object.values(e.rutas).some((r) => r === '/en/galician-produce/' || r === '/fr/produits-galiciens/')), 'ninguna página lleva ya esas rutas');
  const { textoHtaccess, textoRedirects } = await import(lib('mapa-url.mjs'));
  const lineas = (t) => t.split(/\r?\n/).filter((l) => l.trim() && !l.startsWith('#'));
  const activos = structuredClone(IDIOMAS_SPEC);
  for (const [ruta, , a] of QUITADAS) {
    assert.ok(lineas(textoHtaccess(mapa, activos)).includes(`RedirectMatch 301 ^${ruta.replace(/\/$/, '')}/?$ ${a}`), `.htaccess: ${ruta} → ${a}`);
    for (const forma of [ruta, ruta.replace(/\/$/, '')]) assert.ok(lineas(textoRedirects(mapa, activos)).includes(`${forma} ${a} 301`), `_redirects: ${forma} → ${a}`);
  }
  const sinIngles = structuredClone(IDIOMAS_SPEC);
  sinIngles.en.activo = false;
  assert.ok(lineas(textoHtaccess(mapa, sinIngles)).includes('RedirectMatch 302 ^/en/galician-produce/?$ /desayunos-artesanos/'));
  assert.ok(lineas(textoRedirects(mapa, sinIngles)).includes('/en/galician-produce/ /desayunos-artesanos/ 302'));
  assert.ok(lineas(textoHtaccess(mapa, sinIngles)).includes('RedirectMatch 301 ^/fr/produits-galiciens/?$ /fr/petit-dejeuner/'));
});

test('004 §3.2 · mapa-url.json: 60 entradas (33 301, 23 pagina, 4 nueva) y ninguna pendiente; los _redirects y .htaccess construidos, con las cuentas de su idioma inglés: inactivo, 25 RedirectMatch 301 + 8 302 y 48 + 16 líneas; activo, 33 y 64, sin 302 (con la 004 y D-028)', () => {
  const mapa = leerMapa();
  const cuenta = (a) => mapa.filter((e) => e.accion === a).length;
  assert.equal(mapa.length, 60);
  assert.deepEqual({ r301: cuenta('301'), pagina: cuenta('pagina'), nueva: cuenta('nueva'), pendiente: cuenta('pendiente') }, { r301: 33, pagina: 23, nueva: 4, pendiente: 0 });
  const enActivo = leerJSON('datos/idiomas.json').en.activo === true;
  const lineasDe = (rel) => leer(rel).split(/\r?\n/).filter((l) => l.trim() && !l.startsWith('#'));
  const htaccess = lineasDe('.htaccess').filter((l) => l.startsWith('RedirectMatch'));
  const redirects = lineasDe('_redirects');
  const n = (lista, re) => lista.filter((l) => re.test(l)).length;
  assert.deepEqual([n(htaccess, /^RedirectMatch 301 /), n(htaccess, /^RedirectMatch 302 /)], enActivo ? [33, 0] : [25, 8], '.htaccess');
  assert.deepEqual([n(redirects, / 301$/), n(redirects, / 302$/)], enActivo ? [64, 0] : [48, 16], '_redirects');
});

// T05 · el orden de los pasos y los huecos {{v}}
/* El castellano no cambia con el orden nuevo (§3.3, punto 2) ni con los
   huecos {{v:…}} (punto 5): una copia construida da cada .html igual que el de
   HEAD, sin los ?v=, y sin ningún {{v en la salida. Compara con HEAD, así que
   solo vale con el contenido como en HEAD: si hay fuentes (.src.html,
   parciales/, datos/ o img/) cambiadas sin commitear, se salta y dice cuáles.
   Un cambio solo del código de la construcción (construir.mjs, scripts/lib/)
   sí lo mira: es lo que guarda. Una tarea que cambie a propósito el HTML
   castellano (T06: los atributos nuevos de <html>) cambia esta prueba: T06
   los quita de las dos al comparar (data-raiz-idioma y data-ruta-*; los mira
   CA-9). */
const sinVersion = (html) => html.replace(/\r\n/g, '\n').replace(/\?v=[0-9a-z]+/gi, '')
  .replace(/<html\b[^>]*>/i, (m) => m.replace(/\sdata-(?:raiz-idioma|ruta-[a-z]+)="[^"]*"/g, ''));
function gitEnRaiz(...args) {
  const r = spawnSync('git', args, { cwd: RAIZ, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return { ok: r.status === 0, salida: String(r.stdout || '') };
}
test('004 §3.3.2 · el castellano sale igual con el orden nuevo', (t) => {
  if (!gitEnRaiz('rev-parse', '--verify', 'HEAD').ok) return t.skip('sin git: no hay HEAD con el que comparar');
  const cambiadas = gitEnRaiz('status', '--porcelain', '--untracked-files=all', '--', ':(glob)**/*.src.html', 'parciales', 'datos', 'img').salida.trim();
  if (cambiadas) return t.skip(`fuentes cambiadas sin commitear (el castellano puede cambiar a propósito):\n${cambiadas}`);
  const dir = copiaTemporal();
  const { ok, salida } = construir(dir);
  assert.ok(ok, salida);
  const paginas = paginasGeneradas(dir).filter((rel) => idiomaDe(rel) === 'es');
  assert.ok(paginas.length >= 28, `solo ${paginas.length} páginas castellanas`);
  const distintas = [];
  for (const rel of paginas) {
    const nueva = sinVersion(leer(rel, dir));
    assert.doesNotMatch(nueva, /\{\{v\b/, `${rel}: queda un hueco {{v…}} sin rellenar`);
    const antes = gitEnRaiz('show', `HEAD:${rel}`);
    if (!antes.ok) { distintas.push(`${rel}: no está en HEAD`); continue; }
    const vieja = sinVersion(antes.salida);
    if (nueva === vieja) continue;
    const a = vieja.split('\n'), b = nueva.split('\n');
    let i = b.findIndex((l, k) => l !== a[k]);
    if (i < 0) i = b.length;   // la nueva es la vieja recortada
    // el trozo de la línea donde empiezan a diferir (las líneas generadas son largas)
    const x = a[i] ?? '', y = b[i] ?? '';
    let j = 0;
    while (j < x.length && x[j] === y[j]) j++;
    const trozo = (s) => (s ? '…' + s.slice(Math.max(0, j - 60), j + 80) + '…' : '(nada)');
    distintas.push(`${rel}, l. ${i + 1}:\n      HEAD:  ${trozo(a[i])}\n      ahora: ${trozo(b[i])}`);
  }
  assert.deepEqual(distintas, [], `el castellano ha cambiado:\n  ${distintas.join('\n  ')}`);
});

// T06 · la salida en /en/ y /fr/
test('004 CA-2 · (pseudo) con los dos idiomas activos, la construcción saca 27 páginas en en/ y 27 en fr/, justo en sus rutas de §3.2, y ninguna más en esas carpetas', () => {
  comprobarCA2(conPseudo());
});

test('004 CA-9 · (pseudo) <html> lleva lang, data-raiz, data-raiz-idioma y data-ruta-reservas, -cookies y -confirmacion de su idioma; en/ y fr/ con og:locale de su idioma, og:locale:alternate de los otros dos y noindex,nofollow; en castellano, data-raiz-idioma igual que data-raiz y data-ruta-reservas reserva-aqui/', () => {
  const dir = conPseudo();
  const RESERVAS = { es: 'reserva-aqui/', en: 'book/', fr: 'reserver/' };
  const COOKIES = { es: 'cookies/', en: 'cookies/', fr: 'cookies/' };
  for (const fila of TABLA) {
    for (const i of IDIOMAS) {
      const rel = salidaDe(fila[i]);
      const html = leer(rel, dir);
      const a = atrsHtml(html);
      const arriba = rel.split('/').length - 1;                       // carpetas hasta la raíz de la web
      const raiz = arriba ? '../'.repeat(arriba) : './';
      const raizIdioma = i === 'es' ? raiz : (arriba === 1 ? './' : '../');
      assert.deepEqual(
        [a.lang, a['data-raiz'], a['data-raiz-idioma'], a['data-ruta-reservas'], a['data-ruta-cookies'], a['data-ruta-confirmacion']],
        [LANG[i], raiz, raizIdioma, RESERVAS[i], COOKIES[i], 'confirmacion.html'], `${rel}: <html>`);
      assert.deepEqual(metaProp(html, 'og:locale'), [OG[i]], `${rel}: og:locale`);
      assert.deepEqual(metaProp(html, 'og:locale:alternate').sort(), IDIOMAS.filter((x) => x !== i).map((x) => OG[x]).sort(), `${rel}: og:locale:alternate`);
      assert.deepEqual(metaNombre(html, 'robots'), ['noindex,nofollow'], `${rel}: robots`);
    }
  }
});

test('004 CA-10 · (pseudo) hreflang: cada página de los tres idiomas, salvo las tres confirmacion.html y la 404, tiene un alternate para es, en, fr y x-default, relativos, y cada uno va a la página equivalente de §3.2 (x-default a la castellana); las confirmacion.html y la 404, ninguno', () => {
  const dir = conPseudo();
  for (const fila of TABLA) {
    for (const i of IDIOMAS) {
      const rel = salidaDe(fila[i]);
      const alt = hreflangs(leer(rel, dir));
      if (esConfirmacion(fila)) { assert.deepEqual(alt, [], `${rel}: sin hreflang`); continue; }
      assert.deepEqual(alt.map((x) => x.hreflang).sort(), ['en', 'es', 'fr', 'x-default'], `${rel}: hreflang`);
      for (const x of alt) {
        assert.ok(!EXTERNO.test(x.href) && !x.href.startsWith('/'), `${rel}: ${x.hreflang} relativo (${x.href})`);
        const destino = fila[x.hreflang === 'x-default' ? 'es' : x.hreflang];
        assert.equal(resolver(rel, x.href).ruta, destino, `${rel}: ${x.hreflang} → ${destino}`);
      }
    }
  }
  assert.deepEqual(hreflangs(leer('404.html', dir)), [], '404.html: sin hreflang');
});

test('004 CA-11 · (pseudo) en en/ todo <a href> a una página de la web va a una ruta /en/… (o a un ancla de /en/), salvo el selector, la nota de los legales y los hreflang; en fr/, lo mismo; toda ruta de CSS, JS, foto y marca existe; ningún enlace interno de los tres idiomas lleva a una 301', () => {
  comprobarCA11(conPseudo());
});

test('004 PD-6 · --pseudo falla si hay .git en la carpeta (carpeta, como en el repo, o fichero, como en un worktree) y no escribe nada; en el repo, también', () => {
  const huella = (dir) => ({ index: leer('index.html', dir), en: existe('en', dir), fr: existe('fr', dir), jsEn: existe('js/en.js', dir) });
  for (const [que, poner] of [
    ['.git carpeta', (dir) => fs.mkdirSync(path.join(dir, '.git'))],
    ['.git fichero', (dir) => fs.writeFileSync(path.join(dir, '.git'), 'gitdir: ../otro/.git/worktrees/prueba\n')],
  ]) {
    const dir = copiaTemporal();
    poner(dir);
    ponerIdiomas(dir, { en: true, fr: true });
    const antes = huella(dir);
    const r = construir(dir, ['--pseudo']);
    assert.equal(r.ok, false, `${que}: --pseudo debería fallar`);
    assert.match(r.salida, /\.git/, `${que}: el error dice por qué`);
    assert.deepEqual(huella(dir), antes, `${que}: no escribe nada`);
  }
  // en el repo (o el worktree) de verdad: falla antes de escribir
  const antes = huella(RAIZ);
  const r = construir(RAIZ, ['--pseudo']);
  assert.equal(r.ok, false, 'en el repo, --pseudo debería fallar');
  assert.deepEqual(huella(RAIZ), antes, 'en el repo, --pseudo no escribe nada');
});

// T07 · lo que no es un bloque: datos, wa.me, teléfono y el estricto
/* La copia con el diccionario completo (pseudo() escrito en traducciones/) y
   los dos idiomas activos, sin --pseudo: la base de CA-6 y CA-7. */
let completa;
const conDiccionarioCompleto = async () => {
  if (!completa) {
    const dir = copiaTemporal();
    await diccionarioPseudo(dir);
    ponerIdiomas(dir, { en: true, fr: true });
    const r = construir(dir);
    assert.ok(r.ok, 'con el diccionario completo, la copia debería construirse sin --pseudo:\n' + r.salida);
    completa = dir;
  }
  return completa;
};

test('004 CA-6 · estricto: en una copia sin --pseudo, con el diccionario completo de esa copia y después una frase nueva en una fuente, un alt nuevo, una clave nueva de t(), un corto nuevo en paginas.json, una frase nueva en una zona de habitaciones.json o un campo de texto nuevo en datos-tipos, la construcción falla, lista cada uno con el idioma, la página y el tipo, y no escribe nada', async () => {
  const base = await conDiccionarioCompleto();
  const FOTO = leerJSON('img/fotos/fotos.json')[0].nombre;
  const MAIN = '<main id="principal">';
  // T07: los nombres de los tipos en la lista (§3.3, punto 8: bloque, atributo, JSON, t())
  const casos = [
    ['una frase nueva en una fuente', 'Una frase nueva para probar el estricto.', /bloque/, /contact/,
      (dir) => meter('paginas/contactar.src.html', MAIN, '<p>Una frase nueva para probar el estricto.</p>', dir)],
    ['un alt nuevo', 'Un alt nuevo para probar el estricto', /atributo/, /contact/,
      (dir) => meter('paginas/contactar.src.html', MAIN, `<img data-foto="${FOTO}" alt="Un alt nuevo para probar el estricto">`, dir)],
    ['una clave nueva de t()', 'Una clave nueva de t() para probar el estricto', /t\(\)/, /comun\.js/,
      (dir) => fs.appendFileSync(path.join(dir, 'js', 'comun.js'), "\nfunction pruebaEstricto(t) { return t('Una clave nueva de t() para probar el estricto'); }\n")],
    ['un corto nuevo en paginas.json', 'Corto nuevo de prueba', /bloque/, /index\.html|\//,
      (dir) => cambiarJSON('datos/paginas.json', (p) => { p.grupos[0].paginas[0].corto = 'Corto nuevo de prueba'; }, dir)],
    ['una frase nueva en una zona de habitaciones.json', 'Una frase nueva en una zona del plano', /bloque|JSON/i, /index\.html|tu-habitacion|rooms|\//,
      (dir) => cambiarJSON('datos/habitaciones.json', (h) => { Object.values(h.zonas).find((z) => typeof z.frase === 'string' && z.frase).frase = 'Una frase nueva en una zona del plano'; }, dir)],
  ];
  for (const [que, clave, tipo, pagina, cambiar] of casos) {
    const dir = copiaTemporal(base);
    cambiar(dir);
    const antes = leer('index.html', dir);
    fs.rmSync(path.join(dir, 'en'), { recursive: true, force: true });
    const r = construir(dir);
    assert.equal(r.ok, false, `${que}: debería fallar`);
    const lineas = r.salida.split('\n').filter((l) => l.includes(clave.slice(0, 30)));
    for (const i of OTROS) assert.ok(lineas.some((l) => new RegExp(`\\b${i}\\b`).test(l)), `${que}: lista la clave en ${i}`);
    assert.ok(lineas.some((l) => tipo.test(l) && pagina.test(l)), `${que}: con la página y el tipo\n${lineas.join('\n')}`);
    assert.equal(leer('index.html', dir), antes, `${que}: no reescribe index.html`);
    assert.ok(!existe('en', dir), `${que}: no escribe en/`);
  }
  // un campo de texto nuevo en datos-tipos, que no está en la lista de §3.3, punto 4: falla con su campo
  const dir = copiaTemporal(base);
  cambiarJSON('datos/habitaciones.json', (h) => { h.tipos.clasica.descripcion = 'Un campo de texto nuevo'; }, dir);
  const r = construir(dir);
  assert.equal(r.ok, false, 'un campo nuevo en datos-tipos: debería fallar');
  assert.match(r.salida, /datos-tipos[\s\S]*descripcion|descripcion[\s\S]*datos-tipos/, 'el error nombra el campo y el JSON');
});

test('004 CA-7 · (build) en una copia, cada traducción mala metida en el diccionario hace fallar la construcción, que dice la clave y el idioma: vacía, igual a la clave, con un <a2> de más, sin el <a1>, con <a1 href="x">, con <script>, sin el {{casa.piscina.corta}} de la clave, con un {n} de más, con los {{v}} del mapa cambiados de orden, con «25 €» y, en francés, «Bonjour !» con espacio normal; «EXTÉRIEUR» no hace fallar nada', async () => {
  const base = await conDiccionarioCompleto();
  const dic = { en: leerJSON('traducciones/en.json', base), fr: leerJSON('traducciones/fr.json', base) };
  const pseudo = await pseudoDe();
  const buscar = (re, no) => {
    const k = Object.keys(dic.en).find((x) => re.test(x) && !(no && no.test(x)));
    assert.ok(k, `ninguna clave del diccionario cumple ${re}`);
    return k;
  };
  const simple = buscar(/^[^<{]{12,}$/);                                 // sin marcas ni huecos
  const conA1 = buscar(/<a1>/, /<a2>|\{/);
  const piscina = 'Piscina de agua salada, {{casa.piscina.corta}}';
  assert.ok(piscina in dic.en, `falta la clave «${piscina}»`);
  const conN = buscar(/\{n\}/);
  const conDosV = buscar(/\{\{v\}\}[\s\S]*\{\{v\}\}/);
  // T03: cómo se escribe un {{v}} fuera de orden lo fija comprobar(); si en la
  // traducción los {{v}} van numerados ({{v:1}}, {{v:2}}), así se cambian de orden
  const vAlReves = (t) => { const n = t.split('{{v}}').length - 1; let i = 0; return t.replace(/\{\{v\}\}/g, () => `{{v:${n - i++}}}`); };
  const casos = [
    ['vacía', 'en', simple, ''],
    ['igual a la clave', 'en', simple, simple],
    ['con un <a2> de más', 'en', conA1, pseudo(conA1, 'en') + ' <a2>más</a2>'],
    ['sin el <a1>', 'en', conA1, pseudo(conA1, 'en').replace(/<\/?a1>/g, '')],
    ['con <a1 href="x">', 'en', conA1, pseudo(conA1, 'en').replace('<a1>', '<a1 href="x">')],
    ['con <script>', 'en', simple, pseudo(simple, 'en') + '<script>alert(1)</script>'],
    ['sin el {{casa.piscina.corta}}', 'en', piscina, 'Saltwater pool'],
    ['con un {n} de más', 'en', conN, pseudo(conN, 'en') + ' {n}'],
    ['con los {{v}} cambiados de orden', 'en', conDosV, vAlReves(pseudo(conDosV, 'en'))],
    ['con «25 €»', 'en', simple, pseudo(simple, 'en') + ' 25 €'],
    ['en francés, «Bonjour !» con espacio normal', 'fr', simple, 'Bonjour !'],
  ];
  for (const [que, idioma, clave, traduccion] of casos) {
    const dir = copiaTemporal(base);
    cambiarJSON(`traducciones/${idioma}.json`, (d) => { d[clave] = traduccion; }, dir);
    const r = construir(dir);
    assert.equal(r.ok, false, `${que}: debería fallar`);
    const lineas = r.salida.split('\n').filter((l) => l.includes(clave.slice(0, 30)));
    assert.ok(lineas.some((l) => new RegExp(`\\b${idioma}\\b`).test(l)), `${que}: dice la clave y el idioma\n${r.salida.slice(0, 2000)}`);
  }
  const dir = copiaTemporal(base);
  cambiarJSON('traducciones/fr.json', (d) => { d[simple] = 'EXTÉRIEUR'; }, dir);
  const r = construir(dir);
  assert.ok(r.ok, '«EXTÉRIEUR» no es un importe en euros:\n' + r.salida);
});

test('004 CA-12 · (páginas, pseudo) en en/ y fr/, cada «698 148 323» visible lleva «+34 » delante, una sola vez; los tel: son los mismos que en su página castellana', () => {
  const dir = conPseudo();
  for (const fila of TABLA) {
    const telEs = enlacesDe(leer(salidaDe(fila.es), dir)).map((t) => t.atrs.href).filter((h) => h.startsWith('tel:'));
    for (const i of OTROS) {
      const rel = salidaDe(fila[i]);
      const html = leer(rel, dir);
      const texto = plano(html);   // también el texto oculto (.vh): se lee en voz alta
      for (const m of texto.matchAll(/698 148 323/g)) {
        const antes = texto.slice(Math.max(0, m.index - 8), m.index);
        assert.ok(antes.endsWith('+34 ') && !antes.endsWith('+34 +34 '), `${rel}: «${antes}698 148 323» sin «+34 » (o con dos)`);
      }
      assert.deepEqual(enlacesDe(html).map((t) => t.atrs.href).filter((h) => h.startsWith('tel:')), telEs, `${rel}: los tel: no cambian`);
    }
  }
});

test('004 CA-13 · (pseudo) el enlace de WhatsApp de la Casa Pequena, en /en/casa-pequena/ y donde salga, lleva un text= que, descodificado, es la traducción del castellano; en francés, lo mismo', async () => {
  const dir = conPseudo();
  const pseudo = await pseudoDe();
  const textosWA = (html) => enlacesDe(html).map((t) => t.atrs.href).filter((h) => /^https:\/\/wa\.me\//.test(h) && /[?&](?:amp;)?text=/.test(h))
    .map((h) => new URL(h.replace(/&amp;/g, '&')).searchParams.get('text'));
  let vistos = 0;
  for (const fila of TABLA) {
    const es = textosWA(leer(salidaDe(fila.es), dir));
    for (const i of OTROS) {
      const otros = textosWA(leer(salidaDe(fila[i]), dir));
      assert.deepEqual(otros, es.map((t) => pseudo(espacios(t), i)), `${fila[i]}: text= de wa.me`);
      vistos += otros.length;
    }
  }
  assert.ok(textosWA(leer('en/casa-pequena/index.html', dir)).length > 0, '/en/casa-pequena/ lleva el enlace de WhatsApp con text=');
  assert.ok(vistos >= 2);
});

test('004 CA-15 · (pseudo) datos estructurados: en /en/ el LodgingBusiness tiene la description y los cuatro amenityFeature traducidos y el mismo name, address, telephone y geo; en /en/pazo-de-oca/ el TouristAttraction tiene la description traducida y el mismo name; en francés, lo mismo', async () => {
  const dir = conPseudo();
  const pseudo = await pseudoDe();
  const esL = ldDeTipo(leer('index.html', dir), 'LodgingBusiness');
  const esT = ldDeTipo(leer('pazo-de-oca-v2/index.html', dir), 'TouristAttraction');
  assert.equal(esL.amenityFeature.length, 4);
  for (const i of OTROS) {
    const l = ldDeTipo(leer(`${i}/index.html`, dir), 'LodgingBusiness');
    assert.equal(l.description, pseudo(espacios(esL.description), i), `/${i}/: description`);
    assert.deepEqual(l.amenityFeature.map((a) => a.name), esL.amenityFeature.map((a) => pseudo(espacios(a.name), i)), `/${i}/: amenityFeature`);
    for (const k of ['name', 'address', 'telephone', 'geo']) assert.deepEqual(l[k], esL[k], `/${i}/: ${k}`);
    assert.ok(!('inLanguage' in l), `/${i}/: sin inLanguage`);
    const t = ldDeTipo(leer(salidaDe(TABLA.find((f) => f.es === '/pazo-de-oca-v2/')[i]), dir), 'TouristAttraction');
    assert.equal(t.description, pseudo(espacios(esT.description), i), `/${i}/pazo-de-oca/: description`);
    assert.equal(t.name, esT.name, `/${i}/pazo-de-oca/: name`);
  }
});

test('004 §3.4 · (build) sin --pseudo, una description traducida de menos de 70 o de más de 160 caracteres hace fallar la construcción, que dice la página, el idioma y cuántos tiene; 160 justos pasan; con --pseudo no se mira', async () => {
  const base = await conDiccionarioCompleto();
  const clave = espacios(descripcionDe(leer('contactar/index.html', base)));
  assert.ok(clave in leerJSON('traducciones/en.json', base), `la description de /contactar/ es una clave («${clave}»)`);
  const conDescripcion = (texto, args = []) => {
    const dir = copiaTemporal(base);
    cambiarJSON('traducciones/en.json', (d) => { d[clave] = texto; }, dir);
    return construir(dir, args);
  };
  for (const texto of ['Call or WhatsApp us.', 'Contact us. '.repeat(14).trim()]) {
    const r = conDescripcion(texto);
    assert.equal(r.ok, false, `${[...texto].length} caracteres: debería fallar`);
    assert.match(r.salida, new RegExp(`en/contact/index\\.html[^\\n]*\\ben\\b[^\\n]*${[...texto].length} caracteres`), r.salida.slice(0, 1500));
  }
  const justa = 'x'.repeat(151) + ' Contact.';
  assert.equal([...justa].length, 160);
  assert.ok(conDescripcion(justa).ok, '160 caracteres pasan');
  const p = conDescripcion('Call or WhatsApp us.', ['--pseudo']);
  assert.ok(p.ok, 'con --pseudo no se mira:\n' + p.salida);
});

// T08 · el JS en inglés y francés
test('004 CA-12 · (js/en.js y js/fr.js, pseudo) cada «698 148 323» de sus valores lleva «+34 » delante, una sola vez', () => {
  const dir = conPseudo();
  for (const i of OTROS) {
    const ctx = { window: {} };
    vm.runInNewContext(leer(`js/${i}.js`, dir), ctx);
    for (const v of Object.values(ctx.window.CASAL_T)) {
      const texto = espacios(desentidades(String(v)));
      for (const m of texto.matchAll(/698 148 323/g)) {
        const antes = texto.slice(Math.max(0, m.index - 8), m.index);
        assert.ok(antes.endsWith('+34 ') && !antes.endsWith('+34 +34 '), `js/${i}.js: «${texto}»`);
      }
    }
  }
});

test('004 CA-14 · (build, pseudo) fechas: el pie de foto de la piscina y la lista de la finca de /en/ y /fr/ dicen lo que da Intl (en-GB, fr) con las fechas de casa.json, y con casa.json a 05-15 cambian sin tocar el diccionario; las temporadas, con «April» y «October» en mayúscula en /en/ y en minúscula en /fr/, y lo mismo en js/en.js y js/fr.js; con una traducción francesa de «de {desde} a {hasta}» escrita a mano, «avril à octobre» y ninguna página de fr/ con «de avril», «de août» ni «de octobre»', async () => {
  // T08: con --pseudo (tasks.md, «build, pseudo»): lo que no está en el diccionario lo
  // rellena pseudo(), y lo que se escribe a mano en traducciones/ manda sobre él
  const dir = sinDiccionario(copiaTemporal());
  ponerIdiomas(dir, { en: true, fr: true });
  const diccionario = () => Object.fromEntries(OTROS.map((i) => [i, existe(`traducciones/${i}.json`, dir) ? leer(`traducciones/${i}.json`, dir) : null]));
  const comprobarPiscina = (que) => {
    const r = construir(dir, ['--pseudo']);
    assert.ok(r.ok, `${que}: debería construirse con --pseudo:\n${r.salida}`);
    const casa = leerJSON('datos/casa.json', dir);
    for (const i of OTROS) {
      const texto = plano(leer(`${i}/index.html`, dir));
      for (const f of [piscinaCorta(casa, LANG[i]), piscinaLarga(casa, LANG[i])]) assert.ok(texto.includes(espacios(f)), `${que}: /${i}/ dice «${f}»`);
    }
  };
  comprobarPiscina(`piscina ${leerJSON('datos/casa.json', dir).piscina.desde}`);
  const dic = diccionario();
  cambiarJSON('datos/casa.json', (c) => { c.piscina.desde = '05-15'; }, dir);
  comprobarPiscina('piscina 05-15');
  assert.deepEqual(diccionario(), dic, 'el diccionario no se toca');
  // temporadas (PD-11): el mes con mayúscula en inglés y en minúscula en francés, dentro
  // de la frase de la temporada (la traducción de la clave, aquí la de pseudo(), con los meses)
  const pseudo = await pseudoDe();
  const { habitaciones } = leerJSON('datos/casa.json', dir).temporadas;
  const meses = (i) => [habitaciones.desde, habitaciones.hasta].map(MESES(LANG[i]));
  const temporada = (i, [desde, hasta]) => pseudo('de {desde} a {hasta}', i).replace('{desde}', desde).replace('{hasta}', hasta);
  const enMeses = meses('en');
  assert.ok(enMeses.every((m) => /^\p{Lu}/u.test(m)), `Intl en-GB da los meses con mayúscula (${enMeses})`);
  assert.ok(plano(leer('en/index.html', dir)).includes(temporada('en', enMeses)), `/en/: «${temporada('en', enMeses)}»`);
  const frMeses = meses('fr').map((m) => m.toLocaleLowerCase('fr'));
  assert.ok(plano(leer('fr/index.html', dir)).includes(temporada('fr', frMeses)), `/fr/: «${temporada('fr', frMeses)}», en minúscula`);
  // el JS dice lo mismo que la página (003 CA-30): mesesLargos() de js/fechas.js con el
  // t() de js/comun.js y el diccionario de js/<idioma>.js
  const delJS = (i) => {
    const ctx = { window: {} };
    vm.runInNewContext(leer(`js/${i}.js`, dir), ctx);
    const dicT = ctx.window.CASAL_T;
    ctx.window.CASAL = { t: (k, h) => (Object.hasOwn(dicT, k) ? dicT[k] : k).replace(/\{([A-Za-z0-9_]+)\}/g, (m, x) => (Object.hasOwn(h, x) ? String(h[x]) : m)) };
    vm.runInNewContext(leer('js/fechas.js', dir), ctx);
    return ctx.window.CASALfechas.mesesLargos(habitaciones, LANG[i]);
  };
  assert.equal(delJS('en'), temporada('en', enMeses), 'js/en.js: la misma frase que /en/');
  assert.equal(delJS('fr'), temporada('fr', frMeses), 'js/fr.js: la misma frase que /fr/');
  // con la traducción francesa de la clave escrita a mano (§3.9: sin «de» delante del mes)
  escribirJSON('traducciones/fr.json', { 'de {desde} a {hasta}': '{desde} à {hasta}' }, dir);
  const r = construir(dir, ['--pseudo']);
  assert.ok(r.ok, r.salida);
  const [desde, hasta] = frMeses;
  assert.ok(plano(leer('fr/index.html', dir)).includes(`${desde} à ${hasta}`), `/fr/: «${desde} à ${hasta}»`);
  assert.equal(delJS('fr'), `${desde} à ${hasta}`, 'js/fr.js: la traducción escrita a mano');
  for (const rel of htmlBajo(dir, 'fr')) assert.doesNotMatch(plano(leer(rel, dir)), /\bde (?:avril|août|octobre)\b/, rel);
});

test('004 CA-20 · (pseudo) js/en.js y js/fr.js tienen todas las claves de t() de los demás js/*.js y ninguna más; las páginas de en/ cargan js/en.js antes de js/comun.js y las de fr/ js/fr.js, con ?v=, también las dos confirmacion.html; las castellanas no cargan ninguno; scripts/cadenas.mjs sigue en verde', () => {
  const dir = conPseudo();
  const claves = new Set();
  for (const f of fs.readdirSync(path.join(dir, 'js')).filter((x) => x.endsWith('.js') && x !== 'en.js' && x !== 'fr.js')) {
    for (const l of literales(leer(`js/${f}`, dir).replace(/\r\n/g, '\n'))) if (l.enT) claves.add(l.valor);
  }
  assert.ok(claves.size > 100, `recoge de verdad las claves de t() (${claves.size})`);
  for (const i of OTROS) {
    const ctx = { window: {} };
    vm.runInNewContext(leer(`js/${i}.js`, dir), ctx);
    assert.deepEqual(Object.keys(ctx.window.CASAL_T).sort(), [...claves].sort(), `js/${i}.js: las claves de t()`);
  }
  for (const rel of paginasGeneradas(dir).filter((r) => r !== '404.html')) {
    const i = idiomaDe(rel);
    const s = scriptsDe(leer(rel, dir));
    const dic = s.filter((x) => /(?:^|\/)js\/(?:en|fr)\.js$/.test(x.src));
    if (i === 'es') { assert.deepEqual(dic, [], `${rel}: el castellano no carga ningún diccionario`); continue; }
    assert.equal(dic.length, 1, `${rel}: un diccionario`);
    assert.ok(dic[0].src.endsWith(`js/${i}.js`) && dic[0].conV, `${rel}: js/${i}.js con ?v=`);
    const iDic = s.findIndex((x) => x.src.endsWith(`js/${i}.js`));
    const iComun = s.findIndex((x) => x.src.endsWith('js/comun.js'));
    assert.ok(iComun > iDic, `${rel}: js/${i}.js antes de js/comun.js`);
  }
  const r = comprobarCadenas(dir);
  assert.deepEqual([r.errores, r.sinUso], [[], []], 'scripts/cadenas.mjs no lee js/en.js ni js/fr.js');
});

test('004 CA-21 · ninguna cadena de los js/*.js escritos a mano (ni de scripts/t-excepciones.json) es ni contiene <slug>/ o <slug>.html de una entrada pagina o nueva de mapa-url.json o de sus rutas; js/en.js y js/fr.js, fuera', () => {
  const mapa = leerMapa();
  const slugs = new Set();
  for (const e of mapa.filter((x) => x.accion === 'pagina' || x.accion === 'nueva')) {
    for (const ruta of [e.ruta, ...Object.values(e.rutas || {})]) {
      if (['/', '/en/', '/fr/'].includes(ruta)) continue;   // la portada no tiene slug (sus «en/» y «fr/» saldrían en cualquier cadena)
      const ultimo = ruta.split('/').filter(Boolean).pop();
      slugs.add(ruta.endsWith('/') ? `${ultimo}/` : ultimo);
    }
  }
  assert.ok(slugs.has('reserva-aqui/') && slugs.has('book/') && slugs.has('confirmacion.html'));
  const res = [...slugs].map((s) => [s, new RegExp(`(?:^|[^a-z0-9-])${s.replace(/[.]/g, '\\.')}`)]);
  const malas = [];
  for (const f of fs.readdirSync(path.join(RAIZ, 'js')).filter((x) => x.endsWith('.js') && x !== 'en.js' && x !== 'fr.js')) {
    for (const l of literales(leer(`js/${f}`).replace(/\r\n/g, '\n'))) {
      for (const parte of l.partes) for (const [s, re] of res) if (re.test(parte)) malas.push(`js/${f}:${l.linea}: «${s}» en ${JSON.stringify(parte).slice(0, 80)}`);
    }
  }
  const excepciones = [];
  const recoger = (x) => { if (typeof x === 'string') excepciones.push(x); else if (x && typeof x === 'object') Object.values(x).forEach(recoger); };
  const ex = leerJSON('scripts/t-excepciones.json');
  recoger(Object.fromEntries(Object.entries(ex).filter(([k]) => !k.startsWith('_'))));
  for (const x of excepciones) for (const [s, re] of res) if (re.test(x)) malas.push(`scripts/t-excepciones.json: «${s}» en ${JSON.stringify(x).slice(0, 80)}`);
  assert.deepEqual(malas, []);
});

test('004 PD-10 · (pseudo) en en/ y fr/, el <script defer> de js/en.js (o js/fr.js) va justo antes del de js/comun.js; una página que carga comun.js dos veces hace fallar la construcción', () => {
  const dir = conPseudo();
  for (const rel of [...htmlBajo(dir, 'en'), ...htmlBajo(dir, 'fr')]) {
    const s = scriptsDe(leer(rel, dir));
    const comun = s.map((x, k) => [x, k]).filter(([x]) => x.src.endsWith('js/comun.js'));
    assert.equal(comun.length, 1, `${rel}: comun.js una vez`);
    const previo = s[comun[0][1] - 1];
    assert.ok(previo && previo.src.endsWith(`js/${idiomaDe(rel)}.js`) && previo.defer, `${rel}: <script defer> de js/${idiomaDe(rel)}.js justo antes de comun.js`);
  }
  const doble = copiaTemporal();
  meter('paginas/contactar.src.html', '</main>', '\n<script defer src="{{raiz}}js/comun.js"></script>', doble);
  const r = construirPseudo(doble);
  assert.equal(r.ok, false, 'comun.js dos veces: debería fallar');
  assert.match(r.salida, /comun\.js/, 'el error nombra comun.js');
});

// T09 · selector, 404, legales y opiniones
/* T09: la nota de los legales sale como <p class="nota-idioma"> (sin
   data-solo-traducida, que la construcción quita, PD-7); el apartado
   «Idiomas» del aviso legal, como <section id="idiomas">. Si el marcado es
   otro, se cambian estas dos expresiones. */
const RE_NOTA = /<p class="nota-idioma"[^>]*>([\s\S]*?)<\/p>/g;
const RE_APARTADO_IDIOMAS = /<section\b[^>]*\bid="idiomas"[^>]*>[\s\S]*?<\/section>/;
const listaIdiomas = (lang, codigos) => (lang === 'es'
  ? new Intl.ListFormat('es', { type: 'conjunction' }).format(codigos.map((c) => ({ es: 'castellano', en: 'inglés', fr: 'francés' })[c]))
  : new Intl.ListFormat(lang, { type: 'conjunction' }).format(codigos.map((c) => new Intl.DisplayNames([lang], { type: 'language' }).of(c))));

test('004 CA-5 · (pseudo, solo fr activo) sin en/ ni js/en.js (se borran si estaban); ninguna página con enlace, hreflang ni og:locale:alternate en inglés; la 404 sin la línea inglesa; el aviso legal castellano dice «castellano y francés»; en.json sigue entero y ni la construcción ni verificar.mjs dan ninguna de sus claves por sobrante', () => {
  const dir = copiaTemporal();
  const usada = 'Piscina de agua salada, {{casa.piscina.corta}}';   // una clave de la portada
  escribirJSON('traducciones/en.json', { [usada]: 'Saltwater pool, {{casa.piscina.corta}}' }, dir);
  const enAntes = leer('traducciones/en.json', dir);
  assert.ok(construirPseudo(dir, { en: true, fr: true }).ok, 'primero, con los dos');
  assert.ok(existe('en/index.html', dir) && existe('js/en.js', dir));
  const r = construirPseudo(dir, { en: false, fr: true });
  assert.ok(r.ok, r.salida);
  assert.ok(!existe('en', dir) && !existe('js/en.js', dir), 'sin en/ ni js/en.js');
  for (const rel of paginasGeneradas(dir)) {
    const html = leer(rel, dir);
    for (const { atrs } of enlacesDe(html)) {
      assert.ok(!/^en\b/.test(atrs.hreflang || '') && !/^en\b/.test(atrs.lang || ''), `${rel}: enlace en inglés (${atrs.href})`);
      if (!EXTERNO.test(atrs.href) && !(rel === '404.html')) assert.ok(!resolver(rel, atrs.href).ruta.startsWith('/en/'), `${rel}: enlace a /en/ (${atrs.href})`);
    }
    assert.ok(!hreflangs(html).some((x) => x.hreflang === 'en'), `${rel}: hreflang en`);
    assert.ok(!metaProp(html, 'og:locale:alternate').includes('en_GB'), `${rel}: og:locale:alternate en_GB`);
  }
  const no404 = leer('404.html', dir);
  assert.doesNotMatch(no404, /data-idioma="en"|href="\/en\//, '404: sin la línea inglesa');
  assert.match(no404, /data-idioma="fr"/, '404: con la francesa');
  assert.ok(plano(leer('aviso-legal/index.html', dir)).includes(listaIdiomas('es', ['es', 'fr'])), 'aviso legal: «castellano y francés»');
  assert.equal(leer('traducciones/en.json', dir), enAntes, 'en.json sigue entero');
  assert.doesNotMatch(r.salida, /Saltwater pool/, 'la construcción no da por sobrante una clave del inglés inactivo');
  // T10: la sección 0 de verificar.mjs (--estaticas) falla con las claves que sobran; aquí no sale ninguna de en.json
  assert.doesNotMatch(ejecutar(dir, 'verificar.mjs', ['--estaticas']).salida, /Piscina de agua salada, \{\{casa/, 'verificar.mjs no da por sobrante la clave de en.json');
});

test('004 CA-16 · (pseudo) la portada de /en/ y la de /fr/ tienen debajo de las opiniones la línea de «traducidas» (§3.4); la castellana no, ni en la copia ni en el repo', async () => {
  const dir = conPseudo();
  const pseudo = await pseudoDe();
  const opiniones = (html) => plano((/<section class="opiniones[\s\S]*?<\/section>/.exec(html) || [''])[0]);
  for (const i of OTROS) assert.ok(opiniones(leer(`${i}/index.html`, dir)).includes(pseudo('Traducidas del castellano.', i)), `/${i}/: la línea de traducidas`);
  for (const d of [dir, RAIZ]) {
    const html = leer('index.html', d);
    assert.ok(!opiniones(html).includes('Traducidas del castellano') && !/data-solo-traducida/.test(html), `${d === RAIZ ? 'el repo' : 'la copia'}: la portada castellana no la lleva`);
  }
});

test('004 CA-17 · (pseudo) el selector va en la cabecera, el menú móvil y el pie de todas las páginas salvo las tres confirmacion.html y la 404; en cada una, ES · EN · FR en ese orden, el idioma propio en un span con aria-current="true" y los otros, enlaces a la página equivalente con hreflang y lang; los nombres ocultos llevan su lang; las etiquetas de los tres nav son «Idioma», «Idioma, en el menú» e «Idioma, en el pie», distintas (con --pseudo, su pseudotraducción)', async () => {
  const dir = conPseudo();
  const pseudo = await pseudoDe();
  const ETIQUETAS = (i) => ETIQUETAS_SELECTOR.map((e) => (i === 'es' ? e : pseudo(e, i)));
  const NOMBRE = { es: 'Español', en: 'English', fr: 'Français' };
  const codigo = (lang) => (lang || '').slice(0, 2);
  for (const fila of TABLA) {
    for (const i of IDIOMAS) {
      const rel = salidaDe(fila[i]);
      const html = leer(rel, dir);
      const navs = selectoresDe(html);
      if (esConfirmacion(fila)) { assert.deepEqual(navs, [], `${rel}: sin selector`); continue; }
      assert.equal(navs.length, 3, `${rel}: cabecera, menú móvil y pie`);   // T09: los tres sitios de §3.5
      assert.deepEqual(navs.map((n) => atributos(/^<nav\b[^>]*>/.exec(n)[0])['aria-label']), ETIQUETAS(i), `${rel}: una etiqueta distinta en cada uno`);
      for (const nav of navs) {
        // el orden: el span del propio y los enlaces de los otros, por su lang
        const entradas = [...nav.matchAll(/<(span|a)\b([^>]*\b(?:aria-current|hreflang)="[^"]*"[^>]*)>/g)].map((m) => ({ tag: m[1], atrs: atributos(m[0]) }));
        assert.deepEqual(entradas.map((e) => (e.tag === 'span' ? i : codigo(e.atrs.hreflang))), IDIOMAS, `${rel}: ES · EN · FR`);
        const propio = entradas.find((e) => e.tag === 'span');
        assert.equal(propio.atrs['aria-current'], 'true', `${rel}: el propio con aria-current="true"`);
        for (const e of entradas.filter((x) => x.tag === 'a')) {
          const otro = codigo(e.atrs.hreflang);
          assert.equal(codigo(e.atrs.lang), otro, `${rel}: el enlace a ${otro} con lang`);
          assert.equal(resolver(rel, e.atrs.href).ruta, fila[otro], `${rel}: el enlace a ${otro} va a ${fila[otro]}`);
        }
        for (const c of IDIOMAS) {
          const vh = [...nav.matchAll(/<span class="vh"([^>]*)>([\s\S]*?)<\/span>/g)].find((m) => desentidades(m[2]).trim() === NOMBRE[c]);
          assert.ok(vh && codigo(atributos(`<span${vh[1]}>`).lang) === c, `${rel}: «${NOMBRE[c]}» oculto con lang ${c}`);
        }
      }
    }
  }
  assert.deepEqual([...leer('404.html', dir).matchAll(RE_NAV)].filter((m) => /aria-label="[^"]*Idioma/.test(m[0])), [], '404: sin selector');
});

test('004 CA-24 · (build, pseudo) /en/confirmacion.html y /fr/confirmacion.html van con noindex y sin hreflang, selector ni Lenis, con la primera capa de 003 §3.4 traducida', async () => {
  const dir = conPseudo();
  const pseudo = await pseudoDe();
  // T09: la primera capa es el <p class="suave"> de la cabecera de confirmacion.src.html (RGPD art. 13)
  const capa = (html) => (/<header class="sec-cab">[\s\S]*?<p class="suave">([\s\S]*?)<\/p>/.exec(html) || [])[1];
  const capaEs = capa(leer('confirmacion.html', dir));
  assert.ok(capaEs, 'confirmacion.html: la primera capa');
  for (const i of OTROS) {
    const rel = `${i}/confirmacion.html`;
    const html = leer(rel, dir);
    assert.deepEqual(metaNombre(html, 'robots'), ['noindex,nofollow'], `${rel}: noindex`);
    assert.deepEqual(hreflangs(html), [], `${rel}: sin hreflang`);
    assert.deepEqual(selectoresDe(html), [], `${rel}: sin selector`);
    assert.ok(!scriptsDe(html).some((s) => /lenis/i.test(s.src)), `${rel}: sin Lenis`);
    const t = capa(html);
    assert.ok(t && plano(t).startsWith(`[${i}]`), `${rel}: la primera capa traducida («${t && plano(t).slice(0, 60)}»)`);   // T03: pseudo() empieza por «[en] »
  }
});

test('004 CA-26 · (pseudo) legales: los cuatro legales de en/ y fr/ llevan la nota «si hay dudas, vale el castellano» y las condiciones de reserva la de «traducción fiel» (otra clave), las diez con un enlace a su página castellana con lang="es" y hreflang="es"; ninguna castellana lleva nota; el aviso legal castellano tiene el apartado «Idiomas» con los idiomas activos y el inglés lo dice en inglés', () => {
  const dir = conPseudo();
  const notaDe = (html) => [...html.matchAll(RE_NOTA)].map((m) => m[0]);
  for (const i of OTROS) {
    const notas = {};
    for (const es of [...LEGALES, CONDICIONES]) {
      const fila = TABLA.find((f) => f.es === es);
      const rel = salidaDe(fila[i]);
      const n = notaDe(leer(rel, dir));
      assert.equal(n.length, 1, `${rel}: una nota`);
      const enlace = etiquetas(n[0], 'a').map((t) => t.atrs);
      assert.equal(enlace.length, 1, `${rel}: la nota lleva un enlace`);
      assert.deepEqual([enlace[0].lang, enlace[0].hreflang, resolver(rel, enlace[0].href).ruta], ['es', 'es', es], `${rel}: el enlace a ${es}`);
      // el texto de la nota sin el enlace (PD-7: el enlace va como marca vacía, con el título de cada página)
      notas[es] = plano(n[0].replace(/<a\b[\s\S]*?<\/a>/, ''));
      if (es === CONDICIONES) assert.doesNotMatch(notas[es], /applies|fait foi/, `${rel}: sin «applies» ni «fait foi»`);
    }
    assert.equal(new Set(LEGALES.map((x) => notas[x])).size, 1, `/${i}/: la misma nota en los cuatro legales`);
    assert.notEqual(notas[CONDICIONES], notas[LEGALES[0]], `/${i}/: la nota de las condiciones es otra`);
  }
  for (const d of [dir, RAIZ]) for (const es of [...LEGALES, CONDICIONES]) assert.deepEqual(notaDe(leer(salidaDe(es), d)), [], `${es}: el castellano no lleva nota`);
  const apartado = (rel) => plano((RE_APARTADO_IDIOMAS.exec(leer(rel, dir)) || [''])[0]);
  // T09: las listas de §3.7 escritas tal cual, para que la prueba no sea solo el mismo Intl que la construcción
  assert.deepEqual([listaIdiomas('es', IDIOMAS), listaIdiomas('en-GB', IDIOMAS)], ['castellano, inglés y francés', 'Spanish, English and French']);
  assert.ok(apartado('aviso-legal/index.html').includes(listaIdiomas('es', IDIOMAS)), 'aviso legal: «castellano, inglés y francés»');
  assert.ok(apartado('en/legal-notice/index.html').includes(listaIdiomas('en-GB', IDIOMAS)), '/en/legal-notice/: «Spanish, English and French»');
  assert.ok(apartado('fr/mentions-legales/index.html').includes(listaIdiomas('fr', IDIOMAS)), '/fr/mentions-legales/: los idiomas en francés');
});

test('004 CA-36 · (build, pseudo) la 404 tiene, por cada idioma activo, su línea con lang y data-idioma y un enlace a /en/ o /fr/', () => {
  const html = leer('404.html', conPseudo());
  for (const i of OTROS) {
    const m = new RegExp(`<([a-z]+)\\b([^>]*\\bdata-idioma="${i}"[^>]*)>([\\s\\S]*?)</\\1>`).exec(html);
    assert.ok(m, `404: la línea ${i}`);
    assert.equal(atributos(`<x${m[2]}>`).lang.slice(0, 2), i, `404: la línea ${i} con su lang`);
    assert.match(m[3], new RegExp(`href="/${i}/"`), `404: la línea ${i} con su enlace`);
  }
});

test('004 PD-5 · con solo el castellano activo (en una copia, sin --pseudo): ningún selector, hreflang ni og:locale:alternate, ni apartado «Idiomas» en el aviso legal, ni líneas de idioma en la 404', () => {
  const dir = copiaTemporal();
  ponerIdiomas(dir, { en: false, fr: false });
  const r = construir(dir);
  assert.ok(r.ok, r.salida);
  for (const rel of paginasGeneradas(dir)) {
    const html = leer(rel, dir);
    assert.deepEqual(selectoresDe(html), [], `${rel}: sin selector`);
    assert.deepEqual(hreflangs(html), [], `${rel}: sin hreflang`);
    assert.deepEqual(metaProp(html, 'og:locale:alternate'), [], `${rel}: sin og:locale:alternate`);
  }
  assert.ok(!existe('en', dir) && !existe('fr', dir), 'sin en/ ni fr/');
  const aviso = leer('aviso-legal/index.html', dir);
  assert.ok(!RE_APARTADO_IDIOMAS.test(aviso) && !plano(aviso).includes('La web está en'), 'aviso legal: sin «Idiomas»');
  assert.doesNotMatch(leer('404.html', dir), /data-idioma=/, '404: sin líneas de idioma');
});

/* ======================================================================
   Bloque 4 · Herramientas
   ====================================================================== */

// T10 · traducir.mjs, iguales.json y el visto bueno
/* Quita de las fuentes de una copia el material pendiente (data-pendiente y
   fotos p28), para que --dominio solo mire los idiomas. T10: si queda
   material pendiente por otro lado, se quita aquí. */
function sinMaterialPendiente(dir) {
  const html = (d) => fs.readdirSync(path.join(dir, d)).filter((f) => f.endsWith('.html')).map((f) => `${d}/${f}`);
  const fuentes = ['index.src.html', 'confirmacion.src.html', ...html('paginas'), ...html('parciales'), 'scripts/legales.mjs'].filter((f) => existe(f, dir));
  for (const f of fuentes) escribir(f, leer(f, dir).replace(/\sdata-pendiente(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?(?=[\s/>])/g, ''), dir);
  cambiarJSON('img/fotos/fotos.json', (fotos) => { for (const f of fotos) delete f.p28; }, dir);
}
const git = (dir, ...args) => execFileSync('git', ['-c', 'user.name=prueba', '-c', 'user.email=prueba@ejemplo.invalid', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=', '-c', 'core.autocrlf=false', ...args], { cwd: dir, encoding: 'utf8' }).trim();

test('004 CA-30 · verificar.mjs --dominio, en una copia con su git init: con fr.visto_bueno null falla y dice «fr»; con los dos vistos buenos y sin otro material pendiente, pasa; con una clave de fr.json cambiada después del commit del visto bueno, pasa y la lista como aviso; con fr.activo false y sin visto bueno, pasa', () => {
  const dir = copiaTemporal();
  sinMaterialPendiente(dir);
  const usada = 'Piscina de agua salada, {{casa.piscina.corta}}';
  escribirJSON('traducciones/en.json', { [usada]: 'Saltwater pool, {{casa.piscina.corta}}' }, dir);
  escribirJSON('traducciones/fr.json', { [usada]: 'Piscine d’eau salée, {{casa.piscina.corta}}' }, dir);
  // --pseudo antes del git init: con .git no construye (PD-6)
  const r = construirPseudo(dir, { en: true, fr: true });
  assert.ok(r.ok, r.salida);
  assert.deepEqual(pendientesDeLaWeb(dir), [], 'la copia sin material pendiente: --dominio solo mira los idiomas');
  git(dir, 'init', '-q');
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'prueba');
  const commit = git(dir, 'rev-parse', 'HEAD');
  const visto = { fecha: '2026-12-20', quien: 'Patricia', commit };
  const dominio = () => ejecutar(dir, 'verificar.mjs', ['--dominio']);
  // sin visto bueno del francés
  ponerIdiomas(dir, { en: { visto_bueno: visto }, fr: { activo: true, visto_bueno: null } });
  let v = dominio();
  assert.notEqual(v.estado, 0, '--dominio debería fallar sin el visto bueno del francés');
  assert.match(v.salida, /\bfr\b/, 'dice «fr»');
  // con los dos
  ponerIdiomas(dir, { fr: { visto_bueno: visto } });
  v = dominio();
  assert.equal(v.estado, 0, `con los dos vistos buenos debería pasar:\n${v.salida}`);
  // una clave cambiada después del visto bueno: pasa, con aviso
  cambiarJSON('traducciones/fr.json', (d) => { d[usada] = 'Piscine à l’eau salée, {{casa.piscina.corta}}'; }, dir);
  v = dominio();
  assert.equal(v.estado, 0, `con una clave cambiada debería pasar:\n${v.salida}`);
  assert.match(v.salida, /aviso[\s\S]*\bfr\b|\bfr\b[\s\S]*aviso/i, 'la lista como aviso');   // T10: «fr: 1 clave nueva o cambiada desde el visto bueno del …»
  assert.match(v.salida, /fr: 1 clave nueva o cambiada desde el visto bueno del 2026-12-20/);
  // traducir.mjs --desde-visto-bueno saca esa clave, con la traducción de antes y la de ahora (§3.10)
  const d = ejecutar(dir, 'scripts/traducir.mjs', ['--desde-visto-bueno', 'fr']);
  assert.equal(d.estado, 0, d.salida);
  assert.ok(d.salida.includes(usada) && d.salida.includes('Piscine d’eau salée') && d.salida.includes('Piscine à l’eau salée'), d.salida);
  assert.match(ejecutar(dir, 'scripts/traducir.mjs', ['--desde-visto-bueno', 'en']).salida, /en: 0 claves nuevas o cambiadas/);
  // un commit del visto bueno que no está en el repo: falla y lo dice
  ponerIdiomas(dir, { fr: { visto_bueno: { ...visto, commit: '0'.repeat(40) } } });
  v = dominio();
  assert.notEqual(v.estado, 0);
  assert.match(v.salida, /fr: no encuentro el commit 0{40}/);
  // el francés inactivo y sin visto bueno
  ponerIdiomas(dir, { fr: { activo: false, visto_bueno: null } });
  v = dominio();
  assert.equal(v.estado, 0, `con el francés inactivo debería pasar:\n${v.salida}`);
});

test('004 CA-31 · claves que sobran: con una clave de más en en.json (en una copia), la construcción avisa y verificar.mjs falla; traducir.mjs --limpiar la quita y verificar.mjs ya no la da; con fr.activo false, --limpiar no quita nada de fr.json', () => {
  const usada = 'Piscina de agua salada, {{casa.piscina.corta}}';
  const sobra = 'Una clave que no usa ninguna unidad';
  const dir = copiaTemporal();
  escribirJSON('traducciones/en.json', { [usada]: 'Saltwater pool, {{casa.piscina.corta}}', [sobra]: 'A key no unit uses' }, dir);
  const r = construirPseudo(dir, { en: true, fr: false });
  assert.ok(r.ok, r.salida);
  assert.ok(r.salida.includes(sobra), 'la construcción avisa de la clave que sobra');
  // T10: la sección 0 (--estaticas, sin navegador) falla con la clave que sobra. En una copia sin
  // fotos puede fallar por más cosas: se mira la línea de la clave, no solo la salida del proceso
  let v = ejecutar(dir, 'verificar.mjs', ['--estaticas']);
  assert.notEqual(v.estado, 0);
  assert.ok(v.salida.includes(sobra), 'verificar.mjs da la clave por sobrante');
  const l = ejecutar(dir, 'scripts/traducir.mjs', ['--limpiar']);
  assert.equal(l.estado, 0, l.salida);
  assert.deepEqual(Object.keys(leerJSON('traducciones/en.json', dir)), [usada], '--limpiar quita la que sobra y deja la que se usa');
  v = ejecutar(dir, 'verificar.mjs', ['--estaticas']);
  assert.ok(!v.salida.includes(sobra), 'verificar.mjs ya no la da');
  // con el francés inactivo, --limpiar no toca fr.json (§3.3, punto 11)
  const dir2 = copiaTemporal();
  escribirJSON('traducciones/fr.json', { [usada]: 'Piscine d’eau salée, {{casa.piscina.corta}}', [sobra]: 'Une clé qui ne sert à rien' }, dir2);
  ponerIdiomas(dir2, { en: false, fr: false });
  const antes = leer('traducciones/fr.json', dir2);
  assert.equal(ejecutar(dir2, 'scripts/traducir.mjs', ['--limpiar']).estado, 0);
  assert.equal(leer('traducciones/fr.json', dir2), antes, 'fr.json sigue igual');
});

test('004 CA-32 · traducir.mjs, en una copia con dos frases sin traducir: --faltan fr escribe traducciones/faltan-fr.json con esas dos claves y dónde salen; la que solo se diferencia en una coma de una clave que ya no está trae su traducción vieja marcada «revisar»; al rellenarlas, --juntar fr las pasa a fr.json y la construcción pasa', async () => {
  const dir = copiaTemporal();
  ponerIdiomas(dir, { en: false, fr: true });
  await diccionarioPseudo(dir, ['fr']);
  // una clave vieja que ya no está en ninguna fuente, y la nueva, con una coma de más
  const vieja = 'Una frase de prueba que ha cambiado de coma.';
  const nueva = 'Una frase de prueba, que ha cambiado de coma.';
  const otra = 'Otra frase de prueba que nadie ha traducido todavía.';
  cambiarJSON('traducciones/fr.json', (d) => { d[vieja] = 'Une phrase de test qui a changé de virgule.'; }, dir);
  meter('paginas/contactar.src.html', '<main id="principal">', `<p>${nueva}</p><p>${otra}</p>`, dir);
  const f = ejecutar(dir, 'scripts/traducir.mjs', ['--faltan', 'fr']);
  assert.equal(f.estado, 1, '--faltan sale con 1 si falta algo');
  const faltan = leerJSON('traducciones/faltan-fr.json', dir);
  assert.deepEqual(Object.keys(faltan).filter((k) => !k.startsWith('_')).sort(), [nueva, otra].sort(), 'las dos claves');
  // T10: la forma de cada entrada (§3.3, punto 10; PD-9): el valor y dónde sale. Aquí,
  // { "valor": "" | "revisar: …", "donde": ["contactar/index.html"] } o el valor solo
  const valor = (x) => (typeof x === 'string' ? x : x.valor);
  for (const k of [nueva, otra]) assert.match(JSON.stringify(faltan[k]), /contact/, `«${k}»: dónde sale`);
  assert.equal(valor(faltan[otra]), '', 'la que no se parece a ninguna, vacía');
  assert.equal(valor(faltan[nueva]), 'revisar: Une phrase de test qui a changé de virgule.', 'la de la coma, con la vieja para revisar');
  const rellenar = (x, v) => (typeof x === 'string' ? v : { ...x, valor: v });
  faltan[nueva] = rellenar(faltan[nueva], 'Une phrase de test, qui a changé de virgule.');
  faltan[otra] = rellenar(faltan[otra], 'Une autre phrase de test que personne n’a encore traduite.');
  escribirJSON('traducciones/faltan-fr.json', faltan, dir);
  assert.equal(ejecutar(dir, 'scripts/traducir.mjs', ['--juntar', 'fr']).estado, 0);
  const fr = leerJSON('traducciones/fr.json', dir);
  assert.deepEqual([fr[nueva], fr[otra]], ['Une phrase de test, qui a changé de virgule.', 'Une autre phrase de test que personne n’a encore traduite.']);
  const r = construir(dir);
  assert.ok(r.ok, `la construcción pasa con el francés activo y sin --pseudo:\n${r.salida}`);
});

/* ======================================================================
   Bloque 6 · Activar (la construcción de verdad, sin --pseudo)
   ====================================================================== */

// T15 · activar el inglés y el francés
test('004 CA-2 · (construcción real) con los dos idiomas activos, 27 páginas en en/ y 27 en fr/, justo en sus rutas de §3.2, y ninguna más', () => {
  const idiomas = leerJSON('datos/idiomas.json');
  assert.ok(idiomas.en.activo === true && idiomas.fr.activo === true, 'los dos activos (T15)');
  comprobarCA2(RAIZ);
});

test('004 CA-6 · (construcción real) ninguna etiqueta traducida del mapa de alrededores tiene más caracteres que la castellana', () => {
  let vistas = 0;
  for (const fila of TABLA) {
    const es = etiquetasMapa(leer(salidaDe(fila.es)));
    if (!es.length) continue;
    for (const i of OTROS) {
      const otras = etiquetasMapa(leer(salidaDe(fila[i])));
      assert.equal(otras.length, es.length, `${fila[i]}: las mismas etiquetas`);
      otras.forEach((t, k) => assert.ok(t.length <= es[k].length, `${fila[i]}: «${t}» es más larga que «${es[k]}»`));
      vistas += otras.length;
    }
  }
  assert.ok(vistas > 0, 'mira de verdad algún mapa');
});

test('004 CA-8 · (construcción real) ninguna página de en/ o fr/ tiene una unidad (bloque, atributo o campo de JSON incrustado de la lista) igual a su clave castellana, salvo las de iguales.json, ni un nodo de texto con dos letras seguidas fuera de una unidad', async () => {
  // T15: unidades(html, nombre) ya no mira el lang de <html> (lo pone la construcción, §3.4), así
  // que vale tal cual en en/ y fr/. textosFuera no está en la librería (el motor no lo necesita):
  // se hace aquí con su lector, leer(): los nodos de texto con dos letras que no caen en ninguna
  // unidad, fuera de script, style, translate="no" y de todo lo que lleva su propio lang.
  const { unidades, leer: arbol } = await import(lib('unidades.mjs'));
  const textosFuera = (html) => {
    const tramos = unidades(html).map((u) => [u.ini, u.fin]);
    const fuera = [];
    const ir = (n) => {
      if (n.tipo === 'texto') {
        if (/\p{L}\p{L}/u.test(n.texto) && !tramos.some(([a, b]) => n.ini < b && n.fin > a)) fuera.push(n.texto.trim());
        return;
      }
      if (n.tipo === 'elemento') {
        const atr = (k) => n.atrs.find((x) => x.nombre === k)?.valor;
        if (n.nombre === 'script' || n.nombre === 'style') return;
        if ((atr('translate') || '').trim().toLowerCase() === 'no') return;
        if (n.nombre !== 'html' && atr('lang') != null) return;
      } else if (n.tipo !== 'documento') return;
      n.hijos.forEach(ir);
    };
    ir(arbol(html));
    return fuera;
  };
  // T15: en la página ya no hay {{v:…}}: una clave de iguales con {{v}} vale con cualquier valor
  // dentro (los números del plano, «21», «7 min»), sin cruzar una marca.
  const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const iguales = leerJSON('traducciones/iguales.json');
  for (const i of OTROS) {
    const igual = new Set([...iguales.todos, ...iguales[i]]);
    const conValores = [...igual].filter((k) => k.includes('{{v}}')).map((k) => new RegExp(`^${k.split('{{v}}').map(escRe).join('[^<>]+?')}$`));
    // y las fotos: el <img data-foto> de la fuente sale como <picture> (la clave dice <img1/>)
    const comoFuente = (c) => c.replace(/<picture(\d+)\/>/g, '<img$1/>');
    const esIgual = (c) => [c, comoFuente(c)].some((k) => igual.has(k) || conValores.some((re) => re.test(k)));
    for (const fila of TABLA) {
      const es = new Set(unidades(leer(salidaDe(fila.es))).map((u) => u.clave));
      const rel = salidaDe(fila[i]);
      const html = leer(rel);
      const sinTraducir = unidades(html).filter((u) => es.has(u.clave) && !esIgual(u.clave)).map((u) => `${u.tipo}: ${u.clave}`);
      assert.deepEqual(sinTraducir, [], `${rel}: unidades sin traducir`);
      assert.deepEqual(textosFuera(html), [], `${rel}: texto fuera de una unidad`);
    }
  }
});

test('004 CA-11 · (construcción real) en en/ y fr/ todo <a href> a una página de la web va a la ruta de su idioma (salvo el selector, la nota de los legales y los hreflang); toda ruta de CSS, JS, foto y marca existe; ningún enlace interno de los tres idiomas lleva a una 301', () => {
  comprobarCA11(RAIZ);
});

test('004 CA-34 · (construcción real) «Booking» sale en /en/ y /fr/ solo en las notas de la portada, como en castellano; ninguna página de ningún idioma tiene un importe en euros', () => {
  const NOTAS = /<ul class="notas"[\s\S]*?<\/ul>/;
  for (const rel of paginasGeneradas()) {
    const html = leer(rel);
    const portada = /^(?:(?:en|fr)\/)?index\.html$/.test(rel);
    if (portada) assert.match(NOTAS.exec(html)?.[0] || '', /Booking/, `${rel}: Booking en las notas`);
    // «Booking conditions» (el nombre inglés de la página de condiciones de reserva) no es la marca.
    // T15: si la traducción usa «Booking» como palabra en otro sitio, se añade aquí, no se quita la prueba
    // T15: tampoco «Bookings» (reservas, la palabra: «Bookings, rates and times…» en /en/experiences/
    // y «Bookings and payments…» en /en/legal-notice/); la marca va siempre en singular.
    assert.doesNotMatch(portada ? html.replace(NOTAS, '') : html, /Booking(?!s\b|[ -]?(?:conditions|terms)\b)/, `${rel}: Booking fuera de las notas de la portada`);
    assert.doesNotMatch(plano(html), RE_EUROS, `${rel}: un importe en euros`);
  }
});

test('004 §3.4 · (construcción real) las description traducidas de en/ y fr/ tienen de 70 a 160 caracteres', () => {
  for (const i of OTROS) {
    for (const rel of htmlBajo(RAIZ, i)) {
      const d = descripcionDe(leer(rel));
      assert.ok(d.length >= 70 && d.length <= 160, `${rel}: description de ${d.length} caracteres («${d}»)`);
    }
  }
});

test('004 CA-35 · (construcción real) el castellano no cambia fuera de lo que trae la 004: cada página castellana del repo, con los dos idiomas activos, es igual que en una copia con los dos inactivos, salvo el selector, los hreflang, los og:locale:alternate, el apartado «Idiomas» del aviso legal y las líneas de idioma de la 404 (lo demás de CA-35: pruebas-build.mjs entero en verde)', () => {
  const dir = copiaTemporal();
  ponerIdiomas(dir, { en: false, fr: false });
  const r = construir(dir);
  assert.ok(r.ok, r.salida);
  // T09/T15: lo que la 004 añade a las páginas castellanas con otro idioma activo
  const sinLoDeLa004 = (html) => html
    .replace(RE_NAV, (n) => (/^<nav class="idiomas"/.test(n) ? '' : n))
    .replace(/<link\b[^>]*\bhreflang="[^"]*"[^>]*>\n?/g, '')
    .replace(/<meta property="og:locale:alternate"[^>]*>\n?/g, '')
    .replace(RE_APARTADO_IDIOMAS, '')
    .replace(/[ \t]*<([a-z]+)\b[^>]*\bdata-idioma="(?:en|fr)"[^>]*>[\s\S]*?<\/\1>\n?/g, '')   // T15: con su sangría
    .replace(/\?v=[0-9a-z]+/g, '')
    .replace(/\n\s*\n/g, '\n');
  for (const rel of paginasGeneradas().filter((x) => idiomaDe(x) === 'es')) {
    assert.equal(sinLoDeLa004(leer(rel)), sinLoDeLa004(leer(rel, dir)), `${rel}: el castellano cambia con los idiomas activos`);
  }
});

