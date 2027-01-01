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

export function normalizeHost(host: unknown): string {
    if (typeof host !== 'string') return '';
    return host.trim().toLowerCase().replace(/:\d+$/, '').replace(/\.+$/, '');
}

export function normalizeExclusionEntry(item: unknown): string {
    if (typeof item !== 'string') return '';
    return item.trim().toLowerCase().replace(/^\.+/, '').replace(/\.+$/, '');
}

export function matchExclusionEntry(host: unknown, list: unknown): string {
    if (!Array.isArray(list)) return '';
    const normalizedHost = normalizeHost(host);
    if (!normalizedHost) return '';
    for (const item of list) {
        const entry = normalizeExclusionEntry(item);
        if (!entry) continue;
        if (normalizedHost === entry || normalizedHost.endsWith('.' + entry)) return entry;
    }
    return '';
}

export function isExcluded(host: string, list: unknown): boolean {
    return matchExclusionEntry(host, list) !== '';
}
