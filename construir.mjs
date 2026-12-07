/* Genera las páginas a partir de sus fuentes (spec 001 §3.1, plan PD-5).
   Fuentes: index.src.html (portada), paginas/<slug>.src.html (→ <slug>/index.html),
   404.src.html (→ 404.html, en la raíz) y los <nombre>.src.html de la raíz que
   son una entrada «pagina» de fichero en datos/mapa-url.json (→ <nombre>.html,
   hoy solo confirmacion.html; spec 003 §3.4, plan PD-4.1).
   Con un idioma activo distinto del castellano (datos/idiomas.json, spec 004
   §3.1), cada fuente salvo la 404 sale también a su ruta de ese idioma
   (`rutas` de datos/mapa-url.json: en/index.html, en/rooms/index.html,
   en/confirmacion.html…; spec 004 §3.3, punto 1). Los pasos 1 a 3 son los
   mismos para todos los idiomas; del 4 al 7 se hacen en cada uno.
   Uso: node construir.mjs [--pseudo | --claves | --dominio [--ensayo] [--prueba <carpeta>] [--cambios <subida.json>]]. Con --pseudo (spec 004 PD-6), lo que falte
   en el diccionario se rellena con una pseudotraducción («[en] …»): solo en
   una copia, y falla si en la carpeta hay .git (el repo o un worktree).
   Con --claves (T07), hace los pasos 1 a 3, saca las unidades de cada fuente y
   escribe por la salida un JSON { unidades, t } con todas las claves de la web y
   dónde sale cada una; no escribe ningún fichero (scripts/lib/claves.mjs).
   datos/dominio.json (spec 005 §4, scripts/lib/dominio.mjs) se valida también
   en la construcción normal: uno malo la hace fallar (CA-1).
   Con --dominio (spec 005 §3.2), después de la construcción normal hace la
   salida de casadecasal.com en dominio/ (con --ensayo, la de
   ensayo.casadecasal.com en ensayo/): scripts/lib/salida-dominio.mjs. Se hace
   en el escaparate, en master y al día con origin/master; en el taller falla
   a propósito. Con --prueba <carpeta> se salta esas comprobaciones y la
   escribe en esa carpeta (las pruebas; nunca se sube).
   Con --dominio --cambios <subida.json> (spec 005 §3.14, PD-10) no construye:
   compara el dominio-ficheros.json de la última salida (o ensayo-…, con
   --ensayo) con el de esa subida y lista qué subir, en orden, y qué borrar.
   Pasos, en este orden (el de la spec 004 §3.3, punto 2: las directivas antes
   que {{casa.…}}, y entre las dos, la traducción):
     1. leer las fuentes y su comentario de datos <!--pagina {...}-->;
     2. <!-- @incluye nombre --> → parciales/nombre.html; {{pagina.…}} y {{actual:…}};
        <!--lenis-->…<!--/lenis--> (parciales/scripts.html): fuera el bloque si
        la página lleva "sinLenis": true, y si no, solo las marcas (003 PD-4.3);
        y el <script id="datos-casa"> en el <head> (scripts/lib/datos-casa.mjs);
     3. directivas, que sacan HTML de los datos: <!--grupos:pie-->,
        <!--grupos:menu--> y <!--sigue-leyendo--> con datos/paginas.json
        (spec 002 §3.5, scripts/lib/paginas.mjs);
        {{enlace:slug|texto}} → <a href="{{raiz}}slug/"> o solo el texto
        (spec 002 §3.6, scripts/lib/enlaces.mjs; el href a mano de paginas/
        se mira en la fuente cruda, antes del paso 2);
        {{sitio.maps}} y <!--sitio:jsonld--> con la entrada de
        datos/alrededores.json de la página (spec 002 §3.1 y §3.7,
        scripts/lib/sitios.mjs; {{sitio.minutos}} se comprueba aquí y se
        rellena en el paso 5);
        <!--svg:ruta/archivo.svg atributos--> → el SVG en línea
        <!--mapa:…--> (T16), <!--alrededores:lista--> y los datos de la regla
        (T17), y <!--panel:k--> y <!--nombres--> con
        datos/habitaciones.json (T09);
        <!--datos:mrplan--> y <!--datos:tipos--> → <script type="application/json"
        id="datos-mrplan"> y id="datos-tipos" (spec 003 §4, plan PD-4.2);
        <!--idiomas:selector[ etiqueta]--> → <nav class="idiomas" aria-label="Idioma">
        (o la etiqueta que lleve: cada sitio, la suya) con la marca de sus
        entradas, que pone el paso 4 (004 §3.5; fuera en las confirmacion.html
        y la 404; scripts/lib/idiomas.mjs).
        Los números de los datos que van en un texto (minutos y km del mapa
        y de la lista, número de cada habitación) salen como hueco {{v:7}}
        (004 §3.3, punto 5; scripts/lib/valores.mjs);
     4. traducir, con traducciones/<idioma>.json e iguales.json
        (scripts/lib/diccionario.mjs y scripts/lib/unidades.mjs): bloques,
        atributos, JSON-LD, JSON incrustado y el text= de wa.me. En castellano
        no traduce nada: solo quita lo que lleva data-solo-traducida (PD-7).
        Estricto (§3.3, punto 8): falla con cada unidad sin traducción y cada
        traducción mala, de todas las páginas, y con cada clave de t() de
        js/*.js (scripts/lib/claves.mjs) sin traducción o mal traducida; las
        unidades se sacan de todas las fuentes aunque no haya ningún idioma
        activo (para el aviso de las claves que sobran, paso 11);
        en inglés y en francés, «+34 » delante del teléfono visible (§3.4);
        y después (scripts/lib/idiomas.mjs, 004 §3.4):
        - los enlaces de página, a la ruta de su idioma ({{raiz-idioma}}…);
          data-idioma-fijo="es" → lang="es" hreflang="es" (PD-7);
        - <html>: lang, data-raiz-idioma y data-ruta-reservas, -cookies y
          -confirmacion, en todas las páginas (también las castellanas);
        - og:locale del idioma, og:locale:alternate y hreflang de los otros
          activos (ni alternate ni hreflang con solo el castellano, PD-5; sin
          hreflang en las confirmacion.html ni en la 404);
        - el selector de idioma (§3.5): sus entradas, una por idioma activo; con
          solo el castellano, fuera el selector y todo lo que lleva
          data-con-idiomas (el apartado «Idiomas» del aviso legal, PD-5); en la
          404, fuera las líneas con data-idioma de los inactivos (§3.8, PD-12);
     5. huecos, con Intl en el idioma de <html lang>: {{casa.…}} con
        datos/casa.json (scripts/lib/datos-casa.mjs), {{sitio.minutos}}, los
        {{v:…}} y {{idiomas.lista}} (los idiomas activos, 004 §3.7); la description traducida, de 70 a 160 caracteres (§3.4; con
        --pseudo no se mira);
     6. <img data-foto="nombre"> → <picture> AVIF/WebP/JPG con {{raiz}}img/fotos/…;
     7. {{raiz}} → ./, ../ o ../../ según la profundidad, y {{raiz-idioma}} →
        la portada de su idioma (en la portada, {{raiz}}#x o {{raiz-idioma}}#x →
        #x), y validaciones: ruta absoluta a la propia web,
        {{ sin resolver (también un {{v:…}} que no es un número), <base>;
        y, el último cambio de la página, los bloques data-si (spec 005 §3.5,
        PD-8; scripts/lib/condiciones.mjs): fuera los que no cumplen su
        condición (data-si="analitica": analitica.token de datos/dominio.json
        distinto de null) y el atributo de los que sí; otro valor falla;
     8. escribir (solo si ninguna página de ningún idioma ha fallado); en/ y fr/
        se rehacen enteras, y la de un idioma inactivo (y su js/<idioma>.js)
        se borra: ahí solo hay salida generada (004 §3.1). Cada idioma activo
        escribe su js/<idioma>.js con las claves de t() de js/*.js (004 §3.3,
        punto 12; scripts/lib/diccionario.mjs), y sus páginas lo cargan justo
        antes de js/comun.js (PD-10, paso 4);
     9. versionar.mjs: ?v=<huella> a CSS y JS (también en en/ y fr/);
    10. _redirects y .htaccess (T04);
    11. lista por consola el material pendiente: data-pendiente="P-xx" y fotos
        p28 (spec 002 §9, scripts/lib/pendientes.mjs), y las claves de
        traducciones/en.json y fr.json que no usa ninguna unidad ni t(), de
        todos los idiomas, activos o no (004 §3.3, punto 11). Son avisos, no
        errores (verificar.mjs falla con las claves que sobran, T10).
    Antes de escribir nada, falla si una foto sale dos veces en la web, en la
    misma página o en dos (D-029, scripts/lib/fotos-unicas.mjs).
   Se edita SIEMPRE la fuente o el parcial; el .html generado se sobrescribe. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { cargarMapa, escribirRedirecciones, fuenteDe } from './scripts/lib/mapa-url.mjs';
import { cargarCasa, rellenar, incrustar, escritosAMano, ficherosAMirar } from './scripts/lib/datos-casa.mjs';
import { ponerMapas, ponerAlrededores } from './scripts/lib/mapa-svg.mjs';
import { cargarHabitaciones, ponerHabitaciones, etiquetaTipos } from './scripts/lib/habitaciones.mjs';
import { cargarMrplan, etiquetaMrplan } from './scripts/lib/mrplan.mjs';
import { cargarIdiomas, activos, OTROS, salidaDeRuta, profundidadDe, ponerHtml, ponerCabecera, ponerEnlacesIdioma, ponerDirectivaSelector, ponerSelector, rellenarListaIdiomas } from './scripts/lib/idiomas.mjs';
import { cargarDiccionario, cargarIguales, escribirJS, ponerScriptIdioma } from './scripts/lib/diccionario.mjs';
import { traducir as traducirUnidades, pseudo, unidades, traducirT, telefonoInternacional } from './scripts/lib/unidades.mjs';
import { clavesT } from './scripts/lib/claves.mjs';
import { cargarPaginas, ponerGrupos } from './scripts/lib/paginas.mjs';
import { ponerEnlaces, hrefsAMano } from './scripts/lib/enlaces.mjs';
import { cargarSitios, ponerSitios, rellenarMinutos } from './scripts/lib/sitios.mjs';
import { rellenarValores } from './scripts/lib/valores.mjs';
import { nombresP28, pendientesDe, lineasPendientes } from './scripts/lib/pendientes.mjs';
import { fotosDePagina, fotosRepetidas } from './scripts/lib/fotos-unicas.mjs';
import { cargarDominio } from './scripts/lib/dominio.mjs';
import { comprobarEscaparate, hacerSalida } from './scripts/lib/salida-dominio.mjs';
import { condicionesDe, ponerCondiciones } from './scripts/lib/condiciones.mjs';

const RAIZ = path.dirname(fileURLToPath(import.meta.url));
const FOTOS = new Map(JSON.parse(fs.readFileSync(path.join(RAIZ, 'img/fotos/fotos.json'), 'utf8')).map((f) => [f.nombre, f]));
const leerTexto = (f) => fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
/* Los argumentos. Uno desconocido falla: un --psuedo mal escrito no debe
   construir en silencio sin pseudotraducción. */
