/* Lo que hay detrás de cada parte del plano y de los dos lados de la casa
   grande (spec 001 §3.4.4 a §3.4.6, plan PD-8).
   datos/habitaciones.json tiene los tipos, { nombre, singular } («Clásicas»,
   «Clásica»: el nombre para «Ver fechas de…» y el singular para la línea
   «Has elegido…» del calendario, spec 003 §4), y una zona por cada data-k
   del SVG de la portada:
     zonas[k] = { titulo, planta, foto | null, frase,
                  habitaciones: [{ numero?, nombre, tipo, foto?, cama, frase }],
                  boton: { texto, ir } | null }
   (con foto en las habitaciones, el panel las pinta en rejilla con su foto)
   y el resumen «Cada habitación, una leyenda» (leyendas: [{ nombre, de }]).
   Esta librería:
     - valida el fichero (cada tipo con nombre y singular, la foto existe, el
       tipo de cada habitación está en «tipos», el botón lleva a un #ancla,
       cada data-k de la página tiene su zona y al revés); si no, falla la
       construcción. Una zona sin habitaciones, frase
       ni foto no falla: se avisa por consola y enseña «Pronto, con sus fotos»;
     - <!--panel:k--> → el panel de esa zona pintado en el HTML (sin
       JavaScript se ve; main.js pinta los demás con el mismo marcado). El
       número de cada habitación sale como hueco {{v:…}} (spec 004 §3.3,
       punto 5; scripts/lib/valores.mjs);
     - <!--nombres--> → la lista de nombres del resumen;
     - en la página que lleva el panel, el <script type="application/json"
       id="datos-habitaciones"> que lee main.js, con los anchos de cada foto.
   Los textos fijos del panel («Ver fechas de…», «Pronto, con sus fotos») son
   las mismas claves de t() que usa main.js. Sin precios: los da Mr Plan
   (spec 003 §3.7). */
import fs from 'node:fs';
import path from 'node:path';
import { hueco } from './valores.mjs';

const FICHERO = ['datos', 'habitaciones.json'];
const RE_DIRECTIVA = /<!--(panel|nombres)(?::([a-z0-9-]+))?-->/g;
const escapar = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const esTexto = (s) => typeof s === 'string' && s.trim() !== '';
export const PRONTO = 'Pronto, con sus fotos';

