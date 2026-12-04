/* Pruebas de scripts/lib/unidades.mjs (spec 004 §3.3, puntos 4 a 9; §8;
   plan PD-3, PD-6 y PD-7; T02 y T03), CA-33 (sin red) y CA-7 en su parte de Node.
   Se ejecutan desde scripts/pruebas-build.mjs (import './pruebas-unidades.mjs'),
   así que `node --test scripts/pruebas-build.mjs` también las corre.
   Trozos de HTML escritos aquí, sin construir nada. T03 añade abajo las suyas. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { unidades, clave, normalizar, leer, traducir, comprobar, pseudo, soloTraducida } from './lib/unidades.mjs';

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

// lo que importa de cada unidad: tipo y clave
const claves = (html) => unidades(html).map((u) => [u.tipo, u.clave]);
const bloques = (html) => unidades(html).filter((u) => u.tipo === 'bloque').map((u) => u.clave);

/* ---------- T02 · §3.3.4: qué es una unidad ---------- */

test('004 §3.3.4 · una frase con un enlace en medio es una sola unidad, con su marca sin atributos', () => {
  const html = '<p>Más en <a class="enlace" href="{{raiz}}privacidad/">Privacidad</a>.</p>';
  const u = unidades(html);
  assert.equal(u.length, 1);
  assert.equal(u[0].tipo, 'bloque');
  assert.equal(u[0].clave, 'Más en <a1>Privacidad</a1>.');
  // dónde está: el tramo entero, y la marca con su etiqueta cruda (T03 le devuelve los atributos)
  assert.equal(html.slice(u[0].ini, u[0].fin), 'Más en <a class="enlace" href="{{raiz}}privacidad/">Privacidad</a>.');
  assert.deepEqual(u[0].marcas.map((m) => [m.marca, m.apertura]), [['a1', '<a class="enlace" href="{{raiz}}privacidad/">']]);
});

test('004 §3.3.4 · un bloque con otros elementos: el tramo en línea es una unidad y el <p> otra', () => {
  assert.deepEqual(bloques('<div><b>Desde Santiago</b><p>Por la N-525, unos 15 minutos.</p></div>'),
    ['<b1>Desde Santiago</b1>', 'Por la N-525, unos 15 minutos.']);
  // y el texto suelto de un div con bloques dentro, en su tramo
  assert.deepEqual(bloques('<div>\n  Antes\n  <p>Dentro</p>\n  después <em>de todo</em>\n</div>'),
    ['Antes', 'Dentro', 'después <em1>de todo</em1>']);
});

test('004 §3.3.4 · anidados: numerados por orden de apertura', () => {
  assert.deepEqual(bloques('<p><em>uno <em>dos</em></em> y <a href="x">tres</a> o <a href="y"><strong>cuatro</strong></a></p>'),
    ['<em1>uno <em2>dos</em2></em1> y <a1>tres</a1> o <a2><strong1>cuatro</strong1></a2>']);
  assert.equal(clave('<em class="x">uno <em>dos</em></em>'), '<em1>uno <em2>dos</em2></em1>');
});

test('004 §3.3.4 · title, option, aria-label, alt y el text de un SVG con tspan', () => {
  const html = `<html lang="es"><head><title>Casa de Casal · Lestedo</title>
<meta name="description" content="Casa rural al pie del Pico Sacro.">
<meta property="og:title" content="Casa de Casal">
<meta property="og:image" content="./img/og.jpg">
<meta name="viewport" content="width=device-width">
</head><body>
<select aria-label="Noches"><option value="1">Una noche</option><option value="2">2</option></select>
<input placeholder="Tu nombre" value="Valor que no se traduce">
<p><abbr title="kilómetros">km</abbr></p>
<picture><source srcset="a.avif"><img src="a.jpg" alt="La casa desde el prado"></picture>
<svg viewBox="0 0 10 10" role="img" aria-roledescription="mapa"><g aria-hidden="true"><path d="M0 0L1 1"/></g><text x="1" y="2"><tspan>Pico</tspan> <tspan dy="1">Sacro</tspan></text></svg>
</body></html>`;
  assert.deepEqual(claves(html), [
    ['bloque', 'Casa de Casal · Lestedo'],
    ['atributo', 'Casa rural al pie del Pico Sacro.'],
    ['atributo', 'Casa de Casal'],
    ['atributo', 'Noches'],
    ['bloque', 'Una noche'],
    ['atributo', 'Tu nombre'],
    ['bloque', '<abbr1>km</abbr1>'],   // en el orden del documento: el bloque empieza en <abbr
    ['atributo', 'kilómetros'],
    ['atributo', 'La casa desde el prado'],
    ['atributo', 'mapa'],
    ['bloque', '<tspan1>Pico</tspan1> <tspan2>Sacro</tspan2>'],
  ]);
});

test('004 §3.3.4 · los que no tienen texto son marcas vacías: img, br, picture, svg sin texto, un i vacío', () => {
  assert.equal(clave('<img src="x.jpg" alt=""> Hola<br>adiós <i class="flecha"></i>'), '<img1/> Hola<br1/>adiós <i1/>');
  assert.equal(clave('<picture><img src="a.jpg" alt=""></picture> Ver <svg viewBox="0 0 1 1"><path d="M0 0"/></svg> más'), '<picture1/> Ver <svg1/> más');
  // un svg con texto (los mapas) no es una marca: su <text> es un bloque
  assert.deepEqual(bloques('<p>Antes</p><svg viewBox="0 0 1 1"><text>Santiago</text><text>{{v:15}} min</text></svg>'),
    ['Antes', 'Santiago', '{{v}} min']);
});

