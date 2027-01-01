/* global chrome, window, document, location, getComputedStyle, createImageBitmap, OffscreenCanvas */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { buildAll, DIST } from './build.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(ROOT, 'artifacts', 'visual');
const VIEWPORT = { width: 960, height: 640, deviceScaleFactor: 1 };
const FIXTURE_URL = 'https://www.bilibili.com/';
const PIXEL_DIFF_THRESHOLD = 12;
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function findBrowser() {
    for (const key of ['BROWSER_PATH', 'CHROME_PATH', 'EDGE_PATH']) {
        const explicit = process.env[key];
        if (!explicit) continue;
        if (!fs.existsSync(explicit)) throw new Error(key + ' does not exist: ' + explicit);
        return explicit;
    }
    const candidates = [];
    if (process.platform === 'win32') {
        candidates.push(
            'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
            'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
            'C:/Program Files/Google/Chrome/Application/chrome.exe',
            'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'
        );
        if (process.env.LOCALAPPDATA) candidates.push(path.join(process.env.LOCALAPPDATA, 'Google/Chrome/Application/chrome.exe'));
    } else if (process.platform === 'darwin') {
        candidates.push(
            '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
            '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
            '/Applications/Chromium.app/Contents/MacOS/Chromium'
        );
    } else {
        candidates.push('/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge', '/usr/bin/microsoft-edge-stable');
    }
    const found = candidates.find((candidate) => fs.existsSync(candidate));
    if (!found) throw new Error('No Chromium browser found. Set BROWSER_PATH to Chrome/Edge/Chromium.');
    return found;
}

async function launchExtension() {
    const executablePath = findBrowser();
    const browser = await puppeteer.launch({
        executablePath,
        headless: true,
        defaultViewport: VIEWPORT,
        args: [
            '--no-sandbox', '--disable-gpu',
            '--disable-extensions-except=' + DIST,
            '--load-extension=' + DIST,
            '--force-device-scale-factor=1',
            '--force-color-profile=srgb',
            '--hide-scrollbars',
            '--disable-background-timer-throttling'
        ]
    });
    try {
        const worker = await browser.waitForTarget((t) => t.type() === 'service_worker' && t.url().startsWith('chrome-extension://'), { timeout: 20000 });
        return { browser, executablePath, extId: new URL(worker.url()).host };
    } catch (error) {
        await browser.close();
        throw error;
    }
}

async function createDecoder(browser) {
    const page = await browser.newPage();
    await page.goto('about:blank');
    return page;
}

async function decodeRegionStats(decoder, png, regions) {
    return decoder.evaluate(async (b64, wanted) => {
        const blob = await (await fetch('data:image/png;base64,' + b64)).blob();
        const bitmap = await createImageBitmap(blob);
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(bitmap, 0, 0);
        const sample = (rect) => {
            const data = ctx.getImageData(rect.x, rect.y, rect.width, rect.height).data;
            const sums = [0, 0, 0];
            const pixels = data.length / 4;
            for (let i = 0; i < data.length; i += 4) {
                sums[0] += data[i]; sums[1] += data[i + 1]; sums[2] += data[i + 2];
            }
            return { rgb: sums.map((sum) => Math.round((sum / pixels) * 100) / 100), pixels };
        };
        const out = { width: bitmap.width, height: bitmap.height, regions: {} };
        for (const [name, rect] of Object.entries(wanted)) out.regions[name] = sample(rect);
        return out;
    }, png.toString('base64'), regions);
}

async function decodeImageMean(decoder, png) {
    return decoder.evaluate(async (b64) => {
        const blob = await (await fetch('data:image/png;base64,' + b64)).blob();
        const bitmap = await createImageBitmap(blob);
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(bitmap, 0, 0);
        const data = ctx.getImageData(0, 0, bitmap.width, bitmap.height).data;
        const sums = [0, 0, 0];
        const pixels = data.length / 4;
        for (let i = 0; i < data.length; i += 4) {
            sums[0] += data[i]; sums[1] += data[i + 1]; sums[2] += data[i + 2];
        }
        return { width: bitmap.width, height: bitmap.height, rgb: sums.map((sum) => Math.round((sum / pixels) * 100) / 100) };
    }, png.toString('base64'));
}

