/* Datos de temporada (spec 001 §3.3, D-017, plan PD-8).
   datos/casa.json es la única fuente de las fechas de la piscina, las
   temporadas (con las plazas de la casa entera), las reglas de reservas
   que cuenta el calendario (spec 003 §4) y las notas de las reseñas. La web
   no publica precios propios: los da Mr Plan (spec 003 §3.7). Esta
   librería:
     - valida el fichero (fechas «MM-DD» reales; en la piscina, `hasta`
       después de `desde`; las plazas y `reservas` de la 003 §4); si no,
       falla la construcción;
     - rellena los huecos {{casa.…}} de las fuentes, con Intl en el idioma de
       la página (<html lang>);
     - escribe el <script type="application/json" id="datos-casa"> que lee el JS;
     - busca en las fuentes y en js/*.js fechas de la piscina o plazas escritas
       a mano (tienen que salir de aquí) y cualquier importe en euros (003 PD-5).
   Huecos:
     {{casa.piscina.corta}}        «1 jun – 20 sep»
     {{casa.piscina.larga}}        «del 1 de junio al 20 de septiembre»
     {{casa.temporadas.habitaciones.larga}}  «de abril a octubre» (003 §3.2)
     {{casa.temporadas.entera.larga}}        «de noviembre a marzo»
     {{casa.entera.plazas}}        «22» (de temporadas.entera.plazas, 003 §4)
     {{casa.notas.<fuente>.nota}}  «4,9» (booking, google, tripadvisor)
     {{casa.notas.<fuente>.recuento}}  «315»
   Un hueco que no existe se queda como está y lo caza la validación de
   «hueco sin resolver»; los de los precios de antes ({{casa.precio…}},
   {{casa.entera.una|dos|noche_mas}}) dan su propio error (003 PD-5). */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { OTROS } from './idiomas.mjs';

const RAIZ_REPO = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const FICHERO = ['datos', 'casa.json'];
const FUENTES_NOTAS = ['booking', 'google', 'tripadvisor'];

