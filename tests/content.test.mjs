import { test } from "node:test";
import assert from "node:assert/strict";
import { contentEnv } from "./helpers/env.mjs";

const LIGHT = "<!doctype html><html><head></head><body><main style='background-color:#fff;color:#111'>hi</main></body></html>";
const DARK = "<!doctype html><html><head><style>html{background-color:#111;color:#eee}</style></head><body><main>hi</main></body></html>";
const plain = (x) => JSON.parse(JSON.stringify(x));

test("parseColor: legacy rgb/rgba/6-digit hex/3-digit hex", async () => {
    const e = contentEnv();
    try {
        const p = e.api.parseColor;
        assert.deepEqual(plain(p("rgb(26, 26, 26)")), { r: 26, g: 26, b: 26, a: 1 });
        assert.deepEqual(plain(p("rgba(0, 0, 0, 0.5)")), { r: 0, g: 0, b: 0, a: 0.5 });
        assert.deepEqual(plain(p("rgb(26 26 26 / 0.5)")), { r: 26, g: 26, b: 26, a: 0.5 });
        assert.deepEqual(plain(p("#1a1a1a")), { r: 26, g: 26, b: 26, a: 1 });
        assert.deepEqual(plain(p("#fff")), { r: 255, g: 255, b: 255, a: 1 });
    } finally { await e.close(); }
});

test("parseColor: hex alpha, percentages, transparent and color(srgb)", async () => {
    const e = contentEnv();
    try {
        const p = e.api.parseColor;
        assert.ok(Math.abs(p("#11223380").a - 128 / 255) < 1e-9);
        const shortAlpha = p("#f008");
        assert.equal(shortAlpha.r, 255);
        assert.equal(shortAlpha.g, 0);
        assert.equal(shortAlpha.b, 0);
        assert.ok(Math.abs(shortAlpha.a - 136 / 255) < 1e-9);
        assert.deepEqual(plain(p("rgb(10% 20% 30%)")), { r: 25.5, g: 51, b: 76.5, a: 1 });
        assert.deepEqual(plain(p("rgba(10, 20, 30, 50%)")), { r: 10, g: 20, b: 30, a: 0.5 });
        assert.deepEqual(plain(p("transparent")), { r: 0, g: 0, b: 0, a: 0 });
        assert.deepEqual(plain(p("color(srgb 0.1 0.2 1 / 50%)")), { r: 25.5, g: 51, b: 255, a: 0.5 });
        assert.equal(p(""), null);
    } finally { await e.close(); }
});

test("parseColor: oklch converts to sRGB and rejects malformed syntax", async () => {
    const e = contentEnv();
    try {
        const p = e.api.parseColor;
        const c = p("oklch(0.7 0.1 200)");
        assert.ok(c);
        assert.ok(Math.abs(c.r - 64.2169) < 0.01, "r=" + c.r);
        assert.ok(Math.abs(c.g - 177.0336) < 0.01, "g=" + c.g);
        assert.ok(Math.abs(c.b - 182.8512) < 0.01, "b=" + c.b);
        assert.equal(c.a, 1);
        const withAlpha = p("oklch(70% 0.1 200deg / 50%)");
        assert.ok(Math.abs(withAlpha.r - c.r) < 1e-6);
        assert.equal(withAlpha.a, 0.5);
        const gray = p("oklch(0.5 0 0)");
        assert.ok(Math.abs(gray.r - 99.0861) < 0.01);
        assert.equal(p("rgb(1, 2)"), null);
        assert.equal(p("rgb(1 2 3 / 1 / 2)"), null);
        assert.equal(p("rgb(10, 20, 30 / 0.5)"), null);
        assert.equal(p("#12345"), null);
        assert.equal(p("oklch(0.5 0.1)"), null);
        assert.equal(p("color(srgb 0.1 0.2)"), null);
    } finally { await e.close(); }
});

test("luminance: black 0, white 1", async () => {
    const e = contentEnv();
    try {
        const { luminance } = e.api;
        assert.equal(luminance({ r: 0, g: 0, b: 0 }), 0);
        assert.ok(Math.abs(luminance({ r: 255, g: 255, b: 255 }) - 1) < 1e-9);
    } finally { await e.close(); }
});

