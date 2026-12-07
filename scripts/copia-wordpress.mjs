/* Comprueba la copia cifrada del WordPress sin enseñar su contenido (spec 005
   §3.13 y §5, plan PD-11).
   Uso: node scripts/copia-wordpress.mjs <carpeta>
   <carpeta> es la de las copias (%USERPROFILE%\copias-clientes\casa-de-casal\).
   Por cada .7z de la carpeta:
     1. comprueba que no se puede listar sin contraseña (los nombres van
        cifrados, 7z a -p -mhe=on): si se lista, falla sin pedir nada;
     2. lo lista con la contraseña, que pide el propio 7-Zip: dice cada
        fichero con su tamaño, y falla si alguno con contenido va sin cifrar;
     3. lee el volcado SQL (.sql o .sql.gz) como flujo, sin escribirlo en
        disco (7z x -so), otra vez con la contraseña, y dice el nombre de cada
        tabla y cuántas filas tiene. Solo cuenta CREATE TABLE y las filas de
        cada INSERT INTO: no imprime ninguna fila ni ningún valor.
   Falla si en la carpeta hay algún fichero que no es un .7z (sin cifrar: se
   mira antes de pedir la contraseña), si una copia no lleva el SQL o si en el
   volcado no están las tablas …posts y …options (con el mismo prefijo).
   La contraseña: este script nunca la ve. 7z se lanza sin -p (con -p y nada
   detrás, 7-Zip usa una contraseña vacía y no pregunta: C-64) y con la
   consola heredada, así que la pide 7-Zip, por teclado, cada vez que abre la
   copia (dos veces por .7z). Nada va en los argumentos ni en el entorno de 7z,
   y no se guarda. 7-Zip es el del PATH o el de C:\Program Files\7-Zip\ (no es
   una dependencia de la web). Sale con 0 si todo está bien, con 1 si algo
   falla y con 2 si falta la carpeta o 7-Zip. */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawn, spawnSync } from 'node:child_process';

const uso = 'Uso: node scripts/copia-wordpress.mjs <carpeta de la copia>';
const carpeta = process.argv[2];
if (!carpeta || process.argv.length > 3) { console.error(uso); process.exit(2); }
if (!fs.existsSync(carpeta) || !fs.statSync(carpeta).isDirectory()) { console.error(`No encuentro la carpeta ${carpeta}.\n${uso}`); process.exit(2); }

/* 7-Zip: el del PATH o el de Program Files (PD-11). */
const CANDIDATOS = ['7z', 'C:\\Program Files\\7-Zip\\7z.exe'];
const SIETE = CANDIDATOS.find((c) => { const r = spawnSync(c, ['i'], { stdio: 'ignore' }); return !r.error && r.status === 0; });
if (!SIETE) { console.error(`No encuentro 7-Zip: lo busco como «7z» en el PATH y en ${CANDIDATOS[1]}.`); process.exit(2); }

/* Un aviso por la salida de errores, escrito al momento (antes de que 7z se
   quede esperando): el «Enter password» de 7z no se ve, porque su salida va
   a este script (al listar) o no la escribe (con -so). */
const avisar = (texto) => fs.writeSync(2, texto + '\n');
// lo demás, también al momento, para que salga en orden con los avisos
const decir = (texto) => fs.writeSync(1, texto + '\n');
const tamano = (b) => (b < 1024 ? `${b} B` : b < 1024 ** 2 ? `${(b / 1024).toLocaleString('es-ES', { maximumFractionDigits: 1 })} KB`
  : b < 1024 ** 3 ? `${(b / 1024 ** 2).toLocaleString('es-ES', { maximumFractionDigits: 1 })} MB` : `${(b / 1024 ** 3).toLocaleString('es-ES', { maximumFractionDigits: 2 })} GB`);
const ultimaLinea = (t) => String(t || '').trim().split(/\r?\n/).filter(Boolean).pop() || '';
const fallos = [];

/* ---------- 0. la carpeta: nada sin cifrar ---------- */

function ficherosDe(dir) {
  return fs.readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((d) => d.isFile())
    .map((d) => path.relative(dir, path.join(d.parentPath ?? d.path, d.name)).split(path.sep).join('/'))
    .sort();
}
const todos = ficherosDe(carpeta);
const sinCifrar = todos.filter((f) => !/\.7z$/i.test(f));
if (sinCifrar.length) {
  console.error(`En la carpeta hay ${sinCifrar.length === 1 ? 'un fichero que no es' : `${sinCifrar.length} ficheros que no son`} un .7z, sin cifrar (§3.13: se borran en cuanto está hecho el .7z):\n`
    + sinCifrar.map((f) => `  - ${f}`).join('\n') + '\nBórralos (o mételos en la copia cifrada) y vuelve a pasarlo. No he abierto la copia.');
  process.exit(1);
}
const copias = todos;   // todos son .7z (lo de arriba); también los de subcarpetas se abren y se comprueban
if (!copias.length) { console.error(`En ${carpeta} no hay ningún .7z.`); process.exit(1); }

