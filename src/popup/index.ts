import { isTabState } from '../shared/types';
import type { TabState } from '../shared/types';
import { loadConfig, normalizeList, saveConfig } from '../shared/config';
import { getSiteExclusionState, hostnameFromUrl } from '../shared/site';
import type { SiteExclusionState } from '../shared/site';

const LABELS: Record<string, string> = {
    auto: '自动：暗色页面自动跳过',
    on: '本页强制开启夜间模式',
    off: '本页已关闭夜间模式'
};

function render(state: TabState): void {
    const status = document.getElementById('status');
    if (status) status.textContent = LABELS[state] || LABELS.auto;
    document.querySelectorAll<HTMLButtonElement>('.seg button').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.state === state);
    });
}

function send(msg: any, callback: (res: any) => void): void {
    chrome.runtime.sendMessage(msg, (res) => callback(res));
}

function exclusionToggle(): HTMLInputElement | null {
    return document.getElementById('exclude-toggle') as HTMLInputElement | null;
}

function setExclusionHint(text: string): void {
    const hint = document.getElementById('exclude-hint');
    if (hint) hint.textContent = text;
}

function renderExclusion(state: SiteExclusionState | null, emptyHint: string): void {
    const toggle = exclusionToggle();
    const siteEl = document.getElementById('exclude-site');
    if (!state || !state.site) {
        if (toggle) {
            toggle.checked = false;
            toggle.disabled = true;
        }
        if (siteEl) siteEl.textContent = '';
        setExclusionHint(emptyHint);
        return;
    }
    if (siteEl) siteEl.textContent = state.site;
    if (!toggle) return;
    if (state.exact) {
        toggle.checked = true;
        toggle.disabled = false;
        setExclusionHint('已排除 ' + state.site + ' 及其子域，点击可移除');
    } else if (state.excluded) {
        toggle.checked = true;
        toggle.disabled = true;
        setExclusionHint('当前页面已由 ' + state.entry + ' 排除，请在设置页管理');
    } else {
        toggle.checked = false;
        toggle.disabled = false;
        setExclusionHint('排除 ' + state.site + ' 及其子域');
    }
}

let currentHost = '';
let siteState: SiteExclusionState | null = null;
let savingExclusion = false;

async function onExclusionToggle(): Promise<void> {
    const toggle = exclusionToggle();
    if (!toggle || !currentHost || !siteState || savingExclusion) return;
    savingExclusion = true;
    const wantExcluded = toggle.checked;
    toggle.disabled = true;
    setExclusionHint('正在保存…');
    try {
        const cfg = await loadConfig();
        const list = normalizeList((Array.isArray(cfg.excludeList) ? cfg.excludeList : []).join('\n'));
        const site = siteState.site;
        const next = wantExcluded
            ? (list.includes(site) ? list : [...list, site])
            : list.filter((entry) => entry !== site);
        await saveConfig({ excludeList: next });
        siteState = getSiteExclusionState(currentHost, next);
    } catch (e) {
        savingExclusion = false;
        renderExclusion(siteState, '当前页面不支持排除');
        setExclusionHint('保存失败，请重试');
        return;
    }
    savingExclusion = false;
    renderExclusion(siteState, '当前页面不支持排除');
}

async function initExclusion(tab: chrome.tabs.Tab | null): Promise<void> {
    const toggle = exclusionToggle();
    if (!toggle) return;
    const hasUrl = Boolean(tab && typeof tab.url === 'string' && tab.url);
    const host = hasUrl ? hostnameFromUrl(tab && tab.url) : '';
    currentHost = host;
    if (!host) {
        renderExclusion(null, hasUrl ? '当前页面不支持排除' : '无法读取当前网址');
        return;
    }
    setExclusionHint('正在读取排除设置…');
    try {
        const cfg = await loadConfig();
        const list = normalizeList((Array.isArray(cfg.excludeList) ? cfg.excludeList : []).join('\n'));
        siteState = getSiteExclusionState(host, list);
        renderExclusion(siteState, '当前页面不支持排除');
        toggle.addEventListener('change', () => { void onExclusionToggle(); });
    } catch (e) {
        renderExclusion(null, '无法读取排除设置');
    }
}

(async function init() {
    let tab: chrome.tabs.Tab | null = null;
    try {
        const tabs = await new Promise<chrome.tabs.Tab[]>((resolve) => chrome.tabs.query({ active: true, currentWindow: true }, resolve));
        tab = tabs[0] || null;
    } catch (e) {
        /* ignore */
    }

    const rawTabId = tab && tab.id != null ? tab.id : null;
    if (rawTabId == null) {
        const status = document.getElementById('status');
        if (status) status.textContent = '无法获取当前标签页';
    } else {
        const tabId: number = rawTabId;
        send({ type: 'adm-get-tab-state', tabId }, (res) => {
            render(isTabState(res && res.state) ? res.state : 'auto');
        });

        document.querySelectorAll<HTMLButtonElement>('.seg button').forEach((btn) => {
            btn.addEventListener('click', () => {
                const state = btn.dataset.state;
                if (!isTabState(state)) return;
                send({ type: 'adm-set-state', tabId, state }, () => {});
                try {
                    const pending = chrome.tabs.sendMessage(tabId, { type: 'adm-set-state', state });
                    if (pending && typeof pending.catch === 'function') pending.catch(() => {});
                } catch (e) {
                    /* ignore */
                }
                render(state);
            });
        });
    }

    const settings = document.getElementById('settings');
    if (settings) {
        settings.addEventListener('click', () => {
            chrome.runtime.openOptionsPage();
        });
    }

    void initExclusion(tab);
})();
