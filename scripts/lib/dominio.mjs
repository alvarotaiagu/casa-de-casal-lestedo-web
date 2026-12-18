/* La publicación en casadecasal.com (spec 005 §4, plan PD-4).
   datos/dominio.json dice cómo sale la web en su dominio:
     { "_nota": "…",
       "origen": "https://www.casadecasal.com",
       "ensayo": "https://ensayo.casadecasal.com",
       "idiomas": ["es", "en", "fr"],
       "https_condicion": "%{SERVER_PORT} !=443",
       "htaccess": { "omitir": [] },
       "conservar": [],
       "analitica": { "token": null } }
   Las claves que empiezan por «_» son notas. Esta librería lo carga y lo
   valida; la construcción (también la normal, CA-1) falla, y dice cuál, si:
     - origen o ensayo no son https://<host>, sin barra ni ruta detrás;
     - idiomas no empieza por "es", repite alguno, tiene uno que no existe o
       uno que no está activo en datos/idiomas.json (los activos, de
       scripts/lib/idiomas.mjs, spec 004);
     - https_condicion no es una de las tres de HTTPS_CONDICIONES;
     - htaccess.omitir tiene «reescritura» o un nombre que no es de un bloque
       de §3.3 (BLOQUES_HTACCESS);
     - una entrada de conservar no es una ruta de fichero que empieza por «/»,
       o no está en conservar/ (la carpeta del repo que se copia tal cual a
       la salida del dominio);
     - analitica.token no es null ni 32 caracteres hexadecimales;
     - falta una clave o sobra una que no es nota. */
import fs from 'node:fs';
import path from 'node:path';
import { CODIGOS, activos } from './idiomas.mjs';

const FICHERO = ['datos', 'dominio.json'];
export const CARPETA_CONSERVAR = 'conservar';

/* Los seis bloques del .htaccess del dominio, en su orden (§3.3). Solo
   «reescritura» no se puede omitir. */
export const BLOQUES_HTACCESS = ['basico', 'tipos', 'reescritura', 'seguridad', 'cache', 'compresion'];
const NO_SE_OMITE = 'reescritura';
/* La condición de «no es HTTPS» de la versión única (§3.1, D-030): la web va
   en Ionos, que documenta la del puerto (la primera, la de dominio.json). Si
   en el ensayo da bucle o no redirige, la segunda; la tercera, si Ionos pone
   un proxy delante. */
export const HTTPS_CONDICIONES = ['%{SERVER_PORT} !=443', '%{HTTPS} !=on', '%{HTTP:X-Forwarded-Proto} !=https'];

