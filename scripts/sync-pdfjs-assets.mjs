import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');
const srcBase = resolve(rootDir, 'node_modules/pdfjs-dist');
const outBase = resolve(rootDir, 'public/pdfjs');

const folders = ['cmaps', 'standard_fonts', 'iccs', 'wasm'];

if (!existsSync(srcBase)) {
  console.error('pdfjs-dist is not installed yet.');
  process.exit(1);
}

mkdirSync(outBase, { recursive: true });

for (const folder of folders) {
  const src = resolve(srcBase, folder);
  const dest = resolve(outBase, folder);
  if (existsSync(dest)) {
    rmSync(dest, { recursive: true, force: true });
  }
  if (existsSync(src)) {
    cpSync(src, dest, { recursive: true });
  }
}

console.log('Synced offline pdfjs-dist assets to public/pdfjs/');
