/* DA40 phase-based checklist — prototype. Not for flight use. */
(function () {
  'use strict';
  var KEY = 'da40.state.v2';
  var DATA = null, ST = null;
  var ui = { sheet: null, emerg: null, emCat: null, emFrom: null, emDone: {}, emUndo: {}, emScroll: {}, confirm: null };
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
  // v9: hard stops. Each row below is matched by section + exact paper text and gets the BAT MASTER treatment:
  // a swipe stops on the row above it, the row shakes amber (TAP TO CONFIRM), only a clean tap checks it, CHECK ALL skips it.
  // v10: 9 hard stops (Steven's correction: 23 -> 9). Matched by section + exact paper text.
  var HARD_STOPS = [
    ['before_engine_start', 'BAT MASTER SWITCH', 'ON'],
    ['when_engine_starts', 'ALTERNATOR SWITCH', 'ON'],
    ['when_engine_starts', 'AVIONICS MASTER', 'ON'],
    ['before_taxi', 'FLAPS', 'T/O'],
    ['before_taxi', 'ATIS/WX', 'OBTAIN'],
    ['climb_above_pattern_altitude', 'PROP LEVER', '2400 RPM'],
    ['descent_approach', 'ATIS/WX', 'OBTAIN'],
    ['engine_shutdown', 'AVIONICS MASTER SWITCH', 'OFF'],
    ['engine_shutdown', 'IGNITION SWITCH', 'OFF, REMOVE KEY']
  ];

  var HS_FOUND = [];          // filled at boot: one entry per HARD_STOPS row that matched exactly one item
  // v10: CHECK ALL at the bottom of every PRE-FLIGHT checklist page; checks every row except the hard stops.
  function checkAllLabel(p) { return gatesOf(p).length ? 'CHECK ALL EXCEPT TAP TO CONFIRM' : 'CHECK ALL'; }
  var ADVANCE_DELAY = 1000;  // green "<SECTION> COMPLETE" band shows ~1 s (v9: no automatic slide; NEXT advances)
  var advTimer = null, bandTimer = null, navTok = 0;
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
  // v9: every checklist in all six phases uses the swipe rail (the engine-start picker is not a checklist).
  var CHECKALL = {}; GROUPS[0].sections.forEach(function (x) { CHECKALL[x] = 1; });
  var SWIPE_SECTIONS = []; GROUPS.forEach(function (g) { g.sections.forEach(function (s) { if (s !== PICK) SWIPE_SECTIONS.push(s); }); });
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
    var ul = UL();
    ul.push(JSON.parse(JSON.stringify(CK())));
    if (ul.length > 30) ul.shift();
  }
  function undoLast() {
    if (!UNDO.length || transitioning) return;
    cancelAdvance();
    ST.checked = UNDO.pop();
    if (!curDone()) bandFor = null;
    save(); render();
  }

  /* ---------- actions ---------- */
  function cancelAdvance() {
    stopScroll();
    clearTimeout(advTimer); advTimer = null;
    clearTimeout(bandTimer); bandTimer = null;
    navTok++;
    var b = $('band'); if (b) b.hidden = true;
    transitioning = false;
    var sl = $('slider'); if (sl) sl.classList.remove('slide-out', 'slide-in');
  }
  // Section complete: show the green "<SECTION> COMPLETE" band ~1 s. v9: no automatic slide; the NEXT button advances.
  var bandFor = null;
  function showBand() {
    clearTimeout(advTimer);
    advTimer = setTimeout(function () {
      advTimer = null;
      if (!curDone()) return;
      var band = $('band');
      band.textContent = phases()[pIdx(ST.phase)].label + ' COMPLETE';
      band.hidden = false;
      clearTimeout(bandTimer);
      bandTimer = setTimeout(function () { bandTimer = null; band.hidden = true; }, ADVANCE_DELAY);
    }, 150);
  }
  function hideBand() { clearTimeout(advTimer); advTimer = null; clearTimeout(bandTimer); bandTimer = null; var b = $('band'); if (b) b.hidden = true; }
  function afterChange() {
    if (curDone()) { if (bandFor !== ST.phase) { bandFor = ST.phase; showBand(); } }
    else { bandFor = null; hideBand(); }
    save(); render();
    if (curDone()) revealTools();
  }
  function check(id) {
    if (transitioning) return;
    if (ST.checked[id]) delete ST.checked[id]; else ST.checked[id] = true;   // tap again = uncheck
    afterChange();
  }
  // CHECK ALL: every row except the hard stops (exactly as BAT MASTER was handled in v8).
  function checkAll() {
    var p = curPhase(); if (!p || !CHECKALL[p.id] || transitioning) return;
    snapshot();
    p.items.forEach(function (it) { if (!it.hardStop) ST.checked[it.id] = true; });
    afterChange();
  }
  // NEXT button label: another checklist in this phase -> "NEXT: <SECTION>"; last checklist of phases 1-5 -> "PROCEED TO <PHASE>";
  // last checklist of the final phase -> "NEXT CHECKLIST" (opens the PHASES list; never clears anything).
  function nextLabel(id) {
    var n = nextSection(id);
    if (!n) return 'NEXT CHECKLIST';
    var g = groupOf(id), gn = groupOf(n);
    if (gn === g) return 'NEXT: ' + phases()[pIdx(n)].label;
    return 'PROCEED TO ' + GROUPS[gn].label;
  }
  function goNext() {
    if (transitioning || !curDone()) return;
    var n = nextSection(ST.phase);
    if (!n) { ui.sheet = 'phases'; renderSheet(); return; }   // final checklist: open the phase list
    if (isLockedUnit(n)) return;
    cancelAdvance();
    var tok = navTok, sl = $('slider');
    transitioning = true;
    sl.classList.add('slide-out');
    setTimeout(function () {
      if (tok !== navTok) return;
      stopScroll(); ST.phase = n; UNDO = []; bandFor = null; updateLock(); save();
      sl.classList.remove('slide-out'); sl.classList.add('slide-in');
      render(); $('main').scrollTop = 0;
      void sl.offsetWidth;
      sl.classList.remove('slide-in');
      transitioning = false;
    }, 350);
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
    ST.phase = groupTarget(g); UNDO = []; bandFor = null; ui.sheet = null; updateLock(); save(); render(); $('main').scrollTop = 0;
  }
  function goTo(id) {   // engine-start picker choice
    if (isLockedUnit(id) || transitioning) return;
    if (isStartId(id)) ST.startChoice = id;
    cancelAdvance();
    ST.phase = id; UNDO = []; bandFor = null; ui.sheet = null; updateLock(); save(); render(); $('main').scrollTop = 0;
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
  function swipeLine(it, noNotes) {
    var h = '<span class="ln"><span class="nm">' + esc(itemPre(it) + it.item) + '</span>';
    if (it.action) {
      var a = String(it.action), m = a.match(/^(\S+)([\s\S]*)$/), first = m ? m[1] : a, rest = m ? m[2] : '';
      h += '<span class="nowrap"><span class="sep">/</span><span class="ac">' + esc(first) + '</span></span>' + (rest ? '<span class="ac">' + esc(rest) + '</span>' : '');
    }
    (it.sub || []).forEach(function (s) { h += '<span class="sub">' + esc(s.t) + (s.a ? ' <b>' + esc(s.a) + '</b>' : '') + '</span>'; });
    if (!noNotes) (it.notes || []).forEach(function (n) { h += noteHtml(n, 'note'); });
    return h + '</span>';
  }
  function renderHeader() {
    var p = curPhase();
    var title = ui.confirm ? 'Confirm reset' : (ST.phase === PICK ? '' : (p ? p.label : ''));
    var night = ST.prefs.theme === 'night';
    // v9 header: EMERGENCY on the left (deliberate reach), a gap, then NEW FLIGHT (hold 3 s) | PHASES | NIGHT MODE right-aligned, all the same size
    $('hdr').innerHTML =
      '<div class="hrow"><button class="em-btn" data-act="emerg">EMERGENCY</button>' +
      '<div class="hgrp">' +
      '<button class="hbtn nf" id="nfBtn"><span class="fill" id="nfFill"></span><span class="lbl">NEW<br>FLIGHT</span></button>' +
      '<button class="hbtn" data-act="phases">PHASES</button>' +
      '<button class="hbtn" data-act="night" aria-pressed="' + night + '">NIGHT<br>MODE</button>' +
      '</div></div>' +
      '<div class="ttl"><div class="n">' + esc(title) + '</div></div>';
  }
  var SW = { p: null, rows: [], rail: null, gates: [] };   // swipe-section DOM refs (rebuilt on every render); SW.em = the open emergency checklist
  // The swipe engine runs on either a normal swipe section (#main, ST.checked, UNDO) or an open emergency checklist (#emerg .eb, ui.emDone, ui.emUndo).
  function CK() { return SW.em ? (ui.emDone[ui.emerg] || (ui.emDone[ui.emerg] = {})) : ST.checked; }
  function UL() { return SW.em ? (ui.emUndo[ui.emerg] || (ui.emUndo[ui.emerg] = [])) : UNDO; }
  function scroller() { return SW.em ? document.querySelector('#emerg .eb') : $('main'); }
  function gatesOf(p) { var out = []; p.items.forEach(function (it, i) { if (it.hardStop) out.push(i); }); return out; }
  function isGate(i) { return SW.gates.indexOf(i) >= 0; }
  function firstOpenGate() { for (var k = 0; k < SW.gates.length; k++) if (!CK()[SW.p.items[SW.gates[k]].id]) return SW.gates[k]; return -1; }
  function renderMain() {
    var main = $('main'), keep = main.dataset.sec === ST.phase ? main.scrollTop : 0, h = '', p = curPhase();
    var swipe = ST.phase !== PICK && !!p && isSwipeSection(p.id);
    SW = { p: null, rows: [], rail: null, gates: [] };
    main.classList.toggle('swipe', swipe);
    if (ST.phase === PICK) {
      h += '<div class="pick">' + startPhases().map(function (s) { return '<button data-act="goto" data-id="' + s.id + '">' + esc(s.label) + '</button>'; }).join('') + '</div>';
    } else if (swipe) {
      h += '<div class="rows" id="rows">';
      p.items.forEach(function (it, i) {
        if (it.hardStop) h += '<div class="srow gate" data-i="' + i + '" role="button"><span class="chk"></span>' + swipeLine(it, true) + '<span class="tag">TAP TO<br>CONFIRM</span>' +
          ((it.notes || []).length ? '<div class="gnotes">' + it.notes.map(function (n) { return noteHtml(n, 'note'); }).join('') + '</div>' : '') + '</div>';
        else h += '<div class="srow" data-i="' + i + '">' + swipeLine(it) + '</div>';
      });
      h += '<div class="rail" id="rail" aria-hidden="true"><div class="fill"></div><div class="lbl">SWIPE</div>' +
        gatesOf(p).map(function (g) { return '<div class="brk" data-g="' + g + '"></div>'; }).join('') + '</div></div>';
      (p.notes || []).forEach(function (n) { h += noteHtml(n, 'pnote'); });
      // bottom of the checklist: UNDO, CHECK ALL (Cabin / Before Engine Start only), NEXT (only when every row is green)
      h += '<div class="tools" id="tools"><button class="undo" id="undoBtn" data-act="undo">\u21B6 UNDO</button>' +
        (CHECKALL[p.id] ? '<button class="group" id="checkAllBtn" data-act="checkAll">' + esc(checkAllLabel(p)) + '</button>' : '') +
        '<button class="next" id="nextBtn" data-act="next" hidden>' + esc(nextLabel(p.id)) + '</button></div>';
    } else if (p) {
      p.items.forEach(function (it) { h += itemHtml(it); });
      (p.notes || []).forEach(function (n) { h += noteHtml(n, 'pnote'); });
    }
    h += '<div class="foot">Source: ' + esc(DATA.airframe.source) + '.<br>' + esc(DATA.airframe.disclaimer) + '</div>';
    main.innerHTML = h;
    main.dataset.sec = ST.phase;
    if (swipe) {
      SW.p = p; SW.gates = gatesOf(p); SW.rail = $('rail');
      SW.rows = Array.prototype.slice.call(main.querySelectorAll('.srow'));
      paintSwipe();
    }
    main.scrollTop = keep;
  }
  function paintSwipe() {
    if (!SW.p || !SW.rail) return;
    var p = SW.p, n = p.items.length, rows = SW.rows;
    rows.forEach(function (r, i) {
      var d = !!CK()[p.items[i].id];
      r.classList.toggle('done', d);
      if (isGate(i)) { r.setAttribute('aria-pressed', d); r.querySelector('.chk').textContent = d ? '\u2713' : ''; r.querySelector('.tag').style.visibility = d ? 'hidden' : ''; if (d) r.classList.remove('armed'); }
    });
    var last = rows[n - 1];
    SW.rail.style.height = (SW.em ? SW.rail.parentNode.offsetHeight : last.offsetTop + last.offsetHeight) + 'px';
    Array.prototype.forEach.call(SW.rail.querySelectorAll('.brk'), function (b) {
      var g = +b.dataset.g; b.style.top = (rows[g].offsetTop - 3) + 'px'; b.style.height = (rows[g].offsetHeight + 6) + 'px';
    });
    var k = 0; while (k < n && CK()[p.items[k].id]) k++;
    var fill = SW.rail.querySelector('.fill');
    fill.style.height = (k === 0 ? 0 : rows[k - 1].offsetTop + rows[k - 1].offsetHeight) + 'px';
    fill.classList.toggle('on', k > 0);
    if (SW.em) { var eu = $('emUndoBtn'); if (eu) eu.disabled = !UL().length; return; }
    var covered = true;
    for (var i = 0; i < n; i++) if (!isGate(i) && !ST.checked[p.items[i].id]) covered = false;
    var ca = $('checkAllBtn'); if (ca) ca.hidden = covered;
    var ub = $('undoBtn'); if (ub) ub.disabled = !UNDO.length;
    var nb = $('nextBtn'); if (nb) nb.hidden = !(k === n);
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
  var DESCENT_ID = 'emergency_descent', DESCENT_RE = /EMERG(ENCY)?\.? DESCENT/i;
  function leaveEmSwipe() { if (SW.em) { SW = { p: null, rows: [], rail: null, gates: [] }; renderMain(); } }   // hand the swipe engine back to the normal checklist
  function stepCallsDescent(s) { return DESCENT_RE.test([s.item, s.action, s.text].join(' ')); }
  function renderEmerg() {
    var el = $('emerg');
    if (!ui.emerg) { el.hidden = true; el.innerHTML = ''; leaveEmSwipe(); return; }
    el.hidden = false;
    var h, cats = DATA.emergency.categories, swipe = null;
    if (ui.emerg === 'list') {
      leaveEmSwipe();
      h = '<div class="eh"><button class="back" data-act="emClose">BACK TO<br>CHECKLIST</button><h1>EMERGENCY PROCEDURES</h1></div><div class="eb">';
      cats.forEach(function (c, ci) { h += '<button class="pbtn cat" data-act="emCat" data-ci="' + ci + '"><span>' + esc(c.name) + '</span><span class="chev">›</span></button>'; });
      h += '</div>';
    } else if (ui.emerg === 'cat') {
      leaveEmSwipe();
      var c = cats[ui.emCat];
      h = '<div class="eh"><button class="back" data-act="emClose">BACK TO<br>CHECKLIST</button><h1>' + esc(c.name) + '</h1></div><div class="eb">';
      h += '<button class="pbtn" data-act="emList">‹ EMERGENCY PROCEDURES</button>';
      c.procedures.forEach(function (id) { h += '<button class="pbtn" data-act="emOpen" data-id="' + id + '">' + esc(proc(id).title) + '</button>'; });
      h += '</div>';
    } else {
      // an emergency checklist: same right-edge swipe rail, thumb-mapped scroll and UNDO as the normal swipe pages
      var p = proc(ui.emerg), items = [], rows = '';
      var canSwipe = p.steps.some(function (s) { return s.t === 'step'; });   // reference-only pages (no checkable step) get no rail / UNDO
      h = '<div class="eh"><button class="back" data-act="emClose">BACK TO<br>CHECKLIST</button><h1>' + esc(p.title) + '</h1></div><div class="eb' + (canSwipe ? ' swipe' : '') + '">';
      h += ui.emFrom ? '<button class="pbtn" data-act="emBack">‹ ' + esc(proc(ui.emFrom).title) + '</button>'
        : '<button class="pbtn" data-act="emCat" data-ci="' + ui.emCat + '">‹ ' + esc(cats[ui.emCat].name) + '</button>';
      if (p.ia) h += '<div class="iabox">' + p.ia.items.map(function (x) { return '<div class="r"><span>' + esc(x.item) + '</span><span>' + esc(x.action || '') + '</span></div>'; }).join('') + '</div>';
      p.steps.forEach(function (s, i) {
        if (s.t === 'step') {
          var it = { id: p.id + ':' + i, item: s.item, action: s.action, sub: s.sub };
          rows += '<div class="srow" role="button" data-i="' + items.length + '" data-act="emStep" data-k="' + it.id + '">' + swipeLine(it, true) + '</div>';
          items.push(it);
        } else if (s.t === 'cond') rows += '<div class="cond">' + esc(s.text) + '</div>';
        else if (s.t === 'note') rows += noteHtml({ k: s.k, text: s.text, t: s.text }, 'pnote');
        else if (s.t === 'ref') rows += '<div class="reftxt">' + esc(s.text) + '</div>';
        else rows += '<div class="plain">' + esc(s.text) + '</div>';
        if (p.id !== DESCENT_ID && stepCallsDescent(s)) rows += '<button class="descbtn" data-act="emDesc">EMERGENCY DESCENT</button>';   // under any line that calls for an emergency descent
      });
      if (canSwipe) {
        h += '<div class="rows" id="erows">' + rows + '<div class="rail" id="erail" aria-hidden="true"><div class="fill"></div><div class="lbl">SWIPE</div></div></div>';
        h += '<div class="tools" id="etools"><button class="undo" id="emUndoBtn" data-act="emUndo">\u21B6 UNDO</button></div>';
        swipe = items;
      } else h += rows;
      h += '</div>';
    }
    el.innerHTML = h;
    if (!swipe) leaveEmSwipe();
    if (swipe) {
      var eb = el.querySelector('.eb');
      SW = { p: { items: swipe }, rows: Array.prototype.slice.call(el.querySelectorAll('.srow')), rail: $('erail'), gates: [], em: true };
      eb.scrollTop = ui.emScroll[ui.emerg] || 0; ui.emScroll[ui.emerg] = 0;
      paintSwipe();
    }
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
      case 'checkAll': checkAll(); break;
      case 'next': goNext(); break;
      case 'goto': goTo(id); break;
      case 'gotoGroup': goToGroup(id); break;
      case 'undo': undoLast(); break;
      case 'openConfirm': ui.confirm = ST.phase; renderConfirm(); break;
      case 'cancelConfirm': holdEnd(); ui.confirm = null; renderConfirm(); break;
      case 'phases': ui.sheet = 'phases'; renderSheet(); break;
      case 'closeSheet': ui.sheet = null; renderSheet(); break;
      case 'night': ST.prefs.theme = ST.prefs.theme === 'night' ? 'day' : 'night'; save(); render(); break;
      case 'emerg': ui.emerg = 'list'; ui.emCat = null; ui.emFrom = null; renderEmerg(); break;
      case 'emClose': ui.emerg = null; ui.emCat = null; ui.emFrom = null; ui.emDone = {}; ui.emUndo = {}; ui.emScroll = {}; renderEmerg(); break;
      case 'emList': ui.emerg = 'list'; ui.emCat = null; ui.emFrom = null; renderEmerg(); break;
      case 'emCat': ui.emerg = 'cat'; ui.emCat = +t.dataset.ci; ui.emFrom = null; renderEmerg(); break;
      case 'emOpen': ui.emerg = id; ui.emFrom = null; ui.emDone[id] = {}; ui.emUndo[id] = []; renderEmerg(); break;   // opened from the category list: always fresh
      case 'emDesc': (function () {   // descent button inside a checklist: remember where we came from (its checks and scroll position are kept)
        var eb = document.querySelector('#emerg .eb'); ui.emScroll[ui.emerg] = eb ? eb.scrollTop : 0;
        ui.emFrom = ui.emerg; ui.emerg = DESCENT_ID; ui.emDone[DESCENT_ID] = {}; ui.emUndo[DESCENT_ID] = []; renderEmerg();
      })(); break;
      case 'emBack': ui.emerg = ui.emFrom; ui.emFrom = null; renderEmerg(); break;
      case 'emStep': (function () { var ck = CK(), k = t.dataset.k; if (ck[k]) delete ck[k]; else ck[k] = true; paintSwipe(); })(); break;
      case 'emUndo': (function () { var ul = UL(); if (!ul.length) return; ui.emDone[ui.emerg] = ul.pop(); paintSwipe(); })(); break;
    }
  });

  /* ---------- swipe (every checklist): right-edge rail ---------- */
  // v11 thumb-mapped swipe. The right-edge rail is the swipe pad. Thumb travel from where the swipe starts down to the
  // pad's halfway line (H/2 from the top of the list viewport) is mapped linearly onto the rows still to do (up to the
  // next open hard stop, or the end of the list). The list scrolls from the first movement so that, at halfway, the last
  // row sits near the bottom of the screen with UNDO / NEXT below it. Checks follow a lagging cursor that can advance at
  // most VMAX rows per second, so a fast flick can never mass-check.
  var TAP_SLOP = 10;          // px: max finger travel for a hard-stop tap
  var VMAX = 8;               // rows/second: fastest the check cursor may advance (one row per ~125 ms)
  var GAIN = 10;              // 1/s: the cursor closes this fraction of its gap to the thumb per second (gentle easing) - capped by VMAX
  var MINV = 1.5;             // rows/second: floor so the cursor always completes its last bit of approach
  var DEAD = 8;               // px: thumb dead zone at the start of a swipe
  var SMOOTH = 0.07;          // s: time constant of the scroll low-pass
  var HALF = 0.5;             // fraction of the pad (list viewport height) that the full-list travel occupies
  var SP = null, scrollRAF = null, scrollTarget = null;
  function mainBox() { var m = scroller(); return { m: m, top: m.getBoundingClientRect().top, H: m.clientHeight, st: m.scrollTop }; }
  function rowSpans() {      // each row's top/bottom in content (scroll) coordinates
    var b = mainBox();
    var sp = SW.rows.map(function (r) { var x = r.getBoundingClientRect(); return { t: x.top - b.top + b.st, b: x.bottom - b.top + b.st }; });
    if (SW.em) for (var i = 0; i + 1 < sp.length; i++) sp[i].b = Math.max(sp[i].b, sp[i + 1].t);   // note / condition lines between rows belong to the row above them
    return sp;
  }
  function inRail(x, y) { if (!SW.rail) return false; var r = SW.rail.getBoundingClientRect(); return x >= r.left && x <= r.right + 1 && y >= r.top && y <= r.bottom; }
  function gateAt(x, y) {
    for (var k = 0; k < SW.gates.length; k++) {
      var g = SW.gates[k], r = SW.rows[g] && SW.rows[g].getBoundingClientRect();
      if (r && y >= r.top - 3 && y <= r.bottom + 3 && x >= r.left && x <= r.right) return g;
    }
    return -1;
  }
  var lastPulse = {};
  function pulseGate(g) {
    if (g < 0 || CK()[SW.p.items[g].id]) return;
    var now = performance.now();
    if (lastPulse[g] && now - lastPulse[g] < 1400) return;   // let the shake finish instead of restarting it every move
    lastPulse[g] = now;
    var r = SW.rows[g]; r.classList.remove('armed'); void r.offsetWidth; r.classList.add('armed');
  }
  // In-order fill: extend the checked rows from the top through row i, never across an unchecked hard stop.
  function fillTo(i) {
    var g = firstOpenGate(), items = SW.p.items, changed = false, limit = i;
    if (g >= 0 && i >= g) { limit = g - 1; pulseGate(g); }
    var ck = CK();
    for (var k = 0; k <= limit; k++) { if (!ck[items[k].id]) { ck[items[k].id] = true; changed = true; } }
    if (changed) {
      paintSwipe();
      if (SW.em) return;   // emergency checklists: no band, no NEXT, nothing saved
      save();
      if (curDone()) { if (bandFor !== ST.phase) { bandFor = ST.phase; showBand(); } if (!SP) revealTools(); }   // last row green: band + NEXT (the swipe mapping already keeps them on screen)
    }
  }
  function firstUnchecked() { var it = SW.p.items, ck = CK(); for (var i = 0; i < it.length; i++) if (!ck[it[i].id]) return i; return it.length; }
  function cAt(q) {          // row coordinate q (0..n, row i spans i..i+1) -> content y
    var sp = SP.spans, n = sp.length; if (q >= n) return sp[n - 1].b;
    var r = Math.max(0, Math.floor(q)); return sp[r].t + (q - r) * (sp[r].b - sp[r].t);
  }
  function swipeFrame(ts) {
    SP.raf = null;
    if (!SP || !SP.swipe) return;
    var dt = Math.min(0.05, Math.max(0.001, (ts - (SP.ts || ts)) / 1000)); SP.ts = ts;
    var k0 = SP.k0, e = SP.e, m = scroller();
    if (e > k0) {
      var f = Math.max(0, Math.min(1, (SP.y - SP.y0 - DEAD) / Math.max(1, SP.T - DEAD)));
      var qRaw = k0 + f * (e - k0), gap = qRaw - SP.q;
      var cap = SP.q < SP.qMax - 1e-6 ? VMAX * 4 : VMAX;      // re-crossing rows that are already checked may go faster
      var step = Math.sign(gap) * Math.min(cap, Math.max(Math.abs(gap) * GAIN, MINV)) * dt;   // eases out, but always arrives (MINV floor)
      if (Math.abs(step) > Math.abs(gap)) step = gap;
      var nq = SP.q + step; if (SP.q < SP.qMax && nq > SP.qMax) nq = SP.qMax;
      SP.q = nq;
      if (SP.q > SP.qMax) {
        SP.qMax = SP.q;
        var last = Math.ceil(SP.qMax - 1e-9) - 1;
        if (last >= k0) fillTo(last);
      }
      if (SP.g >= 0 && SP.qMax >= e - 1e-6) pulseGate(SP.g);
      if (SP.scrollable) {   // scroll is linear in the cursor's content progress, so the list moves smoothly whatever the row heights
        var u = SP.cEnd > SP.c0 ? Math.max(0, Math.min(1, (cAt(SP.q) - SP.c0) / (SP.cEnd - SP.c0))) : 0;
        var tgt = SP.s0 + u * (SP.sEnd - SP.s0), cur = m.scrollTop;
        var nxt = cur + (tgt - cur) * (1 - Math.exp(-dt / SMOOTH));   // light low-pass: no jitter
        if (Math.abs(tgt - nxt) < 0.25) nxt = tgt;
        if (Math.abs(nxt - cur) >= 0.05) m.scrollTop = nxt;
      }
    } else if (SP.g >= 0 && SP.y - SP.y0 > DEAD) pulseGate(SP.g);   // thumb moves while sitting right above an open hard stop
    SP.raf = requestAnimationFrame(swipeFrame);
  }
  function maxScroll() { var m = scroller(); return Math.max(0, m.scrollHeight - m.clientHeight); }
  function stopScroll() { if (scrollRAF) cancelAnimationFrame(scrollRAF); scrollRAF = null; scrollTarget = null; }
  function scrollToward(t) {
    scrollTarget = Math.max(0, Math.min(t, maxScroll()));
    if (!scrollRAF) scrollRAF = requestAnimationFrame(scrollStep);
  }
  function scrollStep() {     // smooth, monotonic easing toward the target (no overshoot, no jitter)
    scrollRAF = null;
    var m = scroller(); if (scrollTarget == null || !m) return;
    var d = scrollTarget - m.scrollTop;
    if (Math.abs(d) < 0.75) { m.scrollTop = scrollTarget; if (!SP) scrollTarget = null; return; }
    m.scrollTop += Math.abs(d) < 32 ? d : d * 0.6;
    scrollRAF = requestAnimationFrame(scrollStep);
  }
  // On completion make sure UNDO / NEXT are on screen (keeps the last row in view when possible).
  function revealTools() {
    var tl = $(SW.em ? 'etools' : 'tools'), m = scroller(); if (!tl || !m) return;
    var b = mainBox(), r = tl.getBoundingClientRect();
    var bottom = r.bottom - b.top + b.st + 8;
    if (bottom > b.st + b.H) {
      var t = bottom - b.H;
      var last = SW.rows[SW.rows.length - 1];
      if (last) { var lt = last.getBoundingClientRect().top - b.top + b.st - 8; t = Math.min(t, Math.max(lt, b.st)); }
      scrollToward(Math.max(scrollTarget == null ? b.st : scrollTarget, t));
    }
  }
  function bindSwipe(main, em) {   // main: the element that receives the rail's pointer events (#main, or #emerg for emergency checklists)
    main.addEventListener('pointerdown', function (e) {
      if (!SW.p || !!SW.em !== em || transitioning || ui.sheet || (!em && ui.emerg)) return;
      if (SP) return;
      var gateHit = gateAt(e.clientX, e.clientY), railHit = inRail(e.clientX, e.clientY) && gateHit < 0;
      SP = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, moved: 0,
             swipe: railHit, gate: gateHit };
      if (SP.swipe) {
        try { main.setPointerCapture(e.pointerId); } catch (x) {}
        var b = mainBox(), n = SW.rows.length, sc = scroller();
        SP.top = b.top; SP.s0 = b.st; SP.spans = rowSpans();
        SP.k0 = firstUnchecked(); SP.g = firstOpenGate(); SP.e = SP.g >= 0 ? SP.g : n;
        SP.q = SP.qMax = SP.k0;
        var padTop = SW.em ? Math.max(b.top, SW.rail.getBoundingClientRect().top) : b.top, padH = b.top + b.H - padTop;   // the pad = the rail's visible part (normal pages: the whole list viewport, exactly as v11; emergency: the rail starts below the memory box)
        SP.T = Math.max(padH * HALF - (e.clientY - padTop), padH * 0.2);   // thumb travel that maps the rest of the list (to the pad's halfway line)
        if (SP.g >= 0) SP.yEnd = b.H * 0.75;                              // open hard stop: it waits low on screen, ready to tap
        else {
          var tl = $(em ? 'etools' : 'tools'), tb = tl ? tl.getBoundingClientRect().bottom - b.top + b.st : SP.spans[n - 1].b + 70;
          SP.yEnd = Math.max(b.H * 0.45, b.H - 8 - (tb - SP.spans[n - 1].b));   // last row near the bottom, UNDO / NEXT still visible below
        }
        SP.scrollable = sc.scrollHeight > b.H + 1;
        SP.c0 = cAt(SP.k0); SP.cEnd = cAt(SP.e);
        SP.sEnd = Math.max(SP.s0, Math.min(maxScroll(), SP.cEnd - SP.yEnd));   // scroll position at which the end of the range sits on its target line
        stopScroll();
        SW.rail.classList.add('active');
        snapshot();
        SP.ts = 0; SP.raf = requestAnimationFrame(swipeFrame);
        e.preventDefault();
      }
    });
    main.addEventListener('pointermove', function (e) {
      if (!SP || e.pointerId !== SP.id) return;
      SP.x = e.clientX; SP.y = e.clientY;
      SP.moved = Math.max(SP.moved, Math.hypot(e.clientX - SP.x0, e.clientY - SP.y0));
      return;
    });
    function end(e, cancelled) {
      if (!SP || e.pointerId !== SP.id) return;
      var p = SP; SP = null;
      if (p.raf) cancelAnimationFrame(p.raf);
      if (SW.rail) SW.rail.classList.remove('active');
      if (p.swipe) {   // lifting never flushes the lagging cursor
        var ul = UL();
        if (ul.length && JSON.stringify(ul[ul.length - 1]) === JSON.stringify(CK())) ul.pop();   // swipe changed nothing
        if (SW.em) paintSwipe(); else afterChange();
        return;   // lifting at the end of a swipe is never a tap
      }
      if (!cancelled && p.gate >= 0 && p.moved < TAP_SLOP && gateAt(e.clientX, e.clientY) === p.gate && SW.p) {
        var id = SW.p.items[p.gate].id;
        if (!ST.checked[id]) { snapshot(); ST.checked[id] = true; SW.rows[p.gate].classList.remove('armed'); afterChange(); }
      }
    }
    main.addEventListener('pointerup', function (e) { end(e, false); });
    main.addEventListener('pointercancel', function (e) { end(e, true); });
  }
  bindSwipe($('main'), false);
  bindSwipe($('emerg'), true);
  window.addEventListener('resize', function () { paintSwipe(); });

  /* ---------- boot ---------- */
  function markHardStops() {
    HS_FOUND = [];
    HARD_STOPS.forEach(function (h) {
      var p = pIdx(h[0]) >= 0 ? phases()[pIdx(h[0])] : null;
      var hits = p ? p.items.filter(function (it) { return it.item === h[1] && it.action === h[2]; }) : [];
      if (hits.length === 1) { hits[0].hardStop = true; HS_FOUND.push(hits[0].id); }
      else console.error('hard stop not matched exactly once:', h.join(' / '), hits.length);
    });
  }
  function boot(data) {
    DATA = data; markHardStops(); ST = load();
    if (ST.phase === '__taxiing__') {   // v7 saved state: combined Taxiing -> first of its sections not yet done
      var tx = ['when_engine_starts', 'before_taxi', 'taxi', 'runup_position_a_c_into_wind_if_possible'];
      ST.phase = tx.filter(function (s) { return !sectionDone(s); })[0] || tx[0];
    }
    if (isStartId(ST.phase) && !ST.startChoice) ST.startChoice = ST.phase;
    if (ST.phase !== PICK && groupOf(ST.phase) < 0) ST.phase = phases()[0].id;
    updateLock();
    render();
    window.__da40 = { state: function () { return JSON.parse(JSON.stringify(ST)); }, undo: function () { return UNDO.length; },
      hardStops: function () { return { listed: HARD_STOPS.length, found: HS_FOUND.slice() }; },
      swipe: function () { return SP && SP.swipe ? { q: SP.q, qMax: SP.qMax, k0: SP.k0, e: SP.e, st: scroller().scrollTop, H: scroller().clientHeight } : null; } };
    if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) navigator.serviceWorker.register('sw.js').catch(function () {});
    var lock = function () { try { if (navigator.wakeLock && document.visibilityState === 'visible') navigator.wakeLock.request('screen').catch(function () {}); } catch (e) {} };
    lock(); document.addEventListener('visibilitychange', lock);
  }
  fetch('checklist.json').then(function (r) { return r.json(); }).then(boot).catch(function (err) {
    $('main').innerHTML = '<p style="padding:20px">Could not load checklist.json (' + esc(err.message) + '). Serve this folder over http(s).</p>';
  });
})();
