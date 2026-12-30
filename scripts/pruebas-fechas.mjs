/* Pruebas de js/fechas.js (spec 003 §3.2, §3.3.1, §9, PD-3, T04): las
   partes de Node de CA-2, CA-3, CA-12, CA-33 y CA-38.
   Se ejecutan desde scripts/pruebas-build.mjs (import './pruebas-fechas.mjs'),
   así que `node --test scripts/pruebas-build.mjs` también las corre.
   fechas.js se carga en un `vm` con un `window` vacío, como lo cargaría la
   página, y con un `casa` como el de §4. «Hoy» se pasa siempre a mano: no
   hace falta reloj. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const FECHAS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'js', 'fechas.js');

/* Carga fechas.js en un contexto nuevo. `window` es lo que ve el script
   (vacío, o con un CASAL.t de prueba). Devuelve window.CASALfechas. */
function cargar(window = {}) {
  const ctx = { window };
  vm.runInNewContext(fs.readFileSync(FECHAS, 'utf8'), ctx);
  return ctx.window.CASALfechas;
}
const F = cargar();
// lo que sale del vm tiene el Object de otro contexto: se compara en plano
const plano = (x) => JSON.parse(JSON.stringify(x));

/* El casa.json de §4 (solo lo que leen las reglas de fechas). `cambios` se
   mezcla encima, por bloque: { reservas: { cerrada: [...] } }. */
function casa(cambios = {}) {
  const base = {
    temporadas: {
      habitaciones: { desde: '04-01', hasta: '10-31', nota: 'Habitaciones con desayuno' },
      entera: { desde: '11-01', hasta: '03-31', nota: 'La casa grande entera, bajo petición', plazas: 22 },
    },
    reservas: { solo_anyo_en_curso: true, abre_online: null, cerrada: ['12-24', '12-25', '12-31'], noches_max: 90 },
  };
  for (const [k, v] of Object.entries(cambios)) {
    if (k === 'temporadas') for (const [t, x] of Object.entries(v)) base.temporadas[t] = { ...base.temporadas[t], ...x };
    else base[k] = { ...base[k], ...v };
  }
  return base;
}
const CASA = casa();
const TIPOS = {
  clasica: { nombre: 'Clásicas', singular: 'Clásica' },
  confort: { nombre: 'Confort', singular: 'Confort' },
  torre: { nombre: 'La Torre', singular: 'La Torre' },
  terraza: { nombre: 'Con terraza', singular: 'Con terraza' },
  familiar: { nombre: 'Pico Sacro', singular: 'Pico Sacro' },
};

/* ---------- CA-2 · la ventana ---------- */

test('003 CA-2 · hoy 2026-11-18: el 17 pasado; noviembre y diciembre elegibles salvo 24, 25 y 31; enero de 2027 fuera', () => {
  const hoy = '2026-11-18';
  assert.equal(F.estadoDia('2026-11-17', hoy, CASA), 'pasado');
  assert.equal(F.estadoDia('2026-11-01', hoy, CASA), 'pasado');
  assert.equal(F.estadoDia(hoy, hoy, CASA), 'entera', 'hoy se puede elegir (noviembre: la casa entera, bajo petición)');
  for (const k of ['2026-12-24', '2026-12-25', '2026-12-31']) assert.equal(F.estadoDia(k, hoy, CASA), 'cerrada', k);
  for (const k of ['2026-11-30', '2026-12-01', '2026-12-23', '2026-12-26', '2026-12-30']) assert.equal(F.estadoDia(k, hoy, CASA), 'entera', k);
  for (const k of ['2027-01-01', '2027-01-15', '2027-01-31', '2027-07-10']) assert.equal(F.estadoDia(k, hoy, CASA), 'fuera', k);
  assert.deepEqual(plano(F.ventana(hoy, CASA)), { desde: hoy, hasta: '2026-12-31', salidaMax: '2027-01-01', ultimoMes: '2027-11' }, 'hasta noviembre de 2027 se enseña, apagado (D-035)');
});

test('003 CA-2 · hoy 2027-01-02: el 10 de julio de 2027 se puede elegir', () => {
  const hoy = '2027-01-02';
  assert.equal(F.estadoDia('2027-07-10', hoy, CASA), 'libre');
  assert.equal(F.estadoDia('2027-01-01', hoy, CASA), 'pasado');
  assert.equal(F.estadoDia('2027-12-30', hoy, CASA), 'entera');
  assert.equal(F.estadoDia('2028-01-02', hoy, CASA), 'fuera');
  assert.equal(plano(F.validarEstancia('2027-07-10', 3, hoy, CASA)).ok, true);
});

