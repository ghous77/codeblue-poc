// HMIS 2.0 (UAT) mock with the new Code Blue module.
// Launch Point · CODE BLUE on every screen → bed map → one event · Command Centre · On-call Directory ·
// Encounter → Code Blue Form (fills itself live, filed & locked at close) · Pharmacy · KPIs · Audit · Settings
'use strict';
const { qs, esc, sNow, mmss, hm, dt, post } = CB;
const EMBED = qs.has('embed');
if (EMBED && qs.get('sound') !== '1') CB.setMuted(true);
let cfg = null, snap = null, online = false, first = true;
const st = { route: '', deskWard: null, selBed: null, created: null, ccSel: null, toast: '', toastT: null, resetArm: false, auditCache: null, kpiCache: null };
const seenActive = new Set();
const lastVals = {};
const $ = document.getElementById('app');

// ---------------------------------------------------------------- icons (generic line icons)
const P = {
  user: 'M16 19v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1M9.5 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6M21 19v-1a4 4 0 0 0-3-3.8M15 4.2a3 3 0 0 1 0 5.6',
  grid: 'M3 3h8v8H3zM13 3h8v5h-8zM13 10h8v11h-8zM3 13h8v8H3z', rocket: 'M5 15c-1.5 1.3-2 5-2 5s3.7-.5 5-2M9 12a22 22 0 0 1 10-9c0 3-1 7-9 10zM9 12l3 3M14 6l4 4',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-2.7 1.1V21a2 2 0 1 1-4 0v-.1A1.6 1.6 0 0 0 7.4 19.4l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.6 1.6 0 0 0 3.5 14H3a2 2 0 1 1 0-4h.1A1.6 1.6 0 0 0 4.6 7.4l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.6 1.6 0 0 0 10 3.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 2.6 1.1l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1A1.6 1.6 0 0 0 20.5 10H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z',
  doc: 'M4 4h16v16H4zM4 9h16M9 9v11', search: 'M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-5.6-5.6', pill: 'M4 10h16l-2 9H6zM8 10V6a4 4 0 0 1 8 0v4',
  id: 'M3 5h18v14H3zM7 15h4M7 11h10M7 8h3', nodes: 'M4 15h6v6H4zM14 15h6v6h-6zM9 3h6v6H9zM12 9v3M7 15v-3h10v3', cal: 'M3 5h18v16H3zM3 10h18M8 3v4M16 3v4',
  heart: 'M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21.2l8.8-8.8a5.5 5.5 0 0 0 0-7.8zM3 12h4l2-3 3 6 2-3h7',
  monitor: 'M3 4h18v12H3zM8 20h8M12 16v4M6 10h3l1.5-3 2 6 1.5-3H18', book: 'M4 4h12a4 4 0 0 1 4 4v12H8a4 4 0 0 1-4-4zM4 16a4 4 0 0 1 4-4h12',
  chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2', shield: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z', phone: 'M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z',
  bed: 'M2 18V6M2 14h20v4M22 14v-3a3 3 0 0 0-3-3h-8v6M6 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4',
};
const ic = (n) => `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="${P[n]}"/></svg>`;
const MENU = [['User Managment', 'user'], ['Dashboard', 'grid'], ['Launch Point', 'rocket', '#/launch'], ['Code Blue Form (CPR Assessment)', 'heart', '#/encounter/GM8/12'], ['Setup', 'gear'], ['Dynamic Template', 'doc'], ['Investigation', 'search'], ['Pharmacy', 'pill', '#/pharmacy'], ['Registration', 'id'], ['Procedure Managment', 'nodes'], ['Application Setting', 'gear', '#/settings'], ['Appointment', 'cal'], ['Admission Office', 'id'], ['Nursing', 'nodes']];
const CBMENU = [['Code Blue (bed map)', 'heart', '#/codeblue'], ['Live Code (CodeBlue OS)', 'heart', '#/code'], ['Command Centre', 'monitor', '#/command'], ['On-call Directory', 'phone', '#/directory'], ['Code Blue Records', 'book', '#/records'], ['Pharmacy Restock', 'pill', '#/pharmacy'], ['Response KPIs', 'chart', '#/kpis'], ['Audit Trail', 'shield', '#/audit']];

const S = (id) => (cfg && cfg.staff.find((s) => s.id === id)) || { name: id || '—', emp: '' };
const W = (id) => cfg.wards.find((w) => w.id === id);
const pat = (wid, bed) => (cfg.patients[wid] || [])[bed - 1];
const activeFor = (wid, bed) => snap.events.find((e) => e.status === 'ACTIVE' && e.wardId === wid && e.bed === bed && !e.sim);
// who is signed in at this HMIS terminal (UR desk by default; a doctor or nurse can sign in to record from the web portal)
st.user = !CB.qs.has('embed') && localStorage.getItem('cbj_hmis_user') || null;
const hmisMe = () => st.user || (snap && snap.settings.hmisUser);
// CodeBlue OS (Dr. Komal's live-code screen) — the same module as the mobile app
const osUi = {};
const OSH = CBOS.make({
  me: hmisMe, cfg: () => cfg, snap: () => snap, ui: osUi, wide: true, toast, render: () => render(),
  isDoc: () => S(hmisMe()).kind === 'doctor',
  acked: (ev) => ev.legs.some((l) => l.staffId === hmisMe() && l.status === 'ACK'),
  ackedCrash: (ev) => ev.legs.some((l) => l.staffId === hmisMe() && l.status === 'ACK' && l.kind === 'crash'),
  onFinish: () => { st.codeTab = 'finish'; render(); },
});
function toast(t) { st.toast = t; clearTimeout(st.toastT); st.toastT = setTimeout(() => { st.toast = ''; render(); }, 3000); render(); }