async function comparePngs(decoder, pngA, pngB) {
    return decoder.evaluate(async (a, b, threshold) => {
        const load = async (b64) => {
            const blob = await (await fetch('data:image/png;base64,' + b64)).blob();
            const bitmap = await createImageBitmap(blob);
            const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            ctx.drawImage(bitmap, 0, 0);
            return ctx.getImageData(0, 0, bitmap.width, bitmap.height);
        };
        const A = await load(a);
        const B = await load(b);
        if (A.width !== B.width || A.height !== B.height) return { error: 'size-mismatch', a: [A.width, A.height], b: [B.width, B.height] };
        const pixels = A.width * A.height;
        let absSum = 0;
        let changedPixels = 0;
        for (let i = 0; i < A.data.length; i += 4) {
            const dr = Math.abs(A.data[i] - B.data[i]);
            const dg = Math.abs(A.data[i + 1] - B.data[i + 1]);
            const db = Math.abs(A.data[i + 2] - B.data[i + 2]);
            absSum += dr + dg + db;
            if (Math.max(dr, dg, db) > threshold) changedPixels++;
        }
        return {
            width: A.width, height: A.height,
            mae: Math.round((absSum / (pixels * 3)) * 1000) / 1000,
            diffFraction: Math.round((changedPixels / pixels) * 100000) / 100000,
            pixelThreshold: threshold
        };
    }, pngA.toString('base64'), pngB.toString('base64'), PIXEL_DIFF_THRESHOLD);
}

// Compare the enabled capture with the clipping-aware model of the intended compositing:
// A(clamp(B(pixel))) for an opaque media element under the default dark tint #1a1a1a.
// The browser clamps the intermediate reverse-filter output to [0,1] before the root invert;
// saturated colors therefore shift slightly, as documented in docs/audit/VISUAL-VERIFICATION.md.
async function compareFilteredPrediction(decoder, offPng, onPng) {
    return decoder.evaluate(async (offB64, onB64, threshold) => {
        const load = async (b64) => {
            const blob = await (await fetch('data:image/png;base64,' + b64)).blob();
            const bitmap = await createImageBitmap(blob);
            const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            ctx.drawImage(bitmap, 0, 0);
            return ctx.getImageData(0, 0, bitmap.width, bitmap.height);
        };
        const OFF = await load(offB64);
        const ON = await load(onB64);
        if (OFF.width !== ON.width || OFF.height !== ON.height) return { error: 'size-mismatch', a: [OFF.width, OFF.height], b: [ON.width, ON.height] };
        const A = [[0.283, -0.567, -0.567], [-0.567, 0.283, -0.567], [-0.567, -0.567, 0.283]];
        const B = [[0.3926, -0.7839, -0.7839], [-0.7839, 0.3926, -0.7839], [-0.7839, -0.7839, 0.3926]];
        const delta = 26 / 255 - 0.074;
        const offsetA = 0.925 + delta;
        const offsetB = 1.087 + 1.1752 * delta;
        const apply = (matrix, offset, input) => {
            const out = [0, 0, 0];
            for (let r = 0; r < 3; r++) {
                let value = offset;
                for (let c = 0; c < 3; c++) value += matrix[r][c] * input[c];
                out[r] = Math.min(1, Math.max(0, value));
            }
            return out;
        };
        const pixels = OFF.width * OFF.height;
        let absSum = 0;
        let changedPixels = 0;
        for (let i = 0; i < OFF.data.length; i += 4) {
            const original = [OFF.data[i] / 255, OFF.data[i + 1] / 255, OFF.data[i + 2] / 255];
            const expected = apply(A, offsetA, apply(B, offsetB, original));
            const dr = Math.abs(ON.data[i] - expected[0] * 255);
            const dg = Math.abs(ON.data[i + 1] - expected[1] * 255);
            const db = Math.abs(ON.data[i + 2] - expected[2] * 255);
            absSum += dr + dg + db;
            if (Math.max(dr, dg, db) > threshold) changedPixels++;
        }
        return {
            width: OFF.width, height: OFF.height,
            mae: Math.round((absSum / (pixels * 3)) * 1000) / 1000,
            diffFraction: Math.round((changedPixels / pixels) * 100000) / 100000,
            pixelThreshold: threshold
        };
    }, offPng.toString('base64'), onPng.toString('base64'), PIXEL_DIFF_THRESHOLD);
}

function luma(rgb) {
    return Math.round((0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) * 100) / 100;
}

function channelMae(actual, expected) {
    return Math.round(((Math.abs(actual[0] - expected[0]) + Math.abs(actual[1] - expected[1]) + Math.abs(actual[2] - expected[2])) / 3) * 100) / 100;
}

