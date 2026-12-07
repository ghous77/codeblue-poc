// Shared client helpers: API, live stream (SSE) with server-clock offset, alarm sounds, ward-speaker announcement.
'use strict';
const CB = (() => {
  const qs = new URLSearchParams(location.search);
  let offset = 0;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const sNow = () => Date.now() + offset;
  const mmss = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
  const clock = (t) => (t ? new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '');
  const hm = (t) => (t ? new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '');
  const dt = (t) => (t ? new Date(t).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true }) : '');
  const cprMs = (r) => r.cpr.accumMs + (r.cpr.running ? sNow() - r.cpr.since : 0);

  async function api(method, path, body) {
    const r = await fetch(path, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || 'Request failed');
    return j;
  }
  const post = (p, b) => api('POST', p, b || {});

  // One live stream per browser window: an embedding page (the combined view) opens the stream once and
  // shares it with its iframes. Browsers allow only ~6 open connections per host, so 8 streams would stall.
  function hub() {
    const subs = []; let last = null, lastOk = false, hoff = 0;
    const emit = () => { for (const s of [...subs]) { try { if (s.win && !s.win.frameElement && s.win !== window) { subs.splice(subs.indexOf(s), 1); continue; } s.fn(last, lastOk, hoff); } catch { subs.splice(subs.indexOf(s), 1); } } };
    window.CBHub = { subscribe(fn, win) { subs.push({ fn, win }); if (last) fn(last, lastOk, hoff); } };
    const es = new EventSource('/api/stream');
    es.onmessage = (m) => { last = JSON.parse(m.data); hoff = last.serverTime - Date.now(); lastOk = true; emit(); };
    es.onerror = () => { lastOk = false; emit(); };
  }
  function live(onSnap, onStatus) {
    let h = null; try { if (window.parent !== window && window.parent.CBHub) h = window.parent.CBHub; } catch {}
    if (!h && window.CBHub) h = window.CBHub;
    if (h) { h.subscribe((s, ok, off) => { offset = off; if (s) onSnap(s); onStatus && onStatus(ok); }, window); return () => {}; }
    let es;
    const open = () => {
      es = new EventSource('/api/stream');
      es.onmessage = (m) => { const s = JSON.parse(m.data); offset = s.serverTime - Date.now(); onSnap(s); onStatus && onStatus(true); };
      es.onerror = () => { onStatus && onStatus(false); };
    };
    open();
    return () => es && es.close();
  }

  // ---------------------------------------------------------------- sound (WebAudio, no files)
  let actx = null, muted = false;
  function unlock() {
    if (!actx) try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
    if (actx.state === 'suspended') actx.resume().catch(() => {});
  }
  ['pointerdown', 'keydown', 'touchstart'].forEach((t) => addEventListener(t, unlock, { capture: true }));
  const audible = () => !muted && actx && actx.state === 'running';
  function tone(freq, start, dur, vol, type) {
    const o = actx.createOscillator(), g = actx.createGain();
    o.type = type || 'square'; o.frequency.setValueAtTime(freq, start);
    g.gain.setValueAtTime(0.0001, start); g.gain.exponentialRampToValueAtTime(vol, start + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    o.connect(g).connect(actx.destination); o.start(start); o.stop(start + dur + 0.02);
  }
  const SOUNDS = {
    // crash call: urgent hi-lo hospital alarm, 6 pulses
    crash() { const t = actx.currentTime; for (let i = 0; i < 6; i++) tone(i % 2 ? 784 : 1046, t + i * 0.19, 0.17, 0.22, 'square'); },
    // ward call: three-beep
    ward() { const t = actx.currentTime; [0, 0.25, 0.5].forEach((d) => tone(988, t + d, 0.2, 0.2, 'square')); },
    // escalation: descending warning
    escalation() { const t = actx.currentTime; [1318, 1046, 784, 1318, 1046, 784].forEach((f, i) => tone(f, t + i * 0.13, 0.12, 0.2, 'sawtooth')); },
    ok() { const t = actx.currentTime; tone(880, t, 0.1, 0.12, 'sine'); tone(1320, t + 0.11, 0.16, 0.12, 'sine'); },
    tick() { const t = actx.currentTime; tone(1500, t, 0.05, 0.08, 'sine'); },
    prompt() { const t = actx.currentTime; tone(660, t, 0.18, 0.15, 'triangle'); tone(990, t + 0.2, 0.25, 0.15, 'triangle'); },
  };
  function play(name) { unlock(); if (audible() && SOUNDS[name]) SOUNDS[name](); }
  let lastSpeak = 0;
  function announce(text, times) {
    if (muted || !('speechSynthesis' in window)) return;
    if (Date.now() - lastSpeak < 1500) return; lastSpeak = Date.now();
    speechSynthesis.cancel();
    for (let i = 0; i < (times || 3); i++) { const u = new SpeechSynthesisUtterance(text); u.rate = 0.95; u.pitch = 1; u.lang = 'en-GB'; speechSynthesis.speak(u); }
  }
  const setMuted = (m) => { muted = m; if (m && 'speechSynthesis' in window) speechSynthesis.cancel(); };
  const isMuted = () => muted;
  const soundReady = () => !!actx && actx.state === 'running';

  // ---------------------------------------------------------------- Code Blue Record (Dr. Komal's record review): Clinical Report · Analytics (Debrief) · EMR Note
  const RR_CSS = `.rr{background:#fff;color:#111827;border-radius:12px;padding:16px;font-family:"Segoe UI",system-ui,sans-serif;font-size:12.5px}
  .rr h2{margin:0;font-size:20px}.rr .gen{color:#6b7280;font-size:11px}.rr .hd{display:flex;align-items:flex-start;gap:8px;border-bottom:1px solid #e5e7eb;padding-bottom:8px}
  .rr .hd .sp{flex:1}.rr button{font:inherit;cursor:pointer;border:0;border-radius:16px;padding:5px 11px;font-size:11px;font-weight:700}
  .rr .pr{background:#111827;color:#fff}.rr .tabs2{display:flex;gap:16px;border-bottom:1px solid #e5e7eb;margin:8px 0 10px}
  .rr .tabs2 a{padding:6px 0;cursor:pointer;color:#6b7280;font-weight:600}.rr .tabs2 a.on{color:#1d4ed8;border-bottom:2px solid #1d4ed8}
  .rr .lock{display:flex;gap:8px;align-items:center;background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;padding:7px 10px;margin-bottom:8px;flex-wrap:wrap}
  .rr .lock b{font-size:10.5px;background:#111827;color:#fff;border-radius:4px;padding:2px 6px}.rr .ok{color:#15803d;font-weight:700}
  .rr .grid2{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:10px}.rr .box{border:1px solid #d1d5db;border-radius:6px;padding:8px 10px}
  .rr .box h4{margin:0 0 5px;font-size:10px;color:#6b7280;letter-spacing:.8px}.rr .kv{display:flex;gap:8px;padding:1px 0}.rr .kv span{color:#6b7280;min-width:64px}
  .rr table{width:100%;border-collapse:collapse;font-size:11.5px}.rr th{text-align:left;background:#f3f4f6;padding:5px;border:1px solid #e5e7eb}.rr td{padding:5px;border:1px solid #e5e7eb}
  .rr td.cat{color:#6b7280;font-size:9.5px;font-weight:700;letter-spacing:.5px}.rr td.t{font-family:Consolas,monospace;color:#6b7280}
  .rr .mets{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}.rr .met{border:1px solid #e5e7eb;border-radius:8px;padding:8px;background:#f9fafb}
  .rr .met small{display:block;font-size:9.5px;color:#6b7280;font-weight:700;letter-spacing:.6px}.rr .met b{font-family:Consolas,monospace;font-size:19px}.rr .met i{display:block;font-style:normal;font-size:10px;color:#6b7280}
  .rr .met.g{background:#f0fdf4;border-color:#86efac}.rr .met.g b{color:#15803d}.rr .met.r{background:#fef2f2;border-color:#fca5a5}.rr .met.r b{color:#b91c1c}
  .rr pre{background:#0f172a;color:#e2e8f0;border-radius:8px;padding:10px;white-space:pre-wrap;font-size:11.5px;max-height:340px;overflow:auto}
  .rr .chk2{border:1px solid #e5e7eb;border-radius:8px;padding:6px 8px;margin:-4px 0 10px;font-size:12px;display:flex;flex-wrap:wrap;gap:6px;align-items:center}.rr .chk2 .st.g{color:#15803d;font-weight:700}.rr .chk2 .st.r{color:#b91c1c;font-weight:700}.rr .pr.sm{padding:4px 8px;font-size:11px}
  .rr .note{color:#6b7280;font-size:10.5px;margin-top:6px}.rr .am{border:1px solid #fdba74;background:#fff7ed;border-radius:8px;padding:8px;margin-top:8px}
  .rr textarea{width:100%;min-height:54px;border:1px solid #d1d5db;border-radius:6px;padding:6px;font:inherit;margin-top:6px}
  @media (max-width:520px){.rr .grid2{grid-template-columns:1fr}.rr .mets{grid-template-columns:1fr 1fr}}`;
  function rrCss() { if (!document.getElementById('rrcss')) { const s = document.createElement('style'); s.id = 'rrcss'; s.textContent = RR_CSS; document.head.appendChild(s); } }
  const ms = (v) => (v == null ? '—' : mmss(v));
  const checks = {};
  // Debrief — her prototype asks an AI service for "ACLS protocol adherence + three actionable points"; here rule-based and offline
  function debrief(ev) {
    const r = ev.record, a = ev.analytics || {}, good = [], gaps = [], pts = [];
    const shockable = r.initialRhythm === 'VF/VT' || r.shocks > 0;
    if (a.cprFraction != null) (a.cprFraction >= 80 ? good : gaps).push(`CPR fraction ${a.cprFraction}% (target ≥ 80%)`);
    if (shockable && a.timeToFirstShockMs != null) (a.timeToFirstShockMs < 120000 ? good : gaps).push(`first shock at ${mmss(a.timeToFirstShockMs)} (target < 2 min)`);
    if (!shockable && r.initialRhythm) (a.timeToFirstEpiMs != null && a.timeToFirstEpiMs < 300000 ? good : gaps).push(`first epinephrine at ${ms(a.timeToFirstEpiMs)} for a non-shockable rhythm (give ASAP)`);
    if (a.avgEpiIntervalMs != null) (a.avgEpiIntervalMs >= 180000 && a.avgEpiIntervalMs <= 300000 ? good : gaps).push(`average epinephrine interval ${mmss(a.avgEpiIntervalMs)} (target 3–5 min)`);
    if (r.shocks >= 3) (r.amio ? good : gaps).push(r.amio ? 'amiodarone given for refractory VF' : 'no amiodarone after 3 shocks (refractory VF)');
    (r.etco2At ? good : gaps).push(r.etco2At ? `capnography started at ${ms(a.timeToCapnographyMs)}` : 'no capnography (EtCO₂) documented');
    (r.entries.some((e) => e.type === 'airway') ? good : gaps).push(r.entries.some((e) => e.type === 'airway') ? 'advanced airway documented' : 'no advanced airway documented');
    if (!r.entries.some((e) => e.type === 'ht') && !r.roscAt) gaps.push("no H's & T's documented as considered");
    if (a.handsOffMs > 60000) pts.push(`Cut hands-off time (${mmss(a.handsOffMs)} total): pre-charge the defibrillator during compressions and keep pulse checks under 10 s.`);
    if (gaps.some((g) => /epinephrine interval|first epinephrine/.test(g))) pts.push('Assign one person to drug timing — use the EPINEPHRINE timer on the live-code screen and give epi every 3–5 min.');
    if (!r.etco2At) pts.push('Attach waveform capnography early — it confirms tube position and guides CPR quality and ROSC.');
    if (gaps.some((g) => /amiodarone/.test(g))) pts.push('After the 3rd shock for VF/pVT give amiodarone 300 mg — follow the REFRACTORY VF prompt.');
    if (r.handovers.length) pts.push(`Record handed over ${r.handovers.length} time(s) — brief the incoming leader aloud (rhythm, shocks, drugs, time) at each handover.`);
    pts.push('Hold a 10-minute hot debrief: what went well, what to change, and any equipment or staffing issue.');
    pts.push('Check the crash trolley restock and seal before the next shift.');
    return { good, gaps, pts: pts.slice(0, 3) };
  }
  function recordView(ev, tab, opts) {
    rrCss(); opts = opts || {};
    const r = ev.record, a = ev.analytics || {}, d = ev.details || {}, t0 = ev.activatedAt;
    const cat = (e) => e.category || (e.type === 'cpr_start' ? 'SYSTEM' : '');
    let body = '';
    if (tab === 'analytics') {
      const m = (k, v, note, good) => `<div class="met ${good === true ? 'g' : good === false ? 'r' : ''}"><small>${k}</small><b>${v}</b><i>${note}</i></div>`;
      body = `<h4 style="margin:0 0 8px">📊 Resuscitation Quality Metrics</h4><div class="mets">
        ${m('CPR FRACTION', (a.cprFraction ?? '—') + '%', 'Target ≥ 80%', a.cprFraction == null ? null : a.cprFraction >= 80)}
        ${m('HANDS-OFF / NO-FLOW', ms(a.handsOffMs), 'Lower is better')}
        ${m('TOTAL CPR TIME', ms(a.totalCprMs), 'of ' + ms(a.totalMs) + ' total')}
        ${m('TIME TO 1ST SHOCK', ms(a.timeToFirstShockMs), 'Shockable: target < 2 min', a.timeToFirstShockMs == null ? null : a.timeToFirstShockMs < 120000)}
        ${m('TIME TO 1ST EPI', ms(a.timeToFirstEpiMs), 'Non-shockable: ASAP')}
        ${m('AVG EPI INTERVAL', ms(a.avgEpiIntervalMs), 'Target 3–5 min', a.avgEpiIntervalMs == null ? null : a.avgEpiIntervalMs >= 180000 && a.avgEpiIntervalMs <= 300000)}
        ${m('TIME TO CAPNOGRAPHY', ms(a.timeToCapnographyMs), 'EtCO₂ monitoring started')}
        ${m('FIRST CRASH ACK', ms(opts.kpi && opts.kpi.firstAckSec != null ? opts.kpi.firstAckSec * 1000 : (ev.legs.filter((l) => l.kind === 'crash' && l.ackAt).map((l) => l.ackAt - t0).sort((x, y) => x - y)[0])), 'Crash call acknowledged')}
        ${m('ESCALATIONS', ev.legs.filter((l) => l.level).length, 'No answer / can\'t come')}</div>
        ${(() => { const d = debrief(ev); return `<div class="box" style="margin-top:10px"><h4>✦ DEBRIEF — ACLS PROTOCOL ADHERENCE</h4>
          ${d.good.length ? `<div style="color:#15803d">✓ ${d.good.map(esc).join(' · ')}</div>` : ''}${d.gaps.length ? `<div style="color:#b91c1c;margin-top:3px">△ ${d.gaps.map(esc).join(' · ')}</div>` : ''}
          <b style="display:block;margin-top:6px">Three actionable points for the team</b><ol style="margin:4px 0 0 18px;padding:0">${d.pts.map((p) => `<li>${esc(p)}</li>`).join('')}</ol>
          <div class="note">Generated from the record by fixed rules, offline — no patient identifiers are sent anywhere. Discuss with the team; it does not replace clinical judgement.</div></div>`; })()}
        <div class="note">CPR fraction is estimated from documented pulse-check pauses only. Peri-shock pauses and any unlogged interruptions are not captured, so this is an approximation — not a defibrillator-derived value.</div>`;
    } else if (tab === 'emr') {
      body = `<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px"><b>EMR note</b><button class="pr" data-rr="copy">Copy note</button></div><pre id="emrtext">${esc(ev.emrNote || '')}</pre>
        <div class="note">Already filed to the patient's MRN in HMIS (Code Blue Form) — copy or print only if another chart needs it.</div>`;
    } else {
      body = `<div class="grid2"><div class="box"><h4>PATIENT DETAILS</h4><div class="kv"><span>Name:</span><b>${esc(ev.patient.name)}</b></div><div class="kv"><span>MRN:</span>${esc(ev.patient.mrn)}</div><div class="kv"><span>Loc:</span>${esc((d.unit ? d.unit + ' · ' : '') + ev.wardName)} / Bed ${ev.bed}</div>${ev.sim ? '<div class="kv"><span>Type:</span><b style="color:#7c3aed">SIMULATION — training, not filed to an MRN</b></div>' : ''}${ev.priorEventCode ? `<div class="kv"><span>Previous arrest:</span>${esc(ev.priorEventCode)}</div>` : ''}</div>
        <div class="box"><h4>EVENT STATS</h4><div class="kv"><span>Event:</span><code>${ev.id}</code></div><div class="kv"><span>Date:</span>${new Date(t0).toLocaleDateString('en-GB')}</div><div class="kv"><span>Duration:</span>${mmss((ev.closedAt || sNow()) - t0 + r.catchupMs)}</div><div class="kv"><span>Shocks:</span>${r.shocks} · Epi ${r.epi}</div><div class="kv"><span>Outcome:</span>${esc(ev.closure ? ev.closure.outcome : '—')}${r.terminated ? ` · TOD ${esc(r.terminated.tod)}` : ''}</div></div></div>
        <div class="box" style="margin-bottom:10px"><h4>TEAM</h4><div class="kv"><span>Leader:</span>${esc(d.teamLeader || (ev.leader ? ev.leader.name : '—'))}</div><div class="kv"><span>Nursing lead:</span>${esc(d.nursingLead || (ev.hmisForm ? ev.hmisForm.nursePresent : '—'))}</div><div class="kv"><span>Airway MD:</span>${esc(d.airwayMd || '—')}</div><div class="kv"><span>Recorder:</span>${esc(r.handovers.length && r.handovers[0].from ? r.handovers[0].from : r.recorder ? r.recorder.name : '—')}${r.handovers.map((h) => ` → ${esc(h.to)} (${h.elapsed})`).join('')}</div></div>
        ${ev.closure && ev.closure.notes ? `<div class="box" style="margin-bottom:10px"><h4>NOTES</h4>${esc(ev.closure.notes)}</div>` : ''}
        <b>Chronological Event Log</b><table style="margin-top:5px"><tr><th>Time</th><th>Category</th><th>Action</th><th>By</th></tr>
        ${[...r.entries].reverse().map((e) => `<tr><td class="t">${mmss(e.at - t0)}</td><td class="cat">${esc(cat(e))}</td><td>${esc(e.label)}</td><td>${esc(e.by ? e.by.name : '')}</td></tr>`).join('')}</table>`;
    }
    const sig = ev.hmisForm ? ev.hmisForm.signature : '';
    return `<div class="rr"><div class="hd"><div><h2>Code Blue Record</h2><div class="gen">Code Blue · Adult ACLS · recorder based on Dr. Komal's CodeBlue OS</div></div><div class="sp"></div><button class="pr" data-rr="print">🖨 PRINT PDF</button></div>
      <div class="tabs2">${[['clinical', 'Clinical Report'], ['analytics', 'Analytics (Debrief)'], ['emr', 'EMR Note']].map(([k, l]) => `<a data-rrtab="${k}" class="${tab === k ? 'on' : ''}">${l}</a>`).join('')}</div>
      ${ev.status === 'CLOSED' ? `<div class="lock">🔒 <b>FINAL — LOCKED</b><span>Filed to HMIS by ${esc(ev.closure.by.name)} · ${dt(ev.closedAt)}</span><span class="ok">Signature ${esc(sig)} · audit chain sealed</span></div>
        <div class="chk2"><b>Change-detection:</b> <span class="st ${checks[ev.id] ? (checks[ev.id].status === 'No changes detected' ? 'g' : 'r') : ''}">${checks[ev.id] ? esc(checks[ev.id].status) + ' — ' + esc(checks[ev.id].message) : 'Awaiting Check'}</span> <button class="pr sm" data-rr="check">Run Check</button>
          <button class="pr sm" style="background:#0d6e3f" data-rr="newcode">↻ New code — same patient</button></div>` : ''}
      ${body}
      ${ev.status === 'CLOSED' ? `<div class="am"><b>Record status</b> — this record cannot be edited. If something needs correcting, the ERC appends a dated addendum after a written request; the original entry is never overwritten.
        ${(ev.amendments || []).map((x) => `<div style="margin-top:5px">📝 ${dt(x.at)} · ${esc(x.by)}: ${esc(x.text)} <b style="color:#c2410c">${x.status}</b></div>`).join('')}
        ${opts.amend ? `<textarea id="amendText" placeholder="What needs to be corrected, and why (do not include MRN or name)"></textarea><button class="pr" style="background:#c2410c;margin-top:6px" data-rr="amend">Request amendment (ERC)</button> <button class="pr" style="background:#6b7280;margin-top:6px" data-rr="amendform">🖨 Print amendment form</button>` : ''}</div>` : ''}</div>`;
  }
  function printAmend(ev) {
    const w = window.open('', '_blank'); if (!w) return;
    const txt = ['AMENDMENT REQUEST — CodeBlue OS resuscitation record', '', `Event code:    ${ev.id}`, `Encounter:     ${ev.wardName} / Bed ${ev.bed} · MRN ${ev.patient.mrn}`, `Finalised at:  ${dt(ev.closedAt)} by ${ev.closure.by.name}`, `Integrity ref: ${ev.hmisForm ? ev.hmisForm.signature : '—'}`, '',
      'Entry to be corrected (time / action as recorded):', '______________________________________________________________', '', 'Correct information and reason:', '______________________________________________________________', '______________________________________________________________', '',
      'Requested by: ____________________   Designation: __________________   Date / time: ____________', '', 'ERC decision:  Approved / Declined     Signature: ____________________   Date: ____________', '', 'The original record is never overwritten — an approved amendment is appended as a dated addendum.'].join('\n');
    w.document.write(`<html><head><title>Amendment request ${ev.id}</title></head><body style="font-family:Consolas,monospace;margin:30px"><pre style="font-size:13px;white-space:pre-wrap">${esc(txt)}</pre></body></html>`);
    w.document.close(); setTimeout(() => w.print(), 300);
  }
  function printRecord(ev) {
    const w = window.open('', '_blank'); if (!w) return;
    w.document.write(`<html><head><title>Code Blue Record ${ev.id}</title><style>${RR_CSS} body{margin:20px} button,.tabs2{display:none} pre{background:#fff;color:#000;border:1px solid #ccc;max-height:none}</style></head><body>${recordView(ev, 'clinical')}${recordView(ev, 'analytics')}<div class="rr"><pre>${esc(ev.emrNote || '')}</pre></div></body></html>`);
    w.document.close(); setTimeout(() => w.print(), 300);
  }
  // shared click handling for record views (copy / print / tabs / amend) — each page passes its own callbacks
  function recordClick(e, ev, set, by) {
    const t = e.target.closest('[data-rr],[data-rrtab]'); if (!t || !ev) return false;
    if (t.dataset.rrtab) { set(t.dataset.rrtab); return true; }
    if (t.dataset.rr === 'print') printRecord(ev);
    if (t.dataset.rr === 'copy') { const txt = ev.emrNote || ''; (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).then(() => set(null, 'EMR note copied'), () => set(null, 'Copy failed — select the text manually')); }
    if (t.dataset.rr === 'check') { api('GET', `/api/events/${ev.id}/verify`).then((x) => { checks[ev.id] = x; set(null, x.status); }, (x) => set(null, x.message)); }
    if (t.dataset.rr === 'newcode') { if (ev.sim) { set(null, 'Simulation — start a new mock code instead'); return true; } post('/api/events', { wardId: ev.wardId, bed: ev.bed, by, prior: ev.id }).then((x) => set(null, `New code started for the same patient — ${x.id} (previous arrest ${ev.id})`), (x) => set(null, x.message)); }
    if (t.dataset.rr === 'amendform') printAmend(ev);
    if (t.dataset.rr === 'amend') { const v = (document.getElementById('amendText') || {}).value; post(`/api/events/${ev.id}/amend`, { by, text: v }).then(() => set(null, 'Amendment request sent to the ERC'), (x) => set(null, x.message)); }
    return true;
  }

  // keep every scrollable area where the user left it when a screen is redrawn (screens refresh every second)
  function keepScroll(root) {
    const key = (el) => { const cls = (el.className && typeof el.className === 'string' ? el.className.trim().split(/s+/)[0] : el.tagName) || el.tagName; const same = [...root.querySelectorAll('.' + CSS.escape(cls))]; return cls + '#' + same.indexOf(el); };
    const saved = [...root.querySelectorAll('*')].filter((el) => el.scrollTop > 0 || el.scrollLeft > 0).map((el) => [key(el), el.scrollTop, el.scrollLeft]);
    return () => { for (const [k, t, l] of saved) { const [cls, i] = k.split('#'); const el = root.querySelectorAll('.' + CSS.escape(cls))[+i]; if (el) { el.scrollTop = t; el.scrollLeft = l; } } };
  }
  const LOGO ='<svg viewBox="0 0 40 40" aria-hidden="true"><rect x="2" y="2" width="36" height="36" rx="9" fill="#1d4ed8"/><path d="M16 9h8v7h7v8h-7v7h-8v-7H9v-8h7z" fill="#fff"/><path d="M8 21h6l2-4 3 8 2-4h11" fill="none" stroke="#1d4ed8" stroke-width="2" stroke-linejoin="round"/></svg>';
  const leaderOf = (ev) => ev.leader;
  const status = (l) => ({ RINGING: 'Ringing', ACK: 'Acknowledged', CANT: "Can't come", NOANSWER: 'No answer', STOPPED: 'Stopped' }[l.status] || l.status);

  return { keepScroll, recordView, recordClick, printRecord, qs, esc, sNow, mmss, clock, hm, dt, cprMs, api, post, live, hub, unlock, play, announce, setMuted, isMuted, soundReady, LOGO, leaderOf, status };
})();