/* ---------- el volcado SQL: tablas y filas, sin guardar nada ---------- */

/* Cuenta, sobre el SQL que le llega a trozos, las tablas (CREATE TABLE) y las
   filas de cada una (cada tupla de los INSERT INTO … VALUES (…),(…)). Se salta
   las cadenas ('…', "…", con \ y comillas dobladas), los comentarios (-- …,
   # …, /* … *\/) y lo que va entre paréntesis; de cada sentencia solo mira su
   principio fuera de paréntesis, para saber qué es y de qué tabla. Nunca
   guarda un valor. */
function contadorSQL() {
  const tablas = new Map();
  let estado = 'sql';   // sql · comilla (') · doble (") · tilde (`) · linea (comentario) · bloque (/* */)
  let prof = 0, cabeza = '', tipo = null, tabla = null, enValores = false, ultimo = '', resto = '';
  const NOMBRE = String.raw`((?:\x60(?:[^\x60]|\x60\x60)+\x60|[\w$]+)(?:\s*\.\s*(?:\x60(?:[^\x60]|\x60\x60)+\x60|[\w$]+))?)`;
  const RE_CREATE = new RegExp(String.raw`^CREATE\s+(?:OR\s+REPLACE\s+)?(?:TEMPORARY\s+)?TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?${NOMBRE}`, 'i');
  const RE_INSERT = new RegExp(String.raw`^(?:INSERT|REPLACE)\s+(?:(?:LOW_PRIORITY|DELAYED|HIGH_PRIORITY|IGNORE)\s+)*(?:INTO\s+)?${NOMBRE}`, 'i');
  const limpio = (n) => { const ultimaParte = n.match(/(?:`(?:[^`]|``)+`|[\w$]+)$/)[0]; return ultimaParte.startsWith('`') ? ultimaParte.slice(1, -1).replace(/``/g, '`') : ultimaParte; };
  const decidir = () => {
    const c = cabeza.trim();
    let m;
    if ((m = RE_CREATE.exec(c))) { tipo = 'create'; tabla = limpio(m[1]); if (!tablas.has(tabla)) tablas.set(tabla, 0); }
    else if ((m = RE_INSERT.exec(c))) { tipo = 'insert'; tabla = limpio(m[1]); if (!tablas.has(tabla)) tablas.set(tabla, 0); }
    else tipo = 'otra';
  };
  const finSentencia = () => { if (tipo === null && cabeza.trim()) decidir(); cabeza = ''; tipo = null; tabla = null; enValores = false; ultimo = ''; };
  const anotar = (c) => { if (prof === 0 && !enValores && cabeza.length < 512) cabeza += c; };
  // procesa buf hasta donde hace falta mirar el carácter siguiente; con fin, hasta el final
  function procesar(buf, fin) {
    let i = 0;
    const hasta = fin ? buf.length : buf.length - 1;
    while (i < hasta) {
      const c = buf[i], s = buf[i + 1] ?? '';
      if (estado === 'linea') { if (c === '\n') estado = 'sql'; i++; continue; }
      if (estado === 'bloque') { if (c === '*' && s === '/') { estado = 'sql'; i += 2; } else i++; continue; }
      if (estado === 'comilla' || estado === 'doble') {
        const q = estado === 'comilla' ? "'" : '"';
        if (c === '\\') i += 2;
        else if (c === q && s === q) i += 2;
        else { if (c === q) estado = 'sql'; i++; }
        continue;
      }
      if (estado === 'tilde') {
        if (c === '`' && s === '`') { anotar('``'); i += 2; continue; }
        anotar(c);
        if (c === '`') estado = 'sql';
        i++;
        continue;
      }
      // fuera de cadenas y comentarios
      if (c === '-' && s === '-') { estado = 'linea'; i += 2; continue; }
      if (c === '#') { estado = 'linea'; i++; continue; }
      if (c === '/' && s === '*') { estado = 'bloque'; i += 2; continue; }
      if (c === "'" || c === '"') { estado = c === "'" ? 'comilla' : 'doble'; if (prof === 0) ultimo = c; i++; continue; }
      if (c === '`') { estado = 'tilde'; anotar(c); if (prof === 0) ultimo = c; i++; continue; }
      if (c === '(') {
        if (prof === 0) {
          if (tipo === null) decidir();
          if (tipo === 'insert' && (enValores ? ultimo === ',' : /\bVALUES?\s*$/i.test(cabeza))) { enValores = true; tablas.set(tabla, tablas.get(tabla) + 1); }
          anotar(c);
          ultimo = c;
        }
        prof++;
        i++;
        continue;
      }
      if (c === ')') { if (prof > 0) prof--; if (prof === 0) { anotar(c); ultimo = c; } i++; continue; }
      if (c === ';' && prof === 0) { finSentencia(); i++; continue; }
      if (prof === 0) { anotar(c); if (!/\s/.test(c)) ultimo = c; }
      i++;
    }
    return buf.slice(i);
  }
  return {
    trozo(t) { resto = procesar(resto + t, false); },
    fin() { procesar(resto, true); resto = ''; finSentencia(); return tablas; },
  };
}

