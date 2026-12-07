// CODE BLUE — full-journey mock (HMIS 2.0 web + responder mobile app + live combined view)
// Separate mock application. Synthetic data only. POC — not for production. No npm dependencies.
// Run: node server.js   →   http://localhost:4600
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const os = require('os');

const PORT = Number(process.env.PORT || 4600);
// Optional site-wide password (used when the app is put on the internet). Unset = open, as before.
// Login form + signed cookie (works behind hosting proxies and inside iframes, unlike a browser pop-up).
const AUTH_PASS = process.env.CB_PASSWORD || '';
const AUTH_TOKEN = AUTH_PASS ? crypto.createHmac('sha256', AUTH_PASS).update('codeblue-session-v1').digest('hex') : '';
function cookieOf(req, name) { const m = (req.headers.cookie || '').match(new RegExp('(?:^|;\s*)' + name + '=([^;]+)')); return m ? m[1] : ''; }
function authOk(req) {
  if (!AUTH_PASS) return true;
  const got = Buffer.from(cookieOf(req, 'cb_auth')); const want = Buffer.from(AUTH_TOKEN);
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}
function loginPage(res, err) {
  res.writeHead(err ? 401 : 200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(`<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Code Blue · sign in</title>
<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0f172a;font-family:system-ui,Segoe UI,Arial,sans-serif}
form{background:#fff;border-radius:14px;padding:28px;width:min(340px,88vw);box-shadow:0 10px 40px #0006}h1{margin:0 0 4px;font-size:20px;color:#1d4ed8}p{margin:0 0 18px;color:#64748b;font-size:13px}
input{width:100%;box-sizing:border-box;padding:11px;border:1px solid #cbd5e1;border-radius:8px;font-size:15px}button{margin-top:12px;width:100%;padding:11px;border:0;border-radius:8px;background:#1d4ed8;color:#fff;font-size:15px;font-weight:600;cursor:pointer}
.e{color:#b91c1c;font-size:13px;margin-top:10px}</style></head><body><form method="POST" action="/login">
<h1>✚ Code Blue</h1><p>Demo with synthetic data only. Enter the access password.</p>
<input type="password" name="password" placeholder="Password" autofocus autocomplete="current-password">
<button>Sign in</button>${err ? '<div class="e">Wrong password, try again.</div>' : ''}</form></body></html>`);
}
async function handleLogin(req, res) {
  let body = ''; for await (const c of req) { body += c; if (body.length > 4096) break; }
  const pw = new URLSearchParams(body).get('password') || '';
  const a = Buffer.from(pw), b = Buffer.from(AUTH_PASS);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return loginPage(res, true);
  const https = (req.headers['x-forwarded-proto'] || '').includes('https');
  res.writeHead(303, { Location: '/', 'Set-Cookie': `cb_auth=${AUTH_TOKEN}; Path=/; HttpOnly; Max-Age=2592000; ${https ? 'SameSite=None; Secure' : 'SameSite=Lax'}` });
  res.end();
}
const ROOT = __dirname;
const PUB = path.join(ROOT, 'public');
const DATA = process.env.DATA_DIR || path.join(ROOT, 'data');
const POC = path.join(ROOT, '..'); // existing POC folder: media is read in place, never modified
fs.mkdirSync(DATA, { recursive: true });
const STATE_FILE = path.join(DATA, 'state.json');
const AUDIT_FILE = path.join(DATA, 'audit.log');

// ------------------------------------------------------------------ media (read-only references)
function firstFile(dir, ext) {
  try { const f = fs.readdirSync(path.join(POC, dir)).find((n) => n.toLowerCase().endsWith(ext)); return f ? path.join(POC, dir, f) : null; } catch { return null; }
}
const MEDIA_LOCAL = path.join(ROOT, 'media'); // cloud copy: media bundled next to the app
const MEDIA = {
  'problem.jpeg': path.join(POC, 'Problem Definition', 'Problem_Definition.jpeg'),
  'current.mp4': path.join(POC, 'Problem Definition', 'Current Code Blue.mp4'),
  'proposed.mp4': path.join(POC, 'Problem Definition', 'Code Blue Proposed.mp4'),
  'komal.mp4': firstFile('Dr. Komal', '.mp4'),
  'infographic.png': (() => { try { const f = fs.readdirSync(POC).find((n) => /infographic.png$/i.test(n)); return f ? path.join(POC, f) : null; } catch { return null; } })(),
  'n8n-demo.mp4': (() => { try { const f = fs.readdirSync(POC).find((n) => /_codeblue_poc_demo.mp4$/i.test(n)); return f ? path.join(POC, f) : null; } catch { return null; } })(),
};
for (const k of Object.keys(MEDIA)) { const b = path.join(MEDIA_LOCAL, k); if (fs.existsSync(b)) MEDIA[k] = b; }

// ------------------------------------------------------------------ reference data (synthetic)
const STAFF = [
  { id: 'ur1', name: 'UR M. Hina', title: 'Unit Receptionist · 8th floor GM', emp: 'EMP-4102', kind: 'desk', ward: 'GM8' },
  { id: 'n1', name: 'Nurse R. Noor', title: 'Staff Nurse · 8th floor GM', emp: 'EMP-2231', kind: 'nurse', ward: 'GM8' },
  { id: 'n2', name: 'Nurse S. Iqbal', title: 'Staff Nurse · 8th floor GM', emp: 'EMP-2318', kind: 'nurse', ward: 'GM8' },
  { id: 'n3', name: 'Nurse M. Aslam', title: 'Staff Nurse · Ward 7', emp: 'EMP-2409', kind: 'nurse', ward: 'W7' },
  { id: 'n4', name: 'Nurse I. Shah', title: 'Staff Nurse · Adult Emergency', emp: 'EMP-2477', kind: 'nurse', ward: 'ER' },
  { id: 'd1', name: 'Dr A. Khan', title: 'Emergency Physician', emp: 'EMP-1102', kind: 'doctor' },
  { id: 'd2', name: 'Dr U. Tariq', title: 'Senior Emergency Physician', emp: 'EMP-1131', kind: 'doctor' },
  { id: 'd3', name: 'Dr B. Ahmed', title: 'Anaesthesia Registrar', emp: 'EMP-1207', kind: 'doctor' },
  { id: 'd4', name: 'Dr H. Malik', title: 'Consultant Anaesthetist', emp: 'EMP-1219', kind: 'doctor' },
  { id: 'd5', name: 'Dr S. Javed', title: 'Medicine Resident', emp: 'EMP-1304', kind: 'doctor' },
  { id: 'd6', name: 'Dr K. Ali', title: 'Senior Registrar, Medicine', emp: 'EMP-1311', kind: 'doctor' },
  { id: 'd7', name: 'Dr M. Raza', title: 'ICU Registrar', emp: 'EMP-1402', kind: 'doctor' },
  { id: 'd8', name: 'Dr F. Mirza', title: 'ICU Consultant', emp: 'EMP-1415', kind: 'doctor' },
  { id: 'p1', name: 'Pharm. N. Farooq', title: 'Pharmacist on duty', emp: 'EMP-3101', kind: 'pharmacy' },
];
// On-call directory: every duty has a fixed number, a primary and a backup slot. Being rostered is NOT
// the same as having taken responsibility — a person must SIGN ON at handover (Dr. Komal's key point).
const DUTIES = [
  { key: 'leader', label: 'Code leader set', number: 'Crash set 1 · Ext 7001', rostered: 'd1', backupLabel: 'Senior on call (ER)', backupRostered: 'd2', canLead: true },
  { key: 'airway', label: 'Airway set', number: 'Crash set 2 · Ext 7002', rostered: 'd3', backupLabel: 'Consultant anaesthetist on call', backupRostered: 'd4' },
  { key: 'medicine', label: 'Medicine on call', number: 'On-call · Ext 7003', rostered: 'd5', backupLabel: 'Senior registrar on call', backupRostered: 'd6' },
  { key: 'icu', label: 'ICU on call', number: 'ICU · Ext 7004', rostered: 'd7', backupLabel: 'ICU consultant on call', backupRostered: 'd8' },
];
const WARDS = [
  { id: 'GM8', name: '8th floor, General Medicine', short: '8th floor GM', desk: 'UR desk · 8th floor, General Medicine', beds: 16, trolley: 'GM8-T1', icu: 'ICU-3' },
  { id: 'W7', name: 'Ward 7, Medical', short: 'Ward 7', desk: 'Nursing station · Ward 7', beds: 16, trolley: 'W7-T1', icu: 'ICU-5' },
  { id: 'ER', name: 'Adult Emergency', short: 'Adult ER', desk: 'Triage desk · Adult Emergency', beds: 16, trolley: 'ER-T2', icu: 'ICU-1' },
];
const NAMES = {
  GM8: ['A. Rauf', 'T. Hussain', 'S. Bano', 'J. Akhtar', null, 'M. Yousaf', 'R. Khatoon', 'Q. Abbas', 'S. Ahmed', 'R. Baig', 'N. Qureshi', 'F. Siddiqui', 'M. Hassan', 'Z. Malik', 'H. Shah', 'K. Iqbal'],
  W7: ['B. Nawaz', 'G. Fatima', null, 'I. Haider', 'U. Begum', 'W. Sattar', 'Y. Rafiq', 'L. Parveen', 'O. Jamil', 'P. Gul', 'E. Anjum', 'A. Rehman', 'C. Zafar', null, 'D. Saleem', 'V. Kausar'],
  ER: ['T. Mehmood', 'S. Riaz', 'N. Aziz', 'F. Kanwal', 'H. Butt', null, 'K. Shahid', 'M. Ijaz', 'R. Asif', 'Z. Hameed', 'A. Latif', 'S. Naz', null, 'J. Ilyas', 'G. Rasool', 'B. Arshad'],
};
const LAST4 = { GM8: ['1180', '2290', '3315', '4471', '', '5502', '6618', '7704', '2318', '7741', '0957', '0412', '6620', '3185', '5509', '8834'] };
const COMPLAINTS = ['Fever', 'Shortness of breath', 'Chest pain', 'Pneumonia', 'CKD on HD', 'Sepsis', 'COPD exacerbation', 'Diabetic foot', 'Heart failure', 'UTI'];
const CONSULTANTS = ['Dr. S. Shuja', 'Dr. A. Wali', 'Dr. K. Sadiq', 'Dr. E. Ahmed'];
function buildPatients() {
  const out = {};
  for (const w of WARDS) {
    out[w.id] = [];
    for (let b = 1; b <= w.beds; b++) {
      const nm = NAMES[w.id][b - 1];
      if (!nm) { out[w.id].push(null); continue; }
      const seed = (w.id.charCodeAt(0) * 31 + b * 17) % 97;
      const last4 = (LAST4[w.id] && LAST4[w.id][b - 1]) || String(1000 + ((seed * 73 + b * 191) % 8999)).padStart(4, '0');
      const male = (seed + b) % 2 === 0 || nm === 'A. Rehman' || nm === 'F. Siddiqui';
      let age = 24 + ((seed * 7 + b * 5) % 60);
      if (w.id === 'W7' && b === 12) age = 58; // the 58-year-old man from the problem-definition scenario
      out[w.id].push({
        name: nm, mrn: `1017${String(10 + ((seed * 13) % 89))}${last4}`, last4, age, sex: male ? 'M' : 'F',
        consultant: CONSULTANTS[(seed + b) % CONSULTANTS.length], complaint: COMPLAINTS[(seed + b * 3) % COMPLAINTS.length],
        losDays: 1 + ((seed + b) % 12), visitType: w.id === 'ER' ? 'ED - P' + (1 + (b % 3)) : 'IPD',
      });
    }
  }
  return out;
}
const PATIENTS = buildPatients();
const OUTCOMES = ['ROSC achieved > 20 min', 'ROSC achieved < 20 min', 'Dead, no ROSC', 'DNR identified', 'Futility'];
const DESTINATIONS = ['ICU/HDU', 'CCU', 'CathLab', 'Theatre', 'ED', 'Stayed on ward', 'Mortuary', 'Refer to Other Hospital', 'Other'];
const SHOCK_PROTOCOLS = { 'biphasic-escalating': [120, 150, 200], 'biphasic-fixed': [200], monophasic: [360], 'legacy-monophasic': [200, 300, 360] };

// ------------------------------------------------------------------ state
const staff = (id) => STAFF.find((s) => s.id === id) || null;
const sname = (id) => (staff(id) || { name: id || '—' }).name;
const now = () => Date.now(); // the one server clock every screen uses
function seedDuties() {
  const h = new Date(); h.setHours(8, 0, 0, 0); const t = h.getTime();
  return DUTIES.map((d) => ({ key: d.key, primary: { id: d.rostered, signedOnAt: t, handoverFrom: 'Night team' }, backup: { id: d.backupRostered, signedOnAt: t, handoverFrom: 'Night team' } }));
}
function seedShifts() {
  const h = new Date(); h.setHours(8, 0, 0, 0); const t = h.getTime();
  return { GM8: [{ id: 'n1', signedOnAt: t }, { id: 'n2', signedOnAt: t }], W7: [{ id: 'n3', signedOnAt: t }], ER: [{ id: 'n4', signedOnAt: t }] };
}
function fresh() {
  return { settings: { escalationSec: 60, shockProtocol: 'biphasic-escalating', hmisUser: 'ur1', hmisDesk: 'GM8' }, duties: seedDuties(), shifts: seedShifts(), events: [], seq: 124 };
}
let state;
try { state = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')); if (!state.duties) throw 0; } catch { state = fresh(); }
let saveT = null;
function save() { clearTimeout(saveT); saveT = setTimeout(() => fs.writeFile(STATE_FILE, JSON.stringify(state), () => {}), 200); }

// ------------------------------------------------------------------ hash-chained audit trail
let lastHash = '0'.repeat(64);
try { const l = fs.readFileSync(AUDIT_FILE, 'utf8').trim().split('\n').filter(Boolean); if (l.length) lastHash = JSON.parse(l[l.length - 1]).hash; } catch {}
function audit(eventId, action, actor, detail) {
  const rec = { ts: new Date(now()).toISOString(), eventId: eventId || null, action, actor: actor || 'system', detail: detail || {}, prev: lastHash };
  rec.hash = crypto.createHash('sha256').update(JSON.stringify(rec)).digest('hex');
  lastHash = rec.hash;
  fs.appendFileSync(AUDIT_FILE, JSON.stringify(rec) + '\n');
}
function readAudit(eventId) {
  try { return fs.readFileSync(AUDIT_FILE, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((r) => !eventId || r.eventId === eventId); } catch { return []; }
}
function verifyAudit() {
  let prev = '0'.repeat(64), n = 0;
  for (const r of readAudit()) {
    const { hash, ...rest } = r;
    if (r.prev !== prev || crypto.createHash('sha256').update(JSON.stringify(rest)).digest('hex') !== hash) return { ok: false, brokenAt: n, records: n };
    prev = hash; n++;
  }
  return { ok: true, records: n };
}

// ------------------------------------------------------------------ live stream (SSE)
const clients = new Set();
function snapshot() {
  return {
    serverTime: now(), settings: state.settings,
    duties: state.duties.map((d) => ({ ...d, ...DUTIES.find((x) => x.key === d.key) })),
    shifts: state.shifts, events: state.events.slice(-25),
  };
}
let bT = null;
function broadcast() {
  save();
  clearTimeout(bT);
  bT = setTimeout(() => { const p = `data: ${JSON.stringify(snapshot())}\n\n`; for (const r of clients) r.write(p); }, 15);
}

// ------------------------------------------------------------------ domain
const findEv = (id) => state.events.find((e) => e.id === id);
const ward = (id) => WARDS.find((w) => w.id === id);
const tl = (ev, type, text, actor) => ev.timeline.push({ at: now(), type, text, actor: actor || null });
const mmss = (ms) => { const s = Math.max(0, Math.round(ms / 1000)); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
function newId() {
  const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let id; do { id = 'CB-' + Array.from(crypto.randomBytes(6), (b) => a[b % a.length]).join(''); } while (findEv(id));
  return id;
}
function err(msg, code) { const e = new Error(msg); e.code = code || 400; return e; }

function dutyRoute(d) {
  // who actually gets the crash call: the person who SIGNED ON; if nobody signed on, the signed-on backup
  if (d.primary && d.primary.id) return { staffId: d.primary.id, level: 0, note: null };
  if (d.backup && d.backup.id) return { staffId: d.backup.id, level: 1, note: 'nobody signed on for the primary slot at handover — routed straight to backup' };
  return null;
}

function addLeg(ev, o) {
  const leg = { legId: ev.id + '-' + (ev.legs.length + 1), kind: o.kind, duty: o.duty || null, dutyLabel: o.dutyLabel, staffId: o.staffId, name: sname(o.staffId), number: o.number || '', level: o.level || 0, startedAt: now(), ackAt: null, declinedAt: null, reason: '', escalatedAt: null, supervisorAt: null, status: 'RINGING', task: o.task || '' };
  ev.legs.push(leg);
  return leg;
}

// Training scenarios for simulation (mock code) — offline and synthetic; her prototype generates these with an AI service.
const SIM_SCENARIOS = [
  { age: 67, history: 'Post-op day 2 after hip replacement, sudden breathlessness and chest pain before collapse', initialRhythm: 'PEA', presentation: 'Unresponsive, no pulse, monitor shows narrow-complex rhythm at 110' },
  { age: 58, history: 'Admitted with central chest pain, troponin rising, awaiting angiography', initialRhythm: 'VF/VT', presentation: 'Witnessed collapse, monitor shows coarse VF' },
  { age: 74, history: 'CKD on haemodialysis, missed two sessions, weakness and palpitations', initialRhythm: 'Bradycardia', presentation: 'Drowsy, wide-complex bradycardia at 32, then loses pulse' },
  { age: 45, history: 'Found with empty pill bottles (tricyclic antidepressant), drowsy on arrival', initialRhythm: 'VF/VT', presentation: 'Seizure, then pulseless broad-complex tachycardia' },
  { age: 81, history: 'Pneumonia with sepsis, on oxygen 6 L, SpO2 falling over the last hour', initialRhythm: 'Asystole', presentation: 'Found unresponsive, apnoeic, flat line on the monitor' },
];
function activate({ wardId, bed, by, prior, sim }) {
  const w = ward(wardId); if (!w) throw err('Unknown ward');
  const b = Number(bed); let p = (PATIENTS[wardId] || [])[b - 1];
  if (!p) throw err('No patient admitted in that bed');
  let simInfo = null;
  if (sim) { const sc = SIM_SCENARIOS[(state.seq + 1) % SIM_SCENARIOS.length]; const n = String(state.seq + 1).padStart(4, '0'); simInfo = { ...sc }; p = { name: 'SIM — Training patient', mrn: 'SIM000' + n, last4: n, age: sc.age, sex: 'M', complaint: sc.history }; }
  const priorEv = prior ? state.events.find((e) => e.id === prior) : null;
  if (priorEv) { if (priorEv.wardId !== wardId || priorEv.bed !== b) throw err('A new code for the same patient must be on the same bed'); p = { ...priorEv.patient }; if (priorEv.sim) simInfo = { ...priorEv.sim }; }
  const dup = state.events.find((e) => e.status === 'ACTIVE' && e.wardId === wardId && e.bed === b && !!e.sim === !!simInfo);
  if (dup) return { ev: dup, duplicate: true };
  const who = staff(by) || staff('ur1');
  const t0 = now();
  state.seq++;
  const ev = {
    id: newId(), seq: state.seq, status: 'ACTIVE', wardId, wardName: w.name, wardShort: w.short, bed: b, location: `${w.short}, Bed ${b}`,
    patient: { ...p }, activatedBy: { id: who.id, name: who.name, desk: w.desk }, activatedAt: t0,
    legs: [], arrivals: {}, trolleyBy: null, channels: [], timeline: [], leader: null,
    record: { recorder: null, handovers: [], openedAt: null, cpr: { running: true, since: t0, accumMs: 0, cycleStart: t0 }, catchupMs: 0, entries: [], rhythm: null, shocks: 0, epi: 0, lastEpiAt: null, amio: 0, roscAt: null, firstShockAt: null, firstEpiAt: null },
    closure: null, hmisForm: null, tasks: [], sim: simInfo, priorEventCode: priorEv ? priorEv.id : null,
  };
  state.events.push(ev);
  if (simInfo) tl(ev, 'activated', `SIMULATION (mock code, training) — ${simInfo.age}-year-old: ${simInfo.history}. Presenting: ${simInfo.presentation}`);
  if (priorEv) tl(ev, 'activated', `New code — same patient. Previous arrest: ${priorEv.id}`);
  tl(ev, 'activated', `CODE BLUE tapped at ${w.desk} by ${who.name}. Bed ${b} · ${p.name} · MRN •••• ${p.last4}`, who.name);
  tl(ev, 'registered', `One event, one patient: ${ev.id} created. Location, MRN and name filled from HMIS. Code timer started.`);
  ev.record.entries.push({ id: 1, at: t0, type: 'cpr_start', label: 'CPR started', est: true, by: { id: who.id, name: who.name } });
  audit(ev.id, 'EVENT_CREATED', who.name, { ward: w.id, bed: b, mrnLast4: p.last4 });

  // 1) the ward hears it first: nurses on shift get a call, UR announces on this ward's speakers only
  for (const n of state.shifts[wardId] || []) addLeg(ev, { kind: 'ward', dutyLabel: 'Ward nurse on shift', staffId: n.id, task: 'Bring the trolley and help at the bed' });
  ev.channels.push({ key: 'ur', label: 'UR announcement', detail: `"Code Blue, Bed ${b}" × 3 on ${w.short} speakers only — then UR meets the crash team at the ward entrance`, status: 'ANNOUNCED', at: t0 });
  // 2) crash calls to every crash set / on-call phone — keep ringing until acknowledged
  for (const d of state.duties) {
    const def = DUTIES.find((x) => x.key === d.key);
    const r = dutyRoute(d);
    if (!r) { tl(ev, 'escalation', `${def.label}: NOBODY signed on (primary or backup) — supervisor alerted`); continue; }
    addLeg(ev, { kind: 'crash', duty: d.key, dutyLabel: def.label, staffId: r.staffId, number: def.number, level: r.level });
    if (r.note) tl(ev, 'escalation', `${def.label}: ${r.note}`);
  }
  ev.channels.push({ key: 'security', label: 'Security', detail: `Hold lift & clear corridor to ${w.short}`, status: 'SENT', at: t0 });
  ev.channels.push({ key: 'icu', label: 'ICU bed', detail: `${w.icu} placed on provisional hold`, status: 'ON HOLD', at: t0 });
  tl(ev, 'dispatched', `Ward alerted (${(state.shifts[wardId] || []).length} nurses on shift + UR announcement). Crash calls ringing on ${ev.legs.filter((l) => l.kind === 'crash').length} phones.`);
  audit(ev.id, 'ALERTS_DISPATCHED', 'system', { legs: ev.legs.map((l) => ({ to: l.name, kind: l.kind, duty: l.duty })) });
  broadcast();
  return { ev, duplicate: false };
}

function legsFor(ev, staffId) { return ev.legs.filter((l) => l.staffId === staffId); }
function ack(ev, staffId) {
  if (ev.status !== 'ACTIVE') throw err('This Code Blue is closed');
  const ring = legsFor(ev, staffId).filter((l) => l.status === 'RINGING');
  if (!ring.length) throw err('No call is ringing for you on this event');
  for (const l of ring) {
    l.status = 'ACK'; l.ackAt = now();
    if (l.kind === 'ward') {
      const trolley = !ev.trolleyBy; if (trolley) ev.trolleyBy = { id: staffId, name: l.name };
      tl(ev, 'ack', `${l.name} (ward nurse): On my way${trolley ? ' — bringing the crash trolley ' + ward(ev.wardId).trolley : ''}`, l.name);
    } else {
      tl(ev, 'ack', `${l.dutyLabel}: ${l.name} acknowledged${l.level ? ' (backup)' : ''} · ${mmss(l.ackAt - ev.activatedAt)}`, l.name);
      const covered = DUTIES.every((d) => ev.legs.some((x) => x.duty === d.key && x.status === 'ACK'));
      if (covered && !ev.timeline.some((t) => t.type === 'fullack')) tl(ev, 'fullack', 'Every crash duty acknowledged');
    }
    audit(ev.id, 'ACKNOWLEDGED', l.name, { leg: l.legId, kind: l.kind, duty: l.duty, sec: Math.round((l.ackAt - ev.activatedAt) / 1000) });
  }
  broadcast();
}
function escalate(ev, l, why) {
  const d = state.duties.find((x) => x.key === l.duty);
  l.escalatedAt = now();
  if (l.level === 0 && d && d.backup && d.backup.id && d.backup.id !== l.staffId) {
    const def = DUTIES.find((x) => x.key === l.duty);
    const nl = addLeg(ev, { kind: 'crash', duty: l.duty, dutyLabel: def.label, staffId: d.backup.id, number: def.number, level: 1 });
    tl(ev, 'escalation', `${def.label}: ${why} — escalated to ${nl.name} (${def.backupLabel}, from tonight's check-in)`);
    audit(ev.id, 'ESCALATED', 'system', { duty: l.duty, from: l.name, to: nl.name, why });
  } else {
    l.supervisorAt = now();
    tl(ev, 'escalation', `${l.dutyLabel}: backup ${l.name} ${why} — Nursing supervisor & medical director notified`);
    audit(ev.id, 'SUPERVISOR_NOTIFIED', 'system', { duty: l.duty, why });
  }
}
function cantCome(ev, staffId, reason) {
  if (ev.status !== 'ACTIVE') throw err('This Code Blue is closed');
  const ring = legsFor(ev, staffId).filter((l) => l.status === 'RINGING' && l.kind === 'crash');
  if (!ring.length) throw err('No crash call is ringing for you');
  for (const l of ring) {
    l.status = 'CANT'; l.declinedAt = now(); l.reason = reason || 'Busy with another emergency';
    tl(ev, 'unable', `${l.dutyLabel}: ${l.name} can't come — ${l.reason}`, l.name);
    audit(ev.id, 'CANT_COME', l.name, { duty: l.duty, reason: l.reason });
    escalate(ev, l, "can't come");
  }
  broadcast();
}
function arrive(ev, staffId) {
  if (ev.status !== 'ACTIVE') throw err('This Code Blue is closed');
  if (!legsFor(ev, staffId).some((l) => l.status === 'ACK') && ev.activatedBy.id !== staffId) throw err('Acknowledge the call first');
  if (ev.arrivals[staffId]) return;
  ev.arrivals[staffId] = now();
  const n = Object.keys(ev.arrivals).length;
  tl(ev, 'arrival', `${sname(staffId)} arrived at Bed ${ev.bed} · ${n} at the bedside`, sname(staffId));
  audit(ev.id, 'ARRIVED', sname(staffId), { sec: Math.round((now() - ev.activatedAt) / 1000) });
  broadcast();
}

// --- live recording: one event ID, one recorder; everyone else views
function cprMs(rec, at) { const c = rec.cpr; return c.accumMs + (c.running ? (at || now()) - c.since : 0); }
function canRecordStart(ev, staffId) {
  return legsFor(ev, staffId).some((l) => l.status === 'ACK') || ev.activatedBy.id === staffId || !!ev.arrivals[staffId];
}
function claim(ev, staffId) {
  if (ev.status !== 'ACTIVE') throw err('This Code Blue is closed');
  const r = ev.record;
  if (r.recorder) { if (r.recorder.id === staffId) return; throw err(`Being recorded by ${r.recorder.name}. You can follow it live.`); }
  if (!canRecordStart(ev, staffId)) throw err('Acknowledge the call before recording');
  r.recorder = { id: staffId, name: sname(staffId), since: now() }; r.openedAt = r.openedAt || now();
  tl(ev, 'record', `Recording opened by ${sname(staffId)} in the Code Blue app (linked to HMIS) — only one recorder per event`, sname(staffId));
  audit(ev.id, 'RECORDER_ASSIGNED', sname(staffId), {});
  broadcast();
}
function takeover(ev, staffId) {
  if (ev.status !== 'ACTIVE') throw err('This Code Blue is closed');
  const s = staff(staffId); if (!s || s.kind !== 'doctor') throw err('Only a doctor on the crash team can take over as code leader');
  if (!legsFor(ev, staffId).some((l) => l.status === 'ACK' && l.kind === 'crash')) throw err('Acknowledge the crash call first');
  const r = ev.record; const prev = r.recorder;
  if (prev && prev.id === staffId && ev.leader && ev.leader.id === staffId) return;
  const at = now();
  r.handovers.push({ from: prev ? prev.name : null, fromId: prev ? prev.id : null, to: s.name, toId: s.id, at, elapsed: mmss(at - ev.activatedAt) });
  r.recorder = { id: s.id, name: s.name, since: at }; r.openedAt = r.openedAt || at;
  ev.leader = { id: s.id, name: s.name, emp: s.emp, since: at };
  tl(ev, 'handover', `${s.name} took over as code leader — record transferred${prev ? ' from ' + prev.name : ''} at ${mmss(at - ev.activatedAt)}, stamped. Same timer, same entries.`, s.name);
  audit(ev.id, 'RECORD_TRANSFERRED', s.name, { from: prev ? prev.name : null, at: mmss(at - ev.activatedAt) });
  broadcast();
}
// Entry types follow Dr. Komal's CodeBlue OS (adult ACLS) inputs, one-for-one.
const DRUGS = {
  epi: { drug: 'Epinephrine', dose: 1, unit: 'mg', route: 'IV/IO', label: 'Epinephrine 1mg IV/IO' },
  amio300: { drug: 'Amiodarone', dose: 300, unit: 'mg', route: 'IV/IO', label: 'Amiodarone 300mg IV/IO' },
  amio150: { drug: 'Amiodarone', dose: 150, unit: 'mg', route: 'IV/IO', label: 'Amiodarone 150mg IV/IO' },
  lido: { drug: 'Lidocaine', dose: 100, unit: 'mg', route: 'IV/IO', label: 'Lidocaine 100mg IV/IO' },
  mag: { drug: 'Magnesium sulfate', dose: 2, unit: 'g', route: 'IV/IO', label: 'Magnesium sulfate 2g IV/IO' },
  calc: { drug: 'Calcium gluconate', dose: 1, unit: 'g', route: 'IV/IO', label: 'Calcium 1g IV/IO' },
  bicarb: { drug: 'Sodium bicarbonate', dose: 50, unit: 'mEq', route: 'IV/IO', label: 'Sodium bicarbonate 50mEq IV/IO' },
  atropine: { drug: 'Atropine', dose: 1, unit: 'mg', route: 'IV', label: 'Atropine 1mg IV' },
  dopamine: { drug: 'Dopamine', dose: '5–20', unit: 'mcg/kg/min', route: 'IV infusion', label: 'Dopamine drip started' },
  epidrip: { drug: 'Epinephrine', dose: '2–10', unit: 'mcg/min', route: 'IV infusion', label: 'Epinephrine drip started' },
};
const ENTRY = {
  rhythm: (v) => ({ label: `Rhythm - ${v}`, category: 'ASSESSMENT' }),
  pulse: () => ({ label: 'Pulse Check - CPR Paused', category: 'ASSESSMENT' }),
  shock: (v, ev) => { const p = SHOCK_PROTOCOLS[state.settings.shockProtocol] || [200]; const j = Number(v) || p[Math.min(ev.record.shocks, p.length - 1)]; return { label: `Shock - ${j}J Delivered`, joules: j, category: 'SHOCK' }; },
  med: (v) => { const d = DRUGS[v]; if (!d) throw err('Unknown medication'); return { ...d, category: 'MED', key: v }; },
  adrenaline: () => ({ ...DRUGS.epi, category: 'MED', key: 'epi' }),
  amiodarone: (v, ev) => ({ ...(ev.record.amio ? DRUGS.amio150 : DRUGS.amio300), category: 'MED', key: ev.record.amio ? 'amio150' : 'amio300' }),
  airway: (v) => ({ label: `Airway - ${v || 'Intubation / Advanced Airway'}`, procedure: v || 'Intubation / Advanced Airway', category: 'PROC' }),
  access: (v) => ({ label: `${v} access`, procedure: `${v} access`, category: 'PROC' }),
  pads: () => ({ label: 'Pads on / monitor attached', category: 'PROC' }),
  pacing: (v) => ({ label: v === 'post' ? 'Transcutaneous Pacing Started (post-ROSC)' : 'Transcutaneous Pacing Started', procedure: 'Transcutaneous pacing', category: 'PROC' }),
  etco2_start: () => ({ label: 'Capnography - EtCO₂ monitoring started', category: 'ETCO2-START' }),
  etco2: (v) => ({ label: `EtCO₂ ${Number(v)} mmHg`, category: 'ETCO2' }),
  cpr_pause: () => ({ label: 'CPR Paused', category: 'CPR' }),
  cpr_resume: () => ({ label: 'CPR Resumed', category: 'CPR' }),
  ht: (v) => ({ label: `Reversible cause considered - ${v}`, category: 'H&T' }),
  vitals: (v) => { const o = v || {}; return { label: `Vitals - BP ${o.sbp || '—'}/${o.dbp || '—'}, HR ${o.hr || '—'}, SpO2 ${o.spo2 || '—'}%, GCS ${o.gcs || '—'}`, vitals: o, category: 'VITALS' }; },
  postrosc: (v) => ({ label: `Post-arrest care - ${v}`, category: 'POST-ROSC' }),
  note: (v) => ({ label: `Note - ${v}`, category: 'NOTE' }),
  rosc: () => ({ label: 'Rhythm - ROSC', category: 'ASSESSMENT' }),
  rearrest: () => ({ label: 'Critical Event - Patient Rearrest', category: 'CRITICAL' }),
  terminate: (v) => { const o = v || {}; return { label: `Code Ended - ${o.reason || 'Medical Futility'} · TOD ${o.tod || ''}`, category: 'SYSTEM', terminate: o }; },
  resumed: () => ({ label: 'Session resumed - App reopened after an interruption — clocks continued from the original start', category: 'SYSTEM' }),
  catchup: (v) => ({ label: `Prior CPR before the app was opened: ~${v} min (estimate)`, minutes: Number(v) || 0, category: 'TIMING' }),
};
function addEntry(ev, staffId, type, value, est) {
  if (ev.status !== 'ACTIVE') throw err('This Code Blue is closed');
  const r = ev.record;
  if (!r.recorder) throw err('Open the record first — tap "Start recording"');
  if (r.recorder.id !== staffId) throw err(`View only — the record is held by ${r.recorder.name}`);
  const f = ENTRY[type]; if (!f) throw err('Unknown entry');
  const at = now();
  const e = { id: r.entries.length + 1, at, type, value: value ?? null, est: !!est, by: { id: staffId, name: sname(staffId) }, ...f(value, ev) };
  const c = r.cpr;
  const pause = () => { if (c.running) { c.accumMs += at - c.since; c.running = false; c.since = null; r.pausedAt = at; } };
  for (const k of ['cycles', 'calc', 'bicarb', 'pauseMs']) if (r[k] == null) r[k] = 0;
  if (type === 'rhythm') { r.rhythm = value; r.rhythmAt = at; if (!r.initialRhythm) r.initialRhythm = value; }
  if (type === 'pulse') { pause(); r.cycles++; r.awaitRhythm = true; }
  if (type === 'rhythm') r.awaitRhythm = false;
  if (type === 'shock') { r.shocks++; r.lastShockAt = at; if (!r.firstShockAt) r.firstShockAt = at; }
  const k = e.key;
  if (k === 'epi') { r.epi++; r.epiTimes = [...(r.epiTimes || []), at]; r.lastEpiAt = at; if (!r.firstEpiAt) r.firstEpiAt = at; }
  if (k === 'amio300' || k === 'amio150') r.amio++;
  if (k === 'calc') r.calc++;
  if (k === 'bicarb') r.bicarb++;
  if (type === 'etco2_start' && !r.etco2At) r.etco2At = at;
  if (type === 'etco2') { r.etco2Last = Number(value); if (!r.etco2At) r.etco2At = at; }
  if (type === 'vitals') r.lastVitals = value;
  if (type === 'cpr_pause') pause();
  if ((type === 'cpr_resume' || type === 'rearrest') && !c.running) { if (r.pausedAt && !r.roscAt) r.pauseMs += at - r.pausedAt; r.pausedAt = null; c.running = true; c.since = at; c.cycleStart = at; r.awaitRhythm = false; if (type === 'rearrest') { r.roscAt = null; r.rhythm = null; } }
  if (type === 'rosc') { pause(); r.pausedAt = null; r.roscAt = at; r.rhythm = 'ROSC'; r.awaitRhythm = false; }
  if (type === 'terminate') { pause(); r.pausedAt = null; r.terminated = { ...e.terminate, at }; }
  if (type === 'catchup') { r.catchupMs += e.minutes * 60000; e.est = true; }
  if (e.est && type !== 'catchup') e.label += ' (prior, estimate)';
  r.entries.push(e);
  tl(ev, 'entry', `${e.label}${e.est ? ' (est.)' : ''} — ${sname(staffId)}`, sname(staffId));
  audit(ev.id, 'ENTRY', sname(staffId), { type, value, label: e.label });
  broadcast();
  return e;
}

// --- verify, sign, close → HMIS Code Blue Form filed to the MRN and locked; pharmacy restock
const bucketDefib = (ms) => ms == null ? 'Not Required' : ms < 60e3 ? 'Less than 1 minute' : ms < 120e3 ? '1 to 2 minutes' : ms < 180e3 ? 'Up to 3 minutes' : ms < 300e3 ? 'Up to 5 minutes' : 'Greater than 5 minutes';
const RHYTHM_HMIS = { 'VF/VT': 'VF', VF: 'VF', pVT: 'Pulseless VT', PEA: 'PEA', Asystole: 'Asystole', Bradycardia: 'Bradycardia' };
// --- Dr. Komal's record outputs: analytics (debrief) and EMR note
function analytics(ev) {
  const r = ev.record, t0 = ev.activatedAt;
  const stop = r.roscAt || (r.terminated && r.terminated.at) || ev.closedAt || now();
  const cpr = cprMs(r, stop);
  const handsOff = Math.max(0, (stop - t0) - cpr);
  const et = r.epiTimes || [];
  const gaps = et.slice(1).map((t, i) => t - et[i]);
  return {
    cprFraction: Math.round(((cpr + r.catchupMs) / Math.max(1, stop - t0 + r.catchupMs)) * 100), handsOffMs: handsOff, totalCprMs: cpr + r.catchupMs, totalMs: stop - t0 + r.catchupMs,
    timeToFirstShockMs: r.firstShockAt ? r.firstShockAt - t0 + r.catchupMs : null, timeToFirstEpiMs: r.firstEpiAt ? r.firstEpiAt - t0 + r.catchupMs : null,
    avgEpiIntervalMs: gaps.length ? Math.round(gaps.reduce((a, b) => a + b, 0) / gaps.length) : null, timeToCapnographyMs: r.etco2At ? r.etco2At - t0 + r.catchupMs : null,
  };
}
function emrNote(ev) {
  const r = ev.record, d = ev.details || {};
  const lines = [
    'CODE BLUE RESUSCITATION RECORD  (ADULT ACLS)',
    `Patient: ${ev.patient.name}    MRN: ${ev.patient.mrn}`,
    `Location: ${ev.wardName} / Bed ${ev.bed}`,
    `Event code: ${ev.id}${ev.priorEventCode ? `  (previous arrest: ${ev.priorEventCode})` : ''}    HMIS encounter: ${ev.sim ? 'SIMULATION — not filed' : 'filed to MRN'}`,
    `Date: ${new Date(ev.activatedAt).toLocaleDateString('en-GB')}    Total duration: ${mmss((ev.closedAt || now()) - ev.activatedAt + r.catchupMs)}`,
    `Code team leader: ${d.teamLeader || (ev.leader ? ev.leader.name : '—')}    Nursing lead (RN): ${d.nursingLead || '—'}    Airway MD: ${d.airwayMd || '—'}`,
    `Recorder: ${r.recorder ? r.recorder.name : '—'}${r.handovers.length ? ` (record handed over ${r.handovers.map((h) => `to ${h.to} at ${h.elapsed}`).join(', ')})` : ''}`,
    '', 'NARRATIVE:',
    `Resuscitation commenced at 00:00 with an initial rhythm of ${r.initialRhythm || 'not documented'}. High-quality CPR was initiated.`,
    ...r.entries.filter((e) => e.type !== 'cpr_start').map((e) => `At ${mmss(e.at - ev.activatedAt)} — ${e.label}.`),
    '', `Outcome: ${ev.closure ? ev.closure.outcome : r.roscAt ? 'ROSC' : 'In progress'}${r.terminated ? ` - TOD: ${r.terminated.tod} (${r.terminated.reason})` : ''}${ev.closure && ev.closure.destination ? ` · Destination: ${ev.closure.destination}` : ''}.`,
  ];
  if (ev.closure && ev.closure.notes) lines.push('', `Notes: ${ev.closure.notes}`);
  return lines.join('\n');
}
function buildHmisForm(ev, c) {
  const r = ev.record, t0 = ev.activatedAt - r.catchupMs;
  const firstRhythm = r.entries.find((e) => e.type === 'rhythm');
  const leaderArr = ev.leader ? ev.arrivals[ev.leader.id] : null;
  const shocksBeforeTeam = r.entries.filter((e) => e.type === 'shock' && (!leaderArr || e.at < leaderArr)).length;
  const stopAt = r.roscAt || ev.closedAt;
  const team = [];
  const seen = new Set();
  const add = (id, role) => { if (!id || seen.has(id)) return; seen.add(id); const s = staff(id); team.push({ name: s.name, emp: s.emp, cprRole: role }); };
  if (ev.leader) add(ev.leader.id, 'Team Leader');
  for (const l of ev.legs.filter((x) => x.status === 'ACK')) add(l.staffId, l.kind === 'ward' ? (ev.trolleyBy && ev.trolleyBy.id === l.staffId ? 'Compressions / Trolley' : 'Compressions') : l.dutyLabel);
  if (r.recorder) add(r.recorder.id, 'Recorder');
  const log = r.entries.filter((e) => e.type !== 'cpr_start').map((e) => ({
    dateTime: e.at, elapsed: mmss(e.at - ev.activatedAt), procedure: e.procedure || (e.type === 'shock' ? 'Defibrillation' : e.type === 'cpr_resume' || e.type === 'rearrest' ? 'CPR' : e.type === 'rosc' ? 'ROSC' : ''),
    rhythm: e.type === 'rhythm' ? e.value : '', defibType: e.type === 'shock' ? 'Manual external defibrillator' : '', joules: e.joules || '',
    drug: e.drug || '', dose: e.dose || '', unit: e.unit || '', route: e.route || '', doneBy: e.by.name, comments: e.label + (e.est ? ' (est.)' : ''),
  }));
  return {
    filedAt: ev.closedAt, locked: true, mrn: ev.patient.mrn, patient: ev.patient.name, location: ev.location,
    dateTimeOfArrest: t0, reasonForArrestCall: [c.reason || 'Cardiac Arrest'],
    patientOnMonitor: r.entries.some((e) => e.type === 'pads') ? 'Yes' : 'No', preHospitalArrest: 'No',
    arrestWitnessed: c.witnessed || 'Yes', bystanderCpr: 'Yes',
    initialRhythm: firstRhythm ? (RHYTHM_HMIS[firstRhythm.value] || firstRhythm.value) : 'Not documented',
    defibPrior: shocksBeforeTeam ? ['Manual Defibrillation'] : [],
    timeOfFirstDefib: bucketDefib(r.firstShockAt ? r.firstShockAt - t0 : null),
    infectionControl: ['Standard'], team, eventLog: log,
    comments: c.notes || '', timeCprStopped: stopAt, rhythmAfter: r.roscAt ? (c.rhythmAfter || 'Sinus Rhythm') : '—',
    precipitatingCause: c.cause || '', reasonCprStopped: c.outcome, destination: c.destination,
    totalTime: mmss(stopAt - t0), totalCpr: mmss(cprMs(r, stopAt) + r.catchupMs),
    recorderUserId: r.recorder ? staff(r.recorder.id).emp : '', recorder: r.recorder ? r.recorder.name : '',
    teamLeadId: ev.leader ? ev.leader.emp : staff(c.staffId).emp, teamLead: ev.leader ? ev.leader.name : sname(c.staffId),
    nursePresent: sname(c.nursePresent), familyUpdated: !!c.family, debriefDone: !!c.debrief, trolleySeal: c.seal,
    signature: crypto.createHash('sha256').update(ev.id + ev.patient.mrn + ev.closedAt + c.staffId).digest('hex').slice(0, 16).toUpperCase(),
  };
}
function closeEvent(ev, c) {
  if (ev.status !== 'ACTIVE') throw err('Already closed');
  const s = staff(c.staffId); if (!s) throw err('Unknown user');
  const isLead = (ev.leader && ev.leader.id === c.staffId) || (ev.record.recorder && ev.record.recorder.id === c.staffId && s.kind === 'doctor');
  if (!isLead) throw err('Only the code leader holding the record can sign and close');
  if (!(c.checkName && c.checkBed && c.checkMrn)) throw err('Verify patient name, bed and MRN first');
  if (!OUTCOMES.includes(c.outcome)) throw err('Select the reason CPR stopped / outcome');
  if (!c.nursePresent) throw err('Select the nurse present');
  if (!String(c.seal || '').trim()) throw err('Enter the trolley seal number');
  const at = now();
  if (ev.record.cpr.running) { ev.record.cpr.accumMs += at - ev.record.cpr.since; ev.record.cpr.running = false; }
  for (const l of ev.legs) if (l.status === 'RINGING') l.status = 'STOPPED';
  if (!ev.leader) ev.leader = { id: s.id, name: s.name, emp: s.emp, since: at };
  ev.status = 'CLOSED'; ev.closedAt = at;
  ev.closure = { ...c, by: { id: s.id, name: s.name, emp: s.emp }, at };
  ev.hmisForm = buildHmisForm(ev, c);
  ev.analytics = analytics(ev);
  ev.emrNote = emrNote(ev);
  ev.recordHash = recordHash(ev);
  tl(ev, 'closed', `Verified, signed and closed by ${s.name} (${s.emp}, from log-in). Outcome: ${c.outcome}`, s.name);
  audit(ev.id, 'SIGNED_AND_CLOSED', s.name, { outcome: c.outcome, signature: ev.hmisForm.signature });
  const r = ev.record;
  const used = [['Adrenaline 1 mg/10 ml', r.epi], ['Amiodarone 150 mg', r.entries.filter((e) => e.type === 'amiodarone').reduce((a, e) => a + e.dose / 150, 0)], ['Defib pads (adult)', r.entries.some((e) => e.type === 'pads') ? 1 : 0],
    ['Airway kit / ETT', r.entries.some((e) => e.type === 'airway' && /ETT|intub/i.test(e.value)) ? 1 : 0], ['i-gel / SGA', r.entries.some((e) => e.type === 'airway' && /gel|SGA/i.test(e.value)) ? 1 : 0],
    ['IV cannula + flush', r.entries.some((e) => e.type === 'access') ? 1 : 0]].filter((x) => x[1] > 0);
  const rosc = /^ROSC/.test(c.outcome);
  const w = ward(ev.wardId);
  ev.tasks = [
    { key: 'hmis', label: 'HMIS · Code Blue codebook', detail: `Filed to MRN ${ev.patient.mrn} and locked (signature ${ev.hmisForm.signature})`, status: 'DONE', at },
    { key: 'pharmacy', label: 'Pharmacy restock', detail: `Trolley ${w.trolley} · seal ${c.seal} · ${used.map((u) => `${u[0]} ×${u[1]}`).join(', ') || 'checklist only'}`, status: 'REQUESTED', at, items: used },
    { key: 'icu', label: 'ICU bed', detail: rosc ? `${w.icu} reserved — transfer when clinically directed (${c.destination})` : `${w.icu} provisional hold released`, status: rosc ? 'AWAITING' : 'DONE', at },
    { key: 'debrief', label: 'Debrief', detail: c.debrief ? 'Hot debrief done at the bedside' : 'Debrief invitation sent to the team', status: c.debrief ? 'DONE' : 'SENT', at },
    { key: 'audit', label: 'Audit & KPIs', detail: 'Response times and every entry sealed in the hash-chained audit trail', status: 'DONE', at },
  ];
  if (ev.sim) ev.tasks = [{ key: 'hmis', label: 'HMIS', detail: 'Simulation — not filed to any MRN', status: 'DONE', at }, { key: 'debrief', label: 'Simulation debrief', detail: 'Use Analytics (Debrief) with the team', status: c.debrief ? 'DONE' : 'SENT', at }, ev.tasks[4]];
  const ch = ev.channels.find((x) => x.key === 'icu'); if (ch) ch.status = rosc ? 'RESERVED' : 'RELEASED';
  tl(ev, 'post', `HMIS Code Blue Form filed to MRN and locked · pharmacy restock request (seal ${c.seal}) sent`);
  audit(ev.id, 'HMIS_FORM_FILED', 'system', { mrnLast4: ev.patient.last4, signature: ev.hmisForm.signature });
  audit(ev.id, 'PHARMACY_RESTOCK_REQUESTED', 'system', { trolley: w.trolley, seal: c.seal, items: used });
  broadcast();
}
// change detection: hash of the saved clinical content; Run Check recomputes it from what is stored now
function recordHash(ev) {
  const r = ev.record;
  const core = { id: ev.id, patient: ev.patient, activatedAt: ev.activatedAt, entries: r.entries.map((e) => [e.id, e.at, e.type, e.label, e.by && e.by.id, !!e.est]), closure: { outcome: ev.closure.outcome, by: ev.closure.by.id, at: ev.closure.at, notes: ev.closure.notes || '', destination: ev.closure.destination || '' }, emr: ev.emrNote };
  return crypto.createHash('sha256').update(JSON.stringify(core)).digest('hex');
}
function verifyRecord(ev) {
  if (ev.status !== 'CLOSED') return { status: 'In progress', message: 'Not saved yet — the record is still open.' };
  if (!ev.recordHash) return { status: 'Not verifiable', message: 'This record carries no integrity hash.' };
  const ok = recordHash(ev) === ev.recordHash;
  audit(ev.id, 'RECORD_CHECK', 'system', { ok });
  return ok ? { status: 'No changes detected', message: 'Stored record matches the hash sealed at save.', hash: ev.recordHash.slice(0, 16).toUpperCase() } : { status: 'Record changed', message: 'The stored record no longer matches the hash sealed at save.', hash: ev.recordHash.slice(0, 16).toUpperCase() };
}
function completeTask(ev, key, by) {
  const t = ev.tasks.find((x) => x.key === key); if (!t) throw err('No such task');
  if (t.status === 'DONE') return;
  t.status = 'DONE'; t.at = now();
  t.detail = { pharmacy: `Trolley ${ward(ev.wardId).trolley} restocked, checked and resealed by ${sname(by) || by}`, icu: `Patient transferred to ${ward(ev.wardId).icu}`, debrief: 'Debrief held; learning points captured' }[key] || t.detail;
  if (key === 'icu') { const ch = ev.channels.find((x) => x.key === 'icu'); if (ch) ch.status = 'TRANSFERRED'; }
  tl(ev, 'post', t.detail, sname(by));
  audit(ev.id, 'TASK_DONE', sname(by) || by, { task: key });
  broadcast();
}

function setDetails(ev, b) {
  ev.details = { ...(ev.details || {}), unit: String(b.unit || (ev.details && ev.details.unit) || '').slice(0, 60), teamLeader: String(b.teamLeader || '').slice(0, 60), nursingLead: String(b.nursingLead || '').slice(0, 60), airwayMd: String(b.airwayMd || '').slice(0, 60) };
  tl(ev, 'details', `Patient & team details updated by ${sname(b.staffId)}`, sname(b.staffId));
  audit(ev.id, 'DETAILS_UPDATED', sname(b.staffId), ev.details);
  broadcast();
}
function amend(ev, by, text) {
  if (ev.status !== 'CLOSED') throw err('Amendments apply to a saved, locked record');
  if (!String(text || '').trim()) throw err('Describe what needs correcting and why');
  ev.amendments = ev.amendments || [];
  ev.amendments.push({ at: now(), by: sname(by) || by, text: String(text).slice(0, 500), status: 'REQUESTED' });
  tl(ev, 'post', `Amendment requested to the ERC by ${sname(by) || by} — the original record is never overwritten`);
  audit(ev.id, 'AMENDMENT_REQUESTED', sname(by) || by, { text: String(text).slice(0, 500) });
  broadcast();
}
function kpis(ev) {
  const r = ev.record, t0 = ev.activatedAt, end = ev.closedAt || now();
  const s = (t) => (t ? Math.round((t - t0) / 1000) : null);
  const crash = ev.legs.filter((l) => l.kind === 'crash');
  const firstAck = crash.filter((l) => l.ackAt).map((l) => l.ackAt);
  const dutyAck = DUTIES.map((d) => { const l = ev.legs.find((x) => x.duty === d.key && x.ackAt); return l ? l.ackAt : null; });
  const arr = Object.values(ev.arrivals);
  const stop = r.roscAt || ev.closedAt || now();
  return {
    id: ev.id, location: ev.location, status: ev.status, activatedAt: t0,
    firstAckSec: firstAck.length ? s(Math.min(...firstAck)) : null,
    allDutiesAckSec: dutyAck.every(Boolean) ? s(Math.max(...dutyAck)) : null,
    escalations: ev.legs.filter((l) => l.level === 1).length,
    firstArrivalSec: arr.length ? s(Math.min(...arr)) : null,
    leaderArrivalSec: ev.leader && ev.arrivals[ev.leader.id] ? s(ev.arrivals[ev.leader.id]) : null,
    firstShockSec: s(r.firstShockAt), firstEpiSec: s(r.firstEpiAt),
    cprFraction: Math.round((cprMs(r, stop) / Math.max(1, stop - t0)) * 100),
    entries: r.entries.length, documentation: ev.hmisForm ? 100 : null, ...analytics(ev),
    durationSec: Math.round((end - t0) / 1000), outcome: ev.closure ? ev.closure.outcome : null,
  };
}

// escalation clock — one server tick for every screen
setInterval(() => {
  let ch = false; const t = now(); const lim = state.settings.escalationSec * 1000;
  for (const ev of state.events) {
    if (ev.status !== 'ACTIVE') continue;
    for (const l of [...ev.legs]) {
      if (l.kind !== 'crash' || l.status !== 'RINGING') continue;
      if (l.level === 0 && t - l.startedAt >= lim) { l.status = 'NOANSWER'; escalate(ev, l, `no answer in ${state.settings.escalationSec} s`); ch = true; }
      else if (l.level === 1 && !l.supervisorAt && t - l.startedAt >= lim) { escalate(ev, l, `no answer in ${state.settings.escalationSec} s`); ch = true; }
    }
  }
  if (ch) broadcast();
}, 500);

// ------------------------------------------------------------------ HTTP
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpeg': 'image/jpeg', '.jpg': 'image/jpeg', '.json': 'application/json', '.mp4': 'video/mp4', '.webmanifest': 'application/manifest+json' };
function send(res, code, obj) { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(obj)); }
function body(req) {
  return new Promise((ok) => { let d = ''; req.on('data', (c) => { d += c; if (d.length > 2e5) req.destroy(); }); req.on('end', () => { try { ok(d ? JSON.parse(d) : {}); } catch { ok({}); } }); });
}
function streamFile(req, res, file) {
  fs.stat(file, (e, st) => {
    if (e) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Media not found: ' + path.basename(file)); }
    const type = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
    const range = req.headers.range;
    if (range) {
      const m = /bytes=(\d*)-(\d*)/.exec(range); let a = m[1] ? +m[1] : 0, b = m[2] ? +m[2] : st.size - 1;
      if (b >= st.size) b = st.size - 1;
      res.writeHead(206, { 'Content-Type': type, 'Content-Range': `bytes ${a}-${b}/${st.size}`, 'Accept-Ranges': 'bytes', 'Content-Length': b - a + 1 });
      fs.createReadStream(file, { start: a, end: b }).pipe(res);
    } else {
      res.writeHead(200, { 'Content-Type': type, 'Content-Length': st.size, 'Accept-Ranges': 'bytes' });
      fs.createReadStream(file).pipe(res);
    }
  });
}

const server = http.createServer(async (req, res) => {
  if (req.url === '/healthz') { res.writeHead(200, { 'Content-Type': 'text/plain' }); res.end('ok'); return; }
  if (AUTH_PASS && req.url === '/login' && req.method === 'POST') return handleLogin(req, res);
  if (!authOk(req)) { if ((req.url || '').startsWith('/api/')) { res.writeHead(401, { 'Content-Type': 'application/json' }); res.end('{"error":"Sign in required"}'); return; } return loginPage(res, false); }
  const url = new URL(req.url, 'http://x'); const p = url.pathname;
  try {
    if (p === '/api/stream') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
      res.write(`retry: 1500\ndata: ${JSON.stringify(snapshot())}\n\n`);
      clients.add(res); const ka = setInterval(() => res.write(': ka\n\n'), 15000);
      req.on('close', () => { clients.delete(res); clearInterval(ka); });
      return;
    }
    if (p === '/api/config') return send(res, 200, { staff: STAFF, duties: DUTIES, wards: WARDS, patients: PATIENTS, outcomes: OUTCOMES, destinations: DESTINATIONS, shockProtocols: SHOCK_PROTOCOLS, serverTime: now(), lan: lanIp(), port: PORT });
    if (p === '/api/state') return send(res, 200, snapshot());
    if (p === '/api/kpis') return send(res, 200, state.events.map(kpis));
    if (p === '/api/audit') return send(res, 200, { records: readAudit(url.searchParams.get('event')).slice(-400), verify: verifyAudit() });
    if (req.method === 'POST') {
      const b = await body(req);
      if (p === '/api/events') { const { ev, duplicate } = activate({ wardId: b.wardId, bed: b.bed, by: b.by, prior: b.prior, sim: !!b.sim }); return send(res, duplicate ? 200 : 201, { id: ev.id, duplicate }); }
      if (p === '/api/settings') {
        const s = state.settings; const e = Number(b.escalationSec);
        if (e >= 10 && e <= 300) s.escalationSec = e;
        if (SHOCK_PROTOCOLS[b.shockProtocol]) s.shockProtocol = b.shockProtocol;
        if (b.hmisUser && staff(b.hmisUser)) s.hmisUser = b.hmisUser;
        if (b.hmisDesk && ward(b.hmisDesk)) s.hmisDesk = b.hmisDesk;
        audit(null, 'SETTINGS', b.by || 'administrator', { escalationSec: s.escalationSec, shockProtocol: s.shockProtocol });
        broadcast(); return send(res, 200, s);
      }
      if (p === '/api/duty') { // sign on / off at handover
        const d = state.duties.find((x) => x.key === b.duty); if (!d) throw err('Unknown duty');
        const slot = b.slot === 'backup' ? 'backup' : 'primary'; const def = DUTIES.find((x) => x.key === d.key);
        if (b.action === 'off') { if (d[slot] && d[slot].id === b.staffId) { d[slot] = null; audit(null, 'DUTY_SIGN_OFF', sname(b.staffId), { duty: d.key, slot }); } }
        else { const s = staff(b.staffId); if (!s || s.kind !== 'doctor') throw err('Only doctors can take crash duties'); const prev = d[slot] && d[slot].id !== s.id ? sname(d[slot].id) : null; d[slot] = { id: s.id, signedOnAt: now(), handoverFrom: prev || 'nobody signed on' }; audit(null, 'DUTY_SIGN_ON', s.name, { duty: d.key, slot, number: def.number, handoverFrom: prev }); }
        broadcast(); return send(res, 200, { ok: true });
      }
      if (p === '/api/shift') {
        const w = ward(b.wardId); const s = staff(b.staffId); if (!w || !s || s.kind !== 'nurse') throw err('Only nurses sign on to a ward shift');
        for (const k of Object.keys(state.shifts)) state.shifts[k] = state.shifts[k].filter((x) => x.id !== s.id);
        if (b.action !== 'off') (state.shifts[w.id] = state.shifts[w.id] || []).push({ id: s.id, signedOnAt: now() });
        audit(null, b.action === 'off' ? 'SHIFT_SIGN_OFF' : 'SHIFT_SIGN_ON', s.name, { ward: w.id });
        broadcast(); return send(res, 200, { ok: true });
      }
      if (p === '/api/reset') {
        const keep = state.settings; state = fresh(); state.settings = { ...keep, escalationSec: 60 };
        try { fs.renameSync(AUDIT_FILE, path.join(DATA, `audit-archive-${Date.now()}.log`)); } catch {}
        lastHash = '0'.repeat(64); audit(null, 'DEMO_RESET', b.by || 'presenter', {});
        broadcast(); return send(res, 200, { ok: true });
      }
      const m = p.match(/^\/api\/events\/(CB-[A-Z0-9]+)\/([a-z]+)(?:\/(\w+))?$/);
      if (m) {
        const ev = findEv(m[1]); if (!ev) throw err('Event not found', 404);
        const a = m[2];
        if (a === 'ack') ack(ev, b.staffId);
        else if (a === 'cantcome') cantCome(ev, b.staffId, b.reason);
        else if (a === 'arrive') arrive(ev, b.staffId);
        else if (a === 'claim') claim(ev, b.staffId);
        else if (a === 'takeover') takeover(ev, b.staffId);
        else if (a === 'entry') addEntry(ev, b.staffId, b.type, b.value, b.est);
        else if (a === 'close') closeEvent(ev, b);
        else if (a === 'details') setDetails(ev, b);
        else if (a === 'amend') amend(ev, b.by, b.text);
        else if (a === 'task') completeTask(ev, m[3], b.by);
        else throw err('Unknown action', 404);
        return send(res, 200, { ok: true });
      }
      throw err('Not found', 404);
    }
    const vm = p.match(/^\/api\/events\/(CB-[A-Z0-9]+)\/verify$/);
    if (vm) { const ev = findEv(vm[1]); return ev ? send(res, 200, verifyRecord(ev)) : send(res, 404, { error: 'Event not found' }); }
    const em = p.match(/^\/api\/events\/(CB-[A-Z0-9]+)$/);
    if (em) { const ev = findEv(em[1]); return ev ? send(res, 200, { event: ev, kpis: kpis(ev) }) : send(res, 404, { error: 'Event not found' }); }
    if (p.startsWith('/api/')) throw err('Not found', 404);

    if (p.startsWith('/media/')) { const f = MEDIA[decodeURIComponent(p.slice(7))]; return f ? streamFile(req, res, f) : (res.writeHead(404), res.end()); }
    const routes = { '/': 'index.html', '/hmis': 'hmis.html', '/m': 'm.html', '/live': 'live.html' };
    const file = path.normalize(path.join(PUB, routes[p] || p));
    if (!file.startsWith(PUB)) { res.writeHead(403); return res.end(); }
    fs.readFile(file, (e, d) => {
      if (e) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Not found'); }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
      res.end(d);
    });
  } catch (e) { send(res, e.code || 400, { error: e.message }); }
});
function lanIp() {
  for (const l of Object.values(os.networkInterfaces())) for (const a of l || []) if (a.family === 'IPv4' && !a.internal && !/^169\.254/.test(a.address)) return a.address;
  return null;
}
server.listen(PORT, '0.0.0.0', () => {
  console.log(`\n CODE BLUE — full journey mock`);
  console.log(` Journey (start here) : http://localhost:${PORT}/`);
  console.log(` HMIS 2.0 (web)       : http://localhost:${PORT}/hmis`);
  console.log(` Mobile app           : http://localhost:${PORT}/m`);
  console.log(` Live: web + phones   : http://localhost:${PORT}/live`);
  const ip = lanIp(); if (ip) console.log(` On a phone (Wi-Fi)   : http://${ip}:${PORT}/m`);
  console.log(' Synthetic data only · POC, not for production\n');
});
