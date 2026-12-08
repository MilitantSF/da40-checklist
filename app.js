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
  var PICK = '__engine_start__';
  // BEFORE ENGINE START: one group tap checks items 1-23 except BAT MASTER SWITCH, which needs its own tap.
  var GROUP = { phase: 'before_engine_start', exclude: 'BAT MASTER SWITCH', label: 'CHECK ALL EXCEPT BAT MASTER SWITCH' };
  // CABIN INSPECTION: one grouped check. A single tap checks all 22 items; the items stay visible (green) until the phase is complete.
  var CABIN = { phase: 'cabin_inspection', label: 'CHECK ALL' };
  var ADVANCE_DELAY = 1000;  // green "<SECTION> COMPLETE" band shows ~1 s before the next section slides in
  var advTimer = null, bandTimer = null;
  // v8: six phases in the PHASES list; each holds the original paper headings as sections that advance one at a time.
  var GROUPS = [
    { id: 'preflight', label: 'PRE-FLIGHT', swipe: true,
      sections: ['cabin_inspection', 'left_wing_inspection', 'fuselage_empennage_inspection', 'right_wing_inspection', 'nose_engine_inspection', 'before_engine_start'] },
    { id: 'engine_startup', label: 'ENGINE STARTUP',
      sections: [PICK, 'engine_start_cold_engine', 'engine_start_warm_engine', 'engine_start_flooded_engine', 'when_engine_starts'] },
    { id: 'taxi', label: 'TAXI', sections: ['before_taxi', 'taxi', 'runup_position_a_c_into_wind_if_possible'] },
    { id: 'before_takeoff_climb', label: 'BEFORE TAKEOFF – CLIMB',
      sections: ['before_takeoff', 'climb_no_earlier_than_400_agl', 'climb_above_pattern_altitude'] },
    { id: 'cruise', label: 'CRUISE', sections: ['cruise_level_off', 'before_maneuvering'] },
    { id: 'descent_after_landing', label: 'DESCENT – AFTER LANDING',
      sections: ['descent_approach', 'before_landing', 'go_around', 'after_landing', 'engine_shutdown', 'postflight_inspection'] }
  ];
  var LOCK_GROUP = 3;        // reaching phase 4 (BEFORE TAKEOFF – CLIMB) locks phases 1-3
  var SWIPE_SECTIONS = GROUPS[0].sections;
  var UNDO = [];             // snapshots of ST.checked for the swipe sections (in memory only; cleared on section change)
  var transitioning = false;
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };

  /* ---------- state ---------- */
  function defaults() { return { phase: null, checked: {}, locked: false, prefs: { theme: 'day' } }; }
  function load() {
    var d = defaults();
    try {
      var s = JSON.parse(localStorage.getItem(KEY));
      if (s && s.checked) { d.phase = s.phase; d.checked = s.checked; d.locked = !!s.locked; if (s.prefs && s.prefs.theme) d.prefs.theme = s.prefs.theme; if (s.startChoice) d.startChoice = s.startChoice; }
    } catch (e) {}
    return d;
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(ST)); } catch (e) {} }

  /* ---------- flow: six phases, each made of paper-heading sections shown one at a time ---------- */
  var phases = function () { return DATA.phases; };
  function pIdx(id) { var p = phases(); for (var i = 0; i < p.length; i++) if (p[i].id === id) return i; return -1; }
  function isStart(p) { return !!p.variant; }
  function startPhases() { return phases().filter(isStart); }
  function isStartId(id) { var p = pIdx(id) >= 0 ? phases()[pIdx(id)] : null; return !!p && isStart(p); }
  function groupOf(sectionId) {
    for (var g = 0; g < GROUPS.length; g++) if (GROUPS[g].sections.indexOf(sectionId) >= 0) return g;
    return -1;
  }
  function curPhase() { return pIdx(ST.phase) >= 0 ? phases()[pIdx(ST.phase)] : null; }
  function sectionDone(id) {
    if (id === PICK) return false;
    var p = pIdx(id) >= 0 ? phases()[pIdx(id)] : null;
    if (!p || !p.items.length) return false;
    return p.items.every(function (it) { return ST.checked[it.id]; });
  }
  // Sections of a phase in flow order; the engine-start variants are alternatives (only the chosen one counts).
  function groupSections(g) {
    var out = [];
    GROUPS[g].sections.forEach(function (s) {
      if (isStartId(s)) { if (s === ST.startChoice) out.push(s); return; }
      out.push(s);
    });
    return out;
  }
  function nextSection(id) {
    var g = groupOf(id); if (g < 0) return null;
    if (id === PICK) return null;                    // the picker waits for a choice
    if (isStartId(id)) return 'when_engine_starts';  // after any start variant -> WHEN ENGINE STARTS
    var secs = GROUPS[g].sections, i = secs.indexOf(id);
    if (i + 1 < secs.length) {
      var n = secs[i + 1];
      if (isStartId(n)) { // next is the picker (or a variant if a choice exists)
        return ST.startChoice || PICK;
      }
      return n;
    }
    if (g + 1 < GROUPS.length) return GROUPS[g + 1].sections[0];
    return null;
  }
  // Phases 1-3 are locked once phase 4 (BEFORE TAKEOFF – CLIMB) has been reached.
  function isLockedGroup(g) { return !!ST.locked && g >= 0 && g < LOCK_GROUP; }
  function isLockedUnit(id) { return isLockedGroup(groupOf(id)); }
  function updateLock() { var g = groupOf(ST.phase); if (g >= LOCK_GROUP) ST.locked = true; }
  function remaining(p) { return p.items.filter(function (it) { return !ST.checked[it.id]; }); }
  function curDone() { var p = curPhase(); return !!p && p.items.length > 0 && p.items.every(function (it) { return ST.checked[it.id]; }); }
  function isSwipeSection(id) { return SWIPE_SECTIONS.indexOf(id) >= 0; }

  /* ---------- undo (swipe, CHECK ALL, BAT MASTER tap) ---------- */
  function snapshot() {
    UNDO.push(JSON.parse(JSON.stringify(ST.checked)));
    if (UNDO.length > 30) UNDO.shift();
  }
  function undoLast() {
    if (!UNDO.length || transitioning) return;
    cancelAdvance();
    ST.checked = UNDO.pop();
    save(); render();
  }

  /* ---------- actions ---------- */
  function cancelAdvance() {
    clearTimeout(advTimer); advTimer = null;
    clearTimeout(bandTimer); bandTimer = null;
    var b = $('band'); if (b) b.hidden = true;
    transitioning = false;
    var sl = $('slider'); if (sl) sl.classList.remove('slide-out', 'slide-in');
  }
  // Section complete: show the green "<SECTION> COMPLETE" band ~1 s, then slide in the next section.
  function scheduleAdvance() {
    clearTimeout(advTimer);
    advTimer = setTimeout(function () {
      advTimer = null;
      if (!curDone()) return;
      var from = ST.phase, n = nextSection(from);
      var label = phases()[pIdx(from)].label;
      var band = $('band');
      band.textContent = label + ' COMPLETE';
      band.hidden = false;
      transitioning = true;
      bandTimer = setTimeout(function () {
        bandTimer = null;
        band.hidden = true;
        if (!n) { transitioning = false; return; }   // last section: stay, all green
        var sl = $('slider');
        sl.classList.add('slide-out');
        bandTimer = setTimeout(function () {
          bandTimer = null;
          ST.phase = n; UNDO = []; updateLock(); save();
          sl.classList.remove('slide-out'); sl.classList.add('slide-in');
          $('main').scrollTop = 0;
          render();
          void sl.offsetWidth;
          sl.classList.remove('slide-in');
          transitioning = false;
        }, 350);
      }, ADVANCE_DELAY);
    }, 150);
  }
  function afterChange() {
    if (curDone() && !transitioning) scheduleAdvance();
    else if (!curDone() && !transitioning) { clearTimeout(advTimer); advTimer = null; }
    save(); render();
  }
  function check(id) {
    if (transitioning) return;
    if (ST.checked[id]) delete ST.checked[id]; else ST.checked[id] = true;   // tap again = uncheck
    afterChange();
  }
  function groupCheck() {
    var p = curPhase(); if (!p || p.id !== GROUP.phase || transitioning) return;
    snapshot();
    p.items.forEach(function (it) { if (it.item !== GROUP.exclude) ST.checked[it.id] = true; });
    afterChange();
  }
  function cabinGroup() {
    var p = curPhase(); if (!p || p.id !== CABIN.phase || transitioning) return;
    snapshot();
    p.items.forEach(function (it) { ST.checked[it.id] = true; });
    afterChange();
  }
  // PHASES list: go to a phase's first section with unchecked items, or its first section if all are done. Never clears checks.
  function groupTarget(g) {
    var secs = groupSections(g);
    for (var i = 0; i < secs.length; i++) {
      var s = secs[i];
      if (s === PICK) { if (!ST.startChoice) return PICK; continue; }
      if (!sectionDone(s)) return s;
    }
    return secs[0];
  }
  function goToGroup(gid) {
    var g = -1; for (var i = 0; i < GROUPS.length; i++) if (GROUPS[i].id === gid) g = i;
    if (g < 0 || isLockedGroup(g)) return;
    cancelAdvance();
    ST.phase = groupTarget(g); UNDO = []; ui.sheet = null; updateLock(); save(); render(); $('main').scrollTop = 0;
  }
  function goTo(id) {   // engine-start picker choice
    if (isLockedUnit(id) || transitioning) return;
    if (isStartId(id)) ST.startChoice = id;
    cancelAdvance();
    ST.phase = id; UNDO = []; ui.sheet = null; updateLock(); save(); render(); $('main').scrollTop = 0;
  }
  // Paper-order list of sections, used by the hold-to-confirm resets (TAXI BACK / MISSED APPROACH).
  function flowOrder() {
    var out = [];
    GROUPS.forEach(function (g) { g.sections.forEach(function (s) { if (s !== PICK) out.push(s); }); });
    return out;
  }
  function clearFrom(id) {
    var fo = flowOrder(), i0 = fo.indexOf(id); if (i0 < 0) return;
    for (var i = i0; i < fo.length; i++) {
      var p = phases()[pIdx(fo[i])];
      if (p) p.items.forEach(function (it) { delete ST.checked[it.id]; });
    }
    if (fo.slice(i0).some(isStartId)) delete ST.startChoice;
  }
  function resetTo(id) {   // only used by the TAXI BACK / MISSED APPROACH confirm screen
    if (isLockedUnit(id)) return;
    cancelAdvance();
    clearFrom(id);
    UNDO = [];
    ST.phase = id; ui.sheet = null; updateLock(); save(); render(); $('main').scrollTop = 0;
  }

  /* ---------- checklist ---------- */
  function noteHtml(n, cls) {
    var pre = n.k ? '<b>' + esc(n.k) + ':</b> ' : '';
    return '<div class="' + cls + (n.k ? ' ' + n.k : '') + '">' + pre + esc(n.t) + '</div>';
  }
  function itemPre(it) { return (it.night ? '(NIGHT ONLY) ' : '') + (it.ifr ? '(IFR ONLY) ' : ''); }
  // tap-checkbox row (every phase outside the pre-flight swipe sections)
  function itemHtml(it) {
    var pre = itemPre(it);
    var done = !!ST.checked[it.id];
    var h = '<button class="item' + (done ? ' done' : '') + '" data-act="check" data-id="' + it.id + '" aria-pressed="' + done + '"><span class="chk">' + (done ? '\u2713' : '') + '</span><span class="txt">';
    h += '<span class="nm">' + esc(pre + it.item) + '</span>';
    if (it.action) h += '<span class="ac">' + esc(it.action) + '</span>';
    (it.sub || []).forEach(function (s) { h += '<span class="sub">' + esc(s.t) + (s.a ? ' <b>' + esc(s.a) + '</b>' : '') + '</span>'; });
    (it.notes || []).forEach(function (n) { h += noteHtml(n, 'note'); });
    return h + '</span></button>';
  }
  // swipe row: "ITEM / ACTION" (item regular, action bold, muted slash). The slash stays glued to the first action word when a line wraps.
  function swipeLine(it) {
    var h = '<span class="ln"><span class="nm">' + esc(itemPre(it) + it.item) + '</span>';
    if (it.action) {
      var a = String(it.action), m = a.match(/^(\S+)([\s\S]*)$/), first = m ? m[1] : a, rest = m ? m[2] : '';
      h += '<span class="nowrap"><span class="sep">/</span><span class="ac">' + esc(first) + '</span></span>' + (rest ? '<span class="ac">' + esc(rest) + '</span>' : '');
    }
    (it.sub || []).forEach(function (s) { h += '<span class="sub">' + esc(s.t) + (s.a ? ' <b>' + esc(s.a) + '</b>' : '') + '</span>'; });
    (it.notes || []).forEach(function (n) { h += noteHtml(n, 'note'); });
    return h + '</span>';
  }
  function renderHeader() {
    var p = curPhase();
    var title = ui.confirm ? 'Confirm reset' : (ST.phase === PICK ? '' : (p ? p.label : ''));
    var night = ST.prefs.theme === 'night';
    // Header, left to right: PHASES (left edge) | EMERGENCY (single line) | NIGHT MODE (centered in the free space) | NEW FLIGHT (hold 3 s, right edge)
    $('hdr').innerHTML =
      '<div class="hrow"><button class="hbtn" data-act="phases">PHASES</button>' +
      '<button class="em-btn" data-act="emerg">EMERGENCY</button>' +
      '<span class="hsp"></span>' +
      '<button class="hbtn" data-act="night" aria-pressed="' + night + '">NIGHT<br>MODE</button>' +
      '<span class="hsp"></span>' +
      '<button class="hbtn nf" id="nfBtn"><span class="fill" id="nfFill"></span><span class="lbl">NEW<br>FLIGHT</span></button></div>' +
      '<div class="ttl"><div class="n">' + esc(title) + '</div></div>';
  }
  var SW = { p: null, rows: [], rail: null, g: -1 };   // swipe-section DOM refs (rebuilt on every render)
  function gateIndex(p) {
    if (p.id !== GROUP.phase) return -1;
    for (var i = 0; i < p.items.length; i++) if (p.items[i].item === GROUP.exclude) return i;
    return -1;
  }
  function renderMain() {
    var main = $('main'), keep = main.dataset.sec === ST.phase ? main.scrollTop : 0, h = '', p = curPhase();
    var swipe = ST.phase !== PICK && !!p && isSwipeSection(p.id);
    SW = { p: null, rows: [], rail: null, g: -1 };
    main.classList.toggle('swipe', swipe);
    if (ST.phase === PICK) {
      h += '<div class="pick">' + startPhases().map(function (s) { return '<button data-act="goto" data-id="' + s.id + '">' + esc(s.label) + '</button>'; }).join('') + '</div>';
    } else if (swipe) {
      var g = gateIndex(p);
      h += '<div class="rows" id="rows">';
      p.items.forEach(function (it, i) {
        if (i === g) h += '<div class="srow gate" data-i="' + i + '" role="button"><span class="chk"></span>' + swipeLine(it) + '<span class="tag">TAP TO<br>CONFIRM</span></div>';
        else h += '<div class="srow" data-i="' + i + '">' + swipeLine(it) + '</div>';
      });
      h += '<div class="rail" id="rail" aria-hidden="true"><div class="fill"></div><div class="lbl">SWIPE</div><div class="brk" hidden></div></div></div>';
      (p.notes || []).forEach(function (n) { h += noteHtml(n, 'pnote'); });
      // CHECK ALL lives at the bottom of the checklist, with UNDO beside it
      h += '<div class="tools"><button class="undo" id="undoBtn" data-act="undo">\u21B6 UNDO</button>' +
        (p.id === CABIN.phase || p.id === GROUP.phase ? '<button class="group" id="checkAllBtn" data-act="' + (p.id === CABIN.phase ? 'cabinGroup' : 'group') + '">' + esc(p.id === CABIN.phase ? CABIN.label : GROUP.label) + '</button>' : '') + '</div>';
    } else if (p) {
      p.items.forEach(function (it) { h += itemHtml(it); });   // checked items stay visible (green) until the section is complete
      (p.notes || []).forEach(function (n) { h += noteHtml(n, 'pnote'); });
    }
    h += '<div class="foot">Source: ' + esc(DATA.airframe.source) + '.<br>' + esc(DATA.airframe.disclaimer) + '</div>';
    main.innerHTML = h;
    main.dataset.sec = ST.phase;
    main.scrollTop = keep;
    if (swipe) {
      SW.p = p; SW.g = gateIndex(p); SW.rail = $('rail');
      SW.rows = Array.prototype.slice.call(main.querySelectorAll('.srow'));
      paintSwipe();
    }
  }
  function paintSwipe() {
    if (!SW.p || !SW.rail) return;
    var p = SW.p, g = SW.g, n = p.items.length, rows = SW.rows;
    rows.forEach(function (r, i) {
      var d = !!ST.checked[p.items[i].id];
      r.classList.toggle('done', d);
      if (i === g) { r.setAttribute('aria-pressed', d); r.querySelector('.chk').textContent = d ? '\u2713' : ''; r.querySelector('.tag').style.visibility = d ? 'hidden' : ''; }
    });
    var last = rows[n - 1];
    SW.rail.style.height = (last.offsetTop + last.offsetHeight) + 'px';
    var brk = SW.rail.querySelector('.brk');
    if (g >= 0) { brk.hidden = false; brk.style.top = (rows[g].offsetTop - 3) + 'px'; brk.style.height = (rows[g].offsetHeight + 6) + 'px'; } else brk.hidden = true;
    var k = 0; while (k < n && ST.checked[p.items[k].id]) k++;
    var fill = SW.rail.querySelector('.fill');
    fill.style.height = (k === 0 ? 0 : rows[k - 1].offsetTop + rows[k - 1].offsetHeight) + 'px';
    fill.classList.toggle('on', k > 0);
    var covered = true;
    for (var i = 0; i < n; i++) if (i !== g && !ST.checked[p.items[i].id]) covered = false;
    var ca = $('checkAllBtn'); if (ca) ca.hidden = covered;
    var ub = $('undoBtn'); if (ub) ub.disabled = !UNDO.length;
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
    if (!ui.confirm) { el.hidden = true; el.innerHTML = ''; $('stage').hidden = false; $('flow').hidden = false; return; }
    el.hidden = false;
    $('stage').hidden = true; $('flow').hidden = true;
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
    resetTo(r.target);
  }

  /* ---------- NEW FLIGHT: 3-second press-and-hold in the header ---------- */
  var NF_HOLD_MS = 3000;
  var nf = { timer: null, raf: null, start: 0 };
  function newFlight() {
    var kp = ST.prefs;                 // same as the old double-tap NEW FLIGHT: clear all, unlock, first phase, keep prefs
    cancelAdvance();
    UNDO = [];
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
      GROUPS.forEach(function (g, gi) {
        var locked = isLockedGroup(gi);
        var isCur = gi === groupOf(ST.phase);
        if (locked) {
          h += '<div class="prow locked"><button class="go" disabled>\uD83D\uDD12 ' + esc(g.label) + '</button><span class="lk">LOCKED</span></div>';
        } else {
          h += '<div class="prow"><button class="go' + (isCur ? ' cur' : '') + '" data-act="gotoGroup" data-id="' + g.id + '">' + esc(g.label) + '</button></div>';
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
    renderHeader(); bindNewFlight(); renderMain(); renderFlow(); renderSheet(); renderEmerg(); renderConfirm();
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
      case 'gotoGroup': goToGroup(id); break;
      case 'undo': undoLast(); break;
      case 'openConfirm': ui.confirm = ST.phase; renderConfirm(); break;
      case 'cancelConfirm': holdEnd(); ui.confirm = null; renderConfirm(); break;
      case 'phases': ui.sheet = 'phases'; renderSheet(); break;
      case 'closeSheet': ui.sheet = null; renderSheet(); break;
      case 'night': ST.prefs.theme = ST.prefs.theme === 'night' ? 'day' : 'night'; save(); render(); break;
      case 'emerg': ui.emerg = 'list'; renderEmerg(); break;
      case 'emClose': ui.emerg = null; ui.emDone = {}; renderEmerg(); break;
      case 'emList': ui.emerg = 'list'; renderEmerg(); break;
      case 'emOpen': ui.emerg = id; ui.emDone = {}; renderEmerg(); break;
      case 'emStep': (function () { var eb = document.querySelector('#emerg .eb'), y = eb.scrollTop; ui.emDone[t.dataset.k] = !ui.emDone[t.dataset.k]; renderEmerg(); document.querySelector('#emerg .eb').scrollTop = y; })(); break;
    }
  });

  /* ---------- swipe sections (PRE-FLIGHT): right-edge rail ---------- */
  var TAP_SLOP = 10;          // px: max finger travel for a BAT MASTER tap
  var EDGE = 70;              // px: auto-scroll zone at top/bottom of the visible list
  var DWELL = 350;            // ms: thumb must rest in the edge zone before auto-scroll starts
  var SP = null, autoRAF = null;
  function rowAtY(clientY) {
    var rows = SW.rows, best = -1;
    for (var i = 0; i < rows.length; i++) { if (clientY >= rows[i].getBoundingClientRect().top) best = i; else break; }
    return best < 0 ? 0 : best;
  }
  function inRailX(x) { if (!SW.rail) return false; var r = SW.rail.getBoundingClientRect(); return x >= r.left && x <= r.right + 1; }
  function onGateRow(x, y) {
    var g = SW.g; if (g < 0 || !SW.rows[g]) return false;
    var r = SW.rows[g].getBoundingClientRect();
    return y >= r.top - 3 && y <= r.bottom + 3 && x >= r.left && x <= r.right;
  }
  function pulseGate() {
    var g = SW.g; if (g < 0 || ST.checked[SW.p.items[g].id]) return;
    var r = SW.rows[g]; r.classList.remove('armed'); void r.offsetWidth; r.classList.add('armed');
  }
  // In-order fill: extend the contiguous checked prefix from the top through row i, never across an unchecked gate.
  function fillTo(i) {
    var g = SW.g, items = SW.p.items, changed = false, limit = i;
    if (g >= 0 && !ST.checked[items[g].id] && i >= g) { limit = g - 1; pulseGate(); }
    for (var k = 0; k <= limit; k++) { if (!ST.checked[items[k].id]) { ST.checked[items[k].id] = true; changed = true; } }
    if (changed) { paintSwipe(); save(); }
  }
  function processAt(y) {
    if (!SP || !SP.swipe) return;
    var i = rowAtY(y), items = SW.p.items;
    var a = SP.lastRow == null ? i : SP.lastRow, lo = Math.min(a, i), hi = Math.max(a, i);
    var g = SW.g;
    for (var k = lo; k <= hi; k++) {
      if (g >= 0 && k === g && !ST.checked[items[g].id]) { pulseGate(); continue; }
      if (g >= 0 && k > g && !ST.checked[items[g].id]) continue;   // rows past an unchecked gate are never filled
      fillTo(k);
    }
    SP.lastRow = i;
  }
  function autoScroll(ts) {
    if (!SP || !SP.swipe) { autoRAF = null; return; }
    var main = $('main'), r = main.getBoundingClientRect(), dir = 0;
    if (SP.y > r.bottom - EDGE) dir = 1;
    else if (SP.y < r.top + EDGE && main.scrollTop > 0) dir = -1;
    if (SP.stillY == null || Math.abs(SP.y - SP.stillY) > 6) { SP.stillY = SP.y; SP.stillT = ts; }
    if (dir && ts - SP.stillT >= DWELL && main.scrollHeight > main.clientHeight) {
      var depth = dir > 0 ? SP.y - (r.bottom - EDGE) : (r.top + EDGE) - SP.y;
      var v = dir * Math.min(9, depth * 0.15 + 1.5);
      var before = main.scrollTop; main.scrollTop += v;
      if (main.scrollTop !== before) processAt(SP.y);
    }
    autoRAF = SP && SP.swipe ? requestAnimationFrame(autoScroll) : null;
  }
  (function bindSwipe() {
    var main = $('main');
    main.addEventListener('pointerdown', function (e) {
      if (!SW.p || transitioning || ui.sheet || ui.emerg) return;
      if (SP) return;
      var railHit = inRailX(e.clientX), gateHit = onGateRow(e.clientX, e.clientY);
      SP = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, moved: 0,
             swipe: railHit && !gateHit, gateTap: gateHit, lastRow: null };
      if (SP.swipe) {
        try { main.setPointerCapture(e.pointerId); } catch (x) {}
        SW.rail.classList.add('active');
        snapshot();
        processAt(e.clientY);
        e.preventDefault();
      }
    });
    main.addEventListener('pointermove', function (e) {
      if (!SP || e.pointerId !== SP.id) return;
      SP.x = e.clientX; SP.y = e.clientY;
      SP.moved = Math.max(SP.moved, Math.hypot(e.clientX - SP.x0, e.clientY - SP.y0));
      if (!SP.swipe) return;
      var evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
      if (evs.length) evs.forEach(function (c) { processAt(c.clientY); }); else processAt(e.clientY);
      if (!autoRAF) autoRAF = requestAnimationFrame(autoScroll);
    });
    function end(e, cancelled) {
      if (!SP || e.pointerId !== SP.id) return;
      var p = SP; SP = null;
      if (SW.rail) SW.rail.classList.remove('active');
      if (autoRAF) { cancelAnimationFrame(autoRAF); autoRAF = null; }
      if (p.swipe) {
        if (!cancelled) processAt(e.clientY);
        if (UNDO.length && JSON.stringify(UNDO[UNDO.length - 1]) === JSON.stringify(ST.checked)) UNDO.pop();   // swipe changed nothing
        save(); paintSwipe(); afterChange();
        return;   // lifting at the end of a swipe is never a tap
      }
      if (!cancelled && p.gateTap && p.moved < TAP_SLOP && onGateRow(e.clientX, e.clientY) && SW.p) {
        var g = SW.g, id = SW.p.items[g].id;
        if (!ST.checked[id]) { snapshot(); ST.checked[id] = true; SW.rows[g].classList.remove('armed'); afterChange(); }
      }
    }
    main.addEventListener('pointerup', function (e) { end(e, false); });
    main.addEventListener('pointercancel', function (e) { end(e, true); });
    window.addEventListener('resize', function () { paintSwipe(); });
  })();

  /* ---------- boot ---------- */
  function boot(data) {
    DATA = data; ST = load();
    if (ST.phase === '__taxiing__') {   // v7 saved state: combined Taxiing -> first of its sections not yet done
      var tx = ['when_engine_starts', 'before_taxi', 'taxi', 'runup_position_a_c_into_wind_if_possible'];
      ST.phase = tx.filter(function (s) { return !sectionDone(s); })[0] || tx[0];
    }
    if (isStartId(ST.phase) && !ST.startChoice) ST.startChoice = ST.phase;
    if (ST.phase !== PICK && groupOf(ST.phase) < 0) ST.phase = phases()[0].id;
    updateLock();
    render();
    window.__da40 = { state: function () { return JSON.parse(JSON.stringify(ST)); }, undo: function () { return UNDO.length; } };
    if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) navigator.serviceWorker.register('sw.js').catch(function () {});
    var lock = function () { try { if (navigator.wakeLock && document.visibilityState === 'visible') navigator.wakeLock.request('screen').catch(function () {}); } catch (e) {} };
    lock(); document.addEventListener('visibilitychange', lock);
  }
  fetch('checklist.json').then(function (r) { return r.json(); }).then(boot).catch(function (err) {
    $('main').innerHTML = '<p style="padding:20px">Could not load checklist.json (' + esc(err.message) + '). Serve this folder over http(s).</p>';
  });
})();
