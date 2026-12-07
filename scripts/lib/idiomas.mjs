/* Idiomas de la web (spec 004 §3.1, plan PD-4 y PD-8).
   datos/idiomas.json es la única fuente de qué idiomas hay:
     { "_nota": "…",
       "es": { nombre, corto, lang, og },
       "en": { nombre, corto, lang, og, activo, visto_bueno },
       "fr": { nombre, corto, lang, og, activo, visto_bueno } }
   El castellano siempre está activo. Las claves que empiezan por «_» son
   notas y no cuentan. Esta librería lo carga y lo valida; la construcción
   falla si:
     - falta es, en o fr, o a alguno le falta nombre, corto, lang u og;
     - el activo de en o de fr no es true ni false;
     - visto_bueno no es null ni { fecha: "AAAA-MM-DD", quien, commit } con
       una fecha válida, un quien no vacío y un commit de 40 hexadecimales;
     - hay una clave (sin «_») que no es es, en ni fr;
     - datos/mrplan.json no tiene idiomas para cada idioma activo.
   Y la salida de cada idioma (T06): rutaEn, salidaDeRuta y profundidadDe; los
   atributos de <html> (ponerHtml), og:locale y hreflang (ponerCabecera) y los
   enlaces de página en la ruta de su idioma (ponerEnlacesIdioma).
   Y lo que depende de qué idiomas están activos (T09): el selector
   (ponerDirectivaSelector y ponerSelector, §3.5), lo que solo sale con otro
   idioma activo (data-con-idiomas, PD-5), las líneas de la 404 (data-idioma,
   §3.8 y PD-12) y el hueco {{idiomas.lista}} (rellenarListaIdiomas, §3.7). */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { leer } from './unidades.mjs';

const RAIZ_REPO = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const FICHERO = ['datos', 'idiomas.json'];
const CAMPOS = ['nombre', 'corto', 'lang', 'og'];

/* Los tres idiomas de la web, y los que no son el castellano (los que tienen
   carpeta propia, `rutas` en mapa-url.json y pueden estar inactivos). */
export const CODIGOS = ['es', 'en', 'fr'];
export const OTROS = ['en', 'fr'];

