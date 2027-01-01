import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { read, makeStorage } from "./helpers/env.mjs";

function loadHostResults() {
    const storage = makeStorage({});
    const ctx = { chrome: { storage: storage.api }, console };
    vm.createContext(ctx);
    vm.runInContext(read("tests/.build/shared.js"), ctx);
    return ctx.__shared.hostResults;
}
const plain = (x) => JSON.parse(JSON.stringify(x));
const NOW = 1_800_000_000_000;

test("constants: TTL 30 days, touch throttle 24h, max 500", () => {
    const hr = loadHostResults();
    assert.equal(hr.HOST_RESULTS_KEY, "hostResults");
    assert.equal(hr.HOST_RESULT_TTL_MS, 2592000000);
    assert.equal(hr.HOST_RESULT_TOUCH_MS, 86400000);
    assert.equal(hr.MAX_HOST_RESULTS, 500);
});

test("normalizeHostResults migrates legacy strings with ts=now, keeps fresh records, drops expired/invalid", () => {
    const hr = loadHostResults();
    const raw = {
        "legacy.example": "dark",
        "fresh.example": { result: "light", ts: NOW - 1000 },
        "expired.example": { result: "dark", ts: NOW - hr.HOST_RESULT_TTL_MS },
        "bad.example": { result: "blue", ts: NOW },
        "badts.example": { result: "dark", ts: "now" },
        "nan.example": { result: "dark", ts: Number.NaN }
    };
    const out = hr.normalizeHostResults(raw, NOW);
    assert.deepEqual(plain(out), {
        "legacy.example": { result: "dark", ts: NOW },
        "fresh.example": { result: "light", ts: NOW - 1000 }
    });
    assert.deepEqual(plain(hr.normalizeHostResults(null, NOW)), {});
    assert.deepEqual(plain(hr.normalizeHostResults([], NOW)), {});
});

test("normalizeHostResults caps at 500 keeping newest ts, tie-break by host ascending", () => {
    const hr = loadHostResults();
    const raw = {};
    for (let i = 0; i < 520; i++) raw["h" + String(i).padStart(3, "0")] = { result: "dark", ts: NOW - i };
    const out = hr.normalizeHostResults(raw, NOW);
    assert.equal(Object.keys(out).length, 500);
    assert.ok(out["h000"]);
    assert.ok(out["h499"]);
    assert.equal(out["h500"], undefined);
    assert.equal(out["h519"], undefined);

    const tied = {};
    for (let i = 0; i < 505; i++) tied["t" + String(i).padStart(3, "0")] = { result: "light", ts: NOW };
    const outTied = hr.normalizeHostResults(tied, NOW);
    assert.equal(Object.keys(outTied).length, 500);
    assert.ok(outTied["t000"]);
    assert.ok(outTied["t499"]);
    assert.equal(outTied["t500"], undefined);
    assert.equal(outTied["t504"], undefined);
});

test("upsertHostResult does not rewrite same result within 24h (changed=false, ts preserved)", () => {
    const hr = loadHostResults();
    const raw = { "a.com": { result: "dark", ts: NOW - 1000 } };
    const res = hr.upsertHostResult(raw, "a.com", "dark", NOW);
    assert.equal(res.changed, false);
    assert.equal(res.map["a.com"].ts, NOW - 1000);
    assert.deepEqual(plain(res.map), plain(raw));
});

test("upsertHostResult refreshes same result once 24h elapsed", () => {
    const hr = loadHostResults();
    const raw = { "a.com": { result: "dark", ts: NOW - hr.HOST_RESULT_TOUCH_MS } };
    const res = hr.upsertHostResult(raw, "a.com", "dark", NOW);
    assert.equal(res.changed, true);
    assert.equal(res.map["a.com"].ts, NOW);
});

test("upsertHostResult overwrites when result changes", () => {
    const hr = loadHostResults();
    const raw = { "a.com": { result: "dark", ts: NOW - 1000 } };
    const res = hr.upsertHostResult(raw, "a.com", "light", NOW);
    assert.equal(res.changed, true);
    assert.deepEqual(plain(res.map["a.com"]), { result: "light", ts: NOW });
});

test("upsertHostResult migrates legacy strings even when result is unchanged", () => {
    const hr = loadHostResults();
    const res = hr.upsertHostResult({ "a.com": "dark" }, "a.com", "dark", NOW);
    assert.equal(res.changed, true);
    assert.deepEqual(plain(res.map), { "a.com": { result: "dark", ts: NOW } });
});

test("upsertHostResult evicts the oldest record when adding at cap", () => {
    const hr = loadHostResults();
    const raw = {};
    for (let i = 0; i < 500; i++) raw["h" + String(i).padStart(3, "0")] = { result: "dark", ts: NOW - (i + 1) * 1000 };
    const res = hr.upsertHostResult(raw, "new.example", "light", NOW);
    assert.equal(res.changed, true);
    assert.equal(Object.keys(res.map).length, 500);
    assert.equal(res.map["h499"], undefined);
    assert.ok(res.map["new.example"]);
});

test("needsHostResultsMigration compares raw shape with normalized map", () => {
    const hr = loadHostResults();
    assert.equal(hr.needsHostResultsMigration(undefined, {}), false);
    const fresh = { "a.com": { result: "dark", ts: NOW } };
    assert.equal(hr.needsHostResultsMigration(fresh, hr.normalizeHostResults(fresh, NOW)), false);
    const legacy = { "a.com": "dark" };
    assert.equal(hr.needsHostResultsMigration(legacy, hr.normalizeHostResults(legacy, NOW)), true);
});
