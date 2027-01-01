import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { read } from "./helpers/env.mjs";

function loadBackground(options = {}) {
    const session = { data: {} };
    const local = { data: { ...(options.local || {}) } };
    let failNextLocalSet = false;
    const localChanged = [];
    const msgListeners = [];
    const upd = [], rem = [];
    const badges = {};
    const colors = {};
    const sent = [];
    let queryCalls = 0;
    const clone = (value) => value === undefined ? undefined : JSON.parse(JSON.stringify(value));
    const defer = (fn) => { if (options.delayed) setTimeout(fn, 4); else fn(); };
    const deferLocal = (fn) => { if (options.delayedLocal) setTimeout(fn, 4); else fn(); };
    const runtime = { onMessage: { addListener(fn) { msgListeners.push(fn); } } };
    const chrome = {
        storage: {
            local: {
                get(key, cb) {
                    const value = clone(local.data[key]);
                    deferLocal(() => cb({ [key]: value }));
                },
                set(obj, cb) {
                    const copy = clone(obj);
                    deferLocal(() => {
                        if (failNextLocalSet) {
                            failNextLocalSet = false;
                            runtime.lastError = { message: 'quota exceeded' };
                            if (cb) cb();
                            runtime.lastError = undefined;
                            return;
                        }
                        const changes = {};
                        for (const k of Object.keys(copy)) changes[k] = { oldValue: local.data[k], newValue: copy[k] };
                        Object.assign(local.data, copy);
                        if (cb) cb();
                        for (const fn of localChanged) fn(changes, 'local');
                    });
                }
            },
            session: {
                get(key, cb) {
                    const value = clone(session.data[key]);
                    defer(() => cb({ [key]: value }));
                },
                set(obj, cb) {
                    const copy = clone(obj);
                    defer(() => { Object.assign(session.data, copy); if (cb) cb(); });
                }
            },
            onChanged: { addListener(fn) { localChanged.push(fn); } }
        },
        action: {
            setBadgeText({ tabId, text }) { badges[tabId] = text; return Promise.resolve(); },
            setBadgeBackgroundColor({ tabId, color }) { colors[tabId] = color; return Promise.resolve(); }
        },
        tabs: {
            onUpdated: { addListener(fn) { upd.push(fn); } },
            onRemoved: { addListener(fn) { rem.push(fn); } },
            query(q, cb) { queryCalls++; cb([{ id: 1 }, { id: 2 }]); },
            sendMessage(id, msg) { sent.push({ id, msg }); return Promise.resolve(); }
        },
        runtime
    };
    const ctx = { chrome, console };
    vm.createContext(ctx);
    vm.runInContext(read("dist/background.js"), ctx);
    const send = (msg, sender = {}) => new Promise((resolve) => {
        for (const fn of msgListeners) fn(msg, sender, (v) => resolve(v));
    });
    const tick = () => new Promise((r) => setTimeout(r, 5));
    return {
        session, local, localChanged, msgListeners, upd, rem, badges, colors, sent, send, tick,
        failNextLocalSet() { failNextLocalSet = true; },
        get queryCalls() { return queryCalls; }
    };
}

test("adm-get-tab-state returns auto by default", async () => {
    const b = loadBackground();
    assert.deepEqual(JSON.parse(JSON.stringify(await b.send({ type: "adm-get-tab-state", tabId: 5 }))), { state: "auto" });
});

test("adm-set-state stores state, updates badge, and adm-get-state reads by sender tab", async () => {
    const b = loadBackground();
    const res = await b.send({ type: "adm-set-state", tabId: 5, state: "on" });
    assert.equal(res.ok, true);
    assert.equal(b.badges[5], "ON");
    assert.deepEqual(JSON.parse(JSON.stringify(b.session.data.tabStates)), { 5: { state: "on" } });
    assert.deepEqual(JSON.parse(JSON.stringify(await b.send({ type: "adm-get-state" }, { tab: { id: 5 } }))), { state: "on" });
    await b.send({ type: "adm-set-state", tabId: 5, state: "off" });
    assert.equal(b.badges[5], "OFF");
});

test("adm-get-state without sender.tab returns auto", async () => {
    const b = loadBackground();
    assert.deepEqual(JSON.parse(JSON.stringify(await b.send({ type: "adm-get-state" }))), { state: "auto" });
});

test("tabs.onUpdated status loading resets tab state to auto and clears badge", async () => {
    const b = loadBackground();
    await b.send({ type: "adm-set-state", tabId: 5, state: "on" });
    b.upd[0](5, { status: "loading" });
    await b.tick();
    assert.deepEqual(JSON.parse(JSON.stringify(b.session.data.tabStates)), { 5: { state: "auto" } });
    assert.equal(b.badges[5], "");
});