function leerArgumentos(argv) {
  const a = { pseudo: false, claves: false, dominio: false, ensayo: false, prueba: null, cambios: null, raros: [] };
  for (let i = 0; i < argv.length; i++) {
    const x = argv[i];
    if (x === '--pseudo') a.pseudo = true;                                        // spec 004 PD-6
    else if (x === '--claves') a.claves = true;                                   // spec 004 T07: solo las claves, sin escribir (scripts/lib/claves.mjs)
    else if (x === '--dominio') a.dominio = true;                                 // spec 005 §3.2
    else if (x === '--ensayo') a.ensayo = true;                                   // spec 005 §3.2: la salida de ensayo.casadecasal.com
    else if (x === '--prueba') {                                                  // spec 005 §3.2, PD-2: la salida en esa carpeta, sin las comprobaciones del escaparate
      if (!argv[i + 1] || argv[i + 1].startsWith('--')) a.raros.push('--prueba sin carpeta');
      else a.prueba = path.resolve(argv[++i]);
    } else if (x === '--cambios') {                                               // spec 005 §3.14, PD-10: qué subir y qué borrar, sin construir
      if (!argv[i + 1] || argv[i + 1].startsWith('--')) a.raros.push('--cambios sin la subida anterior (subidas/<x>.json)');
      else a.cambios = path.resolve(argv[++i]);
    } else a.raros.push(x);
  }
  if ((a.ensayo || a.prueba || a.cambios) && !a.dominio) a.raros.push(`${a.ensayo ? '--ensayo' : a.prueba ? '--prueba' : '--cambios'} sin --dominio`);
  if (a.dominio && (a.pseudo || a.claves)) a.raros.push(`--dominio con ${a.pseudo ? '--pseudo' : '--claves'}`);
  return a;
}
const ARGS = leerArgumentos(process.argv.slice(2));
const PSEUDO = ARGS.pseudo;
const CLAVES = ARGS.claves;
const ARGS_RAROS = ARGS.raros;

