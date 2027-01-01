import { isTabState } from './shared/types';
import type { TabState } from './shared/types';
import {
    HOST_RESULTS_KEY,
    isHostResultValue,
    normalizeHostResults,
    needsHostResultsMigration,
    upsertHostResult
} from './shared/hostResults';

const STATE_KEY = 'tabStates';
type TabRecord = { state?: unknown };
type TabStates = Record<string, TabRecord>;

function isValidTabId(value: unknown): value is number {
    return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

function getStates(): Promise<TabStates> {
    return new Promise((resolve) => {
        chrome.storage.session.get(STATE_KEY, (obj) => resolve((obj[STATE_KEY] as TabStates | undefined) || {}));
    });
}

function saveStates(states: TabStates): Promise<void> {
    return new Promise((resolve) => {
        chrome.storage.session.set({ [STATE_KEY]: states }, () => resolve());
    });
}

// 会话状态的读-改-写必须串行，否则两个并发 setTabState 会互相覆盖。
let stateQueue: Promise<void> = Promise.resolve();
function withStateLock<T>(task: () => Promise<T>): Promise<T> {
    const run = stateQueue.then(task, task);
    stateQueue = run.then(() => undefined, () => undefined);
    return run;
}

type HostResultsReply = { ok: true; changed: boolean } | { ok: false; error: string };

function getLocalHostResults(): Promise<unknown> {
    return new Promise((resolve, reject) => {
        try {
            chrome.storage.local.get(HOST_RESULTS_KEY, (obj) => {
                if (chrome.runtime.lastError) {
                    reject(new Error(chrome.runtime.lastError.message || 'storage read failed'));
                    return;
                }
                resolve((obj as Record<string, unknown> | undefined)?.[HOST_RESULTS_KEY]);
            });
        } catch (e) {
            reject(e);
        }
    });
}

function setLocalHostResults(map: Record<string, unknown>): Promise<void> {
    return new Promise((resolve, reject) => {
        try {
            chrome.storage.local.set({ [HOST_RESULTS_KEY]: map }, () => {
                if (chrome.runtime.lastError) {
                    reject(new Error(chrome.runtime.lastError.message || 'storage write failed'));
                    return;
                }
                resolve();
            });
        } catch (e) {
            reject(e);
        }
    });
}

// 站点记忆的写入统一由后台串行执行：内容脚本、设置页和多个 frame 只发消息，
// 避免并发的「读取-修改-写回」互相覆盖。
let hostResultsQueue: Promise<void> = Promise.resolve();
function withHostResultsLock<T>(task: () => Promise<T>): Promise<T> {
    const run = hostResultsQueue.then(task, task);
    hostResultsQueue = run.then(() => undefined, () => undefined);
    return run;
}

function isValidHost(host: unknown): host is string {
    return typeof host === 'string' && host.trim().length > 0;
}

function handleHostResultsMessage(msg: any): Promise<HostResultsReply> | null {
    if (msg.type === 'adm-record-host-result') {
        if (!isValidHost(msg.host)) return Promise.resolve({ ok: false, error: 'invalid-host' });
        if (!isHostResultValue(msg.result)) return Promise.resolve({ ok: false, error: 'invalid-result' });
        const host = msg.host;
        const result = msg.result;
        return withHostResultsLock(async () => {
            const raw = await getLocalHostResults();
            const { map, changed } = upsertHostResult(raw, host, result, Date.now());
            if (changed) await setLocalHostResults(map);
            return { ok: true, changed };
        });
    }

    if (msg.type === 'adm-remove-host-result') {
        if (!isValidHost(msg.host)) return Promise.resolve({ ok: false, error: 'invalid-host' });
        const host = msg.host;
        return withHostResultsLock(async () => {
            const raw = await getLocalHostResults();
            const map = normalizeHostResults(raw, Date.now());
            const exists = Object.prototype.hasOwnProperty.call(map, host);
            if (!exists && !needsHostResultsMigration(raw, map)) return { ok: true, changed: false };
            delete map[host];
            await setLocalHostResults(map);
            return { ok: true, changed: true };
        });
    }

    if (msg.type === 'adm-clear-host-results') {
        return withHostResultsLock(async () => {
            const raw = await getLocalHostResults();
            const isEmpty = raw === undefined || raw === null ||
                (typeof raw === 'object' && !Array.isArray(raw) && Object.keys(raw as object).length === 0);
            if (isEmpty) return { ok: true, changed: false };
            await setLocalHostResults({});
            return { ok: true, changed: true };
        });
    }

    if (msg.type === 'adm-migrate-host-results') {
        return withHostResultsLock(async () => {
            const raw = await getLocalHostResults();
            const map = normalizeHostResults(raw, Date.now());
            if (!needsHostResultsMigration(raw, map)) return { ok: true, changed: false };
            await setLocalHostResults(map);
            return { ok: true, changed: true };
        });
    }

    return null;
}

async function updateBadge(tabId: number, state: TabState): Promise<void> {
    try {
        const text = state === 'on' ? 'ON' : state === 'off' ? 'OFF' : '';
        await chrome.action.setBadgeText({ tabId, text });
        if (text) {
            await chrome.action.setBadgeBackgroundColor({
                tabId,
                color: state === 'on' ? '#2e7d32' : '#b71c1c'
            });
        }
    } catch (e) {
        /* tab may be gone */
    }
}

function setTabState(tabId: number, state: TabState): Promise<void> {
    if (!isValidTabId(tabId) || !isTabState(state)) return Promise.resolve();
    return withStateLock(async () => {
        const states = await getStates();
        states[String(tabId)] = { state };
        await saveStates(states);
        await updateBadge(tabId, state);
    });
}

function getTabState(tabId: unknown): Promise<TabState> {
    if (!isValidTabId(tabId)) return Promise.resolve('auto');
    return withStateLock(async () => {
        const states = await getStates();
        const record = states[String(tabId)];
        return record && isTabState(record.state) ? record.state : 'auto';
    });
}

function removeTabState(tabId: number): Promise<void> {
    if (!isValidTabId(tabId)) return Promise.resolve();
    return withStateLock(async () => {
        const states = await getStates();
        const key = String(tabId);
        if (!(key in states)) return;
        delete states[key];
        await saveStates(states);
    });
}

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
    if (changeInfo.status === 'loading') {
        setTabState(tabId, 'auto').catch(() => {});
    }
});

