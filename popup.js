const startButton = document.getElementById("startButton");
const stopButton = document.getElementById("stopButton");
const timerDisplay = document.getElementById("timerDisplay");
const websiteList = document.getElementById("websiteList");

let timerInterval = null;

// Start study session
startButton.addEventListener("click", () => {
    const startTime = Date.now();

    chrome.runtime.sendMessage({ action: "startStudySession" });

    chrome.storage.local.set({
        studySessionStartTime: startTime
    });

    clearInterval(timerInterval);
    updateTimerDisplay(startTime);
});

// Stop study session
stopButton.addEventListener("click", () => {
    chrome.runtime.sendMessage({ action: "stopStudySession" });

    clearInterval(timerInterval);

    chrome.storage.local.get(["websiteUsage"], (data) => {
        displayWebsiteUsage(data.websiteUsage || {});
    });
});

// Update timer display every second
function updateTimerDisplay(startTime) {
    timerInterval = setInterval(() => {
        const currentTime = Date.now();
        const elapsedMilliseconds = currentTime - startTime;

        const hours = Math.floor(elapsedMilliseconds / 3600000);
        const minutes = Math.floor((elapsedMilliseconds % 3600000) / 60000);
        const seconds = Math.floor((elapsedMilliseconds % 60000) / 1000);

        timerDisplay.textContent =
            String(hours).padStart(2, "0") + ":" +
            String(minutes).padStart(2, "0") + ":" +
            String(seconds).padStart(2, "0");
    }, 1000);
}

// Load saved data when popup opens
chrome.storage.local.get(["studySessionStartTime", "websiteUsage"], (data) => {
    if (data.studySessionStartTime) {
        updateTimerDisplay(data.studySessionStartTime);
    }

    displayWebsiteUsage(data.websiteUsage || {});
});

// Display website usage list
function displayWebsiteUsage(websiteUsage) {
    websiteList.innerHTML = "";

    for (const website in websiteUsage) {
        const listItem = document.createElement("li");
        listItem.textContent = `${website}: ${Math.floor(websiteUsage[website] / 60)} min`;
        websiteList.appendChild(listItem);
    }
}
