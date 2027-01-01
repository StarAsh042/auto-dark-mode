import { DEFAULTS, loadConfig, saveConfig, normalizeList, normalizeDarkTint } from '../shared/config';
import { HOST_RESULTS_KEY, normalizeHostResults, needsHostResultsMigration } from '../shared/hostResults';

const $ = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;

function sendHostMessage(msg: Record<string, unknown>): void {
    try {
        chrome.runtime.sendMessage(msg, (res) => {
            if (chrome.runtime.lastError || !res || res.ok !== true) {
                console.warn('[auto-dark-mode] host results operation failed',
                    (chrome.runtime.lastError && chrome.runtime.lastError.message) || (res && res.error) || 'no response');
            }
        });
    } catch (e) {
        console.warn('[auto-dark-mode] host results operation failed', e);
    }
}

function renderHosts(raw: unknown): void {
    const map = normalizeHostResults(raw, Date.now());
    const list = $('hostList');
    list.innerHTML = '';
    const entries = Object.entries(map).sort((a, b) => a[0].localeCompare(b[0]));
    if (!entries.length) {
        const li = document.createElement('li');
        li.className = 'empty';
        li.textContent = '尚无记录';
        list.appendChild(li);
        return;
    }
    entries.forEach(([host, record]) => {
        const li = document.createElement('li');
        const name = document.createElement('span');
        name.textContent = host;
        const badge = document.createElement('span');
        const isDark = record.result === 'dark';
        badge.className = 'badge ' + (isDark ? 'dark' : 'light');
        badge.textContent = isDark ? '暗色' : '浅色';
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'remove';
        btn.title = '删除记录';
        btn.textContent = '✕';
        btn.addEventListener('click', () => {
            sendHostMessage({ type: 'adm-remove-host-result', host });
        });
        li.append(name, badge, btn);
        list.appendChild(li);
    });
}

function loadHosts(): void {
    chrome.storage.local.get(HOST_RESULTS_KEY, (obj) => {
        const raw = (obj as Record<string, unknown>)[HOST_RESULTS_KEY];
        const normalized = normalizeHostResults(raw, Date.now());
        if (needsHostResultsMigration(raw, normalized)) {
            sendHostMessage({ type: 'adm-migrate-host-results' });
        }
        renderHosts(normalized);
    });
}

function renderTint(value: string): void {
    const input = $('darkTint') as HTMLInputElement;
    const tint = normalizeDarkTint(value);
    input.value = tint;
    $('darkTintValue').textContent = tint;
    const preview = document.querySelector('.tint-preview') as HTMLElement | null;
    if (preview) preview.style.background = tint;
}

(async function init() {
    const cfg = await loadConfig();
    ($('enabled') as HTMLInputElement).checked = cfg.enabled !== false;
    ($('skipWhenDark') as HTMLInputElement).checked = cfg.skipWhenDark !== false;
    ($('excludeList') as HTMLTextAreaElement).value = (cfg.excludeList || []).join('\n');
    renderTint(cfg.darkTint || DEFAULTS.darkTint);
    ($('darkTint') as HTMLInputElement).addEventListener('input', (e) => {
        renderTint((e.target as HTMLInputElement).value);
    });

    $('save').addEventListener('click', async () => {
        const darkTint = normalizeDarkTint(($('darkTint') as HTMLInputElement).value);
        renderTint(darkTint);
        await saveConfig({
            enabled: ($('enabled') as HTMLInputElement).checked,
            skipWhenDark: ($('skipWhenDark') as HTMLInputElement).checked,
            darkTint,
            excludeList: normalizeList(($('excludeList') as HTMLTextAreaElement).value)
        });
        ($('excludeList') as HTMLTextAreaElement).value = normalizeList(($('excludeList') as HTMLTextAreaElement).value).join('\n');
        $('saved').textContent = '已保存';
        setTimeout(() => { $('saved').textContent = ''; }, 2000);
    });

    chrome.storage.onChanged.addListener((changes, area) => {
        if (area === 'local' && changes[HOST_RESULTS_KEY]) {
            renderHosts(changes[HOST_RESULTS_KEY].newValue);
        }
    });
    loadHosts();
    $('clearHosts').addEventListener('click', () => {
        sendHostMessage({ type: 'adm-clear-host-results' });
    });
})();
