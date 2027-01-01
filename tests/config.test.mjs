import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { read, makeStorage } from "./helpers/env.mjs";

function loadShared(stored = {}) {
    const storage = makeStorage(stored);
    const ctx = { chrome: { storage: storage.api }, console };
    vm.createContext(ctx);
    vm.runInContext(read("tests/.build/shared.js"), ctx);
    return { config: ctx.__shared.config, storage };
}
const plain = (x) => JSON.parse(JSON.stringify(x));

test("DEFAULTS shape", () => {
    const { config } = loadShared();
    assert.deepEqual(plain(config.DEFAULTS), {
        enabled: true, skipWhenDark: true, darkTint: "#1a1a1a",
        excludeList: ["youku.com", "v.youku.com", "www.douyu.com", "www.iqiyi.com", "vip.iqiyi.com", "mail.qq.com", "live.kuaishou.com"]
    });
});

test("load merges stored values over defaults and falls back for missing keys", async () => {
    const { config } = loadShared({ enabled: false, excludeList: ["a.com"] });
    const cfg = await config.loadConfig();
    assert.equal(cfg.enabled, false);
    assert.deepEqual(plain(cfg.excludeList), ["a.com"]);
    assert.equal(cfg.skipWhenDark, true);
    assert.equal(cfg.darkTint, "#1a1a1a");
});

test("loadConfig(extra) uses extra as fallback default only when key missing in storage", async () => {
    const { config } = loadShared({});
    const cfg = await config.loadConfig({ hostResults: {}, enabled: false });
    assert.deepEqual(plain(cfg), { hostResults: {}, enabled: false, skipWhenDark: true, darkTint: "#1a1a1a", excludeList: ["youku.com", "v.youku.com", "www.douyu.com", "www.iqiyi.com", "vip.iqiyi.com", "mail.qq.com", "live.kuaishou.com"] });
});

test("saveConfig writes patch to storage.local", async () => {
    const { config, storage } = loadShared();
    await config.saveConfig({ darkTint: "#000000" });
    assert.equal(storage.data.darkTint, "#000000");
});

test("normalizeList trims, strips scheme/path/dots, lowercases, dedupes and drops empty", () => {
    const { config } = loadShared();
    const out = config.normalizeList("  https://www.A.com/path \n www.b.com/ \n.www.b.com.\nwww.b.com\n\n http://c.com/x\nA.com\n .youku.com. ");
    assert.deepEqual(plain(out), ["www.a.com", "www.b.com", "c.com", "a.com", "youku.com"]);
});

test("isExcluded covers apex and all subdomains with label boundaries, ignoring case", () => {
    const { config } = loadShared();
    const list = ["youku.com"];
    assert.equal(config.isExcluded("youku.com", list), true);
    assert.equal(config.isExcluded("www.youku.com", list), true);
    assert.equal(config.isExcluded("v.youku.com", list), true);
    assert.equal(config.isExcluded("YOUKU.COM", list), true);
    assert.equal(config.isExcluded("notyouku.com", list), false);
    assert.equal(config.isExcluded("youku.com.evil.com", list), false);
    assert.equal(config.isExcluded(undefined, list), false);
    assert.equal(config.isExcluded("a.com", null), false);
});

test("normalizeList lowercases: isExcluded('a.com', normalizeList('A.com')) is true", () => {
    const { config } = loadShared();
    const list = config.normalizeList("A.com");
    assert.deepEqual(plain(list), ["a.com"]);
    assert.equal(config.isExcluded("a.com", list), true);
    assert.equal(config.isExcluded("x.A.com", list), true);
    assert.equal(config.isExcluded("b.com", list), false);
});

test("normalizeDarkTint accepts 6-digit hex and falls back to default", () => {
    const { config } = loadShared();
    assert.equal(config.normalizeDarkTint("#A1B2C3"), "#a1b2c3");
    assert.equal(config.normalizeDarkTint("  #abcdef  "), "#abcdef");
    for (const bad of ["", "red", "#12345", "#1234567", "#gggggg", "#fff", null, undefined, 42]) {
        assert.equal(config.normalizeDarkTint(bad), config.DEFAULTS.darkTint, JSON.stringify(bad));
    }
});
