let studySessionStartTime = null;
let currentActiveWebsite = null;
let lastTabChangeTime = null;

// Listen for start/stop commands
chrome.runtime.onMessage.addListener((message) => {
    if (message.action === "startStudySession") {
        startStudySession();
    }

    if (message.action === "stopStudySession") {
        stopStudySession();
    }
});

// Start study session
function startStudySession() {
    studySessionStartTime = Date.now();
    lastTabChangeTime = Date.now();

    chrome.storage.local.set({
        studySessionStartTime: studySessionStartTime,
        websiteUsage: {}
    });
}

// Stop study session
function stopStudySession() {
    recordTimeForCurrentWebsite();
    studySessionStartTime = null;

    chrome.storage.local.remove("studySessionStartTime");
}

// Track tab changes
chrome.tabs.onActivated.addListener(() => {
    recordTimeForCurrentWebsite();
    lastTabChangeTime = Date.now();
});

// Track URL changes
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
    if (changeInfo.status === "complete") {
        recordTimeForCurrentWebsite();
        lastTabChangeTime = Date.now();
    }
});

// Save time spent on current website
function recordTimeForCurrentWebsite() {
    if (!studySessionStartTime || !lastTabChangeTime) return;

    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        if (!tabs[0] || !tabs[0].url) return;

        const websiteDomain = new URL(tabs[0].url).hostname;
        const timeSpentInSeconds = Math.floor((Date.now() - lastTabChangeTime) / 1000);

        chrome.storage.local.get(["websiteUsage"], (data) => {
            const websiteUsage = data.websiteUsage || {};
            websiteUsage[websiteDomain] = (websiteUsage[websiteDomain] || 0) + timeSpentInSeconds;

            chrome.storage.local.set({ websiteUsage });
        });
    });
}
