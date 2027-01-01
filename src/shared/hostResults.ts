import type { HostResultRecord, HostResultValue, HostResultsMap } from './types';

export const HOST_RESULTS_KEY = 'hostResults';
export const HOST_RESULT_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const HOST_RESULT_TOUCH_MS = 24 * 60 * 60 * 1000;
export const MAX_HOST_RESULTS = 500;

export function isHostResultValue(value: unknown): value is HostResultValue {
    return value === 'dark' || value === 'light';
}

function isRecord(value: unknown, now: number): value is HostResultRecord {
    if (!value || typeof value !== 'object') return false;
    const rec = value as { result?: unknown; ts?: unknown };
    if (!isHostResultValue(rec.result) || typeof rec.ts !== 'number' || !Number.isFinite(rec.ts)) return false;
    return rec.ts > now - HOST_RESULT_TTL_MS;
}

function trimToCap(map: HostResultsMap, cap: number): HostResultsMap {
    const entries = Object.entries(map);
    if (entries.length <= cap) return map;
    entries.sort((a, b) => (b[1].ts - a[1].ts) || a[0].localeCompare(b[0]));
    const out: HostResultsMap = {};
    for (const [host, record] of entries.slice(0, cap)) out[host] = record;
    return out;
}

export function normalizeHostResults(raw: unknown, now: number = Date.now()): HostResultsMap {
    const out: HostResultsMap = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    for (const [host, value] of Object.entries(raw as Record<string, unknown>)) {
        if (!host) continue;
        if (isHostResultValue(value)) {
            // Legacy string entries recorded before TTL support: treat as fresh from upgrade time.
            out[host] = { result: value, ts: now };
        } else if (isRecord(value, now)) {
            out[host] = { result: value.result, ts: value.ts };
        }
    }
    return trimToCap(out, MAX_HOST_RESULTS);
}

export function needsHostResultsMigration(raw: unknown, normalized: HostResultsMap): boolean {
    if (raw === undefined || raw === null) return false;
    return JSON.stringify(raw) !== JSON.stringify(normalized);
}

export function upsertHostResult(
    raw: unknown,
    host: string,
    result: HostResultValue,
    now: number = Date.now()
): { map: HostResultsMap; changed: boolean } {
    const map = normalizeHostResults(raw, now);
    const existing = map[host];
    if (existing && existing.result === result && now - existing.ts < HOST_RESULT_TOUCH_MS) {
        const changed = needsHostResultsMigration(raw, map);
        return { map, changed };
    }
    map[host] = { result, ts: now };
    const trimmed = trimToCap(map, MAX_HOST_RESULTS);
    return { map: trimmed, changed: true };
}
