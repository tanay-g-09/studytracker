// stats.js
// Turns saved sessions into the numbers shown in the popup, and builds exports.
// Pure functions (no Chrome APIs). Days are LOCAL calendar days.
//
// A session that runs past midnight is counted on the day it STARTED.

import { getLiveSnapshot } from "./tracker.js";
import { getLocalDateKey, getOwnNumber, getRecentDateKeys } from "./utils.js";

// All sessions as plain objects, finished ones first, the active one (live) last.
function collectSessions(state, now) {
    const sessions = state.sessions.slice();

    if (state.activeSession) {
        const live = getLiveSnapshot(state.activeSession, now);
        sessions.push({
            id: state.activeSession.id,
            startedAt: state.activeSession.startedAt,
            endedAt: null,
            countedMs: live.countedMs,
            sites: live.sites,
            active: true
        });
    }
    return sessions;
}

// Which sessions belong to a range: "session", "today", "week" or "all".
function selectSessions(state, range, now) {
    const sessions = collectSessions(state, now);

    if (range === "session") {
        return sessions.length > 0 ? [sessions[sessions.length - 1]] : [];
    }
    if (range === "all") return sessions;

    const wantedDays = new Set(getRecentDateKeys(now, range === "today" ? 1 : 7));
    return sessions.filter(
        (session) => session.startedAt !== null && wantedDays.has(getLocalDateKey(session.startedAt))
    );
}

// Websites for a range, sorted by time, with each one's share of the total.
export function getWebsiteRows(state, range, now) {
    const totals = {};
    let totalMs = 0;

    for (const session of selectSessions(state, range, now)) {
        for (const website of Object.keys(session.sites)) {
            totals[website] = getOwnNumber(totals, website) + session.sites[website];
            totalMs += session.sites[website];
        }
    }

    const rows = Object.keys(totals)
        .map((website) => ({
            website,
            ms: totals[website],
            share: totalMs > 0 ? totals[website] / totalMs : 0
        }))
        .sort((a, b) => b.ms - a.ms);

    return { totalMs, rows };
}

// Headline numbers: today, last 7 days, average per day, days studied.
export function getSummary(state, now) {
    const sessions = collectSessions(state, now);
    const recentDays = getRecentDateKeys(now, 7);
    const perDay = {};

    for (const session of sessions) {
        if (session.startedAt === null) continue;
        const dayKey = getLocalDateKey(session.startedAt);
        perDay[dayKey] = getOwnNumber(perDay, dayKey) + session.countedMs;
    }

    const todayMs = getOwnNumber(perDay, recentDays[0]);
    const weekMs = recentDays.reduce((total, dayKey) => total + getOwnNumber(perDay, dayKey), 0);
    const daysStudied = recentDays.filter((dayKey) => getOwnNumber(perDay, dayKey) > 0).length;

    return { todayMs, weekMs, averagePerDayMs: weekMs / 7, daysStudied };
}

// The newest finished sessions first.
export function getRecentSessions(state, limit = 5) {
    return state.sessions.slice(-limit).reverse();
}

// ---------- export ----------

// A spreadsheet could run text that starts with = + - @ as a formula,
// so such cells get a leading apostrophe.
function toCsvCell(value) {
    let text = value === null || value === undefined ? "" : String(value);
    if (/^[=+\-@\t\r]/.test(text)) text = "'" + text;
    return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

// One row per website per session.
export function buildCsv(state, now) {
    const lines = ["session_id,started_at,ended_at,website,seconds,imported"];

    for (const session of collectSessions(state, now)) {
        const startedAt = session.startedAt === null ? "" : new Date(session.startedAt).toISOString();
        const endedAt = session.endedAt === null ? "" : new Date(session.endedAt).toISOString();

        for (const website of Object.keys(session.sites)) {
            lines.push([
                session.id,
                startedAt,
                endedAt,
                website,
                Math.round(session.sites[website] / 1000),
                session.imported === true ? "yes" : "no"
            ].map(toCsvCell).join(","));
        }
    }
    return lines.join("\n") + "\n";
}

export function buildJson(state, now) {
    return JSON.stringify(
        {
            exportedAt: new Date(now).toISOString(),
            schemaVersion: 2,
            note: "Times are in milliseconds. 'active' is a session still running at export time.",
            sessions: collectSessions(state, now)
        },
        null,
        2
    );
}
