import test from "node:test";
import assert from "node:assert/strict";
import { createBrowser } from "./mockChrome.js";
import { loadState, migrateFromVersion1, normalizeStoredData, sanitizeSites, updateState } from "../storage.js";

const NOW = Date.UTC(2026, 11, 4, 5, 0, 0);

test("migration: a finished version 1 session becomes one imported history entry (seconds -> ms)", () => {
    const state = migrateFromVersion1({ websiteUsage: { "a.com": 300, "b.com": 60 } }, NOW);
    assert.equal(state.activeSession, null);
    assert.equal(state.sessions.length, 1);
    assert.equal(state.sessions[0].imported, true);
    assert.equal(state.sessions[0].sites["a.com"], 300_000);
    assert.equal(state.sessions[0].countedMs, 360_000);
    assert.deepEqual(state.legacyBackup.websiteUsage, { "a.com": 300, "b.com": 60 });
});

test("migration: a running version 1 session stays running", () => {
    const state = migrateFromVersion1({ studySessionStartTime: NOW - 600_000, websiteUsage: { "a.com": 120 } }, NOW);
    assert.equal(state.sessions.length, 0);
    assert.equal(state.activeSession.startedAt, NOW - 600_000);
    assert.equal(state.activeSession.sites["a.com"], 120_000);
    assert.equal(state.activeSession.cursor, null);
});

test("fresh install: empty state, no backup", () => {
    const { state, hasLegacyKeys } = normalizeStoredData({}, NOW);
    assert.deepEqual(state, { schemaVersion: 2, activeSession: null, sessions: [] });
    assert.equal(hasLegacyKeys, false);
});

test("bad stored data is cleaned, never thrown on, and a corrupt active session is kept as a backup", () => {
    const { state } = normalizeStoredData({
        schemaVersion: 2,
        activeSession: { nonsense: true },
        sessions: [
            { id: "ok", startedAt: NOW, endedAt: NOW + 1, countedMs: 5, sites: { "a.com": 5, "bad.com": -1, "x.com": "7" } },
            "garbage", null, 42
        ]
    }, NOW);
    assert.equal(state.activeSession, null);
    assert.deepEqual(state.corruptBackup, { nonsense: true });
    assert.equal(state.sessions.length, 1);
    assert.deepEqual(state.sessions[0].sites, { "a.com": 5 });
});

test("sanitizeSites rejects __proto__ and non-numbers", () => {
    const raw = JSON.parse('{"__proto__": 5, "ok.com": 2.4, "nan.com": "x"}');
    assert.deepEqual(sanitizeSites(raw, 1000), { "ok.com": 2400 });
});

test("updateState serialises concurrent updates (no lost updates)", async () => {
    const browser = createBrowser();
    globalThis.chrome = browser.chrome;
    await Promise.all(
        Array.from({ length: 50 }, () =>
            updateState(async (state) => {
                await new Promise((resolve) => setImmediate(resolve)); // simulate slow async work
                state.sessions.push({ id: "x", startedAt: 1, endedAt: 2, countedMs: 1, sites: {} });
            })
        )
    );
    assert.equal((await loadState()).sessions.length, 50);
});

test("a failing update saves nothing and does not block later updates", async () => {
    const browser = createBrowser();
    globalThis.chrome = browser.chrome;
    await assert.rejects(updateState(() => { throw new Error("boom"); }), /boom/);
    assert.deepEqual(browser.storage, {});
    await updateState((state) => { state.sessions.push({ id: "y", startedAt: 1, endedAt: 2, countedMs: 1, sites: {} }); });
    assert.equal((await loadState()).sessions.length, 1);
});

test("old keys are removed only AFTER the new data was written", async () => {
    const browser = createBrowser();
    globalThis.chrome = browser.chrome;
    browser.storage = { websiteUsage: { "a.com": 60 } };

    browser.storageFailures.set = true;
    await assert.rejects(updateState(() => {}), /simulated/);
    assert.deepEqual(browser.storage, { websiteUsage: { "a.com": 60 } }); // untouched: nothing lost

    browser.storageFailures.set = false;
    await updateState(() => {});
    assert.equal(browser.storage.schemaVersion, 2);
    assert.equal("websiteUsage" in browser.storage, false);
    assert.equal(browser.storage.sessions[0].sites["a.com"], 60_000);
});
