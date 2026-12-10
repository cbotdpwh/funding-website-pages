/* The loading screen (D-051, redrawn in D-055).
 * An original mascot, a young Philippine eagle in an orange hard hat (D-056), stands in
 * the middle of the page in front of everything, holding a sheet of paper.
 * On the sheet, a ring fills as the real parts of the load finish. Under the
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
  var RING = 2 * Math.PI * 23; // circumference of the progress ring (r = 23)
  var BODY = 'M100 50c32 0 56 28 56 70 0 50-24 82-56 82s-56-32-56-82c0-42 24-70 56-70z';

  // A young Philippine eagle (an original drawing, flat style with no outlines):
  // layered shaggy crest around an orange hard hat, big round eyes, a dark
  // hooked bill, brown wings holding the progress sheet, yellow feet.
  var FIGURE =
    '<svg class="mascot" viewBox="0 0 200 236" aria-hidden="true" focusable="false">' +
    '<ellipse class="ml-shadow" cx="100" cy="222" rx="48" ry="7"/>' +
    '<g class="ml-figure">' +
    // feet and claws
    '<g class="ml-foot"><path d="M70 196h26l3 14H67z"/><path d="M104 196h26l3 14h-32z"/></g>' +
    '<g class="ml-claw"><path d="M67 208l-3 8 6-4zM78 210l-1 8 5-6zM89 210l1 8 3-7zM101 208l-1 8 5-5zM113 210l0 8 4-7zM126 210l3 7 2-8z"/></g>' +
    // body: brown back, cream face and chest
    '<path class="ml-feather" d="' + BODY + '"/>' +
    // crest: three layers of pointed feather tufts
    '<path class="ml-crest-back" d="M82.6 122.1Q63.8 147.0 42.0 137.1Q55.5 118.4 74.3 83.0ZM72.8 113.1Q39.0 128.9 20.8 109.1Q45.5 97.0 84.9 70.8ZM68.9 98.5Q30.8 92.9 23.3 63.8Q51.4 67.4 99.5 66.9ZM71.8 84.9Q41.9 60.2 49.5 28.4Q71.8 46.1 113.1 69.8ZM124.2 78.4Q146.0 45.7 130.1 15.3Q113.5 39.1 80.4 73.8ZM130.3 91.0Q165.7 74.4 165.9 42.7Q139.5 54.5 93.0 67.7ZM130.3 105.0Q169.0 109.0 182.7 83.4Q154.2 79.9 107.0 67.7ZM123.5 118.4Q153.2 140.9 175.2 125.4Q153.5 108.3 120.4 74.5ZM112.9 124.8Q127.1 152.6 150.4 146.6Q140.2 125.8 127.9 87.7Z"/>' +
    '<path class="ml-crest" d="M75.5 113.2Q52.3 134.5 34.2 127.3Q51.1 111.2 76.6 81.2ZM71.2 98.9Q37.6 102.5 23.2 84.5Q47.9 81.4 88.1 71.7ZM74.1 85.2Q43.9 69.6 40.5 44.5Q63.0 55.6 101.9 69.2ZM82.4 75.2Q67.6 44.9 80.2 18.4Q91.4 40.4 114.3 72.9ZM123.8 81.7Q150.4 61.1 149.3 35.0Q129.4 49.8 94.2 69.8ZM128.7 94.8Q162.4 93.7 174.2 73.9Q149.3 74.3 108.1 70.3ZM126.8 108.7Q154.4 125.9 171.8 115.9Q151.6 102.8 120.1 77.4Z"/>' +
    '<path class="ml-crest-light" d="M69.1 92.9Q45.5 98.7 32.4 90.9Q49.6 86.5 77.0 76.8ZM85.0 70.5Q69.6 51.1 70.7 32.2Q82.1 46.3 102.6 66.8ZM122.8 76.5Q143.6 64.5 148.6 47.6Q133.2 56.3 107.2 67.5ZM131.1 94.0Q153.3 100.7 165.8 93.4Q149.6 88.3 123.7 77.6Z"/>' +
    '<path class="ml-face" d="M100 66c26 0 42 18 42 40 0 14-6 22-12 28l4 8-10-2c-6 4-14 6-24 6s-18-2-24-6l-10 2 4-8c-6-6-12-14-12-28 0-22 16-40 42-40z"/>' +
    '<path class="ml-chest" d="M70 140c8 6 18 8 30 8s22-2 30-8c8 16 8 40 0 56H70c-8-16-8-40 0-56z"/>' +
    // eyes: white, dark iris, glint; soft brows
    '<path class="ml-brow" d="M68 84c5-6 14-7 20-3M132 84c-5-6-14-7-20-3"/>' +
    '<circle class="ml-white" cx="80" cy="99" r="11"/><circle class="ml-white" cx="120" cy="99" r="11"/>' +
    '<g class="ml-eyes"><circle class="ml-iris" cx="82" cy="100" r="8"/><circle class="ml-iris" cx="118" cy="100" r="8"/></g>' +
    '<circle class="ml-glint" cx="85" cy="96.5" r="2.8"/><circle class="ml-glint" cx="121" cy="96.5" r="2.8"/>' +
    // open smiling mouth under a dark hooked bill
    '<path class="ml-mouth" d="M91 112c3 8 9 12 15 10 2-1 3-3 3-6z"/>' +
    '<path class="ml-tongue" d="M95 117c3 3 7 4 10 3-1-3-6-5-10-3z"/>' +
    '<path class="ml-beak" d="M87 106c0-10 26-12 28-1 1 7-1 14-6 20 0-5-2-8-6-9-6-1-12-2-16-10z"/>' +
    '<path class="ml-beak-shine" d="M93 102c4-3 11-4 15-2"/>' +
    // hard hat: dome, ridge, brim
    '<path class="ml-hat" d="M60 68c0-24 18-38 40-38s40 14 40 38z"/>' +
    '<path class="ml-hat-ridge" d="M100 32v34"/>' +
    '<rect class="ml-brim" x="52" y="64" width="96" height="10" rx="5"/>' +
    // wings behind the sheet
    '<path class="ml-wing" d="M48 116c-12 18-14 44-4 62l14-6c-2-20 0-40 6-54z"/>' +
    '<path class="ml-wing" d="M152 116c12 18 14 44 4 62l-14-6c2-20 0-40-6-54z"/>' +
    '</g>' +
    // the sheet, held in front, with the progress ring on it
    '<g class="ml-sheet">' +
    '<rect class="ml-paper" x="56" y="124" width="88" height="72" rx="5"/>' +
    '<path class="ml-fold" d="M130 124h9a5 5 0 0 1 5 5v9z"/>' +
    '<circle class="ml-ring-track" cx="100" cy="160" r="23"/>' +
    '<circle class="ml-ring" cx="100" cy="160" r="23" stroke-dasharray="' + RING.toFixed(2) + '" transform="rotate(-90 100 160)"/>' +
    '<circle class="ml-ring-dot" cx="100" cy="160" r="14"/>' +
    '<path class="ml-ring-icon" d="M94 166v-5M100 166v-11M106 166v-8"/>' +
    '</g>' +
    // wing tips in front of the sheet's sides, layered feathers
    '<g class="ml-hand"><path class="ml-wing" d="M44 140c-2 14 2 30 12 38 2-3 3-6 3-9 3 2 6 3 9 3-1-3-2-6-4-8 3 0 6 0 8-1-6-10-14-18-28-23z"/>' +
    '<path class="ml-wing-dark" d="M48 156c2 8 6 14 11 17 0-3 0-5-1-7-4-3-7-6-10-10z"/></g>' +
    '<g class="ml-hand"><path class="ml-wing" d="M156 140c2 14-2 30-12 38-2-3-3-6-3-9-3 2-6 3-9 3 1-3 2-6 4-8-3 0-6 0-8-1 6-10 14-18 28-23z"/>' +
    '<path class="ml-wing-dark" d="M152 156c-2 8-6 14-11 17 0-3 0-5 1-7 4-3 7-6 10-10z"/></g>' +
    '</svg>';

  function create(label, opts) {
    opts = opts || {};
    var box = document.createElement('div');
    box.className = 'loading-screen' + (opts.compact ? ' compact' : '');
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
    var showTimer = setTimeout(function () {
      if (finished) return;
      // Sit just under the site header, so the seal and menu stay in view.
      var head = document.querySelector('body > header');
      if (!opts.compact && head) box.style.top = Math.max(0, head.getBoundingClientRect().bottom) + 'px';
      box.hidden = false;
    }, opts.delay === undefined ? 400 : opts.delay);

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
        finished = true;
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
        finished = true;
        clearInterval(timer); clearTimeout(showTimer);
        remove();
      }
    };
  }

  window.FWLoader = { create: create };
})();
