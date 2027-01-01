import { DEFAULTS, loadConfig, isExcluded } from '../shared/config';
import { FILTER_IDS, STYLE_ID, SVG_ID, SHADOW_STYLE_ID } from '../shared/filters';
import { HOST_RESULTS_KEY, normalizeHostResults, needsHostResultsMigration } from '../shared/hostResults';
import { darkModeRule } from './darkrule/matcher';
import { isTabState } from '../shared/types';
import type { Config, TabState, Color, Rgb } from '../shared/types';

    const BG_MEDIA_CLASS = 'adm-media-bg';
    const DARK_SURFACE_CLASS = 'adm-dark-surface';
    const HOST_REVERSE_CLASS = 'adm-host-reverse';
    const DIM_SURFACE_CLASS = 'adm-dim-surface';
    const SCRIM_CLASS = 'adm-scrim';
    const NEVER = ':not(#adm-never)';

    // 反色矩阵 A 的线性部分与基准偏移（与下面生成 SVG 滤镜的值保持一致）
    const INVERT_LINEAR = [
        [0.283, -0.567, -0.567],
        [-0.567, 0.283, -0.567],
        [-0.567, -0.567, 0.283]
    ];
    const REVERSE_LINEAR = [
        [0.3926, -0.7839, -0.7839],
        [-0.7839, 0.3926, -0.7839],
        [-0.7839, -0.7839, 0.3926]
    ];
    const BASE_INVERT_OFFSET = 0.925;
    const BASE_REVERSE_OFFSET = 1.087;
    const REVERSE_ROW_SUM = -1.1752;
    const DIM_FACTOR = 0.8;
    const DIM_MIN_AREA = 20000;
    const DIM_MIN_LIGHTNESS = 0.6;
    const RECHECK_DELAY = 250;
    const FAST_RECHECK_DELAY = 80;
    const HOST_CACHE_KEY = HOST_RESULTS_KEY;

    const FILTER = `-webkit-filter: url(#${FILTER_IDS.invert}) !important; filter: url(#${FILTER_IDS.invert}) !important;`;
    const REVERSE = `-webkit-filter: url(#${FILTER_IDS.reverse}) !important; filter: url(#${FILTER_IDS.reverse}) !important;`;
    const NONE = '-webkit-filter: none !important; filter: none !important;';

    const HOST_MEDIA_LIST = [
        'bili-avatar', 'bili-emoji-picker', 'bili-emoji', 'bili-emote',
        '[class*="emoji-picker"]', '[class*="emoji-panel"]'
    ];

    const MEDIA_LIST = [
        ...HOST_MEDIA_LIST,
        'img', 'video', 'canvas', 'iframe', 'embed', 'object', 'svg image',
        '[background]',
        '[style*="background-image"]', '[style*="background: url"]', '[style*="background:url"]',
        '[style*="mask-image"]', '[style*="-webkit-mask-image"]', '[style*="border-image"]',
        '.' + BG_MEDIA_CLASS,
        'img[src*="emoji"]', 'img[src*="emoj"]', 'img[src*="emote"]',
        'img[class*="emoji"]', 'img[class*="emote"]',
        '[class*="emoji"]', '[class*="emote"]', '[class*="sticker"]',
        '[class*="avatar"]:not(:has(img))', '[class*="avatar-face"]:not(:has(img))',
        '[data-emoji]', '[aria-label*="emoji"]',
        'img[src*="twemoji"]', 'img[src*="gstatic.com"]',
        '.emoji', '.emojione', '.emoji-image', 'twemoji',
        '.sr-reader', '.no-dark-mode', '.sr-backdrop'
    ];

    // 追加一个永不匹配的 ID 选择器，把特异性提到 ID 级，压过站点自己的 !important 规则。
    const boost = (list: string[]): string => list.map((sel) => sel + NEVER).join(',\n        ');
    const MEDIA_SELECTORS = boost(MEDIA_LIST);

    const PSEUDO_EMOJI = `
        [class*="emoji"]${NEVER}::before, [class*="emoji"]${NEVER}::after,
        .emoji${NEVER}::before, .emoji${NEVER}::after { ${REVERSE} }`;

    const CHILD_NONE = `
        [style*="background-image"] *${NEVER},
        [style*="background: url"] *${NEVER},
        [style*="background:url"] *${NEVER},
        [background] *${NEVER},
        input${NEVER} { ${NONE} }`;

    // 已暗色表面：套逆滤镜后 A∘B = I，整棵子树保持原样；
    // 其中的媒体改为 none，由父级的 B 统一抵消，避免双重逆滤镜。
    const DARK_SURFACE_RULES = `
        .${DARK_SURFACE_CLASS}${NEVER} { ${REVERSE} }
        .${DARK_SURFACE_CLASS} img${NEVER},
        .${DARK_SURFACE_CLASS} video${NEVER},
        .${DARK_SURFACE_CLASS} canvas${NEVER},
        .${DARK_SURFACE_CLASS} iframe${NEVER},
        .${DARK_SURFACE_CLASS} .${BG_MEDIA_CLASS}${NEVER} { ${NONE} }`;

    // 媒体容器的子元素不再单独套 B，避免父子双重逆滤镜导致反而反色。
    const NESTED_MEDIA_NONE = `
        [class*="emoji"] img${NEVER},
        [class*="emoji"] video${NEVER},
        [class*="emote"] img${NEVER},
        [class*="sticker"] img${NEVER},
        [style*="mask-image"] img${NEVER},
        [style*="-webkit-mask-image"] img${NEVER},
        [style*="border-image"] img${NEVER} { ${NONE} }`;

    // 宿主已套 B 时，内部所有元素都不再单独套 B，否则会双重逆滤镜。
    const HOST_OVERRIDE_CSS = `
        .${HOST_REVERSE_CLASS} *${NEVER} { ${NONE} }
        :host(.${HOST_REVERSE_CLASS}) *${NEVER} { ${NONE} }`;

    // 大面积高亮彩色区域：反色后依然很亮，用 F = A⁻¹∘dim∘A 压暗，
    // 最终呈现恰好为 0.8×A(像素)，色相不变。
    const DIM_SURFACE_RULES = `
        .${DIM_SURFACE_CLASS}${NEVER} { -webkit-filter: url(#${FILTER_IDS.dim}) !important; filter: url(#${FILTER_IDS.dim}) !important; }`;

    // 半透明深色蒙层（弹窗遮罩）：套 B 保持暗色；
    // 直接子元素（对话框）再套回 A，恢复正常的夜间反色。
    const SCRIM_RULES = `
        .${SCRIM_CLASS}${NEVER} { ${REVERSE} }
        .${SCRIM_CLASS} > *${NEVER} { ${FILTER} }
        .${SCRIM_CLASS} > img${NEVER}, .${SCRIM_CLASS} > video${NEVER},
        .${SCRIM_CLASS} > canvas${NEVER}, .${SCRIM_CLASS} > iframe${NEVER} { ${REVERSE} }`;

    const SHADOW_CSS = `
        ${MEDIA_SELECTORS} { ${REVERSE} }
        ${PSEUDO_EMOJI}
        ${CHILD_NONE}
        ${NESTED_MEDIA_NONE}
        ${DARK_SURFACE_RULES}
        ${HOST_OVERRIDE_CSS}
        ${DIM_SURFACE_RULES}
        ${SCRIM_RULES}`;

    // 初始占位，真实配置与标签状态在 init 中读取完成前不做任何决策
    let cfg: Config = DEFAULTS;
    let tabState: TabState = 'auto';
    let active = false;
    let suppressed = false;
    let bodyReady = false;
    let lastDark: boolean | null = null;
    let startupDone = false;
    let pendingTabState: TabState | null = null;
    let pendingConfigChanged = false;
    let recheckTimer: number | undefined;
    let shadowTimer: number | undefined;
    let originalThemeColor: string | null = null;
    let diagnosticsEnabled = false;
    let attachShadowRestore: (() => void) | null = null;

    let scanned = new WeakSet<Element>();
    const shadowInjections: Array<{ shadowRoot: ShadowRoot; svg: Element; style: Element }> = [];
    const shadowObservers = new WeakMap<ShadowRoot, MutationObserver>();
    let shadowObserverCount = 0;

    function reportError(context: string, error: unknown): void {
        if (diagnosticsEnabled && typeof console !== 'undefined') {
            console.warn('[auto-dark-mode] ' + context, error);
        }
    }

    function root() {
        return document.head || document.documentElement;
    }

    function readThemeColor() {
        const meta = document.getElementsByName('theme-color')[0];
        return meta ? meta.getAttribute('content') : null;
    }

    function setThemeColor(color: string | null): void {
        let meta = document.getElementsByName('theme-color')[0] as HTMLMetaElement | undefined;
        if (!meta) {
            const created = document.createElement('meta');
            created.name = 'theme-color';
            root().appendChild(created);
            meta = created;
        }
        if (color == null) meta.remove();
        else meta.setAttribute('content', color);
    }

    function extraStyle() {
        try {
            return darkModeRule(location.href);
        } catch (e) {
            return '';
        }
    }

    function makeFilter(id: string, values: string): Element {
        const NS = 'http://www.w3.org/2000/svg';
        const filter = document.createElementNS(NS, 'filter');
        filter.id = id;
        filter.setAttribute('x', '0');
        filter.setAttribute('y', '0');
        filter.setAttribute('width', '99999');
        filter.setAttribute('height', '99999');
        filter.setAttribute('color-interpolation-filters', 'sRGB');
        const matrix = document.createElementNS(NS, 'feColorMatrix');
        matrix.setAttribute('type', 'matrix');
        matrix.setAttribute('values', values);
        filter.appendChild(matrix);
        return filter;
    }

    // 目标暗色与 A(白)=0.074 的差值：把白色映射到用户选择的暗色
    function tintDelta(): number[] {
        const color = parseColor(cfg.darkTint || DEFAULTS.darkTint) || { r: 26, g: 26, b: 26 };
        return [color.r / 255 - 0.074, color.g / 255 - 0.074, color.b / 255 - 0.074];
    }

    function matrixValues(kind: 'invert' | 'reverse' | 'dim'): string {
        const delta = tintDelta();
        const rows: string[] = [];
        for (let i = 0; i < 3; i++) {
            const d = delta[i];
            if (kind === 'invert') {
                rows.push(`${INVERT_LINEAR[i].join(' ')} 0 ${(BASE_INVERT_OFFSET + d).toFixed(4)}`);
            } else if (kind === 'reverse') {
                rows.push(`${REVERSE_LINEAR[i].join(' ')} 0 ${(BASE_REVERSE_OFFSET - REVERSE_ROW_SUM * d).toFixed(4)}`);
            } else {
                // F = A⁻¹ ∘ dim(k) ∘ A = k·I + 偏移 (1-k)·b_B
                rows.push(`${DIM_FACTOR} 0 0 0 ${((1 - DIM_FACTOR) * (BASE_REVERSE_OFFSET - REVERSE_ROW_SUM * d)).toFixed(4)}`);
            }
        }
        rows.push('0 0 0 1 0');
        return rows.join(' ');
    }

    function createFilterSvg() {
        const NS = 'http://www.w3.org/2000/svg';
        const svg = document.createElementNS(NS, 'svg');
        svg.id = SVG_ID;
        svg.setAttribute('style', 'position:absolute;width:0;height:0;overflow:hidden;');
        const defs = document.createElementNS(NS, 'defs');
        // A: 原反色矩阵；B: A 的精确逆矩阵，媒体像素级还原（A×B = I）。
        defs.appendChild(makeFilter(FILTER_IDS.invert, matrixValues('invert')));
        defs.appendChild(makeFilter(FILTER_IDS.reverse, matrixValues('reverse')));
        defs.appendChild(makeFilter(FILTER_IDS.dim, matrixValues('dim')));
        svg.appendChild(defs);
        return svg;
    }

    function createSvg() {
        if (document.getElementById(SVG_ID)) return;
        root().appendChild(createFilterSvg());
    }

    function buildStyle() {
        return `
@media screen {
    html {
        ${FILTER}
        scrollbar-color: #454a4d #202324;
        background: #fff !important;
        text-shadow: 0 0 0 !important;
    }

    ${MEDIA_SELECTORS} { ${REVERSE} }
    ${PSEUDO_EMOJI}
    ${CHILD_NONE}
    ${NESTED_MEDIA_NONE}
    ${DARK_SURFACE_RULES}
    ${HOST_OVERRIDE_CSS}
    ${DIM_SURFACE_RULES}
    ${SCRIM_RULES}

    .no-filter,
    :-webkit-full-screen, :-webkit-full-screen *,
    :-moz-full-screen, :-moz-full-screen *,
    :fullscreen, :fullscreen * { ${NONE} }

    ::-webkit-scrollbar { background-color: #202324; color: #aba499; }
    ::-webkit-scrollbar-thumb { background-color: #454a4d; }
    ::-webkit-scrollbar-thumb:hover { background-color: #575e62; }
    ::-webkit-scrollbar-thumb:active { background-color: #484e51; }
    ::-webkit-scrollbar-corner { background-color: #181a1b; }

    ${extraStyle()}
}
`;
    }

    // ---------- Shadow DOM 支持 ----------
    // 文档级样式穿不进 shadow root；且 url(#id) 只在各自 tree scope 内解析，
    // 所以每个 shadow root 都要自带一份滤镜定义和样式。
    function disconnectShadowObserver(shadowRoot: ShadowRoot): void {
        const observer = shadowObservers.get(shadowRoot);
        if (!observer) return;
        observer.disconnect();
        shadowObservers.delete(shadowRoot);
        shadowObserverCount--;
    }

    function prepareShadowRoot(shadowRoot: ShadowRoot): void {
        injectIntoShadow(shadowRoot);
        injectShadowStyles(shadowRoot);
    }

    function observeShadow(shadowRoot: ShadowRoot): void {
        if (shadowObservers.has(shadowRoot)) return;
        try {
            const observer = new MutationObserver((mutations) => {
                if (!active) return;
                let childList = false;
                const dirty = new Set<Element>();
                for (const m of mutations) {
                    if (m.type === 'childList') childList = true;
                    else if (m.type === 'attributes' && m.target.nodeType === 1) dirty.add(m.target as Element);
                }
                if (childList) prepareShadowRoot(shadowRoot);
                for (const el of dirty) reclassifyElement(el);
            });
            observer.observe(shadowRoot, {
                childList: true,
                subtree: true,
                attributes: true,
                attributeFilter: ['class', 'style', 'data-theme', 'data-color-mode', 'color-scheme']
            });
            shadowObservers.set(shadowRoot, observer);
            shadowObserverCount++;
        } catch (e) {
            reportError('observe shadow root', e);
        }
    }

    function injectIntoShadow(shadowRoot: ShadowRoot): void {
        if (!shadowRoot || !shadowRoot.querySelector) return;
        if (shadowRoot.querySelector('#' + SHADOW_STYLE_ID)) return;
        disconnectShadowObserver(shadowRoot);

        const svg = createFilterSvg();
        svg.removeAttribute('id');
        svg.setAttribute('data-adm-shadow', '1');
        shadowRoot.appendChild(svg);

        const style = document.createElement('style');
        style.id = SHADOW_STYLE_ID;
        style.textContent = SHADOW_CSS;
        shadowRoot.appendChild(style);

        shadowInjections.push({ shadowRoot, svg, style });
        observeShadow(shadowRoot);
    }

    const CLASSIFICATION_CLASSES = [
        HOST_REVERSE_CLASS, BG_MEDIA_CLASS, SCRIM_CLASS, DARK_SURFACE_CLASS, DIM_SURFACE_CLASS
    ];

    function hasAncestorClass(el: Element, cls: string): boolean {
        const parent = el.parentElement;
        return !!(parent && parent.closest('.' + cls));
    }

    // 根据当前计算样式重新计算一个元素应有的分类类名，并只改动有差异的类，
    // 这样同一份逻辑既可用于首次扫描，也可用于 SPA 属性变化后的复扫且不会自激。
    function classifyElement(el: Element): boolean {
        if (el === document.documentElement || el === document.body ||
            el.id === STYLE_ID || el.id === SVG_ID || el.id === SHADOW_STYLE_ID) return false;
        let computed;
        try {
            computed = getComputedStyle(el);
        } catch (e) {
            return false;
        }
        const isMediaTag = /^(IMG|VIDEO|CANVAS|IFRAME|EMBED|OBJECT|PICTURE)$/.test(el.tagName);
        const ancestorScrim = hasAncestorClass(el, SCRIM_CLASS);
        const ancestorDark = hasAncestorClass(el, DARK_SURFACE_CLASS);
        const ancestorDim = hasAncestorClass(el, DIM_SURFACE_CLASS);
        let changed = false;
        const setClass = (cls: string, want: boolean): void => {
            const has = el.classList.contains(cls);
            if (want && !has) { el.classList.add(cls); changed = true; }
            else if (!want && has) { el.classList.remove(cls); changed = true; }
        };

        // 媒体组件宿主整体套逆滤镜，覆盖闭合 shadow root 等无法注入的情况
        const hostMedia = !isMediaTag && !!el.matches && el.matches(HOST_MEDIA_LIST.join(','));
        setClass(HOST_REVERSE_CLASS, hostMedia);

        // 背景图 / mask / border-image 形式的媒体（头像、头像框、表情）
        const images = [
            computed.backgroundImage,
            computed.maskImage,
            computed.webkitMaskImage,
            computed.borderImageSource
        ];
        const bgMedia = !isMediaTag && images.some((img) => img && img.indexOf('url(') !== -1) &&
            !el.querySelector('img, video, canvas, svg, iframe, embed, object');
        setClass(BG_MEDIA_CLASS, bgMedia);

        // 半透明深色蒙层（弹窗遮罩）：保持暗色，对话框子元素恢复正常反色
        let scrim = false;
        let darkSurface = false;
        let dimSurface = false;
        const bgColor = parseColor(computed.backgroundColor);
        if (!isMediaTag && !ancestorScrim && !ancestorDark) {
            const pos = computed.position;
            if (bgColor && bgColor.a >= 0.3 && bgColor.a <= 0.98 && luminance(bgColor) < 0.25 &&
                (pos === 'fixed' || pos === 'absolute' || pos === 'sticky')) {
                const rect = el.getBoundingClientRect();
                if (rect.width * rect.height >= 100000) scrim = true;
            }
        }
        setClass(SCRIM_CLASS, scrim);

        // 页面本是浅色、但局部已经是暗色的区域：整棵子树保持原色
        if (!isMediaTag && !scrim && !ancestorDark && !ancestorScrim && bgColor && bgColor.a > 0.5 && luminance(bgColor) < 0.25) {
            const rect = el.getBoundingClientRect();
            if (rect.width >= 24 && rect.height >= 12 && rect.width * rect.height >= 200) darkSurface = true;
        }
        setClass(DARK_SURFACE_CLASS, darkSurface);

        // 大面积高亮彩色区域：反色后依然很亮，适度压暗
        if (!isMediaTag && !bgMedia && !scrim && !darkSurface &&
            !ancestorDark && !ancestorDim && !ancestorScrim && bgColor && bgColor.a > 0.5) {
            const inverted = invertColor(bgColor);
            const lightness = (Math.max(inverted.r, inverted.g, inverted.b) +
                Math.min(inverted.r, inverted.g, inverted.b)) / 510;
            if (lightness > DIM_MIN_LIGHTNESS) {
                const rect = el.getBoundingClientRect();
                if (rect.width * rect.height >= DIM_MIN_AREA) dimSurface = true;
            }
        }
        setClass(DIM_SURFACE_CLASS, dimSurface);
        return changed;
    }

    function markBackgroundMedia(scope: ParentNode): void {
        if (!active) return;
        let nodes;
        try {
            nodes = scope.querySelectorAll('*');
        } catch (e) {
            return;
        }
        if (scope.nodeType === 1) {
            const first = scope as Element;
            if (!scanned.has(first)) { scanned.add(first); classifyElement(first); }
        }
        for (const el of nodes) {
            if (el.nodeType !== 1 || scanned.has(el)) continue;
            scanned.add(el);
            classifyElement(el);
        }
    }

    function reclassifyElement(el: Element): void {
        if (!active || !el || el.nodeType !== 1) return;
        const changed = classifyElement(el);
        scanned.add(el);
        if (!changed) return;
        let nodes;
        try { nodes = el.querySelectorAll('*'); } catch (e) { return; }
        for (const child of nodes) {
            if (child.nodeType !== 1) continue;
            classifyElement(child);
            scanned.add(child);
        }
    }

    function clearMediaClasses(scope: ParentNode): void {
        let nodes;
        try { nodes = scope.querySelectorAll('*'); } catch (e) { return; }
        for (const el of nodes) {
            if (el.nodeType !== 1) continue;
            for (const cls of CLASSIFICATION_CLASSES) el.classList.remove(cls);
        }
    }

    function injectShadowStyles(scope: ParentNode = document): void {
        if (!active) return;
        const source = scope || document;
        let nodes;
        try {
            nodes = source.querySelectorAll('*');
        } catch (e) {
            return;
        }
        for (const el of nodes) {
            if (el.shadowRoot) {
                injectIntoShadow(el.shadowRoot);
                injectShadowStyles(el.shadowRoot);
            }
        }
        markBackgroundMedia(source);
    }

    const pendingNodes = new Set<Node>();

    function processNewNode(node: Node): void {
        if (!node || node.nodeType !== 1) return;
        const target = node as Element;
        if (target.shadowRoot) prepareShadowRoot(target.shadowRoot);
        if (target.querySelectorAll) {
            target.querySelectorAll('*').forEach((el) => {
                if (el.shadowRoot) prepareShadowRoot(el.shadowRoot);
            });
            markBackgroundMedia(target);
        }
    }

    function scheduleShadowScan(nodes?: ArrayLike<Node> | null): void {
        if (nodes && nodes.length) {
            for (const node of Array.from(nodes)) pendingNodes.add(node);
        }
        clearTimeout(shadowTimer);
        shadowTimer = setTimeout(() => {
            if (!active) {
                pendingNodes.clear();
                return;
            }
            const batch = Array.from(pendingNodes);
            pendingNodes.clear();
            batch.forEach(processNewNode);
        }, 200);
    }

    // attachShadow 发生在节点插入之后时 MutationObserver 看不到；在启用期间
    // 观察 Element.prototype.attachShadow，只对新挂载的 root 做一次定向注入。
    function installAttachShadowHook(): void {
        if (attachShadowRestore) return;
        const proto = Element.prototype as Element & { attachShadow?: (init: ShadowRootInit) => ShadowRoot };
        const original = proto.attachShadow;
        if (typeof original !== 'function') return;
        const hooked = function (this: Element, init: ShadowRootInit): ShadowRoot {
            const shadowRoot = original.call(this, init);
            try {
                if (active) {
                    Promise.resolve().then(() => {
                        if (active) prepareShadowRoot(shadowRoot);
                    }).catch((e) => reportError('inject attached shadow root', e));
                }
            } catch (e) {
                reportError('attachShadow hook', e);
            }
            return shadowRoot;
        };
        try {
            proto.attachShadow = hooked;
            attachShadowRestore = () => {
                if (proto.attachShadow === hooked) proto.attachShadow = original;
            };
        } catch (e) {
            reportError('install attachShadow hook', e);
        }
    }

    function removeAttachShadowHook(): void {
        const restore = attachShadowRestore;
        attachShadowRestore = null;
        if (restore) {
            try { restore(); } catch (e) { reportError('restore attachShadow hook', e); }
        }
    }

    function clearShadowStyles() {
        removeAttachShadowHook();
        shadowInjections.forEach((item) => {
            disconnectShadowObserver(item.shadowRoot);
            if (item.svg && item.svg.remove) item.svg.remove();
            if (item.style && item.style.remove) item.style.remove();
        });
        shadowInjections.length = 0;
    }

    // ---------- 应用 / 移除 ----------
    function applyDark() {
        if (active || document.fullscreenElement || !document.documentElement) return;
        createSvg();
        if (!document.getElementById(STYLE_ID)) {
            const style = document.createElement('style');
            style.id = STYLE_ID;
            style.textContent = buildStyle();
            root().appendChild(style);
        }
        if (originalThemeColor === null) originalThemeColor = readThemeColor();
        setThemeColor(cfg.darkTint || DEFAULTS.darkTint);
        active = true;
        installAttachShadowHook();
        injectShadowStyles();
    }

    function removeDark() {
        if (!active) return;
        active = false;
        const shadowRoots = shadowInjections.map((item) => item.shadowRoot);
        clearShadowStyles();
        const svg = document.getElementById(SVG_ID);
        if (svg) svg.remove();
        const style = document.getElementById(STYLE_ID);
        if (style) style.remove();
        // 原始没有 meta 时传 null 以移除我们添加的 meta
        setThemeColor(originalThemeColor);
        clearMediaClasses(document);
        for (const shadowRoot of shadowRoots) clearMediaClasses(shadowRoot);
        // 撤销分类后重新启用时需要从头扫描，确保新状态重新分类
        scanned = new WeakSet<Element>();
    }

    // ---------- 暗色检测 ----------
    const COLOR_NUMBER_TOKEN = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?%?$/i;
    const COLOR_HUE_TOKEN = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(deg|grad|rad|turn)?$/i;

    function clampColor(value: number, min: number, max: number): number {
        return Math.min(max, Math.max(min, value));
    }

    function parseColorNumber(token: string): { value: number; percent: boolean } | null {
        const t = token.trim();
        if (!COLOR_NUMBER_TOKEN.test(t)) return null;
        const percent = t.endsWith('%');
        const value = parseFloat(percent ? t.slice(0, -1) : t);
        return Number.isFinite(value) ? { value, percent } : null;
    }

    function parseAlphaToken(token: string): number | null {
        const parsed = parseColorNumber(token);
        if (!parsed) return null;
        return clampColor(parsed.percent ? parsed.value / 100 : parsed.value, 0, 1);
    }

    function splitColorAlpha(body: string): { main: string; alpha: string | null } | null {
        const parts = body.split('/');
        if (parts.length > 2) return null;
        const main = parts[0].trim();
        const alpha = parts.length === 2 ? parts[1].trim() : null;
        if (!main || (alpha !== null && !alpha)) return null;
        return { main, alpha };
    }

    function parseRgbChannel(token: string): number | null {
        const parsed = parseColorNumber(token);
        if (!parsed) return null;
        const value = parsed.percent ? (parsed.value / 100) * 255 : parsed.value;
        return clampColor(value, 0, 255);
    }

    function parseHue(token: string): number | null {
        const m = token.trim().match(COLOR_HUE_TOKEN);
        if (!m) return null;
        const value = parseFloat(m[1]);
        if (!Number.isFinite(value)) return null;
        switch ((m[2] || 'deg').toLowerCase()) {
            case 'grad': return value * 0.9;
            case 'rad': return value * 180 / Math.PI;
            case 'turn': return value * 360;
            default: return value;
        }
    }

    function oklchToRgb(l: number, c: number, hueDeg: number): Rgb {
        const hue = hueDeg * Math.PI / 180;
        const a = c * Math.cos(hue);
        const b = c * Math.sin(hue);
        const l_ = l + 0.3963377774 * a + 0.2158037573 * b;
        const m_ = l - 0.1055613458 * a - 0.0638541728 * b;
        const s_ = l - 0.0894841775 * a - 1.2914855480 * b;
        const L = l_ * l_ * l_;
        const M = m_ * m_ * m_;
        const S = s_ * s_ * s_;
        const linear = [
            4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S,
            -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S,
            -0.0041960863 * L - 0.7034186147 * M + 1.7076147010 * S
        ];
        const gamma = (v: number): number => {
            const x = clampColor(v, 0, 1);
            return (x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055) * 255;
        };
        return { r: gamma(linear[0]), g: gamma(linear[1]), b: gamma(linear[2]) };
    }

    function parseColor(str: string | null | undefined): Color | null {
        if (!str) return null;
        str = str.trim();
        const lower = str.toLowerCase();
        if (lower === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
        if (str.charAt(0) === '#') {
            const hex = str.slice(1);
            if (!/^[0-9a-f]+$/i.test(hex)) return null;
            if (hex.length === 3 || hex.length === 4) {
                const expanded = hex.split('').map((c) => c + c).join('');
                return {
                    r: parseInt(expanded.slice(0, 2), 16),
                    g: parseInt(expanded.slice(2, 4), 16),
                    b: parseInt(expanded.slice(4, 6), 16),
                    a: hex.length === 4 ? parseInt(expanded.slice(6, 8), 16) / 255 : 1
                };
            }
            if (hex.length === 6 || hex.length === 8) {
                return {
                    r: parseInt(hex.slice(0, 2), 16),
                    g: parseInt(hex.slice(2, 4), 16),
                    b: parseInt(hex.slice(4, 6), 16),
                    a: hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1
                };
            }
            return null;
        }
        let m = str.match(/^rgba?\(([^()]*)\)$/i);
        if (m) {
            const split = splitColorAlpha(m[1]);
            if (!split) return null;
            let channels: string[];
            let alphaToken = split.alpha;
            if (split.main.indexOf(',') !== -1) {
                if (split.alpha !== null) return null;
                channels = split.main.split(',').map((part) => part.trim());
                if (channels.length === 4) alphaToken = channels.pop() ?? null;
            } else {
                channels = split.main.split(/\s+/);
            }
            if (channels.length !== 3) return null;
            const r = parseRgbChannel(channels[0]);
            const g = parseRgbChannel(channels[1]);
            const b = parseRgbChannel(channels[2]);
            if (r === null || g === null || b === null) return null;
            const a = alphaToken === null ? 1 : parseAlphaToken(alphaToken);
            if (a === null) return null;
            return { r, g, b, a };
        }
        m = str.match(/^color\(\s*srgb\s+([^()]*)\)$/i);
        if (m) {
            const split = splitColorAlpha(m[1]);
            if (!split) return null;
            const channels = split.main.split(/\s+/);
            if (channels.length !== 3) return null;
            const toChannel = (token: string): number | null => {
                const parsed = parseColorNumber(token);
                if (!parsed) return null;
                return clampColor(parsed.percent ? parsed.value / 100 : parsed.value, 0, 1) * 255;
            };
            const r = toChannel(channels[0]);
            const g = toChannel(channels[1]);
            const b = toChannel(channels[2]);
            if (r === null || g === null || b === null) return null;
            const a = split.alpha === null ? 1 : parseAlphaToken(split.alpha);
            if (a === null) return null;
            return { r, g, b, a };
        }
        m = str.match(/^oklch\(([^()]*)\)$/i);
        if (m) {
            const split = splitColorAlpha(m[1]);
            if (!split) return null;
            const parts = split.main.split(/\s+/);
            if (parts.length !== 3) return null;
            const lParsed = parseColorNumber(parts[0]);
            const cParsed = parseColorNumber(parts[1]);
            const hue = parseHue(parts[2]);
            if (!lParsed || !cParsed || hue === null) return null;
            const l = clampColor(lParsed.percent ? lParsed.value / 100 : lParsed.value, 0, 1);
            const c = Math.max(0, cParsed.percent ? (cParsed.value / 100) * 0.4 : cParsed.value);
            const a = split.alpha === null ? 1 : parseAlphaToken(split.alpha);
            if (a === null) return null;
            return { ...oklchToRgb(l, c, hue), a };
        }
        return null;
    }

    function luminance(c: Rgb): number {
        const f = (v: number): number => {
            v /= 255;
            return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
        };
        return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
    }

    // 用反色矩阵 A 预演元素的最终呈现颜色
    function invertColor(c: Rgb): Rgb {
        const v = [c.r / 255, c.g / 255, c.b / 255];
        const delta = tintDelta();
        const out = INVERT_LINEAR.map((row, i) => {
            const value = row[0] * v[0] + row[1] * v[1] + row[2] * v[2] + BASE_INVERT_OFFSET + delta[i];
            return Math.max(0, Math.min(1, value)) * 255;
        });
        return { r: out[0], g: out[1], b: out[2] };
    }

    function effectiveColor(el: Element | null, prop: 'backgroundColor' | 'color'): Color | null {
        let node: Element | null = el;
        while (node && node.nodeType === 1) {
            let color = null;
            try {
                color = parseColor(getComputedStyle(node)[prop]);
            } catch (e) { reportError('read computed color', e); }
            if (color && color.a > 0.05) return color;
            node = node.parentElement;
        }
        return null;
    }

    function sampleElements(): Element[] {
        const list: Element[] = [];
        const add = (el: Element | null): void => {
            if (el && el.nodeType === 1 && list.indexOf(el) === -1) list.push(el);
        };
        add(document.documentElement);
        add(document.body);
        ['main', 'article', '#app', '#root', '.container', '.wrapper', '.content'].forEach((sel) => {
            try {
                const el = document.querySelector(sel);
                if (el) add(el);
            } catch (e) { reportError('sample selector ' + sel, e); }
        });
        const w = window.innerWidth || 0;
        const h = window.innerHeight || 0;
        [[0.5, 0.5], [0.25, 0.5], [0.75, 0.5], [0.5, 0.25], [0.5, 0.75]].forEach((pair) => {
            const x = w * pair[0];
            const y = h * pair[1];
            if (x > 0 && y > 0) {
                try {
                    add(document.elementFromPoint(x, y));
                } catch (e) { reportError('sample elementFromPoint', e); }
            }
        });
        return list.slice(0, 12);
    }

    function prefersDark() {
        try {
            return window.matchMedia('(prefers-color-scheme: dark)').matches;
        } catch (e) {
            return false;
        }
    }

    function declaredDarkHint() {
        try {
            const meta = document.querySelector('meta[name="color-scheme"]');
            const content = meta ? (meta.getAttribute('content') || '').toLowerCase() : '';
            const css = (getComputedStyle(document.documentElement).colorScheme || '').toLowerCase();
            const hasDark = /(^|\s)dark(\s|$)/.test(content);
            const hasLight = /(^|\s)light(\s|$)/.test(content);
            if (hasDark && !hasLight) return true;
            // "light dark"：页面跟随系统，系统偏好暗色时大概率渲染为暗色
            if (hasDark && hasLight && prefersDark()) return true;
            if (css === 'dark' || css === 'dark light') return true;
            if (css === 'light dark' && prefersDark()) return true;
            // 站点直接在 html 上设置了深色背景
            const bg = parseColor(getComputedStyle(document.documentElement).backgroundColor);
            if (bg && bg.a > 0.5 && luminance(bg) < 0.25) return true;
        } catch (e) { reportError('read declared theme hint', e); }
        return false;
    }

    function detectAlreadyDark() {
        const declaredDark = declaredDarkHint();

        let darkVotes = 0;
        let lightVotes = 0;
        sampleElements().forEach((el) => {
            const bg = effectiveColor(el, 'backgroundColor');
            if (!bg) return;
            const bgLum = luminance(bg);
            const fg = effectiveColor(el, 'color');
            const fgLum = fg ? luminance(fg) : null;
            if (bgLum < 0.2 && (fgLum === null || fgLum > 0.45)) darkVotes++;
            else if (bgLum > 0.55) lightVotes++;
        });

        const votes = darkVotes + lightVotes;
        if (declaredDark) return { dark: !(darkVotes === 0 && lightVotes >= 2), votes };
        if (darkVotes === 0) return { dark: false, votes };

        const ratio = darkVotes / votes;
        return { dark: ratio >= 0.6 || (prefersDark() && ratio >= 0.45), votes };
    }

    // 检测时临时停用我方样式，避免 html 的强制白底把暗色页面误判为浅色。
    function detectSafely(): { dark: boolean; votes: number } {
        const style = document.getElementById(STYLE_ID) as HTMLStyleElement | null;
        if (!style) return detectAlreadyDark();
        style.disabled = true;
        try {
            return detectAlreadyDark();
        } finally {
            style.disabled = false;
        }
    }

    // 记住每个站点上次的检测结果：再次访问时 document_start 就能决定是否注入，
    // 彻底消除暗色页面首屏闪白。
    // 写入由后台串行执行，这里只发送消息，避免多 frame 并发覆盖。
    function sendHostMessage(msg: Record<string, unknown>, context: string): void {
        try {
            chrome.runtime.sendMessage(msg, (res) => {
                if (chrome.runtime.lastError) {
                    reportError(context, chrome.runtime.lastError.message || 'runtime error');
                    return;
                }
                if (!res || res.ok !== true) {
                    reportError(context, res && res.error ? res.error : 'no response');
                }
            });
        } catch (e) { reportError(context, e); }
    }

    function recordHostResult(dark: boolean): void {
        sendHostMessage({
            type: 'adm-record-host-result',
            host: location.host,
            result: dark ? 'dark' : 'light'
        }, 'record host result');
    }

    function applyDetection(result: { dark: boolean; votes: number }): void {
        lastDark = result.dark;
        // 缓存只是首屏注入的提示，每次加载仍会重新检测并纠正，1 票即可记录
        if (result.votes >= 1) recordHostResult(result.dark);
    }

    // 已判定（或已记住）为暗色的页面，在加载完成前不因早期浅色采样而改判：
    // 很多站点的暗色主题由 JS 延迟应用，过早改判会重新注入滤镜造成闪白。
    function updateFromDetection(result: { dark: boolean; votes: number }, force?: boolean): boolean {
        if (!force && lastDark === true && result.dark === false) {
            const strongLight = document.readyState === 'complete' && result.votes >= 2;
            if (!strongLight) {
                // 改判被推迟：页面仍在加载时稍后复检，加载完成后则保留暗色判断
                if (document.readyState !== 'complete') scheduleRecheck(300);
                return false;
            }
        }
        applyDetection(result);
        refresh();
        return true;
    }

    function getTabState(): Promise<TabState> {
        try {
            return new Promise<TabState>((resolve) => {
                chrome.runtime.sendMessage({ type: 'adm-get-state' }, (res) => {
                    const state = res && res.state;
                    resolve(isTabState(state) ? state : 'auto');
                });
            });
        } catch (e) {
            reportError('get tab state', e);
            return Promise.resolve('auto');
        }
    }

    function shouldApply() {
        if (!cfg || cfg.enabled === false) return false;
        if (isExcluded(location.hostname, cfg.excludeList)) return false;
        if (tabState === 'off') return false;
        if (tabState === 'on') return true;
        return !(cfg.skipWhenDark && lastDark === true);
    }

    function refresh() {
        if (shouldApply()) {
            if (active && (!document.getElementById(STYLE_ID) || !document.getElementById(SVG_ID))) {
                active = false;
                clearShadowStyles();
            }
            applyDark();
        } else {
            removeDark();
        }
    }

    function scheduleRecheck(delay?: number): void {
        clearTimeout(recheckTimer);
        // 页面加载期间用更短的防抖，尽快撤掉误注入的滤镜
        const wait = typeof delay === 'number'
            ? delay
            : (document.readyState === 'complete' ? RECHECK_DELAY : FAST_RECHECK_DELAY);
        recheckTimer = setTimeout(() => {
            if (tabState !== 'auto' || !cfg || !cfg.skipWhenDark ||
                cfg.enabled === false || isExcluded(location.hostname, cfg.excludeList)) return;
            const result = detectSafely();
            if (result.dark !== lastDark) {
                updateFromDetection(result);
            }
        }, wait);
    }

    function setupObservers() {
        const observer = new MutationObserver((mutations) => {
            if (active && (!document.getElementById(STYLE_ID) || !document.getElementById(SVG_ID))) {
                refresh();
            }
            let relevant = false;
            const added: Node[] = [];
            const dirty = new Set<Element>();
            for (const m of mutations) {
                if (m.type === 'attributes') {
                    const target = m.target;
                    if (target === document.documentElement || target === document.body) {
                        const attr = m.attributeName;
                        if (attr === 'class' || attr === 'style' ||
                            attr === 'data-theme' || attr === 'data-color-mode' || attr === 'color-scheme') {
                            relevant = true;
                        }
                    } else if (active && target.nodeType === 1) {
                        dirty.add(target as Element);
                    }
                } else if (m.type === 'childList') {
                    relevant = true;
                    for (const n of m.addedNodes) added.push(n);
                }
            }
            if (relevant) {
                scheduleRecheck();
                if (active && added.length) scheduleShadowScan(added);
            }
            if (active) {
                // SPA 通过切换 class/style 改背景时，重新计算受影响元素及其子树的分类
                for (const el of dirty) reclassifyElement(el);
            }
        });

        observer.observe(document.documentElement, {
            attributes: true,
            attributeFilter: ['class', 'style', 'data-theme', 'data-color-mode', 'color-scheme'],
            childList: true,
            subtree: true
        });
        if (document.body) observer.observe(document.body, { childList: true, subtree: true });
        if (document.head) observer.observe(document.head, { childList: true });

        try {
            const mq = window.matchMedia('(prefers-color-scheme: dark)');
            const handler = () => scheduleRecheck();
            if (mq.addEventListener) mq.addEventListener('change', handler);
            else mq.addListener(handler);
        } catch (e) { reportError('subscribe color scheme', e); }

        document.addEventListener('fullscreenchange', () => {
            if (document.fullscreenElement) {
                if (active) {
                    suppressed = true;
                    removeDark();
                }
            } else if (suppressed) {
                suppressed = false;
                refresh();
            }
        }, true);

        // 两个关键节点立即复检，缩短误注入滤镜的存活时间
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', () => scheduleRecheck(0), { once: true });
        }
        window.addEventListener('load', () => scheduleRecheck(0), { once: true });
    }

    function reloadConfigAndApply(): Promise<void> {
        return loadConfig().then((newCfg) => {
            const tintChanged = newCfg.darkTint !== cfg.darkTint;
            cfg = newCfg;
            // 暗色主色调变化需要重建滤镜定义
            if (tintChanged) removeDark();
            if (tabState === 'auto') applyDetection(detectSafely());
            refresh();
        });
    }

    // 首轮配置/标签状态读取完成前到达的消息只记录最新值，不提前注入或刷新；
    // 首轮决定完成后统一补齐，多个早期消息合并为一次应用。
    async function applyPendingStartupMessages(): Promise<void> {
        if (pendingConfigChanged) {
            pendingConfigChanged = false;
            await reloadConfigAndApply();
        }
        if (pendingTabState !== null) {
            const next = pendingTabState;
            pendingTabState = null;
            tabState = next;
            if (tabState === 'auto' && bodyReady) applyDetection(detectSafely());
            refresh();
        }
        if (!active) discardGate();
    }

    chrome.runtime.onMessage.addListener((msg, sender, reply) => {
        if (!msg) return;
        if (msg.type === 'adm-set-state') {
            if (!isTabState(msg.state)) {
                if (reply) reply({ ok: false, error: 'invalid-state' });
                return;
            }
            if (!startupDone) {
                pendingTabState = msg.state;
                if (reply) reply({ ok: true, state: msg.state, applied: active });
                return;
            }
            tabState = msg.state;
            if (tabState === 'auto' && bodyReady) applyDetection(detectSafely());
            refresh();
            if (reply) reply({ ok: true, state: tabState, applied: active });
        } else if (msg.type === 'adm-config-changed') {
            if (!startupDone) {
                pendingConfigChanged = true;
                return;
            }
            reloadConfigAndApply();
        }
    });

    // 在主题确定前用深色覆盖层遮住页面，避免「先亮后暗」的闪烁；
    // 无论最终是否反色，页面呈现都是暗色，所以覆盖层用暗色并渐隐过渡最自然。
    // 渐隐要等 body 就绪并完成检测，否则会提前露出尚未绘制内容的白色画布；
    // 1.2s 为极端慢页面 / 存储异常时的兜底。
    let gateEl: HTMLDivElement | null = null;
    let gateTimer: number | undefined;
    let gateDecided = false;
    let gateBody = false;
    let backdropEl: HTMLStyleElement | null = null;
    let backdropTimer: number | undefined;

    function showGate() {
        if (gateEl || !document.documentElement) return;
        gateEl = document.createElement('div');
        gateEl.id = 'adm-gate';
        gateEl.style.cssText = 'position:fixed;inset:0;z-index:2147483647;pointer-events:none;' +
            `background:${cfg.darkTint || DEFAULTS.darkTint};`;
        document.documentElement.appendChild(gateEl);
        gateTimer = setTimeout(revealGate, 1200);
    }

    function maybeRevealGate() {
        if (gateDecided && gateBody) revealGate();
    }

    // 未反色（暗色页面）时页面内容可能尚未绘制，先给画布垫上暗色，
    // 避免渐隐后露出浏览器默认的白色画布。
    function addBackdrop() {
        if (backdropEl || active || !document.documentElement) return;
        backdropEl = document.createElement('style');
        backdropEl.id = 'adm-backdrop';
        backdropEl.textContent = `html { background: ${cfg.darkTint || DEFAULTS.darkTint} !important }`;
        document.documentElement.appendChild(backdropEl);
        backdropTimer = setTimeout(removeBackdrop, 2000);
    }

    function removeBackdrop() {
        clearTimeout(backdropTimer);
        backdropTimer = undefined;
        if (backdropEl) {
            backdropEl.remove();
            backdropEl = null;
        }
    }

    function revealGate() {
        clearTimeout(gateTimer);
        gateTimer = undefined;
        if (!gateEl) return;
        const el = gateEl;
        gateEl = null;
        addBackdrop();
        el.style.transition = 'opacity 150ms ease-out';
        el.style.opacity = '0';
        setTimeout(() => el.remove(), 180);
    }

    // 首轮决定后补齐的早期消息若把页面改为不注入，覆盖层必须立即撤掉，
    // 不能等渐隐或兜底计时器走完。
    function discardGate() {
        if (gateEl) {
            clearTimeout(gateTimer);
            gateTimer = undefined;
            gateEl.remove();
            gateEl = null;
        }
        removeBackdrop();
    }

    function onBodyReady() {
        if (bodyReady) return;
        bodyReady = true;
        if (tabState === 'auto' && cfg && cfg.skipWhenDark) {
            updateFromDetection(detectSafely());
        }
        // document_start 时 body 尚未存在，这里补一次全量扫描
        injectShadowStyles();
        setupObservers();
        gateBody = true;
        maybeRevealGate();
        removeBackdrop();
    }

    async function init() {
        // 每个 frame 都独立运行：iframe 里的页面（如路由器弹窗）由它自己决定是否反色，
        // 父页面把 iframe 当媒体保持原样，两者相抵后整体仍然正确。
        // 配置优先：先并行读取真实配置、站点记忆与标签页手动状态，
        // 首轮决定前不注入样式、不显示覆盖层或垫底背景。
        const [stored, initialState] = await Promise.all([
            loadConfig({ [HOST_CACHE_KEY]: {}, diagnostics: false }),
            getTabState()
        ]);
        cfg = stored;
        diagnosticsEnabled = stored.diagnostics === true;
        tabState = initialState;
        const rawHostResults = stored[HOST_CACHE_KEY];
        const hostCache = normalizeHostResults(rawHostResults, Date.now());
        if (needsHostResultsMigration(rawHostResults, hostCache)) {
            sendHostMessage({ type: 'adm-migrate-host-results' }, 'migrate host results');
        }
        const hostRecord = hostCache[location.host];
        if (tabState === 'auto' && cfg.skipWhenDark && hostRecord && hostRecord.result === 'dark') {
            lastDark = true;
        }
        if (declaredDarkHint()) lastDark = true;
        refresh();
        // 只有首轮决定为注入时才显示覆盖层，等待 body 就绪后再渐隐。
        if (active) showGate();
        gateDecided = true;
        maybeRevealGate();
        startupDone = true;
        await applyPendingStartupMessages();

        if (document.body) {
            onBodyReady();
        } else {
            const observer = new MutationObserver(() => {
                if (document.body) {
                    observer.disconnect();
                    onBodyReady();
                }
            });
            observer.observe(document.documentElement || document, { childList: true, subtree: true });
        }
    }

    export {
        parseColor, luminance, invertColor, effectiveColor, matrixValues, tintDelta,
        detectAlreadyDark, detectSafely, declaredDarkHint, buildStyle, shouldApply,
        refresh, applyDark, removeDark, markBackgroundMedia, injectIntoShadow, injectShadowStyles, clearShadowStyles, init
    };

    export function debugSnapshot() {
        return {
            active, tabState, lastDark, cfg, bodyReady, gateDecided, gateBody, suppressed,
            shadowInjectionsCount: shadowInjections.length,
            shadowObserverCount,
            hasAttachShadowHook: attachShadowRestore !== null
        };
    }
