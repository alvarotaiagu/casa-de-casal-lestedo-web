/* Inventario de fotos (D-029): en qué páginas sale cada foto de img/fotos/fotos.json.
   Uso: node construir.mjs && node scripts/fotos-repetidas.mjs [--json]
   Lee las páginas en castellano ya generadas (index.html, <slug>/index.html,
   404.html y confirmacion.html; en/ y fr/ llevan las mismas fotos) con las
   mismas reglas que construir.mjs (scripts/lib/fotos-unicas.mjs): sin las
   miniaturas de «Sigue leyendo» y con las fotos del plano. Dos nombres con la
   misma vista son la misma foto y salen juntos («a = b»).
   Saca:
     - cada foto con sus sitios; las repetidas, marcadas (construir.mjs falla
       con ellas salvo que tengan excepción);
     - las fotos de fotos.json que no sale en ninguna página (las de reserva).
   Sale con 1 si hay alguna repetida sin excepción. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fotosDePagina, inventario, grupos } from './lib/fotos-unicas.mjs';

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const FOTOS = new Map(JSON.parse(fs.readFileSync(path.join(RAIZ, 'img/fotos/fotos.json'), 'utf8')).map((f) => [f.nombre, f]));

const rels = ['index.html', '404.html', 'confirmacion.html',
  ...fs.readdirSync(path.join(RAIZ, 'paginas')).filter((f) => f.endsWith('.src.html')).map((f) => `${f.slice(0, -'.src.html'.length)}/index.html`)];
const paginas = rels.filter((r) => fs.existsSync(path.join(RAIZ, r))).map((r) => ({
  pagina: r.replace(/\/?index\.html$/, '') || 'portada',
  fotos: fotosDePagina(fs.readFileSync(path.join(RAIZ, r), 'utf8')),
}));
const inv = inventario(paginas, FOTOS);
const usadas = new Set(inv.flatMap((x) => x.fotos));
// una foto sin usar que es la misma que una usada (otro recorte) tampoco está libre
const g = grupos([...FOTOS.keys()], FOTOS);
const grupoUsado = new Set([...usadas].map((n) => g.get(n)));
const libres = [...FOTOS.keys()].filter((n) => !usadas.has(n)).map((n) => ({ foto: n, igualA: grupoUsado.has(g.get(n)) ? [...usadas].filter((u) => g.get(u) === g.get(n)) : [] }));
const malas = inv.filter((x) => x.repetida && !x.excepcion);

if (process.argv.includes('--json')) {
  process.stdout.write(JSON.stringify({ fotos: inv, sinUsar: libres }, null, 1) + '\n');
} else {
  console.log(`${inv.length} fotos en ${paginas.length} páginas · ${malas.length} repetidas${inv.some((x) => x.excepcion) ? ` · ${inv.filter((x) => x.excepcion).length} con excepción` : ''}\n`);
  for (const x of inv) {
    const marca = x.repetida ? (x.excepcion ? 'EXCEPCIÓN ' : 'REPETIDA  ') : '          ';
    const sitios = x.sitios.map((s) => `${s.pagina}${s.donde === 'html' ? '' : ' · ' + s.donde}${x.fotos.length > 1 ? ` [${s.foto}]` : ''}`).join(', ');
    console.log(`${marca}${x.fotos.join(' = ').padEnd(24)} ${sitios}`);
  }
  console.log(`\nSin usar (${libres.length}): ${libres.map((l) => l.foto + (l.igualA.length ? ` (= ${l.igualA.join(', ')}, no está libre)` : '')).join(', ') || 'ninguna'}`);
}
process.exit(malas.length ? 1 : 0);
