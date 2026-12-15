/* Ninguna foto se repite en la web (D-029, petición de Patricia del 10-12-2026).
   Ni dentro de una misma página ni entre dos páginas, portada incluida.
   Cuenta como foto de una página:
     - cada <picture data-foto> / <img data-foto> del HTML generado, salvo las
       miniaturas de «Sigue leyendo» (<nav class="sigue-leyendo">), que son a
       propósito la foto de cabecera de la página a la que llevan;
     - cada foto de datos/habitaciones.json que pinta el plano de esa página
       (<script id="datos-habitaciones">: zonas y habitaciones).
   «La misma foto» no es solo el mismo nombre: dos nombres de img/fotos/fotos.json
   con la vista casi igual (dHash, «vista», a UMBRAL bits o menos) son la misma
   foto con otro recorte o retoque. Las tomas distintas de un mismo sitio
   quedan muy por encima (80 bits o más en las 96 fotos de hoy).
   construir.mjs falla con cada repetición; node scripts/fotos-repetidas.mjs da
   el inventario entero (foto → páginas). */

/* Excepciones: repeticiones que Álvaro haya aceptado a propósito.
   Cada una: { foto: 'nombre de fotos.json', paginas: ['portada', 'tu-habitacion', …],
   motivo: 'por qué, con la D-xxx o la P-xx' }. Una excepción vale solo para
   esas páginas; si la foto sale en otra, vuelve a fallar. */
export const EXCEPCIONES = [
  { foto: 'hab-familiar', paginas: ['tu-habitacion', 'tu-habitacion/index.html'],
    motivo: 'Álvaro, 2026-12-15: la rejilla «Cada habitación, una leyenda» repite la foto de la tarjeta de su tipo; Pico Sacro es la única habitación de su tipo y Patricia pidió verla en la rejilla.' },
  { foto: 'hab-clasica', paginas: ['tu-habitacion', 'tu-habitacion/index.html'],
    motivo: 'Álvaro, 2026-12-15: es la foto de Reina Lupa (Patricia lo confirmó); sale en la tarjeta «Clásicas» y en la rejilla de nombres.' },
];

export const UMBRAL = 24;

const distancia = (a, b) => {
  let d = 0;
  for (let i = 0; i < a.length; i++) { let x = parseInt(a[i], 16) ^ parseInt(b[i], 16); while (x) { d += x & 1; x >>= 1; } }
  return d;
};

/* Las fotos de una página, en orden, con dónde salen: [{ foto, donde }] */
export function fotosDePagina(html) {
  const sinSigue = html.replace(/<nav class="sigue-leyendo"[\s\S]*?<\/nav>/g, '');
  const fotos = [];
  // <picture data-foto> (ya generado) o <img data-foto> (sin generar); el <img> de dentro de un <picture> no lleva data-foto
  for (const m of sinSigue.matchAll(/<(?:picture|img)\b[^>]*\bdata-foto="([^"]+)"/g)) fotos.push({ foto: m[1], donde: 'html' });
  const j = /<script[^>]*\bid="datos-habitaciones"[^>]*>([\s\S]*?)<\/script>/.exec(sinSigue);
  if (j) {
    const datos = JSON.parse(j[1]);
    for (const [k, z] of Object.entries(datos.zonas || {})) {
      if (z.foto) fotos.push({ foto: z.foto, donde: `plano «${k}»` });
      for (const x of z.habitaciones || []) if (x.foto) fotos.push({ foto: x.foto, donde: `plano «${k}», ${x.nombre}` });
    }
  }
  return fotos;
}

/* Agrupa los nombres que son la misma foto (por nombre o por vista).
   fotos: el Map nombre → entrada de fotos.json. Devuelve nombre → nombre del grupo. */
export function grupos(nombres, fotos) {
  const lista = [...new Set(nombres)].sort();
  const raiz = new Map(lista.map((n) => [n, n]));
  const buscar = (n) => (raiz.get(n) === n ? n : buscar(raiz.get(n)));
  for (let i = 0; i < lista.length; i++) {
    for (let k = i + 1; k < lista.length; k++) {
      const a = fotos.get(lista[i])?.vista, b = fotos.get(lista[k])?.vista;
      if (a && b && a.length === b.length && distancia(a, b) <= UMBRAL) raiz.set(buscar(lista[k]), buscar(lista[i]));
    }
  }
  return new Map(lista.map((n) => [n, buscar(n)]));
}

/* paginas: [{ pagina, fotos: [{ foto, donde }] }]. Devuelve el inventario:
   [{ fotos: [nombres], sitios: [{ pagina, foto, donde }], repetida, excepcion }] */
export function inventario(paginas, fotos, excepciones = EXCEPCIONES) {
  const g = grupos(paginas.flatMap((p) => p.fotos.map((f) => f.foto)), fotos);
  const porGrupo = new Map();
  for (const p of paginas) for (const f of p.fotos) {
    const k = g.get(f.foto);
    if (!porGrupo.has(k)) porGrupo.set(k, { fotos: new Set(), sitios: [] });
    porGrupo.get(k).fotos.add(f.foto);
    porGrupo.get(k).sitios.push({ pagina: p.pagina, foto: f.foto, donde: f.donde });
  }
  return [...porGrupo.values()].map(({ fotos: n, sitios }) => {
    const nombres = [...n].sort();
    const exc = excepciones.find((e) => nombres.includes(e.foto) && sitios.every((s) => e.paginas.includes(s.pagina)));
    return { fotos: nombres, sitios, repetida: sitios.length > 1, excepcion: exc || null };
  }).sort((a, b) => a.fotos[0].localeCompare(b.fotos[0]));
}

/* Los errores de construir.mjs: uno por foto repetida sin excepción */
export function fotosRepetidas(paginas, fotos, excepciones = EXCEPCIONES) {
  return inventario(paginas, fotos, excepciones).filter((x) => x.repetida && !x.excepcion).map((x) =>
    `la foto ${x.fotos.map((n) => `«${n}»`).join(' = ')} sale ${x.sitios.length} veces (${x.sitios.map((s) => `${s.pagina}${s.donde === 'html' ? '' : ' · ' + s.donde}${x.fotos.length > 1 ? ` [${s.foto}]` : ''}`).join(', ')}); `
    + 'ninguna foto se repite en la web (D-029): cámbiala en todos los sitios menos uno, o añade una excepción en scripts/lib/fotos-unicas.mjs');
}
