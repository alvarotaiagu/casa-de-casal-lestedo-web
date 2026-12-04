/* Ayuda para mantener el diccionario de traducciones/ (spec 004 §3.3, punto
   10; plan PD-9). No construye nada ni traduce nada: la traducción la escribe
   quien traduce (PD-14), y nada sale a la red (CA-33).
   Uso:
     node scripts/traducir.mjs --faltan <en|fr>
       Escribe traducciones/faltan-<idioma>.json (fuera de git) con las claves
       que faltan, cada una { "valor": "", "donde": [ … ] }, en el orden de la
       web. Si una clave que ya no usa nadie se parece mucho a la nueva (solo
       cambian la puntuación o los espacios, o como mucho 3 caracteres y el 10 %
       de la clave), su traducción vieja va de partida: "revisar: <vieja>".
       Mira también lo que ya hay en <idioma>.json con las comprobaciones de
       §3.3, punto 9 (y la description, de 70 a 160 caracteres, §3.4): lo que
       no pasa va al mismo fichero con su "valor" de ahora y "mal". Un "valor"
       ya escrito en un faltan-<idioma>.json anterior se conserva. Sale con 1
       si falta algo o algo está mal; con 0, nada que listar (y borra el
       fichero si estaba).
     node scripts/traducir.mjs --juntar <en|fr>
       Pasa a <idioma>.json las de faltan-<idioma>.json que tienen valor y
       pasan las comprobaciones. Las vacías y las que empiezan por «revisar:»
       se quedan en el fichero. Sale con 1 si alguna no pasa.
     node scripts/traducir.mjs --limpiar
       Quita de en.json y fr.json las claves que no usa ninguna unidad ni t().
       Un idioma inactivo no se toca (§3.3, punto 11; CA-31).
     node scripts/traducir.mjs --desde-visto-bueno <en|fr>
       Lista las claves nuevas o cambiadas desde el commit del visto bueno de
       datos/idiomas.json (§3.10): la lista para pasársela a Patricia.
   --juntar y --limpiar escriben <idioma>.json en un orden fijo (PD-9): por
   página, en el orden de datos/mapa-url.json, y dentro de cada página por
   aparición; después las claves de t(), por fichero; al final, las que no usa
   nadie, como estaban. Las claves salen de `construir.mjs --claves` de esta
   misma carpeta (scripts/lib/claves.mjs), las mismas que mira la
   construcción. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { unidadesDe } from './lib/claves.mjs';
import { cargarDiccionario, cargarIguales, cambiosDesde } from './lib/diccionario.mjs';
import { cargarIdiomas, OTROS } from './lib/idiomas.mjs';
import { comprobar } from './lib/unidades.mjs';
import { leerMapa } from './lib/mapa-url.mjs';

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const CARPETA = 'traducciones';
const REVISAR = 'revisar: ';
const DESCRIPCION = { min: 70, max: 160 };   // §3.4, como construir.mjs

const fichero = (nombre) => path.join(RAIZ, CARPETA, nombre);
const recorte = (s, n = 70) => (s.length > n ? s.slice(0, n) + '…' : s);
function escribirJSON(nombre, datos) {
  fs.mkdirSync(path.join(RAIZ, CARPETA), { recursive: true });
  fs.writeFileSync(fichero(nombre), JSON.stringify(datos, null, 2) + '\n');
}
// para la orden con un mensaje y un código de salida (lo recoge el try de abajo)
class Salida extends Error {
  constructor(mensaje, codigo) { super(mensaje); this.codigo = codigo; }
}
function salir(mensaje, codigo = 2) {
  throw new Salida(mensaje, codigo);
}

/* ---------- las claves de la web, en el orden de PD-9 ---------- */

// la salida castellana de una ruta del mapa: '/' → 'index.html', '/entorno/' → 'entorno/index.html'
const salidaDe = (ruta) => (ruta === '/' ? 'index.html' : ruta.endsWith('/') ? ruta.slice(1) + 'index.html' : ruta.slice(1));

/* Las claves de la web en orden, cada una con dónde sale y si es de t() o de
   una unidad (para comprobar() en su modo): Map clave → { donde: Set, t, unidad, description }. */
