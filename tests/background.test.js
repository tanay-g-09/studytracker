// Integration tests: the REAL background.js running against the fake Chrome in
// mockChrome.js, with a controllable clock. The numbers in the comments refer
// to the 14 scenarios in the audit's testing strategy.

import test from "node:test";
import assert from "node:assert/strict";
import { createBrowser } from "./mockChrome.js";
import { loadState } from "../storage.js";

const clock = { now: Date.UTC(2026, 11, 4, 5, 0, 0) };
Date.now = () => clock.now;
const advance = (seconds) => { clock.now += seconds * 1000; };

let bootNumber = 0;

// Start the background worker (again) against a browser. A different query
// string makes Node run background.js's top-level code once more, exactly like
// Chrome starting the service worker again.
async function bootWorker(browser) {
    globalThis.chrome = browser.chrome;
    browser.killWorker();
    await import(`../background.js?boot=${++bootNumber}`);
    await browser.flush();
}

// A browser with window 1 (tab 11 = a.com, tab 12 = b.com) and window 2 (tab 21 = d.com).
async function setup() {
    clock.now = Date.UTC(2026, 11, 4, 5, 0, 0);
    const browser = createBrowser();
    browser.addWindow(1, [{ id: 11, url: "https://a.com/x" }, { id: 12, url: "https://www.b.com/y" }]);
    browser.addWindow(2, [{ id: 21, url: "https://d.com/" }]);
    await bootWorker(browser);
    return browser;
}

const start = (browser) => browser.send({ action: "startStudySession" });
const stop = (browser) => browser.send({ action: "stopStudySession" });
const MIN = 60_000;

async function finishedSession() {
    const state = await loadState();
    assert.equal(state.activeSession, null);
    return state.sessions[state.sessions.length - 1];
}

test("1+2. start, duplicate start is ignored, stop saves the session", async () => {
    const browser = await setup();
    assert.deepEqual(await start(browser), { ok: true, started: true });
    assert.ok(browser.alarms["studytracker-heartbeat"], "heartbeat alarm created");

    const firstId = (await loadState()).activeSession.id;
    advance(30);
    assert.deepEqual(await start(browser), { ok: true, started: false });
    assert.equal((await loadState()).activeSession.id, firstId, "same session, not restarted");

    advance(60);
    assert.deepEqual(await stop(browser), { ok: true, stopped: true });
    const session = await finishedSession();
    assert.equal(session.sites["a.com"], 90_000);
    assert.equal(browser.alarms["studytracker-heartbeat"], undefined, "heartbeat alarm removed");
});

test("3. switching tabs credits each website with its own time (the original bug)", async () => {
    const browser = await setup();
    await start(browser);
    advance(60);
    await browser.switchTab(12);
    advance(60);
    await stop(browser);

    const session = await finishedSession();
    assert.deepEqual(session.sites, { "a.com": 60_000, "b.com": 60_000 });
    assert.equal(session.countedMs, 120_000);
});

test("4. navigating to another website in the same tab", async () => {
    const browser = await setup();
    await start(browser);
    advance(60);
    await browser.navigate(11, "https://www.c.com/page");
    advance(60);
    await stop(browser);
    assert.deepEqual((await finishedSession()).sites, { "a.com": 60_000, "c.com": 60_000 });
});

test("5. refreshing a page does not lose or double count time", async () => {
    const browser = await setup();
    await start(browser);
    advance(30);
    await browser.navigate(11, "https://a.com/x"); // same address = refresh
    advance(30);
    await stop(browser);
    assert.deepEqual((await finishedSession()).sites, { "a.com": 60_000 });
});

test("6. closing a tab moves counting to the tab Chrome activates next", async () => {
    const browser = await setup();
    await start(browser);
    advance(10);
    await browser.switchTab(12);
    advance(30);
    await browser.closeTab(12);
    advance(30);
    await stop(browser);
    assert.deepEqual((await finishedSession()).sites, { "a.com": 40_000, "b.com": 30_000 });
});

test("7. switching browser windows", async () => {
    const browser = await setup();
    await start(browser);
    advance(60);
    await browser.focusWindow(2);
    advance(60);
    await stop(browser);
    assert.deepEqual((await finishedSession()).sites, { "a.com": 60_000, "d.com": 60_000 });
});

test("8. losing browser focus pauses counting", async () => {
    const browser = await setup();
    await start(browser);
    advance(60);
    await browser.blurChrome();
    advance(600); // ten minutes in another application
    await browser.focusWindow(1);
    advance(60);
    await stop(browser);
    assert.deepEqual((await finishedSession()).sites, { "a.com": 120_000 });
});

test("9+10. the service worker is stopped and restarted: tracking continues", async () => {
    const browser = await setup();
    await start(browser);
    advance(60);
    await browser.fireHeartbeat();
    browser.killWorker();                    // Chrome suspends the worker
    advance(30);
    await bootWorker(browser);               // ...and a later event starts it again
    await browser.switchTab(12);
    advance(60);
    await stop(browser);
    assert.deepEqual((await finishedSession()).sites, { "a.com": 90_000, "b.com": 60_000 });
});

