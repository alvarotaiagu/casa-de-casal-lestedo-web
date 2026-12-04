/* El diccionario de la web (spec 004 §3.3, punto 3; plan PD-8).
   Vive en traducciones/:
     - <idioma>.json (en.json, fr.json): { "clave castellana": "traducción" };
     - iguales.json: { "todos": [ … ], "en": [ … ], "fr": [ … ] }, los textos
       que se quedan igual en todos los idiomas o en uno (nombres propios).
   Esta librería los carga y los valida; si aún no existen, salen vacíos (hasta
   T10-T14 no los hay). Las traducciones una a una las comprueba
   unidades.comprobar() al traducir (§3.3, punto 9).
   La construcción falla si:
     - un fichero no se lee o no es JSON;
     - <idioma>.json no es un objeto, una clave está vacía o un valor no es texto;
     - iguales.json no es un objeto, lleva otra clave que todos, en o fr, o
       alguna no es una lista de textos.
   El JS (§3.3, punto 12; PD-10): clavesT() recoge las claves de t() de
   js/*.js, diccionarioJS() les busca su traducción y escribirJS() deja
   js/en.js y js/fr.js con window.CASAL_T = { … }; ponerScriptIdioma() mete su
   <script defer> justo antes del de js/comun.js en las páginas de en/ y fr/.
   El visto bueno (§3.10; T10): cambiosDesde() da las claves nuevas o
   cambiadas desde su commit. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { OTROS } from './idiomas.mjs';
import { comprobar, conPrefijo } from './unidades.mjs';
import { literales } from '../cadenas.mjs';

const RAIZ_REPO = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const CARPETA = 'traducciones';
const esObjeto = (o) => !!o && typeof o === 'object' && !Array.isArray(o);

// el JSON de traducciones/<nombre>, o null si no existe
function leerJson(raiz, nombre) {
  const f = path.join(raiz, CARPETA, nombre);
  if (!fs.existsSync(f)) return null;
  try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { throw new Error(`${CARPETA}/${nombre}: no se puede leer (${e.message})`); }
}

/* Los errores de un diccionario <idioma>.json (vacía si está bien). */
export function validarDiccionario(dic, idioma) {
  const donde = `${CARPETA}/${idioma}.json`;
  if (!esObjeto(dic)) return [`${donde}: tiene que ser un objeto { "clave castellana": "traducción" }`];
  const errores = [];
  for (const [k, v] of Object.entries(dic)) {
    if (!k.trim()) errores.push(`${donde}: hay una clave vacía`);
    if (typeof v !== 'string') errores.push(`${donde}: «${k.length > 60 ? k.slice(0, 60) + '…' : k}» no tiene un texto de valor (es ${JSON.stringify(v)})`);
  }
  return errores;
}

/* Los errores de iguales.json (vacía si está bien). */
export function validarIguales(iguales) {
  const donde = `${CARPETA}/iguales.json`;
  if (!esObjeto(iguales)) return [`${donde}: tiene que ser un objeto { "todos": [ … ], "en": [ … ], "fr": [ … ] }`];
  const errores = [];
  for (const [k, v] of Object.entries(iguales)) {
    if (k !== 'todos' && !OTROS.includes(k)) { errores.push(`${donde}: sobra «${k}» (solo todos, ${OTROS.join(' y ')})`); continue; }
    if (!Array.isArray(v) || v.some((x) => typeof x !== 'string' || !x.trim())) errores.push(`${donde}: «${k}» tiene que ser una lista de textos`);
  }
  return errores;
}

/* Carga y valida el diccionario de `idioma` (en, fr) de `raiz`: un objeto
   vacío si aún no existe. Lanza un error con todos los fallos juntos. */
export function cargarDiccionario(idioma, raiz = RAIZ_REPO) {
  const dic = leerJson(raiz, `${idioma}.json`);
  if (dic === null) return {};
  const errores = validarDiccionario(dic, idioma);
  if (errores.length) throw new Error(errores.join('\n  - '));
  return dic;
}

/* Carga y valida iguales.json de `raiz`, con las tres listas (vacías si faltan). */
export function cargarIguales(raiz = RAIZ_REPO) {
  const iguales = leerJson(raiz, 'iguales.json');
  if (iguales === null) return { todos: [], ...Object.fromEntries(OTROS.map((i) => [i, []])) };
  const errores = validarIguales(iguales);
  if (errores.length) throw new Error(errores.join('\n  - '));
  return { todos: [], ...Object.fromEntries(OTROS.map((i) => [i, []])), ...iguales };
}

/* ---------- desde el visto bueno (§3.10; T10) ---------- */

/* Las claves de traducciones/<idioma>.json de `raiz` añadidas o con otra
   traducción desde `commit` (el del visto bueno, §3.1), comparando clave a
   clave el fichero de ese commit con el de ahora: { nuevas: [clave],
   cambiadas: [clave], antes: { … }, ahora: { … } }. Si el fichero no existía
   en ese commit, todas son nuevas. Lanza un error si `raiz` no es un repo de
   git o el commit no está en él. Lo usan verificar.mjs --dominio (el aviso) y
   scripts/traducir.mjs --desde-visto-bueno (la lista para Patricia). Solo
   git en local: nada de red (CA-33). */