test("invertColor: white maps to configured darkTint, black maps to light", async () => {
    const e = contentEnv();
    try {
        const w = e.api.invertColor({ r: 255, g: 255, b: 255 });
        assert.ok(Math.abs(w.r - 26) < 1e-6 && Math.abs(w.g - 26) < 1e-6 && Math.abs(w.b - 26) < 1e-6);
        const b = e.api.invertColor({ r: 0, g: 0, b: 0 });
        assert.ok(Math.abs(b.r - 243) < 0.1, "black -> " + b.r);
    } finally { await e.close(); }
});

test("invertColor follows darkTint config", async () => {
    const e = contentEnv({ stored: { darkTint: "#000000" } });
    try {
        await e.settle();
        const w = e.api.invertColor({ r: 255, g: 255, b: 255 });
        assert.ok(Math.abs(w.r - 0) < 1e-6);
    } finally { await e.close(); }
});

test("matrixValues: 20 numbers in 4 rows, alpha row fixed", async () => {
    const e = contentEnv();
    try {
        for (const kind of ["invert", "reverse", "dim"]) {
            const nums = e.api.matrixValues(kind).split(/\s+/);
            assert.equal(nums.length, 20, kind + " should have 20 values");
            assert.equal(nums.slice(15).join(" "), "0 0 0 1 0");
        }
        assert.ok(e.api.matrixValues("invert").endsWith("0 0 0 1 0"));
        assert.ok(e.api.matrixValues("invert").includes("0.283 -0.567 -0.567 0 0.9530"));
        assert.ok(e.api.matrixValues("reverse").includes("0 1.1199"));
        assert.ok(e.api.matrixValues("dim").startsWith("0.8 0 0 0 0.2240"));
    } finally { await e.close(); }
});

