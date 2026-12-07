// Code Blue — responder mobile app.
// Duty sign-on at handover · crash calls that ring until answered · ward call · arrival · one recorder,
// record follows the code leader · tap it as it happens · verify, sign, close.
'use strict';
const { qs, esc, sNow, mmss, hm, post } = CB;
const EMBED = qs.has('embed');
if (EMBED && qs.get('sound') !== '1') CB.setMuted(true); // in the combined view the parent window plays the alarms
let me = qs.get('u') || (!EMBED && localStorage.getItem('cbj_user')) || null;
let cfg = null, snap = null, online = false;
const ui = { sel: null, tab: 'record', sheet: null, form: {}, toast: '', toastT: null, showMsg: {}, reasons: false, home: false, vit: {}, metro: false, presenting: null, rrTab: 'clinical', tod: '', pulseDismissed: null };
const rung = new Set();
const $ = document.getElementById('app');

const S = (id) => (cfg && cfg.staff.find((s) => s.id === id)) || { id, name: id || '—', title: '' };
const meS = () => S(me);
const ini = (n) => n.replace(/^(Dr|Nurse|UR|Pharm)\.?\s+/, '').split(/[ .]+/).filter(Boolean).map((x) => x[0]).slice(0, 2).join('');
const dutyDef = (k) => cfg.duties.find((d) => d.key === k);
const isDoc = () => meS().kind === 'doctor';

function toast(t) { ui.toast = t; clearTimeout(ui.toastT); ui.toastT = setTimeout(() => { ui.toast = ''; render(); }, 2600); render(); }
async function act(p, b, okMsg) {
  try { await post(p, { staffId: me, ...b }); if (okMsg) { CB.play('ok'); toast(okMsg); } }
  catch (e) { toast('⚠ ' + e.message); }
}

// ---------------------------------------------------------------- event helpers
const ringing = () => (snap ? snap.events.filter((e) => e.status === 'ACTIVE').flatMap((ev) => ev.legs.filter((l) => l.staffId === me && l.status === 'RINGING').map((l) => ({ ev, l }))) : []);
const myLegs = (ev) => ev.legs.filter((l) => l.staffId === me);
const acked = (ev) => myLegs(ev).some((l) => l.status === 'ACK');
const ackedCrash = (ev) => myLegs(ev).some((l) => l.status === 'ACK' && l.kind === 'crash');
const involved = (ev) => myLegs(ev).length || ev.activatedBy.id === me || (ev.record.recorder && ev.record.recorder.id === me);
function current() {
  if (!snap) return null;
  if (ui.sel) { const e = snap.events.find((x) => x.id === ui.sel); if (e) return e; }
  if (ui.home) return null;
  return [...snap.events].reverse().find((e) => e.status === 'ACTIVE' && involved(e)) || null;
}

// ---------------------------------------------------------------- alerting
let ringT = null;
function checkAlerts() {
  const r = ringing();
  for (const { ev, l } of r) {
    if (rung.has(l.legId)) continue;
    rung.add(l.legId); ui.sel = ev.id; ui.home = false; ui.reasons = false; ui.sheet = null;
    const f = document.createElement('div'); f.className = 'flash'; $.appendChild(f); setTimeout(() => f.remove(), 3200);
    if (navigator.vibrate) navigator.vibrate([500, 200, 500, 200, 500]);
    if (l.level) CB.play('escalation');
  }
  if (r.length && !ringT) { const ring = () => { const x = ringing(); if (!x.length) return; CB.play(x.some((y) => y.l.kind === 'crash') ? 'crash' : 'ward'); if (navigator.vibrate) navigator.vibrate([400, 150, 400]); }; ring(); ringT = setInterval(ring, 2400); }
  if (!r.length && ringT) { clearInterval(ringT); ringT = null; }
}

