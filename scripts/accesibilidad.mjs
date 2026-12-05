/* Pasada automática de accesibilidad con axe-core (P-43; repetible en la 005).
   Uso: node scripts/accesibilidad.mjs [--solo es|en|fr] [--paginas /,/tu-habitacion/] [--contraste]
   Recorre las páginas construidas (las «pagina» y «nueva» de datos/mapa-url.json,
   en castellano y en sus rutas de inglés y francés, más el 404) en escritorio
   (1280×800) y móvil (390×844), con el aviso de cookies cerrado y abierto, y
   pasa axe con las reglas wcag2a, wcag2aa, wcag21aa y wcag22aa. Agrupa los
   resultados por regla y por plantilla (no página a página) y deja el detalle en
   pruebas/accesibilidad.json (pruebas/ no va a git).
   --contraste: solo la regla color-contrast, con las cookies cerradas y sin lo
   que va fijo encima (cabecera, barra del móvil, aviso), que tapa los títulos al
   bajar y no deja a axe saber el fondo. Resuelve las «dudas» de la pasada
   normal; lo que siga en duda (texto sobre foto o sobre el dibujo del mapa) se
   mira a ojo. Escribe pruebas/contraste.json y pruebas/contraste.txt.
   axe-core no es dependencia de esta web: se inyecta con addScriptTag desde el
   node_modules de otra web de la carpeta (AXE, abajo). Si no está, se dice y sale.
   Reglas de Playwright (../CLAUDE.md): un navegador, cerrado en el finally;
   escala 1; movimiento reducido; el 3D del Pico no se pinta (Three.js cortado).
   Nada sale a Mr Plan, YouTube, Google Maps ni Open-Meteo: se corta o se simula. */
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { leerMapa } from './lib/mapa-url.mjs';
import { RE_MRPLAN } from './lib/mrplan.mjs';

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire('C:/Users/alvar/Desktop/WEBS NEGOCIOS/alvarotaiagu.github.io/');
const { chromium } = require('playwright');
const AXE = ['ayuntamiento-monesterio-web', 'ayuntamiento-montemolin-web', 'ayuntamiento-usagre-web']
  .map((w) => path.join(RAIZ, '..', w, 'node_modules', 'axe-core', 'axe.min.js')).find((f) => fs.existsSync(f));
if (!AXE) { console.error('No encuentro axe.min.js en ../ayuntamiento-*-web/node_modules/axe-core/'); process.exit(2); }

const arg = (n) => (process.argv.includes(n) ? process.argv[process.argv.indexOf(n) + 1] || '' : null);
const SOLO = arg('--solo');
const SOLO_PAG = arg('--paginas') ? new Set(arg('--paginas').split(',')) : null;
const CONTRASTE = process.argv.includes('--contraste');
const PUERTO = 8782;   // no choca con verificar.mjs (8781)

