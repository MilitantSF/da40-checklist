/* DA40 phase-based checklist — prototype. Not for flight use. */
(function () {
  'use strict';
  var KEY = 'da40.state.v2';
  var DATA = null, ST = null;
  var ui = { sheet: null, emerg: null, emDone: {}, confirm: null };
  var hold = { timer: null, raf: null, start: 0 };
  var HOLD_MS = 1500;
  // Reset patterns (wireframe): button on a phase -> confirm screen -> restart from target phase
  var RESETS = {
    after_landing: { btn: 'TAXI BACK', sub: 'go back to BEFORE TAKEOFF', target: 'before_takeoff' },
    descent_approach: { btn: 'MISSED APPROACH', sub: 'jump to CLIMB', target: 'climb_no_earlier_than_400_agl' },
    before_landing: { btn: 'MISSED APPROACH', sub: 'jump to CLIMB', target: 'climb_no_earlier_than_400_agl' },
    go_around: { btn: 'MISSED APPROACH', sub: 'jump to CLIMB', target: 'climb_no_earlier_than_400_agl' }
  };
  var lastTap = { key: '', t: 0 };
  var PICK = '__engine_start__';
  // BEFORE ENGINE START: one group tap checks items 1-23 except BAT MASTER SWITCH, which needs its own tap.
  var GROUP = { phase: 'before_engine_start', exclude: 'BAT MASTER SWITCH', label: 'CHECK ALL EXCEPT BAT MASTER SWITCH' };
  // CABIN INSPECTION: one grouped check. A single tap checks all 22 items; the items stay visible (green) until the phase is complete.
  var CABIN = { phase: 'cabin_inspection', label: 'CHECK ALL' };
  // Taxiing phase: WHEN ENGINE STARTS + BEFORE TAXI + TAXI + RUNUP, each paper heading kept as a section label.
  var TAXI = '__taxiing__';
  var TAXI_MEMBERS = ['when_engine_starts', 'before_taxi', 'taxi', 'runup_position_a_c_into_wind_if_possible'];
  var ADVANCE_DELAY = 800;   // lets the last item show green before the phase changes
  var advTimer = null;
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };

  /* ---------- state ---------- */
  function defaults() { return { phase: null, checked: {}, locked: false, prefs: { theme: 'day' } }; }
  function load() {
    var d = defaults();
    try {
      var s = JSON.parse(localStorage.getItem(KEY));
      if (s && s.checked) { d.phase = s.phase; d.checked = s.checked; d.locked = !!s.locked; if (s.prefs && s.prefs.theme) d.prefs.theme = s.prefs.theme; }
    } catch (e) {}
    return d;
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(ST)); } catch (e) {} }

  /* ---------- flow: phases in document order ---------- */
  var phases = function () { return DATA.phases; };
  function pIdx(id) { var p = phases(); for (var i = 0; i < p.length; i++) if (p[i].id === id) return i; return -1; }
  function isStart(p) { return !!p.variant; }
  function startPhases() { return phases().filter(isStart); }
  // Flow units in order: paper phases, with the three engine-start variants preceded by the picker,
  // and the four taxiing headings merged into one unit.
  function units() {
    var out = [], seenTaxi = false;
    phases().forEach(function (p) {
      if (p.id === 'before_engine_start') { out.push({ id: p.id, members: [p] }); return; }
      if (isStart(p)) {
        if (!out.some(function (u) { return u.id === PICK; })) out.push({ id: PICK, members: [] });
        out.push({ id: p.id, members: [p] }); return;
      }
      if (TAXI_MEMBERS.indexOf(p.id) >= 0) {
        if (!seenTaxi) { out.push({ id: TAXI, members: [] }); seenTaxi = true; }
        out[out.length - 1].members.push(p); return;
      }
      out.push({ id: p.id, members: [p] });
    });
    return out;
  }
  function unitIndex(id) {
    if (TAXI_MEMBERS.indexOf(id) >= 0) id = TAXI;
    var u = units(); for (var i = 0; i < u.length; i++) if (u[i].id === id) return i; return -1;
  }
  function nextAfter(i) {
    var u = units();
    if (i < 0) return null;
    if (u[i].members.length && isStart(u[i].members[0])) { // start variants are alternatives: after any of them -> taxiing
      for (var k = i + 1; k < u.length; k++) if (u[k].id === TAXI) return TAXI;
    }
    return i + 1 < u.length ? u[i + 1].id : null;
  }
  function unitItems(u) { var out = []; u.members.forEach(function (p) { p.items.forEach(function (it) { out.push(it); }); }); return out; }
  function curUnit() { var i = unitIndex(ST.phase); return i < 0 ? null : units()[i]; }
  function unitDone(u) { var its = unitItems(u); return its.length > 0 && its.every(function (it) { return ST.checked[it.id]; }); }
  // Phases before BEFORE TAKEOFF are locked once BEFORE TAKEOFF has been reached.
  function lockBoundary() { return unitIndex('before_takeoff'); }
  function isLockedUnit(id) { var i = unitIndex(id); return !!ST.locked && i >= 0 && i < lockBoundary(); }
  function updateLock() { var i = unitIndex(ST.phase); if (i >= lockBoundary()) ST.locked = true; }
  function remaining(p) { return p.items.filter(function (it) { return !ST.checked[it.id]; }); }
  function curPhase() { return pIdx(ST.phase) >= 0 ? phases()[pIdx(ST.phase)] : null; }

  /* ---------- actions ---------- */
  function scheduleAdvance() {
    clearTimeout(advTimer);
    advTimer = setTimeout(function () {
      advTimer = null;
      var u = curUnit();
      if (!u || !unitDone(u)) return;
      var n = nextAfter(unitIndex(u.id));
      if (n) { ST.phase = n; updateLock(); save(); $('main').scrollTop = 0; render(); }
    }, ADVANCE_DELAY);
  }
  function afterChange() {
    var u = curUnit();
    if (u && unitDone(u) && nextAfter(unitIndex(u.id))) scheduleAdvance();
    else { clearTimeout(advTimer); advTimer = null; }
    save(); render();
  }
  function check(id) {
    if (ST.checked[id]) delete ST.checked[id]; else ST.checked[id] = true;   // tap again = uncheck
    afterChange();
  }
  function groupCheck() {
    var p = curPhase(); if (!p || p.id !== GROUP.phase) return;
    p.items.forEach(function (it) { if (it.item !== GROUP.exclude) ST.checked[it.id] = true; });
    afterChange();
  }
  function cabinGroup() {
    var p = curPhase(); if (!p || p.id !== CABIN.phase) return;
    p.items.forEach(function (it) { ST.checked[it.id] = true; });
    afterChange();
  }
  function goTo(id) {
    if (isLockedUnit(id)) return;
    if (TAXI_MEMBERS.indexOf(id) >= 0) id = TAXI;
    ST.phase = id; ui.sheet = null; updateLock(); save(); render(); $('main').scrollTop = 0;
  }
  function clearFrom(id) {
    var ui_ = unitIndex(id); if (ui_ < 0) return;
    var u = units();
    for (var i = ui_; i < u.length; i++) unitItems(u[i]).forEach(function (it) { delete ST.checked[it.id]; });
  }
  function restartFrom(id) {
    if (isLockedUnit(id)) return;
    clearTimeout(advTimer); advTimer = null;
    clearFrom(id); goTo(id);
  }
  // Restart while on the engine-start choice clears from the first start variant.
  function restartHere() {
    if (ST.phase === PICK) { if (isLockedUnit(PICK)) return; clearTimeout(advTimer); clearFrom(startPhases()[0].id); save(); render(); return; }
    restartFrom(ST.phase);
  }
  function dbl(key, fn) {
    var now = Date.now();
    if (lastTap.key === key && now - lastTap.t < 700) { lastTap = { key: '', t: 0 }; fn(); }
    else lastTap = { key: key, t: now };
  }

  /* ---------- checklist ---------- */
  function noteHtml(n, cls) {
    var pre = n.k ? '<b>' + esc(n.k) + ':</b> ' : '';
    return '<div class="' + cls + (n.k ? ' ' + n.k : '') + '">' + pre + esc(n.t) + '</div>';
  }
  function isMust(p, it) { return p.id === GROUP.phase && it.item === GROUP.exclude && !ST.checked[it.id]; }
  function itemHtml(it, p) {
    var pre = (it.night ? '(NIGHT ONLY) ' : '') + (it.ifr ? '(IFR ONLY) ' : '');
    var done = !!ST.checked[it.id];
    var h = '<button class="item' + (p && isMust(p, it) ? ' must' : '') + (done ? ' done' : '') + '" data-act="check" data-id="' + it.id + '" aria-pressed="' + done + '"><span class="chk">' + (done ? '✓' : '') + '</span><span class="txt">';
    h += '<span class="nm">' + esc(pre + it.item) + '</span>';
    if (it.action) h += '<span class="ac">' + esc(it.action) + '</span>';
    (it.sub || []).forEach(function (s) { h += '<span class="sub">' + esc(s.t) + (s.a ? ' <b>' + esc(s.a) + '</b>' : '') + '</span>'; });
    (it.notes || []).forEach(function (n) { h += noteHtml(n, 'note'); });
    return h + '</span></button>';
  }
  function renderHeader() {
    var p = curPhase();
    var title = ui.confirm ? 'Confirm reset' : (ST.phase === PICK || ST.phase === TAXI ? '' : (p ? p.label : ''));
    var night = ST.prefs.theme === 'night';
    // Header, left to right: EMERGENCY (pinned, left) | NEW FLIGHT (hold 2 s) | NIGHT MODE | PHASES (outer right edge)
    $('hdr').innerHTML =
      '<div class="hrow"><button class="em-btn" data-act="emerg">EMER-<br>GENCY</button>' +
      '<span class="hsp"></span>' +
      '<button class="hbtn nf" id="nfBtn"><span class="fill" id="nfFill"></span><span class="lbl">NEW<br>FLIGHT</span></button>' +
      '<button class="hbtn" data-act="night" aria-pressed="' + night + '">NIGHT<br>MODE</button>' +
      '<button class="hbtn" data-act="phases">PHASES</button></div>' +
      '<div class="ttl"><div class="n">' + esc(title) + '</div></div>';
  }
  function sectionLabel(text) { return '<div class="sec">' + esc(text) + '</div>'; }
  function renderMain() {
    var h = '';
    if (ST.phase === PICK) {
      h += '<div class="pick">' + startPhases().map(function (p) { return '<button data-act="goto" data-id="' + p.id + '">' + esc(p.label) + '</button>'; }).join('') + '</div>';
    } else if (ST.phase === TAXI) {
      var u = curUnit();
      u.members.forEach(function (p) {
        h += sectionLabel(p.label);
        p.items.forEach(function (it) { h += itemHtml(it, p); });
        (p.notes || []).forEach(function (n) { h += noteHtml(n, 'pnote'); });
      });
    } else {
      var p = curPhase();
      if (p) {
        if (p.id === CABIN.phase && p.items.some(function (it) { return !ST.checked[it.id]; }))
          h += '<button class="group" data-act="cabinGroup">' + esc(CABIN.label) + '</button>';
        if (p.id === GROUP.phase && p.items.some(function (it) { return it.item !== GROUP.exclude && !ST.checked[it.id]; }))
          h += '<button class="group" data-act="group">' + esc(GROUP.label) + '</button>';
        p.items.forEach(function (it) { h += itemHtml(it, p); });   // checked items stay visible (green) until the phase is complete
        (p.notes || []).forEach(function (n) { h += noteHtml(n, 'pnote'); });
      }
    }
    h += '<div class="foot">Source: ' + esc(DATA.airframe.source) + '.<br>' + esc(DATA.airframe.disclaimer) + '</div>';
    $('main').innerHTML = h;
  }
  function renderFlow() {
    var r = ST.phase === PICK ? null : RESETS[ST.phase];
    $('flow').innerHTML = r ? '<button class="flowbtn" data-act="openConfirm"><b>' + esc(r.btn) + '</b><small>' + esc(r.sub) + '</small></button>' : '';
  }
  function targetLines(id) {
    // split "CLIMB (NO EARLIER THAN 400' AGL)" into the name and its parenthetical, as in the wireframe
    var l = phases()[pIdx(id)].label, m = l.match(/^(.*?)\s*(\([^)]*\))$/);
    return m ? [m[1], m[2]] : [l, ''];
  }
  function renderConfirm() {
    var el = $('confirm');
    if (!ui.confirm) { el.hidden = true; el.innerHTML = ''; $('main').hidden = false; $('flow').hidden = false; $('bar').hidden = false; return; }
    el.hidden = false;
    $('main').hidden = true; $('flow').hidden = true; $('bar').hidden = true;
    var r = RESETS[ui.confirm], tl = targetLines(r.target);
    el.innerHTML =
      '<div class="cf">' +
        '<div class="enter"><div class="k">ENTERING:</div><div class="v">' + esc(tl[0]) + '</div>' + (tl[1] ? '<div class="v2">' + esc(tl[1]) + '</div>' : '') + '</div>' +
        '<div class="cnote">Clears checks from ' + esc(tl[0]) + ' onward.<br>Earlier phases stay checked.</div>' +
        '<button class="hold" id="holdBtn"><span class="fill" id="holdFill"></span><span class="lbl">HOLD 1.5 SEC<br>TO CONFIRM</span></button>' +
        '<button class="cancel" data-act="cancelConfirm">✕ CANCEL<br><small style="font-size:15px;font-weight:700">tap = stay on ' + esc(phases()[pIdx(ui.confirm)].label) + '</small></button>' +
      '</div>';
    bindHold();
  }
  function holdResetFill() {
    if (hold.raf) cancelAnimationFrame(hold.raf);
    hold.raf = null; hold.start = 0;
    var f = $('holdFill'); if (f) f.style.width = '0';
  }
  function holdTick() {
    var f = $('holdFill'); if (!f || !hold.start) return;
    var pct = Math.min(100, (performance.now() - hold.start) / HOLD_MS * 100);
    f.style.width = pct + '%';
    if (pct < 100) hold.raf = requestAnimationFrame(holdTick);
  }
  function holdStart(e) {
    e.preventDefault();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch (x) {}
    holdResetFill();
    hold.start = performance.now();
    hold.raf = requestAnimationFrame(holdTick);
    hold.timer = setTimeout(function () { holdResetFill(); confirmReset(); }, HOLD_MS);
  }
  function holdEnd() { clearTimeout(hold.timer); hold.timer = null; holdResetFill(); }
  function bindHold() {
    var b = $('holdBtn'); if (!b) return;
    b.addEventListener('pointerdown', holdStart);
    ['pointerup', 'pointercancel'].forEach(function (ev) { b.addEventListener(ev, holdEnd); });
    b.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  }
  function confirmReset() {
    var r = RESETS[ui.confirm]; if (!r) return;
    ui.confirm = null;
    restartFrom(r.target);
  }
  function renderBar() {
    $('bar').innerHTML = '<button class="btn" data-act="restartHere">↺ RESTART FROM THIS PHASE (double-tap)</button>';
  }

  /* ---------- NEW FLIGHT: 2-second press-and-hold in the header ---------- */
  var NF_HOLD_MS = 2000;
  var nf = { timer: null, raf: null, start: 0 };
  function newFlight() {
    var kp = ST.prefs;                 // same as the old double-tap NEW FLIGHT: clear all, unlock, first phase, keep prefs
    clearTimeout(advTimer); advTimer = null;
    ST = defaults(); ST.prefs = kp; ST.phase = phases()[0].id;
    ui.sheet = null; ui.confirm = null;
    save(); render(); $('main').scrollTop = 0;
  }
  function nfFill(pct) { var f = $('nfFill'); if (f) f.style.width = pct + '%'; }
  function nfEnd() {
    clearTimeout(nf.timer); nf.timer = null;
    if (nf.raf) cancelAnimationFrame(nf.raf);
    nf.raf = null; nf.start = 0; nfFill(0);
  }
  function nfTick() {
    if (!nf.start) return;
    var pct = Math.min(100, (performance.now() - nf.start) / NF_HOLD_MS * 100);
    nfFill(pct);
    if (pct < 100) nf.raf = requestAnimationFrame(nfTick);
  }
  function nfStart(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch (x) {}
    nfEnd();
    nf.start = performance.now();
    nf.raf = requestAnimationFrame(nfTick);
    nf.timer = setTimeout(function () { nfEnd(); newFlight(); }, NF_HOLD_MS);
  }
  function bindNewFlight() {
    var b = $('nfBtn'); if (!b) return;
    b.addEventListener('pointerdown', nfStart);
    ['pointerup', 'pointercancel'].forEach(function (ev) { b.addEventListener(ev, nfEnd); });
    b.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  }

  /* ---------- phases sheet ---------- */
  function renderSheet() {
    var el = $('sheet');
    if (!ui.sheet) { el.hidden = true; el.innerHTML = ''; return; }
    el.hidden = false;
    var h = '<div class="sheet">';
    if (ui.sheet === 'phases') {
      h += '<div class="sh"><span>PHASES</span><button class="x" data-act="closeSheet">CLOSE</button></div>';
      units().forEach(function (u) {
        if (u.id === PICK) return;
        var locked = isLockedUnit(u.id);
        var label = u.id === TAXI ? u.members.map(function (m) { return m.label; }).join(' · ') : u.members[0].label;
        var isCur = u.id === ST.phase || (u.id === TAXI && TAXI_MEMBERS.indexOf(ST.phase) >= 0);
        if (locked) {
          h += '<div class="prow locked"><button class="go" disabled>🔒 ' + esc(label) + '</button><button class="rs" disabled>LOCKED</button></div>';
        } else {
          h += '<div class="prow"><button class="go' + (isCur ? ' cur' : '') + '" data-act="goto" data-id="' + u.id + '">' + esc(label) + '</button>' +
            '<button class="rs" data-act="restartAt" data-id="' + u.id + '">↺ Restart from here<br>(double-tap)</button></div>';
        }
      });
    }
    el.innerHTML = h + '</div>';
  }

  /* ---------- emergency ---------- */
  function proc(id) { var p = DATA.emergency.procedures; for (var i = 0; i < p.length; i++) if (p[i].id === id) return p[i]; return null; }
  function renderEmerg() {
    var el = $('emerg');
    if (!ui.emerg) { el.hidden = true; el.innerHTML = ''; return; }
    el.hidden = false;
    var h, list = DATA.emergency.procedures;
    if (ui.emerg === 'list') {
      h = '<div class="eh"><button class="back" data-act="emClose">BACK TO<br>CHECKLIST</button><h1>EMERGENCY PROCEDURES</h1></div><div class="eb">';
      var ia = DATA.emergency.immediate.map(proc);
      ia.forEach(function (p) { h += '<button class="pbtn" data-act="emOpen" data-id="' + p.id + '">' + esc(p.ia.title) + '</button>'; });
      list.forEach(function (p) { if (ia.indexOf(p) < 0) h += '<button class="pbtn" data-act="emOpen" data-id="' + p.id + '">' + esc(p.title) + '</button>'; });
      h += '</div>';
    } else {
      var p = proc(ui.emerg), n = 0;
      h = '<div class="eh"><button class="back" data-act="emClose">BACK TO<br>CHECKLIST</button><h1>' + esc(p.title) + '</h1></div><div class="eb">';
      h += '<button class="pbtn" data-act="emList">‹ EMERGENCY PROCEDURES</button>';
      if (p.ia) h += '<div class="iabox">' + p.ia.items.map(function (x) { return '<div class="r"><span>' + esc(x.item) + '</span><span>' + esc(x.action || '') + '</span></div>'; }).join('') + '</div>';
      p.steps.forEach(function (s, i) {
        if (s.t === 'step') {
          n++; var k = p.id + ':' + i, d = ui.emDone[k];
          h += '<button class="step' + (d ? ' done' : '') + '" data-act="emStep" data-k="' + k + '"><span class="num">' + n + '</span><span class="body"><span class="i">' + esc(s.item) + '</span>' + (s.action ? '<span class="a">' + esc(s.action) + '</span>' : '') +
            (s.sub || []).map(function (x) { return '<span class="sub">' + esc(x.t) + (x.a ? ' <b>' + esc(x.a) + '</b>' : '') + '</span>'; }).join('') + '</span></button>';
        } else if (s.t === 'cond') h += '<div class="cond">' + esc(s.text) + '</div>';
        else if (s.t === 'note') h += noteHtml({ k: s.k, text: s.text, t: s.text }, 'pnote');
        else if (s.t === 'ref') h += '<div class="reftxt">' + esc(s.text) + '</div>';
        else h += '<div class="plain">' + esc(s.text) + '</div>';
      });
      h += '</div>';
    }
    el.innerHTML = h;
  }

  function render() {
    if (ST.prefs.theme === 'red') ST.prefs.theme = 'night';
    var app = $('app'); app.dataset.theme = ST.prefs.theme;
    renderHeader(); bindNewFlight(); renderMain(); renderFlow(); renderBar(); renderSheet(); renderEmerg(); renderConfirm();
  }

  /* ---------- events ---------- */
  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-act]');
    if (!t) { if (ui.sheet && e.target.id === 'sheet') { ui.sheet = null; renderSheet(); } return; }
    var a = t.dataset.act, id = t.dataset.id;
    switch (a) {
      case 'check': check(id); break;
      case 'group': groupCheck(); break;
      case 'cabinGroup': cabinGroup(); break;
      case 'goto': goTo(id); break;
      case 'openConfirm': ui.confirm = ST.phase; renderConfirm(); break;
      case 'cancelConfirm': holdEnd(); ui.confirm = null; renderConfirm(); break;
      case 'phases': ui.sheet = 'phases'; renderSheet(); break;
      case 'closeSheet': ui.sheet = null; renderSheet(); break;
      case 'night': ST.prefs.theme = ST.prefs.theme === 'night' ? 'day' : 'night'; save(); render(); break;
      case 'restartHere': dbl('rh', restartHere); break;
      case 'restartAt': dbl('r:' + id, function () { restartFrom(id); }); break;
      case 'emerg': ui.emerg = 'list'; renderEmerg(); break;
      case 'emClose': ui.emerg = null; ui.emDone = {}; renderEmerg(); break;
      case 'emList': ui.emerg = 'list'; renderEmerg(); break;
      case 'emOpen': ui.emerg = id; ui.emDone = {}; renderEmerg(); break;
      case 'emStep': (function () { var eb = document.querySelector('#emerg .eb'), y = eb.scrollTop; ui.emDone[t.dataset.k] = !ui.emDone[t.dataset.k]; renderEmerg(); document.querySelector('#emerg .eb').scrollTop = y; })(); break;
    }
  });

  /* ---------- boot ---------- */
  function boot(data) {
    DATA = data; ST = load();
    if (TAXI_MEMBERS.indexOf(ST.phase) >= 0) ST.phase = TAXI;
    if (ST.phase !== PICK && unitIndex(ST.phase) < 0) ST.phase = phases()[0].id;
    updateLock();
    render();
    if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) navigator.serviceWorker.register('sw.js').catch(function () {});
    var lock = function () { try { if (navigator.wakeLock && document.visibilityState === 'visible') navigator.wakeLock.request('screen').catch(function () {}); } catch (e) {} };
    lock(); document.addEventListener('visibilitychange', lock);
  }
  fetch('checklist.json').then(function (r) { return r.json(); }).then(boot).catch(function (err) {
    $('main').innerHTML = '<p style="padding:20px">Could not load checklist.json (' + esc(err.message) + '). Serve this folder over http(s).</p>';
  });
})();
