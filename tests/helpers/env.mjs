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
        matchDark = false
    } = options;
    const vc = new VirtualConsole();
    vc.on("jsdomError", () => {});
    const dom = new JSDOM(html, { url, runScripts: "outside-only", pretendToBeVisual: true, virtualConsole: vc });
    const w = dom.window;
    const storage = makeStorage(stored);
    const sent = [];
    const listeners = [];
    w.chrome = {
        storage: storage.api,
        runtime: {
            sendMessage(msg, cb) {
                sent.push(msg);
                if (msg && msg.type === "adm-get-state" && cb) cb({ state: tabState });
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
        }
    };
}