test('003 CA-2 · con solo_anyo_en_curso: false, la ventana llega al final de este mes del año siguiente (D-036)', () => {
  const doce = casa({ reservas: { solo_anyo_en_curso: false } });
  assert.deepEqual(plano(F.ventana('2026-11-18', doce)), { desde: '2026-11-18', hasta: '2027-11-30', salidaMax: '2027-12-01', ultimoMes: '2027-11' });
  assert.equal(F.estadoDia('2027-01-15', '2026-11-18', doce), 'entera', 'enero ya se puede elegir');
  assert.equal(F.estadoDia('2027-10-31', '2026-11-18', doce), 'libre');
  assert.equal(F.estadoDia('2027-12-01', '2026-11-18', doce), 'fuera');
  assert.deepEqual(plano(F.ventana('2027-02-10', doce)), { desde: '2027-02-10', hasta: '2028-02-29', salidaMax: '2028-03-01', ultimoMes: '2028-02' }, 'año bisiesto');
  // lo que abrió Patricia el 30-12-2026: del 3 al 7 de abril de 2027
  assert.deepEqual(plano(F.validarEstancia('2027-04-03', 4, '2026-12-30', doce)), { ok: true, motivo: null, salida: '2027-04-07', entera: false, habitaciones: true });
  assert.equal(plano(F.ventana('2026-12-30', doce)).hasta, '2027-12-31', 'diciembre también cambia de año bien');
});

/* ---------- CA-3 · noches cerradas ---------- */

test('003 CA-3 · hoy 2026-12-01: 23→24 vale, 23→26 no (la noche del 24), y la llegada el 24, el 25 o el 31 no', () => {
  const hoy = '2026-12-01';
  assert.deepEqual(plano(F.validarEstancia('2026-12-23', 1, hoy, CASA)), { ok: true, motivo: null, salida: '2026-12-24', entera: true, habitaciones: false }, 'el día cerrado vale como salida');
  assert.deepEqual(plano(F.validarEstancia('2026-12-23', 3, hoy, CASA)), { ok: false, motivo: 'cerrada', noche: '2026-12-24' }, 'da la primera noche cerrada, para el mensaje');
  for (const k of ['2026-12-24', '2026-12-25', '2026-12-31']) {
    assert.equal(F.estadoDia(k, hoy, CASA), 'cerrada', k);
    assert.deepEqual(plano(F.validarEstancia(k, 1, hoy, CASA)), { ok: false, motivo: 'cerrada', noche: k }, `llegada el ${k}`);
  }
  assert.equal(plano(F.validarEstancia('2026-12-26', 4, hoy, CASA)).ok, true, 'del 26 al 30');
});

test('003 · la salida el 1 de enero vale si la noche del 31 no está cerrada; más allá, no', () => {
  const hoy = '2026-11-18';
  const abierta = casa({ reservas: { cerrada: ['12-24', '12-25'] } });
  assert.deepEqual(plano(F.validarEstancia('2026-12-31', 1, hoy, abierta)), { ok: true, motivo: null, salida: '2027-01-01', entera: true, habitaciones: false });
  assert.deepEqual(plano(F.validarEstancia('2026-12-30', 2, hoy, abierta)), { ok: true, motivo: null, salida: '2027-01-01', entera: true, habitaciones: false });
  assert.deepEqual(plano(F.validarEstancia('2026-12-31', 2, hoy, abierta)), { ok: false, motivo: 'fuera' }, 'la salida el 2 de enero');
  assert.deepEqual(plano(F.validarEstancia('2026-12-31', 1, hoy, CASA)), { ok: false, motivo: 'cerrada', noche: '2026-12-31' }, 'con la noche del 31 cerrada, no');
  assert.deepEqual(plano(F.validarEstancia('2027-01-01', 1, hoy, abierta)), { ok: false, motivo: 'fuera' }, 'llegar el 1 de enero, no');
});

/* ---------- CA-33 · entre temporadas ---------- */