export function cambiosDesde(raiz, idioma, commit) {
  const git = (...a) => execFileSync('git', ['-c', 'core.quotePath=false', ...a], { cwd: raiz, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 });
  const rel = `${CARPETA}/${idioma}.json`;
  try { git('cat-file', '-e', `${commit}^{commit}`); } catch (e) {
    throw new Error(`no encuentro el commit ${commit} del visto bueno de «${idioma}» en ${raiz} (¿es el hash del taller?)`);
  }
  let antes = {};
  let existia = true;
  try { git('cat-file', '-e', `${commit}:${rel}`); } catch (e) { existia = false; }
  if (existia) {
    try { antes = JSON.parse(git('show', `${commit}:${rel}`)); } catch (e) { throw new Error(`${rel} del commit ${commit.slice(0, 7)} no se puede leer (${e.message})`); }
  }
  const ahora = cargarDiccionario(idioma, raiz);
  const nuevas = [], cambiadas = [];
  for (const [k, v] of Object.entries(ahora)) {
    if (!Object.hasOwn(antes, k)) nuevas.push(k);
    else if (antes[k] !== v) cambiadas.push(k);
  }
  return { nuevas, cambiadas, antes, ahora };
}

/* ---------- el JS: js/en.js y js/fr.js (§3.3, punto 12; PD-10) ---------- */

/* Los diccionarios del JS que escribe la construcción: no son fuente de claves
   ni JS escrito a mano (cadenas.mjs, «escrito a mano» de datos-casa.mjs, CA-21). */
const GENERADOS = new Set(OTROS.map((i) => `${i}.js`));

/* Las claves de t() de js/*.js (sin js/en.js ni js/fr.js), con
   literales() de scripts/cadenas.mjs: por fichero, en orden alfabético, y
   dentro de cada uno por aparición; cada clave una vez, con el sitio donde sale
   primero: [{ clave, fichero, linea }]. La clave es la cadena tal cual (con su
   HTML y sus espacios), que es lo que busca t(). Una plantilla con ${…} no es
   clave: la para scripts/cadenas.mjs. */
export function clavesT(raiz = RAIZ_REPO) {
  const dir = path.join(raiz, 'js');
  if (!fs.existsSync(dir)) return [];
  const vistas = new Map();
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.js') && !GENERADOS.has(x)).sort()) {
    const src = fs.readFileSync(path.join(dir, f), 'utf8').replace(/\r\n/g, '\n');
    for (const l of literales(src)) {
      if (!l.enT || (l.tipo === 'plantilla' && l.conHuecos) || vistas.has(l.valor)) continue;
      vistas.set(l.valor, { clave: l.valor, fichero: `js/${f}`, linea: l.linea });
    }
  }
  return [...vistas.values()];
}

/* «+34 » delante del teléfono: una sola función, la de unidades.mjs (T07, §3.4). */
export { conPrefijo };

/* Los valores de js/<idioma>.js: cada clave de `claves` (clavesT()) con su
   traducción, en ese orden.
   - Si está en `dic`, pasa por comprobar() como clave de t() (las mismas
     etiquetas con los mismos atributos, los mismos {huecos}…, §3.3, punto 9).
   - Si está en `iguales`, la clave tal cual.
   - Si no, con `rellenar` (construir.mjs --pseudo, PD-6), rellenar(clave,
     idioma), que también pasa por comprobar(); sin él, falta (estricto, §3.3,
     punto 8).
   Después, «+34 » delante del teléfono (conPrefijo).
   Devuelve { valores, errores }: los errores ya escritos, con el fichero, la
   línea, el idioma y la clave; las claves que fallan no van en `valores`. */
export function diccionarioJS(idioma, dic, iguales, claves, { rellenar } = {}) {
  const d = dic || {};
  const igual = new Set([...((iguales && iguales.todos) || []), ...((iguales && iguales[idioma]) || [])]);
  const valores = {}, errores = [];
  for (const { clave, fichero, linea } of claves) {
    let trad;
    if (Object.hasOwn(d, clave)) trad = d[clave];
    else if (igual.has(clave)) { valores[clave] = conPrefijo(clave); continue; }
    else if (rellenar) trad = rellenar(clave, idioma);
    else { errores.push(`${fichero}: ${idioma} · falta la traducción (t(), l. ${linea}): «${clave}»`); continue; }
    const malos = comprobar(clave, trad, idioma, { iguales: igual, t: true });
    if (malos.length) errores.push(...malos.map((m) => `${fichero}: ${m}`));
    else valores[clave] = conPrefijo(trad);
  }
  return { valores, errores };
}

/* Escribe js/<idioma>.js con window.CASAL_T = { … } (`valores`, de
   diccionarioJS()). t() de js/comun.js ya lo lee (001 §3.1.11). */
export function escribirJS(raiz, idioma, valores) {
  const texto = `/* js/${idioma}.js: el diccionario de t() en «${idioma}» (spec 004 §3.3, punto 12).\n`
    + `   Lo escribe construir.mjs con traducciones/${idioma}.json: no se edita a mano. */\n`
    + `window.CASAL_T = ${JSON.stringify(valores, null, 2)};\n`;
  fs.writeFileSync(path.join(raiz, 'js', `${idioma}.js`), texto);
}

/* PD-10: en una página de en/ o fr/, el <script defer> de js/<idioma>.js justo
   antes del de js/comun.js, para que t() tenga el diccionario al arrancar. La
   página tiene que cargar comun.js una vez: dos o ninguna, error. */
const RE_COMUN = /<script\b[^>]*\bsrc="[^"]*\bjs\/comun\.js(?:\?[^"]*)?"[^>]*>/gi;
export function ponerScriptIdioma(html, idioma, nombre = 'la página') {
  const comun = [...html.matchAll(RE_COMUN)];
  if (comun.length !== 1) throw new Error(`${nombre}: carga js/comun.js ${comun.length ? `${comun.length} veces` : 'ninguna vez'}; tiene que cargarlo una vez, con js/${idioma}.js justo antes (spec 004 PD-10)`);
  const i = comun[0].index;
  return `${html.slice(0, i)}<script defer src="{{raiz}}js/${idioma}.js"></script>\n${html.slice(i)}`;
}
