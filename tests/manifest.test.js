import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(readFileSync(join(root, "manifest.json"), "utf8"));

test("manifest is Manifest V3 with least-privilege permissions", () => {
    assert.equal(manifest.manifest_version, 3);
    assert.deepEqual([...manifest.permissions].sort(), ["alarms", "idle", "storage", "tabs"]);
    assert.equal(manifest.host_permissions, undefined);
    assert.equal(manifest.content_scripts, undefined);
    assert.equal(manifest.background.type, "module");
});

test("every file the manifest references exists, and icons are square", () => {
    const referenced = [
        manifest.background.service_worker,
        manifest.action.default_popup,
        ...Object.values(manifest.icons),
        ...Object.values(manifest.action.default_icon)
    ];
    for (const file of referenced) assert.ok(existsSync(join(root, file)), file);

    for (const [size, file] of Object.entries(manifest.icons)) {
        const png = readFileSync(join(root, file));
        assert.equal(png.readUInt32BE(16), Number(size), `${file} width`);
        assert.equal(png.readUInt32BE(20), Number(size), `${file} height`);
    }
});

test("popup.html only references files that exist and has no inline script", () => {
    const html = readFileSync(join(root, "popup.html"), "utf8");
    for (const [, file] of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
        assert.ok(existsSync(join(root, file)), file);
    }
    assert.ok(!/<script(?![^>]*\bsrc=)/.test(html), "inline script found");
});

test("every relative import resolves to an existing file, and no network or eval is used", () => {
    for (const file of ["background.js", "popup.js", "tracker.js", "storage.js", "stats.js", "utils.js"]) {
        const code = readFileSync(join(root, file), "utf8");
        for (const [, target] of code.matchAll(/from\s+"(\.[^"]+)"/g)) {
            assert.ok(existsSync(join(root, target)), `${file} imports ${target}`);
        }
        assert.ok(!/\b(fetch|XMLHttpRequest|eval|innerHTML|importScripts)\b/.test(code), `${file} uses a forbidden API`);
    }
});
