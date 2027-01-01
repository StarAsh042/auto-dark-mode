export type TabState = 'auto' | 'on' | 'off';

export function isTabState(value: unknown): value is TabState {
    return value === 'auto' || value === 'on' || value === 'off';
}

export interface Config {
    enabled: boolean;
    skipWhenDark: boolean;
    darkTint: string;
    excludeList: string[];
}

export type StoredConfig = Config & Record<string, unknown>;

export type HostResultValue = 'dark' | 'light';

export interface HostResultRecord {
    result: HostResultValue;
    ts: number;
}

export type HostResultsMap = Record<string, HostResultRecord>;

export interface Color { r: number; g: number; b: number; a: number; }
export interface Rgb { r: number; g: number; b: number; }
