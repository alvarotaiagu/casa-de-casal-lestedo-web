/* El servidor local de scripts/rendimiento.mjs (sin --origen): sirve la
   carpeta `raiz` como Pages (una carpeta sirve su index.html) y, si el
   navegador manda «gzip» en Accept-Encoding, comprime en gzip lo mismo que el
   bloque `compresion` de la spec 005 §3.3 (C-66.2 y C-59).
   Va aparte de rendimiento.mjs para poder probarlo sin navegador (C-66.7:
   el gzip de C-66.2 no se aplicaba por tres bytes 0x08 donde iba un \b, y
   ninguna prueba lo veía). La prueba está en scripts/pruebas-dominio.mjs.
   No va en scripts/lib/: esa carpeta no puede tocar la red (004 CA-33). */
import http from 'node:http';
import fs from 'node:fs';
import zlib from 'node:zlib';
import path from 'node:path';

export const TIPOS = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.avif': 'image/avif', '.woff2': 'font/woff2' };
export const COMPRIMIBLES = /^(text\/(html|css|javascript|plain)|application\/(javascript|json|xml)|image\/svg\+xml)\b/;
/* ¿Pide gzip esta cabecera Accept-Encoding? (p. ej. «gzip, deflate, br, zstd») */
export const aceptaGzip = (cabecera) => (cabecera || '').split(',').some((p) => {
  const [nombre, ...params] = p.trim().toLowerCase().split(';').map((x) => x.trim());
  if (nombre !== 'gzip' && nombre !== 'x-gzip') return false;
  const q = params.find((x) => x.startsWith('q='));
  return !q || parseFloat(q.slice(2)) > 0; // «gzip;q=0» es un rechazo
});

/* El fichero de `raiz` que sirve una ruta («/» → index.html, «entorno/» → entorno/index.html). */
export const ficheroDe = (raiz, ruta) => path.join(raiz, ...(ruta.endsWith('/') ? ruta + 'index.html' : ruta).split('/').filter(Boolean));

/* Un http.Server sin arrancar: quien lo usa hace listen() y close(). */
export function crearServidor(raiz) {
  return http.createServer((req, res) => {
    let f;
    try { f = ficheroDe(raiz, decodeURIComponent(req.url.split('?')[0])); } catch (e) { f = ''; }
    if (!(f === raiz || f.startsWith(raiz + path.sep)) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end('no'); return; }
    const tipo = TIPOS[path.extname(f)] || 'application/octet-stream';
    if (COMPRIMIBLES.test(tipo) && aceptaGzip(req.headers['accept-encoding'])) {
      res.writeHead(200, { 'Content-Type': tipo, 'Content-Encoding': 'gzip', 'Vary': 'Accept-Encoding' });
      fs.createReadStream(f).pipe(zlib.createGzip()).pipe(res);
      return;
    }
    res.writeHead(200, { 'Content-Type': tipo });
    fs.createReadStream(f).pipe(res);
  });
}
