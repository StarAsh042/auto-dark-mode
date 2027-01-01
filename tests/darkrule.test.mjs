import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { read } from "./helpers/env.mjs";

let matcher;
function loadMatcher() {
    if (!matcher) {
        const ctx = { console, URL };
        vm.createContext(ctx);
        vm.runInContext(read("tests/.build/shared.js"), ctx);
        matcher = ctx.__shared.matcher;
    }
    return matcher;
}
function evalRules(url) {
    return loadMatcher().darkModeRule(url);
}

test("youtube.com gets a reverse rule block using shared filter id and custom CSS", () => {
    const out = evalRules("https://www.youtube.com/watch?v=1");
    assert.match(out, /^\/\* Reverse rule \*\//);
    assert.match(out, /#theater-background/);
    assert.match(out, /url\(#adm-reverse-filter\)/);
    assert.doesNotMatch(out, /dark-mode-reverse-filter/);
    assert.match(out, /\/\* Custom rules \*\//);
    assert.match(out, /#player-theater-container/);
});

test("unknown host produces empty string", () => {
    assert.equal(evalRules("https://unknown-host.invalid/"), "");
});

test("plain site pattern enforces label boundary: notyoutube.com is not matched", () => {
    assert.equal(evalRules("https://notyoutube.com/"), "");
});

test("ebay.* wildcard matches label-level hosts but not ebayx.com", () => {
    assert.equal(evalRules("https://ebayx.com/"), "");
    for (const url of ["https://ebay.com/", "https://www.ebay.com/", "https://ebay.de/", "https://www.ebay.co.uk/"]) {
        const out = evalRules(url);
        assert.match(out, /\[style\*="background-image: url"\]/, url);
    }
});

test("matched block with only NO INVERT still emits reverse-rule header", () => {
    const out = evalRules("https://docs.microsoft.com/");
    assert.match(out, /\/\* Reverse rule \*\//);
    assert.match(out, /\.theme-dark/);
    assert.doesNotMatch(out, /Custom rules/);
});

test("D10: any URL line in a block can match, not only the first", () => {
    const out = evalRules("https://rubydoc.info/gems/foo");
    assert.notEqual(out, "");
    assert.match(out, /\/\* Reverse rule \*\//);
});

test("invalid URL returns empty string without throwing", () => {
    assert.equal(evalRules("not a url"), "");
    assert.equal(evalRules(""), "");
});