test('004 §3.3.4 · <noscript> se lee como HTML, con sus unidades', () => {
  assert.deepEqual(claves('<noscript><style>.cortina{display:none!important}</style></noscript>'), []);
  assert.deepEqual(claves('<noscript><p class="suave">Para elegir fechas hace falta JavaScript. Reserva por <a class="enlace" href="tel:+34698148323">teléfono</a>.</p></noscript>'),
    [['bloque', 'Para elegir fechas hace falta JavaScript. Reserva por <a1>teléfono</a1>.']]);
});

test('004 §3.3.4 · «We speak English. On parle français.», con su lang, fuera; translate="no" también', () => {
  assert.deepEqual(claves('<p class="suave"><span lang="en">We speak English.</span> <span lang="fr">On parle français.</span></p>'), []);
  assert.deepEqual(claves('<div lang="gl"><p title="Ola">Bo día</p></div><p lang="es-ES">Buenos días</p>'), [['bloque', 'Buenos días']]);
  assert.deepEqual(claves('<div translate="no"><p>Casa de Casal</p><img alt="Logo de la casa"></div>'), []);
  // en línea con translate="no" o en otro idioma: marca vacía, y su contenido no cuenta (PD-7)
  assert.deepEqual(claves('<p>Si hay dudas, vale la versión en castellano: <a href="x" translate="no" title="Privacidad">Privacidad</a>.</p>'),
    [['bloque', 'Si hay dudas, vale la versión en castellano: <a1/>.']]);
  assert.deepEqual(claves('<p>Hablamos <span lang="en">English</span> y <span lang="fr">français</span>.</p>'),
    [['bloque', 'Hablamos <span1/> y <span2/>.']]);
});

test('004 §3.3.4 · no son unidad: sin dos letras seguidas, script, style y huecos solos', () => {
  assert.deepEqual(claves('<p>698 148 323</p><span>·</span><p>2026</p><p>a 1 b</p><p>{{casa.piscina.corta}}</p><p>{{v:7}}</p>'), []);
  assert.deepEqual(claves('<script>var texto = "Hola mundo";</script><style>.x::after{content:"Texto"}</style><script type="importmap">{"imports":{"three":"https://x"}}</script>'), []);
  // la letra suelta no cuenta, dos sí
  assert.deepEqual(bloques('<p>7 km</p><p>A 3</p>'), ['7 km']);
});

test('004 §3.3.4 · JSON-LD: solo description y amenityFeature[].name', () => {
  const html = `<script type="application/ld+json">{"@context":"https://schema.org","@type":"LodgingBusiness","name":"Casa de Casal",
"description":"Casa rural al pie del Pico Sacro.","address":{"streetAddress":"Rúa Pedro Ballesteros, 17","addressLocality":"Lestedo"},
"amenityFeature":[{"@type":"LocationFeatureSpecification","name":"Desayuno casero","value":true},{"name":"Wifi gratuito"}]}</script>`;
  assert.deepEqual(unidades(html).map((u) => [u.tipo, u.ruta, u.clave]), [
    ['jsonld', 'description', 'Casa rural al pie del Pico Sacro.'],
    ['jsonld', 'amenityFeature[0].name', 'Desayuno casero'],
    ['jsonld', 'amenityFeature[1].name', 'Wifi gratuito'],
  ]);
});

test('004 §3.3.4 · JSON incrustado: la lista cerrada de campos por id', () => {
  const html = `<script type="application/json" id="datos-tipos">{"clasica":{"nombre":"Clásicas","singular":"Clásica"}}</script>
<script type="application/json" id="datos-alrededores">{"sitios":[{"nombre":"Aeropuerto","minutos":25}]}</script>
<script type="application/json" id="datos-casa">{"piscina":{"desde":"06-01"},"temporadas":{"entera":{"desde":"11-01","nota":"La casa grande entera"}}}</script>
<script type="application/json" id="datos-habitaciones">{"zonas":{"casal":{"titulo":"Casa Casal","foto":"casa","boton":{"texto":"Ver sus dos lados","ir":"#fachadas"},
"habitaciones":[{"nombre":"El Encanto","tipo":"confort","foto":"hab-encanto","cama":"Cama de 1,50"}]}},"leyendas":[{"nombre":"La Torre","de":null}]}</script>
<script type="application/json" id="datos-mrplan">{"buscador":{"script":"https://www.mrplan.es/x.php","id":"TEwsBuscadorB-1-1-5678-","atributos":{"TEws_modo":"RES"}},"idiomas":{"es":0}}</script>`;
  assert.deepEqual(unidades(html).map((u) => [u.tipo, u.id, u.ruta, u.clave]), [
    ['json', 'datos-tipos', 'clasica.nombre', 'Clásicas'],
    ['json', 'datos-tipos', 'clasica.singular', 'Clásica'],
    ['json', 'datos-alrededores', 'sitios[0].nombre', 'Aeropuerto'],
    ['json', 'datos-habitaciones', 'zonas.casal.titulo', 'Casa Casal'],
    ['json', 'datos-habitaciones', 'zonas.casal.boton.texto', 'Ver sus dos lados'],
    ['json', 'datos-habitaciones', 'zonas.casal.habitaciones[0].nombre', 'El Encanto'],
    ['json', 'datos-habitaciones', 'zonas.casal.habitaciones[0].cama', 'Cama de 1,50'],
    ['json', 'datos-habitaciones', 'leyendas[0].nombre', 'La Torre'],
  ]);
});

