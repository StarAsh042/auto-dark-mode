import { build } from 'esbuild';
import { mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'tests', '.build');
const ENTRIES = [
    { entry: 'tests/entries/content.ts', out: 'content.js' },
    { entry: 'tests/entries/shared.ts', out: 'shared.js' }
];

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
for (const { entry, out } of ENTRIES) {
    await build({
        entryPoints: [path.join(ROOT, entry)],
        outfile: path.join(OUT, out),
        bundle: true,
        platform: 'browser',
        format: 'iife',
        target: ['chrome105'],
        minify: false,
        sourcemap: false,
        legalComments: 'none',
        logLevel: 'silent',
        write: true
    });
}
console.log('built tests/.build/ for test entries');
