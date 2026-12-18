/* Las 404 de un registro de accesos de Apache (spec 005 §3.12 y §5, plan PD-11).
   Uso: node scripts/registro-404.mjs <fichero>
   Lee el registro en formato combinado («combined») y saca las rutas que
   respondieron 404, ordenadas por visitas (las de más primero), con su
   número. Es lo que se mira los días 1, 7, 14 y 28: una ruta con 3 o más
   visitas que fuera una página o un fichero del WordPress gana una 301 en
   datos/mapa-url.json con "spec": "005", si tiene destino equivalente.
   - Fuera el ruido de ataques (§5): wp-login.php, xmlrpc.php, .env, wp-admin/
     y los .php sueltos.
   - El registro lleva IP y navegadores de los visitantes: solo se imprime la
     ruta (sin lo que va detrás de «?») y el número de visitas; nada de IP,
     agentes, fechas ni referentes. No escribe nada en disco. El registro se
     baja a %USERPROFILE%\copias-clientes\casa-de-casal\registros\, se pasa
     por aquí y se borra en cuanto está hecho (§3.12).
   - El registro de Ionos (D-030) es el combinado con campos de más al final
     (el X-Forwarded-For): se aceptan y nunca se imprimen. Y viene en .gz
     (access.log.<semana>.gz): se descomprime en memoria, sin escribir nada.
   - Una línea que no es del formato combinado hace fallar todo, con su
     número de línea; no se pega la línea (llevaría una IP). Sale con 1 si
     falla y con 2 si falta el fichero. */
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import zlib from 'node:zlib';

const uso = 'Uso: node scripts/registro-404.mjs <fichero del registro de accesos>';
const fichero = process.argv[2];
if (!fichero || process.argv.length > 3) { console.error(uso); process.exit(2); }
if (!fs.existsSync(fichero) || !fs.statSync(fichero).isFile()) { console.error(`No encuentro el fichero ${fichero}.\n${uso}`); process.exit(2); }

/* Formato combinado de Apache:
   %h %l %u %t "%r" %>s %b "%{Referer}i" "%{User-Agent}i"
   Apache escapa las comillas y la barra invertida dentro de los campos entre
   comillas (\" y \\). Solo se guarda la petición y el estado. Detrás del
   agente puede haber más campos (Ionos añade el X-Forwarded-For): se
   aceptan sin leerlos. */
const CAMPO = String.raw`"((?:[^"\\]|\\.)*)"`;
const RE_COMBINADO = new RegExp(String.raw`^\S+ \S+ \S+ \[[^\]]+\] ${CAMPO} (\d{3}) (?:\d+|-) ${CAMPO} ${CAMPO}(?:\s.*)?$`);
// la petición: «GET /ruta HTTP/1.1»; otra cosa (basura de un escáner, «-») no es una visita
const RE_PETICION = /^[A-Z]+ (\/\S*)(?: HTTP\/\d(?:\.\d)?)?$/;

/* El campo de la petición tal cual lo escribe Apache: \" y \\ escapados, y
   los bytes que no son ASCII imprimible como \xhh. */
// (se trabaja en bytes: el texto pasa a latin1, se quitan los escapes y se vuelve a leer como UTF-8)
const sinEscapes = (campo) => Buffer.from(Buffer.from(campo, 'utf8').toString('latin1')
  .replace(/\\x([0-9a-f]{2})|\\(.)/gi, (m, h, c) => (h ? String.fromCharCode(parseInt(h, 16)) : c)), 'latin1').toString('utf8');
/* La ruta para contar: /ni%C3%B1os/ y /niños/ son la misma. Si al quitar
   los % sale algo raro (un %ZZ, un salto de línea), se queda como venía. */
function normal(ruta) {
  try { const d = decodeURIComponent(ruta); return /[\u0000-\u001f\u007f]/.test(d) ? ruta : d; } catch (e) { return ruta; }
}

/* El ruido de ataques de §5, sobre la ruta sin «?…»: wp-login.php, xmlrpc.php
   y cualquier .php suelto; un .env; lo que va dentro de wp-admin/. */
function esRuido(ruta) {
  const ultimo = ruta.split('/').pop();
  return /\.php$/i.test(ultimo)
    || /^\.env(\.|$)/i.test(ultimo)
    || /(^|\/)wp-admin(\/|$)/i.test(ruta);
}

const visitas = new Map();
let lineas = 0, cuatrocientos = 0, ruido = 0;
/* Un .gz se lee a través de gunzip, en memoria. Si no es un gzip de verdad,
   falla sin enseñar nada de dentro. */
let entrada = fs.createReadStream(fichero);
if (/\.gz$/i.test(fichero)) {
  const gunzip = zlib.createGunzip();
  gunzip.on('error', () => {
    console.error(`${path.basename(fichero)} acaba en .gz pero no se puede descomprimir: ¿está entero? Bájalo otra vez, o descomprímelo y pasa el fichero sin .gz.`);
    process.exit(1);
  });
  entrada = entrada.pipe(gunzip);
}
entrada.setEncoding('utf8');
const lector = readline.createInterface({ input: entrada, crlfDelay: Infinity });
for await (const linea of lector) {
  lineas++;
  if (!linea.trim()) continue;
  const m = RE_COMBINADO.exec(linea);
  if (!m) {
    lector.close();
    console.error(`La línea ${lineas} de ${path.basename(fichero)} no es del formato combinado de Apache (%h %l %u %t "%r" %>s %b "%{Referer}i" "%{User-Agent}i"), y no sigo: no sé leer este registro.\n`
      + 'No la copio aquí porque lleva la IP y el navegador de un visitante: ábrela tú. Si todo el registro tiene otro formato, apúntalo en P-17 (DECISIONES.md) y se adapta este script; si es solo esa línea (cortada, por ejemplo), bórrala y vuelve a pasarlo.');
    process.exit(1);
  }
  if (m[2] !== '404') continue;
  cuatrocientos++;
  const p = RE_PETICION.exec(sinEscapes(m[1]));
  if (!p) { ruido++; continue; }
  const ruta = normal(p[1].replace(/[?#].*$/, ''));
  if (esRuido(ruta)) { ruido++; continue; }
  visitas.set(ruta, (visitas.get(ruta) || 0) + 1);
}

const n = (x) => x.toLocaleString('es-ES');
const orden = [...visitas].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
console.log(`${path.basename(fichero)}: ${n(lineas)} líneas, ${n(cuatrocientos)} con 404 (${n(ruido)} de ruido de ataques, fuera).`);
if (!orden.length) { console.log('Ninguna ruta con 404 que mirar.'); process.exit(0); }
console.log(`Rutas con 404 (${n(orden.length)}), por visitas:`);
const ancho = String(orden[0][1]).length;
// C-66.3: lo que no se ve (ESC, NUL…) no llega a la consola; sale como \xhh
const visible = (ruta) => ruta.replace(/[\u0000-\u001f\u007f]/g, (c) => '\\x' + c.charCodeAt(0).toString(16).padStart(2, '0'));
for (const [ruta, k] of orden) console.log(`  ${String(k).padStart(ancho)}  ${visible(ruta)}`);
console.log('Las de 3 o más visitas que fueran del WordPress y tengan destino equivalente: una 301 en datos/mapa-url.json con "spec": "005" (§3.12). Después, borra el registro.');