function fixtureSvgDataUri(fill) {
    const svg = "<svg xmlns='http://www.w3.org/2000/svg' width='120' height='120'><rect width='120' height='120' fill='" + fill + "'/></svg>";
    return 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64');
}
const FIXTURE_HTML = [
    '<!doctype html><html><head><meta charset="utf-8"><title>visual fixture</title><style>',
    'html, body { margin: 0; padding: 0; width: 100%; height: 100%; background: #ffffff; overflow: hidden; }',
    'main { position: relative; width: 100vw; height: 100vh; background: #ffffff; }',
    '.swatch, .img-icon, img.media { position: absolute; width: 120px; height: 120px; }',
    '.swatch { left: 40px; top: 40px; background: #ff0000; }',
    '.img-icon { left: 40px; top: 220px; background: #ff0000; }',
    '.img-icon.midtone { left: 220px; top: 220px; background: #ff8080; }',
    'img.media { left: 220px; top: 40px; display: block; }',
    'img.media.midtone { left: 400px; top: 40px; }',
    '</style></head><body><main>',
    '<div class="swatch"></div>',
    '<div class="img-icon" id="icon-pure"></div>',
    '<div class="img-icon midtone" id="icon-midtone"></div>',
    '<img class="media" id="media-pure" alt="known blue media" src="' + fixtureSvgDataUri('#0000ff') + '">',
    '<img class="media midtone" id="media-midtone" alt="known midtone blue media" src="' + fixtureSvgDataUri('#4d80e6') + '">',
    '</main></body></html>'
].join('');

const FIXTURE_REGIONS = {
    page: { x: 650, y: 300, width: 80, height: 80 },
    icon: { x: 80, y: 260, width: 40, height: 40 },
    iconMidtone: { x: 260, y: 260, width: 40, height: 40 },
    media: { x: 260, y: 80, width: 40, height: 40 },
    mediaMidtone: { x: 440, y: 80, width: 40, height: 40 },
    swatch: { x: 80, y: 80, width: 40, height: 40 }
};
// Pure primary colors clip in the intermediate reverse-filter output before the root invert filter.
// These references are the measured output of the intended A(clamp(B(x))) pipeline; a missing
// reverse rule yields root-only output (255,98,98) / (98,98,255), which is about 28 MAE away.
const CLIPPED_RED_REFERENCE = [218, 74, 74];
const CLIPPED_BLUE_REFERENCE = [74, 74, 218];
const MIDTONE_ICON_EXPECTED = [255, 128, 128];
const MIDTONE_MEDIA_EXPECTED = [77, 128, 230];
const MAX_COLOR_MAE = 8;
const MAX_CLIPPED_REFERENCE_MAE = 12;
const MAX_DARK_LUMA = 80;

