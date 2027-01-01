import { buildAll, DIST, ROOT } from './build.mjs';
import { readFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { deflateRawSync } from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import yazl from 'yazl';

export const ZIP_BUDGET_BYTES = 81920;

function collectStrings(value, out) {
    if (typeof value === 'string') out.add(value);
    else if (Array.isArray(value)) value.forEach((v) => collectStrings(v, out));
    else if (value && typeof value === 'object') {
        if (Array.isArray(value.resources)) value.resources.forEach((r) => {
            if (typeof r === 'string' && !r.includes('*')) out.add(r);
        });
        Object.values(value).forEach((v) => collectStrings(v, out));
    }
}

export function collectReachable(manifest) {
    const files = new Set();
    if (manifest.background && manifest.background.service_worker) files.add(manifest.background.service_worker);
    if (manifest.action) {
        if (manifest.action.default_popup) files.add(manifest.action.default_popup);
        collectStrings(manifest.action.default_icon, files);
    }
    if (manifest.icons) collectStrings(manifest.icons, files);
    if (manifest.options_page) files.add(manifest.options_page);
    if (manifest.options_ui && manifest.options_ui.page) files.add(manifest.options_ui.page);
    for (const cs of manifest.content_scripts || []) {
        for (const f of cs.js || []) files.add(f);
        for (const f of cs.css || []) files.add(f);
    }
    for (const war of manifest.web_accessible_resources || []) {
        for (const r of war.resources || []) if (!r.includes('*')) files.add(r);
    }
    return [...files].sort();
}

function collectHtmlRefs(relHtml, files) {
    const abs = path.join(DIST, relHtml);
    if (!existsSync(abs)) return;
    const html = readFileSync(abs, 'utf8');
    const re = /(?:src|href)\s*=\s*["']([^"']+)["']/g;
    let m;
    while ((m = re.exec(html))) {
        const ref = m[1].trim();
        if (!ref || /^(?:[a-z]+:|\/\/|#)/i.test(ref)) continue;
        const rel = path.posix.normalize(path.posix.join(path.posix.dirname(relHtml), ref.split(/[?#]/)[0]));
        if (rel.startsWith('..')) continue;
        files.add(rel);
    }
}

function closeOverHtml(initial) {
    const files = new Set(initial);
    let prev = 0;
    while (files.size !== prev) {
        prev = files.size;
        for (const rel of [...files]) {
            if (rel.endsWith('.html')) collectHtmlRefs(rel, files);
        }
    }
    return [...files].sort();
}

function zipBuffer(entries) {
    return new Promise((resolve, reject) => {
        const zip = new yazl.ZipFile();
        for (const { abs, rel } of entries) zip.addFile(abs, rel, { compress: true });
        const chunks = [];
        zip.outputStream.on('data', (c) => chunks.push(c));
        zip.outputStream.on('error', reject);
        zip.outputStream.on('end', () => resolve(Buffer.concat(chunks)));
        zip.end();
    });
}

export async function pack() {
    await buildAll({ minify: true });
    const pkg = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    const manifest = JSON.parse(readFileSync(path.join(DIST, 'manifest.json'), 'utf8'));
    if (manifest.version !== pkg.version) {
        throw new Error('version mismatch: manifest ' + manifest.version + ' != package ' + pkg.version);
    }
    const files = closeOverHtml(collectReachable(manifest));
    const entries = [];
    let rawTotal = 0;
    let deflateTotal = 0;
    for (const rel of files) {
        const abs = path.join(DIST, rel);
        if (!existsSync(abs)) throw new Error('missing reachable file in dist: ' + rel);
        const buf = readFileSync(abs);
        entries.push({ abs, rel });
        rawTotal += buf.length;
        deflateTotal += deflateRawSync(buf, { level: 9 }).length;
    }
    const outDir = path.join(ROOT, 'artifacts');
    mkdirSync(outDir, { recursive: true });
    const zipName = 'auto-dark-mode-' + manifest.version + '.zip';
    const zipPath = path.join(outDir, zipName);
    const buf = await zipBuffer(entries);
    writeFileSync(zipPath, buf);
    console.log('packaged ' + zipName + ' (' + manifest.version + ', chrome >= ' + manifest.minimum_chrome_version + ')');
    console.log('files:');
    for (const { rel } of entries) {
        const b = readFileSync(path.join(DIST, rel));
        console.log('  ' + rel.padEnd(24) + String(b.length).padStart(7) + ' B raw  ' + String(deflateRawSync(b, { level: 9 }).length).padStart(6) + ' B deflate');
    }
    console.log('total raw ' + rawTotal + ' B, deflate ' + deflateTotal + ' B, zip ' + buf.length + ' B (budget ' + ZIP_BUDGET_BYTES + ' B)');
    if (buf.length > ZIP_BUDGET_BYTES) {
        throw new Error('zip ' + buf.length + ' B exceeds budget ' + ZIP_BUDGET_BYTES + ' B');
    }
    return { zipPath, zipBytes: buf.length, rawTotal, deflateTotal, files };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    try {
        await pack();
    } catch (e) {
        console.error('pack failed: ' + (e && e.message ? e.message : e));
        process.exitCode = 1;
    }
}
