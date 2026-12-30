/* Verificación de la web de Casa de Casal (Playwright, bajando con la rueda).
   Uso: node verificar.mjs [--capturas] [--final] [--solo 5,12]
        node verificar.mjs --estaticas
        node verificar.mjs --publicar [base]
        node verificar.mjs --dominio [--ensayo] [--carpeta <dir>]
        node verificar.mjs --en-vivo <origen> [--dos-saltos-http]
   --capturas → capturas en ./pruebas/
   --final    → cada PENDIENTE (criterio de una spec aún sin comprobar) cuenta como fallo
   --solo     → solo esas secciones del navegador (los números que se imprimen),
                para no repetir la pasada entera al arreglar una; la 0, la de los
                archivos, va siempre. La pasada buena es la entera.
   --estaticas → solo la sección 0 (archivos y comprobaciones estáticas), sin
                abrir el navegador: para ir arreglando sin cargar la CPU.
   Las páginas salen de datos/mapa-url.json (spec 002 CA-20): las «pagina» y
   «nueva» construidas, y el 404. Se recorren con la rueda hasta el pie una
   sola vez, sin prefijo (sección 15); con el prefijo del escaparate solo se
   piden con sus recursos y se miran los estados (sección 9, spec 002 §9).
   --publicar → sin navegador: la pasada antes de mandar commits al escaparate
                (spec 001 §8 y §9, plan PD-9). Mira los commits desde `base`
                (por defecto escaparate/master) hasta HEAD. Avisa, sin fallar,
                del material pendiente (spec 002 §9): bloques data-pendiente="P-xx"
                y fotos p28 de los HTML construidos. Falla si git tiene un
                fichero de credenciales de SFTP o FTP (spec 005 §3.7):
                .vscode/sftp.json, sftp-config.json, .ftpconfig, *.ppk, *.pem o .env.
   --dominio  → sin navegador: la pasada del día de publicar en casadecasal.com,
                en el escaparate y después de «node construir.mjs --dominio»
                (spec 005 §5). Mira la carpeta que se sube: dominio/, ensayo/ con
                --ensayo, o la de --carpeta <dir> (pruebas), con su
                <carpeta>-version.txt al lado. Falla, y dice qué, si la carpeta no
                es de este commit o de este modo, si queda material pendiente
                (data-pendiente o fotos p28), si un legal dice «PENDIENTE», si un
                idioma de la salida no tiene visto bueno (spec 004 §3.10), o si
                fallan la lista blanca, las referencias, el noindex, la canonical,
                og:url, los hreflang, sitemap.xml, robots.txt, el .htaccess, los
                hosts de Google Fonts y de los CDN o la analítica (los ocho puntos
                de §5). Con visto bueno, avisa de las claves nuevas o cambiadas
                desde su commit; si ese commit no está en el repo (es del taller),
                avisa de que se mire en el taller con
                «node scripts/traducir.mjs --desde-visto-bueno <idioma>».
   --ensayo   → con --dominio: la salida del ensayo (ensayo.casadecasal.com). El
                material pendiente, «PENDIENTE» y el visto bueno son avisos.
   --en-vivo <origen> → sin navegador: la web ya subida (spec 005 §5), solo con el
                origen o el ensayo de datos/dominio.json. Espera lo de la última
                subida guardada en subidas/ (o subidas-ensayo/), no la dominio/
                local; sin ninguna, sale con 2. Hace las diez comprobaciones de
                scripts/lib/en-vivo.mjs (páginas, redirecciones, versión única,
                404, cabeceras, tipos, sitemap, confirmacion.html, Let's Encrypt
                y certificado) y cinco ficheros al azar con su sha256. Una
                petición cada vez, 200 ms entre ellas, agente verificar-casadecasal
                y sin cookies. Saca una tabla comprobación · resultado y sale con 1
                si algo falla; un certificado de 21 días o menos es aviso.
   --dos-saltos-http → con --en-vivo: desde http:// valen dos saltos (el de la
                capa de delante y el del .htaccess, §3.9 paso 5), siempre con 301.
   Reglas de Playwright (../CLAUDE.md, CA-24): un navegador, cerrado en
   finally; escala 1; movimiento reducido salvo donde se prueba el
   movimiento; el 3D del Pico no se pinta (Three.js no se descarga). */
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { ficherosFueraDeSitio, enlacesADocumentos } from './scripts/lib/documentos.mjs';
import { zonasVacias } from './scripts/lib/habitaciones.mjs';
import { pendientesDeLaWeb, lineasPendientes, pendientesDe, fotosP28 } from './scripts/lib/pendientes.mjs';
import { leerMapa, estaConstruida, redirecciones } from './scripts/lib/mapa-url.mjs';
import { RE_MRPLAN } from './scripts/lib/mrplan.mjs';
import { cargarIdiomas, OTROS, activos, rutaEn, RUTAS_JS } from './scripts/lib/idiomas.mjs';
import { cargarDiccionario, cambiosDesde } from './scripts/lib/diccionario.mjs';
import { clavesDe } from './scripts/lib/claves.mjs';
import { cargarDominio, BLOQUES_HTACCESS } from './scripts/lib/dominio.mjs';
import { ficherosDe, leerVersion, paginasDeLaSalida, fotosNombradas, fueraDeLaListaBlanca, referenciasRotas, comprobarHtml, esIndexable, direccionDe, textoSitemap, textoRobots } from './scripts/lib/salida-dominio.mjs';
import { textoHtaccessDominio } from './scripts/lib/htaccess-dominio.mjs';
import { comprobarEnVivo, ultimaSubida, idiomasDeLaSubida } from './scripts/lib/en-vivo.mjs';
import tls from 'node:tls';

const RAIZ = path.dirname(fileURLToPath(import.meta.url));

/* ================= --dominio: la salida del dominio (o del ensayo), sin navegador ================= */
/* Spec 005 §5 (y 002 §9, 004 §3.10): mira la carpeta que se sube, no la
   construcción normal. dominio/, ensayo/ con --ensayo, o la de --carpeta
   <dir> (pruebas), con su <carpeta>-version.txt al lado. Los puntos:
     1. la carpeta existe y es de este commit, de este modo, de este origen y
        con estos idiomas (si no, nada más se mira);
     2. ningún legal dice «PENDIENTE» (P-05, P-49);
     3. la lista blanca y que toda referencia resuelve (§3.2);
     4. noindex solo en las excepciones (en el ensayo, en todas); una sola
        canonical, la suya, y og:url igual; hreflang absolutos, recíprocos, con
        x-default a la castellana y solo de los idiomas de la salida;
     5. sitemap.xml con exactamente las indexables, y robots.txt el de §3.2;
     6. el .htaccess con sus bloques en orden y una regla por cada 301 o 302
        del mapa, con destino absoluto al origen;
     7. ningún HTML, CSS ni JS nombra los hosts de CA-10;
     8. la analítica donde dice §3.5, con el token de datos/dominio.json, o en
        ningún sitio si es null (en el ensayo, nunca).
   Además, lo que ya miraba: el material pendiente (002 §9: data-pendiente y
   fotos p28) y el visto bueno de cada idioma de la salida (004 §3.10). Con
   --ensayo, el material pendiente, «PENDIENTE» y el visto bueno son avisos.
   Las comprobaciones de la construcción se reutilizan de salida-dominio.mjs y
   htaccess-dominio.mjs: lo que se mira es lo mismo que construir.mjs exige. */
if (process.argv.includes('--dominio')) {
  const ENSAYO = process.argv.includes('--ensayo');
  const modo = ENSAYO ? 'ensayo' : 'dominio';
  const construye = `node construir.mjs --dominio${ENSAYO ? ' --ensayo' : ''}`;
  let carpeta = path.join(RAIZ, modo);
  if (process.argv.includes('--carpeta')) {
    const v = process.argv[process.argv.indexOf('--carpeta') + 1];
    if (!v || v.startsWith('--')) { console.error('--carpeta necesita la carpeta de la salida: --carpeta <dir>'); process.exit(2); }
    carpeta = path.resolve(v);
  }
  const nombre = path.relative(RAIZ, carpeta).split(path.sep).join('/') || '.';
  const ficheroVersion = carpeta + '-version.txt';
  let idiomasJson, dominio, mapa;
  try { idiomasJson = cargarIdiomas(RAIZ); dominio = cargarDominio(RAIZ, idiomasJson); mapa = leerMapa(RAIZ); }
  catch (e) { console.error('--dominio: ' + e.message); process.exit(2); }
  const origen = ENSAYO ? dominio.ensayo : dominio.origen;
  const fallos = [], avisos = [];
  const fallo = (p, m) => fallos.push({ p, m });
  const fallaOAvisa = (p, m) => (ENSAYO ? avisos.push(`${p} · ${m} (en el ensayo, aviso)`) : fallo(p, m));
  const acabar = (m) => { console.log(`  FALLO  1 · ${m}`); console.log(`\n--dominio: ${nombre} no se puede mirar. No se publica en casadecasal.com.`); process.exit(1); };

  // 1. la carpeta y su *-version.txt: de este commit, modo, origen e idiomas
  if (!fs.existsSync(carpeta) || !fs.statSync(carpeta).isDirectory()) acabar(`${nombre}/ no existe: haz antes ${construye}`);
  if (!fs.existsSync(ficheroVersion)) acabar(`falta ${path.basename(ficheroVersion)} junto a ${nombre}/: haz antes ${construye}`);
  const version = leerVersion(fs.readFileSync(ficheroVersion, 'utf8'));
  let head = '(sin git)';
  try { head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: RAIZ, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim(); } catch (e) { /* se queda así, como commitDe de salida-dominio.mjs */ }
  const idiomasPedidos = ENSAYO ? activos(idiomasJson) : dominio.idiomas;
  if (version.modo !== modo) acabar(`${nombre}/ es del modo ${version.modo || '(ninguno)'} y aquí se mira el modo ${modo}${ENSAYO ? '' : ' (el ensayo se mira con --ensayo)'}: haz antes ${construye}`);
  if (version.commit !== head) acabar(`${nombre}/ es del commit ${String(version.commit).slice(0, 7)} y el actual es ${head.slice(0, 7)}: haz antes ${construye}`);
  if (version.origen !== origen) acabar(`${nombre}/ es para ${version.origen} y datos/dominio.json dice ${origen}: haz antes ${construye}`);
  if (version.idiomas.join(' ') !== idiomasPedidos.join(' ')) acabar(`${nombre}/ lleva los idiomas ${version.idiomas.join(', ')} y tocan ${idiomasPedidos.join(', ')}: haz antes ${construye}`);
  const idiomas = version.idiomas;

  const todos = ficherosDe(carpeta);
  const hay = new Set(todos);
  const textoDe = (f) => fs.readFileSync(path.join(carpeta, ...f.split('/')), 'utf8');
  const html = todos.filter((f) => f.endsWith('.html'));
  const deLaWeb = todos.filter((f) => /\.(html|css|js)$/.test(f));
  const paginas = paginasDeLaSalida(RAIZ, idiomas, mapa);
  const lineaDe = (t, i) => t.slice(0, i).split('\n').length;
  const sinScripts = (t) => t.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, '').replace(/<!--[\s\S]*?-->/g, '');
  const fichero = (ruta) => (ruta.endsWith('/') ? ruta.slice(1) + 'index.html' : ruta.slice(1));

  // material pendiente (002 §9): data-pendiente y fotos p28, en lo que se sube
  let p28;
  try { p28 = fotosP28(RAIZ); } catch (e) { console.error('--dominio: img/fotos/fotos.json no se puede leer (' + e.message + ')'); process.exit(2); }
  const pendientes = [];
  for (const f of html) { const l = pendientesDe(textoDe(f), p28); if (l.length) pendientes.push({ rel: f, pendientes: l }); }
  for (const l of lineasPendientes(pendientes)) fallaOAvisa('002', l);
  const fotosP28Dentro = new Map();
  for (const f of todos.filter((x) => x.startsWith('img/fotos/'))) {
    const n = path.posix.basename(f).replace(/\.[a-z0-9]+$/i, '').replace(/-\d+$/, '');
    if (p28.has(n)) fotosP28Dentro.set(n, (fotosP28Dentro.get(n) || 0) + 1);
  }
  for (const [n, k] of fotosP28Dentro) fallaOAvisa('002', `la foto «${n}» es p28 (P-28: puede ser de otra web) y está en la salida (${k} ${k === 1 ? 'fichero' : 'ficheros'})`);

  // 2. «PENDIENTE» en un legal (los legales: <main class="legal">)
  for (const f of html) {
    const t = textoDe(f);
    if (!/<main\b[^>]*\bclass\s*=\s*["'][^"']*\blegal\b/i.test(t)) continue;
    const visible = sinScripts(t);
    const i = visible.indexOf('PENDIENTE');
    if (i >= 0) fallaOAvisa('2', `${f}: un legal con «PENDIENTE» («${visible.slice(i, i + 70).replace(/<[^>]+>/g, '').split('\n')[0].trim()}…»; P-05, P-49)`);
  }

  // 3. la lista blanca, las fotos que nombra y que toda referencia resuelve (§3.2, puntos 4 y 9)
  const faltan = [];
  const fotos = fotosNombradas(carpeta, path.join(carpeta, 'img', 'fotos'), faltan);
  for (const p of [...paginas].sort()) if (!hay.has(p)) fallo('3', `${p}: es una página de la salida y no está`);
  for (const m of fueraDeLaListaBlanca(carpeta, { paginas, conservar: dominio.conservar, fotos })) fallo('3', m);
  for (const n of faltan) fallo('3', `img/fotos/${n}: la salida la nombra y no está`);
  for (const m of referenciasRotas(carpeta)) fallo('3', m);

  // 4. noindex, canonical, og:url y hreflang; 5 (en parte): el sitemap con las indexables
  let deHtml = [];
  try { deHtml = comprobarHtml({ carpeta, paginas, origen, ensayo: ENSAYO }); }
  catch (e) { deHtml = [`no se puede mirar (${e.code === 'ENOENT' ? 'falta ' + path.basename(e.path || '') : e.message})`]; }
  for (const m of deHtml) fallo(m.startsWith('sitemap.xml') ? '5' : '4', m);
  const hreflangs = new Map();
  for (const f of [...paginas].filter((x) => hay.has(x)).sort()) {
    const cabeza = textoDe(f).split('</head>')[0];
    const ogUrl = [...cabeza.matchAll(/<meta\b[^>]*\bproperty\s*=\s*["']?og:url\b[^>]*>/gi)].map((m) => (/\bcontent="([^"]*)"/.exec(m[0]) || [])[1]);
    if (esIndexable(f)) {
      if (ogUrl.length !== 1 || ogUrl[0].replace(/&amp;/g, '&') !== direccionDe(origen, f)) fallo('4', `${f}: tiene que llevar un og:url igual a su canonical (${direccionDe(origen, f)}) y lleva ${ogUrl.length ? ogUrl.join(', ') : 'ninguno'}`);
    } else if (ogUrl.length) fallo('4', `${f}: no es indexable y lleva og:url`);
    const h = new Map();
    for (const m of cabeza.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]*)">/g)) h.set(m[1], m[2].replace(/&amp;/g, '&'));
    if (h.size) hreflangs.set(f, h);
  }
  for (const [f, h] of hreflangs) {
    const yo = direccionDe(origen, f);
    for (const lang of h.keys()) if (lang !== 'x-default' && !idiomas.includes(lang)) fallo('4', `${f}: hreflang="${lang}", que no es un idioma de la salida (${idiomas.join(', ')})`);
    for (const i of idiomas) if (!h.has(i)) fallo('4', `${f}: le falta el hreflang="${i}"`);
    if (!h.has('x-default') || h.get('x-default') !== h.get('es')) fallo('4', `${f}: el hreflang="x-default" tiene que ir a la castellana (${h.get('es') || 'ninguna'}) y va a ${h.get('x-default') || 'ninguna'}`);
    if (![...h.values()].includes(yo)) fallo('4', `${f}: sus hreflang no la nombran a ella (${yo})`);
    for (const [lang, href] of h) {
      if (lang === 'x-default' || !href.startsWith(origen + '/')) continue;   // el absoluto ya lo mira comprobarHtml
      const otra = fichero(new URL(href).pathname);
      if (otra !== f && hay.has(otra) && ![...(hreflangs.get(otra) || new Map()).values()].includes(yo)) fallo('4', `${f}: hreflang="${lang}" va a ${otra}, que no le devuelve el enlace (no son recíprocos)`);
    }
  }
  for (const i of OTROS.filter((x) => !idiomas.includes(x))) if (fs.existsSync(path.join(carpeta, i))) fallo('4', `${i}/: el idioma «${i}» no es de la salida y tiene carpeta`);

  // 5. sitemap.xml y robots.txt, tal cual los escribe la salida
  if (ENSAYO) { if (hay.has('sitemap.xml')) fallo('5', 'sitemap.xml: el ensayo no lleva sitemap (§3.2)'); }
  else if (!hay.has('sitemap.xml')) fallo('5', 'sitemap.xml: no está');
  else if (textoDe('sitemap.xml') !== textoSitemap({ origen, idiomas, mapa, paginas })) fallo('5', 'sitemap.xml: no es el que sale de datos/mapa-url.json para estos idiomas (XML con exactamente las indexables, en su orden)');
  if (!hay.has('robots.txt')) fallo('5', 'robots.txt: no está');
  else if (textoDe('robots.txt') !== textoRobots({ origen, ensayo: ENSAYO })) fallo('5', `robots.txt: no es el de §3.2, punto 7${ENSAYO ? ' (el del ensayo: sin Disallow y sin Sitemap)' : ''}`);

  // 6. el .htaccess: los bloques en su orden y la regla de cada redirección del mapa
  if (!hay.has('.htaccess')) fallo('6', '.htaccess: no está (¿el cliente de SFTP no copia los ficheros ocultos?)');
  else {
    const ht = textoDe('.htaccess');
    const omitir = dominio.htaccess.omitir;
    const bloques = [...ht.matchAll(/^# bloque: (\S+)\s*$/gm)].map((m) => m[1]);
    const quiere = BLOQUES_HTACCESS.filter((b) => !omitir.includes(b));
    if (bloques.join(' ') !== quiere.join(' ')) fallo('6', `.htaccess: los bloques son «${bloques.join(', ')}» y tienen que ser «${quiere.join(', ')}», en ese orden (§3.3, sin los de htaccess.omitir)`);
    // las reglas sin RewriteCond, en orden: la primera que casa con la ruta es la que manda (Apache)
    const reglas = [];
    let conCondicion = false;
    for (const l of ht.split(/\r?\n/).map((x) => x.trim())) {
      if (/^RewriteCond\s/.test(l)) conCondicion = true;
      const m = /^RewriteRule\s+(\S+)\s+(\S+)(?:\s+\[([^\]]*)\])?$/.exec(l);
      if (m) { reglas.push({ patron: m[1], destino: m[2], banderas: (m[3] || '').split(',').map((b) => b.trim()), linea: l, conCondicion }); conCondicion = false; }
    }
    const casa = (r, ruta) => { try { return new RegExp(r.patron).test(ruta); } catch (e) { return false; } };
    const comoJson = Object.fromEntries(idiomas.map((c) => [c, { activo: true }]));
    for (const r of redirecciones(mapa, comoJson)) {
      const destino = origen + r.destino;
      for (const forma of [...new Set([r.ruta.slice(1), r.ruta.slice(1).replace(/\/$/, '')])].filter(Boolean)) {
        const regla = reglas.find((x) => !x.conCondicion && casa(x, forma));
        if (!regla || regla.destino !== destino || !regla.banderas.includes(`R=${r.codigo}`) || !regla.banderas.includes('L')) {
          fallo('6', `.htaccess: ${r.ruta} no tiene su regla (${r.codigo} a ${destino})${regla ? `: la primera que casa con «${forma}» es «${regla.linea}»` : ''}`);
          break;
        }
      }
    }
    const esperado = textoHtaccessDominio({ mapa, idiomas, origen, httpsCondicion: dominio.https_condicion, omitir, ensayo: ENSAYO });
    if (ht !== esperado) fallo('6', `.htaccess: no es el que escribe ${construye} con este commit (no se edita a mano, §3.3)`);
  }

  // 7. ningún HTML, CSS ni JS nombra los hosts de CA-10
  for (const f of deLaWeb) {
    const t = textoDe(f);
    const vistos = new Set();
    for (const m of t.matchAll(/fonts\.googleapis\.com|fonts\.gstatic\.com|cdnjs\.cloudflare\.com|cdn\.jsdelivr\.net/g)) {
      if (vistos.has(m[0])) continue;
      vistos.add(m[0]);
      fallo('7', `${f}, l. ${lineaDe(t, m.index)}: nombra ${m[0]} (las letras y las librerías van desde la propia web, §3.4)`);
    }
  }

  // 8. la analítica: con token, justo antes de </body> en todas las páginas menos las de reserva; si no, en ninguna
  const token = dominio.analitica.token;
  const conAnalitica = !ENSAYO && token !== null;
  if (version.analitica !== conAnalitica) fallo('8', `${path.basename(ficheroVersion)} dice «analitica: ${version.analitica ? 'sí' : 'no'}» y toca «${conAnalitica ? 'sí' : 'no'}»: haz antes ${construye}`);
  const reserva = mapa.find((e) => e.ruta === RUTAS_JS.reservas);
  const sinFragmento = new Set([reserva, ...mapa.filter((e) => (e.accion === 'pagina' || e.accion === 'nueva') && !e.ruta.endsWith('/'))]
    .filter(Boolean).flatMap((e) => idiomas.map((i) => fichero(rutaEn(e, i)))));
  const fragmento = `<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token": "${token}"}'></script>`;
  const antesDeBody = new RegExp(fragmento.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*</body>');
  for (const f of deLaWeb) {
    const t = textoDe(f);
    const n = t.split('cloudflareinsights').length - 1;
    if (conAnalitica && paginas.has(f) && !sinFragmento.has(f)) {
      if (n !== 1 || !antesDeBody.test(t)) fallo('8', `${f}: tiene que llevar el fragmento de la analítica una vez, con el token de datos/dominio.json y justo antes de </body> (§3.5)`);
    } else if (n) fallo('8', `${f}: nombra cloudflareinsights y no le toca (${ENSAYO ? 'el ensayo nunca lleva analítica' : token === null ? 'analitica.token es null' : 'es una página de reserva o no es una página'})`);
  }

  // el visto bueno de cada idioma de la salida (004 §3.10); su commit es del taller
  for (const i of idiomas.filter((x) => x !== 'es')) {
    const vb = idiomasJson[i].visto_bueno;
    if (!vb) { fallaOAvisa('004', `${i}: está en ${ENSAYO ? 'el ensayo' : 'el dominio'} y no tiene visto bueno en datos/idiomas.json (spec 004 §3.10, ${i === 'fr' ? 'P-40' : 'P-41'}). Para publicar sin él, quítalo de «idiomas» en datos/dominio.json`); continue; }
    try { execFileSync('git', ['cat-file', '-e', `${vb.commit}^{commit}`], { cwd: RAIZ, stdio: 'ignore' }); }
    catch (e) { avisos.push(`004 · ${i}: el visto bueno es del commit ${String(vb.commit).slice(0, 7)}, que no está en este repo: no se puede comparar aquí: mira \`node scripts/traducir.mjs --desde-visto-bueno ${i}\` en el taller`); continue; }
    try {
      const { nuevas, cambiadas } = cambiosDesde(RAIZ, i, vb.commit);
      const n = nuevas.length + cambiadas.length;
      if (n) avisos.push(`004 · ${i}: ${n} ${n === 1 ? 'clave nueva o cambiada' : 'claves nuevas o cambiadas'} desde el visto bueno del ${vb.fecha} (node scripts/traducir.mjs --desde-visto-bueno ${i} da la lista)`);
    } catch (e) { fallo('004', `${i}: ${e.message}`); }
  }

  console.log(`--dominio${ENSAYO ? ' --ensayo' : ''}: ${nombre}/ (commit ${head.slice(0, 7)}, ${origen}, ${idiomas.join(' ')}, ${todos.length} ficheros)`);
  const NOMBRES = {
    '1': 'la salida es de este commit y de este modo', '2': 'ningún legal con «PENDIENTE»', '3': 'lista blanca y referencias',
    '4': 'noindex, canonical, og:url y hreflang', '5': 'sitemap.xml y robots.txt', '6': 'el .htaccess', '7': 'sin los hosts de CA-10',
    '8': `la analítica (${conAnalitica ? 'con token' : 'ninguna'})`, '002': 'sin material pendiente', '004': 'visto bueno de los idiomas',
  };
  for (const p of Object.keys(NOMBRES)) {
    const suyos = fallos.filter((x) => x.p === p);
    if (!suyos.length) console.log(`  ok     ${p} · ${NOMBRES[p]}`);
    for (const x of suyos) console.log(`  FALLO  ${p} · ${x.m}`);
  }
  for (const a of avisos) console.log('  AVISO  ' + a);
  if (fallos.length) { console.log(`\n--dominio: ${fallos.length} ${fallos.length === 1 ? 'fallo' : 'fallos'}. No se publica en casadecasal.com.`); process.exit(1); }
  console.log(`\n--dominio: bien${avisos.length ? `, con ${avisos.length} ${avisos.length === 1 ? 'aviso' : 'avisos'}` : ''}. ${ENSAYO ? 'Se puede subir al ensayo.' : 'Se puede subir a casadecasal.com.'}`);
  process.exit(0);
}

/* ================= --publicar: commits y datos, sin navegador ================= */
/* Commits que la regla «código o documentos, nunca los dos» se salta, por su
   hash entero. Solo con una decisión de Álvaro en DECISIONES.md, y nunca se
   pasan al escaparate con cherry-pick: su parte de código se lleva a mano. */
const SALTAR_EN_PUBLICAR = new Map([
  // C-25 (b), 2026-11-18: P17 mezcló scripts/rendimiento.mjs con la línea
  // «Decidida» de C-24 en DECISIONES.md. La historia no se reescribe; al
  // escaparate va solo scripts/rendimiento.mjs, nunca DECISIONES.md.
  ['e8f0a62139cdf41e3e704d69b1638ac5843e2469', 'C-25 (b): al escaparate solo scripts/rendimiento.mjs, a mano'],
  // C-36.1 (a), 2026-11-19: el cierre de C-33 mezcló scripts/pruebas-build.mjs
  // con spec.md y tasks.md de la 003. Al escaparate, nunca specs/.
  ['e0ffad1616760a568d7ec13676aaa632f71f4493', 'C-36.1 (a): al escaparate solo scripts/pruebas-build.mjs, a mano'],
  // C-55.1 (a), 2026-12-05: el arreglo de las marcas de conflicto de C-48/C-49
  // (PR #68) empieza por «fix:» pero solo toca DECISIONES.md.
  ['2c502d390a1c084b2daaea6eb974e105e6dff19f', 'C-55.1 (a): solo DECISIONES.md: nunca al escaparate'],
  // C-66.1 (a), 2026-12-07: «Arreglos de la revisión» (T13) toca README.md y
  // tasks.md, y no empieza por «docs:».
  ['f01189545bf1b0263fc3d41cf7f1b1feeeb4ecb2', 'C-66.1 (a): solo README.md y tasks.md: nunca al escaparate'],
  // C-75 (a), 2026-12-18: «la construcción falla si una foto sale dos veces»
  // (D-029) toca construir.mjs y las fotos, y siete líneas de README.md.
  ['5dc9f6107295c744598a4363b292514caca76387', 'C-75 (a): código ya en el escaparate; README.md, nunca'],
  // C-78.1 (a), 2026-12-22: el visto bueno de Patricia del 2026-12-19 (PR #120)
  // toca datos/idiomas.json y DECISIONES.md, y no empieza por «docs:».
  ['d00778e82909f82056a3bf277dce30f9db989ecf', 'C-78.1 (a): el código pasa a mano; DECISIONES.md, nunca'],
  // C-78.1 (a), 2026-12-22: la privacidad con la IP anonimizada (PR #121) toca
  // scripts/legales.mjs, paginas/privacidad.src.html, traducciones/ y las tres
  // privacidades construidas, y DECISIONES.md.
  ['6ccfe4df1d504b4da618b828ef19982e86da76f9', 'C-78.1 (a): el código pasa a mano; DECISIONES.md, nunca'],
]);
/* Spec 005 §3.7: los ficheros de credenciales de los clientes de SFTP y FTP
   (los del .gitignore), en cualquier carpeta. Nunca van en git. */
const esCredencial = (f) => {
  const nombre = path.posix.basename(f).toLowerCase();
  return /(^|\/)\.vscode\/sftp\.json$/i.test(f) || ['sftp-config.json', '.ftpconfig', '.env'].includes(nombre) || /\.(ppk|pem)$/.test(nombre);
};
if (process.argv.includes('--publicar')) {
  const sig = process.argv[process.argv.indexOf('--publicar') + 1];
  const base = sig && !sig.startsWith('--') ? sig : 'escaparate/master';
  // --hasta <ref>: hasta dónde mirar los commits (por defecto HEAD); lo usa el gancho pre-push con lo que se sube
  const hastaArg = process.argv.indexOf('--hasta');
  const hasta = hastaArg > -1 && process.argv[hastaArg + 1] ? process.argv[hastaArg + 1] : 'HEAD';
  const git = (...a) => execFileSync('git', ['-c', 'core.quotePath=false', ...a], { cwd: RAIZ, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const malos = [];
  let n = 0;
  try { git('rev-parse', '--verify', '--quiet', base + '^{commit}'); }
  catch (e) { console.error(`No encuentro «${base}». ¿Falta «git fetch escaparate»?`); process.exit(2); }
  console.log(`--publicar: commits de ${base} a ${hasta}`);
  for (const linea of git('log', '--no-merges', '--format=%H%x09%s', `${base}..${hasta}`).split('\n').filter(Boolean)) {
    const [h, ...resto] = linea.split('\t');
    const asunto = resto.join('\t');
    const ficheros = git('diff-tree', '--no-commit-id', '--name-only', '-r', '--root', h).split('\n').filter(Boolean);
    n++;
    if (SALTAR_EN_PUBLICAR.has(h)) { console.log(`  AVISO  ${h.slice(0, 7)} «${asunto}» se salta (${SALTAR_EN_PUBLICAR.get(h)})`); continue; }
    const { esDocs, fuera } = ficherosFueraDeSitio(asunto, ficheros);
    if (fuera.length) malos.push(`${h.slice(0, 7)} «${asunto}»: ` + (esDocs ? 'es «docs:» y toca código: ' : 'no es «docs:» y toca documentos: ') + fuera.join(', '));
  }
  console.log(`  ${n} commits mirados`);
  // los documentos tampoco se enlazan desde la web (CA-29, la parte estática)
  for (const m of enlacesADocumentos(RAIZ)) malos.push('enlace a un documento: ' + m);
  // §9: una ventana del dibujo sin habitaciones ni frase no se publica
  let vacias = [];
  try { vacias = zonasVacias(JSON.parse(fs.readFileSync(path.join(RAIZ, 'datos', 'habitaciones.json'), 'utf8'))); }
  catch (e) { malos.push('datos/habitaciones.json: no se puede leer o no tiene el formato esperado (' + e.message + ')'); }
  if (vacias.length) malos.push('datos/habitaciones.json: zonas sin habitaciones ni frase (enseñan «Pronto, con sus fotos»): ' + vacias.join(', '));
  // spec 002 §9: el material pendiente se puede pasar al escaparate; solo se avisa
  let pendientes = [];
  try { pendientes = pendientesDeLaWeb(RAIZ); }
  catch (e) { malos.push('material pendiente: no se puede mirar (' + e.message + ')'); }
  if (pendientes.length) console.log(`  material pendiente en ${pendientes.length} páginas (aviso; --dominio no pasa mientras quede):\n` + lineasPendientes(pendientes).map((l) => '  AVISO  ' + l).join('\n'));
  // spec 005 §3.7: ningún fichero de credenciales de un cliente de SFTP o FTP en git
  for (const f of git('ls-files', '-z').split('\0').filter((x) => x && esCredencial(x))) malos.push(`${f}: es un fichero de credenciales y está en git (spec 005 §3.7): sácalo con «git rm --cached ${f}» y cambia esas claves`);
  if (malos.length) { console.log(malos.map((m) => '  FALLO  ' + m).join('\n')); console.log(`\n--publicar: ${malos.length} mal. No se pasa al escaparate.`); process.exit(1); }
  console.log('--publicar: bien. Cada commit es de código o de documentos, nunca de los dos, y no hay ficheros de credenciales en git.');
  process.exit(0);
}

/* ================= --en-vivo: la web publicada, sin navegador ================= */
/* Spec 005 §5, plan PD-9: las diez comprobaciones de scripts/lib/en-vivo.mjs
   contra el dominio o el ensayo (solo esos dos orígenes, los de
   datos/dominio.json), con lo que se espera de la última subida guardada
   (subidas/ o subidas-ensayo/). fetch de Node sin seguir redirecciones, una
   petición cada vez con 200 ms entre ellas, el agente verificar-casadecasal y
   sin cookies; el certificado, con node:tls. Sale con 1 si algo falla y con 2
   si no se puede empezar (sin subida, otro origen). */
if (process.argv.includes('--en-vivo')) {
  const arg = process.argv[process.argv.indexOf('--en-vivo') + 1];
  if (!arg || arg.startsWith('--')) { console.error('--en-vivo necesita el origen: --en-vivo https://www.casadecasal.com'); process.exit(2); }
  const origen = arg.replace(/\/+$/, '');
  let dominio;
  try { dominio = cargarDominio(RAIZ, cargarIdiomas(RAIZ)); } catch (e) { console.error('--en-vivo: ' + e.message); process.exit(2); }
  if (origen !== dominio.origen && origen !== dominio.ensayo) { console.error(`--en-vivo: ${origen} no es el origen (${dominio.origen}) ni el ensayo (${dominio.ensayo}) de datos/dominio.json`); process.exit(2); }
  const ensayo = origen === dominio.ensayo;
  const carpetaSubidas = path.join(RAIZ, ensayo ? 'subidas-ensayo' : 'subidas');
  const fichero = ultimaSubida(carpetaSubidas);
  if (!fichero) { console.error(`--en-vivo: no hay ninguna subida en ${path.basename(carpetaSubidas)}/: sube antes y guarda la subida (copia ${ensayo ? 'ensayo' : 'dominio'}-ficheros.json a ${path.basename(carpetaSubidas)}/AAAA-MM-DD-HHMM.json, §3.14)`); process.exit(2); }
  let subida;
  try { subida = JSON.parse(fs.readFileSync(fichero, 'utf8')); } catch (e) { console.error(`--en-vivo: ${fichero} no se puede leer (${e.message})`); process.exit(2); }
  const pedir = (url, op = {}) => fetch(url, {
    method: op.method || 'GET',
    redirect: 'manual',
    headers: { 'User-Agent': 'verificar-casadecasal', ...(op.headers || {}) },
    signal: AbortSignal.timeout(20000),
  });
  const certificado = (host) => new Promise((bien, mal) => {
    const s = tls.connect({ host, port: 443, servername: host, timeout: 15000 }, () => {
      const c = s.getPeerCertificate();
      s.end();
      if (!c || !c.valid_to) mal(new Error('no da certificado'));
      else bien((new Date(c.valid_to).getTime() - Date.now()) / 86400000);
    });
    s.on('error', mal);
    s.on('timeout', () => { s.destroy(); mal(new Error('sin respuesta en 15 s')); });
  });
  const DOS_SALTOS = process.argv.includes('--dos-saltos-http');
  console.log(`--en-vivo: ${origen}${ensayo ? ' (el ensayo)' : ''}, con la subida ${path.basename(carpetaSubidas)}/${path.basename(fichero)} (${Object.keys(subida).length} ficheros, ${idiomasDeLaSubida(subida).join(' ')})${DOS_SALTOS ? ', con --dos-saltos-http' : ''}`);
  let mapa;
  try { mapa = leerMapa(RAIZ); } catch (e) { console.error('--en-vivo: ' + e.message); process.exit(2); }
  const filas = await comprobarEnVivo({ origen, subida, mapa, pedir, certificado, dosSaltosHttp: DOS_SALTOS, espera: 200, ensayo, omitir: dominio.htaccess.omitir });
  console.log('\n  comprobación · resultado');
  for (const f of filas) {
    const marca = !f.ok ? 'FALLO ' : f.aviso ? 'AVISO ' : 'ok    ';
    console.log(`  ${marca} ${f.punto} · ${f.nombre}: ${Array.isArray(f.detalle) ? `${f.detalle.length} mal` : f.detalle}`);
    if (Array.isArray(f.detalle)) for (const d of f.detalle) console.log(`           ${d}`);
  }
  const malas = filas.filter((f) => !f.ok).length;
  if (malas) { console.log(`\n--en-vivo: ${malas} ${malas === 1 ? 'comprobación falla' : 'comprobaciones fallan'}.`); process.exit(1); }
  console.log(`\n--en-vivo: bien${filas.some((f) => f.aviso) ? ', con avisos' : ''}.`);
  process.exit(0);
}

const require = createRequire('C:/Users/alvar/Desktop/WEBS NEGOCIOS/alvarotaiagu.github.io/');
const { chromium } = require('playwright');

const PUERTO = 8781;                 // puerto propio de esta web
const CAPTURAS = process.argv.includes('--capturas');
const FINAL = process.argv.includes('--final');
const argSolo = process.argv.includes('--solo') ? process.argv[process.argv.indexOf('--solo') + 1] || '' : null;
if (argSolo !== null && !/^\d+(,\d+)*$/.test(argSolo)) { console.error('--solo necesita los números de las secciones: --solo 5,12'); process.exit(2); }
// la pasada final es la entera: --final con --solo daría por buena una pasada a medias
if (argSolo !== null && FINAL) { console.error('--final va sin --solo: la pasada final es la entera'); process.exit(2); }
const ESTATICAS = process.argv.includes('--estaticas');
if (ESTATICAS && (FINAL || argSolo !== null)) { console.error('--estaticas va sola: no abre el navegador'); process.exit(2); }
const SOLO = argSolo !== null ? new Set(argSolo.split(',')) : null;
const toca = (n) => !SOLO || SOLO.has(String(n));
const DIR_CAP = path.join(RAIZ, 'pruebas');
if (CAPTURAS) fs.mkdirSync(DIR_CAP, { recursive: true });
const TIPOS = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.avif': 'image/avif',
  '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8' };
/* El 3D del Pico (Three.js y sus addons, en vendor/three-0.160.0/) se corta en
   cada contexto (nueva()): con Playwright se pintaría con la CPU
   (../CLAUDE.md). El servidor apunta las que le llegan, que tienen que ser
   ninguna (spec 005 CA-11); THREE_CORTADAS, las que ha cortado la ruta. */
const RE_THREE = /\/vendor\/three-0\.160\.0\//;
const THREE_SERVIDAS = [], THREE_CORTADAS = [];
/* El servidor imita a GitHub Pages (spec 001 §9): el prefijo del escaparate
   es opcional; /x redirige a /x/ si x es una carpeta; una carpeta sirve su
   index.html; /x sirve x.html si existe; lo que no existe sirve 404.html con
   estado 404. */
const PREFIJO = '/casa-de-casal-lestedo-web/';
const servidor = http.createServer((req, res) => {
  const [ruta, consulta] = req.url.split(/\?(.*)/s);
  let p;
  try { p = decodeURIComponent(ruta); } catch (e) { p = ruta; }
  const pre = p === PREFIJO.slice(0, -1) || p.startsWith(PREFIJO) ? PREFIJO.slice(0, -1) : '';
  // como Pages: el prefijo sin la barra final redirige a él con la barra (si no, los enlaces relativos se resolverían mal)
  if (pre && p === pre) { res.writeHead(301, { Location: PREFIJO + (consulta !== undefined ? '?' + consulta : '') }); res.end(); return; }
  const resto = p.slice(pre.length) || '/';
  if (RE_THREE.test(resto)) THREE_SERVIDAS.push(resto);
  const f = path.join(RAIZ, resto);
  const dentro = f === RAIZ || f.startsWith(RAIZ + path.sep);
  const servir = (fichero, estado = 200) => { res.writeHead(estado, { 'Content-Type': TIPOS[path.extname(fichero)] || 'application/octet-stream' }); fs.createReadStream(fichero).pipe(res); };
  const esFichero = (x) => fs.existsSync(x) && fs.statSync(x).isFile();
  if (dentro && fs.existsSync(f) && fs.statSync(f).isDirectory()) {
    if (!resto.endsWith('/')) { res.writeHead(301, { Location: pre + resto + '/' + (consulta !== undefined ? '?' + consulta : '') }); res.end(); return; }
    if (esFichero(path.join(f, 'index.html'))) return servir(path.join(f, 'index.html'));
  } else if (dentro && esFichero(f)) return servir(f);
  else if (dentro && esFichero(f + '.html')) return servir(f + '.html');
  servir(path.join(RAIZ, '404.html'), 404);
});
servidor.on('error', (e) => { console.error(`El puerto ${PUERTO} está ocupado (¿otra sesión?): ${e.message}`); process.exit(2); });
const ORIGEN = `http://localhost:${PUERTO}`;
const BASE = ORIGEN + '/';
if (!ESTATICAS) {
  await new Promise((r) => servidor.listen(PUERTO, r));
  console.log('sirviendo en ' + BASE + ' y en ' + ORIGEN + PREFIJO);
}

const fallos = [];
let nOk = 0, nOk004 = 0;   // nOk004: las de la 004 y la 005 (empiezan por «004» o «005»), para CA-35
const mal = (m) => { fallos.push(m); console.log('  FALLO  ' + m); };
const ok = (m) => { nOk++; if (/^00[45] /.test(m)) nOk004++; console.log('  ok     ' + m); };
const comprobar = (cond, m, detalle) => (cond ? ok(m) : mal(m + (detalle !== undefined ? ' → ' + JSON.stringify(detalle) : '')));
/* criterio de la spec 001 que aún no se comprueba: no suma a los fallos salvo con --final */
const pendientes = [];
const pendiente = (ca, texto) => {
  pendientes.push(ca + ' · ' + texto);
  console.log('  PENDIENTE  ' + ca + ' · ' + texto);
  if (FINAL) fallos.push('PENDIENTE ' + ca + ' · ' + texto);
};
const soloEstados = (errores) => errores.filter((e) => /^\d{3} /.test(e));   // de page._errores, las respuestas 4xx/5xx
const cap = async (page, nombre, op) => { if (CAPTURAS) await page.screenshot({ path: path.join(DIR_CAP, nombre + '.png'), ...(op || {}) }); };
const LLAVE = 'casal-cookies';
const sinCookies = () => { try { localStorage.setItem('casal-cookies', 'si'); } catch (e) {} };
const MOVIL = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 };
const TIEMPO = { current: { time: '2026-10-16T12:00', cloud_cover_low: 72, precipitation: 0 } };

/* GSAP y Lenis se sirven de vendor/ como cualquier fichero (spec 005 §3.4):
   la pasada ya no depende de ningún CDN. Los modos cdn: 'caido' y 'lento' de
   nueva() siguen, sobre estas peticiones: prueban la cortina sin librerías. */
const RE_LIBRERIAS = /\/vendor\/(gsap|lenis)-[^/]+\/[^/?#]+\.js(\?|#|$)/;

/* PD-8 (spec 003, CA-28): Mr Plan simulado. Nada sale a la red hacia Mr Plan,
   RuralGest ni YouTube: en cada contexto, una ruta siempre puesta para esos
   nombres de máquina (y los de YouTube que cargan sus vídeos:
   youtube-nocookie.com, youtu.be, ytimg.com) que solo responde con un
   script falso o corta, nunca continue. Cada petición a esos nombres se
   cuenta al verla (ctx.on('request')) y en la ruta, que la apunta; una que
   llega a tener respuesta (requestfinished) sin haber pasado por la ruta
   habría salido a la red, y CA-28, al final, mira que no hay ninguna. (Una
   vista y no atendida, porque el contexto se cerró antes, se quedó parada
   en el navegador: tampoco salió.)
   Modos (opción mrplan de nueva()):
   - 'cortar' (por defecto) y 'caido': abort();
   - 'falso': el script del buscador pinta dentro de .TEwsWidgetInc un texto,
     un <input> y una copia de los atributos del widget en data- (para
     comprobarlos); el de la cesta, un texto y un <input> en #mrplan-cesta;
   - 'vacio': un script que no pinta nada;
   - 'tarde': el falso, a los 20 s (setTimeout: el clock lo adelanta).
   Lo que no es uno de los dos scripts de datos/mrplan.json se corta siempre. */
const MP = JSON.parse(fs.readFileSync(path.join(RAIZ, 'datos', 'mrplan.json'), 'utf8'));
const esMrPlan = (url) => { try { return RE_MRPLAN.test(new URL(url).hostname); } catch (e) { return false; } };
const MRPLAN_RED = { vistas: 0, enRuta: 0, aLaRed: [] };
/* spec 005 §3.4: las peticiones de la pasada a Google Fonts (nueva() las corta);
   al final de la pasada, una sola ya es un fallo. */
const LETRAS_GOOGLE = [];
const ATENDIDAS = new WeakSet();   // las peticiones que ha atendido la ruta
const PINTA_BUSCADOR = `(function () {
  var w = document.querySelector('#mrplan .TEwsWidgetInc');
  if (!w) return;
  var p = document.createElement('div');
  p.className = 'mrplan-falso';
  for (var i = 0; i < w.attributes.length; i++) p.setAttribute('data-' + w.attributes[i].name.toLowerCase(), w.attributes[i].value);
  p.appendChild(document.createTextNode('Buscador de prueba'));
  p.appendChild(document.createElement('input'));
  w.appendChild(p);
})();`;
const PINTA_CESTA = `(function () {
  var c = document.getElementById('mrplan-cesta');
  if (!c) return;
  var p = document.createElement('div');
  p.className = 'mrplan-falso';
  p.appendChild(document.createTextNode('Cesta de prueba'));
  p.appendChild(document.createElement('input'));
  c.appendChild(p);
})();`;
const MODOS_MRPLAN = ['cortar', 'caido', 'falso', 'vacio', 'tarde'];
const rutaMrPlan = (modo) => (r) => {
  MRPLAN_RED.enRuta++;
  ATENDIDAS.add(r.request());
  const u = r.request().url();
  const pinta = u === MP.buscador.script ? PINTA_BUSCADOR : u === MP.confirmacion.script ? PINTA_CESTA : null;
  if (!pinta || modo === 'cortar' || modo === 'caido') return r.abort();
  const body = modo === 'vacio' ? '' : modo === 'tarde' ? `setTimeout(function () { ${pinta} }, 20000);` : pinta;
  return r.fulfill({ status: 200, contentType: 'text/javascript', body });
};

/* Un contexto nuevo (navegador limpio). Movimiento reducido salvo con
   { movimiento: true }, que solo piden las pruebas del movimiento. Mr Plan,
   siempre simulado (PD-8): ctx._mrplan lleva las direcciones pedidas. */
async function nueva(op = {}, { cdn = 'vendor', script, tiempo = 'ok', movimiento = false, mrplan = 'cortar' } = {}) {
  if (!MODOS_MRPLAN.includes(mrplan)) throw new Error(`nueva(): mrplan «${mrplan}» no es ${MODOS_MRPLAN.join(', ')}`);
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, reducedMotion: movimiento ? 'no-preference' : 'reduce', ...op });
  ctx._mrplan = [];
  ctx.on('request', (q) => { if (esMrPlan(q.url())) { MRPLAN_RED.vistas++; ctx._mrplan.push(q.url()); } });
  ctx.on('requestfinished', (q) => { if (esMrPlan(q.url()) && !ATENDIDAS.has(q)) MRPLAN_RED.aLaRed.push(q.url()); });
  // el 3D del Pico no se pinta con Playwright (../CLAUDE.md): sin Three.js se queda el dibujo
  await ctx.route(RE_THREE, (r) => { THREE_CORTADAS.push(r.request().url()); return r.abort(); });
  if (cdn === 'caido') await ctx.route(RE_LIBRERIAS, (r) => r.abort());
  if (cdn === 'lento') await ctx.route(RE_LIBRERIAS, async (r) => { await new Promise((x) => setTimeout(x, 3000)); await r.continue(); });
  // las letras son de fuentes/ y se sirven siempre (spec 005 §3.4): una petición a Google Fonts se corta y es un fallo (LETRAS_GOOGLE)
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => { LETRAS_GOOGLE.push(r.request().url()); return r.abort(); });
  await ctx.route(/wa\.me|google\.com\/maps/, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<p>fuera</p>' }));
  await ctx.route(/api\.open-meteo\.com/, (r) => (tiempo === 'ok' ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(TIEMPO), headers: { 'access-control-allow-origin': '*' } }) : r.abort()));
  // la última: las rutas de Playwright que se ponen después mandan, así que ninguna otra se adelanta a esta
  await ctx.route((u) => RE_MRPLAN.test(u.hostname), rutaMrPlan(mrplan));
  if (script) await ctx.addInitScript(script);
  const page = await ctx.newPage();
  page._errores = [];
  page.on('pageerror', (e) => page._errores.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/open-meteo|ERR_FAILED/.test(m.text())) page._errores.push('consola: ' + m.text()); });
  page.on('response', (r) => { if (r.status() >= 400) page._errores.push(r.status() + ' ' + r.url()); });
  return { ctx, page };
}
async function bajarA(page, sel, margen = 0) {
  const top = () => page.evaluate((s) => document.querySelector(s).getBoundingClientRect().top, sel);
  for (let vuelta = 0; vuelta < 4; vuelta++) {
    for (let i = 0; i < 200; i++) {
      const t = await top();
      if (Math.abs(t - margen) < 30) break;
      await page.mouse.wheel(0, Math.max(-450, Math.min(450, t - margen)));
      await page.waitForTimeout(60);
    }
    await page.waitForTimeout(800);
    if (Math.abs((await top()) - margen) < 40) break;
  }
  await page.waitForTimeout(300);
}
async function bajarTodo(page) {
  for (let i = 0; i < 400; i++) {
    await page.mouse.wheel(0, 420);
    await page.waitForTimeout(50);
    if (await page.evaluate(() => innerHeight + scrollY >= document.documentElement.scrollHeight - 4)) break;
  }
  await page.waitForTimeout(1400);
}
const esperarCortina = async (page, extra = 500) => {
  await page.waitForFunction(() => { const c = document.getElementById('cortina'); return !c || getComputedStyle(c).display === 'none'; }, null, { timeout: 12000 });
  await page.waitForTimeout(extra);
};