test('004 §3.3.4 · JSON incrustado con un campo de texto nuevo: error, con el id y el campo (todos a la vez)', () => {
  const html = '<p>Hola</p>\n<script type="application/json" id="datos-habitaciones">{"zonas":{"casal":{"titulo":"Casa Casal","aviso":"Cerrado en enero","otra":"Nueva frase"}}}</script>';
  assert.throws(() => unidades(html), (e) => /l\. 2/.test(e.message) && /datos-habitaciones/.test(e.message)
    && /zonas\.casal\.aviso/.test(e.message) && /zonas\.casal\.otra/.test(e.message));
  // en datos-casa y datos-mrplan no se traduce nada: un texto nuevo también falla
  assert.throws(() => unidades('<script type="application/json" id="datos-casa">{"piscina":{"frase":"Abierta en verano"}}</script>'), /piscina\.frase/);
  // un id que no está en la lista, con texto: error
  assert.throws(() => unidades('<script type="application/json" id="datos-nuevos">{"x":"Texto suelto"}</script>'), /datos-nuevos/);
});

test('004 §3.3.6 · entidades descodificadas, espacios normalizados y el no separable conservado', () => {
  assert.deepEqual(bloques('<p>\n  Bed &amp; breakfast,&nbsp;con   espacios\n   y&#160;más &laquo;comillas&raquo; &#x2014; fin\n</p>'),
    ['Bed & breakfast,\u00a0con espacios y\u00a0más «comillas» — fin']);
  assert.deepEqual(claves('<img src="x" alt="Pan &amp; tomate,  con\n aceite">'), [['atributo', 'Pan & tomate, con aceite']]);
  assert.equal(normalizar(' a\u00a0 \n b '), 'a\u00a0 b');
  // en un atributo, «&x» sin «;» es parte de una URL, no una entidad
  const [link] = leer('<link href="https://fonts.googleapis.com/css2?family=Hanken&display=swap">').hijos;
  assert.equal(link.atrs[0].valor, 'https://fonts.googleapis.com/css2?family=Hanken&display=swap');
});

test('004 §3.3.5 · huecos: {{casa.…}} y {{sitio.…}} tal cual, {{v:7}} cuenta como {{v}}', () => {
  assert.deepEqual(bloques('<p>Piscina de agua salada, {{casa.piscina.corta}}</p><p>A {{sitio.minutos}} minutos</p><li><a href="x">Pico Sacro</a> · {{v:7}} min · {{v:5,2}} km</li>'),
    ['Piscina de agua salada, {{casa.piscina.corta}}', 'A {{sitio.minutos}} minutos', '<a1>Pico Sacro</a1> · {{v}} min · {{v}} km']);
  assert.deepEqual(claves('<g aria-label="Santiago, {{v:15}} minutos"></g>'), [['atributo', 'Santiago, {{v}} minutos']]);
});

test('004 §3.3.4 · el text= de wa.me, descodificado', () => {
  const html = '<a href="https://wa.me/34698148323?text=Hola%2C%20quer%C3%ADa%20preguntar%20por%20la%20Casa%20Pequena%20do%20Casal" class="boton">Escríbenos</a>';
  assert.deepEqual(claves(html), [
    ['bloque', '<a1>Escríbenos</a1>'],
    ['whatsapp', 'Hola, quería preguntar por la Casa Pequena do Casal'],
  ]);
  // sin text=, solo el bloque
  assert.deepEqual(claves('<p><a href="https://wa.me/34698148323">WhatsApp</a></p>'), [['bloque', '<a1>WhatsApp</a1>']]);
});

test('004 §3.3.4 · un enlace que lleva bloques dentro no es una marca: sus bloques van sueltos', () => {
  assert.deepEqual(bloques('<a class="tarjeta" href="x"><h3>Pazo de Oca</h3><p>A 12 minutos</p></a>'), ['Pazo de Oca', 'A 12 minutos']);
});

/* ---------- T02 · PD-3: el lector falla con lo que no entiende, y dice la línea ---------- */

const fallaEn = (html, linea, que) => assert.throws(() => unidades(html, 'x.html'),
  (e) => e.name === 'ErrorHtml' && e.linea === linea && e.message.startsWith(`x.html: l. ${linea}:`) && que.test(e.message),
  `debería fallar en l. ${linea} (${que})`);