async function runFixture({ browser, executablePath }) {
    fs.mkdirSync(OUT_DIR, { recursive: true });
    const decoder = await createDecoder(browser);
    const page = await browser.newPage();
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(String(error && error.message ? error.message : error)));
    await page.setViewport(VIEWPORT);
    await page.setRequestInterception(true);
    page.on('request', (request) => {
        try {
            const url = new URL(request.url());
            if (url.hostname === 'www.bilibili.com') {
                if (request.isNavigationRequest() && request.frame() === page.mainFrame() && url.pathname === '/') {
                    request.respond({ status: 200, contentType: 'text/html; charset=utf-8', body: FIXTURE_HTML });
                } else {
                    request.respond({ status: 204, body: '' });
                }
            } else {
                request.abort();
            }
        } catch (error) {
            pageErrors.push('request handler: ' + String(error));
        }
    });
    try {
        await page.goto(FIXTURE_URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
        await page.waitForFunction(() => !!document.getElementById('auto-dark-mode-style') && !!document.getElementById('auto-dark-mode-svg'), { timeout: 15000 });
        await page.waitForFunction(() => !document.getElementById('adm-gate'), { timeout: 5000 }).catch(() => {});
        await delay(400);
        const state = await page.evaluate(() => ({
            url: location.href,
            style: !!document.getElementById('auto-dark-mode-style'),
            svg: !!document.getElementById('auto-dark-mode-svg'),
            gate: !!document.getElementById('adm-gate'),
            htmlFilter: getComputedStyle(document.documentElement).filter,
            swatchFilter: getComputedStyle(document.querySelector('.swatch')).filter,
            iconFilter: getComputedStyle(document.getElementById('icon-pure')).filter,
            iconMidtoneFilter: getComputedStyle(document.getElementById('icon-midtone')).filter,
            mediaFilter: getComputedStyle(document.getElementById('media-pure')).filter,
            mediaMidtoneFilter: getComputedStyle(document.getElementById('media-midtone')).filter,
            swatchClass: document.querySelector('.swatch').className,
            iconClass: document.getElementById('icon-pure').className,
            iconMidtoneClass: document.getElementById('icon-midtone').className,
            mediaClass: document.getElementById('media-pure').className,
            mediaMidtoneClass: document.getElementById('media-midtone').className
        }));
        const png = await page.screenshot({ type: 'png', clip: { x: 0, y: 0, width: VIEWPORT.width, height: VIEWPORT.height } });
        const pngPath = path.join(OUT_DIR, 'fixture-on.png');
        fs.writeFileSync(pngPath, png);
        const decoded = await decodeRegionStats(decoder, png, FIXTURE_REGIONS);
        const pageRgb = decoded.regions.page.rgb;
        const iconRgb = decoded.regions.icon.rgb;
        const iconMidtoneRgb = decoded.regions.iconMidtone.rgb;
        const mediaRgb = decoded.regions.media.rgb;
        const mediaMidtoneRgb = decoded.regions.mediaMidtone.rgb;
        const swatchRgb = decoded.regions.swatch.rgb;
        const iconMidtoneMae = channelMae(iconMidtoneRgb, MIDTONE_ICON_EXPECTED);
        const mediaMidtoneMae = channelMae(mediaMidtoneRgb, MIDTONE_MEDIA_EXPECTED);
        const iconClippedMae = channelMae(iconRgb, CLIPPED_RED_REFERENCE);
        const mediaClippedMae = channelMae(mediaRgb, CLIPPED_BLUE_REFERENCE);
        const assertions = {
            darkPage: {
                expectedTint: [26, 26, 26], rgb: pageRgb, luma: luma(pageRgb), maxLuma: MAX_DARK_LUMA,
                ok: luma(pageRgb) <= MAX_DARK_LUMA
            },
            iconExemptionPureReference: {
                selector: '.img-icon', input: [255, 0, 0],
                note: 'pure primary clips in the intermediate reverse filter; compare to the intended A(clamp(B(x))) reference',
                reference: CLIPPED_RED_REFERENCE, rgb: iconRgb,
                referenceMae: iconClippedMae, maxReferenceMae: MAX_CLIPPED_REFERENCE_MAE,
                dominantRed: iconRgb[0] > iconRgb[1] + 80 && iconRgb[0] > iconRgb[2] + 80,
                ok: iconClippedMae <= MAX_CLIPPED_REFERENCE_MAE && iconRgb[0] > iconRgb[1] + 80 && iconRgb[0] > iconRgb[2] + 80
            },
            iconExemptionMidtone: {
                selector: '.img-icon.midtone', input: MIDTONE_ICON_EXPECTED, expected: MIDTONE_ICON_EXPECTED, rgb: iconMidtoneRgb,
                channelMae: iconMidtoneMae, maxChannelMae: MAX_COLOR_MAE,
                ok: iconMidtoneMae <= MAX_COLOR_MAE
            },
            mediaPureReference: {
                selector: 'img.media', input: [0, 0, 255],
                note: 'pure primary clips in the intermediate reverse filter; compare to the intended A(clamp(B(x))) reference',
                reference: CLIPPED_BLUE_REFERENCE, rgb: mediaRgb,
                referenceMae: mediaClippedMae, maxReferenceMae: MAX_CLIPPED_REFERENCE_MAE,
                dominantBlue: mediaRgb[2] > mediaRgb[0] + 80 && mediaRgb[2] > mediaRgb[1] + 80,
                ok: mediaClippedMae <= MAX_CLIPPED_REFERENCE_MAE && mediaRgb[2] > mediaRgb[0] + 80 && mediaRgb[2] > mediaRgb[1] + 80
            },
            mediaMidtonePreserved: {
                selector: 'img.media.midtone', input: MIDTONE_MEDIA_EXPECTED, expected: MIDTONE_MEDIA_EXPECTED, rgb: mediaMidtoneRgb,
                channelMae: mediaMidtoneMae, maxChannelMae: MAX_COLOR_MAE,
                ok: mediaMidtoneMae <= MAX_COLOR_MAE
            },
            plainSwatch: { rgb: swatchRgb }
        };
        const hasReverse = (value) => typeof value === 'string' && value.includes('adm-reverse-filter');
        const stateOk = state.style && state.svg && !state.gate && state.htmlFilter && state.htmlFilter !== 'none' &&
            hasReverse(state.iconFilter) && hasReverse(state.iconMidtoneFilter) &&
            hasReverse(state.mediaFilter) && hasReverse(state.mediaMidtoneFilter);
        const report = {
            mode: 'fixture', gate: true,
            browser: { executablePath, version: await browser.version() },
            checkedAt: new Date().toISOString(),
            state, assertions,
            thresholds: { maxColorMae: MAX_COLOR_MAE, maxClippedReferenceMae: MAX_CLIPPED_REFERENCE_MAE, maxDarkLuma: MAX_DARK_LUMA },
            pageErrors,
            artifacts: { screenshot: path.relative(ROOT, pngPath).replaceAll('\\', '/'), report: 'artifacts/visual/fixture-report.json' },
            ok: !!(stateOk && assertions.darkPage.ok && assertions.iconExemptionPureReference.ok &&
                assertions.iconExemptionMidtone.ok && assertions.mediaPureReference.ok &&
                assertions.mediaMidtonePreserved.ok && pageErrors.length === 0)
        };
        const reportPath = path.join(OUT_DIR, 'fixture-report.json');
        fs.writeFileSync(reportPath, JSON.stringify(report, null, 2) + '\n');
        console.log(JSON.stringify(report, null, 2));
        return report;
    } finally {
        await decoder.close().catch(() => {});
        await page.close().catch(() => {});
    }
}

