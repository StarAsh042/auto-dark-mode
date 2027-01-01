import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM, VirtualConsole } from "jsdom";
import { read } from "./helpers/env.mjs";

test("popup renders state and sends state messages on click; settings opens options", async () => {
    const html = read("dist/popup.html").replace(/<script[^>]*><\/script>/g, "");
    const vc = new VirtualConsole();
    vc.on("jsdomError", () => {});
    const dom = new JSDOM(html, { url: "https://popup.example/", runScripts: "outside-only", virtualConsole: vc });
    const w = dom.window;
    const runtimeMessages = [];
    const tabMessages = [];
    let opened = 0;
    w.chrome = {
        tabs: {
            query(q, cb) { cb([{ id: 7 }]); },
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
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(w.document.getElementById("status").textContent, "本页强制开启夜间模式");
    const onBtn = w.document.querySelector('.seg button[data-state="on"]');
    assert.ok(onBtn.classList.contains("active"));
    const offBtn = w.document.querySelector('.seg button[data-state="off"]');
    offBtn.click();
    assert.equal(w.document.getElementById("status").textContent, "本页已关闭夜间模式");
    assert.deepEqual(JSON.parse(JSON.stringify(runtimeMessages.at(-1))), { type: "adm-set-state", tabId: 7, state: "off" });
    assert.deepEqual(JSON.parse(JSON.stringify(tabMessages.at(-1))), { id: 7, msg: { type: "adm-set-state", state: "off" } });
    w.document.getElementById("settings").click();
    assert.equal(opened, 1);
    w.close();
});
