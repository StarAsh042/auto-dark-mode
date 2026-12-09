;(function () {
    'use strict';

    const STYLE_ID = 'auto-dark-mode-style';
    const SVG_ID = 'auto-dark-mode-svg';
    const SHADOW_STYLE_ID = 'auto-dark-mode-shadow-style';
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
    const HOST_CACHE_KEY = 'hostResults';

    const FILTER = '-webkit-filter: url(#adm-filter) !important; filter: url(#adm-filter) !important;';
    const REVERSE = '-webkit-filter: url(#adm-reverse-filter) !important; filter: url(#adm-reverse-filter) !important;';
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
    const boost = (list) => list.map((sel) => sel + NEVER).join(',\n        ');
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
        .${DIM_SURFACE_CLASS}${NEVER} { -webkit-filter: url(#adm-dim-filter) !important; filter: url(#adm-dim-filter) !important; }`;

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

    // 初始用默认值，使首次绘制前就能同步决策；随后由存储中的真实配置覆盖
    let cfg = DMConfig.DEFAULTS;
    let tabState = 'auto';
    let active = false;
    let suppressed = false;
    let bodyReady = false;
    let lastDark = null;
    let recheckTimer = null;
    let shadowTimer = null;
    let sweepTimer = null;
    let originalThemeColor = null;

    const scanned = new WeakSet();
    const shadowInjections = [];

    function root() {
        return document.head || document.documentElement;
    }

    function readThemeColor() {
        const meta = document.getElementsByName('theme-color')[0];
        return meta ? meta.getAttribute('content') : null;
    }

    function setThemeColor(color) {
        let meta = document.getElementsByName('theme-color')[0];
        if (!meta) {
            meta = document.createElement('meta');
            meta.name = 'theme-color';
            root().appendChild(meta);
        }
        if (color == null) meta.remove();
        else meta.setAttribute('content', color);
    }

    function extraStyle() {
        try {
            return typeof darkModeRule !== 'undefined' ? darkModeRule : '';
        } catch (e) {
            return '';
        }
    }

    function makeFilter(id, values) {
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
    function tintDelta() {
        const color = parseColor(cfg.darkTint || DMConfig.DEFAULTS.darkTint) || { r: 26, g: 26, b: 26 };
        return [color.r / 255 - 0.074, color.g / 255 - 0.074, color.b / 255 - 0.074];
    }

    function matrixValues(kind) {
        const delta = tintDelta();
        const rows = [];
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
        defs.appendChild(makeFilter('adm-filter', matrixValues('invert')));
        defs.appendChild(makeFilter('adm-reverse-filter', matrixValues('reverse')));
        defs.appendChild(makeFilter('adm-dim-filter', matrixValues('dim')));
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
    function observeShadow(shadowRoot) {
        try {
            const observer = new MutationObserver(() => {
                if (active) injectShadowStyles(shadowRoot);
            });
            observer.observe(shadowRoot, { childList: true, subtree: true });
        } catch (e) { /* ignore */ }
    }

    function injectIntoShadow(shadowRoot) {
        if (!shadowRoot || !shadowRoot.querySelector) return;
        if (shadowRoot.querySelector('#' + SHADOW_STYLE_ID)) return;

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

    function markBackgroundMedia(scope) {
        if (!active) return;
        let nodes;
        try {
            nodes = scope.querySelectorAll('*');
        } catch (e) {
            return;
        }
        for (const el of nodes) {
            if (el.nodeType !== 1 || scanned.has(el)) continue;
            scanned.add(el);
            if (el === document.documentElement || el === document.body ||
                el.id === STYLE_ID || el.id === SVG_ID || el.id === SHADOW_STYLE_ID) continue;

            let computed;
            try {
                computed = getComputedStyle(el);
            } catch (e) {
                continue;
            }

            const isMediaTag = /^(IMG|VIDEO|CANVAS|IFRAME|EMBED|OBJECT|PICTURE)$/.test(el.tagName);

            // 媒体组件宿主整体套逆滤镜，覆盖闭合 shadow root 等无法注入的情况
            if (!isMediaTag && el.matches && el.matches(HOST_MEDIA_LIST.join(','))) {
                el.classList.add(HOST_REVERSE_CLASS);
            }

            // 背景图 / mask / border-image 形式的媒体（头像、头像框、表情）
            const images = [
                computed.backgroundImage,
                computed.maskImage,
                computed.webkitMaskImage,
                computed.borderImageSource
            ];
            if (!isMediaTag && images.some((img) => img && img.indexOf('url(') !== -1) &&
                !el.querySelector('img, video, canvas, svg, iframe, embed, object')) {
                el.classList.add(BG_MEDIA_CLASS);
            }

            // 半透明深色蒙层（弹窗遮罩）：保持暗色，对话框子元素恢复正常反色
            if (!isMediaTag && !el.closest('.' + SCRIM_CLASS) && !el.closest('.' + DARK_SURFACE_CLASS)) {
                const color = parseColor(computed.backgroundColor);
                const pos = computed.position;
                if (color && color.a >= 0.3 && color.a <= 0.98 && luminance(color) < 0.25 &&
                    (pos === 'fixed' || pos === 'absolute' || pos === 'sticky')) {
                    const rect = el.getBoundingClientRect();
                    if (rect.width * rect.height >= 100000) el.classList.add(SCRIM_CLASS);
                }
            }

            // 页面本是浅色、但局部已经是暗色的区域：整棵子树保持原色
            if (!isMediaTag && !el.classList.contains(DARK_SURFACE_CLASS) &&
                !el.closest('.' + DARK_SURFACE_CLASS) && !el.closest('.' + SCRIM_CLASS)) {
                const color = parseColor(computed.backgroundColor);
                if (color && color.a > 0.5 && luminance(color) < 0.25) {
                    const rect = el.getBoundingClientRect();
                    if (rect.width >= 24 && rect.height >= 12 && rect.width * rect.height >= 200) {
                        el.classList.add(DARK_SURFACE_CLASS);
                    }
                }
            }

            // 大面积高亮彩色区域：反色后依然很亮，适度压暗
            if (!isMediaTag && !el.classList.contains(BG_MEDIA_CLASS) &&
                !el.classList.contains(DIM_SURFACE_CLASS) &&
                !el.closest('.' + DARK_SURFACE_CLASS) && !el.closest('.' + DIM_SURFACE_CLASS) &&
                !el.closest('.' + SCRIM_CLASS)) {
                const color = parseColor(computed.backgroundColor);
                if (color && color.a > 0.5) {
                    const inverted = invertColor(color);
                    const lightness = (Math.max(inverted.r, inverted.g, inverted.b) +
                        Math.min(inverted.r, inverted.g, inverted.b)) / 510;
                    if (lightness > DIM_MIN_LIGHTNESS) {
                        const rect = el.getBoundingClientRect();
                        if (rect.width * rect.height >= DIM_MIN_AREA) {
                            el.classList.add(DIM_SURFACE_CLASS);
                        }
                    }
                }
            }
        }
    }

    function injectShadowStyles(scope) {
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

    const pendingNodes = [];

    function processNewNode(node) {
        if (!node || node.nodeType !== 1) return;
        if (node.shadowRoot) {
            injectIntoShadow(node.shadowRoot);
            injectShadowStyles(node.shadowRoot);
        }
        if (node.querySelectorAll) {
            node.querySelectorAll('*').forEach((el) => {
                if (el.shadowRoot) {
                    injectIntoShadow(el.shadowRoot);
                    injectShadowStyles(el.shadowRoot);
                }
            });
            markBackgroundMedia(node);
        }
    }

    function scheduleShadowScan(nodes) {
        if (nodes && nodes.length) pendingNodes.push.apply(pendingNodes, nodes);
        clearTimeout(shadowTimer);
        shadowTimer = setTimeout(() => {
            if (!active) {
                pendingNodes.length = 0;
                return;
            }
            const batch = pendingNodes.splice(0);
            batch.forEach(processNewNode);
        }, 200);
    }

    // 有些组件在插入 DOM 之后才 attachShadow，MutationObserver 看不到，
    // 用低频轮询兜底，确保新出现的 shadow root 也能拿到反向滤镜。
    function sweepShadowRoots() {
        if (!active) return;
        const visit = (node) => {
            if (!node || !node.querySelectorAll) return;
            let children;
            try {
                children = node.querySelectorAll('*');
            } catch (e) {
                return;
            }
            for (const el of children) {
                if (!el.shadowRoot) continue;
                if (!el.shadowRoot.querySelector('#' + SHADOW_STYLE_ID)) {
                    injectIntoShadow(el.shadowRoot);
                    markBackgroundMedia(el.shadowRoot);
                }
                visit(el.shadowRoot);
            }
        };
        visit(document);
    }

    function sweepOnClick() {
        if (!active) return;
        clearTimeout(shadowTimer);
        shadowTimer = setTimeout(sweepShadowRoots, 150);
    }

    function clearShadowStyles() {
        document.removeEventListener('click', sweepOnClick, true);
        shadowInjections.forEach((item) => {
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
        setThemeColor(cfg.darkTint || DMConfig.DEFAULTS.darkTint);
        active = true;
        injectShadowStyles();
        if (!sweepTimer) sweepTimer = setInterval(sweepShadowRoots, 1000);
        document.addEventListener('click', sweepOnClick, true);
    }

    function removeDark() {
        if (!active) return;
        if (sweepTimer) {
            clearInterval(sweepTimer);
            sweepTimer = null;
        }
        clearShadowStyles();
        const svg = document.getElementById(SVG_ID);
        if (svg) svg.remove();
        const style = document.getElementById(STYLE_ID);
        if (style) style.remove();
        // 原始没有 meta 时传 null 以移除我们添加的 meta
        setThemeColor(originalThemeColor);
        active = false;
    }

    // ---------- 暗色检测 ----------
    function parseColor(str) {
        if (!str) return null;
        str = str.trim();
        const m = str.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+))?/i);
        if (m) return { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : +m[4] };
        if (str.charAt(0) === '#') {
            let hex = str.slice(1);
            if (hex.length === 3) hex = hex.split('').map((c) => c + c).join('');
            if (hex.length >= 6) {
                return {
                    r: parseInt(hex.slice(0, 2), 16),
                    g: parseInt(hex.slice(2, 4), 16),
                    b: parseInt(hex.slice(4, 6), 16),
                    a: 1
                };
            }
        }
        return null;
    }

    function luminance(c) {
        const f = (v) => {
            v /= 255;
            return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
        };
        return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
    }

    // 用反色矩阵 A 预演元素的最终呈现颜色
    function invertColor(c) {
        const v = [c.r / 255, c.g / 255, c.b / 255];
        const delta = tintDelta();
        const out = INVERT_LINEAR.map((row, i) => {
            const value = row[0] * v[0] + row[1] * v[1] + row[2] * v[2] + BASE_INVERT_OFFSET + delta[i];
            return Math.max(0, Math.min(1, value)) * 255;
        });
        return { r: out[0], g: out[1], b: out[2] };
    }

    function effectiveColor(el, prop) {
        let node = el;
        while (node && node.nodeType === 1) {
            let color = null;
            try {
                color = parseColor(getComputedStyle(node)[prop]);
            } catch (e) { /* ignore */ }
            if (color && color.a > 0.05) return color;
            node = node.parentElement;
        }
        return null;
    }

    function sampleElements() {
        const list = [];
        const add = (el) => {
            if (el && el.nodeType === 1 && list.indexOf(el) === -1) list.push(el);
        };
        add(document.documentElement);
        add(document.body);
        ['main', 'article', '#app', '#root', '.container', '.wrapper', '.content'].forEach((sel) => {
            try {
                const el = document.querySelector(sel);
                if (el) add(el);
            } catch (e) { /* ignore */ }
        });
        const w = window.innerWidth || 0;
        const h = window.innerHeight || 0;
        [[0.5, 0.5], [0.25, 0.5], [0.75, 0.5], [0.5, 0.25], [0.5, 0.75]].forEach((pair) => {
            const x = w * pair[0];
            const y = h * pair[1];
            if (x > 0 && y > 0) {
                try {
                    add(document.elementFromPoint(x, y));
                } catch (e) { /* ignore */ }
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
        } catch (e) { /* ignore */ }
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
    function detectSafely() {
        const style = document.getElementById(STYLE_ID);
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
    function recordHostResult(dark) {
        try {
            chrome.storage.local.get(HOST_CACHE_KEY, (obj) => {
                const map = (obj && obj[HOST_CACHE_KEY]) || {};
                const value = dark ? 'dark' : 'light';
                if (map[location.host] === value) return;
                map[location.host] = value;
                chrome.storage.local.set({ [HOST_CACHE_KEY]: map });
            });
        } catch (e) { /* ignore */ }
    }

    function applyDetection(result) {
        lastDark = result.dark;
        // 缓存只是首屏注入的提示，每次加载仍会重新检测并纠正，1 票即可记录
        if (result.votes >= 1) recordHostResult(result.dark);
    }

    // 已判定（或已记住）为暗色的页面，在加载完成前不因早期浅色采样而改判：
    // 很多站点的暗色主题由 JS 延迟应用，过早改判会重新注入滤镜造成闪白。
    function updateFromDetection(result, force) {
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

    function getTabState() {
        try {
            return new Promise((resolve) => {
                chrome.runtime.sendMessage({ type: 'adm-get-state' }, (res) => {
                    resolve(res && res.state ? res.state : 'auto');
                });
            });
        } catch (e) {
            return Promise.resolve('auto');
        }
    }

    function shouldApply() {
        if (!cfg || cfg.enabled === false) return false;
        if (DMConfig.isExcluded(location.host, cfg.excludeList)) return false;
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

    function scheduleRecheck(delay) {
        clearTimeout(recheckTimer);
        // 页面加载期间用更短的防抖，尽快撤掉误注入的滤镜
        const wait = typeof delay === 'number'
            ? delay
            : (document.readyState === 'complete' ? RECHECK_DELAY : FAST_RECHECK_DELAY);
        recheckTimer = setTimeout(() => {
            if (tabState !== 'auto' || !cfg || !cfg.skipWhenDark ||
                cfg.enabled === false || DMConfig.isExcluded(location.host, cfg.excludeList)) return;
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
            const added = [];
            for (const m of mutations) {
                if (m.type === 'attributes' &&
                    (m.target === document.documentElement || m.target === document.body)) {
                    const attr = m.attributeName;
                    if (attr === 'class' || attr === 'style' ||
                        attr === 'data-theme' || attr === 'data-color-mode' || attr === 'color-scheme') {
                        relevant = true;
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
        } catch (e) { /* ignore */ }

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

    chrome.runtime.onMessage.addListener((msg, sender, reply) => {
        if (!msg) return;
        if (msg.type === 'adm-set-state') {
            tabState = msg.state || 'auto';
            if (tabState === 'auto' && bodyReady) applyDetection(detectSafely());
            refresh();
            if (reply) reply({ ok: true, state: tabState, applied: active });
        } else if (msg.type === 'adm-config-changed') {
            DMConfig.load().then((newCfg) => {
                const tintChanged = newCfg.darkTint !== cfg.darkTint;
                cfg = newCfg;
                // 暗色主色调变化需要重建滤镜定义
                if (tintChanged) removeDark();
                if (tabState === 'auto') applyDetection(detectSafely());
                refresh();
            });
        }
    });

    // 在主题确定前用深色覆盖层遮住页面，避免「先亮后暗」的闪烁；
    // 无论最终是否反色，页面呈现都是暗色，所以覆盖层用暗色并渐隐过渡最自然。
    // 渐隐要等 body 就绪并完成检测，否则会提前露出尚未绘制内容的白色画布；
    // 1.2s 为极端慢页面 / 存储异常时的兜底。
    let gateEl = null;
    let gateTimer = null;
    let gateDecided = false;
    let gateBody = false;
    let backdropEl = null;
    let backdropTimer = null;

    function showGate() {
        if (gateEl || !document.documentElement) return;
        gateEl = document.createElement('div');
        gateEl.id = 'adm-gate';
        gateEl.style.cssText = 'position:fixed;inset:0;z-index:2147483647;pointer-events:none;' +
            `background:${cfg.darkTint || DMConfig.DEFAULTS.darkTint};`;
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
        backdropEl.textContent = `html { background: ${cfg.darkTint || DMConfig.DEFAULTS.darkTint} !important }`;
        document.documentElement.appendChild(backdropEl);
        backdropTimer = setTimeout(removeBackdrop, 2000);
    }

    function removeBackdrop() {
        clearTimeout(backdropTimer);
        backdropTimer = null;
        if (backdropEl) {
            backdropEl.remove();
            backdropEl = null;
        }
    }

    function revealGate() {
        clearTimeout(gateTimer);
        gateTimer = null;
        if (!gateEl) return;
        const el = gateEl;
        gateEl = null;
        addBackdrop();
        el.style.transition = 'opacity 150ms ease-out';
        el.style.opacity = '0';
        setTimeout(() => el.remove(), 180);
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
        // 阶段 0（同步，先于首次绘制）：按声明式提示与默认配置立即注入，
        // 浅色页面因此不会出现「先白后黑」的闪烁。
        if (declaredDarkHint()) lastDark = true;
        refresh();
        // 已注入滤镜但尚未确认站点记忆：先遮住，等阶段 1 的结果
        if (active) showGate();

        // 阶段 1：读取真实配置与站点记忆，修正阶段 0 的决定
        const stored = await DMConfig.load({ [HOST_CACHE_KEY]: {} });
        cfg = stored;
        const hostCache = stored[HOST_CACHE_KEY] || {};
        if (tabState === 'auto' && cfg.skipWhenDark && hostCache[location.host] === 'dark') {
            lastDark = true;
        }
        refresh();
        gateDecided = true;
        maybeRevealGate();

        // 阶段 2：每标签页的手动状态（自动 / 开启 / 关闭）
        tabState = await getTabState();
        refresh();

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

    init();
})();
