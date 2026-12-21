/* ------------------------------------------------------------------
   Casa de Casal · mrplan.js
   Carga el widget de Mr Plan, el sistema de reservas de Patricia (D-001),
   en dos modos según el contenedor que haya en la página (spec 003 §3.3,
   §3.4, PD-7):
   - buscador: #mrplan, en /reserva-aqui/. Con las fechas de la URL, si valen.
   - cesta:    #mrplan-cesta, en confirmacion.html: la cesta y el pago.
   El código de Mr Plan corre en esta página y trata datos personales y de
   pago. Por eso (§8, CA-18):
   - esta web solo mira si lo que pinta Mr Plan tiene texto, para saber si
     ha cargado. No lee campos, no escucha lo que pasa dentro y no toca nada
     de lo que pinta;
   - nada de la URL llega al HTML ni a un atributo sin pasar por
     CASALfechas.leerParametros, que solo devuelve valores validados. Los
     nodos se crean con createElement y textContent;
   - url_confirmacion sale de la propia dirección de la página, nunca de un
     parámetro.
   Mr Plan (y con él YouTube y sus cookies) no se carga hasta que el
   visitante lo pide: pulsa un botón con la nota de consentimiento delante o
   llega con la marca de la sesión (sessionStorage['cdc-mrplan']), que solo
   ponen esos botones. Nunca se llama a Mr Plan desde las pruebas (PD-8).
   Todo texto, por t(). Va después de comun.js y de fechas.js.
   ------------------------------------------------------------------ */
