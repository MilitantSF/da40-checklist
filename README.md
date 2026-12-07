# DA40 phase-based checklist (prototype)

Prototype, not for flight use. Source: Chennault DA-40 abbreviated checklist, 8 Mar 2024.

## Run
Serve this folder statically over http(s) (service workers need it), e.g. `python3 -m http.server 8000`, then open http://localhost:8000.
On iPhone, host it over HTTPS, open in Safari and use Share > Add to Home Screen. After the first load everything works offline.

## Files
- `index.html`, `styles.css`, `app.js` – the app (no build step, no dependencies)
- `checklist.json` – all checklist data, word for word from the paper. Swap it for another airframe.
- `sw.js` – cache-first service worker (bump `VERSION` when you change files)
- `manifest.webmanifest`, icons
- `tools/` – editable text sources (`checklist.dsl`, `emergency.dsl`) and `build.py`, which regenerates `checklist.json`

## Flow
- Strict phase-by-phase flow in the order the paper prints its headings. Each phase shows all of its own items.
- Tapping an item checks it: it stays on screen with a green check and green-out styling. Tapping it again unchecks it. Only when every item in the phase is checked does the phase hide and the next one load (about 0.8 s later, so the green is visible).
- CABIN INSPECTION has a CHECK ALL group button that checks all 22 items together (all shown green, then advance).
- BEFORE ENGINE START has a group button that checks items 1-23 except BAT MASTER SWITCH; the battery item stays highlighted until tapped on its own.
- After BEFORE ENGINE START the app shows the three engine-start headings (cold / warm / flooded). The chosen one, once complete, continues to the taxiing phase.
- Taxiing phase: WHEN ENGINE STARTS, BEFORE TAXI, TAXI and RUNUP in one phase, each under its own paper heading as a section label. It advances to BEFORE TAKEOFF when all are checked.
- Once BEFORE TAKEOFF is reached, the earlier phases (CABIN INSPECTION through taxiing) are locked in PHASES. NEW FLIGHT clears the lock.
- TAXI BACK button on AFTER LANDING opens a "Confirm reset" screen; a 1.5 s hold restarts from BEFORE TAKEOFF.
- MISSED APPROACH button on DESCENT/APPROACH, BEFORE LANDING and GO-AROUND; a 1.5 s hold restarts from CLIMB (NO EARLIER THAN 400' AGL).
- Restart from this phase (double-tap), PHASES list (jump, or restart from any phase with double-tap), Emergency button (full-screen procedures, pinned top left). Header, left to right: EMERGENCY, NEW FLIGHT (2-second press-and-hold: clears all checks, unlocks, goes to the first phase, keeps the display setting), NIGHT MODE toggle, PHASES. There is no MENU and no seat-side option (left-seat layout only).
- State is saved to localStorage key `da40.state.v2`.
