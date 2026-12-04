// utils.js
// Common helper functions used across the StudyTracker extension

// Convert milliseconds into HH:MM:SS format
function convertMillisecondsToTime(milliseconds) {
    const totalSeconds = Math.floor(milliseconds / 1000);

    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;

    return (
        String(hours).padStart(2, "0") + ":" +
        String(minutes).padStart(2, "0") + ":" +
        String(seconds).padStart(2, "0")
    );
}

// Extract domain name from a full URL
function extractWebsiteDomain(url) {
    try {
        const parsedUrl = new URL(url);
        return parsedUrl.hostname;
    } catch (error) {
        return "unknown";
    }
}

// Convert seconds into readable minutes
function convertSecondsToMinutes(seconds) {
    return Math.floor(seconds / 60);
}

// Get today’s date as a readable string
function getTodayDate() {
    const today = new Date();
    return today.toISOString().split("T")[0];
}