/* El contraste que se pinta de verdad (WCAG 2) de cada texto dentro de `sel`:
   el color calculado sobre el fondo que tiene detrás, con sus transparencias.
   En el SVG del mapa, el fondo de la etiqueta es su halo (paint-order: stroke).
   Se evalúa en la página (page.evaluate(MEDIR, sel)); lo usan la sección 14 y
   la 20 (spec 003 CA-22). */
const MEDIR = (sel) => {
  const cv = document.createElement('canvas'); cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const sobre = (a, b) => [0, 1, 2].map((i) => a[i] * a[3] + b[i] * (1 - a[3])).concat(1);
  const lum = (c) => { const [r, g, b] = c.slice(0, 3).map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const fondo = (el) => {
    const capas = [];
    for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
      const s = getComputedStyle(e);
      // una foto o un degradado detrás: no se sabe qué color toca a cada letra, así que no se da por bueno
      if (s.backgroundImage !== 'none') return { imagen: e.className || e.tagName };
      const c = rgba(s.backgroundColor);
      if (c[3] > 0) { capas.push(c); if (c[3] >= 1) break; }
    }
    return { c: capas.reduceRight((b, a) => sobre(a, b), [255, 255, 255, 1]) };
  };
  const res = [];
  for (const raizSel of document.querySelectorAll(sel)) for (const el of [raizSel, ...raizSel.querySelectorAll('*')]) {
    if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
    if (el.closest('.alr-mapa__halo')) continue;   // no es un texto: es el halo del nombre que lleva encima
    const r = el.getBoundingClientRect(), s = getComputedStyle(el);
    if (r.width < 3 || r.height < 3 || s.visibility !== 'visible' || el.closest('[hidden]')) continue;
    let op = 1; for (let e = el; e; e = e.parentElement) op *= +getComputedStyle(e).opacity;
    if (op < 0.05) continue;
    const enSvg = el instanceof SVGElement;
    const tinta = rgba(enSvg ? s.fill : s.color); tinta[3] *= op;
    let detras;
    // el halo: el suyo o, en los enlaces del mapa, el de la copia que va justo debajo
    const copia = enSvg && el.closest('.alr-mapa__etq')?.previousElementSibling;
    const h = copia && copia.matches('.alr-mapa__halo') ? getComputedStyle(copia) : s;
    if (enSvg && /^stroke/.test(h.paintOrder) && h.stroke !== 'none' && parseFloat(h.strokeWidth) >= 2) detras = { c: sobre(rgba(h.stroke), fondo(el.closest('svg')).c || [255, 255, 255, 1]) };
    else detras = fondo(el);
    const texto = el.textContent.trim().replace(/\s+/g, ' ').slice(0, 40);
    if (detras.imagen) { res.push({ texto, imagen: detras.imagen }); continue; }
    res.push({ texto, r: Math.round(ratio(sobre(tinta, detras.c), detras.c) * 100) / 100 });
  }
  return res;
};

/* ================= 0. archivos ================= */
console.log('\n0. Archivos');
/* Las páginas (spec 002 CA-20): de datos/mapa-url.json, las «pagina» y «nueva»
   construidas (estaConstruida: existe su fuente), en el orden del mapa, y el
   404. Ninguna lista escrita a mano: una página nueva entra sola.
   Con la 004 (delta a la 002 CA-20), también sus `rutas` en cada idioma activo
   (en/…, fr/…). PAGINAS_ES son las castellanas y el 404: las que recorren las
   pasadas del navegador de la 001-003 (secciones 8, 9, 15 y 18), porque «no
   se recorren las 84 páginas en el navegador» (004 §10); en inglés y en
   francés se miran las que tienen JS propio (secciones 21 y 22). */
