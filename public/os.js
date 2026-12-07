// CodeBlue OS — Dr. Komal's live-code recorder (codeblue-live.pages.dev), shared by the HMIS web portal and the responder mobile app.
// One module, two screens: whatever is tapped on either one goes to the same event on the server, and every screen updates live.
// ctx = { me(), cfg(), snap(), staff(id), ui, isDoc(), acked(ev), ackedCrash(ev), toast(msg), render(), onFinish(ev), wide }
'use strict';
window.CBOS = (function () {
  const { esc, sNow, mmss, hm, post } = CB;
  const SHOCKABLE = (rh) => rh === 'VF/VT';
  const RHYTHMS = [['VF/VT', '⚡ VFib / VTach'], ['PEA', 'PEA'], ['Asystole', 'Asystole'], ['Bradycardia', 'Bradycardia']];
  const PROTO_LABEL = { 'biphasic-escalating': 'Biphasic — escalating 120 / 150 / 200 J', 'biphasic-fixed': 'Biphasic — fixed 200 J', monophasic: 'Monophasic — 360 J', 'legacy-monophasic': 'Legacy 200 / 300 / 360 J (monophasic)' };
  const UNITS = ['Medical Ward', 'Surgical Ward', 'General Ward', 'ICU / HDU', 'CCU', 'Emergency', 'OT / Recovery', 'Dialysis Unit', 'Cath Lab', 'Radiology / Imaging', 'OPD / Clinic', 'Labour Room'];
  const HT = [["H's", [['Hypovolemia', 'Fluids / Blood'], ['Hypoxia', 'Oxygen / Airway'], ['Hydrogen Ion (Acidosis)', 'Bicarb / Ventilation'], ['Hypo/Hyperkalemia', 'Calcium / Insulin+Gluc'], ['Hypothermia', 'Active warming']]],
    ["T's", [['Tension Pneumothorax', 'Needle decompression'], ['Tamponade (Cardiac)', 'Pericardiocentesis'], ['Toxins', 'Specific antidote'], ['Thrombosis (Pulmonary)', 'Thrombolytics'], ['Thrombosis (Coronary)', 'PCI / Cath Lab']]]];
  const DOSEREF = [
    ['Epinephrine (arrest)', 'Cardiac arrest — all rhythms', '1 mg (10 mL of 1:10,000) IV/IO every 3–5 min'],
    ['Amiodarone', 'Refractory VF / pulseless VT', '300 mg IV/IO bolus; may repeat 150 mg once'],
    ['Lidocaine', 'Refractory VF / pulseless VT (alternative to amiodarone)', '1–1.5 mg/kg IV/IO; repeat 0.5–0.75 mg/kg (max 3 mg/kg)'],
    ['Magnesium sulfate', 'Torsades de pointes', '1–2 g IV/IO diluted; slow push in arrest'],
    ['Sodium bicarbonate', 'Hyperkalaemia, TCA overdose, severe acidosis (not routine)', '1 mEq/kg IV/IO'],
    ['Calcium gluconate', 'Hyperkalaemia, hypocalcaemia, CCB / Mg toxicity', '2 g (of 10%) IV/IO'],
    ['Atropine', 'Symptomatic bradycardia', '1 mg IV every 3–5 min (max 3 mg)'],
    ['Dopamine (infusion)', 'Bradycardia, if atropine ineffective', '5–20 mcg/kg/min'],
    ['Epinephrine (infusion)', 'Bradycardia / post-ROSC hypotension', '2–10 mcg/min'],
    ['Adenosine', 'Stable narrow-complex SVT (peri-arrest)', '6 mg rapid IV push; then 12 mg'],
  ];
  const LIB = [['amio150', 'Amio 150mg'], ['lido', 'Lido 100mg'], ['mag', 'Mag 2g'], ['calc', 'Calc 1g'], ['bicarb', 'Bicarb 50'], ['atropine', 'Atropine 1mg']];
  const POSTROSC = [['Airway Secured', 'ET Tube, SpO2 92-98%, PaCO2 35-45'], ['Hemodynamics', 'SBP > 90, MAP > 65 (Fluids/Pressors)'], ['12-Lead ECG', 'Check for STEMI / Coronary Intervention'], ['Targeted Temp Mgmt', 'If comatose (32-36°C)'], ["Labs / H's & T's", 'Treat reversible causes']];
  const TTM = 'Targeted temperature management started (GCS ≤8, comatose)';

  function prompt(ev) {
    const r = ev.record, now = sNow();
    if (r.terminated) return ['grey', 'CODE ENDED — leader verifies, signs & saves the record'];
    if (r.roscAt) return ['green', '♥ ROSC ESTABLISHED — Monitor Patient Status'];
    const shockDue = SHOCKABLE(r.rhythm) && !((r.lastShockAt || 0) > (r.rhythmAt || 0));
    if (!r.cpr.running) {
      if (r.awaitRhythm) return ['blue', '♡ PULSE CHECK: IDENTIFY RHYTHM (<10S)'];
      if (shockDue) return ['red', '⚡ SHOCKABLE RHYTHM: DEFIBRILLATE IMMEDIATELY'];
      return ['amber', 'CPR PAUSED — RESUME COMPRESSIONS'];
    }
    const cyc = now - r.cpr.cycleStart;
    if (cyc >= 120000) return ['blue', '♡ PULSE CHECK: Identify Rhythm (<10s)'];
    if (cyc >= 105000) return ['amber', 'CPR CYCLE ENDING: Prepare for Pulse Check'];
    if (shockDue) return ['red', '⚡ SHOCKABLE RHYTHM: DEFIBRILLATE IMMEDIATELY'];
    const epiDue = !r.lastEpiAt || now - r.lastEpiAt >= 180000;
    if (SHOCKABLE(r.rhythm)) {
      if (r.shocks >= 3 && !r.amio) return ['purple', 'REFRACTORY VF: Consider Amiodarone 300mg'];
      if (r.shocks >= 2 && epiDue) return ['amber', '💉 MEDICATION: Give Epinephrine 1mg IV/IO'];
    } else if (r.rhythm === 'PEA' || r.rhythm === 'Asystole') {
      if (!r.epi) return ['amber', '💉 NON-SHOCKABLE: Give Epinephrine 1mg IV/IO ASAP'];
      if (epiDue) return ['amber', '💉 MEDICATION: Give Epinephrine 1mg IV/IO'];
      return ['teal', "🔎 SEARCH FOR CAUSES: Review H's and T's"];
    } else if (r.rhythm === 'Bradycardia') return ['amber', 'BRADYCARDIA: Atropine 1mg · consider pacing'];
    if (!r.rhythm) return ['blue', 'Select the rhythm once the monitor is attached — never guess'];
    return ['green', 'Maintain High-Quality CPR'];
  }

  // "Run Analysis" — her prototype asks an AI service; here it is rule-based and offline (no patient data leaves the hospital)
  function analyse(ev) {
    const r = ev.record, out = [], add = (name, why) => { if (!out.some((x) => x.name === name)) out.push({ name, why }); };
    const hx = ((ev.sim && ev.sim.history) || ev.patient.complaint || '') + ' ' + ((ev.sim && ev.sim.presentation) || '');
    const has = (t) => r.entries.some((e) => e.type === t);
    if (/hip|post-op|immobil|DVT|PE\b|breathless/i.test(hx)) add('Thrombosis (Pulmonary)', 'Recent surgery / immobility with sudden breathlessness — consider massive PE; thrombolysis if suspected.');
    if (/chest pain|troponin|MI\b|STEMI|angio/i.test(hx) || (SHOCKABLE(r.rhythm) && r.shocks >= 3)) add('Thrombosis (Coronary)', r.shocks >= 3 ? 'Refractory VF after 3 shocks — acute coronary occlusion is the commonest cause; plan PCI / cath lab.' : 'Ischaemic chest pain before arrest — consider coronary occlusion; plan PCI after ROSC.');
    if (/CKD|dialysis|renal|potassium|hyperk/i.test(hx)) add('Hypo/Hyperkalemia', 'Renal failure / missed dialysis — treat hyperkalaemia: calcium, insulin + glucose, bicarbonate.');
    if (/pill|overdose|tricyclic|TCA|poison|toxin/i.test(hx)) add('Toxins', 'Possible overdose — for tricyclics give sodium bicarbonate; seek the specific antidote.');
    if (/sepsis|pneumonia|SpO2|oxygen|COPD|shortness of breath/i.test(hx) || (!has('airway') && (r.rhythm === 'PEA' || r.rhythm === 'Asystole'))) add('Hypoxia', has('airway') ? 'Respiratory cause before arrest — confirm tube position and oxygenation (EtCO₂, chest rise).' : 'No advanced airway logged yet — secure the airway and give 100% oxygen.');
    if (r.rhythm === 'PEA') add('Hypovolemia', 'PEA — rule out volume loss (bleeding, sepsis); give fluids / blood.');
    if (r.etco2Last != null && r.etco2Last < 10) add('Hydrogen Ion (Acidosis)', `EtCO₂ ${r.etco2Last} mmHg — check CPR quality; prolonged low flow worsens acidosis.`);
    if (sNow() - ev.activatedAt > 20 * 60000 && !r.bicarb) add('Hydrogen Ion (Acidosis)', 'Code longer than 20 min — consider acidosis (bicarbonate is not routine).');
    if (/trauma|line insertion|central line|ventilat/i.test(hx)) add('Tension Pneumothorax', 'Recent procedure or ventilation — check for tension pneumothorax; needle decompression.');
    if (!out.length) add('Hypoxia', 'No specific clue in the record — work through all H\'s and T\'s with the team.');
    return out.slice(0, 3);
  }

  function make(ctx) {
    const ui = ctx.ui;
    Object.assign(ui, { sheet: ui.sheet || null, vit: ui.vit || {}, metro: !!ui.metro, audio: ui.audio !== false, presenting: ui.presenting || null, tod: ui.tod || '', pulseDismissed: null, analysis: null, resume: ui.resume || {}, mine: ui.mine || new Set() });
    const me = () => ctx.me();
    const isRec = (ev) => !!(ev.record.recorder && ev.record.recorder.id === me());
    const settings = () => ctx.snap().settings;
    async function entry(ev, type, value, est) { try { await post(`/api/events/${ev.id}/entry`, { staffId: me(), type, value, est }); if (ui.audio) CB.play('tick'); } catch (x) { ctx.toast('⚠ ' + x.message); } }

    function startPanel(ev) {
      const proto = settings().shockProtocol;
      const sec = `Records are kept on the hospital server, not on this device · every entry is sealed in the hash-chained audit trail · each saved record carries a change-detection hash.`;
      return `<div class="os-card os-startp"><div class="os-h">START A CODE</div>
        <div class="small muted">Start compressions first. Patient name, MRN, unit &amp; bed are already filled from HMIS (bed map) — team details go in 👥 during the code or at the end.</div>
        <div class="os-h small" style="margin-top:8px">PRESENTING RHYTHM (OPTIONAL)</div>
        <div class="os-rh">${RHYTHMS.map(([v, l]) => `<button data-claimrh="${v}" class="${ui.presenting === v ? 'sel' + (v === 'VF/VT' ? ' red' : '') : ''}">${l.replace('VFib / VTach', 'VF/VT')}</button>`).join('')}</div>
        <button class="os-notyet ${ui.presenting === '' ? 'sel' : ''}" data-claimrh="">Not yet known — monitor not attached</button>
        <div class="os-tg"><button data-a="osaudio" class="${ui.audio ? 'on' : ''}">🔊 Audio ${ui.audio ? 'on' : 'off'}</button><button data-a="osmetro" class="${ui.metro ? 'on' : ''}">∿ Metronome ${ui.metro ? 'on' : 'off'}</button></div>
        <label class="f">Defibrillator energy protocol</label><select id="osProto">${Object.keys(ctx.cfg().shockProtocols).map((k) => `<option value="${k}" ${k === proto ? 'selected' : ''}>${esc(PROTO_LABEL[k] || k)}</option>`).join('')}</select>
        <button class="big os-start" data-claim="${ev.id}">▶ START LIVE CODE</button>
        <div class="os-sec">🔒 <b>Security status: Protected</b><br>${sec}</div></div>`;
    }

    // Always-visible rhythm control: VF/VT · PEA · Asystole · Brady · ROSC — pinned at the top of the live code,
    // and offered on every other screen (phone tabs, HMIS alarm bar) to whoever holds the record.
    function rhythmBar(ev, compact) {
      const r = ev.record, can = isRec(ev) && ev.status === 'ACTIVE' && !r.terminated;
      const on = (v) => (v === 'ROSC' ? !!r.roscAt : r.rhythm === v && (!r.roscAt || v === 'Bradycardia'));
      const cur = r.roscAt ? (r.rhythm === 'Bradycardia' ? 'ROSC · Bradycardia' : 'ROSC') : r.rhythm;
      const since = r.roscAt && r.rhythm !== 'Bradycardia' ? r.roscAt : r.rhythmAt;
      const b = (v, l, cls) => `<button data-rbar="${v}" data-evid="${ev.id}" class="${cls} ${on(v) ? 'on' : ''}" aria-pressed="${on(v)}" title="${can ? (r.roscAt && v !== 'ROSC' && v !== 'Bradycardia' ? 'Re-arrest with ' + v : 'Set rhythm: ' + v) : 'Only the person recording can change the rhythm'}" ${can ? '' : 'disabled'}>${l}</button>`;
      return `<div class="os-rbar ${compact ? 'compact' : ''}" role="group" aria-label="Rhythm">
        ${compact ? '' : `<div class="lbl">RHYTHM · <b>${cur ? esc(cur) : 'not set'}</b>${cur && since ? ` <span>for ${mmss(sNow() - since)}</span>` : ''}${can ? '' : ' <span>· view only</span>'}</div>`}
        <div class="seg">${b('VF/VT', '⚡ VF/VT', 'vf')}${b('PEA', 'PEA', '')}${b('Asystole', 'Asystole', '')}${b('Bradycardia', 'Brady', '')}${b('ROSC', '♥ ROSC', 'rosc')}</div></div>`;
    }
    function screen(ev) {
      const r = ev.record, rec = r.recorder, mine = isRec(ev), can = mine && ev.status === 'ACTIVE';
      const dis = can ? '' : 'disabled';
      let who = '';
      if (!rec && ev.status === 'ACTIVE') {
        who = ctx.acked(ev) || ev.activatedBy.id === me() || ev.arrivals[me()] ? startPanel(ev) : `<div class="os-vo"><div class="k">VIEW ONLY</div>Nobody is recording yet. The person running the code before the team arrives starts the live code.</div>`;
      } else if (rec && !mine && ev.status === 'ACTIVE') {
        const canTake = ctx.isDoc() && ctx.ackedCrash(ev);
        who = `<div class="os-vo"><div class="k">VIEW ONLY · Being recorded by ${esc(rec.name)}</div><div class="small muted">You can follow it live. One event ID, one recorder.</div>
          ${canTake ? `<button class="big os-take" data-take="${ev.id}">Take over as code leader — record moves to me</button>` : !ctx.isDoc() ? '' : '<div class="small muted" style="margin-top:4px">Acknowledge the crash call to take over.</div>'}</div>`;
      }
      if (ui.resume[ev.id] && can) {
        who = `<div class="os-card os-resume"><div class="os-h">UNSAVED CODE FOUND</div><div>A code that started at ${hm(ev.activatedAt)} was interrupted before it was saved · ${r.entries.length} entries logged.</div>
          <div class="small" style="margin-top:4px">Resuming continues the original clocks — it does not restart them.</div><button class="os-btn gr" data-a="osresume">Resume this code</button></div>` + who;
      }
      const sim = ev.sim ? `<div class="os-sim">🎓 <b>SIMULATION — MOCK CODE (training)</b> · ${ev.sim.age}-year-old · ${esc(ev.sim.history)}<br><span>Presenting: ${esc(ev.sim.presentation)}</span> <button class="lnk" data-a="osdispatch">🔊 Play dispatch</button></div>` : '';
      const prior = ev.priorEventCode ? `<div class="os-sim" style="border-color:#f4b740">↻ New code — same patient · previous arrest ${esc(ev.priorEventCode)}</div>` : '';
      if (!rec && ev.status === 'ACTIVE') return `<div class="osx ${ctx.wide ? 'wide' : ''}">${sim}${prior}${who}<div class="os-h small" style="margin-top:10px">LIVE LOG</div><div class="os-log">${logRows(ev)}</div></div>`;
      const [col, txt] = prompt(ev);
      const cprRun = r.cpr.running && ev.status === 'ACTIVE';
      const cpr = CB.cprMs(r) + r.catchupMs;
      const sh = ctx.cfg().shockProtocols[settings().shockProtocol] || [200];
      const J = sh[Math.min(r.shocks, sh.length - 1)];
      const epiLeft = r.lastEpiAt ? 180000 - (sNow() - r.lastEpiAt) : 0;
      const head = `<div class="os-top"><div><small>TOTAL</small><b>${mmss((ev.closedAt || sNow()) - ev.activatedAt + r.catchupMs)}</b></div><div><small>CPR</small><b class="${cprRun ? 'bl' : 'am'}">${cprRun || r.roscAt || r.terminated || ev.status !== 'ACTIVE' ? mmss(cpr) : 'PAUSED'}</b></div><div class="sp"></div>
          <button class="chip g" data-sheet="doses">🔗 Doses</button><button class="chip ${ui.metro ? 'on' : ''}" data-a="osmetro" title="Toggle metronome">∿ ${ui.metro ? 'Metro On' : 'Metro'}</button><button class="chip ${ui.audio ? '' : 'off'}" data-a="osaudio">${ui.audio ? '🔊' : '🔇'}</button></div>
        <div class="os-cnt"><div><small>SHOCKS</small><b class="rd">${r.shocks}</b></div><div><small>CYCLES</small><b class="bl">${r.cycles || 0}</b></div><div><small>EPI</small><b class="am">${r.epi}</b></div><div><small>CALC</small><b>${r.calc || 0}</b></div><div><small>BICARB</small><b>${r.bicarb || 0}</b></div></div>
        <div class="os-banner c-${col}">${esc(txt)}</div>
        <div class="os-recby">Recording: <b>${rec ? esc(rec.name) : '—'}</b>${ev.leader ? ` · Leader ${esc(ev.leader.name)}` : ''}${r.handovers.length ? ` · ${r.handovers.length} handover(s)` : ''} · <span class="muted">${esc(ev.patient.name)} · ${esc(ev.location)}</span></div>`;
      let main = '';
      if (r.terminated) {
        main = `<div class="os-card" style="text-align:center"><div style="font-size:26px">🕯️</div><b>Code ended</b><div class="small muted">TOD ${esc(r.terminated.tod)} · ${esc(r.terminated.reason)}</div></div>`;
      } else if (r.roscAt) {
        const v = ui.vit;
        const done = new Set(r.entries.filter((e) => e.type === 'postrosc').map((e) => e.value));
        const comatose = r.lastVitals && r.lastVitals.gcs !== '' && Number(r.lastVitals.gcs) <= 8;
        main = `<div class="os-card os-rosc">♥<br>ROSC ESTABLISHED<div class="small" style="color:#8ff0bd">at ${mmss(r.roscAt - ev.activatedAt)}</div></div>
          <div class="os-card"><div class="os-h">📋 Vitals</div><div class="os-vit">${[['sbp', 'SBP'], ['dbp', 'DBP'], ['hr', 'HR'], ['spo2', 'SpO2'], ['gcs', 'GCS']].map(([k, l]) => `<input type="text" inputmode="numeric" placeholder="${l}" data-vit="${k}" value="${esc(v[k] || '')}" ${dis}>`).join('')}</div>
            <button class="os-btn bl" data-a="logvitals" ${dis}>Log Vitals</button>${r.lastVitals ? `<div class="small muted" style="margin-top:4px">Last: BP ${esc(r.lastVitals.sbp || '—')}/${esc(r.lastVitals.dbp || '—')} · HR ${esc(r.lastVitals.hr || '—')} · SpO2 ${esc(r.lastVitals.spo2 || '—')}% · GCS ${esc(r.lastVitals.gcs || '—')}</div>` : ''}</div>
          ${comatose && !done.has(TTM) ? `<div class="os-card os-ttm"><b>Comatose after ROSC (GCS ${esc(r.lastVitals.gcs)})</b><div class="small">Start temperature control (target 32–36°C for ≥24 h), sedation and continuous monitoring.</div><button class="os-btn bl" data-postrosc="${esc(TTM)}" ${dis}>Log: TTM started</button></div>` : ''}
          <div class="os-card"><div class="os-h">☑ Post-Cardiac Arrest Care</div>${POSTROSC.map(([k, s]) =>
            `<button class="os-pr ${done.has(k) ? 'done' : ''}" data-postrosc="${esc(k)}" ${dis}><b>${done.has(k) ? '✓ ' : ''}${esc(k)}</b><small>${esc(s)}</small></button>`).join('')}</div>
          <div class="os-card"><div class="os-h small">SYMPTOMATIC POST-ROSC BRADYCARDIA</div><div class="small muted">Atropine 1 mg (see Doses); if inadequate, start pacing / consider chronotropes. Sedate &amp; provide analgesia if the patient is conscious.</div>
            <button class="os-btn ol" data-entry="pacing" data-val="post" ${dis}>∿ START TCP (Transcutaneous Pacing)</button></div>
          <button class="os-btn rd big2" data-entry="rearrest" ${dis}>∿ PATIENT RE-ARREST</button>`;
      } else {
        let act = '';
        if (SHOCKABLE(r.rhythm)) act = `<div class="os-2"><button class="os-shock" data-entry="shock" ${dis}>⚡<br>SHOCK ${J}J</button><div class="os-col"><button class="os-epi" data-a="epi" ${dis}>GIVE EPI 1mg</button><div class="os-2 tight"><button class="os-g" data-med="amio300" ${dis}>AMIO 300</button><button class="os-g" data-med="amio150" ${dis}>AMIO 150</button></div></div></div>`;
        else if (r.rhythm === 'PEA' || r.rhythm === 'Asystole') act = `<div class="os-2"><button class="os-epi tall" data-a="epi" ${dis}>💉 GIVE EPI 1mg</button><button class="os-g tall" data-sheet="ht" ${dis}>🔎 REVERSIBLE CAUSES<br><small>H's &amp; T's</small></button></div>`;
        else if (r.rhythm === 'Bradycardia') act = `<div class="small muted" style="margin:2px 0">First line</div><div class="os-2"><button class="os-epi" data-med="atropine" ${dis}>ATROPINE 1mg</button><button class="os-g" data-entry="pacing" ${dis}>∿ START PACING</button><button class="os-g" data-med="dopamine" ${dis}>Dopamine Drip</button><button class="os-g" data-med="epidrip" ${dis}>Epi Drip</button></div>`;
        else act = `<div class="os-card small muted" style="text-align:center">Select Rhythm to View Specific Actions</div>`;
        const airwayDone = r.entries.some((e) => e.type === 'airway');
        const an = ui.analysis && ui.analysis.id === ev.id ? ui.analysis.items : null;
        main = `${can ? `<button class="os-prior" data-sheet="prior">⏱ Code running before you opened the app? Add prior time &amp; doses</button>` : ''}
          <div class="os-2"><div class="os-card"><small>CPR CYCLE</small><b class="${cprRun ? '' : 'am'}">${cprRun ? mmss(sNow() - r.cpr.cycleStart) : 'PAUSED'}</b>
              ${cprRun ? `<button class="os-btn bl" data-entry="pulse" ${dis}>⏸ PULSE CHECK</button>` : `<button class="os-btn gr" data-entry="cpr_resume" ${dis}>▶ RESUME CPR</button>`}</div>
            <div class="os-card"><small>EPINEPHRINE</small><b class="${epiLeft > 0 ? '' : 'am'}">${epiLeft > 0 ? mmss(epiLeft) : 'Due'}</b><button class="os-btn ol am" data-a="epi" ${dis}>GIVE EPI 1mg</button></div></div>
          ${act}
          <div class="os-4"><button data-entry="airway" class="${airwayDone ? 'done' : ''}" ${dis}>🫁<br>${airwayDone ? 'AIRWAY ✓' : 'AIRWAY'}</button>${airwayDone ? `<button data-med="mag" ${dis}>MAG 2g</button>` : ''}<button data-med="calc" ${dis}>CALCIUM</button><button data-med="bicarb" ${dis}>BICARB</button><button data-sheet="more" ${dis}>☰<br>MORE</button></div>
          <div class="os-card"><div class="os-h small">∿ CAPNOGRAPHY (ETCO₂) <span class="muted">· optional</span>${r.etco2At ? ' <span style="color:#6ee7a5;float:right">● Monitoring</span>' : ''}</div>
            ${r.etco2At ? `<div style="display:flex;gap:6px"><input type="text" inputmode="numeric" id="etco2" placeholder="EtCO₂ mmHg" ${dis}><button class="os-btn bl" style="width:70px;margin:0" data-a="etco2" ${dis}>LOG</button></div>${r.etco2Last != null ? `<div class="small muted">Last EtCO₂ ${r.etco2Last} mmHg${r.etco2Last < 10 ? ' — low: check CPR quality' : ''}</div>` : ''}`
              : `<button class="os-btn ol" data-entry="etco2_start" ${dis}>ATTACH CAPNOGRAPHY / START EtCO₂</button>`}</div>
          <div class="os-card"><div class="os-h small">✦ DECISION SUPPORT — LIKELY CAUSES <button class="os-mini" data-a="analyse">${an ? 'Re-run' : 'Run Analysis'}</button></div>
            ${an ? an.map((x) => `<div class="os-an"><b>${esc(x.name)}</b><span>${esc(x.why)}</span>${can ? `<button class="os-mini" data-ht="${esc(x.name)}">Considered</button>` : ''}</div>`).join('') : '<div class="small muted">Suggests the most likely H\'s &amp; T\'s from the record and the patient\'s HMIS history.</div>'}
            <div class="small muted" style="margin-top:4px">Rule-based and offline — no patient data leaves the hospital. Verify all advice clinically — tap “Doses” for the validated reference.</div></div>`;
      }
      const bottom = ev.status !== 'ACTIVE' ? '' : r.roscAt || r.terminated
        ? `<div class="os-bot">${ctx.isDoc() && (ctx.ackedCrash(ev) || mine) ? `<button class="gr" data-a="finish">✔ FINISH RECORD</button>` : `<button class="gr" disabled>Code leader finishes the record</button>`}<button class="ic" data-sheet="team">👥</button></div>`
        : `<div class="os-bot"><button class="gr" data-entry="rosc" ${dis}>♥ ROSC</button><button class="gy" data-sheet="terminate" ${dis}>☠ TERMINATE</button><button class="ic" data-sheet="team">👥</button></div>`;
      return `<div class="osx ${ctx.wide ? 'wide' : ''}">${sim}${prior}${who}<div class="os">${head}${ev.status === 'ACTIVE' ? rhythmBar(ev) : ''}${main}<div class="os-h small" style="margin-top:10px">LIVE LOG</div><div class="os-log">${logRows(ev)}</div>${bottom}</div>
        <div class="muted small" style="text-align:center;margin:6px 0">Adult ACLS — not validated for paediatric or neonatal resuscitation. Communication &amp; documentation support only.</div></div>`;
    }

    function logRows(ev) {
      const r = ev.record;
      const hand = r.handovers.map((h) => ({ at: h.at, label: `Record transferred to ${h.to}`, type: 'handover', category: 'HANDOVER' }));
      return [...r.entries, ...hand].sort((a, b) => b.at - a.at).map((e) => `<div class="e ${e.type === 'rosc' ? 'rosc' : ''} ${e.est ? 'est' : ''}"><span>${e.category ? `<i class="cat">${esc(e.category)}</i> ` : ''}${esc(e.label)}${e.by && e.type !== 'handover' ? `<span class="muted small"> · ${esc(e.by.name)}</span>` : ''}</span><b>${mmss(e.at - ev.activatedAt)}</b></div>`).join('') || '<div class="muted small">No entries yet.</div>';
    }

    function sheet(ev) {
      const x = (t, body) => `<div class="sheet osx-sheet" data-a="closesheet"><div class="in os-in"><div class="sh-h"><h3>${t}</h3><button class="lnk x" data-a="closesheet">✕</button></div>${body}</div></div>`;
      const s = ui.sheet;
      if (s === 'pulse') return x('♡ PULSE CHECK: SELECT RHYTHM', `<div class="small muted" style="margin-bottom:8px">CPR stays paused after you select — tap <b>RESUME CPR</b> when the team restarts compressions. Only choose ROSC if you feel a pulse — an organised rhythm with NO pulse is PEA.</div>
        <div class="os-pk">${RHYTHMS.map(([v, l]) => `<button data-rhythm="${v}" class="${v === 'VF/VT' ? 'red' : ''}">${l}</button>`).join('')}<button class="grn" data-entry="rosc">♥ ROSC — pulse present (stop CPR)</button></div>`);
      if (s === 'rearrest' && ev) return x('∿ Patient re-arrest?', `<div>Rhythm <b>${esc(ui.rearrestRh)}</b> and no pulse. CPR restarts now — the total time carries on and the ROSC period stays in the record.</div>
        <div class="os-pk two" style="margin-top:12px"><button data-a="closesheet">Cancel</button><button class="red" data-rearrest="${esc(ui.rearrestRh)}" data-evid="${ev.id}">Re-arrest — start CPR</button></div>`);
      if (s === 'doses') return x('ACLS Drug Reference (Adult)', `<div class="small muted">Static reference values, not generated by AI. Standard adult doses — verify against current AHA/ERC guidance and your institutional protocol. Adult only; not for paediatric or neonatal dosing.</div>
        ${DOSEREF.map(([d, ind, v]) => `<div class="dref"><b>${esc(d)}</b><i>${esc(ind)}</i><span>${esc(v)}</span></div>`).join('')}`);
      if (s === 'more') return x('Medication Library', `<div class="os-pk two">${LIB.map(([k, l]) => `<button data-med="${k}">${esc(l)}</button>`).join('')}</div><button class="os-btn ol" data-sheet="doses">🔗 Open Dose Reference</button>`);
      if (s === 'ht') return x("Reversible Causes — H's &amp; T's", `<div class="small muted" style="margin-bottom:6px">Tap a cause to log that it was considered.</div>${HT.map(([g, list]) => `<div class="os-h small" style="margin-top:6px">${g}</div>${list.map(([c, t]) => `<button class="htb" data-ht="${esc(c)}"><b>${esc(c)}</b><span>${esc(t)}</span></button>`).join('')}`).join('')}`);
      if (s === 'prior') return x('Add prior time &amp; doses', `<div class="small muted">Code running before you opened the app? Everything here is logged as an <b>estimate</b> and added to total time.</div>
        <div class="os-h small" style="margin-top:10px">CPR had already been running (minutes)</div><div class="os-pk four">${[1, 2, 3, 5, 8, 10].map((m) => `<button data-catch="${m}">${m}</button>`).join('')}</div>
        <div class="os-h small" style="margin-top:10px">Add a dose / shock already given</div><div class="os-pk two"><button data-prior="shock">⚡ Shock</button><button data-prior="epi">💉 Epi 1mg</button><button data-prior="amio300">Amio 300</button><button data-prior="amio150">Amio 150</button></div>`);
      if (s === 'terminate') {
        const tod = ui.tod || new Date(sNow()).toTimeString().slice(0, 5);
        return x('Confirm Termination', `<div class="small muted">Stops the code timer and CPR. The leader then verifies, signs and saves the record.</div>
          <label class="f">Time of Death</label><input type="time" id="tod" value="${esc(tod)}">
          <div class="os-pk" style="margin-top:10px"><button data-term="Medical Futility">Medical Futility</button><button data-term="DNR / Advance Directive Found">DNR / Advance Directive Found</button></div>`);
      }
      if (s === 'epiwarn' && ev) return x('⚠ Epinephrine given early?', `<div>Last dose was <b>${mmss(sNow() - ev.record.lastEpiAt)}</b> ago. Recommended interval is 3–5 min.</div>
        <div class="os-pk two" style="margin-top:10px"><button data-a="closesheet">Cancel</button><button class="red" data-med="epi">Give anyway</button></div>`);
      if (s === 'team' && ev) {
        const d = ev.details || {};
        const ro = ev.status !== 'ACTIVE';
        const unit = d.unit || '';
        return x('👥 Patient &amp; Team', `<div class="small muted">Optional — fill whenever you get a moment. Patient fields come from HMIS (bed map) — nothing to type.</div>
          <div class="kvp"><span>Patient name</span><b>${esc(ev.patient.name)}</b></div><div class="kvp"><span>MRN</span><b>${esc(ev.patient.mrn)}</b></div><div class="kvp"><span>Bed / room</span><b>${ev.bed} · ${esc(ev.wardName)}</b></div>
          <label class="f">Unit / ward</label><select id="dUnit" ${ro ? 'disabled' : ''}><option value="">${esc(ev.wardName)} (from HMIS)</option>${UNITS.map((u) => `<option ${u === unit ? 'selected' : ''}>${esc(u)}</option>`).join('')}</select>
          <label class="f">Code team leader</label><input type="text" id="dLeader" value="${esc(d.teamLeader || (ev.leader ? ev.leader.name : ''))}" ${ro ? 'disabled' : ''}>
          <label class="f">Nursing lead (RN)</label><input type="text" id="dNurse" value="${esc(d.nursingLead || '')}" ${ro ? 'disabled' : ''}>
          <label class="f">Airway MD</label><input type="text" id="dAirway" value="${esc(d.airwayMd || '')}" ${ro ? 'disabled' : ''}>
          ${ro ? '' : '<button class="os-btn bl" data-a="savedetails">Save details</button>'}`);
      }
      return '';
    }

    // returns true when the click was handled here
    async function click(e, ev) {
      const t = e.target.closest('[data-rbar],[data-rearrest],[data-a],[data-claim],[data-claimrh],[data-take],[data-entry],[data-sheet],[data-rhythm],[data-med],[data-ht],[data-catch],[data-prior],[data-term],[data-postrosc]');
      if (!t || !ev) return false;
      const d = t.dataset;
      const known = ['closesheet', 'osaudio', 'osmetro', 'osresume', 'osdispatch', 'savedetails', 'finish', 'epi', 'etco2', 'logvitals', 'analyse'];
      if (d.a && !known.includes(d.a)) return false;
      if (t.disabled) return true;
      if (d.a === 'closesheet') { if (t === e.target.closest('.sheet') && e.target.closest('.in')) return true; if (ui.sheet === 'pulse') ui.pulseDismissed = ev.record.entries.length; ui.sheet = null; ctx.render(); return true; }
      if (d.a === 'osaudio') { ui.audio = !ui.audio; ctx.render(); return true; }
      if (d.a === 'osmetro') { ui.metro = !ui.metro; ctx.render(); return true; }
      if (d.a === 'osdispatch') { dispatch(ev); return true; }
      if (d.claimrh !== undefined) { ui.presenting = ui.presenting === d.claimrh ? null : d.claimrh; ctx.render(); return true; }
      if (d.claim) {
        try {
          const sel = document.getElementById('osProto');
          if (sel && sel.value !== settings().shockProtocol) await post('/api/settings', { shockProtocol: sel.value, by: me() });
          await post(`/api/events/${d.claim}/claim`, { staffId: me() }); ui.mine.add(d.claim); CB.play('ok'); ctx.toast('Live code started — you are recording');
          if (ui.presenting) await post(`/api/events/${d.claim}/entry`, { staffId: me(), type: 'rhythm', value: ui.presenting });
          ui.presenting = null;
        } catch (x) { ctx.toast('⚠ ' + x.message); }
        return true;
      }
      if (d.take) { try { await post(`/api/events/${d.take}/takeover`, { staffId: me() }); ui.mine.add(d.take); CB.play('ok'); ctx.toast('Record transferred to you — you are code leader'); } catch (x) { ctx.toast('⚠ ' + x.message); } return true; }
      if (d.sheet) { ui.sheet = d.sheet; ui.sheetEv = ev.id; ctx.render(); return true; }
      if (d.rbar) {
        const r = ev.record, v = d.rbar; ui.sheetEv = ev.id;
        if (v === 'ROSC') { if (!r.roscAt) { ui.sheet = null; await entry(ev, 'rosc'); } return true; }
        if (r.roscAt && v !== 'Bradycardia') { ui.sheet = 'rearrest'; ui.rearrestRh = v; ctx.render(); return true; }
        if (r.rhythm === v && !r.awaitRhythm) return true;
        ui.sheet = null; await entry(ev, 'rhythm', v); return true;
      }
      if (d.rearrest) { ui.sheet = null; await entry(ev, 'rearrest'); await entry(ev, 'rhythm', d.rearrest); return true; }
      if (d.a === 'osresume') { delete ui.resume[ev.id]; ui.mine.add(ev.id); await entry(ev, 'resumed'); ctx.toast('Session resumed — original clocks continue'); return true; }
      if (d.a === 'analyse') { ui.analysis = { id: ev.id, items: analyse(ev) }; ctx.render(); return true; }
      if (d.a === 'savedetails') {
        const g = (id) => (document.getElementById(id) || {}).value || '';
        ui.sheet = null;
        try { await post(`/api/events/${ev.id}/details`, { staffId: me(), unit: g('dUnit'), teamLeader: g('dLeader'), nursingLead: g('dNurse'), airwayMd: g('dAirway') }); ctx.toast('Patient / team details updated'); } catch (x) { ctx.toast('⚠ ' + x.message); }
        return true;
      }
      if (d.a === 'finish') { ctx.onFinish(ev); return true; }
      if (d.a === 'epi') { if (ev.record.lastEpiAt && sNow() - ev.record.lastEpiAt < 180000) { ui.sheet = 'epiwarn'; ctx.render(); return true; } ui.sheet = null; await entry(ev, 'med', 'epi'); return true; }
      if (d.a === 'etco2') { const v = (document.getElementById('etco2') || {}).value; if (!v || isNaN(Number(v))) { ctx.toast('Enter EtCO₂ in mmHg'); return true; } await entry(ev, 'etco2', Number(v)); return true; }
      if (d.a === 'logvitals') { const v = { ...ui.vit }; if (!Object.values(v).some(Boolean)) { ctx.toast('Enter at least one vital sign'); return true; } ui.vit = {}; await entry(ev, 'vitals', v); return true; }
      if (d.rhythm) { ui.sheet = null; await entry(ev, 'rhythm', d.rhythm); return true; }
      if (d.med) { ui.sheet = null; await entry(ev, 'med', d.med); return true; }
      if (d.ht) { ui.sheet = null; await entry(ev, 'ht', d.ht); return true; }
      if (d.catch) { ui.sheet = null; await entry(ev, 'catchup', d.catch, true); return true; }
      if (d.prior) { ui.sheet = null; if (d.prior === 'shock') await entry(ev, 'shock', null, true); else await entry(ev, 'med', d.prior, true); return true; }
      if (d.term) { const tod = (document.getElementById('tod') || {}).value || new Date(sNow()).toTimeString().slice(0, 5); ui.sheet = null; await entry(ev, 'terminate', { reason: d.term, tod }); ctx.onFinish(ev); return true; }
      if (d.postrosc) { await entry(ev, 'postrosc', d.postrosc); return true; }
      if (d.entry) { ui.sheet = null; await entry(ev, d.entry, d.val || null); return true; }
      return false;
    }
    function input(e) {
      const vk = e.target.dataset.vit; if (vk) { ui.vit[vk] = e.target.value; return true; }
      if (e.target.id === 'tod') { ui.tod = e.target.value; return true; }
      return false;
    }
    // once a second: pulse-check prompt, auto rhythm modal after PULSE CHECK, resume detection
    const prompted = new Set(), seen = new Set();
    function tick(ev, onRecordTab) {
      if (!ev || ev.status !== 'ACTIVE') { if (ui.sheet === 'pulse') { ui.sheet = null; return true; } return false; }
      const mine = isRec(ev);
      if (!seen.has(ev.id)) { seen.add(ev.id); if (mine && !ui.mine.has(ev.id) && ev.record.entries.length > 1) ui.resume[ev.id] = true; }
      if (mine && ev.record.cpr.running && sNow() - ev.record.cpr.cycleStart >= 120000) {
        const k = ev.id + ':' + ev.record.cpr.cycleStart; if (!prompted.has(k)) { prompted.add(k); if (ui.audio) CB.play('prompt'); if (navigator.vibrate) navigator.vibrate(300); }
      }
      if (mine && onRecordTab && ev.record.awaitRhythm && !ui.sheet && ui.pulseDismissed !== ev.record.entries.length) { ui.sheet = 'pulse'; ui.sheetEv = ev.id; if (ui.audio) CB.play('prompt'); return true; }
      if (ui.sheet === 'pulse' && !(mine && ev.record.awaitRhythm)) { ui.sheet = null; return true; }
      return false;
    }
    function metroBeat(ev) { if (ui.metro && ui.audio && ev && ev.status === 'ACTIVE' && ev.record.cpr.running) CB.play('tick'); }
    return { screen, rhythmBar, sheet, click, input, tick, metroBeat, logRows, prompt, analyse };
  }

  // spoken dispatch for a simulation (her prototype uses an AI voice; here the browser's own speech)
  function dispatch(ev) {
    if (!ev.sim) return CB.announce(`Code Blue, ${ev.wardShort}, Bed ${ev.bed}`, 3);
    CB.announce(`Attention Code Team. Patient is a ${ev.sim.age} year old in ${ev.location}. Initial presentation: ${ev.sim.presentation}.`, 1);
  }
  return { make, prompt, analyse, dispatch, RHYTHMS, DOSEREF, PROTO_LABEL };
})();
