/* Pruebas de la construcción (spec 001 §10, PD-3): lo que se comprueba leyendo
   los HTML generados y los JSON, sin navegador.
   Uso: node construir.mjs && node --test scripts/pruebas-build.mjs
   Cada criterio «build» de la spec tiene aquí su prueba; las que aún no ha
   activado su tarea van como test.todo (no cuentan como fallo). Lo que necesita
   navegador está en verificar.mjs como PENDIENTE.
   Cada grupo va bajo el comentario de la tarea que lo activa: escribe solo
   bajo el tuyo. */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import './pruebas-unidades.mjs'; // T02-T03 (spec 004): scripts/lib/unidades.mjs y CA-33
import './pruebas-diff-origen.mjs'; // T02 (spec 002): scripts/diff-origen.mjs
import './pruebas-fechas.mjs'; // T04 (spec 003): js/fechas.js
import './pruebas-idiomas.mjs'; // T01 (spec 004): los criterios «build» de la 004
import './pruebas-dominio.mjs'; // T01 (spec 005): los criterios «build», «estático» y «Node» de la 005

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

/* Ejecuta construir.mjs en `dir` (por defecto, el repo). Devuelve
   { ok, salida }: ok es false si la construcción ha fallado. */
function construir(dir = RAIZ) {
  try {
    const salida = execFileSync(process.execPath, [path.join(dir, 'construir.mjs')], { cwd: dir, encoding: 'utf8', stdio: 'pipe' });
    return { ok: true, salida };
  } catch (e) {
    return { ok: false, salida: String(e.stdout || '') + String(e.stderr || '') };
  }
}

/* Lee un fichero de la salida (rutas con «/», p. ej. 'tu-habitacion/index.html'). */
const leer = (rel, dir = RAIZ) => fs.readFileSync(path.join(dir, ...rel.split('/')), 'utf8');
const leerJSON = (rel, dir = RAIZ) => JSON.parse(leer(rel, dir));
const existe = (rel, dir = RAIZ) => fs.existsSync(path.join(dir, ...rel.split('/')));

/* Páginas generadas en `dir`: index.html, 404.html y <slug>/index.html por
   cada paginas/<slug>.src.html. */
function paginasGeneradas(dir = RAIZ) {
  const lista = ['index.html'];
  const pag = path.join(dir, 'paginas');
  if (fs.existsSync(pag)) for (const f of fs.readdirSync(pag).filter((x) => x.endsWith('.src.html'))) lista.push(f.slice(0, -'.src.html'.length) + '/index.html');
  if (fs.existsSync(path.join(dir, '404.src.html'))) lista.push('404.html');
  return lista;
}

/* Copia del repo en un directorio temporal, para construir con fuentes de
   ejemplo sin tocar el de verdad. Sin .git, sin las fotos (solo fotos.json) y
   sin lo que no se construye. Se borra al terminar las pruebas. */
const temporales = [];
function copiaTemporal({ conIdiomas = false } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'casal-build-'));
  temporales.push(dir);
  const fuera = new Set(['.git', 'node_modules', 'pruebas', 'specs', 'marca']);
  fs.cpSync(RAIZ, dir, {
    recursive: true,
    filter: (src) => {
      const rel = path.relative(RAIZ, src).split(path.sep);
      if (fuera.has(rel[0])) return false;
      if (rel[0] === 'img') return rel.length === 1 || (rel[1] === 'fotos' && (rel.length === 2 || rel[2] === 'fotos.json'));
      return true;
    },
  });
  // con la 004 (T15): las copias de las pruebas de la 001-003 se construyen solo en castellano.
  // Lo que prueban es el castellano, y sus fuentes de ejemplo no tienen traducción ni `rutas`
  // (el estricto, 004 §3.3, las rechazaría). El inglés y el francés los prueba
  // pruebas-idiomas.mjs con su propia copia; que el castellano sale igual con los dos idiomas
  // activos que sin ellos, salvo lo que añade la 004, es su CA-35.
  // Con `conIdiomas`, la copia se queda como el repo: para las que comparan su salida con la del repo.
  const fIdiomas = path.join(dir, 'datos', 'idiomas.json');
  if (!conIdiomas && fs.existsSync(fIdiomas)) {
    const idiomas = JSON.parse(fs.readFileSync(fIdiomas, 'utf8'));
    for (const i of ['en', 'fr']) if (idiomas[i]) idiomas[i].activo = false;
    fs.writeFileSync(fIdiomas, JSON.stringify(idiomas, null, 2) + '\n');
    // con la 005: datos/dominio.json solo lleva idiomas activos (005 §4), o la construcción falla
    const fDominio = path.join(dir, 'datos', 'dominio.json');
    if (fs.existsSync(fDominio)) {
      const dominio = JSON.parse(fs.readFileSync(fDominio, 'utf8'));
      dominio.idiomas = ['es'];
      fs.writeFileSync(fDominio, JSON.stringify(dominio, null, 2) + '\n');
    }
  }
  return dir;
}
after(() => { for (const d of temporales) fs.rmSync(d, { recursive: true, force: true }); });

/* Página de ejemplo para la copia temporal: usa los parciales comunes y una foto. */
/* La foto de las páginas de ejemplo: una de fotos.json que no usa ninguna fuente
   (ninguna foto se repite en la web, D-029: con una que ya sale en otra página,
   la construcción de ejemplo fallaría). */
const FOTOS_LIBRES = (() => {
  const fuentes = ['index.src.html', '404.src.html', 'confirmacion.src.html', 'datos/habitaciones.json']
    .concat(...['paginas', 'parciales'].map((d) => fs.readdirSync(path.join(RAIZ, d)).map((f) => `${d}/${f}`)))
    .filter((f) => fs.existsSync(path.join(RAIZ, f))).map((f) => fs.readFileSync(path.join(RAIZ, f), 'utf8')).join('\n');
  const libres = JSON.parse(fs.readFileSync(path.join(RAIZ, 'img/fotos/fotos.json'), 'utf8')).map((f) => f.nombre).filter((n) => !fuentes.includes(`"${n}"`));
  if (libres.length < 2) throw new Error('las pruebas necesitan dos fotos de fotos.json que no use ninguna página');
  return libres;
})();
const [FOTO_EJEMPLO, FOTO_EJEMPLO_2] = FOTOS_LIBRES;
const paginaEjemplo = (menu = 'habitaciones', cuerpo = '', foto = FOTO_EJEMPLO) => `<!--pagina {"titulo":"Prueba · Casa de Casal","descripcion":"Página de prueba","menu":"${menu}"}-->
<!DOCTYPE html>
<html lang="es" data-raiz="{{raiz}}">
<head>
<!-- @incluye head -->
</head>
<body>
<!-- @incluye cabecera -->
<main id="principal"><h1>Prueba</h1><img data-foto="${foto}" alt="">${cuerpo}</main>
<!-- @incluye pie -->
<!-- @incluye cookies -->
<!-- @incluye scripts -->
</body>
</html>
`;

/* Construye una copia temporal con la página de ejemplo en paginas/prueba.src.html
   (o con lo que se pase) y devuelve { dir, ok, salida }. `antes(dir)`, si va,
   cambia la copia antes de construir. */
function construirEjemplo(fuente = paginaEjemplo(), antes = null) {
  const dir = copiaTemporal();
  fs.mkdirSync(path.join(dir, 'paginas'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'paginas', 'prueba.src.html'), fuente);
  if (antes) antes(dir);
  return { dir, ...construir(dir) };
}

before(() => {
  const r = construir();
  if (!r.ok) throw new Error('node construir.mjs ha fallado:\n' + r.salida);
});

test('la construcción termina y genera la portada', () => {
  // si `before` falla, ningún test llega aquí
  if (!existe('index.html')) throw new Error('falta index.html');
});

// T02 · construcción de varias páginas

