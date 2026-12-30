/* ------------------------------------------------------------------
   Casa de Casal · reserva.js
   El calendario de fechas de la portada (spec 003 §3.2). Se eligen la
   llegada y la salida, y el botón lleva a /reserva-aqui/, donde el
   buscador de Mr Plan dice la disponibilidad y el precio. Aquí no hay
   ocupación, precios ni personas: la web no los sabe.
   - Las reglas de fechas (ventana, noches cerradas, tope, temporadas) son
     las de js/fechas.js (window.CASALfechas) con los datos de
     datos/casa.json: aquí no queda escrita ninguna fecha de temporada ni
     ninguna noche cerrada (C-05 a).
   - Todo texto, por t(); fechas y meses, con Intl en el idioma de la página.
   - En el navegador solo se guarda, al pulsar el botón con fechas, la marca
     de la sesión de §3.2 («ha aceptado cargar Mr Plan»), dentro de try.
     Lo que se elija en el aviso de cookies no cambia nada aquí.
   - window.CASALmotor (irMes, elegirTipo) lo usa main.js (los meses y el
     panel del dibujo); window.__motor es solo el gancho de las pruebas.
   Va después de comun.js y de fechas.js.
   ------------------------------------------------------------------ */
(function () {
  'use strict';
  const raiz = document.getElementById('motor');
  if (!raiz || !window.CASAL || !window.CASALfechas) return;
  const { t, mayus, idioma, RI, rutas } = window.CASAL;   // las rutas de página, en su idioma (spec 004 §3.6)
  const F = window.CASALfechas;
  // temporadas, noches cerradas y ventana: datos/casa.json; los tipos con su singular: habitaciones.json (los pone la construcción)
  const leerDatos = (id) => { try { return JSON.parse(document.getElementById(id).textContent); } catch (e) { return null; } };
  const CASA = leerDatos('datos-casa');
  if (!CASA || !CASA.reservas || !CASA.temporadas) return;
  const TIPOS = leerDatos('datos-tipos') || {};
  const T_ENTERA = CASA.temporadas.entera, T_HABS = CASA.temporadas.habitaciones, RESERVAS = CASA.reservas;

  /* ---------- fechas ---------- */
  const pad = (n) => String(n).padStart(2, '0');
  const hoy = F.clave(new Date());                 // el reloj del navegador, al cargar (§9 «Diciembre»)
  const V = F.ventana(hoy, CASA);
  const anyoSig = Number(hoy.slice(0, 4)) + 1;
  const fDia = new Intl.DateTimeFormat(idioma, { weekday: 'long', day: 'numeric', month: 'long' });
  const fCorta = new Intl.DateTimeFormat(idioma, { weekday: 'short', day: 'numeric', month: 'short' });
  const fFecha = new Intl.DateTimeFormat(idioma, { day: 'numeric', month: 'long' });
  const fMesAnno = new Intl.DateTimeFormat(idioma, { month: 'long', year: 'numeric' });
  const fMesCorto = new Intl.DateTimeFormat(idioma, { month: 'short', timeZone: 'UTC' });
  const larga = (k) => fDia.format(F.deClave(k));
  const corta = (k) => fCorta.format(F.deClave(k));
  const fecha = (k) => fFecha.format(F.deClave(k));
  // «abr–oct»: los meses de una temporada, sin el punto de la abreviatura
  const mesCorto = (mmdd) => fMesCorto.format(Date.UTC(2001, Number(mmdd.slice(0, 2)) - 1, 15)).replace(/\.$/, '');
  const meses = ({ desde, hasta }) => `${mesCorto(desde)}–${mesCorto(hasta)}`;
  // la inicial de cada día de la semana, de lunes a domingo
  const fSem = new Intl.DateTimeFormat(idioma, { weekday: 'narrow', timeZone: 'UTC' });
  const DSEM = Array.from({ length: 7 }, (x, i) => fSem.format(Date.UTC(2001, 0, 1 + i)));   // el 1-1-2001 fue lunes
  const nNoches = (n) => (n === 1 ? t('{n} noche', { n }) : t('{n} noches', { n }));
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

  // los meses, como un número (año × 12 + mes) para comparar y moverse
  const mesDe = (k) => Number(k.slice(0, 4)) * 12 + Number(k.slice(5, 7)) - 1;
  const minMes = mesDe(hoy), maxMes = mesDe(V.ultimoMes), ultimoAbierto = mesDe(V.hasta);
  // con solo el año en curso, los meses del año siguiente se ven apagados, con su aviso
  const avisoAnyo = () => t('Las fechas de {anyo} se abren a reserva el 1 de enero. Mientras, llama o escribe por WhatsApp al 698 148 323.', { anyo: anyoSig });

  // el día en que Patricia abre online la temporada de habitaciones, si aún no ha llegado (P-35)
  const abre = F.abreOnline(hoy, CASA);

  /* ---------- estado ---------- */
  const st = { y: Number(hoy.slice(0, 4)), m: Number(hoy.slice(5, 7)) - 1, ini: null, fin: null, tipo: null, msg: '' };
  const noches = () => (st.ini && st.fin ? F.entre(st.ini, st.fin) : 0);
  // las noches que ya se saben: las de la estancia o, con solo la llegada, la de la llegada
  const nochesSabidas = () => {
    if (!st.ini) return [];
    const n = noches() || 1, out = [];
    for (let i = 0, k = st.ini; i < n; i++, k = F.mas(k, 1)) out.push(k);
    return out;
  };
  const estancia = (k) => F.validarEstancia(st.ini, F.entre(st.ini, k), hoy, CASA);   // st.ini → k
  const eligiendoSalida = () => Boolean(st.ini && !st.fin);
  const tipoValido = (id) => typeof id === 'string' && Object.prototype.hasOwnProperty.call(TIPOS, id);

  // ¿se ven los dos meses? En el móvil solo el primero (estilos.css): entonces se llega también al último
  const dosMeses = () => { const ms = raiz.querySelectorAll('.motor__meses .mes'); return ms.length < 2 || ms[1].getClientRects().length > 0; };
  const maxNav = () => Math.max(minMes, dosMeses() ? maxMes - 1 : maxMes);

  /* ---------- pintar ---------- */
  // con solo el año en curso, ¿es un mes del año siguiente, que aún no se reserva?
  const sinAbrir = (y, m) => RESERVAS.solo_anyo_en_curso && y * 12 + m > ultimoAbierto;
  function mesHTML(y, m, conAviso) {
    const primero = new Date(y, m, 1, 12), dias = new Date(y, m + 1, 0, 12).getDate();
    const off = (primero.getDay() + 6) % 7;
    const nombre = fMesAnno.format(primero);
    let h = `<div class="mes"><h4 class="mes__tit">${mayus(nombre)}</h4><div class="dias" role="group" aria-label="${nombre}">`;
    h += DSEM.map((d) => `<span class="dsem" aria-hidden="true">${d}</span>`).join('');
    for (let i = 0; i < off; i++) h += '<span class="vacio"></span>';
    for (let d = 1; d <= dias; d++) {
      const k = `${y}-${pad(m + 1)}-${pad(d)}`;
      const e = F.estadoDia(k, hoy, CASA);
      // la etiqueta del día: la fecha y su estado, separados por comas
      const c = ['dia'], et = [larga(k)];
      let apagado = e === 'pasado' || e === 'fuera' || e === 'cerrada';
      if (e === 'pasado') c.push('pasado');
      else if (e === 'fuera') c.push('fuera');
      else if (e === 'cerrada') { c.push('cerrado'); et.push(t('cerrada')); }
      else if (e === 'entera') { c.push('entera'); et.push(t('bajo petición')); }
      // eligiendo la salida, un día cerrado o el siguiente al último de la ventana valen si las noches de antes valen (§3.2 «Elegir» 2 y 4)
      if (apagado && e !== 'pasado' && eligiendoSalida() && k > st.ini && estancia(k).ok) { apagado = false; c.push('solo-salida'); et.push(t('vale como salida')); }
      // la salida ya elegida en un día cerrado o fuera de la ventana sigue siendo un botón activo, no uno apagado
      else if (apagado && k === st.fin) apagado = false;
      if (k === st.ini) { c.push('ini'); et.push(t('llegada')); }
      if (k === st.fin) { c.push('fin'); et.push(t('salida')); }
      if (st.ini && st.fin && k > st.ini && k < st.fin) c.push('rango');
      h += `<button type="button" class="${c.join(' ')}" data-k="${k}" aria-label="${et.join(', ')}"${apagado ? ' aria-disabled="true" tabindex="-1"' : ''}${(k === st.ini || k === st.fin) ? ' aria-pressed="true"' : ''}>${d}</button>`;
    }
    h += '</div>';
    // un mes del año siguiente: apagado y con el aviso (§3.2 «Qué se ve» 2)
    if (conAviso) h += `<p class="mes__aviso">${avisoAnyo()}</p>`;
    return h + '</div>';
  }

  // los mensajes del panel, en el orden de §3.2
  function avisosHTML() {
    const a = [], p = (txt) => `<p>${txt}</p>`;
    const sabidas = nochesSabidas(), n = noches();
    if (!st.ini) a.push(p(t('Elige el día de llegada en el calendario.')));
    else if (!st.fin) a.push(p(t('Ahora, el día de salida.')));
    if (sabidas.some((k) => F.enTemporada(k, T_ENTERA))) {
      a.push(`<p class="motor__entera">${t('{meses}, online solo la Casa Pequena. La casa grande entera, para grupos de hasta {plazas}, se pide por teléfono o WhatsApp.', { meses: mayus(F.mesesLargos(T_ENTERA, idioma)), plazas: T_ENTERA.plazas })}`
        + ` <a class="enlace" href="https://wa.me/34698148323" target="_blank" rel="noopener">${t('Pedir la casa entera por WhatsApp')}<span class="vh">${t(' (se abre en otra pestaña)')}</span></a></p>`);
    }
    if (abre && sabidas.some((k) => F.enTemporada(k, T_HABS))) {
      a.push(p(t('Las habitaciones {meses} se abren a reserva el {fecha}. Mientras, por teléfono o WhatsApp.', { meses: F.mesesLargos(T_HABS, idioma), fecha: fecha(abre) })));
    }
    if (tipoValido(st.tipo)) {
      // la misma línea que /reserva-aqui/ (mrplan.js): el caso lo decide CASALfechas.lineaTipo (C-32.5);
      // sin estancia se mira lo que queda de ventana
      const tipo = esc(TIPOS[st.tipo].singular);
      const L = F.lineaTipo(n ? { llegada: st.ini, noches: n } : null, hoy, CASA);
      if (L.caso === 'temporada') {
        const frases = [t('{tipo} se reserva {meses}.', { tipo, meses: F.mesesLargos(T_HABS, idioma) })];
        if (L.abre) frases.push(t('Se abren a reserva el {fecha}.', { fecha: fecha(L.abre) }));
        else if (L.anyo) frases.push(t('Las fechas de {anyo} se abren a reserva el 1 de enero.', { anyo: L.anyo }));
        if (frases.length > 1) frases.push(t('Mientras, por teléfono o WhatsApp.'));
        a.push(p(frases.join(' ')));
      } else a.push(p(t('Has elegido {tipo}: al ver la disponibilidad, búscalo en la lista.', { tipo })));
    }
    a.push(`<p class="motor__fino">${t('Las personas y la habitación se eligen en el buscador.')}</p>`);
    return a.join('');
  }

  // el esqueleto se pinta una vez; después solo cambian sus partes (así el aria-live y los botones no se rehacen)
  raiz.innerHTML = `<div class="motor__in">
      <div class="motor__cal">
        <div class="motor__top"><h3>${t('Elige las fechas')}</h3>
          <span class="motor__modo" id="motor-modo"></span>
          <span class="motor__flechas"><button type="button" class="motor__nav" id="motor-prev" data-acc="prev" aria-label="${t('Mes anterior')}">‹</button>
          <button type="button" class="motor__nav" id="motor-next" data-acc="next" aria-label="${t('Mes siguiente')}">›</button></span></div>
        <div class="motor__meses" id="motor-meses"></div>
        <div class="motor__ley"><span><i class="l-est"></i>${t('Tu estancia')}</span><span><i class="l-cer"></i>${t('Cerrada')}</span><span><i class="l-entera"></i>${t('Bajo petición')}</span></div>
        <p class="motor__msg" id="motor-msg" aria-live="polite"></p>
      </div>
      <div class="motor__res">
        <h3>${t('Tu estancia')}</h3>
        <div id="motor-estancia"></div>
        <div class="motor__avisos" id="motor-avisos" aria-live="polite"></div>
        <p class="motor__nota" id="motor-nota">${t('Al pulsar, se abre el buscador de reservas de Mr Plan. Guarda datos en tu navegador y carga YouTube, que instala cookies para medir visitas y personalizar publicidad. <a class="enlace" href="{cookies}">Más información</a>', { cookies: RI + rutas.cookies })}</p>
        <button type="button" class="btn btn--oro" id="motor-ver" data-acc="ver" aria-describedby="motor-nota" aria-disabled="true">${t('Ver disponibilidad y precio')}</button>
      </div></div>`;
  const $ = (sel) => raiz.querySelector(sel);
  const el = { modo: $('#motor-modo'), prev: $('#motor-prev'), next: $('#motor-next'), meses: $('#motor-meses'), msg: $('#motor-msg'), estancia: $('#motor-estancia'), avisos: $('#motor-avisos'), ver: $('#motor-ver') };

  function navs() {
    const actual = st.y * 12 + st.m;
    el.prev.disabled = actual <= minMes;
    el.next.disabled = actual >= maxNav();
  }

  let avisosPintados = '';
  function pintar(foco) {
    const y2 = st.m === 11 ? st.y + 1 : st.y, m2 = (st.m + 1) % 12;
    // el rótulo de temporada, según el primer mes que se ve (§3.2 «Qué se ve» 5)
    const entera = F.enTemporada(`${st.y}-${pad(st.m + 1)}-15`, T_ENTERA);
    el.modo.classList.toggle('entera', entera);
    el.modo.textContent = entera ? t('Casa entera, bajo petición · {meses}', { meses: meses(T_ENTERA) }) : t('Habitaciones · {meses}', { meses: meses(T_HABS) });
    // el aviso, una sola vez: en el primero de los dos meses que aún no se reserva
    const a1 = sinAbrir(st.y, st.m), a2 = sinAbrir(y2, m2) && !a1;
    el.meses.innerHTML = mesHTML(st.y, st.m, a1) + mesHTML(y2, m2, a2);
    navs();
    el.msg.textContent = st.msg;
    const n = noches();
    el.estancia.innerHTML = `<div class="fechas"><div><small>${t('Llegada')}</small><b>${st.ini ? corta(st.ini) : '—'}</b></div><div><small>${t('Salida')}</small><b>${st.fin ? corta(st.fin) : '—'}</b></div></div>`
      + (n ? `<p class="motor__noches">${nNoches(n)}</p>` : '');
    // solo si cambian: el aria-live no vuelve a leer en voz alta lo mismo al mover de mes
    const av = avisosHTML();
    if (av !== avisosPintados) { el.avisos.innerHTML = av; avisosPintados = av; }
    el.ver.setAttribute('aria-disabled', String(!n));
    if (foco) { const x = raiz.querySelector(foco); if (x) x.focus({ preventScroll: true }); }
  }

  /* ---------- elegir ---------- */
  // por qué no vale una salida (los motivos de CASALfechas.validarEstancia)
  function motivo(v) {
    if (v.motivo === 'cerrada') return t('La casa está cerrada la noche del {fecha}: elige otra salida.', { fecha: fecha(v.noche) });
    if (v.motivo === 'tope') return t('Para más de {n} noches, escríbenos o llámanos.', { n: v.max });
    if (v.motivo === 'fuera') return RESERVAS.solo_anyo_en_curso ? avisoAnyo() : t('Ese mes aún no está abierto a reservas.');
    return '';
  }

  function elegirDia(k) {
    if (!st.ini || st.fin || k <= st.ini) {
      // la llegada (o empezar otra vez): solo un día elegible
      const e = F.estadoDia(k, hoy, CASA);
      if (e !== 'libre' && e !== 'entera') return;
      st.ini = k; st.fin = null; st.msg = '';
    } else {
      const v = estancia(k);
      st.msg = '';
      if (v.ok) st.fin = k;
      else st.msg = motivo(v);
    }
    pintar(`[data-k="${k}"]`);
  }

  function mover(d) {
    const actual = Math.min(Math.max(st.y * 12 + st.m + d, minMes), maxNav());
    st.y = Math.floor(actual / 12); st.m = actual % 12;
    pintar();
    // si la flecha pulsada se ha apagado (primer o último mes), el foco pasa a la otra
    const pulsada = d > 0 ? el.next : el.prev, otra = d > 0 ? el.prev : el.next;
    if (pulsada.disabled && document.activeElement === pulsada) otra.focus({ preventScroll: true });
  }

  function ver() {
    const n = noches();
    if (!n) {
      // sin fechas no navega: lo dice el aria-live del calendario
      st.msg = !st.ini ? t('Elige primero el día de llegada.') : t('Falta el día de salida.');
      el.msg.textContent = st.msg;
      return;
    }
    // pulsar con la nota delante es el consentimiento para cargar Mr Plan en esta sesión (§3.2); si falla, se sigue
    try { sessionStorage.setItem('cdc-mrplan', '1'); } catch (e) { /* sin sessionStorage, /reserva-aqui/ vuelve a pedir pulsar */ }
    const q = new URLSearchParams();
    q.set('llegada', st.ini);
    q.set('noches', String(n));
    if (tipoValido(st.tipo)) q.set('tipo', st.tipo);
    location.href = RI + rutas.reservas + '?' + q.toString() + '#buscador';   // la página de reservas de su idioma
  }

  raiz.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || !raiz.contains(b)) return;
    if (b.dataset.k) { if (b.getAttribute('aria-disabled') !== 'true') elegirDia(b.dataset.k); return; }
    const a = b.dataset.acc;
    if (a === 'prev') mover(-1);
    else if (a === 'next') mover(1);
    else if (a === 'ver') ver();
  });
  // al girar el móvil o cambiar el ancho, la flecha del último mes depende de si se ven uno o dos meses
  // y si el mes en pantalla ya no cabe (de uno a dos meses visibles), se recoloca en el último que cabe
  addEventListener('resize', () => {
    const tope = maxNav();
    if (st.y * 12 + st.m > tope) { st.y = Math.floor(tope / 12); st.m = tope % 12; pintar(); } else navs();
  }, { passive: true });

  /* ---------- desde fuera: «Ver fechas» de un tipo y los botones de los meses ---------- */
  // el panel del dibujo de la portada: el mismo «Has elegido…» que con ?tipo= (§3.8)
  function elegirTipo(id) {
    if (!tipoValido(id)) return;
    st.tipo = id; st.msg = '';
    pintar();
  }
  // los botones de los meses de «Dos casas en una»: llevan el calendario a ese mes (0-11), el próximo que venga.
  // El calendario va siempre a ese mes, aunque aún no se reserve (sale apagado): si se quedaba donde estaba, parecía roto (D-035).
  // Devuelve el aviso si ese mes aún no se reserva ('' si ya se puede): lo pinta main.js debajo de los botones,
  // porque el calendario queda más abajo y a veces fuera de la pantalla
  function irMes(m) {
    let y = Number(hoy.slice(0, 4));
    if (y * 12 + m < minMes) y++;
    const destino = y * 12 + m;
    const a = Math.min(destino, maxNav());
    st.y = Math.floor(a / 12); st.m = a % 12; st.msg = '';
    pintar();
    if (destino <= ultimoAbierto) return '';
    return RESERVAS.solo_anyo_en_curso ? avisoAnyo() : t('Ese mes aún no está abierto a reservas.');
  }

  // «Ver fechas» de /tu-habitacion/ llega con ?tipo=torre#reserva: solo se lee el tipo, validado por
  // CASALfechas.leerParametros contra datos-tipos (§3.3.1); nunca se pinta el texto de la URL.
  const params = F.leerParametros(location.search, hoy, CASA, TIPOS);
  if (params.tipo) st.tipo = params.tipo;
  pintar();

  window.CASALmotor = { elegirTipo, irMes };
  window.__motor = { st };
})();