test('004 PD-3 · etiqueta sin cerrar o mal cerrada: falla con la línea', () => {
  fallaEn('<div>\n<p>Hola\n</div>', 3, /<\/div> no cierra <p> \(abierta en l\. 2/);
  fallaEn('<main>\n  <div>\n    <p>Hola</p>\n', 2, /<div> sin cerrar/);
  fallaEn('<p>Hola</p>\n</p>', 2, /sobra/);
  fallaEn('<ul>\n<li>uno\n<li>dos</li>\n</ul>', 4, /no cierra <li>/);
  fallaEn('<section>\n<div/>\n</section>', 2, /no se cierra así/);
  fallaEn('<script>\nvar x = 1;\n', 1, /<script> sin cerrar/);
  fallaEn('<p>Hola</p>\n<!-- nota sin fin', 2, /comentario sin cerrar/);
  // y el mensaje lleva el trozo de esa línea (en el HTML montado la línea no es la de la fuente)
  assert.throws(() => unidades('<div>\n  <p>Hola\n</div>'), /«<\/div>»/);
});

test('004 PD-3 · lo que el navegador lee distinto de como está escrito: falla con la línea', () => {
  fallaEn('<p>Hola mundo</p>\n<!--><p>Texto perdido</p><!-- x -->', 2, /cierra el comentario/);
  fallaEn('<p>Lee esto\n<div>y aquello</div> ya</p>', 2, /dentro de <p>/);
  fallaEn('<p><span>uno\n<ul><li>dos</li></ul></span></p>', 2, /dentro de <p>/);
  fallaEn('<a href="x">uno\n<a href="y">dos</a></a>', 2, /dentro de otro <a>/);
  fallaEn('<ul>\n  Texto suelto\n<li>uno</li></ul>', 2, /texto suelto dentro de <ul>/);
  fallaEn('<head>\n<title>Casa <b>finca</b></title></head>', 2, /solo lleva texto/);
  fallaEn('<p>\n<span lang="">Hola</span></p>', 2, /lang vacío/);
  fallaEn('<p>uno</p>\n<img alt="Pan &amp tomate" src="x">', 2, /&amp» sin «;»/);
});

test('004 §3.3.4 · el lang de <html> no cuenta: la página que se lee es la castellana', () => {
  assert.deepEqual(bloques('<html lang="en-GB"><body><p>Hola mundo</p><p lang="en">Hello world</p></body></html>'), ['Hola mundo']);
});

test('004 PD-3 · un «<» suelto en el texto: falla con la línea', () => {
  fallaEn('<p>Hola</p>\n<p>3 < 4</p>', 2, /«<» suelto/);
  fallaEn('<p>\n\n<3</p>', 3, /«<» suelto/);
});

test('004 PD-3 · una comilla sin pareja o un valor sin comillas: falla con la línea', () => {
  fallaEn('<p>\n<a href="x>Hola</a>\n</p>', 2, /comilla sin pareja/);
  fallaEn('<p>\n\n<a class="x"" href="y">Hola</a></p>', 3, /comilla sin pareja/);
  fallaEn('<p class="a">uno</p>\n<p class=b>dos</p>', 2, /sin comillas/);
  fallaEn('<img alt="x" src="y\n>', 1, /comilla sin pareja/);
});

test('004 PD-3 · entidades que no entiende y un «&lt;» dentro de un bloque: falla con la línea', () => {
  fallaEn('<p>uno</p>\n<p>Pan &tomate; y más</p>', 2, /entidad desconocida/);
  fallaEn('<p>\nuno&nbsp dos</p>', 2, /sin entidad completa/);
  fallaEn('<p>\nuno &lt; dos</p>', 2, /no se distingue de una marca[\s\S]*«uno &lt; dos<\/p>»/);
});

test('004 PD-3 · lee el HTML de la construcción: doctype, comentarios, vacíos, SVG con />, script y style crudos', () => {
  const html = `<!DOCTYPE html>
<html lang="es" data-raiz="./">
<head><meta charset="utf-8"><!-- un comentario con <etiquetas> dentro -->
<script>if (a < b && c > d) document.write("</p>");</script>
<style>a > b { content: "<"; }</style></head>
<body><svg viewBox="0 0 1 1"><path d="M0 0"/><circle r="1" /></svg><br/><img src="a.jpg" alt="">
<p hidden data-x='{"a":1}'>Hola</p></body></html>`;
  const doc = leer(html);
  assert.equal(doc.hijos.filter((n) => n.tipo === 'elemento').length, 1);
  assert.deepEqual(bloques(html), ['Hola']);
  // las letras con entidad del castellano y del francés
  assert.equal(clave('caf&eacute; &ntilde;and&uacute; &Ccedil;a &oelig;uvre'), 'café ñandú Ça œuvre');
});

/* ---------- T02 · CA-33: sin red ---------- */

test('004 CA-33 · ni construir.mjs, ni scripts/lib/*.mjs, ni scripts/traducir.mjs llaman a la red', () => {
  const dirLib = path.join(RAIZ, 'scripts', 'lib');
  const ficheros = [
    path.join(RAIZ, 'construir.mjs'),
    ...fs.readdirSync(dirLib).filter((f) => f.endsWith('.mjs')).map((f) => path.join(dirLib, f)),
    path.join(RAIZ, 'scripts', 'traducir.mjs'),
  ].filter((f) => fs.existsSync(f));
  assert.ok(ficheros.length > 5, 'no encuentra los ficheros que mirar');
  // también un import() dinámico de esos módulos (lleva el nombre entre comillas), XMLHttpRequest y WebSocket
  const RE_RED = /\bfetch\s*\(|['"](?:node:)?(?:http|https|http2|net|dns|tls|dgram)['"]|\bXMLHttpRequest\b|\bWebSocket\b/;
  const malos = [];
  for (const f of ficheros) {
    fs.readFileSync(f, 'utf8').split('\n').forEach((l, i) => { if (RE_RED.test(l)) malos.push(`${path.relative(RAIZ, f)}:${i + 1}: ${l.trim()}`); });
  }
  assert.deepEqual(malos, [], 'llamadas a la red (CA-33, §8):\n' + malos.join('\n'));
});

/* ---------- T03 · §3.3, puntos 8 y 9; §8: aplicar las traducciones y comprobarlas ---------- */

// los errores de comprobar() dicen el idioma y la clave
const fallaCon = (clave, trad, idioma, que, opciones) => {
  const malos = comprobar(clave, trad, idioma, opciones);
  assert.ok(malos.length > 0, `debería fallar: ${idioma} «${trad}»`);
  assert.ok(malos.every((m) => m.startsWith(`${idioma} · «${clave}»: `)), `cada error con su idioma y su clave:\n${malos.join('\n')}`);
  assert.match(malos.join('\n'), que);
};
const pasa = (clave, trad, idioma, opciones) => assert.deepEqual(comprobar(clave, trad, idioma, opciones), [], `debería pasar: ${idioma} «${trad}»`);

test('004 CA-7 · (Node) comprobar(): cada traducción mala de la lista falla y dice su clave y su idioma; «EXTÉRIEUR» pasa', () => {
  const simple = 'Desayuno casero con productos de la huerta';
  const conA1 = 'Más en <a1>Privacidad</a1>.';
  const piscina = 'Piscina de agua salada, {{casa.piscina.corta}}';
  const conN = 'Quedan {n} habitaciones';
  const conDosV = '<a1>Pico Sacro</a1> · {{v}} min · {{v}} km';
  fallaCon(simple, '', 'en', /vacía/);
  fallaCon(simple, ' \u00a0', 'en', /vacía/);
  fallaCon(simple, simple, 'en', /igual a su clave/);
  fallaCon(conA1, 'More in <a1>Privacy</a1> <a2>here</a2>.', 'en', /<a2>/);
  fallaCon(conA1, 'More in Privacy.', 'en', /le falta «<a1>», «<\/a1>»/);
  fallaCon(conA1, 'More in <a1 href="x">Privacy</a1>.', 'en', /<a1 href="x">/);
  fallaCon(simple, 'Homemade breakfast<script>alert(1)</script>', 'en', /<script>/);
  fallaCon(piscina, 'Saltwater pool', 'en', /le falta el hueco «\{\{casa\.piscina\.corta\}\}»/);
  fallaCon(conN, '{n} rooms left {n}', 'en', /lleva el hueco «\{n\}», que su clave no tiene/, { t: true });
  fallaCon(conDosV, '<a1>Pico Sacro</a1> · {{v:2}} km · {{v:1}} min', 'en', /sin número[\s\S]*no se cambian de orden/);
  fallaCon(simple, 'Homemade breakfast, 25 €', 'en', /importe en euros/);
  fallaCon(simple, 'Bonjour !', 'fr', /espacio normal delante de «!»/);
  // y las demás formas de cada regla
  fallaCon(simple, 'Breakfast for €25', 'en', /euros/);
  fallaCon(simple, 'Petit-déjeuner : 12 EUR', 'fr', /euros/);
  fallaCon(simple, 'Petit-déjeuner\u202f: 12 euros', 'fr', /euros/);
  fallaCon(simple, 'Il dit « bonjour\u202f»', 'fr', /detrás de «/);
  for (const signo of [':', ';', '?', '»']) fallaCon(simple, `Petit-déjeuner ${signo} oui`, 'fr', new RegExp(`delante de «\\${signo}»`));
  fallaCon('Ver <a1>uno</a1> y <a2>dos</a2>', 'See <a1>one</a1> and <a1>two</a1>', 'en', /le falta «<a2>»[\s\S]*lleva «<a1>», «<\/a1>», que su clave no tiene/);
  fallaCon(conA1, 'More in </a1>Privacy<a1>.', 'en', /no se abren y se cierran en orden/);
  fallaCon('Ver <a1>uno</a1> y <a2>dos</a2>', '<a1>One and <a2>two</a2></a1>', 'en', /un <a> dentro de otro <a>/);   // y traducir() no se para: lo lista en errores
  fallaCon('Ver <img1/> aquí', 'See <img1>here</img1>', 'en', /le falta «<img1\/>»/);
  // «EXTÉRIEUR», «INTÉRIEUR», «Europe» y un número sin euros pasan
  pasa(simple, 'EXTÉRIEUR', 'fr');
  pasa(simple, 'INTÉRIEUR, 25 m² et l’Europe en 2026', 'fr');
  pasa(simple, 'Petit-déjeuner\u202f: oui\u00a0! « Bonjour »'.replace('« ', '«\u202f').replace(' »', '\u202f»'), 'fr');
  pasa(conA1, 'More in our <a1>Privacy policy</a1>.', 'en');
  pasa(conDosV, '<a1>Pico Sacro</a1> · {{v}} min · {{v}} km', 'en', { iguales: [conDosV] });   // igual en inglés: va en iguales
  // en inglés, el espacio delante de «!» no es error
  pasa(simple, 'Breakfast !', 'en');
});

test('004 §3.3.9 · igual a su clave: vale si está en iguales (de todos o de ese idioma)', () => {
  const iguales = { todos: ['Casa de Casal'], en: ['Galicia'], fr: ['Confort'] };
  pasa('Casa de Casal', 'Casa de Casal', 'fr', { iguales });
  pasa('Galicia', 'Galicia', 'en', { iguales });
  fallaCon('Galicia', 'Galicia', 'fr', /igual a su clave/, { iguales });
  pasa('Confort', 'Confort', 'fr', { iguales: new Set(['Confort']) });
  fallaCon('<a1>Casa</a1>', '<a1>Casa</a1>', 'en', /igual a su clave/, { iguales });
});

test('004 §3.3.6 · una traducción que cambia el orden de las marcas vale, y cada una vuelve a su sitio con sus atributos', () => {
  const html = '<p>Ver <a href="{{raiz}}entorno/">el entorno</a> y <a class="enlace" href="{{raiz}}pico-sacro-v2/">el Pico</a> desde casa.</p>';
  const [u] = unidades(html);
  assert.equal(u.clave, 'Ver <a1>el entorno</a1> y <a2>el Pico</a2> desde casa.');
  pasa(u.clave, 'From the house, see <a2>the Pico</a2> and <a1>the surroundings</a1>', 'en');
  pasa('Más en <a1>Privacidad</a1>.', 'For more, read this: <a1>Privacy</a1>', 'en');   // <a1> al final
  const r = traducir(html, { [u.clave]: 'From the house, see <a2>the Pico</a2> and <a1>the surroundings</a1>.' }, null, 'en');
  assert.deepEqual([r.faltan, r.errores], [[], []]);
  assert.equal(r.html, '<p>From the house, see <a class="enlace" href="{{raiz}}pico-sacro-v2/">the Pico</a> and <a href="{{raiz}}entorno/">the surroundings</a>.</p>');
});

test('004 §3.3.6 · traducir(): la marca vuelve con su href (tal cual) y su class; los atributos que son unidad, traducidos dentro de su marca', () => {
  const html = `<html lang="es"><head><title>Contactar · Casa de Casal</title>
<meta name="description" content="Cómo llegar a Casa de Casal."></head>
<body><p>Más en <a class="enlace" href="{{raiz}}privacidad/" title="Ir a la privacidad">Privacidad</a>, a <abbr title="kilómetros">km</abbr> de aquí <img src="{{raiz}}img/x.jpg" alt="Una flecha">.</p>
<figure><img src="a.jpg" alt='La casa "grande" desde el prado'></figure></body></html>`;
  const dic = {
    'Contactar · Casa de Casal': 'Contact · Casa de Casal',
    'Cómo llegar a Casa de Casal.': 'How to get to Casa de Casal.',
    'Más en <a1>Privacidad</a1>, a <abbr1>km</abbr1> de aquí <img1/>.': 'More in <a1>Privacy</a1>, <abbr1>km</abbr1> away <img1/>.',
    'Ir a la privacidad': 'Go to privacy',
    'kilómetros': 'kilometres',
    'Una flecha': 'An arrow',
    'La casa "grande" desde el prado': 'The "big" house from the meadow & O\'Neill',
  };
  const r = traducir(html, dic, null, 'en', 'contactar/index.html');
  assert.deepEqual([r.faltan, r.errores], [[], []]);
  assert.equal(r.html, `<html lang="es"><head><title>Contact · Casa de Casal</title>
<meta name="description" content="How to get to Casa de Casal."></head>
<body><p>More in <a class="enlace" href="{{raiz}}privacidad/" title="Go to privacy">Privacy</a>, <abbr title="kilometres">km</abbr> away <img src="{{raiz}}img/x.jpg" alt="An arrow">.</p>
<figure><img src="a.jpg" alt='The "big" house from the meadow &amp; O&#39;Neill'></figure></body></html>`);
  // y lo que sale se vuelve a leer con las claves traducidas
  assert.ok(unidades(r.html).some((u) => u.clave === 'The "big" house from the meadow & O\'Neill'));
});

test('004 §8 · <script>, onclick= y <a1 href="x"> en una traducción: error, y nada de eso llega a la página', () => {
  const html = '<p>Más en <a class="enlace" href="{{raiz}}privacidad/">Privacidad</a>.</p>';
  const k = 'Más en <a1>Privacidad</a1>.';
  const malas = [
    ['More in <a1>Privacy</a1>.<script>alert(1)</script>', /<script>/],
    ['More in <a1 onclick="alert(1)">Privacy</a1>.', /<a1 onclick="alert\(1\)">/],
    ['More in <a1>Privacy</a1>. onclick=alert(1)', /onclick=/],
    ['More in <a1 href="x">Privacy</a1>.', /<a1 href="x">/],
    ['More in <a1>Privacy</a1> <a href="https://otro.example">here</a>.', /<a href="https:\/\/otro\.example">/],
    ['More in <a1>Privacy</a1> <b>bold</b>.', /<b>/],
    ['More in <a1>Privacy</a1>, style="color:red"', /style=/],
    ['More in <a1>Privacy</a1> &lt;script&gt;', /entidad «&lt;»/],
    ['More in <a1>Privacy</a1> 3 < 4', /«< 4»/],
  ];
  for (const [trad, que] of malas) {
    fallaCon(k, trad, 'en', que);
    const r = traducir(html, { [k]: trad }, null, 'en', 'x.html');
    assert.equal(r.html, html, `«${trad}»: la unidad se queda en castellano`);
    assert.equal(r.errores.length > 0 && r.errores.every((e) => e.tipo === 'bloque' && e.clave === k && e.pagina === 'x.html' && e.linea === 1), true);
  }
  // en un atributo, ninguna marca
  fallaCon('Una flecha', 'An <b1>arrow</b1>', 'en', /<b1>/);
  fallaCon('Una flecha', 'An arrow" onmouseover="alert(1)', 'en', /onmouseover=/);
});

test('004 §3.3.6 · t(): la clave con <a class="enlace" href="{cookies}">, las mismas etiquetas con los mismos atributos', () => {
  const k = 'Al pulsar, se abre el buscador de reservas de Mr Plan. <a class="enlace" href="{cookies}">Más información</a>';
  const opciones = { t: true };
  pasa(k, 'When you press it, Mr Plan’s booking search opens. <a class="enlace" href="{cookies}">More information</a>', 'en', opciones);
  pasa(k, '<a class="enlace" href="{cookies}">Plus d’informations</a>. En cliquant, le moteur de réservation de Mr Plan s’ouvre.', 'fr', opciones);
  fallaCon(k, 'When you press it, Mr Plan opens. <a class="enlace" href="https://otro.example">More</a>', 'en', /lleva «<a class="enlace" href="https:\/\/otro\.example">»[\s\S]*le falta «<a class="enlace" href="\{cookies\}">»/, opciones);
  fallaCon(k, 'When you press it, Mr Plan opens. <a href="{cookies}" class="enlace">More</a>', 'en', /lleva «<a href="\{cookies\}" class="enlace">»/, opciones);
  fallaCon(k, 'When you press it, Mr Plan opens. <a class="enlace" href="{cookies}" onclick="x()">More</a>', 'en', /onclick/, opciones);
  fallaCon(k, 'When you press it, Mr Plan opens. More information', 'en', /le falta «<a class="enlace" href="\{cookies\}">», «<\/a>»/, opciones);
  fallaCon(k, 'Mr Plan opens. <a class="enlace" href="{cookies}">More</a> <img src=x onerror=alert(1)>', 'en', /<img src=x onerror=alert\(1\)>/, opciones);
  fallaCon('Quedan {n} habitaciones', 'Rooms left', 'en', /le falta el hueco «\{n\}»/, opciones);
  fallaCon('Quedan {n} habitaciones', '{n} <b>rooms</b> left', 'en', /lleva «<b>», «<\/b>»/, opciones);
});

test('004 PD-6 · pseudo() pone «[en] » delante, con las mismas marcas y huecos, y pasa comprobar()', () => {
  assert.equal(pseudo('Más en <a1>Privacidad</a1>.', 'en'), '[en] Más en <a1>Privacidad</a1>.');
  assert.equal(pseudo('de {desde} a {hasta}', 'fr'), '[fr] de {desde} a {hasta}');
  // en francés, el espacio fino no separable donde lo pide §3.9 (fuera de las etiquetas)
  assert.equal(pseudo('Dijo « hola » : ¿vale ?', 'fr'), '[fr] Dijo «\u202fhola\u202f»\u202f: ¿vale\u202f?');
  const claves = [
    'Desayuno casero', 'Más en <a1>Privacidad</a1>.', '<em1>uno <em2>dos</em2></em1> y <img1/>',
    'Piscina de agua salada, {{casa.piscina.corta}}', '<a1>Pico Sacro</a1> · {{v}} min · {{v}} km',
    'Dijo « hola » : ¿vale ?', 'Si hay dudas, vale la versión en castellano: <a1/>.',
  ];
  for (const i of ['en', 'fr']) {
    for (const k of claves) pasa(k, pseudo(k, i), i);
    for (const k of ['Quedan {n} habitaciones', 'Guarda datos. <a class="enlace" href="{cookies}">Más información</a>', 'Nubes bajas en la cumbre: {n} %.']) pasa(k, pseudo(k, i), i, { t: true });
  }
});

test('004 §3.3.8 · traducir() lista todas las que faltan, con su tipo y dónde, sin parar en la primera; las de iguales se quedan como están', () => {
  const html = '<head><title>Casa de Casal</title></head>\n<body><p>Hola</p>\n<img src="a.jpg" alt="Una foto">\n<p>Adiós</p>\n<p lang="gl">Bo día</p>\n<p>Galicia</p></body>';
  const r = traducir(html, { Hola: 'Hello' }, { todos: ['Casa de Casal'], en: ['Galicia'] }, 'en', 'index.html');
  assert.deepEqual(r.faltan, [
    { tipo: 'atributo', clave: 'Una foto', linea: 3, pagina: 'index.html', atributo: 'alt' },
    { tipo: 'bloque', clave: 'Adiós', linea: 4, pagina: 'index.html' },
  ]);
  assert.deepEqual(r.errores, []);
  assert.equal(r.html, html.replace('<p>Hola</p>', '<p>Hello</p>'));
  // en francés, «Galicia» no está en iguales: falta también
  assert.deepEqual(traducir(html, { Hola: 'Bonjour' }, { todos: ['Casa de Casal'], en: ['Galicia'] }, 'fr').faltan.map((f) => f.clave), ['Una foto', 'Adiós', 'Galicia']);
  // las que fallan y las que faltan, a la vez y todas
  const r2 = traducir(html, { Hola: '', Adiós: 'Adiós' }, null, 'en');
  assert.deepEqual(r2.faltan.map((f) => f.clave), ['Casa de Casal', 'Una foto', 'Galicia']);
  assert.deepEqual(r2.errores.map((e) => [e.clave, /vacía|igual a su clave/.test(e.mensaje)]), [['Hola', true], ['Adiós', true]]);
  // en castellano no traduce nada
  assert.deepEqual(traducir(html, {}, null, 'es'), { html, faltan: [], errores: [] });
});

test('004 §3.3.5 · los {{v}} vuelven con los valores de la página, en su orden, también si su marca cambia de sitio', () => {
  const html = '<li><a href="x">Pico Sacro</a> · {{v:7}} min · {{v:5,2}} km</li><p><b>{{v:3}}</b> min o <b>{{v:9}}</b> km</p><g aria-label="Santiago, {{v:15}} minutos"></g>';
  const dic = {
    '<a1>Pico Sacro</a1> · {{v}} min · {{v}} km': '<a1>Pico Sacro</a1> · {{v}} min · {{v}} km',
    '<b1>{{v}}</b1> min o <b2>{{v}}</b2> km': '<b2>{{v}}</b2> km or <b1>{{v}}</b1> min',
    'Santiago, {{v}} minutos': 'Santiago, {{v}} minutes',
  };
  const r = traducir(html, dic, { todos: ['<a1>Pico Sacro</a1> · {{v}} min · {{v}} km'] }, 'en');
  assert.deepEqual(r.errores, []);
  assert.equal(r.html, '<li><a href="x">Pico Sacro</a> · {{v:7}} min · {{v:5,2}} km</li><p><b>{{v:9}}</b> km or <b>{{v:3}}</b> min</p><g aria-label="Santiago, {{v:15}} minutes"></g>');
  // sacar un {{v}} de su marca no vale: cambiaría de número
  fallaCon('<b1>{{v}}</b1> min o <b2>{{v}}</b2> km', '{{v}} <b2>km</b2> or <b1>{{v}}</b1> min', 'en', /saca un \{\{v\}\} de su marca/);
});

test('004 §8 · el texto de la traducción va escapado: «&», «<» y «>» no son HTML; un bloque con entidades en la página se traduce igual', () => {
  const html = '<p>Bed &amp; breakfast,&nbsp;con <em>pan</em></p>';
  const [u] = unidades(html);
  assert.equal(u.clave, 'Bed & breakfast,\u00a0con <em1>pan</em1>');
  const r = traducir(html, { [u.clave]: 'Bed & breakfast,\u00a0with <em1>bread</em1> -> 2 > 1' }, null, 'en');
  assert.equal(r.html, '<p>Bed &amp; breakfast,\u00a0with <em>bread</em> -&gt; 2 &gt; 1</p>');
  assert.deepEqual(r.errores, []);
});

test('004 PD-7 · data-solo-traducida: en castellano se quita el elemento (y su línea); traducido, el atributo', () => {
  const html = '<section>\n  <p>Opinión de verdad.</p>\n  <p class="suave" data-solo-traducida>Traducidas del castellano.</p>\n</section>\n<p>Otra <small data-solo-traducida="">nota</small> aquí.</p>';
  assert.equal(soloTraducida(html, 'es'), '<section>\n  <p>Opinión de verdad.</p>\n</section>\n<p>Otra  aquí.</p>');
  // las claves salen de la página castellana, con la línea dentro
  assert.ok(unidades(html).some((u) => u.clave === 'Traducidas del castellano.'));
  const dic = { 'Opinión de verdad.': 'A real review.', 'Traducidas del castellano.': 'Translated from Spanish.', 'Otra <small1>nota</small1> aquí.': 'Another <small1>note</small1> here.' };
  const r = traducir(html, dic, null, 'en');
  assert.deepEqual([r.faltan, r.errores], [[], []]);
  assert.equal(r.html, '<section>\n  <p>A real review.</p>\n  <p class="suave">Translated from Spanish.</p>\n</section>\n<p>Another <small>note</small> here.</p>');
  // traducir() en castellano hace lo mismo que soloTraducida()
  assert.equal(traducir(html, dic, null, 'es').html, soloTraducida(html, 'es'));
});

test('004 PD-7 · la nota de los legales: el enlace con translate="no" y data-idioma-fijo vuelve tal cual, con su título castellano (T06 le pone lang y hreflang)', () => {
  const enlace = '<a class="enlace" href="{{raiz}}privacidad/" translate="no" data-idioma-fijo="es">Privacidad</a>';
  const html = `<p data-solo-traducida>Si hay dudas, vale la versión en castellano: ${enlace}.</p>`;
  const [u] = unidades(html);
  assert.equal(u.clave, 'Si hay dudas, vale la versión en castellano: <a1/>.');
  const r = traducir(html, { [u.clave]: 'If in doubt, the Spanish version applies: <a1/>.' }, null, 'en');
  assert.equal(r.html, `<p>If in doubt, the Spanish version applies: ${enlace}.</p>`);
  const f = traducir(html, { [u.clave]: 'En cas de doute, la version espagnole fait foi\u202f: <a1/>.' }, null, 'fr');
  assert.deepEqual(f.errores, []);
  assert.equal(f.html, `<p>En cas de doute, la version espagnole fait foi\u202f: ${enlace}.</p>`);
  assert.equal(soloTraducida(html, 'es'), '');
});

test('004 T03 · las páginas construidas, traducidas con pseudo(): no falta nada, nada falla y el HTML sale bien formado y traducido', () => {
  const paginas = [];
  const ir = (dir) => {
    for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
      if (f.name.startsWith('.') || ['en', 'fr', 'specs', 'parciales', 'paginas', 'scripts', 'img', 'css', 'js', 'datos', 'marca', 'node_modules'].includes(f.name)) continue;
      const p = path.join(dir, f.name);
      if (f.isDirectory()) ir(p);
      else if (f.name.endsWith('.html') && !f.name.endsWith('.src.html')) paginas.push(p);
    }
  };
  ir(RAIZ);
  assert.ok(paginas.length >= 28, `solo ${paginas.length} páginas`);
  for (const p of paginas) {
    const html = fs.readFileSync(p, 'utf8');
    const rel = path.relative(RAIZ, p);
    for (const i of ['en', 'fr']) {
      const dic = Object.fromEntries(unidades(html).map((u) => [u.clave, pseudo(u.clave, i)]));
      const r = traducir(html, dic, null, i, rel);
      assert.deepEqual([r.faltan, r.errores], [[], []], `${rel} (${i})`);
      const sinTraducir = unidades(r.html).filter((u) => (u.tipo === 'bloque' || u.tipo === 'atributo') && !u.clave.startsWith(`[${i}] `));
      assert.deepEqual(sinTraducir.map((u) => u.clave), [], `${rel} (${i}): unidades sin traducir`);
    }
  }
});
