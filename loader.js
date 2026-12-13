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

  // What he is doing while a page loads (Chaste, 2026-12-13): each front-page
  // panel has its own little scene, drawn in front of him at his window sill.
  // Flat shapes in the mascot's own style; the motion lives in styles.css
  // (classes mp-*), with a still version when the computer asks for less motion.
  var SCENES = {
    // Dashboard: sorting the bars of a chart, a magnifying glass going over the figures
    dashboard:
      '<rect class="mp-paper" x="420" y="840" width="440" height="270" rx="30"/>' +
      '<line class="mp-ink-line" x1="470" y1="1062" x2="810" y2="1062"/>' +
      [491, 571, 651, 731].map(function (x, i) {
        return '<rect class="mp-bar mp-bar' + (i + 1) + (i === 3 ? ' mp-hot' : '') + '" x="' + x + '" y="902" width="58" height="160" rx="10"/>';
      }).join('') +
      '<g class="mp-lens"><circle class="mp-glass" cx="560" cy="905" r="56"/><line class="mp-handle" x1="600" y1="945" x2="652" y2="997"/></g>',
    // Upload requests: handing over a request letter
    upload:
      '<g class="mp-give">' +
      '<path class="mp-paper" d="M500 820 H730 L790 880 V1140 H500 Z"/>' +
      '<path class="mp-fold" d="M730 820 V880 H790"/>' +
      '<rect class="mp-tab" x="530" y="860" width="150" height="40" rx="12"/>' +
      [940, 990, 1040, 1090].map(function (y, i) { return '<line class="mp-soft" x1="532" y1="' + y + '" x2="' + (i === 3 ? 660 : 758) + '" y2="' + y + '"/>'; }).join('') +
      '<circle class="mp-badge" cx="780" cy="1120" r="62"/><path class="mp-arrow" d="M780 1150 V1086 M752 1112 L780 1084 L808 1112"/>' +
      '</g>',
    // Update requests: showing a checklist, ticking it item by item
    update:
      '<g class="mp-show">' +
      '<rect class="mp-board" x="465" y="815" width="350" height="340" rx="28"/>' +
      '<rect class="mp-sheet" x="492" y="858" width="296" height="272" rx="12"/>' +
      '<rect class="mp-clip" x="580" y="792" width="120" height="58" rx="18"/>' +
      [925, 995, 1065].map(function (y, i) {
        return '<rect class="mp-box" x="522" y="' + (y - 24) + '" width="48" height="48" rx="10"/>' +
          '<line class="mp-soft" x1="598" y1="' + y + '" x2="' + (i === 2 ? 700 : 756) + '" y2="' + y + '"/>' +
          '<path class="mp-tick mp-tick' + (i + 1) + '" pathLength="1" d="M532 ' + y + ' L545 ' + (y + 13) + ' L566 ' + (y - 15) + '"/>';
      }).join('') +
      '</g>',
    // People: going down a list of names, one row at a time
    people:
      '<rect class="mp-paper" x="450" y="828" width="380" height="304" rx="26"/>' +
      '<g class="mp-scan"><rect class="mp-row-hi" x="468" y="852" width="344" height="56" rx="14"/><path class="mp-point" d="M440 862 L470 880 L440 898 Z"/></g>' +
      [880, 940, 1000, 1060].map(function (y, i) {
        return '<circle class="mp-face mp-face' + (i % 2) + '" cx="508" cy="' + y + '" r="20"/>' +
          '<line class="mp-soft" x1="546" y1="' + y + '" x2="' + [770, 720, 750, 690][i] + '" y2="' + y + '"/>';
      }).join(''),
    // Role requests: a check and an X, and he is thinking about which one to pick
    roles:
      '<g class="mp-think"><circle class="mp-cloud" cx="852" cy="430" r="18"/><circle class="mp-cloud" cx="905" cy="365" r="28"/>' +
      '<circle class="mp-cloud" cx="1015" cy="240" r="100"/><text class="mp-q" x="1015" y="285" text-anchor="middle">?</text></g>' +
      '<g class="mp-yes"><circle class="mp-good" cx="420" cy="985" r="82"/><path class="mp-mark" d="M378 987 L408 1017 L462 957"/></g>' +
      '<g class="mp-no"><circle class="mp-bad" cx="860" cy="985" r="82"/><path class="mp-mark" d="M824 949 L896 1021 M896 949 L824 1021"/></g>'
  };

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
    var scene = opts.scene && SCENES[opts.scene] ? opts.scene : '';
    var figure = scene ? FIGURE.replace('<svg class="mascot"', '<svg class="mascot scene-' + scene + '"')
      .replace(/<\/svg>$/, '<g class="ml-prop">' + (scene === 'roles' ? SCENES[scene] :
        '<g transform="translate(640 980) scale(1.12) translate(-640 -980)">' + SCENES[scene] + '</g>') + '</g></svg>') : FIGURE;
    inner.innerHTML = figure.replace(/(id="|url\(#)(ml-gear|ml-inside)/g, function (m, pre, name) { return pre + name + '-' + made; });
    var title = document.createElement('p');
    title.className = 'loading-title';
    title.textContent = label;
    var step = document.createElement('p');
    step.className = 'loading-step';
    step.textContent = opts.step || 'Getting things ready';
    inner.appendChild(title);
    inner.appendChild(step);
    box.appendChild(inner);
    var fill = inner.querySelector('.ml-fill');
    var disc = inner.querySelector('.ml-disc');
    var gone = false;
    var calm = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
    spin(inner.querySelector('svg'), function () { return gone; }, calm ? 12 : 24); // slower when the computer asks for less motion

    var p = 0, cap = 0.15, timer = null, finished = false;
    function level(v) { fill.style.transform = 'translateY(' + (SPAN * (1 - v)).toFixed(1) + 'px)'; }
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
                target.style.setProperty('--r0', Math.round(d && d.width ? d.width / 2 : 48) + 'px');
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
