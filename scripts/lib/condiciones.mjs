/* Los bloques con condición (spec 005 §3.5, plan PD-8).
   Un elemento con data-si="<condición>" sale solo si la condición se cumple.
   Hoy hay una sola: «analitica», que se cumple con analitica.token de
   datos/dominio.json distinto de null (las líneas de Cloudflare de los
   legales, §3.6). Cualquier otro valor hace fallar la construcción.
   Es el último cambio de cada página en construir.mjs, después de traducir y
   en todos los idiomas: así las frases de esos bloques se sacan siempre para
   el diccionario, se cumpla o no la condición (delta a la 004 §3.3,
   punto 11), y unidades.mjs no los trata como especiales.
     ponerCondiciones(html, condiciones, nombre) → el HTML sin los bloques que
       no cumplen (enteros, y su línea si van solos en ella) y sin el atributo
       data-si en los que sí. `condiciones`: { analitica: true|false }. */
import { limpiar } from './idiomas.mjs';

export const CONDICIONES = ['analitica'];

/* Las condiciones de la construcción, de datos/dominio.json ya cargado
   (scripts/lib/dominio.mjs). */
export const condicionesDe = (dominio) => ({ analitica: dominio.analitica.token !== null });

export function ponerCondiciones(html, condiciones, nombre) {
  const desconocidas = [];
  const s = limpiar(html, 'data-si', (el, a) => {
    if (!CONDICIONES.includes(a.valor)) { desconocidas.push(a.valor); return null; }
    return condiciones[a.valor] ? 'atributo' : 'quitar';
  }, nombre);
  if (desconocidas.length) {
    throw new Error(`${nombre}: ${[...new Set(desconocidas)].map((v) => `data-si="${v}"`).join(', ')} no existe (la única condición es data-si="${CONDICIONES.join('", "')}", spec 005 PD-8)`);
  }
  return s;
}
