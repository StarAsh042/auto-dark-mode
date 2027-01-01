import { test } from "node:test";
import assert from "node:assert/strict";
import { read } from "./helpers/env.mjs";

const TOKENS = {
    "--bg": "#14161b",
    "--surface": "#1c1f26",
    "--text": "#e3e6eb",
    "--text-strong": "#f2f4f7",
    "--muted": "#9aa1ac",
    "--hint": "#8a919d",
    "--border": "#2f3440",
    "--accent": "#e8b04b",
    "--danger": "#ff7b72",
    "--text-on-accent": "#1b1c1f"
};

test("theme.css defines the shared dark palette and both pages link it before their styles", () => {
    const css = read("dist/theme.css");
    assert.match(css, /:root\s*\{[\s\S]*color-scheme:\s*dark\s*;/);
    for (const [token, value] of Object.entries(TOKENS)) {
        assert.match(css, new RegExp(token + "\\s*:\\s*" + value + "\\s*;"), token);
    }
    for (const page of ["dist/options.html", "dist/popup.html"]) {
        const html = read(page);
        assert.equal((html.match(/<link[^>]*href="theme\.css"/g) || []).length, 1, page + " links theme.css once");
        assert.ok(html.indexOf('href="theme.css"') < html.indexOf("<style>"), page + " links theme.css before inline styles");
    }
});

test("options page keeps its dark palette through shared variables", () => {
    const options = read("dist/options.html");
    assert.match(options, /body \{[^}]*background:\s*var\(--bg\)[^}]*color:\s*var\(--text\)/);
    assert.match(options, /button \{[^}]*background:\s*var\(--accent\)[^}]*color:\s*var\(--text-on-accent\)/);
    assert.match(options, /button\.secondary \{[^}]*background:\s*var\(--hover\)[^}]*color:\s*var\(--text-input\)/);
    assert.match(options, /\.host-list \.remove:hover \{[^}]*var\(--danger\)/);
    assert.equal(/color-scheme:\s*dark/.test(options), false, "color-scheme comes from theme.css");
});

test("popup uses the settings palette and drops every old light or green/red literal", () => {
    const popup = read("dist/popup.html");
    assert.match(popup, /body \{[^}]*background:\s*var\(--bg\)[^}]*color:\s*var\(--text\)/);
    assert.match(popup, /\.seg button \{[^}]*background:\s*var\(--surface\)[^}]*color:\s*var\(--text\)/);
    assert.match(popup, /\.seg button\.active \{[^}]*background:\s*var\(--accent\)[^}]*color:\s*var\(--text-on-accent\)/);
    assert.match(popup, /\.seg button\[data-state="off"\]\.active \{[^}]*var\(--danger\)[^}]*var\(--danger\)/);
    assert.match(popup, /\.exclude-toggle input:checked \{[^}]*var\(--accent\)/);
    assert.match(popup, /\.exclude-toggle input:checked::after \{[^}]*var\(--text-on-accent\)/);
    assert.match(popup, /#settings \{[^}]*background:\s*var\(--hover\)[^}]*color:\s*var\(--text\)/);
    assert.equal(/#fff\b|#fafafa|#f0f0f0|#d0d0d0|#2e7d32|#b71c1c|#b0b0b0|#f5f5f5|#fafafa|#222\b|#444\b|#666\b|#777\b|#eee\b/i.test(popup), false, "popup should not keep old palette literals");
});