function clavesDeLaWeb() {
  const { unidades, t } = unidadesDe(RAIZ);
  const mapa = leerMapa(RAIZ).filter((e) => e && (e.accion === 'pagina' || e.accion === 'nueva'));
  const orden = new Map(mapa.map((e, i) => [salidaDe(e.ruta), i]));
  const rutaDe = new Map(mapa.map((e) => [salidaDe(e.ruta), e.ruta]));
  const posicion = (u) => (orden.has(u.pagina) ? orden.get(u.pagina) : orden.size);
  // sort es estable: dentro de cada página, por aparición
  const ordenadas = unidades.map((u, i) => ({ u, i })).sort((a, b) => posicion(a.u) - posicion(b.u) || a.i - b.i).map((x) => x.u);
  const claves = new Map();
  const de = (k) => {
    if (!claves.has(k)) claves.set(k, { donde: new Set(), t: false, unidad: false, description: false });
    return claves.get(k);
  };
  for (const u of ordenadas) {
    const c = de(u.clave);
    c.unidad = true;
    if (u.meta === 'description') c.description = true;
    const tipo = `${u.tipo}${u.atributo && u.tipo !== 'whatsapp' ? ` ${u.atributo}` : ''}${u.id ? ` ${u.id}` : ''}`;
    c.donde.add(`${rutaDe.get(u.pagina) || u.pagina} · ${tipo}`);
  }
  for (const x of t) {
    const c = de(x.clave);
    c.t = true;
    c.donde.add(`${x.fichero} · t(), l. ${x.linea}`);
  }
  return claves;
}

/* <idioma>.json en el orden de PD-9: las claves de la web, y detrás las que no
   usa nadie, en el orden en que estaban. */
function ordenar(dic, claves) {
  const salida = {};
  for (const k of claves.keys()) if (Object.hasOwn(dic, k)) salida[k] = dic[k];
  for (const [k, v] of Object.entries(dic)) if (!Object.hasOwn(salida, k)) salida[k] = v;
  return salida;
}

/* Lo que está mal en la traducción `trad` de la clave `k` (§3.3, punto 9; en
   la description, también su largo, §3.4). */
function motivos(k, trad, idioma, info, iguales) {
  const m = [];
  if (!info || info.unidad || !info.t) m.push(...comprobar(k, trad, idioma, { iguales }));
  if (info && info.t) m.push(...comprobar(k, trad, idioma, { iguales, t: true }).filter((x) => !m.includes(x)));
  if (info && info.description && typeof trad === 'string' && !trad.includes('{{')) {
    const n = [...trad].length;
    if (n < DESCRIPCION.min || n > DESCRIPCION.max) m.push(`${idioma} · «${recorte(k)}»: es una description y tiene ${n} caracteres; van de ${DESCRIPCION.min} a ${DESCRIPCION.max} (§3.4)`);
  }
  return m;
}

/* ---------- «se parece mucho» (PD-9) ---------- */