/* ---------- validar ---------- */
const RE_MMDD = /^(\d{2})-(\d{2})$/;
const diasDelMes = (m) => new Date(Date.UTC(2001, m, 0)).getUTCDate();   // año sin 29 de febrero
function fechaValida(s) {
  const m = RE_MMDD.exec(typeof s === 'string' ? s : '');
  if (!m) return false;
  const mes = +m[1], dia = +m[2];
  return mes >= 1 && mes <= 12 && dia >= 1 && dia <= diasDelMes(mes);
}
const esEnteroPositivo = (n) => Number.isInteger(n) && n > 0;
/* «AAAA-MM-DD» que es un día de verdad (ni 2027-02-30 ni 2026-13-01). */
function diaReal(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(typeof s === 'string' ? s : '');
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}
/* «MM-DD» del día siguiente (el 12-31 pasa al 01-01). */
function diaSiguiente(s) {
  const d = new Date(Date.UTC(2001, +s.slice(0, 2) - 1, +s.slice(3) + 1));
  return `${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

export function validarCasa(casa) {
  const errores = [];
  const p = casa && casa.piscina;
  if (!p) errores.push('falta «piscina»');
  else {
    for (const k of ['desde', 'hasta']) if (!fechaValida(p[k])) errores.push(`piscina.${k} «${p[k]}» no es una fecha MM-DD`);
    if (fechaValida(p.desde) && fechaValida(p.hasta) && p.hasta <= p.desde) errores.push(`piscina.hasta (${p.hasta}) tiene que ser posterior a piscina.desde (${p.desde})`);
  }
  for (const t of ['habitaciones', 'entera']) {
    const x = casa && casa.temporadas && casa.temporadas[t];
    if (!x) { errores.push(`falta temporadas.${t}`); continue; }
    // una temporada puede cruzar el año (la casa entera, de noviembre a marzo)
    for (const k of ['desde', 'hasta']) if (!fechaValida(x[k])) errores.push(`temporadas.${t}.${k} «${x[k]}» no es una fecha MM-DD`);
  }
  // el anillo usa las dos y el motor solo la de la casa entera: tienen que repartirse el año
  const th = casa && casa.temporadas && casa.temporadas.habitaciones, te = casa && casa.temporadas && casa.temporadas.entera;
  if (th && te && [th.desde, th.hasta, te.desde, te.hasta].every(fechaValida)
      && (diaSiguiente(th.hasta) !== te.desde || diaSiguiente(te.hasta) !== th.desde)) {
    errores.push(`temporadas: habitaciones (${th.desde} a ${th.hasta}) y entera (${te.desde} a ${te.hasta}) tienen que repartirse el año, sin huecos ni días repetidos`);
  }
  if (te && !esEnteroPositivo(te.plazas)) errores.push(`temporadas.entera.plazas «${te.plazas}» no es un número entero positivo`);
  // reservas (spec 003 §4): lo configura Patricia en Mr Plan; la web solo lo cuenta
  const r = casa && casa.reservas;
  if (!r || typeof r !== 'object') errores.push('falta «reservas» (spec 003 §4)');
  else {
    if (typeof r.solo_anyo_en_curso !== 'boolean') errores.push('reservas.solo_anyo_en_curso tiene que ser true o false');
    if (r.abre_online !== null && !diaReal(r.abre_online)) errores.push(`reservas.abre_online «${r.abre_online}» tiene que ser null o una fecha AAAA-MM-DD que exista`);
    if (!Array.isArray(r.cerrada)) errores.push('reservas.cerrada tiene que ser una lista de fechas MM-DD');
    else for (const c of r.cerrada) if (!fechaValida(c)) errores.push(`reservas.cerrada: «${c}» no es una fecha MM-DD`);
    if (!Number.isInteger(r.noches_max) || r.noches_max < 1) errores.push(`reservas.noches_max «${r.noches_max}» tiene que ser un número entero de 1 o más`);
  }
  for (const f of FUENTES_NOTAS) {
    const n = casa && casa.notas && casa.notas[f];
    if (!n) { errores.push(`falta notas.${f}`); continue; }
    if (typeof n.nota !== 'number' || !(n.nota > 0)) errores.push(`notas.${f}.nota no es un número`);
    if (!Number.isInteger(n.recuento) || n.recuento < 0) errores.push(`notas.${f}.recuento no es un número entero`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(n.mirado || '')) errores.push(`notas.${f}.mirado no es una fecha AAAA-MM-DD`);
  }
  // spec 003 §3.7: la web no publica precios propios (los da Mr Plan); irían a datos-casa en cada página
  if (casa && Object.hasOwn(casa, 'precios')) errores.push('«precios» ya no va aquí: la web no publica precios, los da Mr Plan (spec 003 §3.7)');
  return errores.map((e) => 'datos/casa.json: ' + e);
}

export function cargarCasa(raiz = RAIZ_REPO) {
  let casa;
  try { casa = JSON.parse(fs.readFileSync(path.join(raiz, ...FICHERO), 'utf8')); } catch (e) { throw new Error(`datos/casa.json: no se puede leer (${e.message})`); }
  const errores = validarCasa(casa);
  if (errores.length) throw new Error(errores.join('\n  - '));
  return casa;
}

/* ---------- formatear ---------- */
const deMMDD = (s) => { const [m, d] = s.split('-').map(Number); return new Date(Date.UTC(2001, m - 1, d)); };
const esEs = (lang) => /^es\b/i.test(lang);

/* «1 jun»: en castellano, el mes en tres letras como en su web (Intl da «sept»). */
function fechaCorta(s, lang) {
  const partes = new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'short', timeZone: 'UTC' }).formatToParts(deMMDD(s));
  return partes.map((x) => (x.type === 'month' && esEs(lang) ? x.value.replace(/\.$/, '').slice(0, 3) : x.value)).join('');
}
const fechaLarga = (s, lang) => new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(deMMDD(s));

export function piscinaCorta(casa, lang = 'es') {
  const { desde, hasta } = casa.piscina;
  if (esEs(lang)) return `${fechaCorta(desde, lang)} – ${fechaCorta(hasta, lang)}`;
  return new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'short', timeZone: 'UTC' }).formatRange(deMMDD(desde), deMMDD(hasta));
}
export function piscinaLarga(casa, lang = 'es') {
  const { desde, hasta } = casa.piscina;
  if (esEs(lang)) return `del ${fechaLarga(desde, lang)} al ${fechaLarga(hasta, lang)}`;
  return new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'long', timeZone: 'UTC' }).formatRange(deMMDD(desde), deMMDD(hasta));
}

/* La clave de t() de la frase de las temporadas (js/fechas.js): en castellano
   sale tal cual; en los otros idiomas, su traducción (spec 004 PD-11). */
export const CLAVE_TEMPORADA = 'de {desde} a {hasta}';

/* «de abril a octubre»: el mes de `desde` y el de `hasta` de una temporada
   (spec 003 §3.2). La misma regla que mesesLargos() de js/fechas.js, para
   que la página y el JS digan lo mismo (CA-30): los meses con Intl en el
   idioma de la página, dentro de `frase` (la clave «de {desde} a {hasta}» o
   su traducción, la misma que lee el JS de js/<idioma>.js). El mes va en
   minúscula en castellano y en francés, y con su mayúscula en inglés («from
   April to October», 004 PD-11). Nunca va al principio de una frase. */
export function mesesLargos(temporada, lang = 'es', frase = CLAVE_TEMPORADA) {
  const f = new Intl.DateTimeFormat(lang, { month: 'long', timeZone: 'UTC' });
  const minuscula = /^(?:es|fr)\b/i.test(lang);
  const mes = (mmdd) => { const m = f.format(Date.UTC(2001, Number(mmdd.slice(0, 2)) - 1, 15)); return minuscula ? m.toLocaleLowerCase(lang) : m; };
  const h = { desde: mes(temporada.desde), hasta: mes(temporada.hasta) };
  return frase.replace(/\{([A-Za-z0-9_]+)\}/g, (m, k) => (Object.hasOwn(h, k) ? h[k] : m));   // como t() de js/comun.js
}

/* Los huecos y su texto, para un idioma (`frase`: la de las temporadas, mesesLargos()). */
export function huecos(casa, lang = 'es', frase = CLAVE_TEMPORADA) {
  const entero = new Intl.NumberFormat(lang, { useGrouping: 'always' });   // punto de miles también con cuatro cifras, como en su web
  const nota = new Intl.NumberFormat(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const h = {
    'piscina.corta': piscinaCorta(casa, lang),
    'piscina.larga': piscinaLarga(casa, lang),
    'temporadas.habitaciones.larga': mesesLargos(casa.temporadas.habitaciones, lang, frase),
    'temporadas.entera.larga': mesesLargos(casa.temporadas.entera, lang, frase),
    'entera.plazas': entero.format(casa.temporadas.entera.plazas),   // 003 §4
  };
  for (const f of FUENTES_NOTAS) {
    h[`notas.${f}.nota`] = nota.format(casa.notas[f].nota);
    h[`notas.${f}.recuento`] = entero.format(casa.notas[f].recuento);
  }
  return h;
}

/* Los huecos de los precios de antes: ya no existen (spec 003 §3.7, PD-5). */
const RE_HUECO_PRECIO = /\{\{casa\.(?:precio[a-z0-9_.]*|entera\.(?:una|dos|noche_mas))\}\}/g;

/* Rellena los {{casa.…}} conocidos; los demás se quedan para la validación.
   Un hueco de precio para la construcción con su propio error, no con el de
   «hueco sin resolver» (`src`: la fuente que se construye). `dicT`: en inglés
   y en francés, los valores de js/<idioma>.js (diccionario.mjs), de donde sale
   la frase de las temporadas (004 PD-11); en castellano, nada (la clave). */
export function rellenar(html, casa, lang = 'es', src = 'la página', dicT = null) {
  const precios = [...new Set(Array.from(html.matchAll(RE_HUECO_PRECIO), (m) => m[0]))];
  if (precios.length) throw new Error(`${src}: ${precios.join(', ')}: ya no hay precios: spec 003 §3.7 (los da Mr Plan)`);
  let frase = CLAVE_TEMPORADA;
  if (dicT) {
    if (typeof dicT[CLAVE_TEMPORADA] === 'string') frase = dicT[CLAVE_TEMPORADA];
    else if (/\{\{casa\.temporadas\./.test(html)) throw new Error(`${src}: sin la traducción de la clave de t() «${CLAVE_TEMPORADA}» (js/fechas.js) no sale la frase de las temporadas (spec 004 PD-11)`);
  }
  const h = huecos(casa, lang, frase);
  return html.replace(/\{\{casa\.([a-z0-9_.]+)\}\}/g, (m, k) => (k in h ? h[k] : m));
}

/* <script type="application/json" id="datos-casa"> sin las claves «_…» (comentarios). */
export function etiquetaDatos(casa) {
  const limpio = JSON.parse(JSON.stringify(casa, (k, v) => (k.startsWith('_') ? undefined : v)));
  const json = JSON.stringify(limpio).replace(/</g, '\\u003c');
  return `<script type="application/json" id="datos-casa">${json}</script>`;
}

/* Pone el JSON al final del <head> (o al principio del <body> si no hay head). */
export function incrustar(html, casa) {
  const tag = etiquetaDatos(casa) + '\n';
  if (/<\/head>/i.test(html)) return html.replace(/<\/head>/i, tag + '</head>');
  return html.replace(/<body\b[^>]*>\n?/i, (m) => m + tag);
}

/* ---------- escritos a mano ---------- */
/* Un importe en euros (spec 003 §3.7, PD-5): la expresión de la 002 CA-10,
   también con &nbsp;, &#160; o un </b> entre el número y el €, y con el €
   como &euro;, &#8364; o &#x20ac;. */
const RE_EUROS = /\d+(?:[,.]\d+)?(?:\s|&nbsp;|&#160;|<\/b>)*(?:€|&euro;|&#8364;|&#x20ac;|euros?\b)/gi;
const DE_CASA = 'sale de datos/casa.json';

function reglas(casa) {
  const plazas = casa.temporadas.entera.plazas;
  return [
    { que: 'fecha de la piscina', re: /\b(1[05]|20) (de )?sep/gi, porque: DE_CASA },
    { que: 'fecha de la piscina', re: /hasta el 15\b/gi, porque: DE_CASA },
    { que: 'plazas de la casa entera', re: new RegExp(`\\bhasta ${plazas}\\b|\\b${plazas} (?:personas|plazas)\\b`, 'g'), porque: DE_CASA },
    { que: 'plazas de la casa entera', soloJS: true, re: /\bPLAZAS_ENTERA\s*=\s*\d/g, porque: DE_CASA },
    // en la fuente sin comentarios de bloque: uno que explique la regla no la rompe (PD-5)
    { que: 'importe en euros', sinComentarios: true, re: RE_EUROS, porque: 'la web no publica precios, los da Mr Plan (spec 003 §3.7)' },
  ];
}

/* La fuente sin comentarios de bloque («/* … *\/» en el JS, «<!-- … -->» en
   el HTML), con sus saltos de línea, para que los números de línea sigan valiendo. */
const enBlanco = (m) => m.replace(/[^\n]/g, ' ');
const sinComentarios = (texto, js) => texto.replace(js ? /\/\*[\s\S]*?\*\//g : /<!--[\s\S]*?-->/g, enBlanco);

/* Busca fechas de la piscina, plazas e importes en euros escritos a mano.
   `ficheros` son rutas relativas a `raiz` (fuentes .src.html, parciales y
   js/*.js). */
export function escritosAMano(casa, ficheros, raiz = RAIZ_REPO) {
  const errores = [];
  const rs = reglas(casa);
  for (const rel of ficheros) {
    const f = path.join(raiz, rel);
    if (!fs.existsSync(f)) continue;
    const texto = fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
    const js = rel.endsWith('.js');
    const limpio = sinComentarios(texto, js);
    for (const r of rs) {
      if (r.soloJS && !js) continue;
      const t = r.sinComentarios ? limpio : texto;
      for (const m of t.matchAll(r.re)) {
        const l = t.slice(0, m.index).split('\n').length;
        errores.push(`${rel.split(path.sep).join('/')}: l. ${l}: «${m[0].trim()}» escrito a mano (${r.que}): ${r.porque}`);
      }
    }
  }
  return errores;
}

/* Lo que hay que mirar: las fuentes de las páginas, los parciales y js/*.js
   escritos a mano (sin js/en.js ni js/fr.js, que genera la construcción con el
   diccionario: spec 004 §3.3, punto 12). */
export function ficherosAMirar(fuentes, raiz = RAIZ_REPO) {
  const lista = [...fuentes];
  const generados = new Set(OTROS.map((i) => `${i}.js`));
  for (const dir of ['parciales', 'js']) {
    const d = path.join(raiz, dir);
    if (!fs.existsSync(d)) continue;
    for (const f of fs.readdirSync(d).sort()) if (dir === 'js' ? f.endsWith('.js') && !generados.has(f) : f.endsWith('.html')) lista.push(path.join(dir, f));
  }
  return lista;
}
