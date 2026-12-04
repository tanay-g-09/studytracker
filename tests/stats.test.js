import test from "node:test";
import assert from "node:assert/strict";
import { buildCsv, buildJson, getRecentSessions, getSummary, getWebsiteRows } from "../stats.js";

const at = (day, hour = 10) => new Date(2026, 11, day, hour, 0, 0).getTime(); // local time
const MIN = 60_000;

function session(id, startedAt, sites) {
    const countedMs = Object.values(sites).reduce((a, b) => a + b, 0);
    return { id, startedAt, endedAt: startedAt === null ? null : startedAt + countedMs, countedMs, sites };
}

function sampleState() {
    return {
        schemaVersion: 2,
        activeSession: null,
        sessions: [
            { ...session("old", null, { "legacy.com": 5 * MIN }), imported: true },
            session("d1", at(1), { "a.com": 30 * MIN }),
            session("d3a", at(3, 9), { "a.com": 20 * MIN, "b.com": 10 * MIN }),
            session("d3b", at(3, 15), { "b.com": 10 * MIN }),
            session("d4", at(4, 8), { "c.com": 60 * MIN })
        ]
    };
}

const NOW = at(4, 12);

test("summary: today, last 7 days, average and days studied", () => {
    const summary = getSummary(sampleState(), NOW);
    assert.equal(summary.todayMs, 60 * MIN);
    assert.equal(summary.weekMs, (30 + 30 + 10 + 60) * MIN - 0); // d1 (30) + d3 (20+10+10) + d4 (60)
    assert.equal(summary.daysStudied, 3);
    assert.equal(summary.averagePerDayMs, summary.weekMs / 7);
});

test("website rows are sorted by time and shares add up to 1", () => {
    const { totalMs, rows } = getWebsiteRows(sampleState(), "week", NOW);
    assert.deepEqual(rows.map((row) => row.website), ["c.com", "a.com", "b.com"]);
    assert.equal(totalMs, 130 * MIN);
    assert.ok(Math.abs(rows.reduce((sum, row) => sum + row.share, 0) - 1) < 1e-9);
});

test("ranges: today / session / all (imported session only counts in 'all')", () => {
    const state = sampleState();
    assert.deepEqual(getWebsiteRows(state, "today", NOW).rows.map((r) => r.website), ["c.com"]);
    assert.deepEqual(getWebsiteRows(state, "session", NOW).rows.map((r) => r.website), ["c.com"]);
    const all = getWebsiteRows(state, "all", NOW).rows.map((r) => r.website);
    assert.ok(all.includes("legacy.com"));
    assert.ok(!getWebsiteRows(state, "week", NOW).rows.some((r) => r.website === "legacy.com"));
});

test("an active session is included live", () => {
    const state = sampleState();
    state.activeSession = {
        id: "live", startedAt: at(4, 11), countedMs: 0, lastSeen: NOW,
        cursor: { website: "live.com", since: NOW - 10 * MIN }, sites: {}
    };
    const rows = getWebsiteRows(state, "session", NOW).rows;
    assert.deepEqual(rows, [{ website: "live.com", ms: 10 * MIN, share: 1 }]);
});

test("recent sessions are newest first", () => {
    assert.deepEqual(getRecentSessions(sampleState(), 2).map((s) => s.id), ["d4", "d3b"]);
});

test("CSV has one row per website per session and neutralises spreadsheet formulas", () => {
    const state = sampleState();
    state.sessions.push(session("evil", at(4, 9), { "=cmd|calc.com": MIN, 'quote"site.com': MIN }));
    const csv = buildCsv(state, NOW).split("\n");
    assert.equal(csv[0], "session_id,started_at,ended_at,website,seconds,imported");
    assert.ok(csv.some((line) => line.includes("'=cmd|calc.com")));
    assert.ok(csv.some((line) => line.includes('"quote""site.com"')));
    assert.ok(csv.some((line) => line.startsWith("old,,,legacy.com,300,yes")));
});

test("JSON export is valid and lists the sessions", () => {
    const parsed = JSON.parse(buildJson(sampleState(), NOW));
    assert.equal(parsed.schemaVersion, 2);
    assert.equal(parsed.sessions.length, 5);
});