// ---------------------------------------------------------------- render
function render() {
  if (!me) return renderLogin();
  if (!cfg || !snap) { $.innerHTML = '<div class="empty" style="margin-top:50%"><div class="ic">⏳</div>Connecting…</div>'; return; }
  const a = document.activeElement;
  if (a && (a.tagName === 'INPUT' || a.tagName === 'SELECT' || a.tagName === 'TEXTAREA') && $.contains(a)) return; // never interrupt typing
  const restoreScroll = CB.keepScroll($);
  const ev = current();
  const r = ringing();
  let body;
  if (!ev) body = home();
  else if (ui.showMsg[ev.id] && ev.status === 'ACTIVE') body = message(ev);
  else body = eventView(ev);
  $.innerHTML = `
    <div class="hdr">${CB.LOGO}<div class="nm"><b>CODE BLUE</b><small>RESPONDER</small></div>
      <div class="me"><b>${esc(meS().name)}</b><span class="dot ${online ? 'on' : ''}"></span>${online ? 'Live' : 'Offline'}${EMBED ? '' : ' · <button class="lnk" data-a="switch">Switch</button>'}</div></div>
    ${body}
    <div class="poc">PROOF OF CONCEPT · synthetic data · not for production</div>
    ${r.length ? callScreen(r[0]) : ''}
    ${ui.sheet && ev ? OS.sheet(ev) : ''}
    ${ui.toast ? `<div class="toast">${esc(ui.toast)}</div>` : ''}`;
  restoreScroll();
}

function renderLogin() {
  const groups = [['Ward', (s) => s.kind === 'nurse' || s.kind === 'desk'], ['Crash team & on-call doctors', (s) => s.kind === 'doctor'], ['Pharmacy', (s) => s.kind === 'pharmacy']];
  $.innerHTML = `<div class="view login"><div style="display:flex;gap:10px;align-items:center">${CB.LOGO.replace('<svg', '<svg style="width:40px;height:40px;background:#fff;border-radius:8px;padding:3px"')}<div><b>Code Blue</b><div class="muted small">Responder app · sign in</div></div></div>
    <h2>Who are you?</h2><div class="muted small">Demo sign-in. In production this is hospital SSO — your name and employee number come from your log-in.</div>
    ${cfg ? groups.map(([g, f]) => `<div class="grp"><div class="sec">${g}</div>${cfg.staff.filter(f).map((s) => `<button class="u" data-login="${s.id}"><span class="av">${ini(s.name)}</span><span><b>${esc(s.name)}</b><span>${esc(s.title)} · ${s.emp}</span></span></button>`).join('')}</div>`).join('') : 'Loading…'}</div>`;
}