const LIVE_TARGETS = [
    { name: 'bilibili-popular', url: 'https://www.bilibili.com/v/popular/all' },
    { name: 'sina', url: 'https://www.sina.com.cn/' },
    { name: 'bilibili', url: 'https://www.bilibili.com/' }
];
const LIVE_REQUIRED_PASSES = 2;
const LIVE_MAX_MEDIA_MAE = 6;
const LIVE_MAX_DIFF_FRACTION = 0.05;
const LIVE_STABLE_MAE = 2;
const LIVE_STABLE_DIFF_FRACTION = 0.03;
const LIVE_MAX_RECT_DRIFT = 2;

async function setExtensionEnabled(extPage, enabled) {
    await extPage.evaluate((value) => new Promise((resolve, reject) => {
        chrome.storage.local.set({ enabled: value }, () => {
            const error = chrome.runtime.lastError;
            if (error) reject(new Error(error.message));
            else resolve();
        });
    }), enabled);
    await delay(150);
}

async function listLiveCandidates(page) {
    return page.evaluate(() => {
        const viewportWidth = window.innerWidth;
        const viewportHeight = window.innerHeight;
        const out = [];
        const images = Array.from(document.querySelectorAll('img'));
        for (let index = 0; index < images.length; index++) {
            const img = images[index];
            const rect = img.getBoundingClientRect();
            const style = getComputedStyle(img);
            if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) < 0.5) continue;
            if (rect.width < 80 || rect.height < 60) continue;
            if (rect.left < 0 || rect.top < 0 || rect.right > viewportWidth || rect.bottom > viewportHeight) continue;
            if (!img.complete || img.naturalWidth === 0) continue;
            out.push({
                index, src: img.currentSrc || img.src || '',
                clip: { x: Math.round(rect.left), y: Math.round(rect.top), width: Math.round(rect.width), height: Math.round(rect.height) },
                natural: [img.naturalWidth, img.naturalHeight]
            });
        }
        return out;
    });
}

async function locateLiveCandidate(page, index, src) {
    return page.evaluate((wantedIndex, wantedSrc) => {
        const describe = (img, at) => {
            const rect = img.getBoundingClientRect();
            return { index: at, src: img.currentSrc || img.src || '', clip: { x: Math.round(rect.left), y: Math.round(rect.top), width: Math.round(rect.width), height: Math.round(rect.height) } };
        };
        const images = Array.from(document.querySelectorAll('img'));
        if (images[wantedIndex] && (images[wantedIndex].currentSrc || images[wantedIndex].src || '') === wantedSrc) return describe(images[wantedIndex], wantedIndex);
        for (let i = 0; i < images.length; i++) if ((images[i].currentSrc || images[i].src || '') === wantedSrc) return describe(images[i], i);
        return null;
    }, index, src);
}

