import { isTabState } from '../shared/types';
import type { TabState } from '../shared/types';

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

(async function init() {
    let tab: chrome.tabs.Tab | null = null;
    try {
        const tabs = await new Promise<chrome.tabs.Tab[]>((resolve) => chrome.tabs.query({ active: true, currentWindow: true }, resolve));
        tab = tabs[0] || null;
    } catch (e) {
        /* ignore */
    }

    if (!tab || tab.id == null) {
        const status = document.getElementById('status');
        if (status) status.textContent = '无法获取当前标签页';
        return;
    }

    const tabId = tab.id;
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

    const settings = document.getElementById('settings');
    if (settings) {
        settings.addEventListener('click', () => {
            chrome.runtime.openOptionsPage();
        });
    }
})();