/* ---------- validar ---------- */
export function validarHabitaciones(h, fotos) {
  const errores = [];
  if (!h || typeof h.zonas !== 'object' || !h.zonas) return ['datos/habitaciones.json: falta «zonas»'];
  // los tipos válidos son los de «tipos» (spec 003 §3.7): van a datos-tipos y valen en ?tipo= (003 §3.3.1)
  const tipos = h.tipos && typeof h.tipos === 'object' ? Object.keys(h.tipos) : [];
  if (!h.tipos || typeof h.tipos !== 'object') errores.push('falta «tipos» (el nombre de cada tipo para «Ver fechas de…»)');
  else {
    for (const [t, x] of Object.entries(h.tipos)) {
      if (!x || typeof x !== 'object') { errores.push(`tipos.${t} tiene que ser { nombre, singular } (spec 003 §4)`); continue; }
      for (const c of ['nombre', 'singular']) if (!esTexto(x[c])) errores.push(`tipos.${t}: falta «${c}»`);
    }
  }
  for (const [k, z] of Object.entries(h.zonas)) {
    const donde = `zonas.${k}`;
    if (!/^[a-z0-9-]+$/.test(k)) errores.push(`${donde}: la clave no es un data-k válido`);
    if (!esTexto(z.titulo)) errores.push(`${donde}: falta «titulo»`);
    for (const c of ['planta', 'frase']) if (typeof z[c] !== 'string') errores.push(`${donde}: «${c}» tiene que ser un texto (vacío, si no hay)`);
    if (z.foto !== null && !fotos.has(z.foto)) errores.push(`${donde}: la foto «${z.foto}» no está en img/fotos/fotos.json (o null, sin foto)`);
    if (!Array.isArray(z.habitaciones)) { errores.push(`${donde}: «habitaciones» tiene que ser una lista ([] en una estancia)`); continue; }
    z.habitaciones.forEach((x, i) => {
      if (!esTexto(x.nombre)) errores.push(`${donde}.habitaciones[${i}]: falta «nombre»`);
      if (!tipos.includes(x.tipo)) errores.push(`${donde}.habitaciones[${i}]: el tipo «${x.tipo}» no está en «tipos»`);
      for (const c of ['cama', 'frase']) if (typeof x[c] !== 'string') errores.push(`${donde}.habitaciones[${i}]: «${c}» tiene que ser un texto`);
      if (x.numero !== undefined && !(Number.isInteger(x.numero) && x.numero > 0)) errores.push(`${donde}.habitaciones[${i}]: «numero» es un entero (el de la puerta)`);
      if (x.foto !== undefined && x.foto !== null && !fotos.has(x.foto)) errores.push(`${donde}.habitaciones[${i}]: la foto «${x.foto}» no está en img/fotos/fotos.json`);
    });
    if (z.boton !== null && (typeof z.boton !== 'object' || !esTexto(z.boton.texto) || !/^#[a-z0-9-]+$/.test(z.boton.ir || ''))) {
      errores.push(`${donde}: «boton» es null o { texto, ir: "#ancla" }`);
    }
  }
  if (!Array.isArray(h.leyendas) || !h.leyendas.length) errores.push('falta «leyendas» (el resumen de los nombres)');
  else h.leyendas.forEach((l, i) => {
    if (!esTexto(l.nombre)) errores.push(`leyendas[${i}]: falta «nombre»`);
    if (l.de !== null && !esTexto(l.de)) errores.push(`leyendas[${i}]: «de» es un texto o null`);
  });
  return errores.map((e) => e.startsWith('datos/') ? e : 'datos/habitaciones.json: ' + e);
}

/* Las zonas que no enseñan nada: ni habitaciones, ni frase, ni foto (spec §9, «Datos incompletos»). */
export const vacia = (z) => !z.habitaciones.length && !esTexto(z.frase) && !z.foto;
export const zonasVacias = (h) => Object.entries(h.zonas).filter(([, z]) => vacia(z)).map(([k]) => k);

export function cargarHabitaciones(raiz, fotos) {
  let h;
  try { h = JSON.parse(fs.readFileSync(path.join(raiz, ...FICHERO), 'utf8')); } catch (e) { throw new Error(`datos/habitaciones.json: no se puede leer (${e.message})`); }
  const errores = validarHabitaciones(h, fotos);
  if (errores.length) throw new Error(errores.join('\n  - '));
  for (const k of zonasVacias(h)) console.warn(`aviso: datos/habitaciones.json: la zona «${k}» no tiene habitaciones, frase ni foto: enseña «${PRONTO}»`);
  return h;
}

/* ---------- pintar ---------- */
// los dos anchos de la foto del panel: el menor (480 en todas las de hoy) y el mayor que no pase de 800
const anchosFoto = (f) => {
  const a = [...f.anchos].sort((x, y) => x - y), chicos = a.filter((w) => w <= 800);
  return [a[0], chicos.length ? chicos[chicos.length - 1] : a[0]];
};

/* Una foto del panel: la de la zona (id="sp-foto") o la de una habitación. */
function fotoHTML(fotos, nombre, sizes, id) {
  const f = fotos.get(nombre);
  const [a0, a1] = anchosFoto(f);
  const ruta = (w) => `{{raiz}}img/fotos/${nombre}-${w}.jpg`;
  return `<img${id ? ` id="${id}"` : ''} src="${ruta(a0)}" srcset="${ruta(a0)} ${a0}w, ${ruta(a1)} ${a1}w" sizes="${sizes}" alt="" width="${a0}" height="${Math.round(a0 * f.alto / f.ancho)}" loading="lazy">`;
}
const TAM_FOTO = '(max-width: 899px) 92vw, 34vw';
const TAM_FOTO_HAB = '(max-width: 899px) 45vw, 16vw';

/* El panel de una zona: el mismo marcado que pinta main.js. */
export function panelHTML(h, k, fotos) {
  const z = h.zonas[k];
  let s = `<div class="seccion__ficha" data-zona="${k}">`
    + (z.foto ? fotoHTML(fotos, z.foto, TAM_FOTO, 'sp-foto') : '')
    + `<p class="eti" id="sp-planta">${escapar(z.planta)}</p>`
    + `<h3 id="sp-nombre">${escapar(z.titulo)}</h3>`;
  if (esTexto(z.frase)) s += `<p id="sp-texto">${escapar(z.frase)}</p>`;
  else if (vacia(z)) s += `<p id="sp-texto">${PRONTO}</p>`;
  if (z.habitaciones.length) {
    // con fotos, en rejilla: la foto, el número de la puerta (hueco {{v:…}}, 004 §3.3.5) y el nombre
    const conFotos = z.habitaciones.some((x) => x.foto);
    s += `<ul class="seccion__habs${conFotos ? ' seccion__habs--fotos' : ''}">` + z.habitaciones.map((x) => '<li>'
      + (x.foto ? fotoHTML(fotos, x.foto, TAM_FOTO_HAB) : '')
      + (x.numero ? `<span class="seccion__n">${hueco(x.numero)}</span>` : '') + `<b>${escapar(x.nombre)}</b>`
      + (x.cama ? `<span>${escapar(x.cama)}</span>` : '') + (x.frase ? `<span>${escapar(x.frase)}</span>` : '') + '</li>').join('') + '</ul>';
  }
  // un «Ver fechas de {nombre}» por cada tipo de la zona, sin precio (spec 003 §3.7)
  const tipos = [...new Set(z.habitaciones.map((x) => x.tipo))];
  if (tipos.length || z.boton) {
    s += '<div class="seccion__acc">';
    for (const t of tipos) {
      s += `<button type="button" class="btn btn--oro" data-tipo="${t}">Ver fechas de ${escapar(h.tipos[t].nombre)}</button>`;
    }
    if (z.boton) s += `<button type="button" class="btn btn--oro" data-ir="${z.boton.ir}">${escapar(z.boton.texto)}</button>`;
    s += '</div>';
  }
  return s + '</div>';
}

/* El resumen de la portada: un nombre por línea y, si la hay, de dónde viene. */
export const nombresHTML = (h) => '<ul class="nombres__resumen">'
  + h.leyendas.map((l) => `<li><b>${escapar(l.nombre)}</b>${l.de ? `<span>${escapar(l.de)}</span>` : ''}</li>`).join('')
  + '</ul>';

/* El JSON para main.js: sin las claves «_…» y con los anchos de cada foto. */
export function etiquetaDatos(h, fotos) {
  const limpio = JSON.parse(JSON.stringify(h, (k, v) => (k.startsWith('_') ? undefined : v)));
  // los anchos y el alto de la foto pequeña (para su width/height), de la zona y de cada habitación
  const medidas = (x) => { if (!x.foto) return; const f = fotos.get(x.foto); x.anchos = anchosFoto(f); x.alto = Math.round(x.anchos[0] * f.alto / f.ancho); };
  for (const z of Object.values(limpio.zonas)) { medidas(z); z.habitaciones.forEach(medidas); }
  return `<script type="application/json" id="datos-habitaciones">${JSON.stringify(limpio).replace(/</g, '\\u003c')}</script>`;
}

/* <script type="application/json" id="datos-tipos">: los tipos con su nombre y
   su singular, para la línea «Has elegido…» del calendario y de /reserva-aqui/
   (lo pone la directiva <!--datos:tipos--> de construir.mjs, spec 003 PD-4.2). */
export function etiquetaTipos(h) {
  const tipos = JSON.parse(JSON.stringify(h.tipos, (k, v) => (k.startsWith('_') ? undefined : v)));
  return `<script type="application/json" id="datos-tipos">${JSON.stringify(tipos).replace(/</g, '\\u003c')}</script>`;
}

/* Las directivas de una página. Si lleva el panel, comprueba que cada data-k
   del dibujo tiene su zona (y que no sobra ninguna) e incrusta el JSON. */
export function ponerHabitaciones(html, h, fotos, src) {
  if (!RE_DIRECTIVA.test(html)) return html;
  RE_DIRECTIVA.lastIndex = 0;
  if (!h) throw new Error(`${src}: <!--panel--> o <!--nombres--> sin datos/habitaciones.json válido`);
  let conPanel = false;
  html = html.replace(RE_DIRECTIVA, (m, que, k) => {
    if (que === 'nombres') return nombresHTML(h);
    if (!k || !h.zonas[k]) throw new Error(`${src}: ${m}: no hay zona «${k}» en datos/habitaciones.json`);
    conPanel = true;
    return panelHTML(h, k, fotos);
  });
  if (conPanel) {
    const ks = [...new Set([...html.matchAll(/\bdata-k="([^"]+)"/g)].map((m) => m[1]))];
    const faltan = ks.filter((k) => !h.zonas[k]), sobran = Object.keys(h.zonas).filter((k) => !ks.includes(k));
    if (faltan.length) throw new Error(`${src}: las partes del dibujo ${faltan.map((k) => `data-k="${k}"`).join(', ')} no tienen zona en datos/habitaciones.json`);
    if (sobran.length) throw new Error(`datos/habitaciones.json: las zonas ${sobran.join(', ')} no tienen su parte del dibujo (data-k) en ${src}`);
    const tag = etiquetaDatos(h, fotos) + '\n';
    html = /<\/head>/i.test(html) ? html.replace(/<\/head>/i, () => tag + '</head>') : html;
  }
  return html;
}
