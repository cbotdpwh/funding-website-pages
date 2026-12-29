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

  // ---------- a pane that grows into its details (D-182, D-183) ----------
  // The pressed pane is one shape from start to end: its lower edge goes down and it widens to the whole row for the
  // description (first expansion), then it goes on down for the details, which come one after the other (second). What stands
  // below keeps its distance to that edge, so it is pushed and never jumps. The shape is one outline drawn behind the words.
  // All of it follows from one number per pane, u: the milliseconds it has grown. Closing runs u back, so a second press
  // halfway simply turns the movement round.
  // was, now: the open pane and the pane to open (either may be null); a pane's sheet is the element after it.
  // change(): puts the page in its new state at once, so a screen reader and the keyboard never wait for the movement.
  var GROW = { down: 440, side: 120, rest: 390, fade: 240, hush: 130, back: 1.5, most: 2600 }, growing = null;
  // Starts and lands softly. t: how much of the time has gone, 0 to 1.
  function soft(t) { return t <= 0 ? 0 : t >= 1 ? 1 : 1 - Math.pow(1 - Math.pow(t, 1.7), 2.8); }
  function mix(a, b, k) { return a + (b - a) * k; }

  // Where the edges are after u milliseconds. ext: how far the pane's lower edge has moved down; l, r: how far its sides still are from the row's ends.
  function edges(i, u) {
    var side = 1 - soft((u - GROW.side) / i.sideMs);
    return { ext: (i.gap + i.low) * soft(u / GROW.down) + (i.tall - i.low) * soft((u - GROW.rest) / i.restMs), l: i.l * side, r: i.r * side };
  }

  // A closed outline with round corners. pts: [x, y, radius], clockwise; a corner that turns inwards is rounded the other way.
  function rounded(pts) {
    return pts.map(function (p, n) {
      var a = pts[(n + pts.length - 1) % pts.length], b = pts[(n + 1) % pts.length], r = Math.max(0, p[2]);
      var ix = Math.sign(p[0] - a[0]), iy = Math.sign(p[1] - a[1]), ox = Math.sign(b[0] - p[0]), oy = Math.sign(b[1] - p[1]);
      var f = function (v) { return v.toFixed(2); };
      return (n ? 'L' : 'M') + f(p[0] - ix * r) + ' ' + f(p[1] - iy * r) + 'A' + f(r) + ' ' + f(r) + ' 0 0 ' + (ix * oy - iy * ox > 0 ? 1 : 0) + ' ' + f(p[0] + ox * r) + ' ' + f(p[1] + oy * r);
    }).join('') + 'Z';
  }
  // The pane (x0, y0, x1, its lower edge y1) and its sheet (s0 to s1, from t down to b) as one outline.
  function outline(x0, y0, x1, y1, s0, s1, t, b, R, nook) {
    var deep = b - t, box = function (l, u, r, d, q) { q = Math.min(q, (d - u) / 2); return rounded([[l, u, q], [r, u, q], [r, d, q], [l, d, q]]); };
    if (deep <= 0.5) return box(x0, y0, x1, y1, R);
    var pts = [[x0, y0, R], [x1, y0, R]], more = function (o, right) {
      var x = right ? x1 : x0, s = right ? s1 : s0;
      if (o <= 0.5) { pts.push([x, b, Math.min(R, b - y0 - R)]); return; }
      var up = Math.min(R, o / 2, deep / 2), c = [[x, t, Math.min(nook, o / 2)], [s, t, up], [s, b, Math.min(R, deep - up)]];
      pts = pts.concat(right ? c : c.reverse());
    };
    more(s1 - x1, true); more(x0 - s0, false);
    return rounded(pts);
  }

  function morph(grid, was, now, change) {
    var root = document.documentElement, held = now || was, sheet = function (p) { return p.nextElementSibling; };
    if (!held) return;
    if (growing && growing.grid !== grid) growing.end();
    var middle = function () { var b = held.getBoundingClientRect(); return b.top + b.height / 2; }; // a pane swells around its middle under the mouse, so this point stays
    var top = held.getBoundingClientRect().top, at = middle();
    if (still() || !window.requestAnimationFrame) { change(); window.scrollBy({ top: middle() - at + bring(), behavior: 'instant' }); return; }

    var g = growing || (growing = start()), find = function (p) { return g.items.filter(function (i) { return i.pane === p; })[0]; };
    if (was && !find(was)) g.items.push(item(was, true)); // it stood open and still
    change();
    g.items.forEach(function (i) { i.dir = i.pane === now ? 1 : -1; i.sheet.classList.toggle('folding', i.dir < 0); i.sheet.inert = i.dir < 0; });
    if (now && !find(now)) g.items.push(item(now, false));
    // Two panes of one row: one folds up while the other grows over it. They share the space under the row, so only one of
    // the two sheets takes up room in the page, and what is below stays under the lower edge of the two.
    g.items.forEach(function (i) {
      i.row = g.items.filter(function (x) { return x.pane.offsetTop === i.pane.offsetTop; });
      i.lead = i.row.filter(function (x) { return x.dir > 0; })[0] || i.row[0];
      i.sheet.classList.toggle('aside', i.lead !== i);
    });
    g.held = held; g.top = at; g.middle = middle; g.free = false; g.go = 0; g.since = null; g.shift = bring();
    g.long = Math.max.apply(null, g.items.map(function (i) { return i.dir > 0 ? i.total - i.u : i.u / GROW.back; }).concat(1));
    g.draw(0);

    // How far the page has to move so that the new sheet is in view, without pushing its pane off the top.
    function bring() {
      if (!now) return 0;
      var over = top + now.offsetHeight + sheet(now).offsetHeight + 16 - (window.innerHeight - 88), room = top - 12;
      return over > 0 && room > 0 ? Math.min(over, room) : 0;
    }

    // Everything about one pane that does not change on the way.
    function item(p, open) {
      var d = sheet(p), c = getComputedStyle(p), dpr = window.devicePixelRatio || 1, hair = c.borderTopWidth === '0px' ? 0 : Math.max(1, Math.floor(dpr)) / dpr;
      var i = { pane: p, sheet: d, u: 0, dir: 1, fill: c.backgroundColor, line: c.borderTopColor, hair: hair, round: parseFloat(c.borderTopLeftRadius) || 0, dpr: dpr };
      p.classList.add('growing'); d.classList.add('growing');
      i.high = parseFloat(getComputedStyle(p).height); i.gap = parseFloat(getComputedStyle(p).marginBottom) || 0;
      var box = d.getBoundingClientRect(), g0 = grid.getBoundingClientRect(), chart = d.querySelector(':scope > .pane-chart');
      i.tall = box.height; i.wide = box.width; i.low = chart ? chart.getBoundingClientRect().top - box.top : box.height;
      i.l = Math.max(0, p.offsetLeft - d.offsetLeft); i.r = Math.max(0, i.wide - i.l - p.offsetWidth);
      if (i.l < 2) i.l = 0;
      if (i.r < 2) i.r = 0;
      i.restMs = 300 + Math.min(180, (i.tall - i.low) * 0.6); i.sideMs = 190 + Math.min(210, Math.max(i.l, i.r) * 0.25);
      i.total = Math.max(GROW.down, i.l || i.r ? GROW.side + i.sideMs : 0, i.tall > i.low + 1 ? GROW.rest + i.restMs : 0);
      // The words: each part shows once the shape is big enough to hold all of it, so none is ever cut; the details follow one by one.
      var parts = [].slice.call(d.querySelectorAll('.pane-notes > *')), rows = chart ? [].slice.call(chart.querySelectorAll('.legend, .chart-title, thead, tbody tr, .btn')) : [], last = 0;
      i.words = parts.concat(rows).map(function (n, k) {
        var b = n.getBoundingClientRect(), low = b.bottom - box.top + 9, l = b.left - box.left, r = box.right - b.right, u = 0, e;
        for (; u < i.total; u += 15) { e = edges(i, u); if (e.ext - i.gap >= low && (k < parts.length ? e.l + e.r <= r : e.l <= l && e.r <= r)) break; }
        if (k >= parts.length) u = Math.max(u, last + (k === parts.length ? 60 : 35));
        else u = Math.max(u, last);
        last = Math.max(last, Math.min(u, i.total + 200));
        if (!open) n.style.setProperty('--wait', Math.round(last + 60) + 'ms'); // its bar grows as it comes
        return { n: n, at: last, o: open ? 1 : 0, rides: k < parts.length };
      });
      i.total = Math.max(i.total, last + GROW.fade);
      if (open) i.u = i.total;
      i.skin = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); i.skin.setAttribute('class', 'pane-skin'); i.skin.setAttribute('aria-hidden', 'true');
      i.path = i.skin.appendChild(document.createElementNS('http://www.w3.org/2000/svg', 'path'));
      i.path.style.fill = i.fill; i.path.style.stroke = i.line; i.path.style.strokeWidth = hair;
      grid.appendChild(i.skin);
      return i;
    }

    function start() {
      var me = { grid: grid, items: [] }, last = null;
      me.free = false;
      var end = function () { me.end(); }, free = function (e) { // the person scrolls, with the wheel, a finger, a key or the scroll bar: the page is theirs
        if (e.type === 'keydown' ? /^(Page|Home|End|Arrow)/.test(e.key) : e.type !== 'pointerdown' || e.clientX >= root.clientWidth) me.free = true;
      };
      var hands = ['wheel', 'touchmove', 'keydown', 'pointerdown'];
      hands.forEach(function (n) { window.addEventListener(n, free, { passive: true }); });
      window.addEventListener('resize', end); window.addEventListener('beforeprint', end);
      root.classList.add('morphing');
      me.settle = function (i) { // this pane stands still again: the style sheet takes over
        me.items = me.items.filter(function (x) { return x !== i; });
        me.items.forEach(function (x) { // one of its row that is still on its way takes the space over
          x.row = x.row.filter(function (y) { return y !== i; });
          if (x.lead === i) { x.row.forEach(function (y) { y.lead = x.row[0]; }); x.lead.sheet.classList.remove('aside'); x.lead.sheet.style.top = ''; }
        });
        i.skin.remove(); i.pane.classList.remove('growing'); i.sheet.classList.remove('growing', 'folding', 'aside'); i.sheet.inert = false;
        i.sheet.style.top = i.sheet.style.marginBottom = i.sheet.style.clipPath = '';
        i.words.forEach(function (w) { w.n.style.opacity = w.n.style.transform = ''; });
      };
      me.end = function () {
        if (growing !== me) return;
        growing = null;
        me.items.slice().forEach(me.settle);
        root.classList.remove('morphing');
        hands.forEach(function (n) { window.removeEventListener(n, free); });
        window.removeEventListener('resize', end); window.removeEventListener('beforeprint', end);
      };
      me.draw = function (ms) {
        me.go += ms;
        me.items.slice().forEach(function (i) {
          i.u = Math.max(0, Math.min(i.total, i.u + ms * (i.dir > 0 ? 1 : -GROW.back)));
          if (ms && (i.dir > 0 ? i.u >= i.total : i.u <= 0)) me.settle(i);
        });
        // first everything is put in its place, then it is measured once and drawn
        me.items.forEach(function (i) { i.now = edges(i, i.u); });
        me.items.forEach(function (i) {
          var e = i.now, deep = Math.max(0, e.ext - i.gap), alone = i.lead === i || !(i.lead.dir > 0);
          if (i.lead === i) i.sheet.style.marginBottom = Math.max.apply(null, i.row.map(function (x) { return x.now.ext; })) - i.tall + 'px'; // pushes what is below by as much as the edge has moved
          i.sheet.style.clipPath = 'inset(0 ' + e.r + 'px ' + Math.max(0, i.tall - deep) + 'px ' + e.l + 'px)';
          i.words.forEach(function (w) {
            var to = alone ? Math.max(0, Math.min(1, (i.u - w.at) / GROW.fade)) : 0; // under a pane that grows over it the old words go first
            var o = w.o = Math.max(w.o - ms / GROW.hush, Math.min(ms ? w.o + ms / GROW.fade : w.o, to)), k = 1 - Math.pow(1 - o, 2), x = w.rides ? e.l : 0; // the description rides along with the left edge
            w.n.style.opacity = o >= 1 ? '' : k.toFixed(3);
            w.n.style.transform = o >= 1 && !x ? '' : 'translate(' + x.toFixed(2) + 'px, ' + ((1 - k) * 10).toFixed(2) + 'px)';
          });
        });
        if (!me.free && me.items.length) {
          var part = soft(me.go / me.long);
          window.scrollBy({ top: me.middle() - (me.top - me.shift * part), behavior: 'instant' });
        }
        var o = grid.getBoundingClientRect();
        me.items.forEach(function (i) {
          var e = i.now, p = i.pane.getBoundingClientRect(), h = i.hair / 2, base = p.top + p.height / 2 + i.high / 2; // where its lower edge stands without the swelling
          var x = function (v, side) { return Math.round(v * i.dpr) / i.dpr - o.left + side * h; }, y = function (v, side) { return Math.round(v * i.dpr) / i.dpr - o.top + side * h; };
          i.path.setAttribute('d', outline(x(p.left, 1), y(p.top, 1), x(p.right, -1), y(p.bottom + Math.min(i.gap, e.ext), -1), e.l ? x(o.left + e.l, 1) : x(o.left, 1), x(o.right - e.r, -1),
            y(base + i.gap, 1), y(base + e.ext, -1), i.round - h, i.gap));
          i.skin.style.zIndex = i.lead === i ? -1 : -2;
          if (i.lead !== i) i.sheet.style.top = base + i.gap - o.top + 'px';
        });
      };
      requestAnimationFrame(function frame(t) {
        if (growing !== me) return;
        if (!grid.isConnected) { me.end(); return; } // fresh figures drew the page again
        var ms = last === null ? 0 : Math.min(48, Math.max(0, t - last)); // a slow moment makes it take longer, it never makes it jump
        last = t; me.since = me.since === null ? t : me.since;
        if (t - me.since > GROW.most) { me.end(); return; } // a very slow device, or a page that was out of sight: straight to the end
        me.draw(ms);
        if (me.items.length) requestAnimationFrame(frame); else { window.scrollBy({ top: me.free ? 0 : me.middle() - (me.top - me.shift), behavior: 'instant' }); me.end(); }
      });
      return me;
    }
  }

  // A sheet whose list gets longer or shorter: its lower edge glides there and pushes what is below (D-183).
  function stretch(sheet, draw) {
    var a = sheet.getBoundingClientRect().height;
    draw();
    var b = sheet.getBoundingClientRect().height;
    if (Math.abs(a - b) > 1 && !sheet.classList.contains('growing')) move(sheet, [{ height: a + 'px', overflow: 'clip' }, { height: b + 'px', overflow: 'clip' }], { duration: 380, easing: SMOOTH });
  }

  startDock();
  window.FWMotion = { progress: progress, hold: hold, tabs: tabs, placeDock: placeDock, hush: hush, redraw: redraw, glow: glow, move: move, morph: morph, stretch: stretch, still: still, HOLD_MS: HOLD_MS };
})();
