import type { Config, StoredConfig } from './types';

export const DEFAULTS: Config = {
    enabled: true,
    skipWhenDark: true,
    darkTint: '#1a1a1a',
    excludeList: [
        'youku.com',
        'v.youku.com',
        'www.douyu.com',
        'www.iqiyi.com',
        'vip.iqiyi.com',
        'mail.qq.com',
        'live.kuaishou.com'
    ]
};

export function loadConfig(extra: Record<string, unknown> = {}): Promise<StoredConfig> {
    const defaults = Object.assign({}, DEFAULTS, extra);
    return new Promise((resolve) => {
        chrome.storage.local.get(defaults, (obj) => resolve(obj as StoredConfig));
    });
}

export function saveConfig(patch: Partial<Config>): Promise<void> {
    return new Promise((resolve) => {
        chrome.storage.local.set(patch, () => resolve());
    });
}

export function normalizeList(text: unknown): string[] {
    const entries = String(text || '')
        .split('\n')
        .map((line) => line.trim()
            .replace(/^https?:\/\//i, '')
            .replace(/\/.*$/, '')
            .replace(/^\.+/, '')
            .replace(/\.+$/, '')
            .toLowerCase())
        .filter(Boolean);
    return Array.from(new Set(entries));
}

export function normalizeDarkTint(value: unknown): string {
    if (typeof value !== 'string') return DEFAULTS.darkTint;
    const tint = value.trim();
    return /^#[0-9a-f]{6}$/i.test(tint) ? tint.toLowerCase() : DEFAULTS.darkTint;
}

export function isExcluded(host: string, list: unknown): boolean {
    if (typeof host !== 'string' || !Array.isArray(list)) return false;
    const normalizedHost = host.trim().toLowerCase().replace(/:\d+$/, '').replace(/\.+$/, '');
    if (!normalizedHost) return false;
    for (const item of list) {
        if (typeof item !== 'string') continue;
        const entry = item.trim().toLowerCase().replace(/^\.+/, '').replace(/\.+$/, '');
        if (!entry) continue;
        if (normalizedHost === entry || normalizedHost.endsWith('.' + entry)) return true;
    }
    return false;
}
