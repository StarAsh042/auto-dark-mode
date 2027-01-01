import { test } from "node:test";
import assert from "node:assert/strict";
import { read } from "./helpers/env.mjs";

test("manifest: no unused host_permissions; storage is the only permission", () => {
    const manifest = JSON.parse(read("manifest.json"));
    assert.equal(manifest.manifest_version, 3);
    assert.deepEqual(manifest.permissions, ["storage"]);
    assert.equal("host_permissions" in manifest, false);
    assert.deepEqual(manifest.content_scripts[0].matches, ["<all_urls>"]);
});
