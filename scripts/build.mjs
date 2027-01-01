import { build } from 'esbuild';
import { cpSync, mkdirSync, rmSync, statSync, readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DIST = path.join(ROOT, 'dist');

const ENTRIES = [
    { entry: 'src/background.ts', out: 'background.js' },
    { entry: 'src/content/index.ts', out: 'content.js' },
    { entry: 'src/options/index.ts', out: 'options.js' },
    { entry: 'src/popup/index.ts', out: 'popup.js' }
];

const STATIC_FILES = ['manifest.json', 'options.html', 'popup.html', 'theme.css', 'icons/icon16.png', 'icons/icon48.png', 'icons/icon128.png'];

export async function buildAll({ minify = true, logLevel = 'silent' } = {}) {
    rmSync(DIST, { recursive: true, force: true });
    mkdirSync(DIST, { recursive: true });
    for (const rel of STATIC_FILES) {
        const from = path.join(ROOT, rel);
        if (!existsSync(from)) throw new Error('missing static file: ' + rel);
        const to = path.join(DIST, rel);
        mkdirSync(path.dirname(to), { recursive: true });
        cpSync(from, to);
    }
    for (const { entry, out } of ENTRIES) {
        await build({
            entryPoints: [path.join(ROOT, entry)],
            outfile: path.join(DIST, out),
            bundle: true,
            platform: 'browser',
            format: 'iife',
            target: ['chrome105'],
            minify,
            sourcemap: false,
            legalComments: 'none',
            logLevel,
            write: true
        });
    }
    return DIST;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    await buildAll({ minify: true });
    const manifest = JSON.parse(readFileSync(path.join(DIST, 'manifest.json'), 'utf8'));
    console.log('built dist/ for version ' + manifest.version);
    for (const rel of ['background.js', 'content.js', 'options.js', 'popup.js']) {
        const p = path.join(DIST, rel);
        console.log('  ' + rel + ' ' + (existsSync(p) ? statSync(p).size : 'MISSING') + ' B');
    }
}
