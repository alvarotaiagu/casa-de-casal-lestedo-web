/* La recogida de claves de la web (spec 004 §3.3, puntos 4, 8 y 11; T07).
   Las claves que usa la web son las de las unidades de todas las fuentes (las
   del castellano, que son las mismas en todos los idiomas: la traducción va
   después de las directivas, §3.3, punto 2) y las de t() de js/*.js. Las usan:
     - construir.mjs: el estricto de t() y el aviso de las claves que sobran;
     - las pruebas y scripts/traducir.mjs (T10): qué hay que traducir y dónde.
   Exporta:
     clavesT(raiz?)     → [{ clave, fichero: 'js/comun.js', linea }], las de t()
                          de js/*.js salvo js/en.js y js/fr.js (generados, §3.3.12)
     unidadesDe(raiz?)  → { unidades: [{ clave, tipo, pagina, linea, … }], t: clavesT() }:
                          `node construir.mjs --claves` en esa carpeta (con su
                          propio construir.mjs), que monta cada fuente hasta las
                          directivas, saca sus unidades y no escribe nada
     clavesDe(raiz?)    → las claves, en orden y sin repetir (unidades y t())
   Ninguna llama a la red (CA-33). */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { literales } from '../cadenas.mjs';
import { OTROS } from './idiomas.mjs';

const RAIZ_REPO = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

export function clavesT(raiz = RAIZ_REPO) {
  const dir = path.join(raiz, 'js');
  const generados = new Set(OTROS.map((i) => `${i}.js`));
  const lista = [];
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.js') && !generados.has(x)).sort()) {
    const src = fs.readFileSync(path.join(dir, f), 'utf8').replace(/\r\n/g, '\n');
    // una plantilla con ${…} dentro de t() no es una clave: la para scripts/cadenas.mjs (001 CA-28)
    for (const l of literales(src)) if (l.enT && !(l.tipo === 'plantilla' && l.conHuecos)) lista.push({ clave: l.valor, fichero: `js/${f}`, linea: l.linea });
  }
  return lista;
}

export function unidadesDe(raiz = RAIZ_REPO) {
  const r = spawnSync(process.execPath, [path.join(raiz, 'construir.mjs'), '--claves'], { cwd: raiz, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(`construir.mjs --claves ha fallado en ${raiz}:\n${String(r.stderr || '') || String(r.stdout || '')}`);
  try {
    return JSON.parse(r.stdout);
  } catch (e) {
    throw new Error(`construir.mjs --claves no ha dado JSON (${e.message}):\n${String(r.stdout).slice(0, 500)}`);
  }
}

export function clavesDe(raiz = RAIZ_REPO) {
  const { unidades, t } = unidadesDe(raiz);
  return [...new Set([...unidades, ...t].map((u) => u.clave))];
}
