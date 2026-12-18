/* Unidades de traducción (spec 004 §3.3, puntos 3 a 9; §8; plan PD-3, PD-6 y PD-7).
   Sin dependencias: un lector pequeño del HTML que sale de NUESTRA construcción,
   no de cualquier HTML. Entiende etiquetas, atributos entre comillas,
   comentarios, <!DOCTYPE html>, script y style (texto crudo), <noscript> (se lee
   como HTML), entidades y elementos vacíos. Ante lo que no entiende (una
   etiqueta sin cerrar o mal cerrada, un «<» suelto, una comilla sin pareja, un
   valor sin comillas, una entidad desconocida) lanza un ErrorHtml con la línea,
   en vez de adivinar.

   Exporta:
     leer(html)            → árbol { tipo: 'documento', hijos } (lanza ErrorHtml)
     unidades(html, nombre) → [{ tipo, clave, ini, fin, linea, … }] en orden del documento
     clave(fragmento)      → la clave de un trozo de bloque («Más en <a1>Privacidad</a1>.»)
     normalizar(texto)     → espacios normalizados y {{v:7}} → {{v}}
     traducir(html, diccionario, iguales, idioma, nombre?, { rellenar, lista }?) → { html, faltan, errores }
                           (T03, §3.3.8; rellenar, T06; JSON-LD, JSON incrustado y wa.me, T07)
     traducirT(claves, diccionario, iguales, idioma, { rellenar }?) → { valores, faltan, errores }, las claves de t() (T07)
     comprobar(clave, traduccion, idioma, { iguales, t }?) → lista de lo que está mal (T03, §3.3.9 y §8)
     pseudo(clave, idioma) → «[en] clave», con las mismas marcas y huecos (T03, PD-6)
     soloTraducida(html, idioma, nombre?) → quita data-solo-traducida (T03, PD-7)
     conPrefijo(texto) y telefonoInternacional(html, nombre?) → «+34 » delante del teléfono (T07, §3.4)
   Tipos de unidad: 'bloque', 'atributo', 'jsonld', 'json', 'whatsapp'.
   ini/fin son posiciones en `html`: en un bloque, del primer al último carácter
   que no es espacio de su tramo; en un atributo, el valor crudo entre comillas;
   en el JSON, el contenido del <script>.
   Las marcas se numeran por orden de apertura y por nombre: <a1>…</a1>, <a2/>,
   <em1>uno <em2>dos</em2></em1>, <img1/>. */

/* ---------- el lector (PD-3) ---------- */

export class ErrorHtml extends Error {
  constructor(linea, mensaje) {
    super(`l. ${linea}: ${mensaje}`);
    this.name = 'ErrorHtml';
    this.linea = linea;
  }
}

const VACIOS = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);
const CRUDOS = new Set(['script', 'style']);
const EXTRANJEROS = new Set(['svg', 'math']);   // dentro de ellos, <x/> se cierra solo

const ENTIDADES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', shy: '\u00ad',
  thinsp: '\u2009', ensp: '\u2002', emsp: '\u2003', zwj: '\u200d', zwnj: '\u200c',
  copy: '©', reg: '®', trade: '™', hellip: '…', mdash: '—', ndash: '–', minus: '−',
  laquo: '«', raquo: '»', lsquo: '‘', rsquo: '’', sbquo: '‚', ldquo: '“', rdquo: '”', bdquo: '„',
  middot: '·', bull: '•', euro: '€', deg: '°', times: '×', divide: '÷', plusmn: '±',
  rarr: '→', larr: '←', harr: '↔', uarr: '↑', darr: '↓', iexcl: '¡', iquest: '¿',
  ordf: 'ª', ordm: 'º', sect: '§', para: '¶', frac12: '½', frac14: '¼', frac34: '¾',
};
// y las letras del castellano y del francés: &aacute; → á, &Ccedil; → Ç…
for (const [base, marcas] of Object.entries({ a: 'acute grave circ uml', e: 'acute grave circ uml', i: 'acute grave circ uml',
  o: 'acute grave circ uml', u: 'acute grave circ uml', n: 'tilde', c: 'cedil', y: 'acute uml' })) {
  const signo = { acute: 0x301, grave: 0x300, circ: 0x302, uml: 0x308, tilde: 0x303, cedil: 0x327 };   // los signos que se combinan
  for (const m of marcas.split(' ')) for (const l of [base, base.toUpperCase()]) ENTIDADES[l + m] = (l + String.fromCharCode(signo[m])).normalize('NFC');
}
Object.assign(ENTIDADES, { oelig: 'œ', OElig: 'Œ', aelig: 'æ', AElig: 'Æ', szlig: 'ß' });

function lineas(html) {
  const inicios = [0];
  for (let i = 0; i < html.length; i++) if (html.charCodeAt(i) === 10) inicios.push(i + 1);
  return (pos) => {
    let a = 0, b = inicios.length - 1;
    while (a < b) { const m = (a + b + 1) >> 1; if (inicios[m] <= pos) a = m; else b = m - 1; }
    return a + 1;
  };
}

/* Descodifica las entidades. En el texto, un «&» seguido de letra, cifra o «#»
   tiene que ser una referencia completa (con «;»); en un atributo, «&x» sin «;»
   se deja tal cual (las URL llevan «&family=…»). */
function descodificar(s, base, linea, enAtributo) {
  if (!s.includes('&')) return s;
  return s.replace(/&(#[0-9]+;|#[xX][0-9a-fA-F]+;|[A-Za-z][A-Za-z0-9]*;|[#A-Za-z0-9]?)/g, (m, r, i) => {
    if (r.endsWith(';')) {
      if (r[0] === '#') {
        const n = r[1] === 'x' || r[1] === 'X' ? parseInt(r.slice(2, -1), 16) : parseInt(r.slice(1, -1), 10);
        if (!(n > 0 && n <= 0x10ffff) || (n >= 0xd800 && n <= 0xdfff)) throw new ErrorHtml(linea(base + i), `entidad numérica no válida: ${m}`);
        return String.fromCodePoint(n);
      }
      const v = Object.hasOwn(ENTIDADES, r.slice(0, -1)) ? ENTIDADES[r.slice(0, -1)] : undefined;   // hasOwn: «&constructor;» no es la función de Object
      if (v === undefined) throw new ErrorHtml(linea(base + i), `entidad desconocida: ${m} (si es buena, añádela a ENTIDADES de scripts/lib/unidades.mjs)`);
      return v;
    }
    if (r && !enAtributo) throw new ErrorHtml(linea(base + i), `«&» sin entidad completa en el texto: «${s.slice(i, i + 12)}…» (escribe &amp; o la entidad con «;»)`);
    // en un atributo, «&amp» sin «;» y sin «=» detrás el navegador sí lo lee como «&»: no adivinar
    const nombre = /^[A-Za-z][A-Za-z0-9]*/.exec(s.slice(i + 1));
    if (nombre && Object.hasOwn(ENTIDADES, nombre[0]) && s[i + 1 + nombre[0].length] !== '=') {
      throw new ErrorHtml(linea(base + i), `«&${nombre[0]}» sin «;» en un atributo: escribe &${nombre[0]};`);
    }
    return m;
  });
}

