import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { JSDOM, VirtualConsole } from "jsdom";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

export function read(rel) {
    return readFileSync(path.join(ROOT, rel), "utf8");
}

export function makeStorage(initial = {}) {
    const data = { ...initial };
    const listeners = [];
    const api = {
        local: {
            get(keys, cb) {
                let out = {};
                if (typeof keys === "string") out[keys] = data[keys];
                else if (keys && typeof keys === "object") {
                    for (const k of Object.keys(keys)) out[k] = data[k] !== undefined ? data[k] : keys[k];
                } else out = { ...data };
                if (cb) { cb(out); return; }
                return Promise.resolve(out);
            },
            set(patch, cb) {
                const changes = {};
                for (const k of Object.keys(patch)) changes[k] = { oldValue: data[k], newValue: patch[k] };
                Object.assign(data, patch);
                for (const fn of listeners) fn(changes, "local");
                if (cb) { cb(); return; }
                return Promise.resolve();
            }
        },
        session: {
            get(keys, cb) { return api.local.get(keys, cb); },
            set(patch, cb) { return api.local.set(patch, cb); }
        },
        onChanged: { addListener(fn) { listeners.push(fn); } }
    };
    return { data, api };
}

export function contentEnv(options = {}) {
    const {
        html = "<!doctype html><html><head></head><body><main style='background-color:#fff;color:#111'>hi</main></body></html>",
        url = "https://light.example/",
        stored = {},
        tabState = "auto",
        matchDark = false,
        hostResultReply = { ok: true, changed: false },
        holdStorage = false
    } = options;
    const vc = new VirtualConsole();
    vc.on("jsdomError", () => {});
    const dom = new JSDOM(html, { url, runScripts: "outside-only", pretendToBeVisual: true, virtualConsole: vc });
    const w = dom.window;
    const storage = makeStorage(stored);
    let storageReleased = !holdStorage;
    const pendingStorageGets = [];
    if (holdStorage) {
        const originalGet = storage.api.local.get;
        storage.api.local.get = (keys, cb) => {
            if (typeof cb !== "function") return originalGet(keys);
            originalGet(keys, (out) => {
                if (storageReleased) cb(out);
                else pendingStorageGets.push(() => cb(out));
            });
        };
    }
    const sent = [];
    const listeners = [];
    w.chrome = {
        storage: storage.api,
        runtime: {
            sendMessage(msg, cb) {
                sent.push(msg);
                if (msg && typeof cb === "function") {
                    if (msg.type === "adm-get-state") cb({ state: tabState });
                    else if (msg.type === "adm-record-host-result" || msg.type === "adm-migrate-host-results") cb(hostResultReply);
                }
            },
            onMessage: { addListener(fn) { listeners.push(fn); } }
        }
    };
    w.matchMedia = () => ({ matches: matchDark, addEventListener() {}, removeEventListener() {}, addListener() {} });
    w.document.elementFromPoint = () => null;

    // Content test entry bundle: exposes window.__adm and starts init().
    w.eval(read("tests/.build/content.js"));
    return {
        dom, window: w, storage, sent,
        get api() { return w.__adm; },
        snapshot() { return w.__adm.debugSnapshot(); },
        async settle(ms = 60) { await new Promise((r) => setTimeout(r, ms)); },
        trigger(msg) {
            let reply;
            for (const fn of listeners) fn(msg, {}, (value) => { reply = value; });
            return reply;
        },
        async close() {
            try { if (w.__admInit) await w.__admInit.catch(() => {}); } catch (e) {}
            await new Promise((r) => setTimeout(r, 25));
            try { w.close(); } catch (e) {}
        },
        releaseStorage() {
            if (storageReleased) return;
            storageReleased = true;
            for (const fn of pendingStorageGets.splice(0)) fn();
        }
    };
}

// Loads the real dist/background.js into a jsdom window so popup/options tests
// exercise the real background host-results service through runtime messaging.
export function attachBackground(window, storage) {
    const w = window;
    const msgListeners = [];
    const sent = [];
    const runtime = {
        lastError: undefined,
        onMessage: { addListener(fn) { msgListeners.push(fn); } },
        sendMessage(msg, cb) {
            sent.push(msg);
            let replied = false;
            const reply = (res) => { if (replied) return; replied = true; if (cb) cb(res); };
            let handled = false;
            for (const fn of msgListeners) {
                if (fn(msg, {}, reply) === true) handled = true;
            }
            if (!handled && !replied && cb) cb(undefined);
        }
    };
    const sessionData = {};
    const session = {
        get(key, cb) { cb({ [key]: sessionData[key] }); },
        set(obj, cb) { Object.assign(sessionData, obj); if (cb) cb(); }
    };
    const tabs = {
        onUpdated: { addListener() {} },
        onRemoved: { addListener() {} },
        query(q, cb) { cb([]); },
        sendMessage() { return Promise.resolve(); }
    };
    const action = {
        setBadgeText() { return Promise.resolve(); },
        setBadgeBackgroundColor() { return Promise.resolve(); }
    };
    w.chrome = {
        storage: { local: storage.api.local, session, onChanged: storage.api.onChanged },
        runtime, tabs, action
    };
    w.eval(read("dist/background.js"));
    return { sessionData, sent };
}