/* ---------- 1. fuentes ---------- */
function fuentes(mapa) {
  const lista = [{ src: 'index.src.html', salida: 'index.html', profundidad: 0, portada: true }];
  const dirPag = path.join(RAIZ, 'paginas');
  if (fs.existsSync(dirPag)) {
    for (const f of fs.readdirSync(dirPag).filter((x) => x.endsWith('.src.html')).sort()) {
      const slug = f.slice(0, -'.src.html'.length);
      lista.push({ src: path.join('paginas', f), salida: path.join(slug, 'index.html'), profundidad: 1, slug });
    }
  }
  if (fs.existsSync(path.join(RAIZ, '404.src.html'))) lista.push({ src: '404.src.html', salida: '404.html', profundidad: 0, es404: true });
  // una fuente de la raíz que es una entrada «pagina» de fichero del mapa (/confirmacion.html,
  // la vuelta de Mr Plan, D-001) sale como fichero: profundidad 0 y sin ser la portada (003 PD-4.1).
  // Cualquier otra no se construye: que no pase en silencio
  for (const f of fs.readdirSync(RAIZ).filter((x) => x.endsWith('.src.html') && x !== 'index.src.html' && x !== '404.src.html').sort()) {
    const deFichero = mapa && mapa.some((e) => e && e.accion === 'pagina' && fuenteDe(e.ruta) === f);
    if (deFichero) lista.push({ src: f, salida: f.slice(0, -'.src.html'.length) + '.html', profundidad: 0, fichero: true });
    else console.warn(`aviso: ${f} no se construye (las páginas van en paginas/<slug>.src.html; en la raíz, solo una entrada «pagina» de fichero de datos/mapa-url.json)`);
  }
  return lista;
}

const RE_PAGINA = /^\s*<!--pagina\s+(\{[\s\S]*?\})\s*-->\s*\n?/;
function datosPagina(html, src) {
  const m = RE_PAGINA.exec(html);
  if (!m) return { html, datos: null };
  let datos;
  try { datos = JSON.parse(m[1]); } catch (e) { throw new Error(`${src}: el comentario <!--pagina …--> no es JSON válido (${e.message})`); }
  return { html: html.slice(m[0].length), datos };
}

/* ---------- 2. parciales y datos de la página ---------- */
function incluir(html, src, nivel = 0) {
  if (nivel > 5) throw new Error(`${src}: parciales incluidos en bucle`);
  return html.replace(/<!--\s*@incluye\s+([a-z0-9-]+)\s*-->\n?/g, (m, nombre) => {
    const f = path.join(RAIZ, 'parciales', nombre + '.html');
    if (!fs.existsSync(f)) throw new Error(`${src}: no existe el parcial parciales/${nombre}.html`);
    return incluir(leerTexto(f), src, nivel + 1);
  });
}

const escapar = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// {{pagina.x|em}}: el texto escapado y *esto* en cursiva (el título de la portadilla: «Tu *habitación*»)
const conCursiva = (s) => escapar(s).replace(/\*([^*]+)\*/g, '<em>$1</em>');
function rellenarPagina(html, datos) {
  const d = datos ? { og_titulo: datos.titulo, og_descripcion: datos.descripcion, ...datos } : {};
  html = html.replace(/\{\{pagina\.([a-z0-9_]+)(\|em)?\}\}/g, (m, k, em) => (d[k] == null ? m : em ? conCursiva(d[k]) : escapar(d[k])));   // si falta, lo caza la validación
  // menú: aria-current="page" en el enlace de la página (spec §3.1.6)
  return html.replace(/\{\{actual:([a-z0-9-]+)\}\}/g, (m, k) => (d.menu === k ? ' aria-current="page"' : ''));
}