test("tabs.onRemoved deletes tab state", async () => {
    const b = loadBackground();
    await b.send({ type: "adm-set-state", tabId: 5, state: "on" });
    b.rem[0](5);
    await b.tick();
    assert.deepEqual(JSON.parse(JSON.stringify(b.session.data.tabStates)), {});
});

test("storage.onChanged local with only hostResults does not notify tabs", () => {
    const b = loadBackground();
    b.localChanged[0]({ hostResults: { newValue: { a: "dark" } } }, "local");
    assert.equal(b.queryCalls, 0);
});

test("storage.onChanged local with config key notifies all tabs; session area ignored", async () => {
    const b = loadBackground();
    b.localChanged[0]({ enabled: { newValue: false } }, "local");
    await b.tick();
    assert.equal(b.queryCalls, 1);
    assert.deepEqual(JSON.parse(JSON.stringify(b.sent)), [{ id: 1, msg: { type: "adm-config-changed" } }, { id: 2, msg: { type: "adm-config-changed" } }]);
    b.localChanged[0]({ enabled: { newValue: true } }, "session");
    assert.equal(b.queryCalls, 1);
});

test("adm-set-state rejects invalid state and tab id without writing or changing badge", async () => {
    const b = loadBackground();
    await b.send({ type: "adm-set-state", tabId: 7, state: "on" });
    const badState = await b.send({ type: "adm-set-state", tabId: 7, state: "garbage" });
    assert.equal(badState.ok, false);
    assert.equal(badState.error, "invalid-state");
    assert.deepEqual(JSON.parse(JSON.stringify(b.session.data.tabStates)), { 7: { state: "on" } });
    assert.equal(b.badges[7], "ON");
    const badId = await b.send({ type: "adm-set-state", tabId: "7", state: "off" });
    assert.equal(badId.ok, false);
    assert.equal(badId.error, "invalid-tab-id");
    assert.deepEqual(JSON.parse(JSON.stringify(b.session.data.tabStates)), { 7: { state: "on" } });
    assert.deepEqual(JSON.parse(JSON.stringify(await b.send({ type: "adm-get-tab-state", tabId: "7" }))), { state: "auto" });
});

test("corrupt stored tab state falls back to auto", async () => {
    const b = loadBackground();
    b.session.data.tabStates = { 5: { state: "garbage" } };
    assert.deepEqual(JSON.parse(JSON.stringify(await b.send({ type: "adm-get-tab-state", tabId: 5 }))), { state: "auto" });
    assert.deepEqual(JSON.parse(JSON.stringify(await b.send({ type: "adm-get-state" }, { tab: { id: 5 } }))), { state: "auto" });
});

test("concurrent adm-set-state calls serialize without losing updates", async () => {
    const b = loadBackground({ delayed: true });
    const first = b.send({ type: "adm-set-state", tabId: 5, state: "on" });
    const second = b.send({ type: "adm-set-state", tabId: 6, state: "off" });
    const [res1, res2] = await Promise.all([first, second]);
    assert.deepEqual(JSON.parse(JSON.stringify(res1)), { ok: true });
    assert.deepEqual(JSON.parse(JSON.stringify(res2)), { ok: true });
    assert.deepEqual(JSON.parse(JSON.stringify(b.session.data.tabStates)), {
        5: { state: "on" }, 6: { state: "off" }
    });
    assert.equal(b.badges[5], "ON");
    assert.equal(b.badges[6], "OFF");
});

test("concurrent set and remove keep storage consistent", async () => {
    const b = loadBackground({ delayed: true });
    await b.send({ type: "adm-set-state", tabId: 5, state: "on" });
    const setting = b.send({ type: "adm-set-state", tabId: 7, state: "off" });
    b.rem[0](5);
    await setting;
    // 后发的排队读取会等 removeTabState 的保存完成，避免固定延时在慢机器上误报。
    assert.deepEqual(JSON.parse(JSON.stringify(await b.send({ type: "adm-get-tab-state", tabId: 5 }))), { state: "auto" });
    assert.deepEqual(JSON.parse(JSON.stringify(b.session.data.tabStates)), { 7: { state: "off" } });
});

