import test from "node:test";
import assert from "node:assert/strict";
import {
    extractWebsiteDomain, formatDuration, formatShortDuration, getLocalDateKey, getRecentDateKeys, getOwnNumber
} from "../utils.js";

test("extractWebsiteDomain keeps normal websites and strips www", () => {
    assert.equal(extractWebsiteDomain("https://www.youtube.com/watch?v=1"), "youtube.com");
    assert.equal(extractWebsiteDomain("http://Docs.Python.org/3/"), "docs.python.org");
    assert.equal(extractWebsiteDomain("https://localhost:3000/x"), "localhost");
});

test("extractWebsiteDomain ignores browser-internal and non-web pages", () => {
    for (const url of [
        "chrome://newtab/", "chrome://extensions/", "about:blank", "file:///C:/notes.pdf",
        "chrome-extension://abcd/page.html", "view-source:https://a.com", "devtools://devtools/x",
        "not a url", "", undefined, null, 42, "http://__proto__/"
    ]) {
        assert.equal(extractWebsiteDomain(url), null, String(url));
    }
});

test("formatDuration and formatShortDuration", () => {
    assert.equal(formatDuration(0), "00:00:00");
    assert.equal(formatDuration(3_661_000), "01:01:01");
    assert.equal(formatDuration(-5), "00:00:00");
    assert.equal(formatShortDuration(45_000), "45s");
    assert.equal(formatShortDuration(12 * 60_000), "12 min");
    assert.equal(formatShortDuration(65 * 60_000), "1h 05m");
});

test("getLocalDateKey uses the LOCAL day, not the UTC day", () => {
    // 03:00 local time on 4 Dec 2026, whatever the machine's time zone is.
    const earlyMorning = new Date(2026, 11, 4, 3, 0, 0).getTime();
    assert.equal(getLocalDateKey(earlyMorning), "2026-12-04");
    const lateNight = new Date(2026, 11, 4, 23, 59, 0).getTime();
    assert.equal(getLocalDateKey(lateNight), "2026-12-04");
});

test("getRecentDateKeys lists today first, across a month boundary", () => {
    const now = new Date(2026, 11, 2, 12, 0, 0).getTime();
    assert.deepEqual(getRecentDateKeys(now, 4), ["2026-12-02", "2026-12-01", "2026-11-30", "2026-11-29"]);
});

test("getOwnNumber ignores inherited properties", () => {
    assert.equal(getOwnNumber({}, "constructor"), 0);
    assert.equal(getOwnNumber({ a: 5 }, "a"), 5);
});