// ---------------------------------------------------------------- shell
function render() {
  if (!cfg || !snap) { $.innerHTML = '<div style="padding:40px">Loading HMIS…</div>'; return; }
  const a = document.activeElement;
  if (a && /INPUT|SELECT|TEXTAREA/.test(a.tagName) && $.contains(a)) return;
  const restoreScroll = CB.keepScroll($);
  const r = location.hash.slice(1) || '/encounter/GM8/12'; st.route = r; // opens on the HMIS 2.0 Code Blue screen
  const [, page, p1, p2] = r.split('/');
  const user = S(hmisMe());
  const desk = W(st.deskWard || snap.settings.hmisDesk);
  const actives = snap.events.filter((e) => e.status === 'ACTIVE');
  const titles = { launch: ['Launch Point', 'Patient List'], codeblue: ['Code Blue', 'Bed map'], command: ['Code Blue', 'Command Centre'], directory: ['Code Blue', 'On-call Directory'], records: ['Code Blue', 'Records (codebook)'], code: ['Code Blue', 'Live Code (CodeBlue OS)'], encounter: ['Doctor', 'Encounter › Assessment › CPR Assessment › Code Blue Form'], pharmacy: ['Pharmacy', 'Crash trolley restock'], kpis: ['Code Blue', 'Response KPIs'], audit: ['Code Blue', 'Audit Trail'], settings: ['Application Setting', 'Code Blue settings'] };
  const tt = titles[page] || titles.launch;
  const body = { launch: vLaunch, codeblue: vCodeBlue, command: vCommand, directory: vDirectory, records: vRecords, code: vCode, encounter: () => vEncounter(p1, +p2), pharmacy: vPharmacy, kpis: vKpis, audit: vAudit, settings: vSettings }[page] || vLaunch;
  $.innerHTML = `
  <aside class="side">
    <div class="brand">${CB.LOGO.replace('<svg', '<svg style="width:34px;height:34px"')}<div>HMIS 2.0<i></i>HOSPITAL INFORMATION SYSTEM</div></div>
    <nav class="menu">
      ${MENU.map(([l, i, h]) => `<a ${h ? `href="${h}"` : 'data-nomock'} class="${h && (h === '#/' + page || (h.startsWith('#/encounter') && page === 'encounter')) ? 'on' : ''}">${ic(i)}<span class="lbl">${l}</span><span class="chev">›</span></a>`).join('')}
      <div class="grp">${ic('heart').replace('class="ic"', 'style="width:14px;height:14px"')}<span>CODE BLUE (NEW)</span></div>
      ${CBMENU.map(([l, i, h]) => `<a href="${h}" class="cb ${h === '#/' + page || (h === '#/code' && page === 'code') || (h.startsWith('#/encounter') && page === 'encounter') ? 'on' : ''}">${ic(i)}<span class="lbl">${l}</span>${l.startsWith('Command') && actives.length ? `<span class="pill p-ACTIVE" style="margin-left:auto">${actives.length}</span>` : ''}</a>`).join('')}
    </nav>
    <div class="who"><span>${esc(user.name.toUpperCase())}</span><small>v2.12.1</small></div>
  </aside>
  <section class="main">
    <div class="top"><div class="crumb">${tt[0]}<span>/ <a href="#/launch">⌂ Home</a> / ${tt[1]}</span></div>
      <div class="desk"><b>${esc(desk.desk)}</b><br><select id="hmisUserSel" title="Signed in at this terminal" style="font:inherit;font-size:11px;border:1px solid #d1d5db;border-radius:4px;max-width:150px">${cfg.staff.filter((x) => x.kind !== 'pharmacy').map((x) => `<option value="${x.id}" ${x.id === hmisMe() ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select> · ${online ? '<span style="color:#16a34a">● live</span>' : '<span style="color:#b91c1c">● offline</span>'}</div>
      <button class="cbbtn" data-go="#/codeblue">${ic('heart').replace('class="ic"', 'style="width:16px;height:16px"')} CODE BLUE</button></div>
    ${actives.map((e) => `<div class="alarm" data-go="#/command/${e.id}">🚨 <b>CODE BLUE ACTIVE</b><span>${e.id} · ${esc(e.location)} · ${esc(e.patient.name)}</span><span>⏱ ${mmss(sNow() - e.activatedAt)}</span><span>${e.legs.filter((l) => l.status === 'ACK').length}/${e.legs.length} acknowledged · ${Object.keys(e.arrivals).length} at bed</span>${e.record.recorder && e.record.recorder.id === hmisMe() && !e.record.terminated ? `<span class="osx alarm-rb">${OSH.rhythmBar(e, true)}</span>` : ''}<span class="go">Open ›</span></div>`).join('')}
    <div class="content">${body()}</div>
  </section>
  ${(() => { const sev = osUi.sheet && snap.events.find((x) => x.id === (osUi.sheetEv || st.codeId)); return sev && (page === 'code' || osUi.sheet === 'rearrest') ? OSH.sheet(sev) : ''; })()}
  ${st.toast ? `<div class="toast">${esc(st.toast)}</div>` : ''}`;
  restoreScroll();
}

// ---------------------------------------------------------------- Launch Point (existing screen)
function vLaunch() {
  const rows = [];
  for (const w of cfg.wards) cfg.patients[w.id].forEach((p, i) => { if (p) rows.push({ w, bed: i + 1, p }); });
  const f = st.lpWard || 'all';
  const list = rows.filter((r) => f === 'all' || r.w.id === f);
  const ipd = rows.filter((r) => r.w.id !== 'ER').length, er = rows.length - ipd;
  return `<div class="cards">
    <div class="kc e">${ic('heart')}<div><b>Emergency</b>Unattended: <em>4</em><br>Under Treatment: <em>${er}</em></div></div>
    <div class="kc i">${ic('bed')}<div><b>IPD</b>Admitted: <em>${ipd}</em><br>Ready for Discharge: <em>5</em></div></div>
    <div class="kc o">${ic('user')}<div><b>OPD</b>Completed: <em>0</em><br>Under Waiting: <em>0</em></div></div>
    <div class="kc a">${ic('pill')}<div><b>ADC</b>Completed: <em>0</em><br>Under Waiting: <em>0</em></div></div></div>
  <div class="panel"><div class="filters">
    <div><label>Ward</label><select id="lpWard"><option value="all">All</option>${cfg.wards.map((w) => `<option value="${w.id}" ${f === w.id ? 'selected' : ''}>${esc(w.name)}</option>`).join('')}</select></div>
    <div><label>Visit Type</label><select><option>All</option></select></div><div><label>&nbsp;</label><input placeholder="Search Patient"></div><button class="btn">Search</button>
    <div style="margin-left:auto" class="muted small">Click a patient name to open the Encounter → Code Blue Form</div></div>
  <table class="t"><thead><tr><th></th><th>S.No.</th><th>Location</th><th>LOS</th><th>Patient Information</th><th>Visit Type</th><th>Consultant/Doctor</th><th>Chief Complaint</th><th>BP</th><th>Temp</th><th>Pulse/R</th><th>Resp</th><th>O2 Sat.</th></tr></thead><tbody>
  ${list.map((r, i) => { const a = activeFor(r.w.id, r.bed); const v = (r.bed * 7 + r.w.id.length) % 30;
    return `<tr style="${a ? 'background:#fff1f1' : ''}"><td><span class="dotc" style="background:${['#2563eb', '#f59e0b', '#16a34a', '#7c3aed'][i % 4]}"></span></td><td>${i + 1}</td><td>${esc(r.w.short)},<br>Bed ${r.bed}</td>
      <td><span class="los">${r.p.losDays} Day ${(r.bed * 3) % 23} Hr</span></td>
      <td><a class="pt" href="#/encounter/${r.w.id}/${r.bed}">${esc(r.p.name.toUpperCase())}</a>${a ? ` <span class="pill p-ACTIVE">CODE BLUE</span>` : ''}<br><span class="muted">${r.p.sex} - ${r.p.mrn} - ${r.p.age}Y</span></td>
      <td><span class="vt ${r.w.id === 'ER' ? 'ed' : ''}">${esc(r.p.visitType)}</span></td><td>${esc(r.p.consultant)}</td><td>${esc(r.p.complaint)}</td>
      <td>${110 + v}<br>${70 + (v % 15)}</td><td>${(98 + (v % 3) * 0.6).toFixed(1)}</td><td>${78 + v}</td><td>${16 + (v % 8)}</td><td>${93 + (v % 6)}</td></tr>`; }).join('')}
  </tbody></table></div>`;
}

// ---------------------------------------------------------------- CODE BLUE: bed map → one event (Dr. Komal steps 1–2)
function vCodeBlue() {
  const wid = st.deskWard || snap.settings.hmisDesk; const w = W(wid);
  const created = st.created && snap.events.find((e) => e.id === st.created);
  const bedTile = (b) => {
    const p = pat(wid, b); const a = activeFor(wid, b);
    if (!p) return `<button class="bed empty" disabled><b>Bed ${b}</b><span>Vacant</span></button>`;
    return `<button class="bed ${a ? 'live' : ''} ${st.selBed === b ? 'sel' : ''}" data-bed="${b}"><b>Bed ${b}${a ? ' 🚨' : ''}</b><span>${esc(p.name)}</span><span>MRN •••• ${esc(p.last4)}</span></button>`;
  };
  const half = Math.ceil(w.beds / 2);
  const sp = st.selBed && pat(wid, st.selBed);
  return `<div class="cbwrap"><div>
    <div class="bedmap"><div class="hd">HMIS · ${esc(w.desk)} <select id="deskSel" style="margin-left:8px;background:#14223f;color:#e8eefc;border:1px solid #2a3d63;border-radius:4px;font-size:11px">${cfg.wards.map((x) => `<option value="${x.id}" ${x.id === wid ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></div>
      <h3>Bed map · tap the bed where the arrest is</h3>
      <div class="beds">${Array.from({ length: half }, (_, i) => bedTile(i + 1)).join('')}</div>
      <div class="corr"><span class="ur">UR desk</span><span>Corridor · ward speakers · crash trolley ${esc(w.trolley)}</span></div>
      <div class="beds">${Array.from({ length: w.beds - half }, (_, i) => bedTile(half + i + 1)).join('')}</div>
      <div class="hd" style="margin-top:10px">Names and numbers are made up for this demo</div>
      ${sp ? (activeFor(wid, st.selBed) ? `<div class="confirm"><b>A Code Blue is already running for Bed ${st.selBed}.</b><div class="acts"><button class="y" data-go="#/command/${activeFor(wid, st.selBed).id}">Open it</button><button class="n" data-a="cancel">Cancel</button></div></div>`
        : `<div class="confirm"><b>Start Code Blue for Bed ${st.selBed} · ${esc(sp.name)} · MRN •••• ${esc(sp.last4)}?</b><div class="acts"><button class="y" data-a="confirm">Confirm</button><button class="n" data-a="cancel">Cancel</button></div></div>`) : ''}
    </div>
    <div class="panel" style="margin-top:12px"><h2>🎓 Training — mock code <button class="btn sm" style="float:right" data-a="simweb">Start a mock code (simulation)</button></h2><div class="muted">Runs Dr. Komal's CodeBlue OS on a simulated patient and scenario with the real call chain — clearly marked SIMULATION and never filed to an MRN.</div></div>
    <div class="panel"><h2>Who finds the arrest starts it</h2><div class="muted">Nurse or unit receptionist starts CPR, then taps <b>CODE BLUE</b> on any HMIS desktop or ward tablet. Tapping the bed creates <b>one unique Code Blue event</b> for that patient. Location, MRN and name come straight from HMIS — nothing to type — and the code timer starts.</div></div>
  </div>
  <div class="side-cards">${created ? createdCards(created) : `<div class="sc"><div class="k">WAITING</div><div style="font-size:13px;margin-top:6px">Tap a bed on the map.</div><div class="small" style="color:#93a3c4;margin-top:6px">The ward hears it first: nurses on shift get a call and UR announces "Code Blue, Bed n" on this ward's speakers only. Crash sets and on-call phones ring until answered.</div></div>`}</div></div>`;
}
function createdCards(e) {
  const crash = e.legs.filter((l) => l.kind === 'crash'), ward = e.legs.filter((l) => l.kind === 'ward');
  return `<div class="sc o"><div class="k">ONE EVENT, ONE PATIENT</div><div style="font-size:17px;font-weight:700;margin-top:4px">${e.id} created</div></div>
    <div class="sc"><div class="k">FILLED FROM HMIS</div><div class="kv"><span>Location</span><b>${esc(e.wardShort)}, Bed ${e.bed}</b></div><div class="kv"><span>Patient</span><b>${esc(e.patient.name)}</b></div><div class="kv"><span>MRN</span><b>•••• ${esc(e.patient.last4)}</b></div></div>
    <div class="sc"><div class="k">CODE TIMER</div><div class="big">${mmss((e.closedAt || sNow()) - e.activatedAt)}</div></div>
    <div class="sc"><div class="k">WARD · HEARS IT FIRST</div>${ward.map((l) => `<div class="kv"><span>${esc(l.name)}</span><b>${l.status === 'ACK' ? '✓ On my way' : '📞 ringing'}</b></div>`).join('')}<div class="kv"><span>UR · ward speakers only</span><b>"Code Blue, Bed ${e.bed}" ×3</b></div></div>
    <div class="sc"><div class="k">CRASH CALLS · RING UNTIL ANSWERED</div>${crash.map((l) => `<div class="kv"><span>${esc(l.dutyLabel)}${l.level ? ' ↑' : ''}<br><small style="color:#93a3c4">${esc(l.name)}</small></span><b>${{ RINGING: '📞 ' + mmss(sNow() - l.startedAt), ACK: '✓ ' + mmss(l.ackAt - e.activatedAt), CANT: "✕ can't come", NOANSWER: '✕ no answer', STOPPED: '—' }[l.status]}</b></div>`).join('')}</div>
    <button class="btn" style="width:100%" data-go="#/command/${e.id}">Open Command Centre ›</button>`;
}

// ---------------------------------------------------------------- Command Centre (real-time)
function vCommand() {
  const id = st.route.split('/')[2] || st.ccSel;
  const evs = [...snap.events].reverse();
  const ev = evs.find((e) => e.id === id) || evs.find((e) => e.status === 'ACTIVE') || evs[0];
  if (!ev) return `<div class="panel"><h2>Code Blue Command Centre</h2><div class="muted">No Code Blue events yet. Press <b>CODE BLUE</b> (top right) to start one.</div></div>`;
  st.ccSel = ev.id;
  const r = ev.record, end = ev.closedAt || sNow();
  const ackN = ev.legs.filter((l) => l.status === 'ACK').length;
  return `<div style="display:grid;grid-template-columns:220px 1fr;gap:12px"><div class="panel evlist"><h2>Events</h2>${evs.map((e) => `<div class="e ${e.id === ev.id ? 'on' : ''}" data-go="#/command/${e.id}"><div style="flex:1"><b>${e.id}</b><div class="small muted">${esc(e.location)} · ${hm(e.activatedAt)}</div></div><span class="pill p-${e.status}">${e.status}</span></div>`).join('')}</div>
  <div>
    <div class="evhead">
      <div class="b ${ev.status === 'ACTIVE' ? 'red' : ''}"><small>Emergency ID</small><b>${ev.id}</b></div>
      <div class="b"><small>Location</small><b style="font-size:14px">${esc(ev.location)}</b><div class="small muted">${esc(ev.patient.name)} · MRN •••• ${esc(ev.patient.last4)}</div></div>
      <div class="b ${ev.status === 'ACTIVE' ? 'red' : ''}"><small>Total time</small><b>${mmss(end - ev.activatedAt + r.catchupMs)}</b></div>
      <div class="b"><small>CPR time</small><b>${mmss((ev.closedAt ? r.cpr.accumMs : CB.cprMs(r)) + r.catchupMs)}</b></div>
      <div class="b"><small>Acknowledged</small><b>${ackN}/${ev.legs.length}</b></div>
      <div class="b"><small>At bedside</small><b>${Object.keys(ev.arrivals).length}</b></div>
      <div class="b"><small>Escalations</small><b>${ev.legs.filter((l) => l.level).length}</b></div>
      <div class="b"><small>Recorder</small><b style="font-size:13px">${r.recorder ? esc(r.recorder.name) : '—'}</b><div class="small muted">${ev.leader ? 'Leader: ' + esc(ev.leader.name) : 'no leader yet'}</div></div>
      <div class="b" style="cursor:pointer;background:#0d1628;color:#fff" data-go="#/code/${ev.id}"><small style="color:#93a3c4">CodeBlue OS</small><b style="font-size:13px">Open Live Code ›</b><div class="small" style="color:#93a3c4">${ev.sim ? '🎓 simulation' : 'record / follow on the web'}</div></div>
    </div>
    <div class="cc"><div>
      <div class="panel"><h2>Team response <span class="r">calls ring until answered · ${snap.settings.escalationSec}s → senior on call</span></h2>
        <table class="t"><thead><tr><th>Duty</th><th>Responder</th><th>Status</th><th>Ack</th><th>At bed</th></tr></thead><tbody>
        ${ev.legs.map((l) => `<tr><td>${esc(l.dutyLabel)}${l.level ? ' <span class="pill p-RINGING">backup</span>' : ''}<div class="small muted">${esc(l.number || 'ward call')}</div></td><td>${esc(l.name)}${ev.trolleyBy && ev.trolleyBy.id === l.staffId ? '<div class="small muted">brings trolley</div>' : ''}</td><td><span class="pill p-${l.status}">${CB.status(l)}</span>${l.reason ? `<div class="small muted">${esc(l.reason)}</div>` : ''}</td>
          <td>${l.ackAt ? 'T+' + mmss(l.ackAt - ev.activatedAt) : l.status === 'RINGING' ? '<span class="warn">' + mmss(sNow() - l.startedAt) + '</span>' : '—'}</td><td>${ev.arrivals[l.staffId] ? 'T+' + mmss(ev.arrivals[l.staffId] - ev.activatedAt) : '—'}</td></tr>`).join('')}</tbody></table></div>
      <div class="panel"><h2>Ward &amp; operational channels</h2>${ev.channels.map((c) => `<div style="display:flex;gap:8px;padding:5px 0;border-bottom:1px dashed #eee"><b style="width:120px">${esc(c.label)}</b><span style="flex:1">${esc(c.detail)}</span><span class="pill p-ACK">${esc(c.status)}</span></div>`).join('')}</div>
      ${ev.status === 'CLOSED' ? `<div class="panel"><h2>After closing</h2>${ev.tasks.map((t) => `<div style="display:flex;gap:8px;align-items:center;padding:6px 0;border-bottom:1px dashed #eee"><span class="pill p-${t.status}">${t.status}</span><div style="flex:1"><b>${esc(t.label)}</b><div class="small muted">${esc(t.detail)}</div></div>${t.status !== 'DONE' && t.key !== 'hmis' ? `<button class="btn sm" data-task="${ev.id}:${t.key}">${{ pharmacy: 'Restocked', icu: 'Transferred', debrief: 'Held' }[t.key] || 'Done'}</button>` : ''}</div>`).join('')}
        <button class="btn" style="margin-top:8px" data-go="#/records/${ev.id}">Open Code Blue Record (report · analytics · EMR note) ›</button> <button class="btn" style="margin-top:8px;background:#6b7280" data-go="#/encounter/${ev.wardId}/${ev.bed}">Open filed HMIS form ›</button></div>` : `<div class="panel"><h2>HMIS Code Blue Form</h2><div class="muted">The patient's Code Blue Form is filling itself from the live record. <a class="pt" href="#/encounter/${ev.wardId}/${ev.bed}">Watch it fill ›</a></div></div>`}
    </div><div>
      <div class="panel"><h2>Live record <span class="r">${r.recorder ? 'recorded by ' + esc(r.recorder.name) : 'not yet recording'} · one recorder</span></h2>
        <div style="display:flex;flex-wrap:wrap;gap:14px;margin-bottom:8px"><div>Shocks <b>${r.shocks}</b></div><div>Cycles <b>${r.cycles || 0}</b></div><div>Epi <b>${r.epi}</b></div><div>Amio <b>${r.amio}</b></div><div>Calc <b>${r.calc || 0}</b></div><div>Bicarb <b>${r.bicarb || 0}</b></div><div>CPR <b>${ev.status === 'ACTIVE' ? (r.cpr.running ? 'running' : '<span style="color:#b45309">PAUSED</span>') : '—'}</b></div>${r.etco2Last != null ? `<div>EtCO₂ <b>${r.etco2Last} mmHg</b></div>` : ''}<div>Rhythm <b>${esc(r.rhythm || '—')}</b></div><div>Outcome <b style="color:#9a3412">${ev.closure ? esc(ev.closure.outcome) : r.roscAt ? 'ROSC at ' + mmss(r.roscAt - ev.activatedAt) : 'CPR ongoing'}</b></div></div>
        <ul class="tl">${[...r.entries].reverse().map((e) => `<li class="${e.type}"><b>${mmss(e.at - ev.activatedAt)}</b><span>${esc(e.label)}${e.est ? ' (est.)' : ''} <span class="muted small">· ${esc(e.by.name)}</span></span></li>`).join('')}</ul></div>
      <div class="panel"><h2>Event timeline</h2><ul class="tl">${[...ev.timeline].reverse().filter((t) => t.type !== 'entry').map((t) => `<li class="${t.type}"><b>${mmss(t.at - ev.activatedAt)}</b><span>${esc(t.text)}</span></li>`).join('')}</ul></div>
    </div></div></div></div>`;
}

// ---------------------------------------------------------------- On-call directory (Dr. Komal: sign-on at handover)
function vDirectory() {
  const slot = (d, k) => { const x = d[k]; return x ? `<b>${esc(S(x.id).name)}</b><div class="small muted">signed on ${hm(x.signedOnAt)} · handover from ${esc(x.handoverFrom || '—')}</div>` : '<span class="warn">Nobody signed on</span><div class="small muted">calls route to backup</div>'; };
  return `<div class="panel"><h2>${ic('phone')} On-call directory <span class="r">who has actually taken each duty right now — fixed number + backup</span></h2>
    <table class="t dutyrow"><thead><tr><th>Duty</th><th>Fixed number</th><th>Rostered</th><th>Signed on (primary)</th><th>Backup slot</th><th>Signed on (backup)</th></tr></thead><tbody>
    ${snap.duties.map((d) => `<tr><td><b>${esc(d.label)}</b></td><td>${esc(d.number)}</td><td>${esc(S(d.rostered).name)}${d.primary && d.primary.id !== d.rostered ? '<div class="small warn">not the signed-on person</div>' : ''}</td><td>${slot(d, 'primary')}</td><td>${esc(d.backupLabel)}</td><td>${slot(d, 'backup')}</td></tr>`).join('')}</tbody></table>
    <div class="gapbar" style="margin-top:10px"><b>Clinically, what matters most:</b> being on the roster, or present in the hospital, does not confirm who has taken responsibility. Doctors <b>sign on at handover</b> in the Code Blue app; only signed-on phones receive crash calls.</div></div>
  <div class="panel"><h2>Ward shifts <span class="r">nurses on shift receive the ward call ("bring the trolley")</span></h2><table class="t"><thead><tr><th>Ward</th><th>Nurses signed on</th><th>Crash trolley</th></tr></thead><tbody>
    ${cfg.wards.map((w) => `<tr><td>${esc(w.name)}</td><td>${(snap.shifts[w.id] || []).map((x) => `${esc(S(x.id).name)} <span class="muted small">since ${hm(x.signedOnAt)}</span>`).join('<br>') || '<span class="warn">nobody signed on</span>'}</td><td>${esc(w.trolley)}</td></tr>`).join('')}</tbody></table></div>`;
}

// ---------------------------------------------------------------- Encounter → Code Blue Form (existing HMIS form)
function formFrom(ev) {
  if (ev.hmisForm) return { ...ev.hmisForm, filed: true };
  const r = ev.record; const t0 = ev.activatedAt - r.catchupMs;
  const fr = r.entries.find((e) => e.type === 'rhythm');
  const map = { VF: 'VF', 'VF/VT': 'VF', pVT: 'Pulseless VT', PEA: 'PEA', Asystole: 'Asystole' };
  const team = []; const seen = new Set();
  for (const l of ev.legs.filter((x) => x.status === 'ACK')) if (!seen.has(l.staffId)) { seen.add(l.staffId); team.push({ name: l.name, emp: S(l.staffId).emp, cprRole: ev.leader && ev.leader.id === l.staffId ? 'Team Leader' : l.kind === 'ward' ? 'Compressions' : l.dutyLabel }); }
  const fd = r.firstShockAt ? r.firstShockAt - t0 : null;
  return {
    filed: false, dateTimeOfArrest: t0, reasonForArrestCall: ['Cardiac Arrest'], patientOnMonitor: r.entries.some((e) => e.type === 'pads') ? 'Yes' : '', preHospitalArrest: 'No', arrestWitnessed: 'Yes', bystanderCpr: 'Yes',
    initialRhythm: fr ? map[fr.value] || fr.value : '', defibPrior: [], timeOfFirstDefib: fd == null ? '' : fd < 60e3 ? 'Less than 1 minute' : fd < 120e3 ? '1 to 2 minutes' : fd < 180e3 ? 'Up to 3 minutes' : fd < 300e3 ? 'Up to 5 minutes' : 'Greater than 5 minutes',
    infectionControl: ['Standard'], team,
    eventLog: r.entries.filter((e) => e.type !== 'cpr_start').map((e) => ({ dateTime: e.at, procedure: e.procedure || (e.type === 'shock' ? 'Defibrillation' : ''), rhythm: e.type === 'rhythm' ? e.value : '', defibType: e.type === 'shock' ? 'Manual external defibrillator' : '', joules: e.joules || '', drug: e.drug || '', dose: e.dose || '', unit: e.unit || '', route: e.route || '', doneBy: e.by.name, comments: e.label })),
    timeCprStopped: r.roscAt || null, rhythmAfter: r.roscAt ? 'Sinus Rhythm' : '', reasonCprStopped: '', destination: '', precipitatingCause: '',
    totalTime: mmss(sNow() - t0), recorderUserId: r.recorder ? S(r.recorder.id).emp : '', teamLeadId: ev.leader ? ev.leader.emp : '', teamLead: ev.leader ? ev.leader.name : '',
  };
}
function vEncounter(wid, bed) {
  const w = W(wid); const p = w && pat(wid, bed);
  if (!p) return '<div class="panel">Patient not found.</div>';
  const evs = snap.events.filter((e) => e.wardId === wid && e.bed === bed && !e.sim);
  const live = evs.find((e) => e.status === 'ACTIVE');
  const closed = evs.filter((e) => e.status === 'CLOSED');
  const show = live || (st.histSel && closed.find((e) => e.id === st.histSel)) || closed[closed.length - 1];
  const f = show ? formFrom(show) : null;
  const key = (k) => (show ? show.id : 'none') + ':' + k;
  const val = (k, v) => { const kk = key(k); const changed = lastVals[kk] !== undefined && lastVals[kk] !== String(v); lastVals[kk] = String(v); return `<div class="inp ${live ? 'live' : ''} ${changed ? 'fill' : ''}">${esc(v || '') || '&nbsp;'}</div>`; };
  const opt = (label, on, radio) => `<span class="opt ${on ? 'on' : ''}"><i class="${radio ? 'r' : ''}"></i>${esc(label)}</span>`;
  const yn = (label, v) => `<div class="fx" style="display:inline-block;width:24%"><label>${label}</label>${opt('Yes', v === 'Yes', 1)}${opt('No', v === 'No', 1)}</div>`;
  let bar;
  if (live) bar = `<div class="livebar">🔴 Code Blue in progress · ${live.id} · this form is filling itself from the live record in the Code Blue app — read-only until the leader signs and closes. <span style="margin-left:auto">⏱ ${mmss(sNow() - live.activatedAt)}</span></div>`;
  else if (show) bar = `<div class="filedbar">🔒 Filed from the Code Blue app · ${show.id} · signed by ${esc(show.closure.by.name)} (${esc(show.closure.by.emp)}) at ${dt(show.closedAt)} · locked · signature ${esc(f.signature)}</div>`;
  else bar = `<div class="gapbar"><b>HMIS today:</b> this form is filled in by hand during or after the event; the recorder is filled automatically, the team lead confirms with a password. Not in HMIS today: live alarm, paging of the code team, on-call roster, response-time tracking. <a class="pt" data-go="#/codeblue">Start a Code Blue ›</a></div>`;
  const log = f ? f.eventLog : [];
  return `<div class="pbanner"><div class="ph"></div><div class="id"><b>${esc(p.name.toUpperCase())}</b><div>${p.sex} · ${p.age}Y &nbsp; MRN - ${esc(p.mrn)}</div><div>${esc(w.short)}, Bed ${bed} &nbsp; LOS - ${p.losDays} Day</div></div>
    <div class="vit"><span>BP mmHg<b>-</b></span><span>Temp °F<b>-</b></span><span>Pulse bpm<b>-</b></span><span>Resp brpm<b>-</b></span><span>Fall Risk<b>-</b></span><span>O² %<b>-</b></span><span>Height cm<b>-</b></span><span>Weight Kg<b>-</b></span><span>Pain 0-10<b>-</b></span><span>BMI<b>-</b></span><span>BSA<b>-</b></span><span>BFI<b>-</b></span></div>
    <div class="allergy"><b>▲ Alert:</b><br>No Allergy Found</div></div>
  <div class="etabs"><a>Summary</a><a class="on">Encounter</a><a>Documents</a><span style="margin-left:auto;padding:8px 0"><a class="pt" href="#/launch">Patient List</a></span></div>
  ${bar}
  <div class="fbar">♡ Code Blue Form <div class="r">${closed.length ? `<span class="small">History:</span>${closed.map((e) => `<a class="pt small" data-hist="${e.id}">🕘 ${e.id}</a>`).join(' ')}` : '<span class="small muted">🕘 no history</span>'}<span style="color:#d2232a">✕</span></div></div>
  <div class="form">
    <div class="fg"><div>
      <div class="fx"><label>Date &amp; Time of Arrest</label>${val('dta', f ? dt(f.dateTimeOfArrest) : '')}</div>
      <div class="fx"><label>Reason for arrest call</label>${['Cardiac Arrest', 'Respiratory Arrest', 'Traumatic Arrest'].map((x) => opt(x, f && f.reasonForArrestCall.includes(x))).join('')}</div>
      ${yn('Patient on monitor', f && f.patientOnMonitor)}${yn('Pre Hospital Arrest', f && f.preHospitalArrest)}${yn('Arrest Witnessed', f && f.arrestWitnessed)}${yn('Bystander CPR', f && f.bystanderCpr)}
      <div class="fx"><label>Initial Rhythm Cardiac Arrest</label>${['Asystole', 'PEA', 'Pulseless VT', 'VF'].map((x) => opt(x, f && f.initialRhythm === x)).join('')}</div>
      <div class="fx"><label>Defibrillated prior to Teams Arrival</label>${['Paddles', 'Manual Defibrillation', 'Hands free Defibrillation(TCP)', 'Automated external defibrillation(AED)', 'Biphasic Defibrillation'].map((x) => opt(x, f && f.defibPrior.includes(x))).join('')}</div>
    </div><div>
      <table class="t"><thead><tr><th>S.No.</th><th>Name of Doctor/Staff</th><th>Employee Code</th><th>CPR Role</th></tr></thead><tbody>${f && f.team.length ? f.team.map((m, i) => `<tr><td>${i + 1}</td><td>${esc(m.name)}</td><td>${esc(m.emp)}</td><td>${esc(m.cprRole)}</td></tr>`).join('') : '<tr><td colspan="4" class="muted">—</td></tr>'}</tbody></table>
      <div class="fx" style="margin-top:8px"><label>Infection Control Precautions</label>${['Standard', 'Air born', 'Contact', 'Droplet'].map((x) => opt(x, f && f.infectionControl.includes(x))).join('')}</div>
      <div class="fx"><label>Time of First Defibrillation</label>${['Not Required', 'Less than 1 minute', '1 to 2 minutes', 'Up to 3 minutes', 'Up to 5 minutes', 'Greater than 5 minutes'].map((x) => opt(x, f && f.timeOfFirstDefib === x, 1)).join('')}</div>
    </div></div>
    <div class="fx" style="margin-top:6px"><label>Event log</label><table class="t"><thead><tr><th>Date Time</th><th>Procedure</th><th>Rhythm</th><th>Defibrillator Type</th><th>Joules</th><th>Drug</th><th>Dose</th><th>Unit</th><th>Route</th><th>Done By</th><th>Comments</th></tr></thead><tbody>
      ${log.length ? log.map((x) => `<tr><td>${hm(x.dateTime)} <span class="muted small">T+${show ? mmss(x.dateTime - show.activatedAt) : ''}</span></td><td>${esc(x.procedure)}</td><td>${esc(x.rhythm)}</td><td>${esc(x.defibType)}</td><td>${esc(x.joules)}</td><td>${esc(x.drug)}</td><td>${esc(x.dose)}</td><td>${esc(x.unit)}</td><td>${esc(x.route)}</td><td>${esc(x.doneBy)}</td><td>${esc(x.comments)}</td></tr>`).join('') : '<tr><td colspan="11" class="muted">—</td></tr>'}</tbody></table></div>
    <div class="fg" style="margin-top:8px"><div>
      <div class="fx"><label>Time &amp; Reason CPR Stopped</label>${val('tcs', f && f.timeCprStopped ? dt(f.timeCprStopped) : '')}</div>
      <div class="fx"><label>Rhythm after</label>${val('ra', f ? f.rhythmAfter : '')}</div>
      <div class="fx"><label>Precipitating Cause of Arrest</label>${val('pc', f ? f.precipitatingCause : '')}</div>
    </div><div>
      <div class="fx"><label>Reason of CPR Stopped</label>${cfg.outcomes.map((x) => opt(x, f && f.reasonCprStopped === x, 1)).join('')}</div>
      <div class="fx"><label>Post Arrest Destination</label>${cfg.destinations.map((x) => opt(x, f && f.destination === x, 1)).join('')}</div>
    </div></div>
    <div class="fg" style="grid-template-columns:repeat(4,1fr);border-top:1px solid #e5e7eb;padding-top:10px">
      <div class="fx"><label>Date &amp; Time of Arrest</label>${val('dta2', f ? dt(f.dateTimeOfArrest) : '')}</div>
      <div class="fx"><label>Date &amp; Time CPR Stopped</label>${val('tcs2', f && f.timeCprStopped ? dt(f.timeCprStopped) : '')}</div>
      <div class="fx"><label>Total Time</label>${val('tt', f ? f.totalTime : '')}</div>
      <div class="fx"><label>Reason for CPR Stopped</label>${val('rcs', f ? f.reasonCprStopped : '')}</div>
      <div class="fx"><label>Recorder User ID</label>${val('rec', f ? f.recorderUserId : '')}</div>
      <div class="fx"><label>Team Lead ID</label>${val('tl', f ? (f.teamLeadId ? `${f.teamLeadId} · ${f.teamLead}` : '') : '')}</div>
      <div class="fx"><label>Team Lead Password</label>${val('pw', f && f.filed ? '●●●●●● signed in Code Blue app' : '')}</div>
      <div class="fx" style="align-self:end;text-align:right"><button class="btn" ${f && f.filed ? 'disabled style="opacity:.6"' : 'disabled style="opacity:.6"'}>${f && f.filed ? '🔒 Filed & locked' : live ? 'Awaiting sign & close' : 'Save'}</button></div>
    </div>
  </div>`;
}

// ---------------------------------------------------------------- Live Code — Dr. Komal's CodeBlue OS on the web portal (same module and same event as the phones)
st.wform = {};
function vCode() {
  const id = st.route.split('/')[2];
  const evs = [...snap.events].reverse();
  const ev = evs.find((e) => e.id === id) || evs.find((e) => e.status === 'ACTIVE') || (id ? null : evs[0]);
  if (!ev) return `<div class="panel"><h2>Live Code (CodeBlue OS)</h2><div class="muted">No Code Blue running. Press <b>CODE BLUE</b> (top right) and tap the bed — or start a mock code from the bed map.</div></div>`;
  if (st.codeId !== ev.id) { st.codeId = ev.id; st.codeTab = null; osUi.sheet = null; }
  const u = S(hmisMe());
  const left = ev.status === 'CLOSED' ? `<div class="rrwrap">${CB.recordView(ev, st.rrTab || 'clinical', { amend: true })}</div>` : st.codeTab === 'finish' ? vFinishWeb(ev) : OSH.screen(ev);
  const others = evs.filter((e) => e.status === 'ACTIVE' && e.id !== ev.id);
  const crash = ev.legs.filter((l) => l.kind === 'crash');
  return `<div class="codegrid"><div class="osdark">${left}</div><div>
    <div class="panel"><h2>${ev.sim ? '🎓 SIMULATION · ' : ''}${ev.id} <span class="r">${ev.status}</span></h2>
      <div class="kvw"><span>Patient</span><b>${esc(ev.patient.name)}</b></div><div class="kvw"><span>MRN</span><b>${esc(ev.patient.mrn)}</b></div><div class="kvw"><span>Location</span><b>${esc(ev.wardName)} · Bed ${ev.bed}</b></div>
      <div class="kvw"><span>Started</span><b>${hm(ev.activatedAt)} · ${esc(ev.activatedBy.name)}</b></div>${ev.priorEventCode ? `<div class="kvw"><span>Previous arrest</span><b>${esc(ev.priorEventCode)}</b></div>` : ''}
      <div class="small muted" style="margin-top:6px">Filled from HMIS when the bed was tapped — nothing to type.</div></div>
    <div class="panel"><h2>This terminal <span class="r">signed in</span></h2><b>${esc(u.name)}</b> <span class="muted small">${esc(u.title || '')}</span>
      <div class="small muted" style="margin-top:4px">${ev.record.recorder && ev.record.recorder.id === hmisMe() ? '<b style="color:#16a34a">You hold the record — taps here and on the phones go to the same event.</b>' : ev.record.recorder ? 'View only — recorded by ' + esc(ev.record.recorder.name) + '. Doctors who acknowledged the crash call can take over here.' : 'Whoever is running the code (UR desk, nurse or doctor) can start the live code from this terminal or the phone.'}</div>
      <div class="small muted" style="margin-top:4px">Change the user in the top bar (demo sign-in; production uses the HMIS log-in).</div></div>
    <div class="panel"><h2>Team response <span class="r">live</span></h2>${crash.map((l) => `<div class="kvw"><span>${esc(l.dutyLabel)}${l.level ? ' ↑' : ''}<br><small class="muted">${esc(l.name)}</small></span><b><span class="pill p-${l.status}">${CB.status(l)}</span>${ev.arrivals[l.staffId] ? ' 📍' : ''}</b></div>`).join('')}
      <div style="margin-top:8px"><a class="pt" href="#/command/${ev.id}">Command Centre ›</a> · ${ev.sim ? '<span class="muted small">simulation — no HMIS form</span>' : `<a class="pt" href="#/encounter/${ev.wardId}/${ev.bed}">HMIS Code Blue Form ›</a>`}</div></div>
    ${others.length ? `<div class="panel"><h2>Other active codes</h2>${others.map((e) => `<div class="kvw"><a class="pt" href="#/code/${e.id}">${e.sim ? '🎓 ' : ''}${e.id}</a><b>${esc(e.location)}</b></div>`).join('')}</div>` : ''}
  </div></div>`;
}
function vFinishWeb(ev) {
  const r = ev.record, term = r.terminated, me = hmisMe();
  const isHolder = (ev.leader && ev.leader.id === me) || (r.recorder && r.recorder.id === me);
  if (!isHolder || S(me).kind !== 'doctor') return `<div class="osx"><div class="os-vo"><div class="k">FINISH RECORD</div>Only the code leader holding the record signs and saves it. Sign in at this terminal as the code leader, or take over the record.<button class="big os-take" data-a="wback">← Back to live code</button></div></div>`;
  const outcome0 = r.roscAt ? 'ROSC achieved > 20 min' : term ? (/DNR/i.test(term.reason) ? 'DNR identified' : /futil/i.test(term.reason) ? 'Futility' : 'Dead, no ROSC') : '';
  const f = st.wform[ev.id] = st.wform[ev.id] || { checkName: false, checkBed: false, checkMrn: false, family: false, debrief: false, seal: '', nursePresent: '', outcome: outcome0, destination: r.roscAt ? 'ICU/HDU' : term ? 'Mortuary' : '', cause: '', notes: '', err: '' };
  const nurses = [...new Set(ev.legs.filter((l) => l.kind === 'ward').map((l) => l.staffId))];
  const ck = (k, label) => `<label class="wck"><input type="checkbox" data-wf="${k}" ${f[k] ? 'checked' : ''}> <span>${label}</span></label>`;
  return `<div class="osx"><div class="os-card"><div class="os-h">✔ FINISH RECORD · ${ev.id}</div>
    <div class="small muted">${r.entries.length} entries · ${r.shocks} shocks · ${r.epi} epi${term ? ' · TOD ' + esc(term.tod) : ''}${r.roscAt ? ' · ROSC at ' + mmss(r.roscAt - ev.activatedAt) : ''}</div>
    ${ck('checkName', 'Patient name: <b>' + esc(ev.patient.name) + '</b>')}${ck('checkBed', 'Bed ' + ev.bed + ', ' + esc(ev.wardShort))}${ck('checkMrn', 'MRN ' + esc(ev.patient.mrn))}
    <div class="small" style="margin:6px 0">Leader: <b>${esc(S(me).name)} · ${esc(S(me).emp)}</b> <span class="muted">from log-in</span></div>
    <label class="f">Nurse present</label><select data-wf="nursePresent"><option value="">Select…</option>${nurses.map((id) => `<option value="${id}" ${f.nursePresent === id ? 'selected' : ''}>${esc(S(id).name)}</option>`).join('')}</select>
    ${ck('family', 'Family updated')}${ck('debrief', 'Debrief done')}
    <label class="f">Trolley checkout + seal no.</label><input class="win" type="text" data-wf="seal" value="${esc(f.seal)}" placeholder="e.g. SEAL-48213">
    <label class="f">Reason CPR stopped / outcome</label><select data-wf="outcome"><option value="">Select…</option>${cfg.outcomes.map((o) => `<option ${f.outcome === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>
    <label class="f">Post-arrest destination</label><select data-wf="destination"><option value="">Select…</option>${cfg.destinations.map((o) => `<option ${f.destination === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>
    <label class="f">Precipitating cause (optional)</label><input class="win" type="text" data-wf="cause" value="${esc(f.cause)}">
    <label class="f">Notes (optional — added to the EMR note)</label><textarea class="win" data-wf="notes" rows="3">${esc(f.notes)}</textarea>
    ${f.err ? `<div class="werr">${esc(f.err)}</div>` : ''}
    <button class="big os-start" data-wclose="${ev.id}">Sign, save &amp; lock record</button><button class="big" style="background:#1e3157" data-a="wback">← Back to live code</button>
    <div class="small muted" style="margin-top:6px">${ev.sim ? 'Simulation — the record is saved for debrief only, never filed to an MRN.' : 'Files the HMIS Code Blue Form to the MRN and locks it; pharmacy gets the trolley list and seal number.'}</div></div></div>`;
}

// ---------------------------------------------------------------- records / pharmacy / KPIs / audit / settings
function vRecords() {
  const evs = snap.events.filter((e) => e.status === 'CLOSED').reverse();
  const sel = evs.find((e) => e.id === st.route.split('/')[2]);
  const rv = sel ? `<div class="panel" style="padding:0;overflow:hidden"><div style="display:flex;justify-content:space-between;align-items:center;padding:8px 12px;background:#f3f4f6"><b>${sel.id} · ${esc(sel.patient.name)} · ${esc(sel.location)}</b><a class="pt" href="#/records">✕ Close</a></div>${CB.recordView(sel, st.rrTab || 'clinical', { amend: true })}</div>` : '';
  return rv + `<div class="panel"><h2>${ic('book')} Code Blue codebook <span class="r">every record filed to the patient's MRN and locked</span></h2>
  <table class="t"><thead><tr><th>Event</th><th>Patient</th><th>Location</th><th>Started</th><th>Duration</th><th>Outcome</th><th>Leader</th><th>Signature</th><th></th></tr></thead><tbody>
  ${evs.map((e) => `<tr><td><b>${e.id}</b></td><td>${esc(e.patient.name)}<div class="small muted">MRN ${esc(e.patient.mrn)}</div></td><td>${esc(e.location)}</td><td>${dt(e.activatedAt)}</td><td>${mmss(e.closedAt - e.activatedAt)}</td><td>${esc(e.closure.outcome)}</td><td>${esc(e.closure.by.name)}</td><td><code>${esc(e.hmisForm.signature)}</code></td><td style="white-space:nowrap"><a class="pt" href="#/records/${e.id}">Code Blue Record ›</a><br><a class="pt" href="#/encounter/${e.wardId}/${e.bed}" data-hist2="${e.id}">HMIS form ›</a></td></tr>`).join('') || '<tr><td colspan="9" class="muted">No closed records yet.</td></tr>'}</tbody></table></div>`;
}
function vPharmacy() {
  const evs = snap.events.filter((e) => e.tasks.some((t) => t.key === 'pharmacy')).reverse();
  return `<div class="panel"><h2>${ic('pill')} Crash trolley restock requests <span class="r">sent automatically when a Code Blue is signed and closed</span></h2>
  <table class="t"><thead><tr><th>Event</th><th>Ward / trolley</th><th>Seal no.</th><th>Items used</th><th>Status</th><th></th></tr></thead><tbody>
  ${evs.map((e) => { const t = e.tasks.find((x) => x.key === 'pharmacy'); return `<tr><td><b>${e.id}</b><div class="small muted">${dt(e.closedAt)}</div></td><td>${esc(W(e.wardId).name)}<div class="small muted">${esc(W(e.wardId).trolley)}</div></td><td>${esc(e.closure.seal)}</td><td>${(t.items || []).map((i) => `${esc(i[0])} ×${i[1]}`).join('<br>') || 'checklist only'}</td><td><span class="pill p-${t.status}">${t.status}</span></td><td>${t.status !== 'DONE' ? `<button class="btn sm grn" data-task="${e.id}:pharmacy">Restocked &amp; resealed</button>` : esc(t.detail)}</td></tr>`; }).join('') || '<tr><td colspan="6" class="muted">No requests yet.</td></tr>'}</tbody></table></div>`;
}
function vKpis() {
  if (!st.kpiCache || Date.now() - st.kpiT > 3000) { st.kpiT = Date.now(); CB.api('GET', '/api/kpis').then((k) => { st.kpiCache = k; render(); }); }
  const k = st.kpiCache || [];
  const avg = (f) => { const v = k.map(f).filter((x) => x != null); return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null; };
  const s = (x) => (x == null ? '—' : mmss(x * 1000));
  return `<div class="kpis"><div class="k"><small>Codes</small><b>${k.length}</b></div><div class="k"><small>Avg first crash ack</small><b>${s(avg((x) => x.firstAckSec))}</b></div><div class="k"><small>Avg first at bedside</small><b>${s(avg((x) => x.firstArrivalSec))}</b></div><div class="k"><small>Avg time to 1st shock</small><b>${s(avg((x) => x.firstShockSec))}</b></div><div class="k"><small>Avg CPR fraction</small><b>${avg((x) => x.cprFraction) ?? '—'}%</b></div></div>
  <div class="panel"><h2>${ic('chart')} Response-time indicators per event <span class="r">from the audit trail · one server clock</span></h2><table class="t"><thead><tr><th>Event</th><th>Location</th><th>Status</th><th>1st crash ack</th><th>All duties ack</th><th>Escalations</th><th>1st at bed</th><th>Leader at bed</th><th>1st shock</th><th>1st adrenaline</th><th>CPR fraction</th><th>Documentation</th><th>Duration</th><th>Outcome</th></tr></thead><tbody>
  ${[...k].reverse().map((x) => `<tr><td><b>${x.id}</b></td><td>${esc(x.location)}</td><td><span class="pill p-${x.status}">${x.status}</span></td><td>${s(x.firstAckSec)}</td><td>${s(x.allDutiesAckSec)}</td><td>${x.escalations}</td><td>${s(x.firstArrivalSec)}</td><td>${s(x.leaderArrivalSec)}</td><td>${s(x.firstShockSec)}</td><td>${s(x.firstEpiSec)}</td><td>${x.cprFraction}%</td><td>${x.documentation == null ? '—' : x.documentation + '%'}</td><td>${s(x.durationSec)}</td><td>${esc(x.outcome || '—')}</td></tr>`).join('') || '<tr><td colspan="14" class="muted">No events yet.</td></tr>'}</tbody></table></div>`;
}
function vAudit() {
  if (!st.auditCache || Date.now() - st.auditT > 3000) { st.auditT = Date.now(); CB.api('GET', '/api/audit').then((a) => { st.auditCache = a; render(); }); }
  const a = st.auditCache || { records: [], verify: {} };
  return `<div class="panel"><h2>${ic('shield')} Audit trail <span class="r">append-only · SHA-256 hash chain</span></h2>
  <div class="${a.verify.ok ? 'filedbar' : 'livebar'}">${a.verify.ok ? `✓ Chain verified · ${a.verify.records} records · no record changed after creation` : 'Checking…'}</div>
  <table class="t"><thead><tr><th>Time</th><th>Event</th><th>Action</th><th>Actor</th><th>Detail</th><th>Hash</th></tr></thead><tbody>
  ${[...a.records].reverse().slice(0, 200).map((r) => `<tr><td>${CB.clock(Date.parse(r.ts))}</td><td>${esc(r.eventId || '—')}</td><td><b>${esc(r.action)}</b></td><td>${esc(r.actor)}</td><td class="small">${esc(JSON.stringify(r.detail)).slice(0, 140)}</td><td><code class="small">${r.hash.slice(0, 12)}…</code></td></tr>`).join('')}</tbody></table></div>`;
}
function vSettings() {
  const s = snap.settings;
  return `<div class="panel"><h2>${ic('gear')} Code Blue settings</h2>
  <div class="filters"><div><label>Escalate unanswered crash call after (seconds)</label><input id="escSec" type="number" min="10" max="300" value="${s.escalationSec}"></div>
  <div><label>Defibrillator energy protocol</label><select id="shockP">${Object.keys(cfg.shockProtocols).map((k) => `<option value="${k}" ${k === s.shockProtocol ? 'selected' : ''}>${k} (${cfg.shockProtocols[k].join(' / ')} J)</option>`).join('')}</select></div>
  <div><label>This workstation (desk)</label><select id="deskSet">${cfg.wards.map((w) => `<option value="${w.id}" ${w.id === s.hmisDesk ? 'selected' : ''}>${esc(w.desk)}</option>`).join('')}</select></div>
  <button class="btn" data-a="savesettings">Save</button></div></div>
  <div class="panel"><h2>Demo data</h2><div class="muted" style="margin-bottom:8px">Clears all Code Blue events, restores duty sign-ons and starts a fresh audit chain (old chain archived).</div>
  <button class="btn red" data-a="reset">${st.resetArm ? 'Click again to confirm reset' : 'Reset demo data'}</button></div>`;
}

// ---------------------------------------------------------------- events
$.addEventListener('click', async (e) => {
  CB.unlock();
  // rhythm bar (alarm bar on any screen) and its re-arrest confirmation
  const rb = e.target.closest('[data-rbar],[data-rearrest]') || (osUi.sheet === 'rearrest' && e.target.closest('.osx-sheet'));
  if (rb) { const rev2 = snap.events.find((x) => x.id === ((rb.dataset && rb.dataset.evid) || osUi.sheetEv)); if (rev2) await OSH.click(e, rev2); return; }
  if (e.target.closest('[data-nomock]')) { e.preventDefault(); toast('Not part of this Code Blue mock — existing HMIS module'); return; }
  const rid = st.route.split('/')[2]; const rev = st.route.startsWith('/records/') && snap.events.find((x) => x.id === rid);
  if (rev && CB.recordClick(e, rev, (tab, msg) => { if (tab) st.rrTab = tab; if (msg) toast(msg); else render(); }, hmisMe())) return;
  const cev = st.route.startsWith('/code') && snap.events.find((x) => x.id === st.codeId);
  if (cev && cev.status === 'CLOSED' && CB.recordClick(e, cev, (tab, msg) => { if (tab) st.rrTab = tab; if (msg) toast(msg); else render(); }, hmisMe())) return;
  if (cev && cev.status === 'ACTIVE' && st.codeTab !== 'finish' && await OSH.click(e, cev)) return;
  const wt = e.target.closest('[data-wclose],[data-a="wback"]');
  if (wt && cev) {
    if (wt.dataset.a === 'wback') { st.codeTab = null; render(); return; }
    const f = st.wform[cev.id];
    try { await post(`/api/events/${cev.id}/close`, { staffId: hmisMe(), ...f, reason: 'Cardiac Arrest' }); f.err = ''; st.codeTab = null; st.rrTab = 'clinical'; CB.play('ok'); toast('Record saved · FINAL — LOCKED · filed to HMIS'); }
    catch (x) { f.err = x.message; render(); }
    return;
  }
  if (e.target.closest('[data-a="simweb"]')) {
    const wid = st.deskWard || snap.settings.hmisDesk;
    const busy = new Set(snap.events.filter((x) => x.status === 'ACTIVE' && x.wardId === wid).map((x) => x.bed));
    const bed = [4, 6, 2, 7, 1, 3, 5, 8].find((b) => !busy.has(b)) || 1;
    try { const r = await post('/api/events', { wardId: wid, bed, by: hmisMe(), sim: true }); location.hash = '#/code/' + r.id; } catch (x) { toast(x.message); }
    return;
  }
  const t = e.target.closest('[data-go],[data-bed],[data-a],[data-task],[data-hist],[data-hist2]'); if (!t) return;
  const d = t.dataset;
  if (d.go) {
    // CODE BLUE pressed on a patient's HMIS 2.0 Code Blue screen: open the bed map with this patient's bed already selected
    if (d.go === '#/codeblue' && st.route.startsWith('/encounter/')) { const [, , wid, bed] = st.route.split('/'); st.deskWard = wid; st.selBed = +bed; st.created = null; }
    location.hash = d.go; return;
  }
  if (d.hist) { st.histSel = d.hist; render(); return; }
  if (d.hist2) { st.histSel = d.hist2; return; }
  if (d.bed) { st.selBed = +d.bed; render(); return; }
  if (d.a === 'cancel') { st.selBed = null; render(); return; }
  if (d.a === 'confirm') {
    try { const r = await post('/api/events', { wardId: st.deskWard || snap.settings.hmisDesk, bed: st.selBed, by: hmisMe() }); st.created = r.id; st.selBed = null; render(); }
    catch (x) { toast(x.message); }
    return;
  }
  if (d.task) { const [id, k] = d.task.split(':'); try { await post(`/api/events/${id}/task/${k}`, { by: k === 'pharmacy' ? 'p1' : snap.settings.hmisUser }); toast('Updated'); } catch (x) { toast(x.message); } return; }
  if (d.a === 'savesettings') { try { await post('/api/settings', { escalationSec: +document.getElementById('escSec').value, shockProtocol: document.getElementById('shockP').value, hmisDesk: document.getElementById('deskSet').value }); st.deskWard = null; toast('Settings saved'); } catch (x) { toast(x.message); } return; }
  if (d.a === 'reset') { if (!st.resetArm) { st.resetArm = true; render(); setTimeout(() => { st.resetArm = false; render(); }, 4000); return; } st.resetArm = false; await post('/api/reset', { by: 'HMIS administrator' }); st.created = null; st.auditCache = null; st.kpiCache = null; toast('Demo data reset'); }
});
$.addEventListener('change', (e) => {
  if (e.target.id === 'hmisUserSel') { st.user = e.target.value; if (!CB.qs.has('embed')) localStorage.setItem('cbj_hmis_user', st.user); e.target.blur(); toast('Signed in at this terminal: ' + S(st.user).name); return; }
  if (e.target.dataset.wf && st.codeId && st.wform[st.codeId]) { const f = st.wform[st.codeId]; f[e.target.dataset.wf] = e.target.type === 'checkbox' ? e.target.checked : e.target.value; if (e.target.type === 'checkbox') { e.target.blur(); render(); } return; }
  if (e.target.id === 'deskSel') { st.deskWard = e.target.value; st.selBed = null; e.target.blur(); render(); }
  if (e.target.id === 'lpWard') { st.lpWard = e.target.value; e.target.blur(); render(); }
});
addEventListener('hashchange', () => { st.histSel = st.histSel; render(); });

// the ward hears it first — announcement on this ward's speakers (standalone HMIS only; the live view announces itself)
function localAlarm(id) {
  const ev = snap.events.find((x) => x.id === id);
  CB.play('crash');
  if (ev && ev.sim) { setTimeout(() => CBOS.dispatch(ev), 900); return; }
  const text = ev ? `Code Blue, ${ev.wardShort}, Bed ${ev.bed}` : 'Code Blue';
  setTimeout(() => CB.announce(text, 3), 900);
}
function checkNew() {
  for (const e of snap.events) if (e.status === 'ACTIVE' && !seenActive.has(e.id)) { seenActive.add(e.id); if (!first) localAlarm(e.id); }
  first = false;
}

$.addEventListener('input', (e) => {
  if (OSH.input(e)) return;
  if (e.target.dataset.wf && st.codeId && st.wform[st.codeId]) st.wform[st.codeId][e.target.dataset.wf] = e.target.value;
});
setInterval(() => {
  if (!snap) return;
  const cev = st.route.startsWith('/code') && snap.events.find((x) => x.id === st.codeId);
  const ch = OSH.tick(cev || null, st.codeTab !== 'finish');
  if (!osUi.sheet || ch) render();
}, 1000);
setInterval(() => { if (st.route.startsWith('/code')) OSH.metroBeat(snap && snap.events.find((x) => x.id === st.codeId)); }, 545);
(async () => {
  cfg = await CB.api('GET', '/api/config');
  CB.live((s) => { snap = s; checkNew(); render(); }, (o) => { online = o; });
})();
