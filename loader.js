/* The loading screen (D-051, redrawn in D-055).
 * Chaste's eagle in a yellow hard hat (D-063) sits in the middle of the page,
 * in front of everything, inside the DPWH gear, which fills with blue as the real
 * parts of the load finish. He blinks now and then. Under the
 * figure: a short title and the step being worked on. When everything has
 * arrived, the mascot steps back and the page opens outward from the centre.
 *
 * Honest progress: the fill only moves a full step when a real part of the
 * load finishes; while waiting it creeps toward the next step and never
 * closes until the data has arrived. No percent figure is shown.
 * Loads under 0.4 s show nothing, so it never flickers.
 * Reduced motion (D-079): the gear still turns (slower), the blue still rises
 * smoothly and he still blinks; no sway, hop, zoom or opening circle, and the
 * screen fades away.
 */
(function () {
  'use strict';
  // The DPWH gear (D-073): the 17-tooth cog from the official seal, traced
  // from web/dpwh-seal-192.png (tooth tips at 95, roots at 81 and the inner
  // edge at 77, of a 96 radius; first tooth centred 13 degrees right of the
  // top). Here it is scaled so the tips sit 700 units from the centre.
  var C = 640, TIP = 700, ROOT = 597, HOLE = 567, TEETH = 17;
  function gearPath() {
    var P = 360 / TEETH, d = '';
    function pt(deg, r) { var a = (deg - 90) * Math.PI / 180; return (C + r * Math.cos(a)).toFixed(1) + ' ' + (C + r * Math.sin(a)).toFixed(1); }
    for (var k = 0; k < TEETH; k++) {
      var c = 13 + k * P;
      d += (k ? 'L' : 'M') + pt(c - 8.2, ROOT) + 'L' + pt(c - 5.6, TIP) +
        'A' + TIP + ' ' + TIP + ' 0 0 1 ' + pt(c + 5.6, TIP) + 'L' + pt(c + 8.2, ROOT) +
        'A' + ROOT + ' ' + ROOT + ' 0 0 1 ' + pt(c + P - 8.2, ROOT);
    }
    // the round hole in the middle, drawn the other way so it stays open
    return d + 'Z M' + (C + HOLE) + ' ' + C + 'A' + HOLE + ' ' + HOLE + ' 0 1 0 ' + (C - HOLE) + ' ' + C + 'A' + HOLE + ' ' + HOLE + ' 0 1 0 ' + (C + HOLE) + ' ' + C + 'Z';
  }
  var GEAR = gearPath();
  var SPAN = 2 * TIP + 40; // height the blue fill rises through
  // The eagle's round window sits well inside the gear's hole (D-076), so a
  // clear ring of space separates him from the DPWH gear, as in the seal.
  var DISC = 470;
  var EAGLE = (0.81 * DISC / HOLE).toFixed(3); // keeps his framing as the window shrinks

  // Chaste's own eagle picture, yellow hard hat included (D-063), peeps out of
  // the middle of the DPWH gear. The gear is drawn as a pastel orange outline that
  // fills with DPWH blue from the bottom up as the real parts of the load
  // finish; at "Ready" it is full and turns one tooth, like a gear engaging.
  var FIGURE =
    '<svg class="mascot" viewBox="-80 -80 1440 1440" aria-hidden="true" focusable="false">' +
    '<defs><clipPath id="ml-gear"><path class="ml-turn" clip-rule="evenodd" d="' + GEAR + '"/></clipPath>' +
    '<clipPath id="ml-inside"><circle cx="640" cy="640" r="' + (DISC - 18) + '"/></clipPath></defs>' +
    '<circle class="ml-disc" cx="640" cy="640" r="' + DISC + '"/>' +
    '<g class="ml-cog">' +
    '<path class="ml-gear-track ml-turn" fill-rule="evenodd" d="' + GEAR + '"/>' +
    '<g clip-path="url(#ml-gear)"><rect class="ml-fill" x="-80" y="' + (C - TIP - 20) + '" width="1440" height="' + SPAN + '"/></g>' +
    '<path class="ml-gear-line ml-turn" fill-rule="evenodd" d="' + GEAR + '"/>' +
    '</g>' +
    // everything of him stays inside the gear's hole; his face sits at its centre
    '<g clip-path="url(#ml-inside)"><g class="ml-hop"><g class="ml-peek"><g class="ml-figure"><g transform="translate(640 640) scale(' + EAGLE + ') translate(-640 -640)"><g transform="translate(640 620) scale(1.5) translate(-625 -400)">' +
    '<image href="eagle.webp" x="0" y="0" width="1254" height="1254"/>' +
    '<image class="ml-blink" href="eagle-blink.webp" x="0" y="0" width="1254" height="1254"/>' +
    '</g></g></g></g></g></g>' +
    '</svg>';

  // What he is doing while a page loads (Chaste, 2026-12-13, D-095): Chaste's
  // own pictures, one per front-page panel. Chaste then asked (D-096) for the
  // picture on the left, a short word on what the page is for on the right,
  // and the progress shown as water filling a channel, with a small dredger
  // riding the water up. The white behind the eagle is cut away so he stands
  // on the dark cover; the choices picture keeps its own background in a
  // rounded frame. The light motion for each scene lives in styles.css (sp-*).
  var PICTURES = {
    dashboard: { src: 'scene-dashboard.webp', w: 960, h: 636, page: 'Dashboard',
      about: 'The summary of every funding request, the same one guests see: the total allotment, how much has been evaluated, and where each request stands.' },
    upload: { src: 'scene-upload.webp', w: 960, h: 685, page: 'Upload requests',
      about: 'Log a new funding request from its letter or file. Every request you add is saved and logged.' },
    update: { src: 'scene-update.webp', w: 925, h: 932, page: 'Update requests',
      about: 'Open a request to evaluate it and upload its documents.' },
    people: { src: 'scene-people.webp', w: 960, h: 668, page: 'People',
      about: 'See who uses the site, and switch accounts off or back on. Every change is logged.' },
    roles: { src: 'scene-roles.webp', w: 960, h: 659, page: 'Role requests',
      about: 'Approve or deny people who ask for the user or admin role.' },
    choices: { src: 'scene-choices.webp', w: 960, h: 720, framed: true, page: 'Choices',
      about: 'Add choices to the form lists, or switch them off and back on. Switched-off choices stay in the records.' }
  };
  function pictureFigure(name) {
    var pic = PICTURES[name];
    return '<div class="scene-pic sp-' + name + (pic.framed ? ' framed' : '') + '" style="--sp-mask: url(' + pic.src + ')" aria-hidden="true">' +
      '<div class="sp-move"><img src="' + pic.src + '" alt="" width="' + pic.w + '" height="' + pic.h + '" decoding="async"></div></div>';
  }

  // The water channel (D-096). The channel is 400 by 120 units; the water's
  // surface rises from the floor (y 112) to near the brim (y 40) as the real
  // load finishes, so the dredger riding it stays in view when full.
  var TANK_LOW = 112, TANK_HIGH = 40, TANK_RISE = TANK_LOW - TANK_HIGH;
  function wave(y, amp, len) { // a repeating wave from x -400 to 800, closed below
    var d = 'M-400 ' + y;
    for (var x = -400; x < 800; x += len) d += 'q' + (len / 4) + ' ' + (-amp) + ' ' + (len / 2) + ' 0t' + (len / 2) + ' 0';
    return d + 'V200H-400Z';
  }
  function tankFigure(n) {
    var clip = 'wt-clip-' + n;
    return '<svg class="water-tank" viewBox="0 0 400 128" aria-hidden="true" focusable="false">' +
      '<defs><clipPath id="' + clip + '"><rect x="6" y="6" width="388" height="112" rx="16"/></clipPath>' +
      '<clipPath id="' + clip + '-under"><rect x="-10" y="' + (TANK_LOW + 6) + '" width="420" height="100"/></clipPath></defs>' +
      '<rect class="wt-bed" x="6" y="6" width="388" height="112" rx="16"/>' +
      '<g clip-path="url(#' + clip + ')">' +
      '<g class="wt-water">' +
      '<path class="wt-wave wt-back" d="' + wave(TANK_LOW, 5, 100) + '"/>' +
      '<path class="wt-wave wt-front" d="' + wave(TANK_LOW + 3, 3, 50) + '"/>' +
      // bubbles stay under the surface: their clip rides up with the water
      '<g clip-path="url(#' + clip + '-under)"><g class="wt-bubbles"><circle cx="70" cy="' + (TANK_LOW + 50) + '" r="3"/><circle cx="190" cy="' + (TANK_LOW + 62) + '" r="2.4"/><circle cx="300" cy="' + (TANK_LOW + 56) + '" r="3.4"/><circle cx="350" cy="' + (TANK_LOW + 66) + '" r="2"/></g></g>' +
      '</g></g>' +
      // level marks on the channel wall, like a river gauge
      '<g class="wt-marks"><path d="M18 ' + TANK_HIGH + 'h12M18 ' + (TANK_HIGH + TANK_RISE / 4) + 'h7M18 ' + (TANK_HIGH + TANK_RISE / 2) + 'h12M18 ' + (TANK_HIGH + 3 * TANK_RISE / 4) + 'h7"/></g>' +
      // the dredger: a hull, a cabin and a crane arm whose bucket dips and lifts
      '<g class="wt-ride"><g class="wt-boat">' +
      '<path class="wt-hull" d="M-30 -2h62l-8 12h-46z"/>' +
      '<rect class="wt-cabin" x="-22" y="-16" width="18" height="14" rx="2"/>' +
      '<rect class="wt-window" x="-18" y="-13" width="10" height="5" rx="1"/>' +
      '<g class="wt-arm"><path class="wt-crane" d="M2 -3L26 -22"/><path class="wt-rope" d="M26 -22V-8"/><path class="wt-bucket" d="M21 -8h10l-2 6h-6z"/></g>' +
      '</g></g>' +
      '<rect class="wt-rim" x="6" y="6" width="388" height="112" rx="16"/>' +
      '</svg>';
  }

  // Loaders still working, and the welcome screen (splash) if it is up.
  // While the splash is up, other loaders stay hidden behind it, and the
  // splash waits for them to finish before it opens the page.
  var active = [];
  var splashUp = false;
  var made = 0; // each loader gets its own clip ids, so two on one page never share a gear

  // The gear turns slowly while it fills (D-075). The blue stays level like
  // water in a turning wheel: only the gear's outline, its empty track and
  // the clip that holds the blue turn; the blue itself only rises.
  function spin(svg, isGone, speed) {
    var parts = svg.querySelectorAll('.ml-turn'), t0 = null;
    if (!window.requestAnimationFrame) return;
    function frame(t) {
      if (isGone()) return;
      if (t0 === null) t0 = t;
      var a = ((t - t0) / 1000 * speed) % 360; // 24 degrees a second: one turn in 15 s
      for (var i = 0; i < parts.length; i++) parts[i].setAttribute('transform', 'rotate(' + a.toFixed(2) + ' 640 640)');
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  function create(label, opts) {
    opts = opts || {};
    var me = {};
    if (!opts.splash) active.push(me);
    function forget() { var i = active.indexOf(me); if (i >= 0) active.splice(i, 1); }
    var box = document.createElement('div');
    // keep-motion (D-079): the loader keeps a calm version of its motion even
    // when the computer asks for less (see the reduced-motion rules in styles.css)
    box.className = 'loading-screen keep-motion' + (opts.compact ? ' compact' : '') + (opts.splash ? ' splash' : '');
    // The full-screen version sits outside <main>, so it is its own labelled region (a landmark).
    if (!opts.compact) { box.setAttribute('role', 'region'); box.setAttribute('aria-label', 'Loading'); }
    var inner = document.createElement('div');
    inner.className = 'loading-inner';
    var bar = inner;
    bar.setAttribute('role', 'progressbar');
    bar.setAttribute('aria-label', label);
    bar.setAttribute('aria-valuemin', '0');
    bar.setAttribute('aria-valuemax', '100');
    bar.setAttribute('aria-valuenow', '0');
    made++;
    var scene = opts.scene && PICTURES[opts.scene] ? opts.scene : '';
    if (scene) box.classList.add('with-picture');
    inner.innerHTML = scene ? pictureFigure(scene) : FIGURE.replace(/(id="|url\(#)(ml-gear|ml-inside)/g, function (m, pre, name) { return pre + name + '-' + made; });
    var title = document.createElement('p');
    title.className = 'loading-title';
    title.textContent = label;
    var step = document.createElement('p');
    step.className = 'loading-step';
    step.textContent = opts.step || 'Getting things ready';
    if (scene) {
      // the right-hand side (D-096): which page, what it is for, then the water
      var side = document.createElement('div');
      side.className = 'scene-side';
      // the page's name is the title, with no small capitals label above it (Hallmark
      // Floor: no eyebrows); what is loading moves to the line under the water
      title.textContent = PICTURES[scene].page;
      step.textContent = opts.step || label;
      var about = document.createElement('p');
      about.className = 'loading-about';
      about.textContent = PICTURES[scene].about;
      side.appendChild(title);
      side.appendChild(about);
      side.insertAdjacentHTML('beforeend', tankFigure(made));
      side.appendChild(step);
      inner.appendChild(side);
    } else {
      inner.appendChild(title);
      inner.appendChild(step);
    }
    box.appendChild(inner);
    var fill = scene ? [inner.querySelector('.wt-water'), inner.querySelector('.wt-ride')] : inner.querySelector('.ml-fill');
    // where the page opens from when he leaves: his round window, or the middle of the picture
    var disc = inner.querySelector(scene ? '.scene-pic' : '.ml-disc');
    var gone = false;
    var calm = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
    if (!scene) spin(inner.querySelector('svg'), function () { return gone; }, calm ? 12 : 24); // slower when the computer asks for less motion

    var p = 0, cap = 0.15, timer = null, finished = false;
    function level(v) {
      if (!scene) { fill.style.transform = 'translateY(' + (SPAN * (1 - v)).toFixed(1) + 'px)'; return; }
      // the water and the dredger rise together; the boat sits on the surface
      fill[0].setAttribute('transform', 'translate(0 ' + (-TANK_RISE * v).toFixed(2) + ')');
      fill[1].setAttribute('transform', 'translate(200 ' + (TANK_LOW - 5 - TANK_RISE * v).toFixed(2) + ') scale(1.2)');
    }
    // p is where the load really is; the blue glides after it every frame
    // (D-075), so steps and the slow creep read as one smooth rise, never a jump.
    var shown = 0;
    level(0); // start empty, before the first frame
    if (window.requestAnimationFrame) {
      var last = null;
      var glide = function (t) {
        if (gone) return;
        var dt = last === null ? 16 : Math.min(64, t - last); last = t;
        shown += (p - shown) * (1 - Math.exp(-dt / 160)); // closes most of the gap in about half a second
        level(shown);
        requestAnimationFrame(glide);
      };
      requestAnimationFrame(glide);
    }
    function paint() {
      if (!window.requestAnimationFrame) level(p);
      bar.setAttribute('aria-valuenow', String(Math.round(p * 100)));
    }
    // Creep toward the next step while waiting, slowing as it gets close.
    function tick() { if (p < cap) { p += (cap - p) * 0.06; paint(); } }
    timer = setInterval(tick, 120);
    paint();
    // Fast loads show nothing at all.
    box.hidden = true;
    var showTimer;
    function show() {
      if (finished) return;
      if (splashUp && !opts.splash) { showTimer = setTimeout(show, 150); return; }
      // Sit just under the site header, so the seal and menu stay in view.
      var head = document.querySelector('body > header');
      if (!opts.compact && !opts.splash && head) box.style.top = Math.max(0, head.getBoundingClientRect().bottom) + 'px';
      box.hidden = false;
    }
    if (opts.delay === 0) show(); else showTimer = setTimeout(show, opts.delay === undefined ? 400 : opts.delay);

    function still() { return !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches); }
    function remove() { gone = true; if (box.parentNode) box.parentNode.removeChild(box); }

    return {
      el: box,
      /** A real part of the load finished: share = how far along (0 to 1). */
      step: function (share, words) {
        p = Math.max(p, Math.min(share, 0.95));
        cap = Math.min(0.95, p + (1 - p) * 0.6);
        if (words) { step.textContent = words; bar.setAttribute('aria-valuetext', words); }
        paint();
      },
      /**
       * Everything arrived: fill the gear, then hand over. The promise resolves
       * so the page can draw itself underneath; right after, the page opens
       * outward from the centre (reveal) while this screen fades.
       * reveal: the element that opens (default: the page's main area).
       */
      done: function (reveal) {
        finished = true; forget();
        clearInterval(timer); clearTimeout(showTimer);
        if (box.hidden) { remove(); return Promise.resolve(); }
        p = 1; paint();
        step.textContent = 'Ready';
        box.classList.add('ready');
        var target = reveal || (opts.compact ? box.parentNode : document.querySelector('main'));
        return new Promise(function (resolve) {
          setTimeout(function () {
            resolve(); // the page draws itself now
            setTimeout(function () {
              box.classList.add('leaving');
              if (target && !still()) {
                // D-078: the eagle's round window grows into the page. The
                // circle starts exactly where and as big as his window, then
                // opens until it reaches the farthest visible corner.
                var r = target.getBoundingClientRect();
                var d = disc ? disc.getBoundingClientRect() : null;
                var cx = d && d.width ? d.left + d.width / 2 : innerWidth / 2;
                var cy = d && d.height ? d.top + d.height / 2 : innerHeight / 2;
                var top = Math.max(0, -r.top), bottom = Math.min(r.height, innerHeight - r.top);
                var ox = cx - r.left, oy = Math.max(top, Math.min(bottom, cy - r.top));
                target.style.setProperty('--ox', Math.round(ox) + 'px');
                target.style.setProperty('--oy', Math.round(oy) + 'px');
                target.style.setProperty('--r0', Math.round(d && d.width ? Math.min(d.width, d.height) / 2 : 48) + 'px');
                target.style.setProperty('--or', Math.ceil(Math.hypot(Math.max(ox, r.width - ox), Math.max(oy - top, bottom - oy))) + 'px');
                target.classList.remove('open-from-centre');
                void target.offsetWidth; // restart the animation if it ran before
                target.classList.add('open-from-centre');
                setTimeout(function () { target.classList.remove('open-from-centre'); }, 1000);
              }
              setTimeout(remove, still() ? 340 : 520); // calm: the cover simply fades (D-079)
            }, 0);
          }, 560); // a moment to see the blue reach the top and the gear turn one tooth
        });
      },
      /** Stop without finishing (an error is about to be shown). */
      stop: function () {
        finished = true; forget();
        clearInterval(timer); clearTimeout(showTimer);
        remove();
      }
    };
  }

  /**
   * The welcome screen (D-069): the eagle in front of the whole site, once per
   * browser tab. It stays at least 2.2 s (so he can peek up and blink), and leaves when
   * the page says its first answers are in (release) and no other loader is
   * still working. Then the page opens from the centre.
   */
  function splash(label) {
    var ld = create(label, { splash: true, delay: 0, step: 'Getting things ready' });
    document.body.appendChild(ld.el);
    splashUp = true;
    // The page's own entrances (the welcome eagle) wait behind the splash and play as it opens (D-082).
    document.documentElement.classList.add('splash-up');
    var t0 = Date.now(), MIN = 2200, MAX = 12000, released = false, gone = false;
    function check() {
      if (gone) return;
      var waited = Date.now() - t0;
      if (waited > MAX || (released && waited >= MIN && !active.length)) {
        gone = true;
        ld.done(document.querySelector('main')).then(function () { splashUp = false; document.documentElement.classList.remove('splash-up'); });
        return;
      }
      setTimeout(check, 100);
    }
    setTimeout(check, 100);
    return {
      step: ld.step,
      release: function () { released = true; }
    };
  }

  window.FWLoader = { create: create, splash: splash };
})();