const servidor = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  let f = path.join(RAIZ, p);
  if (!(f === RAIZ || f.startsWith(RAIZ + path.sep))) { res.writeHead(403); res.end(); return; }
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
  const tipos = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml',
    '.webp': 'image/webp', '.avif': 'image/avif', '.jpg': 'image/jpeg', '.png': 'image/png', '.woff2': 'font/woff2', '.bin': 'application/octet-stream' };
  if (!fs.existsSync(f)) { res.writeHead(404, { 'Content-Type': tipos['.html'] }); fs.createReadStream(path.join(RAIZ, '404.html')).pipe(res); return; }
  res.writeHead(200, { 'Content-Type': tipos[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
await new Promise((r) => servidor.listen(PUERTO, r));
const BASE = `http://localhost:${PUERTO}`;

// páginas: [plantilla, idioma, ruta]
const paginas = [];
for (const e of leerMapa(RAIZ)) {
  if (e.accion !== 'pagina' && e.accion !== 'nueva') continue;
  const plantilla = e.ruta === '/' ? 'portada' : e.ruta.replace(/\//g, '') || e.ruta;
  for (const [idioma, ruta] of [['es', e.ruta], ['en', e.rutas.en], ['fr', e.rutas.fr]]) {
    const f = path.join(RAIZ, ruta, ruta.endsWith('/') ? 'index.html' : '');
    if (!fs.existsSync(f)) continue;
    if (SOLO && SOLO !== idioma) continue;
    if (SOLO_PAG && !SOLO_PAG.has(e.ruta)) continue;
    paginas.push({ plantilla, idioma, ruta });
  }
}
if (!SOLO_PAG && (!SOLO || SOLO === 'es')) paginas.push({ plantilla: '404', idioma: 'es', ruta: '/no-existe/' });

const VISTAS = { escritorio: { viewport: { width: 1280, height: 800 } }, movil: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } };
const TIEMPO = JSON.stringify({ current: { time: '2026-12-05T12:00', cloud_cover_low: 40, precipitation: 0 } });
const resultados = [];   // { plantilla, idioma, ruta, vista, cookies, violaciones: [{id, impact, help, nodos:[{target, resumen}]}], dudas: [...] }

const browser = await chromium.launch({ headless: true });
try {
  for (const [vista, op] of Object.entries(VISTAS)) {
    for (const cookies of CONTRASTE ? ['cerradas'] : ['cerradas', 'abiertas']) {
      const ctx = await browser.newContext({ ...op, deviceScaleFactor: 1, reducedMotion: 'reduce', locale: 'es-ES' });
      await ctx.route(/cdn\.jsdelivr\.net\/npm\/three@/, (r) => r.abort());
      await ctx.route((u) => { try { return RE_MRPLAN.test(new URL(u).hostname) || /google\.com\/maps|youtube|ytimg/.test(u); } catch (e) { return false; } }, (r) => r.abort());
      await ctx.route(/api\.open-meteo\.com/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: TIEMPO }));
      if (cookies === 'cerradas') await ctx.addInitScript(() => { try { localStorage.setItem('casal-cookies', 'si'); } catch (e) {} });
      else await ctx.addInitScript(() => { try { localStorage.removeItem('casal-cookies'); } catch (e) {} });
      const page = await ctx.newPage();
      for (const p of paginas) {
        try {
          await page.goto(BASE + p.ruta, { waitUntil: 'load', timeout: 30000 });
          await page.waitForFunction(() => { const c = document.getElementById('cortina'); return !c || getComputedStyle(c).display === 'none'; }, null, { timeout: 12000 }).catch(() => {});
          if (cookies === 'abiertas') await page.waitForFunction(() => { const c = document.getElementById('cookies'); return !c || !c.hidden; }, null, { timeout: 8000 }).catch(() => {});
          // bajar con la rueda para que entren las secciones que se revelan al verlas
          for (let i = 0; i < 300; i++) {
            await page.mouse.wheel(0, 700);
            await page.waitForTimeout(25);
            if (await page.evaluate(() => innerHeight + scrollY >= document.documentElement.scrollHeight - 4)) break;
          }
          await page.waitForTimeout(400);
          if (CONTRASTE) await page.addStyleTag({ content: '.cab, .barra, #cookies, .mando { visibility: hidden !important; }' });
          if (!(await page.evaluate(() => !!window.axe))) await page.addScriptTag({ path: AXE });
          const r = await page.evaluate(async (contraste) => {
            const runOnly = contraste ? { type: 'rule', values: ['color-contrast'] } : { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] };
            const res = await window.axe.run(document, { runOnly, resultTypes: ['violations', 'incomplete'] });
            const corta = (v) => ({ id: v.id, impact: v.impact, help: v.help, nodos: v.nodes.map((n) => ({ target: n.target.join(' '), resumen: (n.failureSummary || n.any.map((a) => a.message).join(' | ')).slice(0, 300), html: n.html.slice(0, 160) })) });
            return { violaciones: res.violations.map(corta), dudas: res.incomplete.map(corta) };
          }, CONTRASTE);
          resultados.push({ ...p, vista, cookies, ...r });
          process.stdout.write(`${r.violaciones.length ? 'X' : '.'}`);
        } catch (e) {
          resultados.push({ ...p, vista, cookies, error: e.message.split('\n')[0] });
          process.stdout.write('E');
        }
      }
      await ctx.close();
    }
  }
} finally {
  await browser.close();
  servidor.close();
}
console.log();

// agrupar por regla → plantilla, con idiomas/vistas/cookies donde sale
const porRegla = new Map();
for (const tipo of ['violaciones', 'dudas']) {
  for (const r of resultados) {
    for (const v of r[tipo] || []) {
      const k = tipo + '|' + v.id;
      if (!porRegla.has(k)) porRegla.set(k, { tipo, id: v.id, impact: v.impact, help: v.help, plantillas: new Map() });
      const g = porRegla.get(k);
      if (!g.plantillas.has(r.plantilla)) g.plantillas.set(r.plantilla, { donde: new Set(), nodos: new Map() });
      const pl = g.plantillas.get(r.plantilla);
      pl.donde.add(`${r.idioma}/${r.vista}/${r.cookies}`);
      for (const n of v.nodos) if (!pl.nodos.has(n.target)) pl.nodos.set(n.target, n);
    }
  }
}
const salida = [];
for (const g of [...porRegla.values()].sort((a, b) => a.tipo.localeCompare(b.tipo) || a.id.localeCompare(b.id))) {
  salida.push(`\n[${g.tipo === 'violaciones' ? 'FALLO' : 'DUDA'}] ${g.id} (${g.impact || '-'}) · ${g.help}`);
  for (const [pl, d] of g.plantillas) {
    salida.push(`  ${pl} · ${d.donde.size} combinaciones (${[...d.donde].slice(0, 4).join(', ')}${d.donde.size > 4 ? '…' : ''})`);
    for (const n of [...d.nodos.values()].slice(0, 6)) salida.push(`     ${n.target} → ${n.resumen.replace(/\s+/g, ' ').slice(0, 220)}`);
    if (d.nodos.size > 6) salida.push(`     … y ${d.nodos.size - 6} más`);
  }
}
const errores = resultados.filter((r) => r.error);
for (const e of errores) salida.push(`ERROR ${e.ruta} ${e.vista} ${e.cookies}: ${e.error}`);
const nV = resultados.filter((r) => (r.violaciones || []).length).length;
salida.push(`\n${resultados.length} pasadas (${paginas.length} páginas × 2 vistas × ${CONTRASTE ? 'cookies cerradas, solo contraste' : '2 estados de cookies'}); con fallos: ${nV}; errores: ${errores.length}`);
console.log(salida.join('\n'));
const NOMBRE = CONTRASTE ? 'contraste' : 'accesibilidad';
fs.mkdirSync(path.join(RAIZ, 'pruebas'), { recursive: true });
fs.writeFileSync(path.join(RAIZ, 'pruebas', NOMBRE + '.json'), JSON.stringify(resultados, null, 1));
fs.writeFileSync(path.join(RAIZ, 'pruebas', NOMBRE + '.txt'), salida.join('\n'));
process.exit(nV || errores.length ? 1 : 0);
