// storage.js
// Everything that touches chrome.storage.local lives here.
//
// Stored data (schema version 2). All times are in milliseconds.
//   schemaVersion : 2
//   activeSession : null | { id, startedAt, countedMs, lastSeen,
//                            cursor: { website, since } | null,
//                            sites: { "example.com": 61000, ... } }
//   sessions      : [ { id, startedAt, endedAt, countedMs, sites } ]  (oldest first)
//
// Version 1 (the original extension) stored two separate keys:
//   studySessionStartTime (a timestamp) and websiteUsage ({ site: seconds }).
// Those are converted automatically and a copy is kept in `legacyBackup`.

import { createEmptyState, MAX_SESSIONS } from "./tracker.js";

const CURRENT_KEYS = ["schemaVersion", "activeSession", "sessions", "legacyBackup", "corruptBackup"];
const LEGACY_KEYS = ["studySessionStartTime", "websiteUsage"];

// ---------- validation helpers (never trust stored data) ----------

function isNumber(value) {
    return typeof value === "number" && Number.isFinite(value);
}

function isPlainObject(value) {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

// Keep only { website: non-negative number } pairs. `factor` converts units.
export function sanitizeSites(rawSites, factor = 1) {
    const cleanSites = {};
    if (!isPlainObject(rawSites)) return cleanSites;

    for (const website of Object.keys(rawSites)) {
        const value = rawSites[website];
        if (website === "__proto__" || !isNumber(value) || value < 0) continue;
        cleanSites[website] = Math.round(value * factor);
    }
    return cleanSites;
}

function sumSites(sites) {
    return Object.values(sites).reduce((total, value) => total + value, 0);
}

function sanitizeActiveSession(raw) {
    if (!isPlainObject(raw) || !isNumber(raw.startedAt)) return null;

    const sites = sanitizeSites(raw.sites);
    let cursor = null;
    if (isPlainObject(raw.cursor) && typeof raw.cursor.website === "string" && isNumber(raw.cursor.since)) {
        cursor = { website: raw.cursor.website, since: raw.cursor.since };
    }

    return {
        id: typeof raw.id === "string" ? raw.id : `session-${raw.startedAt}`,
        startedAt: raw.startedAt,
        countedMs: isNumber(raw.countedMs) && raw.countedMs >= 0 ? raw.countedMs : sumSites(sites),
        lastSeen: isNumber(raw.lastSeen) ? raw.lastSeen : raw.startedAt,
        cursor,
        sites
    };
}

function sanitizeFinishedSession(raw) {
    if (!isPlainObject(raw)) return null;

    const sites = sanitizeSites(raw.sites);
    const session = {
        id: typeof raw.id === "string" ? raw.id : "unknown",
        startedAt: isNumber(raw.startedAt) ? raw.startedAt : null,
        endedAt: isNumber(raw.endedAt) ? raw.endedAt : null,
        countedMs: isNumber(raw.countedMs) && raw.countedMs >= 0 ? raw.countedMs : sumSites(sites),
        sites
    };
    if (raw.imported === true) session.imported = true;
    return session;
}

// ---------- migration from version 1 ----------

// Convert the original two-key format into schema version 2.
export function migrateFromVersion1(rawData, now) {
    const state = createEmptyState();
    const sites = sanitizeSites(rawData.websiteUsage, 1000); // seconds -> milliseconds
    const totalMs = sumSites(sites);
    const startTime = rawData.studySessionStartTime;

    if (isNumber(startTime) && startTime > 0) {
        // A session was still running: keep it running.
        state.activeSession = {
            id: `migrated-${startTime}`,
            startedAt: startTime,
            countedMs: totalMs,
            lastSeen: now,
            cursor: null,
            sites
        };
    } else if (totalMs > 0) {
        // Version 1 only ever kept the most recent finished session.
        state.sessions.push({
            id: "imported-version-1",
            startedAt: null,
            endedAt: null,
            countedMs: totalMs,
            sites,
            imported: true
        });
    }

    // Keep a copy of the old data for one release (only if there was any).
    if (rawData.studySessionStartTime !== undefined || rawData.websiteUsage !== undefined) {
        state.legacyBackup = {
            studySessionStartTime: startTime === undefined ? null : startTime,
            websiteUsage: rawData.websiteUsage === undefined ? null : rawData.websiteUsage
        };
    }
    return state;
}

// Turn whatever is in storage into a valid state object.
// Returns { state, hasLegacyKeys }. Never throws on bad data.
export function normalizeStoredData(rawData, now) {
    const hasLegacyKeys = LEGACY_KEYS.some((key) => rawData[key] !== undefined);

    if (!isNumber(rawData.schemaVersion)) {
        // Fresh install, or data written by version 1.
        return { state: migrateFromVersion1(rawData, now), hasLegacyKeys };
    }

    const state = createEmptyState();

    if (rawData.activeSession) {
        state.activeSession = sanitizeActiveSession(rawData.activeSession);
        if (!state.activeSession) state.corruptBackup = rawData.activeSession; // keep, do not discard
    }

    if (Array.isArray(rawData.sessions)) {
        state.sessions = rawData.sessions.map(sanitizeFinishedSession).filter(Boolean).slice(-MAX_SESSIONS);
    }

    if (rawData.legacyBackup !== undefined) state.legacyBackup = rawData.legacyBackup;
    if (state.corruptBackup === undefined && rawData.corruptBackup !== undefined) {
        state.corruptBackup = rawData.corruptBackup;
    }

    return { state, hasLegacyKeys };
}

// ---------- reading and writing ----------

// Read the current state. Read-only: safe to call from the popup.
export async function loadState(now = Date.now()) {
    const rawData = await chrome.storage.local.get([...CURRENT_KEYS, ...LEGACY_KEYS]);
    return normalizeStoredData(rawData, now).state;
}

// All writes go through ONE queue, so two events arriving close together can
// never read the same snapshot and overwrite each other's changes.
let writeQueue = Promise.resolve();

// updateState(changeFunction): reads the state, lets `changeFunction` modify it
// (it may be async), saves it, and returns whatever the function returned.
export function updateState(changeFunction) {
    const run = writeQueue.then(async () => {
        const rawData = await chrome.storage.local.get([...CURRENT_KEYS, ...LEGACY_KEYS]);
        const { state, hasLegacyKeys } = normalizeStoredData(rawData, Date.now());

        const result = await changeFunction(state);

        const dataToSave = {
            schemaVersion: 2,
            activeSession: state.activeSession,
            sessions: state.sessions
        };
        if (state.legacyBackup !== undefined) dataToSave.legacyBackup = state.legacyBackup;
        if (state.corruptBackup !== undefined) dataToSave.corruptBackup = state.corruptBackup;

        await chrome.storage.local.set(dataToSave);

        // Remove the old keys only AFTER the new data was written successfully.
        if (hasLegacyKeys) await chrome.storage.local.remove(LEGACY_KEYS);

        return result;
    });

    // A failed update must not block later updates.
    writeQueue = run.catch(() => {});
    return run;
}