/* ---------- 7-Zip ---------- */

/* Los ficheros de `copia` según 7z l -slt: [{ ruta, tamano, cifrado, carpeta }].
   Con la consola heredada para la contraseña; lo que escribe 7z va a este
   script, que solo se queda con la lista. */
function listar(copia, nombre) {
  avisar(`\n7-Zip pide la contraseña de ${nombre}, para listarla (no se ve al escribirla y no se guarda):`);
  const r = spawnSync(SIETE, ['l', '-slt', '-sccUTF-8', '--', copia], { stdio: ['inherit', 'pipe', 'pipe'], encoding: 'utf8', maxBuffer: 1024 ** 3 });
  if (r.error) throw new Error(`${nombre}: 7-Zip no arranca (${r.error.code || r.error.message})`);
  if (r.status !== 0) throw new Error(`${nombre}: 7-Zip no la abre (${ultimaLinea(r.stderr) || `sale con ${r.status}`}). ¿La contraseña es la buena? ¿Está entera?`);
  const lista = r.stdout.split(/\r?\n-{10,}\r?\n/).slice(1).join('\n');
  const entradas = [];
  for (const bloque of lista.split(/\r?\n\r?\n/)) {
    const d = {};
    for (const l of bloque.split(/\r?\n/)) { const k = l.indexOf(' = '); if (k > 0) d[l.slice(0, k)] = l.slice(k + 3); }
    if (!('Path' in d)) continue;
    entradas.push({ ruta: d.Path.split('\\').join('/'), original: d.Path, tamano: Number(d.Size) || 0, cifrado: d.Encrypted === '+', carpeta: d.Folder === '+' || /^D/.test(d.Attributes || '') });
  }
  return entradas;
}

/* Las tablas y filas del volcado `entrada` de `copia`, leído con 7z x -so
   (sin escribirlo en disco). Si es .sql.gz, se descomprime en memoria. */
function contarTablas(copia, nombre, entrada) {
  avisar(`\n7-Zip pide la contraseña de ${nombre}, para contar las filas de ${entrada.ruta} (no se ve al escribirla y no se guarda):`);
  return new Promise((resolver, rechazar) => {
    const z = spawn(SIETE, ['x', '-so', '-sccUTF-8', '--', copia, entrada.original], { stdio: ['inherit', 'pipe', 'pipe'] });
    const contador = contadorSQL();
    let errores = '';
    z.stderr.setEncoding('utf8');
    z.stderr.on('data', (t) => { errores += t; if (errores.length > 64 * 1024) errores = errores.slice(-64 * 1024); });
    let flujo = z.stdout;
    let salio = null, leido = false, errorGz = null, entrados = 0;
    z.stdout.on('data', (t) => { entrados += t.length; });
    if (/\.gz$/i.test(entrada.ruta)) {
      flujo = z.stdout.pipe(zlib.createGunzip());
      flujo.on('error', (e) => {
        errorGz = e;
        // sin nada de 7z, el fallo es de 7z (contraseña mala): se espera a que salga y se dice eso
        if (entrados === 0) { leido = true; acabar(); return; }
        z.kill();
        rechazar(new Error(`${entrada.ruta}: no se descomprime (${e.message})`));
      });
    }
    flujo.setEncoding('utf8');
    flujo.on('data', (t) => contador.trozo(t));
    const acabar = () => {
      if (salio === null || !leido) return;
      if (salio !== 0) rechazar(new Error(`${nombre}: 7-Zip no saca ${entrada.ruta} (${ultimaLinea(errores) || `sale con ${salio}`}). ¿La contraseña es la buena?`));
      else if (errorGz) rechazar(new Error(`${entrada.ruta}: no se descomprime (${errorGz.message})`));
      else resolver(contador.fin());
    };
    flujo.on('end', () => { leido = true; acabar(); });
    z.on('error', (e) => rechazar(new Error(`${nombre}: 7-Zip no arranca (${e.code || e.message})`)));
    z.on('close', (codigo) => { salio = codigo; if (codigo !== 0) leido = true; acabar(); });
  });
}