test("buildStyle contains filter, media selectors and site rule output with shared reverse filter id", async () => {
    const e = contentEnv({ url: "https://www.youtube.com/watch?v=1" });
    try {
        const css = e.api.buildStyle();
        assert.match(css, /-webkit-filter: url\(#adm-filter\) !important/);
        assert.match(css, /img:not\(#adm-never\)/);
        assert.match(css, /\[class\*="avatar"\]:not\(:has\(img\)\):not\(#adm-never\)/);
        assert.match(css, /\/\* Reverse rule \*\//);
        assert.match(css, /#theater-background/);
        assert.match(css, /url\(#adm-reverse-filter\)/);
        assert.doesNotMatch(css, /dark-mode-reverse-filter/);
    } finally { await e.close(); }
});

test("detectAlreadyDark: light page votes light", async () => {
    const e = contentEnv({ html: LIGHT });
    try {
        const r = e.api.detectAlreadyDark();
        assert.equal(r.dark, false);
        assert.ok(r.votes >= 1);
    } finally { await e.close(); }
});

test("detectAlreadyDark: dark page votes dark", async () => {
    const e = contentEnv({ html: DARK });
    try {
        const r = e.api.detectAlreadyDark();
        assert.equal(r.dark, true);
        assert.ok(r.votes >= 1);
    } finally { await e.close(); }
});

test("declaredDarkHint: meta color-scheme dark wins, light-dark depends on prefers-color-scheme", async () => {
    const meta = "<!doctype html><html><head><meta name='color-scheme' content='dark'></head><body></body></html>";
    const e1 = contentEnv({ html: meta });
    const both = "<!doctype html><html><head><meta name='color-scheme' content='light dark'></head><body></body></html>";
    const e2 = contentEnv({ html: both, matchDark: false });
    const e3 = contentEnv({ html: both, matchDark: true });
    try {
        assert.equal(e1.api.declaredDarkHint(), true);
        assert.equal(e2.api.declaredDarkHint(), false);
        assert.equal(e3.api.declaredDarkHint(), true);
    } finally { await e1.close(); await e2.close(); await e3.close(); }
});

test("init: light page gets style, svg, theme-color and active=true", async () => {
    const e = contentEnv({ html: LIGHT });
    try {
        await e.settle();
        const s = e.snapshot();
        assert.equal(s.active, true);
        assert.ok(e.window.document.getElementById("auto-dark-mode-style"));
        assert.ok(e.window.document.getElementById("auto-dark-mode-svg"));
        const meta = e.window.document.querySelector("meta[name='theme-color']");
        assert.equal(meta.getAttribute("content"), "#1a1a1a");
        assert.deepEqual(plain(e.sent), [
            { type: "adm-get-state" },
            { type: "adm-record-host-result", host: "light.example", result: "light" }
        ]);
    } finally { await e.close(); }
});

test("init: already-dark page is skipped when skipWhenDark is on", async () => {
    const e = contentEnv({ html: DARK });
    try {
        await e.settle();
        assert.equal(e.snapshot().active, false);
        assert.equal(e.window.document.getElementById("auto-dark-mode-style"), null);
    } finally { await e.close(); }
});

test("init: cached legacy hostResults dark prevents injection and requests migration", async () => {
    const e = contentEnv({ html: LIGHT, url: "https://cached.example/", stored: { hostResults: { "cached.example": "dark" } } });
    try {
        await e.settle();
        assert.equal(e.snapshot().active, false);
        assert.deepEqual(plain(e.sent), [
            { type: "adm-get-state" },
            { type: "adm-migrate-host-results" }
        ]);
        assert.equal(e.storage.data.hostResults["cached.example"], "dark", "content must not write storage directly");
    } finally { await e.close(); }
});

test("init: enabled=false in storage removes injection", async () => {
    const e = contentEnv({ html: LIGHT, stored: { enabled: false } });
    try {
        await e.settle();
        assert.equal(e.snapshot().active, false);
    } finally { await e.close(); }
});

const INJECTED_IDS = ["auto-dark-mode-style", "auto-dark-mode-svg", "adm-gate", "adm-backdrop"];
const hasInjectedArtifacts = (e) => {
    const d = e.window.document;
    return INJECTED_IDS.some((id) => d.getElementById(id)) || !!d.querySelector("meta[name='theme-color']");
};

test("init: config-first waits for storage before any style, gate or backdrop", async () => {
    const e = contentEnv({ html: LIGHT, holdStorage: true });
    try {
        await e.settle(20);
        assert.equal(e.snapshot().active, false);
        assert.equal(e.snapshot().gateDecided, false);
        assert.equal(hasInjectedArtifacts(e), false, "nothing may be injected before storage resolves");
        e.releaseStorage();
        await e.settle();
        assert.equal(e.snapshot().active, true);
        assert.ok(e.window.document.getElementById("auto-dark-mode-style"));
        assert.ok(e.window.document.getElementById("auto-dark-mode-svg"));
    } finally { await e.close(); }
});

test("init: disabled, excluded and tab-off never inject or show gate when storage resolves", async () => {
    const cases = [
        { name: "disabled", opts: { stored: { enabled: false } } },
        { name: "excluded", opts: { url: "https://sub.excluded.example/", stored: { excludeList: ["excluded.example"] } } },
        { name: "tab-off", opts: { tabState: "off" } }
    ];
    for (const { name, opts } of cases) {
        const e = contentEnv({ html: LIGHT, holdStorage: true, ...opts });
        try {
            const addedIds = [];
            const w = e.window;
            const mo = new w.MutationObserver((mutations) => {
                for (const m of mutations) for (const n of m.addedNodes) if (n && n.nodeType === 1) addedIds.push(n.id || n.tagName);
            });
            mo.observe(w.document.documentElement, { childList: true, subtree: true });
            e.releaseStorage();
            await e.settle();
            mo.disconnect();
            assert.equal(e.snapshot().active, false, name + " active");
            assert.equal(hasInjectedArtifacts(e), false, name + " has no DOM artifacts");
            assert.equal(addedIds.filter((id) => INJECTED_IDS.includes(id) || id === "META").length, 0, name + " never injected " + addedIds.join(","));
        } finally { await e.close(); }
    }
});

test("init: cached dark host record skips injection after config-first decision", async () => {
    const e = contentEnv({
        html: LIGHT, url: "https://cached-first.example/", holdStorage: true,
        stored: { hostResults: { "cached-first.example": { result: "dark", ts: Date.now() } } }
    });
    try {
        await e.settle(20);
        assert.equal(hasInjectedArtifacts(e), false);
        e.releaseStorage();
        await e.settle();
        assert.equal(e.snapshot().active, false);
        assert.equal(e.snapshot().lastDark, true);
        assert.equal(e.window.document.getElementById("auto-dark-mode-style"), null);
        assert.equal(e.window.document.getElementById("adm-gate"), null);
    } finally { await e.close(); }
});

test("init: early tab state messages coalesce and apply after first decision", async () => {
    const e = contentEnv({ html: LIGHT, holdStorage: true });
    try {
        assert.equal(e.trigger({ type: "adm-set-state", state: "on" }).ok, true);
        assert.equal(e.trigger({ type: "adm-set-state", state: "off" }).ok, true);
        assert.equal(e.snapshot().active, false);
        assert.equal(e.snapshot().tabState, "auto");
        assert.equal(hasInjectedArtifacts(e), false);
        e.releaseStorage();
        await e.settle(250);
        assert.equal(e.snapshot().tabState, "off");
        assert.equal(e.snapshot().active, false);
        assert.equal(e.window.document.getElementById("auto-dark-mode-style"), null);
        assert.equal(e.window.document.getElementById("adm-gate"), null);
    } finally { await e.close(); }
});

test("init: early config-changed message applies after first decision", async () => {
    const e = contentEnv({ html: LIGHT, holdStorage: true });
    try {
        e.storage.data.enabled = false;
        e.trigger({ type: "adm-config-changed" });
        assert.equal(hasInjectedArtifacts(e), false, "config change must not refresh before storage resolves");
        e.releaseStorage();
        await e.settle(250);
        assert.equal(e.snapshot().cfg.enabled, false);
        assert.equal(e.snapshot().active, false);
        assert.equal(e.window.document.getElementById("auto-dark-mode-style"), null);
        assert.equal(e.window.document.getElementById("adm-gate"), null);
    } finally { await e.close(); }
});

test("excludeList entry excludes apex and all subdomains, with label boundary", async () => {
    const apex = contentEnv({ html: LIGHT, url: "https://youku.com/" });
    const www = contentEnv({ html: LIGHT, url: "https://www.youku.com/" });
    const sub = contentEnv({ html: LIGHT, url: "https://v.youku.com/" });
    const sibling = contentEnv({ html: LIGHT, url: "https://notyouku.com/" });
    try {
        await apex.settle();
        await www.settle();
        await sub.settle();
        await sibling.settle();
        assert.equal(apex.snapshot().active, false, "apex youku.com is excluded");
        assert.equal(www.snapshot().active, false, "www.youku.com is excluded by entry youku.com");
        assert.equal(sub.snapshot().active, false, "v.youku.com is excluded by entry youku.com");
        assert.equal(sibling.snapshot().active, true, "notyouku.com stays active (label boundary)");
    } finally { await apex.close(); await www.close(); await sub.close(); await sibling.close(); }
});

test("adm-set-state on forces dark on an already-dark page; off removes it", async () => {
    const e = contentEnv({ html: DARK });
    try {
        await e.settle();
        assert.equal(e.snapshot().active, false);
        e.trigger({ type: "adm-set-state", state: "on" });
        assert.equal(e.snapshot().active, true);
        assert.equal(e.snapshot().tabState, "on");
        e.trigger({ type: "adm-set-state", state: "off" });
        assert.equal(e.snapshot().active, false);
        assert.equal(e.window.document.getElementById("auto-dark-mode-style"), null);
    } finally { await e.close(); }
});

test("adm-config-changed with enabled=false removes injected style", async () => {
    const e = contentEnv({ html: LIGHT });
    try {
        await e.settle();
        assert.equal(e.snapshot().active, true);
        e.storage.data.enabled = false;
        e.trigger({ type: "adm-config-changed" });
        await e.settle(30);
        assert.equal(e.snapshot().active, false);
        assert.equal(e.window.document.getElementById("auto-dark-mode-style"), null);
    } finally { await e.close(); }
});

test("tint change rebuilds filter offsets", async () => {
    const e = contentEnv({ html: LIGHT, stored: { darkTint: "#1a1a1a" } });
    try {
        await e.settle();
        const before = e.window.document.querySelector("#adm-filter feColorMatrix").getAttribute("values");
        e.storage.data.darkTint = "#000000";
        e.trigger({ type: "adm-config-changed" });
        await e.settle(30);
        const after = e.window.document.querySelector("#adm-filter feColorMatrix").getAttribute("values");
        assert.notEqual(before, after);
        assert.ok(e.snapshot().active);
    } finally { await e.close(); }
});

test("shadow root: injectIntoShadow adds style + filter svg; clearShadowStyles removes them", async () => {
    const e = contentEnv({ html: "<!doctype html><html><head></head><body><div id='host'></div></body></html>" });
    try {
        await e.settle();
        const root = e.window.document.getElementById("host").attachShadow({ mode: "open" });
        e.api.injectIntoShadow(root);
        const style = root.querySelector("#auto-dark-mode-shadow-style");
        assert.ok(style, "shadow style injected");
        assert.match(style.textContent, /-webkit-filter: url\(#adm-filter\)/);
        assert.ok(root.querySelector("svg[data-adm-shadow]"), "shadow svg injected");
        assert.equal(e.snapshot().shadowInjectionsCount, 1);
        assert.equal(e.snapshot().shadowObserverCount, 1);
        e.api.injectIntoShadow(root);
        assert.equal(e.snapshot().shadowObserverCount, 1, "observer reused on repeated injection");
        e.api.clearShadowStyles();
        assert.equal(root.querySelector("#auto-dark-mode-shadow-style"), null);
        assert.equal(root.querySelector("svg[data-adm-shadow]"), null);
        assert.equal(e.snapshot().shadowInjectionsCount, 0);
        assert.equal(e.snapshot().shadowObserverCount, 0);
        assert.equal(e.snapshot().hasAttachShadowHook, false);
    } finally { await e.close(); }
});

test("init: expired cached dark record is ignored; light page gets injected and sends fresh light record", async () => {
    const url = "https://expired.example/";
    const expiredTs = Date.now() - 2592000000 - 1000;
    const e = contentEnv({ html: LIGHT, url, stored: { hostResults: { "expired.example": { result: "dark", ts: expiredTs } } } });
    try {
        await e.settle();
        assert.equal(e.snapshot().active, true);
        assert.ok(e.sent.some((m) => m.type === "adm-record-host-result" && m.host === "expired.example" && m.result === "light"));
        assert.ok(e.sent.some((m) => m.type === "adm-migrate-host-results"));
        assert.equal(e.storage.data.hostResults["expired.example"].result, "dark", "content must not write storage directly");
    } finally { await e.close(); }
});

test("content: sends light hostResult message on detection without touching storage", async () => {
    const url = "https://throttle.example/";
    const oldTs = Date.now() - 1000;
    const e = contentEnv({ html: LIGHT, url, stored: { hostResults: { "throttle.example": { result: "light", ts: oldTs } } } });
    try {
        await e.settle();
        assert.ok(e.sent.some((m) => m.type === "adm-record-host-result" && m.host === "throttle.example" && m.result === "light"));
        assert.equal(e.storage.data.hostResults["throttle.example"].ts, oldTs);
    } finally { await e.close(); }
});

test("content: sends light hostResult message when cached record is older than 24h", async () => {
    const url = "https://refresh.example/";
    const oldTs = Date.now() - 86400000 - 5000;
    const e = contentEnv({ html: LIGHT, url, stored: { hostResults: { "refresh.example": { result: "light", ts: oldTs } } } });
    try {
        await e.settle();
        assert.ok(e.sent.some((m) => m.type === "adm-record-host-result" && m.host === "refresh.example" && m.result === "light"));
        assert.equal(e.storage.data.hostResults["refresh.example"].ts, oldTs);
    } finally { await e.close(); }
});

test("adm-set-state rejects invalid states without changing state or injection", async () => {
    const e = contentEnv({ html: LIGHT });
    try {
        await e.settle();
        assert.equal(e.snapshot().active, true);
        const res = e.trigger({ type: "adm-set-state", state: "garbage" });
        assert.equal(res.ok, false);
        assert.equal(res.error, "invalid-state");
        assert.equal(e.snapshot().tabState, "auto");
        assert.equal(e.snapshot().active, true);
        const missing = e.trigger({ type: "adm-set-state" });
        assert.equal(missing.ok, false);
        assert.equal(e.snapshot().tabState, "auto");
    } finally { await e.close(); }
});

test("content ignores invalid tab state returned by background", async () => {
    const e = contentEnv({ html: LIGHT, tabState: "garbage" });
    try {
        await e.settle();
        assert.equal(e.snapshot().tabState, "auto");
        assert.equal(e.snapshot().active, true);
    } finally { await e.close(); }
});

test("shadow observers are disconnected and rebuilt across off/on cycles", async () => {
    const e = contentEnv({ html: LIGHT });
    try {
        await e.settle();
        const host = e.window.document.createElement("div");
        e.window.document.body.appendChild(host);
        const root = host.attachShadow({ mode: "open" });
        await e.settle(20);
        assert.ok(root.querySelector("#auto-dark-mode-shadow-style"));
        assert.equal(e.snapshot().shadowInjectionsCount, 1);
        assert.equal(e.snapshot().shadowObserverCount, 1);
        for (let i = 0; i < 5; i++) {
            e.trigger({ type: "adm-set-state", state: "off" });
            assert.equal(e.snapshot().shadowInjectionsCount, 0);
            assert.equal(e.snapshot().shadowObserverCount, 0);
            assert.equal(e.snapshot().hasAttachShadowHook, false);
            assert.equal(root.querySelector("#auto-dark-mode-shadow-style"), null);
            e.trigger({ type: "adm-set-state", state: "on" });
            assert.equal(e.snapshot().shadowInjectionsCount, 1);
            assert.equal(e.snapshot().shadowObserverCount, 1);
            assert.equal(e.snapshot().hasAttachShadowHook, true);
            assert.ok(root.querySelector("#auto-dark-mode-shadow-style"));
        }
    } finally { await e.close(); }
});

test("shadow root attached after node insertion is caught without polling", async () => {
    const e = contentEnv({ html: LIGHT });
    try {
        await e.settle();
        const host = e.window.document.createElement("div");
        e.window.document.body.appendChild(host);
        await e.settle(260);
        assert.equal(e.snapshot().shadowObserverCount, 0);
        const root = host.attachShadow({ mode: "open" });
        await e.settle(20);
        assert.ok(root.querySelector("#auto-dark-mode-shadow-style"));
        assert.equal(e.snapshot().shadowObserverCount, 1);
        root.innerHTML = "<span>hi</span>";
        await e.settle(20);
        assert.ok(root.querySelector("span"));
        assert.ok(root.querySelector("#auto-dark-mode-shadow-style"), "style restored after page replaces shadow content");
        assert.equal(e.snapshot().shadowObserverCount, 1);
    } finally { await e.close(); }
});

test("shadow styles and observers are cleaned up when theme is removed", async () => {
    const e = contentEnv({ html: LIGHT });
    try {
        await e.settle();
        const host = e.window.document.createElement("div");
        e.window.document.body.appendChild(host);
        const root = host.attachShadow({ mode: "open" });
        await e.settle(20);
        assert.equal(e.snapshot().shadowObserverCount, 1);
        e.trigger({ type: "adm-set-state", state: "off" });
        assert.equal(e.snapshot().shadowObserverCount, 0);
        assert.equal(root.querySelector("#auto-dark-mode-shadow-style"), null);
        assert.equal(root.querySelector("svg[data-adm-shadow]"), null);
        assert.equal(e.snapshot().hasAttachShadowHook, false);
    } finally { await e.close(); }
});

test("SPA attribute changes reclassify scanned elements, and off/on rescans after clearing classes", async () => {
    const e = contentEnv({ html: LIGHT });
    try {
        await e.settle();
        const doc = e.window.document;
        const el = doc.createElement("div");
        doc.body.appendChild(el);
        await e.settle(20);
        assert.equal(el.classList.contains("adm-media-bg"), false);
        el.style.backgroundImage = "url(https://example.test/a.png)";
        await e.settle(20);
        assert.equal(el.classList.contains("adm-media-bg"), true, "new background image is classified");
        el.style.backgroundImage = "none";
        await e.settle(20);
        assert.equal(el.classList.contains("adm-media-bg"), false, "removed background image loses class");
        el.style.backgroundImage = "url(https://example.test/b.png)";
        await e.settle(20);
        assert.equal(el.classList.contains("adm-media-bg"), true);
        e.trigger({ type: "adm-set-state", state: "off" });
        assert.equal(el.classList.contains("adm-media-bg"), false, "off clears classification classes");
        e.trigger({ type: "adm-set-state", state: "on" });
        assert.equal(el.classList.contains("adm-media-bg"), true, "on rescans even previously seen elements");
    } finally { await e.close(); }
});

test("shadow root attribute changes reclassify elements without full reinjection", async () => {
    const e = contentEnv({ html: LIGHT });
    try {
        await e.settle();
        const host = e.window.document.createElement("div");
        e.window.document.body.appendChild(host);
        const root = host.attachShadow({ mode: "open" });
        await e.settle(20);
        const el = e.window.document.createElement("div");
        root.appendChild(el);
        await e.settle(20);
        assert.equal(el.classList.contains("adm-media-bg"), false);
        el.className = "emoji-picker";
        await e.settle(20);
        assert.equal(el.classList.contains("adm-host-reverse"), true);
        el.className = "";
        await e.settle(20);
        assert.equal(el.classList.contains("adm-host-reverse"), false);
        assert.equal(e.snapshot().shadowObserverCount, 1);
    } finally { await e.close(); }
});