test('003 CA-33 · hoy 2027-03-01: del 30 de marzo al 2 de abril vale y tiene noches de las dos temporadas', () => {
  const hoy = '2027-03-01';
  assert.deepEqual(plano(F.validarEstancia('2027-03-30', 3, hoy, CASA)), { ok: true, motivo: null, salida: '2027-04-02', entera: true, habitaciones: true });
  assert.equal(F.estadoDia('2027-03-30', hoy, CASA), 'entera');
  assert.equal(F.estadoDia('2027-03-31', hoy, CASA), 'entera');
  assert.equal(F.estadoDia('2027-04-01', hoy, CASA), 'libre');
  assert.deepEqual(plano(F.validarEstancia('2027-07-10', 3, hoy, CASA)), { ok: true, motivo: null, salida: '2027-07-13', entera: false, habitaciones: true }, 'julio: solo habitaciones');
  assert.equal(F.enTemporada('2027-01-15', CASA.temporadas.entera), true, 'la temporada entera cruza el año');
  assert.equal(F.enTemporada('2027-10-31', CASA.temporadas.entera), false);
});

/* ---------- CA-38 · tope de noches ---------- */

test('003 CA-38 · 91 noches con noches_max: 90 da «tope»; 90, no', () => {
  const doce = casa({ reservas: { solo_anyo_en_curso: false } });
  assert.deepEqual(plano(F.validarEstancia('2027-04-01', 91, '2027-03-01', doce)), { ok: false, motivo: 'tope', max: 90 });
  assert.equal(plano(F.validarEstancia('2027-04-01', 90, '2027-03-01', doce)).ok, true);
  assert.deepEqual(plano(F.validarEstancia('2026-11-20', 91, '2026-11-18', CASA)), { ok: false, motivo: 'tope', max: 90 }, 'el tope va antes que las noches cerradas y la ventana');
  assert.deepEqual(plano(F.validarEstancia('2027-04-01', 6, '2027-03-01', casa({ reservas: { noches_max: 5 } }))), { ok: false, motivo: 'tope', max: 5 }, 'el tope sale de casa.json');
});

test('003 · validarEstancia: formato y llegada pasada', () => {
  const hoy = '2027-03-01';
  for (const [llegada, noches] of [['2027-02-30', 2], ['2027-7-10', 2], ['10/07/2027', 2], [null, 2], ['2027-07-10', 0], ['2027-07-10', 2.5], ['2027-07-10', NaN], ['2027-07-10', '3']]) {
    assert.deepEqual(plano(F.validarEstancia(llegada, noches, hoy, CASA)), { ok: false, motivo: 'formato' }, `${llegada} · ${noches}`);
  }
  assert.deepEqual(plano(F.validarEstancia('2027-02-28', 2, hoy, CASA)), { ok: false, motivo: 'pasada' });
  assert.equal(plano(F.validarEstancia(hoy, 1, hoy, CASA)).ok, true, 'llegar hoy vale');
});

/* ---------- CA-12 · los parámetros de la URL ---------- */

test('003 CA-12 · leerParametros: con fechas y tipo válidos, los devuelve rehechos desde los datos', () => {
  const hoy = '2027-03-01';
  assert.deepEqual(plano(F.leerParametros('?llegada=2027-07-10&noches=3&tipo=torre', hoy, CASA, TIPOS)), { llegada: '2027-07-10', noches: 3, salida: '2027-07-13', tipo: 'torre', motivo: null });
  assert.deepEqual(plano(F.leerParametros('llegada=2027-07-10&noches=003', hoy, CASA, TIPOS)), { llegada: '2027-07-10', noches: 3, salida: '2027-07-13', tipo: null, motivo: null }, 'sin «?» y con ceros delante');
  assert.deepEqual(plano(F.leerParametros('', hoy, CASA, TIPOS)), { llegada: null, noches: null, salida: null, tipo: null, motivo: null });
  assert.deepEqual(plano(F.leerParametros('?tipo=clasica', hoy, CASA, TIPOS)), { llegada: null, noches: null, salida: null, tipo: 'clasica', motivo: null }, 'el tipo vale sin fechas');
  assert.equal(plano(F.leerParametros('?llegada=2027-07-10&noches=3&llegada=2027-08-01', hoy, CASA, TIPOS)).llegada, '2027-07-10', 'el primero, como URLSearchParams.get');
});

