/* The loading screen (D-051, redrawn in D-055).
 * Chaste's eagle in a yellow hard hat (D-063) sits in the middle of the page,
 * in front of everything, inside a round progress ring that fills as the real
 * parts of the load finish. He blinks now and then. Under the
 * figure: a short title and the step being worked on. When everything has
 * arrived, the mascot steps back and the page opens outward from the centre.
 *
 * Honest progress: the ring only moves a full step when a real part of the
 * load finishes; while waiting it creeps toward the next step and never
 * closes until the data has arrived. No percent figure is shown.
 * Loads under 0.4 s show nothing, so it never flickers.
 * Reduced motion: no sway and no opening circle; the screen simply goes.
 */
(function () {
  'use strict';
  var R = 690;                      // radius of the ring around the eagle (image units)
  var RING = 2 * Math.PI * R;       // its circumference

  // Chaste's own eagle picture, yellow hard hat included (D-063), zoomed in on
  // his face like he is peeping through a round window. A second picture with
  // the eyes closed flashes in now and then (a blink). The progress ring goes
  // all the way round him, like a round loading button.
  var FIGURE =
    '<svg class="mascot" viewBox="-80 -80 1440 1440" aria-hidden="true" focusable="false">' +
    '<circle class="ml-disc" cx="640" cy="640" r="' + R + '"/>' +
    '<circle class="ml-ring-track" cx="640" cy="640" r="' + R + '"/>' +
    '<circle class="ml-ring" cx="640" cy="640" r="' + R + '" stroke-dasharray="' + RING.toFixed(1) + '" transform="rotate(-90 640 640)"/>' +
    // everything of him stays inside the ring; his face sits at its centre
    '<defs><clipPath id="ml-inside"><circle cx="640" cy="640" r="' + (R - 17) + '"/></clipPath></defs>' +
    '<g clip-path="url(#ml-inside)"><g class="ml-figure"><g transform="translate(640 620) scale(1.5) translate(-625 -400)">' +
    '<image href="eagle.webp" x="0" y="0" width="1254" height="1254"/>' +
    '<image class="ml-blink" href="eagle-blink.webp" x="0" y="0" width="1254" height="1254"/>' +
    '</g></g></g>' +
    '</svg>';

  // Loaders still working, and the welcome screen (splash) if it is up.
  // While the splash is up, other loaders stay hidden behind it, and the
  // splash waits for them to finish before it opens the page.
  var active = [];
  var splashUp = false;

  function create(label, opts) {
    opts = opts || {};
    var me = {};
    if (!opts.splash) active.push(me);
    function forget() { var i = active.indexOf(me); if (i >= 0) active.splice(i, 1); }
    var box = document.createElement('div');
    box.className = 'loading-screen' + (opts.compact ? ' compact' : '') + (opts.splash ? ' splash' : '');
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
    inner.innerHTML = FIGURE;
    var title = document.createElement('p');
    title.className = 'loading-title';
    title.textContent = label;
    var step = document.createElement('p');
    step.className = 'loading-step';
    step.textContent = opts.step || 'Getting things ready';
    inner.appendChild(title);
    inner.appendChild(step);
    box.appendChild(inner);
    var ring = inner.querySelector('.ml-ring');

    var p = 0, cap = 0.15, timer = null, finished = false;
    function paint() {
      ring.style.strokeDashoffset = (RING * (1 - p)).toFixed(2);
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
    function remove() { if (box.parentNode) box.parentNode.removeChild(box); }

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
       * Everything arrived: close the ring, then hand over. The promise resolves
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
                // The circle grows from the middle of the screen, wherever the page is scrolled.
                var r = target.getBoundingClientRect();
                target.style.setProperty('--ox', Math.round(innerWidth / 2 - r.left) + 'px');
                var ox = innerWidth / 2 - r.left, oy = Math.max(0, Math.min(r.height, innerHeight / 2 - r.top));
                target.style.setProperty('--oy', Math.round(oy) + 'px');
                // Just big enough to reach the farthest corner, so the whole opening is visible.
                target.style.setProperty('--or', Math.ceil(Math.hypot(Math.max(ox, r.width - ox), Math.max(oy, Math.min(r.height, innerHeight) - oy))) + 'px');
                target.classList.remove('open-from-centre');
                void target.offsetWidth; // restart the animation if it ran before
                target.classList.add('open-from-centre');
                setTimeout(function () { target.classList.remove('open-from-centre'); }, 700);
              }
              setTimeout(remove, still() ? 0 : 220);
            }, 0);
          }, 280); // a moment to see the ring close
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
   * browser tab. It stays at least a moment (so he can blink), and leaves when
   * the page says its first answers are in (release) and no other loader is
   * still working. Then the page opens from the centre.
   */
  function splash(label) {
    var ld = create(label, { splash: true, delay: 0, step: 'Getting things ready' });
    document.body.appendChild(ld.el);
    splashUp = true;
    var t0 = Date.now(), MIN = 1600, MAX = 12000, released = false, gone = false;
    function check() {
      if (gone) return;
      var waited = Date.now() - t0;
      if (waited > MAX || (released && waited >= MIN && !active.length)) {
        gone = true;
        ld.done(document.querySelector('main')).then(function () { splashUp = false; });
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