function clipDelta(a, b) {
    return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y), Math.abs(a.width - b.width), Math.abs(a.height - b.height));
}

async function setLiveCandidateHidden(page, index, src, hidden) {
    return page.evaluate((wantedIndex, wantedSrc, shouldHide) => {
        const images = Array.from(document.querySelectorAll('img'));
        let img = images[wantedIndex];
        if (!img || (img.currentSrc || img.src || '') !== wantedSrc) {
            img = images.find((item) => (item.currentSrc || item.src || '') === wantedSrc);
        }
        if (!img) return false;
        if (shouldHide) {
            img.dataset.admProbePrevVisibility = img.style.getPropertyValue('visibility');
            img.dataset.admProbePrevPriority = img.style.getPropertyPriority('visibility');
            img.style.setProperty('visibility', 'hidden', 'important');
        } else {
            const previous = img.dataset.admProbePrevVisibility || '';
            const priority = img.dataset.admProbePrevPriority || '';
            if (previous) img.style.setProperty('visibility', previous, priority);
            else img.style.removeProperty('visibility');
            delete img.dataset.admProbePrevVisibility;
            delete img.dataset.admProbePrevPriority;
        }
        return true;
    }, index, src, hidden);
}

async function measureCandidateCoverage(decoder, imagePng, backgroundPng) {
    return decoder.evaluate(async (a, b, threshold) => {
        const load = async (b64) => {
            const blob = await (await fetch('data:image/png;base64,' + b64)).blob();
            const bitmap = await createImageBitmap(blob);
            const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            ctx.drawImage(bitmap, 0, 0);
            return ctx.getImageData(0, 0, bitmap.width, bitmap.height);
        };
        const A = await load(a);
        const B = await load(b);
        if (A.width !== B.width || A.height !== B.height) return { error: 'size-mismatch' };
        const pixels = A.width * A.height;
        let changed = 0;
        for (let i = 0; i < A.data.length; i += 4) {
            const delta = Math.max(Math.abs(A.data[i] - B.data[i]), Math.abs(A.data[i + 1] - B.data[i + 1]), Math.abs(A.data[i + 2] - B.data[i + 2]));
            if (delta > threshold) changed++;
        }
        return { coverage: Math.round((changed / pixels) * 100000) / 100000, pixelThreshold: threshold };
    }, imagePng.toString('base64'), backgroundPng.toString('base64'), PIXEL_DIFF_THRESHOLD);
}
const LIVE_MIN_OPAQUE_COVERAGE = 0.9;

