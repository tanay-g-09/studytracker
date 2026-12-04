// tests/mockChrome.js
// A small fake Chrome used by the tests. It models windows, tabs, focus, idle
// state, alarms and chrome.storage.local, and lets a test fire the same events
// real Chrome would. It is NOT real Chrome: behaviour that depends on Chrome
// itself is covered by tests/MANUAL_TESTS.md.

export function createBrowser() {
    const eventNames = [
        "tabsOnActivated", "tabsOnUpdated", "tabsOnRemoved", "windowsOnFocusChanged",
        "idleOnStateChanged", "alarmsOnAlarm", "runtimeOnMessage", "runtimeOnStartup", "runtimeOnInstalled"
    ];

    function createEvent() {
        const listeners = [];
        return {
            listeners,
            addListener: (listener) => listeners.push(listener),
            fire: (...args) => listeners.map((listener) => listener(...args))
        };
    }

    const events = Object.fromEntries(eventNames.map((name) => [name, createEvent()]));

    const browser = {
        storage: {},                 // raw contents of chrome.storage.local
        alarms: {},
        windows: [],                 // { id, activeTabId, tabs: [{ id, url }] }
        lastFocusedWindowId: 1,
        chromeFocused: true,
        idleState: "active",
        storageFailures: { set: false },
        events
    };

    const clone = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));
    const findWindow = (windowId) => browser.windows.find((win) => win.id === windowId);
    const findTab = (tabId) => {
        for (const win of browser.windows) {
            const tab = win.tabs.find((candidate) => candidate.id === tabId);
            if (tab) return { win, tab };
        }
        return null;
    };
    const publicTab = (win, tab) => ({ id: tab.id, url: tab.url, windowId: win.id, active: win.activeTabId === tab.id });

    browser.chrome = {
        runtime: {
            id: "test-extension",
            onMessage: events.runtimeOnMessage,
            onStartup: events.runtimeOnStartup,
            onInstalled: events.runtimeOnInstalled
        },
        tabs: {
            onActivated: events.tabsOnActivated,
            onUpdated: events.tabsOnUpdated,
            onRemoved: events.tabsOnRemoved,
            query: async ({ active, windowId }) => {
                const win = findWindow(windowId);
                if (!win || !active) return [];
                const tab = win.tabs.find((candidate) => candidate.id === win.activeTabId);
                return tab ? [publicTab(win, tab)] : [];
            }
        },
        windows: {
            onFocusChanged: events.windowsOnFocusChanged,
            getLastFocused: async () => ({ id: browser.lastFocusedWindowId, focused: browser.chromeFocused })
        },
        idle: {
            onStateChanged: events.idleOnStateChanged,
            setDetectionInterval: () => {},
            queryState: async () => browser.idleState
        },
        alarms: {
            onAlarm: events.alarmsOnAlarm,
            create: (name, info) => { browser.alarms[name] = info; },
            get: async (name) => (browser.alarms[name] ? { name, ...browser.alarms[name] } : undefined),
            clear: async (name) => delete browser.alarms[name]
        },
        storage: {
            local: {
                get: async (keys) => {
                    const result = {};
                    for (const key of keys) {
                        if (key in browser.storage) result[key] = clone(browser.storage[key]);
                    }
                    return result;
                },
                set: async (values) => {
                    if (browser.storageFailures.set) throw new Error("simulated storage failure");
                    for (const key of Object.keys(values)) browser.storage[key] = clone(values[key]);
                },
                remove: async (keys) => {
                    for (const key of keys) delete browser.storage[key];
                }
            }
        }
    };

    // ----- helpers that change the "browser" and fire the matching events -----

    browser.addWindow = (id, tabs) => {
        browser.windows.push({ id, activeTabId: tabs[0].id, tabs: tabs.map((tab) => ({ ...tab })) });
    };

    browser.switchTab = async (tabId) => {
        const { win } = findTab(tabId);
        win.activeTabId = tabId;
        events.tabsOnActivated.fire({ tabId, windowId: win.id });
        await browser.flush();
    };

    // Navigation to a new address (or a refresh, when the url is unchanged).
    browser.navigate = async (tabId, url) => {
        const { win, tab } = findTab(tabId);
        const urlChanged = tab.url !== url;
        tab.url = url;
        const shown = publicTab(win, tab);
        if (urlChanged) events.tabsOnUpdated.fire(tabId, { url }, shown);
        events.tabsOnUpdated.fire(tabId, { status: "complete" }, shown);
        await browser.flush();
    };

    // Closing a tab: Chrome removes it and activates another tab of that window.
    browser.closeTab = async (tabId) => {
        const { win } = findTab(tabId);
        win.tabs = win.tabs.filter((tab) => tab.id !== tabId);
        events.tabsOnRemoved.fire(tabId, { windowId: win.id });
        if (win.tabs.length > 0) {
            win.activeTabId = win.tabs[0].id;
            events.tabsOnActivated.fire({ tabId: win.activeTabId, windowId: win.id });
        }
        await browser.flush();
    };

    browser.focusWindow = async (windowId) => {
        browser.lastFocusedWindowId = windowId;
        browser.chromeFocused = true;
        events.windowsOnFocusChanged.fire(windowId);
        await browser.flush();
    };

    browser.blurChrome = async () => {
        browser.chromeFocused = false;
        events.windowsOnFocusChanged.fire(-1); // chrome.windows.WINDOW_ID_NONE
        await browser.flush();
    };

    browser.setIdleState = async (state) => {
        browser.idleState = state;
        events.idleOnStateChanged.fire(state);
        await browser.flush();
    };

    browser.fireHeartbeat = async () => {
        events.alarmsOnAlarm.fire({ name: "studytracker-heartbeat" });
        await browser.flush();
    };

    // Send a message to the background worker like the popup does.
    browser.send = (message) =>
        new Promise((resolve) => {
            const listener = events.runtimeOnMessage.listeners[0];
            listener(message, {}, resolve);
        });

    // Simulate Chrome stopping the service worker: all listeners disappear
    // (the next boot registers new ones). Saved storage and alarms survive.
    browser.killWorker = () => {
        for (const event of Object.values(events)) event.listeners.length = 0;
    };

    // Let all pending promise callbacks run.
    browser.flush = async () => {
        for (let i = 0; i < 5; i++) await new Promise((resolve) => setImmediate(resolve));
    };

    return browser;
}
