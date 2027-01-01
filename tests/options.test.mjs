import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM, VirtualConsole } from "jsdom";
import { read, makeStorage, attachBackground } from "./helpers/env.mjs";

test("options loads config, migrates host records, saves normalized list, removes host record, reacts to clear", async () => {
    const html = read("dist/options.html").replace(/<script[^>]*><\/script>/g, "");
    const vc = new VirtualConsole();
    vc.on("jsdomError", () => {});
    const dom = new JSDOM(html, { url: "chrome-extension://abc/options.html", runScripts: "outside-only", virtualConsole: vc });
    const w = dom.window;
    const storage = makeStorage({
        darkTint: "#222222",
        excludeList: ["a.com"],
        hostResults: { "z.com": "dark", "a.com": "light" }
    });
    const bg = attachBackground(w, storage);
    w.eval(read("dist/options.js"));
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(w.document.getElementById("darkTint").value, "#222222");
    assert.equal(w.document.getElementById("excludeList").value, "a.com");
    const items = [...w.document.querySelectorAll("#hostList li")];
    assert.equal(items.length, 2);
    assert.match(items[0].textContent, /a\.com.*浅色/);
    assert.match(items[1].textContent, /z\.com.*暗色/);
    // legacy strings were migrated to {result, ts} records and written back
    for (const host of ["a.com", "z.com"]) {
        const rec = storage.data.hostResults[host];
        assert.equal(typeof rec, "object");
        assert.equal(typeof rec.ts, "number");
    }
    w.document.getElementById("excludeList").value = "https://b.com/x\nwww.douyu.com\nb.com";
    w.document.getElementById("enabled").checked = false;
    w.document.getElementById("save").click();
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(storage.data.enabled, false);
    assert.equal(storage.data.darkTint, "#222222");
    assert.deepEqual(JSON.parse(JSON.stringify(storage.data.excludeList)), ["b.com", "www.douyu.com"]);
    const aTs = storage.data.hostResults["a.com"].ts;
    // remove z.com record
    items[1].querySelector("button").click();
    await new Promise((r) => setTimeout(r, 20));
    assert.deepEqual(JSON.parse(JSON.stringify(storage.data.hostResults)), { "a.com": { result: "light", ts: aTs } });
    assert.equal(w.document.querySelectorAll("#hostList li").length, 1);
    // clear all records
    w.document.getElementById("clearHosts").click();
    await new Promise((r) => setTimeout(r, 20));
    assert.deepEqual(JSON.parse(JSON.stringify(storage.data.hostResults)), {});
    assert.match(w.document.getElementById("hostList").textContent, /尚无记录/);
    assert.deepEqual(bg.sent.map((m) => m.type), ["adm-migrate-host-results", "adm-remove-host-result", "adm-clear-host-results"]);
    w.close();
});

test("options: expired and malformed host records are dropped from display and storage", async () => {
    const html = read("dist/options.html").replace(/<script[^>]*><\/script>/g, "");
    const vc = new VirtualConsole();
    vc.on("jsdomError", () => {});
    const dom = new JSDOM(html, { url: "chrome-extension://abc/options.html", runScripts: "outside-only", virtualConsole: vc });
    const w = dom.window;
    const now = Date.now();
    const storage = makeStorage({
        hostResults: {
            "fresh.example": { result: "dark", ts: now - 1000 },
            "expired.example": { result: "dark", ts: now - 2592000000 - 1000 },
            "bad.example": { result: "purple", ts: now },
            "badts.example": { result: "dark", ts: "yesterday" }
        }
    });
    attachBackground(w, storage);
    w.eval(read("dist/options.js"));
    await new Promise((r) => setTimeout(r, 20));
    const hosts = Object.keys(storage.data.hostResults);
    assert.deepEqual(hosts, ["fresh.example"]);
    const items = [...w.document.querySelectorAll("#hostList li")];
    assert.equal(items.length, 1);
    assert.match(items[0].textContent, /fresh\.example.*暗色/);
    assert.deepEqual(Object.keys(storage.data.hostResults), ["fresh.example"]);
    assert.equal(Object.keys(storage.data.hostResults["fresh.example"]).sort().join(","), "result,ts");
    w.close();
});

test("options: invalid darkTint displays default and saved tint is normalized", async () => {
    const html = read("dist/options.html").replace(/<script[^>]*><\/script>/g, "");
    const vc = new VirtualConsole();
    vc.on("jsdomError", () => {});
    const dom = new JSDOM(html, { url: "chrome-extension://abc/options.html", runScripts: "outside-only", virtualConsole: vc });
    const w = dom.window;
    const storage = makeStorage({ darkTint: "not-a-color" });
    attachBackground(w, storage);
    w.eval(read("dist/options.js"));
    await new Promise((r) => setTimeout(r, 20));
    const input = w.document.getElementById("darkTint");
    assert.equal(input.value, "#1a1a1a");
    assert.equal(w.document.getElementById("darkTintValue").textContent, "#1a1a1a");
    input.value = "#ABCDEF";
    w.document.getElementById("save").click();
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(storage.data.darkTint, "#abcdef");
    assert.equal(input.value, "#abcdef");
    w.close();
});
