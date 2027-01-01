import { FILTER_IDS } from '../../shared/filters';
import { RULE_TEXT } from './rules';

export type CommandProp = 'invert' | 'noinvert' | 'removebg' | 'css';

export interface RuleBlock {
    url: string[];
    invert?: string[];
    noinvert?: string[];
    removebg?: string[];
    css?: string;
}

const COMMANDS: Record<string, CommandProp> = {
    'INVERT': 'invert',
    'NO INVERT': 'noinvert',
    'REMOVE BG': 'removebg',
    'CSS': 'css'
};

function cleanLines(text: string): string[] {
    return text.replace(/\r/g, '').split('\n').map((line) => line.trim()).filter(Boolean);
}

function parseRules(text: string): RuleBlock[] {
    const blocks: RuleBlock[] = [];
    const rawBlocks = text.replace(/\r/g, '').split(/^\s*={2,}\s*$/gm);
    for (const raw of rawBlocks) {
        const lines = raw.split('\n');
        const commandIndexes: number[] = [];
        lines.forEach((line, index) => {
            const command = line.trim();
            if (Object.prototype.hasOwnProperty.call(COMMANDS, command)) commandIndexes.push(index);
        });
        if (commandIndexes.length === 0) continue;
        const block: RuleBlock = { url: cleanLines(lines.slice(0, commandIndexes[0]).join('\n')) };
        commandIndexes.forEach((index, i) => {
            const name = lines[index].trim();
            const prop = COMMANDS[name];
            if (!prop) return;
            const next = i === commandIndexes.length - 1 ? lines.length : commandIndexes[i + 1];
            const value = lines.slice(index + 1, next).join('\n');
            if (prop === 'css') block.css = value.trim();
            else block[prop] = cleanLines(value);
        });
        blocks.push(block);
    }
    return blocks;
}

function escapeRegExp(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

interface CompiledPattern { plain?: string; regex?: RegExp; }

function compilePattern(pattern: string): CompiledPattern | null {
    const p = pattern.trim().toLowerCase().replace(/\.+$/, '');
    if (!p) return null;
    if (!p.includes('*')) return { plain: p };
    const source = p.split('*').map(escapeRegExp).join('[a-z0-9-]+(?:\\.[a-z0-9-]+)*');
    try {
        return { regex: new RegExp('(?:^|\\.)' + source + '$') };
    } catch (e) {
        return null;
    }
}

const COMPILED: Array<{ block: RuleBlock; patterns: CompiledPattern[] }> = parseRules(RULE_TEXT)
    .map((block) => ({
        block,
        patterns: block.url.map(compilePattern).filter((p): p is CompiledPattern => p !== null)
    }))
    .filter((item) => item.patterns.length > 0);

function patternMatches(pattern: CompiledPattern, hostname: string): boolean {
    if (pattern.plain !== undefined) {
        return hostname === pattern.plain || hostname.endsWith('.' + pattern.plain);
    }
    return pattern.regex ? pattern.regex.test(hostname) : false;
}

export function matchHostname(url: string): RuleBlock | null {
    let hostname: string;
    try {
        hostname = new URL(url).hostname.toLowerCase().replace(/\.+$/, '');
    } catch (e) {
        return null;
    }
    if (!hostname) return null;
    for (const item of COMPILED) {
        if (item.patterns.some((pattern) => patternMatches(pattern, hostname))) return item.block;
    }
    return null;
}

function joinSelectors(list: string[]): string {
    return list.map((selector) => selector.replace(/,$/, '')).join(',\n');
}

function renderReverse(block: RuleBlock): string {
    const out: string[] = [];
    if (block.invert && block.invert.length > 0) {
        out.push(joinSelectors(block.invert) + ' {');
        out.push('  -webkit-filter: url(#' + FILTER_IDS.reverse + ') !important;');
        out.push('  filter: url(#' + FILTER_IDS.reverse + ') !important;');
        out.push('}');
    }
    if (block.noinvert && block.noinvert.length > 0) {
        out.push(joinSelectors(block.noinvert) + ' {');
        out.push('  -webkit-filter: none !important;');
        out.push('  filter: none !important;');
        out.push('}');
    }
    if (block.removebg && block.removebg.length > 0) {
        out.push(joinSelectors(block.removebg) + ' {');
        out.push('  background: white !important;');
        out.push('}');
    }
    return out.join('\n');
}

export function darkModeRule(url: string): string {
    const block = matchHostname(url);
    if (!block) return '';
    const out: string[] = [];
    out.push('/* Reverse rule */');
    out.push(renderReverse(block));
    out.push('');
    if (block.css && block.css.length > 0) {
        out.push('');
        out.push('/* Custom rules */');
        out.push(block.css);
    }
    return out.join('\n');
}
