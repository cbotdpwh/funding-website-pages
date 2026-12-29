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
    roles: { src: 'scene-roles.webp', w: 960, h: 659, page: 'Approvals',
      about: 'Approve or deny role requests and changes to request details.' },
    choices: { src: 'scene-choices.webp', w: 960, h: 720, framed: true, page: 'Choices',
      about: 'Add choices to the form lists, or switch them off and back on. Switched-off choices stay in the records.' }
  };
  function pictureFigure(name) {
    var pic = PICTURES[name];
    return '<div class="scene-pic sp-' + name + (pic.framed ? ' framed' : '') + '" style="--sp-mask: url(' + pic.src + ')" aria-hidden="true">' +
      '<div class="sp-move"><img src="' + pic.src + '" alt="" width="' + pic.w + '" height="' + pic.h + '" decoding="async"></div></div>';
  }

  // The river (Chaste, 2026-12-13, D-099; replaces the D-096 water channel).
  // A rounded channel runs between two grassy banks. Water flows in from the
  // left bank and fills the channel as the real load finishes, and a small
  // dredger (a pontoon with an excavator) rides the water's leading edge,
  // dipping its bucket. Flat shapes with soft shading and a warm outline, to
  // sit beside Chaste's eagle pictures. Original drawing; numbers are SVG units.
  var RIVER_X = 26, RIVER_W = 588, RIVER_MIN = 96; // channel left edge, inner width, water at the start
  var START = 0.18; // D-102: how full the channel already is when a picture loader opens
  function wave(y, amp, len, x0, x1, bottom) { // a repeating wave, closed below
    var d = 'M' + x0 + ' ' + y;
    for (var x = x0; x < x1; x += len) d += 'q' + (len / 4) + ' ' + (-amp) + ' ' + (len / 2) + ' 0t' + (len / 2) + ' 0';
    return d + 'V' + bottom + 'H' + x0 + 'Z';
  }
  function bush(cx, cy, k, cls) { // a soft bush from overlapping rounds: shade, body, light
    var r = function (dx, dy, rr) { return '<circle cx="' + (cx + dx * k).toFixed(1) + '" cy="' + (cy + dy * k).toFixed(1) + '" r="' + (rr * k).toFixed(1) + '"/>'; };
    return '<g class="rv-bush ' + (cls || '') + '" style="transform-origin:' + cx + 'px ' + (cy + 10 * k) + 'px">' +
      '<g class="rv-leaf-dark">' + r(-14, 2, 10) + r(0, -4, 13) + r(14, 1, 10) + r(6, 6, 9) + '</g>' +
      '<g class="rv-leaf">' + r(-12, -1, 8) + r(1, -8, 10) + r(13, -2, 7.5) + '</g>' +
      '<g class="rv-leaf-light">' + r(-3, -12, 4.5) + r(-13, -5, 3.2) + '</g></g>';
  }
  function riverFigure(n) {
    var id = 'rv' + n;
    var top = 74, bot = 122, h = bot - top; // the channel
    var channel = '<rect x="' + RIVER_X + '" y="' + top + '" width="' + RIVER_W + '" height="' + h + '" rx="' + (h / 2) + '"/>';
    return '<svg class="river" viewBox="0 0 640 136" aria-hidden="true" focusable="false">' +
      '<defs>' +
      '<clipPath id="' + id + '-c">' + channel + '</clipPath>' +
      '<clipPath id="' + id + '-w"><rect class="rv-reach" x="' + RIVER_X + '" y="20" width="' + RIVER_MIN + '" height="120"/></clipPath>' +
      '<clipPath id="' + id + '-lo"><rect x="0" y="' + (top + h / 2) + '" width="640" height="' + h + '"/></clipPath>' +
      '<linearGradient id="' + id + '-g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="rv-water-top"/><stop offset="1" class="rv-water-deep"/></linearGradient>' +
      '</defs>' +
      // the far bank: low grass and bushes on the right, a mound with rocks on the left
      '<path class="rv-grass-far" d="M470 78c30-10 70-12 112-8 22 2 40 6 58 10v14H470z"/>' +
      bush(548, 56, 1.15, 'b3') + bush(600, 60, 0.95, 'b4') + bush(505, 66, 0.7, 'b5') +
      '<path class="rv-mound" d="M0 100V70c18-16 44-22 70-18 26 4 46 14 62 26H0z"/>' +
      '<path class="rv-soil" d="M54 78c20-4 46-2 74 6l8 6H40z"/>' +
      bush(30, 46, 1.2, 'b1') + bush(78, 52, 0.85, 'b2') +
      // the empty channel bed, with a faint current
      '<g clip-path="url(#' + id + '-c)">' +
      '<rect class="rv-bed" x="0" y="' + top + '" width="640" height="' + h + '"/>' +
      '<path class="rv-bed-wave rv-flow-slow" d="' + wave(top + 22, 4, 90, -180, 820, bot) + '"/>' +
      // the water, as far as the load has reached
      '<g clip-path="url(#' + id + '-w)">' +
      '<rect x="0" y="' + top + '" width="640" height="' + h + '" fill="url(#' + id + '-g)"/>' +
      '<path class="rv-swell rv-flow" d="' + wave(top + 8, 4, 120, -240, 880, bot) + '"/>' +
      '<g class="rv-glints rv-flow-fast"><path d="M40 92h26M150 104h18M250 90h30M380 102h22M470 93h28M560 106h18M660 92h26M770 104h18"/></g>' +
      '</g>' +
      '</g>' +
      // the channel rim, drawn before the dredger so its line runs under it (Chaste, D-102)
      '<rect class="rv-rim" x="' + RIVER_X + '" y="' + top + '" width="' + RIVER_W + '" height="' + h + '" rx="' + (h / 2) + '"/>' +
      // the dredger rides the front of the water (moved by level())
      '<g class="rv-ride"><g class="rv-boat">' +
      '<path class="rv-wake" d="M-58 2c10 3 20 3 30 0s20-3 30 0 20 3 30 0 14-2 22 0"/>' +
      '<g class="rv-lamps"><path d="M-42 -2V-30M-30 -2V-26"/><rect x="-45" y="-35" width="6" height="6" rx="1.5"/><rect x="-33" y="-31" width="6" height="6" rx="1.5"/></g>' +
      '<path class="rv-rail" d="M-50 -4V-13H-12M-38 -4V-13M-26 -4V-13"/>' +
      '<path class="rv-pontoon" d="M-52 -4H40Q47 -4 47 3V6Q47 13 40 13H-52Q-59 13 -59 6V3Q-59 -4 -52 -4Z"/>' +
      '<path class="rv-pontoon-shade" d="M-58 6H46Q45 13 40 13H-52Q-58 13 -58 6Z"/>' +
      '<path class="rv-deck" d="M-55 -1H44"/>' +
      '<circle class="rv-tyre" cx="-36" cy="4" r="5"/><circle class="rv-tyre" cx="20" cy="4" r="5"/>' +
      '<path class="rv-track" d="M-16 -4h44v-6h-44z"/><path class="rv-track-dots" d="M-12 -7h36"/>' +
      '<path class="rv-house" d="M-18 -10H30Q34 -10 34 -14V-22Q34 -26 30 -26H-14Q-18 -26 -18 -22Z"/>' +
      '<path class="rv-house-shade" d="M-18 -16H34V-14Q34 -10 30 -10H-18Z"/>' +
      '<path class="rv-cab" d="M-12 -26V-46Q-12 -49 -9 -49H4Q8 -49 10 -45L14 -26Z"/>' +
      '<path class="rv-glass" d="M-8 -29V-44H3Q5 -44 6 -42L9 -29Z"/>' +
      '<g class="rv-arm" style="transform-origin:24px -22px">' +
      '<path class="rv-boom" d="M22 -24L50 -52"/><path class="rv-boom-line" d="M22 -24L50 -52"/>' +
      '<g class="rv-stick-g" style="transform-origin:50px -52px"><path class="rv-boom" d="M50 -52L70 -14"/><path class="rv-boom-line" d="M50 -52L70 -14"/>' +
      '<path class="rv-bucket" d="M63 -16H78Q80 -6 72 2L64 6Q60 -4 63 -16Z"/>' +
      '<path class="rv-teeth" d="M64 6l-2 3M68 4l-1 3.5M72 2l0 3.5"/></g></g>' +
      '<g class="rv-ripples"><ellipse cx="72" cy="4" rx="8" ry="2.4"/><ellipse class="r2" cx="72" cy="4" rx="8" ry="2.4"/></g>' +
      '</g></g>' +
      // the water in front of the hull, so the pontoon sits in it
      '<g clip-path="url(#' + id + '-c)"><g clip-path="url(#' + id + '-w)">' +
      '<path class="rv-front rv-flow" d="' + wave(top + 17, 2.5, 60, -120, 760, bot) + '"/>' +
      '</g></g>' +
      // D-102: the lower half of the rim again, over the front water, so the
      // bottom edge stays crisp (the top edge stays behind the dredger)
      '<rect class="rv-rim" clip-path="url(#' + id + '-lo)" x="' + RIVER_X + '" y="' + top + '" width="' + RIVER_W + '" height="' + h + '" rx="' + (h / 2) + '"/>' +
      // rocks on the near end of the left bank, in front of the rim
      '<g class="rv-rocks"><ellipse cx="40" cy="74" rx="15" ry="10"/><ellipse cx="62" cy="78" rx="11" ry="7.5"/><ellipse cx="24" cy="80" rx="9" ry="6"/></g>' +
      '<g class="rv-rocks-light"><ellipse cx="36" cy="70" rx="7" ry="3.5"/><ellipse cx="59" cy="75" rx="5" ry="2.5"/></g>' +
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
    var covers = opts.splash || opts.arrival; // the welcome screen and the page-to-page cover (D-099)
    if (!covers) active.push(me);
    function forget() { var i = active.indexOf(me); if (i >= 0) active.splice(i, 1); }
    var box = document.createElement('div');
    // keep-motion (D-079): the loader keeps a calm version of its motion even
    // when the computer asks for less (see the reduced-motion rules in styles.css)
    box.className = 'loading-screen keep-motion' + (opts.compact ? ' compact' : '') + (opts.splash ? ' splash' : '') + (opts.arrival ? ' arrival' : '');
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
      side.insertAdjacentHTML('beforeend', riverFigure(made));
      side.appendChild(step);
      inner.appendChild(side);
    } else {
      inner.appendChild(title);
      inner.appendChild(step);
    }
    box.appendChild(inner);
    var fill = scene ? [inner.querySelector('.rv-reach'), inner.querySelector('.rv-ride')] : inner.querySelector('.ml-fill');
    // where the page opens from when he leaves: his round window, or the middle of the picture
    var disc = inner.querySelector(scene ? '.scene-pic' : '.ml-disc');
    var gone = false;
    var calm = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
    if (!scene) spin(inner.querySelector('svg'), function () { return gone; }, calm ? 12 : 24); // slower when the computer asks for less motion

    // a cover carried over from the page before starts where that one had got to
    // D-102: a picture loader starts with some water already in (never an
    // empty channel) and creeps on at once, so the dredger is never idle.
    var p = Math.min(0.9, Math.max(scene ? START : 0, opts.start || 0));
    var cap = scene ? p + (1 - p) * 0.35 : Math.max(0.15, p), timer = null, finished = false;
    function level(v) {
      if (!scene) { fill.style.transform = 'translateY(' + (SPAN * (1 - v)).toFixed(1) + 'px)'; return; }
      // the water flows to the right; the dredger rides just behind its front
      var reach = RIVER_MIN + (RIVER_W - RIVER_MIN) * v;
      fill[0].setAttribute('width', reach.toFixed(2));
      var x = Math.max(RIVER_X + 72, RIVER_X + reach - 100); // from START on, always the front
      fill[1].setAttribute('transform', 'translate(' + x.toFixed(2) + ' 81) scale(1.12)');
    }
    // p is where the load really is; the blue glides after it every frame
    // (D-075), so steps and the slow creep read as one smooth rise, never a jump.
    var shown = p;
    level(p); // start where we are, before the first frame
    if (window.requestAnimationFrame) {
      var last = null;
      var glide = function (t) {
        if (gone) return;
        var dt = last === null ? 16 : Math.min(64, t - last); last = t;
        shown += (p - shown) * (1 - Math.exp(-dt / (finished ? 80 : 160))); // closes most of the gap in about half a second, faster once everything is in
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
      if (splashUp && !covers) { showTimer = setTimeout(show, 150); return; }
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
      shown: function () { return shown; },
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
          }, opts.arrival ? 360 : 560); // a moment to see the water arrive (D-165: shorter between pages, which happens all day)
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
    if (arriving) { arriving.stop(); arriving = null; } // the welcome screen takes its place
    return cover(create(label, { splash: true, delay: 0, step: 'Getting things ready' }), 2200);
  }
  // A cover stays up at least min ms, keeps other loaders hidden behind it, and
  // opens the page once the page has released it and nothing else is loading.
  function cover(ld, MIN) {
    if (ld.el.parentNode !== document.body) document.body.appendChild(ld.el);
    splashUp = true;
    // The page's own entrances (the welcome eagle) wait behind the splash and play as it opens (D-082).
    document.documentElement.classList.add('splash-up');
    // D-120: a cover never hands over to a second loading screen. It waits for every
    // page loader behind it (a slow first answer from the back office can take 15 s or
    // more); MAX is only a safety net for a call that never answers.
    var t0 = Date.now(), MAX = 60000, released = false, gone = false;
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

  // ---------- the loading screen comes first (Chaste, 2026-12-13, D-099) ----------
  // A click on a panel, a menu item or a request link puts that page's loading
  // screen up straight away, before the browser even leaves this page. The next
  // page puts the same screen up before it draws anything (a line in <head> hides
  // the page until then), carries on from the same water level, and opens once
  // its data is in. So the page itself is never seen before its loading screen.
  var GO_KEY = 'fw_go';
  var PAGE_SCENE = { dashboard: 'dashboard', 'new': 'upload', requests: 'update', fund: 'update', users: 'people', approvals: 'roles', choices: 'choices' };
  function pageOf(href) {
    try {
      var u = new URL(href, location.href);
      if (u.origin !== location.origin || u.pathname.replace(/index\.html$/, '') !== location.pathname.replace(/index\.html$/, '')) return '';
      return u.searchParams.get('page') || '';
    } catch (e) { return ''; }
  }
  function goStore(v) { try { if (v) sessionStorage.setItem(GO_KEY, JSON.stringify(v)); else sessionStorage.removeItem(GO_KEY); } catch (e) {} }
  function goRead() { try { return JSON.parse(sessionStorage.getItem(GO_KEY) || 'null'); } catch (e) { return null; } }
  function label(scene) { return 'Opening ' + PICTURES[scene].page.toLowerCase(); }

  // D-165: the loading screen grows out of the place that was pressed, so the new page visibly comes from there: the middle
  // of the menu item, or the point on a big card or a row where the finger or mouse was. When the next page is ready
  // before the circle is full, it finishes the same circle (the line in index.html's head reads x, y and at).
  function pressedAt(a, e) {
    var r = a.getBoundingClientRect(), middle = e.detail === 0 || a.closest('.dock');
    return { x: Math.round(middle ? r.left + r.width / 2 : e.clientX), y: Math.round(middle ? r.top + r.height / 2 : e.clientY) };
  }
  function growFrom(box, x, y) {
    if (!box.animate || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) return;
    var b = box.getBoundingClientRect(), at = 'px at ' + (x - b.left) + 'px ' + (y - b.top) + 'px)';
    box.animate([{ clipPath: 'circle(0' + at }, { clipPath: 'circle(' + Math.ceil(Math.hypot(innerWidth, innerHeight)) + at }], { duration: 520, easing: 'cubic-bezier(0.4, 0, 0.2, 1)' });
  }

  var leaving = null, leavingGo = null;
  document.addEventListener('click', function (e) {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download') || a.getAttribute('aria-current') === 'page') return;
    var page = pageOf(a.href), scene = PAGE_SCENE[page];
    if (!scene || page === pageOf(location.href)) return; // the same page (filters, next page) has its own small loader
    var pressed = pressedAt(a, e);
    // wait one turn, so a page that handles the click itself (and cancels it) is left alone
    setTimeout(function () {
      if (e.defaultPrevented) return;
      leavingGo = Object.assign({ scene: scene, page: page, at: Date.now(), p: 0 }, pressed);
      goStore(leavingGo);
      if (leaving) leaving.stop(); // another place was pressed before the first one opened
      leaving = create(label(scene), { scene: scene, arrival: true, delay: 0 });
      document.body.appendChild(leaving.el);
      growFrom(leaving.el, pressed.x, pressed.y);
    }, 0);
  });
  // hand the water level over to the next page
  window.addEventListener('pagehide', function () { if (leaving && leavingGo) { leavingGo.p = leaving.shown(); goStore(leavingGo); } });
  // coming Back to this page from the browser's memory: take the cover away again
  window.addEventListener('pageshow', function (e) { if (e.persisted && leaving) { leaving.stop(); leaving = null; goStore(null); } });

  // On arrival: put the page's loading screen up at once, before the site draws the page.
  var arriving = null, cameWith = null;
  (function () {
    var g = goRead();
    goStore(null);
    var here = pageOf(location.href);
    if (g && Date.now() - g.at < 15000 && g.page === here && PICTURES[g.scene]) {
      arriving = create(label(g.scene), { scene: g.scene, arrival: true, delay: 0, start: g.p });
      document.body.appendChild(arriving.el); cameWith = { go: g, ld: arriving };
      // the same screen as a moment ago: its picture and words carry on from where they were, with no second entrance
      if (arriving.el.getAnimations) arriving.el.getAnimations({ subtree: true }).forEach(function (an) { an.currentTime = Date.now() - g.at; });
      else arriving.el.classList.add('carried');
    }
    document.documentElement.classList.remove('arriving');
  })();
  /** The site takes over the arrival cover (it releases it when its first answers are in). */
  function arrival() {
    if (!arriving) return null;
    var ld = arriving; arriving = null;
    return cover(ld, 600); // long enough to see the picture and the water rise (D-165: was 900)
  }

  /**
   * D-120: a page opened without a click (typed address, refresh, a new sign-in)
   * whose session still has to be checked. One cover with that page's picture
   * stands in for both the sign-in check and the page's own loading, instead of
   * one screen after the other. Fast answers (under 0.4 s) show nothing.
   */
  function hold(page) {
    if (arriving) return arrival();
    var scene = PAGE_SCENE[page] && PICTURES[PAGE_SCENE[page]] ? PAGE_SCENE[page] : '';
    var ld = create(scene ? label(scene) : 'Checking your sign-in', { scene: scene, arrival: true, delay: 400, step: 'Checking your sign-in' });
    return cover(ld, 0);
  }

  /** The page is about to load once more while its cover is still up (a newer version, D-187): the same cover carries on. */
  function again() {
    if (cameWith && cameWith.ld.el.isConnected) goStore({ scene: cameWith.go.scene, page: cameWith.go.page, at: cameWith.go.at, p: cameWith.ld.shown() });
  }

  window.FWLoader = { create: create, splash: splash, arrival: arrival, hold: hold, again: again };
})();
