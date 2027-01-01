import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM, VirtualConsole } from "jsdom";
import { read, makeStorage } from "./helpers/env.mjs";

function mountPopup({ url, stored = {} } = {}) {
    const html = read("dist/popup.html").replace(/<script[^>]*><\/script>/g, "");
    const vc = new VirtualConsole();
    vc.on("jsdomError", () => {});
    const dom = new JSDOM(html, { url: "https://popup.example/", runScripts: "outside-only", virtualConsole: vc });
    const w = dom.window;
    const storage = makeStorage(stored);
    const runtimeMessages = [];
    const tabMessages = [];
    let opened = 0;
    w.chrome = {
        storage: storage.api,
        tabs: {
            query(q, cb) { cb([{ id: 7, url }]); },
            sendMessage(id, msg) { tabMessages.push({ id, msg }); return Promise.resolve(); }
        },
        runtime: {
            sendMessage(msg, cb) {
                runtimeMessages.push(msg);
                if (msg.type === "adm-get-tab-state") cb({ state: "on" });
                else cb({ ok: true });
            },
            openOptionsPage() { opened++; }
        }
    };
    w.eval(read("dist/popup.js"));
    return {
        w, storage, runtimeMessages, tabMessages,
        get opened() { return opened; },
        async settle(ms = 30) { await new Promise((r) => setTimeout(r, ms)); },
        close() { w.close(); }
    };
}

test("popup renders state and sends state messages on click; settings opens options", async () => {
    const p = mountPopup({ url: "https://mail.google.com/inbox" });
    const w = p.w;
    await p.settle(20);
    assert.equal(w.document.getElementById("status").textContent, "本页强制开启夜间模式");
    const onBtn = w.document.querySelector('.seg button[data-state="on"]');
    assert.ok(onBtn.classList.contains("active"));
    const offBtn = w.document.querySelector('.seg button[data-state="off"]');
    offBtn.click();
    assert.equal(w.document.getElementById("status").textContent, "本页已关闭夜间模式");
    assert.deepEqual(JSON.parse(JSON.stringify(p.runtimeMessages.at(-1))), { type: "adm-set-state", tabId: 7, state: "off" });
    assert.deepEqual(JSON.parse(JSON.stringify(p.tabMessages.at(-1))), { id: 7, msg: { type: "adm-set-state", state: "off" } });
    w.document.getElementById("settings").click();
    assert.equal(p.opened, 1);
    p.close();
});

test("popup toggles the registrable domain in storage and removes exactly that entry", async () => {
    const p = mountPopup({ url: "https://mail.google.com/inbox", stored: { excludeList: ["youku.com"] } });
    await p.settle();
    const w = p.w;
    const toggle = w.document.getElementById("exclude-toggle");
    assert.equal(w.document.getElementById("exclude-site").textContent, "google.com");
    assert.equal(toggle.checked, false);
    assert.equal(toggle.disabled, false);
    assert.match(w.document.getElementById("exclude-hint").textContent, /排除 google\.com 及其子域/);
    toggle.click();
    await p.settle();
    assert.equal(toggle.checked, true);
    assert.equal(toggle.disabled, false);
    assert.deepEqual(JSON.parse(JSON.stringify(p.storage.data.excludeList)), ["youku.com", "google.com"]);
    assert.match(w.document.getElementById("exclude-hint").textContent, /已排除 google\.com 及其子域/);
    toggle.click();
    await p.settle();
    assert.equal(toggle.checked, false);
    assert.deepEqual(JSON.parse(JSON.stringify(p.storage.data.excludeList)), ["youku.com"]);
    assert.match(w.document.getElementById("exclude-hint").textContent, /排除 google\.com 及其子域/);
    p.close();
});

test("popup removes an exact site entry when switching off", async () => {
    const p = mountPopup({ url: "https://www.google.com/", stored: { excludeList: ["google.com"] } });
    await p.settle();
    const toggle = p.w.document.getElementById("exclude-toggle");
    assert.equal(toggle.checked, true);
    assert.equal(toggle.disabled, false);
    toggle.click();
    await p.settle();
    assert.equal(toggle.checked, false);
    assert.deepEqual(JSON.parse(JSON.stringify(p.storage.data.excludeList)), []);
    p.close();
});

test("popup locks the switch and shows the source when a narrower entry already excludes the page", async () => {
    const p = mountPopup({ url: "https://mail.google.com/", stored: { excludeList: ["mail.google.com"] } });
    await p.settle();
    const toggle = p.w.document.getElementById("exclude-toggle");
    assert.equal(p.w.document.getElementById("exclude-site").textContent, "google.com");
    assert.equal(toggle.checked, true);
    assert.equal(toggle.disabled, true);
    assert.match(p.w.document.getElementById("exclude-hint").textContent, /已由 mail\.google\.com 排除/);
    toggle.click();
    await p.settle();
    assert.deepEqual(JSON.parse(JSON.stringify(p.storage.data.excludeList)), ["mail.google.com"]);
    p.close();
});

test("popup uses private suffix boundaries, IP hosts, and rejects unsupported pages", async () => {
    const privateSuffix = mountPopup({ url: "https://alice.github.io/repo", stored: { excludeList: [] } });
    await privateSuffix.settle();
    const privateToggle = privateSuffix.w.document.getElementById("exclude-toggle");
    assert.equal(privateSuffix.w.document.getElementById("exclude-site").textContent, "alice.github.io");
    privateToggle.click();
    await privateSuffix.settle();
    assert.deepEqual(JSON.parse(JSON.stringify(privateSuffix.storage.data.excludeList)), ["alice.github.io"]);
    privateSuffix.close();

    const ip = mountPopup({ url: "http://192.168.1.20:8080/admin", stored: { excludeList: [] } });
    await ip.settle();
    assert.equal(ip.w.document.getElementById("exclude-site").textContent, "192.168.1.20");
    ip.w.document.getElementById("exclude-toggle").click();
    await ip.settle();
    assert.deepEqual(JSON.parse(JSON.stringify(ip.storage.data.excludeList)), ["192.168.1.20"]);
    ip.close();

    const unsupported = mountPopup({ url: "chrome://extensions/", stored: {} });
    await unsupported.settle();
    const toggle = unsupported.w.document.getElementById("exclude-toggle");
    assert.equal(toggle.checked, false);
    assert.equal(toggle.disabled, true);
    assert.match(unsupported.w.document.getElementById("exclude-hint").textContent, /不支持/);
    unsupported.close();
});