chrome.tabs.onRemoved.addListener((tabId) => {
    removeTabState(tabId).catch(() => {});
});

chrome.runtime.onMessage.addListener((msg: any, sender: chrome.runtime.MessageSender, reply: (res: any) => void) => {
    if (!msg) return;

    const hostTask = handleHostResultsMessage(msg);
    if (hostTask) {
        hostTask
            .then((res) => reply(res))
            .catch(() => reply({ ok: false, error: 'storage-error' }));
        return true;
    }

    if (msg.type === 'adm-get-state') {
        const tabId = sender.tab && sender.tab.id;
        if (!isValidTabId(tabId)) {
            reply({ state: 'auto' });
            return;
        }
        getTabState(tabId)
            .then((state) => reply({ state }))
            .catch(() => reply({ state: 'auto' }));
        return true;
    }

    if (msg.type === 'adm-get-tab-state') {
        getTabState(msg.tabId)
            .then((state) => reply({ state }))
            .catch(() => reply({ state: 'auto' }));
        return true;
    }

    if (msg.type === 'adm-set-state') {
        if (!isValidTabId(msg.tabId)) {
            reply({ ok: false, error: 'invalid-tab-id' });
            return;
        }
        if (!isTabState(msg.state)) {
            reply({ ok: false, error: 'invalid-state' });
            return;
        }
        setTabState(msg.tabId, msg.state)
            .then(() => reply({ ok: true }))
            .catch(() => reply({ ok: false }));
        return true;
    }
});

chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    // 站点检测缓存的变化不需要通知页面重载配置
    const relevant = Object.keys(changes).some((key) => key !== 'hostResults');
    if (!relevant) return;
    chrome.tabs.query({}, (tabs) => {
        tabs.forEach((tab) => {
            try {
                if (tab.id === undefined) return;
                const pending = chrome.tabs.sendMessage(tab.id, { type: 'adm-config-changed' });
                if (pending && typeof pending.catch === 'function') pending.catch(() => {});
            } catch (e) {
                /* no content script on this tab */
            }
        });
    });
});