test("host results messages reject invalid host and result without writing", async () => {
    const b = loadBackground();
    const badHosts = [undefined, null, "", "   ", 7];
    for (const host of badHosts) {
        const res = await b.send({ type: "adm-record-host-result", host, result: "dark" });
        assert.equal(res.ok, false);
        assert.equal(res.error, "invalid-host");
    }
    for (const result of [undefined, "purple", 1, null]) {
        const res = await b.send({ type: "adm-record-host-result", host: "a.example", result });
        assert.equal(res.ok, false);
        assert.equal(res.error, "invalid-result");
    }
    for (const type of ["adm-remove-host-result"]) {
        const res = await b.send({ type, host: "" });
        assert.equal(res.ok, false);
        assert.equal(res.error, "invalid-host");
    }
    assert.deepEqual(b.local.data, {});
});

test("adm-record-host-result writes normalized records and migrates legacy entries", async () => {
    const b = loadBackground({ local: { hostResults: { "legacy.example": "dark" } } });
    const res = await b.send({ type: "adm-record-host-result", host: "a.example", result: "light" });
    assert.deepEqual(JSON.parse(JSON.stringify(res)), { ok: true, changed: true });
    const map = b.local.data.hostResults;
    assert.equal(map["legacy.example"].result, "dark");
    assert.equal(typeof map["legacy.example"].ts, "number");
    assert.equal(map["a.example"].result, "light");
    assert.equal(typeof map["a.example"].ts, "number");
    const again = await b.send({ type: "adm-record-host-result", host: "a.example", result: "light" });
    assert.deepEqual(JSON.parse(JSON.stringify(again)), { ok: true, changed: false });
});

test("concurrent host result messages serialize without losing updates", async () => {
    const b = loadBackground({ delayedLocal: true });
    const results = await Promise.all([
        b.send({ type: "adm-record-host-result", host: "a.example", result: "dark" }),
        b.send({ type: "adm-record-host-result", host: "b.example", result: "light" }),
        b.send({ type: "adm-record-host-result", host: "c.example", result: "dark" })
    ]);
    for (const res of results) assert.deepEqual(JSON.parse(JSON.stringify(res)), { ok: true, changed: true });
    const map = b.local.data.hostResults;
    assert.deepEqual(Object.keys(map).sort(), ["a.example", "b.example", "c.example"]);
    assert.equal(map["a.example"].result, "dark");
    assert.equal(map["b.example"].result, "light");
    assert.equal(map["c.example"].result, "dark");
});

test("adm-remove-host-result and adm-clear-host-results update storage and report changed", async () => {
    const now = Date.now();
    const b = loadBackground({ local: { hostResults: {
        "a.example": { result: "dark", ts: now },
        "b.example": { result: "light", ts: now },
        "legacy.example": "dark"
    } } });
    const removed = await b.send({ type: "adm-remove-host-result", host: "a.example" });
    assert.deepEqual(JSON.parse(JSON.stringify(removed)), { ok: true, changed: true });
    assert.deepEqual(Object.keys(b.local.data.hostResults).sort(), ["b.example", "legacy.example"]);
    assert.equal(b.local.data.hostResults["legacy.example"].result, "dark");
    const missing = await b.send({ type: "adm-remove-host-result", host: "missing.example" });
    assert.deepEqual(JSON.parse(JSON.stringify(missing)), { ok: true, changed: false });
    const cleared = await b.send({ type: "adm-clear-host-results" });
    assert.deepEqual(JSON.parse(JSON.stringify(cleared)), { ok: true, changed: true });
    assert.deepEqual(b.local.data.hostResults, {});
    const clearedAgain = await b.send({ type: "adm-clear-host-results" });
    assert.deepEqual(JSON.parse(JSON.stringify(clearedAgain)), { ok: true, changed: false });
});

test("adm-migrate-host-results canonicalizes legacy entries once", async () => {
    const b = loadBackground({ local: { hostResults: { "a.example": "light" } } });
    const first = await b.send({ type: "adm-migrate-host-results" });
    assert.deepEqual(JSON.parse(JSON.stringify(first)), { ok: true, changed: true });
    assert.equal(b.local.data.hostResults["a.example"].result, "light");
    assert.equal(typeof b.local.data.hostResults["a.example"].ts, "number");
    const second = await b.send({ type: "adm-migrate-host-results" });
    assert.deepEqual(JSON.parse(JSON.stringify(second)), { ok: true, changed: false });
});

test("host results message reports storage failure as storage-error", async () => {
    const b = loadBackground();
    b.failNextLocalSet();
    const res = await b.send({ type: "adm-record-host-result", host: "a.example", result: "dark" });
    assert.deepEqual(JSON.parse(JSON.stringify(res)), { ok: false, error: "storage-error" });
    assert.deepEqual(b.local.data, {});
});