const sinPuntuacion = (s) => s.replace(/[\s\p{P}]/gu, '');
// distancia de edición, o Infinity si pasa de `tope`
function distancia(a, b, tope) {
  if (Math.abs(a.length - b.length) > tope) return Infinity;
  let previa = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const fila = [i];
    let minimo = i;
    for (let j = 1; j <= b.length; j++) {
      fila[j] = Math.min(previa[j] + 1, fila[j - 1] + 1, previa[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (fila[j] < minimo) minimo = fila[j];
    }
    if (minimo > tope) return Infinity;
    previa = fila;
  }
  return previa[b.length] <= tope ? previa[b.length] : Infinity;
}
/* De las claves que ya no usa nadie (`viejas`), la que más se parece a `k`, o
   null. Solo cambian la puntuación o los espacios (distancia 0 a efectos de
   elegir), o la distancia es ≤ 3 y ≤ 10 % de la clave. */
function parecida(k, viejas) {
  const tope = Math.min(3, Math.floor(k.length * 0.1));
  let mejor = null, d = Infinity;
  for (const v of viejas) {
    const dv = sinPuntuacion(v) === sinPuntuacion(k) ? 0 : distancia(k, v, tope);
    if (dv < d) { mejor = v; d = dv; }
  }
  return mejor;
}

/* ---------- las órdenes ---------- */

function idiomaDe(arg, orden) {
  if (!OTROS.includes(arg)) salir(`${orden} necesita el idioma: ${OTROS.join(' o ')} (es «${arg ?? ''}»)`);
  return arg;
}

function faltan(idioma) {
  const claves = clavesDeLaWeb();
  const dic = cargarDiccionario(idioma, RAIZ);
  const iguales = cargarIguales(RAIZ);
  const igual = new Set([...iguales.todos, ...(iguales[idioma] || [])]);
  const viejas = Object.keys(dic).filter((k) => !claves.has(k));
  const nombre = `faltan-${idioma}.json`;
  // lo que ya se hubiera escrito en un faltan anterior no se pierde
  let anterior = {};
  if (fs.existsSync(fichero(nombre))) try { anterior = JSON.parse(fs.readFileSync(fichero(nombre), 'utf8')); } catch (e) { salir(`${CARPETA}/${nombre}: no se puede leer (${e.message}); arréglalo o bórralo`); }
  const escrito = (k) => { const x = anterior[k]; const v = typeof x === 'string' ? x : x && typeof x.valor === 'string' ? x.valor : ''; return v; };
  const lista = {}, malas = [];
  let nFaltan = 0, nPropuestas = 0;
  for (const [k, info] of claves) {
    const donde = [...info.donde];
    if (Object.hasOwn(dic, k)) {
      const m = motivos(k, dic[k], idioma, info, igual);
      if (m.length) { lista[k] = { valor: escrito(k) || dic[k], donde, mal: m }; malas.push(...m); }
      continue;
    }
    if (igual.has(k)) continue;
    nFaltan++;
    let valor = escrito(k);
    if (!valor) {
      const p = parecida(k, viejas);
      if (p !== null) { valor = REVISAR + dic[p]; nPropuestas++; }
    }
    lista[k] = { valor, donde };
  }
  if (!nFaltan && !malas.length) {
    fs.rmSync(fichero(nombre), { force: true });
    console.log(`${idioma}: nada que traducir; las ${Object.keys(dic).length} traducciones de ${CARPETA}/${idioma}.json pasan las comprobaciones.`);
    return 0;
  }
  escribirJSON(nombre, {
    _nota: `Lo que falta en ${CARPETA}/${idioma}.json (node scripts/traducir.mjs --faltan ${idioma}). Escribe cada "valor" y pásalo con node scripts/traducir.mjs --juntar ${idioma}. Un valor que empieza por «${REVISAR.trim()}» es la traducción de una frase casi igual que ya no está: revísala y quita «${REVISAR.trim()}». No va a git.`,
    ...lista,
  });
  console.log(`${idioma}: ${nFaltan} ${nFaltan === 1 ? 'clave sin traducir' : 'claves sin traducir'}${nPropuestas ? ` (${nPropuestas} con una traducción vieja para revisar)` : ''} y ${malas.length} ${malas.length === 1 ? 'problema' : 'problemas'} en las que ya hay → ${CARPETA}/${nombre}`);
  if (malas.length) console.log(malas.map((m) => '  - ' + m).join('\n'));
  return 1;
}

function juntar(idioma) {
  const nombre = `faltan-${idioma}.json`;
  if (!fs.existsSync(fichero(nombre))) salir(`no hay ${CARPETA}/${nombre}: sácalo con node scripts/traducir.mjs --faltan ${idioma}`, 1);
  let lista;
  try { lista = JSON.parse(fs.readFileSync(fichero(nombre), 'utf8')); } catch (e) { salir(`${CARPETA}/${nombre}: no se puede leer (${e.message})`, 1); }
  const claves = clavesDeLaWeb();
  const dic = cargarDiccionario(idioma, RAIZ);
  const iguales = cargarIguales(RAIZ);
  const igual = new Set([...iguales.todos, ...(iguales[idioma] || [])]);
  const quedan = {}, malas = [];
  let nJuntadas = 0, nSinValor = 0, nRevisar = 0, nMal = 0;
  for (const [k, x] of Object.entries(lista)) {
    if (k.startsWith('_')) { quedan[k] = x; continue; }
    const valor = typeof x === 'string' ? x : x && typeof x.valor === 'string' ? x.valor : '';
    if (!valor.trim()) { nSinValor++; quedan[k] = x; continue; }
    if (valor.trim().toLowerCase().startsWith(REVISAR.trim())) { nRevisar++; quedan[k] = x; continue; }
    const m = motivos(k, valor, idioma, claves.get(k), igual);
    if (m.length) { nMal++; malas.push(...m); quedan[k] = typeof x === 'string' ? { valor, mal: m } : { ...x, mal: m }; continue; }
    dic[k] = valor;
    nJuntadas++;
  }
  escribirJSON(`${idioma}.json`, ordenar(dic, claves));
  const pendientes = Object.keys(quedan).filter((k) => !k.startsWith('_')).length;
  if (pendientes) escribirJSON(nombre, quedan);
  else fs.rmSync(fichero(nombre), { force: true });
  console.log(`${idioma}: ${nJuntadas} ${nJuntadas === 1 ? 'traducción pasada' : 'traducciones pasadas'} a ${CARPETA}/${idioma}.json`
    + (pendientes ? `; quedan ${pendientes} en ${CARPETA}/${nombre} (${nSinValor} sin valor, ${nRevisar} con «${REVISAR.trim()}» y ${nMal} que no pasan)` : ''));
  if (malas.length) { console.log(malas.map((m) => '  - ' + m).join('\n')); return 1; }
  return 0;
}

function limpiar() {
  const idiomas = cargarIdiomas(RAIZ);
  const claves = clavesDeLaWeb();
  for (const i of OTROS) {
    if (!fs.existsSync(fichero(`${i}.json`))) continue;
    if (idiomas[i].activo !== true) { console.log(`${i}: inactivo, ${CARPETA}/${i}.json no se toca (§3.3, punto 11)`); continue; }
    const dic = cargarDiccionario(i, RAIZ);
    const sobran = Object.keys(dic).filter((k) => !claves.has(k));
    for (const k of sobran) delete dic[k];
    escribirJSON(`${i}.json`, ordenar(dic, claves));
    console.log(`${i}: ${sobran.length ? `${sobran.length} ${sobran.length === 1 ? 'clave quitada' : 'claves quitadas'}:\n${sobran.map((k) => `  - «${k}»`).join('\n')}` : 'ninguna clave sobra'}`);
  }
  return 0;
}

function desdeVistoBueno(idioma) {
  const vb = cargarIdiomas(RAIZ)[idioma].visto_bueno;
  if (!vb) salir(`${idioma}: no tiene visto bueno en datos/idiomas.json; todo ${CARPETA}/${idioma}.json está por revisar (§3.10)`, 1);
  const { nuevas, cambiadas, antes, ahora } = cambiosDesde(RAIZ, idioma, vb.commit);
  const n = nuevas.length + cambiadas.length;
  console.log(`${idioma}: ${n} ${n === 1 ? 'clave nueva o cambiada' : 'claves nuevas o cambiadas'} desde el visto bueno del ${vb.fecha} (${vb.quien}, commit ${vb.commit.slice(0, 7)})`);
  for (const k of nuevas) console.log(`\nnueva · «${k}»\n  ${ahora[k]}`);
  for (const k of cambiadas) console.log(`\ncambiada · «${k}»\n  antes: ${antes[k]}\n  ahora: ${ahora[k]}`);
  return 0;
}

// process.exitCode y no process.exit(): con la salida por una tubería, exit() cortaría una lista larga
const [orden, arg] = process.argv.slice(2);
try {
  if (orden === '--faltan') process.exitCode = faltan(idiomaDe(arg, orden));
  else if (orden === '--juntar') process.exitCode = juntar(idiomaDe(arg, orden));
  else if (orden === '--limpiar') process.exitCode = limpiar();
  else if (orden === '--desde-visto-bueno') process.exitCode = desdeVistoBueno(idiomaDe(arg, orden));
  else salir('Uso: node scripts/traducir.mjs --faltan <en|fr> | --juntar <en|fr> | --limpiar | --desde-visto-bueno <en|fr>');
} catch (e) {
  console.error(e instanceof Salida ? e.message : `traducir.mjs: ${e.message}`);
  process.exitCode = e instanceof Salida ? e.codigo : 2;
}
