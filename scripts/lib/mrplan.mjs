/* Datos del widget de Mr Plan (spec 003 §4, plan PD-4.2).
   datos/mrplan.json guarda en un solo sitio lo de D-001: el script del
   buscador y sus atributos, el de la cesta de confirmacion.html, el número
   de idioma de Mr Plan para cada <html lang>, las noches que propone sin
   fechas y cuánto se espera al widget antes de dar el mensaje de «no ha
   cargado». Esta librería:
     - lo carga y lo valida: falta una clave de §4, un script que no es una
       URL https, o `idiomas.es` distinto de 0; si no, falla la construcción;
     - escribe el <script type="application/json" id="datos-mrplan"> que lee
       js/mrplan.js (lo pone la directiva <!--datos:mrplan--> de
       construir.mjs, PD-4.2).
   Los atributos que cambian por visita (TEws_fecha_ini, TEws_n_noches,
   TEws_autoload, TEws_id_idioma, url_confirmacion) no van aquí: los pone
   js/mrplan.js (§3.3). */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ_REPO = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const FICHERO = ['datos', 'mrplan.json'];
const IDIOMAS = ['es', 'en', 'fr'];

/* Los dominios de Mr Plan y de lo que carga (RuralGest, YouTube): las pruebas
   (verificar.mjs, rendimiento.mjs) los cortan siempre y comparan con el hostname. */
export const RE_MRPLAN = /(^|\.)((mrplan\.(es|io))|ruralgest\.net|youtube\.com|youtube-nocookie\.com|youtu\.be|ytimg\.com)$/;

const esTexto = (s) => typeof s === 'string' && s.trim() !== '';
const esObjeto = (o) => !!o && typeof o === 'object' && !Array.isArray(o);
function esHttps(s) {
  if (!esTexto(s)) return false;
  try { return new URL(s).protocol === 'https:'; } catch { return false; }
}

/* ---------- validar ---------- */
export function validarMrplan(m) {
  const errores = [];
  if (!esObjeto(m)) return ['datos/mrplan.json: tiene que ser un objeto'];
  const b = m.buscador;
  if (!esObjeto(b)) errores.push('falta «buscador»');
  else {
    if (!esHttps(b.script)) errores.push('buscador.script: falta, o no es una URL https');
    for (const k of ['id', 'resultados']) if (!esTexto(b[k])) errores.push(`buscador.${k}: falta`);
    if (!esObjeto(b.atributos) || !Object.keys(b.atributos).length) errores.push('buscador.atributos: falta (los de su reservas.html, §4)');
    else for (const [k, v] of Object.entries(b.atributos)) if (typeof v !== 'string') errores.push(`buscador.atributos.${k} tiene que ser un texto`);
  }
  if (!esObjeto(m.confirmacion)) errores.push('falta «confirmacion»');
  else if (!esHttps(m.confirmacion.script)) errores.push('confirmacion.script: falta, o no es una URL https');
  if (!esObjeto(m.idiomas)) errores.push('falta «idiomas»');
  else {
    for (const l of IDIOMAS) if (!Number.isInteger(m.idiomas[l]) || m.idiomas[l] < 0) errores.push(`idiomas.${l}: falta, o no es un número entero`);
    // el castellano es el idioma 0 de Mr Plan (§3.1): otro número abriría el widget en otro idioma
    if (m.idiomas.es !== 0) errores.push(`idiomas.es tiene que ser 0 (es ${JSON.stringify(m.idiomas.es)})`);
  }
  if (!Number.isInteger(m.noches_por_defecto) || m.noches_por_defecto < 1) errores.push('noches_por_defecto: falta, o no es un número entero de 1 o más');
  if (!Number.isInteger(m.espera_ms) || m.espera_ms < 1) errores.push('espera_ms: falta, o no es un número entero de milisegundos');
  return errores.map((e) => (e.startsWith('datos/') ? e : 'datos/mrplan.json: ' + e));
}

export function cargarMrplan(raiz = RAIZ_REPO) {
  let m;
  try { m = JSON.parse(fs.readFileSync(path.join(raiz, ...FICHERO), 'utf8')); } catch (e) { throw new Error(`datos/mrplan.json: no se puede leer (${e.message})`); }
  const errores = validarMrplan(m);
  if (errores.length) throw new Error(errores.join('\n  - '));
  return m;
}

/* <script type="application/json" id="datos-mrplan"> sin las claves «_…» (comentarios). */
export function etiquetaMrplan(m) {
  const limpio = JSON.parse(JSON.stringify(m, (k, v) => (k.startsWith('_') ? undefined : v)));
  return `<script type="application/json" id="datos-mrplan">${JSON.stringify(limpio).replace(/</g, '\\u003c')}</script>`;
}