// ---------------------------------------------------------------- home: duty sign-on (handover) + events
function home() {
  const s = meS();
  let duty = '';
  if (s.kind === 'doctor') {
    const mine = snap.duties.flatMap((d) => ['primary', 'backup'].filter((k) => d[k] && d[k].id === me).map((k) => ({ d, k })));
    duty = `<div class="card"><h3>My duty · on-call directory</h3>
      ${mine.length ? mine.map(({ d, k }) => `<div class="row"><div class="t"><b>${esc(k === 'primary' ? d.label : d.backupLabel)}</b><span>${esc(d.number)} · signed on ${hm(d[k].signedOnAt)}${k === 'backup' ? ' · backup for ' + esc(d.label) : ''}</span></div><span class="pill p-ON">ON DUTY</span></div>
        <button class="big b-ghost" style="margin-top:4px;padding:8px" data-duty="${d.key}" data-slot="${k}" data-act="off">Sign off / hand over</button>`).join('')
        : '<div class="muted small">You are not signed on for any crash duty. Crash calls only reach people who have signed on.</div>'}
      <div class="sec">Take a duty at handover</div>
      ${snap.duties.map((d) => ['primary', 'backup'].filter((k) => !(d[k] && d[k].id === me)).map((k) => `<div class="row"><div class="t"><b>${esc(k === 'primary' ? d.label : d.backupLabel)}</b><span>${d[k] ? 'Now: ' + esc(S(d[k].id).name) : '<span style="color:#ff9b9b">Nobody signed on</span>'}</span></div>
        <button class="pill p-ACK" data-duty="${d.key}" data-slot="${k}" data-act="on">Sign on</button></div>`).join('')).join('')}
      <div class="muted small" style="margin-top:8px">Being on the roster, or in the hospital, does not confirm who has taken responsibility — signing on does.</div></div>`;
  } else if (s.kind === 'nurse') {
    const wid = Object.keys(snap.shifts).find((k) => snap.shifts[k].some((x) => x.id === me));
    const sh = wid ? snap.shifts[wid].find((x) => x.id === me) : null;
    duty = `<div class="card"><h3>My shift</h3>${wid ? `<div class="row"><div class="t"><b>${esc(cfg.wards.find((w) => w.id === wid).name)}</b><span>Signed on ${hm(sh.signedOnAt)} · Code Blue calls for this ward ring here</span></div><span class="pill p-ON">ON SHIFT</span></div>` : '<div class="muted small">Not signed on to a ward.</div>'}
      <label class="f">Sign on to ward</label><select id="shiftSel">${cfg.wards.map((w) => `<option value="${w.id}" ${w.id === wid ? 'selected' : ''}>${esc(w.name)}</option>`).join('')}</select>
      <button class="big b-ghost" style="padding:9px" data-a="shift">Sign on to this ward</button></div>`;
  } else if (s.kind === 'pharmacy') {
    const reqs = snap.events.filter((e) => e.tasks.some((t) => t.key === 'pharmacy')).reverse();
    duty = `<div class="card"><h3>Crash trolley restock requests</h3>${reqs.length ? reqs.map((e) => { const t = e.tasks.find((x) => x.key === 'pharmacy'); return `<div class="row"><div class="t"><b>${e.id} · ${esc(e.location)}</b><span>${esc(t.detail)}</span></div>${t.status === 'DONE' ? '<span class="pill p-ACK">DONE</span>' : `<button class="pill p-RINGING" data-task="${e.id}">Restocked</button>`}</div>`; }).join('') : '<div class="muted small">No requests. They arrive automatically when a Code Blue is signed and closed.</div>'}</div>`;
  } else {
    duty = `<div class="card"><h3>Ward desk</h3><div class="muted small">Start a Code Blue from any HMIS desktop or ward tablet — tap CODE BLUE, then tap the bed.</div></div>`;
  }
  const act = snap.events.filter((e) => e.status === 'ACTIVE').reverse();
  const done = snap.events.filter((e) => e.status === 'CLOSED').slice(-8).reverse();
  return `<div class="view">
    ${act.length ? `<div class="sec">Active Code Blue</div>${act.map((e) => evRow(e)).join('')}` : `<div class="empty"><div class="ic">🛡️</div><b style="color:var(--txt)">No active Code Blue</b><br><span class="small">Your phone rings — and keeps ringing — when you are needed.</span></div>`}
    ${duty}
    ${s.kind === 'doctor' || s.kind === 'nurse' ? `<div class="card"><h3>🎓 Training</h3><div class="muted small">Run a mock code on CodeBlue OS — a simulated patient and scenario, the real call chain and recorder, clearly marked SIMULATION and never filed to an MRN.</div><button class="big b-ghost" style="padding:9px" data-a="sim">Start a mock code (simulation)</button></div>` : ''}
    ${done.length ? `<div class="sec">Review Previous Records (${snap.events.filter((e) => e.status === 'CLOSED').length})</div>${done.map((e) => evRow(e)).join('')}` : ''}</div>`;
}
const evRow = (e) => `<div class="card" data-ev="${e.id}" style="cursor:pointer;padding:10px 12px"><div class="row" style="padding:0;border:0"><div class="t"><b>${e.sim ? '🎓 ' : ''}${e.id} · ${esc(e.location)}</b><span>${esc(e.patient.name)} · ${hm(e.activatedAt)}${e.status === 'CLOSED' ? ' · ' + esc(e.closure.outcome) : ' · running ' + mmss(sNow() - e.activatedAt)}</span></div>${e.status === 'CLOSED' ? '<span class="pill p-ACK">Review</span>' : '<span class="pill p-RINGING">ACTIVE</span>'}</div></div>`;

