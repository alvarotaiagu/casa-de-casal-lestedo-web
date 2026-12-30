/* ------------------------------------------------------------------
   Casa de Casal · fechas.js
   Las reglas de fechas de las reservas, en un solo sitio (spec 003 §3.2,
   §3.3.1, PD-3): las usan reserva.js (el calendario de la portada) y
   mrplan.js (/reserva-aqui/), para que el calendario y la URL no puedan
   decir cosas distintas.
   - Funciones puras: «hoy» llega siempre como parámetro (AAAA-MM-DD); aquí
     no se lee el reloj. Así las pruebas de Node fijan el día
     (scripts/pruebas-fechas.mjs).
   - Los datos (temporadas, noches cerradas, ventana, tope) son los de
     datos/casa.json: ninguna fecha de temporada ni noche cerrada escrita.
   - Sin textos: devuelve estados y motivos, y quien pinta los traduce con
     t(). La única frase es la de mesesLargos(), y va por t().
   - Fechas como claves AAAA-MM-DD y, para contar, Date locales a mediodía
     (un cambio de hora no mueve el día).
   Va después de comun.js y antes de reserva.js y mrplan.js. Deja
   window.CASALfechas.
   ------------------------------------------------------------------ */
(function () {
  'use strict';

  /* ---------- claves AAAA-MM-DD ---------- */
  const pad = (n) => String(n).padStart(2, '0');
  const clave = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const deClave = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d, 12); };
  const mas = (k, n) => { const d = deClave(k); d.setDate(d.getDate() + n); return clave(d); };
  const entre = (a, b) => Math.round((deClave(b) - deClave(a)) / 864e5);
  // una clave bien escrita y que es un día de verdad (ni 2027-02-30 ni 2026-13-01)
  const esFecha = (k) => typeof k === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(k) && clave(deClave(k)) === k;

  /* ---------- temporadas y noches cerradas (datos/casa.json, «MM-DD») ---------- */
  // ¿cae el día en la temporada { desde, hasta }? Con desde > hasta, la temporada cruza el año (nov–mar)
  const enTemporada = (k, { desde, hasta }) => { const d = k.slice(5); return desde <= hasta ? d >= desde && d <= hasta : d >= desde || d <= hasta; };
  const cerrada = (k, casa) => casa.reservas.cerrada.includes(k.slice(5));

  /* Ventana de reserva (§3.2 «Qué se ve» 2 y «Elegir» 4):
     desde      primer día elegible como llegada (hoy);
     hasta      último día elegible como llegada;
     salidaMax  la salida más tardía (el día siguiente a «hasta»);
     ultimoMes  último mes que se enseña (AAAA-MM). Con solo_anyo_en_curso,
                este mismo mes del año siguiente (D-035): los del año que
                viene se ven apagados con su aviso, y así cada botón de mes
                tiene adónde ir; si no, el último mes que se puede elegir. */
  function ventana(hoy, casa) {
    const h = deClave(hoy);
    let hasta, ultimoMes;
    if (casa.reservas.solo_anyo_en_curso) {
      hasta = clave(new Date(h.getFullYear() + 1, 0, 0, 12));          // el día 0 de enero: el último del año
      ultimoMes = `${h.getFullYear() + 1}-${pad(h.getMonth() + 1)}`;
    } else {
      hasta = clave(new Date(h.getFullYear(), h.getMonth() + 13, 0, 12)); // fin de este mismo mes, el año que viene: los doce botones de mes llevan a días que se pueden elegir (D-036)
      ultimoMes = hasta.slice(0, 7);
    }
    return { desde: hoy, hasta, salidaMax: mas(hasta, 1), ultimoMes };
  }

  /* Estado de un día del calendario como llegada o noche (§3.2 «Qué se ve» 3):
     pasado, fuera (de la ventana), cerrada, entera (elegible, bajo petición)
     o libre. La salida se comprueba aparte, con validarEstancia(). */
  function estadoDia(k, hoy, casa) {
    if (k < hoy) return 'pasado';
    if (k > ventana(hoy, casa).hasta) return 'fuera';
    if (cerrada(k, casa)) return 'cerrada';
    if (enTemporada(k, casa.temporadas.entera)) return 'entera';
    return 'libre';
  }

  /* Una estancia de `noches` noches desde `llegada` (§3.2 «Elegir» 1-5).
     Devuelve { ok, motivo } y, según el caso:
     - ok: salida y si alguna noche cae en cada temporada (entera, habitaciones);
     - cerrada: noche, la primera noche cerrada;
     - tope: max, el tope de noches.
     Motivos, en este orden: formato (llegada o noches mal escritas), pasada,
     fuera (llegada después de la ventana), tope, cerrada, fuera (salida
     después de salidaMax). */
  function validarEstancia(llegada, noches, hoy, casa) {
    if (!esFecha(llegada)) return { ok: false, motivo: 'formato' };
    if (llegada < hoy) return { ok: false, motivo: 'pasada' };
    const v = ventana(hoy, casa);
    if (llegada > v.hasta) return { ok: false, motivo: 'fuera' };
    if (!Number.isInteger(noches) || noches < 1) return { ok: false, motivo: 'formato' };
    const max = casa.reservas.noches_max;
    if (!(noches <= max)) return { ok: false, motivo: 'tope', max };   // con el tope mal puesto en los datos, falla cerrado
    let entera = false, habitaciones = false;
    for (let i = 0, k = llegada; i < noches; i++, k = mas(k, 1)) {
      if (cerrada(k, casa)) return { ok: false, motivo: 'cerrada', noche: k };
      if (enTemporada(k, casa.temporadas.entera)) entera = true;
      if (enTemporada(k, casa.temporadas.habitaciones)) habitaciones = true;
    }
    const salida = mas(llegada, noches);
    if (salida > v.salidaMax) return { ok: false, motivo: 'fuera' };
    return { ok: true, motivo: null, salida, entera, habitaciones };
  }

  /* Los parámetros de la URL de /reserva-aqui/ (§3.3.1). Es la barrera
     contra lo que venga en la URL: lo que devuelve sale de los datos o de
     las cuentas, nunca del texto de la URL.
     Devuelve { llegada, noches, salida, tipo, motivo }:
     - llegada, noches y salida, juntas o las tres null;
     - tipo, una clave de `tipos` (datos/habitaciones.json) o null;
     - motivo, null o el de validarEstancia() cuando llegaron fechas que no
       valen (pasada: «Esas fechas ya han pasado»; fuera: el aviso de la
       ventana). Con solo_anyo_en_curso, una estancia fuera de la ventana que
       llega como mucho al año siguiente (llegada en él, o este año con la
       salida en enero) da «siguiente» en vez de «fuera»: es la única que
       lleva el aviso «se abren a reserva el 1 de enero» (C-32.2). */
  function leerParametros(search, hoy, casa, tipos) {
    // un % mal escrito se queda como viene (no es una fecha ni un número): ocupa su sitio, como en URLSearchParams
    const dec = (x) => { x = x.replace(/\+/g, ' '); try { return decodeURIComponent(x); } catch (e) { return x; } };
    const p = Object.create(null);                                // sin prototipo: ?__proto__= no toca nada
    for (const par of String(search || '').replace(/^\?/, '').split('&')) {
      if (!par) continue;
      const i = par.indexOf('=');
      const k = dec(i < 0 ? par : par.slice(0, i));
      const v = i < 0 ? '' : dec(par.slice(i + 1));
      if (!Object.prototype.hasOwnProperty.call(p, k)) p[k] = v;  // como URLSearchParams.get: el primero
    }
    const r = { llegada: null, noches: null, salida: null, tipo: null, motivo: null };
    const has = (k) => Object.prototype.hasOwnProperty.call(p, k);
    if (has('llegada') || has('noches')) {
      const n = has('noches') && /^\d{1,3}$/.test(p.noches) ? Number(p.noches) : NaN;
      const e = validarEstancia(has('llegada') ? p.llegada : null, n, hoy, casa);
      if (e.ok) {
        // la llegada, rehecha desde la fecha: nunca el texto de la URL
        r.llegada = clave(deClave(p.llegada)); r.noches = n; r.salida = e.salida;
      } else {
        // «fuera» trae una llegada que es una fecha de verdad. Hasta el año siguiente: también la
        // estancia que empieza este año y acaba en enero; más lejos, sin el aviso
        const siguiente = e.motivo === 'fuera' && casa.reservas.solo_anyo_en_curso
          && deClave(p.llegada).getFullYear() <= deClave(hoy).getFullYear() + 1;
        r.motivo = siguiente ? 'siguiente' : e.motivo;
      }
    }
    if (has('tipo') && tipos) r.tipo = Object.keys(tipos).find((k) => k === p.tipo) || null;
    return r;
  }

  // el día en que Patricia abre online la temporada de habitaciones (reservas.abre_online, P-35), si aún no ha llegado
  const abreOnline = (hoy, casa) => { const a = casa.reservas.abre_online; return a && esFecha(a) && a > hoy ? a : null; };

  /* La línea del tipo elegido (con ?tipo= o desde el panel del dibujo, §3.2
     y §3.8), la misma en el calendario de la portada (reserva.js) y en
     /reserva-aqui/ (mrplan.js), C-32.5. `estancia` es { llegada, noches }, o
     null sin estancia: entonces se mira toda la ventana que queda.
     Devuelve el caso y sus datos; el texto lo pone quien pinta, con t():
     - { caso: 'elegido' }: alguna noche cae en la temporada de habitaciones
       → «Has elegido {tipo}: …»;
     - { caso: 'temporada', abre, anyo }: ninguna → «{tipo} se reserva
       {meses}.», seguido de «Se abren a reserva el {abre}.» si hay `abre`
       (AAAA-MM-DD) o de «Las fechas de {anyo} se abren a reserva el 1 de
       enero.» si hay `anyo` (cuando en la ventana no queda ninguna noche de
       habitaciones), y con cualquiera de las dos, «Mientras, por teléfono o
       WhatsApp.». */
  function lineaTipo(estancia, hoy, casa) {
    const T = casa.temporadas.habitaciones;
    const conHabs = (desde, n) => { for (let i = 0, k = desde; i < n; i++, k = mas(k, 1)) if (enTemporada(k, T)) return true; return false; };
    // la ventana entera solo se recorre si hace falta (sin estancia, o para el aviso del 1 de enero)
    const habsEnVentana = () => conHabs(hoy, entre(hoy, ventana(hoy, casa).hasta) + 1);
    if (estancia ? conHabs(estancia.llegada, estancia.noches) : habsEnVentana()) return { caso: 'elegido' };
    const abre = abreOnline(hoy, casa);
    const anyo = !abre && casa.reservas.solo_anyo_en_curso && !habsEnVentana() ? deClave(hoy).getFullYear() + 1 : null;
    return { caso: 'temporada', abre, anyo };
  }

  /* «de abril a octubre»: los meses de una temporada { desde, hasta } con Intl
     en el idioma de la página, dentro de la frase de t() (§3.2, CA-30). El mes,
     en minúscula en castellano y en francés, y con su mayúscula en inglés
     («from April to October», spec 004 PD-11). Lo mismo que el hueco
     {{casa.temporadas.….larga}} de la construcción. */
  const t = (k, huecos) => (window.CASAL && window.CASAL.t ? window.CASAL.t(k, huecos) : k.replace(/\{(\w+)\}/g, (m, h) => (h in huecos ? huecos[h] : m)));   // sin comun.js (pruebas de Node): la clave, como t()
  function mesesLargos(temporada, idioma) {
    const f = new Intl.DateTimeFormat(idioma, { month: 'long', timeZone: 'UTC' });
    const minuscula = /^(?:es|fr)\b/i.test(idioma);
    const mes = (mmdd) => { const m = f.format(Date.UTC(2001, Number(mmdd.slice(0, 2)) - 1, 15)); return minuscula ? m.toLocaleLowerCase(idioma) : m; };
    return t('de {desde} a {hasta}', { desde: mes(temporada.desde), hasta: mes(temporada.hasta) });
  }

  // TEws_fecha_ini de Mr Plan: dd/mm/aaaa (§3.1); null si la clave no es una fecha
  const ddmmaaaa = (k) => (esFecha(k) ? k.split('-').reverse().join('/') : null);

  window.CASALfechas = {
    clave, deClave, mas, entre, esFecha, enTemporada,
    ventana, estadoDia, validarEstancia, leerParametros, abreOnline, lineaTipo, mesesLargos, ddmmaaaa,
  };
})();
