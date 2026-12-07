---
title: Code Blue
emoji: 🚑
colorFrom: blue
colorTo: indigo
sdk: docker
app_port: 7860
pinned: false
---

#  Code Blue — full journey mock (HMIS 2.0 web + mobile + live view)

Separate mock application. **Synthetic data only · POC, not for production.** Needs only Node.js (no `npm install`).
Existing apps (`codeblue-app`, `server`, n8n workflows) are not touched; videos and images are read in place from the POC folder.

## Run
Double-click **Start Code Blue Journey.bat** (or `node server.js`) → http://localhost:4600

| URL | What |
|---|---|
| `/` | **Journey** (presenter): 1 Problem definition → 2 HMIS 2.0 Code Blue screen (start here) → 3 Critical care input (Dr. Komal) → 4 Live web + mobile → 5 Outcome. Arrow keys move. |
| `/hmis` | **HMIS 2.0 (UAT) mock** — opens on the existing **Code Blue screen** (Doctor → Encounter → Assessment → CPR Assessment → Code Blue Form) for F. Siddiqui, Bed 12; **CODE BLUE** pressed there starts the journey for that bed. **Live Code (CodeBlue OS)** — Dr. Komal's live-code screen on the web, same event as the phones (sign in at the terminal from the top-bar user list); Launch Point, CODE BLUE button on every screen, bed map, Command Centre, On-call Directory, Encounter → Code Blue Form (fills itself live, filed & locked at close), Records, Pharmacy restock, KPIs, Audit, Settings |
| `/m` | **Responder mobile app** (open on a phone on the same Wi-Fi: `http://<PC-IP>:4600/m`, allow port 4600 in the firewall) |
| `/live` | **One browser window**: HMIS + 6 phones in real time, alarm beeps, escalation chime, ward-speaker announcement, **▶ Auto-play full journey** |

## Dr. Komal's points → where they are
| Point | Where |
|---|---|
| On-call directory: who has actually taken each duty, fixed number, backup; **sign-on at handover** | Mobile Home → "Take a duty at handover"; HMIS → On-call Directory. Crash calls go only to signed-on people (unsigned primary → straight to backup). |
| Event service: unique ID + time stamp | Tap the bed → `CB-XXXXXX`, one event per patient/bed, server clock |
| Notify, wait for ack, escalate, close the loop | Ward call ("bring the trolley") + UR announcement on that ward's speakers; crash calls ring until **Acknowledge**; **Can't come** or no answer in 60 s → senior on call; still silent → supervisor. HMIS shows every answer live. |
| Bed mapping when the code is triggered | HMIS → CODE BLUE → bed map (name, MRN, nothing to type) |
| Real-time documentation | Her **CodeBlue OS** live-code screen on the phone, input for input: presenting rhythm → START LIVE CODE; TOTAL / CPR timers; SHOCKS · CYCLES · EPI · CALC · BICARB; ACLS prompt banner; PULSE CHECK → rhythm modal (VF/VT, PEA, Asystole, Brady, ROSC); SHOCK (energy protocol); GIVE EPI (early-dose warning); AMIO 300/150; atropine, pacing, dopamine / epi drip; AIRWAY, CALCIUM, BICARB, MORE (medication library, dose reference); capnography (EtCO₂); H's & T's; prior time & doses (estimates); ROSC → vitals, post-arrest care, START TCP, re-arrest; TERMINATE (TOD, futility / DNR); 👥 Patient & Team; metronome. One recorder per event; others view only; **Take over as code leader** moves the running record. |
| Code Blue Record | After **Sign, save & lock**: Clinical Report (patient, stats, team, chronological log), Analytics (Debrief) — CPR fraction, hands-off, time to 1st shock / epi, epi interval, time to capnography — and EMR Note; FINAL — LOCKED with change-detection signature; Print PDF; amendment request to the ERC. On the leader's phone and in HMIS → Records → *Code Blue Record*. |
| Closing the loop | Verify name/bed/MRN, leader from log-in, nurse present, family, debrief, trolley seal → **Sign and close** → HMIS Code Blue Form filed to MRN & locked; pharmacy restock request; ICU bed; debrief; audit |
| Audit trail → response-time indicators | Hash-chained audit log; KPIs per event (first ack, all duties ack, escalations, arrival, first shock, first adrenaline, CPR fraction, documentation) |

## Everything from Dr. Komal's CodeBlue OS — on the web portal and the phone
One shared module (`public/os.js` + `os.css`) draws her screen in both places, and every tap goes to the same event.
| Her prototype | Here |
|---|---|
| Start a Code: presenting rhythm (VF/VT, PEA, Asystole, Brady, not yet known), Audio, Metronome, energy protocol, security status | Start panel on HMIS → Live Code and on the phone |
| Unsaved code found → Resume (original clocks continue) | Shown when a recorder reopens the app/page; logs "Session resumed" |
| Live screen, prompts, pulse-check rhythm window, shock / epi (early-dose warning) / amio / atropine / pacing / drips, airway, calcium, bicarb, MORE (medication library), dose reference with indications, capnography, H's & T's, prior time & doses, ROSC → vitals (GCS ≤ 8 → temperature-control prompt), post-arrest care, TCP, re-arrest, terminate (TOD, futility / DNR), Patient & Team (unit list) | Same, input for input |
| AI "Run Analysis" (likely H's & T's) | **Decision support** — rule-based, offline, from the record and HMIS history; "Considered" logs it |
| AI debrief (ACLS adherence + three action points) | **Debrief** in Analytics — rule-based, offline |
| AI simulation scenario + AI dispatch voice | **Mock code (simulation)** from HMIS bed map or phone home; synthetic scenario, browser speech for the dispatch; marked SIMULATION, never filed to an MRN |
| Finish record: clinical report, analytics, EMR note, notes, print PDF, save | Finish (phone or web) → Code Blue Record |
| Record review: FINAL — LOCKED, Run Check (change detection), request amendment (ERC) + printable form, New code — same patient, review previous records | Same, on the phone and in HMIS → Records / Live Code |
| Local encryption with a password | Records live on the hospital server (not the phone); hash-chained audit and a sealed record hash instead |

## Data
`data/state.json` and `data/audit.log`. **Reset** in the live view or HMIS → Settings. Escalation time defaults to 60 s (auto-play uses 20 s).

## Not in this mock
Real HMIS / .NET integration, SSO, telephony / native push when the app is closed, HTTPS, clinical sign-off of roles, thresholds and message text. Communication support only — clinical decisions stay with the team.
