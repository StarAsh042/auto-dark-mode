import { test } from "node:test";
import assert from "node:assert/strict";
import { read } from "./helpers/env.mjs";

test("manifest: no host_permissions; storage and activeTab are the only permissions", () => {
    const manifest = JSON.parse(read("manifest.json"));
    assert.equal(manifest.manifest_version, 3);
    assert.deepEqual(manifest.permissions, ["storage", "activeTab"]);
    assert.equal("host_permissions" in manifest, false);
    assert.deepEqual(manifest.content_scripts[0].matches, ["<all_urls>"]);
});