test("11+12. session and history survive the popup closing and the browser restarting", async () => {
    const browser = await setup();
    await start(browser);
    advance(60);
    await stop(browser);

    await start(browser);
    advance(60);
    await browser.fireHeartbeat();
    await bootWorker(browser);                           // browser restarted
    browser.events.runtimeOnStartup.fire();
    await browser.flush();

    const state = await loadState();
    assert.ok(state.activeSession, "the running session is recovered");
    assert.equal(state.sessions.length, 1, "history is kept");
    assert.ok(browser.alarms["studytracker-heartbeat"], "heartbeat re-created after restart");
    await stop(browser);
    assert.equal((await loadState()).sessions.length, 2);
});

test("12b. Chrome closed or computer asleep for hours: that time is NOT counted", async () => {
    const browser = await setup();
    await start(browser);
    for (let minute = 0; minute < 10; minute++) {
        advance(60);
        await browser.fireHeartbeat();
    }
    advance(3 * 60 * 60);                                // 3 hours with Chrome closed
    await bootWorker(browser);
    browser.events.runtimeOnStartup.fire();
    await browser.flush();
    await stop(browser);

    const { countedMs } = await finishedSession();
    assert.ok(countedMs >= 10 * MIN && countedMs <= 12 * MIN, `counted ${countedMs / MIN} min`);
});

test("13. browser-internal and restricted pages are not counted and cause no errors", async () => {
    const browser = await setup();
    await start(browser);
    advance(10);
    for (const url of ["chrome://extensions/", "about:blank", "file:///C:/notes.pdf", "chrome-extension://abcd/p.html"]) {
        await browser.navigate(11, url);
        advance(60);
    }
    await browser.navigate(11, "https://a.com/back");
    advance(20);
    await stop(browser);
    assert.deepEqual((await finishedSession()).sites, { "a.com": 30_000 });
});

test("13b. starting while a browser page is open counts nothing until a website is shown", async () => {
    const browser = await setup();
    await browser.navigate(11, "chrome://newtab/");
    await start(browser);
    assert.equal((await loadState()).activeSession.cursor, null);
    advance(60);
    await browser.navigate(11, "https://a.com/");
    advance(15);
    await stop(browser);
    assert.deepEqual((await finishedSession()).sites, { "a.com": 15_000 });
});

test("idle: the idle period is not counted, counting resumes when the user returns", async () => {
    const browser = await setup();
    await start(browser);
    advance(120);                                        // user active for 2 minutes
    advance(300);                                        // then 5 idle minutes pass
    await browser.setIdleState("idle");                  // Chrome reports idle now
    advance(3600);                                       // user away for an hour
    await browser.setIdleState("active");
    advance(60);
    await stop(browser);
    assert.deepEqual((await finishedSession()).sites, { "a.com": 180_000 });
});

test("14. old version 1 data is migrated, nothing is lost", async () => {
    const browser = createBrowser();
    browser.addWindow(1, [{ id: 11, url: "https://a.com/" }]);
    browser.storage = { websiteUsage: { "old.com": 300 } };
    await bootWorker(browser);
    browser.events.runtimeOnInstalled.fire({ reason: "update" });
    await browser.flush();

    const state = await loadState();
    assert.equal(state.sessions.length, 1);
    assert.equal(state.sessions[0].sites["old.com"], 300_000);
    assert.equal("websiteUsage" in browser.storage, false);
    assert.equal(browser.storage.schemaVersion, 2);
});

test("14b. a version 1 session that was still running keeps running after the update", async () => {
    clock.now = Date.UTC(2026, 11, 4, 5, 0, 0);
    const browser = createBrowser();
    browser.addWindow(1, [{ id: 11, url: "https://a.com/" }]);
    browser.storage = { studySessionStartTime: clock.now - 10 * MIN, websiteUsage: { "old.com": 120 } };
    await bootWorker(browser);
    browser.events.runtimeOnInstalled.fire({ reason: "update" });
    await browser.flush();

    const state = await loadState();
    assert.equal(state.activeSession.sites["old.com"], 120_000);
    assert.equal(state.activeSession.cursor.website, "a.com");
});

test("heartbeat alarm stops itself when no session is running; unknown messages are rejected", async () => {
    const browser = await setup();
    browser.alarms["studytracker-heartbeat"] = { periodInMinutes: 1 };
    await browser.fireHeartbeat();
    assert.equal(browser.alarms["studytracker-heartbeat"], undefined);
    assert.equal((await browser.send({ action: "nope" })).ok, false);
});

test("stopping with no session is harmless", async () => {
    const browser = await setup();
    assert.deepEqual(await stop(browser), { ok: true, stopped: false });
});