// ---------------------------------------------------------------- incoming call (rings until answered)
function callScreen({ ev, l }) {
  const lim = snap.settings.escalationSec * 1000, el = sNow() - l.startedAt;
  if (l.kind === 'ward') {
    return `<div class="call ward"><div class="k">${ev.sim ? '🎓 SIMULATION · ' : ''}CODE BLUE · YOUR WARD</div><h1>Bed ${ev.bed}</h1><div class="sub">${esc(ev.wardName)}</div>
      <div class="ring">🛏️</div>
      <div class="info"><b>Bring the trolley and help at the bed.</b><br>${esc(ev.patient.name)} · MRN •••• ${esc(ev.patient.last4)}<br><span class="muted small">${ev.id} · started ${mmss(sNow() - ev.activatedAt)} ago by ${esc(ev.activatedBy.name)}</span></div>
      <div class="acts"><button class="big b-org" data-ack="${ev.id}">On my way</button></div></div>`;
  }
  const prev = l.level ? ev.legs.find((x) => x.duty === l.duty && x.level === 0) : null;
  if (ui.reasons) {
    return `<div class="call"><div class="k">CAN'T COME</div><h1 style="font-size:22px">Choose a reason</h1><div class="muted small" style="margin:6px 0 10px">The call escalates to the senior on call immediately.</div>
      <div class="reasons">${['Attending another emergency', 'In theatre / procedure', 'Off-site', 'Other'].map((x) => `<button data-cant="${ev.id}" data-r="${esc(x)}">${esc(x)}</button>`).join('')}</div>
      <div class="acts"><button class="big b-ghost" data-a="noreasons">← Back</button></div></div>`;
  }
  return `<div class="call"><div class="k">${ev.sim ? '🎓 SIMULATION · ' : ''}INCOMING CRASH CALL</div><h1>Code Blue</h1><div class="sub">Keeps ringing until you answer</div>
    <div class="ring">📞</div>
    ${l.level ? `<div class="esc">⤴ ESCALATED TO YOU — ${esc(l.dutyLabel)}${prev ? `: ${esc(prev.name)} ${prev.status === 'CANT' ? "can't come" : 'did not answer in ' + snap.settings.escalationSec + ' s'}` : ''}</div>` : ''}
    <div class="info"><b>${esc(l.dutyLabel)}</b> · ${esc(l.number)}<br><span class="muted small">Ringing ${mmss(el)}${l.level === 0 ? ` · escalates to senior in ${Math.max(0, Math.ceil((lim - el) / 1000))} s` : ''}</span>
      <div class="meter"><i style="width:${Math.min(100, (el / lim) * 100)}%"></i></div></div>
    <div class="acts"><button class="big b-blue" data-ack="${ev.id}">Acknowledge</button>${l.level === 0 ? `<button class="big b-ghost" data-a="reasons">Can't come</button>` : ''}</div></div>`;
}

// after acknowledging: the full message
function message(ev) {
  const l = myLegs(ev).find((x) => x.status === 'ACK');
  return `<div class="view"><div class="msg"><div class="k">ACKNOWLEDGED · MESSAGE</div><h2>Bed ${ev.bed}</h2><div class="l">${esc(ev.wardName)}</div>
    <div class="kv"><span>Event</span><b>${ev.id}</b></div><div class="kv"><span>Patient</span><b>${esc(ev.patient.name)}</b></div>
    <div class="kv"><span>MRN</span><b>•••• ${esc(ev.patient.last4)}</b></div><div class="kv"><span>Started</span><b>${hm(ev.activatedAt)} · ${esc(ev.activatedBy.desk)}</b></div>
    ${l ? `<div class="kv"><span>Your role</span><b>${esc(l.kind === 'ward' ? (ev.trolleyBy && ev.trolleyBy.id === me ? 'Bring the crash trolley' : 'Help at the bed') : l.dutyLabel)}</b></div>` : ''}
    <button class="big b-org" data-a="openapp" data-ev="${ev.id}">Open in Code Blue app</button></div>
    <div class="muted small" style="margin-top:10px;text-align:center">Your acknowledgement was stamped at ${l ? mmss(l.ackAt - ev.activatedAt) : '—'} after activation.</div></div>`;
}