async function captureLiveTarget(browser, decoder, extPage, page, target) {
    const slug = target.name;
    const result = {
        name: target.name, requestedUrl: target.url, finalUrl: target.url,
        status: 'inconclusive', notes: [], pageErrors: [], artifacts: {}
    };
    const onPageError = (error) => result.pageErrors.push(String(error && error.message ? error.message : error));
    page.on('pageerror', onPageError);
    try {
        await setExtensionEnabled(extPage, false);
        await page.goto(target.url, { waitUntil: 'domcontentloaded', timeout: 45000 });
        result.finalUrl = page.url();
        await delay(2500);
        const candidates = await listLiveCandidates(page);
        result.visibleCandidateCount = candidates.length;
        let chosen = null;
        let offPng = null;
        let bestBaseline = null;
        let bestCoverage = null;
        for (const candidate of candidates.slice(0, 10)) {
            if (candidate.clip.width < 80 || candidate.clip.height < 60) continue;
            const offA = await page.screenshot({ type: 'png', clip: candidate.clip });
            await delay(250);
            const offB = await page.screenshot({ type: 'png', clip: candidate.clip });
            const baseline = await comparePngs(decoder, offA, offB);
            if (!bestBaseline) bestBaseline = baseline;
            if (baseline.error || baseline.mae > LIVE_STABLE_MAE || baseline.diffFraction > LIVE_STABLE_DIFF_FRACTION) continue;
            // Transparent logos let the page background through; hiding the element reveals how much
            // of the clip is actually opaque media, which is what the filter-compositing model expects.
            const hidden = await setLiveCandidateHidden(page, candidate.index, candidate.src, true);
            if (!hidden) continue;
            const backgroundPng = await page.screenshot({ type: 'png', clip: candidate.clip });
            await setLiveCandidateHidden(page, candidate.index, candidate.src, false);
            const coverage = await measureCandidateCoverage(decoder, offB, backgroundPng);
            if (!bestCoverage) bestCoverage = { ...coverage, candidateIndex: candidate.index, src: candidate.src.slice(0, 180) };
            if (coverage.error || coverage.coverage < LIVE_MIN_OPAQUE_COVERAGE) continue;
            chosen = candidate;
            offPng = offB;
            result.baselineStability = baseline;
            result.opaqueCoverage = coverage.coverage;
            break;
        }
        if (!bestBaseline) result.baselineStability = null;
        if (!chosen) {
            result.notes.push('no stable fully opaque image at least 80x60 found');
            if (bestBaseline) result.firstBaseline = bestBaseline;
            if (bestCoverage) result.firstCoverage = bestCoverage;
            return result;
        }
        result.image = { index: chosen.index, src: chosen.src.slice(0, 180), natural: chosen.natural, clip: chosen.clip };
        const offClipPath = path.join(OUT_DIR, 'live-' + slug + '-off.png');
        const offFull = await page.screenshot({ type: 'png', clip: { x: 0, y: 0, width: VIEWPORT.width, height: VIEWPORT.height } });
        const offFullPath = path.join(OUT_DIR, 'live-' + slug + '-full-off.png');
        fs.writeFileSync(offClipPath, offPng);
        fs.writeFileSync(offFullPath, offFull);
        result.artifacts.offImage = path.relative(ROOT, offClipPath).replaceAll('\\', '/');
        result.artifacts.offPage = path.relative(ROOT, offFullPath).replaceAll('\\', '/');

        await setExtensionEnabled(extPage, true);
        let styleApplied = false;
        let onCandidate = null;
        let drift = null;
        for (let attempt = 1; attempt <= 2; attempt++) {
            result.toggleAttempts = attempt;
            if (attempt === 1) {
                await page.waitForFunction(() => !!document.getElementById('auto-dark-mode-style'), { timeout: 8000 }).catch(() => {});
                await page.waitForFunction(() => !document.getElementById('adm-gate'), { timeout: 3000 }).catch(() => {});
            } else {
                await delay(600);
            }
            await delay(500);
            styleApplied = await page.evaluate(() => !!document.getElementById('auto-dark-mode-style'));
            if (!styleApplied) {
                result.finalUrl = page.url();
                result.notes.push('content style not injected after enabling; page may be blocked, already dark or excluded');
                return result;
            }
            onCandidate = await locateLiveCandidate(page, chosen.index, chosen.src);
            if (!onCandidate) { drift = { reason: 'image-not-found' }; continue; }
            drift = { maxEdgeDeltaPx: clipDelta(chosen.clip, onCandidate.clip), offClip: chosen.clip, onClip: onCandidate.clip };
            if (drift.maxEdgeDeltaPx <= LIVE_MAX_RECT_DRIFT) break;
            if (attempt === 1) result.notes.push('image position drifted after enabling; retried once');
        }
        result.rectDrift = drift;
        if (!onCandidate || (drift && drift.maxEdgeDeltaPx > LIVE_MAX_RECT_DRIFT)) {
            result.notes.push('image position drifted beyond tolerance after retry');
            return result;
        }
        result.finalUrl = page.url();
        const onPng = await page.screenshot({ type: 'png', clip: chosen.clip });
        const onClipPath = path.join(OUT_DIR, 'live-' + slug + '-on.png');
        fs.writeFileSync(onClipPath, onPng);
        result.artifacts.onImage = path.relative(ROOT, onClipPath).replaceAll('\\', '/');
        const onFull = await page.screenshot({ type: 'png', clip: { x: 0, y: 0, width: VIEWPORT.width, height: VIEWPORT.height } });
        const onFullPath = path.join(OUT_DIR, 'live-' + slug + '-full-on.png');
        fs.writeFileSync(onFullPath, onFull);
        result.artifacts.onPage = path.relative(ROOT, onFullPath).replaceAll('\\', '/');
        const offMean = await decodeImageMean(decoder, offFull);
        const onMean = await decodeImageMean(decoder, onFull);
        const media = await compareFilteredPrediction(decoder, offPng, onPng);
        const lumaBefore = luma(offMean.rgb);
        const lumaAfter = luma(onMean.rgb);
        result.background = {
            offMeanRgb: offMean.rgb, onMeanRgb: onMean.rgb,
            offLuma: lumaBefore, onLuma: lumaAfter,
            lumaDelta: Math.round((lumaAfter - lumaBefore) * 100) / 100,
            darkened: lumaAfter <= lumaBefore - 3
        };
        result.mediaComparison = {
            model: 'A(clamp(B(pixel))) with default dark tint #1a1a1a',
            meanAbsError: media.mae, diffFraction: media.diffFraction, pixelThreshold: media.pixelThreshold,
            maxMae: LIVE_MAX_MEDIA_MAE, maxDiffFraction: LIVE_MAX_DIFF_FRACTION,
            preserved: !media.error && media.mae <= LIVE_MAX_MEDIA_MAE && media.diffFraction <= LIVE_MAX_DIFF_FRACTION
        };
        if (result.background.darkened && result.mediaComparison.preserved) result.status = 'pass';
        else {
            result.status = 'fail';
            result.notes.push(!result.background.darkened ? 'page background did not darken' : 'media pixels changed beyond tolerance');
        }
        return result;
    } catch (error) {
        result.status = 'inconclusive';
        result.notes.push('capture error: ' + String(error && error.message ? error.message : error));
        return result;
    } finally {
        page.off('pageerror', onPageError);
    }
}