const CLAVES = ['origen', 'ensayo', 'idiomas', 'https_condicion', 'htaccess', 'conservar', 'analitica'];
const RE_ORIGEN = /^https:\/\/(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/;
const RE_TOKEN = /^[0-9a-f]{32}$/i;
const esObjeto = (o) => !!o && typeof o === 'object' && !Array.isArray(o);
const json = (x) => JSON.stringify(x);

/* Una entrada de conservar: «/» delante, sin «\», «?», «#», espacios, «//»,
   segmentos «.» o «..», ni ficheros ocultos, y sin barra final (es un
   fichero). */
function rutaConservar(r) {
  if (typeof r !== 'string' || !r.startsWith('/') || r.endsWith('/')) return false;
  if (/[\\?#\s]/.test(r) || r.includes('//')) return false;
  return r.slice(1).split('/').every((x) => x && !x.startsWith('.'));
}

/* Devuelve la lista de errores (vacía si está bien). `idiomas` es el de
   datos/idiomas.json ya cargado; si es null (no se pudo cargar, y ese error ya
   sale aparte), no se mira qué idiomas están activos. `raiz`, para buscar
   cada fichero de conservar en conservar/. */
export function validarDominio(d, idiomas = null, raiz = null) {
  if (!esObjeto(d)) return ['datos/dominio.json: tiene que ser un objeto'];
  const errores = [];
  for (const k of Object.keys(d)) if (!k.startsWith('_') && !CLAVES.includes(k)) errores.push(`sobra la clave «${k}» (las notas empiezan por «_»)`);
  for (const k of CLAVES) if (!(k in d)) errores.push(`falta «${k}»`);
  for (const k of ['origen', 'ensayo']) {
    if (k in d && (typeof d[k] !== 'string' || !RE_ORIGEN.test(d[k]))) errores.push(`${k} tiene que ser https://<host>, en minúsculas y sin barra ni ruta detrás (es ${json(d[k])})`);
  }
  if ('idiomas' in d) {
    const l = d.idiomas;
    if (!Array.isArray(l) || !l.length) errores.push(`idiomas tiene que ser una lista que empieza por "es" (es ${json(l)})`);
    else {
      if (l[0] !== 'es') errores.push(`idiomas tiene que empezar por "es" (es ${json(l)})`);
      const repetidos = [...new Set(l.filter((x, i) => l.indexOf(x) !== i))];
      if (repetidos.length) errores.push(`idiomas repite ${repetidos.map(json).join(', ')}`);
      for (const c of new Set(l)) {
        if (!CODIGOS.includes(c)) errores.push(`idiomas tiene ${json(c)}, que no es un idioma de la web (${CODIGOS.join(', ')})`);
        else if (idiomas && !activos(idiomas).includes(c)) errores.push(`idiomas tiene ${json(c)}, que no está activo en datos/idiomas.json (el dominio solo lleva idiomas activos)`);
      }
    }
  }
  if ('https_condicion' in d && !HTTPS_CONDICIONES.includes(d.https_condicion)) {
    errores.push(`https_condicion tiene que ser ${HTTPS_CONDICIONES.map(json).join(' o ')} (es ${json(d.https_condicion)})`);
  }
  if ('htaccess' in d) {
    const h = d.htaccess;
    if (!esObjeto(h) || !Array.isArray(h.omitir)) errores.push(`htaccess tiene que ser { "omitir": [ … ] } (es ${json(h)})`);
    else {
      for (const k of Object.keys(h)) if (k !== 'omitir' && !k.startsWith('_')) errores.push(`htaccess: sobra la clave «${k}»`);
      for (const b of h.omitir) {
        if (b === NO_SE_OMITE) errores.push(`htaccess.omitir no puede llevar «${NO_SE_OMITE}»: sin ella no hay redirecciones ni versión única (§3.3)`);
        else if (!BLOQUES_HTACCESS.includes(b)) errores.push(`htaccess.omitir tiene ${json(b)}, que no es un bloque del .htaccess (${BLOQUES_HTACCESS.filter((x) => x !== NO_SE_OMITE).join(', ')})`);
      }
    }
  }
  if ('conservar' in d) {
    if (!Array.isArray(d.conservar)) errores.push(`conservar tiene que ser una lista (es ${json(d.conservar)})`);
    else {
      for (const r of d.conservar) {
        if (!rutaConservar(r)) errores.push(`conservar: ${json(r)} no es una ruta de fichero que empieza por «/» (sin barra final, «..», ficheros ocultos ni espacios)`);
        else if (raiz) {
          const f = path.join(raiz, CARPETA_CONSERVAR, ...r.slice(1).split('/'));
          if (!fs.existsSync(f) || !fs.statSync(f).isFile()) errores.push(`conservar: ${json(r)} no está en ${CARPETA_CONSERVAR}/ (guárdalo en ${CARPETA_CONSERVAR}${r})`);
        }
      }
      const repetidos = [...new Set(d.conservar.filter((x, i) => d.conservar.indexOf(x) !== i))];
      if (repetidos.length) errores.push(`conservar repite ${repetidos.map(json).join(', ')}`);
    }
  }
  if ('analitica' in d) {
    const a = d.analitica;
    if (!esObjeto(a) || !('token' in a)) errores.push(`analitica tiene que ser { "token": null } o con un token (es ${json(a)})`);
    else if (a.token !== null && (typeof a.token !== 'string' || !RE_TOKEN.test(a.token))) {
      errores.push(`analitica.token tiene que ser null o 32 caracteres hexadecimales (tiene ${typeof a.token === 'string' ? `${[...a.token].length} caracteres` : json(a.token)})`);
    }
  }
  return errores.map((e) => 'datos/dominio.json: ' + e);
}

/* Lee y valida datos/dominio.json de `raiz`; lanza un error con todos los
   fallos juntos. `idiomas`, el de datos/idiomas.json ya cargado (o null). */
export function cargarDominio(raiz, idiomas = null) {
  let d;
  try { d = JSON.parse(fs.readFileSync(path.join(raiz, ...FICHERO), 'utf8')); } catch (e) { throw new Error(`datos/dominio.json: no se puede leer (${e.message})`); }
  const errores = validarDominio(d, idiomas, raiz);
  if (errores.length) throw new Error(errores.join('\n  - '));
  return d;
}
