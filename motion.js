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
  // o: alone (no Cancel stands beside the button), plain (the words of the two-press button), hint (where the help shows), help (its first words), confirm()
  function hold(btn, o) {
    var word = wordOf(btn), idle = word.textContent;
    var lit = make('hold-lit'), litWord = make('btn-word', idle);
    lit.appendChild(litWord); btn.appendChild(lit);
    btn.classList.add('hold');
    var timer = null, fill = null, t0 = 0, spent = false, plain = false, turned = 0, touched = 0, place = null;
    var HELP = o.help || 'Press and hold until the button fills. Let go early and nothing changes.';
    // The help line keeps its height while its words change, so the button never moves away from the finger (styles.css .hold-help).
    function hint(text) { o.hint.style.minHeight = o.hint.offsetHeight + 'px'; o.hint.textContent = text; o.hint.classList.remove('error'); }
    o.hint.classList.add('hold-help');
    hint(HELP);
    // The other way stands there from the start and after a save that failed, not only once somebody has let go too early (D-192).
    var other = document.createElement('p'), tapWay = other.appendChild(document.createElement('button'));
    other.className = 'help hold-other';
    tapWay.type = 'button'; tapWay.className = 'linkish'; tapWay.textContent = 'I cannot hold it: use a second press';
    tapWay.addEventListener('click', function () { twoPresses(); btn.focus(); });
    o.hint.parentNode.insertBefore(other, o.hint.nextSibling);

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
      hint('You let go early, so nothing changed. Hold until the button is full.');
    }
    function finish() {
      timer = null;
      if (!btn.isConnected || btn.closest('[inert]')) return; // the question was cancelled while a key or a finger was still down; it may still be folding up (D-189)
      spent = true;
      btn.classList.remove('is-holding');
      if (navigator.vibrate) { try { navigator.vibrate(12); } catch (e) { /* not on this device */ } }
      hint(''); other.style.visibility = 'hidden'; // its line stays, so nothing below jumps
      o.confirm();
    }
    function twoPresses() {
      if (plain || spent) return;
      plain = true; turned = Date.now(); other.style.visibility = 'hidden';
      btn.classList.remove('hold');
      word.textContent = o.plain;
      hint('Press “' + o.plain + '” to go on' + (o.alone ? '.' : ', or Cancel.')); // alone: there is no Cancel beside it (D-192)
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
      if (e.key !== ' ' && e.key !== 'Enter') return;
      if (plain) { if (e.repeat) e.preventDefault(); return; } // the key that pressed the link is still down: that is not a second press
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
      if (plain) { if (Date.now() - turned > 350) finish(); return; } // not the tail of the press that switched it over; counted from the switch, not from this press, which is itself over in a tenth of a second (D-191)
      // a press with no finger, mouse or key behind it comes from a screen reader or voice control
      if (e.detail === 0 && Date.now() - touched > 700) twoPresses();
    });
    return {
      /** The save did not go through: the button waits to be held again. */
      again: function () { spent = false; other.style.visibility = plain ? 'hidden' : ''; if (fill) { fill.cancel(); fill = null; } if (!plain) btn.classList.add('hold'); word.textContent = plain ? o.plain : idle; },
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

  // ---------- the page rides along (D-188) ----------
  // When something opens or folds in place, the page moves with its lower edge as one thing: both follow the same share, 0 to 1,
  // so the page starts, travels and lands together with the edge. Where it has to go is worked out at the press, with the page
  // laid out as it will be at the end; so nothing is put right afterwards, which is what a snap is.
  // Call ride() while the page is laid out as it will be at the end, start() once everything stands where the movement begins.
  // o.key: what opens or closes. o.spot(): where it stands on the screen; o.at and o.y: where that was, and how far down the page was, before anything changed.
  // o.low(): its lower edge, only when it opens. o.top(): what goes to the top of the screen instead (a long form with a file beside it).
  // o.there: what must still be on the page for it.
  // o.back false: parts come and go here, so closing one does not take the page back.
  var MENU = 88, EDGE = 12, LITTLE = 24, riding = null; // the menu at the bottom of the screen; the space kept free at its top; a way too short to be worth a move
  function ride(o) {
    var root = document.documentElement, main = document.getElementById('main'), me = { key: o.key, free: false }, had = riding;
    var hands = ['wheel', 'touchmove', 'keydown', 'pointerdown'], from = o.at, goal, live = false, kept = o.back === false ? null : o.key._home;
    function free(e) { // the person scrolls, with the wheel, a finger, a key or the scroll bar: the page is theirs
      if (e.type === 'keydown' ? /^(Page|Home|End|Arrow)/.test(e.key) && !/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.nodeName) : e.type !== 'pointerdown' || e.clientX >= root.clientWidth) me.free = true;
    }
    function jump(y) { window.scrollTo({ top: y, behavior: 'instant' }); }
    function lost() { // another tab was pressed on the way, or the page was drawn again: there is nothing left to ride along with
      if (shown(o.there)) return false;
      if (main) main.style.minHeight = '';
      me.stop(); return true;
    }
    if (had) had.stop();
    if (main && main.style.minHeight) { me.tall = main.style.minHeight; main.style.minHeight = ''; }
    // Closing takes the page back to where the opening found it, unless the person has scrolled since.
    var same = kept && kept.high === window.innerHeight && (Math.abs(kept.y - o.y) < 2 || (had && had.key === o.key && !had.free));
    var back = o.low || !same ? from : kept.at;
    if (!o.low && back < -LITTLE) back = EDGE; // what folded up began above the screen: it comes back into view
    var top = o.spot(), low = o.low ? o.low() : 0, y0 = window.scrollY, most = Math.max(0, root.scrollHeight - window.innerHeight), to = top + y0 - back;
    if (o.top) to = o.top() + y0 - EDGE;
    else if (o.low) { // as far down as it takes to see all of it, and never so far that its own top leaves the screen
      var over = low + y0 - to + 16 - (window.innerHeight - MENU), room = back - EDGE;
      if (over > LITTLE && room > 0) to += Math.min(over, room);
    }
    to = Math.max(0, Math.min(most, to));
    goal = top + y0 - to;
    if (o.back !== false) o.key._home = o.low ? { at: same ? kept.at : from, y: to, high: window.innerHeight } : null; // a second step of the same opening keeps the first place
    me.start = function () {
      if (me.tall) main.style.minHeight = me.tall;
      live = true; riding = me;
      root.classList.add('riding');
      hands.forEach(function (n) { window.addEventListener(n, free, { passive: true }); });
      jump(o.y);
      return me;
    };
    me.to = function (part) { // part: how much of the way is done
      if (me.free || !live || lost()) return;
      if (main && main.style.minHeight) main.style.minHeight = '';
      var want = o.spot() - (from + (goal - from) * part), y = window.scrollY + want, most = root.scrollHeight - window.innerHeight;
      if (main && y > most + 0.5) main.style.minHeight = main.getBoundingClientRect().height + y + window.innerHeight - document.body.getBoundingClientRect().bottom - window.scrollY + 'px'; // the page is still too short to stand there: it gets its length ahead of time
      if (Math.abs(want) > 0.2) jump(y);
    };
    me.stop = function () {
      if (!live) return;
      live = false; riding = null;
      root.classList.remove('riding');
      hands.forEach(function (n) { window.removeEventListener(n, free); });
    };
    me.end = function () { // everything stands as it was worked out at the press
      if (!live || lost()) return;
      if (main) main.style.minHeight = '';
      if (!me.free) jump(o.spot() + window.scrollY - goal);
      me.stop();
    };
    return me;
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
    var held = now || was, sheet = function (p) { return p.nextElementSibling; };
    if (!held) return;
    if (growing && growing.grid !== grid) growing.end();
    foldsEnd();
    // The top of the pane without its swelling under the mouse (it swells around its middle) and without the piece an open pane reaches down with.
    var spot = function () {
      var on = held.classList.contains('growing'); held.classList.add('growing');
      var b = held.getBoundingClientRect(), top = b.top + b.height / 2 - parseFloat(getComputedStyle(held).height) / 2;
      if (!on) held.classList.remove('growing');
      return top;
    };
    var way = { key: held, there: held, spot: spot, at: spot(), y: window.scrollY, low: now ? function () { return sheet(now).getBoundingClientRect().bottom; } : null };
    if (still() || !window.requestAnimationFrame) { change(); ride(way).start().end(); return; }

    var g = growing || (growing = start()), find = function (p) { return g.items.filter(function (i) { return i.pane === p; })[0]; };
    if (was && !find(was)) g.items.push(item(was, true)); // it stood open and still
    change();
    g.items.forEach(function (i) { i.dir = i.pane === now ? 1 : -1; i.sheet.classList.toggle('folding', i.dir < 0); i.sheet.inert = i.dir < 0; if (i.dir < 0) i.sheet.classList.add('grown'); });
    if (now && !find(now)) g.items.push(item(now, false));
    // Two panes of one row: one folds up while the other grows over it. They share the space under the row, so only one of
    // the two sheets takes up room in the page, and what is below stays under the lower edge of the two.
    g.items.forEach(function (i) {
      i.row = g.items.filter(function (x) { return x.pane.offsetTop === i.pane.offsetTop; });
      i.lead = i.row.filter(function (x) { return x.dir > 0; })[0] || i.row[0];
      i.sheet.classList.toggle('aside', i.lead !== i);
    });
    g.go = 0; g.since = null; g.from = g.items.length === 1 ? edges(g.items[0], g.items[0].u).ext : null; // one pane alone: the page keeps step with its edge
    g.long = Math.max.apply(null, g.items.map(function (i) { return i.dir > 0 ? i.total - i.u : i.u / GROW.back; }).concat(1));
    // Where the page has to go: only the pane that opens has its sheet, at its full height.
    g.items.forEach(function (i) { var s = i.sheet; i.put = [s.className, s.style.cssText]; s.classList.remove('folding', 'aside'); s.style.marginBottom = s.style.top = ''; });
    var next = ride(way);
    g.items.forEach(function (i) { i.sheet.className = i.put[0]; i.sheet.style.cssText = i.put[1]; });
    g.ride = null; g.draw(0); g.ride = next.start(); g.draw(0);

    // Everything about one pane that does not change on the way.
    function item(p, open) {
      var d = sheet(p), c = getComputedStyle(p), dpr = window.devicePixelRatio || 1, hair = c.borderTopWidth === '0px' ? 0 : Math.max(1, Math.floor(dpr)) / dpr;
      var i = { pane: p, sheet: d, u: 0, dir: 1, fill: c.backgroundColor, line: c.borderTopColor, hair: hair, round: parseFloat(c.borderTopLeftRadius) || 0, dpr: dpr };
      p.classList.add('growing'); d.classList.add('growing'); d.classList.toggle('grown', open); // its bars stand at full length and do not grow a second time
      i.high = parseFloat(getComputedStyle(p).height); i.gap = parseFloat(getComputedStyle(p).marginBottom) || 0;
      var box = d.getBoundingClientRect(), g0 = grid.getBoundingClientRect(), chart = d.querySelector(':scope > .pane-chart');
      i.tall = box.height; i.wide = box.width; i.low = chart ? chart.getBoundingClientRect().top - box.top : box.height;
      i.l = Math.max(0, p.offsetLeft - d.offsetLeft); i.r = Math.max(0, i.wide - i.l - p.offsetWidth);
      if (i.l < 2) i.l = 0;
      if (i.r < 2) i.r = 0;
      i.restMs = 300 + Math.min(180, (i.tall - i.low) * 0.6); i.sideMs = 190 + Math.min(210, Math.max(i.l, i.r) * 0.25);
      i.total = Math.max(GROW.down, i.l || i.r ? GROW.side + i.sideMs : 0, i.tall > i.low + 1 ? GROW.rest + i.restMs : 0);
      // The words: each part shows once the shape is big enough to hold all of it, so none is ever cut; the details follow one by one.
      var parts = [].slice.call(d.querySelectorAll('.pane-notes > *')), rows = chart ? [].filter.call(chart.querySelectorAll('.legend, .chart-title, thead, tbody tr, .btn'), shown) : [], last = 0;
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
      var root = document.documentElement, end = function () { me.end(); };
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
        window.removeEventListener('resize', end); window.removeEventListener('beforeprint', end);
        if (me.ride) me.ride.end();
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
        if (me.ride && me.items.length) {
          var one = me.items[0], full = one.dir > 0 ? one.gap + one.tall : 0;
          me.ride.to(me.from === null || Math.abs(full - me.from) < 1 ? soft(me.go / me.long) : (one.now.ext - me.from) / (full - me.from));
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
        if (me.items.length) requestAnimationFrame(frame); else me.end();
      });
      return me;
    }
  }

  // ---------- everything else that opens and folds in place (D-189) ----------
  // The same movement as a pane's: the lower edge travels, what is below is pushed, the page rides along, and the words come in as there is room for them.
  // nodes: what grows, shrinks, appears or goes. change(): puts the page in its new state at once, so a screen reader and the keyboard never wait.
  // o.fresh(): instead of nodes, what the change has newly drawn, each { n, a }: a is how high its place was before (left out: as much as the rest leaves).
  // o.host: what holds it all. o.leave: the element whose old content goes out with the movement.
  // o.undo(): for a <details>, whose content is gone once it is closed: it stays open for the eye and is closed at the end.
  // o.high: how high the host was a moment ago, when something grew by itself.
  // o.hold: what stays in place on the screen, or o.at and o.spot() when that is drawn anew; o.top: see ride(). Answers whether the page was in sight, so that it was shown.
  var FOLD = { least: 280, each: 0.45, most: 620, back: 1.5, fade: 240, hush: 130, slow: 2200 }, folds = [];
  function shown(n) { return n.isConnected && n.getClientRects().length > 0; }
  function tall(n) { return n.getBoundingClientRect().height; }
  // The words of a box in small parts, with how far down each one ends: a big part is taken apart, a row or a line is not.
  function words(box) {
    var top = box.getBoundingClientRect().top, out = [];
    (function go(n) {
      [].forEach.call(n.children, function (c) {
        var r = c.getBoundingClientRect();
        if (!r.height || out.length > 150) return;
        if (r.height > 110 && c.children.length && !/^(svg|canvas|select|tr)$/i.test(c.nodeName)) go(c); else out.push({ n: c, y: r.bottom - top });
      });
    })(box);
    return out;
  }
  function foldsEnd() { folds.slice().forEach(function (f) { f.end(); }); }

  function fold(nodes, change, o) {
    o = o || {}; nodes = [].concat(nodes || []);
    nodes = nodes.filter(function (n) { return !nodes.some(function (m) { return m !== n && m.contains(n); }); }); // a part goes with the whole it is in
    var host = o.host || nodes[0].parentElement, way = { y: window.scrollY }, seen = [], held = o.hold || (nodes[0] && shown(nodes[0]) ? nodes[0].closest('tr') || nodes[0] : host);
    if (growing) growing.end();
    if (!shown(host) || document.hidden) { change(); return false; }
    way.key = o.key || nodes[0] || held; way.back = nodes.length === 1 || !!o.key;
    way.spot = o.spot || function () { return held.getBoundingClientRect().top; }; way.at = o.at === undefined ? way.spot() : o.at;
    var calm = still() || !window.requestAnimationFrame || !host.animate, high = o.high === undefined ? tall(host) : o.high, above = host.getBoundingClientRect().top, ghost = null;
    // One that still moves right beside this one leans on the same neighbours, and each would put back what the other had changed:
    // a field stayed half open for good (D-192). So this one takes the other's parts along from where they stand.
    var near = folds.filter(function (f) { return f.nodes.some(function (n) { return nodes.some(function (m) { return m !== n && m.parentNode === n.parentNode; }); }); });
    near.forEach(function (f) {
      if (f.shuts) { f.end(); return; }
      f.nodes.forEach(function (n) { if (!nodes.some(function (m) { return m === n || m.contains(n) || n.contains(m); })) nodes.push(n); });
    });
    var list = nodes.map(function (n) {
      var on = shown(n);
      if (on) seen = seen.concat([].filter.call(n.querySelectorAll('*'), shown));
      return { n: n, on: on, a: on ? tall(n) : 0, look: on && getComputedStyle(n).display, words: on && !calm ? words(n) : [] };
    });
    folds.slice().forEach(function (f) { // one that is still moving here: this one takes over from where it stands
      if (f.nodes.some(function (m) { return nodes.indexOf(m) >= 0; })) f.stop();
      else if (f.nodes.some(function (m) { return !m.isConnected || nodes.some(function (n) { return n.contains(m) || m.contains(n); }); })) f.end();
    });
    if (o.leave && !calm && o.leave.firstChild && shown(o.leave)) {
      var box = nodes[0].getBoundingClientRect(), r = o.leave.getBoundingClientRect();
      ghost = o.leave.cloneNode(false); ghost.removeAttribute('id'); ghost.classList.add('leaving'); ghost.inert = true; ghost.setAttribute('aria-hidden', 'true');
      ghost.style.cssText = 'position:absolute;margin:0;top:' + (r.top - box.top - nodes[0].clientTop) + 'px;left:' + (r.left - box.left - nodes[0].clientLeft) + 'px;width:' + r.width + 'px';
      while (o.leave.firstChild) ghost.appendChild(o.leave.firstChild);
      [].forEach.call(ghost.querySelectorAll('[id],[data-cancel]'), function (n) { n.removeAttribute('id'); n.removeAttribute('data-cancel'); }); // nothing in the page may take it for the real one
    }
    change();
    var end = tall(host);
    if (!o.spot && !shown(held)) { held = host; way.at = above; }
    if (o.fresh) list = o.fresh().filter(function (p) { return p.n; }).map(function (p) { return { n: p.n, on: false, a: p.a === undefined ? Math.max(0, tall(p.n) - (end - high)) : p.a, words: [] }; });
    list = list.filter(function (p) {
      p.now = shown(p.n); p.b = p.now ? tall(p.n) : 0; p.gone = p.on && !p.now;
      return (p.on || p.now) && Math.abs(p.a - p.b) > 0.5;
    });
    var grown = list.filter(function (p) { return p.b > p.a; });
    if (end > high + 1 && grown.length) way.low = function () { return Math.max.apply(null, grown.map(function (p) { return p.n.getBoundingClientRect().bottom; })); };
    if (!list.length) { if (riding && !folds.some(function (f) { return f.ride === riding; })) riding.end(); return true; } // the one it took over from had nothing left to do
    // In a row of a table the tallest cell sets the height: only the part of the way that shows is travelled, so the edge lands softly.
    if (list.length === 1) { var one = list[0]; if (one.b > one.a) one.a = Math.max(one.a, one.b - Math.max(0, end - high)); else one.b = Math.max(one.b, one.a - Math.max(0, high - end)); }
    folds.forEach(function (f) { f.draw(1); });
    var next = ride({ key: way.key, there: o.spot ? host : held, spot: way.spot, at: way.at, y: way.y, low: way.low, top: o.top, back: way.back });
    folds.forEach(function (f) { f.draw(); });
    if (calm) { next.start().end(); return true; }

    var way1 = Math.max.apply(null, list.map(function (p) { return Math.abs(p.b - p.a); })), opens = end > high;
    var ms = Math.min(FOLD.most, FOLD.least + way1 * FOLD.each) / (opens ? 1 : FOLD.back), me = { nodes: list.map(function (p) { return p.n; }), q: 0, ride: next, shuts: !!o.undo }, u = 0, last = null, plays = [], back = [], spare = null, hostCss = '';
    function when(p, y) { // the moment its lower edge passes this height
      var t = 0, up = p.b > p.a;
      y = up ? Math.min(y, p.b - Math.max(6, (p.b - p.a) * 0.06)) : y;
      while (t < ms && (up ? mix(p.a, p.b, soft(t / ms)) < y : mix(p.a, p.b, soft(t / ms)) > y)) t += 12;
      return Math.min(t, ms);
    }
    function play(n, frames, opts) { var a = n.animate(frames, opts); if (a) plays.push(a); }
    list.forEach(function (p) {
      if (!p.now) return;
      words(p.n).forEach(function (w) {
        if (o.high !== undefined || seen.indexOf(w.n) >= 0) return;
        if (p.b > p.a) {
          var wait = when(p, w.y);
          play(w.n, [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: FOLD.fade, delay: wait, easing: OUT, fill: 'backwards' });
          if (w.n.querySelector('.hbar')) w.n.style.setProperty('--wait', Math.round(wait + 60) + 'ms'); // its bar grows as it comes
        }
        else { play(w.n, [{ opacity: 0 }, { opacity: 0 }], { duration: 1, fill: 'both' }); back.push(w.n); } // it comes when the old words have gone
      });
    });
    if (o.undo) o.undo();
    list.forEach(function (p) {
      var out = p.gone || o.undo, c;
      p.css = p.n.style.cssText;
      if (p.gone) p.n.style.setProperty('display', p.look, 'important');
      if (out) { p.shut = p.n.nodeName === 'DETAILS' ? [].slice.call(p.n.children, 1) : [p.n]; p.shut.forEach(function (n) { n.inert = true; }); p.n.classList.add('folding'); }
      if (out || ghost) p.words.forEach(function (w) {
        if (out ? w.n.nodeName !== 'SUMMARY' : ghost.contains(w.n)) play(w.n, [{ opacity: 1 }, { opacity: 0 }], { duration: FOLD.hush, delay: p.b > p.a ? 0 : Math.max(0, when(p, w.y) - FOLD.hush), fill: 'forwards' });
      });
      c = getComputedStyle(p.n);
      p.pad = ['paddingTop', 'paddingBottom', 'borderTopWidth', 'borderBottomWidth'].map(function (k) { return [k, parseFloat(c[k]) || 0]; });
      p.edge = p.pad.reduce(function (n, x) { return n + x[1]; }, 1);
      p.m = parseFloat(c.marginBottom) || 0; p.e = [0, 0];
    });
    if (ghost) { me.box = nodes[0]; if (getComputedStyle(me.box).position === 'static') me.box.style.position = 'relative'; me.box.appendChild(ghost);
      play(ghost, [{ opacity: 1 }, { opacity: 0 }], { duration: opens ? FOLD.hush : ms * 0.7, delay: opens ? 0 : ms * 0.2, fill: 'forwards' }); }

    // A thing without any height still brings the space between two things with it, and one with a fixed height keeps its last margin to itself.
    // What that comes to is measured at both ends and taken off, so nothing below jumps when it starts or when it is done.
    var grid = /grid/.test(getComputedStyle(host).display), mine = function (n) { return list.some(function (p) { return p.n === n; }); };
    if (grid) list.forEach(function (p) { // a grid takes nothing off for a thing without height, so its neighbour gives way
      var n = p.n, k = 'previousElementSibling';
      while (n && (n === p.n || mine(n) || !shown(n))) n = n[k];
      if (!n) { k = 'nextElementSibling'; n = p.n; while (n && (n === p.n || mine(n) || !shown(n))) n = n[k]; }
      if (n) p.by = { n: n, side: k === 'nextElementSibling' ? 'marginTop' : 'marginBottom', was: n.style.cssText, m: parseFloat(getComputedStyle(n)[k === 'nextElementSibling' ? 'marginTop' : 'marginBottom']) || 0 };
    });
    me.draw = function (q) {
      q = q === undefined ? me.q : q;
      var give = [];
      list.forEach(function (p) {
        var st = p.n.style, h = mix(p.a, p.b, q), tight = Math.min(1, h / p.edge), e = mix(p.e[0], p.e[1], q);
        st.boxSizing = 'border-box'; st.minHeight = '0'; st.overflowY = 'clip'; st.height = h + 'px';
        p.pad.forEach(function (x) { st[x[0]] = tight < 1 ? x[1] * tight + 'px' : ''; });
        if (!p.by) st.marginBottom = p.m + e + 'px';
        else { var g = give.filter(function (x) { return x.n === p.by.n; })[0]; if (g) g.e += e; else give.push({ n: p.by.n, side: p.by.side, m: p.by.m, e: e }); }
      });
      give.forEach(function (g) { g.n.style[g.side] = g.m + g.e + 'px'; });
      if (spare) host.style.marginBottom = spare[2] + mix(spare[0], spare[1], q) + 'px';
    };
    me.draw(0); var d0 = high - tall(host); me.draw(1); var d1 = end - tall(host);
    list.forEach(function (p) { p.e = [d0 / list.length, d1 / list.length]; });
    // What the parts cannot give (a row of slips on a phone has a least height), the whole gives.
    me.draw(0); d0 = high - tall(host); me.draw(1); d1 = end - tall(host);
    if (Math.max(Math.abs(d0), Math.abs(d1)) > 1) { hostCss = host.style.cssText; spare = [d0, d1, parseFloat(getComputedStyle(host).marginBottom) || 0]; }

    me.stop = function () {
      folds = folds.filter(function (f) { return f !== me; });
      plays.forEach(function (a) { a.cancel(); });
      list.forEach(function (p) {
        p.n.style.cssText = p.css; p.n.classList.remove('folding');
        if (p.shut) p.shut.forEach(function (n) { n.inert = false; });
        if (p.by) p.by.n.style.cssText = p.by.was;
      });
      if (spare) host.style.cssText = hostCss;
      if (ghost) { ghost.remove(); if (list.every(function (p) { return p.n !== me.box; })) me.box.style.position = ''; }
    };
    me.end = function () {
      if (folds.indexOf(me) < 0) return;
      var was = tall(host), each = list.map(function (p) { return tall(p.n); });
      me.stop();
      if (o.undo) change();
      me.ride.end();
      back.forEach(function (n) { move(n, [{ opacity: 0 }, { opacity: 1 }], { duration: 160, easing: OUT }); });
      // Something arrived in it on the way (the picture of a file, for example): it opens on from here to its new height.
      var more = o.undo || !host.isConnected ? [] : list.map(function (p, k) { return { n: p.n, a: each[k] }; }).filter(function (p) { return p.n.isConnected && shown(p.n) && tall(p.n) > p.a + 2; });
      if (more.length) fold([], function () {}, { host: host, high: was, fresh: function () { return more; } });
    };
    me.draw(0); folds.push(me); next.start();
    setTimeout(me.end, FOLD.slow); // a page that is out of sight draws no pictures
    requestAnimationFrame(function frame(t) {
      if (folds.indexOf(me) < 0) return;
      if (!shown(host) || list.some(function (p) { return !p.n.isConnected; })) { me.end(); return; } // the page was drawn again
      u += last === null ? 0 : Math.min(48, Math.max(0, t - last)); last = t;
      me.q = soft(u / ms);
      if (u >= ms) { me.end(); return; }
      me.draw(); me.ride.to(me.q);
      requestAnimationFrame(frame);
    });
    return true;
  }

  // Every explanation or table behind a line of its own (<details>) opens and folds this way. The filter lists do not: they float over the page and push nothing.
  document.addEventListener('click', function (e) {
    var s = e.target.closest && e.target.closest('summary'), d = s && s.parentNode;
    if (!d || d.nodeName !== 'DETAILS' || d.classList.contains('pick') || e.defaultPrevented || !document.body.animate) return;
    e.preventDefault();
    if (d.classList.contains('folding')) fold(d, function () {}); // pressed again on the way: it opens again from where it is
    else if (!d.open) fold(d, function () { if (d._fill) d._fill(); d.open = true; });
    else fold(d, function () { d.open = false; }, { undo: function () { d.open = true; } });
  });

  startDock();
  window.FWMotion = { progress: progress, hold: hold, tabs: tabs, placeDock: placeDock, hush: hush, redraw: redraw, glow: glow, move: move, morph: morph, fold: fold, still: still, HOLD_MS: HOLD_MS };
})();