const MAPA = leerMapa(RAIZ);
const IDIOMAS = cargarIdiomas(RAIZ);
const OTROS_ACTIVOS = OTROS.filter((i) => IDIOMAS[i].activo === true);
const SALIDA_DE = (ruta) => (ruta === '/' ? 'index.html' : ruta.endsWith('/') ? ruta.slice(1) + 'index.html' : ruta.slice(1));   // '/entorno/' → 'entorno/index.html', '/en/rooms/' → 'en/rooms/index.html'
const CONSTRUIDAS = MAPA.filter((e) => (e.accion === 'pagina' || e.accion === 'nueva') && estaConstruida(e.ruta, RAIZ, MAPA));
const PAGINAS_ES = [...CONSTRUIDAS.map((e) => SALIDA_DE(e.ruta)), '404.html'];
const PAGINAS = [...PAGINAS_ES, ...OTROS_ACTIVOS.flatMap((i) => CONSTRUIDAS.filter((e) => e.rutas && e.rutas[i]).map((e) => SALIDA_DE(e.rutas[i])))];
const URL_DE = (f) => f.replace(/index\.html$/, '');   // 'entorno/index.html' → 'entorno/'
// el idioma de una página por su carpeta (en/…, fr/…), y el lang de su <html>
const IDIOMA_DE = (f) => OTROS.find((i) => f.startsWith(i + '/')) || 'es';
// la ruta de una página castellana del mapa en el idioma `i` ('/reserva-aqui/' → '/en/book/')
const RUTA_EN = (ruta, i) => (i === 'es' ? ruta : MAPA.find((e) => e.ruta === ruta).rutas[i]);
{
  // y no queda ninguna página generada fuera de la lista (una vieja que ya es 301, una sin entrada en el mapa, una de en/ o fr/ sin su ruta)
  const generadas = (dir) => fs.readdirSync(path.join(RAIZ, dir), { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith('.') && d.name !== 'node_modules' && fs.existsSync(path.join(RAIZ, dir, d.name, 'index.html')))
    .map((d) => (dir ? dir + '/' : '') + d.name + '/index.html');
  const sueltas = [...generadas(''), ...OTROS.filter((i) => fs.existsSync(path.join(RAIZ, i))).flatMap((i) => [...generadas(i), ...fs.readdirSync(path.join(RAIZ, i)).filter((n) => n.endsWith('.html')).map((n) => i + '/' + n)])]
    .filter((f) => !PAGINAS.includes(f));
  comprobar(PAGINAS[0] === 'index.html' && PAGINAS.length > 2 && sueltas.length === 0, `CA-20 · las ${PAGINAS.length} páginas salen de mapa-url.json (las construidas, sus rutas en ${OTROS_ACTIVOS.length ? OTROS_ACTIVOS.join(' y ') : 'ningún otro idioma'} y el 404) y no hay ninguna generada fuera de la lista`, { sueltas });
  // la otra mitad de CA-20: pruebas-build.mjs no lleva escritas las cuentas de la 001 (9 «301», 18 líneas, «En la web»)
  const pb = fs.readFileSync(path.join(RAIZ, 'scripts', 'pruebas-build.mjs'), 'utf8');
  const viejas = [/En la web/, /\b(?:9|18|47)\s+(?:`?301`?|l[ií]neas|entradas|redirecciones)\b/].filter((re) => re.test(pb)).map(String);
  comprobar(viejas.length === 0, 'CA-20 · pruebas-build.mjs no lleva escritas las cuentas viejas de la 001', viejas);
}
for (const f of PAGINAS) {
  if (!fs.existsSync(path.join(RAIZ, f))) { mal(`${f}: no existe (¿falta node construir.mjs?)`); continue; }
  const s = fs.readFileSync(path.join(RAIZ, f), 'utf8');
  // el charset, lo primero del head (tras algún comentario) y en los primeros 1024 bytes
  comprobar(new RegExp(`^<!DOCTYPE html>\\s*<html lang="${IDIOMA_DE(f) === 'es' ? 'es' : IDIOMAS[IDIOMA_DE(f)].lang}"[^>]*>\\s*<head>`).test(s) && /^<!DOCTYPE html>\s*<html\b[^>]*>\s*<head>\s*(?:<!--[\s\S]*?-->\s*)*<meta charset="utf-8">/.test(s) && Buffer.byteLength(s.slice(0, s.indexOf('<meta charset'))) < 1024, `${f}: el charset es lo primero del head`);
  comprobar(/<meta name="robots" content="noindex,nofollow/.test(s), `${f}: noindex,nofollow`);
  comprobar(!/<!--svg:|<!--panel:|<!--mapa:|<!-- @incluye|\{\{|data-foto="[^"]+"\s[^>]*>(?!<\/picture>)/.test(s.replace(/<picture data-foto="[^"]+">/g, '')), `${f}: sin marcadores de construir.mjs sin expandir`);
  const ids = [...s.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  const rep = ids.filter((x, i) => ids.indexOf(x) !== i);
  comprobar(rep.length === 0, `${f}: ningún id repetido`, [...new Set(rep)].slice(0, 8));
  // los archivos que enlaza existen (rutas relativas a su carpeta; las «/…» del 404, a la raíz)
  const rutas = new Set();
  for (const m of s.matchAll(/(src|srcset|href|imagesrcset)="([^"]+)"/g)) for (const parte of (/srcset/.test(m[1]) ? m[2].split(',') : [m[2]])) {
    const r = parte.trim().split(/\s+/)[0].split(/[?#]/)[0];
    if (r && !/^([a-z][a-z0-9+.-]*:|\/\/|#)/i.test(r)) rutas.add(r);
  }
  const destino = (r) => { const d = r.startsWith('/') ? path.join(RAIZ, r) : path.join(RAIZ, path.dirname(f), r); return fs.existsSync(d) && fs.statSync(d).isDirectory() ? path.join(d, 'index.html') : d; };
  const faltan = [...rutas].filter((r) => !fs.existsSync(destino(r)));
  comprobar(faltan.length === 0, `${f}: existen los ${rutas.size} archivos y páginas que enlaza`, faltan);
}
comprobar(['.nojekyll', '404.html', 'manifest.json', 'img/og.jpg', 'marca/favicon-32.png', 'marca/apple-touch-icon.png', 'marca/logo-oro.png', 'marca/tejado-oro.png'].every((f) => fs.existsSync(path.join(RAIZ, f))), '.nojekyll, 404, manifest, og:image, favicons y piezas del logo');
{
  const html = fs.readFileSync(path.join(RAIZ, 'index.html'), 'utf8');
  // (las fotos del panel de la casa ya no están en main.js: salen de datos/habitaciones.json,
  // y construir.mjs falla si una no está en fotos.json)
  comprobar(/rel="preload" as="image"[^>]*portada-casa-800\.avif/.test(html.replace(/\n\s*/g, ' ')), 'la foto de la portada va precargada');
  const texto = html.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<[^>]+>/g, ' ');
  comprobar(!/\b(1|una)( sola| única)? reseña/i.test(texto), 'sin «una reseña»');
  comprobar(!/clientes satisfechos|cientos de|miles de/i.test(texto), 'sin prueba social inventada');
  comprobar(!/sin permanencia|sin cuotas|sin comisiones|mejor precio garantizado/i.test(texto), 'sin condiciones comerciales de reclamo');
  comprobar([...html.matchAll(/<img\b[^>]*>/g)].every((m) => /\salt="/.test(m[0])), 'todas las imágenes llevan alt');
  comprobar(/TR-CO-000081/.test(texto), 'el número de registro de turismo va en la página');
  comprobar((() => { try { JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]); return true; } catch (e) { return false; } })(), 'el JSON-LD se lee');
}
const css = fs.readFileSync(path.join(RAIZ, 'css/estilos.css'), 'utf8');
comprobar(/\.cookies:not\(\[hidden\]\)\s*\{\s*display:\s*flex/.test(css) && !/\.cookies\s*\{[^}]*display:\s*flex/.test(css), 'cookies: display:flex solo en :not([hidden])');
comprobar(!/scroll-behavior:\s*smooth/.test(css.replace(/\/\*[\s\S]*?\*\//g, '')), 'sin scroll-behavior:smooth (pelearía con Lenis)');
comprobar(/height:\s*100dvh/.test(css.match(/\.menu-movil \{[^}]*\}/)?.[0] || ''), 'menú móvil con altura explícita 100dvh');
comprobar(!/cursor:\s*none/.test(css), 'sin cursor propio (no hay dos cursores)');
comprobar(!/\b100dvh\b/.test(css.replace(/\.menu-movil \{[^}]*\}/, '')), 'dvh solo en la capa fija del menú');
{
  const src = fs.readFileSync(path.join(RAIZ, 'index.src.html'), 'utf8');
  const js = fs.readFileSync(path.join(RAIZ, 'js/main.js'), 'utf8');
  comprobar(/<!-- MANDO DE MAQUETA/.test(src) && /fin del MANDO DE MAQUETA/.test(src) && /\d+\. MANDO DE MAQUETA/.test(js) && /fin del MANDO DE MAQUETA/.test(js), 'receta de borrado del mando: marcas en index.src.html y main.js');
  comprobar(/OPCIONAL «Los papeles de la casa»/.test(src) && /fin OPCIONAL «Los papeles de la casa»/.test(src), 'la sección opcional lleva sus marcas para quitarla');
  // los <script> de GSAP y Lenis viven en los parciales (plan PD-5) y, con la 005, apuntan a vendor/ (§3.4)
  const scripts = ['scripts.html', 'scripts-portada.html'].map((p) => fs.readFileSync(path.join(RAIZ, 'parciales', p), 'utf8')).join('\n');
  const LIBRERIAS = ['vendor/gsap-3.12.5/gsap.min.js', 'vendor/gsap-3.12.5/ScrollTrigger.min.js', 'vendor/lenis-1.0.42/lenis.min.js'];
  comprobar(LIBRERIAS.every((f) => scripts.includes(`src="{{raiz}}${f}"`) && fs.existsSync(path.join(RAIZ, ...f.split('/')))) && !/https?:\/\//.test(scripts),
    'GSAP y Lenis con versión fija, desde vendor/gsap-3.12.5/ y vendor/lenis-1.0.42/ (con la 005)');
  const fotos = JSON.parse(fs.readFileSync(path.join(RAIZ, 'img/fotos/fotos.json'), 'utf8'));
  comprobar(fotos.every((f) => f.ancho <= f.ancho_origen), 'fotos: ningún tamaño generado por encima del original');
}
{
  /* CA-23 (D-011): ninguna foto de otros alojamientos ni generada con IA, en
     ninguna página. Cada foto que piden las páginas de CA-1 (y los paneles del
     dibujo, que pinta main.js) es de img/fotos/fotos.json, y cada una de esas
     sale de su web, de Booking o de Patricia; ningún texto ni nombre de
     archivo es de los alojamientos que ella recomienda en su página de hoteles. */
  const fotos = JSON.parse(fs.readFileSync(path.join(RAIZ, 'img/fotos/fotos.json'), 'utf8'));
  const nombres = new Set(fotos.map((f) => f.nombre));
  // los de su página de hoteles (001) y, desde la spec 002 (CA-19), los alojamientos de CA-9
  const AJENOS = new RegExp(['Cantaruxa', 'Cristosende', 'Torre do R[ií]o', 'Lar de Donas', 'Pi[ñn]eiro', 'Labrada', 'Casa Camino',
    'V[ií]a Stellae', 'Casa Ma[ñn]oso', 'Casa Casarellos', 'Pazo Bendoiro', 'Trasfontao', 'Fuentemayor', 'Ecohotel', 'Hotel Victorino', 'Alojamiento rural Pazos'].join('|'), 'i');
  const malas = [];
  for (const f of PAGINAS) {
    const s = fs.readFileSync(path.join(RAIZ, f), 'utf8');
    if (AJENOS.test(s)) malas.push(`${f}: nombra a otro alojamiento (${s.match(AJENOS)[0]})`);
    for (const m of s.matchAll(/(?:src|srcset|imagesrcset|content)="([^"]+)"/g)) for (const parte of m[1].split(',')) {
      const r = parte.trim().split(/\s+/)[0];
      if (!/\.(jpe?g|png|webp|avif|gif)(\?|$)/i.test(r) || /^data:/.test(r)) continue;
      const foto = /(?:^|\/)img\/fotos\/(.+)-\d+\.(?:jpg|webp|avif)$/.exec(r.split('?')[0]);
      if (foto) { if (!nombres.has(foto[1])) malas.push(`${f}: ${r} no está en fotos.json`); }
      else if (!/(?:^|\/)(marca\/[^/]+\.png|img\/og\.jpg)$/.test(r.split('?')[0])) malas.push(`${f}: ${r} no es una foto de img/fotos/ ni una pieza del logo`);
    }
  }
  const H = JSON.parse(fs.readFileSync(path.join(RAIZ, 'datos', 'habitaciones.json'), 'utf8'));
  for (const [k, z] of Object.entries(H.zonas)) if (z.foto && !nombres.has(z.foto)) malas.push(`habitaciones.json: la foto de «${k}» (${z.foto}) no está en fotos.json`);
  for (const js of fs.readdirSync(path.join(RAIZ, 'js'))) if (AJENOS.test(fs.readFileSync(path.join(RAIZ, 'js', js), 'utf8'))) malas.push(`js/${js}: nombra a otro alojamiento`);
  // las imágenes de fondo de las hojas de estilos, también de img/fotos/ o del logo
  for (const hoja of fs.readdirSync(path.join(RAIZ, 'css'))) for (const m of fs.readFileSync(path.join(RAIZ, 'css', hoja), 'utf8').matchAll(/url\(\s*['"]?([^'")]+\.(?:jpe?g|png|webp|avif|gif))/gi)) {
    const foto = /(?:^|\/)img\/fotos\/(.+)-\d+\.(?:jpg|webp|avif)$/.exec(m[1]);
    if (foto ? !nombres.has(foto[1]) : !/(?:^|\/)marca\/[^/]+\.png$/.test(m[1])) malas.push(`css/${hoja}: ${m[1]} no es una foto de fotos.json ni una pieza del logo`);
  }
  for (const f of fotos) if (!/^(web|booking|patricia)\//.test(f.origen) || AJENOS.test(f.origen)) malas.push(`fotos.json: «${f.nombre}» sale de ${f.origen}`);
  comprobar(malas.length === 0, `CA-23 (001) y CA-19 (002) · las ${PAGINAS.length} páginas solo piden fotos de Casa de Casal (su web, Booking o Patricia; ninguna de otros alojamientos ni generada) y no nombran a ninguno de los ${AJENOS.source.split('|').length} alojamientos ajenos`, malas);
}
{
  /* spec 002 §3.6 y §9: cada {{enlace:slug#ancla|…}} de paginas/ apunta a un id
     que existe en la página destino (si no está construida, sale como texto y
     no hay ancla que mirar). Y, ya en lo generado, cada enlace interno con
     ancla de cada página (los del pie, el menú y la portada incluidos). */
  const idsDe = new Map();
  const ids = (f) => { if (!idsDe.has(f)) idsDe.set(f, new Set(fs.existsSync(path.join(RAIZ, f)) ? [...fs.readFileSync(path.join(RAIZ, f), 'utf8').matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]) : [])); return idsDe.get(f); };
  const malas = [];
  let n = 0;
  for (const src of fs.readdirSync(path.join(RAIZ, 'paginas')).filter((x) => x.endsWith('.src.html'))) {
    for (const m of fs.readFileSync(path.join(RAIZ, 'paginas', src), 'utf8').matchAll(/\{\{enlace:([a-z0-9-]+)#([^|}]*)\|/g)) {
      n++;
      if (!estaConstruida(`/${m[1]}/`, RAIZ, MAPA)) continue;
      if (!ids(`${m[1]}/index.html`).has(m[2])) malas.push(`paginas/${src}: {{enlace:${m[1]}#${m[2]}|…}}: /${m[1]}/ no tiene id="${m[2]}"`);
    }
  }
  let nGen = 0;
  for (const f of PAGINAS) {
    for (const m of fs.readFileSync(path.join(RAIZ, f), 'utf8').matchAll(/<a\b[^>]*\shref="([^"]*#[^"]+)"/g)) {
      const [conConsulta, ancla] = m[1].split('#');
      const camino = conConsulta.split('?')[0];
      if (/^([a-z][a-z0-9+.-]*:|\/\/)/i.test(camino)) continue;   // de fuera
      nGen++;
      let destino = f;
      if (camino) {
        const r = camino.startsWith('/') ? camino : path.posix.join('/', path.posix.dirname(f), camino);
        destino = r === '/' || r.endsWith('/') ? r.slice(1) + 'index.html' : r.slice(1);
        if (path.posix.extname(destino) === '') destino += '/index.html';
      }
      let id = ancla;
      try { id = decodeURIComponent(ancla); } catch (e) { /* un % suelto: se busca tal cual */ }
      if (!ids(destino).has(id)) malas.push(`${f}: href="${m[1]}": ${destino} no tiene id="${ancla}"`);
    }
  }
  comprobar(malas.length === 0, `§3.6 · los ${n} {{enlace:slug#ancla}} de paginas/ y los ${nGen} enlaces internos con ancla de las páginas llevan a un id que existe`, malas);
}
{
  /* spec 002 §8 (plan PD-8): en todas las páginas construidas de mapa-url.json,
     los enlaces a otras webs dentro de <main>, salvo los de #llegar (de la 001;
     CA-15 lo quiere idéntico), se abren en otra pestaña con rel noopener
     (C-23, opción b: también la portada y los legales). */
  const INTERIORES = MAPA.filter((e) => estaConstruida(e.ruta, RAIZ, MAPA)).map((e) => SALIDA_DE(e.ruta));
  const malos = [];
  let n = 0;
  for (const f of INTERIORES) {
    const main = /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(fs.readFileSync(path.join(RAIZ, f), 'utf8'));
    if (!main) { malos.push(`${f}: no tiene <main>`); continue; }
    for (const m of main[1].replace(/<section\b[^>]*\bid="llegar"[\s\S]*?<\/section>/, '').matchAll(/<a\b([^>]*)>/g)) {
      const href = (/\shref="([^"]*)"/.exec(m[1]) || [])[1] || '';
      if (!/^(https?:)?\/\//i.test(href)) continue;
      n++;
      const rel = (/\srel="([^"]*)"/.exec(m[1]) || [])[1] || '';
      if (!/\starget="_blank"/.test(m[1]) || !/\bnoopener\b/.test(rel)) malos.push(`${f}: ${href}`);
    }
  }
  comprobar(INTERIORES.length > 0 && malos.length === 0, `§8 · en las ${INTERIORES.length} páginas, los ${n} enlaces de fuera en <main> (sin #llegar) llevan target="_blank" y rel con noopener`, malos);
}
{
  /* spec 002 CA-4, la parte que no necesita navegador: ningún enlace interno
     de ninguna página lleva a una dirección 301, pendiente o no construida
     (la de las peticiones va en las secciones 9 y 15). */
  // con las rutas de los idiomas activos (en/…, fr/…): sus enlaces también se miran (004)
  const porRuta = new Map([...MAPA.map((e) => [e.ruta, e]), ...MAPA.flatMap((e) => OTROS_ACTIVOS.filter((i) => e.rutas && e.rutas[i]).map((i) => [e.rutas[i], e]))]);
  const malos = [];
  for (const f of PAGINAS) {
    for (const m of fs.readFileSync(path.join(RAIZ, f), 'utf8').matchAll(/<a\b[^>]*\shref="([^"]+)"/g)) {
      const camino = m[1].split(/[?#]/)[0];
      if (!camino || /^([a-z][a-z0-9+.-]*:|\/\/)/i.test(camino)) continue;
      let r = camino.startsWith('/') ? camino : path.posix.join('/', path.posix.dirname(f), camino);
      if (camino.endsWith('/') && !r.endsWith('/')) r += '/';
      const e = porRuta.get(r) || porRuta.get(r + '/');
      if (!e) continue;   // un archivo (lo mira «existen los archivos que enlaza»)
      if (e.accion === '301' || e.accion === 'pendiente' || !estaConstruida(e.ruta, RAIZ, MAPA)) malos.push(`${f}: ${m[1]} → ${e.ruta} (${e.accion === '301' || e.accion === 'pendiente' ? e.accion : 'sin construir'})`);
    }
  }
  comprobar(malos.length === 0, `CA-4 · ningún enlace interno de las ${PAGINAS.length} páginas lleva a un 301, un pendiente o una página sin construir`, malos);
}
{
  /* spec 004 §3.3, punto 11 (T10): ninguna clave de traducciones/en.json ni
     fr.json que no use ninguna unidad ni t(). Las unidades son las de todas las
     fuentes (construir.mjs --claves), así que vale para los idiomas activos y
     los inactivos, como el aviso de la construcción. Aquí es fallo. */
  const sobran = [];
  try {
    const usadas = new Set(clavesDe(RAIZ));
    const idiomas = cargarIdiomas(RAIZ);
    for (const i of OTROS) {
      const deEste = Object.keys(cargarDiccionario(i, RAIZ)).filter((k) => !usadas.has(k));
      const como = idiomas[i].activo === true ? 'node scripts/traducir.mjs --limpiar la quita' : 'idioma inactivo: --limpiar no lo toca, quítala a mano';
      for (const k of deEste) sobran.push(`traducciones/${i}.json: «${k}» (${como})`);
    }
  } catch (e) { sobran.push('no se pueden mirar las claves: ' + e.message); }
  comprobar(sobran.length === 0, `004 §3.3.11 · traducciones/en.json y fr.json solo llevan claves que usa alguna unidad o t()${sobran.length ? ':\n' + sobran.map((s) => '           - ' + s).join('\n') : ''}`);
}
{
  /* CA-24: este mismo script cumple las reglas de Playwright de ../CLAUDE.md
     (lo vigila también pruebas-build.mjs): sin WebGL por software ni esperas
     al 3D, escala 1 en todo, un solo navegador y cerrado en el finally. */
  // (las palabras prohibidas van partidas: si no, este código se encontraría a sí mismo)
  const yo = fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
  const prohibidas = new RegExp(['swift' + 'shader', '--use-' + 'gl', '--use-' + 'angle', '__pico' + '3d'].join('|'));
  const escalas = [...yo.matchAll(/deviceScaleFactor:\s*([\d.]+)/g)].map((m) => +m[1]);
  comprobar(!prohibidas.test(yo) && escalas.length > 0 && escalas.every((e) => e === 1) && (yo.match(/chromium\.launch\(/g) || []).length === 1 && /\}\s*finally\s*\{\s*await browser\.close\(\)/.test(yo),
    'CA-24 · verificar.mjs: sin WebGL por software ni esperas al 3D, escala 1, un navegador y cerrado en el finally', { escalas });
}

if (ESTATICAS) {
  console.log(`\n--estaticas: ${nOk} bien, ${fallos.length} mal (sin navegador; la pasada buena es la entera)`);
  if (fallos.length) { console.log(fallos.map((f) => ' - ' + f).join('\n')); process.exit(1); }
  process.exit(0);
}

/* Un solo navegador para todo el script, cerrado en el finally aunque una
   prueba reviente (CA-24). Sin banderas de WebGL: el 3D no se pinta aquí. */
const browser = await chromium.launch({ headless: true });
try {

/* ================= 1. la cortina (movimiento) ================= */
if (toca(1)) {
console.log('\n1. Cortina');
{
  const { ctx, page } = await nueva({}, { script: sinCookies, movimiento: true });
  await page.addInitScript(() => {
    window.__muestras = [];
    const t0 = performance.now();
    const tomar = () => {
      const c = document.getElementById('cortina');
      if (c) {
        const t = c.querySelector('.cortina__tejado');
        window.__muestras.push({ t: performance.now() - t0, vis: getComputedStyle(c).display !== 'none', p: +getComputedStyle(c).getPropertyValue('--p') || 0, clip: t ? getComputedStyle(t).clipPath : '' });
      }
      if (performance.now() - t0 < 7000) requestAnimationFrame(tomar);
    };
    requestAnimationFrame(tomar);
  });
  const t0 = Date.now();
  await page.goto(BASE);
  await page.waitForTimeout(1300);
  await cap(page, '01-cortina-a-medias');
  await esperarCortina(page, 300);
  const dur = Date.now() - t0;
  const m = await page.evaluate(() => window.__muestras);
  comprobar(m.length > 20 && m[0].vis, 'la cortina tapa al cargar', m.length);
  comprobar(m.some((x) => /inset\(0(px|%)? (\d|[1-9]\d)\.?\d*% /.test(x.clip) && !/inset\(0(px|%)? 100%/.test(x.clip)), 'el tejado de la C se traza (hay fotogramas a medio dibujar)', m.filter((x, i) => i % 15 === 0).map((x) => x.clip).slice(0, 8));
  comprobar(m.some((x) => x.p > 0.15 && x.p < 0.85), 'la casa se abre desde la cumbrera (fotograma con --p a medias)', m.map((x) => x.p).filter((p) => p > 0).slice(0, 6));
  comprobar(dur > 2000 && dur < 6400, 'la cortina dura entre 2 y 6,4 s', dur);
  comprobar(await page.evaluate(() => getComputedStyle(document.getElementById('cortina')).display === 'none' && document.documentElement.classList.contains('cortina-fuera')), 'la cortina desaparece de verdad (display:none)');
  comprobar(await page.evaluate(() => document.getElementById('hero').classList.contains('abierta') && document.querySelector('.hero__tit').classList.contains('es-visto')), 'al abrirse, el titular entra y el tejado del gablete se dibuja');
  comprobar(await page.evaluate(() => { const c = document.getElementById('cortina'); c.hidden = false; c.style.display = 'grid'; const a = getComputedStyle(c).backgroundColor; c.style.display = ''; c.hidden = true; return a !== getComputedStyle(document.getElementById('hero')).backgroundColor; }), 'la cortina (cal) es de otro color que la portada (azul noche)');
  comprobar(page._errores.length === 0, 'sin errores', page._errores);
  await ctx.close();
}
{
  const { ctx, page } = await nueva({ reducedMotion: 'reduce' }, { script: sinCookies });
  await page.goto(BASE);
  await page.waitForTimeout(150);
  comprobar(await page.evaluate(() => getComputedStyle(document.getElementById('cortina')).display === 'none'), 'movimiento reducido: la cortina no se ve ni un fotograma');
  await page.waitForTimeout(600);
  comprobar(await page.evaluate(() => !document.documentElement.classList.contains('con-movimiento') && getComputedStyle(document.querySelector('.hero__tit')).opacity === '1'), 'movimiento reducido: el titular se lee sin animación');
  await ctx.close();
}
{
  const { ctx, page } = await nueva({}, { cdn: 'caido', script: sinCookies, movimiento: true });
  await page.goto(BASE);
  await page.waitForTimeout(1200);
  comprobar(await page.evaluate(() => getComputedStyle(document.getElementById('cortina')).display === 'none'), 'sin GSAP ni Lenis (vendor/ no responde, con la 005): la cortina se retira');
  comprobar(await page.evaluate(() => document.getElementById('motor').children.length > 0), 'sin GSAP ni Lenis (vendor/ no responde, con la 005): el motor funciona');
  await ctx.close();
}
{
  const { ctx, page } = await nueva({}, { cdn: 'lento', script: sinCookies, movimiento: true });
  await page.goto(BASE);
  await page.waitForTimeout(4200);
  comprobar(await page.evaluate(() => getComputedStyle(document.getElementById('cortina')).display === 'none'), 'GSAP y Lenis lentos (vendor/ tarda 3 s, con la 005): la cortina no se queda puesta');
  await ctx.close();
}
{
  const { ctx, page } = await nueva({ javaScriptEnabled: false });
  await page.goto(BASE);
  await page.waitForTimeout(400);
  comprobar(await page.evaluate(() => getComputedStyle(document.getElementById('cortina')).display === 'none'), 'sin JS: no hay cortina');
  await ctx.close();
}

}

/* ================= 2. la portada: el gablete ================= */
if (toca(2)) {
console.log('\n2. Portada');
{
  const { ctx, page } = await nueva({}, { script: sinCookies });
  await page.goto(BASE);
  await esperarCortina(page, 1600);
  const i = () => page.evaluate(() => window.__casal.gablete.actual());
  comprobar(await page.evaluate(() => getComputedStyle(document.getElementById('gablete')).touchAction === 'pan-y'), 'touch-action: pan-y en el gablete');
  const r = await page.evaluate(() => { const b = document.getElementById('gablete').getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; });
  await page.mouse.move(r.x + r.w * 0.7, r.y + r.h * 0.6);
  await page.mouse.down();
  for (let k = 1; k <= 10; k++) { await page.mouse.move(r.x + r.w * (0.7 - k * 0.04), r.y + r.h * 0.6); await page.waitForTimeout(16); }
  await page.mouse.up();
  await page.waitForTimeout(500);
  comprobar(await i() === 1, 'arrastrar con el ratón hacia la izquierda pasa a la siguiente foto');
  comprobar(await page.evaluate(() => document.getElementById('gablete-pie').textContent === document.querySelector('.gablete__foto[data-i="1"] figcaption').textContent && document.querySelectorAll('#gablete-puntos [aria-current="true"]').length === 1), 'el pie y los puntos siguen a la foto');
  await page.focus('#gablete');
  await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight');
  comprobar(await i() === 3, 'teclado (→ →) avanza');
  const nFotos = await page.evaluate(() => document.querySelectorAll('.gablete__foto').length);
  for (let k = 3; k < nFotos; k++) await page.click('.gablete__btn[data-dir="1"]');
  comprobar(await i() === 0, 'el botón › da la vuelta al principio');
  await page.click('#gablete-puntos button[data-ir="2"]');
  comprobar(await i() === 2, 'los puntos llevan a su foto');
  await cap(page, '02-portada');
  await ctx.close();
}
{
  // toque real (CDP) en el móvil: de lado cambia la foto, de arriba abajo hace scroll
  const { ctx, page } = await nueva(MOVIL, { script: sinCookies });
  await page.goto(BASE);
  await esperarCortina(page, 1600);
  const cdp = await ctx.newCDPSession(page);
  const toque = (t, x, y) => cdp.send('Input.dispatchTouchEvent', { type: t, touchPoints: t === 'touchEnd' ? [] : [{ x, y }] });
  const r = await page.evaluate(() => { const b = document.getElementById('gablete').getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; });
  await toque('touchStart', r.x + r.w * 0.8, r.y + r.h * 0.6);
  for (let k = 1; k <= 10; k++) { await toque('touchMove', r.x + r.w * (0.8 - k * 0.06), r.y + r.h * 0.6); await page.waitForTimeout(16); }
  await toque('touchEnd', 0, 0);
  await page.waitForTimeout(500);
  comprobar(await page.evaluate(() => window.__casal.gablete.actual()) === 1, 'móvil: el dedo de lado cambia la foto');
  const y0 = await page.evaluate(() => scrollY);
  await toque('touchStart', r.x + r.w * 0.5, r.y + r.h * 0.8);
  for (let k = 1; k <= 10; k++) { await toque('touchMove', r.x + r.w * 0.5, r.y + r.h * 0.8 - k * 22); await page.waitForTimeout(16); }
  await toque('touchEnd', 0, 0);
  await page.waitForTimeout(900);
  comprobar(await page.evaluate(() => scrollY) > y0 + 60 && await page.evaluate(() => window.__casal.gablete.actual()) === 1, 'móvil: el dedo de arriba abajo hace scroll y no cambia la foto');
  await ctx.close();
}

}

/* ================= 3. bajo el tejado ================= */
if (toca(3)) {
console.log('\n3. Habitaciones');
{
  const { ctx, page } = await nueva({}, { script: sinCookies });
  await page.goto(BASE);
  await esperarCortina(page);
  await bajarA(page, '.seccion', 120);
  // las partes del plano y de los lados salen de datos/habitaciones.json (CA-15, sección 11);
  // las fichas y su «Ver fechas» están en /tu-habitacion/ (CA-13, sección 11)
  // los dos lados (spec 001 §3.4.4): A abierto; la pestaña B lo cambia y la flecha vuelve a A con el foco
  const ver = () => page.evaluate(() => ['lado-a', 'lado-b'].map((id) => getComputedStyle(document.getElementById(id)).display !== 'none').join());
  const inicio = await ver();
  await page.click('#lado-b-pest');
  const conB = await ver();
  await page.keyboard.press('ArrowLeft');
  const vuelta = { ver: await ver(), foco: await page.evaluate(() => document.activeElement?.id) };
  comprobar(inicio === 'true,false' && conB === 'false,true' && vuelta.ver === 'true,false' && vuelta.foco === 'lado-a-pest', '§3.4.4 · los dos lados: A abierto, la pestaña B lo cambia y la flecha vuelve a A con el foco', { inicio, conB, vuelta });
  // B del plano abre su lado y lleva a él, con el foco en su pestaña
  await bajarA(page, '#plano', 120);
  await page.click('.seccion__lado[data-pest="lado-b-pest"]');
  await page.waitForFunction(() => { const r = document.getElementById('fachadas').getBoundingClientRect(); return r.top > -10 && r.top < innerHeight * 0.5; }, null, { timeout: 4000 }).catch(() => {});
  const trasB = { ver: await ver(), foco: await page.evaluate(() => document.activeElement?.id), top: await page.evaluate(() => Math.round(document.getElementById('fachadas').getBoundingClientRect().top)) };
  comprobar(trasB.ver === 'false,true' && trasB.foco === 'lado-b-pest' && trasB.top > -10 && trasB.top < 450, '§3.4.4 · B del plano abre el lado de la terraza común y lleva a él', trasB);
  await cap(page, '03-habitaciones');
  comprobar(page._errores.length === 0, 'sin errores', page._errores);
  await ctx.close();
}
{
  // en el móvil el panel va entre el plano y los lados: al tocar una parte de un lado, el panel se acerca
  const { ctx, page } = await nueva(MOVIL, { script: sinCookies });
  await page.goto(BASE);
  await esperarCortina(page);
  await bajarA(page, '#fachadas', 120);
  await page.locator('.zona[data-k="comedor"] .luz').first().click();
  await page.waitForFunction(() => { const r = document.getElementById('seccion-panel').getBoundingClientRect(); return r.top > -10 && r.top < innerHeight * 0.7; }, null, { timeout: 4000 }).catch(() => {});
  const p = await page.evaluate(() => ({ zona: document.querySelector('#seccion-panel .seccion__ficha')?.dataset.zona, top: Math.round(document.getElementById('seccion-panel').getBoundingClientRect().top), alto: innerHeight, ancho: document.documentElement.scrollWidth, vw: innerWidth }));
  comprobar(p.zona === 'comedor' && p.top > -10 && p.top < p.alto * 0.7 && p.ancho <= p.vw, '§3.4.4 · 390 px: al tocar el comedor en el lado A el panel se acerca, sin desplazamiento horizontal', p);
  comprobar(page._errores.length === 0, 'móvil: sin errores', page._errores);
  await ctx.close();
}

}

/* ================= 4. el Pico, hoy ================= */
if (toca(4)) {
console.log('\n4. El Pico');
{
  const { ctx, page } = await nueva({}, { script: sinCookies });
  await page.goto(BASE);
  await esperarCortina(page);
  await bajarA(page, '#pico', 0);
  await page.waitForTimeout(1200);
  const d = await page.evaluate(() => ({ h: document.getElementById('pico-hora').textContent, t: document.getElementById('pico-tramos').textContent, f: document.getElementById('pico-fuente').textContent, r: document.getElementById('pico-refran').textContent, nub: +getComputedStyle(document.getElementById('pico-nubes')).opacity }));
  const mins = (s) => +s.slice(0, 2) * 60 + +s.slice(3, 5);
  comprobar(/^\d\d:\d\d$/.test(d.h) && mins(d.h) > 6 * 60 + 40 && mins(d.h) < 9 * 60 + 20, 'dato en vivo: la hora de salida del sol hoy en Lestedo es creíble', d.h);
  comprobar(/abril/.test(d.t) && /mayo/.test(d.t) && /agosto/.test(d.t), 'el sol por detrás del Pico: finales de abril–mayo y agosto', d.t);
  comprobar(/dato de las 12:00/.test(d.f) && /toquilla/.test(d.r) && d.nub > 0.6, 'el tiempo de la cumbre llega solo al acercarse y pone toquilla con nubes bajas', d);
  comprobar(await page.evaluate(() => !document.querySelector('#pico input, #pico-lluvia-btn') && /72 %/.test(document.getElementById('pico-dato').textContent)), 'sin deslizador ni botones: solo el dato real de nubes');
  // el cielo de ahora: noche de luna llena, amanecer junto al Pico y mediodía
  const noche = await page.evaluate(() => window.__cielo('2025-11-05T23:30:00Z'));
  comprobar(noche.solAlt < -18 && noche.estrellas > 0.9 && noche.luz > 0.97 && noche.lunaVe && /^#0[0-9a-f]/.test(noche.cielo), 'noche de luna llena: cielo oscuro, estrellas y la luna llena en el dibujo', noche);
  const alba = await page.evaluate(() => window.__cielo('2026-05-03T06:40:00Z'));
  comprobar(alba.solAlt > 9 && alba.solAlt < 16 && alba.solVe && alba.estrellas < 0.1, 'el 3 de mayo, a media mañana, el sol asoma sobre el Pico', alba);
  const mediodia = await page.evaluate(() => window.__cielo('2026-10-16T12:30:00Z'));
  comprobar(mediodia.solVe && mediodia.solAlt > 30 && mediodia.estrellas === 0, 'a mediodía el sol está alto, hacia el sur, y es de día', mediodia);
  comprobar(await page.evaluate(() => /^Ahora, a las \d\d:\d\d, en Lestedo es de día( y asoma la luna[^.]*)?\.$/.test(document.getElementById('pico-cielo-txt').textContent)), 'el texto dice la hora, el momento del día y, si se ve, la luna (sin porcentajes)', await page.evaluate(() => document.getElementById('pico-cielo-txt').textContent));
  // el 3D (IGN) no se prueba con Playwright (CA-24, ../CLAUDE.md): Three.js no se descarga
  // (nueva() lo corta) y del 3D solo se mira que su contenedor existe; lo demás, a mano (T01, «A mano» 1)
  comprobar(await page.evaluate(() => !!document.getElementById('pico-vista') && !document.querySelector('#pico-vista canvas') && getComputedStyle(document.getElementById('pico-dibujo')).display !== 'none' && document.getElementById('pico-mando3d').hidden), 'el Pico: el contenedor del 3D existe y, sin Three.js, se queda el dibujo del cielo');
  await cap(page, '04-pico');
  comprobar(page._errores.length === 0, 'sin errores', page._errores);
  await ctx.close();
}
{
  const { ctx, page } = await nueva({}, { script: sinCookies, tiempo: 'caido' });
  await page.goto(BASE);
  await esperarCortina(page);
  await bajarA(page, '#pico', 0);
  await page.waitForTimeout(1500);
  comprobar(await page.evaluate(() => /no llega/.test(document.getElementById('pico-dato').textContent) && /se mira al Pico/.test(document.getElementById('pico-refran').textContent)), 'si Open-Meteo falla, lo dice y no inventa refrán');
  await ctx.close();
}

}

/* Ayudas del calendario de la portada (spec 003 §3.2): las usan la sección 5 y la 20. */
const CASA_DATOS = JSON.parse(fs.readFileSync(path.join(RAIZ, 'datos', 'casa.json'), 'utf8'));
const PLAZAS = CASA_DATOS.temporadas.entera.plazas;
const MOTOR = (page) => page.evaluate(() => {
  const txt = (s) => (document.querySelector(s)?.textContent || '').replace(/\s+/g, ' ').trim();
  return { ini: window.__motor?.st.ini || null, fin: window.__motor?.st.fin || null, tit: [...document.querySelectorAll('#motor .mes__tit')].map((h) => h.textContent),
    modo: txt('#motor-modo'), msg: txt('#motor-msg'), estancia: txt('#motor-estancia'), avisos: txt('#motor-avisos'), ver: document.getElementById('motor-ver')?.getAttribute('aria-disabled') };
});
const DIAS = (page) => page.$$eval('#motor .dia[data-k]', (bs) => bs.map((b) => ({ k: b.dataset.k, off: b.getAttribute('aria-disabled') === 'true', tab: b.getAttribute('tabindex'), et: b.getAttribute('aria-label') })));
const pulsar = async (page, ...ks) => { for (const k of ks) await page.click(`#motor [data-k="${k}"]`); };
const irMes = (page, m) => page.evaluate((x) => window.CASALmotor.irMes(x), m);
// los botones de los meses de «Dos casas en una» (Ene…Dic), encima del calendario
const botonMes = async (page, m) => { await page.click(`#anyo-meses button:nth-child(${m + 1})`); return MOTOR(page); };
// `ruta`: la portada de otro idioma ('en/', 'fr/'; spec 004)
const aLaPortada = async (page, buscar = '', ruta = '') => { await page.goto(BASE + ruta + buscar); await esperarCortina(page, 200); await page.waitForSelector('#motor-ver'); await bajarA(page, '#motor', 80); };
// no navega: la dirección sigue siendo la misma un rato después de pulsar
const quieta = async (page, sel) => { const antes = page.url(); await page.click(sel, { force: true }); await page.waitForTimeout(300); return page.url() === antes; };
/* El datos-casa de la portada (o de la página de `ruta`) cambiado por `cambiar`
   (PD-9): se sirve el HTML de siempre con el JSON cambiado. Devuelve si ya se
   ha cambiado alguna vez. */
async function conCasa(ctx, cambiar, ruta = '/') {
  let cambiado = false;
  await ctx.route((u) => u.origin === ORIGEN && u.pathname === ruta, async (r) => {
    const res = await r.fetch();
    const html = (await res.text()).replace(/(<script type="application\/json" id="datos-casa">)([\s\S]*?)(<\/script>)/, (m, a, json, b) => { const c = JSON.parse(json); cambiar(c); cambiado = true; return a + JSON.stringify(c) + b; });
    await r.fulfill({ response: res, body: html });
  });
  return () => cambiado;
}
/* La portada con el reloj del navegador a las 12:00 de `dia` (AAAA-MM-DD),
   puesto antes del goto, y, con `casa`, el datos-casa cambiado. Con `ruta`
   ('en/', 'fr/'), la portada de ese idioma (spec 004). */
async function calendario(dia, { buscar = '', casa = null, op = {}, script = sinCookies, mrplan = 'cortar', ruta = '' } = {}) {
  const { ctx, page } = await nueva(op, { script, mrplan });
  const cambiado = casa ? await conCasa(ctx, casa, '/' + ruta) : () => false;
  await page.clock.install({ time: new Date(`${dia}T12:00:00`) });
  await aLaPortada(page, buscar, ruta);
  return { ctx, page, cambiado };
}

// datos-casa con la ventana de «solo el año en curso», que la web sabe hacer aunque hoy no la use (D-036)
const soloEsteAnyo = (c) => { c.reservas.solo_anyo_en_curso = true; };

/* ================= 5. dos casas en una: los meses y el calendario (spec 003 §3.2) ================= */
if (toca(5)) {
console.log('\n5. Meses y calendario de reservas');
/* El calendario de la 003: sin ocupación, precios, personas ni pasos. Con la
   003 (PD-11) se borraron las pruebas del motor viejo que probaban lo que la
   spec quita: los precios (casa entera 1 y 2 noches, una clásica, el
   anticipo), los pasos «Tus datos», «Anticipo» y «Confirmación» (con su
   localizador CDC-… y su «demostración»), el «próximo fin de semana libre» de
   ejemplo y el aviso «cruza el cambio de temporada». Los botones de los
   meses que llevan al mes y la Navidad cerrada siguen, en CA-8 y CA-3. El
   anillo del año se quitó a petición de Patricia (2026-12-10): con él, sus
   pruebas del lado (anyo__modo), del arco de la casa entera y del aro de la
   piscina.
   Cada criterio con fecha fija el reloj del navegador con page.clock.install
   antes del goto (PD-8); los que piden otro casa.json cambian el datos-casa
   de la portada con un route (PD-9). */
{
  // reloj a 18-11-2026: la ventana (CA-2), los meses (CA-8), las flechas y ?tipo= sin estancia (CA-7)
  // con solo_anyo_en_curso: true en el datos-casa (hoy es false, D-036)
  const { ctx, page } = await calendario('2026-11-18', { casa: soloEsteAnyo });
  const ini = await MOTOR(page);
  // la sección ya no tiene el anillo: solo los doce botones de los meses (el de este mes, pulsado), sin la nota
  const sec = await page.evaluate(() => ({
    anillo: ['anyo-rueda', 'anyo-mes', 'anyo-modo', 'anyo-finca'].filter((id) => document.getElementById(id)),
    botones: [...document.querySelectorAll('#anyo-meses button')].map((b) => b.textContent),
    pulsado: document.querySelector('#anyo-meses button[aria-pressed="true"]')?.getAttribute('aria-label'),
    nota: !!document.querySelector('#reserva .anyo__nota'),
  }));
  comprobar(sec.anillo.length === 0 && sec.botones.join() === 'Ene,Feb,Mar,Abr,May,Jun,Jul,Ago,Sep,Oct,Nov,Dic' && sec.pulsado === 'Noviembre' && !sec.nota,
    '«Dos casas en una» sin el anillo: los doce botones de los meses (noviembre pulsado) y sin la nota de las épocas (D-032)', sec);
  // las flechas: «Mes anterior» apagada en el primer mes; «Mes siguiente» avanza y «Mes anterior» vuelve
  const flechas0 = await page.evaluate(() => ({ prev: document.getElementById('motor-prev').disabled, next: document.getElementById('motor-next').disabled }));
  await page.click('#motor-next');
  const tras = await MOTOR(page);
  await page.click('#motor-prev');
  const vuelta = await MOTOR(page);
  comprobar(flechas0.prev && !flechas0.next && tras.tit[0] === 'Diciembre de 2026' && vuelta.tit[0] === 'Noviembre de 2026' && tras.modo === 'Casa entera, bajo petición · nov–mar',
    '003 · las flechas: en noviembre «Mes anterior» está apagada; «Mes siguiente» lleva a diciembre y «Mes anterior» vuelve a noviembre', { flechas0, tras: tras.tit, vuelta: vuelta.tit });
  comprobar(ini.tit.join(' · ') === 'Noviembre de 2026 · Diciembre de 2026' && !ini.ini && !ini.fin && ini.ver === 'true' && /Elige el día de llegada en el calendario\./.test(ini.avisos),
    '003 CA-2 · reloj a 18-11-2026: el calendario arranca en noviembre, con dos meses y sin fechas elegidas', ini);
  const d = await DIAS(page);
  const pasados = d.filter((x) => x.k >= '2026-11-01' && x.k < '2026-11-18');
  const abiertos = d.filter((x) => x.k >= '2026-11-18' && x.k <= '2026-12-31' && !/-12-(24|25|31)$/.test(x.k));
  const cerrados = d.filter((x) => /^2026-12-(24|25|31)$/.test(x.k));
  comprobar(pasados.length === 17 && pasados.every((x) => x.off && x.tab === '-1'), '003 CA-2 · los 17 días antes del 18 de noviembre, apagados y fuera del tabulador', pasados.filter((x) => !x.off || x.tab !== '-1'));
  comprobar(abiertos.length === 13 + 28 && abiertos.every((x) => !x.off), '003 CA-2 · del 18 de noviembre al 30 de diciembre se puede elegir cada día, salvo el 24, el 25 y el 31', abiertos.filter((x) => x.off).map((x) => x.k));
  comprobar(cerrados.length === 3 && cerrados.every((x) => x.off && x.tab === '-1' && /cerrada/.test(x.et)), '003 CA-2 · el 24, el 25 y el 31 de diciembre, apagados y con «cerrada» en su etiqueta', cerrados);
  // CA-8: el botón de diciembre lleva el calendario a diciembre, en modo casa entera
  const dic = await botonMes(page, 11);
  const pulsadoDic = await page.evaluate(() => document.querySelector('#anyo-meses button[aria-pressed="true"]')?.getAttribute('aria-label'));
  comprobar(dic.tit[0] === 'Diciembre de 2026' && dic.modo === 'Casa entera, bajo petición · nov–mar' && !dic.msg && pulsadoDic === 'Diciembre',
    '003 CA-8 · el botón «Dic» lleva el calendario a diciembre, con el rótulo «Casa entera, bajo petición · nov–mar», y queda pulsado', { ...dic, pulsadoDic });
  // enero de 2027, el mes de después del año en curso: se ve apagado, con su aviso, y no se pasa de ahí
  const ene = await MOTOR(page);
  const dEne = (await DIAS(page)).filter((x) => x.k.startsWith('2027-01-'));
  const aviso = await page.evaluate(() => [...document.querySelectorAll('#motor .mes__aviso')].map((p) => p.textContent));
  comprobar(ene.tit[1] === 'Enero de 2027' && dEne.length === 31 && dEne.every((x) => x.off) && aviso.length === 1 && aviso[0] === 'Las fechas de 2027 se abren a reserva el 1 de enero. Mientras, llama o escribe por WhatsApp al 698 148 323.',
    '003 CA-2 · enero de 2027 sale apagado con «Las fechas de 2027 se abren a reserva el 1 de enero…»', { tit: ene.tit, apagados: dEne.filter((x) => x.off).length, aviso });
  // CA-8 (D-035): un mes fuera de la ventana (julio ya es de 2027) lo dice y el calendario va a él, apagado y con un solo aviso
  // el aviso sale justo debajo de los botones (visible), no solo al pie del calendario, que puede quedar fuera de la pantalla
  const jul = await botonMes(page, 6);
  const avJul = await page.evaluate(() => { const p = document.getElementById('anyo-aviso'), b = document.getElementById('anyo-meses'); const r = p && p.getBoundingClientRect(), rb = b.getBoundingClientRect(); return { txt: p && p.textContent, visible: !!p && r.height > 0, justoDebajo: !!p && r.top >= rb.bottom - 1 && r.top - rb.bottom < 40 }; });
  comprobar(avJul.visible && avJul.justoDebajo && /Las fechas de 2027 se abren a reserva el 1 de enero/.test(avJul.txt) && jul.tit.join(' · ') === 'Julio de 2027 · Agosto de 2027', '003 CA-8 · «Jul» (de 2027, fuera de la ventana) enseña el aviso «Las fechas de 2027 se abren…» justo debajo de los botones y lleva el calendario a julio de 2027', { ...avJul, tit: jul.tit });
  const dJul = await DIAS(page);
  const avisosJul = await page.evaluate(() => [...document.querySelectorAll('#motor .mes')].map((m) => m.querySelectorAll('.mes__aviso').length));
  comprobar(dJul.length === 62 && dJul.every((x) => x.off && x.tab === '-1') && avisosJul.join() === '1,0', '003 CA-8 · julio y agosto de 2027 salen apagados, con el aviso una sola vez', { abiertos: dJul.filter((x) => !x.off).map((x) => x.k), avisosJul });
  // cada botón lleva a su mes, también el último (octubre de 2027) y el de este mes; desde uno lejano, la flecha retrocede de uno en uno
  const doce = [];
  for (let m = 0; m < 12; m++) doce.push((await botonMes(page, m)).tit[0]);
  const NOMBRES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
  comprobar(doce.join() === NOMBRES.map((n, m) => `${n} de ${m >= 10 ? 2026 : 2027}`).join(), '003 CA-8 · los doce botones llevan el calendario cada uno a su mes', doce);
  await botonMes(page, 9);
  const topeOct = await page.evaluate(() => document.getElementById('motor-next').disabled);
  await page.click('#motor-prev');
  const sep = await MOTOR(page);
  comprobar(topeOct && sep.tit[0] === 'Septiembre de 2027', '003 CA-8 · en octubre de 2027 «Mes siguiente» está apagada y «Mes anterior» lleva a septiembre', { topeOct, tit: sep.tit });
  const avDic = await botonMes(page, 11).then(() => page.evaluate(() => document.getElementById('anyo-aviso').textContent === ''));
  comprobar(avDic, '003 CA-8 · pulsar «Dic» después quita el aviso', avDic);
  await pulsar(page, '2026-12-10');
  comprobar((await MOTOR(page)).ini === '2026-12-10', '003 CA-2 · un día de diciembre de 2026 se elige como llegada');
  comprobar(page._errores.length === 0, '003 · reloj a 18-11-2026: sin errores', page._errores);
  // CA-7 sin estancia: en lo que queda de 2026 no hay noches de habitaciones
  await aLaPortada(page, '?tipo=torre#reserva');
  const torre = await MOTOR(page);
  comprobar(torre.avisos.includes('La Torre se reserva de abril a octubre. Las fechas de 2027 se abren a reserva el 1 de enero. Mientras, por teléfono o WhatsApp.') && !/Has elegido/.test(torre.avisos),
    '003 CA-7 · reloj a 18-11-2026, ?tipo=torre sin estancia: «La Torre se reserva de abril a octubre. Las fechas de 2027 se abren a reserva el 1 de enero…» y no «Has elegido»', torre.avisos);
  comprobar(page._errores.length === 0, '003 CA-7 · reloj a 18-11-2026: sin errores', page._errores);
  await ctx.close();
}
{
  // D-036, reloj a 30-12-2026 y los datos de hoy: se elige cualquier mes de los doce que vienen; lo que hay libre lo dice Mr Plan
  const { ctx, page } = await calendario('2026-12-30');
  const doce = [];
  for (let m = 0; m < 12; m++) {
    const c = await botonMes(page, m);
    const abiertos = (await DIAS(page)).filter((x) => !x.off && x.k.slice(5, 7) === String(m + 1).padStart(2, '0')).length;
    const avisos = await page.evaluate(() => document.getElementById('anyo-aviso').textContent + [...document.querySelectorAll('#motor .mes__aviso')].map((p) => p.textContent).join(''));
    doce.push({ tit: c.tit[0], abiertos, avisos });
  }
  const NOMBRES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
  comprobar(doce.every((x, m) => x.tit === `${NOMBRES[m]} de ${m === 11 ? 2026 : 2027}` && x.abiertos > 0 && !x.avisos), 'D-036 · reloj a 30-12-2026: los doce botones llevan cada uno a su mes, con días que se pueden elegir y sin el aviso del 1 de enero', doce);
  await botonMes(page, 3);
  await pulsar(page, '2027-04-03', '2027-04-07');
  const abr = await MOTOR(page);
  await page.click('#motor-ver');
  await page.waitForURL((u) => u.pathname === '/reserva-aqui/', { timeout: 8000 }).catch(() => {});
  const u = new URL(page.url());
  const fechas = await page.waitForSelector('.mrplan__fechas', { timeout: 8000 }).then((e) => e.textContent()).catch(() => '');
  comprobar(abr.ini === '2027-04-03' && abr.fin === '2027-04-07' && abr.ver === 'false' && !abr.msg && u.search === '?llegada=2027-04-03&noches=4' && /3 de abril de 2027 al .+ 7 de abril de 2027 · 4 noches/.test(fechas),
    'D-036 · del 3 al 7 de abril de 2027 se elige ya en diciembre de 2026 y llega a /reserva-aqui/ con sus fechas', { ...abr, url: u.search, fechas });
  comprobar(page._errores.length === 0, 'D-036 · sin errores', page._errores);
  await ctx.close();
}
{
  // CA-3, reloj a 01-12-2026: las noches cerradas de diciembre
  const { ctx, page } = await calendario('2026-12-01');
  const c = (await DIAS(page)).filter((x) => /^2026-12-(24|25|31)$/.test(x.k));
  comprobar(c.length === 3 && c.every((x) => x.off && x.tab === '-1'), '003 CA-3 · reloj a 01-12-2026: el 24, el 25 y el 31 con aria-disabled', c);
  // la llegada el 24 no vale (el clic se fuerza: el botón está apagado)
  await page.click('#motor [data-k="2026-12-24"]', { force: true });
  const n24 = await MOTOR(page);
  await pulsar(page, '2026-12-23', '2026-12-24');
  const a = await MOTOR(page);
  comprobar(!n24.ini && a.ini === '2026-12-23' && a.fin === '2026-12-24' && a.ver === 'false' && !a.msg && /1 noche/.test(a.estancia),
    '003 CA-3 · el 24 no vale como llegada; llegada el 23 y salida el 24 sí (el día cerrado vale como salida)', { llegada24: n24.ini, ...a });
  await pulsar(page, '2026-12-23', '2026-12-26');
  const b = await MOTOR(page);
  comprobar(b.ini === '2026-12-23' && !b.fin && b.msg === 'La casa está cerrada la noche del 24 de diciembre: elige otra salida.' && b.ver === 'true',
    '003 CA-3 · llegada el 23 y salida el 26: «La casa está cerrada la noche del 24 de diciembre: elige otra salida.» y no se acepta', b);
  comprobar(page._errores.length === 0, '003 CA-3 · sin errores', page._errores);
  await ctx.close();
}
{
  // CA-2, reloj a 02-01-2027: ya se abre todo 2027
  const { ctx, page } = await calendario('2027-01-02');
  await irMes(page, 6);
  await pulsar(page, '2027-07-10');
  const m = await MOTOR(page);
  const pulsado = await page.getAttribute('#motor [data-k="2027-07-10"]', 'aria-pressed');
  comprobar(m.tit[0] === 'Julio de 2027' && m.ini === '2027-07-10' && pulsado === 'true', '003 CA-2 · reloj a 02-01-2027: el 10 de julio de 2027 se elige', { ...m, pulsado });
  comprobar(page._errores.length === 0, '003 CA-2 · reloj a 02-01-2027: sin errores', page._errores);
  await ctx.close();
}
{
  // reloj a 01-03-2027: la leyenda, el teclado, la casa entera, el cambio de temporada y el botón (CA-4, CA-5, CA-23, CA-30, CA-33)
  const { ctx, page } = await calendario('2027-03-01');
  const ley = await page.$$eval('#motor .motor__ley span', (s) => s.map((x) => x.textContent.trim()));
  comprobar(ley.join(' · ') === 'Tu estancia · Cerrada · Bajo petición', '003 CA-33 · la leyenda del calendario es «Tu estancia», «Cerrada» y «Bajo petición»', ley);
  // CA-4: sin fechas, el botón está apagado y no navega
  const sin = await MOTOR(page);
  const quieto1 = await quieta(page, '#motor-ver');
  const msg1 = (await MOTOR(page)).msg;
  comprobar(sin.ver === 'true' && quieto1 && msg1 === 'Elige primero el día de llegada.', '003 CA-4 · sin fechas, «Ver disponibilidad y precio» tiene aria-disabled="true", no navega y dice «Elige primero el día de llegada.»', { ver: sin.ver, quieto1, msg1 });
  // CA-23: con el tabulador, de la flecha al botón, pasando por cada día elegible y por ninguno apagado
  await page.focus('#motor-next');
  const paso = [];
  for (let i = 0; i < 120; i++) {
    await page.keyboard.press('Tab');
    const a = await page.evaluate(() => { const e = document.activeElement; return { k: e?.dataset?.k || null, id: e?.id || '', apagado: e?.getAttribute('aria-disabled') === 'true', enMotor: !!e?.closest('#motor') }; });
    if (!a.enMotor) break;
    paso.push(a);
    if (a.id === 'motor-ver') break;
  }
  const elegibles = (await DIAS(page)).filter((x) => !x.off).map((x) => x.k);
  const conFoco = paso.filter((x) => x.k).map((x) => x.k);
  comprobar(paso.length > 0 && paso[paso.length - 1].id === 'motor-ver' && paso.every((x) => !x.k || !x.apagado) && elegibles.length === 31 + 30 && conFoco.join() === elegibles.join(),
    `003 CA-23 · con el tabulador se llega a cada uno de los ${elegibles.length} días elegibles, en orden, y al botón; ningún día apagado recibe el foco`, { pasos: paso.length, ultimo: paso[paso.length - 1], faltan: elegibles.filter((k) => !conFoco.includes(k)).slice(0, 5), apagados: paso.filter((x) => x.k && x.apagado) });
  // CA-23: con Intro se eligen la llegada y la salida
  await page.focus('#motor [data-k="2027-03-10"]');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab'); await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  const tec = await page.evaluate(() => ({ foco: document.activeElement?.dataset?.k, pulsados: [...document.querySelectorAll('#motor .dia[aria-pressed="true"]')].map((b) => b.dataset.k), vivos: ['motor-msg', 'motor-avisos'].map((id) => document.getElementById(id).getAttribute('aria-live')) }));
  comprobar(tec.foco === '2027-03-12' && tec.pulsados.join() === '2027-03-10,2027-03-12' && tec.vivos.every((v) => v === 'polite'),
    '003 CA-23 · con Intro se eligen la llegada y la salida (las dos con aria-pressed="true", el foco sigue en el día) y los mensajes van en aria-live', tec);
  // CA-5: una estancia de marzo, el mensaje de la casa entera con su WhatsApp
  const ent = await page.evaluate(() => { const p = document.querySelector('#motor-avisos .motor__entera'), a = p?.querySelector('a'); return { txt: (p?.textContent || '').replace(/\s+/g, ' ').trim(), href: a?.getAttribute('href'), target: a?.getAttribute('target'), rel: a?.getAttribute('rel') || '' }; });
  comprobar(ent.txt.startsWith(`De noviembre a marzo, online solo la Casa Pequena. La casa grande entera, para grupos de hasta ${PLAZAS}, se pide por teléfono o WhatsApp. Pedir la casa entera por WhatsApp`) && ent.href === 'https://wa.me/34698148323' && ent.target === '_blank' && /\bnoopener\b/.test(ent.rel),
    '003 CA-5 · una estancia de marzo enseña el mensaje de la casa entera con «Pedir la casa entera por WhatsApp» a wa.me/34698148323 (target _blank, rel noopener)', ent);
  // CA-30: la entradilla (la construcción) y el JS dicen los mismos meses, los de casa.json
  const entradilla = await page.evaluate(() => document.querySelector('#reserva .sec-cab .suave').textContent.replace(/\s+/g, ' '));
  const modoMar = (await MOTOR(page)).modo;
  comprobar(entradilla.includes('Habitaciones con desayuno, de abril a octubre.') && entradilla.includes(`Y de noviembre a marzo, la casa entera para grupos de hasta ${PLAZAS} `) && ent.txt.toLowerCase().startsWith('de noviembre a marzo,') && modoMar === 'Casa entera, bajo petición · nov–mar',
    '003 CA-30 · la entradilla y el JS (el rótulo y el mensaje de la casa entera) dicen los meses de las temporadas de casa.json', { entradilla, modoMar });
  // CA-4: con solo la llegada, el botón sigue sin navegar
  await pulsar(page, '2027-03-30');
  const quieto2 = await quieta(page, '#motor-ver');
  const msg2 = (await MOTOR(page)).msg;
  comprobar(quieto2 && msg2 === 'Falta el día de salida.', '003 CA-4 · con la llegada y sin la salida, el botón no navega y dice «Falta el día de salida.»', { quieto2, msg2 });
  // CA-33: del 30 de marzo al 2 de abril, que cruza el cambio de temporada
  await pulsar(page, '2027-04-02');
  const cruce = await MOTOR(page);
  comprobar(cruce.ini === '2027-03-30' && cruce.fin === '2027-04-02' && !cruce.msg && /3 noches/.test(cruce.estancia) && /online solo la Casa Pequena/.test(cruce.avisos) && !/cambio de temporada/.test(cruce.avisos + cruce.msg),
    '003 CA-33 · del 30 de marzo al 2 de abril se acepta (3 noches, sin aviso de cambio de temporada) y enseña el mensaje de la casa entera', cruce);
  // CA-5 (y no): una estancia de julio no enseña el mensaje de la casa entera
  await irMes(page, 6);
  await pulsar(page, '2027-07-10', '2027-07-13');
  const julio = await MOTOR(page);
  comprobar(julio.ini === '2027-07-10' && julio.fin === '2027-07-13' && julio.ver === 'false' && !(await page.$('#motor-avisos .motor__entera')) && !/casa grande entera/.test(julio.avisos),
    '003 CA-5 · una estancia de julio no enseña el mensaje de la casa entera', julio);
  // CA-4: con fechas, el botón lleva a /reserva-aqui/ y deja la marca de la sesión (allí Mr Plan se pide y la ruta de PD-8 lo corta)
  const pedido = page.waitForRequest((q) => q.url() === MP.buscador.script, { timeout: 8000 }).catch(() => null);
  await page.click('#motor-ver');
  await page.waitForURL((u) => u.pathname === '/reserva-aqui/', { timeout: 8000 }).catch(() => {});
  const u = new URL(page.url());
  const marca = await page.evaluate(() => { try { return sessionStorage.getItem('cdc-mrplan'); } catch (e) { return 'sin sessionStorage'; } });
  comprobar(u.pathname + u.search + u.hash === '/reserva-aqui/?llegada=2027-07-10&noches=3#buscador' && marca === '1',
    '003 CA-4 · del 10 al 13 de julio, «Ver disponibilidad y precio» lleva a reserva-aqui/?llegada=2027-07-10&noches=3#buscador y deja la marca cdc-mrplan = 1', { url: u.pathname + u.search + u.hash, marca });
  const q = await pedido;
  if (q) await q.response().catch(() => null);   // a que la ruta la termine
  const fallo = q ? q.failure() : null;
  comprobar(!!q && ctx._mrplan.includes(MP.buscador.script) && !!fallo, '003 CA-28 · con la marca, /reserva-aqui/ pide el script de Mr Plan y la ruta de PD-8 lo corta (no sale a la red)', { pedido: q && q.url(), fallo });
  comprobar(page._errores.length === 0, '003 · reloj a 01-03-2027: sin errores', page._errores);
  await ctx.close();
}
{
  // CA-7, reloj a 01-03-2027: «Has elegido…» con ?tipo= válido, en singular, y nada con uno malo; CA-8 con un mes abierto
  const { ctx, page } = await calendario('2027-03-01', { buscar: '?tipo=torre#reserva' });
  await irMes(page, 6);
  await pulsar(page, '2027-07-10', '2027-07-13');
  const torre = await MOTOR(page);
  comprobar(torre.avisos.includes('Has elegido La Torre: al ver la disponibilidad, búscalo en la lista.'), '003 CA-7 · reloj a 01-03-2027, ?tipo=torre#reserva y una estancia de julio: «Has elegido La Torre: al ver la disponibilidad, búscalo en la lista.»', torre.avisos);
  await page.click('#motor-ver');
  await page.waitForURL((u) => u.pathname === '/reserva-aqui/', { timeout: 8000 }).catch(() => {});
  const u = new URL(page.url());
  comprobar(u.pathname + u.search + u.hash === '/reserva-aqui/?llegada=2027-07-10&noches=3&tipo=torre#buscador', '003 CA-7 · y la navegación lleva &tipo=torre', u.pathname + u.search + u.hash);
  await aLaPortada(page, '?tipo=clasica#reserva');
  const clasica = await MOTOR(page);
  comprobar(clasica.avisos.includes('Has elegido Clásica: al ver la disponibilidad, búscalo en la lista.'), '003 CA-7 · ?tipo=clasica dice «Clásica», en singular', clasica.avisos);
  // CA-8: el botón de un mes abierto lleva a él
  const jul = await botonMes(page, 6);
  comprobar(jul.tit[0] === 'Julio de 2027' && !jul.msg, '003 CA-8 · reloj a 01-03-2027: el botón «Jul» lleva el calendario a julio de 2027', jul);
  comprobar(page._errores.length === 0, '003 CA-7 · ?tipo= válido: sin errores', page._errores);
  const malos = {};
  for (const tipo of ['zzq7x', '%3Cscript%3E']) {
    page._errores.length = 0;
    await aLaPortada(page, `?tipo=${tipo}#reserva`);
    const m = await MOTOR(page);
    const html = await page.content();
    if (/Has elegido|se reserva/.test(m.avisos) || /zzq7x/.test(html) || page._errores.length) malos[tipo] = { avisos: m.avisos, zzq7x: /zzq7x/.test(html), errores: [...page._errores] };
  }
  comprobar(Object.keys(malos).length === 0, '003 CA-7 · ?tipo=zzq7x y ?tipo=<script> no enseñan ninguna línea de tipo, zzq7x no aparece en el HTML y no hay errores en la consola', malos);
  await ctx.close();
}
{
  // CA-6, reloj a 15-01-2027: abre_online en el datos-casa de la página (PD-9); con null, nada
  const { ctx, page } = await calendario('2027-01-15');
  const junio = async () => { await irMes(page, 5); await pulsar(page, '2027-06-10', '2027-06-12'); return MOTOR(page); };
  const sinAbre = await junio();
  const cambiado = await conCasa(ctx, (c) => { c.reservas.abre_online = '2027-02-10'; });
  await aLaPortada(page);
  const conAbre = await junio();
  comprobar(cambiado() && conAbre.fin === '2027-06-12' && conAbre.avisos.includes('Las habitaciones de abril a octubre se abren a reserva el 10 de febrero. Mientras, por teléfono o WhatsApp.') && sinAbre.fin === '2027-06-12' && !/se abren a reserva/.test(sinAbre.avisos),
    '003 CA-6 · con abre_online 2027-02-10 (datos-casa cambiado) y el reloj a 15-01-2027, una estancia de junio enseña «Las habitaciones de abril a octubre se abren a reserva el 10 de febrero…»; con null, no', { cambiado: cambiado(), sinAbre: sinAbre.avisos, conAbre: conAbre.avisos });
  comprobar(page._errores.length === 0, '003 CA-6 · sin errores', page._errores);
  await ctx.close();
}
{
  // CA-30 en el JS: con habitaciones.desde 05-01 y entera.hasta 04-30 en el datos-casa de la página (PD-9), reloj a 01-03-2027
  const { ctx, page, cambiado } = await calendario('2027-03-01', { buscar: '?tipo=torre#reserva', casa: (c) => { c.temporadas.habitaciones.desde = '05-01'; c.temporadas.entera.hasta = '04-30'; } });
  const mar = await MOTOR(page);
  await irMes(page, 4);
  const may = await MOTOR(page);
  // el botón de abril: abril pasa a ser de la casa entera
  const abr = await botonMes(page, 3);
  await pulsar(page, '2027-04-10', '2027-04-12');
  const estancia = await MOTOR(page);
  comprobar(cambiado() && mar.modo === 'Casa entera, bajo petición · nov–abr' && may.modo === 'Habitaciones · may–oct' && abr.tit[0] === 'Abril de 2027',
    '003 CA-30 · con habitaciones desde 05-01 y entera hasta 04-30 (datos-casa cambiado), el rótulo dice «Casa entera, bajo petición · nov–abr» y «Habitaciones · may–oct»', { cambiado: cambiado(), mar: mar.modo, may: may.modo, abr: abr.tit });
  comprobar(estancia.avisos.includes('De noviembre a abril, online solo la Casa Pequena.') && estancia.avisos.includes('La Torre se reserva de mayo a octubre.') && !/Mientras, por teléfono/.test(estancia.avisos),
    '003 CA-30 · y los mensajes de temporada de una estancia de abril: «De noviembre a abril, online solo la Casa Pequena…» y «La Torre se reserva de mayo a octubre.»', estancia.avisos);
  comprobar(abr.modo === 'Casa entera, bajo petición · nov–abr',
    '003 CA-30 · y con el botón «Abr», el rótulo del calendario dice que abril es de la casa entera', abr.modo);
  comprobar(page._errores.length === 0, '003 CA-30 · sin errores', page._errores);
  await ctx.close();
}

}

/* ================= 6. cabecera, cookies y pie (el tejado de la cabecera se mueve con el scroll) ================= */
if (toca(6)) {
console.log('\n6. Cabecera, cookies y pie');
{
  const { ctx, page } = await nueva({}, { movimiento: true });
  await page.goto(BASE);
  await esperarCortina(page);
  comprobar(await page.evaluate(() => getComputedStyle(document.getElementById('cookies')).display === 'flex'), 'cookies: se ven en la primera visita');
  await page.click('#ck-si');
  comprobar(await page.evaluate((k) => getComputedStyle(document.getElementById('cookies')).display === 'none' && localStorage.getItem(k) === 'si', LLAVE), 'cookies: «Entendido» las cierra y lo recuerda');
  await page.reload(); await esperarCortina(page);
  comprobar(await page.evaluate(() => document.getElementById('cookies').hidden), 'cookies: al recargar no vuelven');
  await page.evaluate((k) => localStorage.removeItem(k), LLAVE);
  await page.reload(); await esperarCortina(page);
  comprobar(await page.evaluate(() => !document.getElementById('cookies').hidden), 'cookies: borrando la marca vuelven a salir');
  await page.click('#ck-no');
  await bajarA(page, '#casa', -300);
  const est = await page.evaluate(() => ({ p: +getComputedStyle(document.querySelector('.cab__lectura')).getPropertyValue('--p'), clara: document.getElementById('cab').classList.contains('es-clara') }));
  comprobar(est.p > 0.03 && est.clara, 'el tejado de la cabecera se dora al bajar y la cabecera pasa a clara sobre «La casa»', est);
  await bajarA(page, '#habitaciones', -300);
  comprobar(await page.evaluate(() => document.getElementById('cab').classList.contains('es-oscura')), 'y a oscura sobre las habitaciones');
  // la regla de minutos ya no está en la portada (está en /entorno/): lo que se mira de las etiquetas es el mapa (CA-17, sección 12)
  await bajarTodo(page);
  comprobar(await page.evaluate(() => document.getElementById('pie').classList.contains('es-posado') && +getComputedStyle(document.querySelector('.cab__lectura')).getPropertyValue('--p') > 0.97), 'al llegar al pie, el tejado se posa sobre la C y el de la cabecera está entero');
  await page.click('#abrir-cookies');
  comprobar(await page.evaluate(() => !document.getElementById('cookies').hidden), '«Preferencias de cookies» vuelve a abrir el aviso');
  await page.click('#ck-si');
  await page.click('#mapa-btn');
  comprobar(await page.evaluate(() => !!document.querySelector('#mapa iframe') && !document.getElementById('mapa-consent')), 'el mapa de Google solo se carga al pedirlo');
  await cap(page, '06-pie');
  await ctx.close();
}

}

/* ================= 7. móvil ================= */
if (toca(7)) {
console.log('\n7. Móvil');
for (const [w, h] of [[360, 640], [375, 667], [390, 844], [768, 1024]]) {
  const { ctx, page } = await nueva({ ...MOVIL, viewport: { width: w, height: h } }, { script: sinCookies });
  await page.goto(BASE);
  await esperarCortina(page, 1200);
  const g = await page.evaluate(() => {
    const t = document.querySelector('.hero__txt').getBoundingClientRect();
    const v = document.getElementById('gablete').getBoundingClientRect();
    const cab = document.getElementById('cab').getBoundingClientRect();
    return { ancho: document.documentElement.scrollWidth, vw: innerWidth, solapa: !(v.bottom <= t.top + 1 || t.bottom <= v.top + 1), bajoCab: v.top >= cab.bottom - 30 };
  });
  comprobar(g.ancho <= g.vw, `${w}×${h}: sin scroll horizontal`, g);
  comprobar(!g.solapa && g.bajoCab, `${w}×${h}: la foto de la portada y el texto no se pisan, y la foto queda bajo la cabecera`, g);
  if (w === 390) {
    await bajarA(page, '#casa', -200);
    await page.waitForTimeout(700);
    comprobar(await page.evaluate(() => document.getElementById('barra').classList.contains('es-visible')), 'la barra fija del móvil sale al dejar la portada');
    await page.click('#menu-btn');
    await page.waitForTimeout(500);
    const mm = await page.evaluate(() => { const r = document.getElementById('menu-movil').getBoundingClientRect(); return { h: r.height, vh: innerHeight, vis: getComputedStyle(document.getElementById('menu-movil')).visibility }; });
    comprobar(mm.vis === 'visible' && Math.abs(mm.h - mm.vh) < 2, 'el menú móvil abre a pantalla completa con la cabecera ya fija', mm);
    await page.click('#menu-movil a[href="./#finca"], #menu-movil a[href="#finca"]');
    await page.waitForTimeout(1800);
    comprobar(await page.evaluate(() => !document.body.classList.contains('menu') && Math.abs(document.getElementById('finca').getBoundingClientRect().top - 80) < 70), 'un enlace del menú cierra el menú y lleva a su sección', await page.evaluate(() => Math.round(document.getElementById('finca').getBoundingClientRect().top)));
    await bajarA(page, '#motor', 80);
    comprobar(await page.evaluate(() => !document.getElementById('barra').classList.contains('es-visible')), 'la barra se aparta sobre el motor de reservas');
    await cap(page, '07-motor-390');
  }
  comprobar(page._errores.length === 0, `${w}×${h}: sin errores`, page._errores);
  await ctx.close();
}
{
  /* La tabla «de un vistazo» de /tu-habitacion/ (auditoría del 2026-12-18; WCAG 2.1.1 y 1.4.10): el
     título va fuera de la zona que se desplaza y se lee entero; la zona es una región con foco y con
     nombre; por debajo de 600 px la tabla se apila (cada dato con la etiqueta de su columna) y no se
     corta nada; en escritorio sigue siendo tabla. En castellano y en francés (las etiquetas más largas). */
  const { ctx, page } = await nueva(MOVIL, { script: sinCookies });
  const medir = () => page.evaluate(() => {
    const tit = document.getElementById('tabla-habs-tit'), zona = document.querySelector('.tabla-envoltura'), tabla = zona.querySelector('table');
    const z = zona.getBoundingClientRect();
    const celdas = [...tabla.querySelectorAll('tbody td')];
    return {
      tituloFuera: !!tit && !zona.contains(tit) && tit.nextElementSibling === zona,
      tituloEntero: tit.scrollWidth <= tit.clientWidth + 1 && tit.getBoundingClientRect().right <= innerWidth + 0.5,
      region: zona.getAttribute('role') === 'region' && zona.tabIndex === 0 && zona.getAttribute('aria-labelledby') === tit.id && tabla.getAttribute('aria-labelledby') === tit.id,
      sinCaption: !tabla.querySelector('caption'),
      desborda: zona.scrollWidth - zona.clientWidth,
      apilada: getComputedStyle(celdas[0]).display !== 'table-cell',
      cortadas: celdas.filter((c) => { const r = c.getBoundingClientRect(); return r.width < 1 || r.left < z.left - 0.5 || r.right > z.right + 0.5; }).length,
      etiquetas: celdas.slice(0, 3).map((c) => getComputedStyle(c, '::before').content),
    };
  });
  for (const ruta of ['tu-habitacion/', 'fr/chambres/']) {
    await page.goto(BASE + ruta);
    await page.waitForLoadState('load');
    await page.focus('.tabla-envoltura');
    const foco = await page.evaluate(() => document.activeElement.classList.contains('tabla-envoltura'));
    const m = await medir();
    comprobar(m.tituloFuera && m.tituloEntero && m.sinCaption && m.region && foco, `/${ruta}, 390 px: el título de la tabla va fuera de la zona que se desplaza y se lee entero; la zona es una región con foco y con su nombre`, { ...m, foco });
    comprobar(m.apilada && m.desborda <= 1 && m.cortadas === 0 && m.etiquetas.every((e) => /^"[^"]+"/.test(e)), `/${ruta}, 390 px: la tabla apilada, sin nada cortado ni que desplazar, y cada dato con la etiqueta de su columna`, m);
  }
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(BASE + 'tu-habitacion/');
  await page.waitForLoadState('load');
  const esc = await medir();
  comprobar(!esc.apilada && esc.desborda <= 1 && esc.tituloFuera, '/tu-habitacion/, 1280 px: en escritorio sigue siendo tabla, sin desplazamiento', esc);
  comprobar(page._errores.length === 0, '/tu-habitacion/ y /fr/chambres/: sin errores', page._errores);
  await ctx.close();
}
{
  // la barra del navegador del móvil sube y baja: nada se rehace ni salta
  const { ctx, page } = await nueva(MOVIL, { movimiento: true, script: () => { try { localStorage.setItem('casal-cookies', 'si'); } catch (e) {} window.__refrescos = 0; addEventListener('DOMContentLoaded', () => { const t = setInterval(() => { if (window.ScrollTrigger) { ScrollTrigger.addEventListener('refresh', () => window.__refrescos++); clearInterval(t); } }, 20); }); } });
  await page.goto(BASE);
  await esperarCortina(page, 1500);
  await bajarA(page, '#finca', 0);
  const n0 = await page.evaluate(() => window.__refrescos);
  const top0 = await page.evaluate(() => document.getElementById('pico').getBoundingClientRect().top + scrollY);
  for (let i = 0; i < 6; i++) { await page.setViewportSize({ width: 390, height: i % 2 ? 844 : 788 }); await page.waitForTimeout(260); }
  await page.waitForTimeout(500);
  const n1 = await page.evaluate(() => window.__refrescos);
  const top1 = await page.evaluate(() => document.getElementById('pico').getBoundingClientRect().top + scrollY);
  comprobar(n1 === n0, 'barra del móvil: 0 refresh de ScrollTrigger en 6 cambios', [n0, n1]);
  comprobar(Math.abs(top1 - top0) < 1, 'barra del móvil: nada se mueve de sitio', [top0, top1]);
  await page.setViewportSize({ width: 844, height: 390 });
  await page.waitForTimeout(700);
  comprobar(await page.evaluate(() => window.__refrescos) > n1, 'al girar el móvil sí se rehace');
  await ctx.close();
}

}

/* ================= 8. densidades, foco, fotos y contraste ================= */
if (toca(8)) {
console.log('\n8. Densidades, foco, fotos y contraste');
{
  const { ctx, page } = await nueva({}, { script: sinCookies });
  await page.goto(BASE);
  await esperarCortina(page);
  comprobar(await page.evaluate(() => document.getElementById('mando').hidden && getComputedStyle(document.getElementById('mando')).display === 'none'), 'sin ?revision el mando no se ve');
  await page.goto(BASE + '?revision');
  await esperarCortina(page);
  comprobar(await page.evaluate(() => !document.getElementById('mando').hidden), 'con ?revision el mando se ve');
  await page.click('#mando [data-densidad="sobria"]');
  // la tabla de las habitaciones ya no depende de la densidad: está en /tu-habitacion/ (spec 001 §9);
  // las fotos de «La casa» son ahora el carrusel de estancias
  const s = await page.evaluate(() => ({ cls: document.documentElement.classList.contains('densidad-sobria'), url: location.search, clip: getComputedStyle(document.querySelector('.estancias__pista')).clipPath }));
  comprobar(s.cls && /densidad=sobria/.test(s.url) && s.clip === 'none', 'la sobria: fotos rectas', s);
  await page.click('#mando [data-densidad="cargada"]');
  comprobar(await page.evaluate(() => !document.documentElement.classList.contains('densidad-sobria') && /polygon/.test(getComputedStyle(document.querySelector('.estancias__pista')).clipPath)), '«Bajo el tejado» vuelve a las fotos con gablete');
  // foco con la cumbrera del tejado
  await page.goto(BASE);
  await esperarCortina(page);
  await page.focus('.hero__acc .btn');
  await page.keyboard.press('Tab'); await page.keyboard.press('Shift+Tab');
  const foco = await page.evaluate(() => { const e = document.activeElement; const c = getComputedStyle(e), a = getComputedStyle(e, '::before'); return { tag: e.tagName, o: c.outlineStyle, antes: a.content, clip: a.clipPath }; });
  comprobar(foco.o === 'solid' && foco.antes === '""' && /polygon/.test(foco.clip), 'el foco del teclado lleva encima la cumbrera del tejado', foco);
  // fotos: ninguna pintada por encima de su ancho original
  await bajarTodo(page);
  const fotos = JSON.parse(fs.readFileSync(path.join(RAIZ, 'img/fotos/fotos.json'), 'utf8'));
  const orig = Object.fromEntries(fotos.map((f) => [f.nombre, f.ancho_origen]));
  const grandes = await page.evaluate((orig) => Array.from(document.querySelectorAll('picture[data-foto] img')).map((i) => ({ n: i.parentElement.dataset.foto, w: Math.round(i.getBoundingClientRect().width), vis: i.getBoundingClientRect().width > 0 })).filter((x) => x.vis && x.w > orig[x.n] * 1.05), orig);
  comprobar(grandes.length === 0, 'ninguna foto se pinta más ancha que su original (1440 px)', grandes);
  // contraste (WCAG 2) de las parejas que se usan
  const lum = (h) => { const c = h.match(/\w\w/g).map((x) => parseInt(x, 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const cr = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const tok = Object.fromEntries([...css.matchAll(/--([a-z0-9-]+):\s*(#[0-9a-f]{6})/g)].map((m) => [m[1], m[2]]));
  const parejas = [['tinta', 'cal', 4.5], ['tinta-2', 'cal', 4.5], ['oro-texto', 'cal', 4.5], ['tinta-2', 'cal-2', 4.5], ['oro-texto', 'cal-2', 4.5], ['cal', 'noche', 4.5], ['cal-3', 'noche', 4.5], ['oro-claro', 'noche', 4.5], ['oro', 'noche', 4.5], ['cal-3', 'noche-2', 4.5], ['oro-claro', 'noche-2', 4.5], ['cal-3', 'noche-3', 4.5], ['noche', 'oro-claro', 4.5], ['pino', 'niebla', 4.5], ['musgo', 'niebla', 4.5], ['tinta-2', 'niebla', 4.5], ['cal', 'tinta', 4.5]];
  const malas = parejas.map(([a, b, min]) => [a, b, Math.round(cr(tok[a], tok[b]) * 100) / 100, min]).filter((p) => !(p[2] >= p[3]));
  comprobar(malas.length === 0, `contraste: las ${parejas.length} parejas de texto pasan 4,5:1`, malas);
  comprobar(page._errores.length === 0, 'sin errores', page._errores);
  await ctx.close();
}
for (const [w, h] of [[360, 640], [390, 844], [1440, 900]]) {
  // cada página (las de mapa-url.json y el 404) se abre con su h1 y no desborda, en los dos móviles y en escritorio (spec 002 T18)
  const { ctx, page } = await nueva(w < 1000 ? { ...MOVIL, viewport: { width: w, height: h } } : {}, { script: sinCookies });
  const malas = {};
  for (const f of PAGINAS_ES) {
    await page.goto(BASE + URL_DE(f));
    const d = await page.evaluate(() => ({ h1: !!document.querySelector('h1'), ancho: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth), vw: innerWidth }));
    if (!d.h1 || d.ancho > d.vw) malas[URL_DE(f) || '/'] = d;
  }
  comprobar(Object.keys(malas).length === 0, `${w}×${h}: las ${PAGINAS_ES.length} páginas se abren y no desbordan`, malas);
  comprobar(page._errores.length === 0, `${w}×${h}: sin errores al abrirlas`, page._errores);
  await ctx.close();
}

}

/* ================= 9. el prefijo del escaparate, la 404 y las cookies entre páginas ================= */
if (toca(9)) {
console.log('\n9. Prefijo del escaparate, 404 y cookies entre páginas');
const PASADAS = [['sin prefijo', '/'], ['con el prefijo ' + PREFIJO, PREFIJO]];   // las dos, en el mismo navegador (§9)
for (const [nombre, pre] of PASADAS) {
  const { ctx, page } = await nueva({}, { script: sinCookies });
  if (pre === PREFIJO) {
    /* CA-3 (001) y CA-4 (002), con el prefijo: cada página y sus recursos (las
       fotos en diferido también), sin bajar por ella (spec 002 §9, la carga de
       la CPU): estado 200, ninguna petición da 404 y nada se pide fuera del
       prefijo. Sin prefijo lo mira la pasada con la rueda (sección 15). */
    const fuera = [];
    page.on('request', (r) => { const u = new URL(r.url()); if (u.origin === ORIGEN && !u.pathname.startsWith(pre)) fuera.push(u.pathname); });
    const malas = {};
    for (const f of PAGINAS_ES.filter((x) => x !== '404.html')) {
      page._errores.length = 0; fuera.length = 0;
      const r = await page.goto(ORIGEN + pre + URL_DE(f));
      await page.evaluate(() => document.querySelectorAll('img[loading="lazy"]').forEach((i) => { i.loading = 'eager'; }));
      await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
      const e = soloEstados(page._errores);
      if (r.status() !== 200 || e.length || fuera.length) malas[pre + URL_DE(f)] = { estado: r.status(), errores: e, fueraDelPrefijo: [...fuera] };
    }
    comprobar(Object.keys(malas).length === 0, `CA-3 y CA-4 · ${nombre}: las ${PAGINAS_ES.length - 1} páginas dan 200, ninguna petición da 404 y nada se pide fuera del prefijo`, malas);
  }
  // CA-2 bis: la 404 de una subcarpeta, con sus estilos y su logo, y «Volver a la portada» a la portada buena
  const r = await page.goto(ORIGEN + pre + 'tu-habitacion/no-existe');
  const no = await page.evaluate(() => {
    const logo = document.querySelector('.no__tejado'), b = getComputedStyle(document.body);
    return { h1: document.querySelector('h1')?.textContent.trim(), logo: !!logo && logo.complete && logo.naturalWidth > 0 && logo.getBoundingClientRect().width > 60, fondo: b.backgroundColor, margen: b.marginTop };
  });
  comprobar(r.status() === 404 && no.logo && no.fondo === 'rgb(18, 26, 36)' && no.margen === '0px', `CA-2 bis · ${nombre}: /tu-habitacion/no-existe sirve la 404 (estado 404) con sus estilos y su logo`, { estado: r.status(), ...no });
  await page.click('.no a.btn');
  await page.waitForURL((u) => u.pathname === pre, { timeout: 8000 }).catch(() => {});
  const vuelta = await page.evaluate(() => ({ ruta: location.pathname, portada: !!document.getElementById('hero') }));
  comprobar(vuelta.ruta === pre && vuelta.portada, `CA-2 bis · ${nombre}: «Volver a la portada» lleva a la portada`, vuelta);
  await ctx.close();
}
{
  // el servidor se porta como Pages: /x → /x/ y una carpeta sirve su index.html
  const r = await fetch(ORIGEN + PREFIJO + 'entorno', { redirect: 'manual' });
  comprobar(r.status === 301 && r.headers.get('location') === PREFIJO + 'entorno/', 'el servidor imita a Pages: /entorno redirige a /entorno/', [r.status, r.headers.get('location')]);
}
{
  // CA-5: aceptar las cookies en /entorno/ vale también para la portada
  const { ctx, page } = await nueva();
  await page.goto(BASE + 'entorno/');
  await page.waitForSelector('#cookies:not([hidden])', { timeout: 8000 }).catch(() => {});
  const antes = await page.evaluate(() => !document.getElementById('cookies').hidden);
  await page.click('#ck-si');
  await page.goto(BASE);
  await esperarCortina(page, 800);
  const despues = await page.evaluate(() => !document.getElementById('cookies').hidden);
  comprobar(antes && !despues, 'CA-5 · aceptar las cookies en /entorno/ y abrir la portada: el aviso no sale', { enEntorno: antes, enPortada: despues });
  await ctx.close();
}

}

/* ================= 10. el carrusel de estancias ================= */
/* La prueba del aro de la piscina del anillo (CA-12, la parte del navegador)
   se fue con el anillo (2026-12-10). La de construcción (el pie de foto y la
   lista con hasta=09-30) sigue en pruebas-build.mjs. */
if (toca(10)) {
console.log('\n10. Carrusel de estancias');
{
  // CA-14: 6 fotos; flechas, botones y puntos; el pie dice la foto que se ve y se anuncia (aria-live)
  const { ctx, page } = await nueva({}, { script: sinCookies });
  await page.goto(BASE);
  await esperarCortina(page);
  await bajarA(page, '#estancias', 140);
  const est = () => page.evaluate(() => {
    const pie = document.getElementById('estancias-pie');
    return { i: window.__casal.estancias.actual(), pie: pie.textContent, cap: document.querySelector('.estancias__foto.on figcaption')?.textContent, leibles: document.querySelectorAll('.estancias__foto:not([aria-hidden="true"])').length };
  });
  const base = await page.evaluate(() => ({ n: document.querySelectorAll('#estancias .estancias__foto').length, puntos: document.querySelectorAll('#estancias-puntos button').length, vivo: document.getElementById('estancias-pie').getAttribute('aria-live') }));
  comprobar(base.n === 6 && base.puntos === 6 && base.vivo === 'polite', 'CA-14 · el carrusel tiene 6 fotos y 6 puntos (con el salón de arriba, sin la galería, D-029), y su pie se anuncia (aria-live)', base);
  const pasos = [];
  const anotar = async (como, esperado) => { const e = await est(); pasos.push({ como, ...e, esperado }); };
  await page.focus('#estancias');
  await page.keyboard.press('ArrowRight'); await anotar('→', 1);
  await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft'); await anotar('← ←', 5);
  await page.click('.estancias__btn[data-dir="1"]'); await anotar('›', 0);
  await page.click('.estancias__btn[data-dir="-1"]'); await anotar('‹', 5);
  await page.click('#estancias-puntos button[data-ir="3"]'); await anotar('punto 4', 3);
  const malos = pasos.filter((p) => p.i !== p.esperado || p.pie !== p.cap || !p.pie || p.leibles !== 1);
  comprobar(malos.length === 0, 'CA-14 · flechas del teclado, botones y puntos cambian la foto, y el pie dice la que se ve (solo esa la lee el lector)', malos.length ? malos : undefined);
  comprobar(page._errores.length === 0, 'CA-14 · sin errores', page._errores);
  await ctx.close();
}
{
  // CA-14: deslizar con el dedo (toque real por CDP, como en el gablete); de arriba abajo, scroll
  const { ctx, page } = await nueva(MOVIL, { script: sinCookies });
  await page.goto(BASE);
  await esperarCortina(page);
  await bajarA(page, '#estancias', 160);
  const cdp = await ctx.newCDPSession(page);
  const toque = (t, x, y) => cdp.send('Input.dispatchTouchEvent', { type: t, touchPoints: t === 'touchEnd' ? [] : [{ x, y }] });
  const r = await page.evaluate(() => { const b = document.getElementById('estancias').getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; });
  await toque('touchStart', r.x + r.w * 0.85, r.y + r.h * 0.5);
  for (let k = 1; k <= 10; k++) { await toque('touchMove', r.x + r.w * (0.85 - k * 0.06), r.y + r.h * 0.5); await page.waitForTimeout(16); }
  await toque('touchEnd', 0, 0);
  await page.waitForTimeout(400);
  const lado = await page.evaluate(() => ({ i: window.__casal.estancias.actual(), pie: document.getElementById('estancias-pie').textContent, cap: document.querySelector('.estancias__foto.on figcaption')?.textContent }));
  comprobar(lado.i === 1 && lado.pie === lado.cap, 'CA-14 · móvil: el dedo de lado pasa a la siguiente foto y el pie la sigue', { ...lado, caja: r });
  const y0 = await page.evaluate(() => scrollY);
  await toque('touchStart', r.x + r.w * 0.5, r.y + r.h * 0.8);
  for (let k = 1; k <= 10; k++) { await toque('touchMove', r.x + r.w * 0.5, r.y + r.h * 0.8 - k * 18); await page.waitForTimeout(16); }
  await toque('touchEnd', 0, 0);
  await page.waitForTimeout(600);
  comprobar(await page.evaluate(() => scrollY) > y0 + 60 && await page.evaluate(() => window.__casal.estancias.actual()) === 1, 'CA-14 · móvil: el dedo de arriba abajo hace scroll y no cambia la foto');
  await ctx.close();
}

}

/* ================= 11. el dibujo de la casa y «Ver fechas» de /tu-habitacion/ ================= */
if (toca(11)) {
console.log('\n11. Dibujo de la casa y «Ver fechas»');
{
  // CA-15: cada parte del plano y de los dos lados abre su panel, con lo que dice datos/habitaciones.json (con el ratón y con Intro)
  const H = JSON.parse(fs.readFileSync(path.join(RAIZ, 'datos', 'habitaciones.json'), 'utf8'));
  const { ctx, page } = await nueva({}, { script: sinCookies });
  // el reloj a 01-03-2027 (queda temporada de habitaciones en la ventana): así la línea del tipo de 003 CA-36 es una sola
  await page.clock.install({ time: new Date('2027-03-01T12:00:00') });
  await page.goto(BASE);
  await esperarCortina(page);
  await bajarA(page, '.seccion', 120);
  // cada parte con su lado (null en el plano): las de un lado cerrado se tocan tras abrir su pestaña
  const partes = await page.$$eval('.seccion .zona', (gs) => gs.map((g) => ({ k: g.dataset.k, lado: g.closest('.lado')?.id || null })));
  const abrirSuLado = async (lado) => { if (lado && (await page.getAttribute(`[aria-controls="${lado}"]`, 'aria-selected')) !== 'true') await page.click(`[aria-controls="${lado}"]`); };
  const malas = [], sinVerFechas = [];
  for (const [n, { k, lado }] of partes.entries()) {
    await abrirSuLado(lado);
    const g = page.locator('.seccion .zona').nth(n);
    if (n % 2) { await g.focus(); await page.keyboard.press('Enter'); }
    else await g.locator('.tej, .luz').first().click();   // en su edificio o su ventana: el centro de una zona de varias ventanas cae en el muro
    const p = await page.evaluate((x) => {
      const ficha = document.querySelector('#seccion-panel .seccion__ficha');
      return { zona: ficha?.dataset.zona, nombre: document.getElementById('sp-nombre')?.textContent, habs: [...document.querySelectorAll('#seccion-panel .seccion__habs li b')].map((b) => b.textContent), texto: document.getElementById('sp-texto')?.textContent || '', foto: !!document.getElementById('sp-foto'),
        fotosHabs: [...document.querySelectorAll('#seccion-panel .seccion__habs img')].length,
        activas: [...document.querySelectorAll(`.seccion .zona[data-k="${x}"]`)].every((z) => z.classList.contains('activa')), otras: document.querySelectorAll(`.seccion .zona.activa:not([data-k="${x}"])`).length,
        verFechas: [...document.querySelectorAll('#seccion-panel .seccion__acc button[data-tipo]')].map((b) => b.textContent), precio: !!document.querySelector('#seccion-panel .seccion__precio') };
    }, k);
    const z = H.zonas[k];
    // 003 CA-36 (cambiada 2026-12-15): ningún «Ver fechas de {nombre}» en el panel, y ningún precio
    const verFechas = [];
    if (p.verFechas.join('|') !== verFechas.join('|') || p.precio) sinVerFechas.push({ k, visto: p.verFechas, esperado: verFechas, precio: p.precio });
    const bien = z && p.zona === k && p.activas && p.otras === 0 && p.nombre === z.titulo && p.foto === !!z.foto
      && (z.habitaciones.length ? p.habs.length === z.habitaciones.length && z.habitaciones.every((h, i) => h.nombre === p.habs[i]) && p.fotosHabs === z.habitaciones.filter((h) => h.foto).length
        : p.habs.length === 0 && (z.frase.trim() ? p.texto === z.frase.trim() : !!z.foto && p.texto === ''));
    if (!bien) malas.push({ k, lado, como: n % 2 ? 'Intro' : 'clic', ...p });
  }
  const ks = [...new Set(partes.map((x) => x.k))];
  comprobar(ks.length === Object.keys(H.zonas).length && malas.length === 0, `CA-15 · las ${partes.length} partes del plano y de los dos lados abren su panel con lo de habitaciones.json (clic e Intro; la terraza común, en las dos)`, malas.length ? malas : ks);
  comprobar(sinVerFechas.length === 0, `003 CA-36 · el panel de cada parte NO enseña «Ver fechas de {nombre}» (un solo motor) y va sin precio`, sinVerFechas);
  comprobar(page._errores.length === 0, 'CA-15 · sin errores', page._errores);
  await ctx.close();
}
{
  // CA-13 (con la 003): el «Ver fechas» de cada ficha de /tu-habitacion/ abre el calendario de la portada con la línea
  // «Has elegido…» de su tipo (003 CA-7). Con el reloj a 01-03-2027, para que quede ventana de habitaciones
  const T = JSON.parse(fs.readFileSync(path.join(RAIZ, 'datos', 'habitaciones.json'), 'utf8')).tipos;
  const { ctx, page } = await nueva({}, { script: sinCookies });
  await page.clock.install({ time: new Date('2027-03-01T12:00:00') });
  const malas = [];
  const tipos = Object.keys(T);
  for (const tipo of tipos) {
    await page.goto(BASE + 'tu-habitacion/');
    await page.click(`a[href="../?tipo=${tipo}#reserva"]`);
    await page.waitForURL((u) => u.pathname === '/' && u.searchParams.get('tipo') === tipo && u.hash === '#reserva', { timeout: 8000 }).catch(() => {});
    await page.waitForLoadState('load');
    await page.waitForFunction(() => { const r = document.getElementById('reserva').getBoundingClientRect(); return r.top < innerHeight * 0.5 && r.bottom > 0; }, null, { timeout: 4000 }).catch(() => {});
    const m = await page.evaluate(() => {
      const r = document.getElementById('reserva').getBoundingClientRect();
      return { url: location.pathname + location.search + location.hash, tipo: window.__motor?.st.tipo, avisos: document.getElementById('motor-avisos')?.textContent || '', aLaVista: r.top < innerHeight * 0.5 && r.bottom > 0 };
    });
    if (!(m.tipo === tipo && m.avisos.includes(`Has elegido ${T[tipo].singular}: al ver la disponibilidad, búscalo en la lista.`) && m.aLaVista)) malas.push({ tipo, ...m });
  }
  comprobar(tipos.length === 5 && malas.length === 0, `CA-13 (con la 003) · los ${tipos.length} «Ver fechas» de /tu-habitacion/ abren el calendario de la portada con «Has elegido {tipo}…» de su tipo, en singular`, malas);
  comprobar(page._errores.length === 0, 'CA-13 · sin errores', page._errores);
  await ctx.close();
}

}

/* ================= 12. las leyendas de /pico-sacro-v2/ y el mapa de alrededores ================= */
if (toca(12)) {
console.log('\n12. Leyendas del Pico y mapa de alrededores');
{
  /* CA-16 (001) y CA-27 (002): las pestañas de las leyendas, con el teclado
     (flechas que dan la vuelta, una sola en el Tab), ahora que las seis están
     en el HTML y comun.js solo maneja las pestañas */
  const { ctx, page } = await nueva({}, { script: sinCookies });
  await page.goto(BASE + 'pico-sacro-v2/');
  const L = () => page.evaluate(() => {
    const tabs = [...document.querySelectorAll('#leyendas-lista [role="tab"]')];
    const sel = tabs.findIndex((b) => b.getAttribute('aria-selected') === 'true');
    return { n: tabs.length, foco: tabs.indexOf(document.activeElement), sel, enTab: tabs.filter((b) => b.tabIndex === 0).length, tit: document.querySelector('#leyendas-hojas [role="tabpanel"]:not([hidden]) h3')?.textContent, nombre: tabs[sel]?.textContent };
  });
  const pasos = [];
  await page.focus('#leyenda-0');
  for (const [tecla, esperado] of [['ArrowDown', 1], ['ArrowRight', 2], ['ArrowUp', 1], ['ArrowLeft', 0], ['ArrowUp', 5], ['ArrowDown', 0]]) {
    await page.keyboard.press(tecla);
    pasos.push({ tecla, esperado, ...(await L()) });
  }
  const malos = pasos.filter((p) => p.n !== 6 || p.foco !== p.esperado || p.sel !== p.esperado || p.enTab !== 1 || p.tit !== p.nombre);
  comprobar(malos.length === 0, 'CA-16 (001) y CA-27 (002) · /pico-sacro-v2/: las 6 leyendas se recorren con las flechas (dan la vuelta) y la hoja dice la elegida', malos.length ? malos : undefined);
  await page.keyboard.press('Tab');
  comprobar(await page.evaluate(() => !document.activeElement.closest('#leyendas-lista')), 'CA-16 (001) y CA-27 (002) · el Tab sale de la lista de leyendas (solo la elegida entra en el orden del Tab)');
  comprobar(page._errores.length === 0, 'CA-16 (001) y CA-27 (002) · sin errores', page._errores);
  await ctx.close();
}
{
  /* CA-17: a 360, 390 y 1280 px ninguna caja de etiqueta se pisa con otra ni
     se sale del dibujo (con Hanken Grotesk de verdad, como etiquetas-mapa.mjs),
     y al cargar el mapa no se pide nada a otro dominio: solo sale a fuera el
     tiempo del Pico. Con la 005 (§3.4), las letras son de fuentes/ y GSAP,
     Lenis y Three.js de vendor/: fonts.googleapis.com, fonts.gstatic.com,
     cdnjs.cloudflare.com y cdn.jsdelivr.net ya no están en AFUERA, así que
     una petición a ellos cuenta como salida a otro dominio y falla. */
  const AFUERA = /^api\.open-meteo\.com$/;
  const VISTAS = [[360, 'estrecho'], [390, 'estrecho'], [1280, 'ancho']];
  for (const pagina of ['', 'entorno/']) {
    const { ctx, page } = await nueva({ viewport: { width: 1280, height: 800 } }, { script: sinCookies });
    const fuera = new Set();
    page.on('request', (q) => { const u = new URL(q.url()); if (u.origin !== ORIGEN && !/^(data|blob):/.test(q.url()) && !AFUERA.test(u.host)) fuera.add(u.host + u.pathname); });
    await page.goto(BASE + pagina);
    await esperarCortina(page, 200);
    await bajarA(page, '.alr-mapa', 120);
    const letra = await page.evaluate(async () => {
      await Promise.all(['500', '600'].map((w) => document.fonts.load(`${w} 16px "Hanken Grotesk"`).catch(() => {})));
      await document.fonts.ready;
      return ['500', '600'].every((w) => document.fonts.check(`${w} 16px "Hanken Grotesk"`));
    });
    const informes = [];
    for (const [ancho, disp] of VISTAS) {
      await page.setViewportSize({ width: ancho, height: 800 });
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      informes.push({ ancho, ...(await page.evaluate((esperada) => {
        const svgs = [...document.querySelectorAll('.alr-mapa__svg')].filter((s) => getComputedStyle(s).display !== 'none');
        if (svgs.length !== 1) return { error: `se ven ${svgs.length} mapas` };
        const svg = svgs[0];
        if (svg.dataset.disposicion !== esperada) return { error: `se ve el ${svg.dataset.disposicion}, no el ${esperada}` };
        const marco = svg.getBoundingClientRect();
        const etq = [...svg.querySelectorAll('[data-marca]')].map((g) => ({ id: g.dataset.marca, r: g.querySelector('.alr-mapa__etq').getBoundingClientRect() }));
        const choques = [], fuera = [];
        for (let i = 0; i < etq.length; i++) {
          const a = etq[i].r;
          if (a.left < marco.left || a.top < marco.top || a.right > marco.right || a.bottom > marco.bottom) fuera.push(etq[i].id);
          for (let j = i + 1; j < etq.length; j++) {
            const b = etq[j].r;
            if (Math.max(b.left - a.right, a.left - b.right, b.top - a.bottom, a.top - b.bottom) < 0) choques.push(`${etq[i].id}/${etq[j].id}`);
          }
        }
        return { marcas: etq.length, choques, fuera };
      }, disp)) });
    }
    const malos = informes.filter((i) => i.error || i.marcas !== 12 || i.choques.length || i.fuera.length);
    const nombre = pagina ? '/' + pagina : 'la portada';
    comprobar(letra && malos.length === 0, `CA-17 · ${nombre}: a 360, 390 y 1280 px las 12 etiquetas del mapa no se pisan ni se salen`, letra ? (malos.length ? malos : undefined) : 'Hanken Grotesk no ha cargado (¿están sus ficheros en fuentes/?): sin ella las medidas no valen');
    comprobar(fuera.size === 0, `CA-17 · ${nombre}: al cargar el mapa no se pide nada a otro dominio, tampoco a Google Fonts ni a los CDN de GSAP, Lenis y Three.js (con la 005)`, [...fuera]);
    await ctx.close();
  }
}

}

/* ================= 13. sin JavaScript: el carrusel en fila, el panel y el mapa ================= */
if (toca(13)) {
console.log('\n13. Sin JavaScript');
for (const pagina of ['', 'entorno/']) {
  // CA-21 (y §9): sin JS, las 6 fotos en una fila con scroll lateral, el panel del dibujo con lo de ahora y el mapa con sus enlaces
  const { ctx, page } = await nueva({ javaScriptEnabled: false });
  await page.goto(BASE + pagina);
  const nombre = pagina ? '/' + pagina : 'la portada';
  if (!pagina) {
    const fila = await page.evaluate(() => {
      const pista = document.querySelector('.estancias__pista'), figs = [...document.querySelectorAll('.estancias__foto')];
      return { js: document.documentElement.classList.contains('js'), n: figs.length, vis: figs.filter((x) => { const r = x.getBoundingClientRect(); return r.width > 50 && r.height > 50 && getComputedStyle(x).display !== 'none' && getComputedStyle(x).opacity === '1'; }).length, desliza: pista.scrollWidth > pista.clientWidth + 50 && /auto|scroll/.test(getComputedStyle(pista).overflowX), mando: getComputedStyle(document.querySelector('.estancias__mando')).display };
    });
    // cada foto, al llevarla a la vista, se descarga y se pinta (loading="lazy" incluido)
    let cargadas = 0;
    for (let i = 0; i < fila.n; i++) {
      await page.evaluate((k) => document.querySelectorAll('.estancias__foto')[k].scrollIntoView({ block: 'center', inline: 'start' }), i);
      for (let v = 0; v < 40; v++) { if (await page.evaluate((k) => { const im = document.querySelectorAll('.estancias__foto img')[k]; return im.complete && im.naturalWidth > 0; }, i)) { cargadas++; break; } await page.waitForTimeout(100); }
    }
    comprobar(!fila.js && fila.n === 6 && fila.vis === 6 && fila.desliza && fila.mando === 'none' && cargadas === 6, 'CA-21 · sin JS, las 6 fotos del carrusel se ven en una fila con scroll lateral (sin botones)', { ...fila, cargadas });
    comprobar(await page.evaluate(() => !!document.querySelector('#seccion-panel .seccion__ficha #sp-nombre')), 'sin JS, el panel del dibujo enseña la parte que trae el HTML (§9)');
    const lados = await page.evaluate(() => ({ pests: getComputedStyle(document.querySelector('.lados__pests')).display, vistos: [...document.querySelectorAll('.lado')].filter((l) => getComputedStyle(l).display !== 'none' && l.getBoundingClientRect().height > 100).length, nombres: [...document.querySelectorAll('.lado__nombre')].filter((x) => getComputedStyle(x).display !== 'none').length }));
    comprobar(lados.pests === 'none' && lados.vistos === 2 && lados.nombres === 2, '§3.4.4 · sin JS, los dos lados de la casa se ven uno debajo del otro, con su nombre y sin pestañas', lados);
  }
  await page.evaluate(() => document.querySelector('.alr-mapa').scrollIntoView({ block: 'center' }));
  const mapa = await page.evaluate(() => {
    const svgs = [...document.querySelectorAll('.alr-mapa__svg')].filter((s) => getComputedStyle(s).display !== 'none' && s.getBoundingClientRect().height > 100);
    const enlaces = svgs.length === 1 ? [...svgs[0].querySelectorAll('a.alr-mapa__marca')].map((a) => a.getAttribute('href')) : [];
    const lista = [...document.querySelectorAll('.alr-lista a')].map((a) => a.getAttribute('href'));
    return { vistos: svgs.length, marcas: svgs.length === 1 ? svgs[0].querySelectorAll('[data-marca]').length : 0, enlaces, lista };
  });
  // los enlaces llevan a páginas que existen (el servidor imita a Pages)
  const rotos = [];
  for (const h of new Set([...mapa.enlaces, ...mapa.lista])) { const r = await fetch(new URL(h, BASE + pagina)); if (r.status !== 200) rotos.push(h + ' → ' + r.status); }
  comprobar(mapa.vistos === 1 && mapa.marcas === 12 && mapa.enlaces.length >= 1 && mapa.lista.length >= 1 && rotos.length === 0, `CA-21 · ${nombre}, sin JS: el mapa se ve, con sus 12 marcas y sus enlaces (que llevan a su página)`, { ...mapa, rotos });
  await ctx.close();
}

}

/* ================= 14. contraste de lo nuevo ================= */
if (toca(14)) {
console.log('\n14. Contraste de lo nuevo');
{
  /* CA-22: el contraste que se pinta de verdad (color calculado sobre el fondo
     que tiene detrás, con sus transparencias) de cada texto de las piezas
     nuevas. Las 17 parejas de tokens se miden en la sección 8. En el SVG del
     mapa, el fondo de la etiqueta es su halo (paint-order: stroke). */
  const PIEZAS = [
    ['', '#estancias-pie', 'el pie del carrusel'],
    ['', '.alr-mapa__svg', 'las etiquetas del mapa (portada)'],
    ['entorno/', '.alr-mapa__svg', 'las etiquetas del mapa (/entorno/)'],
    ['tu-habitacion/', '.portadilla, .te-quedas', 'portadilla y «¿Te quedas?» de /tu-habitacion/'],
    ['pico-sacro-v2/', '.portadilla, .te-quedas', 'portadilla y «¿Te quedas?» de /pico-sacro-v2/'],
    ['entorno/', '.portadilla, .te-quedas', 'portadilla y «¿Te quedas?» de /entorno/'],
    ['no-existe/', 'main.no', 'la 404'],
    // spec 002 CA-22: lo nuevo de las páginas interiores
    ['casa-pequena-do-casal/', '.sigue-leyendo', '«Sigue leyendo» de /casa-pequena-do-casal/'],
    ['pazo-de-oca-v2/', '.sigue-leyendo', '«Sigue leyendo» de /pazo-de-oca-v2/'],
    ['entorno/', '.tarjetas', 'las tarjetas de /entorno/'],
    ['tu-habitacion/', '.cita', 'la cita de /tu-habitacion/'],
    ['pazo-de-ortigueira-v2/', '.cita', 'la cita de /pazo-de-ortigueira-v2/'],
    ['entorno/', '.pie', 'el pie con sus grupos'],
    // el menú del móvil solo se abre en el móvil: sus grupos y la franja del teléfono, abierto
    ['entorno/', '.menu-movil', 'el menú del móvil abierto, con sus grupos y la franja del teléfono', { menu: true }],
  ];
  const { ctx, page } = await nueva({}, { script: sinCookies });
  for (const ancho of [1280, 390]) {
    await page.setViewportSize({ width: ancho, height: 844 });
    for (const [pagina, sel, nombre, { menu = false } = {}] of PIEZAS) {
      if (menu && ancho > 999) continue;
      await page.goto(BASE + pagina);
      await page.waitForLoadState('load');
      if (menu) {
        await page.click('#menu-btn');
        await page.waitForFunction(() => document.body.classList.contains('menu') && getComputedStyle(document.getElementById('menu-movil')).opacity === '1', null, { timeout: 4000 }).catch(() => {});
      }
      const medidas = await page.evaluate(MEDIR, sel);
      const malas = medidas.filter((m) => m.imagen || !(m.r >= 4.5));
      const justo = medidas.filter((m) => m.r).sort((a, b) => a.r - b.r)[0];
      comprobar(medidas.length > 0 && malas.length === 0, `CA-22 · ${ancho} px · ${nombre}: ${medidas.length === 1 ? 'su texto pasa' : `sus ${medidas.length} textos pasan`} 4,5:1${justo ? ` (el más justo, «${justo.texto}», ${String(justo.r).replace('.', ',')}:1)` : ''}`, malas.length ? malas : medidas.length ? undefined : 'no se ha medido ningún texto');
    }
  }
  await ctx.close();
}

}

/* ================= 15. la consola de cada página ================= */
if (toca(15)) {
console.log('\n15. Consola de cada página');
{
  /* La única pasada con la rueda hasta el pie (spec 002 §9), sin prefijo, por
     cada página de mapa-url.json:
     - CA-25 (001) y CA-21 (002): cero errores en la consola al cargarla y
       recorrerla, con JavaScript y movimiento reducido;
     - CA-3 (001) y CA-4 (002), sin prefijo: la página da 200 (/404.html se
       pide como archivo) y ninguna petición, tampoco las fotos en diferido,
       da 404;
     - 003 CA-9: ninguna petición a Mr Plan, RuralGest ni YouTube al cargarla
       ni al bajar hasta el pie (la portada, /reserva-aqui/ y
       confirmacion.html, sin la marca, incluidas: el contexto es nuevo y
       aquí no se pulsa nada);
     - 003 CA-20 (la 002 §8 con la 003): con la página entera ya pintada,
       ningún campo de formulario fuera del aviso de cookies y de #mrplan o
       #mrplan-cesta (con el widget simulado dentro, en la sección 20). */
  const { ctx, page } = await nueva({}, { script: sinCookies });
  const malas = {}, estados = {}, aMrPlan = {}, campos = {};
  for (const f of PAGINAS_ES) {
    page._errores.length = 0;
    const pedidas = ctx._mrplan.length;
    const r = await page.goto(BASE + URL_DE(f));
    await page.waitForLoadState('load');
    await bajarTodo(page);
    // las fotos que aún venían de camino, antes de pasar a la siguiente (si no, su estado se apuntaría a otra página)
    await page.waitForFunction(() => [...document.images].every((i) => i.complete), null, { timeout: 8000 }).catch(() => {});
    const e = soloEstados(page._errores), consola = page._errores.filter((x) => !e.includes(x));
    if (r.status() !== 200 || e.length) estados[URL_DE(f) || '/'] = { estado: r.status(), errores: e };
    if (consola.length) malas[URL_DE(f) || '/'] = consola;
    if (ctx._mrplan.length > pedidas) aMrPlan[URL_DE(f) || '/'] = ctx._mrplan.slice(pedidas);
    const fuera = await page.evaluate(() => [...document.querySelectorAll('form, input, select, textarea')].filter((x) => !x.closest('#cookies, #mrplan, #mrplan-cesta')).map((x) => x.outerHTML.slice(0, 80)));
    if (fuera.length) campos[URL_DE(f) || '/'] = fuera;
  }
  comprobar(Object.keys(estados).length === 0, `CA-3 y CA-4 · sin prefijo: las ${PAGINAS_ES.length} páginas dan 200 y ninguna petición da 404, bajando hasta el pie`, estados);
  comprobar(Object.keys(malas).length === 0, `CA-25 (001) y CA-21 (002) · las ${PAGINAS_ES.length} páginas, con JS y movimiento reducido: cero errores en la consola al cargarlas y bajar hasta el pie`, malas);
  comprobar(PAGINAS_ES.includes('reserva-aqui/index.html') && PAGINAS_ES.includes('confirmacion.html') && Object.keys(aMrPlan).length === 0,
    `003 CA-9 · las ${PAGINAS_ES.length} páginas (la portada, /reserva-aqui/ y confirmacion.html sin la marca, incluidas): ninguna petición a mrplan.es, mrplan.io, ruralgest.net ni youtube.com al cargarlas ni al bajar hasta el pie`, aMrPlan);
  comprobar(Object.keys(campos).length === 0, `003 CA-20 · las ${PAGINAS_ES.length} páginas, ya pintadas: ningún <form>, <input>, <select> ni <textarea> fuera del aviso de cookies y de #mrplan o #mrplan-cesta (002 §8, con la 003)`, campos);
  await ctx.close();
}

}

/* ================= 16. el mapa de Google, solo al pulsar (portada y /contactar/) ================= */
if (toca(16)) {
console.log('\n16. El mapa de Google, solo al pulsar');
{
  /* spec 002 CA-14 y CA-15: en /contactar/ y en la portada, con y sin las
     cookies aceptadas, el HTML no trae ningún iframe y no se pide nada a Google
     (tampoco al llegar a «Cómo llegar») hasta pulsar «Ver el mapa»; sin
     aceptarlas, sale el aviso, como en la portada. Al pulsar, el iframe sale y
     se pide (nueva() lo sirve en local), y no hay errores de consola. Con la
     005, las letras son de fuentes/ (§3.4): fonts.googleapis.com y
     fonts.gstatic.com ya no se apartan, así que una petición a ellos también
     cuenta como petición a Google y falla. */
  const GOOGLE = (host) => /(^|\.)(google\.[a-z.]+|googleapis\.com|gstatic\.com|googleusercontent\.com|ggpht\.com)$/.test(host);
  for (const pagina of ['contactar/', '']) {
    const nombre = pagina ? '/' + pagina : 'la portada';
    const html = await (await fetch(BASE + pagina)).text();
    comprobar(!/<iframe\b/i.test(html) && /id="mapa-btn"/.test(html), `CA-14 · ${nombre}: el HTML no trae ningún iframe y sí el botón «Ver el mapa»`);
    for (const aceptadas of [true, false]) {
      const como = aceptadas ? 'con las cookies aceptadas' : 'sin aceptar las cookies';
      const { ctx, page } = await nueva({}, aceptadas ? { script: sinCookies } : {});
      const aGoogle = [];
      page.on('request', (q) => { const u = new URL(q.url()); if (GOOGLE(u.hostname)) aGoogle.push(u.host + u.pathname); });
      await page.goto(BASE + pagina);
      if (!pagina) await esperarCortina(page, 200);
      if (!aceptadas) await page.waitForSelector('#cookies:not([hidden])', { timeout: 8000 }).catch(() => {});
      const aviso = await page.evaluate(() => !document.getElementById('cookies').hidden);
      await bajarA(page, '#mapa', 120);
      await page.waitForLoadState('networkidle', { timeout: 6000 }).catch(() => {});
      const antes = { iframes: await page.evaluate(() => document.querySelectorAll('iframe').length), google: [...aGoogle], aviso };
      comprobar(antes.iframes === 0 && antes.google.length === 0 && aviso === !aceptadas, `CA-14 · ${nombre}, ${como}: ni iframe ni petición a Google (tampoco a Google Fonts, con la 005) al llegar al mapa${aceptadas ? '' : ', y sale el aviso de cookies'}`, antes);
      const pedido = page.waitForRequest((q) => /(^|\.)google\.[a-z.]+$/.test(new URL(q.url()).hostname) && /\/maps/.test(new URL(q.url()).pathname), { timeout: 8000 }).catch(() => null);
      // si algo tapa el botón (el aviso de cookies), que sea un fallo de aquí y no corte la pasada
      const clic = await page.click('#mapa-btn', { timeout: 8000 }).then(() => null, (e) => e.message.split('\n')[0]);
      const q = clic ? null : await pedido;
      const despues = await page.evaluate(() => ({ iframe: document.querySelector('#mapa iframe')?.getAttribute('src') || null, boton: !!document.getElementById('mapa-btn') }));
      comprobar(!clic && !!q && /google\.[a-z.]+\/maps\?/.test(despues.iframe || '') && !despues.boton, `CA-14 y CA-15 · ${nombre}, ${como}: al pulsar «Ver el mapa» el mapa de Google sale y se pide`, { ...despues, pedido: q ? q.url() : null, clic });
      comprobar(page._errores.length === 0, `CA-15 · ${nombre}, ${como}: sin errores de consola`, page._errores);
      await ctx.close();
    }
  }
}

}

/* ================= 17. el menú del móvil a 390 × 844 ================= */
if (toca(17)) {
console.log('\n17. Menú del móvil');
for (const pagina of ['entorno/', '']) {
  /* spec 002 CA-25: con el teclado (Intro en el botón) se abre; la lista se
     desplaza con la rueda hasta el último enlace de «Alrededores», que queda
     entero a la vista y sin tapar, con la franja del teléfono siempre en la
     pantalla y la página de detrás quieta; Escape lo cierra y el foco vuelve
     al botón (desde el último enlace, que es donde estaría quien lo recorre). */
  const nombre = pagina ? '/' + pagina : 'la portada';
  const { ctx, page } = await nueva(MOVIL, { script: sinCookies });
  await page.goto(BASE + pagina);
  if (!pagina) await esperarCortina(page, 200);
  const ULTIMO = '#menu-movil ul[aria-labelledby="menu-grupo-entorno"] li:last-child a';
  const estado = () => page.evaluate((sel) => {
    const tel = document.querySelector('.menu-movil__tel').getBoundingClientRect(), lista = document.querySelector('.menu-movil__lista');
    const l = lista.getBoundingClientRect(), a = document.querySelector(sel), r = a.getBoundingClientRect();
    const enMedio = document.elementFromPoint(r.left + Math.min(r.width / 2, 40), r.top + r.height / 2);
    return {
      telVisible: tel.top >= 0 && tel.bottom <= innerHeight + 0.5 && tel.height > 20,
      ultimoEntero: r.top >= l.top - 0.5 && r.bottom <= Math.min(l.bottom, tel.top) + 0.5 && !!enMedio && (enMedio === a || a.contains(enMedio)),
      desplazada: Math.round(lista.scrollTop), cabe: lista.scrollHeight <= lista.clientHeight, scrollY: Math.round(scrollY),
    };
  }, ULTIMO);
  const y0 = await page.evaluate(() => scrollY);
  await page.focus('#menu-btn');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.body.classList.contains('menu') && getComputedStyle(document.getElementById('menu-movil')).opacity === '1', null, { timeout: 4000 }).catch(() => {});
  const abierto = await page.evaluate(() => ({ clase: document.body.classList.contains('menu'), expandido: document.getElementById('menu-btn').getAttribute('aria-expanded'), oculto: document.getElementById('menu-movil').getAttribute('aria-hidden'), vis: getComputedStyle(document.getElementById('menu-movil')).visibility }));
  const e0 = await estado();
  comprobar(abierto.clase && abierto.expandido === 'true' && abierto.oculto === 'false' && abierto.vis === 'visible' && e0.telVisible, `CA-25 · ${nombre}, 390 × 844: el menú se abre con el teclado y la franja del teléfono se ve`, { ...abierto, ...e0 });
  // con la rueda sobre la lista, hasta que el último de «Alrededores» se vea entero (y el teléfono, en cada paso)
  const pasos = [e0];
  await page.mouse.move(195, 300);
  for (let i = 0; i < 30 && !pasos[pasos.length - 1].ultimoEntero; i++) {
    await page.mouse.wheel(0, 260);
    await page.waitForTimeout(80);
    pasos.push(await estado());
  }
  const fin = pasos[pasos.length - 1];
  comprobar(!e0.cabe && fin.ultimoEntero && fin.desplazada > 0 && pasos.every((p) => p.telVisible) && fin.scrollY === Math.round(y0), `CA-25 · ${nombre}: la lista se desplaza hasta el último de «Alrededores», que se ve entero, con el teléfono siempre a la vista y la página quieta`, { pasos: pasos.length, inicio: e0, fin, y0 });
  await page.focus(ULTIMO);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => getComputedStyle(document.getElementById('menu-movil')).visibility === 'hidden', null, { timeout: 4000 }).catch(() => {});
  const cerrado = await page.evaluate(() => ({ clase: document.body.classList.contains('menu'), expandido: document.getElementById('menu-btn').getAttribute('aria-expanded'), oculto: document.getElementById('menu-movil').getAttribute('aria-hidden'), vis: getComputedStyle(document.getElementById('menu-movil')).visibility, foco: document.activeElement?.id || document.activeElement?.tagName }));
  comprobar(!cerrado.clase && cerrado.expandido === 'false' && cerrado.oculto === 'true' && cerrado.vis === 'hidden' && cerrado.foco === 'menu-btn', `CA-25 · ${nombre}: Escape cierra el menú y el foco vuelve al botón`, cerrado);
  comprobar(page._errores.length === 0, `CA-25 · ${nombre}: sin errores`, page._errores);
  await ctx.close();
}
for (const [op, como] of [[MOVIL, 'móvil, 390 × 844'], [{ viewport: { width: 640, height: 400 }, deviceScaleFactor: 1 }, 'escritorio con zoom al 200 % (1280 × 800 → 640 × 400)']]) {
  /* Auditoría del 2026-12-18 (WCAG 2.4.3 y 2.4.11): con el menú abierto, el tabulador da la vuelta
     entera sin salir del menú ni de la cabecera que queda encima (el botón que lo cierra), y todo lo
     que recibe el foco se ve, sin nada que lo tape. Lo de detrás lleva inert. Escape lo sigue cerrando. */
  const { ctx, page } = await nueva(op, { script: sinCookies });
  await page.goto(BASE + 'entorno/');
  await page.waitForLoadState('load');
  await page.focus('#menu-btn');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.body.classList.contains('menu') && getComputedStyle(document.getElementById('menu-movil')).opacity === '1', null, { timeout: 4000 }).catch(() => {});
  const n = await page.evaluate(() => document.querySelectorAll('#menu-movil a, #menu-movil button, #cab a, #cab button').length);
  const vistos = [];
  for (let k = 0; k < n + 6; k++) {
    await page.keyboard.press('Tab');
    vistos.push(await page.evaluate(() => {
      const e = document.activeElement;
      if (!e || e === document.body) return { donde: 'body' };
      const r = e.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const encima = cx >= 0 && cy >= 0 && cx <= innerWidth && cy <= innerHeight ? document.elementFromPoint(cx, cy) : null;
      return {
        donde: e.closest('#menu-movil') ? 'menú' : e.closest('#cab') ? 'cabecera' : 'detrás',
        que: (e.getAttribute('aria-label') || e.textContent || e.tagName).trim().slice(0, 40),
        seVe: r.width > 0 && r.height > 0 && !!encima && (encima === e || e.contains(encima)),
      };
    }));
  }
  const malos = vistos.filter((v) => v.donde === 'detrás' || (v.donde !== 'body' && !v.seVe));
  comprobar(malos.length === 0 && vistos.some((v) => v.donde === 'menú'), `menú abierto, ${como}: el tabulador no sale del menú ni de la cabecera y todo lo que enfoca se ve (${vistos.length} pulsaciones)`, malos.length ? malos : undefined);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.body.classList.contains('menu'), null, { timeout: 4000 }).catch(() => {});
  const tras = await page.evaluate(() => ({ cerrado: !document.body.classList.contains('menu'), foco: document.activeElement && document.activeElement.id, inert: [...document.body.children].filter((x) => x.inert).length }));
  comprobar(tras.cerrado && tras.foco === 'menu-btn' && tras.inert === 0, `menú, ${como}: Escape lo cierra, el foco vuelve al botón y no queda nada inert`, tras);
  comprobar(page._errores.length === 0, `menú, ${como}: sin errores`, page._errores);
  await ctx.close();
}

}

/* ================= 18. sin JavaScript: las páginas interiores ================= */
if (toca(18)) {
console.log('\n18. Sin JavaScript, las páginas interiores');
{
  /* spec 002 CA-24: sin JavaScript, cada página que no es la portada (la
     portada la mira la sección 13) enseña todo el texto de su <main> (ningún
     texto sin caja, invisible o transparente; el que solo es para el lector
     de pantalla, .vh, tiene caja de 1 px y cuenta como visto), su «Sigue
     leyendo» y los enlaces del pie. En /pico-sacro-v2/, las seis leyendas,
     una detrás de otra. */
  const { ctx, page } = await nueva({ javaScriptEnabled: false });
  const malas = {};
  let conSigue = 0;
  for (const f of PAGINAS_ES.filter((x) => x !== 'index.html')) {
    await page.goto(BASE + URL_DE(f));
    const d = await page.evaluate(() => {
      const visto = (el) => {
        if (!el.getClientRects().length) return false;
        if (getComputedStyle(el).visibility !== 'visible') return false;
        for (let e = el; e; e = e.parentElement) if (+getComputedStyle(e).opacity < 0.05) return false;
        return true;
      };
      /* Dos escondidos a propósito, que no pierden texto: las pestañas de las
         leyendas (sin JS se leen sus hojas, con el mismo título; abajo se mira
         que se ven las seis) y el mapa de alrededores de la otra anchura (lo
         elige el CSS, con o sin JS; la sección 13 mira el que se ve). */
      const aProposito = (el) => el.closest('#leyendas-lista') || (el.closest('svg.alr-mapa__svg') && getComputedStyle(el.closest('svg.alr-mapa__svg')).display === 'none');
      const ocultos = [];
      const tw = document.createTreeWalker(document.querySelector('main'), NodeFilter.SHOW_TEXT);
      for (let n = tw.nextNode(); n; n = tw.nextNode()) {
        if (!n.textContent.trim() || n.parentElement.closest('script, style, noscript, template') || aProposito(n.parentElement)) continue;
        if (!visto(n.parentElement)) ocultos.push(n.textContent.trim().replace(/\s+/g, ' ').slice(0, 50));
      }
      const sigue = [...document.querySelectorAll('.sigue-leyendo a')];
      const pie = [...document.querySelectorAll('#pie a')];
      return { js: document.documentElement.classList.contains('js'), ocultos, sigue: sigue.length, sigueOcultos: sigue.filter((a) => !visto(a)).length, pie: pie.length, pieOcultos: pie.filter((a) => !visto(a)).map((a) => a.textContent.trim()) };
    });
    if (d.sigue) conSigue++;
    // la 404 no lleva pie (404.src.html no incluye el parcial); las demás llevan el pie, con
    // todos sus enlaces a la vista (lo que lleva dentro lo miran las pruebas de construcción)
    if (d.js || d.ocultos.length || d.sigueOcultos || (f !== '404.html' && d.pie === 0) || d.pieOcultos.length) malas[URL_DE(f) || '/'] = d;
  }
  comprobar(Object.keys(malas).length === 0 && conSigue > 0, `CA-24 · sin JS, las ${PAGINAS_ES.length - 1} páginas que no son la portada enseñan todo su texto, su «Sigue leyendo» (${conSigue} lo llevan) y los enlaces del pie`, malas);
  await page.goto(BASE + 'pico-sacro-v2/');
  const ley = await page.evaluate(() => {
    const hojas = [...document.querySelectorAll('#leyendas-hojas .leyendas__hoja')];
    const visto = (el) => { const r = el.getBoundingClientRect(); return r.width > 50 && r.height > 20 && getComputedStyle(el).visibility === 'visible' && getComputedStyle(el).display !== 'none'; };
    return { n: hojas.length, vistas: hojas.filter(visto).length, titulos: hojas.map((h) => h.querySelector('h3')?.textContent.trim()), lista: getComputedStyle(document.getElementById('leyendas-lista')).display };
  });
  comprobar(ley.n === 6 && ley.vistas === 6 && ley.titulos.every(Boolean) && ley.lista === 'none', 'CA-24 · /pico-sacro-v2/ sin JS: las seis leyendas se ven, una detrás de otra (sin la lista de pestañas)', ley);
  await ctx.close();
}

}

/* ================= 19. movimiento: la cortina entre páginas (al final, la única prueba con movimiento nueva) ================= */
if (toca(19)) {
console.log('\n19. La cortina entre páginas');
/* Vigía: ¿se ha visto la cortina en algún fotograma de esta carga? */
const VIGIA = () => {
  window.__cortinaVista = false;
  const t0 = performance.now();
  const mirar = () => {
    const c = document.getElementById('cortina');
    if (c && getComputedStyle(c).display !== 'none') window.__cortinaVista = true;
    else if (performance.now() - t0 < 8000) requestAnimationFrame(mirar);
  };
  requestAnimationFrame(mirar);
};
/* Espera a que la página cargue y pinte unos fotogramas: si la cortina tuviera que salir, ya estaría */
const pintada = (page) => page.evaluate(() => new Promise((r) => { const ya = () => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 250))); if (document.readyState === 'complete') ya(); else addEventListener('load', ya); }));
const vista = (page) => page.evaluate(() => window.__cortinaVista);
let cortinaEnPortada = false;
{
  // CA-26: un navegador limpio, como el de alguien que llega por primera vez desde Google a /entorno/
  const { ctx, page } = await nueva({}, { movimiento: true, script: VIGIA });
  await page.goto(BASE + 'entorno/');
  await page.waitForSelector('#cookies:not([hidden])', { timeout: 8000 }).catch(() => {});
  await pintada(page);
  const ent = { aviso: await page.evaluate(() => !document.getElementById('cookies').hidden), cortina: await vista(page) };
  comprobar(ent.aviso && !ent.cortina, 'CA-26 · navegador limpio: /entorno/ saca el aviso de cookies y no la cortina', ent);
  await page.click('#ck-si');
  await page.goto(BASE);
  await page.waitForFunction(() => window.__cortinaVista, null, { timeout: 5000 }).catch(() => {});
  cortinaEnPortada = await vista(page);
  comprobar(cortinaEnPortada, 'CA-26 · después, la portada sin ancla saca la cortina');
  await esperarCortina(page, 200);
  await page.reload();
  await pintada(page);
  comprobar(!(await vista(page)), 'CA-26 · al recargar la portada, la cortina no vuelve a salir');
  // CA-7: desde /entorno/, «La finca» del menú lleva a la portada con #finca y su título se ve bajo la cabecera
  await page.goto(BASE + 'entorno/');
  await pintada(page);
  await page.click('#cab .cab__nav a[href="../#finca"]');
  await page.waitForURL((u) => u.pathname === '/' && u.hash === '#finca', { timeout: 8000 }).catch(() => {});
  const bajoCab = () => { const t = document.getElementById('finca-tit').getBoundingClientRect(), c = document.getElementById('cab').getBoundingClientRect(); return { url: location.pathname + location.hash, tit: Math.round(t.top), cab: Math.round(c.bottom), alto: innerHeight }; };
  await page.waitForFunction(() => { const t = document.getElementById('finca-tit')?.getBoundingClientRect(), c = document.getElementById('cab').getBoundingClientRect(); return t && t.top >= c.bottom - 1 && t.bottom <= innerHeight; }, null, { timeout: 6000 }).catch(() => {});
  await page.waitForTimeout(600);   // y se queda ahí (la cabecera y Lenis no la mueven después)
  const fin = await page.evaluate(bajoCab);
  comprobar(fin.url === '/#finca' && fin.tit >= fin.cab - 1 && fin.tit < fin.alto * 0.6, 'CA-7 · desde /entorno/, «La finca» lleva a /#finca y el título queda a la vista, bajo la cabecera', fin);
  // CA-26: una ventana nueva (sesión nueva) con /#finca tampoco la saca
  const otra = await ctx.newPage();
  await otra.goto(BASE + '#finca');
  await pintada(otra);
  comprobar(!(await vista(otra)), 'CA-26 · una ventana nueva con /#finca no saca la cortina');
  comprobar(page._errores.length === 0, 'CA-26 · el recorrido, sin errores', page._errores);
  await ctx.close();
}
{
  // CA-6: nunca en /tu-habitacion/, ni siquiera en la primera visita de un navegador limpio
  const { ctx, page } = await nueva({}, { movimiento: true, script: VIGIA });
  await page.goto(BASE + 'tu-habitacion/');
  await pintada(page);
  const enHab = await vista(page);
  comprobar(cortinaEnPortada && !enHab, 'CA-6 · la cortina sale en la primera visita a la portada y nunca en /tu-habitacion/', { portada: cortinaEnPortada, tuHabitacion: enHab });
  await ctx.close();
}

}

/* ================= 20. reservar: /reserva-aqui/ y confirmacion.html (spec 003 §3.3, §3.4) ================= */
/* Ayudas de /reserva-aqui/ y confirmacion.html: las usan la sección 20 y la 21.
   Siempre con Mr Plan simulado (PD-8): 'falso' pinta un texto y un <input>
   dentro del contenedor, con una copia de los atributos del widget en data-;
   'caido' corta el script; 'vacio' responde un script que no pinta nada;
   'tarde', el falso a los 20 s. Las fechas, con el reloj del navegador
   puesto antes del goto. */
const NOTA = 'Al pulsar, se abre el buscador de reservas de Mr Plan. Guarda datos en tu navegador y carga YouTube, que instala cookies para medir visitas y personalizar publicidad. Más información';
const MSG_BUSCADOR = 'El buscador de reservas no ha cargado.';
const MSG_CESTA = 'Tu reserva no ha cargado.';
const SI_PAGADO = 'Si ya has pagado, te llegará el correo de confirmación; si no, llámanos.';
/* La marca de la sesión puesta al abrir la pestaña, como quien ya pulsó con la
   nota delante en esta sesión. Solo la primera vez: la pestaña puede borrarla
   después y una recarga no la vuelve a poner (CA-38). */
const conMarca = () => {
  try { localStorage.setItem('casal-cookies', 'si'); } catch (e) {}
  try { if (!sessionStorage.getItem('prueba-marca')) { sessionStorage.setItem('cdc-mrplan', '1'); sessionStorage.setItem('prueba-marca', '1'); } } catch (e) {}
};
const marcaDe = (page) => page.evaluate(() => { try { return sessionStorage.getItem('cdc-mrplan'); } catch (e) { return 'sin sessionStorage'; } });
// lo que pinta mrplan.js delante del contenedor, el widget (atributos en minúscula, como los da el DOM) y el mensaje de fallo
const ZONA = (page) => page.evaluate(() => {
  const txt = (e) => (e ? e.textContent.replace(/\s+/g, ' ').trim() : '');
  const cont = document.getElementById('mrplan') || document.getElementById('mrplan-cesta');
  const w = document.querySelector('#mrplan .TEwsWidgetInc');
  const falso = document.querySelector('.mrplan-falso');
  const boton = document.querySelector('.mrplan__pedir button');
  const fallo = document.querySelector('.mrplan__fallo');
  const tit = fallo && fallo.querySelector('.mrplan__fallo-tit');
  const f = document.activeElement;
  return {
    fechas: txt(document.querySelector('.mrplan__fechas')) || null,
    cambiar: document.querySelector('.mrplan__fechas a')?.getAttribute('href') || null,
    tipo: txt(document.querySelector('.mrplan__tipo')) || null,
    avisos: [...document.querySelectorAll('.mrplan__aviso')].map(txt),
    boton: boton ? txt(boton) : null,
    widget: w ? Object.fromEntries([...w.attributes].map((a) => [a.name, a.value])) : null,
    falso: falso ? { dentro: falso.closest('#mrplan, #mrplan-cesta')?.id || null, datos: Object.fromEntries([...falso.attributes].filter((a) => a.name.startsWith('data-')).map((a) => [a.name.slice(5), a.value])) } : null,
    oculto: cont ? cont.hidden : null,
    hijos: cont ? cont.children.length : 0,
    fallo: fallo ? { tit: txt(tit), texto: txt(fallo), tel: !!fallo.querySelector('a[href="tel:+34698148323"]'), wa: !!fallo.querySelector('a[href="https://wa.me/34698148323"][target="_blank"][rel~="noopener"]'), botones: [...fallo.querySelectorAll('button')].map(txt) } : null,
    foco: tit && f === tit ? 'mensaje' : f && f !== document.body ? (f.id || f.className || f.tagName) : 'body',
  };
});
/* La nota de consentimiento del botón `sel` (CA-32): la que nombra su
   aria-describedby, su texto, si va antes en el documento y adónde lleva su enlace. */
const NOTA_DE = (page, sel) => page.evaluate((s) => {
  const b = document.querySelector(s);
  if (!b) return { boton: null };
  const id = b.getAttribute('aria-describedby'), n = id && document.getElementById(id), a = n && n.querySelector('a');
  return { boton: b.textContent.trim(), id, texto: n ? n.textContent.replace(/\s+/g, ' ').trim() : null, antes: !!n && !!(n.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING), enlace: a ? new URL(a.href).pathname : null };
}, sel);
const notaBien = (n, boton, cookies = '/cookies/') => n.boton === boton && n.texto === NOTA && n.antes && n.enlace === cookies;
// lo que /reserva-aqui/ y confirmacion.html no cargan nunca (CA-19)
const NO_CARGAN = /(gsap|ScrollTrigger|lenis)\.min\.js|three\.module\.min\.js|OrbitControls\.js|pico3d\.js|open-meteo|google\.[a-z.]+\/maps|maps\.googleapis|maps\.gstatic/i;
const camposFuera = (page) => page.evaluate(() => ({
  fuera: [...document.querySelectorAll('form, input, select, textarea')].filter((x) => !x.closest('#cookies, #mrplan, #mrplan-cesta')).map((x) => x.outerHTML.slice(0, 80)),
  dentro: document.querySelectorAll('#mrplan input, #mrplan-cesta input').length,
}));
/* Una de las dos páginas, en un contexto nuevo: con `dia`, el reloj puesto
   antes del goto; con `marca`, la marca de la sesión ya puesta. page._pedidas
   lleva todo lo que pide la pestaña desde el principio. */
async function reservar(ruta, { dia = null, mrplan = 'falso', marca = false, op = {}, script = null } = {}) {
  const { ctx, page } = await nueva(op, { script: script || (marca ? conMarca : sinCookies), mrplan });
  page._pedidas = [];
  page.on('request', (q) => page._pedidas.push(q.url()));
  if (dia) await page.clock.install({ time: new Date(`${dia}T12:00:00`) });
  const r = await abrir(page, ruta);
  return { ctx, page, r };
}
// con la marca, el script de Mr Plan entra antes del load (un <script> que se mete antes del load lo retrasa): el goto ya lo espera
async function abrir(page, ruta) {
  const r = await page.goto(/^https?:/.test(ruta) ? ruta : BASE + ruta);
  await page.waitForSelector('.mrplan__zona', { state: 'attached' });
  return r;
}

if (toca(20)) {
console.log('\n20. Reservar: /reserva-aqui/ y confirmacion.html');
{
  // CA-9, CA-32 («Abrir el buscador»), CA-20 y CA-19 en /reserva-aqui/ sin marca ni fechas: nada de Mr Plan hasta pulsar, y al pulsar el script una sola vez
  const { ctx, page } = await reservar('reserva-aqui/', { dia: '2027-03-01' });
  await bajarTodo(page);
  const z0 = await ZONA(page);
  const n0 = await NOTA_DE(page, '.mrplan__pedir button');
  comprobar(ctx._mrplan.length === 0 && z0.boton === 'Abrir el buscador' && !z0.widget && !z0.fechas && (await marcaDe(page)) === null,
    '003 CA-9 · /reserva-aqui/ sin la marca: ninguna petición a Mr Plan, RuralGest ni YouTube al cargar ni al bajar hasta el pie, y sale «Abrir el buscador» sin widget', { pedidas: ctx._mrplan, ...z0 });
  comprobar(notaBien(n0, 'Abrir el buscador'), '003 CA-32 · «Abrir el buscador» lleva la nota de §3.2, literal, antes en el documento y enlazada con aria-describedby (su enlace, a /cookies/)', n0);
  await page.click('.mrplan__pedir button');
  await page.waitForSelector('#mrplan .mrplan-falso', { timeout: 8000 }).catch(() => {});
  const z1 = await ZONA(page);
  comprobar(ctx._mrplan.length === 1 && ctx._mrplan[0] === MP.buscador.script && z1.falso?.dentro === 'mrplan' && !z1.boton && (await marcaDe(page)) === '1',
    '003 CA-9 · al pulsar «Abrir el buscador», el script de datos/mrplan.json se pide una sola vez, el widget simulado pinta dentro de #mrplan y queda la marca', { pedidas: ctx._mrplan, falso: z1.falso, boton: z1.boton });
  comprobar(z1.widget && z1.widget.tews_autoload === '0' && z1.widget.tews_fecha_ini === '' && z1.widget.tews_n_noches === String(MP.noches_por_defecto),
    `003 CA-10 · sin fechas, el widget lleva TEws_autoload="0", TEws_fecha_ini vacío y TEws_n_noches="${MP.noches_por_defecto}" (noches_por_defecto)`, z1.widget);
  const c = await camposFuera(page);
  comprobar(c.dentro > 0 && c.fuera.length === 0, '003 CA-20 · /reserva-aqui/ con el widget simulado (que mete un <input>): solo hay campos dentro de #mrplan', c);
  await bajarTodo(page);
  const noCargan = page._pedidas.filter((u) => NO_CARGAN.test(u));
  comprobar(page._pedidas.length > 0 && noCargan.length === 0, '003 CA-19 · /reserva-aqui/, antes y después de cargar el widget y bajando hasta el pie: no pide GSAP, Three.js, Lenis, Google Maps ni Open-Meteo', noCargan);
  comprobar(page._errores.length === 0, '003 CA-9 · /reserva-aqui/: sin errores', page._errores);
  await ctx.close();
}
{
  // CA-10 y CA-7 (/reserva-aqui/), con la marca: el widget sin botón, con sus atributos; con el prefijo; y CA-27 con lang="fr"
  const { ctx, page } = await reservar('reserva-aqui/?llegada=2027-07-10&noches=3&tipo=torre', { dia: '2027-03-01', marca: true });
  await page.waitForSelector('#mrplan .mrplan-falso', { timeout: 8000 }).catch(() => {});
  const z = await ZONA(page);
  const w = z.widget || {};
  const esperados = { tews_fecha_ini: '10/07/2027', tews_n_noches: '3', tews_autoload: '1', tews_id_idioma: '0', tews_id_elemento: '5678', url_confirmacion: ORIGEN + '/confirmacion.html' };
  const distintos = Object.entries(esperados).filter(([k, v]) => w[k] !== v || z.falso?.datos[k] !== v).map(([k, v]) => ({ k, esperado: v, widget: w[k], visto: z.falso?.datos[k] }));
  comprobar(!z.boton && z.falso?.dentro === 'mrplan' && ctx._mrplan.length === 1 && distintos.length === 0,
    '003 CA-10 · con la marca y ?llegada=2027-07-10&noches=3 (reloj a 01-03-2027), /reserva-aqui/ carga el widget sin botón: TEws_fecha_ini="10/07/2027", TEws_n_noches="3", TEws_autoload="1", TEws_id_idioma="0", TEws_id_elemento="5678" y url_confirmacion absoluto a /confirmacion.html (los lee el script de Mr Plan)', { boton: z.boton, pedidas: ctx._mrplan, distintos });
  const otros = Object.entries(MP.buscador.atributos).filter(([k, v]) => w[k.toLowerCase()] !== v).map(([k]) => k);
  comprobar(w.id === MP.buscador.id && otros.length === 0 && z.hijos === 3, `003 CA-10 · el widget lleva el id y los ${Object.keys(MP.buscador.atributos).length} atributos de datos/mrplan.json, y el contenedor el de resultados y el script`, { id: w.id, otros, hijos: z.hijos });
  // C-78.2: sin TEwsResultadoCoreSearch, el buscador de verdad no sabe dónde pintar los resultados y BUSCAR falla
  const res = await page.evaluate((id) => { const e = document.getElementById(id); return { esta: !!e, dentro: e?.parentElement?.id || null }; }, MP.buscador.resultados);
  comprobar(w.tewsresultadocoresearch === MP.buscador.resultados && z.falso?.datos.tewsresultadocoresearch === MP.buscador.resultados && res.esta && res.dentro === 'mrplan',
    'C-78.2 · el widget lleva TEwsResultadoCoreSearch con el id del contenedor de resultados (buscador.resultados de datos/mrplan.json), que está en #mrplan (lo lee el script de Mr Plan)', { widget: w.tewsresultadocoresearch, visto: z.falso?.datos.tewsresultadocoresearch, esperado: MP.buscador.resultados, contenedor: res });
  comprobar(/^Del .+ 10 de julio de 2027 al .+ 13 de julio de 2027 · 3 noches Cambiar fechas$/.test(z.fechas || '') && z.cambiar === '../#reserva' && z.tipo === 'Has elegido La Torre: al ver la disponibilidad, búscalo en la lista.',
    '003 CA-7 · /reserva-aqui/ repite la línea del calendario: «Del … 10 de julio de 2027 al … 13 de julio de 2027 · 3 noches», «Cambiar fechas» a la portada y «Has elegido La Torre…»', { fechas: z.fechas, cambiar: z.cambiar, tipo: z.tipo });
  await abrir(page, 'reserva-aqui/?llegada=2027-07-10&noches=3&tipo=clasica');
  const cla = await ZONA(page);
  comprobar(cla.tipo === 'Has elegido Clásica: al ver la disponibilidad, búscalo en la lista.', '003 CA-7 · /reserva-aqui/ con ?tipo=clasica dice «Clásica», en singular', cla.tipo);
  // con la marca y sin parámetros, también sin botón, con TEws_autoload="0"
  await abrir(page, 'reserva-aqui/');
  await page.waitForSelector('#mrplan .mrplan-falso', { timeout: 8000 }).catch(() => {});
  const sin = await ZONA(page);
  comprobar(!sin.boton && sin.falso && sin.widget?.tews_autoload === '0' && sin.widget?.tews_fecha_ini === '' && !sin.fechas, '003 CA-10 · con la marca y sin parámetros, el widget se carga sin botón con TEws_autoload="0"', { boton: sin.boton, widget: sin.widget && { autoload: sin.widget.tews_autoload, fecha: sin.widget.tews_fecha_ini } });
  // con el prefijo del escaparate
  await abrir(page, ORIGEN + PREFIJO + 'reserva-aqui/?llegada=2027-07-10&noches=3');
  await page.waitForSelector('#mrplan .mrplan-falso', { timeout: 8000 }).catch(() => {});
  const pre = await ZONA(page);
  comprobar(pre.widget?.url_confirmacion === ORIGEN + PREFIJO + 'confirmacion.html' && pre.falso?.datos.url_confirmacion === pre.widget?.url_confirmacion,
    `003 CA-10 · con el prefijo del escaparate, url_confirmacion lleva ${PREFIJO}confirmacion.html`, pre.widget?.url_confirmacion);
  // CA-27: una copia de la página con lang="fr" (route) elige TEws_id_idioma="3"
  let fr = false;
  await ctx.route((u) => u.origin === ORIGEN && u.pathname === '/reserva-aqui/', async (r) => {
    const res = await r.fetch();
    const html = (await res.text()).replace(/<html lang="es"/, () => { fr = true; return '<html lang="fr"'; });
    await r.fulfill({ response: res, body: html });
  });
  await abrir(page, 'reserva-aqui/?llegada=2027-07-10&noches=3');
  await page.waitForSelector('#mrplan .mrplan-falso', { timeout: 8000 }).catch(() => {});
  const zfr = await ZONA(page);
  comprobar(fr && MP.idiomas.fr === 3 && zfr.widget?.tews_id_idioma === '3' && zfr.falso?.datos.tews_id_idioma === '3', '003 CA-27 · una copia de /reserva-aqui/ con lang="fr" pone TEws_id_idioma="3" (idiomas de datos/mrplan.json)', { cambiada: fr, idioma: zfr.widget?.tews_id_idioma });
  comprobar(page._errores.length === 0, '003 CA-10 · sin errores', page._errores);
  await ctx.close();
}
{
  // CA-12: /reserva-aqui/ sin marca con parámetros malos (reloj a 01-03-2027): «Abrir el buscador» y ninguna línea de fechas
  const { ctx, page } = await reservar('reserva-aqui/', { dia: '2027-03-01' });
  const CASOS = [
    ['llegada=2027-02-30&noches=3', 'una fecha que no existe'],
    ['llegada=2027-07-10&noches=0', 'noches=0'],
    ['llegada=2027-07-10&noches=91', 'noches=91 (más de noches_max)'],
    ['llegada=2027-07-10&noches=abc', 'noches=abc'],
    ['llegada=2027-07-10&noches=2zzq7x', 'noches=2zzq7x'],
    ['llegada=2027-12-23&noches=3', 'una estancia con la noche cerrada del 24'],
    ['llegada=2027-02-10&noches=2', 'una llegada pasada', 'pasada'],
  ];
  const malos = [];
  for (const [q, nombre, pasada] of CASOS) {
    await abrir(page, 'reserva-aqui/?' + q);
    const z = await ZONA(page);
    const html = await page.content();
    const avisoBien = pasada ? z.avisos.includes('Esas fechas ya han pasado: elige otras.') : !z.avisos.includes('Esas fechas ya han pasado: elige otras.');
    if (z.boton !== 'Abrir el buscador' || z.fechas || z.widget || !avisoBien || /zzq7x/.test(html)) malos.push({ nombre, ...z, zzq7x: /zzq7x/.test(html) });
  }
  comprobar(malos.length === 0 && ctx._mrplan.length === 0, `003 CA-12 · /reserva-aqui/ sin marca con ${CASOS.map((c) => c[1]).join(', ')}: «Abrir el buscador» sin línea de fechas (con la pasada, «Esas fechas ya han pasado…»), y zzq7x no sale en el HTML`, malos);
  // y al pulsar con ?noches=2zzq7x, nada de la URL llega al widget
  await abrir(page, 'reserva-aqui/?llegada=2027-07-10&noches=2zzq7x');
  await page.click('.mrplan__pedir button');
  await page.waitForSelector('#mrplan .mrplan-falso', { timeout: 8000 }).catch(() => {});
  const zz = await ZONA(page);
  const enWidget = JSON.stringify(zz.widget || {}) + JSON.stringify(zz.falso || {});
  comprobar(zz.widget && !/zzq7x/.test(enWidget) && !/zzq7x/.test(await page.content()) && zz.widget.tews_fecha_ini === '' && zz.widget.tews_autoload === '0',
    '003 CA-12 · al pulsar con ?noches=2zzq7x, zzq7x no está en ningún atributo del widget, que va sin fechas', zz.widget);
  comprobar(page._errores.length === 0, '003 CA-12 · sin errores', page._errores);
  await ctx.close();
}
{
  // CA-12, la salida más allá del último día de la ventana más uno: sin la noche cerrada del 31 (datos-casa cambiado, PD-9),
  // del 30 de diciembre, 2 noches (sale el 1 de enero) vale y 3 noches (sale el 2) no
  const { ctx, page } = await nueva({}, { script: sinCookies, mrplan: 'falso' });
  const cambiado = await conCasa(ctx, (c) => { soloEsteAnyo(c); c.reservas.cerrada = c.reservas.cerrada.filter((x) => x !== '12-31'); }, '/reserva-aqui/');
  await page.clock.install({ time: new Date('2027-03-01T12:00:00') });
  await abrir(page, 'reserva-aqui/?llegada=2027-12-30&noches=2');
  const dos = await ZONA(page);
  await abrir(page, 'reserva-aqui/?llegada=2027-12-30&noches=3');
  const tres = await ZONA(page);
  comprobar(cambiado() && /^Del .+ 30 de diciembre de 2027 al .+ 1 de enero de 2028 · 2 noches/.test(dos.fechas || '') && dos.boton === 'Buscar estas fechas' && !tres.fechas && tres.boton === 'Abrir el buscador',
    '003 CA-12 · sin la noche cerrada del 31, del 30 de diciembre con 2 noches (sale el 1 de enero) vale y con 3 (sale el 2, más allá del último día de la ventana más uno) sale «Abrir el buscador» sin línea de fechas', { cambiado: cambiado(), dos: [dos.fechas, dos.boton], tres: [tres.fechas, tres.boton, tres.avisos] });
  comprobar(page._errores.length === 0 && ctx._mrplan.length === 0, '003 CA-12 · la ventana: sin errores ni peticiones a Mr Plan', { errores: page._errores, pedidas: ctx._mrplan });
  await ctx.close();
}
{
  // CA-11 con el script cortado (route.abort()): el mensaje en las dos páginas, el contenedor oculto sin vaciar y el foco en el mensaje
  const { ctx, page } = await reservar('reserva-aqui/?llegada=2027-07-10&noches=3', { dia: '2027-03-01', marca: true, mrplan: 'caido' });
  await page.waitForSelector('.mrplan__fallo', { timeout: 8000 }).catch(() => {});
  const b = await ZONA(page);
  const enDom = await page.evaluate(() => !!document.querySelector('#mrplan .TEwsWidgetInc'));
  comprobar(b.fallo?.tit === MSG_BUSCADOR && b.fallo.texto.includes('Puede que lo bloquee una extensión del navegador o que Mr Plan no responda. Llámanos o escríbenos por WhatsApp al 698 148 323.') && b.fallo.tel && b.fallo.wa && b.fallo.botones.join() === 'Probar otra vez' && b.oculto === true && enDom && b.foco === 'mensaje',
    '003 CA-11 · /reserva-aqui/ con Mr Plan cortado: «El buscador de reservas no ha cargado…» con tel: y WhatsApp y «Probar otra vez», el contenedor con hidden y sin vaciar, y el foco en el mensaje', { fallo: b.fallo, oculto: b.oculto, enDom, foco: b.foco });
  await abrir(page, 'confirmacion.html');
  await page.waitForSelector('.mrplan__fallo', { timeout: 8000 }).catch(() => {});
  const c = await ZONA(page);
  comprobar(c.fallo?.tit === MSG_CESTA && c.fallo.texto.includes('Puede que una extensión del navegador bloquee Mr Plan o que Mr Plan no responda.') && c.fallo.texto.includes(SI_PAGADO) && c.fallo.tel && c.fallo.wa && c.fallo.botones.length === 0 && c.oculto === true && c.hijos > 0 && c.foco === 'mensaje',
    '003 CA-11 · confirmacion.html con Mr Plan cortado: «Tu reserva no ha cargado.» (C-32.4) con «Si ya has pagado…», tel: y WhatsApp, sin «Probar otra vez», el contenedor con hidden y sin vaciar, y el foco en el mensaje', { fallo: c.fallo, oculto: c.oculto, hijos: c.hijos, foco: c.foco });
  comprobar(page._errores.length === 0, '003 CA-11 · cortado: sin errores', page._errores);
  await ctx.close();
}
{
  // CA-11 con un script que no pinta nada: el mensaje a los espera_ms (el clock los adelanta); un <style> solo no cuenta como cargado (C-32.3)
  const { ctx, page } = await reservar('reserva-aqui/?llegada=2027-07-10&noches=3', { dia: '2027-03-01', marca: true, mrplan: 'vacio' });
  await page.evaluate(() => { const s = document.createElement('style'); s.textContent = '.TEwsWidgetInc { color: inherit; }'; document.querySelector('#mrplan .TEwsWidgetInc').appendChild(s); });
  // con margen: el reloj de Playwright sigue andando en tiempo real entre la carga y el runFor
  await page.clock.runFor(MP.espera_ms - 5000);
  const antes = await ZONA(page);
  await page.clock.runFor(5500);
  await page.waitForSelector('.mrplan__fallo', { timeout: 4000 }).catch(() => {});
  const b = await ZONA(page);
  comprobar(!antes.fallo && b.fallo?.tit === MSG_BUSCADOR && b.fallo.tel && b.fallo.wa && b.fallo.botones.join() === 'Probar otra vez' && b.oculto === true && b.hijos === 3 && b.foco === 'mensaje',
    `003 CA-11 · /reserva-aqui/ con un script que no pinta nada y solo un <style> dentro del widget (C-32.3): nada a los ${(MP.espera_ms - 5000) / 1000} s y, a los ${MP.espera_ms / 1000} s, el mensaje, con el contenedor oculto sin vaciar y el foco en él`, { antes: antes.fallo, fallo: b.fallo, oculto: b.oculto, hijos: b.hijos, foco: b.foco });
  await abrir(page, 'confirmacion.html');
  await page.clock.runFor(MP.espera_ms + 500);
  await page.waitForSelector('.mrplan__fallo', { timeout: 4000 }).catch(() => {});
  const c = await ZONA(page);
  comprobar(c.fallo?.tit === MSG_CESTA && c.fallo.texto.includes(SI_PAGADO) && c.fallo.botones.length === 0 && c.oculto === true && c.hijos > 0 && c.foco === 'mensaje',
    '003 CA-11 · confirmacion.html con un script que no pinta nada: a los espera_ms, «Tu reserva no ha cargado.» sin «Probar otra vez», el contenedor oculto sin vaciar y el foco en el mensaje', { fallo: c.fallo, oculto: c.oculto, foco: c.foco });
  comprobar(page._errores.length === 0, '003 CA-11 · vacío: sin errores', page._errores);
  await ctx.close();
}
{
  // CA-11 con el widget que pinta a los 20 s: el mensaje a los 15 s y, al pintar, fuera; el contenedor a la vista y el foco, que estaba en el mensaje, en él (C-32.1)
  const { ctx, page } = await reservar('reserva-aqui/?llegada=2027-07-10&noches=3', { dia: '2027-03-01', marca: true, mrplan: 'tarde' });
  await page.clock.runFor(MP.espera_ms);
  await page.waitForSelector('.mrplan__fallo', { timeout: 4000 }).catch(() => {});
  const a = await ZONA(page);
  await page.clock.runFor(20000 - MP.espera_ms + 1000);
  await page.waitForSelector('#mrplan .mrplan-falso', { timeout: 4000 }).catch(() => {});
  const b = await ZONA(page);
  comprobar(a.fallo?.tit === MSG_BUSCADOR && a.foco === 'mensaje' && a.oculto === true && !b.fallo && b.falso?.dentro === 'mrplan' && b.oculto === false && b.foco === 'mrplan',
    `003 CA-11 · con el widget que pinta a los 20 s: el mensaje sale a los ${MP.espera_ms / 1000} s con el foco en él, y al pintar se quita, el contenedor se ve y el foco pasa al contenedor (C-32.1)`, { a: { fallo: a.fallo?.tit, foco: a.foco, oculto: a.oculto }, b: { fallo: b.fallo, falso: !!b.falso, oculto: b.oculto, foco: b.foco } });
  comprobar(page._errores.length === 0, '003 CA-11 · tarde: sin errores', page._errores);
  await ctx.close();
}
{
  // CA-31, CA-32 («Ver tu reserva»), CA-20 y CA-19 en confirmacion.html sin la marca; después CA-13 con la marca y ?id=123
  const { ctx, page } = await reservar('confirmacion.html');
  await bajarTodo(page);
  const z0 = await ZONA(page);
  const n0 = await NOTA_DE(page, '.mrplan__pedir button');
  comprobar(ctx._mrplan.length === 0 && z0.boton === 'Ver tu reserva' && !z0.falso && notaBien(n0, 'Ver tu reserva'),
    '003 CA-31 · confirmacion.html sin la marca: ninguna petición a Mr Plan, RuralGest ni YouTube al cargar ni al bajar, y sale «Ver tu reserva» con la nota encima', { pedidas: ctx._mrplan, boton: z0.boton, nota: n0 });
  comprobar(notaBien(n0, 'Ver tu reserva'), '003 CA-32 · «Ver tu reserva» lleva la nota de §3.2, literal, antes en el documento y enlazada con aria-describedby', n0);
  await page.click('.mrplan__pedir button');
  await page.waitForSelector('#mrplan-cesta .mrplan-falso', { timeout: 8000 }).catch(() => {});
  const z1 = await ZONA(page);
  comprobar(ctx._mrplan.length === 1 && ctx._mrplan[0] === MP.confirmacion.script && z1.falso?.dentro === 'mrplan-cesta' && (await marcaDe(page)) === '1',
    '003 CA-31 · al pulsar «Ver tu reserva» se pide el script de confirmacion.script (una vez), la cesta simulada pinta en #mrplan-cesta y queda la marca', { pedidas: ctx._mrplan, falso: z1.falso });
  const c = await camposFuera(page);
  comprobar(c.dentro > 0 && c.fuera.length === 0, '003 CA-20 · confirmacion.html con la cesta simulada (que mete un <input>): solo hay campos dentro de #mrplan-cesta', c);
  // CA-13: con la marca, también con ?id=123 y sin redirigir
  const pedidas = ctx._mrplan.length;
  const r = await abrir(page, 'confirmacion.html?id=123');
  await page.waitForSelector('#mrplan-cesta .mrplan-falso', { timeout: 8000 }).catch(() => {});
  const z2 = await ZONA(page);
  const conf = await page.evaluate(() => ({
    clase: document.getElementById('mrplan-cesta')?.className,
    noindex: document.querySelector('meta[name="robots"]')?.content,
    descripcion: document.querySelector('meta[name="description"]')?.content,
    privacidad: [...document.querySelectorAll('.sec-cab p a')].some((a) => a.textContent === 'Privacidad' && new URL(a.href).pathname === '/privacidad/'),
  }));
  comprobar(r.status() === 200 && page.url() === BASE + 'confirmacion.html?id=123' && !z2.boton && z2.falso?.dentro === 'mrplan-cesta' && ctx._mrplan.length === pedidas + 1 && ctx._mrplan[pedidas] === MP.confirmacion.script
    && conf.clase === 'elp_Contenido TBudgetV2Inc_Confirmacion_evnt' && /^noindex/.test(conf.noindex || '') && !!conf.descripcion && conf.privacidad,
  '003 CA-13 · confirmacion.html con la marca y ?id=123: 200 sin redirigir, pide el script de confirmacion.script al llegar, sin botón, en #mrplan-cesta con la clase elp_Contenido TBudgetV2Inc_Confirmacion_evnt; con noindex, su description y el enlace a Privacidad en su frase', { estado: r.status(), url: page.url(), boton: z2.boton, pedidas: ctx._mrplan.slice(pedidas), ...conf });
  await bajarTodo(page);
  const noCargan = page._pedidas.filter((u) => NO_CARGAN.test(u));
  comprobar(page._pedidas.length > 0 && noCargan.length === 0, '003 CA-19 · confirmacion.html, sin la marca y con ella, bajando hasta el pie: no pide GSAP, Three.js, Lenis, Google Maps ni Open-Meteo', noCargan);
  comprobar(page._errores.length === 0, '003 CA-31 y CA-13 · sin errores', page._errores);
  await ctx.close();
}
{
  // CA-32: los otros dos botones, «Ver disponibilidad y precio» (la portada) y «Buscar estas fechas» (/reserva-aqui/ con fechas, sin marca)
  const { ctx, page } = await calendario('2027-03-01');
  const nPortada = await NOTA_DE(page, '#motor-ver');
  await abrir(page, 'reserva-aqui/?llegada=2027-07-10&noches=3');
  const nBuscar = await NOTA_DE(page, '.mrplan__pedir button');
  comprobar(notaBien(nPortada, 'Ver disponibilidad y precio') && notaBien(nBuscar, 'Buscar estas fechas'),
    '003 CA-32 · «Ver disponibilidad y precio» y «Buscar estas fechas» llevan la nota de §3.2, literal, antes en el documento y enlazada con aria-describedby (los cuatro botones, con «Abrir el buscador» y «Ver tu reserva»)', { nPortada, nBuscar });
  await ctx.close();
}
{
  // CA-34: con sessionStorage que lanza al escribir, el botón de la portada navega igual y /reserva-aqui/ enseña el botón y carga al pulsar
  const lanza = () => {
    try { localStorage.setItem('casal-cookies', 'si'); } catch (e) {}
    const poner = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) { if (this === window.sessionStorage) throw new DOMException('sessionStorage bloqueado (prueba)', 'SecurityError'); return poner.call(this, k, v); };
  };
  const { ctx, page } = await calendario('2027-03-01', { script: lanza, mrplan: 'falso' });
  await irMes(page, 6);
  await pulsar(page, '2027-07-10', '2027-07-13');
  await page.click('#motor-ver');
  await page.waitForURL((u) => u.pathname === '/reserva-aqui/', { timeout: 8000 }).catch(() => {});
  const u = new URL(page.url());
  await page.waitForSelector('.mrplan__zona', { state: 'attached' });
  const z0 = await ZONA(page);
  const lanzaDeVerdad = await page.evaluate(() => { try { sessionStorage.setItem('x', '1'); return false; } catch (e) { return true; } });
  await page.click('.mrplan__pedir button', { timeout: 8000 });
  await page.waitForSelector('#mrplan .mrplan-falso', { timeout: 8000 }).catch(() => {});
  const z1 = await ZONA(page);
  comprobar(lanzaDeVerdad && u.pathname + u.search === '/reserva-aqui/?llegada=2027-07-10&noches=3' && z0.boton === 'Buscar estas fechas' && !z0.widget && z1.falso?.dentro === 'mrplan' && page._errores.length === 0,
    '003 CA-34 · con sessionStorage que lanza al escribir: el botón de la portada navega igual, /reserva-aqui/ enseña «Buscar estas fechas» y carga al pulsar, sin errores en la consola', { lanza: lanzaDeVerdad, url: u.pathname + u.search, boton: z0.boton, falso: z1.falso, errores: page._errores });
  await ctx.close();
}
{
  // CA-38: con la marca, «Preferencias de cookies» la borra y /reserva-aqui/ vuelve a enseñar el botón
  const { ctx, page } = await reservar('reserva-aqui/', { marca: true });
  await page.waitForSelector('#mrplan .mrplan-falso', { timeout: 8000 }).catch(() => {});
  const z0 = await ZONA(page);
  const m0 = await marcaDe(page);
  await page.click('#abrir-cookies');
  const m1 = await marcaDe(page);
  const pedidas = ctx._mrplan.length;
  await page.reload();
  await page.waitForSelector('.mrplan__zona', { state: 'attached' });
  const z1 = await ZONA(page);
  comprobar(m0 === '1' && !z0.boton && !!z0.falso && m1 === null && z1.boton === 'Abrir el buscador' && !z1.widget && ctx._mrplan.length === pedidas,
    '003 CA-38 · con la marca, /reserva-aqui/ carga sin botón; «Preferencias de cookies» borra la marca y, al volver, sale otra vez «Abrir el buscador» sin pedir Mr Plan', { m0, m1, antes: z0.boton, despues: z1.boton, pedidas: ctx._mrplan.slice(pedidas) });
  comprobar(page._errores.length === 0, '003 CA-38 · sin errores', page._errores);
  await ctx.close();
}
{
  // CA-38: en el calendario, una salida de más de noches_max no se acepta (reloj a 02-01-2027: del 10 de enero al 11 de abril son 91 noches)
  const { ctx, page } = await calendario('2027-01-02');
  await pulsar(page, '2027-01-10');
  await irMes(page, 3);
  await pulsar(page, '2027-04-11');
  const de91 = await MOTOR(page);
  await pulsar(page, '2027-04-10');
  const de90 = await MOTOR(page);
  const max = CASA_DATOS.reservas.noches_max;
  comprobar(max === 90 && de91.ini === '2027-01-10' && !de91.fin && de91.msg === 'Para más de 90 noches, escríbenos o llámanos.' && de91.ver === 'true' && de90.fin === '2027-04-10' && /90 noches/.test(de90.estancia),
    '003 CA-38 · del 10 de enero al 11 de abril (91 noches, más de noches_max) sale «Para más de 90 noches, escríbenos o llámanos.» y no se acepta; hasta el 10 (90), sí', { de91, de90: { fin: de90.fin, estancia: de90.estancia } });
  comprobar(page._errores.length === 0, '003 CA-38 · el tope: sin errores', page._errores);
  await ctx.close();
}
{
  // CA-14: las tres páginas de la 003 responden 200 con y sin prefijo (confirmacion.html, también con consulta), sin redirigir
  const malas = [];
  for (const pre of ['/', PREFIJO]) for (const p of ['reserva-aqui/', 'condiciones-de-reserva/', 'confirmacion.html', 'confirmacion.html?id=123']) {
    const r = await fetch(ORIGEN + pre + p, { redirect: 'manual' });
    if (r.status !== 200) malas.push(`${pre}${p} → ${r.status}`);
  }
  comprobar(malas.length === 0, `003 CA-14 · /reserva-aqui/, /condiciones-de-reserva/ y confirmacion.html (también con ?id=123) responden 200, sin redirigir, con y sin el prefijo ${PREFIJO}`, malas);
}
{
  // CA-24: sin JavaScript, la portada enseña su <noscript> y /reserva-aqui/ el suyo, con «Cómo se paga» y «La casa entera»
  const { ctx, page } = await nueva({ javaScriptEnabled: false });
  const NOSCRIPT = (sel) => page.evaluate((s) => {
    const p = document.querySelector(s);
    if (!p) return null;
    const c = p.cloneNode(true);
    c.querySelectorAll('.vh').forEach((x) => x.remove());
    const r = p.getBoundingClientRect();
    return { texto: c.textContent.replace(/\s+/g, ' ').trim(), visto: r.width > 50 && r.height > 10 && getComputedStyle(p).visibility === 'visible', tel: !!p.querySelector('a[href="tel:+34698148323"]'), wa: !!p.querySelector('a[href="https://wa.me/34698148323"]') };
  }, sel);
  await page.goto(BASE);
  const portada = await NOSCRIPT('#reserva noscript p');
  comprobar(portada && portada.visto && portada.tel && portada.wa && portada.texto === 'Para elegir fechas hace falta JavaScript. Reserva por teléfono o WhatsApp al 698 148 323.',
    '003 CA-24 · sin JS, la portada enseña «Para elegir fechas hace falta JavaScript…» con el teléfono y WhatsApp', portada);
  await page.goto(BASE + 'reserva-aqui/');
  const ra = await NOSCRIPT('#buscador noscript p');
  const secs = await page.evaluate(() => ['como-se-paga', 'casa-entera'].map((id) => { const s = document.getElementById(id), r = s?.getBoundingClientRect(); return { id, visto: !!r && r.height > 80, condiciones: !!s?.querySelector('.condiciones'), tel: !!s?.querySelector('a[href^="tel:"]') }; }));
  const boton = await page.evaluate(() => !!document.querySelector('.mrplan__pedir, .mrplan__zona'));
  comprobar(ra && ra.visto && ra.tel && ra.wa && ra.texto === 'El buscador necesita JavaScript. Reserva por teléfono o WhatsApp al 698 148 323.' && !boton && secs[0].visto && secs[0].condiciones && secs[1].visto && secs[1].tel,
    '003 CA-24 · sin JS, /reserva-aqui/ enseña «El buscador necesita JavaScript…» con el teléfono y WhatsApp, sin botón, y las secciones «Cómo se paga» (con las condiciones) y «La casa entera» (con el teléfono)', { noscript: ra, boton, secs });
  await ctx.close();
}
/* CA-22 (y la pasada de los 360 px del prompt de T12): a 360, 390 y 1280 px,
   sin desplazamiento horizontal (scrollWidth del documento <= innerWidth) en
   la portada con el calendario y el panel con una estancia, /reserva-aqui/
   (con fechas, con un aviso, con el mensaje de fallo), confirmacion.html (con
   el botón y con el mensaje) y /condiciones-de-reserva/. A 390 y 1280, la
   nota, los mensajes y los botones con contraste de 4,5:1 o más (MEDIR). */
for (const [w, h] of [[360, 640], [390, 844], [1280, 800]]) {
  const op = w < 1000 ? { ...MOVIL, viewport: { width: w, height: h } } : { viewport: { width: w, height: h } };
  const { ctx, page } = await calendario('2027-03-01', { op, mrplan: 'caido' });
  const desborda = {}, contraste = [];
  const ancho = async (nombre) => { const d = await page.evaluate(() => ({ ancho: document.documentElement.scrollWidth, vw: innerWidth })); if (d.ancho > d.vw) desborda[nombre] = d; };
  const medir = async (nombre, sel) => {
    if (w === 360) return;
    const m = await page.evaluate(MEDIR, sel);
    if (!m.length) contraste.push({ nombre, sel, nada: true });
    for (const x of m) if (x.imagen || !(x.r >= 4.5)) contraste.push({ nombre, ...x });
  };
  const MOTOR_TXT = '#motor-msg, #motor-avisos, #motor-nota, #motor-ver, #motor-estancia';
  await page.click('#motor-ver', { force: true });   // sin fechas: «Elige primero el día de llegada.» en el mensaje
  await medir('portada, sin fechas', MOTOR_TXT);
  // una estancia de marzo (el mensaje de la casa entera), dentro de un mes: en el móvil se ve uno solo
  await pulsar(page, '2027-03-20', '2027-03-23');
  await ancho('portada, con una estancia');
  await medir('portada, con una estancia', MOTOR_TXT);
  await abrir(page, 'reserva-aqui/?llegada=2027-07-10&noches=3&tipo=torre');
  await ancho('/reserva-aqui/ con fechas');
  await medir('/reserva-aqui/ con fechas', '.mrplan__zona');
  await abrir(page, 'reserva-aqui/?llegada=2027-02-10&noches=2');
  await ancho('/reserva-aqui/ con una fecha pasada');
  await medir('/reserva-aqui/ con una fecha pasada', '.mrplan__zona');
  await page.click('.mrplan__pedir button');
  await page.waitForSelector('.mrplan__fallo', { timeout: 8000 }).catch(() => {});
  await ancho('/reserva-aqui/ con el mensaje de fallo');
  await medir('/reserva-aqui/ con el mensaje de fallo', '.mrplan__zona');
  await page.evaluate(() => { try { sessionStorage.removeItem('cdc-mrplan'); } catch (e) {} });
  await abrir(page, 'confirmacion.html');
  await ancho('confirmacion.html con el botón');
  await medir('confirmacion.html con el botón', '.mrplan__zona');
  await page.click('.mrplan__pedir button');
  await page.waitForSelector('.mrplan__fallo', { timeout: 8000 }).catch(() => {});
  await ancho('confirmacion.html con el mensaje de fallo');
  await medir('confirmacion.html con el mensaje de fallo', '.mrplan__zona');
  await page.goto(BASE + 'condiciones-de-reserva/');
  await ancho('/condiciones-de-reserva/');
  comprobar(Object.keys(desborda).length === 0, `003 CA-22 · ${w} × ${h}: sin desplazamiento horizontal en la portada (calendario y panel con una estancia), /reserva-aqui/ (con fechas, con aviso y con el mensaje de fallo), confirmacion.html (botón y mensaje) y /condiciones-de-reserva/`, desborda);
  if (w !== 360) comprobar(contraste.length === 0, `003 CA-22 · ${w} × ${h}: la nota, los mensajes y los botones del calendario, de /reserva-aqui/ y de confirmacion.html, con contraste de 4,5:1 o más`, contraste);
  comprobar(page._errores.length === 0, `003 CA-22 · ${w} × ${h}: sin errores`, page._errores);
  await ctx.close();
}

}

/* ================= 21. idiomas: reservas y selector (spec 004, T16) ================= */
if (toca(21)) {
console.log('\n21. Idiomas: reservas y selector (004)');
/* Los criterios «navegador» de T16 de la 004 (§3.5, §3.6 y §3.8), con Mr Plan
   simulado (003 PD-8). Ninguna ruta en inglés o francés escrita aquí: salen de
   las `rutas` de mapa-url.json (RUTA_EN). Los textos que se esperan, del
   diccionario (traducciones/en.json y fr.json); en castellano, la clave. Se
   recorren los idiomas activos; en castellano, lo que pide cada criterio. */
const DIC = Object.fromEntries(OTROS_ACTIVOS.map((i) => [i, cargarDiccionario(i, RAIZ)]));
const tr = (i, k) => (i === 'es' ? k : DIC[i][k]);
const IDS = ['es', ...OTROS_ACTIVOS];
const LANG = (i) => (i === 'es' ? 'es' : IDIOMAS[i].lang);
const RT = (ruta, i) => RUTA_EN(ruta, i).slice(1);   // sin la barra del principio: 'en/book/'
const sinEtiquetas = (s) => String(s).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
const NOTA_CLAVE = 'Al pulsar, se abre el buscador de reservas de Mr Plan. Guarda datos en tu navegador y carga YouTube, que instala cookies para medir visitas y personalizar publicidad. <a class="enlace" href="{cookies}">Más información</a>';
const FECHAS = '?llegada=2027-07-10&noches=3';
/* Los meses de una temporada { desde, hasta } con Intl en `lang`, dentro de la
   frase «de {desde} a {hasta}» de su idioma: en minúscula en castellano y en
   francés, con mayúscula en inglés (004 §3.4 y PD-11). Y los cortos del
   rótulo («nov–mar»). Se calcula en la página, con el Intl del navegador. */
const mesesDe = (page, i, temporada) => page.evaluate(([lang, frase, { desde, hasta }]) => {
  const largo = new Intl.DateTimeFormat(lang, { month: 'long', timeZone: 'UTC' }), corto = new Intl.DateTimeFormat(lang, { month: 'short', timeZone: 'UTC' });
  const fecha = (mmdd) => Date.UTC(2001, Number(mmdd.slice(0, 2)) - 1, 15);
  const mes = (mmdd) => { const m = largo.format(fecha(mmdd)); return /^(es|fr)\b/i.test(lang) ? m.toLocaleLowerCase(lang) : m; };
  const c = (mmdd) => corto.format(fecha(mmdd)).replace(/\.$/, '');
  return { larga: frase.replace('{desde}', mes(desde)).replace('{hasta}', mes(hasta)), corta: `${c(desde)}–${c(hasta)}` };
}, [LANG(i), tr(i, 'de {desde} a {hasta}'), temporada]);
{
  /* CA-22 (reloj a 01-03-2027): en la portada de cada idioma, el calendario
     con los meses y los días de la semana de Intl en su lang y sus textos
     traducidos; del 10 al 13 de julio, el botón lleva a la página de reservas
     de su idioma con las fechas y deja cdc-mrplan.
     CA-14: el JS del calendario dice los mismos meses que la página (la
     entradilla, de la construcción), los de Intl (003 CA-30, por idioma).
     CA-25: la nota de consentimiento, idéntica en la portada, en la página de
     reservas (sin fechas y con fechas) y en confirmacion.html de cada idioma,
     la del diccionario, y su enlace a las cookies de su idioma. */
  const notas = {};
  for (const i of IDS) {
    const portada = RT('/', i), reservas = RT('/reserva-aqui/', i);
    const { ctx, page } = await calendario('2027-03-01', { ruta: portada, buscar: '?tipo=torre#reserva' });
    const cal = await page.evaluate((lang) => {
      const mayus = (s) => s[0].toLocaleUpperCase(lang) + s.slice(1);
      const fMes = new Intl.DateTimeFormat(lang, { month: 'long', year: 'numeric' });
      const fSem = new Intl.DateTimeFormat(lang, { weekday: 'narrow', timeZone: 'UTC' });
      return {
        tit: [...document.querySelectorAll('#motor .mes__tit')].map((h) => h.textContent),
        titIntl: [new Date(2027, 2, 1, 12), new Date(2027, 3, 1, 12)].map((d) => mayus(fMes.format(d))),
        sem: [...document.querySelector('#motor .mes').querySelectorAll('.dsem')].map((s) => s.textContent),
        semIntl: Array.from({ length: 7 }, (x, k) => fSem.format(Date.UTC(2001, 0, 1 + k))),
        ley: [...document.querySelectorAll('#motor .motor__ley span')].map((s) => s.textContent.trim()),
        ver: document.getElementById('motor-ver').textContent.trim(),
        avisos: document.getElementById('motor-avisos').textContent.replace(/\s+/g, ' '),
      };
    }, LANG(i));
    const textos = [tr(i, 'Tu estancia'), tr(i, 'Cerrada'), tr(i, 'Bajo petición')];
    comprobar(cal.tit.join() === cal.titIntl.join() && cal.sem.join() === cal.semIntl.join() && cal.ley.join() === textos.join() && cal.ver === tr(i, 'Ver disponibilidad y precio') && cal.avisos.includes(tr(i, 'Elige el día de llegada en el calendario.')),
      `004 CA-22 · /${portada} (reloj a 01-03-2027): el calendario con los meses y los días de la semana de Intl en ${LANG(i)} («${cal.titIntl[0]}», ${cal.semIntl.join(' ')}) y sus textos en su idioma («${textos.join('», «')}», «${tr(i, 'Ver disponibilidad y precio')}»)`, cal);
    notas[i] = { portada: await NOTA_DE(page, '#motor-ver') };
    // CA-14: una estancia de marzo enseña el mensaje de la casa entera y la línea de La Torre
    const entera = await mesesDe(page, i, CASA_DATOS.temporadas.entera), habs = await mesesDe(page, i, CASA_DATOS.temporadas.habitaciones);
    await pulsar(page, '2027-03-10', '2027-03-12');
    const js = await page.evaluate(() => ({
      entradilla: document.querySelector('#reserva .sec-cab .suave').textContent.replace(/\s+/g, ' '),
      entera: (document.querySelector('#motor-avisos .motor__entera')?.textContent || '').replace(/\s+/g, ' ').trim(),
      avisos: document.getElementById('motor-avisos').textContent.replace(/\s+/g, ' '),
      modo: document.getElementById('motor-modo').textContent.trim(),
    }));
    const modo = tr(i, 'Casa entera, bajo petición · {meses}').replace('{meses}', entera.corta);
    comprobar(js.entradilla.toLowerCase().includes(entera.larga.toLowerCase()) && js.entradilla.includes(habs.larga) && js.entera.toLowerCase().startsWith(entera.larga.toLowerCase() + ',') && js.avisos.includes(habs.larga) && js.modo === modo,
      `004 CA-14 · /${portada}: el JS del calendario (el mensaje de la casa entera, la línea de La Torre y el rótulo «${modo}») y la entradilla de la página dicen los mismos meses, los de Intl: «${entera.larga}» y «${habs.larga}»`, { ...js, esperado: { entera, habs, modo } });
    // CA-22: del 10 al 13 de julio, el botón lleva a la página de reservas de su idioma
    await aLaPortada(page, '', portada);
    await irMes(page, 6);
    await pulsar(page, '2027-07-10', '2027-07-13');
    await page.click('#motor-ver');
    await page.waitForURL((u) => u.pathname === '/' + reservas, { timeout: 8000 }).catch(() => {});
    const u = new URL(page.url());
    const marca = await page.evaluate(() => { try { return sessionStorage.getItem('cdc-mrplan'); } catch (e) { return 'sin sessionStorage'; } });
    comprobar(u.pathname + u.search + u.hash === '/' + reservas + FECHAS + '#buscador' && marca === '1',
      `004 CA-22 · /${portada}: del 10 al 13 de julio, el botón lleva a /${reservas}${FECHAS}#buscador y deja la marca cdc-mrplan = 1`, { url: u.pathname + u.search + u.hash, marca });
    // CA-25: los otros tres botones de su idioma, sin la marca
    await page.evaluate(() => { try { sessionStorage.removeItem('cdc-mrplan'); } catch (e) {} });
    await abrir(page, reservas);
    notas[i].abrir = await NOTA_DE(page, '.mrplan__pedir button');
    await abrir(page, reservas + FECHAS);
    notas[i].buscar = await NOTA_DE(page, '.mrplan__pedir button');
    await abrir(page, RT('/confirmacion.html', i));
    notas[i].ver = await NOTA_DE(page, '.mrplan__pedir button');
    comprobar(page._errores.length === 0, `004 CA-14, CA-22 y CA-25 · /${portada}, /${reservas} y /${RT('/confirmacion.html', i)}: sin errores`, page._errores);
    await ctx.close();
  }
  for (const i of IDS) {
    const n = notas[i], texto = sinEtiquetas(tr(i, NOTA_CLAVE)), cookies = RUTA_EN('/cookies/', i);
    const botones = { portada: 'Ver disponibilidad y precio', abrir: 'Abrir el buscador', buscar: 'Buscar estas fechas', ver: 'Ver tu reserva' };
    const malas = Object.entries(botones).filter(([k, b]) => !n[k] || n[k].boton !== tr(i, b) || n[k].texto !== texto || !n[k].antes || n[k].enlace !== cookies).map(([k]) => ({ k, ...n[k] }));
    comprobar(malas.length === 0 && (i === 'es' ? texto === NOTA : texto !== NOTA),
      `004 CA-25 · ${i}: la nota de consentimiento es idéntica en los cuatro botones (la portada, «${tr(i, 'Abrir el buscador')}», «${tr(i, 'Buscar estas fechas')}» y «${tr(i, 'Ver tu reserva')}»), la del diccionario, antes en el documento y con su enlace a ${cookies}`, { malas, texto });
  }
}
{
  /* CA-23: con la marca y fechas, el widget simulado de cada idioma lleva su
     TEws_id_idioma (es 0, en 1, fr 3) y una url_confirmacion absoluta a la
     confirmacion.html de su idioma; con el prefijo del escaparate, también. */
  const ESPERADO = { es: '0', en: '1', fr: '3' };
  for (const i of IDS) {
    const reservas = RT('/reserva-aqui/', i), conf = RUTA_EN('/confirmacion.html', i);
    const { ctx, page } = await reservar(reservas + FECHAS, { dia: '2027-03-01', marca: true });
    const leer = async () => { await page.waitForSelector('#mrplan .mrplan-falso', { timeout: 8000 }).catch(() => {}); const z = await ZONA(page); return { idioma: z.widget?.tews_id_idioma, url: z.widget?.url_confirmacion, visto: z.falso?.datos || {} }; };
    const z = await leer();
    await abrir(page, ORIGEN + PREFIJO + reservas + FECHAS);
    const pre = await leer();
    const bien = (x, url) => x.idioma === ESPERADO[i] && x.idioma === String(MP.idiomas[i]) && x.url === url && x.visto.tews_id_idioma === x.idioma && x.visto.url_confirmacion === x.url;
    comprobar(bien(z, ORIGEN + conf) && bien(pre, ORIGEN + PREFIJO + conf.slice(1)) && ctx._mrplan.every((q) => q === MP.buscador.script),
      `004 CA-23 · /${reservas} con Mr Plan simulado: TEws_id_idioma="${ESPERADO[i]}" y url_confirmacion absoluta a ${conf} (con el prefijo del escaparate, a ${PREFIJO}${conf.slice(1)})`, { z, pre });
    comprobar(page._errores.length === 0, `004 CA-23 · /${reservas}: sin errores`, page._errores);
    await ctx.close();
  }
}
for (const i of OTROS_ACTIVOS) {
  /* CA-24 (navegador): la confirmacion.html de su idioma, con la marca, carga
     el confirmacion.script simulado al llegar, sin botón; sin selector ni
     hreflang, con noindex, y sin pedir Lenis (C-26).
     CA-38: sin la marca, su página de reservas y su confirmacion.html no piden
     nada a Mr Plan, RuralGest ni YouTube al cargar ni al bajar hasta el pie
     (003 CA-9), ni GSAP, Three.js, Lenis, Google Maps ni Open-Meteo (003 CA-19). */
  const conf = RT('/confirmacion.html', i), reservas = RT('/reserva-aqui/', i);
  {
    const { ctx, page } = await reservar(conf, { marca: true });
    await page.waitForSelector('#mrplan-cesta .mrplan-falso', { timeout: 8000 }).catch(() => {});
    const z = await ZONA(page);
    const pag = await page.evaluate(() => ({ selector: !!document.querySelector('.idiomas'), hreflang: document.querySelectorAll('link[hreflang]').length, robots: document.querySelector('meta[name="robots"]')?.content || '', lang: document.documentElement.lang }));
    const lenis = page._pedidas.filter((u) => /lenis/i.test(u));
    comprobar(!z.boton && z.falso?.dentro === 'mrplan-cesta' && ctx._mrplan.length === 1 && ctx._mrplan[0] === MP.confirmacion.script && !pag.selector && pag.hreflang === 0 && /^noindex/.test(pag.robots) && pag.lang === IDIOMAS[i].lang && lenis.length === 0,
      `004 CA-24 · /${conf} con la marca cdc-mrplan: carga el confirmacion.script simulado al llegar (la cesta en #mrplan-cesta, sin botón), con noindex y sin selector, hreflang ni Lenis`, { boton: z.boton, falso: z.falso, pedidas: ctx._mrplan, ...pag, lenis });
    comprobar(page._errores.length === 0, `004 CA-24 · /${conf}: sin errores`, page._errores);
    await ctx.close();
  }
  const malas = {};
  for (const ruta of [reservas, conf]) {
    const { ctx, page } = await reservar(ruta);
    await bajarTodo(page);
    const z = await ZONA(page);
    const noCargan = page._pedidas.filter((u) => NO_CARGAN.test(u));
    if (ctx._mrplan.length || noCargan.length || !z.boton || page._errores.length) malas['/' + ruta] = { mrplan: ctx._mrplan, noCargan, boton: z.boton, errores: page._errores };
    await ctx.close();
  }
  comprobar(Object.keys(malas).length === 0, `004 CA-38 · /${reservas} y /${conf} sin la marca, bajando hasta el pie: ninguna petición a mrplan.es, mrplan.io, ruralgest.net ni youtube.com, ni a GSAP, Three.js, Lenis, Google Maps ni Open-Meteo (sale su botón, sin errores)`, malas);
}
if (OTROS_ACTIVOS.includes('en') && OTROS_ACTIVOS.includes('fr')) {
  /* CA-18: desde /en/book/ con fechas y ancla, «FR» lleva a /fr/reserver/ con
     la misma consulta y el ancla. Sin JavaScript, los tres selectores
     (cabecera, menú móvil y pie) van a /fr/reserver/ sin consulta. */
  const ida = RT('/reserva-aqui/', 'en') + FECHAS + '#buscador', destino = RUTA_EN('/reserva-aqui/', 'fr');
  const { ctx: c0, page: p0 } = await nueva({ javaScriptEnabled: false });
  await p0.goto(BASE + ida);
  const sinJs = await p0.$$eval('.idiomas a[hreflang="fr"]', (as) => as.map((a) => { const u = new URL(a.href); return u.pathname + u.search + u.hash; }));
  await c0.close();
  comprobar(sinJs.length === 3 && sinJs.every((x) => x === destino), `004 CA-18 · sin JavaScript, en /${ida} los tres «FR» (cabecera, menú y pie) van a ${destino}, sin consulta`, sinJs);
  const { ctx, page } = await nueva({}, { script: sinCookies, mrplan: 'falso' });
  await page.clock.install({ time: new Date('2027-03-01T12:00:00') });
  await abrir(page, ida);
  const clic = await page.click('#cab .idiomas a[hreflang="fr"]', { timeout: 8000 }).then(() => null, (e) => e.message.split('\n')[0]);
  await page.waitForURL((u) => u.pathname === destino, { timeout: 8000 }).catch(() => {});
  const u = new URL(page.url());
  comprobar(!clic && u.pathname + u.search + u.hash === destino + FECHAS + '#buscador' && ctx._mrplan.length === 0,
    `004 CA-18 · desde /${ida}, pulsar «FR» lleva a ${destino}${FECHAS}#buscador (y sin la marca, no pide Mr Plan)`, { url: u.pathname + u.search + u.hash, clic, mrplan: ctx._mrplan });
  comprobar(page._errores.length === 0, '004 CA-18 · sin errores', page._errores);
  await ctx.close();
}
if (OTROS_ACTIVOS.includes('fr')) {
  /* CA-19: con el navegador en francés (locale y Accept-Language fr-FR), /
     se queda en castellano, sin redirigir. Pulsar «FR» no deja nada nuevo en
     cookies, localStorage ni sessionStorage. */
  const { ctx, page } = await nueva({ locale: 'fr-FR', extraHTTPHeaders: { 'Accept-Language': 'fr-FR,fr;q=0.9' } }, { script: sinCookies });
  let cabecera = null;
  page.on('request', (q) => { if (q.isNavigationRequest() && cabecera === null) cabecera = q.headers()['accept-language'] || ''; });
  const r = await page.goto(BASE);
  await esperarCortina(page, 1000);
  const seQueda = await page.evaluate(() => ({ ruta: location.pathname, lang: document.documentElement.lang, navegador: navigator.language }));
  comprobar(r.status() === 200 && seQueda.ruta === '/' && seQueda.lang === 'es' && seQueda.navegador === 'fr-FR' && /^fr-FR/.test(cabecera || ''),
    '004 CA-19 · con el navegador en fr-FR (locale y Accept-Language), / se queda en castellano, sin redirigir', { estado: r.status(), ...seQueda, cabecera });
  const guardado = async () => ({ cookies: (await ctx.cookies()).map((c) => c.name + '=' + c.value).sort(), ...(await page.evaluate(() => ({ local: Object.entries(localStorage).sort(), sesion: Object.entries(sessionStorage).sort() }))) });
  const antes = await guardado();
  const destino = RUTA_EN('/', 'fr');
  const clic = await page.click('#cab .idiomas a[hreflang="fr"]', { timeout: 8000 }).then(() => null, (e) => e.message.split('\n')[0]);
  await page.waitForURL((u) => u.pathname === destino, { timeout: 8000 }).catch(() => {});
  await esperarCortina(page, 1000);
  const despues = await guardado();
  comprobar(!clic && new URL(page.url()).pathname === destino && JSON.stringify(antes) === JSON.stringify(despues),
    `004 CA-19 · pulsar «FR» lleva a ${destino} y no deja nada nuevo en cookies, localStorage ni sessionStorage`, { clic, url: page.url(), antes, despues });
  comprobar(page._errores.length === 0, '004 CA-19 · sin errores', page._errores);
  await ctx.close();
}
{
  /* CA-36: la 404 servida con el prefijo del escaparate: la línea de cada
     idioma activo, con su lang y data-idioma, enlaza a su portada con el
     prefijo (el script de la 404 lo pone), y el enlace lleva allí. */
  const { ctx, page } = await nueva({}, { script: sinCookies });
  const r = await page.goto(ORIGEN + PREFIJO + 'no-existe/');
  const lineas = await page.$$eval('.no__idioma', (ps) => ps.map((p) => ({ idioma: p.dataset.idioma, lang: p.getAttribute('lang'), href: p.querySelector('a')?.getAttribute('href') || null })));
  const esperadas = OTROS_ACTIVOS.map((i) => ({ idioma: i, lang: i, href: PREFIJO + RT('/', i) }));
  let llega = null;
  if (OTROS_ACTIVOS.length) {
    await page.click(`.no__idioma[data-idioma="${OTROS_ACTIVOS[0]}"] a`);
    await page.waitForURL((u) => u.pathname === PREFIJO + RT('/', OTROS_ACTIVOS[0]), { timeout: 8000 }).catch(() => {});
    llega = await page.evaluate(() => ({ ruta: location.pathname, lang: document.documentElement.lang }));
  }
  comprobar(r.status() === 404 && JSON.stringify(lineas) === JSON.stringify(esperadas) && (!llega || (llega.ruta === PREFIJO + RT('/', OTROS_ACTIVOS[0]) && llega.lang === IDIOMAS[OTROS_ACTIVOS[0]].lang)),
    `004 CA-36 · la 404 servida con el prefijo ${PREFIJO}: una línea por idioma activo (${OTROS_ACTIVOS.join(', ')}), con su lang y data-idioma, y su enlace lleva el prefijo y llega a su portada`, { estado: r.status(), lineas, esperadas, llega });
  // el único 404 es el de la propia página, que Chrome también apunta en la consola («Failed to load resource»)
  const estados = soloEstados(page._errores), consola = page._errores.filter((e) => !estados.includes(e));
  comprobar(estados.join() === '404 ' + ORIGEN + PREFIJO + 'no-existe/' && consola.every((e) => /^consola: Failed to load resource: .*\b404\b/.test(e)) && consola.length <= 1,
    '004 CA-36 · sin errores (salvo el 404 de la propia página)', page._errores);
  await ctx.close();
}
{
  /* CA-37: al pulsar «Ver el mapa» en la página de contacto de cada idioma, el
     iframe lleva hl=en o hl=fr; en /contactar/, sin hl. */
  const { ctx, page } = await nueva({}, { script: sinCookies });
  const vistos = {};
  for (const i of IDS) {
    const ruta = RT('/contactar/', i);
    await page.goto(BASE + ruta);
    await bajarA(page, '#mapa', 120);
    const clic = await page.click('#mapa-btn', { timeout: 8000 }).then(() => null, (e) => e.message.split('\n')[0]);
    await page.waitForSelector('#mapa iframe', { state: 'attached', timeout: 8000 }).catch(() => {});
    const src = await page.evaluate(() => document.querySelector('#mapa iframe')?.getAttribute('src') || null);
    vistos[i] = { ruta: '/' + ruta, clic, src, hl: src ? new URL(src).searchParams.get('hl') : undefined };
  }
  const malos = IDS.filter((i) => vistos[i].clic || !vistos[i].src || vistos[i].hl !== (i === 'es' ? null : i));
  comprobar(malos.length === 0, `004 CA-37 · al pulsar «Ver el mapa», el iframe lleva hl= del idioma en ${OTROS_ACTIVOS.map((i) => '/' + RT('/contactar/', i)).join(' y ')}, y en /contactar/ no lleva hl`, vistos);
  comprobar(page._errores.length === 0, '004 CA-37 · sin errores', page._errores);
  await ctx.close();
}

}

/* ================= 22. idiomas: que quepa y sin errores (spec 004, T17) ================= */
if (toca(22)) {
console.log('\n22. Idiomas: que quepa y sin errores (004)');
const RT = (ruta, i) => RUTA_EN(ruta, i).slice(1);   // sin la barra del principio: 'en/book/'
/* Las páginas con JS propio (004 §10): la portada, reservas,
   confirmacion.html, el Pico, el entorno y contacto. Sus rutas en cada
   idioma salen de mapa-url.json (RUTA_EN). */
const CON_JS = ['/', '/reserva-aqui/', '/confirmacion.html', '/pico-sacro-v2/', '/entorno/', '/contactar/'];
/* Lo que se sale de lado: el ancho del documento frente al de la ventana
   (body lleva overflow-x: clip, que pasa a la ventana como hidden, así que
   scrollWidth sigue contando lo que se sale). Para el detalle, los elementos
   visibles cuyo borde derecho pasa del ancho, fuera de los que recortan. */
const DE_LADO = () => {
  const cw = document.documentElement.clientWidth;
  const sw = Math.max(document.documentElement.scrollWidth, document.body.scrollWidth);
  const fuera = sw <= cw ? [] : [...document.querySelectorAll('body *')].filter((el) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.right > cw + 1 && getComputedStyle(el).visibility === 'visible';
  }).slice(0, 6).map((el) => `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${el.classList.length ? '.' + [...el.classList].join('.') : ''} → ${Math.round(el.getBoundingClientRect().right)}`);
  return { sw, cw, fuera };
};
{
  /* CA-27: a 390 × 844 y a 1280 × 800, en las páginas con JS propio en inglés
     y en francés:
     - nada se sale de lado (y, a 390 en la portada, tampoco el menú móvil
       abierto, que es fijo y no cuenta en el ancho del documento);
     - a 1280, la cabecera cabe en una línea: los hijos visibles de .cab__in
       están en la misma fila (sus cajas comparten una línea horizontal; como
       van centrados en alto, el offsetTop de cada uno depende de su altura,
       así que lo que se compara es que se crucen) y ninguno de sus textos
       parte en dos renglones;
     - en la portada, las etiquetas del plano de la finca (.plano__rot) no se
       pisan: sus cajas de getBBox, llevadas al sistema del SVG con su
       transform (CAMINO va girada), no se cruzan.
     Con las letras de verdad (miden el texto): desde la 005, las de fuentes/, que se sirven siempre. */
  const ANCHOS = [['390 × 844', MOVIL], ['1280 × 800', { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 }]];
  const lado = {}, cabecera = {}, etiquetas = {}, menu = {}, errores = {};
  let vistas = 0;
  for (const [nombre, op] of ANCHOS) {
    const { ctx, page } = await nueva(op, { script: sinCookies });
    for (const i of OTROS_ACTIVOS) for (const ruta of CON_JS) {
      const url = RT(ruta, i), donde = `${nombre} /${url}`;
      page._errores.length = 0;
      await page.goto(BASE + url);
      await page.waitForLoadState('load');
      if (ruta === '/') await esperarCortina(page, 200);
      await page.evaluate(() => document.fonts.ready);
      await bajarTodo(page);
      vistas++;
      const l = await page.evaluate(DE_LADO);
      if (l.sw > l.cw) lado[donde] = l;
      if (op === MOVIL && ruta === '/') {
        await page.click('#menu-btn');
        await page.waitForFunction(() => getComputedStyle(document.getElementById('menu-movil')).opacity === '1', null, { timeout: 4000 }).catch(() => {});
        const m = await page.evaluate(() => {
          const mm = document.getElementById('menu-movil'), lista = mm.querySelector('.menu-movil__lista');
          const fuera = [...mm.querySelectorAll('*')].filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && (r.right > innerWidth + 1 || r.left < -1); }).map((el) => el.textContent.trim().slice(0, 30));
          return { abierto: document.body.classList.contains('menu'), sw: Math.max(mm.scrollWidth, lista.scrollWidth), cw: mm.clientWidth, fuera };
        });
        if (!m.abierto || m.sw > m.cw || m.fuera.length) menu[donde] = m;
        await page.keyboard.press('Escape');
      }
      if (op !== MOVIL) {
        const c = await page.evaluate(() => {
          const cab = document.querySelector('.cab__in');
          const vis = (el) => { const s = getComputedStyle(el), r = el.getBoundingClientRect(); return s.display !== 'none' && s.visibility !== 'hidden' && r.width > 0 && r.height > 0; };
          const hijos = [...cab.children].filter(vis).map((el) => { const r = el.getBoundingClientRect(); return { el: el.className || el.tagName, top: el.offsetTop, arriba: r.top, abajo: r.bottom }; });
          // los textos de la cabecera: cada uno, en un solo renglón (sus trozos, a la misma altura)
          const partidos = [];
          const w = document.createTreeWalker(cab, NodeFilter.SHOW_TEXT);
          for (let n = w.nextNode(); n; n = w.nextNode()) {
            if (!n.textContent.trim() || !vis(n.parentElement) || n.parentElement.closest('.vh')) continue;
            const g = document.createRange(); g.selectNodeContents(n);
            const tops = new Set([...g.getClientRects()].filter((x) => x.width > 0).map((x) => Math.round(x.top)));
            if (tops.size > 1) partidos.push(n.textContent.trim());
          }
          return { hijos, partidos, sw: cab.scrollWidth, cw: cab.clientWidth };
        });
        const fila = Math.max(...c.hijos.map((h) => h.arriba)) < Math.min(...c.hijos.map((h) => h.abajo));
        if (!fila || c.partidos.length || c.sw > c.cw) cabecera[donde] = c;
      }
      if (ruta === '/') {
        const e = await page.evaluate(() => {
          const svg = document.querySelector('.plano__rot')?.ownerSVGElement;
          if (!svg) return { cajas: [], cruces: ['no hay .plano__rot'] };
          const aSvg = svg.getCTM().inverse();
          const cajas = [...svg.querySelectorAll('.plano__rot')].map((t) => {
            const b = t.getBBox(), m = aSvg.multiply(t.getCTM());
            const ps = [[b.x, b.y], [b.x + b.width, b.y], [b.x, b.y + b.height], [b.x + b.width, b.y + b.height]].map(([x, y]) => new DOMPoint(x, y).matrixTransform(m));
            const xs = ps.map((p) => p.x), ys = ps.map((p) => p.y);
            return { texto: t.textContent, x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
          });
          const cruces = [];
          for (let a = 0; a < cajas.length; a++) for (let b = a + 1; b < cajas.length; b++) {
            const p = cajas[a], q = cajas[b];
            if (p.x0 < q.x1 && q.x0 < p.x1 && p.y0 < q.y1 && q.y0 < p.y1) cruces.push(`${p.texto} × ${q.texto}`);
          }
          return { cajas: cajas.map((x) => x.texto), cruces };
        });
        if (e.cajas.length < 5 || e.cruces.length) etiquetas[donde] = e;
      }
      if (page._errores.length) errores[donde] = [...page._errores];
    }
    await ctx.close();
  }
  const paginas = OTROS_ACTIVOS.flatMap((i) => CON_JS.map((r) => '/' + RT(r, i))).join(', ');
  comprobar(vistas === ANCHOS.length * OTROS_ACTIVOS.length * CON_JS.length && Object.keys(lado).length === 0,
    `004 CA-27 · a 390 × 844 y a 1280 × 800, nada se sale de lado (scrollWidth ≤ clientWidth, bajando hasta el pie) en ${paginas}`, lado);
  comprobar(Object.keys(menu).length === 0, `004 CA-27 · a 390 × 844, el menú móvil abierto de ${OTROS_ACTIVOS.map((i) => '/' + RT('/', i)).join(' y ')} no se sale de lado`, menu);
  comprobar(Object.keys(cabecera).length === 0, `004 CA-27 · a 1280 × 800, la cabecera cabe en una línea en las ${OTROS_ACTIVOS.length * CON_JS.length} páginas: los hijos visibles de .cab__in en la misma fila, ningún texto partido y nada fuera de .cab__in`, cabecera);
  comprobar(Object.keys(etiquetas).length === 0, `004 CA-27 · en ${OTROS_ACTIVOS.map((i) => '/' + RT('/', i)).join(' y ')}, a los dos anchos, las etiquetas del plano de la finca no se pisan (cajas de getBBox, con su giro)`, etiquetas);
  comprobar(Object.keys(errores).length === 0, '004 CA-27 · sin errores', errores);
}
{
  /* CA-28: cero errores de consola al cargar cada página de en/ y fr/ a
     1280 × 800, con Mr Plan simulado (nueva(): la ruta de PD-8 de la 003,
     siempre puesta) y sin pintar el 3D (Three.js no se descarga). Al cargar:
     hasta el load y la red quieta; bajar hasta el pie ya lo hace la consola
     de las castellanas (sección 15) y CA-27 en las de JS propio. Y cada una
     da 200. */
  const OTRAS = PAGINAS.filter((f) => IDIOMA_DE(f) !== 'es');
  const { ctx, page } = await nueva({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 }, { script: sinCookies });
  const malas = {};
  for (const f of OTRAS) {
    page._errores.length = 0;
    const r = await page.goto(BASE + URL_DE(f));
    await page.waitForLoadState('load');
    await page.waitForLoadState('networkidle', { timeout: 4000 }).catch(() => {});
    if (r.status() !== 200 || page._errores.length) malas['/' + URL_DE(f)] = { estado: r.status(), errores: [...page._errores] };
  }
  comprobar(OTRAS.length === OTROS_ACTIVOS.length * CONSTRUIDAS.filter((e) => e.rutas).length && Object.keys(malas).length === 0,
    `004 CA-28 · las ${OTRAS.length} páginas de ${OTROS_ACTIVOS.map((i) => i + '/').join(' y ')} a 1280 × 800, con Mr Plan simulado y sin el 3D: dan 200 y cero errores de consola al cargarlas`, malas);
  await ctx.close();
}

}

/* ================= 23. librerías y letras desde la propia web (005) ================= */
/* Spec 005 §3.4, CA-10, CA-11 y CA-12 (navegador). La portada, una interior y
   /reserva-aqui/, cada una en un contexto limpio (sin la marca de cookies: sin
   pulsar nada): ninguna petición a los cuatro hosts de CA-10; GSAP,
   ScrollTrigger y Lenis llegan de vendor/ de esta web con 200; en la portada,
   tras document.fonts.ready, las tres document.fonts.check de CA-12 y el
   contenedor del Pico. Que ninguna petición a /vendor/three-0.160.0/ llegue
   al servidor se mira al final de la pasada (THREE_SERVIDAS). */
if (toca(23)) {
console.log('\n23. Librerías y letras desde la propia web (005)');
const HOSTS_CA10 = /^(fonts\.googleapis\.com|fonts\.gstatic\.com|cdnjs\.cloudflare\.com|cdn\.jsdelivr\.net)$/;
const INTERIOR = 'casa-pequena-do-casal/';
const QUE_PIDE = { '': ['gsap', 'ScrollTrigger', 'lenis'], [INTERIOR]: ['lenis'], 'reserva-aqui/': [] };
const aHosts = {}, libreriasMal = {};
let portada = null;
for (const [ruta, librerias] of Object.entries(QUE_PIDE)) {
  const { ctx, page } = await nueva({ viewport: { width: 1280, height: 800 } });
  const hosts = [], servidas = {};
  ctx.on('request', (q) => { try { if (HOSTS_CA10.test(new URL(q.url()).hostname)) hosts.push(q.url()); } catch (e) {} });
  page.on('response', (r) => { const u = new URL(r.url()); const m = /\/vendor\/(?:gsap|lenis)-[^/]+\/([A-Za-z]+)\.min\.js$/.exec(u.pathname); if (m && u.origin === ORIGEN) servidas[m[1]] = r.status(); });
  await page.goto(BASE + ruta);
  await page.waitForLoadState('load');
  await page.waitForLoadState('networkidle', { timeout: 4000 }).catch(() => {});
  if (ruta === '') {
    await esperarCortina(page, 200);
    portada = await page.evaluate(async () => {
      await document.fonts.ready;
      return {
        letras: ['400 1em "Instrument Serif"', 'italic 400 1em "Instrument Serif"', '500 1em "Hanken Grotesk"'].map((f) => [f, document.fonts.check(f)]),
        globales: { gsap: typeof gsap, ScrollTrigger: typeof ScrollTrigger, Lenis: typeof Lenis },
        pico: !!document.getElementById('pico-vista'),
      };
    });
  }
  if (hosts.length) aHosts['/' + ruta] = hosts;
  const otras = Object.keys(servidas).filter((n) => !librerias.includes(n));
  if (librerias.some((n) => servidas[n] !== 200) || otras.length) libreriasMal['/' + ruta] = { esperadas: librerias, servidas };
  await ctx.close();
}
comprobar(Object.keys(aHosts).length === 0, `005 CA-10 · la portada, /${INTERIOR} y /reserva-aqui/ sin pulsar nada: ninguna petición a fonts.googleapis.com, fonts.gstatic.com, cdnjs.cloudflare.com ni cdn.jsdelivr.net`, aHosts);
comprobar(Object.keys(libreriasMal).length === 0 && portada && portada.globales.gsap === 'object' && portada.globales.ScrollTrigger === 'function' && portada.globales.Lenis === 'function',
  `005 CA-11 · GSAP y ScrollTrigger (portada) y Lenis (portada y /${INTERIOR}) llegan de vendor/ de esta web con 200, y /reserva-aqui/ no pide ninguno`, { libreriasMal, globales: portada && portada.globales });
comprobar(portada && portada.pico, '005 CA-11 · el contenedor del Pico (#pico-vista) existe en la portada');
comprobar(portada && portada.letras.every(([, si]) => si), `005 CA-12 · en la portada, tras document.fonts.ready, document.fonts.check da true con ${portada ? portada.letras.map(([f]) => f).join(', ') : 'las tres de §10'}`, portada && portada.letras);
}

/* ================= Mr Plan simulado en toda la pasada (spec 003 PD-8, CA-28) ================= */
console.log('\nMr Plan simulado');
/* Ninguna petición a Mr Plan, RuralGest o YouTube ha tenido una respuesta que
   no saliera de la ruta (que solo corta o responde con el script falso):
   ninguna ha salido a la red. En la pasada entera tiene que haber alguna (el
   botón del calendario lleva a /reserva-aqui/ con la marca, sección 5): si
   no, la cuenta no estaría mirando nada. */
comprobar(MRPLAN_RED.aLaRed.length === 0 && MRPLAN_RED.enRuta <= MRPLAN_RED.vistas && (SOLO || MRPLAN_RED.enRuta > 0),
  `003 CA-28 · las ${MRPLAN_RED.vistas} peticiones de la pasada a Mr Plan, RuralGest o YouTube (${MRPLAN_RED.enRuta} atendidas por la ruta simulada): ninguna salió a la red`, MRPLAN_RED);

} finally {
  await browser.close();
  servidor.close();
}

/* Criterios de navegador de una spec (§10) que todavía no se comprueban: van
   aquí con pendiente('CA-x', '…') y la tarea que los convierte en
   comprobación de verdad quita su línea. De la spec 001 no queda ninguno
   (T19 de la 001) y de la 002 tampoco (T19 de la 002: CA-14 y CA-15 en la
   sección 16, CA-21 en la 15, CA-22 en la 14, CA-24 en la 18, CA-25 en la 17
   y CA-27 en la 12). */

/* spec 003 (Reservas con Mr Plan): tampoco queda ninguno. Los de T11 (Mr Plan
   simulado y el calendario de la portada) están en la sección 5, la 11 (CA-36,
   el panel del dibujo) y CA-28 al final de la pasada; los de T12
   (/reserva-aqui/ y confirmacion.html) en la 20, y CA-9 y CA-20 de todas las
   páginas en la 15. CA-25 lo mide scripts/rendimiento.mjs (T13) y CA-26 es a
   mano (P-32). */

/* spec 004 (Inglés y francés): los criterios «navegador» de la tabla de
   specs/004-idiomas/tasks.md. T16 y T17 los convierten en comprobaciones y
   quitan su línea. Lo de construcción va en scripts/pruebas-idiomas.mjs;
   CA-29 lo mide scripts/rendimiento.mjs (T18). Los de T16 (CA-14, CA-18,
   CA-19, CA-22 a CA-25 y CA-36 a CA-38) están en la sección 21, y el delta a
   la 002 CA-20 (PAGINAS con las rutas de los idiomas activos) en la 0. Los
   de T17: CA-27 y CA-28 en la 22, y CA-35 aquí abajo. Ya no queda ninguno. */

/* 004 CA-35 (navegador): el castellano no cambia fuera de lo que trae la 004:
   las comprobaciones de la 001, la 002 y la 003 de esta pasada (todas las que
   no empiezan por «004», con los deltas de su §11 ya aplicados en ellas)
   siguen en verde. Solo en la pasada entera: con --solo faltarían. */
if (!SOLO) {
  // con la 005: sus comprobaciones (sección 23) tampoco son de la 001-003
  const ajenos = fallos.filter((f) => !/^00[45] /.test(f));
  comprobar(ajenos.length === 0, `004 CA-35 · las ${nOk - nOk004} comprobaciones de la 001, la 002 y la 003 de la pasada entera siguen en verde con la 004 (sin contar las de la 005, con la 005)`, ajenos.length);
}

/* spec 005 (Publicación en casadecasal.com): las partes «navegador» de
   CA-10, CA-11 y CA-12 de la tabla de specs/005-publicacion/tasks.md. T03 las
   ha convertido en comprobaciones (sección 23 y aquí abajo); lo de
   construcción va en scripts/pruebas-dominio.mjs y CA-16 lo mide
   scripts/rendimiento.mjs. Ya no queda ningún pendiente de la 005. */
/* T02: las letras son de fuentes/ y nueva() corta Google Fonts; una sola
   petición en toda la pasada es un fallo (§3.4). */
console.log('\nLetras y librerías propias (005)');
comprobar(LETRAS_GOOGLE.length === 0, `005 §3.4 · ninguna petición de la pasada a fonts.googleapis.com ni fonts.gstatic.com: las letras se sirven de fuentes/`, LETRAS_GOOGLE.slice(0, 10));
/* T03: el 3D del Pico no se pinta en la pasada (../CLAUDE.md): nueva() corta
   cada petición a /vendor/three-0.160.0/ y el servidor no tiene que ver
   ninguna (CA-11). Las pruebas de movimiento y de Lenis de la pasada (las
   secciones 1, 6, 7 y 19) ya llevan GSAP y Lenis de vendor/. */
comprobar(THREE_SERVIDAS.length === 0, `005 CA-11 · ninguna petición a /vendor/three-0.160.0/ llega a servirse (${THREE_CORTADAS.length} cortadas en la pasada): el 3D no se pinta`, THREE_SERVIDAS.slice(0, 10));

console.log(`\n${nOk} bien, ${fallos.length} mal, ${pendientes.length} pendientes${FINAL ? ' (con --final cuentan como fallo)' : ''}${SOLO ? ` · solo las secciones ${[...SOLO].join(', ')}: la pasada buena es la entera` : ''}`);
if (fallos.length) { console.log(fallos.map((f) => ' - ' + f).join('\n')); process.exit(1); }
