import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { read } from "./helpers/env.mjs";

function loadBackground(options = {}) {
    const session = { data: {} };
    const localChanged = [];
    const msgListeners = [];
    const upd = [], rem = [];
    const badges = {};
    const colors = {};
    const sent = [];
    let queryCalls = 0;
    const clone = (value) => value === undefined ? undefined : JSON.parse(JSON.stringify(value));
    const defer = (fn) => { if (options.delayed) setTimeout(fn, 4); else fn(); };
    const chrome = {
        storage: {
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
        runtime: { onMessage: { addListener(fn) { msgListeners.push(fn); } } }
    };
    const ctx = { chrome, console };
    vm.createContext(ctx);
    vm.runInContext(read("dist/background.js"), ctx);
    const send = (msg, sender = {}) => new Promise((resolve) => {
        for (const fn of msgListeners) fn(msg, sender, (v) => resolve(v));
    });
    const tick = () => new Promise((r) => setTimeout(r, 5));
    return { session, localChanged, msgListeners, upd, rem, badges, colors, sent, send, tick, get queryCalls() { return queryCalls; } };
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
    await new Promise((r) => setTimeout(r, 40));
    assert.deepEqual(JSON.parse(JSON.stringify(b.session.data.tabStates)), { 7: { state: "off" } });
});