/* Lee el HTML entero y devuelve el árbol. Cada nodo:
   - elemento: { tipo: 'elemento', nombre (en minúsculas), atrs: [{ nombre, valor, ini, fin, desde, hasta }],
     hijos, padre, ini, finApertura, iniCierre, fin, linea, crudo? (script y style) };
   - texto: { tipo: 'texto', texto (descodificado), ini, fin, padre };
   - comentario y doctype: { tipo, ini, fin, padre }. */
export function leer(html) {
  try {
    return leerSinContexto(html);
  } catch (e) {
    throw conTrozo(e, html);
  }
}

// el mensaje lleva también el trozo de esa línea: en el HTML montado, la línea
// no es la de la fuente (los parciales van dentro)
function conTrozo(e, html) {
  if (e instanceof ErrorHtml && !e.conTrozo) {
    const l = (html.split('\n')[e.linea - 1] || '').trim();
    e.message += `\n    «${l.slice(0, 100)}${l.length > 100 ? '…' : ''}»`;
    e.conTrozo = true;
  }
  return e;
}

// lo que el navegador no lee como está escrito: falla en vez de adivinar
const CIERRAN_P = new Set(['address', 'article', 'aside', 'blockquote', 'details', 'div', 'dl', 'fieldset', 'figcaption', 'figure', 'footer', 'form',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'hr', 'main', 'menu', 'nav', 'ol', 'p', 'pre', 'section', 'table', 'ul']);
const SIN_TEXTO_SUELTO = new Set(['ul', 'ol', 'dl', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'select', 'colgroup']);
const SOLO_TEXTO = new Set(['title', 'textarea']);

