import test from "node:test";
import assert from "node:assert/strict";
import {
    MAX_GAP_MS, MAX_SESSIONS, createEmptyState, closeCursor, moveCursor, startSession, stopSession, getLiveSnapshot, markAlive
} from "../tracker.js";

const T0 = Date.UTC(2026, 11, 4, 5, 0, 0);
const SECOND = 1000;

function startedState(website = "a.com") {
    const state = createEmptyState();
    startSession(state, T0, "s1", website);
    return state;
}

test("startSession refuses a second active session and changes nothing", () => {
    const state = startedState();
    const before = JSON.stringify(state);
    assert.equal(startSession(state, T0 + 5 * SECOND, "s2", "b.com"), false);
    assert.equal(JSON.stringify(state), before);
});

test("time is credited to the OLD website when switching (fixes the wrong-site bug)", () => {
    const state = startedState("a.com");
    const session = state.activeSession;
    markAlive(session, T0 + 59 * SECOND);
    moveCursor(session, "b.com", T0 + 60 * SECOND);
    markAlive(session, T0 + 119 * SECOND);
    stopSession(state, T0 + 120 * SECOND);

    const finished = state.sessions[0];
    assert.equal(finished.sites["a.com"], 60 * SECOND);
    assert.equal(finished.sites["b.com"], 60 * SECOND);
    assert.equal(finished.countedMs, 120 * SECOND);
});

test("a refresh (same website) never double counts", () => {
    const state = startedState("a.com");
    const session = state.activeSession;
    moveCursor(session, "a.com", T0 + 30 * SECOND);
    moveCursor(session, "a.com", T0 + 60 * SECOND);
    stopSession(state, T0 + 60 * SECOND);
    assert.equal(state.sessions[0].sites["a.com"], 60 * SECOND);
});

test("nothing is counted while the cursor is null (unfocused / idle / browser page)", () => {
    const state = startedState("a.com");
    const session = state.activeSession;
    moveCursor(session, null, T0 + 30 * SECOND);
    markAlive(session, T0 + 60 * SECOND);
    moveCursor(session, "a.com", T0 + 90 * SECOND);
    stopSession(state, T0 + 120 * SECOND);
    assert.equal(state.sessions[0].sites["a.com"], 60 * SECOND); // 30s + 30s, the 60s gap is skipped
});

test("sleep / crash protection: a long gap without a heartbeat is capped", () => {
    const state = startedState("a.com");
    const session = state.activeSession;
    closeCursor(session, T0 + 3 * 60 * 60 * 1000); // 3 hours later, lastSeen was T0
    assert.equal(session.sites["a.com"], MAX_GAP_MS);
});

test("heartbeats keep long, real sessions fully counted", () => {
    const state = startedState("a.com");
    const session = state.activeSession;
    for (let minute = 1; minute <= 90; minute++) markAlive(session, T0 + minute * 60 * SECOND);
    stopSession(state, T0 + 90 * 60 * SECOND);
    assert.equal(state.sessions[0].sites["a.com"], 90 * 60 * SECOND);
});

test("getLiveSnapshot matches what closing the cursor would store, and does not change the session", () => {
    const state = startedState("a.com");
    const session = state.activeSession;
    markAlive(session, T0 + 45 * SECOND);
    const before = JSON.stringify(session);

    const live = getLiveSnapshot(session, T0 + 45 * SECOND);
    assert.equal(JSON.stringify(session), before);
    assert.equal(live.countedMs, 45 * SECOND);
    assert.equal(live.currentWebsite, "a.com");

    closeCursor(session, T0 + 45 * SECOND);
    assert.equal(session.countedMs, live.countedMs);
});

test("website names such as 'constructor' are safe object keys", () => {
    const state = startedState("constructor");
    stopSession(state, T0 + 10 * SECOND);
    assert.equal(state.sessions[0].sites["constructor"], 10 * SECOND);
});

test("history is capped at MAX_SESSIONS, keeping the newest", () => {
    const state = createEmptyState();
    for (let i = 0; i < MAX_SESSIONS + 5; i++) {
        startSession(state, T0 + i * 1000, `s${i}`, null);
        stopSession(state, T0 + i * 1000 + 500);
    }
    assert.equal(state.sessions.length, MAX_SESSIONS);
    assert.equal(state.sessions[0].id, "s5");
    assert.equal(state.sessions[MAX_SESSIONS - 1].id, `s${MAX_SESSIONS + 4}`);
});

test("stopSession with no active session returns null", () => {
    assert.equal(stopSession(createEmptyState(), T0), null);
});