// ---------------------------------------------------------------- event (Code Blue app) — the recorder is Dr. Komal's CodeBlue OS (shared with the HMIS web portal: os.js)
const OS = CBOS.make({
  me: () => me, cfg: () => cfg, snap: () => snap, ui, isDoc, acked, ackedCrash, toast, render,
  onFinish: () => { ui.tab = 'close'; render(); }, wide: false,
});
function eventView(ev) {
  const rec = ev.record.recorder;
  const isRec = rec && rec.id === me;
  const canClose = ev.status === 'ACTIVE' && isDoc() && (ackedCrash(ev) || isRec);
  if (ui.tab === 'close' && !canClose) ui.tab = 'record';
  const tag = ev.status === 'CLOSED' ? 'CLOSED' : isRec ? 'REC' : 'VIEW ONLY';
  const tabs = [['record', ev.status === 'CLOSED' ? '📋' : '⏱️', ev.status === 'CLOSED' ? 'Record' : 'Live code'], ['team', '👥', 'Team'], ...(canClose ? [['close', '✍️', 'Finish']] : []), ['home', '🏠', 'Home']];
  let content;
  if (ui.tab === 'team') content = vTeam(ev);
  else if (ui.tab === 'close') content = vClose(ev);
  else if (ev.status === 'CLOSED') content = vSummary(ev);
  else content = (acked(ev) && !ev.arrivals[me] ? `<button class="big b-blue" style="margin:0 0 8px" data-arrive="${ev.id}">📍 Arrived at bedside</button>` : '') + OS.screen(ev);
  // rhythm stays one tap away on the Team and Finish tabs too
  if (ev.status === 'ACTIVE' && isRec && ui.tab !== 'record') content = `<div class="osx">${OS.rhythmBar(ev)}</div>` + content;
  return `<div class="strip ${ev.status === 'CLOSED' ? 'closed' : isRec ? '' : 'vo'}"><span>${ev.sim ? '🎓 SIM · ' : ''}Code Blue app · ${ev.id}</span><span>Bed ${ev.bed}</span><span class="tag">${tag}</span></div>
    <div class="view">${content}</div>
    <nav class="tabs">${tabs.map(([k, i, t]) => `<button data-tab="${k}" class="${ui.tab === k ? 'on' : ''}"><span class="i">${i}</span>${t}</button>`).join('')}</nav>`;
}
function vTeam(ev) {
  const ackStaff = [...new Set(ev.legs.filter((l) => l.status === 'ACK').map((l) => l.staffId))];
  const arr = Object.keys(ev.arrivals).length;
  const legRow = (l) => `<div class="row"><span class="av">${ini(l.name)}</span><div class="t"><b>${esc(l.name)}${l.staffId === me ? ' · you' : ''}</b><span>${esc(l.dutyLabel)}${l.level ? ' · backup' : ''}${ev.arrivals[l.staffId] ? ` · 📍 at bed ${mmss(ev.arrivals[l.staffId] - ev.activatedAt)}` : ''}</span></div>
    <div style="text-align:right"><span class="pill p-${l.status}">${CB.status(l)}</span><div class="small muted" style="margin-top:3px">${l.ackAt ? mmss(l.ackAt - ev.activatedAt) : l.declinedAt ? mmss(l.declinedAt - ev.activatedAt) : l.status === 'RINGING' ? mmss(sNow() - l.startedAt) : ''}</div></div></div>`;
  return `<div class="arrived"><div><div class="small muted">ARRIVED AT BED ${ev.bed}</div><b>${arr} of ${Math.max(arr, ackStaff.length)}</b></div><div class="small muted" style="text-align:right">${ev.legs.filter((l) => l.status === 'RINGING').length} still ringing<br>${ev.legs.filter((l) => l.level).length} escalation(s)</div></div>
    <div class="sec">Ward</div><div class="card">${ev.legs.filter((l) => l.kind === 'ward').map(legRow).join('')}
      ${ev.channels.map((c) => `<div class="row"><div class="t"><b>${esc(c.label)}</b><span>${esc(c.detail)}</span></div><span class="pill p-ACK">${esc(c.status)}</span></div>`).join('')}</div>
    <div class="sec">Crash calls</div><div class="card">${ev.legs.filter((l) => l.kind === 'crash').map(legRow).join('')}</div>
    <div class="sec">Timeline</div><div class="card log">${[...ev.timeline].reverse().filter((t) => t.type !== 'entry').map((t) => `<div class="e"><span>${esc(t.text)}</span><b>${mmss(t.at - ev.activatedAt)}</b></div>`).join('')}</div>`;
}
function vClose(ev) {
  const r = ev.record, term = r.terminated;
  const outcome0 = r.roscAt ? 'ROSC achieved > 20 min' : term ? (/DNR/i.test(term.reason) ? 'DNR identified' : /futil/i.test(term.reason) ? 'Futility' : 'Dead, no ROSC') : '';
  const f = ui.form[ev.id] = ui.form[ev.id] || { checkName: false, checkBed: false, checkMrn: false, family: false, debrief: false, seal: '', nursePresent: '', outcome: outcome0, destination: r.roscAt ? 'ICU/HDU' : term ? 'Mortuary' : '', cause: '', witnessed: 'Yes', err: '' };
  if (!f.outcome && outcome0) { f.outcome = outcome0; f.destination = f.destination || (r.roscAt ? 'ICU/HDU' : 'Mortuary'); }
  const isHolder = (ev.leader && ev.leader.id === me) || (r.recorder && r.recorder.id === me);
  const nurses = [...new Set([...ev.legs.filter((l) => l.kind === 'ward').map((l) => l.staffId)])];
  const ck = (k, label, extra) => `<label class="chk ${f[k] ? '' : 'dim'}"><span>${label}</span>${extra || ''}<input type="checkbox" data-f="${k}" ${f[k] ? 'checked' : ''}></label>`;
  if (!isHolder) return `<div class="viewonly"><div class="k">FINISH RECORD</div>Only the code leader holding the record signs and closes.<br><button class="big b-org" data-take="${ev.id}">Take over as code leader</button></div>`;
  return `<div class="strip" style="border-radius:10px 10px 0 0"><span>Finish record · ${ev.id}</span><span class="tag">${esc(meS().name)}</span></div>
    <div class="card" style="border-radius:0 0 12px 12px">
    <div class="small muted" style="margin-bottom:6px">${r.entries.length} entries · ${r.shocks} shocks · ${r.epi} epi${term ? ` · TOD ${esc(term.tod)}` : ''}${r.roscAt ? ` · ROSC at ${mmss(r.roscAt - ev.activatedAt)}` : ''}</div>
    ${ck('checkName', `Patient name: <b>${esc(ev.patient.name)}</b>`)}
    ${ck('checkBed', `Bed ${ev.bed}, ${esc(ev.wardShort)}`)}
    ${ck('checkMrn', `MRN •••• ${esc(ev.patient.last4)}`)}
    <div class="chk"><span>Leader: ${esc(meS().name)} · ${esc(meS().emp)}</span><span class="from">from log-in</span></div>
    <label class="f">Nurse present</label><select data-f="nursePresent"><option value="">Select…</option>${nurses.map((id) => `<option value="${id}" ${f.nursePresent === id ? 'selected' : ''}>${esc(S(id).name)}</option>`).join('')}</select>
    ${ck('family', 'Family updated')}
    ${ck('debrief', 'Debrief done')}
    <label class="f">Trolley checkout + seal no.</label><input type="text" data-f="seal" placeholder="e.g. SEAL-48213" value="${esc(f.seal)}">
    <label class="f">Reason CPR stopped / outcome</label><select data-f="outcome"><option value="">Select…</option>${cfg.outcomes.map((o) => `<option ${f.outcome === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>
    <label class="f">Post-arrest destination</label><select data-f="destination"><option value="">Select…</option>${cfg.destinations.map((o) => `<option ${f.destination === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>
    <label class="f">Precipitating cause (optional)</label><input type="text" data-f="cause" value="${esc(f.cause)}" placeholder="e.g. Acute MI with VF">
    <label class="f">Notes (optional — added to the EMR note)</label><textarea data-f="notes" rows="3" placeholder="e.g. Family informed by Dr A. Khan; transferred to ICU on ventilator">${esc(f.notes || '')}</textarea>
    ${f.err ? `<div class="err">${esc(f.err)}</div>` : ''}
    <button class="big b-org" data-close="${ev.id}">Sign, save &amp; lock record</button>
    <div class="small muted" style="margin-top:8px">Saves the Code Blue Record (clinical report, analytics, EMR note), files the HMIS Code Blue Form to the MRN and locks it. Pharmacy gets the trolley list and seal number for restock.</div></div>`;
}
function vSummary(ev) {
  const rt = ui.rrTab || 'clinical';
  return `<div class="card" style="text-align:center"><div style="font-size:34px">✅</div><b style="font-size:16px">Record saved · FINAL — LOCKED</b><div class="muted small">${esc(ev.closure.outcome)} · signed by ${esc(ev.closure.by.name)} at ${hm(ev.closedAt)}</div></div>
    <div class="rrwrap">${CB.recordView(ev, rt, { amend: isDoc() })}</div>
    <div class="sec">After closing — automatic</div><div class="card">${ev.tasks.map((t) => `<div class="task"><span class="s ${t.status}">${t.status}</span><div><b>${esc(t.label)}</b><div class="muted small">${esc(t.detail)}</div></div></div>`).join('')}</div>`;
}


// ---------------------------------------------------------------- events
$.addEventListener('click', async (e) => {
  CB.unlock();
  const evc = current();
  if (evc && evc.status === 'CLOSED' && CB.recordClick(e, evc, (tab, msg) => { if (tab) ui.rrTab = tab; if (msg) toast(msg); else render(); }, me)) return;
  if (evc && evc.status === 'ACTIVE' && ui.tab !== 'close' && ui.tab !== 'team' && await OS.click(e, evc)) return;
  if (evc && ui.sheet === 'team' && await OS.click(e, evc)) return;
  if (evc && evc.status === 'ACTIVE' && (e.target.closest('[data-rbar],[data-rearrest]') || (ui.sheet === 'rearrest' && e.target.closest('.osx-sheet'))) && await OS.click(e, evc)) return;
  const t = e.target.closest('[data-login],[data-a],[data-ev],[data-tab],[data-ack],[data-cant],[data-arrive],[data-close],[data-duty],[data-task],[data-sheet],[data-take]');
  if (!t || t.disabled) return;
  const d = t.dataset;
  if (d.login) { me = d.login; if (!EMBED) localStorage.setItem('cbj_user', me); ui.sel = null; ui.home = false; render(); return; }
  if (d.a === 'switch') { me = null; localStorage.removeItem('cbj_user'); render(); return; }
  if (d.a === 'reasons') { ui.reasons = true; render(); return; }
  if (d.a === 'noreasons') { ui.reasons = false; render(); return; }
  if (d.a === 'closesheet') { if (t === e.target.closest('.sheet') && e.target.closest('.in')) return; ui.sheet = null; render(); return; }
  if (d.a === 'openapp') { delete ui.showMsg[d.ev]; ui.tab = 'record'; render(); return; }
  if (d.a === 'shift') { await act('/api/shift', { wardId: document.getElementById('shiftSel').value }, 'Signed on to ward shift'); return; }
  if (d.a === 'sim') {
    const wid = Object.keys(snap.shifts).find((k) => snap.shifts[k].some((x) => x.id === me)) || snap.settings.hmisDesk;
    const busy = new Set(snap.events.filter((x) => x.status === 'ACTIVE' && x.wardId === wid).map((x) => x.bed));
    const bed = [4, 6, 2, 7, 1, 3, 5, 8].find((b) => !busy.has(b)) || 1;
    try { const r = await post('/api/events', { wardId: wid, bed, by: me, sim: true }); ui.sel = r.id; ui.home = false; ui.tab = 'record'; toast('Mock code started — simulation'); setTimeout(() => { const x = snap.events.find((y) => y.id === r.id); if (x) CBOS.dispatch(x); }, 600); }
    catch (x) { toast('⚠ ' + x.message); }
    return;
  }
  if (d.tab) { if (d.tab === 'home') { ui.sel = null; ui.home = true; ui.tab = 'record'; } else ui.tab = d.tab; ui.sheet = null; render(); return; }
  if (d.ev && !d.a) { ui.sel = d.ev; ui.home = false; ui.tab = 'record'; ui.rrTab = 'clinical'; render(); return; }
  if (d.ack) { ui.sel = d.ack; ui.home = false; ui.showMsg[d.ack] = true; await act(`/api/events/${d.ack}/ack`, {}); CB.play('ok'); return; }
  if (d.cant) { ui.reasons = false; await act(`/api/events/${d.cant}/cantcome`, { reason: d.r }, 'Escalated to the senior on call'); return; }
  if (d.arrive) { await act(`/api/events/${d.arrive}/arrive`, {}, 'Arrival at bedside recorded'); return; }
  if (d.take) { ui.tab = 'record'; await act(`/api/events/${d.take}/takeover`, {}, 'Record transferred to you — you are code leader'); return; }
  if (d.sheet) { ui.sheet = d.sheet; render(); return; }
  if (d.duty) { await act('/api/duty', { duty: d.duty, slot: d.slot, action: d.act }, d.act === 'on' ? 'Signed on — crash calls for this duty now reach you' : 'Signed off'); return; }
  if (d.task) { try { await post(`/api/events/${d.task}/task/pharmacy`, { by: me }); toast('Trolley restocked and resealed'); } catch (x) { toast('⚠ ' + x.message); } return; }
  if (d.close) {
    const f = ui.form[d.close];
    try { await post(`/api/events/${d.close}/close`, { staffId: me, ...f, reason: 'Cardiac Arrest' }); f.err = ''; ui.sel = d.close; ui.home = false; ui.tab = 'record'; ui.rrTab = 'clinical'; CB.play('ok'); toast('Record saved · FINAL — LOCKED · filed to HMIS'); }
    catch (x) { f.err = x.message; render(); }
  }
});
$.addEventListener('change', (e) => {
  const k = e.target.dataset.f; if (!k) return;
  const ev = current(); if (!ev) return;
  const f = ui.form[ev.id]; f[k] = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
  if (e.target.type === 'checkbox') { e.target.blur(); render(); }
});
$.addEventListener('input', (e) => {
  if (OS.input(e)) return;
  const k = e.target.dataset.f; const ev = current(); if (k && ev && ui.form[ev.id] && (e.target.type === 'text' || e.target.tagName === 'TEXTAREA')) ui.form[ev.id][k] = e.target.value;
});
$.addEventListener('focusout', () => setTimeout(render, 0));

setInterval(() => {
  const ev = current();
  const changed = OS.tick(ev, ui.tab === 'record');
  if (snap && me && (!ui.sheet || changed)) render();
}, 1000);
setInterval(() => OS.metroBeat(current()), 545);

(async () => {
  cfg = await CB.api('GET', '/api/config');
  CB.live((s) => { snap = s; checkAlerts(); render(); }, (o) => { if (online !== o) { online = o; render(); } });
  render();
})();
