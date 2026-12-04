/* Los números que las directivas sacan de datos/*.json y meten en un texto
   (spec 004 §3.3, punto 5): los minutos y los km de alrededores.json (el
   mapa, la lista y sus aria-label) y el número de cada habitación.
   La directiva no escribe el número, sino el hueco {{v:7}}, que en la clave
   del diccionario cuenta como {{v}}; así un minuto que cambia no toca la
   traducción. rellenarValores() los cambia por el número en el formato del
   idioma de la página, después de traducir (004 §3.3, punto 2).
   Un {{v:…}} que no es un número se queda como está y lo caza la validación
   de «hueco sin resolver» de construir.mjs. Los números que van dentro de un
   JSON incrustado (datos-alrededores, datos-habitaciones) no son hueco: se
   quedan como número. */

/* El hueco de un número, tal como lo escribe la directiva. */
export const hueco = (n) => `{{v:${n}}}`;

/* El número en el formato del idioma (`lang`, el de <html lang>). */
export const numero = (n, lang = 'es') => new Intl.NumberFormat(lang).format(n);

const RE_VALOR = /\{\{v:(-?\d+(?:\.\d+)?)\}\}/g;

export function rellenarValores(html, lang = 'es') {
  return html.replace(RE_VALOR, (m, n) => numero(Number(n), lang));
}
