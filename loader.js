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
  var BODY = 'M100 46c34 0 58 28 58 72 0 52-24 84-58 84s-58-32-58-84c0-44 24-72 58-72z';

  // A young Philippine eagle (an original drawing): fluffy round body, shaggy
  // crest poking out from under an orange hard hat, big blue-grey bill.
  var FIGURE =
    '<svg class="mascot" viewBox="0 0 200 236" aria-hidden="true" focusable="false">' +
    '<defs><clipPath id="ml-body"><path d="' + BODY + '"/></clipPath></defs>' +
    '<ellipse class="ml-shadow" cx="100" cy="222" rx="46" ry="7"/>' +
    '<g class="ml-figure">' +
    // shaggy crest: long pointed feathers fanning out behind the head
    '<path class="ml-crest" d="M62 84 L30 70 L52 66 L26 50 L54 54 L40 32 L66 46 L68 24 L82 42 L100 22 L118 42 L132 24 L134 46 L160 32 L146 54 L174 50 L148 66 L170 70 L138 84 Z"/>' +
    '<path class="ml-crest-line" d="M50 62l16 8M58 46l12 12M142 46l-12 12M150 62l-16 8"/>' +
    // feet with talons
    '<g class="ml-foot"><path d="M70 200h28v6c0 4-3 6-6 6h-2l-2 4-3-4h-2l-2 4-3-4h-2l-2 4-3-4c-3 0-3-3-3-6z"/>' +
    '<path d="M102 200h28v6c0 3 0 6-3 6l-3 4-2-4h-2l-3 4-2-4h-2l-3 4-2-4h-2c-3 0-6-2-6-6z"/></g>' +
    // one rounded body: brown feathers, pale face and chest
    '<g clip-path="url(#ml-body)">' +
    '<rect class="ml-feather" x="30" y="40" width="140" height="170"/>' +
    '<ellipse class="ml-face" cx="100" cy="102" rx="44" ry="38"/>' +
    '<ellipse class="ml-chest" cx="100" cy="176" rx="34" ry="34"/>' +
    '<path class="ml-shade" d="M150 70c10 22 10 70-6 104 12-12 20-40 18-68-1-14-5-26-12-36z"/>' +
    '</g>' +
    '<path class="ml-outline" d="' + BODY + '"/>' +
    // eyes: blue-grey iris, dark pupil, a soft brow
    '<path class="ml-brow" d="M70 84c6-4 13-4 19-1M130 84c-6-4-13-4-19-1"/>' +
    '<g class="ml-eyes"><circle class="ml-iris" cx="80" cy="95" r="8"/><circle class="ml-iris" cx="120" cy="95" r="8"/>' +
    '<circle class="ml-pupil" cx="81" cy="95" r="4.6"/><circle class="ml-pupil" cx="119" cy="95" r="4.6"/></g>' +
    '<circle class="ml-glint" cx="83" cy="92.5" r="1.8"/><circle class="ml-glint" cx="121" cy="92.5" r="1.8"/>' +
    '<ellipse class="ml-cheek" cx="66" cy="108" rx="6" ry="3.4"/><ellipse class="ml-cheek" cx="134" cy="108" rx="6" ry="3.4"/>' +
    // big arched bill with a hooked tip
    '<path class="ml-beak" d="M88 104c0-9 24-9 24 0 0 8-4 14-12 20-2-5-12-11-12-20z"/>' +
    '<path class="ml-beak-tip" d="M104 116c-1 3-2 5-4 8-1-2-3-4-5-6 3 0 6-1 9-2z"/>' +
    // hard hat: dome, ridge, brim
    '<path class="ml-hat" d="M58 72c0-26 19-42 42-42s42 16 42 42z"/>' +
    '<path class="ml-hat-ridge" d="M100 32v38"/>' +
    '<rect class="ml-brim" x="50" y="68" width="100" height="10" rx="5"/>' +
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
    // wings wrapped round the sheet's sides, feather tips in front
    '<path class="ml-hand" d="M46 132c-6 14-4 32 8 42 2-4 3-6 4-9 2 3 4 5 6 6 0-4 0-7-1-10 2 1 4 2 6 2-3-8-8-20-23-31z"/>' +
    '<path class="ml-hand" d="M154 132c6 14 4 32-8 42-2-4-3-6-4-9-2 3-4 5-6 6 0-4 0-7 1-10-2 1-4 2-6 2 3-8 8-20 23-31z"/>' +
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