test('003 CA-12 · leerParametros: cada valor malo de la lista se ignora y zzq7x no sale en lo devuelto', () => {
  const hoy = '2027-03-01';
  const doce = casa({ reservas: { solo_anyo_en_curso: false } });          // ventana hasta el 31-03-2028
  const sinFechas = { llegada: null, noches: null, salida: null, tipo: null };
  const casos = [
    // [consulta, motivo, casa]
    ['?llegada=2027-02-30&noches=2', 'formato'],
    ['?llegada=2027-07-10&noches=0', 'formato'],
    ['?llegada=2027-07-10&noches=91', 'tope'],
    ['?llegada=2027-07-10&noches=abc', 'formato'],
    ['?llegada=2027-07-10&noches=2zzq7x', 'formato'],
    ['?llegada=2027-07-10&noches=1000', 'formato'],
    ['?llegada=2027-07-10&noches=-2', 'formato'],
    ['?llegada=2027-07-10&noches=3%20', 'formato'],
    ['?llegada=2027-07-10', 'formato'],
    ['?noches=3', 'formato'],
    ['?llegada=2027-07-10zzq7x&noches=3', 'formato'],
    ['?llegada=zzq7x&noches=3', 'formato'],
    ['?llegada=%3Cscript%3Ezzq7x%3C%2Fscript%3E&noches=3', 'formato'],
    ['?llegada=2027-07-10&noches=%E0%A4%A', 'formato'],                  // un % mal escrito: se queda como viene y no vale
    ['?llegada=2027-02-20&noches=3', 'pasada'],
    ['?llegada=2027-02-20&noches=zzq7x', 'pasada'],
    ['?llegada=2027-12-23&noches=3', 'cerrada'],
    ['?llegada=2028-01-10&noches=3', 'siguiente'],                        // la llegada del año siguiente: el aviso del 1 de enero (C-32.2)
    ['?llegada=2027-12-30&noches=5', 'siguiente', casa({ reservas: { cerrada: ['12-24', '12-25'] } })], // empieza este año y sale después del 1 de enero
    ['?llegada=2029-06-01&noches=3', 'fuera'],                            // dos años después: sin ese aviso
    ['?llegada=2028-04-10&noches=3', 'fuera', doce],                      // del año siguiente, pero sin solo_anyo_en_curso
    ['?llegada=2028-03-30&noches=3', 'fuera', doce],                      // la salida, más allá del último día + 1
  ];
  for (const [q, motivo, c = CASA] of casos) {
    for (const tipo of ['', '&tipo=zzq7x', '&tipo=%3Cscript%3E', '&tipo=__proto__', '&tipo=constructor', '&tipo=TORRE']) {
      const r = plano(F.leerParametros(q + tipo, hoy, c, TIPOS));
      assert.deepEqual(r, { ...sinFechas, motivo }, q + tipo);
      assert.ok(!JSON.stringify(r).includes('zzq7x'), `zzq7x en lo devuelto: ${q + tipo}`);
      assert.ok(!JSON.stringify(r).includes('<'), `< en lo devuelto: ${q + tipo}`);
    }
  }
  // la salida justo el día siguiente al último de la ventana, sí
  assert.equal(plano(F.leerParametros('?llegada=2028-03-30&noches=2', hoy, doce, TIPOS)).salida, '2028-04-01');
  // nada de la URL, ni siquiera con un tipo válido, se cuela en lo devuelto
  assert.deepEqual(plano(F.leerParametros('?llegada=2027-07-10&noches=3&tipo=torre&zzq7x=1&x=zzq7x', hoy, CASA, TIPOS)), { llegada: '2027-07-10', noches: 3, salida: '2027-07-13', tipo: 'torre', motivo: null });
  // un % mal escrito no deja pasar el segundo valor: el primero manda, como en URLSearchParams
  assert.equal(plano(F.leerParametros('?llegada=%ZZ&llegada=2027-07-10&noches=3', hoy, CASA, TIPOS)).llegada, null);
  assert.equal(plano(F.leerParametros('?llegada=2027-07-10&noches=%ZZ&noches=3', hoy, CASA, TIPOS)).noches, null);
  // con el tope mal puesto en los datos, falla cerrado
  assert.equal(plano(F.validarEstancia('2027-07-10', 3, hoy, casa({ reservas: { noches_max: undefined } }))).motivo, 'tope');
  // sin tipos cargados, el tipo se ignora
  assert.equal(plano(F.leerParametros('?tipo=torre', hoy, CASA, null)).tipo, null);
});

/* ---------- la línea del tipo (C-32.5): la misma en reserva.js y en mrplan.js ---------- */

