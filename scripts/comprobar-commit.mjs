/* Lo que mira el gancho .githooks/commit-msg (C-78.3 b): un commit es de
   código o «docs:», nunca de los dos. Misma regla que `verificar.mjs
   --publicar` (scripts/lib/documentos.mjs, ficheroFueraDeSitio): una sola copia.
   Uso: node scripts/comprobar-commit.mjs <fichero-del-mensaje>
   Los merges no se miran. Sale con 1 si el commit mezcla. */
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { ficherosFueraDeSitio } from './lib/documentos.mjs';

const git = (...a) => execFileSync('git', ['-c', 'core.quotePath=false', ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const tiene = (...a) => { try { git(...a); return true; } catch { return false; } };

const mensaje = fs.readFileSync(process.argv[2], 'utf8');
const asunto = (mensaje.split(/\r?\n/).find((l) => l.trim() && !l.startsWith('#')) || '').trim();
if (/^Merge\b/.test(asunto) || tiene('rev-parse', '-q', '--verify', 'MERGE_HEAD')) process.exit(0);

const ficheros = git('diff', '--cached', '--name-only', '--no-renames').split('\n').filter(Boolean);
const { esDocs, fuera } = ficherosFueraDeSitio(asunto.replace(/^(fixup|squash|amend)! /, ''), ficheros);
if (!fuera.length) process.exit(0);
console.error(`commit-msg: «${asunto}» ${esDocs ? 'es «docs:» y toca código' : 'no es «docs:» y toca documentos'}: ${fuera.join(', ')}`);
console.error(esDocs
  ? '  Saca esos ficheros de este commit (git restore --staged <fichero>) y haz otro de código.'
  : '  Saca esos documentos de este commit (git restore --staged <fichero>) y haz otro que empiece por «docs:».');
console.error('  (--no-verify se salta esta comprobación; C-78.)');
process.exit(1);
