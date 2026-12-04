# Manual tests (real Chrome)

The automated tests (`npm test`) use a simulated Chrome. These steps check what only the real browser can confirm. Tick each box and write down the date and Chrome version you tested.

**Setup:** open `chrome://extensions`, enable Developer mode, click **Load unpacked**, select the project folder. Pin the extension. Use a stopwatch or your phone timer.

To see saved data: on `chrome://extensions` click **service worker** under StudyTracker, open the **Application** tab, then **Storage > Extension storage > Local**.

| # | Test | Steps | Expected | Result |
| --- | --- | --- | --- | --- |
| 1 | Start a session | Open any `https` site. Click the icon, then **Start Study**. | Timer runs; status says "Tracking <site>"; Start is disabled. | [ ] |
| 2 | Duplicate start | With a session running, open the popup and look at Start. Press Tab to reach it. | Start is disabled; the timer is not reset. | [ ] |
| 3 | Switch tabs | Spend 1 minute on site A, switch to site B for 1 minute, **Stop Study**. | A and B each show about 1 min (not B with 2). | [ ] |
| 4 | Navigate | In one tab, spend 1 minute on site A, type site B's address, wait 1 minute, Stop. | A about 1 min, B about 1 min. | [ ] |
| 5 | Refresh | Refresh the page 5 times during a 1-minute stay. Stop. | About 1 min total for that site. | [ ] |
| 6 | Close a tab | Open site B in a new tab for 30 s, close it, stay on site A 30 s. Stop. | B about 30 s; A gets the rest; no time lost. | [ ] |
| 7 | Switch windows | Open a second window with site C. Alternate windows (1 min each). Stop. | Each site gets its own minute. | [ ] |
| 8 | Lose focus | Click into another application for 3 minutes, then return. Stop. | The 3 minutes are not counted; status shows "Paused" while away. | [ ] |
| 9 | Minimize Chrome | Minimize Chrome for 2 minutes, restore. | The 2 minutes are not counted. | [ ] |
| 10 | Reload the extension | During a session click the reload icon on `chrome://extensions`. Open the popup. | Session still running; timer continues; counting resumes. | [ ] |
| 11 | **Service worker suspension (required)** | Start a session. Go to `chrome://serviceworker-internals`, find StudyTracker and click **Stop**. Switch to another tab and back after 1 minute each. | Both sites are counted correctly. | [ ] |
| 12 | Reopen the popup | Close and reopen the popup several times during a session. | The timer and lists match each time. | [ ] |
| 13 | Restart Chrome | With a session running, quit Chrome completely, wait 5 minutes, reopen it. | Session is still active; the 5 minutes closed are not counted (at most about 2 extra minutes). | [ ] |
| 14 | Restricted pages | During a session visit `chrome://extensions`, a new tab, `about:blank`, and a local `file://` PDF. | None of them appear in the website list; no errors in the service worker console. | [ ] |
| 15 | Idle | Start a session, do not touch the computer for 6 minutes (leave a site open), then return. | The idle minutes are not counted; counting resumes when you move the mouse. | [ ] |
| 16 | Sleep | Start a session, put the computer to sleep for 10 minutes, wake it. | The sleep time is not counted (at most about 2 extra minutes). | [ ] |
| 17 | History | Run three short sessions. Open the popup. | "Recent sessions" lists them; **All time** adds them up; the older ones are not erased by a new Start. | [ ] |
| 18 | Export | Click **Export JSON** and **Export CSV**. | Two files download and open correctly. | [ ] |
| 19 | Upgrade from version 1 | Install the old version, record a session, then **Load unpacked** the new folder over it (or reload). | The old session appears as "Earlier session (imported)". | [ ] |
| 20 | Keyboard | Use only Tab, Enter and Space in the popup. | Every button and the range menu can be used; focus is always visible. | [ ] |
| 21 | Incognito | Browse in an incognito window during a session. | Not tracked (unless you enabled the extension for incognito). | [ ] |
