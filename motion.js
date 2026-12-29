/* Movement with a job (D-163 to D-166): press-and-hold for steps that close, remove or delete, buttons that turn into
 * their own progress bar, the menu's lit pill, and lists that change in place. Nothing here decides anything: every
 * rule is still checked by the back office. Used by app.js as window.FWMotion; everything keeps working, without the
 * movement, when the device asks for less motion or the browser is older. */
(function () {
  'use strict';
  var HOLD_MS = 1500;  // how long a careful step is held
  var DONE_MS = 520;   // how long the tick stays on a button before the page moves on
  var SLIDE_MS = 380;  // the menu pill's way from one place to the next
  var DOCK_KEY = 'fw_dock';
  var OUT = 'cubic-bezier(0.16, 1, 0.3, 1)', SMOOTH = 'cubic-bezier(0.3, 0, 0.15, 1)'; // --ease-out, and an even one for things that travel

  function still() { return !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches); }
  function make(cls, text) {
    var n = document.createElement('span');
    n.className = cls;
    if (text !== undefined) n.textContent = text; else n.setAttribute('aria-hidden', 'true');
    return n;
  }
  // Runs an animation where the browser can and the person has not asked for less motion.
  function move(node, frames, opts) { return !node || !node.animate || still() ? null : node.animate(frames, opts); }

  // One quiet line for screen readers, for news that shows only as movement (a bar that fills).
  var line = null;
  function say(text) {
    if (!line) {
      line = document.createElement('p');
      line.className = 'visually-hidden'; line.setAttribute('role', 'status');
      (document.getElementById('main') || document.body).appendChild(line);
    }
    line.textContent = text;
  }

  // The words of a button in a span of their own, so a bar can run behind them.
  function wordOf(btn) {
    var w = btn.querySelector('.btn-word') || btn.querySelector('input + span'); // the upload buttons already have one
    if (!w) { w = make('btn-word', btn.textContent); btn.textContent = ''; btn.appendChild(w); }
    w.classList.add('btn-word');
    return w;
  }

  // ---------- a button that becomes its own progress bar (D-164) ----------
  // share(0.42, 'Uploading') shows a real percentage; wait('Saving…') is for work that cannot be measured (the bar
  // flows and no number is made up); done('Saved') draws a tick and resolves a moment later; fail() gives the button back.
  function progress(btn, label) {
    var word = wordOf(btn), idle = word.textContent, input = btn.querySelector('input'), last = -1;
    var fill = btn.querySelector('.btn-fill') || btn.insertBefore(make('btn-fill'), btn.firstChild);
    var lock = function (on) { if (input) input.disabled = on; else btn.disabled = on; };
    // The button never shrinks while it works, and grows smoothly when the new words are longer.
    function words(text) {
      var before = btn.offsetWidth;
      word.textContent = text;
      if (!before) return;
      var after = btn.offsetWidth;
      if (after > before + 1) move(btn, [{ width: before + 'px' }, { width: after + 'px' }], { duration: 240, easing: OUT });
      btn.style.minWidth = Math.max(before, after) + 'px';
    }
    btn.classList.remove('is-done', 'hold');
    btn.classList.add('is-progress', 'is-flowing');
    btn.setAttribute('aria-busy', 'true');
    lock(true);
    words(label);
    return {
      share: function (part, name) {
        if (!(part >= 0)) return;
        var pct = Math.min(99, Math.round(part * 100)); // 100% only once the back office says it is saved
        if (btn.classList.contains('is-flowing')) { btn.classList.remove('is-flowing'); fill.style.setProperty('--p', '0'); void fill.offsetWidth; }
        fill.style.setProperty('--p', String(Math.min(1, part)));
        words(name + ' ' + pct + '%');
        var quarter = Math.floor(pct / 25);
        if (quarter > last) { if (last >= 0) say(name + ', ' + pct + ' percent'); last = quarter; }
      },
      wait: function (text) { btn.classList.add('is-flowing'); words(text); },
      done: function (text) {
        btn.classList.remove('is-flowing');
        btn.classList.add('is-done');
        btn.removeAttribute('aria-busy');
        fill.style.setProperty('--p', '1');
        words(text);
        word.insertAdjacentHTML('afterbegin', '<svg class="btn-tick" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path pathLength="1" d="M5 12.5l4.5 4.5L19 7.5"/></svg>');
        return new Promise(function (go) { setTimeout(go, still() ? 250 : DONE_MS); });
      },
      reset: function (text) {
        btn.classList.remove('is-progress', 'is-flowing', 'is-done');
        btn.removeAttribute('aria-busy');
        btn.style.minWidth = '';
        fill.style.removeProperty('--p');
        word.textContent = text || idle;
        lock(false);
      },
      fail: function (text) {
        this.reset(text);
        move(btn, [{ transform: 'none' }, { transform: 'translateX(-4px)' }, { transform: 'translateX(4px)' }, { transform: 'translateX(-2px)' }, { transform: 'none' }], { duration: 280, easing: 'ease-out' });
      }
    };
  }

  // ---------- press and hold (D-163) ----------
  // For a step that closes, removes or deletes: like the button on a water dispenser, it works only while it is held, and
  // letting go early stops it. Mouse, finger, pen, Space and Enter all hold. Someone who cannot hold a button, or whose
  // screen reader can only "press", gets two separate presses instead.
  // o: plain (the words of the two-press button), hint (where the help shows), help (its first words), confirm()
  function hold(btn, o) {
    var word = wordOf(btn), idle = word.textContent;
    var lit = make('hold-lit'), litWord = make('btn-word', idle);
    lit.appendChild(litWord); btn.appendChild(lit);
    btn.classList.add('hold');
    var timer = null, fill = null, t0 = 0, spent = false, plain = false, touched = 0, tapWay = null, place = null;
    var HELP = o.help || 'Press and hold until the button fills. Let go early and nothing changes.';
    // The help line keeps its height while its words change, so the button never moves away from the finger (styles.css .hold-help).
    function hint(text) { o.hint.style.minHeight = o.hint.offsetHeight + 'px'; o.hint.textContent = text; o.hint.classList.remove('error'); }
    o.hint.classList.add('hold-help');
    hint(HELP);

    function begin(e) {
      if (spent || plain || timer) return;
      place = btn.getBoundingClientRect();
      if (e) { try { btn.setPointerCapture(e.pointerId); } catch (x) { /* the press is over already */ } }
      btn.classList.add('is-holding');
      hint('Keep holding…');
      t0 = Date.now();
      // The filling is the information here, so it stays under "less motion", in four calm steps.
      if (lit.animate) fill = lit.animate([{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0 0 0)' }], { duration: HOLD_MS, easing: still() ? 'steps(4, end)' : 'linear', fill: 'forwards' });
      timer = setTimeout(finish, HOLD_MS);
    }
    function letGo() {
      if (!timer) return;
      clearTimeout(timer); timer = null;
      btn.classList.remove('is-holding');
      var left = 100 - Math.min(1, (Date.now() - t0) / HOLD_MS) * 100;
      if (fill) { fill.cancel(); fill = null; }
      move(lit, [{ clipPath: 'inset(0 ' + left + '% 0 0)' }, { clipPath: 'inset(0 100% 0 0)' }], { duration: 260, easing: OUT });
      hint('You let go early, so nothing changed. Hold until the button is full. ');
      if (!tapWay) {
        tapWay = document.createElement('button');
        tapWay.type = 'button'; tapWay.className = 'linkish'; tapWay.textContent = 'I cannot hold it: use a second press';
        tapWay.addEventListener('click', function () { twoPresses(); btn.focus(); });
      }
      o.hint.appendChild(tapWay);
    }
    function finish() {
      timer = null;
      if (!btn.isConnected) return; // the question was cancelled while a key was still down
      spent = true;
      btn.classList.remove('is-holding');
      if (navigator.vibrate) { try { navigator.vibrate(12); } catch (e) { /* not on this device */ } }
      hint('');
      o.confirm();
    }
    function twoPresses() {
      if (plain || spent) return;
      plain = true; touched = Date.now();
      btn.classList.remove('hold');
      word.textContent = o.plain;
      hint('Press “' + o.plain + '” to go on, or Cancel.');
    }

    btn.addEventListener('pointerdown', function (e) { touched = Date.now(); if (e.button === 0 && e.isPrimary !== false) begin(e); });
    ['pointerup', 'pointercancel', 'lostpointercapture', 'blur'].forEach(function (n) { btn.addEventListener(n, letGo); });
    // The button keeps hold of the finger or mouse until it is let go, so look at where it is: sliding off is letting go.
    // Measured from where the button was when it was pressed: only the person moves, never the page under them.
    btn.addEventListener('pointermove', function (e) {
      if (!timer) return;
      var r = place;
      if (e.clientX < r.left - 16 || e.clientX > r.right + 16 || e.clientY < r.top - 16 || e.clientY > r.bottom + 16) letGo();
    });
    btn.addEventListener('contextmenu', function (e) { e.preventDefault(); }); // a long press on a phone would open a menu
    btn.addEventListener('keydown', function (e) {
      if (plain || (e.key !== ' ' && e.key !== 'Enter')) return;
      e.preventDefault(); touched = Date.now();
      if (!e.repeat) begin();
    });
    btn.addEventListener('keyup', function (e) {
      if (plain || (e.key !== ' ' && e.key !== 'Enter')) return;
      e.preventDefault(); touched = Date.now();
      letGo();
    });
    var away = function () { if (!btn.isConnected) document.removeEventListener('visibilitychange', away); else if (document.hidden) letGo(); };
    document.addEventListener('visibilitychange', away);
    btn.addEventListener('click', function (e) {
      e.preventDefault();
      if (spent) return;
      if (plain) { if (Date.now() - touched > 350) finish(); return; } // not the tail of the press that switched it over
      // a press with no finger, mouse or key behind it comes from a screen reader or voice control
      if (e.detail === 0 && Date.now() - touched > 700) twoPresses();
    });
    return {
      /** The save did not go through: the button waits to be held again. */
      again: function () { spent = false; if (fill) { fill.cancel(); fill = null; } if (!plain) btn.classList.add('hold'); word.textContent = plain ? o.plain : idle; },
      stop: letGo
    };
  }

  // ---------- the menu's lit pill (D-165) ----------
  // The menu is drawn twice: once plain, once lit (dark words on cream). The lit copy shows only through a pill-shaped
  // window, and the window slides. So each word changes colour exactly where the pill's edge passes over it.
  var dock = null, lit = null, slid = null;
  function dockTarget(name) {
    if (name) {
      var a = dock.querySelector('.nav:not(.dock-lit) a[data-nav="' + name + '"]');
      return a && a.closest('.more-list') && seen(dock.querySelector('.more-btn')) ? dock.querySelector('.more-btn') : a;
    }
    var more = dock.querySelector('.nav:not(.dock-lit) .more-btn[aria-current]');
    return seen(more) ? more : dock.querySelector('.nav:not(.dock-lit) a[aria-current]');
  }
  function seen(n) { return !!(n && n.getClientRects().length); }
  function pill(from, to) { // an opening as wide as one place, or stretched from one to the other
    var box = dock.getBoundingClientRect();
    var l = Math.min(from.left, to.left) - box.left, r = box.right - Math.max(from.right, to.right);
    return 'inset(' + (to.top - box.top).toFixed(2) + 'px ' + r.toFixed(2) + 'px ' + (box.bottom - to.bottom).toFixed(2) + 'px ' + l.toFixed(2) + 'px round ' +
      Math.min(parseFloat(getComputedStyle(dockTarget() || dock.querySelector('.nav a')).borderTopLeftRadius) || 0, to.height / 2) + 'px)';
  }
  // The orange line under the lit word: on the copy of the place the pill rests on.
  function here(r) {
    Array.prototype.forEach.call(lit.querySelectorAll('a, button'), function (n) {
      var q = n.getBoundingClientRect();
      n.classList.toggle('is-here', q.width > 0 && Math.abs(q.left - r.left) < 2 && Math.abs(q.top - r.top) < 2);
    });
  }
  function slide(a, b, age) {
    if (slid) { slid.cancel(); slid = null; }
    lit.style.clipPath = pill(b, b);
    here(b);
    // the front edge arrives first and the back edge follows, like a drop of water running along
    var mid = { left: a.left + (b.left - a.left) * 0.4, right: a.right + (b.right - a.right) * 0.4 };
    slid = move(lit, [{ clipPath: pill(a, a), easing: 'cubic-bezier(0.4, 0, 0.8, 0.8)' }, { clipPath: pill(mid, b), offset: 0.45, easing: OUT }, { clipPath: pill(b, b) }], { duration: SLIDE_MS });
    if (slid && age) slid.currentTime = age;
  }
  function placeDock() {
    if (!lit) return;
    var to = dockTarget();
    if (!seen(to)) { lit.style.clipPath = 'inset(50%)'; return; }
    var was = null; // the page before this one, when its pill was still on its way
    try { was = JSON.parse(sessionStorage.getItem(DOCK_KEY) || 'null'); sessionStorage.removeItem(DOCK_KEY); } catch (e) { /* storage is off */ }
    var from = was && Date.now() - was.at < SLIDE_MS ? dockTarget(was.from) : null;
    if (seen(from) && from !== to) slide(from.getBoundingClientRect(), to.getBoundingClientRect(), Date.now() - was.at);
    else if (!slid || slid.playState !== 'running') { var r = to.getBoundingClientRect(); lit.style.clipPath = pill(r, r); here(r); }
  }
  function startDock() {
    dock = document.querySelector('.dock');
    var nav = dock && dock.querySelector('.nav');
    if (!nav || !window.CSS || !CSS.supports('clip-path', 'inset(0 round 1px)')) return; // the plain cream pill stays
    lit = nav.cloneNode(true);
    lit.classList.add('dock-lit');
    lit.setAttribute('aria-hidden', 'true'); lit.setAttribute('inert', '');
    Array.prototype.forEach.call(lit.querySelectorAll('*'), function (n) {
      ['id', 'href', 'data-nav', 'aria-current', 'aria-controls', 'aria-expanded'].forEach(function (k) { n.removeAttribute(k); });
      if (n.tagName === 'BUTTON') n.tabIndex = -1;
    });
    dock.appendChild(lit);
    dock.classList.add('has-lit');
    var again = function () { if (!slid || slid.playState !== 'running') placeDock(); };
    if (window.ResizeObserver) new ResizeObserver(again).observe(nav); // turned phone, font arrived, places shown or hidden
    window.addEventListener('resize', again);
    window.addEventListener('pageshow', function (e) { if (e.persisted) { if (slid) slid.cancel(); slid = null; placeDock(); } }); // came Back
    dock.addEventListener('click', function (e) {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      var a = e.target.closest && e.target.closest('.nav:not(.dock-lit) a[data-nav]'), from = dockTarget();
      if (!a || a.getAttribute('aria-current') === 'page') return;
      var to = dockTarget(a.getAttribute('data-nav')), icon = to.querySelector('.icon');
      move(icon, [{ transform: 'none' }, { transform: 'translateY(-3px) scale(1.12)' }, { transform: 'none' }], { duration: 320, easing: OUT });
      if (!seen(from) || from === to) return;
      try { sessionStorage.setItem(DOCK_KEY, JSON.stringify({ from: from.getAttribute('data-nav') || 'users', at: Date.now() })); } catch (x) { /* storage is off */ }
      slide(from.getBoundingClientRect(), to.getBoundingClientRect(), 0);
    });
  }

  // ---------- tabs inside a page: the orange line slides to the tab you pick (D-165) ----------
  function tabs(nav) {
    var mark = nav.querySelector('.tabs-mark');
    if (!mark) { mark = nav.appendChild(make('tabs-mark')); nav.classList.add('has-mark'); }
    var put = function () {
      var on = nav.querySelector('a[aria-current]');
      if (on) mark.style.transform = 'translateX(' + on.offsetLeft + 'px) scaleX(' + on.offsetWidth / 200 + ')'; // the line is 200 px, not 1: a screen at 150% rounds 1 px up to 2 dots, which made it a fifth too long (D-179)
    };
    put();
    if (!nav._fwWatch && window.ResizeObserver) { nav._fwWatch = new ResizeObserver(put); nav._fwWatch.observe(nav); Array.prototype.forEach.call(nav.querySelectorAll('a'), function (a) { nav._fwWatch.observe(a); }); }
    return put;
  }

  // ---------- content that changes in place (D-166) ----------
  // While fresh figures are on their way the old ones stay, a little dimmed, and cannot be pressed.
  function hush(region, on) {
    region.classList.toggle('refreshing', on);
    if (on) region.setAttribute('inert', ''); else region.removeAttribute('inert');
  }
  // Draws a list again: rows that stay glide to their new place, new ones fade in.
  function redraw(region, draw) {
    var was = {};
    var rows = function () { return Array.prototype.slice.call(region.querySelectorAll('tr[data-row]'), 0, 60); };
    if (!still()) rows().forEach(function (r) { was[r.getAttribute('data-row')] = r.getBoundingClientRect().top; });
    draw();
    if (still()) return;
    var now = rows().map(function (r) { return [r, r.getBoundingClientRect().top]; });
    if (!now.length) { move(region, [{ opacity: 0.3 }, { opacity: 1 }], { duration: 240, easing: OUT }); return; }
    now.forEach(function (x) {
      var old = was[x[0].getAttribute('data-row')];
      if (old === undefined) move(x[0], [{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: OUT });
      else if (Math.abs(old - x[1]) > 1) move(x[0], [{ transform: 'translateY(' + (old - x[1]) + 'px)' }, { transform: 'none' }], { duration: 320, easing: SMOOTH });
    });
  }
  // The part that was just saved glows green for a moment, so the eye finds it.
  function glow(node) {
    if (!node) return;
    node.classList.remove('just-saved'); void node.offsetWidth;
    node.classList.add('just-saved');
    setTimeout(function () { node.classList.remove('just-saved'); }, 2200);
  }

  // ---------- a pane that grows into its details (D-182) ----------
  // Like Morph in PowerPoint: what stands on both pictures travels from its old place to its new one. The sheet with the
  // details grows out of the pane that was pressed, and the panes below glide out of the way. Another pane of the same row
  // takes over the sheet: its size, colour and words change while it stays where it is.
  // was, now: the open pane and the pane to open (either may be null); the sheet is the element after its pane.
  // change(): puts the page in its new state at once, so a screen reader and the keyboard never wait for the movement.
  var MORPH_MS = 620, MORPH = 'cubic-bezier(0.5, 0, 0.15, 1)', morphing = null; // starts softly, lands softly
  function morph(grid, was, now, change) {
    var root = document.documentElement, held = now || was, sheet = function (p) { return p.nextElementSibling; };
    if (!held) return;
    var y = function () { return grid.getBoundingClientRect().top + held.offsetTop; }; // not the pane's own box: it swells under the mouse
    var top = y(), from = was && look(sheet(was)), before = now && morphing && morphing.on === grid && sheet(now).classList.contains('folding') ? look(sheet(now)) : null;
    if (morphing) morphing.end();
    var old = was && sheet(was), next = now && sheet(now), row = was && now && was.offsetTop === now.offsetTop, live = !still() && !!grid.animate;
    var paint = function (d) { var c = getComputedStyle(d); return { backgroundColor: c.backgroundColor, borderColor: c.borderBottomColor }; }, colour = row && paint(old);
    if (old && live) { old.style.top = old.offsetTop + 'px'; old.classList.add('folding', 'aside'); old.inert = true; } // aside: out of the way while the new places are measured
    change();
    var gap = parseFloat(getComputedStyle(held).marginBottom) || 0, end = top;
    if (now) { // bring the sheet into view, but never push its pane off the top
      var over = top + next.offsetTop + next.offsetHeight - now.offsetTop - (window.innerHeight - 88), room = top - 12;
      if (over > 0 && room > 0) end = top - Math.min(over, room);
    }
    var steer = function (part) { window.scrollBy({ top: y() - (top + (end - top) * part), behavior: 'instant' }); };
    if (!live) { steer(1); return; }

    var runs = [], on = true;
    var run = function (n, frames, opts) { var a = n.animate(frames, Object.assign({ duration: MORPH_MS, easing: MORPH, fill: 'both' }, opts)); runs.push(a); return a; };
    var lead = null, r = getComputedStyle(held).borderTopLeftRadius;
    if (next) {
      var h = next.offsetHeight, tall = Math.max(h, row ? from.tall : 0), start = row ? { marginBottom: gap + from.tall - tall + 'px', clipPath: cut(0, 0, tall - from.tall, 0, r, r, r) } : before || folded(now, next);
      lead = run(next, [start, { marginBottom: gap + 'px', clipPath: cut(0, 0, 0, 0, next.classList.contains('at-start') ? '0px' : r, next.classList.contains('at-end') ? '0px' : r, r) }]);
      if (tall > h) run(next, [{ height: tall + 'px' }, { height: h + 'px' }]); // the sheet was taller for the other pane
      if (!before) [].forEach.call(next.children, function (c) { run(c, [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: MORPH_MS * 0.45, delay: MORPH_MS * (row ? 0.15 : 0.55), easing: OUT }); }); // words come once the sheet is wide enough not to cut them
    }
    if (old) {
      if (row) run(next, [colour, paint(next)], { duration: MORPH_MS * 0.45 }); // one sheet that changes its colour; of the old one only the words are left, on top
      else {
        old.classList.remove('aside'); was.classList.add('joined');
        var back = run(old, [{ marginBottom: from.marginBottom, clipPath: from.clipPath }, folded(was, old)]);
        lead = lead || back;
      }
      [].forEach.call(old.children, function (c) { run(c, [{ opacity: 1 }, { opacity: 0 }], { duration: MORPH_MS * 0.3, easing: OUT }); });
    }
    root.classList.add('morphing');
    // The pressed pane keeps its place (or moves calmly to where its sheet fits), whatever opens or closes above it.
    var free = function () { on = false; };
    window.addEventListener('wheel', free, { passive: true }); window.addEventListener('touchmove', free, { passive: true });
    var me = morphing = { on: grid, end: function () {
      if (morphing !== me) return;
      morphing = null;
      runs.forEach(function (a) { a.cancel(); });
      if (old) { old.classList.remove('folding', 'aside'); old.style.top = ''; old.inert = false; if (!was.classList.contains('open')) was.classList.remove('joined'); }
      root.classList.remove('morphing');
      window.removeEventListener('wheel', free); window.removeEventListener('touchmove', free);
    } };
    (function frame() {
      if (morphing !== me) return;
      if (!grid.isConnected) { me.end(); return; } // fresh figures drew the page again
      var part = lead.effect.getComputedTiming().progress, done = lead.playState === 'finished';
      if (on) steer(done || part === null ? 1 : part);
      if (done) me.end(); else requestAnimationFrame(frame);
    })();

    // How a sheet looks right now, also halfway: tall = the height it takes up without its gap.
    function look(d) { var c = getComputedStyle(d), g = parseFloat(getComputedStyle(d.previousElementSibling).marginBottom) || 0; return { marginBottom: c.marginBottom, clipPath: c.clipPath === 'none' ? cut(0, 0, 0, 0, c.borderTopLeftRadius, c.borderTopRightRadius, c.borderBottomLeftRadius) : c.clipPath, tall: d.offsetHeight + parseFloat(c.marginBottom) - g }; }
    function cut(t, rt, b, l, tl, tr, low) { return 'inset(' + [t, rt, b, l].map(function (v) { return v + 'px'; }).join(' ') + ' round ' + [tl, tr, low, low].join(' ') + ')'; }
    // Folded up behind its pane: as wide as the pane, no height, and the rows below closed up.
    function folded(p, d) { var l = p.offsetLeft - d.offsetLeft; return { marginBottom: -d.offsetHeight + 'px', clipPath: cut(0, Math.max(0, d.offsetWidth - l - p.offsetWidth), d.offsetHeight, Math.max(0, l), '0px', '0px', r) }; }
  }

  startDock();
  window.FWMotion = { progress: progress, hold: hold, tabs: tabs, placeDock: placeDock, hush: hush, redraw: redraw, glow: glow, move: move, morph: morph, still: still, HOLD_MS: HOLD_MS };
})();
