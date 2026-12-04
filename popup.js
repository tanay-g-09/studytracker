// popup.js
// The popup only DISPLAYS saved data and sends Start/Stop requests to the
// background worker. It never writes tracking data itself, so there is a
// single source of truth (the saved state) and nothing is lost when the popup closes.

import { loadState } from "./storage.js";
import { getLiveSnapshot } from "./tracker.js";
import { buildCsv, buildJson, getRecentSessions, getSummary, getWebsiteRows } from "./stats.js";
import { formatDuration, formatShortDuration, getLocalDateKey } from "./utils.js";

const startButton = document.getElementById("startButton");
const stopButton = document.getElementById("stopButton");
const timerDisplay = document.getElementById("timerDisplay");
const statusText = document.getElementById("statusText");
const todayTotal = document.getElementById("todayTotal");
const weekTotal = document.getElementById("weekTotal");
const dailyAverage = document.getElementById("dailyAverage");
const consistencyText = document.getElementById("consistencyText");
const rangeSelect = document.getElementById("rangeSelect");
const websiteList = document.getElementById("websiteList");
const emptyState = document.getElementById("emptyState");
const historyList = document.getElementById("historyList");
const historyEmpty = document.getElementById("historyEmpty");
const exportJsonButton = document.getElementById("exportJsonButton");
const exportCsvButton = document.getElementById("exportCsvButton");

let currentState = null;
let lastListRender = 0;

// ---------- loading ----------

async function refresh() {
    try {
        currentState = await loadState();
        renderAll();
    } catch (error) {
        statusText.textContent = "Could not read saved data.";
        console.error("StudyTracker popup:", error);
    }
}

// ---------- rendering ----------

function renderAll() {
    renderSession();
    renderOverview();
    renderWebsites();
    renderHistory();
    lastListRender = Date.now();
}

function renderSession() {
    const session = currentState.activeSession;
    startButton.disabled = session !== null;
    stopButton.disabled = session === null;

    if (!session) {
        timerDisplay.textContent = formatDuration(0);
        statusText.textContent = "No session running.";
        return;
    }

    const live = getLiveSnapshot(session, Date.now());
    timerDisplay.textContent = formatDuration(live.countedMs);
    statusText.textContent = live.currentWebsite
        ? `Tracking ${live.currentWebsite}`
        : "Paused: Chrome is not in focus, you are idle, or this is a browser page.";
}

function renderOverview() {
    const summary = getSummary(currentState, Date.now());
    todayTotal.textContent = formatShortDuration(summary.todayMs);
    weekTotal.textContent = formatShortDuration(summary.weekMs);
    dailyAverage.textContent = formatShortDuration(summary.averagePerDayMs);
    consistencyText.textContent = `Studied on ${summary.daysStudied} of the last 7 days.`;
}

function renderWebsites() {
    const { rows } = getWebsiteRows(currentState, rangeSelect.value, Date.now());
    const items = rows.map(createWebsiteItem);

    const scrollPosition = websiteList.scrollTop; // keep the scroll position when the list refreshes
    websiteList.replaceChildren(...items);
    websiteList.scrollTop = scrollPosition;
    emptyState.hidden = rows.length > 0;
}

function createWebsiteItem(row) {
    const item = document.createElement("li");

    const line = document.createElement("div");
    line.className = "website-line";

    const name = document.createElement("span");
    name.className = "website-name";
    name.textContent = row.website; // textContent: website names are never treated as HTML
    name.title = row.website;

    const time = document.createElement("span");
    time.className = "website-time";
    time.textContent = formatShortDuration(row.ms);

    line.append(name, time);

    const bar = document.createElement("div");
    bar.className = "bar";
    const fill = document.createElement("div");
    fill.className = "bar-fill";
    fill.style.width = `${Math.max(2, Math.round(row.share * 100))}%`;
    bar.append(fill);

    item.append(line, bar);
    return item;
}

function renderHistory() {
    const sessions = getRecentSessions(currentState, 5);
    const items = sessions.map((session) => {
        const item = document.createElement("li");

        const label = document.createElement("span");
        label.textContent = session.startedAt === null
            ? "Earlier session (imported)"
            : new Date(session.startedAt).toLocaleString([], {
                month: "short", day: "numeric", hour: "2-digit", minute: "2-digit"
            });

        const duration = document.createElement("span");
        duration.className = "website-time";
        duration.textContent = formatShortDuration(session.countedMs);

        item.append(label, duration);
        return item;
    });

    historyList.replaceChildren(...items);
    historyEmpty.hidden = sessions.length > 0;
}

// ---------- live updates while the popup is open ----------

// Once a second only the timer text changes (cheap). The lists are rebuilt
// every 5 seconds, or immediately when saved data changes.
function tick() {
    if (!currentState || !currentState.activeSession) return;

    const now = Date.now();
    timerDisplay.textContent = formatDuration(getLiveSnapshot(currentState.activeSession, now).countedMs);

    if (now - lastListRender >= 5000) {
        renderAll();
    }
}

setInterval(tick, 1000);

chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === "local") refresh();
});

// ---------- buttons ----------

async function sendCommand(action) {
    startButton.disabled = true;
    stopButton.disabled = true;

    try {
        const response = await chrome.runtime.sendMessage({ action });
        if (!response || !response.ok) throw new Error(response && response.error);
    } catch (error) {
        statusText.textContent = "Could not reach the background service. Please try again.";
        console.error("StudyTracker popup:", error);
    }

    await refresh();

    // The clicked button is now disabled: move keyboard focus to the one that works.
    (startButton.disabled ? stopButton : startButton).focus();
}

startButton.addEventListener("click", () => sendCommand("startStudySession"));
stopButton.addEventListener("click", () => sendCommand("stopStudySession"));
rangeSelect.addEventListener("change", renderWebsites);

// ---------- export ----------

function downloadFile(fileName, text, mimeType) {
    const url = URL.createObjectURL(new Blob([text], { type: mimeType }));
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function exportData(kind) {
    try {
        const state = await loadState();
        const now = Date.now();
        const dateKey = getLocalDateKey(now);

        if (kind === "json") {
            downloadFile(`studytracker-${dateKey}.json`, buildJson(state, now), "application/json");
        } else {
            downloadFile(`studytracker-${dateKey}.csv`, buildCsv(state, now), "text/csv");
        }
    } catch (error) {
        statusText.textContent = "Export failed.";
        console.error("StudyTracker popup:", error);
    }
}

exportJsonButton.addEventListener("click", () => exportData("json"));
exportCsvButton.addEventListener("click", () => exportData("csv"));

refresh();