function leerSinContexto(html) {
  const linea = lineas(html);
  const doc = { tipo: 'documento', hijos: [], ini: 0, fin: html.length };
  const pila = [doc];
  const actual = () => pila[pila.length - 1];
  const enExtranjero = () => pila.some((n) => n.tipo === 'elemento' && EXTRANJEROS.has(n.nombre));
  let i = 0;
  while (i < html.length) {
    const lt = html.indexOf('<', i);
    if (lt !== i) {                                                          // texto
      const fin = lt === -1 ? html.length : lt;
      const crudo = html.slice(i, fin);
      if (actual().tipo === 'elemento' && SIN_TEXTO_SUELTO.has(actual().nombre) && /[^ \t\n\r\f]/.test(crudo)) {
        throw new ErrorHtml(linea(i + crudo.search(/[^ \t\n\r\f]/)), `texto suelto dentro de <${actual().nombre}>: el navegador lo saca de su sitio`);
      }
      actual().hijos.push({ tipo: 'texto', texto: descodificar(crudo, i, linea, false), ini: i, fin, padre: actual() });
      i = fin;
      continue;
    }
    if (html.startsWith('<!--', i)) {                                        // comentario
      if (html.startsWith('<!-->', i) || html.startsWith('<!--->', i)) throw new ErrorHtml(linea(i), '«<!-->» cierra el comentario en el navegador: escribe <!-- … -->');
      const fin = html.indexOf('-->', i + 4);
      if (fin === -1) throw new ErrorHtml(linea(i), 'comentario sin cerrar (falta «-->»)');
      actual().hijos.push({ tipo: 'comentario', ini: i, fin: fin + 3, padre: actual() });
      i = fin + 3;
      continue;
    }
    if (html[i + 1] === '!') {                                               // solo <!DOCTYPE html>
      const m = /^<!doctype\s+html\s*>/i.exec(html.slice(i, i + 40));
      if (!m) throw new ErrorHtml(linea(i), `no entiendo «${html.slice(i, i + 20)}…» (solo <!DOCTYPE html> y comentarios)`);
      actual().hijos.push({ tipo: 'doctype', ini: i, fin: i + m[0].length, padre: actual() });
      i += m[0].length;
      continue;
    }
    if (html[i + 1] === '/') {                                               // cierre
      const m = /^<\/([A-Za-z][A-Za-z0-9-]*)\s*>/.exec(html.slice(i, i + 80));
      if (!m) throw new ErrorHtml(linea(i), `cierre mal escrito: «${html.slice(i, i + 20)}…»`);
      const nombre = m[1].toLowerCase();
      const abierto = actual();
      if (abierto === doc) throw new ErrorHtml(linea(i), `</${nombre}> sobra: no hay nada abierto`);
      if (abierto.nombre !== nombre) throw new ErrorHtml(linea(i), `</${nombre}> no cierra <${abierto.nombre}> (abierta en l. ${abierto.linea}, sin cerrar)`);
      abierto.iniCierre = i;
      abierto.fin = i + m[0].length;
      pila.pop();
      i = abierto.fin;
      continue;
    }
    if (!/[A-Za-z]/.test(html[i + 1] || '')) throw new ErrorHtml(linea(i), `«<» suelto en el texto: «${html.slice(i, i + 12)}…» (escribe &lt;)`);
    // apertura: <nombre atr="valor" atr='valor' atr …> o …/>
    const nombreM = /^<([A-Za-z][A-Za-z0-9-]*)/.exec(html.slice(i, i + 80));
    const nombre = nombreM[1].toLowerCase();
    const el = { tipo: 'elemento', nombre, atrs: [], hijos: [], padre: actual(), ini: i, linea: linea(i) };
    let j = i + nombreM[0].length;
    let solo = false;
    for (;;) {
      const antes = j;
      while (/[ \t\n\r\f]/.test(html[j] || '')) j++;
      const c = html[j];
      if (c === undefined) throw new ErrorHtml(el.linea, `<${nombre}> sin «>»`);
      if (c === '>') { j++; break; }
      if (c === '/' && html[j + 1] === '>') { solo = true; j += 2; break; }
      if (j === antes) throw new ErrorHtml(linea(j), `<${nombre}>: falta un espacio antes de «${html.slice(j, j + 12)}…»${c === '"' || c === "'" ? ' (¿una comilla sin pareja?)' : ''}`);
      if (c === '"' || c === "'") throw new ErrorHtml(linea(j), `<${nombre}>: comilla sin pareja`);
      const an = /^[^\s"'<>/=]+/.exec(html.slice(j, j + 200));
      if (!an) throw new ErrorHtml(linea(j), `<${nombre}>: no entiendo «${html.slice(j, j + 12)}…»`);
      // desde/hasta: el atributo entero (nombre, «=» y comillas); ini/fin: su valor crudo
      const atr = { nombre: an[0].toLowerCase(), valor: '', ini: j + an[0].length, fin: j + an[0].length, desde: j, hasta: j + an[0].length };
      j += an[0].length;
      let k = j;
      while (/[ \t\n\r\f]/.test(html[k] || '')) k++;
      if (html[k] === '=') {
        k++;
        while (/[ \t\n\r\f]/.test(html[k] || '')) k++;
        const q = html[k];
        if (q !== '"' && q !== "'") throw new ErrorHtml(linea(k), `<${nombre}>: el valor de ${atr.nombre} va sin comillas`);
        const cierre = html.indexOf(q, k + 1);
        if (cierre === -1) throw new ErrorHtml(linea(k), `<${nombre}>: comilla sin pareja en ${atr.nombre}`);
        const crudo = html.slice(k + 1, cierre);
        if (crudo.includes('<')) throw new ErrorHtml(linea(k), `<${nombre}>: comilla sin pareja en ${atr.nombre} (o un «<» dentro del valor)`);
        atr.ini = k + 1;
        atr.fin = cierre;
        atr.valor = descodificar(crudo, k + 1, linea, true);
        j = atr.hasta = cierre + 1;
        if (html[j] !== undefined && !/[ \t\n\r\f>/]/.test(html[j])) throw new ErrorHtml(linea(j), `<${nombre}>: detrás de ${atr.nombre}="…" va «${html[j]}»${html[j] === '"' || html[j] === "'" ? ' (comilla sin pareja)' : ''}`);
      }
      if (atr.nombre === 'lang' && !atr.valor.trim()) throw new ErrorHtml(linea(antes), `<${nombre}>: lang vacío (el navegador lo toma por un idioma desconocido)`);
      if (el.atrs.some((a) => a.nombre === atr.nombre)) throw new ErrorHtml(linea(antes), `<${nombre}>: ${atr.nombre} va dos veces`);
      el.atrs.push(atr);
    }
    el.finApertura = j;
    if (!enExtranjero()) {
      const padre = actual();
      const abiertos = pila.slice(1).map((n) => n.nombre);
      if (padre.tipo === 'elemento' && SOLO_TEXTO.has(padre.nombre)) throw new ErrorHtml(el.linea, `<${padre.nombre}> solo lleva texto: <${nombre}> dentro se ve tal cual`);
      if (CIERRAN_P.has(nombre) && abiertos.includes('p')) throw new ErrorHtml(el.linea, `<${nombre}> dentro de <p>: el navegador cierra el <p> antes`);
      if ((nombre === 'a' || nombre === 'button') && abiertos.includes(nombre)) throw new ErrorHtml(el.linea, `<${nombre}> dentro de otro <${nombre}>: el navegador lo cierra antes`);
    }
    actual().hijos.push(el);
    if (solo && !VACIOS.has(nombre) && !EXTRANJEROS.has(nombre) && !enExtranjero()) throw new ErrorHtml(el.linea, `<${nombre}/> no se cierra así en HTML (escribe <${nombre}></${nombre}>)`);
    if (solo || VACIOS.has(nombre)) {
      el.iniCierre = el.fin = j;
      i = j;
      continue;
    }
    if (CRUDOS.has(nombre)) {
      const re = new RegExp(`</${nombre}\\s*>`, 'ig');
      re.lastIndex = j;
      const m = re.exec(html);
      if (!m) throw new ErrorHtml(el.linea, `<${nombre}> sin cerrar`);
      el.crudo = html.slice(j, m.index);
      el.iniCierre = m.index;
      el.fin = m.index + m[0].length;
      i = el.fin;
      continue;
    }
    pila.push(el);
    i = j;
  }
  if (pila.length > 1) {
    const abierto = actual();
    throw new ErrorHtml(abierto.linea, `<${abierto.nombre}> sin cerrar`);
  }
  return doc;
}

/* ---------- qué se traduce (§3.3, punto 4) ---------- */

export const EN_LINEA = new Set(['a', 'em', 'strong', 'b', 'i', 'span', 'small', 'abbr', 'time', 'q', 'sup', 'sub', 'code', 'tspan']);
const SIN_TEXTO = new Set(['br', 'wbr', 'img', 'picture', 'svg']);
const ATRIBUTOS = ['alt', 'aria-label', 'aria-roledescription', 'title', 'placeholder', 'data-label'];   // data-label: la etiqueta de cada celda de la tabla apilada de /tu-habitacion/ en el móvil
const METAS = new Set(['description', 'og:title', 'og:description']);

const RE_HUECO = /\{\{[^{}]*\}\}/g;
// dos letras seguidas, sin contar los huecos ({{casa.…}} no es texto)
const conLetras = (s) => /\p{L}\p{L}/u.test(s.replace(RE_HUECO, ' '));

/* La clave de un texto suelto (atributo, JSON, wa.me): espacios normalizados
   (el no separable se conserva y no cuenta como espacio) y {{v:7}} → {{v}}. */
const RE_VALOR = /\{\{v:[^{}]*\}\}/g;
export function normalizar(s) {
  return s.replace(RE_VALOR, '{{v}}').replace(/[ \t\n\r\f]+/g, ' ').replace(/^ | $/g, '');   // trim() quitaría también el no separable
}

const atributo = (el, n) => { const a = el.atrs && el.atrs.find((x) => x.nombre === n); return a ? a.valor : null; };
// fuera de las unidades: translate="no" y un lang que no es castellano
// (el lang de <html> no cuenta: lo pone la construcción en cada idioma, §3.4, y lo
// que se le pasa a unidades() es siempre la página entera en castellano)
const excluido = (el) => (atributo(el, 'translate') || '').trim().toLowerCase() === 'no'
  || (el.nombre !== 'html' && atributo(el, 'lang') !== null && !/^es(-|$)/i.test(atributo(el, 'lang').trim()));

function tieneLetras(nodo) {
  if (nodo.tipo === 'texto') return conLetras(nodo.texto);
  if (nodo.tipo !== 'elemento' || CRUDOS.has(nodo.nombre) || excluido(nodo)) return false;
  return nodo.hijos.some(tieneLetras);
}

/* Un elemento es «en línea» si está en la lista y lo que lleva dentro también
   lo es. picture, br, wbr, img y un svg sin texto son marcas vacías; un svg con
   texto (los mapas) es un contenedor, y su <text> es un bloque. Un elemento en
   línea con translate="no" o en otro idioma va entero como marca vacía (PD-7). */
function enLinea(n) {
  if (n.tipo === 'texto' || n.tipo === 'comentario') return true;
  if (n.tipo !== 'elemento') return false;
  if (n.nombre === 'svg') return !tieneLetras(n);
  if (SIN_TEXTO.has(n.nombre)) return true;
  if (!EN_LINEA.has(n.nombre)) return false;
  return excluido(n) || n.hijos.every(enLinea);
}
const vacio = (n) => SIN_TEXTO.has(n.nombre) || excluido(n)
  || n.hijos.every((h) => h.tipo === 'comentario' || (h.tipo === 'texto' && !/[^ \t\n\r\f]/.test(h.texto)));

/* La clave de un tramo de nodos en línea. Devuelve { clave, marcas, valores }:
   cada marca, con su nombre numerado, su etiqueta de apertura cruda, sus
   posiciones en `html` y, si es vacía, el elemento entero crudo (lo que vuelve
   tal cual al traducir); `valores`, los {{v:…}} del texto en orden (T03 los
   devuelve a los {{v}} de la traducción). */
function claveDeTramo(nodos, html, linea) {
  const cuenta = {};
  const marcas = [];
  const valores = [];
  let s = '';
  const ir = (n) => {
    if (n.tipo === 'comentario') return;
    if (n.tipo === 'texto') {
      if (n.texto.includes('<')) throw new ErrorHtml(linea(n.ini + Math.max(0, html.slice(n.ini, n.fin).search(/&(lt|#0*60|#x0*3c);/i))),'un «&lt;» dentro de un bloque no se distingue de una marca: escríbelo de otra forma');
      s += n.texto;
      valores.push(...(n.texto.match(RE_VALOR) || []));
      return;
    }
    cuenta[n.nombre] = (cuenta[n.nombre] || 0) + 1;
    const marca = n.nombre + cuenta[n.nombre];
    const m = { marca, nombre: n.nombre, apertura: html.slice(n.ini, n.finApertura), vacia: vacio(n),
      ini: n.ini, finApertura: n.finApertura, iniCierre: n.iniCierre, fin: n.fin };
    marcas.push(m);
    if (m.vacia) { m.crudo = html.slice(n.ini, n.fin); s += `<${marca}/>`; return; }
    s += `<${marca}>`;
    n.hijos.forEach(ir);
    s += `</${marca}>`;
  };
  nodos.forEach(ir);
  return { clave: normalizar(s), marcas, valores };
}

/* ---------- JSON incrustado (§3.3, punto 4) ---------- */

/* Por id: los campos que son texto (unidades) y los técnicos (no se traducen).
   Cualquier otra cadena con dos letras seguidas hace fallar: así un campo de
   texto nuevo no se queda en castellano sin que se vea. «*» es cualquier clave,
   «[]» cualquier posición de una lista. Los `nombre` de habitación, de leyenda
   y de sitio son unidades que van en `iguales` (nombres propios). */
const CAMPOS_JSON = {
  'datos-tipos': { texto: ['*.nombre', '*.singular'], tecnicos: [] },
  'datos-habitaciones': {
    texto: ['zonas.*.titulo', 'zonas.*.planta', 'zonas.*.frase', 'zonas.*.boton.texto',
      'zonas.*.habitaciones[].cama', 'zonas.*.habitaciones[].frase', 'zonas.*.habitaciones[].nombre',
      'tipos.*.nombre', 'tipos.*.singular', 'leyendas[].de', 'leyendas[].nombre'],
    tecnicos: ['zonas.*.foto', 'zonas.*.boton.ir', 'zonas.*.habitaciones[].tipo', 'zonas.*.habitaciones[].foto'],
  },
  'datos-alrededores': { texto: ['sitios[].nombre'], tecnicos: [] },
  'datos-casa': { texto: [], tecnicos: ['temporadas.*.nota'] },   // las nota no se pintan
  'datos-mrplan': { texto: [], tecnicos: ['buscador.script', 'buscador.id', 'buscador.resultados', 'buscador.atributos.*', 'confirmacion.script'] },
};
// técnicos por su valor: URL y anclas (MM-DD no lleva letras)
const RE_TECNICO = /^(?:https?:\/\/|#[\w-]*$|mailto:|tel:)/;

const trozos = (patron) => patron.split('.').flatMap((p) => (p.endsWith('[]') ? [p.slice(0, -2), '[]'] : [p]));
function encaja(patron, ruta) {
  const p = trozos(patron);
  if (p.length !== ruta.length) return false;
  return p.every((x, i) => (x === '[]' ? typeof ruta[i] === 'number' : typeof ruta[i] === 'string' && (x === '*' || x === ruta[i])));
}
const textoRuta = (ruta) => ruta.map((x, i) => (typeof x === 'number' ? `[${x}]` : (i ? '.' : '') + x)).join('');

function cadenas(v, ruta, fn) {
  if (typeof v === 'string') fn(v, ruta);
  else if (Array.isArray(v)) v.forEach((x, i) => cadenas(x, [...ruta, i], fn));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) cadenas(x, [...ruta, k], fn);
}

function leerJson(el) {
  try { return JSON.parse(el.crudo); } catch (e) { throw new ErrorHtml(el.linea, `el JSON de <script type="${atributo(el, 'type')}"> no se lee (${e.message})`); }
}

/* ---------- unidades(html) ---------- */

export function unidades(html, nombre) {
  try {
    return sacar(html);
  } catch (e) {
    conTrozo(e, html);
    if (nombre && e instanceof ErrorHtml) e.message = `${nombre}: ${e.message}`;
    throw e;
  }
}

function sacar(html) {
  const linea = lineas(html);
  const doc = leer(html);
  const lista = [];
  const erroresJson = [];

  function atributos(el) {
    for (const n of ATRIBUTOS) {
      const a = el.atrs.find((x) => x.nombre === n);
      if (a && conLetras(a.valor)) lista.push({ tipo: 'atributo', atributo: n, elemento: el.nombre, clave: normalizar(a.valor), valores: a.valor.match(RE_VALOR) || [], ini: a.ini, fin: a.fin, linea: linea(a.ini) });
    }
    const meta = el.nombre === 'meta' ? (atributo(el, 'name') || atributo(el, 'property') || '').toLowerCase() : '';
    if (METAS.has(meta)) {
      const a = el.atrs.find((x) => x.nombre === 'content');
      if (a && conLetras(a.valor)) lista.push({ tipo: 'atributo', atributo: 'content', elemento: 'meta', meta, clave: normalizar(a.valor), valores: a.valor.match(RE_VALOR) || [], ini: a.ini, fin: a.fin, linea: linea(a.ini) });
    }
    const href = el.atrs.find((x) => x.nombre === 'href');
    if (href && /^https?:\/\/wa\.me\//i.test(href.valor)) {
      let texto = null;
      try { texto = new URL(href.valor).searchParams.get('text'); } catch { throw new ErrorHtml(linea(href.ini), `enlace a wa.me que no se lee: ${href.valor}`); }
      if (texto && conLetras(texto)) lista.push({ tipo: 'whatsapp', atributo: 'href', elemento: el.nombre, clave: normalizar(texto), href: href.valor, ini: href.ini, fin: href.fin, linea: linea(href.ini) });
    }
  }

  function script(el) {
    const tipo = (atributo(el, 'type') || '').trim().toLowerCase();
    const base = { ini: el.finApertura, fin: el.iniCierre, linea: el.linea };
    if (tipo === 'application/ld+json') {
      cadenas(leerJson(el), [], (v, ruta) => {
        const ultimo = ruta[ruta.length - 1];
        const es = ultimo === 'description' || (ultimo === 'name' && (ruta[ruta.length - 2] === 'amenityFeature'
          || (typeof ruta[ruta.length - 2] === 'number' && ruta[ruta.length - 3] === 'amenityFeature')));
        if (es && conLetras(v)) lista.push({ tipo: 'jsonld', ruta: textoRuta(ruta), camino: ruta, clave: normalizar(v), valores: v.match(RE_VALOR) || [], ...base });
      });
    } else if (tipo === 'application/json') {
      const id = atributo(el, 'id') || '';
      const campos = CAMPOS_JSON[id] || { texto: [], tecnicos: [] };
      cadenas(leerJson(el), [], (v, ruta) => {
        if (!conLetras(v)) return;
        if (campos.texto.some((p) => encaja(p, ruta))) lista.push({ tipo: 'json', id, ruta: textoRuta(ruta), camino: ruta, clave: normalizar(v), valores: v.match(RE_VALOR) || [], ...base });
        else if (!RE_TECNICO.test(v) && !campos.tecnicos.some((p) => encaja(p, ruta))) {
          erroresJson.push(new ErrorHtml(el.linea, `<script id="${id}">: «${textoRuta(ruta)}» = ${JSON.stringify(v.length > 40 ? v.slice(0, 40) + '…' : v)} es texto y no está en la lista de §3.3.4 ni en la de campos técnicos (scripts/lib/unidades.mjs, CAMPOS_JSON)${CAMPOS_JSON[id] ? '' : `; el id "${id}" no está en la lista`}`));
        }
      });
    }
  }

  // un bloque: sus hijos en tramos seguidos de texto y elementos en línea
  function bloque(el) {
    let tramo = [];
    const cerrar = () => {
      const t = tramo;
      tramo = [];
      if (!t.some(tieneLetras)) return;
      const llenos = t.filter((n) => n.tipo === 'elemento' || (n.tipo === 'texto' && /[^ \t\n\r\f]/.test(n.texto)));
      const primero = llenos[0], ultimo = llenos[llenos.length - 1];
      let ini = primero.ini, fin = ultimo.fin;
      if (primero.tipo === 'texto') ini += /^[ \t\n\r\f]*/.exec(html.slice(primero.ini, primero.fin))[0].length;
      if (ultimo.tipo === 'texto') fin -= /[ \t\n\r\f]*$/.exec(html.slice(ultimo.ini, ultimo.fin))[0].length;
      const { clave: k, marcas, valores } = claveDeTramo(t, html, linea);
      lista.push({ tipo: 'bloque', bloque: el.nombre || null, clave: k, marcas, valores, ini, fin, linea: linea(ini) });
    };
    for (const h of el.hijos) {
      if (enLinea(h)) { tramo.push(h); if (h.tipo === 'elemento') enMarca(h); continue; }
      cerrar();
      if (h.tipo === 'elemento') visitar(h);
    }
    cerrar();
  }

  // dentro de un tramo: los atributos de cada elemento en línea (salvo los excluidos)
  function enMarca(el) {
    if (excluido(el)) return;
    atributos(el);
    for (const h of el.hijos) if (h.tipo === 'elemento') enMarca(h);
  }

  function visitar(el) {
    if (excluido(el)) return;
    if (el.nombre === 'script') return script(el);
    if (el.nombre === 'style') return;
    atributos(el);
    bloque(el);
  }

  bloque(doc);
  if (erroresJson.length) {   // todas a la vez, no solo la primera
    const e = erroresJson[0];
    e.message = erroresJson.map((x) => x.message).join('\n  ');
    throw e;
  }
  return lista.sort((a, b) => a.ini - b.ini);
}

/* La clave de un trozo de bloque, para las pruebas y para quien compare una
   traducción: «Más en <a href="…">Privacidad</a>.» → «Más en <a1>Privacidad</a1>.».
   El trozo solo puede llevar texto y elementos en línea. */
export function clave(fragmento) {
  const linea = lineas(fragmento);
  const doc = leer(fragmento);
  const malo = doc.hijos.find((n) => !enLinea(n));
  if (malo) throw conTrozo(new ErrorHtml(linea(malo.ini), `${malo.nombre ? `<${malo.nombre}>` : `un nodo «${malo.tipo}»`} no es un elemento en línea: un bloque no lleva otros bloques`), fragmento);
  try {
    return claveDeTramo(doc.hijos, fragmento, linea).clave;
  } catch (e) {
    throw conTrozo(e, fragmento);
  }
}

/* ---------- comprobar(clave, traduccion, idioma) (§3.3, punto 9; §8) ---------- */

// todo lo que empieza por «<»: una marca, una etiqueta o un «<» suelto (hasta el final)
const RE_ETIQUETA = /<[^<>]*>?/g;
const RE_MARCA = /^<(\/?)([a-z]+[0-9]+)(\/?)>$/;
// huecos: {{casa.…}}, {{sitio.…}}, {{v}} (y {{v:…}}, que en una traducción no vale) y los {n} de t()
const RE_HUECOS = /\{\{[^{}]*\}\}|\{[A-Za-z_][\w.]*\}/g;
const RE_PELIGRO = /\bon[a-z]+\s*=|\b(?:href|style)\s*=/i;
const RE_ENTIDAD = /&(?:#[0-9]+|#x[0-9a-f]+|[a-z][a-z0-9]*);/i;
// un importe en euros: un número y «€» o la palabra EUR (o «euros»), en cualquier orden. «INTÉRIEUR» no:
// EUR va suelto, sin letras pegadas
const EUR = '(?:€|(?<!\\p{L})eur(?:os?)?(?!\\p{L}))';
const RE_EUROS = new RegExp(`\\d[\\s\\u00a0\\u202f]*${EUR}|${EUR}[\\s\\u00a0\\u202f]*\\d`, 'iu');
const RE_FRANCES = /[ \t\n\r\f](?=[:;?!»])|«[ \t\n\r\f]/;

const esFrances = (idioma) => /^fr(-|$)/i.test(idioma || '');
const textos = (s) => s.split(RE_ETIQUETA);        // el texto entre las etiquetas, en trozos
const etiquetas = (s) => s.match(RE_ETIQUETA) || [];
const cuenta = (lista) => lista.reduce((m, x) => m.set(x, (m.get(x) || 0) + 1), new Map());
function diferencia(clave, trad) {                 // lo que le falta a `trad` y lo que le sobra, con repeticiones
  const a = cuenta(clave), b = cuenta(trad);
  const falta = [], sobra = [];
  for (const [x, n] of a) for (let i = b.get(x) || 0; i < n; i++) falta.push(x);
  for (const [x, n] of b) for (let i = a.get(x) || 0; i < n; i++) sobra.push(x);
  return { falta, sobra };
}
const enumerar = (xs) => xs.map((x) => `«${x}»`).join(', ');

/* Los textos que se quedan igual (iguales.json, §3.3, punto 3): acepta el objeto
   { todos, en, fr } de iguales.json (toma `todos` y los de `idioma`), un Set o
   una lista. */
function conjuntoIguales(iguales, idioma) {
  if (!iguales) return new Set();
  if (iguales instanceof Set) return iguales;
  if (Array.isArray(iguales)) return new Set(iguales);
  return new Set([...(iguales.todos || []), ...(iguales[idioma] || [])]);
}

// las marcas de un bloque o un atributo: solo las de su clave, sin atributos, bien anidadas
function motivosMarcas(clave, trad) {
  const motivos = [];
  const todas = etiquetas(trad);
  const malas = todas.filter((x) => !RE_MARCA.test(x) || /^<\/.*\/>$/.test(x));
  if (malas.length) motivos.push(`lleva ${enumerar(malas)}: en una traducción solo valen las marcas de su clave, tal cual y sin atributos (§8)`);
  const buenas = todas.filter((x) => !malas.includes(x));
  const { falta, sobra } = diferencia(etiquetas(clave), buenas);
  if (falta.length) motivos.push(`le falta ${enumerar(falta)} de su clave`);
  if (sobra.length) motivos.push(`lleva ${enumerar(sobra)}, que su clave no tiene`);
  const pila = [];
  let anidada = null;   // un <a> dentro de otro <a> (o un button en un button): el navegador lo cierra antes y la página sale rota
  for (const x of buenas) {
    const [, cierre, marca, sola] = RE_MARCA.exec(x);
    if (!cierre && !anidada) {
      const nombre = marca.replace(/[0-9]+$/, '');
      if ((nombre === 'a' || nombre === 'button') && pila.some((p) => p.replace(/[0-9]+$/, '') === nombre)) anidada = nombre;
    }
    if (sola) continue;
    if (!cierre) pila.push(marca);
    else if (pila.pop() !== marca) { motivos.push('las marcas no se abren y se cierran en orden'); break; }
  }
  if (!motivos.length && pila.length) motivos.push('las marcas no se abren y se cierran en orden');
  if (anidada) motivos.push(`pone un <${anidada}> dentro de otro <${anidada}>: el navegador lo cierra antes y la página sale rota`);
  const entidad = RE_ENTIDAD.exec(textos(trad).join(''));
  if (entidad) motivos.push(`lleva la entidad «${entidad[0]}»: el diccionario es texto, escribe el carácter`);
  return motivos;
}

// en t() la clave es HTML: las mismas etiquetas, con los mismos atributos, ni una más (§3.3, punto 6)
function motivosEtiquetasT(clave, trad) {
  const { falta, sobra } = diferencia(etiquetas(clave), etiquetas(trad));
  const motivos = [];
  if (sobra.length) motivos.push(`lleva ${enumerar(sobra)}: en t() solo valen las etiquetas de su clave, con los mismos atributos (§8)`);
  if (falta.length) motivos.push(`le falta ${enumerar(falta)} de su clave`);
  return motivos;
}

/* Dentro de qué marca va cada {{v}}, en orden ('' fuera de todas). Los {{v}} de
   una traducción toman los valores de la página por orden dentro de su marca:
   así una traducción puede mover una marca entera con su número, pero no cambiar
   el orden de los {{v}} ni sacar uno de su marca. */
function contextosV(s) {
  const pila = [], contextos = [];
  s.split(/(<\/?[a-z]+[0-9]+\/?>)/).forEach((x, k) => {
    if (k % 2) {
      const [, cierre, marca, sola] = RE_MARCA.exec(x);
      if (sola) return;
      if (cierre) pila.pop(); else pila.push(marca);
      return;
    }
    for (let n = (x.match(/\{\{v(?::[^{}]*)?\}\}/g) || []).length; n > 0; n--) contextos.push(pila[pila.length - 1] || '');
  });
  return contextos;
}

function motivosHuecos(clave, trad, t) {
  const motivos = [];
  const deTrad = trad.match(RE_HUECOS) || [];
  const numerados = deTrad.filter((x) => x.startsWith('{{v:'));
  if (numerados.length) motivos.push(`lleva ${enumerar(numerados)}: los {{v}} van sin número, en el orden de su clave (no se cambian de orden)`);
  const { falta, sobra } = diferencia(clave.match(RE_HUECOS) || [], deTrad.map((x) => (x.startsWith('{{v:') ? '{{v}}' : x)));
  if (falta.length) motivos.push(`le falta el hueco ${enumerar(falta)}`);
  if (sobra.length) motivos.push(`lleva el hueco ${enumerar(sobra)}, que su clave no tiene`);
  if (!t && !motivos.length) {
    const d = diferencia(contextosV(clave), contextosV(trad));
    if (d.falta.length) motivos.push('saca un {{v}} de su marca o lo mete en otra: los {{v}} van donde y en el orden de su clave');
  }
  return motivos;
}

/* Las comprobaciones de una traducción (§3.3, punto 9, y §8). Devuelve la lista de
   lo que está mal, cada cosa con el idioma y la clave («en · «clave»: motivo»);
   vacía si pasa. Opciones: `iguales` (iguales.json, un Set o una lista) y
   `t: true` para las claves de t(), que son HTML con sus atributos. */
export function comprobar(clave, traduccion, idioma, { iguales, t = false } = {}) {
  const motivos = [];
  if (typeof traduccion !== 'string' || !/[^\s  ]/.test(traduccion)) motivos.push('está vacía');
  else {
    if ((traduccion === clave || normalizar(traduccion) === clave) && !conjuntoIguales(iguales, idioma).has(clave)) {
      motivos.push('es igual a su clave: está sin traducir (si es un nombre propio, va en iguales.json)');
    }
    motivos.push(...(t ? motivosEtiquetasT(clave, traduccion) : motivosMarcas(clave, traduccion)));
    motivos.push(...motivosHuecos(clave, traduccion, t));
    const trozosTexto = textos(traduccion);
    const peligro = RE_PELIGRO.exec(trozosTexto.join(' '));
    if (peligro) motivos.push(`lleva «${peligro[0]}»: una traducción no lleva atributos (§8)`);
    const euros = RE_EUROS.exec(trozosTexto.join(''));
    if (euros) motivos.push(`lleva un importe en euros («${euros[0]}»): la web no publica precios (003 §3.7)`);
    if (esFrances(idioma)) {
      const malo = trozosTexto.map((x) => RE_FRANCES.exec(x)).find(Boolean);
      if (malo) motivos.push(`en francés, espacio normal ${malo[0].startsWith('«') ? 'detrás de «' : `delante de «${malo.input[malo.index + 1]}»`}: va el fino no separable (U+202F) o el no separable (U+00A0) (§3.9)`);
    }
  }
  return motivos.map((m) => `${idioma} · «${clave}»: ${m}`);
}

/* ---------- pseudo(clave, idioma) (PD-6) ---------- */

/* La pseudotraducción: la clave con «[en] » delante, las mismas marcas y los
   mismos huecos. En francés, el espacio fino no separable donde lo pide §3.9,
   para que pase comprobar(). */
export function pseudo(clave, idioma) {
  const s = `[${idioma}] ${clave}`;
  if (!esFrances(idioma)) return s;
  return s.replace(/(<[^<>]*>?)|([^<]+)/g, (m, etiqueta, texto) => etiqueta
    || texto.replace(/[ \t\n\r\f](?=[:;?!»])/g, ' ').replace(/«[ \t\n\r\f]/g, '« '));
}

/* ---------- traducir(html, diccionario, iguales, idioma) (§3.3, puntos 6 y 8; §8) ---------- */

const escaparTexto = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escaparAtributo = (s, comilla) => (comilla === "'" ? escaparTexto(s).replace(/'/g, '&#39;') : escaparTexto(s).replace(/"/g, '&quot;'));
// los {{v}} de la traducción, uno a uno, por los {{v:…}} de la página en su orden
const conValores = (s, valores) => { let i = 0; return s.replace(/\{\{v\}\}/g, () => valores[i++] ?? '{{v}}'); };

// el enlace de wa.me con su text= traducido; lo demás del enlace, tal cual (§3.3, punto 4).
// `href` es el valor ya descodificado («&amp;» → «&»); si el text= no se encuentra, falla
// en vez de dejarlo en castellano sin avisar
function conTextoWa(href, trad) {
  const RE = /([?&]text=)[^&#]*/;
  if (!RE.test(href)) throw new Error(`unidades.mjs: no encuentro el text= de ${href} (es un fallo del motor, no del diccionario)`);
  return href.replace(RE, (m, antes) => antes + encodeURIComponent(trad));
}

/* Los cambios de los <script> JSON (JSON-LD e incrustados) con algún campo
   traducido: el JSON entero, vuelto a escribir con cada campo en su sitio. */
function jsonTraducidos(html, todas, traduccion) {
  const porScript = new Map();
  for (const u of todas) {
    if ((u.tipo !== 'json' && u.tipo !== 'jsonld') || !traduccion.has(u)) continue;
    if (!porScript.has(u.ini)) porScript.set(u.ini, []);
    porScript.get(u.ini).push(u);
  }
  return [...porScript.values()].map((us) => {
    const { ini, fin } = us[0];
    const datos = JSON.parse(html.slice(ini, fin));   // ya leído por unidades(): no falla aquí
    for (const u of us) {
      const padre = u.camino.slice(0, -1).reduce((o, k) => o[k], datos);
      padre[u.camino[u.camino.length - 1]] = conValores(traduccion.get(u), u.valores);
    }
    return { ini, fin, texto: JSON.stringify(datos).replace(/</g, '\\u003c') };
  });
}

// pega los cambios [{ ini, fin, texto }] (sin solaparse) en html.slice(desde, hasta)
function pegar(html, cambios, desde = 0, hasta = html.length) {
  let s = '', p = desde;
  for (const c of [...cambios].sort((a, b) => a.ini - b.ini)) {
    if (c.ini < p) throw new Error(`unidades.mjs: dos cambios se pisan en ${c.ini} (es un fallo del motor, no del diccionario)`);
    s += html.slice(p, c.ini) + c.texto;
    p = c.fin;
  }
  return s + html.slice(p, hasta);
}

/* El HTML de un bloque traducido: el texto, escapado; cada marca, con su etiqueta
   de la página (sus atributos, el href tal cual, con los atributos que son unidad
   ya traducidos); la marca vacía, el elemento entero. Ni un carácter de la
   traducción llega a la página como HTML (§8). */
function htmlDeBloque(u, trad, html, dentro) {
  const porMarca = new Map(u.marcas.map((m) => [m.marca, m]));
  const usados = new Set();
  const trozo = (ini, fin) => {
    const aqui = dentro.filter((c) => c.ini >= ini && c.fin <= fin);
    aqui.forEach((c) => usados.add(c));
    return pegar(html, aqui, ini, fin);
  };
  // los valores de la página, en cola por la marca en que van (contextosV)
  const colas = new Map();
  contextosV(u.clave).forEach((c, i) => { if (!colas.has(c)) colas.set(c, []); colas.get(c).push(u.valores[i]); });
  const pila = [];
  const salida = trad.split(/(<\/?[a-z]+[0-9]+\/?>)/).map((x, k) => {
    if (k % 2 === 0) return escaparTexto(x).replace(/\{\{v\}\}/g, () => (colas.get(pila[pila.length - 1] || '') || []).shift() ?? '{{v}}');
    const [, cierre, marca, sola] = RE_MARCA.exec(x);
    const m = porMarca.get(marca);
    if (!m) throw new Error(`unidades.mjs: la marca ${x} no es de su clave y comprobar() no la ha parado`);
    if (sola) return trozo(m.ini, m.fin);
    if (cierre) { pila.pop(); return html.slice(m.iniCierre, m.fin); }
    pila.push(marca);
    return trozo(m.ini, m.finApertura);
  }).join('');
  if (dentro.some((c) => !usados.has(c))) throw new Error(`unidades.mjs: un atributo traducido de «${u.clave}» se ha quedado fuera`);
  return salida;
}

/* Traduce todas las unidades de una página castellana: bloques, atributos, los
   campos de los JSON-LD y de los JSON incrustados de la lista, y el text= de
   wa.me (§3.3, punto 4; T07). Cada unidad toma su traducción del diccionario,
   que pasa por comprobar(); si está en `iguales`, se queda como está. Devuelve
   { html, faltan, errores }:
   - faltan: las unidades sin traducción ni `iguales`, todas, con { tipo, clave,
     linea, pagina?, atributo?, id?, ruta? };
   - errores: las traducciones que no pasan comprobar(), igual, con `mensaje`.
   Las unidades que faltan o fallan se quedan en castellano: la construcción
   falla con cualquiera de las dos listas (estricto, §3.3, punto 8). Al final,
   soloTraducida() y una lectura del resultado, que falla si ha quedado mal
   formado. En castellano (`idioma` 'es') no traduce nada: solo soloTraducida().
   - Un JSON (JSON-LD o incrustado) con algún campo traducido se vuelve a
     escribir entero, en una línea y con «<» como < (como lo escriben
     habitaciones.mjs y sitios.mjs); lo que no es unidad no cambia.
   - El text= de wa.me vuelve codificado con encodeURIComponent; el resto del
     enlace, tal cual.
   Opciones:
   - `rellenar(clave, idioma)`: la traducción de una unidad que no está en el
     diccionario ni en `iguales` (construir.mjs --pseudo le pasa pseudo(),
     PD-6); pasa por comprobar() como las demás;
   - `lista`: las unidades de `html` ya sacadas con unidades(html), para no
     leer la página otra vez en cada idioma. */
export function traducir(html, diccionario, iguales, idioma, nombre, { rellenar, lista } = {}) {
  if (idioma === 'es') return { html: soloTraducida(html, idioma, nombre), faltan: [], errores: [] };
  const igual = conjuntoIguales(iguales, idioma);
  const dic = diccionario || {};
  const faltan = [], errores = [];
  const donde = (u) => ({ tipo: u.tipo, clave: u.clave, linea: u.linea, ...(nombre ? { pagina: nombre } : {}), ...(u.atributo ? { atributo: u.atributo } : {}),
    ...(u.id ? { id: u.id } : {}), ...(u.tipo === 'json' || u.tipo === 'jsonld' ? { ruta: u.ruta } : {}) });
  const todas = lista || unidades(html, nombre);
  const traduccion = new Map();
  for (const u of todas) {   // en el orden del documento
    const relleno = !Object.hasOwn(dic, u.clave) && !igual.has(u.clave) && rellenar;
    if (Object.hasOwn(dic, u.clave) || relleno) {
      const trad = relleno ? rellenar(u.clave, idioma) : dic[u.clave];
      const malos = comprobar(u.clave, trad, idioma, { iguales: igual });
      if (malos.length) errores.push(...malos.map((mensaje) => ({ ...donde(u), mensaje })));
      else traduccion.set(u, trad);
    } else if (!igual.has(u.clave)) faltan.push(donde(u));
  }
  // los atributos primero (también el href de wa.me): los que van dentro de un
  // bloque traducido los pega el bloque, en su marca
  const atributos = todas.filter((u) => (u.tipo === 'atributo' || u.tipo === 'whatsapp') && traduccion.has(u))
    .map((u) => ({ ini: u.ini, fin: u.fin, texto: escaparAtributo(u.tipo === 'whatsapp' ? conTextoWa(u.href, traduccion.get(u)) : conValores(traduccion.get(u), u.valores), html[u.ini - 1]) }));
  const cambios = [...jsonTraducidos(html, todas, traduccion)];
  const pegados = new Set();
  for (const u of todas) {
    if (u.tipo !== 'bloque' || !traduccion.has(u)) continue;
    const dentro = atributos.filter((c) => c.ini >= u.ini && c.fin <= u.fin);
    dentro.forEach((c) => pegados.add(c));
    cambios.push({ ini: u.ini, fin: u.fin, texto: htmlDeBloque(u, traduccion.get(u), html, dentro) });
  }
  cambios.push(...atributos.filter((c) => !pegados.has(c)));
  const salida = soloTraducida(pegar(html, cambios), idioma, nombre);
  try {
    leer(salida);
  } catch (e) {
    if (e instanceof ErrorHtml) e.message = `${nombre ? `${nombre} ` : ''}(${idioma}, tras traducir): ${e.message}`;
    throw e;
  }
  return { html: salida, faltan, errores };
}

/* ---------- las claves de t() (§3.3, puntos 6 y 8) ---------- */

/* El estricto de las claves de t() de js/*.js en un idioma: `claves` es la lista
   [{ clave, fichero, linea }] (scripts/lib/claves.mjs, clavesT). Cada una toma
   su traducción del diccionario, que pasa por comprobar() con `t: true` (las
   mismas etiquetas con los mismos atributos); si está en `iguales`, se queda
   igual. Devuelve { valores, faltan, errores }, como traducir():
   - valores: { clave: traducción } de las que pasan, con «+34 » delante del
     teléfono (§3.4; lo que escribe js/en.js y js/fr.js);
   - faltan: [{ tipo: 't()', clave, fichero, linea }];
   - errores: lo mismo, con `mensaje`.
   Opción `rellenar(clave, idioma)`, como en traducir() (--pseudo). */
export function traducirT(claves, diccionario, iguales, idioma, { rellenar } = {}) {
  const igual = conjuntoIguales(iguales, idioma);
  const dic = diccionario || {};
  const valores = {}, faltan = [], errores = [];
  const vistas = new Set();
  for (const { clave: k, fichero, linea } of claves) {
    if (vistas.has(k)) continue;   // una clave en varios sitios: una vez, con el primero
    vistas.add(k);
    const donde = { tipo: 't()', clave: k, fichero, linea };
    const relleno = !Object.hasOwn(dic, k) && !igual.has(k) && rellenar;
    if (Object.hasOwn(dic, k) || relleno) {
      const trad = relleno ? rellenar(k, idioma) : dic[k];
      const malos = comprobar(k, trad, idioma, { iguales: igual, t: true });
      if (malos.length) errores.push(...malos.map((mensaje) => ({ ...donde, mensaje })));
      else valores[k] = conPrefijo(trad);
    } else if (igual.has(k)) valores[k] = conPrefijo(k);
    else faltan.push(donde);
  }
  return { valores, faltan, errores };
}

/* ---------- el teléfono (§3.4) ---------- */

/* En inglés y en francés, «+34 » delante de cada «698 148 323» que se ve y que
   no lo lleve ya. Los tel: ya llevan +34 y no se tocan. */
export const TELEFONO = '698 148 323';
export const PREFIJO = '+34 ';
const RE_TELEFONO = /698(?:[  ]|&nbsp;|&#160;)148(?:[  ]|&nbsp;|&#160;)323(?![0-9])/g;
const YA_LLEVA = /\+34(?:[ \t\n\r\f  ]|&nbsp;|&#160;)*$/;

/* Un texto suelto (un atributo, un valor de t()), con «+34 » delante del teléfono. */
export function conPrefijo(s) {
  return s.replace(RE_TELEFONO, (m, i) => (YA_LLEVA.test(s.slice(0, i)) ? m : PREFIJO + m));
}

/* La página entera: los nodos de texto (fuera de script y style; también en
   <noscript> y en el texto oculto, que se lee en voz alta) y los atributos que
   se traducen (alt, aria-label, title, placeholder y el content de description,
   og:title y og:description). Un «+34 » en el nodo de texto de antes, dentro
   del mismo bloque, también cuenta («+34 <b>698 148 323</b>»). */
export function telefonoInternacional(html, nombre) {
  if (html.search(RE_TELEFONO) === -1) return html;
  let doc;
  try {
    doc = leer(html);
  } catch (e) {
    if (nombre && e instanceof ErrorHtml) e.message = `${nombre}: ${e.message}`;
    throw e;
  }
  const cambios = [];
  let cola = '';                                   // el final del texto visto, para «+34 » en el nodo de antes
  const prefijar = (ini, fin, delante = '') => {   // el trozo crudo html.slice(ini, fin), con el texto de antes
    const crudo = html.slice(ini, fin);
    const nuevo = crudo.replace(RE_TELEFONO, (m, i) => (YA_LLEVA.test(delante + crudo.slice(0, i)) ? m : PREFIJO + m));
    if (nuevo !== crudo) cambios.push({ ini, fin, texto: nuevo });
  };
  const visitar = (n) => {
    for (const h of n.hijos || []) {
      if (h.tipo === 'texto') {
        prefijar(h.ini, h.fin, cola);
        cola = (cola + h.texto).slice(-12);
        continue;
      }
      if (h.tipo !== 'elemento' || CRUDOS.has(h.nombre)) continue;
      for (const a of h.atrs) if (ATRIBUTOS.includes(a.nombre)) prefijar(a.ini, a.fin);
      if (h.nombre === 'meta' && METAS.has((atributo(h, 'name') || atributo(h, 'property') || '').toLowerCase())) {
        const c = h.atrs.find((x) => x.nombre === 'content');
        if (c) prefijar(c.ini, c.fin);
      }
      const enBloque = !EN_LINEA.has(h.nombre);   // un «+34» de otro bloque no cuenta
      if (enBloque) cola = '';
      visitar(h);
      if (enBloque) cola = '';
    }
  };
  visitar(doc);
  return pegar(html, cambios);
}

/* ---------- data-solo-traducida (PD-7) ---------- */

/* Un elemento con data-solo-traducida sale solo traducido: en castellano se
   quita entero (y su línea, si va solo en ella); en los otros idiomas se le
   quita el atributo. */
export function soloTraducida(html, idioma, nombre) {
  if (!html.includes('data-solo-traducida')) return html;
  let doc;
  try {
    doc = leer(html);
  } catch (e) {
    if (nombre && e instanceof ErrorHtml) e.message = `${nombre}: ${e.message}`;
    throw e;
  }
  const cambios = [];
  const visitar = (n) => {
    for (const h of n.hijos || []) {
      if (h.tipo !== 'elemento') continue;
      const a = h.atrs.find((x) => x.nombre === 'data-solo-traducida');
      if (a && idioma === 'es') {
        let ini = h.ini, fin = h.fin;
        const iniLinea = html.lastIndexOf('\n', ini - 1) + 1;
        const salto = html.indexOf('\n', fin);
        const finLinea = salto === -1 ? html.length : salto + 1;
        if (!/[^ \t]/.test(html.slice(iniLinea, ini)) && !/[^ \t\r\n]/.test(html.slice(fin, finLinea))) { ini = iniLinea; fin = finLinea; }
        cambios.push({ ini, fin, texto: '' });
        continue;   // lo de dentro se va con él
      }
      if (a) {
        let ini = a.desde;
        while (/[ \t\n\r\f]/.test(html[ini - 1])) ini--;
        cambios.push({ ini, fin: a.hasta, texto: '' });
      }
      visitar(h);
    }
  };
  visitar(doc);
  return pegar(html, cambios);
}