// ruta absoluta a la propia web: empieza por «/» (también «//») o va a su dominio
const RE_PROPIA = /^(?:\/|(?:https?:)?\/\/(?:www\.)?(?:casadecasal\.com|alvarotaiagu\.github\.io)(?:[/:?#]|$))/i;
function rutasPropiasAbsolutas(html) {
  const malas = [];
  for (const m of html.matchAll(/\b(href|src|srcset|imagesrcset|poster)\s*=\s*(["'])([\s\S]*?)\2/gi)) {
    const urls = /srcset$/i.test(m[1]) ? m[3].split(',').map((c) => c.trim().split(/\s+/)[0]) : [m[3].trim()];
    for (const u of urls) if (RE_PROPIA.test(u)) malas.push(`${m[1]}="${u}"`);
  }
  for (const m of html.matchAll(/url\(\s*['"]?\s*\/[^)]*\)/gi)) malas.push(m[0]);
  return malas;
}

/* La copia de ejemplo se construye una vez y la comparten las pruebas de T02. */
let ejemplo;
const conEjemplo = () => {
  if (!ejemplo) {
    ejemplo = construirEjemplo();
    assert.ok(ejemplo.ok, 'la página de ejemplo debería construirse:\n' + ejemplo.salida);
  }
  return ejemplo;
};

/* Mete `cambio` en una fuente de una copia temporal y devuelve la construcción. */
function construirCon(rel, cambiar, opciones) {
  const dir = copiaTemporal(opciones);
  const f = path.join(dir, ...rel.split('/'));
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, cambiar(fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : ''));
  return { dir, ...construir(dir) };
}
const conEnlace = (trozo) => (html) => html.replace('<main id="principal">', '<main id="principal">' + trozo);

test('CA-2 · ningún HTML generado, salvo 404.html, tiene href o src que empiece por / y apunte a la propia web', () => {
  for (const rel of paginasGeneradas().filter((p) => p !== '404.html')) {
    assert.deepEqual(rutasPropiasAbsolutas(leer(rel)), [], rel);
  }
  const { dir } = conEjemplo();
  assert.deepEqual(rutasPropiasAbsolutas(leer('prueba/index.html', dir)), [], 'prueba/index.html');
});

test('CA-2 · una ruta /x metida en una fuente hace fallar la construcción', () => {
  const r = construirCon('index.src.html', conEnlace('<a href="/x">x</a>'));
  assert.equal(r.ok, false, 'la construcción debería fallar');
  assert.match(r.salida, /ruta absoluta.*href="\/x"/);
  // y no escribe nada: el index.html de la copia sigue siendo el de antes
  assert.equal(leer('index.html', r.dir), leer('index.html'));
});

test('§3.1.3 · srcset, imagesrcset, poster, url(/…) del HTML y del CSS y // propios hacen fallar la construcción', () => {
  const casos = {
    srcset: '<img srcset="img/a.jpg 1x, /img/a.jpg 2x" alt="">',
    imagesrcset: '<link rel="preload" as="image" imagesrcset="/img/a.jpg 480w">',
    'srcset en varias líneas': '<img srcset="img/a.jpg 480w,\n      /img/a.jpg 800w" alt="">',
    poster: '<video poster="/img/a.jpg"></video>',
    'url(/…) en el HTML': '<div style="background:url(/img/a.jpg)"></div>',
    '//': '<a href="//casadecasal.com/entorno/">x</a>',
    'dominio propio': '<a href="https://www.casadecasal.com/entorno/">x</a>',
    'src en una página interior': null,
  };
  for (const [nombre, trozo] of Object.entries(casos)) {
    const r = trozo
      ? construirCon('index.src.html', conEnlace(trozo))
      : construirCon('paginas/prueba.src.html', () => paginaEjemplo('casa', '<img src="/img/og.jpg" alt="">'));
    assert.equal(r.ok, false, `${nombre}: la construcción debería fallar`);
    assert.match(r.salida, /ruta absoluta/, nombre);
  }
  const css = construirCon('css/estilos.css', (c) => c + '\n.x { background: url("/img/og.jpg"); }\n');
  assert.equal(css.ok, false, 'url(/…) en css/estilos.css debería romper la construcción');
  assert.match(css.salida, /css\/estilos\.css: ruta absoluta/);
  // un enlace externo normal sí vale
  assert.ok(construirCon('index.src.html', conEnlace('<a href="https://www.openstreetmap.org/">x</a>')).ok);
});

test('§3.1.3 · un {{ sin resolver o un <base> hacen fallar la construcción', () => {
  const hueco = construirCon('index.src.html', conEnlace('<p>{{casa.nada}}</p>'));
  assert.equal(hueco.ok, false);
  assert.match(hueco.salida, /hueco sin resolver.*\{\{casa\.nada\}\}/);
  const base = construirCon('index.src.html', (h) => h.replace('<head>', '<head>\n<base href="./">'));
  assert.equal(base.ok, false);
  assert.match(base.salida, /<base>/);
  const parcial = construirCon('index.src.html', (h) => h.replace('<!-- @incluye barra -->', '<!-- @incluye no-existe -->'));
  assert.equal(parcial.ok, false);
  assert.match(parcial.salida, /parciales\/no-existe\.html/);
});

test('§3.1.3 · en la portada {{raiz}}#x sale como #x', () => {
  const html = leer('index.html');
  assert.doesNotMatch(html, /href="\.\/#/, 'ningún ./#x en la portada');
  assert.match(html, /<nav class="cab__nav"[^>]*>\s*<a href="#casa">La casa<\/a>/);
  const { dir } = conEjemplo();
  assert.match(leer('prueba/index.html', dir), /<a href="\.\.\/#casa">La casa<\/a>/, 'en una interior, ../#casa');
});

/* <html> de una página castellana: data-raiz y, desde la 004 (§3.4, T06),
   data-raiz-idioma (igual que data-raiz en castellano) y los tres data-ruta-*.
   `resto`: lo que va detrás en la fuente (' class="cortina-fuera"'). */
const htmlEs = (raiz, resto = '') => {
  const r = raiz.replace(/[.]/g, '\\.');
  return new RegExp(`<html lang="es" data-raiz="${r}" data-raiz-idioma="${r}" data-ruta-reservas="reserva-aqui/" data-ruta-cookies="cookies/" data-ruta-confirmacion="confirmacion\\.html"${resto}>`);
};

test('§3.1.3 · <html data-raiz> en todas las páginas, con la raíz de su profundidad (con la 004: data-raiz-idioma y data-ruta-*)', () => {
  // la 404 es la excepción de §9: sus rutas las calcula su propio script (T03)
  assert.match(leer('index.html'), htmlEs('./'));
  const { dir } = conEjemplo();
  assert.match(leer('prueba/index.html', dir), htmlEs('../'));
});

test('§3.1.4 · las fotos llevan la raíz de su página y CSS y JS llevan ?v= también bajo <slug>/', () => {
  const portada = leer('index.html');
  assert.match(portada, /<img src="\.\/img\/fotos\/[^"]+\.jpg" srcset="\.\/img\/fotos\//);
  const { dir } = conEjemplo();
  const html = leer('prueba/index.html', dir);
  assert.match(html, new RegExp(`<source type="image/avif" srcset="\\.\\./img/fotos/${FOTO_EJEMPLO}-`));
  assert.match(html, new RegExp(`<img src="\\.\\./img/fotos/${FOTO_EJEMPLO}-\\d+\\.jpg"`));
  const v = (h, f) => (new RegExp(`(?:\\./|\\.\\./)${f.replace('.', '\\.')}\\?v=([0-9a-f]{8})"`).exec(h) || [])[1];
  for (const f of ['css/estilos.css', 'js/comun.js']) {
    assert.ok(v(html, f), `${f} lleva ?v= en prueba/index.html`);
    assert.equal(v(html, f), v(leer('index.html', dir), f), `${f}: la misma huella en la portada y bajo <slug>/`);
  }
});

test('§3.1.6 · el menú tiene los siete enlaces (con «Experiencias», Patricia, PR #100) y Reservar, en orden, con aria-current según la página', () => {
  const enlaces = (html, sel) => {
    const nav = new RegExp(`${sel}[\\s\\S]*?</nav>`).exec(html)[0];
    return [...nav.matchAll(/<a href="([^"]*)"( aria-current="page")?>([^<]*)<\/a>/g)].map((m) => [m[1], m[3], !!m[2]]);
  };
  const portada = leer('index.html');
  const esperado = [['#casa', 'La casa'], ['./tu-habitacion/', 'Habitaciones'], ['#finca', 'La finca'], ['./pico-sacro-v2/', 'El Pico'], ['./entorno/', 'Entorno'], ['./experiencias/', 'Experiencias'], ['#llegar', 'Cómo llegar']];
  assert.deepEqual(enlaces(portada, '<nav class="cab__nav"'), esperado.map(([h, t]) => [h, t, false]));
  assert.deepEqual(enlaces(portada, '<div class="menu-movil"'), [...esperado, ['#reserva', 'Reservar']].map(([h, t]) => [h, t, false]));
  assert.match(portada, /<a class="btn btn--oro cab__cta" href="#reserva">Reservar<\/a>/);

  const { dir } = conEjemplo();
  const html = leer('prueba/index.html', dir);
  const actuales = [...html.matchAll(/<a href="([^"]*)" aria-current="page">/g)].map((m) => m[1]);
  assert.deepEqual(actuales, ['../tu-habitacion/', '../tu-habitacion/'], 'aria-current solo en Habitaciones (escritorio y móvil)');
  assert.equal(enlaces(html, '<nav class="cab__nav"')[0][0], '../#casa');
});

test('§3.1.9 · noindex,nofollow en todas las páginas generadas', () => {
  for (const rel of paginasGeneradas()) assert.match(leer(rel), /<meta name="robots" content="noindex,nofollow">/, rel);
  const { dir } = conEjemplo();
  assert.match(leer('prueba/index.html', dir), /<meta name="robots" content="noindex,nofollow">/);
});

// T03 · legales en carpeta y 404

const LEGALES = ['aviso-legal', 'privacidad', 'cookies', 'accesibilidad'];

/* Los tres bloques comunes de una página generada, para compararlos entre
   páginas: la cabecera (del «Saltar al contenido» al final del menú móvil), el
   pie y el aviso de cookies. Se quita lo que la spec permite que cambie: la raíz
   relativa (./, ../) y aria-current. En la portada {{raiz}}#x sale como #x, así
   que en todas se deja el ancla a pelo. */
const BLOQUES = {
  cabecera: /<a class="saltar"[\s\S]*?<div class="menu-movil"[\s\S]*?\n<\/div>/,
  pie: /<footer class="pie"[\s\S]*?<\/footer>/,
  cookies: /<div class="cookies"[\s\S]*?\n<\/div>/,
};
function bloque(html, nombre, rel) {
  const m = BLOQUES[nombre].exec(html);
  assert.ok(m, `${rel}: no se encuentra el bloque «${nombre}»`);
  return m[0]
    .replace(/ aria-current="page"/g, '')
    // con la 004 (§3.5): los enlaces del selector de idioma van a la página equivalente de cada idioma
    .replace(/<nav class="idiomas"[\s\S]*?<\/nav>/g, (n) => n.replace(/\bhref="[^"]*"/g, 'href="{selector}"'))
    .replace(/\b(href|src|srcset)="(?:\.\/|(?:\.\.\/)+)/g, '$1="{raiz}')
    .replace(/href="\{raiz\}#/g, 'href="#');
}

test('CA-4 · cabecera, pie y aviso de cookies idénticos en la portada y los cuatro legales de un mismo idioma (salvo {{raiz}}, aria-current y los enlaces del selector de idioma) (con la 004)', () => {
  // con la 004: en castellano, y en en/ y fr/ si el idioma está activo (sus rutas, de mapa-url.json)
  const mapa = JSON.parse(leer('datos/mapa-url.json'));
  const idiomas = JSON.parse(leer('datos/idiomas.json'));
  const rutaDe = (slug, i) => mapa.find((e) => e.ruta === `/${slug}/`).rutas[i].replace(/^\//, '') + 'index.html';
  const grupos = [{ portada: 'index.html', legales: LEGALES.map((s) => `${s}/index.html`) }];
  for (const i of ['en', 'fr']) {
    if (idiomas[i].activo) grupos.push({ portada: `${i}/index.html`, legales: LEGALES.map((s) => rutaDe(s, i)) });
  }
  for (const { portada: relPortada, legales } of grupos) {
    const portada = leer(relPortada);
    for (const nombre of Object.keys(BLOQUES)) {
      const esperado = bloque(portada, nombre, relPortada);
      for (const rel of legales) {
        assert.equal(bloque(leer(rel), nombre, rel), esperado, `${rel}: el bloque «${nombre}» no es el de ${relPortada}`);
      }
    }
  }
  // y lo que sí cambia, cambia bien: en un legal el menú lleva a la portada con ../
  assert.match(leer('cookies/index.html'), /<nav class="cab__nav"[^>]*>\s*<a href="\.\.\/#casa">La casa<\/a>/);
  assert.doesNotMatch(BLOQUES.cabecera.exec(leer('cookies/index.html'))[0], /aria-current="page"/, 'los legales no están en el menú (en el pie, su enlace sí lleva aria-current: CA-5 de la 002)');
});

test('§3.1.8 bis · existen aviso-legal/, privacidad/, cookies/ y accesibilidad/ con index.html y no los de la raíz', () => {
  for (const slug of LEGALES) {
    assert.ok(existe(`${slug}/index.html`), `falta ${slug}/index.html`);
    assert.ok(existe(`paginas/${slug}.src.html`), `falta paginas/${slug}.src.html`);
    for (const viejo of [`${slug}.html`, `${slug}.src.html`]) assert.ok(!existe(viejo), `sobra ${viejo} en la raíz`);
    const html = leer(`${slug}/index.html`);
    assert.doesNotMatch(html, /class="legal-(cab|pie)"/, `${slug}: sin la cabecera ni el pie propios de antes`);
    assert.match(html, /<html lang="es" data-raiz="\.\.\/"/, `${slug}: data-raiz de una subcarpeta`);
  }
  // ninguna página enlaza ya a los legales viejos
  for (const rel of paginasGeneradas()) assert.doesNotMatch(leer(rel), /href="[^"]*(aviso-legal|privacidad|cookies|accesibilidad)\.html"/, rel);
});

test('D-033 · los dos carteles de las ayudas públicas, en el aviso legal, y el pie de cada página los enlaza', () => {
  const sec = /<section id="ayudas-publicas"[\s\S]*?<\/section>/.exec(leer('aviso-legal/index.html'))[0];
  const imgs = [...sec.matchAll(/<img [^>]*src="\.\.\/(marca\/[^"]+)"[^>]*alt="([^"]+)"/g)];
  assert.deepEqual(imgs.map((m) => m[1]), ['marca/ayuda-inega-2025.png', 'marca/ayuda-turismo-2026.png']);
  for (const [, f] of imgs) assert.ok(existe(f), f);
  assert.match(imgs[0][2], /IN417Z/); assert.match(imgs[1][2], /TU503A/);
  for (const rel of paginasGeneradas().filter((x) => /id="pie"/.test(leer(x)))) assert.match(leer(rel), /href="[^"]*\/#ayudas-publicas"/, rel);
});

test('D-034 · el pie de cada página dice quién ha hecho la web, con enlace a undertactics.com', () => {
  for (const rel of paginasGeneradas().filter((x) => /id="pie"/.test(leer(x)))) assert.match(leer(rel), /<p class="pie__credito">[^<]+<a href="https:\/\/undertactics\.com\/" target="_blank" rel="noopener">Undertactics</, rel);
});

test('§3.1.8 bis · las fuentes de los legales son las que genera scripts/legales.mjs', () => {
  // los textos se cambian en legales.mjs: un retoque a mano en paginas/ se perdería
  const dir = copiaTemporal();
  execFileSync(process.execPath, [path.join(dir, 'scripts', 'legales.mjs')], { cwd: dir, stdio: 'pipe' });
  for (const slug of LEGALES) {
    const rel = `paginas/${slug}.src.html`;
    assert.equal(leer(rel, dir).replace(/\r\n/g, '\n'), leer(rel).replace(/\r\n/g, '\n'), `${rel} no coincide con lo que genera legales.mjs`);
  }
  assert.equal(leer('404.src.html', dir), leer('404.src.html'), 'legales.mjs ya no escribe el 404');
});

test('§3.1.8 bis · ningún legal dice «C/ Pedro Ballesteros», la dirección es «Rúa Pedro Ballesteros, 17» y salen el titular y el NIF (P-05)', () => {
  for (const slug of LEGALES) assert.ok(!leer(`${slug}/index.html`).includes('C/ Pedro Ballesteros'), `${slug}/index.html`);
  assert.ok(!leer('scripts/legales.mjs').includes('C/ Pedro Ballesteros'), 'scripts/legales.mjs');
  for (const slug of ['aviso-legal', 'privacidad']) {
    const html = leer(`${slug}/index.html`);
    assert.match(html, /<dd>Rúa Pedro Ballesteros, 17 · 15881 Lestedo, Boqueixón \(A Coruña\)<\/dd>/, slug);
    // el titular y el NIF, los que dio Patricia (P-05, 2026-12-05); ya sin el PENDIENTE
    assert.match(html, /<dt>Titular<\/dt><dd translate="no">Patricia Calvelo Casal<\/dd>/, slug);
    assert.match(html, /<dt>NIF<\/dt><dd translate="no">78793784Q<\/dd>/, slug);
    assert.ok(!html.includes('data-pendiente="P-05"'), `${slug}: sigue el PENDIENTE de P-05`);
  }
});

test('§8 · privacidad y cookies describen las tres marcas (casal-cookies, cdc-cortina y cdc-mrplan) (con la 003)', () => {
  const privacidad = leer('privacidad/index.html');
  const cookies = leer('cookies/index.html');
  assert.match(privacidad, /Tres marcas técnicas/);
  assert.match(privacidad, /<code>casal-cookies<\/code>, en el almacenamiento local/);
  assert.match(privacidad, /<code>cdc-cortina<\/code>, en el almacenamiento de la sesión[^<]*Se borra sola al cerrar el navegador\./);
  assert.match(privacidad, /<code>cdc-mrplan<\/code> \(almacenamiento de la sesión\)[^<]*se borra sola al cerrar el navegador\./);
  assert.match(privacidad, /<a href="\.\.\/cookies\/">cookies<\/a>/, 'privacidad enlaza a ../cookies/');
  assert.match(cookies, /<b>casal-cookies<\/b> \(almacenamiento local\)/);
  assert.match(cookies, /<b>cdc-cortina<\/b> \(almacenamiento de la sesión\)[^<]*se borra sola al cerrar el navegador\./);
  assert.match(cookies, /<b>cdc-mrplan<\/b> \(almacenamiento de la sesión\)[^<]*se borra sola al cerrar el navegador\./);
  assert.match(cookies, /en el pie de cada página/);
  assert.doesNotMatch(cookies, /pie de la portada/);
  for (const [slug, html] of [['privacidad', privacidad], ['cookies', cookies]]) assert.doesNotMatch(html, /[Uu]na sola cosa/, `${slug}: ya no es «una sola cosa»`);
});

test('§9 · 404.html no depende de ningún fichero relativo (con la 005)', () => {
  const html = leer('404.html');
  // con la 005 (§3.4): sus @font-face apuntan a /fuentes/…, una url() absoluta como sus enlaces
  // cada href/src/srcset es de otro dominio, data:, un ancla, tel:/mailto: o empieza por «/»
  const malas = [];
  for (const m of html.matchAll(/\b(href|src|srcset|imagesrcset|poster)\s*=\s*(["'])([\s\S]*?)\2/gi)) {
    const urls = /srcset$/i.test(m[1]) ? m[3].split(',').map((c) => c.trim().split(/\s+/)[0]) : [m[3].trim()];
    for (const u of urls) if (!/^(https:\/\/|data:|#|tel:|mailto:|\/(?!\/))/.test(u)) malas.push(`${m[1]}="${u}"`);
  }
  assert.deepEqual(malas, [], 'rutas relativas en 404.html');
  assert.doesNotMatch(html, /url\(\s*['"]?(?!data:|https:|\/(?!\/))/, 'url() relativo en el CSS en línea');
  assert.doesNotMatch(html, /<link[^>]+rel="stylesheet"[^>]+href="(?!https:)/, 'ninguna hoja de estilos propia: el CSS va en línea');
  assert.match(html, /<style>[\s\S]*--noche:[\s\S]*<\/style>/, 'el CSS va en línea');
  assert.match(html, /<img class="no__tejado" src="data:image\/png;base64,/, 'el logo va en línea');
  assert.match(html, /<a class="btn" href="\/">Volver a la portada<\/a>/, 'sin JavaScript, «Volver a la portada» va a la raíz');
  for (const h of ['/#casa', '/tu-habitacion/', '/#finca', '/pico-sacro-v2/', '/entorno/', '/#llegar', '/#reserva']) assert.ok(html.includes(`href="${h}"`), `el menú del 404 lleva a ${h}`);
});

test('§9 · el script del 404 pone el prefijo del escaparate a sus enlaces y en la raíz los deja (con la 004)', async () => {
  const { default: vm } = await import('node:vm');
  const html = leer('404.html');
  const codigo = /<script>([\s\S]*?)<\/script>/.exec(html)[1];
  const hrefs = [...html.matchAll(/<a\b[^>]*href="(\/[^"]*)"/g)].map((m) => m[1]);
  const ejecutar = (ruta) => {
    const enlaces = hrefs.map((h) => ({ h, getAttribute() { return this.h; }, setAttribute(k, v) { this.h = v; } }));
    const document = { querySelectorAll: (sel) => (sel === 'a[href^="/"]' ? enlaces : []) };
    vm.runInNewContext(codigo, { location: { pathname: ruta }, document });
    return enlaces.map((e) => e.h);
  };
  const pre = '/casa-de-casal-lestedo-web/';
  // con la 004 (§3.8), las líneas de los otros idiomas van antes: «Volver a la portada» es el enlace a «/»
  const portada = hrefs.indexOf('/');
  assert.ok(portada >= 0, '«Volver a la portada» a /');
  assert.deepEqual(ejecutar(pre + 'tu-habitacion/no-existe'), hrefs.map((h) => pre + h.slice(1)), 'con prefijo');
  assert.equal(ejecutar(pre + 'no-existe/')[portada], pre, '«Volver a la portada» con prefijo');
  assert.deepEqual(ejecutar('/tu-habitacion/no-existe'), hrefs, 'sin prefijo, igual');
  assert.equal(ejecutar('/no-existe')[portada], '/', '«Volver a la portada» en la raíz');
});

// T04 · mapa de URL y redirecciones

import { validarMapa, estaConstruida } from './lib/mapa-url.mjs';

const mapaUrl = () => leerJSON('datos/mapa-url.json');
const lineasDe = (rel, dir = RAIZ) => leer(rel, dir).split(/\r?\n/).filter((l) => l.trim() && !l.startsWith('#'));
const sinBarraFinal = (r) => (r.length > 1 && r.endsWith('/') ? r.slice(0, -1) : r);

/* Construye una copia temporal con `json` (texto o lista) como datos/mapa-url.json. */
const construirConMapa = (json) => construirCon('datos/mapa-url.json', () => (typeof json === 'string' ? json : JSON.stringify(json)));
const mapaDeEjemplo = (nombre) => fs.readFileSync(path.join(RAIZ, 'scripts', 'pruebas-datos', nombre), 'utf8');

/* Adónde va y con qué código la regla de una entrada 301 (004 §3.2): con
   idioma, 301 a la ruta de su destino en ese idioma si está activo en
   datos/idiomas.json, y 302 a su destino castellano si no. */
const idiomasWeb = () => leerJSON('datos/idiomas.json');
const reglaDe = (e, mapa, idiomas = idiomasWeb()) => {
  if (!e.idioma) return { a: e.destino, c: '301' };
  if (idiomas[e.idioma] && idiomas[e.idioma].activo === true) return { a: mapa.find((x) => x.ruta === e.destino).rutas[e.idioma], c: '301' };
  return { a: e.destino, c: '302' };
};
const inglesActivo = () => idiomasWeb().en.activo === true;

test('CA-8 · _redirects y .htaccess tienen una regla por cada entrada 301 (30 desde la spec 004, 33 desde D-028: con el inglés inactivo, las siete inglesas de 2020 y /en/galician-produce/ son 302) y ninguna por las pendiente (con la 003) (con la 004)', () => {
  const mapa = mapaUrl();
  const idiomas = idiomasWeb();
  const r301 = mapa.filter((e) => e.accion === '301');
  assert.equal(r301.length, 33, 'treinta y tres entradas 301 en el mapa (spec 004 §3.2 y D-028)');
  const redirects = lineasDe('_redirects').map((l) => l.split(/\s+/));
  const htaccess = lineasDe('.htaccess').filter((l) => l.startsWith('RedirectMatch'));
  assert.equal(htaccess.length, 33, '.htaccess: una RedirectMatch por cada 301');
  // el número de líneas de _redirects (48 + 16 o 64 según el inglés) va aparte, en «003 §3.6 · _redirects…» (C-33);
  // mientras, que no sobre ninguna: cada línea es una forma (con o sin barra) de un 301 del mapa, a su destino y con su código
  for (const [de, a, c] of redirects) {
    assert.ok(r301.some((e) => { const r = reglaDe(e, mapa, idiomas); return (de === e.ruta || de === sinBarraFinal(e.ruta) || de === e.ruta + '/') && a === r.a && c === r.c; }), `_redirects: sobra «${de} ${a} ${c}»`);
  }
  for (const e of r301) {
    const r = reglaDe(e, mapa, idiomas);
    assert.ok(redirects.some(([de, a, c]) => de === e.ruta && a === r.a && c === r.c), `_redirects: ${e.ruta} → ${r.a} (${r.c})`);
    // .htaccess escapa el punto de las rutas de fichero (/reservas.html → ^/reservas\.html/?$)
    assert.ok(htaccess.some((l) => l.startsWith(`RedirectMatch ${r.c} ^${sinBarraFinal(e.ruta).replace(/[.]/g, '\\.')}/?$ ${r.a}`)), `.htaccess: ${e.ruta} → ${r.a} (${r.c})`);
  }
  // ninguna regla por las pendiente (ni por las pagina o nueva)
  for (const e of mapa.filter((x) => x.accion !== '301')) {
    const r = sinBarraFinal(e.ruta);
    if (r === '/') continue;
    assert.ok(!redirects.some(([de]) => de === e.ruta || de === r), `_redirects no redirige ${e.ruta} (${e.accion})`);
    assert.ok(!htaccess.some((l) => l.includes(`^${r}/?$`)), `.htaccess no redirige ${e.ruta} (${e.accion})`);
  }
});

test('CA-27 · mapa-url.json tiene 60 entradas y cumple las reglas de §3.2 (con la 002) (con la 003) (con la 004)', () => {
  const mapa = mapaUrl();
  assert.equal(mapa.length, 60);
  assert.deepEqual(validarMapa(mapa), []);
  const cuenta = {};
  for (const e of mapa) cuenta[e.accion] = (cuenta[e.accion] || 0) + 1;
  assert.deepEqual(cuenta, { pagina: 23, '301': 33, nueva: 4 }, '54 viejas (23 + 31), 4 nuevas y las dos 301 de las rutas inglesa y francesa de /manjares-gallegos/ (spec 002 §3.2; la 003 pasa tres pendiente a 301, §3.6; la 004, las siete inglesas de 2020, §3.2; D-028, manjares-gallegos a 301)');
  for (const e of mapa) {
    assert.match(e.ruta, /^\/[a-z0-9\-/.]*$/, e.ruta);
    assert.ok(['ruta', 'accion', 'destino', 'spec', 'nota'].every((k) => k in e), `${e.ruta}: tiene los cinco campos`);
  }
  // los que dice la tabla de §3.2
  const de = (r) => mapa.find((e) => e.ruta === r);
  assert.equal(de('/hoteles-con-encanto-v2/').destino, '/entorno/');
  assert.equal(de('/confirmacion.html').accion, 'pagina');
  assert.equal(de('/home/').destino, '/');   // 004 §3.2: su destino castellano; idioma "en" decide si va a la ruta inglesa
  for (const r of ['/aviso-legal/', '/privacidad/', '/cookies/', '/accesibilidad/']) assert.equal(de(r).accion, 'nueva', r);
});

test('CA-27 · un destino //otro.com hace fallar la construcción', () => {
  const r = construirConMapa(mapaDeEjemplo('mapa-url-destino-externo.json'));
  assert.equal(r.ok, false);
  assert.match(r.salida, /mapa-url\.json: .*el destino «\/\/otro\.com»/);
  // y no escribe nada: el _redirects de la copia sigue siendo el de antes
  assert.equal(leer('_redirects', r.dir), leer('_redirects'));
});

test('CA-27 · una ruta repetida hace fallar la construcción', () => {
  const r = construirConMapa(mapaDeEjemplo('mapa-url-ruta-repetida.json'));
  assert.equal(r.ok, false);
  assert.match(r.salida, /\/entorno\/\): ruta repetida/);
});

test('CA-27 · una cadena de 301 hace fallar la construcción', () => {
  const r = construirConMapa(mapaDeEjemplo('mapa-url-cadena.json'));
  assert.equal(r.ok, false);
  assert.match(r.salida, /\/a\/: cadena de 301/);
});

test('CA-27 · un bucle de 301 hace fallar la construcción', () => {
  const r = construirConMapa(mapaDeEjemplo('mapa-url-bucle.json'));
  assert.equal(r.ok, false);
  assert.match(r.salida, /bucle de 301/);
  // también un 301 a sí mismo
  const solo = construirConMapa([{ ruta: '/', accion: 'pagina', destino: '/', rutas: { en: '/en/', fr: '/fr/' }, spec: '001', nota: '' }, { ruta: '/a/', accion: '301', destino: '/a/', spec: '001', nota: '' }]);
  assert.equal(solo.ok, false);
  assert.match(solo.salida, /bucle de 301/);
});

test('§3.2 · un 301 a una dirección pendiente, que no está o con una ruta fuera de la regla hace fallar la construcción', () => {
  const base = [{ ruta: '/', accion: 'pagina', destino: '/', rutas: { en: '/en/', fr: '/fr/' }, spec: '001', nota: '' }, { ruta: '/home/', accion: 'pendiente', destino: '/en/', spec: '004', nota: '' }];
  const casos = {
    'a una pendiente': [...base, { ruta: '/a/', accion: '301', destino: '/home/', spec: '001', nota: '' }],
    'a una que no está': [...base, { ruta: '/a/', accion: '301', destino: '/no-esta/', spec: '001', nota: '' }],
    'a otro dominio': [...base, { ruta: '/a/', accion: '301', destino: 'https://otro.com/', spec: '001', nota: '' }],
    'ruta con mayúsculas': [...base, { ruta: '/Inicio/', accion: '301', destino: '/', spec: '001', nota: '' }],
    'ruta con un segmento «.»': [...base, { ruta: '/./inicio/', accion: '301', destino: '/', spec: '001', nota: '' }],
  };
  for (const [nombre, mapa] of Object.entries(casos)) assert.equal(construirConMapa(mapa).ok, false, nombre);
});

test('CA-27 · .htaccess lleva ErrorDocument 404 /404.html y cada regla es RedirectMatch 301 ^…/?$ (o 302, las inglesas de 2020 con el inglés inactivo) (con la 004)', () => {
  const lineas = lineasDe('.htaccess');
  assert.ok(lineas.includes('ErrorDocument 404 /404.html'));
  for (const l of lineas.filter((x) => x !== 'ErrorDocument 404 /404.html')) {
    assert.match(l, /^RedirectMatch 30[12] \^\/[a-z0-9\-/\\.]*\/\?\$ \/[a-z0-9\-/.]*$/, l);
  }
});

test('§3.2 · _redirects lleva la forma con barra y sin barra de cada 301, a su destino y con su código (con la 004)', () => {
  const lineas = lineasDe('_redirects');
  const mapa = mapaUrl();
  for (const e of mapa.filter((x) => x.accion === '301')) {
    const r = reglaDe(e, mapa);
    assert.ok(lineas.includes(`${e.ruta} ${r.a} ${r.c}`), `${e.ruta} con barra`);
    assert.ok(lineas.includes(`${sinBarraFinal(e.ruta)} ${r.a} ${r.c}`), `${e.ruta} sin barra`);
  }
  for (const l of lineas) assert.match(l, /^\/[a-z0-9\-/.]* \/[a-z0-9\-/.]* 30[12]$/, l);
});

test('§3.2 · estaConstruida: /, /aviso-legal/ y /condiciones-de-reserva/ sí; una pagina sin fuente, no (con la 003)', () => {
  assert.equal(estaConstruida('/'), true);
  assert.equal(estaConstruida('/condiciones-de-reserva/'), true, 'pagina de la 003, con su fuente (T09)');
  // la 003 construyó la última pagina sin fuente: el caso «sin fuente», con un mapa de prueba
  assert.equal(estaConstruida('/sin-hacer/', RAIZ, [{ ruta: '/sin-hacer/', accion: 'pagina', destino: '/sin-hacer/', spec: '003', nota: '' }]), false, 'una pagina sin fuente no está construida');
  assert.equal(estaConstruida('/inicio/'), false, 'un 301 no es una página');
  assert.equal(estaConstruida('/home/'), false, 'una pendiente no es una página');
  assert.equal(estaConstruida('/no-esta/'), false, 'fuera del mapa');
  assert.equal(estaConstruida('/confirmacion.html'), fs.existsSync(path.join(RAIZ, 'confirmacion.src.html')));
  // /aviso-legal/ está construida en cuanto existe paginas/aviso-legal.src.html (T03)
  const dir = copiaTemporal();
  fs.mkdirSync(path.join(dir, 'paginas'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'paginas', 'aviso-legal.src.html'), paginaEjemplo('aviso-legal'));
  assert.equal(estaConstruida('/aviso-legal/', dir), true);
  assert.equal(estaConstruida('/privacidad/', dir), fs.existsSync(path.join(dir, 'paginas', 'privacidad.src.html')));
  if (fs.existsSync(path.join(RAIZ, 'paginas', 'aviso-legal.src.html'))) assert.equal(estaConstruida('/aviso-legal/'), true);
});

// T05 · datos de temporada

const datosCasa = (html) => {
  const m = /<script type="application\/json" id="datos-casa">([\s\S]*?)<\/script>/.exec(html);
  return m ? JSON.parse(m[1]) : null;
};
const pieDePiscina = (html) => (/<picture data-foto="piscina">[\s\S]*?<figcaption>([^<]*)<\/figcaption>/.exec(html) || [])[1];
const listaPiscina = (html) => (/<li><b>Piscina de agua salada<\/b>([^<]*)<\/li>/.exec(html) || [])[1];
/* Construye una copia temporal cambiando datos/casa.json con `cambiar(casa)`. */
const construirConCasa = (cambiar) => construirCon('datos/casa.json', (t) => { const c = JSON.parse(t); cambiar(c); return JSON.stringify(c, null, 2); });

test('CA-12 · la piscina dice «1 jun – 20 sep» en el pie de foto y «del 1 de junio al 20 de septiembre» en la lista', () => {
  const html = leer('index.html');
  assert.equal(pieDePiscina(html), 'Piscina de agua salada, 1 jun – 20 sep');
  assert.equal(listaPiscina(html), '60 m², con zona para adultos y para niños, del 1 de junio al 20 de septiembre.');
});

test('CA-12 · con hasta=09-30 cambian el pie de foto, la lista y datos-casa (con la 004)', () => {
  // con la 004: la copia con los idiomas del repo, porque compara su portada con la del repo
  const r = construirCon('datos/casa.json', (t) => { const c = JSON.parse(t); c.piscina.hasta = '09-30'; return JSON.stringify(c, null, 2); }, { conIdiomas: true });
  assert.ok(r.ok, r.salida);
  const html = leer('index.html', r.dir);
  assert.equal(pieDePiscina(html), 'Piscina de agua salada, 1 jun – 30 sep');
  assert.match(listaPiscina(html), /del 1 de junio al 30 de septiembre\.$/);
  assert.equal(datosCasa(html).piscina.hasta, '09-30');
  // y el resto de la portada no cambia
  assert.equal(html.replace(/30 sep|30 de septiembre|"hasta":"09-30"/g, ''), leer('index.html').replace(/20 sep|20 de septiembre|"hasta":"09-20"/g, ''));
});

test('§3.3 · un hasta anterior a desde o mal escrito hace fallar la construcción; también un casa.json con precios (con la 003)', () => {
  const casos = {
    'hasta antes que desde': (c) => { c.piscina.hasta = '05-20'; },
    'hasta igual a desde': (c) => { c.piscina.hasta = c.piscina.desde; },
    'sin cero delante': (c) => { c.piscina.hasta = '9-20'; },
    'día que no existe': (c) => { c.piscina.desde = '06-31'; },
    'mes que no existe': (c) => { c.piscina.hasta = '13-01'; },
    'temporada mal escrita': (c) => { c.temporadas.entera.desde = 'noviembre'; },
    'temporadas que no se reparten el año': (c) => { c.temporadas.habitaciones.hasta = '09-30'; },
    'temporadas que se pisan': (c) => { c.temporadas.entera.desde = '10-15'; },
    // 003 §3.7: la web no publica precios; irían a datos-casa en cada página
    'con precios': (c) => { c.precios = { desde: { torre: 70 } }; },
  };
  for (const [nombre, cambiar] of Object.entries(casos)) {
    const r = construirConCasa(cambiar);
    assert.equal(r.ok, false, `${nombre}: la construcción debería fallar`);
    assert.match(r.salida, /datos\/casa\.json: /, nombre);
  }
  assert.match(construirConCasa(casos['hasta antes que desde']).salida, /piscina\.hasta \(05-20\) tiene que ser posterior a piscina\.desde \(06-01\)/);
  assert.match(construirConCasa(casos['con precios']).salida, /«precios» ya no va aquí.*spec 003 §3\.7/);
});

test('§3.3 · una fecha de la piscina o un importe en euros escritos a mano en un .src.html, un parcial o js/*.js hacen fallar la construcción (con la 003)', () => {
  const casos = [
    ['index.src.html', conEnlace('<p>Piscina, 1 jun – 15 sep</p>'), /15 sep/],
    ['index.src.html', conEnlace('<p>Abierta del 1 de junio al 20 de septiembre</p>'), /20 de sep/],
    ['index.src.html', conEnlace('<p>Abierta hasta el 15</p>'), /hasta el 15/],
    // 003 §3.7: cualquier importe, no solo los precios de antes
    ['index.src.html', conEnlace('<p><b>70 €</b> desde</p>'), /«70 €» escrito a mano \(importe en euros\)/],
    ['index.src.html', conEnlace('<p>1.190&nbsp;€ dos noches</p>'), /«1\.190&nbsp;€»/],
    ['index.src.html', conEnlace('<p><b>64</b> € la noche</p>'), /«64<\/b> €»/],
    ['parciales/pie.html', (h) => h + '\n<p>Desde 49 € la noche</p>\n', /parciales\/pie\.html: .*«49 €»/],
    ['paginas/prueba.src.html', () => paginaEjemplo('casa', '<p>La casa entera, 612 euros una noche</p>'), /paginas\/prueba\.src\.html: .*«612 euros»/],
    ['js/main.js', (j) => j + "\nconst x = 'desde 85,50 € la noche';\n", /js\/main\.js: .*«85,50 €»/],
  ];
  for (const [rel, cambiar, re] of casos) {
    const r = construirCon(rel, cambiar);
    assert.equal(r.ok, false, `${rel}: debería fallar (${re})`);
    assert.match(r.salida, /escrito a mano/, rel);
    assert.match(r.salida, re, rel);
  }
});

test('§3.3 · en las fuentes, los parciales y js/ no queda la piscina ni ningún importe en euros escrito a mano (con la 003)', () => {
  const ficheros = ['index.src.html', ...fs.readdirSync(path.join(RAIZ, 'js')).filter((f) => f.endsWith('.js')).map((f) => 'js/' + f)];
  for (const d of ['paginas', 'parciales']) {
    if (fs.existsSync(path.join(RAIZ, d))) ficheros.push(...fs.readdirSync(path.join(RAIZ, d)).filter((f) => f.endsWith('.html')).map((f) => `${d}/${f}`));
  }
  for (const rel of ficheros) {
    const t = leer(rel);
    for (const malo of ['15 sep', 'hasta el 15']) assert.ok(!t.includes(malo), `${rel}: «${malo}»`);
    // sin los comentarios de bloque, como la construcción (003 PD-5)
    const sin = t.replace(rel.endsWith('.js') ? /\/\*[\s\S]*?\*\//g : /<!--[\s\S]*?-->/g, ' ');
    assert.doesNotMatch(sin, /\d+([,.]\d+)?(\s|&nbsp;|&#160;|<\/b>)*(€|&euro;|euros?\b)/i, rel);
  }
});

test('§3.3 · cada página lleva <script type="application/json" id="datos-casa">', () => {
  const casa = leerJSON('datos/casa.json');
  const sinComentarios = JSON.parse(JSON.stringify(casa, (k, v) => (k.startsWith('_') ? undefined : v)));
  for (const rel of paginasGeneradas()) {
    const html = leer(rel);
    assert.deepEqual(datosCasa(html), sinComentarios, rel);
    assert.equal(html.match(/id="datos-casa"/g).length, 1, `${rel}: uno solo`);
    assert.ok(html.indexOf('id="datos-casa"') < html.indexOf('</head>'), `${rel}: en el <head>, antes de los scripts`);
  }
  const { dir } = conEjemplo();
  assert.deepEqual(datosCasa(leer('prueba/index.html', dir)), sinComentarios, 'prueba/index.html');
});

test('§3.3 · las notas del HTML salen de casa.json; las fichas y el panel, sin precio (con la 003)', () => {
  const html = leer('index.html');
  assert.match(html, /<li><b>9,6<\/b><span>Booking<br>302 comentarios<\/span><\/li>/);
  assert.match(html, /<li><b>4,9<\/b><span>Google<br>315 reseñas<\/span><\/li>/);
  assert.match(html, /<li><b>4,7<\/b><span>Tripadvisor<br>79 opiniones<\/span><\/li>/);
  // las fichas de los tipos están en /tu-habitacion/ desde T08; sin «desde» (003 §3.7): la frase y «Ver fechas»
  const habs = leer('tu-habitacion/index.html');
  for (const tipo of ['clasica', 'confort', 'torre', 'terraza', 'familiar']) {
    assert.match(habs, new RegExp(`</h3><p>[^<]+</p><a class="enlace" href="\\.\\./\\?tipo=${tipo}#reserva">`), tipo);
  }
  assert.doesNotMatch(html, /data-tipo="confort"/, 'el panel: sin «Ver fechas» por tipo (Patricia, 2026-12-15)');
  const r = construirConCasa((c) => { c.notas.google.nota = 4.8; c.notas.google.recuento = 320; });
  assert.ok(r.ok, r.salida);
  const otro = leer('index.html', r.dir);
  assert.match(otro, /Google<br>320 reseñas/);
  // opiniones (CA-18): la nota y el recuento de Google, también de casa.json
  assert.match(otro, /<h2 class="tit" id="op-tit" data-partir>4,8 en <em>Google<\/em><\/h2>\s*<p class="op__recuento">320 reseñas<\/p>/);
});

// T06 · el JS partido en comun.js y main.js

/* Los <script src> de una página, en orden, sin ?v= ni la raíz relativa. */
const scriptsDe = (html) => [...html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)].map((m) => m[1].replace(/\?v=[0-9a-f]+$/, '').replace(/^(?:\.\/|(?:\.\.\/)+)/, ''));

/* C-21 (a), 2026-11-18: las páginas interiores llevan Lenis (la misma de la
   portada) antes que comun.js, que lo arranca, y nada más. Con la 005 (§3.4),
   desde vendor/ de la propia web (scriptsDe le quita la raíz relativa). */
const LENIS = 'vendor/lenis-1.0.42/lenis.min.js';
const JS_INTERIOR = [LENIS, 'js/comun.js'];

test('§3.1.4 bis · comun.js y Lenis (C-21) en todas las páginas salvo las que llevan `sinLenis` (con la 003); sol.js, main.js, reserva.js, GSAP y ScrollTrigger solo en la portada, después de comun.js, y fechas.js antes de reserva.js (con la 003; con la 005, Lenis de vendor/)', () => {
  const portada = scriptsDe(leer('index.html'));
  const propios = portada.filter((s) => s.startsWith('js/'));
  assert.deepEqual(propios, ['js/comun.js', 'js/sol.js', 'js/main.js', 'js/fechas.js', 'js/reserva.js'], 'la portada: comun.js antes que los suyos, y fechas.js antes que reserva.js (003 PD-3)');
  const libs = portada.filter((s) => /gsap|ScrollTrigger|lenis/i.test(s));
  assert.equal(libs.length, 3, 'GSAP, ScrollTrigger y Lenis en la portada');
  assert.ok(libs.includes(LENIS), 'la portada carga la misma Lenis que las interiores');
  for (const l of libs) assert.ok(portada.indexOf(l) < portada.indexOf('js/comun.js'), `${l} antes que comun.js (Lenis lo arranca comun.js)`);
  const { dir } = conEjemplo();
  const interiores = [...LEGALES.map((s) => [`${s}/index.html`, RAIZ]), ['prueba/index.html', dir]];
  for (const [rel, d] of interiores) assert.deepEqual(scriptsDe(leer(rel, d)), JS_INTERIOR, `${rel}: solo Lenis y comun.js`);
  // con la 003 (C-26 a, PD-4.3): Lenis antes de comun.js en todas, salvo las que llevan "sinLenis": true, que no lo cargan
  const fuentesRaiz = fs.readdirSync(RAIZ).filter((f) => f.endsWith('.src.html') && f !== 'index.src.html' && existe(f.slice(0, -'.src.html'.length) + '.html'));
  // (la 404 no lleva el parcial de scripts: solo su script en línea)
  const todas = [...paginasGeneradas().filter((r) => r !== 'index.html' && r !== '404.html'), ...fuentesRaiz.filter((f) => f !== '404.src.html').map((f) => f.slice(0, -'.src.html'.length) + '.html')];
  for (const rel of todas) {
    const src = rel.endsWith('/index.html') ? `paginas/${rel.split('/')[0]}.src.html` : rel.replace(/\.html$/, '.src.html');
    const sin = /^\s*<!--pagina\s+\{[\s\S]*?"sinLenis"\s*:\s*true[\s\S]*?\}\s*-->/.test(leer(src));
    const js = scriptsDe(leer(rel));
    if (sin) assert.ok(!js.includes(LENIS), `${rel}: lleva sinLenis y carga Lenis`);
    else assert.ok(js.includes(LENIS) && js.indexOf(LENIS) < js.indexOf('js/comun.js'), `${rel}: Lenis antes de comun.js`);
  }
});

test('§3.1.7 · la marca de la cortina es la misma en el <head>, en main.js y en las cookies, y con ancla no hay cortina', () => {
  const marca = (/sessionStorage\.getItem\('([^']+)'\)/.exec(leer('parciales/head.html')) || [])[1];
  assert.equal(marca, 'cdc-cortina', 'el script del <head> lee cdc-cortina');
  assert.match(leer('js/main.js'), new RegExp(`MARCA_CORTINA = '${marca}'[\\s\\S]*sessionStorage\\.setItem\\(MARCA_CORTINA`), 'main.js la guarda al retirar la cortina');
  assert.match(leer('cookies/index.html'), new RegExp(`<b>${marca}</b>`), 'la política de cookies la cuenta');
  const cabeza = /<script>\s*\(function \(d\)[\s\S]*?<\/script>/.exec(leer('index.html'));
  assert.ok(cabeza && cabeza.index < leer('index.html').indexOf('</head>'), 'el script va en el <head> de la portada');
  assert.match(cabeza[0], /location\.hash\.length > 1 \|\| sessionStorage\.getItem\('cdc-cortina'\)\) h\.classList\.add\('cortina-fuera'\)/);
  assert.match(cabeza[0], /try \{\s*if \(location\.hash/, 'dentro de try: si sessionStorage falla, la cortina sale como siempre');
  for (const s of LEGALES) assert.doesNotMatch(leer(`${s}/index.html`), /id="cortina"/, `${s}: las interiores nunca llevan cortina`);
});

test('§3.1.4 bis · main.js ya no tiene cabecera, menú, cookies, barra ni carrusel; las rutas propias del JS salen de data-raiz (con la 003) (con la 004)', () => {
  const main = leer('js/main.js');
  for (const s of ["'#cab'", "'#menu-btn'", "'#cookies'", "'#ck-si'", "'#barra'", "'pointerdown'", "'#leyendas-lista'", "'#regla'", "new Lenis"]) {
    assert.ok(!main.includes(s), `main.js no debería tener ${s}`);
  }
  const comun = leer('js/comun.js');
  for (const s of ["$('#cab')", "$('#menu-btn')", "$('#cookies')", "$('#barra')", 'function carrusel', "$('#leyendas-lista')", "$('#regla')"]) assert.ok(comun.includes(s), `comun.js tiene ${s}`);
  // ninguna ruta propia escrita desde la raíz del documento
  for (const f of ['js/main.js', 'js/comun.js', 'js/reserva.js', 'js/pico3d.js']) {
    assert.doesNotMatch(leer(f), /(?<!raiz \+ )['"`](?:img|datos|css|js)\//, `${f}: rutas propias con data-raiz`);
    assert.doesNotMatch(leer(f), /href="[a-z-]+\.html"/, `${f}: sin enlaces a .html sueltos`);
  }
  assert.match(leer('js/main.js'), /`\$\{R\}img\/fotos\//);
  assert.match(leer('js/pico3d.js'), /raiz \+ 'img\/terreno\/'/);
  // con la 003: el enlace que pinta reserva.js es el «Más información» de la nota de consentimiento, a Cookies;
  // con la 004 (§3.6), a la de su idioma: data-raiz-idioma + data-ruta-cookies, sin la ruta escrita en el JS
  assert.match(leer('js/reserva.js'), /href="\{cookies\}"[^\n]*cookies: RI \+ rutas\.cookies/);
});

// T07 · t() y el script de cadenas

import vm from 'node:vm';   // (las import suben solas al principio del módulo)
const cadenas = () => import(new URL('./cadenas.mjs', import.meta.url));

test('CA-28 · scripts/cadenas.mjs no encuentra cadenas fuera de t() que no estén en las excepciones', async () => {
  const { comprobar } = await cadenas();
  const r = comprobar(RAIZ);
  assert.deepEqual(r.errores, [], 'cadenas fuera de t() y sin excepción');
  assert.deepEqual(r.sinUso, [], 'excepciones que ya no usa nadie');
  assert.ok(r.revisadas > 500, `revisa de verdad js/*.js (${r.revisadas} literales)`);
});

test('CA-28 · la comprobación caza el texto suelto y deja pasar lo que no es texto', async () => {
  const { comprobar } = await cadenas();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'casal-cadenas-'));
  temporales.push(dir);
  fs.mkdirSync(path.join(dir, 'js'));
  fs.mkdirSync(path.join(dir, 'scripts'));
  const probar = (js, excepciones = { exactas: { eventos: ['click'] } }) => {
    fs.writeFileSync(path.join(dir, 'js', 'prueba.js'), js);
    fs.writeFileSync(path.join(dir, 'scripts', 't-excepciones.json'), JSON.stringify(excepciones));
    return comprobar(dir);
  };
  const base = "b.addEventListener('click', f);\n";
  assert.deepEqual(probar(base).errores, [], 'lo de la lista pasa');
  // lo que no es texto: en t(), sin dos letras, comentarios, regex, etiquetas y huecos de una plantilla
  const limpio = probar(base + [
    "el.textContent = t('Quedan {n} habitaciones', { n });",
    "x.textContent = CASAL.t('Hola');",
    "const s = ' · ', m = '—', n = 'E';",
    "// 'un comentario con texto'",
    "/* 'otro comentario' */",
    "const re = /^\\S+@\\S+\\.\\S{2,}$/, re2 = (a) => a.replace(/abc/g, '');",
    "h.innerHTML = `<div class=\"nada\">${t('Elige una habitación.')}</div>`;",
    "h.innerHTML = `<button type=\"button\" class=\"${c.join(' ')}\" data-k=\"${k}\">${d}</button>`;",
  ].join('\n'));
  assert.deepEqual(limpio.errores, []);
  // lo que sí es texto visible fuera de t()
  const casos = [
    ["el.textContent = 'Hola, mundo';", /Hola, mundo/],
    ["el.textContent = 'Quedan ' + n + ' habitaciones';", /Quedan/],
    ['h.innerHTML = `<div class="nada">Elige una habitación.</div>`;', /Elige una habitación/],
    ['h.innerHTML = `<button aria-label="Mes anterior">‹</button>`;', /Mes anterior/],
    ["img.alt = cond ? t('Uno') : 'Dos fotos';", /Dos fotos/],
    ["el.textContent = t(`Quedan ${n}`);", /la clave de t\(\) no puede llevar/],
    ["el.textContent = set('Hola');", /Hola/],
  ];
  for (const [linea, re] of casos) {
    const r = probar(base + linea + '\n');
    assert.ok(r.errores.length >= 1, `debería avisar: ${linea}`);
    assert.match(r.errores.join('\n'), re);
    assert.match(r.errores[0], /js\/prueba\.js:2:/, 'con fichero y línea');
  }
  // una excepción que ya no se usa también es un fallo
  assert.deepEqual(probar(base, { exactas: { eventos: ['click', 'keydown'] } }).sinUso, ['keydown']);
});

/* comun.js en un DOM mínimo, para usar su t() de verdad. */
function cargarComun(dic) {
  const nada = () => null, vacio = () => [];
  const html = { dataset: { raiz: './' }, lang: 'es', classList: { add() {}, contains: () => false } };
  const ctx = {
    document: { documentElement: html, readyState: 'complete', querySelector: nada, querySelectorAll: vacio },
    matchMedia: () => ({ matches: false }),
    IntersectionObserver: class { observe() {} },
    getComputedStyle: () => ({}),
    addEventListener() {}, setTimeout() {}, location: { hash: '' },
    Intl, Object, String, Array, Math, Promise, JSON, URL,
  };
  ctx.window = ctx;
  if (dic) ctx.CASAL_T = dic;
  vm.runInNewContext(leer('js/comun.js'), ctx);
  return ctx.CASAL;
}

test('CA-20 · t(): con el castellano devuelve el mismo texto, rellena los huecos y usa el diccionario si lo hay', () => {
  const { t } = cargarComun();
  assert.equal(t('Quedan {n} habitaciones', { n: 3 }), 'Quedan 3 habitaciones');
  assert.equal(t('<b>{precio} €</b> desde, por noche', { precio: '1.190' }), '<b>1.190 €</b> desde, por noche', 'el HTML va entero en la clave');
  assert.equal(t('Sin huecos'), 'Sin huecos');
  assert.equal(t('Falta {x}', {}), 'Falta {x}', 'un hueco sin valor se queda como está');
  const en = cargarComun({ 'Quedan {n} habitaciones': '{n} rooms left' }).t;
  assert.equal(en('Quedan {n} habitaciones', { n: 2 }), '2 rooms left');
  assert.equal(en('Otra frase'), 'Otra frase', 'lo que no está en el diccionario sale como la clave');
});

test('§3.1.11 · fechas con Intl en el idioma de la página: sin meses escritos a mano ni «es-ES» fijo; los botones de los meses siguen en Ene…Dic', () => {
  for (const f of ['js/comun.js', 'js/main.js', 'js/reserva.js']) {
    const js = leer(f);
    assert.doesNotMatch(js, /'es-ES'/, `${f}: el idioma sale de <html lang>`);
    assert.doesNotMatch(js, /'(Enero|Febrero|Septiembre|Diciembre)'|\['L', 'M', 'X'/, `${f}: meses y días con Intl.DateTimeFormat`);
  }
  assert.match(leer('js/main.js'), /new Intl\.DateTimeFormat\(idioma, \{ month: 'long', timeZone: 'UTC' \}\)[\s\S]*mayus\(fMes\.format\(Date\.UTC\(2001, m, 15\)\)\)/);
  // la misma cuenta que main.js: en castellano, las tres letras de siempre
  const { mayus } = cargarComun();
  const fMes = new Intl.DateTimeFormat('es', { month: 'long', timeZone: 'UTC' });
  const cortos = Array.from({ length: 12 }, (x, m) => mayus(fMes.format(Date.UTC(2001, m, 15))).slice(0, 3));
  assert.deepEqual(cortos, ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic']);
});

// T08 · plantilla interior y /tu-habitacion/

const TIPOS_CASA = ['clasica', 'confort', 'torre', 'terraza', 'familiar'];
const clasesDe = (html) => [...html.matchAll(/\bclass="([^"]*)"/g)].flatMap((m) => m[1].split(/\s+/));
/* Los id de dentro de <main> (la cabecera, el pie y las cookies son comunes y van fuera). */
const idsDeMain = (html) => {
  const main = /<main\b[^>]*>([\s\S]*)<\/main>/.exec(html);
  return main ? [...main[1].matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]) : [];
};

test('CA-13 · la portada no tiene fichas .tipo ni .tabla-habs', () => {
  const html = leer('index.html');
  const clases = clasesDe(html);
  for (const c of ['tipo', 'tipos', 'tabla-habs', 'tabla-envoltura']) assert.ok(!clases.includes(c), `la portada tiene .${c}`);
  assert.doesNotMatch(html, /data-reservar=/, 'quedan botones «Ver fechas» de las fichas');
  // en su lugar, el enlace a la página
  assert.match(html, /<a class="btn btn--hueco" href="\.\/tu-habitacion\/">Ver todas las habitaciones<\/a>/);
});

test('CA-13 · /tu-habitacion/ tiene las cinco fichas, sin precio, y cada «Ver fechas» lleva a ?tipo=…#reserva; la tabla, sin columna «Desde» (con la 003)', () => {
  const html = leer('tu-habitacion/index.html');
  const fichas = [...html.matchAll(/<li class="tipo" data-tipo="([a-z]+)"[\s\S]*?<\/li>/g)];
  assert.deepEqual(fichas.map((m) => m[1]), TIPOS_CASA, 'las cinco fichas, en el orden de la portada');
  for (const [li, tipo] of fichas) {
    assert.match(li, /<picture data-foto="hab-/, `${tipo}: foto`);
    assert.match(li, /<p class="eti">[^<]+<\/p><h3>[^<]+<\/h3><p>[^<]+<\/p>/, `${tipo}: planta, nombre y frase`);
    assert.match(li, new RegExp(`<a class="enlace" href="\\.\\./\\?tipo=${tipo}#reserva">Ver fechas`), `${tipo}: «Ver fechas»`);
    assert.doesNotMatch(li, /tipo__desde|€/, `${tipo}: sin precio (003 §3.7)`);
  }
  // la tabla sale siempre (no depende de la densidad sobria), sin columna «Desde» (003 §3.7)
  // el título va fuera de la zona que se desplaza, y la tabla y la zona lo usan de nombre (auditoría 2026-12-18)
  assert.match(html, /<h3 class="tabla-habs__tit" id="tabla-habs-tit">Las habitaciones, de un vistazo<\/h3>\s*<div class="tabla-envoltura"[^>]*>\s*<table class="tabla-habs" role="table" aria-labelledby="tabla-habs-tit">/);
  assert.doesNotMatch(html, /<caption/, "sin caption: el título está fuera");
  assert.doesNotMatch(html, /solo-sobria/);
  const tabla = (/<table class="tabla-habs"[^>]*>[\s\S]*?<\/table>/.exec(html) || [''])[0];
  assert.deepEqual([...((/<thead\b[^>]*>([\s\S]*?)<\/thead>/.exec(tabla) || ['', ''])[1]).matchAll(/<th\b[^>]*>([^<]*)<\/th>/g)].map((m) => m[1]), ['Tipo', 'Planta', 'Camas', 'Lo suyo']);
  // cada fila, con tantas celdas como columnas
  const filas = [...tabla.matchAll(/<tr\b[^>]*>(?:(?!<\/tr>)[\s\S])*<\/tr>/g)].map((m) => m[0]);
  assert.equal(filas.length, 7, "la cabecera y seis filas");
  for (const fila of filas) assert.equal((fila.match(/<t[hd]\b/g) || []).length, 4, fila);
  // en el móvil la tabla se apila: cada celda lleva la etiqueta de su columna
  for (const fila of filas.slice(1)) assert.deepEqual([...fila.matchAll(/<td\b[^>]*\bdata-label="([^"]+)"/g)].map((m) => m[1]), ["Planta", "Camas", "Lo suyo"], fila);
  assert.doesNotMatch(tabla, /€|Consultar/, 'la tabla sin precios');
  // «Cada habitación, una leyenda» con las fotos de los nombres
  assert.match(html, /<h2>Cada habitación, una leyenda<\/h2>/);
  const nombres = (/<ul class="nombres__lista">([\s\S]*?)<\/ul>/.exec(html) || ['', ''])[1];
  assert.equal(nombres.match(/<li\b/g).length, 9, 'los nueve nombres (Patricia, 2026-11-18)');
  // las nueve con foto: Pico Sacro y Reina Lupa repiten la de su tarjeta, con excepción de Álvaro (2026-12-15, D-029)
  assert.equal(nombres.match(/<picture /g).length, 9);
  assert.doesNotMatch(nombres, /sin-foto/);
  assert.match(nombres, /<picture data-foto="hab-familiar">[\s\S]*?<span>Pico Sacro<\/span>/);
  assert.match(nombres, /<picture data-foto="hab-clasica">[\s\S]*?<span>Reina Lupa<\/span>/);
});

test('§3.1.10 · /tu-habitacion/ usa la plantilla: portadilla, «¿Te quedas?», cabecera, pie y cookies comunes (con la 002: description definitiva; con la 004: <html> con data-raiz-idioma y data-ruta-*)', () => {
  const html = leer('tu-habitacion/index.html');
  assert.match(html, /<title>Tu habitación · Casa de Casal<\/title>/);
  // la description provisional («Tu habitación · Casa de Casal») pasa a la definitiva de la 002 §3.3 (CA-13)
  assert.match(html, /<meta name="description" content="Tenemos la habitación perfecta para ti\. [^"]+">/);
  assert.match(html, /<section class="portadilla oscura"[\s\S]*?<p class="eti">Habitaciones<\/p>\s*<h1 class="tit" id="portadilla-tit" data-partir>Tu <em>habitación<\/em><\/h1>/);
  assert.match(html, /<figure class="portadilla__foto gable"><picture data-foto="hab-toallas">/);   // ni hab-mouros (Os Mouros) ni la de A Coruxa (D-029)
  assert.match(html, /<section class="te-quedas clara"[\s\S]*?¿Te <em>quedas<\/em>\?[\s\S]*?href="tel:\+34698148323"[\s\S]*?<a class="btn btn--oro" href="\.\.\/#reserva">Ver disponibilidad<\/a>/);
  for (const nombre of Object.keys(BLOQUES)) assert.equal(bloque(html, nombre, 'tu-habitacion'), bloque(leer('index.html'), nombre, 'index.html'), nombre);
  assert.match(html, /<a href="\.\.\/tu-habitacion\/" aria-current="page">Habitaciones<\/a>/);
  assert.match(html, htmlEs('../', ' class="cortina-fuera"'), 'sin cortina en una página interior');
});

test('T08 · ningún id de <main> se repite entre la portada y /tu-habitacion/', () => {
  const portada = new Set(idsDeMain(leer('index.html')));
  const pagina = idsDeMain(leer('tu-habitacion/index.html'));
  assert.ok(pagina.length > 0);
  assert.deepEqual(pagina.filter((id) => portada.has(id)), []);
  assert.equal(new Set(pagina).size, pagina.length, 'id repetido dentro de /tu-habitacion/');
});

test('§3.5 · el calendario lee ?tipo= y no guarda nada en el navegador salvo la marca de la sesión (con la 003)', () => {
  const js = leer('js/reserva.js').replace(/\/\*[\s\S]*?\*\//g, ' ');   // sin los comentarios de bloque
  // el tipo, validado por CASALfechas.leerParametros contra datos-tipos (003 §3.3.1); la URL no se lee a mano
  assert.match(js, /F\.leerParametros\(location\.search, hoy, CASA, TIPOS\)/);
  assert.match(js, /if \(params\.tipo\) st\.tipo = params\.tipo;/);
  assert.doesNotMatch(js, /URLSearchParams\(location|location\.search\)\.get/, 'sin leer la URL por su cuenta');
  // lo único que guarda: la marca cdc-mrplan al pulsar el botón (003 §3.2), dentro de try
  assert.deepEqual([...js.matchAll(/(?:local|session)Storage\.\w+\([^)]*\)/g)].map((m) => m[0]), ["sessionStorage.setItem('cdc-mrplan', '1')"]);
  assert.match(js, /try \{ sessionStorage\.setItem\('cdc-mrplan', '1'\); \} catch/);
  assert.doesNotMatch(js, /document\.cookie|indexedDB|localStorage/);
});

// T09 · panel del dibujo

const datosHabs = (html) => {
  const m = /<script type="application\/json" id="datos-habitaciones">([\s\S]*?)<\/script>/.exec(html);
  return m ? JSON.parse(m[1]) : null;
};
const fichaDe = (html) => (/<div class="seccion__ficha" data-zona="([a-z0-9-]+)">([\s\S]*?)<\/div><\/div>/.exec(html) || []);
const construirConHabs = (cambiar) => construirCon('datos/habitaciones.json', (t) => { const h = JSON.parse(t); cambiar(h); return JSON.stringify(h, null, 2); });

const PARTES_PLANO = 13;
const PARTES_LADOS = ['arriba-camino', 'comedor', 'arriba-terraza', 'abajo-terraza', 'terrcom'];
const partesDe = (html) => ({
  plano: [...html.matchAll(/<g class="zona zona--plano[^"]*" data-k="([a-z0-9-]+)"/g)].map((m) => m[1]),
  lados: [...html.matchAll(/<g class="zona zona--lado" data-k="([a-z0-9-]+)"/g)].map((m) => m[1]),
});

test('CA-15 · cada data-k del plano y de los dos lados tiene su zona en habitaciones.json, con habitaciones, frase o foto (con la 003: el tipo, de «tipos»)', () => {
  const html = leer('index.html');
  const { plano, lados } = partesDe(html);
  assert.equal(plano.length, PARTES_PLANO, 'las trece partes del plano');
  assert.deepEqual(lados, PARTES_LADOS, 'las cinco partes de los dos lados, en su orden');
  const ks = [...new Set([...plano, ...lados])];
  assert.equal(ks.length, PARTES_PLANO + PARTES_LADOS.length - 1, 'solo la terraza común se repite (plano y lado B)');
  const h = leerJSON('datos/habitaciones.json');
  const fotos = new Set(leerJSON('img/fotos/fotos.json').map((f) => f.nombre));
  assert.deepEqual(Object.keys(h.zonas).sort(), [...ks].sort(), 'una zona por cada data-k, ni más ni menos');
  for (const k of ks) {
    const z = h.zonas[k];
    assert.ok(z.titulo, `${k}: titulo`);
    assert.ok(z.foto === null || fotos.has(z.foto), `${k}: la foto es null o está en fotos.json`);
    if (z.habitaciones.length) {
      for (const x of z.habitaciones) {
        assert.ok(x.nombre && typeof x.cama === 'string' && typeof x.frase === 'string', `${k}: nombre, cama y frase`);
        assert.ok(h.tipos[x.tipo], `${k}: el tipo ${x.tipo} está en «tipos» de habitaciones.json (003 §3.7)`);
        assert.ok(Number.isInteger(x.numero), `${k}: ${x.nombre} lleva su número`);
        assert.ok(x.foto === null || x.foto === undefined, `${k}: ${x.nombre} va sin foto en el plano (su foto está en /tu-habitacion/; ninguna foto se repite, D-029)`);
      }
    } else assert.ok(z.frase.trim() || z.foto, `${k}: una estancia lleva su frase o su foto`);
  }
  // las nueve habitaciones, cada una una vez y en su sitio (la 21 sigue en la web hasta P-03)
  const donde = Object.fromEntries(Object.entries(h.zonas).flatMap(([k, z]) => z.habitaciones.map((x) => [x.numero, k])));
  assert.deepEqual(donde, { 21: 'arriba-camino', 22: 'arriba-camino', 23: 'arriba-camino', 24: 'arriba-camino', 11: 'abajo-terraza', 12: 'abajo-terraza', 13: 'abajo-terraza', 25: 'arriba-terraza', 26: 'arriba-terraza' });
  const nombres = Object.values(h.zonas).flatMap((z) => z.habitaciones.map((x) => x.nombre));
  assert.deepEqual([...nombres].sort(), h.leyendas.map((l) => l.nombre).sort(), 'los nueve nombres de «Cada habitación, una leyenda»');
  // las estancias de la spec, con su botón donde lo hay
  for (const k of ['comedor', 'pequena', 'casal']) assert.deepEqual(h.zonas[k].habitaciones, [], k);
  assert.deepEqual(h.zonas.comedor.boton, { texto: 'Ver el desayuno', ir: '#mesa' });
  assert.deepEqual(h.zonas.pequena.boton, { texto: 'Ver la Casa Pequena', ir: '#pequena' });
  assert.deepEqual(h.zonas.casal.boton, { texto: 'Ver sus dos lados', ir: '#fachadas' });
  assert.match(h.zonas.comedor.planta, /^Lado del camino$/);
  // el JSON llega a la página para main.js (PD-8), con los anchos de cada foto (de la zona y de cada habitación)
  const d = datosHabs(html);
  assert.ok(d, 'falta <script id="datos-habitaciones">');
  assert.deepEqual(Object.keys(d.zonas).sort(), [...ks].sort());
  assert.equal(d.zonas.pequena.anchos.length, 2);
  assert.ok(!('anchos' in d.zonas.casal), 'una zona sin foto no lleva anchos');
  for (const x of d.zonas['arriba-camino'].habitaciones) assert.ok(!('anchos' in x), `${x.nombre}: sin foto, sin anchos (D-029)`);
  assert.ok(!('_nota' in d), 'sin los comentarios');
  assert.equal(datosHabs(leer('tu-habitacion/index.html')), null, 'solo en la página que lleva el panel');
});

test('§3.4.4 · sin JavaScript la portada trae pintado el panel de las cuatro habitaciones del lado A, con su número (sin foto, D-029) y sin «Ver fechas» por tipo ni precio (Patricia, 2026-12-15)', () => {
  const [, k, ficha] = fichaDe(leer('index.html'));
  assert.equal(k, 'arriba-camino');
  assert.doesNotMatch(ficha, /id="sp-foto"/, 'la zona no lleva foto');
  assert.doesNotMatch(ficha, /<img/, 'ni las habitaciones: sus fotos están en /tu-habitacion/ (D-029)');
  assert.match(ficha, /<h3 id="sp-nombre">Cuatro habitaciones<\/h3>/);
  assert.match(ficha, /<ul class="seccion__habs"><li><span class="seccion__n">21<\/span><b>El Encanto<\/b><\/li>/, 'cada habitación: número y nombre');
  assert.equal((ficha.match(/<li>/g) || []).length, 4);
  assert.doesNotMatch(ficha, /Ver fechas|data-tipo|seccion__acc/, 'sin «Ver fechas» por tipo (Patricia, 2026-12-15: un solo motor)');
  assert.doesNotMatch(ficha, /seccion__precio|€/, 'sin precio (003 §3.7)');
  // y main.js ya no lleva los textos: los lee del JSON
  const main = leer('js/main.js');
  assert.doesNotMatch(main, /\bconst Z = \{/);
  assert.match(main, /#datos-habitaciones/);
});

test('§3.4.4 · una zona con dos tipos no saca «Ver fechas» (Patricia, 2026-12-15), ni precio; una parte del dibujo sin zona, un tipo que no está en «tipos» o una foto que no está en fotos.json rompen la construcción (con la 003)', () => {
  const r = construirConHabs((h) => { h.zonas['arriba-camino'].habitaciones.push({ numero: 13, nombre: 'Os Mouros', tipo: 'clasica', foto: null, cama: 'Cama de 1,50', frase: '' }); });
  assert.ok(r.ok, r.salida);
  const [, , ficha] = fichaDe(leer('index.html', r.dir));
  assert.equal((ficha.match(/<li>/g) || []).length, 5);
  assert.match(ficha, /<b>Os Mouros<\/b><span>Cama de 1,50<\/span><\/li>/);
  assert.doesNotMatch(ficha, /Ver fechas|data-tipo/, 'ni con dos tipos en la zona sale un «Ver fechas»');
  const sin = construirConHabs((h) => { delete h.zonas.horreo; });
  assert.equal(sin.ok, false);
  assert.match(sin.salida, /data-k="horreo".*no tienen zona/);
  const malo = construirConHabs((h) => { h.zonas['arriba-camino'].habitaciones[0].tipo = 'suite'; });
  assert.equal(malo.ok, false);
  assert.match(malo.salida, /el tipo «suite» no está en «tipos»/);
  const sinFoto = construirConHabs((h) => { h.zonas['arriba-camino'].habitaciones[0].foto = 'no-existe'; });
  assert.equal(sinFoto.ok, false);
  assert.match(sinFoto.salida, /la foto «no-existe» no está en img\/fotos\/fotos\.json/);
});

test('§9 · una zona sin habitaciones, frase ni foto enseña su título y «Pronto, con sus fotos»; con foto, no', () => {
  const r = construirConHabs((h) => { const z = h.zonas['arriba-camino']; z.habitaciones = []; z.frase = ''; });
  assert.ok(r.ok, r.salida);
  const [, , ficha] = fichaDe(leer('index.html', r.dir));
  assert.match(ficha, /<h3 id="sp-nombre">Cuatro habitaciones<\/h3><p id="sp-texto">Pronto, con sus fotos<\/p>/);
  assert.doesNotMatch(ficha, /seccion__habs|seccion__acc/);
  const conFoto = construirConHabs((h) => { const z = h.zonas['arriba-camino']; z.habitaciones = []; z.frase = ''; z.foto = FOTO_EJEMPLO; });
  assert.ok(conFoto.ok, conFoto.salida);
  const [, , ficha2] = fichaDe(leer('index.html', conFoto.dir));
  assert.match(ficha2, new RegExp(`<img id="sp-foto" src="\\./img/fotos/${FOTO_EJEMPLO}-\\d+\\.jpg"`));
  assert.doesNotMatch(ficha2, /Pronto, con sus fotos/);
  assert.match(leer('js/main.js'), /t\('Pronto, con sus fotos'\)/, 'el JS pinta lo mismo');
});

test('§3.4.5 · la portada ya no lista los nombres de las habitaciones (Patricia, 2026-12-10); los nombres siguen en habitaciones.json', () => {
  const nombres = leerJSON('datos/habitaciones.json').leyendas.map((l) => l.nombre);
  assert.deepEqual(nombres, ['El Encanto', 'La Torre', 'El Régulo', 'A Coruxa', 'Pico Sacro', 'El Gigante', 'El Peregrino', 'Reina Lupa', 'Os Mouros']);
  const html = leer('index.html');
  assert.doesNotMatch(html, /nombres__resumen/);
  assert.ok(!html.includes('Cada habitación, una leyenda'));
});

test('§3.4.4 y §3.4.6 · bajo el tejado: entradilla, Casa Pequena sin albornoces y el crédito de la ortofoto (sin la nota del esquema)', () => {
  const html = leer('index.html');
  assert.match(html, /<p class="suave">Toca el plano o la casa y descubre qué hay en cada rincón\.<\/p>/);
  assert.ok(!html.includes('Nueve habitaciones dobles'));
  assert.ok(!html.includes('Toca una ventana'));
  for (const rel of ['index.html', 'js/main.js', 'datos/habitaciones.json']) assert.doesNotMatch(leer(rel), /albornoc/i, rel);
  assert.ok(leerJSON('datos/habitaciones.json').zonas.pequena.frase.startsWith('Fue palomar, lagar, bodega y sala de juegos; hoy, una casita de 50 m² para dos.'));
  assert.ok(!html.includes('Esquema de la casa, no plano'), 'el plano de Patricia sustituye al esquema (P-01)');
  assert.match(html, /<p class="seccion__nota">El plano está calcado de la ortofoto PNOA, © Instituto Geográfico Nacional \(CC BY 4\.0\)\.<\/p>/, 'el crédito que pide la licencia');
});

test('§3.4.4 · el plano lleva los números 1 a 7 de Patricia; A y B abren su pestaña; cada pestaña, su lado; sin JavaScript se ven los dos', () => {
  const html = leer('index.html');
  const sec = (/<section class="habs oscura" id="habitaciones"[\s\S]*?<\/section>/.exec(html) || [''])[0];
  assert.deepEqual([...sec.matchAll(/<g class="plano__num"><circle [^>]+\/><text [^>]+>(\d)<\/text><\/g>/g)].map((m) => m[1]), ['1', '2', '3', '4', '5', '6', '7']);
  const lados = [...sec.matchAll(/<g class="seccion__lado" data-pest="([a-z-]+)" tabindex="0" role="button" aria-label="([^"]+)">/g)].map((m) => [m[1], m[2]]);
  assert.deepEqual(lados.map((x) => x[0]), ['lado-a-pest', 'lado-b-pest']);
  for (const [, et] of lados) assert.match(et, /^[AB], lado de/);
  const pests = [...sec.matchAll(/<button type="button" class="lados__pest" role="tab" id="([a-z-]+)" aria-selected="(true|false)" aria-controls="([a-z-]+)"/g)].map((m) => [m[1], m[2], m[3]]);
  assert.deepEqual(pests, [['lado-a-pest', 'true', 'lado-a'], ['lado-b-pest', 'false', 'lado-b']]);
  assert.match(sec, /<div class="lado" id="lado-a" role="tabpanel" aria-labelledby="lado-a-pest" data-abierto>/);
  assert.match(sec, /<div class="lado" id="lado-b" role="tabpanel" aria-labelledby="lado-b-pest">/, 'el lado B no lleva data-abierto y tampoco hidden: sin JS se ve');
  assert.doesNotMatch(sec, /<div class="lado"[^>]*\shidden/);
  // cada parte que se toca: con teclado y con su nombre para el lector de pantalla
  for (const m of sec.matchAll(/<g class="zona[^"]*"([^>]*)>/g)) assert.match(m[1], /tabindex="0" role="button" aria-label="[^"]+"/, m[0]);
  // los rellenos de los lados (granito, sillar) viven en el plano, que siempre se ve: el lado cerrado va con
  // display:none y Chrome y Firefox no pintan un url(#…) que apunta a un SVG oculto
  const ladosHtml = sec.slice(sec.indexOf('<div class="lados"'));
  assert.doesNotMatch(ladosHtml, /<defs>/, 'ningún lado lleva sus propios <defs>');
  const plano = (/<svg class="seccion__dibujo" id="plano"[\s\S]*?<\/svg>/.exec(sec) || [''])[0];
  for (const id of new Set([...ladosHtml.matchAll(/url\(#([a-z-]+)\)/g)].map((m) => m[1]))) assert.match(plano, new RegExp(`id="${id}"`), `#${id}, en los <defs> del plano`);
  // los id del dibujo no chocan con nada de la página
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(ids.filter((x, i) => ids.indexOf(x) !== i), [], 'ningún id repetido');
  const css = leer('css/estilos.css');
  assert.match(css, /html:not\(\.js\) \.lados__pests \{ display: none; \}/);
  assert.match(css, /html\.js \.lado:not\(\[data-abierto\]\) \{ display: none; \}/);
});

test('§3.4.4 · lo que en el boceto eran notas para Patricia no llega a la web', () => {
  const NOTAS = ['Más adelante será un apartamento', 'Más adelante serán tres', 'foto pendiente', 'Copiar las preguntas', 'Lo que me queda', 'Hola, Patricia', 'Boceto', '¿Cuál de las cuatro', 'Me falta la foto', 'Foto de la terraza nueva', 'según tu dibujo', 'Contéstame'];
  for (const rel of ['index.html', 'js/main.js', 'datos/habitaciones.json']) {
    const t = leer(rel);
    assert.deepEqual(NOTAS.filter((x) => t.includes(x)), [], rel);
  }
  assert.doesNotMatch(leer('index.html'), /class="(duda|luego|preg)"/);
});

// T10 · la historia baja y la Casa Pequena (no activa ningún CA: el de CA-10 es de T12)

test('§3.4.3 · «La historia» va después de la finca y el desayuno, en S. XVIII y sin el lagar', () => {
  const html = leer('index.html');
  const pos = (re) => { const m = re.exec(html); assert.ok(m, String(re)); return m.index; };
  const historia = pos(/<section class="historia clara" id="historia"/);
  assert.ok(pos(/<div class="mesa" id="mesa">/) < historia, 'detrás del desayuno');
  assert.ok(historia < pos(/<section class="pico" id="pico"/), 'antes del Pico');
  const sec = /<section class="historia[\s\S]*?<\/section>/.exec(html)[0];
  assert.match(sec, /<p class="eti">La historia<\/p>\s*<h2 class="tit" id="historia-tit" data-partir>La casa de la abuela de <em>Patricia<\/em><\/h2>/);
  assert.match(sec, /<p class="entrada">Una casa de labranza gallega de granito, con galería y hórreo, levantada en el siglo XVIII\./);
  assert.match(sec, /<blockquote class="cita">/);
  assert.match(sec, /<li><b>S\. XVIII<\/b><span>Casa de labranza de la familia, con su hórreo y su molino\.<\/span><\/li>/);
  assert.match(sec, /<aside class="papeles" id="papeles"/, '«Los papeles de la casa», entero');
  assert.doesNotMatch(sec, /lagar/i);
  assert.ok(!html.includes('XVII–XVIII'));
  // la casa se queda con lo de dentro
  assert.match(/<section class="casa clara" id="casa"[\s\S]*?<\/section>/.exec(html)[0], /<p class="entrada">Dentro hay un salón con galería/);
});

test('§3.4.6 · Casa Pequena: su historia en la ficha, sin albornoces, y la foto de la cocina en lugar de la puerta', () => {
  const html = leer('index.html');
  const ficha = /<article class="pequena" id="pequena"[\s\S]*?<\/article>/.exec(html)[0];
  assert.match(ficha, /<p>Arturo, el abuelo de Patricia, deshizo un palomar para poner aquí el lagar\. Después fue el sitio del tractor y la mesa de herramientas del padre de Patricia, la bodega con lareira donde se siguió haciendo vino y la sala de juegos\. Hoy es una casita de 50 m² para dos\. La cama de 1,60 duerme bajo la lareira/);
  assert.doesNotMatch(ficha, /albornoc/i);
  assert.match(ficha, /<picture data-foto="pequena-cocina-barra">/);
  assert.doesNotMatch(ficha, /pequena-puerta/, 'la puerta ya no está en la ficha (Patricia, 2026-12-10)');
  const foto = leerJSON('img/fotos/fotos.json').find((f) => f.nombre === 'pequena-cocina-barra');
  assert.ok(foto, 'la foto de la cocina, en fotos.json');
  for (const w of foto.anchos) for (const ext of ['avif', 'webp', 'jpg']) assert.ok(existe(`img/fotos/pequena-cocina-barra-${w}.${ext}`), `pequena-cocina-barra-${w}.${ext}`);
  // «lagar», solo en los dos textos de la Casa Pequena
  const sinCasaPequena = html.replace(ficha, '').replace(/<script type="application\/json" id="datos-habitaciones">[\s\S]*?<\/script>/, '');
  assert.doesNotMatch(sinCasaPequena, /lagar/i);
});

// T11 · la finca y el desayuno

test('CA-13 · la portada no tiene la foto del hórreo ni la de las glicinias', () => {
  const html = leer('index.html');
  assert.doesNotMatch(html, /data-foto="(?:horreo|glicinia)"/);
  assert.doesNotMatch(html, /img\/fotos\/(?:horreo|glicinia)-/);
});

test('§3.4.7 y §3.4.8 · la finca y el desayuno: sin glicinias, cenas caseras ni «dicen en Booking»', () => {
  const html = leer('index.html');
  for (const rel of ['index.html', 'js/main.js', 'js/comun.js', 'js/reserva.js']) {
    const t = leer(rel);
    for (const x of [/glicinia/i, /cenas caseras/i, /dicen en Booking/i]) assert.doesNotMatch(t, x, `${rel}: ${x}`);
  }
  const finca = /<section class="finca clara" id="finca"[\s\S]*?<\/section>/.exec(html)[0];
  assert.match(finca, /el jardín se viste de camelias y hortensias, y da kiwis/);
  // con P-02 (2026-11-18), tres fotos: el estanque, la piscina y el aparcamiento
  assert.deepEqual([...(/<div class="finca__mosaico finca__mosaico--tres">[\s\S]*?<\/div>/.exec(finca)[0]).matchAll(/<picture data-foto="([^"]+)"/g)].map((m) => m[1]), ['estanque', 'piscina', 'aparcamiento']);
  assert.match(finca, /<li><b>Estanque y cascadas<\/b>/);
  assert.match(finca, /<li><b>Hórreo y molino<\/b>De la antigua casa de labranza, de pasada por el jardín\.<\/li>/);
  assert.match(finca, /<li><b>Huerta<\/b>De aquí salen los tomates del desayuno en verano y la fruta fresca\.<\/li>/);
  assert.doesNotMatch(finca, /Molino de agua|Hórreo y lagar/);
  assert.match(finca, /«Desayuno excepcional», dicen los huéspedes\./);
  assert.match(finca, /<p class="suave">Para cenar, alrededor hay buenos restaurantes, de menú del día a O Balado, con estrella verde Michelin\. En O Balado hay que reservar con al menos dos meses de antelación\.<\/p>/);
  // los meses de «Dos casas en una»: sin el anillo (2026-12-10) ni su nota de las épocas (D-032)
  assert.doesNotMatch(html, /id="anyo-(rueda|mes|modo|finca)"/, 'sin el anillo del año');
  assert.doesNotMatch(html, /según su web/, 'la nota era del anillo, que ya no está (D-032)');
});

// T12 · titular, opiniones, llegar, pie y barrido

const sinEtiquetas = (s) => s.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
const jsonLD = (html) => /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)[1];

test('CA-9 · el título de la portada es «Boutique rural: habitaciones y apartamento con alma» y la entradilla la de §3.4.1', () => {
  const html = leer('index.html');
  const h1 = /<h1 class="hero__tit"[^>]*>([\s\S]*?)<\/h1>/.exec(html)[1];
  assert.equal(h1, 'Boutique rural: habitaciones y apartamento <em>con alma</em>');
  assert.equal(sinEtiquetas(/<p class="hero__sub">([\s\S]*?)<\/p>/.exec(html)[1]), 'Habitaciones con desayuno casero y apartamento independiente para disfrutar del silencio a un paso de Santiago de Compostela.');
  assert.match(html, /<p class="eti">Lestedo · Boqueixón · A 15 minutos de Santiago<\/p>/);
  // las tres notas, de casa.json
  const notas = /<ul class="notas"[\s\S]*?<\/ul>/.exec(html)[0];
  for (const n of ['9,6', '4,9', '4,7']) assert.ok(notas.includes(`<b>${n}</b>`), n);
  // <title>, description y og:description, sin «nueve habitaciones» ni «9,6 en Booking»
  for (const re of [/<title>([^<]*)<\/title>/, /<meta name="description" content="([^"]*)"/, /<meta property="og:description" content="([^"]*)"/]) {
    const v = re.exec(html)[1];
    assert.doesNotMatch(v, /nueve habitaciones|9,6 en Booking/i, v);
  }
});

// las cadenas de §10 CA-10, tal cual (sensible a mayúsculas)
const PROHIBIDAS = ['glicinia', 'albornoc', 'cenas caseras', 'Nueve habitaciones', '15 sep', 'dicen en Booking', 'XVII–XVIII', 'C/ Pedro Ballesteros', 'Tarjeta regalo'];
const buscarProhibidas = (rel) => { const t = leer(rel); return PROHIBIDAS.filter((x) => t.includes(x)).map((x) => `${rel}: «${x}»`); };

test('CA-10 · en la portada (HTML y JS) no aparece ninguna de las cadenas prohibidas de §10', () => {
  const js = fs.readdirSync(path.join(RAIZ, 'js')).filter((f) => f.endsWith('.js')).map((f) => 'js/' + f);
  assert.deepEqual(['index.html', ...js].flatMap(buscarProhibidas), []);
  // la ficha de la casa entera del motor ya no cuenta las habitaciones (P-03)
  assert.ok(!leer('js/reserva.js').includes('Las nueve habitaciones'));
});

test('CA-10 · «lagar» aparece solo en los dos textos de la Casa Pequena', () => {
  const html = leer('index.html');
  const ficha = /<article class="pequena" id="pequena"[\s\S]*?<\/article>/.exec(html)[0];
  assert.match(ficha, /lagar/);
  const H = JSON.parse(/<script type="application\/json" id="datos-habitaciones">([\s\S]*?)<\/script>/.exec(html)[1]);
  assert.match(H.zonas.pequena.frase, /lagar/);
  // fuera la ficha y el texto del panel de la Casa Pequena, no queda ningún lagar en la portada ni en el JS
  const resto = html.replace(ficha, '').replace(JSON.stringify(H.zonas.pequena.frase).slice(1, -1), '');
  assert.doesNotMatch(resto, /lagar/i);
  for (const f of fs.readdirSync(path.join(RAIZ, 'js')).filter((x) => x.endsWith('.js'))) assert.doesNotMatch(leer('js/' + f), /lagar/i, f);
});

test('CA-10 · la misma búsqueda pasa en los legales, el pie, el JSON-LD y scripts/legales.mjs', () => {
  const malas = [...LEGALES.map((l) => `${l}/index.html`), '404.html', 'parciales/pie.html', 'scripts/legales.mjs'].flatMap(buscarProhibidas);
  // las demás páginas generadas, también
  for (const rel of paginasGeneradas()) malas.push(...buscarProhibidas(rel));
  const ld = jsonLD(leer('index.html'));
  malas.push(...PROHIBIDAS.filter((x) => ld.includes(x)).map((x) => `JSON-LD: «${x}»`));
  assert.deepEqual([...new Set(malas)], []);
  assert.equal(JSON.parse(ld).address.streetAddress, 'Rúa Pedro Ballesteros, 17');
  for (const l of LEGALES) assert.doesNotMatch(leer(`${l}/index.html`), /lagar/i, l);
});

test('CA-11 · «Booking» aparece en la portada solo en .notas, ni en el pie ni en description', () => {
  const html = leer('index.html');
  assert.match(/<ul class="notas"[\s\S]*?<\/ul>/.exec(html)[0], /Booking/);
  assert.doesNotMatch(html.replace(/<ul class="notas"[\s\S]*?<\/ul>/, ''), /Booking/);
  assert.doesNotMatch(leer('parciales/pie.html'), /booking/i);
  for (const rel of paginasGeneradas()) {
    const d = /<meta name="description" content="([^"]*)"/.exec(leer(rel));
    if (d) assert.doesNotMatch(d[1], /booking/i, rel);
  }
});

test('§3.4.14 · pie: sin Booking; «Dónde estamos», «Contacto», los grupos «La casa» y «Alrededores» de paginas.json y «Reservar» debajo (con la 002)', () => {
  const pie = /<footer class="pie"[\s\S]*?<\/footer>/.exec(leer('index.html'))[0];
  assert.doesNotMatch(pie, /booking/i);
  const titulos = [...pie.matchAll(/<h2>([^<]*)<\/h2>/g)].map((m) => m[1]);
  assert.deepEqual(titulos, ['Dónde estamos', 'Contacto', 'La casa', 'Alrededores'], 'las columnas del pie (002 §3.5)');
  assert.match(pie, /<h2>Dónde estamos<\/h2>\s*<address>Rúa Pedro Ballesteros, 17/);
  // cada grupo, con sus páginas construidas en el orden de paginas.json
  for (const g of leerJSON('datos/paginas.json').grupos) {
    const ul = new RegExp(`<h2>${g.nombre}</h2>\\s*<ul>([\\s\\S]*?)</ul>`).exec(pie);
    assert.ok(ul, `el pie no tiene el grupo «${g.nombre}»`);
    const esperado = g.paginas.filter((p) => estaConstruida(`/${p.slug}/`)).map((p) => [p.corto, `./${p.slug}/`]);
    assert.deepEqual([...ul[1].matchAll(/<a href="([^"]*)">([^<]*)<\/a>/g)].map((m) => [m[2], m[1]]), esperado, g.nombre);
  }
  assert.match(pie, /<h2>Alrededores<\/h2>\s*<ul>[\s\S]*?<\/ul>[\s\S]*?<a href="#reserva">Reservar<\/a>/, '«Reservar» debajo de los grupos');
  for (const l of LEGALES) assert.match(pie, new RegExp(`href="\\./${l}/"`));
});

test('CA-18 · opiniones: título «4,9 en Google», sin .op__notas ni citas de Booking, enlace a Google con target _blank y rel noopener', () => {
  const sec = /<section class="opiniones[\s\S]*?<\/section>/.exec(leer('index.html'))[0];
  assert.equal(sinEtiquetas(/<h2 class="tit" id="op-tit"[^>]*>([\s\S]*?)<\/h2>/.exec(sec)[1]), '4,9 en Google');
  assert.match(sec, /<p class="op__recuento">315 reseñas<\/p>/);
  assert.doesNotMatch(sec, /op__notas|op__fuente|<blockquote|Booking/);
  const a = /<a [^>]*>Leer las reseñas en Google[\s\S]*?<\/a>/.exec(sec);
  assert.ok(a, 'falta «Leer las reseñas en Google»');
  assert.match(a[0], /href="https:\/\/www\.google\.com\/maps\/search\/\?api=1&amp;query=Casa\+de\+Casal\+Lestedo"/);
  assert.match(a[0], /target="_blank"/);
  assert.match(a[0], /rel="noopener"/);
});

// T13 · carrusel de estancias

// sin el salón con galería: ya sale en el carrusel de arriba (D-029)
const ESTANCIAS = ['fachada', 'salon-arriba', 'chimenea', 'comedor', 'salon-abajo', 'roca'];
const carruselCasa = () => {
  const sec = /<section class="casa clara" id="casa"[\s\S]*?<\/section>/.exec(leer('index.html'))[0];
  const pista = /<div class="estancias__pista">([\s\S]*?)\n\s*<\/div>/.exec(sec);
  assert.ok(pista, 'falta el carrusel de estancias en «La casa»');
  return { sec, figuras: [...pista[1].matchAll(/<figure class="estancias__foto[^"]*"[^>]*>([\s\S]*?)<\/figure>/g)].map((m) => m[1]) };
};

test('CA-14 · el carrusel de estancias tiene 6 <picture>, con pie y puntos en el HTML', () => {
  const { sec, figuras } = carruselCasa();
  assert.match(sec, /<p class="eti">La casa<\/p>\s*<h2 class="tit" id="casa-tit" data-partir>Así es <em>por dentro<\/em><\/h2>\s*<p class="entrada">Dentro hay un salón con galería/);
  assert.equal(figuras.length, 6);
  assert.deepEqual(figuras.map((f) => (/<picture data-foto="([^"]+)"/.exec(f) || [])[1]), ESTANCIAS, 'las seis, en el orden de §3.4.2');
  const pies = figuras.map((f) => (/<figcaption>([^<]+)<\/figcaption>/.exec(f) || [])[1]);
  assert.ok(pies.every(Boolean), 'cada foto con su pie');
  for (const f of figuras) assert.match(f, /<img [^>]*alt="[^"]+"/);
  // los puntos (uno por foto, con su nombre) y el pie que se anuncia vienen en el HTML
  const puntos = [.../<ol class="estancias__puntos" id="estancias-puntos"[^>]*>([\s\S]*?)<\/ol>/.exec(sec)[1].matchAll(/<button type="button" data-ir="(\d)" aria-label="([^"]+)"/g)];
  assert.deepEqual(puntos.map((m) => +m[1]), [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(puntos.map((m) => m[2]), pies);
  assert.match(sec, new RegExp(`<p class="estancias__pie" id="estancias-pie" aria-live="polite">${pies[0]}</p>`));
  assert.equal((sec.match(/class="estancias__btn" data-dir="-?1"/g) || []).length, 2, 'anterior y siguiente');
  assert.match(sec, /<div class="estancias__vista" id="estancias" tabindex="0" role="group" aria-roledescription="carrusel"/);
  // la rejilla de fotos de antes ya no está
  assert.doesNotMatch(sec, /casa__rejilla/);
  // main.js lo monta con el carrusel de comun.js
  assert.match(leer('js/main.js'), /C\.carrusel\(cajaEstancias,/);
});

test('CA-14 · del carrusel solo la primera foto va sin loading="lazy" (CA-22 bis)', () => {
  const { figuras } = carruselCasa();
  const img = (f) => /<img [^>]*>/.exec(f)[0];
  assert.doesNotMatch(img(figuras[0]), /loading="lazy"/);
  assert.doesNotMatch(img(figuras[0]), /fetchpriority="high"/, 'no le quita red a la foto de la portada');
  for (const f of figuras.slice(1)) assert.match(img(f), /loading="lazy"/);
  // y con JavaScript, las otras seis no se pintan hasta que carga la página
  assert.match(leer('css/estilos.css'), /html\.js \.estancias__foto:not\(\.on\):not\(\.lista\) \{ display: none; \}/);
  // … y el carrusel de comun.js no las prepara al montarse, solo al cargar la página o al pasar de foto
  const comun = leer('js/comun.js');
  assert.match(comun, /const ir = \(n, inicio\) => \{\s*if \(!inicio\) preparar\(\);/);
  assert.match(comun, /ir\(0, true\);/);
});

test('CA-21 · la hoja de estilos trae la fila con scroll lateral para cuando no hay JavaScript', () => {
  const css = leer('css/estilos.css');
  const regla = /html:not\(\.js\) \.estancias__pista \{([^}]*)\}/.exec(css);
  assert.ok(regla, 'falta la regla sin JavaScript');
  assert.match(regla[1], /display: flex/);
  assert.match(regla[1], /overflow-x: auto/);
  // sin JavaScript no hay botones ni puntos que no hacen nada
  assert.match(css, /html:not\(\.js\) \.estancias__mando \{ display: none; \}/);
  // y la clase js la pone el script del <head>, antes del primer pintado
  assert.match(leer('index.html'), /<script>\s*\(function \(d\) \{\s*var h = d\.documentElement;\s*h\.classList\.add\('js'\);/);
});

// T14 · /pico-sacro-v2/ y el Pico de la portada

const seccion = (html, id) => (new RegExp(`<section\\b[^>]*\\bid="${id}"[\\s\\S]*?</section>`).exec(html) || [''])[0];

test('CA-16 · el Pico de la portada tiene «Saber más» a pico-sacro-v2/ y no tiene .leyendas', () => {
  const pico = seccion(leer('index.html'), 'pico');
  assert.ok(pico, 'falta la sección del Pico en la portada');
  assert.match(pico, /<a class="btn btn--hueco-osc" href="\.\/pico-sacro-v2\/">Saber más<span class="vh"> sobre el Pico Sacro<\/span><\/a>/);
  assert.ok(!clasesDe(leer('index.html')).some((c) => c.startsWith('leyendas')), 'la portada tiene .leyendas');
  assert.doesNotMatch(pico, /Subir:/);
  // entradilla literal de §3.4.9; escena, 3D, tiempo y sol, como estaban
  assert.match(pico, /<p class="suave">A 1,4 km de la casa y 278 metros por encima; Santiago, a 15 minutos en coche hacia el noroeste\. El dibujo es el cielo de ahora mismo, visto desde la casa\.<\/p>/);
  for (const id of ['pico-dibujo', 'pico-vista', 'pico-mando3d', 'pico-dato', 'pico-hora', 'pico-tramos', 'pico-refran']) assert.match(pico, new RegExp(`id="${id}"`), `falta #${id}`);
  assert.match(leer('js/main.js'), /import\('\.\/pico3d\.js'\)/, 'el 3D sigue en la portada');
});

test('CA-16 · /pico-sacro-v2/ tiene las leyendas con su lista (con la 002: en el HTML; con la 004: <html> con data-raiz-idioma y data-ruta-*)', () => {
  assert.ok(existe('pico-sacro-v2/index.html'), 'falta pico-sacro-v2/index.html');
  const html = leer('pico-sacro-v2/index.html');
  assert.match(html, /<section class="portadilla oscura"[\s\S]*?<p class="eti">El Pico Sacro<\/p>\s*<h1 class="tit" id="portadilla-tit" data-partir>El monte de <em>la Reina Lupa<\/em><\/h1>/);
  assert.match(html, /<title>Pico Sacro · Casa de Casal<\/title>/);
  const ley = (/<div class="leyendas" data-revela>[\s\S]*?<p class="leyendas__subir">[\s\S]*?<\/p>/.exec(html) || [''])[0];
  assert.ok(ley, 'faltan las leyendas');
  // las dos fotos, la lista de pestañas y sus seis hojas con capitular (en el HTML desde la 002; comun.js solo las maneja) y «Subir»
  assert.match(ley, /<picture data-foto="pico-capilla-cima">[\s\S]*<picture data-foto="pico-paso">/);   // pico-capilla sube a la cabecera (D-029)
  assert.match(ley, /<div class="leyendas__lista" role="tablist" aria-label="Leyendas del Pico Sacro" id="leyendas-lista">\s*(?:<button type="button" role="tab" [^>]*>[^<]+<\/button>\s*){6}<\/div>/);
  assert.match(ley, /<div class="leyendas__hoja" id="leyenda-0-hoja" role="tabpanel" aria-labelledby="leyenda-0" tabindex="0">\s*<span class="leyendas__cap" aria-hidden="true">L<\/span>/);
  assert.match(ley, /<b>Subir:<\/b> siete minutos en coche/);
  // el panel con teclado es el de comun.js, que carga la página
  assert.deepEqual(scriptsDe(html), JS_INTERIOR);
  assert.match(leer('js/comun.js'), /\(function leyendas\(\) \{\s*const lista = \$\('#leyendas-lista'\), hojas = \$\('#leyendas-hojas'\);\s*if \(!lista \|\| !hojas\) return;/);
  assert.match(html, /<a href="\.\.\/pico-sacro-v2\/" aria-current="page">El Pico<\/a>/);
  assert.match(html, htmlEs('../', ' class="cortina-fuera"'), 'sin cortina en una página interior');
  for (const nombre of Object.keys(BLOQUES)) assert.equal(bloque(html, nombre, 'pico-sacro-v2'), bloque(leer('index.html'), nombre, 'index.html'), nombre);
});

test('T14 · las leyendas se han movido, no copiado: ningún id de <main> se repite con la portada', () => {
  const portada = new Set(idsDeMain(leer('index.html')));
  const pagina = idsDeMain(leer('pico-sacro-v2/index.html'));
  assert.ok(pagina.includes('leyendas-lista'));
  assert.deepEqual(pagina.filter((id) => portada.has(id)), []);
  assert.equal(new Set(pagina).size, pagina.length, 'id repetido dentro de /pico-sacro-v2/');
});

// T15 · datos de alrededores

const enGalicia = (lat, lon) => lat > 41.8 && lat < 43.85 && lon > -9.35 && lon < -6.7;
const cercaDeLaCasa = (lat, lon) => lat > 42.5 && lat < 43.5 && lon > -9.1 && lon < -8.0; // el encuadre del mapa, con A Coruña

test('CA-17 · alrededores.json tiene 11 sitios con coordenadas dentro de Galicia y fuente con fecha', () => {
  const d = leerJSON('datos/alrededores.json');
  assert.ok(enGalicia(d.casa.lat, d.casa.lon), 'la casa cae fuera de Galicia');
  assert.equal(d.sitios.length, 11);
  const esperados = ['Pico Sacro', 'Ponte Ulla', 'Pazo de Oca', 'Santiago', 'Aeropuerto', 'Fervenza do Toxa', 'Carboeiro', 'Rianxo', 'A Coruña', 'Pazo de Ortigueira', 'Ruta dos Muíños de Vedra'];
  assert.deepEqual(d.sitios.map((s) => s.nombre), esperados);
  for (const s of d.sitios) {
    assert.ok(enGalicia(s.lat, s.lon) && cercaDeLaCasa(s.lat, s.lon), `${s.nombre}: coordenadas fuera de Galicia o lejos de la casa`);
    assert.ok(Number.isInteger(s.minutos) && s.minutos > 0 && s.minutos < 120, `${s.nombre}: minutos`);
    assert.match(s.fuente, /^(según la casa|OSRM \d{4}-\d{2}-\d{2})$/, `${s.nombre}: fuente`);
    assert.equal(typeof s.frase, 'string', `${s.nombre}: frase`);
    assert.ok(s.slug === null || /^[a-z0-9-]+$/.test(s.slug), `${s.nombre}: slug`);
    assert.ok(!('etiqueta' in s) || (s.etiqueta && s.etiqueta.ancho && s.etiqueta.estrecho), `${s.nombre}: etiqueta a medias`);
  }
  // Ortigueira y Vedra no tenían minutos: salen de OSRM y llevan su fecha.
  for (const n of ['Pazo de Ortigueira', 'Ruta dos Muíños de Vedra']) assert.match(d.sitios.find((s) => s.nombre === n).fuente, /^OSRM \d{4}-\d{2}-\d{2}$/);
});

test('CA-17 · mapa-alrededores.json pesa menos de 60 KB y lleva la fecha de descarga', () => {
  assert.ok(fs.statSync(path.join(RAIZ, 'datos', 'mapa-alrededores.json')).size < 60 * 1024, 'pesa 60 KB o más');
  const m = leerJSON('datos/mapa-alrededores.json');
  assert.match(m.fecha, /^\d{4}-\d{2}-\d{2}$/);
  assert.match(m.fuente, /OpenStreetMap/);
  assert.ok(m.costa.length > 0 && m.ulla.length > 0 && m.santiago.length > 0, 'falta una capa');
  for (const r of ['AP-9', 'AP-53', 'N-525']) assert.ok(m.carreteras[r]?.length > 0, `falta ${r}`);
  for (const t of [...m.costa, ...m.ulla, ...m.santiago, ...Object.values(m.carreteras).flat()]) {
    assert.ok(t.length > 1);
    for (const [lon, lat] of t) assert.ok(enGalicia(lat, lon), 'un punto del mapa cae fuera de Galicia');
  }
});

// T16 · mapa SVG

/* Copia temporal con una página que lleva <!--mapa--> y con /pico-sacro-v2/
   construida (en el repo aún no existe): así hay una marca con página y las
   demás sin ella. Se construye una vez para las pruebas de T16. */
let conMapa;
const mapaEjemplo = () => {
  if (!conMapa) {
    const dir = copiaTemporal();
    fs.mkdirSync(path.join(dir, 'paginas'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'paginas', 'prueba.src.html'), paginaEjemplo('habitaciones', '<!--mapa-->'));
    fs.writeFileSync(path.join(dir, 'paginas', 'pico-sacro-v2.src.html'), paginaEjemplo('pico', '', FOTO_EJEMPLO_2));   // otra foto: ninguna se repite (D-029)
    conMapa = { dir, ...construir(dir) };
    assert.ok(conMapa.ok, 'la página con el mapa debería construirse:\n' + conMapa.salida);
    conMapa.html = leer('prueba/index.html', dir);
    conMapa.svgs = [...conMapa.html.matchAll(/<svg class="alr-mapa__svg[\s\S]*?<\/svg>/g)].map((m) => m[0]);
  }
  return conMapa;
};
// cada marca: <a …data-marca="id">…</a> o <g …data-marca="id">…</g>
const marcasDe = (svg) => [...svg.matchAll(/<(a|g) class="alr-mapa__marca[^"]*"([^>]*)data-marca="([^"]+)">/g)].map((m) => ({ etiqueta: m[1], atrs: m[2], id: m[3] }));

test('CA-17 · el mapa tiene 12 marcas (la casa y 11 sitios) y la atribución de OpenStreetMap', () => {
  const { html, svgs } = mapaEjemplo();
  assert.equal(svgs.length, 2, 'van los dos <svg>: ancho y estrecho');
  assert.match(svgs[0], /alr-mapa__svg--ancho/);
  assert.match(svgs[1], /alr-mapa__svg--estrecho/);
  for (const svg of svgs) {
    const ms = marcasDe(svg);
    assert.equal(ms.length, 12, 'la casa y 11 sitios');
    assert.deepEqual(ms.map((m) => m.id).sort(), ['0', '1', '10', '2', '3', '4', '5', '6', '7', '8', '9', 'casa']);
    assert.match(svg, /class="alr-mapa__tejado"/, 'la casa con el tejado dorado');
    // el halo de cada enlace, en una copia debajo del nombre: en el mismo texto taparía el subrayado («Pico_Sacro»)
    for (const [a] of svg.matchAll(/<a class="alr-mapa__marca[\s\S]*?<\/a>/g)) assert.match(a, /<text class="alr-mapa__halo"[^>]*aria-hidden="true"[\s\S]*<text class="alr-mapa__etq"/);
    // nombre y minutos en cada sitio
    for (const s of leerJSON('datos/alrededores.json').sitios) {
      assert.ok(svg.includes(`>${s.minutos} min`), `${s.nombre}: faltan los minutos`);
      for (const trozo of s.nombre.split(' ')) assert.ok(svg.includes(trozo), `${s.nombre}: falta el nombre`);
    }
  }
  assert.match(html, /<figcaption class="alr-mapa__pie">© colaboradores de OpenStreetMap<\/figcaption>/);
});

test('CA-17 · A Coruña cae fuera del encuadre: va al borde con una flecha y su distancia', () => {
  for (const svg of mapaEjemplo().svgs) {
    const coru = /data-marca="8">([\s\S]*?)<\/[ag]>/.exec(svg)[1];
    assert.match(coru, /alr-mapa__flecha/);
    assert.match(coru, /62 min · \d+ km/);
  }
});

test('CA-17 · el SVG del mapa no tiene ningún href ni src a otro dominio', () => {
  for (const svg of mapaEjemplo().svgs) {
    const urls = [...svg.matchAll(/\b(?:xlink:)?(?:href|src)\s*=\s*"([^"]*)"/g)].map((m) => m[1]);
    for (const u of urls) assert.ok(!/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(u), `sale fuera: ${u}`);
    assert.doesNotMatch(svg, /<(?:image|use|script|foreignObject)\b|url\(|@import/i, 'nada que se cargue');
  }
});

test('CA-17 · las marcas con página construida son enlaces', () => {
  const { svgs, dir } = mapaEjemplo();
  const d = leerJSON('datos/alrededores.json');
  // con la 002 (T16-T17) los sitios van teniendo página: enlace si la tiene en la copia
  const conPagina = (s) => !!s.slug && estaConstruida(`/${s.slug}/`, dir);
  for (const slug of ['pico-sacro-v2', 'ruta-molinos-vedra-v2', 'fervenza-del-rio-toxa-v2']) assert.ok(conPagina(d.sitios.find((s) => s.slug === slug)), `${slug} tiene página en el ejemplo`);
  for (const svg of svgs) {
    const ms = new Map(marcasDe(svg).map((m) => [m.id, m]));
    d.sitios.forEach((s, i) => {
      const m = ms.get(String(i));
      if (conPagina(s)) {
        assert.equal(m.etiqueta, 'a', `${s.nombre} tiene página: es un enlace`);
        assert.match(m.atrs, new RegExp(`href="\\.\\./${s.slug}/"`), 'enlace relativo a su página');
      } else {
        assert.equal(m.etiqueta, 'g', `${s.nombre}: sin página construida, no es enlace`);
      }
    });
    assert.equal(ms.get('casa').etiqueta, 'g');
  }
});

test('T16 · <!--mapa:…--> con un modo que no existe rompe la construcción; con uno solo sale un <svg>', () => {
  const malo = construirEjemplo(paginaEjemplo('habitaciones', '<!--mapa:enorme-->'));
  assert.equal(malo.ok, false);
  assert.match(malo.salida, /modos desconocidos \(enorme\)/);
  const solo = construirEjemplo(paginaEjemplo('habitaciones', '<!--mapa:estrecho|grande-->'));
  assert.ok(solo.ok, solo.salida);
  const html = leer('prueba/index.html', solo.dir);
  assert.match(html, /<figure class="alr-mapa alr-mapa--grande alr-mapa--solo">/);
  assert.equal((html.match(/<svg class="alr-mapa__svg/g) || []).length, 1);
});

test('T16 · cada sitio y la casa llevan su etiqueta medida en las dos disposiciones', () => {
  const d = leerJSON('datos/alrededores.json');
  const lados = new Set(['e', 'o', 'n', 's', 'ne', 'no', 'se', 'so']);
  for (const s of [d.casa, ...d.sitios]) {
    for (const disp of ['ancho', 'estrecho']) {
      const e = s.etiqueta?.[disp];
      assert.ok(e && lados.has(e.lado) && Number.isFinite(e.dx) && Number.isFinite(e.dy), `${s.nombre}: falta etiqueta.${disp} (node scripts/etiquetas-mapa.mjs)`);
    }
  }
});

// T17 · /entorno/ y Alrededores de la portada

test('CA-1 · construir genera index.html, tu-habitacion/, pico-sacro-v2/, entorno/, los cuatro legales y 404.html, todos con noindex,nofollow (con la 002) (con la 002 y la 003)', () => {
  const paginas = ['index.html', 'tu-habitacion/index.html', 'pico-sacro-v2/index.html', 'entorno/index.html', ...LEGALES.map((l) => `${l}/index.html`), '404.html'];
  // con la 002 se suman las páginas nuevas que ya tienen fuente en paginas/; cada una tiene que ser
  // de datos/paginas.json (si no, sobra)
  const delGrupo = new Set(leerJSON('datos/paginas.json').grupos.flatMap((g) => g.paginas.map((p) => `${p.slug}/index.html`)));
  const nuevas = fs.readdirSync(path.join(RAIZ, 'paginas')).filter((f) => f.endsWith('.src.html')).map((f) => `${f.slice(0, -'.src.html'.length)}/index.html`).filter((rel) => !paginas.includes(rel));
  // (con la 003) /reserva-aqui/ y /condiciones-de-reserva/ no entran en los grupos (003 §3.3 y §3.5)
  const de003 = new Set(['reserva-aqui/index.html', 'condiciones-de-reserva/index.html']);
  for (const rel of nuevas) assert.ok(delGrupo.has(rel) || de003.has(rel), `${rel}: sobra (tiene fuente y no está en datos/paginas.json)`);
  const todas = [...paginas, ...nuevas];
  for (const rel of todas) {
    assert.ok(existe(rel), `falta ${rel}`);
    assert.match(leer(rel), /<meta name="robots" content="noindex,nofollow">/, rel);
  }
  // y son las mismas que salen de las fuentes: ninguna sobra ni falta
  assert.deepEqual([...paginasGeneradas()].sort(), todas.sort());
});

/* La sección de alrededores de una página: el mapa, la lista y sus enlaces. */
const listaDe = (html) => (/<ul class="alr-lista">([\s\S]*?)<\/ul>/.exec(html) || [])[1];
const itemsDe = (lista) => [...lista.matchAll(/<li>(?:<a class="enlace" href="([^"]+)">|<b>)([^<]+)<\/(?:a|b)><span>([^<]+)<\/span><\/li>/g)].map((m) => ({ href: m[1] || null, nombre: m[2], texto: m[3] }));

function compruebaAlrededores(html, prefijo, construidas, rel) {
  const d = leerJSON('datos/alrededores.json');
  // el mapa (las dos disposiciones) con su atribución
  assert.equal((html.match(/<svg class="alr-mapa__svg/g) || []).length, 2, `${rel}: el mapa ancho y el estrecho`);
  assert.match(html, /<figcaption class="alr-mapa__pie">© colaboradores de OpenStreetMap<\/figcaption>/, `${rel}: atribución`);
  // la lista: los 11 sitios, de más cerca a más lejos, con nombre, minutos y frase
  const lista = listaDe(html);
  assert.ok(lista, `${rel}: falta la lista accesible`);
  const items = itemsDe(lista);
  assert.equal(items.length, 11, `${rel}: 11 sitios en la lista`);
  const minutos = items.map((it) => parseInt(it.texto, 10));
  assert.deepEqual(minutos, [...minutos].sort((a, b) => a - b), `${rel}: la lista va de más cerca a más lejos`);
  for (const s of d.sitios) {
    const it = items.find((x) => x.nombre === s.nombre);
    assert.ok(it, `${rel}: falta ${s.nombre} en la lista`);
    assert.equal(it.texto, s.frase ? `${s.minutos} min · ${s.frase}` : `${s.minutos} min`, `${rel}: ${s.nombre}`);
    // enlace solo si su página está construida, en la lista y en el mapa
    const href = s.slug && construidas.has(s.slug) ? `${prefijo}${s.slug}/` : null;
    assert.equal(it.href, href, `${rel}: enlace de ${s.nombre} en la lista`);
    const enMapa = (html.match(new RegExp(`<a class="alr-mapa__marca" href="${(prefijo + (s.slug || '')).replace(/[.]/g, '\\.')}/"`, 'g')) || []).length;
    assert.equal(enMapa, href ? 2 : 0, `${rel}: enlace de ${s.nombre} en el mapa`);
  }
}

test('CA-17 · la portada y /entorno/ llevan el mapa, la lista accesible y sus enlaces (con la 002: <title> definitivo; con la 004: <html> con data-raiz-idioma y data-ruta-*)', () => {
  // las páginas de sitios construidas (con la 002 van saliendo en T16-T17)
  const construidas = new Set(leerJSON('datos/alrededores.json').sitios.map((s) => s.slug).filter((slug) => slug && estaConstruida(`/${slug}/`)));
  for (const slug of ['pico-sacro-v2', 'ruta-molinos-vedra-v2', 'fervenza-del-rio-toxa-v2']) assert.ok(construidas.has(slug), `${slug} tiene página`);
  const portada = leer('index.html');
  const alr = seccion(portada, 'alrededores');
  compruebaAlrededores(alr, './', construidas, 'portada');
  // la portada: sin la regla, con «Si haces el Camino» y «Saber más» a /entorno/
  assert.doesNotMatch(portada, /id="regla"|id="regla-lista"|id="datos-alrededores"/, 'la portada no lleva la regla');
  assert.match(alr, /<h3 id="pere-tit">Si haces el Camino<\/h3>/);
  assert.match(alr, /<a class="btn btn--hueco-osc" href="\.\/entorno\/">Saber más<span class="vh"> sobre el entorno<\/span><\/a>/);

  const entorno = leer('entorno/index.html');
  assert.match(entorno, /<section class="portadilla oscura"[\s\S]*?<p class="eti">Entorno<\/p>\s*<h1 class="tit" id="portadilla-tit" data-partir>Toda Galicia, <em>sin perder el día<\/em> en la carretera<\/h1>/);
  assert.match(entorno, /<title>Entorno: qué visitar cerca de Santiago · Casa de Casal<\/title>/);
  compruebaAlrededores(entorno, '../', construidas, 'entorno');
  assert.match(entorno, /<figure class="alr-mapa alr-mapa--grande">/, 'el mapa, en grande');
  assert.match(entorno, /<h3 id="pere-tit">Si haces el Camino<\/h3>/);
  assert.match(entorno, /<a href="\.\.\/entorno\/" aria-current="page">Entorno<\/a>/);
  assert.match(entorno, htmlEs('../', ' class="cortina-fuera"'), 'sin cortina en una página interior');
  for (const nombre of Object.keys(BLOQUES)) assert.equal(bloque(entorno, nombre, 'entorno'), bloque(portada, nombre, 'index.html'), nombre);
});

test('CA-17 · /entorno/ lleva la regla y sus datos salen de alrededores.json (PD-7, PD-8)', () => {
  const entorno = leer('entorno/index.html');
  assert.match(entorno, /<div class="regla" id="regla" role="img" aria-label="Minutos en coche desde la casa"><\/div>/);
  const datos = JSON.parse(/<script type="application\/json" id="datos-alrededores">([^<]*)<\/script>/.exec(entorno)[1]);
  assert.deepEqual(datos.sitios, leerJSON('datos/alrededores.json').sitios.map(({ nombre, minutos }) => ({ nombre, minutos })));
  assert.deepEqual(scriptsDe(entorno), JS_INTERIOR, 'la regla es de comun.js');
  // la regla está en comun.js y lee los datos; la lista P escrita a mano ya no existe
  const comun = leer('js/comun.js');
  assert.match(comun, /\(function regla\(\) \{\s*const caja = \$\('#regla'\);\s*if \(!caja\) return;/);
  assert.match(comun, /JSON\.parse\(\$\('#datos-alrededores'\)\.textContent\)/);
  for (const js of ['js/comun.js', 'js/main.js']) {
    const txt = leer(js);
    for (const viejo of ["t('Pico Sacro')", "t('según la casa')", "t('el Versalles gallego')", '#regla-lista']) assert.ok(!txt.includes(viejo), `${js} todavía tiene ${viejo}`);
  }
  assert.ok(!leer('js/main.js').includes("'#regla'"), 'main.js no pinta la regla');
});

test('CA-17 · un sitio cuya página se construye pasa a ser enlace en la lista y en el mapa', () => {
  const dir = copiaTemporal();
  fs.writeFileSync(path.join(dir, 'paginas', 'pazo-de-oca-v2.src.html'), paginaEjemplo('entorno'));
  const r = construir(dir);
  assert.ok(r.ok, r.salida);
  const entorno = leer('entorno/index.html', dir);
  const oca = itemsDe(listaDe(entorno)).find((x) => x.nombre === 'Pazo de Oca');
  assert.equal(oca.href, '../pazo-de-oca-v2/');
  assert.equal((entorno.match(/<a class="alr-mapa__marca" href="\.\.\/pazo-de-oca-v2\/"/g) || []).length, 2);
});

test('CA-19 · en /entorno/ ningún enlace lleva a una página no construida (con la 004: los del selector, a la misma página en su idioma)', () => {
  const html = leer('entorno/index.html');
  const enlaces = [...html.matchAll(/<a\b[^>]*\bhref="([^"]*)"/g)].map((m) => m[1].replace(/&amp;/g, '&'));
  // con la 004 (§3.2 y §3.5): una ruta de /en/ o /fr/ cuenta como su entrada castellana
  const mapa = leerJSON('datos/mapa-url.json');
  const castellana = (ruta) => (mapa.find((x) => Object.values(x.rutas || {}).includes(ruta)) || { ruta }).ruta;
  let propios = 0;
  for (const h of enlaces) {
    if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(h) || h.startsWith('#')) continue;   // fuera de la web, teléfono, correo o la misma página
    const ruta = new URL(h, 'https://casa.test/entorno/').pathname;
    propios++;
    assert.ok(estaConstruida(castellana(ruta)), `${h} → ${ruta}: no es una página construida`);
    const salida = ruta === '/' ? 'index.html' : ruta.slice(1) + (ruta.endsWith('/') ? 'index.html' : '');
    assert.ok(existe(salida), `${h}: falta ${salida}`);
  }
  assert.ok(propios > 10, 'la página tiene sus enlaces internos');
});

// T18 · documentos fuera de la salida

import { enlacesADocumentos } from './lib/documentos.mjs';

test('CA-29 · ningún HTML, JS o CSS de la salida enlaza a CLAUDE.md, SDD.md, DECISIONES.md ni specs/', () => {
  assert.deepEqual(enlacesADocumentos(RAIZ), []);
  // y la comprobación los encuentra: una salida de ejemplo que enlaza a cada uno
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'casal-docs-'));
  temporales.push(dir);
  fs.mkdirSync(path.join(dir, 'js'));
  fs.mkdirSync(path.join(dir, 'tu-habitacion'));
  fs.writeFileSync(path.join(dir, 'tu-habitacion', 'index.html'), '<a href="../SDD.md">a</a><a href="../specs/001-base-mapa-portada/spec.md">b</a><a href="../entorno/">c</a>');
  fs.writeFileSync(path.join(dir, 'js', 'x.js'), "fetch('../DECISIONES.md'); const y = 'CLAUDE.md no es un enlace';");
  fs.writeFileSync(path.join(dir, 'x.css'), '.a { background: url("CLAUDE.md"); }');
  assert.deepEqual(enlacesADocumentos(dir).sort(), ['js/x.js → ../DECISIONES.md', 'tu-habitacion/index.html → ../SDD.md', 'tu-habitacion/index.html → ../specs/001-base-mapa-portada/spec.md', 'x.css → CLAUDE.md']);
});

// CA-24 · que verificar.mjs no vuelva a las andadas (reglas de Playwright de ../CLAUDE.md)
test('CA-24 · verificar.mjs: sin swiftshader ni esperas al 3D, escala 1 y el navegador se cierra en finally', () => {
  // sin comentarios (los «//» de una URL, como 'http://…', no cuentan: van pegados a «:»)
  const v = leer('verificar.mjs').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
  assert.doesNotMatch(v, /swiftshader|--use-gl|--use-angle/);
  assert.doesNotMatch(v, /__pico3d/);
  const escalas = [...v.matchAll(/deviceScaleFactor:\s*([\d.]+)/g)].map((m) => m[1]);
  assert.ok(escalas.length > 0 && escalas.every((x) => x === '1'), `deviceScaleFactor: ${escalas}`);
  assert.equal((v.match(/chromium\.launch\(/g) || []).length, 1, 'un solo navegador');
  assert.match(v, /chromium\.launch\([^)]*\);?\s*try\s*\{/, 'el navegador abre y justo después empieza el try');
  assert.match(v, /\}\s*finally\s*\{\s*await browser\.close\(\)/, 'y se cierra en el finally');
  assert.match(v, /reducedMotion:\s*movimiento \? 'no-preference' : 'reduce'/, 'movimiento reducido salvo donde se pide');
});

/* ==================================================================
   spec 002 · Páginas interiores en castellano (§10, plan PD-2)
   ==================================================================
   - Los criterios «por página» (CA-9 a CA-13, CA-26, el tope de fotos de §3.4
     y el tope p28 de CA-19) van en bucles: si el slug está en HECHAS, test();
     si no, todo(). Cada tarea de página añade sus slugs a HECHAS.
   - Los criterios de conjunto van con todo(): el código ya está escrito, pero
     no se ejecuta. La tarea que lo activa cambia `todo(` por `test(`.
   - Lo que necesita navegador está en verificar.mjs como PENDIENTE (T18, T19).
   - El código de cada prueba está escrito con lo que dice la spec; donde el
     marcado o la función los decide una tarea, lo dice un comentario `// T0N:`. */
import { cargarCasa, escritosAMano } from './lib/datos-casa.mjs';

{
  /* Las páginas a las que ya se les aplican sus pruebas por página. */
  const HECHAS = new Set(['aviso-legal', 'privacidad', 'cookies', 'accesibilidad', 'contactar', 'pico-sacro-v2', 'tu-habitacion', 'entorno', 'casa-pequena-do-casal', 'desayunos-artesanos', 'tus-rincones-favoritos', 'piscina-de-agua-salada', 'viajar-con-ninos', 'servicios', 'que-necesitas', 'experiencias', 'nuestro-camino', 'via-de-la-plata-v2', 'ruta-molinos-vedra-v2', 'fervenza-del-rio-toxa-v2', 'pazo-de-oca-v2', 'pazo-de-ortigueira-v2', 'monasterio-de-carboeiro-v2']);   // T08: los cuatro legales; T09: contactar; T10: pico-sacro-v2; T11: tu-habitacion y entorno; T12: casa pequena, desayunos y manjares (manjares, fuera por D-028); T13: rincones, piscina y niños; T14: servicios, qué necesitas y experiencias; T15: nuestro camino y vía de la plata; T16: molinos de Vedra y Fervenza del Toxa; T17: Oca, Ortigueira y Carboeiro (las 19 y los cuatro legales)

  /* Un criterio sin activar: test.todo sin función, para que su código no se
     ejecute (algunas construyen copias o lanzan scripts). */
  const todo = (nombre, _fn) => test.todo(nombre);
  const porPagina = (slug) => (HECHAS.has(slug) ? test : todo);

  /* §3.1: los dos grupos, en su orden, con la columna <title>. */
  const CASA = [
    ['tu-habitacion', 'Tu habitación'],
    ['casa-pequena-do-casal', 'Casa Pequena do Casal'],
    ['desayunos-artesanos', 'Desayunos artesanos'],
    ['tus-rincones-favoritos', 'Tus rincones favoritos'],
    ['piscina-de-agua-salada', 'Piscina de agua salada'],
    ['viajar-con-ninos', 'Viajar con niños'],
    ['servicios', 'Servicios'],
    ['que-necesitas', '¿Qué necesitas?'],
    ['experiencias', 'Experiencias'],
    ['nuestro-camino', 'Nuestro camino'],
    ['contactar', 'Contactar'],
  ];
  const ENTORNO = [
    ['entorno', 'Entorno: qué visitar cerca de Santiago'],
    ['pico-sacro-v2', 'Pico Sacro'],
    ['via-de-la-plata-v2', 'Vía de la Plata y Camino Sanabrés'],
    ['ruta-molinos-vedra-v2', 'Ruta de los molinos de Vedra'],
    ['fervenza-del-rio-toxa-v2', 'Fervenza del río Toxa'],
    ['pazo-de-oca-v2', 'Pazo de Oca'],
    ['pazo-de-ortigueira-v2', 'Pazo de Ortigueira'],
    ['monasterio-de-carboeiro-v2', 'Monasterio de Carboeiro'],
  ];
  const TITULO = new Map([...CASA, ...ENTORNO]);
  const PAGINAS = [...TITULO.keys()];                                   // las 19 (D-028: fuera manjares-gallegos)
  const ACOGIDA = ['tu-habitacion', 'pico-sacro-v2', 'entorno'];
  const NUEVAS = PAGINAS.filter((s) => !ACOGIDA.includes(s));           // las 16
  const SITIOS = ['ruta-molinos-vedra-v2', 'fervenza-del-rio-toxa-v2', 'pazo-de-oca-v2', 'pazo-de-ortigueira-v2', 'monasterio-de-carboeiro-v2'];
  const CON_WEB_OFICIAL = ['pazo-de-oca-v2', 'pazo-de-ortigueira-v2', 'monasterio-de-carboeiro-v2'];
  const VIA = 'via-de-la-plata-v2', PICO = 'pico-sacro-v2';
  const LEGALES_002 = [['aviso-legal', 'Aviso legal'], ['privacidad', 'Privacidad'], ['cookies', 'Cookies'], ['accesibilidad', 'Accesibilidad']];
  for (const [s, t] of LEGALES_002) TITULO.set(s, t);
  // §3.8: las 23 secciones de origen.md (las 19 y las cuatro que pasan a 301; manjares-gallegos desde D-028)
  const SECCIONES_ORIGEN = [...PAGINAS, 'un-detalle-para-sorprender', 'monumentos-naturales-y-leyendas', 'descarga-nuestras-guias', 'manjares-gallegos'];
  // CA-6 y CA-15 comparan con la 001 terminada: el commit del que sale feat/002-base
  const REF_001 = '8af70a2';

  /* ---------- ayudas ---------- */
  const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', laquo: '«', raquo: '»', euro: '€', ndash: '–', mdash: '—' };
  const desentidades = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => (e[0] === '#'
    ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10))
    : ENT[e.toLowerCase()] ?? m));
  const BLOQUE = /<\/?(?:p|div|li|ul|ol|h[1-6]|br|section|article|nav|header|footer|aside|figure|figcaption|blockquote|dt|dd|dl|table|tr|td|th|picture|img|button|address)\b[^>]*>/gi;
  const htmlDe = (slug) => leer(`${slug}/index.html`);
  const fuenteDe002 = (slug, dir = RAIZ) => leer(`paginas/${slug}.src.html`, dir);
  const mainDe = (html) => {
    const m = /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(html);
    assert.ok(m, 'la página no tiene <main>');
    return m[1];
  };
  /* Texto visible de <main> (§10): sin <script>, <style>, comentarios ni atributos. */
  const textoVisible = (html) => desentidades(mainDe(html)
    .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(BLOQUE, ' ')
    .replace(/<[^>]+>/g, ''))
    .replace(/[\s ]+/g, ' ').trim();
  /* El comentario de datos de una fuente: <!--pagina {…}--> */
  const metaDe = (slug, dir = RAIZ) => {
    const m = /^<!--pagina (\{[\s\S]*?\})-->/.exec(fuenteDe002(slug, dir).replace(/^﻿/, ''));
    assert.ok(m, `paginas/${slug}.src.html: sin <!--pagina {…}-->`);
    return JSON.parse(m[1]);
  };
  const tituloDe = (html) => desentidades((/<title>([^<]*)<\/title>/.exec(html) || [])[1] || '');
  const descripcionDe = (html) => desentidades((/<meta name="description" content="([^"]*)"/.exec(html) || [])[1] || '');
  const ogTituloDe = (html) => desentidades((/<meta property="og:title" content="([^"]*)"/.exec(html) || [])[1] || '');
  /* Los JSON-LD de una página, aplanados (@graph y listas). */
  const jsonLDs = (html) => [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
    .flatMap((m) => { const j = JSON.parse(m[1]); return [].concat(j).flatMap((o) => (o && o['@graph'] ? o['@graph'] : [o])); });
  const tiposDe = (o) => [].concat(o['@type'] || []);
  const sitioDe = (slug) => leerJSON('datos/alrededores.json').sitios.find((s) => s.slug === slug);
  const escRe = (x) => x.replace(/[.*+?^$()|[\]\\{}]/g, '\\$&');
  const cerca = (a, b) => Math.abs(Number(a) - Number(b)) < 0.001;
  /* Ruta de la web a la que lleva un href de la página `rel` («entorno/index.html»):
     «/x/», «/», «/img/…». null si es de fuera, un ancla suelta, tel:, mailto:… */
  const rutaDe = (href, rel) => {
    if (!href || /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(href)) return null;
    const camino = href.split('#')[0].split('?')[0];
    if (!camino) return null;
    const r = camino.startsWith('/') ? camino : path.posix.resolve('/' + path.posix.dirname(rel) + '/', camino);
    return (camino.endsWith('/') || camino === '.' || camino === '..') && !r.endsWith('/') ? r + '/' : r;
  };
  const slugDeRuta = (r) => (r === '/' ? '' : (/^\/([a-z0-9-]+)\/$/.exec(r) || [])[1] || null);
  const enlacesDe = (trozo) => [...trozo.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)].map((m) => ({
    atrs: m[1],
    href: desentidades((/\bhref="([^"]*)"/.exec(m[1]) || [])[1] || ''),
    texto: desentidades(m[2].replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim(),
    html: m[0],
  }));
  /* «Sigue leyendo» (§3.5). T04: la clase del bloque es `sigue-leyendo`, en un
     elemento sin otro igual dentro; si el marcado es otro, cámbialo solo aquí. */
  const RE_SIGUE = /<(nav|section|aside|div)\b[^>]*\bclass="[^"]*\bsigue-leyendo\b[^"]*"[^>]*>[\s\S]*?<\/\1>/;
  const sigueDe = (html) => (RE_SIGUE.exec(html) || [null])[0];
  /* Fotos de <main> sin las miniaturas de «Sigue leyendo». */
  const fotosDe = (html) => [...mainDe(html).replace(RE_SIGUE, '').matchAll(/<picture data-foto="([^"]+)">([\s\S]*?)<\/picture>/g)]
    .map((m) => ({ nombre: m[1], img: (/<img\b[^>]*>/.exec(m[2]) || [''])[0] }));
  const origenDe = (slug) => {
    const f = path.join(RAIZ, 'specs', '002-paginas-interiores', 'origen.md');
    if (!fs.existsSync(f)) return '';
    const t = fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
    const i = t.indexOf(`\n## ${slug}\n`);
    if (i < 0) return '';
    const fin = t.indexOf('\n## ', i + 1);
    return t.slice(i, fin < 0 ? undefined : fin);
  };
  const deGit = (rel) => execFileSync('git', ['show', `${REF_001}:${rel}`], { cwd: RAIZ, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).replace(/\r\n/g, '\n');
  /* Un bloque de una página, sin lo que la spec deja cambiar: la raíz relativa y aria-current. */
  const normalizar = (s) => s.replace(/\r\n/g, '\n')
    .replace(/ aria-current="page"/g, '')
    .replace(/\b(href|src|srcset)="(?:\.\/|(?:\.\.\/)+)/g, '$1="{raiz}')
    .replace(/href="\{raiz\}#/g, 'href="#');
  const RE_CABECERA = /<header class="cab"[\s\S]*?<\/header>/;
  const RE_LLEGAR = /<section\b[^>]*\bid="llegar"[\s\S]*?<\/section>/;
  const verificarEn = (dir, ...args) => {
    try { return { ok: true, salida: execFileSync(process.execPath, [path.join(dir, 'verificar.mjs'), ...args], { cwd: dir, encoding: 'utf8', stdio: 'pipe' }) }; }
    catch (e) { return { ok: false, salida: String(e.stdout || '') + String(e.stderr || '') }; }
  };

  /* ================= criterios por página ================= */

  // CA-9: lo que no puede quedar en ninguna página interior ni en las fuentes de paginas/
  const CA9 = [
    /glic[ií]n/i, /albornoc/i, /servicio de cenas/i, /cenas caseras/i, /cenas 100/i, /reservar la cena/i, /debido al coronavirus/i,
    /CASALESTEDO/i, /tarjeta regalo/i, /\bbonos?\b/i, /100% seguro/i, /mejor precio/i, /15\/1999/i, /acuerdo rgpd/i,
    /nueve habitaciones/i, /\b9 habitaciones/i, /C\/ ?Pedro Ballesteros/i,
    /1\.?400\s?(€|euros)/i, /550\s?(€|euros)/i, /650\s?(€|euros)/i,
    /booking/i, /tripadvisor/i,
    /enrique iglesias/i, /general armada/i, /hohenlohe/i,
    /v[ií]a stellae/i, /casa ma[ñn]oso/i, /casa casarellos/i, /pazo bendoiro/i, /trasfontao/i, /fuentemayor/i, /ecohotel/i,
    /hotel victorino/i, /opciones de alojamiento/i, /alojamiento rural pazos/i,
  ];
  const CON_LAGAR = ['casa-pequena-do-casal', 'pazo-de-ortigueira-v2'];
  for (const slug of [...PAGINAS, ...LEGALES_002.map(([s]) => s)]) {
    porPagina(slug)(`CA-9 · ${slug} · ni en el texto visible ni en la fuente casa ninguna de las cadenas prohibidas${CON_LAGAR.includes(slug) ? '' : ' (ni «lagar»)'}`, () => {
      const lista = CON_LAGAR.includes(slug) ? CA9 : [...CA9, /lagar/i];
      const textos = { 'texto visible': textoVisible(htmlDe(slug)), [`paginas/${slug}.src.html`]: desentidades(fuenteDe002(slug)) };
      const malas = [];
      for (const [donde, t] of Object.entries(textos)) for (const re of lista) { const m = re.exec(t.replaceAll('Bono Enerxía', '')); if (m) malas.push(`${donde}: «${m[0]}»`); }   // el nombre de la ayuda (D-033), no un bono regalo
      assert.deepEqual(malas, []);
    });
  }

  // CA-10: precios, teléfonos y horarios, en los cinco sitios, el Pico y la Vía
  const RE_PRECIO = /\d+([,.]\d+)?\s?(€|euros?)/i;
  const RE_TEL = /(?<!\d)(?:\d[ .]?){8}\d(?!\d)/;
  const RE_HORARIOS = [/\b(?:de|a las|entre)\s+\d{1,2}([:.]\d{2})?\s*(a|–|-|y)\s*\d{1,2}([:.]\d{2})?\b/i, /\d{1,2}:\d{2}/];
  const FRASE_WEB = 'Horarios y precios, en su web oficial';
  for (const slug of [...SITIOS, PICO, VIA]) {
    const conWeb = CON_WEB_OFICIAL.includes(slug);
    porPagina(slug)(`CA-10 · ${slug} · sin precios, teléfonos (salvo el suyo) ni horarios en el texto visible${conWeb ? ` y con «${FRASE_WEB}»` : ''}`, () => {
      const html = htmlDe(slug);
      const t = textoVisible(html);
      const sinElSuyo = t.replace(/(?:\+34\s?)?698(?:[ .]?\d){6}(?!\d)/g, ' ');   // 698 148 323 o 698 14 83 23
      const malas = [];
      for (const [que, re] of [['precio', RE_PRECIO], ['teléfono', RE_TEL], ...RE_HORARIOS.map((r) => ['horario', r])]) {
        const m = re.exec(que === 'teléfono' ? sinElSuyo : t);
        if (m) malas.push(`${que}: «${m[0]}»`);
      }
      assert.deepEqual(malas, []);
      if (!conWeb) return;
      assert.ok(t.includes(FRASE_WEB), `falta «${FRASE_WEB}»`);
      // el enlace va en el mismo párrafo o elemento de lista; si no hay, origen.md dice por qué
      const main = mainDe(html);
      const i = main.indexOf(FRASE_WEB);
      const ini = Math.max(main.lastIndexOf('<p>', i), main.lastIndexOf('<p ', i), main.lastIndexOf('<li', i));   // «<p» a secas casaría con <picture>
      const fin = Math.min(...['</p>', '</li>'].map((c) => main.indexOf(c, i)).filter((x) => x >= 0));
      const externos = enlacesDe(main.slice(ini, fin)).filter((a) => /^https?:\/\//.test(a.href));
      if (externos.length) {
        for (const a of externos) {
          assert.match(a.atrs, /\btarget="_blank"/, `${a.href}: en otra pestaña`);
          assert.match(a.atrs, /\brel="[^"]*\bnoopener\b/, `${a.href}: rel noopener`);
        }
      } else assert.match(origenDe(slug), /web oficial/i, `sin enlace a su web oficial: origen.md (## ${slug}) tiene que decir por qué`);
    });
  }

  // CA-11: «Abrir en Google Maps» y geo con las coordenadas de alrededores.json; ninguna en el texto
  const RE_COORDENADAS = [/\b4[1-3][.,]\d{4,}\b/, /\b[6-9][.,]\d{4,}\b/, /\d{1,2}\s?°\s?\d{1,2}\s?['′]/];
  for (const slug of [...SITIOS, PICO, VIA]) {
    const conSitio = slug !== VIA;   // la Vía no tiene entrada en alrededores.json: solo «ninguna coordenada en el texto»
    porPagina(slug)(`CA-11 · ${slug} · ${conSitio ? '«Abrir en Google Maps» y el geo del TouristAttraction con las coordenadas de alrededores.json; ' : ''}ninguna coordenada en el texto visible`, () => {
      const html = htmlDe(slug);
      const t = textoVisible(html);
      const sitio = conSitio ? sitioDe(slug) : null;
      const malas = RE_COORDENADAS.map((re) => re.exec(t)).filter(Boolean).map((m) => `«${m[0]}»`);
      if (sitio) for (const v of [sitio.lat, Math.abs(sitio.lon)]) {
        const tres = Math.abs(v).toFixed(3);
        for (const forma of [tres, tres.replace('.', ',')]) if (new RegExp(`(?<!\\d)${escRe(forma)}(?!\\d)`).test(t)) malas.push(`«${forma}»`);
      }
      assert.deepEqual(malas, [], 'coordenadas en el texto visible');
      if (!conSitio) return;
      assert.ok(sitio, `alrededores.json no tiene ningún sitio con slug ${slug}`);
      if (slug === 'pazo-de-ortigueira-v2') assert.ok(cerca(sitio.lat, 42.771) && cerca(sitio.lon, -8.426), 'Ortigueira: 42,771 N / 8,426 O en alrededores.json');
      const maps = enlacesDe(mainDe(html)).filter((a) => /^Abrir en Google Maps( \(se abre en otra pestaña\))?$/.test(a.texto));   // P-49: el aviso, dentro del enlace
      assert.ok(maps.length, 'falta el enlace «Abrir en Google Maps»');
      for (const a of maps) {
        const m = /^https:\/\/www\.google\.com\/maps\/search\/\?api=1&query=(-?[\d.]+),(-?[\d.]+)$/.exec(a.href);
        assert.ok(m, `«Abrir en Google Maps»: ${a.href}`);
        assert.ok(cerca(m[1], sitio.lat) && cerca(m[2], sitio.lon), `Google Maps: ${m[1]},${m[2]} y alrededores.json ${sitio.lat},${sitio.lon}`);
        assert.match(a.atrs, /\btarget="_blank"/, '«Abrir en Google Maps» en otra pestaña');
        assert.match(a.atrs, /\brel="[^"]*\bnoopener\b/, '«Abrir en Google Maps»: rel noopener');
      }
      const ta = jsonLDs(html).filter((o) => tiposDe(o).includes('TouristAttraction'));
      assert.equal(ta.length, 1, 'un TouristAttraction');
      assert.ok(cerca(ta[0].geo?.latitude, sitio.lat) && cerca(ta[0].geo?.longitude, sitio.lon), `geo ${JSON.stringify(ta[0].geo)} y alrededores.json ${sitio.lat},${sitio.lon}`);
    });
  }

  // CA-12: TouristAttraction en los sitios y el Pico; ni en /entorno/ ni en la Vía
  for (const slug of [...SITIOS, PICO, 'entorno', VIA]) {
    const lleva = slug !== 'entorno' && slug !== VIA;
    porPagina(slug)(`CA-12 · ${slug} · ${lleva ? 'un TouristAttraction con name, description y geo, sin url ni image' : 'sin TouristAttraction'}; ni LodgingBusiness ni FAQPage`, () => {
      const html = htmlDe(slug);
      const lds = jsonLDs(html);   // si uno no se parsea, JSON.parse falla aquí
      const tipos = lds.flatMap(tiposDe);
      assert.ok(!tipos.includes('LodgingBusiness') && !tipos.includes('FAQPage'), `tipos: ${tipos.join(', ')}`);
      const ta = lds.filter((o) => tiposDe(o).includes('TouristAttraction'));
      if (!lleva) { assert.equal(ta.length, 0, 'no lleva TouristAttraction'); return; }
      assert.equal(ta.length, 1, 'un TouristAttraction');
      const [o] = ta;
      assert.ok(o.name && typeof o.name === 'string', 'name');
      assert.equal(o.description, descripcionDe(html), 'description: la de la página (§3.7)');
      assert.ok(o.geo && tiposDe(o.geo).includes('GeoCoordinates') && Number.isFinite(Number(o.geo.latitude)) && Number.isFinite(Number(o.geo.longitude)), 'geo: GeoCoordinates');
      assert.ok(!('url' in o) && !('image' in o), 'sin url ni image hasta la 005');
    });
  }

  // CA-13: <title> y description de cada página interior y de cada legal
  let metas;
  const todasLasMetas = () => (metas ||= paginasGeneradas().map((rel) => { const h = leer(rel); return { rel, titulo: tituloDe(h), descripcion: descripcionDe(h) }; }));
  for (const slug of [...PAGINAS, ...LEGALES_002.map(([s]) => s)]) {
    const titulo = `${TITULO.get(slug)} · Casa de Casal`;
    porPagina(slug)(`CA-13 · ${slug} · <title> «${titulo}» y description de 110 a 155`, () => {
      const html = htmlDe(slug);
      const rel = `${slug}/index.html`;
      assert.equal(tituloDe(html), titulo);
      assert.equal(ogTituloDe(html), titulo, 'og:title igual que <title> (§3.3)');
      const d = descripcionDe(html);
      const n = [...d].length;
      assert.ok(n >= 110 && n <= 155, `description de ${n} caracteres: «${d}»`);
      assert.notEqual(d, titulo, 'la description no es el <title> (el provisional de la 001)');
      assert.doesNotMatch(d, /booking/i);
      assert.doesNotMatch(d, RE_PRECIO);
      for (const o of todasLasMetas().filter((x) => x.rel !== rel)) {
        assert.notEqual(o.titulo, titulo, `mismo <title> que ${o.rel}`);
        assert.notEqual(o.descripcion, d, `misma description que ${o.rel}`);
      }
    });
  }

  // CA-26: ninguna fecha de la piscina, temporada ni precio escritos a mano en la fuente
  const fechasDeTemporada = (casa) => {
    const fechas = [casa.piscina.desde, casa.piscina.hasta, ...Object.values(casa.temporadas).flatMap((x) => [x.desde, x.hasta])];
    return [...new Set(fechas)].flatMap((mmdd) => {
      const [m, d] = mmdd.split('-').map(Number);
      const f = new Date(Date.UTC(2001, m - 1, d));
      const larga = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(f);   // «1 de abril»
      const mes = new Intl.DateTimeFormat('es', { month: 'long', timeZone: 'UTC' }).format(f);
      return [larga, `${d} ${mes.slice(0, 3)}`];   // y «1 abr», como en su web
    });
  };
  for (const slug of PAGINAS) {
    porPagina(slug)(`CA-26 · ${slug} · la fuente no tiene escrita a mano una fecha de la piscina, una temporada ni un precio`, () => {
      const casa = cargarCasa(RAIZ);
      const rel = path.join('paginas', `${slug}.src.html`);
      assert.deepEqual(escritosAMano(casa, [rel], RAIZ), []);
      const t = desentidades(fuenteDe002(slug));
      const malas = fechasDeTemporada(casa).filter((f) => new RegExp(`(?<![\\d])${f.replace(/ /g, '\\s+')}\\b`, 'i').test(t));
      assert.deepEqual(malas, [], 'fechas de casa.json escritas a mano');
    });
  }

  // §3.4: portadilla y como máximo otras cuatro fotos (sitios: otras dos), en diferido
  for (const slug of NUEVAS) {
    // C-37: /tus-rincones-favoritos/ lleva además las dos fotos de las terrazas nuevas (P-04)
    // /experiencias/: tres fotos por visita (Pepe Albela y Nordés) y dos del kayak, de Patricia (2026-12-10 y 14)
    const tope = SITIOS.includes(slug) ? 2 : slug === 'tus-rincones-favoritos' ? 6 : slug === 'experiencias' ? 8 : 4;
    porPagina(slug)(`§3.4 · ${slug} · fotos: la portadilla y como mucho ${tope} más, en diferido (sin contar «Sigue leyendo»)`, () => {
      const html = htmlDe(slug);
      const fotos = fotosDe(html);
      assert.ok(fotos.length >= 1, 'sin foto de portadilla');
      assert.ok(fotos.length <= 1 + tope, `${fotos.length} fotos: ${fotos.map((f) => f.nombre).join(', ')}`);
      assert.equal(fotos[0].nombre, metaDe(slug).foto, 'la primera es la de la portadilla');
      assert.match(fotos[0].img, /\bfetchpriority="high"/, 'la portadilla, con fetchpriority="high"');
      for (const f of fotos.slice(1)) {
        assert.match(f.img, /\bloading="lazy"/, `${f.nombre}: loading="lazy"`);
        assert.doesNotMatch(f.img, /\bfetchpriority=/, `${f.nombre}: solo la portadilla lleva fetchpriority`);
      }
    });
  }

  // CA-19: cada sitio, como mucho tres fotos p28. T07: fotos.json lleva el campo p28 (PD-5).
  for (const slug of SITIOS) {
    porPagina(slug)(`CA-19 · ${slug} · como mucho tres fotos p28`, () => {
      const p28 = new Set(leerJSON('img/fotos/fotos.json').filter((f) => f.p28 === true).map((f) => f.nombre));
      const suyas = fotosDe(htmlDe(slug)).filter((f) => p28.has(f.nombre));
      assert.ok(suyas.length <= 3, `${suyas.length} fotos p28: ${suyas.map((f) => f.nombre).join(', ')}`);
    });
  }

  /* ================= criterios de conjunto ================= */

  // T03 · CA-3
  const ONCE = [
    ['/entorno/ruta-dos-muinos/', '301', '/ruta-molinos-vedra-v2/', '002'],
    ['/entorno/monasterio-carboeiro/', '301', '/monasterio-de-carboeiro-v2/', '002'],
    ['/entorno/pazo-ortigueira/', '301', '/pazo-de-ortigueira-v2/', '002'],
    ['/entorno/pazo-oca/', '301', '/pazo-de-oca-v2/', '002'],
    ['/entorno/ruta-de-senderismo-fervenza-rio-toxa/', '301', '/fervenza-del-rio-toxa-v2/', '002'],
    ['/entorno/pico-sacro/', '301', '/pico-sacro-v2/', '002'],
    ['/etapas-via-plata-camino-sanabres/', '301', '/via-de-la-plata-v2/', '002'],
    ['/faqs/', '301', '/que-necesitas/', '002'],
    // las tres de reservas pasan a 301 con la 003 (§3.6) y siguen con spec 003
    ['/politica-de-cancelacion-de-reservas/', '301', '/condiciones-de-reserva/', '003'],
    ['/reservas.html', '301', '/reserva-aqui/', '003'],
    ['/casapequena/reservas.html', '301', '/reserva-aqui/', '003'],
  ];
  test('CA-3 · mapa-url.json: 60 entradas (33 301, 4 nueva, 23 pagina y ninguna pendiente) y las once de §3.2; .htaccess 33 RedirectMatch 301 con el inglés activo, y 25 + 8 302 con él inactivo (con la 003) (con la 004)', () => {
    const mapa = mapaUrl();
    assert.equal(mapa.length, 60);
    const cuenta = (a) => mapa.filter((e) => e.accion === a).length;
    assert.deepEqual({ '301': cuenta('301'), nueva: cuenta('nueva'), pendiente: cuenta('pendiente'), pagina: cuenta('pagina') }, { '301': 33, nueva: 4, pendiente: 0, pagina: 23 });
    assert.deepEqual(validarMapa(mapa), []);
    for (const [ruta, accion, destino, spec] of ONCE) {
      const e = mapa.find((x) => x.ruta === ruta);
      assert.ok(e, `falta ${ruta}`);
      assert.deepEqual([e.accion, e.destino, e.spec], [accion, destino, spec], ruta);
    }
    for (const [ruta, destino] of [['/un-detalle-para-sorprender/', '/servicios/'], ['/monumentos-naturales-y-leyendas/', '/entorno/'], ['/descarga-nuestras-guias/', '/entorno/'], ['/manjares-gallegos/', '/desayunos-artesanos/']]) {
      const e = mapa.find((x) => x.ruta === ruta);
      assert.deepEqual([e.accion, e.destino, e.spec], ['301', destino, '002'], ruta);
      assert.ok(e.nota, `${ruta}: con su nota`);
    }
    assert.equal(mapa.find((x) => x.ruta === '/nuestro-camino/').nota, 'La historia de Patricia');
    const htaccess = lineasDe('.htaccess');
    assert.deepEqual([htaccess.filter((l) => l.startsWith('RedirectMatch 301 ')).length, htaccess.filter((l) => l.startsWith('RedirectMatch 302 ')).length], inglesActivo() ? [33, 0] : [25, 8]);
    // las líneas de _redirects (64, o 48 + 16 con el inglés inactivo): en «003 §3.6 · _redirects…» (C-33)
  });

  // D-028 · Manjares gallegos fuera del todo
  test('D-028 · Manjares gallegos no está: sin fuente, sin salida, fuera de paginas.json y de fotos.json, ningún HTML la enlaza en ningún idioma, y el «Sigue leyendo» de /desayunos-artesanos/ empieza por Rincones favoritos', () => {
    assert.ok(!existe('paginas/manjares-gallegos.src.html'), 'sin fuente');
    for (const rel of ['manjares-gallegos/index.html', 'en/galician-produce/index.html', 'fr/produits-galiciens/index.html']) assert.ok(!existe(rel), `sobra ${rel}`);
    assert.ok(!leerJSON('datos/paginas.json').grupos.some((g) => g.paginas.some((p) => p.slug === 'manjares-gallegos')), 'fuera de paginas.json');
    assert.ok(!leerJSON('img/fotos/fotos.json').some((f) => f.nombre.startsWith('manjares-')), 'sus fotos, fuera de fotos.json');
    const html = [];
    const recorrer = (rel) => {
      for (const d of fs.readdirSync(path.join(RAIZ, ...rel.split('/').filter(Boolean)), { withFileTypes: true })) {
        const r = rel ? `${rel}/${d.name}` : d.name;
        if (d.isDirectory()) { if (!/^(\.|node_modules$|specs$|scripts$|img$|css$|js$|datos$|paginas$|parciales$|traducciones$|marca$)/.test(d.name)) recorrer(r); }
        else if (d.name.endsWith('.html') || d.name.endsWith('.src.html')) html.push(r);
      }
    };
    recorrer('');
    for (const d of ['paginas', 'parciales']) for (const f of fs.readdirSync(path.join(RAIZ, d))) html.push(`${d}/${f}`);
    assert.ok(html.length > 60, `${html.length} ficheros HTML`);
    for (const rel of html) assert.doesNotMatch(leer(rel), /manjares-gallegos|galician-produce|produits-galiciens/, `${rel} nombra Manjares`);
    const sigue = /<nav class="sigue-leyendo"[\s\S]*?<a class="sigue-leyendo__enlace" href="([^"]+)"/.exec(leer('desayunos-artesanos/index.html'));
    assert.ok(sigue, 'Desayunos lleva «Sigue leyendo»');
    assert.equal(sigue[1], '../tus-rincones-favoritos/');
  });

  // T04 · CA-5, CA-6, CA-8 y «Sigue leyendo» (§3.5)
  // T04: el pie pinta cada grupo como <h2>{nombre}</h2><ul>…</ul>, y el menú móvil, una
  // etiqueta con el nombre y sus enlaces hasta la siguiente; ajusta aquí si el marcado es otro.
  const grupos = (dir = RAIZ) => leerJSON('datos/paginas.json', dir).grupos;
  const construidasDe = (g, dir = RAIZ) => g.paginas.filter((p) => estaConstruida(`/${p.slug}/`, dir));
  const ARRIBA = ['tu-habitacion', 'pico-sacro-v2', 'entorno'];   // ya en los siete enlaces del menú
  const slugsDe = (trozo, rel) => enlacesDe(trozo).map((a) => slugDeRuta(rutaDe(a.href, rel) || '')).filter(Boolean);
  test('CA-5 · pie y menú móvil: los dos grupos con solo las construidas y en su orden (el menú sin Habitaciones, El Pico ni Entorno); aria-current en el enlace propio (con la 004)', () => {
    const gs = grupos();
    for (const rel of paginasGeneradas().filter((r) => r !== '404.html')) {   // el 404 no lleva cabecera, menú ni pie
      // con la 004 (§3.5): el selector de idioma del menú y del pie no es de ningún grupo
      const html = leer(rel).replace(/<nav class="idiomas"[\s\S]*?<\/nav>/g, '');
      const pie = (/<footer class="pie"[\s\S]*?<\/footer>/.exec(html) || [''])[0];
      const menu = (/<div class="menu-movil"[\s\S]*?\n<\/div>/.exec(html) || [''])[0];
      assert.ok(pie && menu, `${rel}: pie y menú móvil`);
      for (const [i, g] of gs.entries()) {
        const esperadas = construidasDe(g).map((p) => p.slug);
        const ul = new RegExp(`<h2>${escRe(g.nombre)}</h2>\\s*<ul>([\\s\\S]*?)</ul>`).exec(pie);
        assert.ok(ul, `${rel}: el pie no tiene el grupo «${g.nombre}»`);
        assert.deepEqual(slugsDe(ul[1], rel), esperadas, `${rel}: pie, «${g.nombre}»`);
        const etiqueta = (n) => { const m = new RegExp(`<(?!a\\b)[a-z][^>]*>\\s*${escRe(n)}\\s*<`, 'i').exec(menu); return m ? m.index : -1; };   // la etiqueta del grupo, no el enlace «La casa» de arriba
        const desde = etiqueta(g.nombre);
        // T04: un grupo que en el menú se queda sin páginas (las suyas ya están arriba) no saca su etiqueta
        const enElMenu = esperadas.filter((s) => !ARRIBA.includes(s));
        if (!enElMenu.length) { assert.equal(desde, -1, `${rel}: el grupo «${g.nombre}» no añade nada al menú y no saca su etiqueta`); continue; }
        assert.ok(desde >= 0, `${rel}: el menú no tiene el grupo «${g.nombre}»`);
        const sig = gs[i + 1] ? etiqueta(gs[i + 1].nombre) : -1;
        const hasta = sig >= 0 ? sig : menu.indexOf('</nav>', desde) >= 0 ? menu.indexOf('</nav>', desde) : menu.length;
        assert.deepEqual(slugsDe(menu.slice(desde, hasta), rel), enElMenu, `${rel}: menú, «${g.nombre}»`);
      }
      // aria-current por slug en el pie, el menú y la cabecera
      const propio = rel === 'index.html' ? null : rel.split('/')[0];
      const cab = (RE_CABECERA.exec(html) || [''])[0];
      for (const a of enlacesDe(pie + menu + cab)) {
        if (a.href.includes('#')) continue;
        const s = slugDeRuta(rutaDe(a.href, rel) || '');
        if (!s) continue;
        assert.equal(/\baria-current="page"/.test(a.atrs), s === propio, `${rel}: ${a.href} ${s === propio ? 'sin' : 'con'} aria-current`);
      }
    }
  });
  test('CA-6 · la cabecera de escritorio es idéntica a la de la 001 (salvo {{raiz}}, aria-current, el selector de idioma y «Experiencias») (con la 004)', () => {
    // «Experiencias» entra en el menú de arriba detrás de «Entorno» (Patricia, PR #100)
    const ENTORNO = '      <a href="{raiz}entorno/">Entorno</a>\n';
    const ref001 = normalizar(RE_CABECERA.exec(deGit('index.html'))[0]);
    assert.ok(ref001.includes(ENTORNO), 'la cabecera de la 001 tiene «Entorno»');
    const ref = ref001.replace(ENTORNO, ENTORNO + '      <a href="{raiz}experiencias/">Experiencias</a>\n');
    // con la 004 (§3.5): el selector de idioma va detrás de «Reservar» si hay otro idioma activo
    const sinSelector = (s) => s.replace(/\n[ \t]*<nav class="idiomas"[\s\S]*?<\/nav>(?=\n)/, '');
    for (const rel of paginasGeneradas().filter((r) => r !== '404.html')) {
      const m = RE_CABECERA.exec(leer(rel));
      assert.ok(m, `${rel}: sin cabecera`);
      assert.equal(normalizar(sinSelector(m[0])), ref, `${rel}: la cabecera de escritorio ha cambiado`);
    }
  });
  test('CA-8 · paginas.json con un slug que no existe, uno que no es pagina, uno repetido o una página de la 002 construida sin grupo hace fallar la construcción', () => {
    const casos = [
      ['un slug que no está en el mapa', (j) => j.grupos[0].paginas.push({ slug: 'no-existe', corto: 'No existe' })],
      ['un slug que es un 301', (j) => j.grupos[0].paginas.push({ slug: 'inicio', corto: 'Inicio' })],
      ['un slug repetido', (j) => j.grupos[1].paginas.push({ ...j.grupos[0].paginas[0] })],
      ['una página construida sin grupo', (j) => { for (const g of j.grupos) g.paginas = g.paginas.filter((p) => p.slug !== 'tu-habitacion'); }],
    ];
    for (const [que, cambiar] of casos) {
      const r = construirCon('datos/paginas.json', (t) => { const j = JSON.parse(t); cambiar(j); return JSON.stringify(j, null, 2); });
      assert.equal(r.ok, false, `${que}: debería fallar`);
      assert.match(r.salida, /paginas\.json/, `${que}: el error cita paginas.json`);
    }
  });
  const comprobarSigue = (dir) => {
    for (const g of grupos(dir)) {
      const hechas = construidasDe(g, dir);
      for (const [i, p] of hechas.entries()) {
        const rel = `${p.slug}/index.html`;
        const bloque = sigueDe(leer(rel, dir));
        if (hechas.length < 2) { assert.equal(bloque, null, `${rel}: con una sola página en «${g.nombre}» no sale «Sigue leyendo»`); continue; }
        assert.ok(bloque, `${rel}: sin «Sigue leyendo»`);
        const n = Math.min(3, hechas.length - 1);
        const esperadas = Array.from({ length: n }, (_, k) => hechas[(i + 1 + k) % hechas.length]);
        const enlaces = enlacesDe(bloque);
        assert.deepEqual(enlaces.map((a) => slugDeRuta(rutaDe(a.href, rel) || '')), esperadas.map((x) => x.slug), `${rel}: las siguientes de «${g.nombre}», dando la vuelta`);
        for (const [k, a] of enlaces.entries()) {
          const destino = esperadas[k];
          assert.ok(a.texto.includes(destino.corto), `${rel}: el enlace a ${destino.slug} dice «${destino.corto}»`);
          assert.equal((/data-foto="([^"]+)"/.exec(a.html) || [])[1], metaDe(destino.slug, dir).foto, `${rel}: la miniatura de ${destino.slug} es su foto de portadilla`);
          assert.match(a.html, /loading="lazy"/, `${rel}: la miniatura de ${destino.slug}, en diferido`);
        }
      }
    }
  };
  test('§3.5 · «Sigue leyendo»: hasta tres de las siguientes de su grupo, dando la vuelta; con una sola página construida no sale', () => {
    comprobarSigue(RAIZ);
    // con una sola construida en «La casa» (copia sin las fuentes de las demás de su grupo)
    const dir = copiaTemporal();
    for (const p of grupos(dir).find((g) => g.id === 'casa').paginas) if (p.slug !== 'tu-habitacion') fs.rmSync(path.join(dir, 'paginas', `${p.slug}.src.html`), { force: true });
    const r = construir(dir);
    assert.ok(r.ok, 'la copia con una sola página en «La casa» debería construirse:\n' + r.salida);
    assert.equal(sigueDe(leer('tu-habitacion/index.html', dir)), null, 'tu-habitacion, sola en su grupo: sin «Sigue leyendo»');
    comprobarSigue(dir);
  });

  // T05 · CA-7 y CA-4 (construcción)
  test('CA-7 · {{enlace:…}}: a una sin construir sale como texto; a un 301, a un slug que no existe o un href a mano en paginas/ rompen la construcción; la portada y los parciales no (con la 003)', () => {
    // la 003 ya construye /condiciones-de-reserva/: en la copia se quita su fuente para tener una sin construir
    const sinCondiciones = (dir) => fs.rmSync(path.join(dir, 'paginas', 'condiciones-de-reserva.src.html'));
    const bien = construirEjemplo(paginaEjemplo('habitaciones', '<p>Lee {{enlace:condiciones-de-reserva|las condiciones}} y mira {{enlace:tu-habitacion|las habitaciones}}.</p>'), sinCondiciones);
    assert.ok(bien.ok, bien.salida);
    const html = leer('prueba/index.html', bien.dir);
    assert.ok(html.includes('las condiciones') && !/<a\b[^>]*>\s*las condiciones/.test(html), 'condiciones-de-reserva (sin construir) sale como texto');
    assert.match(html, /<a href="\.\.\/tu-habitacion\/">las habitaciones<\/a>/, 'tu-habitacion (construida) sale como enlace');
    for (const [que, cuerpo] of [
      ['un 301', '<p>{{enlace:monumentos-naturales-y-leyendas|las leyendas}}</p>'],
      ['un slug que no está en el mapa', '<p>{{enlace:no-existe|algo}}</p>'],
      ['un pendiente', '<p>{{enlace:home|algo}}</p>'],
      ['un href a mano a una de la 002', '<p><a href="{{raiz}}pazo-de-oca-v2/">el Pazo de Oca</a></p>'],
    ]) {
      const r = construirEjemplo(paginaEjemplo('habitaciones', cuerpo));
      assert.equal(r.ok, false, `${que}: debería fallar`);
    }
    // T05: si otra regla rechaza enlazar a una sin construir, usa aquí una de la 002 ya construida
    for (const [rel, cambiar] of [['index.src.html', conEnlace('<a href="{{raiz}}pazo-de-oca-v2/">Pazo de Oca</a>')], ['parciales/pie.html', (h) => h.replace('</footer>', '<a href="{{raiz}}pazo-de-oca-v2/">Pazo de Oca</a></footer>')]]) {
      const r = construirCon(rel, cambiar);
      assert.ok(r.ok, `${rel}: la regla del href a mano no mira la portada ni los parciales:\n${r.salida}`);
    }
  });
  test('CA-4 · (construcción) ningún href interno de los HTML generados lleva a una dirección 301, pendiente o sin construir (con la 004: los enlaces a /en/ y /fr/ valen por las `rutas` de su entrada; con la 005: las letras de fuentes/ no son páginas)', () => {
    const mapa = mapaUrl();
    const malas = [];
    for (const rel of paginasGeneradas().filter((r) => r !== '404.html')) {
      for (const m of leer(rel).matchAll(/\bhref="([^"]*)"/g)) {
        const r = rutaDe(desentidades(m[1]), rel);
        if (!r || /\.(css|js|png|jpe?g|webp|avif|svg|ico|json|webmanifest|pdf|xml|txt|woff2)$/i.test(r)) continue;
        // con la 004 (§3.2): el selector y los hreflang llevan a la ruta traducida de la misma entrada
        const e = mapa.find((x) => x.ruta === r || x.ruta === r + '/' || Object.values(x.rutas || {}).some((t) => t === r || t === r + '/'));
        if (!e) { malas.push(`${rel}: ${m[1]} (${r}) no está en el mapa`); continue; }
        if (e.accion === '301' || e.accion === 'pendiente') malas.push(`${rel}: ${m[1]} lleva a un ${e.accion}`);
        else if (!estaConstruida(e.ruta, RAIZ, mapa)) malas.push(`${rel}: ${m[1]} lleva a una sin construir`);
      }
    }
    assert.deepEqual(malas, []);
  });

  // T06 · sitios: {{sitio.minutos}}, {{sitio.maps}} y <!--sitio:jsonld--> (§3.1, §3.7, PD-4.3)
  const fuenteSitio = (cuerpo) => paginaEjemplo('habitaciones', cuerpo)
    .replace('"descripcion":"Página de prueba"', '"descripcion":"Un sitio de prueba & <cerca> de Casa de Casal"')
    .replace('</head>', '<!--sitio:jsonld-->\n</head>');
  const CUERPO_SITIO = '<p>A {{sitio.minutos}} minutos en coche de Casa de Casal. <a href="{{sitio.maps}}" target="_blank" rel="noopener">Abrir en Google Maps</a></p>';
  test('T06 · los minutos, el enlace a Google Maps y el TouristAttraction de un sitio salen de alrededores.json', () => {
    const dir = copiaTemporal();
    const f = path.join(dir, 'datos', 'alrededores.json');
    const alr = JSON.parse(fs.readFileSync(f, 'utf8'));
    const oca = alr.sitios.find((s) => s.slug === 'pazo-de-oca-v2');
    Object.assign(oca, { minutos: 41, lat: 42.71234, lon: -8.31234 });   // otros que los de hoy: que se vea que salen de aquí
    fs.writeFileSync(f, JSON.stringify(alr, null, 2));
    fs.writeFileSync(path.join(dir, 'paginas', 'pazo-de-oca-v2.src.html'), fuenteSitio(CUERPO_SITIO));
    const r = construir(dir);
    assert.ok(r.ok, r.salida);
    const html = leer('pazo-de-oca-v2/index.html', dir);
    const t = textoVisible(html);
    assert.ok(t.includes('A 41 minutos en coche de Casa de Casal'), 'los minutos de alrededores.json');
    assert.doesNotMatch(t, /42[.,]7123|8[.,]3123/, 'ninguna coordenada en el texto visible');
    const maps = enlacesDe(mainDe(html)).find((a) => a.texto === 'Abrir en Google Maps');
    assert.equal(maps?.href, 'https://www.google.com/maps/search/?api=1&query=42.71234,-8.31234');
    const ta = jsonLDs(html).filter((o) => tiposDe(o).includes('TouristAttraction'));
    assert.equal(ta.length, 1, 'un TouristAttraction');
    assert.deepEqual(ta[0], {
      '@context': 'https://schema.org', '@type': 'TouristAttraction', name: oca.nombre,
      description: 'Un sitio de prueba & <cerca> de Casa de Casal',
      geo: { '@type': 'GeoCoordinates', latitude: 42.71234, longitude: -8.31234 },
    });
    assert.equal(ta[0].description, descripcionDe(html), 'la description de la página');
    assert.ok(html.includes('\\u003ccerca>'), 'el «<» de la description, escapado dentro del <script>');
  });
  test('T06 · una página sin sitio en alrededores.json que usa {{sitio.…}} o <!--sitio:jsonld--> hace fallar la construcción; las de hoy no cambian', () => {
    for (const [que, fuente] of [
      ['{{sitio.minutos}}', paginaEjemplo('habitaciones', '<p>A {{sitio.minutos}} minutos</p>')],
      ['{{sitio.maps}}', paginaEjemplo('habitaciones', '<a href="{{sitio.maps}}">Abrir en Google Maps</a>')],
      ['<!--sitio:jsonld-->', fuenteSitio('')],
    ]) {
      const r = construirEjemplo(fuente);   // paginas/prueba.src.html: «prueba» no está en alrededores.json
      assert.equal(r.ok, false, `${que} sin sitio: debería fallar`);
      assert.match(r.salida, /alrededores\.json/, `${que}: el error cita alrededores.json`);
    }
    // un hueco que no existe, en una página que sí tiene sitio
    const dir = copiaTemporal();
    fs.writeFileSync(path.join(dir, 'paginas', 'pazo-de-oca-v2.src.html'), paginaEjemplo('habitaciones', '<p>{{sitio.horario}}</p>'));
    const r = construir(dir);
    assert.equal(r.ok, false, '{{sitio.horario}} no existe');
    assert.match(r.salida, /sitio\.horario/);
    // solo las páginas con sitio en alrededores.json llevan TouristAttraction (desde T10, el Pico)
    const conSitio = new Set(leerJSON('datos/alrededores.json').sitios.map((s) => s.slug).filter(Boolean).map((s) => `${s}/index.html`));
    for (const rel of paginasGeneradas().filter((r) => !conSitio.has(r))) assert.ok(!jsonLDs(leer(rel)).some((o) => tiposDe(o).includes('TouristAttraction')), `${rel}: sin TouristAttraction`);
  });

  // T07 · CA-17 (construcción) y T14 · CA-17 (las dos páginas)
  /* Con la 005 (§11, delta a la 002 §9; plan PD-13): verificar.mjs --dominio
     ya no mira la construcción normal sino la salida del dominio (dominio/), que
     se hace en el escaparate. Que falla con un data-pendiente o una foto p28 en
     esa salida, y pasa sin ninguno, se prueba en 005 CA-15
     (scripts/pruebas-dominio.mjs). Aquí queda la construcción y --publicar, y
     que --dominio sin la salida falla y dice cómo hacerla. */
  test('CA-17 · (construcción, con la 005) un data-pendiente y una foto p28 salen en la lista de construir.mjs; --publicar pasa con aviso; --dominio sin la salida del dominio falla y dice cómo hacerla (con ellos y sin ninguno, en 005 CA-15)', () => {
    // T07: fotos.json lleva p28 (PD-5) y verificar.mjs --dominio sale antes del navegador (PD-6)
    const conPendiente = construirEjemplo(paginaEjemplo('habitaciones', '<div data-pendiente="P-99"><p>[Pendiente: prueba]</p></div>'));
    assert.ok(conPendiente.ok, conPendiente.salida);
    assert.match(conPendiente.salida, /prueba\/index\.html: P-99/, 'construir.mjs lista el data-pendiente con su página');
    const dom = verificarEn(conPendiente.dir, '--dominio');
    assert.equal(dom.ok, false, '--dominio falla sin la salida del dominio');
    assert.match(dom.salida, /node construir\.mjs --dominio/, '--dominio dice cómo hacerla');
    // --publicar mira commits con git y la copia no tiene .git: un repo con un commit vacío, y base HEAD (0 commits)
    const git = (...a) => execFileSync('git', ['-c', 'user.name=prueba', '-c', 'user.email=prueba@localhost', ...a], { cwd: conPendiente.dir, stdio: 'pipe' });
    git('init', '-q');
    git('commit', '-q', '--allow-empty', '-m', 'base');
    const pub = verificarEn(conPendiente.dir, '--publicar', 'HEAD');
    assert.ok(pub.ok, '--publicar pasa con material pendiente:\n' + pub.salida);
    assert.match(pub.salida, /AVISO\s+prueba\/index\.html: P-99/, '--publicar avisa del data-pendiente');
    const conP28 = construirCon('img/fotos/fotos.json', (t) => JSON.stringify(JSON.parse(t).map((f) => (f.nombre === FOTO_EJEMPLO ? { ...f, p28: true } : f)), null, 1));
    fs.writeFileSync(path.join(conP28.dir, 'paginas', 'prueba.src.html'), paginaEjemplo());
    const r = construir(conP28.dir);
    assert.ok(r.ok, r.salida);
    assert.ok(r.salida.includes(`prueba/index.html: foto p28 «${FOTO_EJEMPLO}»`), 'construir.mjs lista la foto p28 con su página');
  });
  test('§8 · (C-23) verificar.mjs --estaticas mira todas las páginas: un enlace externo sin target en la portada o en un legal falla', () => {
    const dir = copiaTemporal();
    assert.ok(construir(dir).ok);
    const ok = verificarEn(dir, '--estaticas');
    assert.ok(!ok.salida.split('\n').some((l) => /FALLO/.test(l) && l.includes('§8')), '§8 pasa con las páginas como salen de construir.mjs:\n' + ok.salida);
    for (const [rel, href] of [['index.html', 'https://wa.me/'], ['aviso-legal/index.html', 'https://www.openstreetmap.org/']]) {
      const f = path.join(dir, rel);
      const orig = fs.readFileSync(f, 'utf8');
      const i = orig.indexOf(`href="${href}`);
      assert.ok(i >= 0, `${rel}: hay un enlace a ${href}`);
      const fin = orig.indexOf('>', i);
      const sin = orig.slice(0, i) + orig.slice(i, fin).replace(' target="_blank"', '') + orig.slice(fin);
      assert.notEqual(sin, orig, `${rel}: el enlace llevaba target`);
      fs.writeFileSync(f, sin);
      const r = verificarEn(dir, '--estaticas');
      assert.equal(r.ok, false, `${rel}: falla sin target`);
      assert.ok(r.salida.split('\n').some((l) => l.includes('§8') && l.includes(`${rel}: ${href}`)), `${rel}: §8 lo nombra`);
      fs.writeFileSync(f, orig);
    }
  });
  test('T07 · pendientes.mjs ve data-pendiente con cualquier comilla o sin valor y una foto p28 también por su URL; no mira comentarios ni scripts', async () => {
    const { pendientesDe } = await import('./lib/pendientes.mjs');
    const p28 = new Set(['oca-jardin']);
    const html = `<!-- <div data-pendiente="P-01"> --><script>x = ' data-pendiente="P-02" ';</script>
<div data-pendiente="P-04"></div><div data-pendiente='P-05'></div><div data-pendiente=P-06></div><div data-pendiente></div><div data-pendiente="P-04"></div>
<meta property="og:image" content="../img/fotos/oca-jardin-1200.jpg"><picture data-foto="otra"></picture>`;
    assert.deepEqual(pendientesDe(html, p28), [
      { que: 'data-pendiente', id: 'P-04' }, { que: 'data-pendiente', id: 'P-05' }, { que: 'data-pendiente', id: 'P-06' },
      { que: 'data-pendiente', id: '(sin número)' }, { que: 'p28', foto: 'oca-jardin' },
    ]);
  });
  test('CA-17 · ni /experiencias/ ni /tus-rincones-favoritos/ llevan data-pendiente="P-04" (kayak y terrazas resueltos); construir.mjs no lo lista y --publicar pasa', () => {
    assert.doesNotMatch(mainDe(htmlDe('experiencias')), /data-pendiente="P-04"/);
    const terrazas = (/<(section|div|article)\b[^>]*\bid="terrazas"[\s\S]*?<\/\1>/.exec(htmlDe('tus-rincones-favoritos')) || [''])[0];
    assert.ok(terrazas, 'existe #terrazas');
    assert.doesNotMatch(terrazas, /data-pendiente/, '#terrazas ya no lleva pendientes (Patricia, 2026-12-13: quitar el recuadro)');
    const r = construir();
    assert.ok(r.ok, r.salida);
    assert.doesNotMatch(r.salida, /P-04/, 'construir.mjs ya no lista ningún P-04');
    const pub = verificarEn(RAIZ, '--publicar', 'HEAD');
    assert.ok(pub.ok, '--publicar pasa:\n' + pub.salida);
  });

  // T09 · CA-14 y CA-15 (construcción)
  test('CA-14 · (construcción) /contactar/ con tel:, WhatsApp, mailto: y la dirección; ninguna página interior con <form>, <input>, <select> ni <textarea> fuera de las cookies y de #mrplan o #mrplan-cesta; ningún <iframe> (con la 003)', () => {
    const html = htmlDe('contactar');
    const main = mainDe(html);
    assert.match(main, /href="tel:\+34698148323"/, 'teléfono con tel:');
    assert.match(main, /href="https:\/\/wa\.me\/34698148323[^"]*"/, 'WhatsApp');
    assert.match(main, /href="mailto:info@casadecasal\.com"/, 'email con mailto:');
    const t = textoVisible(html);
    for (const x of ['Rúa Pedro Ballesteros, 17', '15881 Lestedo, Boqueixón (A Coruña)', 'Se habla inglés y francés']) assert.ok(t.includes(x), `falta «${x}»`);
    for (const rel of paginasGeneradas()) {
      const h = leer(rel);
      assert.doesNotMatch(h, /<iframe\b/i, `${rel}: un <iframe> en el HTML`);
      if (rel === 'index.html') continue;
      // los contenedores de Mr Plan son suyos (003 §8): en el HTML van vacíos, y lo que meta el widget no cuenta
      const sinCookies = h.replace(/<div class="cookies"[\s\S]*?\n<\/div>/, '')
        .replace(/(<div\b[^>]*\bid="mrplan(?:-cesta)?"[^>]*>)[\s\S]*?(<\/div>)/g, '$1$2');
      assert.doesNotMatch(sinCookies, /<(form|input|select|textarea)\b/i, `${rel}: un campo de formulario`);
    }
  });
  test('CA-15 · (construcción) el HTML de #llegar de la portada es idéntico al de la 001; el mapa está en comun.js y no en main.js; /contactar/ lleva #llegar una vez', () => {
    const ref = (RE_LLEGAR.exec(deGit('index.html')) || [null])[0];
    assert.ok(ref, `sin #llegar en la portada de ${REF_001}`);
    assert.equal((RE_LLEGAR.exec(leer('index.html').replace(/\r\n/g, '\n')) || [null])[0], ref, '#llegar de la portada');
    assert.ok(!leer('js/main.js').includes('mapa-btn'), 'main.js ya no tiene el mapa');
    assert.ok(leer('js/comun.js').includes('mapa-btn'), 'comun.js tiene el mapa');
    assert.equal((htmlDe('contactar').match(/\bid="llegar"/g) || []).length, 1, '/contactar/ lleva #llegar una vez');
  });

  // T10 · CA-27 (construcción)
  // las seis leyendas que hoy escribe js/comun.js (título y el texto sin la capitular)
  const LEYENDAS = [
    ['La Reina Lupa', 'os discípulos del Apóstol pararon en este monte para pedirle a la Reina Lupa unos bueyes'],
    ['El dragón del monte Ilicino', 'ste cuento podría haber acabado mal, pero el dragón cayó con las plegarias de los discípulos'],
    ['El paso de la Reina Lupa', 'a cumbre está partida en dos por un corte vertical'],
    ['Las cuevas', 'adie sabe bien quién las hizo: unos dicen que los romanos, buscando oro'],
    ['Los mouros', ' lo largo de los siglos el Pico ha sido el centro de muchas leyendas'],
    ['Los refranes del tiempo', 'uando el Pico pone toquilla, agua tenemos, mucha o poquilla'],
  ];
  test('CA-27 · (construcción) las seis leyendas están en el HTML de /pico-sacro-v2/, la primera visible y las demás hidden; comun.js ya no tiene sus textos', () => {
    const html = htmlDe(PICO);
    const t = textoVisible(html);
    for (const [tit, txt] of LEYENDAS) {
      assert.ok(t.includes(tit), `falta el título «${tit}»`);
      assert.ok(t.includes(txt), `falta el texto de «${tit}»`);
    }
    // T10: seis paneles role="tabpanel" dentro de #leyendas; ajusta si el marcado es otro
    const paneles = [...(/<section\b[^>]*\bid="leyendas"[\s\S]*?<\/section>/.exec(html) || [''])[0].matchAll(/<[a-z]+\b[^>]*\brole="tabpanel"[^>]*>/g)].map((m) => m[0]);
    assert.equal(paneles.length, 6, 'seis paneles');
    assert.deepEqual(paneles.map((p) => /\bhidden\b/.test(p)), [false, true, true, true, true, true], 'el primero visible y los demás hidden');
    const comun = leer('js/comun.js');
    const excepciones = leer('scripts/t-excepciones.json');
    for (const [tit, txt] of LEYENDAS) {
      assert.ok(!comun.includes(txt.trim().slice(0, 40)), `comun.js todavía tiene el texto de «${tit}»`);
      assert.ok(!excepciones.includes(txt.trim().slice(0, 40)), `t-excepciones.json todavía tiene el texto de «${tit}»`);
    }
  });

  // T11 · /tu-habitacion/ y /entorno/ completas (§3.4)
  test('§3.4 · /tu-habitacion/: la cita y «Tenemos la habitación perfecta para ti» encima de las fichas, las fichas con su texto y sin la casa entera de 2020', () => {
    const html = htmlDe('tu-habitacion');
    const main = mainDe(html);
    const cita = main.indexOf('<blockquote class="cita cita--grande"');
    const tenemos = main.indexOf('Tenemos la habitación <em>perfecta para ti</em>');
    const fichas = main.indexOf('<ul class="tipos" id="tipos">');
    assert.ok(cita > 0 && cita < tenemos && tenemos < fichas, 'la cita, después «Tenemos la habitación…» y debajo las fichas');
    const t = textoVisible(html);
    for (const frase of [
      'Paso a paso ante mí se abre el camino.', 'Nada de esto antes había vivido.',
      'Como extras puedes solicitar gratis mini nevera y pack para infusiones.', 'Tú decides: baño relajante o una reconfortante ducha de lluvia.',
      'gracias al sobrecolchón de 2,10 × 1,90', 'terraza privada de 12 m²', 'Máximo 2 adultos y 2 niños.',
      'el precioso paisaje del Valle del Ulla desde la ventana', 'Aquí se encuentra la habitación con baño adaptado.',
    ]) assert.ok(t.includes(frase), `falta «${frase}»`);
    for (const re of [/alquiler [ií]ntegro/i, /de diciembre a marzo/i, /hasta 23 personas/i, /fin de año 650/i]) assert.doesNotMatch(t, re);
  });

  test('§3.4 · /entorno/: el h2 de su página antes del mapa y, debajo de la lista, siete tarjetas con «Leer más» solo a las construidas', () => {
    const html = htmlDe('entorno');
    const sec = (/<section\b[^>]*\bid="alrededores"[\s\S]*?<\/section>/.exec(html) || [''])[0];
    const h2 = sec.indexOf('<h2 class="tit alrededores__tit" id="alr-tit" data-partir>¿Qué visitar en los alrededores <em>de Santiago de Compostela</em>?</h2>');
    assert.ok(h2 > 0 && h2 < sec.indexOf('<figure class="alr-mapa'), 'el h2, antes del mapa');
    const lista = sec.indexOf('<ul class="alr-lista">'), ul = sec.indexOf('<ul class="tarjetas">');
    assert.ok(lista > 0 && ul > lista, 'las tarjetas, debajo de la lista');
    const tarjetas = [...sec.matchAll(/<li class="tarjeta">([\s\S]*?)<\/li>/g)].map((m) => m[1]);
    const destinos = [['ruta-molinos-vedra-v2', 'Ruta molinos de Vedra'], ['monasterio-de-carboeiro-v2', 'Monasterio de Carboeiro'], ['pazo-de-ortigueira-v2', 'Pazo de Ortigueira'],
      ['pazo-de-oca-v2', 'Pazo de Oca'], ['fervenza-del-rio-toxa-v2', 'Fervenza del río Toxa'], [PICO, 'Pico Sacro'], [VIA, 'Etapas de la Vía de la Plata']];
    assert.equal(tarjetas.length, destinos.length, 'siete tarjetas: cinco sitios, el Pico y la Vía');
    destinos.forEach(([slug, titulo], i) => {
      assert.ok(tarjetas[i].includes(`<h3>${titulo}</h3>`), `${slug}: la tarjeta «${titulo}»`);
      assert.doesNotMatch(tarjetas[i], /<(?:img|picture)\b/, `${slug}: tarjeta sin foto`);
      const mas = (/<p class="tarjeta__mas">([\s\S]*?)<\/p>/.exec(tarjetas[i]) || [])[1];
      assert.ok(mas && (mas.startsWith('Leer más') || mas.startsWith(`<a href="../${slug}/">Leer más`)), `${slug}: «Leer más»`);
      assert.equal(mas.startsWith('<a '), estaConstruida(`/${slug}/`), `${slug}: enlace solo si la página está construida`);
    });
    assert.match(leer('css/estilos.css'), /\.tarjeta__mas:not\(:has\(a\)\) \{ display: none; \}/, 'el «Leer más» sin enlace no se enseña');
    const enTarjetas = desentidades(tarjetas.join(' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ');
    assert.ok(enTarjetas.includes('Una ruta corta de senderismo junto al río, con molinos restaurados.'), 'Vedra, literal');
    for (const re of [/ortigueria/i, /medinacelli/i, /general armada/i, /ruta circular/i]) assert.doesNotMatch(enTarjetas, re);
    for (const re of [/contacta ahora/i, /turismo rural en galicia/i]) assert.doesNotMatch(textoVisible(html), re);
  });

  // T15 · CA-16
  const ETAPAS = [['Ourense a Cea', /\b22 kil[oó]metros\b/], ['Cea a Laxe', /\b32 kil[oó]metros\b/], ['Laxe a Vedra', /\b33 kil[oó]metros\b/], ['Vedra a Santiago', /\b16 km\b/]];
  const FRASE_VIA = 'En la última etapa, Casa de Casal está a 300 metros del Camino y a 13 km de la catedral: el sitio para llegar temprano a Santiago.';
  test('CA-16 · /via-de-la-plata-v2/: cada etapa con sus kilómetros, «300 metros» con la frase nueva, sin alojamientos ajenos ni días de cierre', () => {
    const t = textoVisible(htmlDe(VIA));
    // cada etapa, en su orden, y sus kilómetros antes de la siguiente
    const pos = ETAPAS.map(([e]) => t.search(new RegExp(`etapa de ${e}`, 'i')));
    for (const [k, [e]] of ETAPAS.entries()) assert.ok(pos[k] >= 0, `falta la etapa «${e}»`);
    assert.deepEqual([...pos].sort((a, b) => a - b), pos, 'las etapas en su orden');
    const fin = ((i) => (i > 0 ? i : t.length))(t.search(/sigue leyendo/i));   // la última etapa acaba donde empieza «Sigue leyendo», no en el pie
    for (const [k, [e, km]] of ETAPAS.entries()) assert.match(t.slice(pos[k], pos[k + 1] ?? fin), km, `${e}: sus kilómetros`);
    assert.ok(t.includes(FRASE_VIA), 'la frase nueva de los 300 metros, literal');
    assert.doesNotMatch(t, /200 metros/, 'sin la frase vieja de los 200 metros');
    const ajenos = CA9.slice(CA9.findIndex((re) => re.source.startsWith('v[ií]a stellae')));
    for (const re of [...ajenos, /cierra los/i, /cerrado el/i]) assert.doesNotMatch(t, re);
  });

  // T17 · CA-1, CA-2, CA-18 y lo de CA-12 que vale para todas
  test('CA-1 · construir genera las 16 páginas de §3.1 y las de la 001, con noindex,nofollow, cabecera, pie, cookies, «Sigue leyendo» y «¿Te quedas?»', () => {
    const r = construir();
    assert.ok(r.ok, r.salida);
    const de001 = ['index.html', '404.html', ...ACOGIDA.map((s) => `${s}/index.html`), ...LEGALES_002.map(([s]) => `${s}/index.html`)];
    for (const rel of [...NUEVAS.map((s) => `${s}/index.html`), ...de001]) {
      assert.ok(existe(rel), `falta ${rel}`);
      const html = leer(rel);
      assert.match(html, /<meta name="robots" content="noindex,nofollow">/, `${rel}: noindex,nofollow`);
      if (rel !== '404.html') {
        assert.match(html, RE_CABECERA, `${rel}: cabecera`);
        assert.match(html, /<footer class="pie"/, `${rel}: pie`);
        assert.match(html, /<div class="cookies"/, `${rel}: aviso de cookies`);
      }
    }
    for (const s of PAGINAS) {
      const html = htmlDe(s);
      assert.ok(sigueDe(html), `${s}: «Sigue leyendo»`);
      assert.match(mainDe(html), /class="te-quedas\b/, `${s}: «¿Te quedas?»`);
    }
  });
  test('CA-2 · cada pagina de la 002 o 001+002 tiene su fuente y su salida; ninguna pagina queda sin construir (la 003 construyó las suyas) (con la 003)', () => {
    const paginas = mapaUrl().filter((e) => e.accion === 'pagina');
    for (const e of paginas.filter((x) => x.spec === '002' || x.spec === '001+002')) {
      const s = slugDeRuta(e.ruta);
      assert.ok(existe(`paginas/${s}.src.html`), `${e.ruta}: sin fuente`);
      assert.ok(existe(`${s}/index.html`), `${e.ruta}: sin salida`);
    }
    const sin = paginas.filter((e) => !estaConstruida(e.ruta));
    assert.deepEqual(sin.map((e) => e.ruta), [], 'pagina sin construir');
  });
  test('CA-18 · origen.md tiene las 23 secciones de §3.8 y diff-origen.mjs --todas sale sin error', () => {
    for (const s of SECCIONES_ORIGEN) assert.ok(origenDe(s), `origen.md: falta ## ${s}`);
    // T02: scripts/diff-origen.mjs; lee pages.json de ../casa-de-casal-lestedo-bocetos/ref/
    execFileSync(process.execPath, [path.join(RAIZ, 'scripts', 'diff-origen.mjs'), '--todas'], { cwd: RAIZ, encoding: 'utf8', stdio: 'pipe' });
  });
  test('CA-12 · ninguna página interior lleva LodgingBusiness ni FAQPage (solo la portada lleva LodgingBusiness)', () => {
    for (const rel of paginasGeneradas().filter((r) => r !== 'index.html')) {
      const tipos = jsonLDs(leer(rel)).flatMap(tiposDe);
      assert.ok(!tipos.includes('LodgingBusiness') && !tipos.includes('FAQPage'), `${rel}: ${tipos.join(', ')}`);
    }
  });
}

/* ==================================================================
   spec 003 · Reservas con Mr Plan (§10, plan PD-2 y PD-11)
   ==================================================================
   - Un todo() por criterio «build» de la tabla «Qué tarea activa cada
     prueba» de specs/003-reservas-mr-plan/tasks.md, con el nombre
     «003 CA-n · …» (PD-2). Los criterios que activan dos tareas van en dos
     pruebas, una por tarea, con el mismo «003 CA-n».
   - El código ya está escrito y no se ejecuta: la tarea que lo activa
     cambia `todo(` por `test(` en su grupo (cada grupo va bajo el
     comentario de su tarea). Donde el marcado, el mensaje o la función los
     decide la tarea, lo dice un comentario `// T0N:`; si lo hace de otra
     forma, cambia solo la prueba, no lo que comprueba.
   - Las reglas de fechas de js/fechas.js (la parte de Node de CA-2, CA-3,
     CA-12, CA-33 y CA-38) no van aquí: van en scripts/pruebas-fechas.mjs
     (T04).
   - Lo que necesita navegador está en verificar.mjs como
     pendiente('003 CA-n', …) (T11, T12). CA-26 es a mano (P-32), y el LCP
     de CA-25, de scripts/rendimiento.mjs (T13). */
import { huecos as huecos003 } from './lib/datos-casa.mjs';
import { spawnSync } from 'node:child_process';   // T03 (PD-4.1): el aviso de una fuente de la raíz sale por stderr

{
  /* Un criterio sin activar: test.todo sin función, para que su código no se
     ejecute (algunas construyen copias o leen ficheros que aún no existen). */
  const todo = (nombre, _fn) => test.todo(nombre);

  /* ---------- ayudas ---------- */
  const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', laquo: '«', raquo: '»', euro: '€', ndash: '–', mdash: '—' };
  const desentidades = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => (e[0] === '#'
    ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10))
    : ENT[e.toLowerCase()] ?? m));
  const BLOQUE = /<\/?(?:p|div|li|ul|ol|h[1-6]|br|section|article|nav|header|footer|aside|figure|figcaption|blockquote|dt|dd|dl|table|tr|td|th|picture|img|button|address|noscript|main)\b[^>]*>/gi;
  const espacios = (s) => s.replace(/[\s\u00a0]+/g, ' ').trim();
  /* Texto visible de un trozo de HTML: sin scripts, estilos, comentarios ni
     el texto solo para lectores de pantalla (`.vh`, que se mete en mitad de
     las frases de los enlaces). */
  const plano = (html) => espacios(desentidades(html
    .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<span class="vh">[\s\S]*?<\/span>/g, '')
    .replace(BLOQUE, ' ')
    .replace(/<[^>]+>/g, '')));
  const mainDe = (html) => {
    const m = /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(html);
    assert.ok(m, 'la página no tiene <main>');
    return m[1];
  };
  /* Las frases que faltan en `texto` (las dos, sin espacios de más). */
  const faltan = (texto, frases) => frases.map(espacios).filter((f) => !texto.includes(f));
  const descripcionDe = (html) => desentidades((/<meta name="description" content="([^"]*)"/.exec(html) || [])[1] || '');
  const tituloDe = (html) => desentidades((/<title>([^<]*)<\/title>/.exec(html) || [])[1] || '');
  const sinNoscript = (html) => html.replace(/<noscript\b[\s\S]*?<\/noscript>/gi, ' ');
  const noscriptsDe = (html) => [...html.matchAll(/<noscript\b[^>]*>([\s\S]*?)<\/noscript>/gi)].map((m) => m[1]);
  /* Las páginas generadas y confirmacion.html (fichero de la raíz, T08). */
  const paginas003 = (dir = RAIZ) => [...paginasGeneradas(dir), ...(existe('confirmacion.html', dir) ? ['confirmacion.html'] : [])];
  /* Las fuentes: portada, 404, confirmacion, paginas/ y parciales/. */
  const fuentes003 = (dir = RAIZ) => {
    const lista = ['index.src.html', '404.src.html', 'confirmacion.src.html'].filter((f) => existe(f, dir));
    for (const d of ['paginas', 'parciales']) {
      const ab = path.join(dir, d);
      if (fs.existsSync(ab)) for (const f of fs.readdirSync(ab).filter((x) => x.endsWith('.html')).sort()) lista.push(`${d}/${f}`);
    }
    return lista;
  };
  const escRe = (x) => x.replace(/[.*+?^$()|[\]\\{}]/g, '\\$&');
  /* El JS sin comentarios (de bloque y de línea), para no cazar lo que solo explica. */
  const sinComentariosJS = (s) => s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');
  const jsPropios = (dir = RAIZ) => fs.readdirSync(path.join(dir, 'js')).filter((f) => f.endsWith('.js')).sort().map((f) => `js/${f}`);
  /* El JSON de un <script type="application/json" id="…">, o null. */
  const datosDe = (html, id) => {
    const m = new RegExp(`<script type="application/json" id="${id}">([\\s\\S]*?)</script>`).exec(html);
    return m ? JSON.parse(m[1]) : null;
  };
  /* La raíz relativa («./», «../») como {raiz}, para comparar bloques de páginas a distinta profundidad. */
  const conRaiz = (s) => s.replace(/\r\n/g, '\n').replace(/\b(href|src|srcset)="(?:\.\/|(?:\.\.\/)+)/g, '$1="{raiz}');
  const LISTA_CONDICIONES = /<ul class="condiciones">[\s\S]*?<\/ul>/;
  const TEL = /href="tel:\+34698148323"/;
  const WA = /href="https:\/\/wa\.me\/34698148323[^"]*"/;
  const RE_SIGUE = /class="[^"]*\bsigue-leyendo\b/;
  const RE_TE_QUEDAS = /class="te-quedas\b/;
  // CA-16: lo construido, también con &nbsp; o &euro;
  const RE_EUROS_HTML = /\d(?:\s|&nbsp;|&#160;)?(?:€|&euro;)/;
  /* Copia temporal con casa.json cambiado y una página de ejemplo con `cuerpo`
     en paginas/prueba.src.html. */
  const construirCasaYPagina = (cambiarCasa, cuerpo) => {
    const dir = copiaTemporal();
    const fc = path.join(dir, 'datos', 'casa.json');
    const c = JSON.parse(fs.readFileSync(fc, 'utf8'));
    cambiarCasa(c);
    fs.writeFileSync(fc, JSON.stringify(c, null, 2));
    fs.writeFileSync(path.join(dir, 'paginas', 'prueba.src.html'), paginaEjemplo('habitaciones', cuerpo));
    return { dir, ...construir(dir) };
  };
  const construirConMrplan = (cambiar) => construirCon('datos/mrplan.json', (t) => { const m = JSON.parse(t); cambiar(m); return JSON.stringify(m, null, 2); });
  const RESERVA_AQUI = 'reserva-aqui/index.html';
  const CONDICIONES = 'condiciones-de-reserva/index.html';
  const CONFIRMACION = 'confirmacion.html';

  /* ================= T02 · datos nuevos y su validación ================= */

  // T02 · CA-35
  test('003 CA-35 · la construcción falla con casa.json sin temporadas.entera.plazas, abre_online «2027-02-30», una cerrada «13-01» o noches_max 0; con mrplan.json sin buscador.script o con idiomas.es 1; y con un tipo sin singular', () => {
    const casos = [
      ['casa.json sin temporadas.entera.plazas', () => construirConCasa((c) => { delete c.temporadas.entera.plazas; }), /temporadas\.entera\.plazas/],
      ['casa.json con abre_online «2027-02-30»', () => construirConCasa((c) => { c.reservas.abre_online = '2027-02-30'; }), /abre_online/],
      ['casa.json con una cerrada «13-01»', () => construirConCasa((c) => { c.reservas.cerrada = ['12-24', '13-01']; }), /cerrada/],
      ['casa.json con noches_max 0', () => construirConCasa((c) => { c.reservas.noches_max = 0; }), /noches_max/],
      ['mrplan.json sin buscador.script', () => construirConMrplan((m) => { delete m.buscador.script; }), /buscador\.script/],
      ['mrplan.json con idiomas.es 1', () => construirConMrplan((m) => { m.idiomas.es = 1; }), /idiomas\.es/],
      ['habitaciones.json con un tipo sin singular', () => construirConHabs((h) => { delete h.tipos.torre.singular; }), /singular/],
    ];
    for (const [que, hacer, re] of casos) {
      const r = hacer();
      assert.equal(r.ok, false, `${que}: debería fallar`);
      assert.match(r.salida, re, `${que}: el error nombra la clave`);
    }
  });

  // T02 · CA-27 (build)
  test('003 CA-27 · datos/mrplan.json tiene idiomas con es 0, en 1 y fr 3', () => {
    assert.deepEqual(leerJSON('datos/mrplan.json').idiomas, { es: 0, en: 1, fr: 3 });
  });

  // T02 · CA-30 (huecos)
  test('003 CA-30 · los huecos …larga dicen los meses de temporadas: «de abril a octubre» y «de noviembre a marzo»; con habitaciones.desde 05-01 y entera.hasta 04-30, «de mayo a octubre» y «de noviembre a abril», en la página y en huecos()', () => {
    const h = huecos003(leerJSON('datos/casa.json'), 'es');
    assert.equal(h['temporadas.habitaciones.larga'], 'de abril a octubre');
    assert.equal(h['temporadas.entera.larga'], 'de noviembre a marzo');
    const cambiar = (c) => { c.temporadas.habitaciones.desde = '05-01'; c.temporadas.entera.hasta = '04-30'; };
    const c = leerJSON('datos/casa.json');
    cambiar(c);
    const h2 = huecos003(c, 'es');
    assert.equal(h2['temporadas.habitaciones.larga'], 'de mayo a octubre');
    assert.equal(h2['temporadas.entera.larga'], 'de noviembre a abril');
    const r = construirCasaYPagina(cambiar, '<p id="meses">Habitaciones {{casa.temporadas.habitaciones.larga}} · casa entera {{casa.temporadas.entera.larga}}</p>');
    assert.ok(r.ok, r.salida);
    assert.match(leer('prueba/index.html', r.dir), /<p id="meses">Habitaciones de mayo a octubre · casa entera de noviembre a abril<\/p>/);
  });

  // T02 · §3.3
  test('003 §3.3 · datos/mrplan.json: espera_ms 15 000 y noches_por_defecto 2', () => {
    const m = leerJSON('datos/mrplan.json');
    assert.equal(m.espera_ms, 15000);
    assert.equal(m.noches_por_defecto, 2);
  });

  /* ================= T03 · construcción ================= */

  // T03 · PD-4.3
  test('003 PD-4.3 · una página con "sinLenis": true sale sin Lenis; con sinLenis y lenis.min.js a mano, la construcción falla; las marcas <!--lenis--> no quedan en ninguna página', () => {
    const conSin = (cuerpo = '') => paginaEjemplo('habitaciones', cuerpo).replace('"menu":"habitaciones"}', '"menu":"habitaciones","sinLenis":true}');
    const sin = construirEjemplo(conSin());
    assert.ok(sin.ok, sin.salida);
    assert.deepEqual(scriptsDe(leer('prueba/index.html', sin.dir)), ['js/comun.js'], 'sin Lenis, solo comun.js');
    const { dir } = conEjemplo();
    assert.deepEqual(scriptsDe(leer('prueba/index.html', dir)), JS_INTERIOR, 'sin sinLenis, Lenis y comun.js como siempre');
    const mal = construirEjemplo(conSin(`<script src="${LENIS}" defer></script>`));
    assert.equal(mal.ok, false, 'sinLenis con lenis.min.js a mano: falla');
    assert.match(mal.salida, /lenis/i);
    for (const rel of paginas003()) assert.doesNotMatch(leer(rel), /<!--\/?lenis-->/, `${rel}: sin las marcas de Lenis`);
  });

  // T03 · PD-4.1
  test('003 PD-4.1 · una fuente de la raíz que es una entrada «pagina» de fichero del mapa sale como fichero (confirmacion.src.html → confirmacion.html), con profundidad 0 y sin ser la portada; otra fuente de la raíz no se construye y avisa', () => {
    const dir = copiaTemporal();
    const cuerpo = '<p><a id="ir" href="{{raiz}}#reserva">Reservar</a> {{enlace:privacidad|Privacidad}}</p>';
    fs.writeFileSync(path.join(dir, 'confirmacion.src.html'), paginaEjemplo('', cuerpo).replace('"Prueba · Casa de Casal"', '"Tu reserva · Casa de Casal"'));
    fs.writeFileSync(path.join(dir, 'otra.src.html'), paginaEjemplo('', '<p>Otra</p>'));
    // construir() solo devuelve la salida de error si falla: aquí hace falta el aviso
    const r = spawnSync(process.execPath, [path.join(dir, 'construir.mjs')], { cwd: dir, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.ok(existe(CONFIRMACION, dir), 'sale confirmacion.html en la raíz');
    assert.ok(!existe('confirmacion/index.html', dir), 'no sale como carpeta');
    const html = leer(CONFIRMACION, dir);
    assert.match(html, /<title>Tu reserva · Casa de Casal<\/title>/);
    assert.match(html, /<a id="ir" href="\.\/#reserva">/, 'profundidad 0 sin ser la portada: {{raiz}}#x → ./#x (a la portada)');
    assert.match(html, /<a href="\.\/privacidad\/">Privacidad<\/a>/, '{{enlace:…}} con la raíz ./');
    assert.match(html, /href="\.\/css\/[^"]+\?v=[0-9a-f]+"/, 'la hoja con ./ y su ?v=');
    assert.ok(datosDe(html, 'datos-casa'), 'con datos-casa, como las demás');
    assert.deepEqual(scriptsDe(html), JS_INTERIOR, 'los scripts del parcial, como una interior');
    assert.ok(!existe('otra.html', dir), 'otra fuente de la raíz no se construye');
    assert.match(r.stderr, /aviso: otra\.src\.html no se construye/);
    // un href a mano a una página de la 002 o la 003, también aquí (002 §3.6)
    const mal = construirCon('confirmacion.src.html', () => paginaEjemplo('', '<a href="{{raiz}}condiciones-de-reserva/">Condiciones</a>'));
    assert.equal(mal.ok, false, 'href a mano en confirmacion.src.html: falla');
    assert.match(mal.salida, /confirmacion\.src\.html: l\. \d+: href a mano a \/condiciones-de-reserva\//);
  });

  // T03 · PD-4.2
  test('003 PD-4.2 · <!--datos:mrplan--> y <!--datos:tipos--> ponen datos-mrplan (sin «_nota») y datos-tipos (nombre y singular); sin datos/mrplan.json, con una directiva desconocida o repetida, la construcción falla', () => {
    const r = construirEjemplo(paginaEjemplo('habitaciones', '<!--datos:mrplan--><!--datos:tipos-->'));
    assert.ok(r.ok, r.salida);
    const html = leer('prueba/index.html', r.dir);
    const m = leerJSON('datos/mrplan.json');
    delete m._nota;
    assert.deepEqual(datosDe(html, 'datos-mrplan'), m, 'datos-mrplan: mrplan.json sin sus comentarios');
    const tipos = datosDe(html, 'datos-tipos');
    assert.deepEqual(tipos, leerJSON('datos/habitaciones.json').tipos, 'datos-tipos: los tipos de habitaciones.json');
    for (const [k, x] of Object.entries(tipos)) for (const c of ['nombre', 'singular']) assert.equal(typeof x[c], 'string', `datos-tipos.${k}.${c}`);
    assert.doesNotMatch(html, /<!--datos:/, 'no queda la directiva');
    // sin mrplan.json cargado: falla la carga y la página que lo usa
    const dir = copiaTemporal();
    fs.rmSync(path.join(dir, 'datos', 'mrplan.json'));
    fs.writeFileSync(path.join(dir, 'paginas', 'prueba.src.html'), paginaEjemplo('habitaciones', '<!--datos:mrplan-->'));
    const sin = construir(dir);
    assert.equal(sin.ok, false, 'sin mrplan.json: falla');
    assert.match(sin.salida, /prueba\.src\.html: <!--datos:mrplan--> sin datos\/mrplan\.json válido/);
    for (const [cuerpo, re] of [['<!--datos:otro-->', /<!--datos:otro--> no existe/], ['<!--datos:tipos--><!--datos:tipos-->', /<!--datos:tipos--> va dos veces/]]) {
      const x = construirEjemplo(paginaEjemplo('habitaciones', cuerpo));
      assert.equal(x.ok, false, `${cuerpo}: falla`);
      assert.match(x.salida, re);
    }
  });

  /* ================= T05 · el calendario de la portada ================= */

  // T05 · CA-1
  test('003 CA-1 · la portada sin .demo ni «Demostración»; ninguna página con «no se cobra ni se envía nada», «localizador» ni CDC-; reserva.js sin OCUP, ENTERA, PR, precioEntera ni los pasos «Tus datos» y «Anticipo»', () => {
    const portada = leer('index.html');
    assert.doesNotMatch(portada, /class="[^"]*\bdemo\b/, 'la portada sin .demo');
    assert.doesNotMatch(plano(portada), /demostraci[oó]n/i, 'la portada sin «Demostración»');
    // también en js/: el localizador CDC-… y el «no se cobra» los pintaba el motor de demostración
    for (const rel of [...paginas003(), ...jsPropios()]) {
      const t = rel.endsWith('.js') ? sinComentariosJS(leer(rel)) : leer(rel);
      for (const x of ['no se cobra ni se envía nada', 'localizador', 'CDC-']) assert.ok(!t.includes(x), `${rel}: «${x}»`);
    }
    const js = sinComentariosJS(leer('js/reserva.js'));
    for (const re of [/\bOCUP\b/, /\bENTERA\b/, /\bPR\b/, /\bprecioEntera\b/, /CASA\.precios/, /t\('Tus datos'\)/, /t\('Anticipo'\)/]) assert.doesNotMatch(js, re, `reserva.js: ${re}`);
  });

  // T05 · CA-21 (reserva.js)
  test('003 CA-21 · reserva.js: todo texto visible que pinta pasa por t() (cadenas.mjs, sin errores en reserva.js)', async () => {
    const { comprobar } = await cadenas();
    const r = comprobar(RAIZ);
    assert.deepEqual(r.errores.filter((e) => e.startsWith('js/reserva.js')), []);
    assert.match(leer('js/reserva.js'), /\bt\('/, 'reserva.js usa t()');
  });

  // T05 · CA-24 (build de la portada)
  test('003 CA-24 · sin JavaScript, la portada enseña en #reserva el <noscript> con su frase, el teléfono y el WhatsApp', () => {
    const portada = leer('index.html');
    const desde = portada.indexOf('id="reserva"');
    assert.ok(desde > 0, 'falta #reserva');
    const ns = noscriptsDe(portada.slice(desde)).find((x) => x.includes('Para elegir fechas'));
    assert.ok(ns, '#reserva: falta el <noscript>');
    assert.deepEqual(faltan(plano(ns), ['Para elegir fechas hace falta JavaScript. Reserva por teléfono o WhatsApp al 698 148 323.']), []);
    assert.match(ns, TEL, 'con tel:');
    assert.match(ns, WA, 'con WhatsApp');
  });

  // T05 · CA-30 (entradilla)
  test('003 CA-30 · la entradilla de «Dos casas en una» dice los meses de temporadas y las plazas, sin meses escritos a mano en la fuente; con un casa.json de prueba, cambia', () => {
    const entradilla = (html) => plano((/<section\b[^>]*\bid="reserva"[\s\S]*?<header class="sec-cab">([\s\S]*?)<\/header>/.exec(html) || ['', ''])[1]);
    const FRASE = 'Habitaciones con desayuno, de abril a octubre. Y de noviembre a marzo, la casa entera para grupos de hasta 22 (se pide por teléfono o WhatsApp) o la Casa Pequena. Elige un mes y el calendario te lleva a él.';
    assert.deepEqual(faltan(entradilla(leer('index.html')), [FRASE]), []);
    const src = (/id="reserva"[\s\S]*?<header class="sec-cab">([\s\S]*?)<\/header>/.exec(leer('index.src.html')) || ['', ''])[1];
    for (const h of ['{{casa.temporadas.habitaciones.larga}}', '{{casa.temporadas.entera.larga}}', '{{casa.entera.plazas}}']) assert.ok(src.includes(h), `index.src.html: la entradilla con ${h}`);
    assert.doesNotMatch(src, /\b(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\b/i, 'ningún mes escrito a mano');
    const r = construirConCasa((c) => { c.temporadas.habitaciones.desde = '05-01'; c.temporadas.entera.hasta = '04-30'; });
    assert.ok(r.ok, r.salida);
    const t = entradilla(leer('index.html', r.dir));
    assert.ok(t.includes('de mayo a octubre') && t.includes('de noviembre a abril'), t);
  });

  // T05 · CA-33 (build)
  test('003 CA-33 · ni «Tu estancia cruza el cambio de temporada» ni «Esta habitación solo se reserva de abril a octubre» en ninguna fuente, js ni página; la leyenda es «Tu estancia», «Cerrada» y «Bajo petición»', () => {
    const fuera = ['Tu estancia cruza el cambio de temporada', 'Esta habitación solo se reserva de abril a octubre'];
    for (const rel of [...fuentes003(), ...jsPropios(), ...paginas003()]) {
      const t = leer(rel);
      for (const x of fuera) assert.ok(!t.includes(x), `${rel}: «${x}»`);
    }
    // T05: la leyenda la pinta reserva.js con t()
    const js = leer('js/reserva.js');
    for (const x of ['Tu estancia', 'Cerrada', 'Bajo petición']) assert.ok(js.includes(`t('${x}')`), `la leyenda: «${x}»`);
    for (const x of ['Completo o alquilada', 'Quedan pocas', 'Casa entera']) assert.ok(!js.includes(`t('${x}')`), `la leyenda vieja: «${x}»`);
  });

  /* ================= T06 · sin precios propios ================= */

  // T06 · CA-16
  test('003 CA-16 · sin precios: casa.json sin precios, ningún hueco de precio, un € en una fuente, un parcial o js/*.js hace fallar, /tu-habitacion/ sin .tipo__desde ni «Desde», el panel sin .seccion__precio y ninguna página con \\d €', () => {
    assert.ok(!('precios' in leerJSON('datos/casa.json')), 'casa.json sin precios');
    const RE_HUECO = /\{\{casa\.(?:precio[a-z0-9_.]*|entera\.(?:una|dos|noche_mas))\}\}/;
    for (const rel of fuentes003()) assert.doesNotMatch(leer(rel), RE_HUECO, `${rel}: un hueco de precio`);
    assert.doesNotMatch(leer('scripts/legales.mjs'), RE_HUECO, 'scripts/legales.mjs: un hueco de precio');
    // un hueco de precio da su error con nombre (PD-5)
    for (const h of ['{{casa.precio.torre}}', '{{casa.entera.una}}']) {
      const r = construirEjemplo(paginaEjemplo('habitaciones', `<p>${h}</p>`));
      assert.equal(r.ok, false, `${h}: debería fallar`);
      assert.match(r.salida, /ya no hay precios/, `${h}: «ya no hay precios: spec 003 §3.7»`);
    }
    // un importe en euros (que no es ninguno de los precios de antes) en cada tipo de fuente
    const casos = [
      ['paginas/prueba.src.html', () => paginaEjemplo('habitaciones', '<p>Desde 123 € la noche</p>')],
      ['paginas/prueba.src.html', () => paginaEjemplo('habitaciones', '<p>Unos 123 euros</p>')],
      ['parciales/prueba.html', () => '<p>Desde 123&nbsp;€</p>\n'],
      ['js/prueba.js', () => "const precio = '123 €';\n"],
    ];
    for (const [rel, fuente] of casos) {
      const r = construirCon(rel, fuente);
      assert.equal(r.ok, false, `${rel}: un importe en euros debería fallar`);
      assert.match(r.salida, new RegExp(rel.replace(/[.]/g, '\\.')), `${rel}: el error nombra el fichero`);
    }
    const hab = leer('tu-habitacion/index.html');
    assert.doesNotMatch(hab, /class="tipo__desde"/, '/tu-habitacion/ sin .tipo__desde');
    const tabla = (/<table class="tabla-habs"[^>]*>[\s\S]*?<\/table>/.exec(hab) || [''])[0];
    assert.ok(tabla, '/tu-habitacion/: la tabla sigue');
    assert.doesNotMatch(tabla, /<th\b[^>]*>Desde<\/th>/, 'la tabla sin columna «Desde»');
    assert.doesNotMatch(leer('index.html'), /class="seccion__precio"/, 'el panel sin .seccion__precio');
    assert.doesNotMatch(leer('js/main.js'), /seccion__precio|precioDesde|desdeMin/, 'main.js sin seccion__precio, precioDesde ni desdeMin');
    for (const rel of paginas003()) {
      const html = leer(rel);
      // el texto visible y el HTML tal cual (con &nbsp; o &euro;), también dentro de los <script> de datos
      for (const t of [plano(html), html]) {
        const m = RE_EUROS_HTML.exec(t);
        assert.equal(m, null, `${rel}: «${m && m[0]}»`);
      }
    }
  });

  // T06 · CA-36 (build)
  test('003 CA-36 (cambiada 2026-12-15) · el panel sin JS ya NO enseña «Ver fechas de {nombre}» (Ruralgest no enlaza cada habitación) ni precio; el rótulo «bajo petición» de la casa entera está en el calendario (reserva.js)', () => {
    const [, k, ficha] = fichaDe(leer('index.html'));
    assert.equal(k, 'arriba-camino');
    assert.doesNotMatch(ficha, /seccion__precio|€/, 'el panel sin precio');
    assert.doesNotMatch(ficha, /Ver fechas|data-tipo/, 'sin «Ver fechas» por tipo');
    const r = construirConHabs((h) => { h.zonas['arriba-camino'].habitaciones.push({ numero: 13, nombre: 'Os Mouros', tipo: 'clasica', foto: null, cama: 'Cama de 1,50', frase: '' }); });
    assert.ok(r.ok, r.salida);
    const [, , dos] = fichaDe(leer('index.html', r.dir));
    assert.doesNotMatch(dos, /Ver fechas|data-tipo/, 'ni con tres tipos');
    assert.doesNotMatch(dos, /seccion__precio|€/);
    // T06: el anillo y sus rótulos se quitaron (2026-12-10); la casa entera «bajo petición» la dice el rótulo del calendario, por t()
    const main = leer('js/main.js');
    assert.ok(!/anyo-rueda|anyo-modo/.test(main), 'main.js sin el anillo');
    assert.ok(leer('js/reserva.js').includes("t('Casa entera, bajo petición · {meses}'"), 'reserva.js: «Casa entera, bajo petición · {meses}»');
    assert.ok(!main.includes('CASA.precios'), 'main.js no lee precios');
  });

  // T06 · PD-5
  test('003 PD-5 · un € en un comentario /* … */ de js/ o <!-- … --> de una fuente no hace fallar; uno en el código, sí', () => {
    const comentarioJS = construirCon('js/prueba.js', () => '/* la regla de PD-5 caza importes como 123 € */\nconst x = 1;\n');
    assert.ok(comentarioJS.ok, comentarioJS.salida);
    const comentarioHTML = construirEjemplo(paginaEjemplo('habitaciones', '<!-- antes ponía 123 € -->'));
    assert.ok(comentarioHTML.ok, comentarioHTML.salida);
    const codigo = construirCon('js/prueba.js', () => "/* un comentario */\nconst x = '123 €';\n");
    assert.equal(codigo.ok, false, 'en el código: falla');
    assert.match(codigo.salida, /js\/prueba\.js/);
  });

  /* ================= T07 · js/mrplan.js y /reserva-aqui/ ================= */

  // T07 · CA-18
  test('003 CA-18 · js/mrplan.js no lee campos ni escucha input, change ni submit, y no escribe innerHTML con nada de location', () => {
    const js = leer('js/mrplan.js');
    for (const re of [/\.value\b/, /\bFormData\b/, /(['"`])input\1/, /(['"`])change\1/, /(['"`])submit\1/]) assert.doesNotMatch(js, re, `mrplan.js: ${re}`);
    // ninguna escritura de HTML con la URL
    for (const linea of js.split(/\r?\n/).filter((l) => /innerHTML|outerHTML|insertAdjacentHTML|document\.write/.test(l))) {
      assert.doesNotMatch(linea, /\blocation\b|URLSearchParams|\.search\b/, `mrplan.js: HTML con la URL: ${linea.trim()}`);
    }
    // T07: la consulta de la URL solo entra por CASALfechas.leerParametros (§3.3.1)
    assert.doesNotMatch(js, /URLSearchParams/, 'mrplan.js no lee la consulta por su cuenta');
    for (const m of js.matchAll(/\blocation\.search\b/g)) assert.match(js.slice(Math.max(0, m.index - 40), m.index), /leerParametros\(\s*$/, 'location.search, solo a leerParametros');
  });

  // C-78.2: el arreglo se hizo en el escaparate y no estaba en el taller. Mr Plan va
  // siempre simulado (D-001), así que sin esto nada ve que el atributo se pierda.
  test('C-78.2 · js/mrplan.js dice al widget dónde pintar los resultados: TEwsResultadoCoreSearch con buscador.resultados de datos/mrplan.json, que es también el id del contenedor de resultados; no va repetido en buscador.atributos', () => {
    const js = leer('js/mrplan.js');
    assert.match(js, /\bw\.setAttribute\('TEwsResultadoCoreSearch', B\.resultados\);/, 'el widget lleva TEwsResultadoCoreSearch');
    assert.match(js, /\bres\.setAttribute\('id', B\.resultados\);/, 'y el contenedor de resultados, ese mismo id');
    const B = leerJSON('datos/mrplan.json').buscador;
    assert.match(B.resultados, /^TEwsResultCoreSearch-[\w-]+$/, 'buscador.resultados');
    assert.ok(!Object.keys(B.atributos).some((k) => k.toLowerCase() === 'tewsresultadocoresearch'), 'no va también en buscador.atributos');
  });

  // T07 · CA-19 (/reserva-aqui/)
  test('003 CA-19 · /reserva-aqui/ carga solo comun.js, fechas.js y mrplan.js (sin GSAP, Three.js, Lenis, Google Maps ni Open-Meteo), con datos-casa, datos-mrplan y datos-tipos, y sin «Sigue leyendo» ni «¿Te quedas?»; las demás interiores siguen con Lenis', () => {
    const html = leer(RESERVA_AQUI);
    const js = scriptsDe(html);
    assert.deepEqual(js, ['js/comun.js', 'js/fechas.js', 'js/mrplan.js']);
    for (const f of js) assert.doesNotMatch(leer(f), /open-meteo/i, `${f}: sin Open-Meteo`);
    assert.doesNotMatch(html, /id="llegar"|class="map-consent|<iframe\b/, 'sin el mapa de Google');
    for (const id of ['datos-casa', 'datos-mrplan', 'datos-tipos']) assert.ok(datosDe(html, id), `falta <script id="${id}">`);
    assert.doesNotMatch(html, RE_SIGUE, 'sin «Sigue leyendo»');
    assert.doesNotMatch(html, RE_TE_QUEDAS, 'sin «¿Te quedas?»');
    // C-26 (a), D-022: el resto de páginas interiores, con Lenis antes que comun.js
    const slugs = fs.readdirSync(path.join(RAIZ, 'paginas')).filter((f) => f.endsWith('.src.html')).map((f) => f.slice(0, -'.src.html'.length));
    for (const s of slugs.filter((x) => x !== 'reserva-aqui')) {
      const sc = scriptsDe(leer(`${s}/index.html`));
      assert.ok(sc.includes(LENIS) && sc.indexOf(LENIS) < sc.indexOf('js/comun.js'), `${s}: Lenis antes que comun.js`);
    }
  });

  // T07 · CA-21 (mrplan.js)
  test('003 CA-21 · mrplan.js: cadenas.mjs lo revisa y todo texto visible que pinta pasa por t()', async () => {
    const { comprobar } = await cadenas();
    const r = comprobar(RAIZ);
    assert.deepEqual(r.errores.filter((e) => e.startsWith('js/mrplan.js')), []);
    assert.match(leer('js/mrplan.js'), /\bt\('/, 'mrplan.js usa t()');
    // y de verdad lo mira: un texto suelto en un mrplan.js de prueba sale como error
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'casal-cadenas-'));
    temporales.push(dir);
    fs.mkdirSync(path.join(dir, 'js'));
    fs.mkdirSync(path.join(dir, 'scripts'));
    fs.writeFileSync(path.join(dir, 'scripts', 't-excepciones.json'), JSON.stringify({ exactas: { eventos: ['click'] } }));
    fs.writeFileSync(path.join(dir, 'js', 'mrplan.js'), "b.addEventListener('click', f);\nel.textContent = 'Cargando el buscador…';\n");
    assert.match(comprobar(dir).errores.join('\n'), /js\/mrplan\.js:2:/);
  });

  // T07 · CA-24 (build de /reserva-aqui/)
  test('003 CA-24 · sin JavaScript, /reserva-aqui/ enseña su <noscript> con teléfono y WhatsApp, y las secciones «Cómo se paga» y «La casa entera»', () => {
    const html = leer(RESERVA_AQUI);
    const ns = noscriptsDe(mainDe(html)).find((x) => x.includes('JavaScript'));
    assert.ok(ns, 'falta el <noscript> del buscador');
    assert.deepEqual(faltan(plano(ns), ['El buscador necesita JavaScript. Reserva por teléfono o WhatsApp al 698 148 323.']), []);
    assert.match(ns, TEL, 'con tel:');
    assert.match(ns, WA, 'con WhatsApp');
    // las otras dos secciones, fuera del <noscript> y sin hidden
    const fuera = sinNoscript(mainDe(html));
    const t = plano(fuera);
    assert.ok(t.includes('Cómo se paga'), '«Cómo se paga» se ve');
    assert.match(t, /La casa entera, de noviembre a marzo/, '«La casa entera, de noviembre a marzo» se ve');
    assert.match(fuera, LISTA_CONDICIONES, 'las condiciones se ven');
    assert.deepEqual(faltan(t, ['Para grupos de hasta 22: todas las habitaciones, los salones, el comedor amplio y la finca. Se pide por teléfono o WhatsApp.']), []);
    // T07: las secciones son <section> con su id; ninguna sale con hidden
    assert.doesNotMatch(fuera, /<section\b[^>]*\bhidden\b/, 'ninguna sección oculta sin JS');
  });

  // T07 · CA-25 (build)
  test('003 CA-25 · la portada no carga js/mrplan.js ni datos-mrplan; solo /reserva-aqui/ y confirmacion.html los llevan', () => {
    for (const rel of paginas003()) {
      const html = leer(rel);
      const lleva = scriptsDe(html).includes('js/mrplan.js') || datosDe(html, 'datos-mrplan') !== null;
      // T08: confirmacion.html aún no existe en T07; paginas003() la añade cuando está
      assert.equal(lleva, rel === RESERVA_AQUI || rel === CONFIRMACION, `${rel}: ${lleva ? 'carga' : 'no carga'} Mr Plan`);
    }
    const portada = leer('index.html');
    assert.ok(!scriptsDe(portada).includes('js/mrplan.js'), 'la portada no carga mrplan.js');
    assert.equal(datosDe(portada, 'datos-mrplan'), null, 'la portada sin datos-mrplan');
  });

  // T07 · CA-37
  test('003 CA-37 · .condiciones es el mismo HTML en la portada y en /reserva-aqui/, y sale de parciales/condiciones.html', () => {
    assert.ok(existe('parciales/condiciones.html'), 'falta parciales/condiciones.html');
    for (const src of ['index.src.html', 'paginas/reserva-aqui.src.html']) {
      const f = leer(src);
      assert.match(f, /<!--\s*@incluye condiciones\s*-->/, `${src}: con @incluye condiciones`);
      assert.doesNotMatch(f, LISTA_CONDICIONES, `${src}: sin la lista escrita a mano`);
    }
    const de = (rel) => conRaiz((LISTA_CONDICIONES.exec(leer(rel)) || [null])[0] || '');
    const portada = de('index.html');
    assert.ok(portada, 'la portada: falta .condiciones');
    assert.equal(de(RESERVA_AQUI), portada);
    for (const b of ['Anticipo del 25 %', 'Cancelación gratis', '¿Prefieres hablar?']) assert.ok(plano(portada).includes(b), `sin cambiar su texto: «${b}»`);
  });

  /* ================= T08 · confirmacion.html ================= */

  // T08 · CA-13 (build)
  test('003 CA-13 · confirmacion.html en la raíz (no confirmacion/), con noindex, su description, título, frase con enlace a Privacidad y #mrplan-cesta con su clase; ninguna página la enlaza (con la 004: salvo data-ruta-confirmacion de <html>)', () => {
    assert.ok(existe(CONFIRMACION), 'falta confirmacion.html en la raíz');
    assert.ok(!existe('confirmacion/index.html'), 'es un fichero, no una carpeta');
    const html = leer(CONFIRMACION);
    assert.match(html, /<meta name="robots" content="noindex,nofollow">/);
    assert.equal(tituloDe(html), 'Tu reserva · Casa de Casal');
    assert.equal(descripcionDe(html), 'Revisa tu reserva en Casa de Casal, escribe tus datos y paga el anticipo del 25 % en el buscador de reservas de Mr Plan.');
    assert.match(mainDe(html), /<h1\b[^>]*>Tu <em>reserva<\/em><\/h1>/);
    assert.deepEqual(faltan(plano(mainDe(html)), ['Revisa tu reserva, escribe tus datos y paga el anticipo. Tus datos los trata Casa de Casal para gestionar la reserva y el cobro, con Mr Plan; más en Privacidad. Si algo no va bien, llámanos o escríbenos por WhatsApp al 698 148 323.']), []);
    assert.match(mainDe(html), /<a\b[^>]*href="(?:\.\/)?privacidad\/"[^>]*>Privacidad<\/a>/, 'el enlace a Privacidad');
    assert.match(html, /<div id="mrplan-cesta" class="elp_Contenido TBudgetV2Inc_Confirmacion_evnt">/);
    assert.ok(datosDe(html, 'datos-mrplan'), 'con datos-mrplan');
    assert.doesNotMatch(html, /class="portadilla\b/, 'sin portadilla');
    assert.doesNotMatch(html, RE_SIGUE, 'sin «Sigue leyendo»');
    assert.doesNotMatch(html, RE_TE_QUEDAS, 'sin «¿Te quedas?»');
    // nadie la enlaza: solo la calcula mrplan.js (url_confirmacion), que no está en el HTML
    for (const rel of paginas003()) {
      const h = leer(rel);
      assert.doesNotMatch(h, /href="[^"]*confirmacion/, `${rel}: enlaza a confirmacion.html`);
      // con la 004, salvo el data-ruta-confirmacion de <html>, que es para mrplan.js (004 §3.4)
      const sinHtml = h.replace(/<html\b[^>]*>/i, (m) => m.replace(/\sdata-ruta-confirmacion="confirmacion\.html"/, ''));
      assert.ok(!sinHtml.replace(/<script\b[\s\S]*?<\/script>/gi, '').includes('confirmacion.html'), `${rel}: nombra confirmacion.html`);
    }
  });

  // T08 · CA-19 (confirmacion.html)
  test('003 CA-19 · confirmacion.html carga solo comun.js y mrplan.js (sin GSAP, Three.js, Lenis, Google Maps ni Open-Meteo)', () => {
    const html = leer(CONFIRMACION);
    const js = scriptsDe(html);
    assert.deepEqual(js, ['js/comun.js', 'js/mrplan.js']);
    for (const f of js) assert.doesNotMatch(leer(f), /open-meteo/i, `${f}: sin Open-Meteo`);
    assert.doesNotMatch(html, /id="llegar"|class="map-consent|<iframe\b/, 'sin el mapa de Google');
  });

  /* ================= T09 · condiciones, pie, 301 y la Casa Pequena ================= */

  // T09 · CA-14 (build)
  test('003 CA-14 · ninguna entrada pendiente con spec 003; _redirects y .htaccess con los tres 301 de §3.6; /reserva-aqui/, /condiciones-de-reserva/ y confirmacion.html construidas', () => {
    const mapa = mapaUrl();
    assert.deepEqual(mapa.filter((e) => e.accion === 'pendiente' && e.spec === '003').map((e) => e.ruta), []);
    const redirects = lineasDe('_redirects').map((l) => l.split(/\s+/));
    const htaccess = lineasDe('.htaccess').filter((l) => l.startsWith('RedirectMatch 301 '));
    for (const [ruta, destino] of [['/politica-de-cancelacion-de-reservas/', '/condiciones-de-reserva/'], ['/reservas.html', '/reserva-aqui/'], ['/casapequena/reservas.html', '/reserva-aqui/']]) {
      const e = mapa.find((x) => x.ruta === ruta);
      assert.deepEqual([e.accion, e.destino, e.spec], ['301', destino, '003'], ruta);
      assert.ok(redirects.some(([de, a, c]) => de === ruta && a === destino && c === '301'), `_redirects: ${ruta} → ${destino}`);
      assert.ok(htaccess.some((l) => l.startsWith(`RedirectMatch 301 ^${sinBarraFinal(ruta).replace(/[.]/g, '\\.')}/?$ ${destino}`)), `.htaccess: ${ruta} → ${destino}`);
    }
    for (const ruta of ['/reserva-aqui/', '/condiciones-de-reserva/', '/confirmacion.html']) assert.ok(estaConstruida(ruta), `${ruta}: sin construir`);
    for (const rel of [RESERVA_AQUI, CONDICIONES, CONFIRMACION]) assert.ok(existe(rel), `falta ${rel}`);
  });

  // T09 · CA-15
  test('003 CA-15 · /condiciones-de-reserva/ con las frases de §3.5 y sin «RESERVA AHORA», «A Banca», «plazos» ni «Check-in»; el pie de todas las páginas la enlaza; /contactar/ también', () => {
    const html = leer(CONDICIONES);
    const t = plano(mainDe(html));
    const FRASES = [
      // «El anticipo»
      'En Casa de Casal nos gustan las cosas sencillas, sin complicaciones.',
      'Por eso te pedimos solamente un 25% de total de la reserva como anticipo.',
      'El pago se hace con tarjeta de crédito, siguiendo la normativa europea.',
      'Tras haber completado los datos de la reserva, recibirás en tu móvil un código para certificar la operación con tu banco.',
      'Si lo prefieres puedes solicitar un número de cuenta y realizar una transferencia.',
      'El plazo de pago es de 4 días.',
      'También a través de Bizum.',
      // «Si no puedes venir» (P-07: cuando llegue, su frase sustituye a «te devolvemos el dinero…»)
      'Nunca se sabe, puede surgirte un imprevisto que te impida llegar.',
      'En ese caso, te devolvemos el dinero si cancelas con más de 7 días antes de tu fecha de entrada.',
      '¿Por qué los hoteles suelen dar 48 horas para anular la reserva sin penalización? Ubicación, ubicación, ubicación.',
      'Tener un río de potenciales clientes pasando muy cerca, cada día, les garantiza que no quedarán colgados.',
      'Las casas rurales en Galicia estamos en pueblos pequeños.',
      'Te aseguro que salimos perdiendo con 7 días para cancelar sin recargo.',
      'No podemos evitar ser así. Preferimos que nuestros huéspedes queden contentos.',
      'Por eso, no te preocupes si al final no te da tiempo a recuperar el anticipo.',
      'Te lo guardamos hasta que puedas venir para disfrutar de nuestras instalaciones en otra ocasión.',
    ];
    assert.deepEqual(faltan(t, FRASES), []);
    for (const h of ['El anticipo', 'Si no puedes venir']) assert.match(mainDe(html), new RegExp(`<h2\\b[^>]*>${h}</h2>`), `apartado «${h}»`);
    for (const re of [/reserva ahora/i, /A Banca/, /plazos/i, /check-in/i]) assert.doesNotMatch(t, re);
    assert.match(mainDe(html), /<a\b[^>]*href="\.\.\/#reserva"[^>]*>Reservar<\/a>/, '«Reservar» a {{raiz}}#reserva');
    assert.match(html, RE_TE_QUEDAS, 'con «¿Te quedas?»');
    assert.doesNotMatch(html, RE_SIGUE, 'sin «Sigue leyendo»');
    // el pie de todas las páginas: entre «Accesibilidad» y «Preferencias de cookies»
    for (const rel of paginas003().filter((r) => r !== '404.html')) {
      const legal = (/<div class="pie__legal">([\s\S]*?)<\/div>/.exec(leer(rel)) || [])[1];
      assert.ok(legal, `${rel}: sin .pie__legal`);
      // T09: con {{enlace:condiciones-de-reserva|Condiciones de reserva}} en parciales/pie.html
      assert.match(legal, /Accesibilidad<\/a>\s*<a\b[^>]*\bhref="(?:\.\/|(?:\.\.\/)+)condiciones-de-reserva\/"[^>]*>Condiciones de reserva<\/a>\s*<button type="button" id="abrir-cookies">/, `${rel}: el pie enlaza a Condiciones de reserva`);
    }
    assert.match(mainDe(leer('contactar/index.html')), /<a\b[^>]*href="\.\.\/condiciones-de-reserva\/"/, '/contactar/: {{enlace:condiciones-de-reserva|…}} sale como enlace');
  });

  // T09 · CA-29
  test('003 CA-29 · /casa-pequena-do-casal/ tiene «Ver fechas» a {{raiz}}#reserva, sin tipo, y sigue con su WhatsApp', () => {
    const main = mainDe(leer('casa-pequena-do-casal/index.html'));
    assert.match(main, /<a\b[^>]*href="\.\.\/#reserva"[^>]*>Ver fechas<\/a>/);
    assert.doesNotMatch(main, /href="\.\.\/\?tipo=/, 'sin tipo: la Casa Pequena no es un tipo de habitaciones.json');
    assert.match(main, WA, 'sigue con su WhatsApp');
  });

  // T09 · §3.5
  test('003 §3.5 · /condiciones-de-reserva/: su <title> y su description, de 110 a 155 caracteres', () => {
    const html = leer(CONDICIONES);
    assert.equal(tituloDe(html), 'Condiciones de reserva · Casa de Casal');
    const d = descripcionDe(html);
    assert.equal(d, 'Cómo se paga el anticipo del 25 % al reservar en Casa de Casal, con tarjeta, transferencia o Bizum, y qué pasa si tienes que cancelar.');
    assert.ok(d.length >= 110 && d.length <= 155, `description de ${d.length} caracteres`);
  });

  // T09 · §3.6
  test('003 §3.6 · mapa-url.json: 60 entradas (33 301, 4 nueva, 23 pagina, ninguna pendiente); .htaccess 23 RedirectMatch 301 (desde la 004, 30 con el inglés activo; desde D-028, 25 y 33) (con la 004)', () => {
    const mapa = mapaUrl();
    assert.equal(mapa.length, 60);
    const cuenta = (a) => mapa.filter((e) => e.accion === a).length;
    assert.deepEqual({ '301': cuenta('301'), nueva: cuenta('nueva'), pendiente: cuenta('pendiente'), pagina: cuenta('pagina') }, { '301': 33, nueva: 4, pendiente: 0, pagina: 23 });
    assert.deepEqual(validarMapa(mapa), []);
    assert.equal(lineasDe('.htaccess').filter((l) => l.startsWith('RedirectMatch 301 ')).length, inglesActivo() ? 33 : 25);
    // la nota nueva de /confirmacion.html (delta a la 001 §3.2)
    assert.equal(mapa.find((e) => e.ruta === '/confirmacion.html').nota, 'Vuelta de Mr Plan: cesta, datos y pago');
  });
  // C-33.1 (2026-11-19): 44 líneas 301; las dos rutas de fichero (/reservas.html y
  // /casapequena/reservas.html) no llevan la forma «/x.html/». .htaccess sí lleva las 23.
  // Desde la 004 son 58 con el inglés activo: dos líneas por cada inglesa de 2020, que
  // con él inactivo salen como 302 (44 + 14). Desde D-028, 64 (48 + 16): /manjares-gallegos/ y
  // /fr/produits-galiciens/ con 301, y /en/galician-produce/ con 302 si el inglés está inactivo.
  test('003 §3.6 · _redirects 44 líneas 301 (C-33) (desde la 004, 58 con el inglés activo, y 14 302 con él inactivo; desde D-028, 64, y 48 + 16) (con la 004)', () => {
    const lineas = lineasDe('_redirects').map((l) => l.trim());
    const n = (re) => lineas.filter((l) => re.test(l)).length;
    assert.deepEqual([n(/\s301$/), n(/\s302$/)], inglesActivo() ? [64, 0] : [48, 16]);
  });

  /* ================= T10 · cookies, privacidad, aviso legal y accesibilidad ================= */

  // T10 · CA-17 (si se cumple P-31, la parte de YouTube sale de aquí, de la nota y de la spec)
  test('003 CA-17 · /cookies/, el aviso de cookies, /privacidad/, /aviso-legal/ y /accesibilidad/ con las frases de §3.9', () => {
    const texto = (slug) => plano(mainDe(leer(`${slug}/index.html`)));
    // el aviso de cookies, en todas las páginas que lo llevan
    const AVISO = 'Esta web no usa cookies propias de análisis ni de publicidad. Guarda en tu navegador que has visto este aviso; el mapa de Google, el tiempo del Pico y el buscador de reservas (que carga YouTube y sus cookies) solo se cargan si los pides o al llegar a su sección.';
    for (const rel of paginas003()) {
      const aviso = (/<div class="cookies"[\s\S]*?\n<\/div>/.exec(leer(rel)) || [])[0];
      if (aviso) assert.deepEqual(faltan(plano(aviso), [AVISO]), [], `${rel}: el aviso de cookies`);
    }
    const cookies = texto('cookies');
    assert.deepEqual(faltan(cookies, [
      'cdc-mrplan (almacenamiento de la sesión): recuerda que has pedido abrir el buscador de reservas, para no volver a preguntártelo en la misma visita. Es técnica y se borra sola al cerrar el navegador.',
      'Mr Plan (el buscador de reservas, de RuralGest): solo se carga si pulsas «Ver disponibilidad y precio», «Buscar estas fechas», «Abrir el buscador» o «Ver tu reserva», y en la misma visita ya no vuelve a preguntar. Carga sus programas desde mrplan.es y ruralgest.net, las letras de Google Fonts y la API de YouTube (Google), que instala cookies para medir visitas y personalizar publicidad: VISITOR_INFO1_LIVE, VISITOR_PRIVACY_METADATA, __Secure-YNID y __Secure-ROLLOUT_TOKEN, de seis meses, e YSC, que se borra al cerrar el navegador. Google puede tratar esos datos fuera de la Unión Europea. Mr Plan guarda en tu navegador TBudget_versionMotor, iDB_MrPlan_activo y lsf_HerenciaFechas (las fechas que buscaste y tu cesta). Si no las quieres, reserva por teléfono o WhatsApp. Para retirar tu permiso, pulsa «Preferencias de cookies» en el pie; para borrar las cookies de YouTube que ya estén puestas, bórralas desde la configuración de tu navegador (cookies del sitio youtube.com).',
    ]), []);
    for (const x of ['cdc-mrplan', 'Mr Plan', 'VISITOR_INFO1_LIVE', 'VISITOR_PRIVACY_METADATA', '__Secure-YNID', '__Secure-ROLLOUT_TOKEN', 'YSC', 'TBudget_versionMotor', 'iDB_MrPlan_activo', 'lsf_HerenciaFechas', 'Preferencias de cookies']) assert.ok(cookies.includes(x), `/cookies/: «${x}»`);
    const priv = texto('privacidad');
    assert.deepEqual(faltan(priv, [
      'Si reservas en la web, tus datos (nombre, correo, móvil, fechas y el pago) los escribes en el buscador de Mr Plan, de RuralGest, que los recibe y los guarda por cuenta de Casa de Casal para gestionar la reserva y el cobro. Esta web no los lee ni los guarda. El pago con tarjeta lo confirma tu banco.',
      'Con RuralGest (Mr Plan), que guarda los datos de las reservas por nuestra cuenta, y con tu banco o la entidad que procese el pago. Si abres el buscador de reservas, YouTube (Google) recibe tu dirección IP y pone sus cookies (más en Cookies). Con nadie más, salvo obligación legal. Si nos escribes por WhatsApp, ese servicio trata el mensaje según sus propias políticas.',
      'Tres marcas técnicas, sin ningún dato personal:',
    ]), []);
    assert.ok(priv.includes('cdc-mrplan'), '/privacidad/: la lista nombra cdc-mrplan');
    const legal = texto('aviso-legal');
    assert.deepEqual(faltan(legal, [
      'Las reservas y los pagos se hacen en el buscador de Mr Plan (RuralGest), que se abre dentro de esta web con sus propias condiciones. Las de la estancia (anticipo y cancelación) están en Condiciones de reserva.',
      'Esta web informa sobre Casa de Casal y permite reservar directamente.',
    ]), []);
    assert.match(mainDe(leer('aviso-legal/index.html')), /<a\b[^>]*href="\.\.\/condiciones-de-reserva\/"[^>]*>Condiciones de reserva<\/a>/, '/aviso-legal/: el enlace a Condiciones de reserva');
    for (const [slug, t] of [['privacidad', priv], ['aviso-legal', legal]]) {
      assert.doesNotMatch(t, /demostraci[oó]n/i, `/${slug}/: «demostración»`);
      assert.ok(!t.includes('Con nadie, salvo obligación legal.'), `/${slug}/: «Con nadie, salvo obligación legal.» a secas`);
    }
    assert.ok(!legal.includes('enseña cómo será la reserva directa'), '/aviso-legal/: la frase vieja');
    assert.deepEqual(faltan(texto('accesibilidad'), ['El buscador de reservas es un servicio de Mr Plan y su accesibilidad no depende de esta web. Si te cuesta usarlo, reserva por teléfono o WhatsApp al 698 148 323.']), []);
    // los textos de los legales se cambian en scripts/legales.mjs (regenera las fuentes)
    for (const x of ['cdc-mrplan', 'RuralGest', 'Tres marcas técnicas']) assert.ok(leer('scripts/legales.mjs').includes(x), `scripts/legales.mjs: «${x}»`);
    // «Preferencias de cookies» borra la marca cdc-mrplan (§3.9): sin esto, retirar el permiso no hace nada y /cookies/ lo promete
    const comun = leer('js/comun.js');
    assert.match(comun, /sessionStorage\.removeItem\('cdc-mrplan'\)/, 'comun.js: borra cdc-mrplan');
    assert.match(comun, /abrir\.addEventListener\('click', \(\) => \{ retirarMrplan\(\);/, 'comun.js: «Preferencias de cookies» llama a retirarMrplan');
  });
}

/* P-49 (revisión de accesibilidad antes de publicar). */
{
  // todas las páginas construidas, en los tres idiomas (las .html fuera de las carpetas de fuentes y datos)
  const FUERA = new Set(['.git', 'node_modules', 'pruebas', 'specs', 'scripts', 'parciales', 'paginas', 'img', 'marca', 'js', 'css', 'datos', 'traducciones']);
  const construidas = [];
  const andar = (d) => {
    for (const f of fs.readdirSync(path.join(RAIZ, d), { withFileTypes: true })) {
      if (FUERA.has(f.name)) continue;
      const rel = d ? `${d}/${f.name}` : f.name;
      if (f.isDirectory()) andar(rel);
      else if (f.name.endsWith('.html') && !f.name.endsWith('.src.html')) construidas.push(rel);
    }
  };
  andar('');

  test('P-49 · cada enlace que abre otra pestaña lo dice dentro del propio enlace (lo oye quien recorre los enlaces), en los tres idiomas', () => {
    assert.ok(construidas.length > 80, `solo ${construidas.length} páginas construidas`);
    const malos = [];
    for (const rel of construidas) {
      for (const m of leer(rel).matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)) {
        if (/\btarget="_blank"/.test(m[1]) && !/<span class="vh">[^<]+<\/span>\s*$/.test(m[2])) malos.push(`${rel}: ${m[0].slice(0, 120)}`);
      }
    }
    assert.deepEqual(malos, []);
  });

  test('P-49 · la tabla de /tu-habitacion/ se desplaza con el teclado: región con foco y con nombre (el título, fuera de la zona que se desplaza)', () => {
    const conTabla = construidas.filter((r) => /<div class="tabla-envoltura"/.test(leer(r)));
    assert.ok(conTabla.length >= 3, 'la tabla, en castellano, inglés y francés');
    for (const rel of conTabla) {
      const html = leer(rel);
      const div = /<div class="tabla-envoltura"([^>]*)>/.exec(html)[1];
      assert.match(div, /\btabindex="0"/, `${rel}: tabindex="0"`);
      assert.match(div, /\brole="region"/, `${rel}: role="region"`);
      const id = (/\baria-labelledby="([^"]+)"/.exec(div) || [])[1];
      assert.ok(id && new RegExp(`<h3 class="tabla-habs__tit" id="${id}">[^<]+</h3>\\s*<div class="tabla-envoltura"`).test(html), `${rel}: aria-labelledby a su título, justo antes y fuera de la zona`);
      // las etiquetas de la tabla apilada, traducidas (las mismas que las cabeceras de columna)
      const cab = [...((/<thead\b[^>]*>([\s\S]*?)<\/thead>/.exec(html) || ['', ''])[1]).matchAll(/<th\b[^>]*>([^<]*)<\/th>/g)].map((m) => m[1]).slice(1);
      const etiquetas = new Set([...html.matchAll(/\bdata-label="([^"]+)"/g)].map((m) => m[1]));
      assert.deepEqual([...etiquetas], cab, `${rel}: data-label = cabeceras de columna`);
    }
  });
}
/* ==================================================================
   D-029 · Ninguna foto se repite en la web (Patricia, 10-12-2026)
   ==================================================================
   Ni en una misma página ni entre dos, portada incluida; solo quedan fuera
   las miniaturas de «Sigue leyendo». La regla está en
   scripts/lib/fotos-unicas.mjs y la aplica construir.mjs. */
import { fotosDePagina, fotosRepetidas, EXCEPCIONES, UMBRAL } from './lib/fotos-unicas.mjs';

test('D-029 · ninguna foto sale dos veces en las páginas generadas (el plano incluido, «Sigue leyendo» no)', () => {
  const fotos = new Map(leerJSON('img/fotos/fotos.json').map((f) => [f.nombre, f]));
  const paginas = paginasGeneradas().filter((rel) => existe(rel)).map((rel) => ({ pagina: rel, fotos: fotosDePagina(leer(rel)) }));
  assert.ok(paginas.find((p) => p.pagina === 'index.html').fotos.some((f) => f.donde.startsWith('plano')), 'las fotos del plano cuentan');
  assert.deepEqual(fotosRepetidas(paginas, fotos), []);
});

test('D-029 · las únicas excepciones son las dos fotos de la rejilla de nombres de /tu-habitacion/ y cada foto de fotos.json tiene su vista', () => {
  assert.deepEqual(EXCEPCIONES.map((e) => e.foto).sort(), ['hab-clasica', 'hab-familiar']);
  for (const f of leerJSON('img/fotos/fotos.json')) assert.match(f.vista || '', /^[0-9a-f]{64}$/, `${f.nombre}: «vista» (node scripts/fotos.mjs)`);
});

test('D-029 · fotosDePagina: cuenta <img data-foto> y el plano, no las miniaturas de «Sigue leyendo»', () => {
  const html = '<main><img data-foto="a" alt=""><picture data-foto="b"><img src="x"></picture>'
    + '<nav class="sigue-leyendo"><a><img data-foto="c" alt=""></a></nav>'
    + '<script type="application/json" id="datos-habitaciones">{"zonas":{"z":{"foto":"d","habitaciones":[{"nombre":"H","foto":"e"},{"nombre":"I","foto":null}]}}}</script></main>';
  assert.deepEqual(fotosDePagina(html).map((f) => f.foto), ['a', 'b', 'd', 'e']);
});

test('D-029 · la misma foto con otro nombre cuenta como la misma (vista a UMBRAL bits o menos)', () => {
  const v = (s) => s.padEnd(64, '0');
  const fotos = new Map([['a', { vista: v('ffffffff') }], ['b', { vista: v('fffffffe') }], ['c', { vista: v('00000000') }]]);
  const [error] = fotosRepetidas([{ pagina: 'uno', fotos: [{ foto: 'a', donde: 'html' }] }, { pagina: 'dos', fotos: [{ foto: 'b', donde: 'html' }] }], fotos);
  assert.match(error, /«a» = «b» sale 2 veces/);
  assert.deepEqual(fotosRepetidas([{ pagina: 'uno', fotos: [{ foto: 'a', donde: 'html' }, { foto: 'c', donde: 'html' }] }], fotos), [], '32 bits de diferencia: otra foto');
  assert.ok(UMBRAL < 32 && UMBRAL >= 16, 'el umbral junta recortes y retoques (≤ 14 en las de hoy) y no fotos distintas (≥ 80)');
  // una excepción vale solo para sus páginas
  const exc = [{ foto: 'a', paginas: ['uno', 'dos'], motivo: 'prueba' }];
  const dos = [{ pagina: 'uno', fotos: [{ foto: 'a', donde: 'html' }] }, { pagina: 'dos', fotos: [{ foto: 'a', donde: 'html' }] }];
  assert.deepEqual(fotosRepetidas(dos, fotos, exc), []);
  assert.equal(fotosRepetidas([...dos, { pagina: 'tres', fotos: [{ foto: 'a', donde: 'html' }] }], fotos, exc).length, 1);
});

test('D-029 · una foto que ya sale en otra página, la misma dos veces en una página o la misma foto con otro nombre rompen la construcción', () => {
  const portada = construirEjemplo(paginaEjemplo('habitaciones', '<img data-foto="portada-casa" alt="">'));
  assert.equal(portada.ok, false);
  assert.match(portada.salida, /la foto «portada-casa» sale 2 veces \(portada, prueba\); ninguna foto se repite en la web \(D-029\)/);
  const dosVeces = construirEjemplo(paginaEjemplo('habitaciones', `<img data-foto="${FOTO_EJEMPLO}" alt="">`));
  assert.equal(dosVeces.ok, false);
  assert.match(dosVeces.salida, new RegExp(`la foto «${FOTO_EJEMPLO}» sale 2 veces \\(prueba, prueba\\)`));
  // camino-casa es la foto de portada-casa con otro recorte
  const otroNombre = construirEjemplo(paginaEjemplo('habitaciones').replace(`data-foto="${FOTO_EJEMPLO}"`, 'data-foto="camino-casa"'));
  assert.equal(otroNombre.ok, false);
  assert.match(otroNombre.salida, /la foto «camino-casa» = «portada-casa» sale 2 veces/);
});