/* ---------- cada copia ---------- */

const n = (x) => x.toLocaleString('es-ES');
decir(`Copias en ${path.resolve(carpeta)}: ${copias.join(', ')}`);
for (const nombre of copias) {
  const copia = path.resolve(carpeta, nombre);
  try {
    // 1. sin contraseña no se tiene que poder listar (-mhe=on): se mira sin pedirla, con la entrada cerrada
    const sonda = spawnSync(SIETE, ['l', '-slt', '--', copia], { stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8', timeout: 120000, maxBuffer: 1024 ** 3 });
    if (sonda.status === 0) { fallos.push(`${nombre}: se lista sin contraseña, así que los nombres de dentro no van cifrados (o no lleva contraseña). Rehazla con 7z a -p -mhe=on (§3.13).`); continue; }
    if (sonda.status === 2 && /can ?not open the file as archive|is not archive/i.test(sonda.stderr)) { fallos.push(`${nombre}: 7-Zip dice que no es un .7z (${ultimaLinea(sonda.stderr)}).`); continue; }
    // 2. la lista, con la contraseña
    const entradas = listar(copia, nombre);
    const ficheros = entradas.filter((e) => !e.carpeta).sort((a, b) => (a.ruta < b.ruta ? -1 : a.ruta > b.ruta ? 1 : 0));
    const total = ficheros.reduce((s, e) => s + e.tamano, 0);
    decir(`\n${nombre} · ${n(ficheros.length)} ${ficheros.length === 1 ? 'fichero' : 'ficheros'}, ${tamano(total)} sin comprimir:`);
    const ancho = ficheros.reduce((m, e) => Math.max(m, tamano(e.tamano).length), 1);   // un WordPress tiene miles: sin «...»
    decir(ficheros.map((e) => `  ${tamano(e.tamano).padStart(ancho)}  ${e.ruta}`).join('\n'));
    // un fichero vacío no tiene nada que cifrar: 7-Zip lo marca sin cifrar
    const claros = ficheros.filter((e) => !e.cifrado && e.tamano > 0);
    if (claros.length) fallos.push(`${nombre}: ${claros.length === 1 ? 'un fichero va' : `${claros.length} ficheros van`} sin cifrar dentro de la copia (${claros.slice(0, 5).map((e) => e.ruta).join(', ')}${claros.length > 5 ? '…' : ''}). Rehazla con 7z a -p -mhe=on (§3.13).`);
    // 3. el volcado SQL
    const sqls = ficheros.filter((e) => /\.sql(\.gz)?$/i.test(e.ruta));
    if (!sqls.length) { fallos.push(`${nombre}: no lleva el volcado SQL de la base de datos (un .sql o .sql.gz): la copia son los ficheros del WordPress y el SQL (§3.13).`); continue; }
    const tablas = new Map();
    for (const sql of sqls) {
      const deEste = await contarTablas(copia, nombre, sql);
      decir(`\n${sql.ruta} · ${n(deEste.size)} ${deEste.size === 1 ? 'tabla' : 'tablas'} (filas):`);
      const anchoT = Math.max(...[...deEste.keys()].map((t) => t.length), 1);
      for (const [t, filas] of deEste) {
        decir(`  ${t.padEnd(anchoT)}  ${n(filas)} ${filas === 1 ? 'fila' : 'filas'}`);
        tablas.set(t, (tablas.get(t) || 0) + filas);
      }
    }
    // …posts y …options, con el mismo prefijo (wp_posts y wp_options, o el que use)
    const prefijos = [...tablas.keys()].filter((t) => t.endsWith('posts')).map((t) => t.slice(0, -'posts'.length));
    if (!prefijos.some((p) => tablas.has(p + 'options'))) {
      fallos.push(`${nombre}: en el volcado no están las tablas …posts y …options del WordPress (con el mismo prefijo, como wp_posts y wp_options). ¿Es el volcado de su base de datos, y está entero?`);
    }
  } catch (e) {
    fallos.push(e.message);
  }
}

if (fallos.length) {
  avisar(`\nLa copia no está bien:\n` + fallos.map((f) => `  - ${f}`).join('\n'));
  process.exit(1);
}
decir(`\nBien: ${copias.length === 1 ? 'la copia se abre' : `las ${copias.length} copias se abren`} con la contraseña, va cifrada (también los nombres), lleva el volcado SQL con …posts y …options, y en la carpeta no queda nada sin cifrar.`);
