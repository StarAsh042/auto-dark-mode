import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { read } from "./helpers/env.mjs";

function loadSite() {
    const ctx = { console, URL };
    vm.createContext(ctx);
    vm.runInContext(read("tests/.build/shared.js"), ctx);
    return ctx.__shared.site;
}

test("site key uses the registrable domain, private suffix boundary, or host fallback", () => {
    const site = loadSite();
    assert.equal(site.getSiteKey("mail.google.com"), "google.com");
    assert.equal(site.getSiteKey("WWW.BBC.CO.UK."), "bbc.co.uk");
    assert.equal(site.getSiteKey("alice.github.io"), "alice.github.io");
    assert.equal(site.getSiteKey("192.168.1.10"), "192.168.1.10");
    assert.equal(site.getSiteKey("localhost"), "localhost");
    assert.equal(site.getSiteKey(""), "");
});

test("hostnameFromUrl accepts only http(s) URLs with a host", () => {
    const site = loadSite();
    assert.equal(site.hostnameFromUrl("https://Mail.Google.com:8443/inbox"), "mail.google.com");
    assert.equal(site.hostnameFromUrl("http://192.168.1.20/admin"), "192.168.1.20");
    assert.equal(site.hostnameFromUrl("chrome://extensions/"), "");
    assert.equal(site.hostnameFromUrl("file:///C:/tmp/a.html"), "");
    assert.equal(site.hostnameFromUrl("not a url"), "");
    assert.equal(site.hostnameFromUrl(undefined), "");
});

test("site exclusion state distinguishes exact, covered, and unexcluded", () => {
    const site = loadSite();
    const plain = (x) => JSON.parse(JSON.stringify(x));
    assert.deepEqual(plain(site.getSiteExclusionState("mail.google.com", ["google.com"])), { site: "google.com", excluded: true, exact: true, entry: "google.com" });
    assert.deepEqual(plain(site.getSiteExclusionState("mail.google.com", ["mail.google.com"])), { site: "google.com", excluded: true, exact: false, entry: "mail.google.com" });
    assert.deepEqual(plain(site.getSiteExclusionState("mail.google.com", ["mail.google.com", "google.com"])), { site: "google.com", excluded: true, exact: true, entry: "google.com" });
    assert.deepEqual(plain(site.getSiteExclusionState("alice.github.io", ["github.io"])), { site: "alice.github.io", excluded: true, exact: false, entry: "github.io" });
    assert.deepEqual(plain(site.getSiteExclusionState("mail.google.com", ["youku.com"])), { site: "google.com", excluded: false, exact: false, entry: "" });
    assert.deepEqual(plain(site.getSiteExclusionState("", ["google.com"])), { site: "", excluded: false, exact: false, entry: "" });
});
