/* The loading screen (D-051, redrawn in D-055).
 * An original mascot, a DPWH field engineer in an orange hard hat, stands in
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

  var FIGURE =
    '<svg class="mascot" viewBox="0 0 200 236" aria-hidden="true" focusable="false">' +
    '<defs><clipPath id="ml-body"><path d="' + BODY + '"/></clipPath></defs>' +
    '<ellipse class="ml-shadow" cx="100" cy="222" rx="46" ry="7"/>' +
    '<g class="ml-figure">' +
    // boots
    '<path class="ml-boot" d="M70 204c0-7 7-11 15-11s12 5 12 11v6H70z"/>' +
    '<path class="ml-boot" d="M103 204c0-6 4-11 12-11s15 4 15 11v6h-27z"/>' +
    // one rounded body: face colour on top, navy coverall below, both inside the same outline
    '<g clip-path="url(#ml-body)">' +
    '<rect class="ml-skin" x="30" y="40" width="140" height="170"/>' +
    '<path class="ml-coverall" d="M30 132c22 8 48 12 70 12s48-4 70-12v90H30z"/>' +
    '<path class="ml-vest" d="M30 150c22 6 48 9 70 9s48-3 70-9v8c-22 6-48 9-70 9s-48-3-70-9z"/>' +
    '<path class="ml-shade" d="M150 70c10 22 10 70-6 104 12-12 20-40 18-68-1-14-5-26-12-36z"/>' +
    '</g>' +
    '<path class="ml-outline" d="' + BODY + '"/>' +
    // face
    '<g class="ml-eyes"><ellipse cx="84" cy="96" rx="5" ry="6.5"/><ellipse cx="116" cy="96" rx="5" ry="6.5"/></g>' +
    '<circle class="ml-glint" cx="85.8" cy="93.6" r="1.7"/><circle class="ml-glint" cx="117.8" cy="93.6" r="1.7"/>' +
    '<ellipse class="ml-cheek" cx="74" cy="109" rx="6.5" ry="3.8"/><ellipse class="ml-cheek" cx="126" cy="109" rx="6.5" ry="3.8"/>' +
    '<path class="ml-smile" d="M93 110c3 4 11 4 14 0"/>' +
    // hard hat: dome, ridge, brim
    '<path class="ml-hat" d="M58 72c0-26 19-42 42-42s42 16 42 42z"/>' +
    '<path class="ml-hat-ridge" d="M100 32v38"/>' +
    '<rect class="ml-brim" x="50" y="68" width="100" height="10" rx="5"/>' +
    '</g>' +
    // the sheet, held in front, with the progress ring on it
    '<g class="ml-sheet">' +
    '<rect class="ml-paper" x="56" y="118" width="88" height="76" rx="5"/>' +
    '<path class="ml-fold" d="M130 118h9a5 5 0 0 1 5 5v9z"/>' +
    '<circle class="ml-ring-track" cx="100" cy="156" r="23"/>' +
    '<circle class="ml-ring" cx="100" cy="156" r="23" stroke-dasharray="' + RING.toFixed(2) + '" transform="rotate(-90 100 156)"/>' +
    '<circle class="ml-ring-dot" cx="100" cy="156" r="14"/>' +
    '<path class="ml-ring-icon" d="M94 162v-5M100 162v-11M106 162v-8"/>' +
    '</g>' +
    // hands, in front of the sheet's sides
    '<circle class="ml-hand" cx="57" cy="160" r="8.5"/>' +
    '<circle class="ml-hand" cx="143" cy="160" r="8.5"/>' +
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