(function () {
  'use strict';
  const buscador = document.getElementById('mrplan');
  const cesta = document.getElementById('mrplan-cesta');
  const cont = buscador || cesta;
  if (!cont || !window.CASAL) return;
  const { t, RI, rutas } = window.CASAL;   // las rutas de página, en su idioma (spec 004 §3.6)
  const F = window.CASALfechas;
  const MARCA = 'cdc-mrplan';
  const TEL = 'tel:+34698148323', WA = 'https://wa.me/34698148323';
  const leerDatos = (id) => { try { return JSON.parse(document.getElementById(id).textContent); } catch (e) { return null; } };
  const MP = leerDatos('datos-mrplan');

  const el = (etiqueta, clase, texto) => {
    const x = document.createElement(etiqueta);
    if (clase) x.className = clase;
    if (texto !== undefined) x.textContent = texto;
    return x;
  };
  const enlace = (href, texto, fuera) => {
    const a = el('a', 'enlace', texto);
    a.setAttribute('href', href);
    if (fuera) {
      a.setAttribute('target', '_blank');
      a.setAttribute('rel', 'noopener');
      a.appendChild(el('span', 'vh', t(' (se abre en otra pestaña)')));
    }
    return a;
  };

  /* ---------- la marca de la sesión (CA-34: sin sessionStorage, se sigue) ---------- */
  const hayMarca = () => { try { return sessionStorage.getItem(MARCA) === '1'; } catch (e) { return false; } };
  const ponerMarca = () => { try { sessionStorage.setItem(MARCA, '1'); } catch (e) { /* sin sessionStorage, la página vuelve a pedir pulsar */ } };

  /* ---------- lo que va delante del widget: fechas, avisos, nota y botón ---------- */
  const zona = el('div', 'mrplan__zona');
  cont.parentNode.insertBefore(zona, cont);

  // los parámetros de la URL (§3.3.1): solo en el buscador, y solo lo que devuelve leerParametros
  const CASA = buscador ? leerDatos('datos-casa') : null;
  const TIPOS = (buscador && leerDatos('datos-tipos')) || {};
  const hoy = F ? F.clave(new Date()) : '';
  const SIN = { llegada: null, noches: null, salida: null, tipo: null, motivo: null };
  const conFechas = Boolean(F && CASA && CASA.reservas && CASA.temporadas);
  // unos datos rotos no tumban el módulo: se sigue sin fechas y el buscador carga igual (§9)
  let params = SIN;
  if (conFechas) { try { params = F.leerParametros(location.search, hoy, CASA, TIPOS); } catch (e) { params = SIN; } }
  const hayFechas = Boolean(params.llegada);

  if (buscador && conFechas) try {
    const idioma = window.CASAL.idioma;
    const fecha = (k) => new Intl.DateTimeFormat(idioma, { day: 'numeric', month: 'long' }).format(F.deClave(k));
    const fLarga = new Intl.DateTimeFormat(idioma, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    const larga = (k) => fLarga.format(F.deClave(k));
    const avisos = [];
    if (params.motivo === 'pasada') avisos.push(t('Esas fechas ya han pasado: elige otras.'));
    // el aviso del 1 de enero, solo con una llegada del año siguiente (§3.3.1, C-32.2); más allá, sin aviso
    if (params.motivo === 'siguiente') avisos.push(t('Las fechas de {anyo} se abren a reserva el 1 de enero. Mientras, llama o escribe por WhatsApp al 698 148 323.', { anyo: Number(hoy.slice(0, 4)) + 1 }));
    if (params.motivo === 'fuera' && !CASA.reservas.solo_anyo_en_curso) avisos.push(t('Ese mes aún no está abierto a reservas.'));
    for (const a of avisos) zona.appendChild(el('p', 'mrplan__aviso', a));

    if (hayFechas) {
      const n = params.noches;
      const linea = el('p', 'mrplan__fechas');
      const noches = n === 1 ? t('{n} noche', { n }) : t('{n} noches', { n });
      linea.textContent = t('Del {llegada} al {salida} · {noches}', { llegada: larga(params.llegada), salida: larga(params.salida), noches });
      linea.appendChild(document.createTextNode(' '));
      linea.appendChild(enlace(RI + '#reserva', t('Cambiar fechas')));
      zona.appendChild(linea);
      if (params.tipo && TIPOS[params.tipo]) {
        // la misma línea que el calendario de la portada (§3.2, reserva.js): el caso lo decide
        // CASALfechas.lineaTipo (C-32.5); con noches de habitaciones, «Has elegido…»; sin ellas,
        // cuándo se reserva, cuándo se abre y, si se dice, «Mientras…»
        const L = F.lineaTipo({ llegada: params.llegada, noches: n }, hoy, CASA);
        const tipo = TIPOS[params.tipo].singular;
        let texto;
        if (L.caso === 'temporada') {
          const frases = [t('{tipo} se reserva {meses}.', { tipo, meses: F.mesesLargos(CASA.temporadas.habitaciones, idioma) })];
          if (L.abre) frases.push(t('Se abren a reserva el {fecha}.', { fecha: fecha(L.abre) }));
          else if (L.anyo) frases.push(t('Las fechas de {anyo} se abren a reserva el 1 de enero.', { anyo: L.anyo }));
          if (frases.length > 1) frases.push(t('Mientras, por teléfono o WhatsApp.'));
          texto = frases.join(' ');
        } else texto = t('Has elegido {tipo}: al ver la disponibilidad, búscalo en la lista.', { tipo });
        zona.appendChild(el('p', 'mrplan__tipo', texto));
      }
    }
  } catch (e) { /* sin la línea de fechas: el botón y el buscador siguen */ }

  /* ---------- «Cargando…» y el mensaje de fallo ---------- */
  const estado = el('p', 'mrplan__estado');
  estado.setAttribute('role', 'status');
  estado.setAttribute('aria-live', 'polite');
  estado.tabIndex = -1;
  zona.appendChild(estado);

  let fallo = null;
  function mostrarFallo() {
    if (fallo) return;
    // se oculta sin vaciar: el script de Mr Plan puede seguir escribiendo en sus nodos (§3.3)
    cont.hidden = true;
    estado.textContent = '';
    fallo = el('div', 'mrplan__fallo');
    // en la cesta no se carga el buscador, sino tu reserva (C-32.4)
    const tit = el('h3', 'mrplan__fallo-tit', buscador ? t('El buscador de reservas no ha cargado.') : t('Tu reserva no ha cargado.'));
    tit.tabIndex = -1;
    fallo.appendChild(tit);
    fallo.appendChild(el('p', '', buscador
      ? t('Puede que lo bloquee una extensión del navegador o que Mr Plan no responda. Llámanos o escríbenos por WhatsApp al 698 148 323.')
      : t('Puede que una extensión del navegador bloquee Mr Plan o que Mr Plan no responda. Llámanos o escríbenos por WhatsApp al 698 148 323.')));
    if (cesta) fallo.appendChild(el('p', '', t('Si ya has pagado, te llegará el correo de confirmación; si no, llámanos.')));
    const fila = el('p', 'mrplan__fallo-fila');
    fila.appendChild(enlace(TEL, t('Llamar al 698 148 323')));
    fila.appendChild(document.createTextNode(' '));
    fila.appendChild(enlace(WA, t('Escribir por WhatsApp'), true));
    fallo.appendChild(fila);
    // recargar en la confirmación podría repetir un paso del pago: allí no hay «Probar otra vez»
    if (buscador) {
      const otra = el('button', 'btn btn--hueco-osc', t('Probar otra vez'));
      otra.setAttribute('type', 'button');
      otra.addEventListener('click', () => location.reload());
      fallo.appendChild(otra);
    }
    zona.appendChild(fallo);
    tit.focus();
  }
  // si el widget llega tarde: fuera el mensaje y el contenedor a la vista. El foco no se mueve,
  // salvo si estaba en el mensaje: entonces va al contenedor y no se pierde en <body> (C-32.1)
  function quitarFallo() {
    if (!fallo) return;
    const conFoco = fallo.contains(document.activeElement);
    fallo.remove();
    fallo = null;
    cont.hidden = false;
    if (conFoco) {
      cont.tabIndex = -1;
      cont.focus();
    }
  }

  /* ---------- cargar Mr Plan (una sola vez) ---------- */
  // ¿ha cargado? Solo se mira si el contenedor tiene texto (el widget o la cesta): se para en el
  // primer texto no vacío, sin contar el de un <script> o <style> en línea de Mr Plan (C-32.3)
  const tieneTexto = () => {
    const base = buscador ? cont.querySelector('.TEwsWidgetInc') : cont;
    if (!base) return false;
    const paseo = document.createTreeWalker(base, NodeFilter.SHOW_TEXT);
    for (let n = paseo.nextNode(); n; n = paseo.nextNode()) {
      const padre = n.parentNode && n.parentNode.nodeName;
      if (padre === 'SCRIPT' || padre === 'STYLE') continue;
      if (n.data.trim()) return true;
    }
    return false;
  };
  let cargado = false;
  function cargar() {
    if (cargado || !MP) return;
    cargado = true;
    // el texto, un poco después: una región aria-live que nace ya con texto no se anuncia (con 0 ms, algunos lectores tampoco)
    let esperando = true;
    setTimeout(() => { if (esperando && !fallo) estado.textContent = buscador ? t('Cargando el buscador…') : t('Cargando tu reserva…'); }, 150);
    const guion = document.createElement('script');
    if (buscador) {
      const B = MP.buscador;
      const idioma = (document.documentElement.getAttribute('lang') || 'es').slice(0, 2).toLowerCase();
      const idId = Object.prototype.hasOwnProperty.call(MP.idiomas, idioma) ? MP.idiomas[idioma] : MP.idiomas.es;
      const w = el('div', 'TEwsWidgetInc');
      w.setAttribute('id', B.id);
      for (const [k, v] of Object.entries(B.atributos)) w.setAttribute(k, v);
      // lo que cambia en cada visita (§3.3); las fechas, solo las ya validadas
      w.setAttribute('TEws_fecha_ini', hayFechas ? F.ddmmaaaa(params.llegada) : '');
      w.setAttribute('TEws_n_noches', String(hayFechas ? params.noches : MP.noches_por_defecto));
      w.setAttribute('TEws_autoload', hayFechas ? '1' : '0');
      w.setAttribute('TEws_id_idioma', String(idId));
      // dónde pinta Mr Plan los resultados al buscar: sin este atributo, BUSCAR falla con «Cannot set properties of null»
      w.setAttribute('TEwsResultadoCoreSearch', B.resultados);
      // la confirmacion.html del idioma de la página: la de la raíz en castellano (D-001, D-024)
      w.setAttribute('url_confirmacion', new URL(RI + rutas.confirmacion, location.href).href);
      const res = el('div');
      res.setAttribute('id', B.resultados);
      cont.appendChild(w);
      cont.appendChild(res);
      guion.src = B.script;
    } else {
      guion.src = MP.confirmacion.script;
    }
    guion.async = true;
    guion.onerror = mostrarFallo;
    cont.appendChild(guion);
    // «si llega tarde»: mientras no haya texto se sigue mirando, también después del mensaje
    const aviso = () => { if (tieneTexto()) { listo(); return true; } return false; };
    const vigia = new MutationObserver(aviso);
    let espera = 0;
    function listo() {
      vigia.disconnect();
      clearTimeout(espera);
      esperando = false;
      estado.textContent = '';
      quitarFallo();
    }
    vigia.observe(cont, { childList: true, subtree: true, characterData: true });
    espera = setTimeout(() => { if (!aviso()) mostrarFallo(); }, MP.espera_ms);
  }

  /* ---------- con la marca, a cargar; sin ella, la nota y el botón ---------- */
  if (!MP) { mostrarFallo(); return; }
  if (hayMarca()) { cargar(); return; }
  const pedir = el('div', 'mrplan__pedir');
  const nota = el('p', 'mrplan__nota');
  nota.setAttribute('id', 'mrplan-nota');
  // la misma nota, con el mismo texto, que junto al botón del calendario (§3.2); el enlace sale de la raíz de la web
  nota.innerHTML = t('Al pulsar, se abre el buscador de reservas de Mr Plan. Guarda datos en tu navegador y carga YouTube, que instala cookies para medir visitas y personalizar publicidad. <a class="enlace" href="{cookies}">Más información</a>', { cookies: RI + rutas.cookies });
  const boton = el('button', 'btn btn--oro', buscador ? (hayFechas ? t('Buscar estas fechas') : t('Abrir el buscador')) : t('Ver tu reserva'));
  boton.setAttribute('type', 'button');
  boton.setAttribute('aria-describedby', 'mrplan-nota');
  boton.addEventListener('click', () => {
    // pulsar con la nota delante es el consentimiento para esta sesión
    ponerMarca();
    pedir.remove();
    cargar();
    estado.focus({ preventScroll: true });
  });
  pedir.appendChild(nota);
  pedir.appendChild(boton);
  zona.appendChild(pedir);
})();