const esTexto = (s) => typeof s === 'string' && s.trim() !== '';
const esObjeto = (o) => !!o && typeof o === 'object' && !Array.isArray(o);
function esFecha(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/* Devuelve la lista de errores (vacía si está bien). `mrplan` es el de
   datos/mrplan.json ya cargado; si es null (no se pudo cargar, y ese error ya
   sale aparte), no se mira. */
export function validarIdiomas(idiomas, mrplan = null) {
  if (!esObjeto(idiomas)) return ['datos/idiomas.json: tiene que ser un objeto'];
  const errores = [];
  for (const k of Object.keys(idiomas)) {
    if (!k.startsWith('_') && !CODIGOS.includes(k)) errores.push(`la clave «${k}» no es es, en ni fr (las notas empiezan por «_»)`);
  }
  for (const c of CODIGOS) {
    const i = idiomas[c];
    if (!esObjeto(i)) { errores.push(`falta «${c}»`); continue; }
    for (const campo of CAMPOS) if (!esTexto(i[campo])) errores.push(`${c}.${campo}: falta`);
    if (c === 'es') continue;
    if (typeof i.activo !== 'boolean') errores.push(`${c}.activo tiene que ser true o false (es ${JSON.stringify(i.activo)})`);
    const vb = i.visto_bueno;
    if (vb === null) continue;
    if (!esObjeto(vb)) { errores.push(`${c}.visto_bueno tiene que ser null o { fecha, quien, commit } (es ${JSON.stringify(vb)})`); continue; }
    if (!esFecha(vb.fecha)) errores.push(`${c}.visto_bueno.fecha: falta, o no es una fecha AAAA-MM-DD (es ${JSON.stringify(vb.fecha)})`);
    if (!esTexto(vb.quien)) errores.push(`${c}.visto_bueno.quien: falta`);
    if (typeof vb.commit !== 'string' || !/^[0-9a-f]{40}$/.test(vb.commit)) errores.push(`${c}.visto_bueno.commit: falta, o no es un hash de 40 caracteres hexadecimales (es ${JSON.stringify(vb.commit)})`);
  }
  if (esObjeto(mrplan) && !errores.length) {
    const ids = esObjeto(mrplan.idiomas) ? mrplan.idiomas : {};
    for (const c of activos(idiomas)) {
      if (!Number.isInteger(ids[c])) errores.push(`datos/mrplan.json no tiene idiomas.${c}, y el idioma «${c}» está activo`);
    }
  }
  return errores.map((e) => (e.startsWith('datos/') ? e : 'datos/idiomas.json: ' + e));
}

/* Los idiomas activos, en el orden de CODIGOS: el castellano siempre. */
export function activos(idiomas) {
  return CODIGOS.filter((c) => c === 'es' || (idiomas && idiomas[c] && idiomas[c].activo === true));
}

/* ¿Está activo el idioma `c`? */
export const estaActivo = (idiomas, c) => activos(idiomas).includes(c);

/* Lee y valida datos/idiomas.json de `raiz`; lanza un error con todos los fallos juntos. */
export function cargarIdiomas(raiz = RAIZ_REPO, mrplan = null) {
  let idiomas;
  try { idiomas = JSON.parse(fs.readFileSync(path.join(raiz, ...FICHERO), 'utf8')); } catch (e) { throw new Error(`datos/idiomas.json: no se puede leer (${e.message})`); }
  const errores = validarIdiomas(idiomas, mrplan);
  if (errores.length) throw new Error(errores.join('\n  - '));
  return idiomas;
}

/* ---------- la salida de cada idioma (§3.3, punto 1, y §3.4; T06) ----------
   Las rutas de cada página salen de datos/mapa-url.json: `ruta` en castellano
   y `rutas.en` / `rutas.fr` en los otros (§3.2). Ninguna ruta inglesa o
   francesa se escribe aquí: solo las castellanas de las tres páginas que el JS
   necesita (reservas, cookies y la vuelta de Mr Plan). */

const esPagina = (e) => !!e && (e.accion === 'pagina' || e.accion === 'nueva');
// la ruta de una entrada del mapa en `idioma`: «/tu-habitacion/», «/en/rooms/»
export const rutaEn = (entrada, idioma) => (idioma === 'es' ? entrada.ruta : entrada.rutas[idioma]);
// la ruta relativa a la portada de su idioma: «/en/rooms/» → «rooms/», «/» → «»
const relativaAlIdioma = (ruta, idioma) => ruta.slice(idioma === 'es' ? 1 : `/${idioma}/`.length);

/* El fichero de salida de una ruta, con el separador del sistema:
   «/» → index.html, «/en/rooms/» → en/rooms/index.html,
   «/en/confirmacion.html» → en/confirmacion.html. */
export function salidaDeRuta(ruta) {
  const partes = ruta.slice(1).split('/');
  if (ruta.endsWith('/')) partes[partes.length - 1] = 'index.html';
  return path.join(...partes);
}
/* Cuántas carpetas hay entre el fichero de salida y la raíz de la web. */
export const profundidadDe = (salida) => salida.split(path.sep).length - 1;

/* Las tres páginas que el JS monta con data-raiz-idioma (§3.4 y §3.6). */
export const RUTAS_JS = { reservas: '/reserva-aqui/', cookies: '/cookies/', confirmacion: '/confirmacion.html' };

/* <html> de una página (§3.4): `lang` del idioma, y detrás de data-raiz,
   data-raiz-idioma ({{raiz-idioma}}, que resuelve construir.mjs) y los tres
   data-ruta-*, relativos a data-raiz-idioma. En todas las páginas, también las
   castellanas; las fuentes no los llevan. Una página sin data-raiz (la 404, que
   no usa rutas relativas, §3.8) se queda como está. */
export function ponerHtml(html, { idioma, lang, mapa, nombre = '' }) {
  const m = /<html\b[^>]*>/i.exec(html);
  if (!m || !/\sdata-raiz="\{\{raiz\}\}"/.test(m[0])) return html;
  if (/\sdata-(?:raiz-idioma|ruta-[a-z]+)=/.test(m[0])) throw new Error(`${nombre}: <html> ya lleva data-raiz-idioma o data-ruta-*: los pone la construcción (spec 004 §3.4), no la fuente`);
  const rutas = Object.entries(RUTAS_JS).map(([k, ruta]) => {
    const e = mapa.find((x) => x && x.ruta === ruta && esPagina(x));
    if (!e) throw new Error(`datos/mapa-url.json: falta la página ${ruta}, que necesita data-ruta-${k} (spec 004 §3.4)`);
    return ` data-ruta-${k}="${relativaAlIdioma(rutaEn(e, idioma), idioma)}"`;
  }).join('');
  const tag = m[0]
    .replace(/(\slang=")[^"]*(")/i, (x, a, b) => a + lang + b)
    .replace(/\sdata-raiz="\{\{raiz\}\}"/, (x) => x + ' data-raiz-idioma="{{raiz-idioma}}"' + rutas);
  return html.slice(0, m.index) + tag + html.slice(m.index + m[0].length);
}

/* <head> de una página (§3.4): og:locale del idioma y un og:locale:alternate
   por cada otro idioma activo, detrás; y, si `conHreflang`, un
   <link rel="alternate" hreflang> por idioma activo (es, en, fr) a la misma
   página en ese idioma, más x-default a la castellana, relativos ({{raiz}}),
   delante de </head>. Con solo el castellano activo, ni alternate ni hreflang
   (plan PD-5). No llevan hreflang las confirmacion.html ni la 404. */
export function ponerCabecera(html, { idiomas, idioma, entrada, conHreflang }) {
  const lista = activos(idiomas);
  html = html.replace(/<meta property="og:locale" content="[^"]*">/, () => `<meta property="og:locale" content="${idiomas[idioma].og}">`
    + lista.filter((i) => i !== idioma).map((i) => `\n<meta property="og:locale:alternate" content="${idiomas[i].og}">`).join(''));
  if (!conHreflang || lista.length < 2) return html;
  if (!entrada) throw new Error('la página no es una entrada «pagina» ni «nueva» de datos/mapa-url.json y no se pueden poner sus hreflang (spec 004 §3.4)');
  const enlace = (hreflang, i) => `<link rel="alternate" hreflang="${hreflang}" href="{{raiz}}${rutaEn(entrada, i).slice(1)}">`;
  const links = [...lista.map((i) => enlace(i, i)), enlace('x-default', 'es')].join('\n') + '\n';
  if (!/<\/head>/i.test(html)) throw new Error('la página no tiene </head> donde poner los hreflang');
  return html.replace(/<\/head>/i, () => links + '</head>');
}

/* Los enlaces de una página en `idioma` (§3.4, «Enlaces internos»; plan PD-7):
   - todo href="{{raiz}}<ruta castellana>" de una página del mapa pasa a
     href="{{raiz-idioma}}<ruta del idioma>", con su consulta y su ancla;
     {{raiz}}, {{raiz}}#x y {{raiz}}?x, a la portada del idioma;
   - un href a un fichero (CSS, JS, fotos, marca, manifest.json) sigue con {{raiz}};
   - un href="{{raiz}}…" que no es ni una cosa ni otra hace fallar la construcción;
   - un enlace con data-idioma-fijo="es" no cambia de ruta: sale con lang="es"
     y hreflang="es", y sin el atributo (también en castellano).
   En castellano solo se mira data-idioma-fijo. Lee la página con el lector de
   unidades.mjs (PD-3): mira los atributos de verdad, no lo que va dentro de un
   <script>. */
export function ponerEnlacesIdioma(html, { mapa, idioma, nombre = '' }) {
  if (idioma === 'es' && !html.includes('data-idioma-fijo')) return html;
  let doc;
  try { doc = leer(html); } catch (e) { e.message = `${nombre} (${idioma}): ${e.message}`; throw e; }
  const porRuta = new Map(mapa.filter(esPagina).map((e) => [e.ruta, e]));
  const cambios = [];
  const errores = [];
  const visitar = (n) => {
    for (const el of n.hijos || []) {
      if (el.tipo !== 'elemento') continue;
      const atr = (k) => el.atrs.find((a) => a.nombre === k);
      const fijo = atr('data-idioma-fijo');
      if (fijo) {
        if (fijo.valor !== 'es') errores.push(`<${el.nombre}> l. ${el.linea}: data-idioma-fijo="${fijo.valor}" (solo vale "es")`);
        const poner = ['lang', 'hreflang'].filter((k) => !atr(k)).map((k) => `${k}="es"`).join(' ');
        let ini = fijo.desde;
        if (!poner) while (/[ \t\n\r\f]/.test(html[ini - 1])) ini--;
        cambios.push({ ini, fin: fijo.hasta, texto: poner });
      } else if (idioma !== 'es') {
        const href = atr('href');
        const crudo = href ? html.slice(href.ini, href.fin) : '';
        if (crudo.startsWith('{{raiz}}')) {
          const resto = crudo.slice('{{raiz}}'.length);
          const corte = resto.search(/[?#]/);
          const ruta = '/' + (corte === -1 ? resto : resto.slice(0, corte));
          const cola = corte === -1 ? '' : resto.slice(corte);
          const e = porRuta.get(ruta);
          let nuevo = null;
          if (e) nuevo = '{{raiz-idioma}}' + relativaAlIdioma(rutaEn(e, idioma), idioma) + cola;
          else if (ruta.endsWith('/') || /\.html$/i.test(ruta) || !/\.[a-z0-9]+$/i.test(ruta)) {
            errores.push(`<${el.nombre}> l. ${el.linea}: href="${crudo}" no es una página «pagina» o «nueva» de datos/mapa-url.json ni un fichero`);
          }
          if (nuevo !== null) cambios.push({ ini: href.ini, fin: href.fin, texto: nuevo });
        }
      }
      visitar(el);
    }
  };
  visitar(doc);
  if (errores.length) throw new Error(errores.map((x) => `${nombre} (${idioma}): ${x}`).join('\n  - '));
  let s = '', p = 0;
  for (const c of cambios.sort((a, b) => a.ini - b.ini)) { s += html.slice(p, c.ini) + c.texto; p = c.fin; }
  return s + html.slice(p);
}

/* ---------- lo que depende de los idiomas activos (§3.5, §3.7, §3.8; PD-5, PD-12; T09) ---------- */

const escaparHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/* Quita de `html` los elementos que `decidir(el)` marca con 'quitar' (entero, y
   su línea si va solo en ella, como data-solo-traducida) y el atributo `atr` de
   los que marca con 'atributo'. Lee la página con el lector de unidades.mjs.
   También la usa scripts/lib/condiciones.mjs (data-si, spec 005 PD-8). */
export function limpiar(html, atr, decidir, nombre) {
  if (!html.includes(atr)) return html;
  let doc;
  try { doc = leer(html); } catch (e) { e.message = `${nombre}: ${e.message}`; throw e; }
  const cambios = [];
  const visitar = (n) => {
    for (const h of n.hijos || []) {
      if (h.tipo !== 'elemento') continue;
      const a = h.atrs.find((x) => x.nombre === atr);
      const que = a ? decidir(h, a) : null;
      if (que === 'quitar') {
        let ini = h.ini, fin = h.fin;
        const iniLinea = html.lastIndexOf('\n', ini - 1) + 1;
        const salto = html.indexOf('\n', fin);
        const finLinea = salto === -1 ? html.length : salto + 1;
        if (!/[^ \t]/.test(html.slice(iniLinea, ini)) && !/[^ \t\r\n]/.test(html.slice(fin, finLinea))) { ini = iniLinea; fin = finLinea; }
        cambios.push({ ini, fin, texto: '' });
        continue;   // lo de dentro se va con él
      }
      if (que === 'atributo') {
        let ini = a.desde;
        while (/[ \t\n\r\f]/.test(html[ini - 1])) ini--;
        cambios.push({ ini, fin: a.hasta, texto: '' });
      }
      visitar(h);
    }
  };
  visitar(doc);
  let s = '', p = 0;
  for (const c of cambios.sort((x, y) => x.ini - y.ini)) { s += html.slice(p, c.ini) + c.texto; p = c.fin; }
  return s + html.slice(p);
}

/* El selector de idioma (§3.5). En el paso 3 de la construcción, cada
   <!--idiomas:selector--> de los parciales (la cabecera después de «Reservar»,
   el menú móvil encima del teléfono y la fila de los legales del pie) pasa a
   <nav class="idiomas" aria-label="Idioma" data-con-idiomas> con la marca de sus
   entradas dentro. Así su aria-label es una unidad, que se traduce como las demás,
   y las unidades de la página son las mismas con los idiomas activos o no (§3.3,
   punto 11). Con `con` falso (las confirmacion.html y la 404, §3.5), se quita la
   directiva y su línea.
   La directiva puede llevar su etiqueta: <!--idiomas:selector Idioma, en el menú-->.
   Sin ella, «Idioma». Cada sitio lleva la suya porque dos navegaciones con el
   mismo nombre no se distinguen (axe landmark-unique, auditoría del 2026-12-18). */
export const DIRECTIVA_SELECTOR = '<!--idiomas:selector';
const RE_DIRECTIVA = /<!--idiomas:selector(?: ([^<>"&]+?))?-->/g;
const ENTRADAS = '<!--idiomas:entradas-->';
export function ponerDirectivaSelector(html, { con }) {
  if (!html.includes(DIRECTIVA_SELECTOR)) return html;
  if (!con) return html.replace(/^[ \t]*<!--idiomas:selector(?: [^<>"&]+?)?-->[ \t]*\n?/gm, '').replace(RE_DIRECTIVA, '');
  return html.replace(RE_DIRECTIVA, (m, etiqueta) => `<nav class="idiomas" aria-label="${(etiqueta || 'Idioma').trim()}" data-con-idiomas>${ENTRADAS}</nav>`);
}

/* Después de traducir y de llevar los enlaces a su idioma (paso 4):
   - con solo el castellano activo (PD-5), fuera cada elemento con
     data-con-idiomas (el selector y el apartado «Idiomas» del aviso legal), con
     su línea; con otro idioma activo, fuera solo el atributo;
   - en el selector, una entrada por idioma activo, en el orden ES, EN, FR: el de
     la página, un <span aria-current="true">; los otros, un enlace a la misma
     página en ese idioma (rutas de mapa-url.json), con hreflang y lang. Se ve el
     `corto` y el `nombre` va en texto oculto (.vh) con su lang. Las entradas no
     pasan por el diccionario (llevan translate="no"): los nombres van cada uno
     en su idioma;
   - en la 404 (§3.8, PD-12), fuera cada línea con data-idioma de un idioma
     inactivo. data-idioma solo vale en ("en" o "fr"). */
export function ponerSelector(html, { idiomas, idioma, entrada, nombre = '' }) {
  const lista = activos(idiomas);
  const hay = lista.length > 1;
  html = limpiar(html, 'data-con-idiomas', () => (hay ? 'atributo' : 'quitar'), nombre);
  const errores = [];
  html = limpiar(html, 'data-idioma', (el, a) => {
    if (!OTROS.includes(a.valor)) { errores.push(`<${el.nombre}> l. ${el.linea}: data-idioma="${a.valor}" (solo vale ${OTROS.map((x) => `"${x}"`).join(' o ')}, spec 004 §3.8)`); return null; }
    return lista.includes(a.valor) ? null : 'quitar';
  }, nombre);
  if (errores.length) throw new Error(errores.map((x) => `${nombre}: ${x}`).join('\n  - '));
  if (!html.includes(ENTRADAS)) return html;
  if (!entrada) throw new Error(`${nombre}: la página no es una entrada «pagina» ni «nueva» de datos/mapa-url.json y su selector de idioma no sabe adónde llevar (spec 004 §3.5)`);
  const separador = '<span class="idiomas__sep" aria-hidden="true">·</span>';
  const entradas = lista.map((c) => {
    const i = idiomas[c];
    const dentro = `<span aria-hidden="true">${escaparHtml(i.corto)}</span><span class="vh" lang="${c}">${escaparHtml(i.nombre)}</span>`;
    return c === idioma
      ? `<span class="idiomas__propio" aria-current="true" translate="no">${dentro}</span>`
      : `<a href="{{raiz}}${rutaEn(entrada, c).slice(1)}" hreflang="${c}" lang="${c}" translate="no">${dentro}</a>`;
  }).join(separador);
  return html.split(ENTRADAS).join(entradas);
}

/* {{idiomas.lista}} (§3.7): los idiomas activos, en el idioma de la página
   (`lang`, el de <html>), con Intl.DisplayNames e Intl.ListFormat: «castellano,
   inglés y francés», «Spanish, English and French». «castellano» lo fija este
   diccionario de nombres, no Intl, que diría «español». */
const NOMBRES_FIJOS = { es: { es: 'castellano' } };
export function listaIdiomas(idiomas, lang) {
  const fijos = NOMBRES_FIJOS[lang.slice(0, 2).toLowerCase()] || {};
  const nombres = new Intl.DisplayNames([lang], { type: 'language' });
  return new Intl.ListFormat(lang, { type: 'conjunction' }).format(activos(idiomas).map((c) => fijos[c] || nombres.of(c)));
}
export function rellenarListaIdiomas(html, idiomas, lang) {
  if (!html.includes('{{idiomas.')) return html;
  return html.replace(/\{\{idiomas\.lista\}\}/g, () => escaparHtml(listaIdiomas(idiomas, lang)));   // otro {{idiomas.…}} lo caza la validación
}