test('003 CA-7 · lineaTipo: con noches de habitaciones, «elegido»; sin ellas, la temporada con el 1 de enero o abre_online', () => {
  // hoy 2027-03-01, una estancia de julio: «Has elegido…»
  assert.deepEqual(plano(F.lineaTipo({ llegada: '2027-07-10', noches: 3 }, '2027-03-01', CASA)), { caso: 'elegido' });
  // sin estancia, con habitaciones en la ventana que queda: «Has elegido…»
  assert.deepEqual(plano(F.lineaTipo(null, '2027-03-01', CASA)), { caso: 'elegido' });
  // hoy 2026-11-18, sin estancia: en lo que queda de 2026 no hay habitaciones → el aviso del 1 de enero de 2027
  assert.deepEqual(plano(F.lineaTipo(null, '2026-11-18', CASA)), { caso: 'temporada', abre: null, anyo: 2027 });
  // hoy 2027-03-01, una estancia de marzo: sin habitaciones en ella, pero sí en la ventana → sin año
  assert.deepEqual(plano(F.lineaTipo({ llegada: '2027-03-10', noches: 2 }, '2027-03-01', CASA)), { caso: 'temporada', abre: null, anyo: null });
  // la estancia que cruza al 1 de abril ya tiene una noche de habitaciones
  assert.deepEqual(plano(F.lineaTipo({ llegada: '2027-03-30', noches: 3 }, '2027-03-01', CASA)), { caso: 'elegido' });
  // con abre_online futuro, «Se abren a reserva el…» manda sobre el 1 de enero; pasado o mal escrito, no cuenta
  const conAbre = casa({ reservas: { abre_online: '2027-02-10' } });
  assert.deepEqual(plano(F.lineaTipo({ llegada: '2027-01-20', noches: 2 }, '2027-01-15', conAbre)), { caso: 'temporada', abre: '2027-02-10', anyo: null });
  assert.equal(F.abreOnline('2027-02-11', conAbre), null);
  assert.equal(F.abreOnline('2027-01-15', casa({ reservas: { abre_online: '2027-02-30' } })), null);
});

/* ---------- los meses de una temporada y el formato de Mr Plan ---------- */

test('003 · mesesLargos en es: «de abril a octubre» y «de noviembre a marzo»; con otros meses, otros; en inglés, el mes con mayúscula (CA-30) (con la 004)', () => {
  assert.equal(F.mesesLargos(CASA.temporadas.habitaciones, 'es'), 'de abril a octubre');
  assert.equal(F.mesesLargos(CASA.temporadas.entera, 'es'), 'de noviembre a marzo');
  assert.equal(F.mesesLargos({ desde: '05-01', hasta: '10-31' }, 'es'), 'de mayo a octubre');
  assert.equal(F.mesesLargos({ desde: '11-01', hasta: '04-30' }, 'es'), 'de noviembre a abril');
  // con window.CASAL.t (comun.js), la frase pasa por t() y la traduce el diccionario
  const visto = [];
  const conT = cargar({ CASAL: { t: (k, h) => { visto.push(k); return `from ${h.desde} to ${h.hasta}`; } } });
  // 004 PD-11: el mes en minúscula solo en castellano y en francés
  assert.equal(conT.mesesLargos(CASA.temporadas.habitaciones, 'en-GB'), 'from April to October');
  assert.equal(conT.mesesLargos(CASA.temporadas.habitaciones, 'fr'), 'from avril to octobre');
  assert.deepEqual(visto, ['de {desde} a {hasta}', 'de {desde} a {hasta}']);
});

test('003 · ddmmaaaa: TEws_fecha_ini en dd/mm/aaaa', () => {
  assert.equal(F.ddmmaaaa('2027-07-10'), '10/07/2027');
  assert.equal(F.ddmmaaaa('2027-02-30'), null);
  assert.equal(F.ddmmaaaa('zzq7x'), null);
});

test('003 · fechas.js no lee el reloj ni lleva textos ni fechas de casa.json escritas', () => {
  const src = fs.readFileSync(FECHAS, 'utf8');
  const codigo = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert.doesNotMatch(codigo, /Date\.now|new Date\(\)/, 'hoy llega como parámetro');
  assert.doesNotMatch(codigo, /['"`]\d{2}-\d{2}['"`]/, 'ninguna fecha MM-DD escrita');
  assert.doesNotMatch(codigo, /noches_max\s*[|?]{1,2}|\b90\b|\b22\b/, 'ni el tope ni las plazas');
  assert.match(codigo, /window\.CASALfechas = \{/);
  // fuera de t(), ningún texto: lo comprueba también CA-28 (scripts/cadenas.mjs)
});
