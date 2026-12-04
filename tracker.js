// tracker.js
// The tracking rules, written as plain functions with no Chrome APIs.
//
// IDEA: the tracker keeps ONE "cursor" = which website is being timed and
// since when. Whenever something changes (tab switch, navigation, window focus,
// idle, ...) we (1) add the time since the cursor started to the cursor's
// website, then (2) open a new cursor for whatever is in focus now.
// Every millisecond therefore belongs to exactly one website: nothing is
// counted twice and nothing is credited to the wrong site.
//
// The cursor lives inside the saved state, so it survives the background
// service worker being suspended or restarted.

import { getOwnNumber } from "./utils.js";

// If we have not heard from the extension for longer than this, assume the
// computer slept or Chrome crashed, and do not count the gap.
export const MAX_GAP_MS = 2 * 60 * 1000;

// Keep at most this many finished sessions (about 1 MB; storage.local allows 10 MB).
export const MAX_SESSIONS = 1000;

export function createEmptyState() {
    return { schemaVersion: 2, activeSession: null, sessions: [] };
}

// Add time to one website of a session.
function addTime(session, website, milliseconds) {
    if (!(milliseconds > 0)) return;
    session.sites[website] = getOwnNumber(session.sites, website) + milliseconds;
    session.countedMs += milliseconds;
}

// Close the cursor: credit the time since it started, but never past
// lastSeen + MAX_GAP_MS (sleep / crash protection).
export function closeCursor(session, now) {
    const cursor = session.cursor;
    if (cursor) {
        const creditedUntil = Math.min(now, session.lastSeen + MAX_GAP_MS);
        addTime(session, cursor.website, creditedUntil - cursor.since);
        session.cursor = null;
    }
    session.lastSeen = Math.max(session.lastSeen, now);
}

// Close the old cursor and (if there is a website to count) open a new one.
// website === null means "nothing to count right now" (Chrome not focused,
// user idle, or a browser-internal page).
export function moveCursor(session, website, now) {
    closeCursor(session, now);
    if (website) {
        session.cursor = { website, since: Math.max(now, session.lastSeen) };
    }
}

// Heartbeat: tell the tracker the browser is still alive.
export function markAlive(session, now) {
    session.lastSeen = Math.max(session.lastSeen, now);
}

// Start a study session. Returns false (and changes nothing) if one is already active.
export function startSession(state, now, sessionId, website) {
    if (state.activeSession) return false;

    state.activeSession = {
        id: sessionId,
        startedAt: now,
        countedMs: 0,
        lastSeen: now,
        cursor: website ? { website, since: now } : null,
        sites: {}
    };
    return true;
}

// Stop the active session and move it into history.
// Returns the finished session, or null if none was active.
export function stopSession(state, now) {
    const session = state.activeSession;
    if (!session) return null;

    closeCursor(session, now);

    const finishedSession = {
        id: session.id,
        startedAt: session.startedAt,
        endedAt: now,
        countedMs: session.countedMs,
        sites: session.sites
    };

    state.sessions.push(finishedSession);
    if (state.sessions.length > MAX_SESSIONS) {
        state.sessions.splice(0, state.sessions.length - MAX_SESSIONS);
    }
    state.activeSession = null;
    return finishedSession;
}

// A read-only "live" view of a session including the time of the open cursor.
// The popup uses this to show a live timer without writing to storage.
export function getLiveSnapshot(session, now) {
    const sites = { ...session.sites };
    let countedMs = session.countedMs;
    const cursor = session.cursor;

    if (cursor) {
        const creditedUntil = Math.min(now, session.lastSeen + MAX_GAP_MS);
        const extra = Math.max(0, creditedUntil - cursor.since);
        if (extra > 0) {
            sites[cursor.website] = getOwnNumber(sites, cursor.website) + extra;
            countedMs += extra;
        }
    }

    return {
        countedMs,
        sites,
        currentWebsite: cursor ? cursor.website : null
    };
}
