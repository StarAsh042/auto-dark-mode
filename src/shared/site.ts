import { getDomain } from 'tldts';
import { matchExclusionEntry, normalizeExclusionEntry, normalizeHost } from './config';

export interface SiteExclusionState {
    /** Registrable domain (public suffix + 1), or the normalized host when no registrable domain exists. */
    site: string;
    /** True when the current host is covered by any exclusion entry. */
    excluded: boolean;
    /** True when the exclusion list contains the site key itself, so the switch may remove it. */
    exact: boolean;
    /** The entry that explains the current state, if any. */
    entry: string;
}

export function hostnameFromUrl(url: unknown): string {
    if (typeof url !== 'string' || !url) return '';
    try {
        const parsed = new URL(url);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
        return normalizeHost(parsed.hostname);
    } catch {
        return '';
    }
}

export function getSiteKey(host: unknown): string {
    const normalized = normalizeHost(host);
    if (!normalized) return '';
    const domain = getDomain(normalized, { allowPrivateDomains: true });
    return (domain || normalized).toLowerCase();
}

export function getSiteExclusionState(host: unknown, list: unknown): SiteExclusionState {
    const normalizedHost = normalizeHost(host);
    const site = normalizedHost ? getSiteKey(normalizedHost) : '';
    if (!site) return { site: '', excluded: false, exact: false, entry: '' };
    const exact = Array.isArray(list) && list.some((item) => normalizeExclusionEntry(item) === site);
    const covering = matchExclusionEntry(normalizedHost, list);
    return { site, excluded: exact || Boolean(covering), exact, entry: exact ? site : covering };
}