async function runLive({ browser, executablePath, extId }) {
    fs.mkdirSync(OUT_DIR, { recursive: true });
    const decoder = await createDecoder(browser);
    const extPage = await browser.newPage();
    await extPage.goto('chrome-extension://' + extId + '/options.html', { waitUntil: 'domcontentloaded' });
    const page = await browser.newPage();
    await page.setViewport(VIEWPORT);
    const results = [];
    let passes = 0;
    try {
        await extPage.evaluate(() => new Promise((resolve) => chrome.storage.local.set({ enabled: false, hostResults: {} }, resolve)));
        for (const target of LIVE_TARGETS) {
            if (passes >= LIVE_REQUIRED_PASSES) break;
            const result = await captureLiveTarget(browser, decoder, extPage, page, target);
            results.push(result);
            if (result.status === 'pass') passes++;
            console.log('[visual:live] ' + target.name + ': ' + result.status + (result.notes.length ? ' (' + result.notes.join('; ') + ')' : ''));
        }
    } finally {
        await page.close().catch(() => {});
        await extPage.close().catch(() => {});
        await decoder.close().catch(() => {});
    }
    const report = {
        mode: 'live', gate: false,
        browser: { executablePath, version: await browser.version() },
        checkedAt: new Date().toISOString(),
        requiredPasses: LIVE_REQUIRED_PASSES, passes,
        thresholds: {
            maxMediaMae: LIVE_MAX_MEDIA_MAE, maxDiffFraction: LIVE_MAX_DIFF_FRACTION, pixelThreshold: PIXEL_DIFF_THRESHOLD,
            stableMae: LIVE_STABLE_MAE, stableDiffFraction: LIVE_STABLE_DIFF_FRACTION, maxRectDriftPx: LIVE_MAX_RECT_DRIFT,
            minOpaqueCoverage: LIVE_MIN_OPAQUE_COVERAGE
        },
        results,
        allPassed: passes >= LIVE_REQUIRED_PASSES && results.every((item) => item.status === 'pass'),
        report: 'artifacts/visual/live-report.json'
    };
    fs.writeFileSync(path.join(OUT_DIR, 'live-report.json'), JSON.stringify(report, null, 2) + '\n');
    console.log(JSON.stringify({ mode: report.mode, browser: report.browser, passes, requiredPasses: report.requiredPasses, allPassed: report.allPassed, results: results.map((r) => ({ name: r.name, finalUrl: r.finalUrl, status: r.status, notes: r.notes, background: r.background, mediaComparison: r.mediaComparison, rectDrift: r.rectDrift })) }, null, 2));
    return report;
}

async function main() {
    const mode = process.argv[2] || 'fixture';
    if (mode !== 'fixture' && mode !== 'live') {
        console.error('usage: node scripts/visual-check.mjs <fixture|live>');
        process.exitCode = 1;
        return;
    }
    await buildAll({ minify: true });
    const launched = await launchExtension();
    try {
        if (mode === 'fixture') {
            const report = await runFixture(launched);
            if (!report.ok) process.exitCode = 1;
        } else {
            await runLive(launched);
        }
    } finally {
        await launched.browser.close().catch(() => {});
    }
}

main().catch((error) => {
    console.error('visual check failed: ' + (error && error.stack ? error.stack : error));
    process.exitCode = 1;
});