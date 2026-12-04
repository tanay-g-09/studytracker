// background.js
// The service worker. It only WIRES Chrome events to the tracking rules in
// tracker.js and saves through storage.js.
//
// IMPORTANT (Manifest V3): Chrome suspends this worker whenever it is idle and
// starts it again when an event arrives. Anything kept in a normal variable is
// lost. So there is deliberately NO session data in variables here: every event
// reads the saved state, changes it, and saves it again.

import { extractWebsiteDomain } from "./utils.js";
import { markAlive, moveCursor, startSession, stopSession } from "./tracker.js";
import { updateState } from "./storage.js";

// No keyboard/mouse activity for this long = "idle": counting pauses.
// (Chrome allows 15 seconds or more.)
const IDLE_SECONDS = 300;
const HEARTBEAT_ALARM = "studytracker-heartbeat";

chrome.idle.setDetectionInterval(IDLE_SECONDS);

// ---------- what should be counted right now? ----------

// Returns the website to count, or null when nothing should be counted:
// Chrome is not the focused app, the user is idle/locked, or the page is not
// a normal web page (chrome://, about:blank, file://, ...).
async function getWebsiteToCount() {
    let focusedWindow;
    try {
        focusedWindow = await chrome.windows.getLastFocused({ windowTypes: ["normal"] });
    } catch (error) {
        return null; // no browser window
    }
    if (!focusedWindow || !focusedWindow.focused) return null;

    const idleState = await chrome.idle.queryState(IDLE_SECONDS);
    if (idleState !== "active") return null;

    const [activeTab] = await chrome.tabs.query({ active: true, windowId: focusedWindow.id });
    return activeTab ? extractWebsiteDomain(activeTab.url) : null;
}

// ---------- the one function every event uses ----------

// Close the running segment and start a new one for whatever is in focus now.
// `eventTime` is when the event happened (it can be earlier than "now").
// Runs inside the write queue, so events are handled one at a time in order.
function reconcile(eventTime = Date.now()) {
    return updateState(async (state) => {
        const session = state.activeSession;
        if (!session) return false;

        const website = await getWebsiteToCount();
        moveCursor(session, website, eventTime);
        return true;
    }).catch(reportError);
}

function reportError(error) {
    console.error("StudyTracker:", error);
}

// ---------- heartbeat (only while a session is running) ----------

// One tiny write per minute so a crash or computer sleep loses at most
// about a minute instead of hours.
async function ensureHeartbeat(isSessionActive) {
    const existingAlarm = await chrome.alarms.get(HEARTBEAT_ALARM);

    if (isSessionActive && !existingAlarm) {
        chrome.alarms.create(HEARTBEAT_ALARM, { periodInMinutes: 1 });
    } else if (!isSessionActive && existingAlarm) {
        await chrome.alarms.clear(HEARTBEAT_ALARM);
    }
}

async function heartbeat() {
    const isSessionActive = await updateState((state) => {
        if (state.activeSession) markAlive(state.activeSession, Date.now());
        return state.activeSession !== null;
    }).catch(reportError);

    await ensureHeartbeat(Boolean(isSessionActive));
}

// ---------- start up / extension update ----------

// After a browser restart or extension update: close whatever segment was
// open (the gap protection in tracker.js limits what gets counted), then
// continue with whatever is focused now. Also saves migrated data.
async function recoverSession() {
    const isSessionActive = await updateState(async (state) => {
        const session = state.activeSession;
        if (!session) return false;

        moveCursor(session, await getWebsiteToCount(), Date.now());
        return true;
    }).catch(reportError);

    await ensureHeartbeat(Boolean(isSessionActive));
}

// ---------- messages from the popup ----------

async function handleMessage(message) {
    if (message && message.action === "startStudySession") {
        const startTime = Date.now();
        const started = await updateState(async (state) =>
            startSession(state, startTime, crypto.randomUUID(), await getWebsiteToCount())
        );
        if (started) await ensureHeartbeat(true);
        return { ok: true, started };
    }

    if (message && message.action === "stopStudySession") {
        const finishedSession = await updateState((state) => stopSession(state, Date.now()));
        await ensureHeartbeat(false);
        return { ok: true, stopped: finishedSession !== null };
    }

    return { ok: false, error: "Unknown action" };
}

// ---------- listeners (must be registered at the top level) ----------

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    handleMessage(message).then(sendResponse, (error) => {
        reportError(error);
        sendResponse({ ok: false, error: String(error && error.message ? error.message : error) });
    });
    return true; // the answer is sent asynchronously
});

chrome.tabs.onActivated.addListener(() => reconcile());

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
    // Only the visible tab matters, and only when its address or load state changed.
    if (tab.active && (changeInfo.url || changeInfo.status === "complete")) reconcile();
});

// Closing a tab: Chrome also activates another tab, but reconcile anyway.
chrome.tabs.onRemoved.addListener(() => reconcile());

// Switching windows, or Chrome losing focus (window id -1).
chrome.windows.onFocusChanged.addListener(() => reconcile());

chrome.idle.onStateChanged.addListener((newState) => {
    // Chrome reports "idle" only AFTER the idle period has passed, so the user
    // actually stopped IDLE_SECONDS ago. Do not count those idle seconds.
    const idleStartedAt = Date.now() - IDLE_SECONDS * 1000;
    reconcile(newState === "idle" ? idleStartedAt : Date.now());
});

chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === HEARTBEAT_ALARM) heartbeat();
});

chrome.runtime.onStartup.addListener(() => recoverSession());
chrome.runtime.onInstalled.addListener(() => recoverSession());
