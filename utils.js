// utils.js
// Small helper functions shared by the background worker and the popup.
// Plain ES module with no Chrome APIs, so it can also be unit-tested in Node.

// Convert milliseconds into HH:MM:SS (for the live timer)
export function formatDuration(milliseconds) {
    const totalSeconds = Math.max(0, Math.floor(milliseconds / 1000));

    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;

    return (
        String(hours).padStart(2, "0") + ":" +
        String(minutes).padStart(2, "0") + ":" +
        String(seconds).padStart(2, "0")
    );
}

// Convert milliseconds into a short readable label: "45s", "12 min", "1h 05m"
export function formatShortDuration(milliseconds) {
    const totalSeconds = Math.max(0, Math.floor(milliseconds / 1000));
    if (totalSeconds < 60) return `${totalSeconds}s`;

    const totalMinutes = Math.floor(totalSeconds / 60);
    if (totalMinutes < 60) return `${totalMinutes} min`;

    const hours = Math.floor(totalMinutes / 60);
    return `${hours}h ${String(totalMinutes % 60).padStart(2, "0")}m`;
}

// Extract a website name from a URL.
// Only normal web pages (http / https) are tracked. Browser pages such as
// chrome://newtab, about:blank, file:// and other extensions return null.
// A leading "www." is removed so www.youtube.com and youtube.com are one site.
export function extractWebsiteDomain(url) {
    if (typeof url !== "string") return null;

    let parsedUrl;
    try {
        parsedUrl = new URL(url);
    } catch (error) {
        return null;
    }

    if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") return null;

    const hostname = parsedUrl.hostname.toLowerCase().replace(/^www\./, "");

    // "__proto__" would be unsafe as an object key, and an empty name is useless.
    if (!hostname || hostname === "__proto__") return null;
    return hostname;
}

// Local calendar date as "YYYY-MM-DD".
// (toISOString() gives the UTC date, which is the wrong day for part of the
// day in time zones such as India.)
export function getLocalDateKey(timestamp) {
    const date = new Date(timestamp);
    return (
        String(date.getFullYear()) + "-" +
        String(date.getMonth() + 1).padStart(2, "0") + "-" +
        String(date.getDate()).padStart(2, "0")
    );
}

// Local date keys for the last `numberOfDays` days, today first.
export function getRecentDateKeys(now, numberOfDays) {
    const keys = [];
    for (let daysAgo = 0; daysAgo < numberOfDays; daysAgo++) {
        const date = new Date(now);
        date.setDate(date.getDate() - daysAgo);
        keys.push(getLocalDateKey(date.getTime()));
    }
    return keys;
}

// Read an own property of an object safely (hostnames like "constructor"
// must not pick up properties inherited from Object.prototype).
export function getOwnNumber(object, key) {
    return Object.hasOwn(object, key) ? object[key] : 0;
}
