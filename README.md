# StudyTracker
#### Video Demo:  <URL HERE>
#### Description:
StudyTracker is a Chrome extension created to help students understand how they spend their time while studying on the internet. Today, most learning happens inside a web browser, whether it is watching educational videos, reading documentation, attending online classes, or practicing coding. While studying online is convenient, it is also very easy to get distracted and lose track of time. The main goal of StudyTracker is to make students more aware of their browsing behavior during study time and help them improve their focus.

The extension allows users to start and stop a study session manually. During an active study session, StudyTracker tracks the amount of time spent on each website and stores this information locally in the browser. When the user opens the extension popup, they can see a live timer, a summary showing which websites were used and for how long, simple statistics (today, the last 7 days, the average per day and how many of the last 7 days included studying), a list of recent sessions, and buttons to export everything as JSON or CSV. The extension is designed to be lightweight, easy to use, and free from unnecessary complexity.

The motivation behind this project comes from my own experience as a student. I often use the internet for studying, especially for programming tutorials, documentation, and problem-solving platforms. However, I realized that I had no clear idea of how much time I actually spent studying versus how much time was lost to distractions. I wanted a simple tool that could give me honest feedback about my study habits without requiring accounts, subscriptions, or complex setup. StudyTracker was built to solve this personal problem in a practical way.

## How it works

StudyTracker is a Manifest V3 Chrome extension written with plain HTML, CSS and JavaScript (no frameworks and no runtime dependencies). All data stays on the user's device in `chrome.storage.local`.

When the user clicks **Start Study**, the popup asks the background service worker to begin a session. From then on the extension keeps a single "cursor": which website is being timed, and since when. Whenever something changes (the user switches tab, navigates, refreshes, closes a tab, switches window, leaves Chrome, or becomes idle) the cursor is closed, the elapsed time is added to *that* website, and a new cursor is opened for whatever is now in focus. Because every moment belongs to exactly one cursor, time is never counted twice or credited to the wrong site.

An important detail of Manifest V3 is that Chrome **suspends the background service worker** when it is idle and starts it again later, so anything kept in ordinary variables is lost. For that reason StudyTracker keeps no session data in variables: the cursor and all totals are saved in `chrome.storage.local` and every event reads, updates and saves them. All saves go through one queue, so two events arriving at the same moment cannot overwrite each other.

**What is counted.** Time is counted only while (1) a study session is running, (2) Chrome is the focused application, (3) the user has not been idle for 5 minutes (no keyboard or mouse input), and (4) the page is a normal `http` or `https` website. Browser pages such as `chrome://` pages, new tabs, `about:blank`, local files and other extensions are not counted. Only the website name is stored (for example `github.com`, with a leading `www.` removed), never the full address, page title or page content.

**Sleep and crashes.** While a session runs, a one-minute alarm records that the browser is still alive. If the computer sleeps or Chrome closes, time after the last sign of life (plus at most two minutes) is not counted, so a session cannot silently collect hours that never happened.

**Stored data.** Each session has a start time, an end time, the total counted time and the time per website. Finished sessions are kept as history (the newest 1,000 are retained). Daily and weekly figures are calculated from the sessions using local calendar days; a session that runs past midnight counts on the day it started. Data from version 1 of StudyTracker (which kept only the latest session) is converted automatically the first time the new version runs, and a backup copy of the old values is kept.

## Project structure

- `manifest.json` – extension configuration. Permissions: `storage` (save data), `tabs` (read the address of the active tab), `idle` (detect inactivity) and `alarms` (the one-minute heartbeat). There are no host permissions and no content scripts.
- `background.js` – the service worker. It only connects Chrome events (tabs, windows, idle, alarms, messages) to the tracking rules.
- `tracker.js` – the tracking rules (cursor, sessions, sleep protection) as plain functions without any Chrome APIs, so they can be tested directly.
- `storage.js` – reading and writing `chrome.storage.local`, validation of stored data, migration from version 1 and the write queue.
- `stats.js` – daily, weekly and per-website statistics, and the JSON and CSV export.
- `utils.js` – small shared helpers (time formatting, website names from URLs, local dates).
- `popup.html`, `popup.css`, `popup.js` – the user interface. The popup only displays saved data and sends Start and Stop requests; it never writes tracking data itself.
- `tests/` – automated tests (`npm test`, needs Node.js 20 or newer) and `MANUAL_TESTS.md`, a checklist for behavior that only real Chrome can confirm.
- `icons/` – square 16, 32, 48 and 128 pixel icons.

## Privacy

Everything is stored locally and nothing is ever sent anywhere: there are no network requests, analytics, advertisements or external scripts. The `tabs` permission is required to read the address of the active tab, which is why Chrome shows a warning that the extension can read browsing history; StudyTracker uses it only to extract the website name. Chrome's local extension storage is not encrypted, so anyone with access to your Chrome profile on your computer could read it, and an exported file contains a list of the websites you visited. The extension does not run in incognito windows unless you allow it in Chrome's extension settings.

## Installing and testing

1. Open `chrome://extensions`, switch on **Developer mode**, choose **Load unpacked** and select this folder.
2. Run the automated tests with `npm test` (these use a simulated Chrome, not the real one).
3. Follow `tests/MANUAL_TESTS.md` to check the behavior in real Chrome.

## Design decisions and limitations

Several design decisions were made to keep the project focused. The extension requires the user to manually start and stop study sessions so that non-study browsing is not tracked accidentally. All data is stored locally instead of in an external database to protect user privacy. The user interface is intentionally minimal so that it does not distract users from their study sessions, and the code uses clear, human-readable names so it is easy to follow.

There are some limitations. StudyTracker measures time with a website in focus while the user is not idle; it **cannot** tell whether that time was really spent studying, and it may under-count a long lecture video watched without touching the keyboard or mouse. It does not decide whether a website is educational or not, and it does not sync data across devices. Chrome only runs the extension while the browser is open. Statistics for categories of websites (productive or distracting) were deliberately not added because that judgment is personal.

In the future, StudyTracker could be improved with visual charts, user-defined website categories, study goals and a settings page for the idle limit.

## Version history

- **2.0** – Rewritten tracking core: correct per-website attribution, state kept in storage so it survives service worker suspension, window focus and idle handling, protection against double starts, session history, statistics, JSON/CSV export, automated tests, new popup design and square icons.
- **1.0** – First version (CS50 final project).

This project was developed as a final project for CS50. General programming concepts and explanations were assisted using AI tools such as ChatGPT, and the version 2 audit, rewrite and tests were prepared with the help of Claude, an AI assistant.

In conclusion, StudyTracker is a simple but effective tool that demonstrates how browser extensions can be used to solve real-world problems. Through this project, I gained practical experience with JavaScript, browser APIs, event handling, and project organization. More importantly, the project helped me better understand my own study habits and encouraged more mindful use of time while studying online.