/* Lenis (003 PD-4.3, C-26 a): en parciales/scripts.html va entre <!--lenis--> y
   <!--/lenis-->. Con "sinLenis": true en <!--pagina …--> se quita el bloque, y la
   página no puede cargarlo por otro lado; sin él, se quitan solo las marcas. */
const RE_BLOQUE_LENIS = /<!--lenis-->[\s\S]*?<!--\/lenis-->\n?/g;
function ponerLenis(html, datos, src) {
  const sin = datos ? datos.sinLenis : undefined;
  if (sin !== undefined && typeof sin !== 'boolean') throw new Error(`${src}: "sinLenis" en <!--pagina …--> es true o false`);
  if (!sin) return html.replace(/<!--\/?lenis-->/g, '');
  html = html.replace(RE_BLOQUE_LENIS, '');
  if (/<script\b[^>]*\bsrc\s*=\s*["'][^"']*lenis[^"']*["']/i.test(html)) throw new Error(`${src}: lleva "sinLenis": true y aun así carga Lenis (lenis.min.js); quítalo (spec 003, C-26)`);
  return html;
}

/* ---------- 3. datos en la página (003 PD-4.2) ---------- */
const DATOS = {
  mrplan: { fichero: 'datos/mrplan.json', etiqueta: (d) => d.mrplan && etiquetaMrplan(d.mrplan) },
  tipos: { fichero: 'datos/habitaciones.json', etiqueta: (d) => d.habs && etiquetaTipos(d.habs) },
};
function ponerDatos(html, d, src) {
  const vistos = new Set();
  return html.replace(/<!--datos:([a-z0-9-]+)-->/g, (m, k) => {
    if (!Object.hasOwn(DATOS, k)) throw new Error(`${src}: ${m} no existe (hay ${Object.keys(DATOS).map((x) => `<!--datos:${x}-->`).join(' y ')})`);
    if (vistos.has(k)) throw new Error(`${src}: ${m} va dos veces (un id por página)`);
    vistos.add(k);
    const tag = DATOS[k].etiqueta(d);
    if (!tag) throw new Error(`${src}: ${m} sin ${DATOS[k].fichero} válido`);
    return tag;
  });
}

/* ---------- 3. SVG en línea ---------- */
function svgEnLinea(ruta, atrs) {
  let s = leerTexto(path.join(RAIZ, ruta)).replace(/<\?xml[^>]*>\s*/, '').replace(/<!--[\s\S]*?-->/g, '').trim();
  // el mismo SVG va varias veces en la página: fuera todos sus id (el JS usa
  // data-* y el orden de las piedras); el id lo pone quien lo incrusta
  s = s.replace(/\sid="[^"]*"/g, '');
  // quita role/aria del archivo: los decide quien lo incrusta
  s = s.replace(/<svg\b([^>]*)>/, (m, a) => '<svg' + a.replace(/\s(role|aria-label)="[^"]*"/g, '') + ' ' + atrs.trim() + '>');
  return s;
}

/* ---------- 4. traducir (spec 004 §3.3, puntos 2, 3 y 8) ---------- */
// Entre las directivas y los huecos. En castellano no traduce nada (solo
// data-solo-traducida, PD-7). En los otros, cada unidad sin traducción (con
// --pseudo, se rellena con pseudo()) y cada traducción mala va a `errores`: la
// construcción no escribe nada (estricto, §3.3, punto 8). `lista`: las unidades
// de `html`, ya sacadas; `pagina`: la página de salida y su fuente, para la lista.
const tipoDe = (f) => `${f.tipo}${f.atributo && f.tipo !== 'whatsapp' ? ` ${f.atributo}` : ''}${f.id ? ` ${f.id}` : ''}${f.ruta ? ` ${f.ruta}` : ''}`;
function traducir(html, idioma, dic, iguales, nombre, errores, lista, pagina = nombre) {
  const r = traducirUnidades(html, dic, iguales, idioma, nombre, { lista, ...(PSEUDO ? { rellenar: pseudo } : {}) });
  for (const f of r.faltan) errores.push(`${pagina}: ${idioma} · falta la traducción (${tipoDe(f)}, l. ${f.linea}): «${f.clave}»`);
  for (const f of r.errores) errores.push(`${pagina}: ${f.mensaje} (${tipoDe(f)}, l. ${f.linea})`);
  return r.html;
}

// las claves de t() de js/*.js en cada idioma activo: el mismo estricto (§3.3,
// punto 8); su traducción la escribe js/<idioma>.js (T08)
function traducirClavesT(claves, idioma, dic, iguales, errores) {
  const r = traducirT(claves, dic, iguales, idioma, PSEUDO ? { rellenar: pseudo } : {});
  for (const f of r.faltan) errores.push(`${f.fichero}: ${idioma} · falta la traducción (t(), l. ${f.linea}): «${f.clave}»`);
  for (const f of r.errores) errores.push(`${f.fichero}: ${f.mensaje} (t(), l. ${f.linea})`);
  return r.valores;
}

// §3.4: las description traducidas, de 70 a 160 caracteres (con --pseudo no se mira)
const DESCRIPCION = { min: 70, max: 160 };
// (el content traducido lo escribe unidades.mjs escapado: sin «<» ni «>» crudos)
const RE_DESCRIPCION = /<meta\b(?=[^>]*\sname=(["'])description\1)[^>]*\scontent=(["'])([\s\S]*?)\2[^>]*>/i;
const desescapar = (s) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
function largoDescripcion(html, idioma, nombre) {
  const m = RE_DESCRIPCION.exec(html);
  if (!m) return /<meta\b[^>]*\sname=["']description["']/i.test(html) ? [`${nombre}: ${idioma} · no encuentro el content de <meta name="description"> para medirlo (spec 004 §3.4)`] : [];
  const d = desescapar(m[3]);
  const n = [...d].length;
  return n < DESCRIPCION.min || n > DESCRIPCION.max ? [`${nombre}: ${idioma} · la description traducida tiene ${n} caracteres y van de ${DESCRIPCION.min} a ${DESCRIPCION.max} (spec 004 §3.4): «${d}»`] : [];
}

/* ---------- 6. fotos ---------- */
function picture(atrs) {
  const nombre = /data-foto="([^"]+)"/.exec(atrs)[1];
  const f = FOTOS.get(nombre);
  if (!f) throw new Error('Foto desconocida: ' + nombre);
  const sizes = (/\bsizes="([^"]+)"/.exec(atrs) || [, '100vw'])[1];
  const set = (ext) => f.anchos.map((w) => `{{raiz}}img/fotos/${nombre}-${w}.${ext} ${w}w`).join(', ');
  // el JPG por defecto: el ancho intermedio (o el único)
  const base = f.anchos.includes(800) ? 800 : f.anchos[f.anchos.length - 1];
  let resto = atrs.replace(/\s*data-foto="[^"]+"/, '').replace(/\s*\bsizes="[^"]+"/, '');
  if (!/\bloading=/.test(resto) && !/fetchpriority="high"/.test(resto)) resto += ' loading="lazy"';
  if (!/\bdecoding=/.test(resto)) resto += ' decoding="async"';
  return `<picture data-foto="${nombre}">`
    + `<source type="image/avif" srcset="${set('avif')}" sizes="${sizes}">`
    + `<source type="image/webp" srcset="${set('webp')}" sizes="${sizes}">`
    + `<img src="{{raiz}}img/fotos/${nombre}-${base}.jpg" srcset="${set('jpg')}" sizes="${sizes}" width="${f.ancho}" height="${f.alto}"${resto}>`
    + `</picture>`;
}

/* ---------- 7. raíz relativa ---------- */
// {{raiz}}: la raíz de la web; {{raiz-idioma}}: la portada del idioma de la
// página (en castellano, la misma; en en/ y fr/, una carpeta menos)
const subir = (n) => (n > 0 ? '../'.repeat(n) : './');
function ponerRaiz(html, p) {
  if (p.portada) {                                                 // sin recargar: conserva ?revision y Lenis
    html = html.replace(/\{\{raiz-idioma\}\}#/g, '#');
    if (p.idioma === 'es') html = html.replace(/\{\{raiz\}\}#/g, '#');
  }
  html = html.replace(/\{\{raiz-idioma\}\}/g, subir(p.idioma === 'es' ? p.profundidad : p.profundidad - 1));
  return html.replace(/\{\{raiz\}\}/g, subir(p.profundidad));
}

/* ---------- 7. validaciones (spec §3.1.3) ---------- */
// ruta absoluta propia: empieza por «/» (también «//») o va al dominio de la web
const RE_PROPIA = /^(?:\/|(?:https?:)?\/\/(?:www\.)?(?:casadecasal\.com|alvarotaiagu\.github\.io)(?:[/:?#]|$))/i;
const RE_URL_ABS = /url\(\s*(['"]?)\s*\/[^)]*\)/gi;
function linea(texto, i) { return texto.slice(0, i).split('\n').length; }

function rutasAbsolutas(html) {
  const malas = [];
  for (const m of html.matchAll(/\b(href|src|srcset|imagesrcset|poster)\s*=\s*(["'])([\s\S]*?)\2/gi)) {
    const atr = m[1].toLowerCase();
    const urls = atr.endsWith('srcset') ? m[3].split(',').map((c) => c.trim().split(/\s+/)[0]) : [m[3].trim()];
    for (const u of urls) if (RE_PROPIA.test(u)) malas.push(`l. ${linea(html, m.index)}: ${atr}="${u}"`);
  }
  for (const m of html.matchAll(RE_URL_ABS)) malas.push(`l. ${linea(html, m.index)}: ${m[0]}`);
  return malas;
}

function validar(html, p) {
  const errores = [];
  if (!p.es404) for (const r of rutasAbsolutas(html)) errores.push(`ruta absoluta a la propia web (usa {{raiz}}) en ${r}`);
  for (const m of html.matchAll(/\{\{[^}\n]*\}?\}?/g)) errores.push(`hueco sin resolver en l. ${linea(html, m.index)}: ${m[0]}`);
  for (const m of html.matchAll(/<base[\s>]/gi)) errores.push(`<base> en l. ${linea(html, m.index)}: no se usa (rutas relativas con {{raiz}})`);
  return errores.map((e) => `${p.src}: ${e}`);
}

function validarCSS() {
  const errores = [];
  const dir = path.join(RAIZ, 'css');
  if (!fs.existsSync(dir)) return errores;
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.css'))) {
    const css = leerTexto(path.join(dir, f));
    for (const m of css.matchAll(RE_URL_ABS)) errores.push(`css/${f}: ruta absoluta en l. ${linea(css, m.index)}: ${m[0]}`);
  }
  return errores;
}

/* ---------- la construcción ---------- */
function construir() {
  if (ARGS_RAROS.length) {
    console.error(`La construcción ha fallado:
  - argumento desconocido: ${ARGS_RAROS.join(' ')} (valen --pseudo, --claves y --dominio [--ensayo] [--prueba <carpeta>] [--cambios <subida.json>])`);
    process.exit(1);
  }
  // PD-6: la pseudotraducción no puede acabar en la web de verdad. Antes de leer nada
  if (PSEUDO && fs.existsSync(path.join(RAIZ, '.git'))) {
    console.error('La construcción ha fallado:\n  - --pseudo solo vale en una copia: aquí hay .git (el repo o un worktree), y la pseudotraducción acabaría en la web (spec 004 PD-6)');
    process.exit(1);
  }
  const errores = validarCSS();
  let mapa = null;
  try { mapa = cargarMapa(RAIZ); } catch (e) { errores.push(e.message); }                         // §3.2
  let paginas = null;
  if (mapa) try { paginas = cargarPaginas(RAIZ, mapa); } catch (e) { errores.push(e.message); }    // 002 §3.5
  let sitios = null;
  try { sitios = cargarSitios(RAIZ); } catch (e) { errores.push(e.message); }                     // 002 §3.7
  let casa = null;
  try { casa = cargarCasa(RAIZ); } catch (e) { errores.push(e.message); }                         // §3.3
  let mrplan = null;
  try { mrplan = cargarMrplan(RAIZ); } catch (e) { errores.push(e.message); }                     // 003 §4
  let idiomas = null;
  try { idiomas = cargarIdiomas(RAIZ, mrplan); } catch (e) { errores.push(e.message); }            // 004 §3.1
  let condiciones = null;
  try { condiciones = condicionesDe(cargarDominio(RAIZ, idiomas)); } catch (e) { errores.push(e.message); }   // 005 §4: también en la normal (CA-1); data-si (PD-8)
  let habs = null;
  try { habs = cargarHabitaciones(RAIZ, FOTOS); } catch (e) { errores.push(e.message); }           // §3.4.4
  const lista = fuentes(mapa);
  // §3.3: fechas de la piscina y plazas, solo desde datos/casa.json; ningún importe en euros (003 PD-5)
  if (casa) errores.push(...escritosAMano(casa, ficherosAMirar(lista.map((p) => p.src), RAIZ), RAIZ));
  // 004 §3.1 y §3.3: los idiomas activos distintos del castellano y su diccionario
  const otros = activos(idiomas).filter((i) => i !== 'es');
  const dics = {};
  let iguales = null;
  for (const i of otros) try { dics[i] = cargarDiccionario(i, RAIZ); } catch (e) { errores.push(e.message); }
  if (otros.length) try { iguales = cargarIguales(RAIZ); } catch (e) { errores.push(e.message); }
  // 004 §3.3, puntos 4, 8 y 12: las claves de t() de js/*.js, con el mismo estricto en cada idioma activo;
  // sus traducciones (tJS) las escribe el paso 8 en js/<idioma>.js
  let deT = [];
  try { deT = clavesT(RAIZ); } catch (e) { errores.push(e.message); }
  const tJS = {};
  if (!CLAVES) for (const i of otros) if (dics[i] && iguales) tJS[i] = traducirClavesT(deT, i, dics[i], iguales, errores);
  // las unidades de todas las fuentes, aunque no haya ningún idioma activo (§3.3, punto 11)
  const deUnidades = [];
  const salidas = [];
  for (const p of lista) {
    // en Windows, aviso-legal.html y aviso-legal/index.html juntos confunden al servidor y a Pages
    if (p.slug && fs.existsSync(path.join(RAIZ, p.slug + '.html'))) errores.push(`${p.src}: sobra ${p.slug}.html en la raíz (la página sale a ${p.slug}/index.html)`);
    // su entrada «pagina» o «nueva» del mapa: de ahí salen sus rutas en los otros idiomas
    const entrada = mapa && !p.es404 ? mapa.find((e) => e && (e.accion === 'pagina' || e.accion === 'nueva') && fuenteDe(e.ruta) === p.src) : null;
    let comun, lang, us;
    try {
      const cruda = leerTexto(path.join(RAIZ, p.src));
      if ((p.slug || p.fichero) && mapa) { const aMano = hrefsAMano(cruda, p.src, mapa); if (aMano.length) throw new Error(aMano.join('\n  - ')); }   // 002 §3.6
      const leida = datosPagina(cruda, p.src);
      let html = rellenarPagina(incluir(leida.html, p.src), leida.datos);                         // 1-2
      html = ponerLenis(html, leida.datos, p.src);                                                  // 2 · sinLenis (003 PD-4.3)
      lang = (/<html\b[^>]*\blang="([^"]+)"/i.exec(html) || [, 'es'])[1];
      if (casa) html = incrustar(html, casa);                                                       // 2 · <script id="datos-casa">
      if (mapa) html = ponerEnlaces(html, mapa, p.src, RAIZ);                                       // 3 · {{enlace:…}} (002 §3.6); antes que los grupos, para que el del pie lleve aria-current (003 §3.5)
      if (paginas) html = ponerGrupos(html, paginas, p.slug || null, p.src);                       // 3 · grupos y «Sigue leyendo» (002 §3.5)
      if (sitios) html = ponerSitios(html, sitios, p.slug || null, leida.datos, p.src);                // 3 · {{sitio.maps}} y <!--sitio:jsonld--> (002 §3.7)
      html = html.replace(/<!--svg:([^\s>]+)\s*([^>]*?)-->/g, (m, ruta, a) => svgEnLinea(ruta, a));   // 3
      html = ponerMapas(html, RAIZ, mapa, p.src);                                                   // 3 · <!--mapa:…--> (T16)
      html = ponerAlrededores(html, RAIZ, mapa);                                                    // 3 · <!--alrededores:lista--> y datos de la regla (T17)
      html = ponerHabitaciones(html, habs, FOTOS, p.src);                                            // 3 · <!--panel:k--> y <!--nombres--> (T09)
      html = ponerDatos(html, { mrplan, habs }, p.src);                                             // 3 · <!--datos:mrplan--> y <!--datos:tipos--> (003 PD-4.2)
      html = ponerDirectivaSelector(html, { con: !p.fichero && !p.es404 });                          // 3 · <!--idiomas:selector--> (004 §3.5)
      comun = html;
      // 4 · las unidades de la fuente, las mismas en todos los idiomas (004 §3.3, puntos 2, 4 y 11); la 404 no se traduce
      if (!p.es404) {
        us = unidades(comun, p.src);
        const pagina = p.salida.split(path.sep).join('/');
        for (const u of us) deUnidades.push({ clave: u.clave, tipo: u.tipo, pagina, linea: u.linea, ...(u.atributo ? { atributo: u.atributo } : {}), ...(u.meta ? { meta: u.meta } : {}), ...(u.id ? { id: u.id } : {}), ...(u.ruta ? { ruta: u.ruta } : {}) });
      }
    } catch (e) {
      errores.push(e.message);
      continue;
    }
    if (CLAVES) continue;                                                                           // --claves: solo los pasos 1-3 y las unidades
    // 4-7, en cada idioma: el castellano y cada otro activo (la 404 no se duplica, 004 §3.8)
    for (const idioma of ['es', ...(p.es404 ? [] : otros)]) {
      try {
        let q = { ...p, idioma };
        let langPagina = lang;
        if (idioma !== 'es') {
          if (!entrada) throw new Error(`${p.src}: no es una entrada «pagina» ni «nueva» de datos/mapa-url.json, y sin sus rutas no sale en ${idioma} (spec 004 §3.2)`);
          const salida = salidaDeRuta(entrada.rutas[idioma]);
          q = { ...p, idioma, salida, profundidad: profundidadDe(salida), portada: entrada.ruta === '/', src: `${p.src} (${idioma})` };
          langPagina = idiomas[idioma].lang;
        }
        const nombre = q.src;
        const fallos = [];
        let html = idioma === 'es' ? traducirUnidades(comun, null, null, 'es', nombre).html             // 4 · data-solo-traducida (PD-7)
          : traducir(comun, idioma, dics[idioma], iguales, nombre, fallos, us, `${q.salida.split(path.sep).join('/')} (${p.src})`);   // 4 (004 §3.3.2)
        if (fallos.length) { errores.push(...fallos); continue; }
        if (idioma !== 'es') html = telefonoInternacional(html, nombre);                             // 4 · «+34 » delante del teléfono (004 §3.4)
        if (mapa) html = ponerEnlacesIdioma(html, { mapa, idioma, nombre });                           // 4 · enlaces a las rutas del idioma (004 §3.4)
        if (idiomas) html = ponerSelector(html, { idiomas, idioma, entrada, nombre });                   // 4 · selector, data-con-idiomas y la 404 (004 §3.5, §3.8, PD-5, PD-12)
        if (mapa && idiomas) {
          html = ponerHtml(html, { idioma, lang: langPagina, mapa, nombre });                         // 4 · <html> (004 §3.4)
          html = ponerCabecera(html, { idiomas, idioma, entrada, conHreflang: !p.fichero && !p.es404 });   // 4 · og:locale y hreflang (004 §3.4, PD-5)
        }
        if (idioma !== 'es') html = ponerScriptIdioma(html, idioma, nombre);                           // 4 · js/<idioma>.js justo antes de comun.js (004 PD-10)
        if (casa) html = rellenar(html, casa, langPagina, nombre, tJS[idioma]);                       // 5 · {{casa.…}} (las temporadas, con la frase de js/<idioma>.js, PD-11)
        if (sitios) html = rellenarMinutos(html, sitios, p.slug || null, langPagina);                  // 5 · {{sitio.minutos}}
        html = rellenarValores(html, langPagina);                                                     // 5 · {{v:…}} (004 §3.3.5)
        if (idiomas) html = rellenarListaIdiomas(html, idiomas, langPagina);                            // 5 · {{idiomas.lista}} (004 §3.7)
        if (idioma !== 'es' && !PSEUDO) { const d = largoDescripcion(html, idioma, `${q.salida.split(path.sep).join('/')} (${p.src})`); if (d.length) { errores.push(...d); continue; } }   // 5 · description de 70 a 160 (004 §3.4)
        html = html.replace(/<img\b([^>]*\bdata-foto="[^"]+"[^>]*)>/g, (m, a) => picture(a.replace(/\s*\/$/, '')));   // 6
        html = ponerRaiz(html, q);                                                                    // 7
        if (condiciones) html = ponerCondiciones(html, condiciones, nombre);                          // 7 · data-si, el último cambio (005 §3.5, PD-8)
        const malos = validar(html, q);                                                               // 7
        if (malos.length) errores.push(...malos);
        else salidas.push({ p: q, html });
      } catch (e) {
        errores.push(e.message);
      }
    }
  }
  // ninguna foto se repite (D-029): en las páginas en castellano (en y fr llevan las mismas fotos)
  if (!CLAVES) errores.push(...fotosRepetidas(salidas.filter(({ p }) => p.idioma === 'es').map(({ p, html }) => ({ pagina: p.salida.split(path.sep).join('/').replace(/\/?index\.html$/, '') || 'portada', fotos: fotosDePagina(html) })), FOTOS));
  if (errores.length) {
    console.error('La construcción ha fallado:\n' + errores.map((e) => '  - ' + e).join('\n'));
    process.exit(1);
  }
  if (CLAVES) {                                                                                     // --claves: el JSON, sin escribir nada
    process.stdout.write(JSON.stringify({ unidades: deUnidades, t: deT }) + '\n');
    return;
  }
  // 8 · en/ y fr/ solo tienen salida generada: se rehacen enteras (sin lo que ya
  // no está en el mapa), y las de un idioma inactivo se borran, con su js/<idioma>.js (004 §3.1)
  for (const i of OTROS) {
    fs.rmSync(path.join(RAIZ, i), { recursive: true, force: true });
    if (!otros.includes(i)) fs.rmSync(path.join(RAIZ, 'js', `${i}.js`), { force: true });
  }
  for (const i of otros) escribirJS(RAIZ, i, tJS[i]);                                               // 8 · js/en.js y js/fr.js (004 §3.3, punto 12), antes de versionar
  for (const { p, html } of salidas) {                                                              // 8
    const destino = path.join(RAIZ, p.salida);
    fs.mkdirSync(path.dirname(destino), { recursive: true });
    fs.writeFileSync(destino, html);
    console.log(`${p.src.split(path.sep).join('/')} → ${p.salida.split(path.sep).join('/')} (${(html.length / 1024).toFixed(0)} KB)`);
  }
  execFileSync(process.execPath, [path.join(RAIZ, 'versionar.mjs')], { stdio: 'inherit' });          // 9
  const { n301, n302 } = escribirRedirecciones(mapa, RAIZ, idiomas);                               // 10 (con 302 las inglesas de 2020 si el inglés está inactivo, 004 §3.2)
  console.log(`datos/mapa-url.json → _redirects y .htaccess (${n301} reglas 301${n302 ? ` y ${n302} 302` : ''})`);
  // 11. material pendiente (002 §9): aviso, no error; verificar.mjs --dominio falla con él
  const p28 = nombresP28([...FOTOS.values()]);
  const pendientes = salidas.filter(({ p }) => p.idioma === 'es').map(({ p, html }) => ({ rel: p.salida.split(path.sep).join('/'), pendientes: pendientesDe(html, p28) })).filter((x) => x.pendientes.length);
  if (pendientes.length) console.log(`aviso: material pendiente en ${pendientes.length} páginas (verificar.mjs --dominio no pasa mientras quede):\n` + lineasPendientes(pendientes).map((l) => '  - ' + l).join('\n'));
  // 11. claves que sobran (004 §3.3, punto 11): las de en.json y fr.json que no usa ninguna unidad
  // ni t(), en todos los idiomas de idiomas.json, activos o no. Aviso; verificar.mjs falla (T10)
  const usadas = new Set([...deUnidades, ...deT].map((u) => u.clave));
  for (const i of OTROS.filter((x) => idiomas && idiomas[x])) {
    let dic = dics[i];
    if (!dic) try { dic = cargarDiccionario(i, RAIZ); } catch (e) { console.log(`aviso: ${e.message}`); continue; }
    const sobran = Object.keys(dic).filter((k) => !usadas.has(k));
    if (sobran.length) console.log(`aviso: traducciones/${i}.json tiene ${sobran.length} ${sobran.length === 1 ? 'clave que no usa' : 'claves que no usa'} ninguna unidad ni t() (node scripts/traducir.mjs --limpiar las quita; verificar.mjs falla con ellas):\n` + sobran.map((k) => `  - «${k}»`).join('\n'));
  }
}

/* La salida del dominio (spec 005 §3.2, scripts/lib/salida-dominio.mjs):
   antes de construir, dónde se está (salvo con --prueba); después, la
   construcción normal de siempre; y después, la salida. */
function salirConError(e) {
  console.error(`${ARGS.cambios ? '--cambios' : 'La salida del dominio'} ha fallado:\n  - ` + e.message);
  process.exit(1);
}
if (ARGS.dominio && !ARGS.raros.length) {
  if (ARGS.prueba && !path.relative(ARGS.prueba, RAIZ)) salirConError(new Error('--prueba no puede ser la raíz del repo: ahí va la salida de verdad'));
  if (!ARGS.prueba && !ARGS.cambios) try { comprobarEscaparate(RAIZ); } catch (e) { salirConError(e); }
}
// --cambios no construye (PD-10): solo compara la salida que ya hay con una subida
if (!ARGS.cambios || ARGS.raros.length) construir();
if (ARGS.dominio) {
  try {
    const r = hacerSalida({ raiz: RAIZ, ensayo: ARGS.ensayo, prueba: ARGS.prueba, cambios: ARGS.cambios });
    if (ARGS.cambios) console.log(r.lineas.join('\n'));   // T12: qué subir y qué borrar (§3.14)
    else {
      const relativa = path.relative(process.cwd(), r.carpeta);
      const donde = relativa && !relativa.startsWith('..') && !path.isAbsolute(relativa) ? relativa : r.carpeta;
      if (r.avisos.length) console.log(`aviso: ${r.avisos.length} en la salida del ${r.modo}:\n` + r.avisos.map((x) => '  - ' + x).join('\n'));
      console.log(`salida del ${r.modo} → ${donde} (${r.ficheros} ficheros, ${r.fotos} fotos; idiomas: ${r.idiomas.join(', ')})${ARGS.prueba ? ' · de prueba: no se sube' : ''}`);
    }
  } catch (e) { salirConError(e); }
}
