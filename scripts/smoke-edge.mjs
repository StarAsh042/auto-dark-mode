import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const EDGE = process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
if (!fs.existsSync(EDGE)) { console.log('SKIP: Edge not found at ' + EDGE); process.exit(0); }
if (!fs.existsSync(path.join(DIST, 'manifest.json'))) { console.error('dist/manifest.json missing; run npm run build first'); process.exit(1); }

const LIGHT = '<!doctype html><html><head><meta charset="utf-8"><title>light</title></head><body style="background:#ffffff;color:#111111;margin:0"><main style="width:100vw;height:100vh;background:#ffffff;color:#111111"><h1>light page</h1></main></body></html>';
const server = http.createServer((req, res) => { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(LIGHT); });
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;

let browser;
const report = { edge: EDGE, contentScript: false, stateFlow: null, options: false, popup: false, errors: [] };
try {
    browser = await puppeteer.launch({
        executablePath: EDGE,
        headless: true,
        args: ['--no-sandbox', '--disable-gpu', '--disable-extensions-except=' + DIST, '--load-extension=' + DIST]
    });
    const swTarget = await browser.waitForTarget((t) => t.type() === 'service_worker' && t.url().startsWith('chrome-extension://'), { timeout: 20000 });
    const extId = new URL(swTarget.url()).host;
    report.extensionId = extId;

    const options = await browser.newPage();
    options.on('pageerror', (e) => report.errors.push('options pageerror: ' + e.message));
    await options.goto('chrome-extension://' + extId + '/options.html', { waitUntil: 'load' });
    const baselineTabIds = await options.evaluate(() => new Promise((resolve) => {
        chrome.tabs.query({}, (tabs) => resolve(tabs.map((tab) => tab.id)));
    }));

    const page = await browser.newPage();
    page.on('pageerror', (e) => report.errors.push('pageerror: ' + e.message));
    await page.goto('http://127.0.0.1:' + port + '/', { waitUntil: 'load' });
    await page.waitForFunction(() => !!document.getElementById('auto-dark-mode-style'), { timeout: 10000 }).catch(() => {});
    report.contentScript = await page.evaluate(() => ({ style: !!document.getElementById('auto-dark-mode-style'), svg: !!document.getElementById('auto-dark-mode-svg'), htmlFilter: getComputedStyle(document.documentElement).filter }));

    const tabIds = await options.evaluate(() => new Promise((resolve) => {
        chrome.tabs.query({}, (tabs) => resolve(tabs.map((tab) => tab.id)));
    }));
    const httpTabId = tabIds.find((id) => !baselineTabIds.includes(id));
    const runState = (state) => options.evaluate(async (tabId, nextState) => {
        const runtimeReply = await new Promise((resolve) => {
            chrome.runtime.sendMessage({ type: 'adm-set-state', tabId, state: nextState }, resolve);
        });
        const tabReply = await new Promise((resolve) => {
            chrome.tabs.sendMessage(tabId, { type: 'adm-set-state', state: nextState }, resolve);
        });
        const stateReply = await new Promise((resolve) => {
            chrome.runtime.sendMessage({ type: 'adm-get-tab-state', tabId }, resolve);
        });
        const badge = await new Promise((resolve) => {
            chrome.action.getBadgeText({ tabId }, resolve);
        });
        return { runtimeReply, tabReply, stateReply, badge };
    }, httpTabId, state);
    const hasStyle = () => page.evaluate(() => !!document.getElementById('auto-dark-mode-style'));
    if (httpTabId === undefined) {
        report.stateFlow = { ok: false, error: 'new tab id not found' };
    } else {
        const off = { ...(await runState('off')), style: await hasStyle() };
        const on = { ...(await runState('on')), style: await hasStyle() };
        const auto = { ...(await runState('auto')), style: await hasStyle() };
        report.stateFlow = { ok: !!(off.runtimeReply && off.runtimeReply.ok && off.tabReply && off.tabReply.ok && !off.style && off.badge === 'OFF' && off.stateReply && off.stateReply.state === 'off' && on.runtimeReply && on.runtimeReply.ok && on.tabReply && on.tabReply.ok && on.style && on.badge === 'ON' && on.stateReply && on.stateReply.state === 'on' && auto.runtimeReply && auto.runtimeReply.ok && auto.tabReply && auto.tabReply.ok && auto.style && auto.badge === '' && auto.stateReply && auto.stateReply.state === 'auto'), off, on, auto };
    }

    await new Promise((r) => setTimeout(r, 500));
    report.options = await options.evaluate(() => ({ title: document.title, hasForm: !!document.getElementById('save'), darkTint: document.getElementById('darkTint') && document.getElementById('darkTint').value, background: getComputedStyle(document.body).backgroundColor }));

    const popup = await browser.newPage();
    popup.on('pageerror', (e) => report.errors.push('popup pageerror: ' + e.message));
    await popup.goto('chrome-extension://' + extId + '/popup.html', { waitUntil: 'load' });
    await new Promise((r) => setTimeout(r, 500));
    report.popup = await popup.evaluate(() => {
        const active = document.querySelector('.seg button.active');
        return { title: document.title, buttons: document.querySelectorAll('button').length, background: getComputedStyle(document.body).backgroundColor, activeBackground: active ? getComputedStyle(active).backgroundColor : '' };
    });

    report.theme = { optionsBackground: report.options.background, popupBackground: report.popup.background, popupActiveBackground: report.popup.activeBackground, ok: report.options.background === 'rgb(20, 22, 27)' && report.popup.background === 'rgb(20, 22, 27)' && report.popup.activeBackground === 'rgb(232, 176, 75)' };
    report.ok = !!(report.contentScript.style && report.contentScript.svg && report.stateFlow && report.stateFlow.ok && report.options.hasForm && report.popup.buttons > 0 && report.theme.ok && report.errors.length === 0);
    console.log(JSON.stringify(report, null, 2));
    if (!report.ok) process.exitCode = 1;
} catch (e) {
    report.launchError = String(e && e.message ? e.message : e);
    console.log(JSON.stringify(report, null, 2));
    process.exitCode = 1;
} finally {
    if (browser) await browser.close();
    server.close();
}
