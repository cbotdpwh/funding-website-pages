/* The dredging progress bar (D-051).
 * A cutter suction dredger works the riverbed; the spoils travel along its
 * floating pipeline to the bank and pile up as the progress bar.
 *
 * Honest progress: the bar only moves a full step when a real part of the
 * load finishes; while waiting it creeps toward the next step and never
 * reaches the end until the data has arrived. No percent figure is shown.
 * Loads that finish in under 0.4 s show nothing, so it never flickers.
 * With reduced motion the drawing stands still and the bar simply fills.
 */
(function () {
  'use strict';
  var NS = 'http://www.w3.org/2000/svg';
  var DRAWING =
    '<svg class="dredge-art" viewBox="0 0 360 140" aria-hidden="true" focusable="false">' +
    // left bank and the river
    '<path class="dl-river" d="M44 62 H360 V104 H96 Q60 100 44 62 Z"/>' +
    '<path class="dl-bank" d="M0 46 H22 L44 62"/>' +
    '<path class="dl-water" d="M44 62 H360"/>' +
    '<path class="dl-water faint" d="M60 68 H150 M196 68 H262"/>' +
    // riverbed with silt the cutter is loosening
    '<path class="dl-bed" d="M44 62 Q60 100 96 104 H360"/>' +
    '<g class="dl-silt"><circle cx="300" cy="101" r="1.6"/><circle cx="318" cy="100" r="1.4"/><circle cx="332" cy="102" r="1.8"/><circle cx="276" cy="102" r="1.3"/><circle cx="350" cy="101" r="1.5"/></g>' +
    // spuds (the two posts that pin the dredger in place)
    '<path class="dl-line" d="M176 18 V100 M186 24 V96"/>' +
    // hull floating on the water line
    '<path class="dl-hull" d="M168 52 H300 L292 68 H176 Z"/>' +
    // cabin with windows
    '<rect class="dl-cabin" x="226" y="28" width="44" height="24" rx="2"/>' +
    '<path class="dl-line thin" d="M232 34 h10 v7 h-10 z M248 34 h10 v7 h-10 z"/>' +
    // the worker on deck, hard hat in DPWH orange, hand on the winch lever
    '<circle class="dl-line" cx="206" cy="39" r="3.4"/>' +
    '<path class="dl-hat" d="M202 38 a4.2 4.2 0 0 1 8.4 0 h1.6 h-11.6 z"/>' +
    '<path class="dl-line" d="M206 43 V50 M206 45 L212 48 M206 50 L203 52 M206 50 L209 52"/>' +
    '<path class="dl-line" d="M212 48 L215 44"/>' +
    // A-frame and the ladder reaching down to the cutter head
    '<path class="dl-line" d="M292 52 L306 28 L314 52"/>' +
    '<path class="dl-line thin" d="M306 28 L340 90"/>' +
    '<path class="dl-ladder" d="M296 58 L342 98"/>' +
    '<g class="dl-cutter"><circle cx="344" cy="100" r="6.5"/><path d="M344 93.5 V106.5 M337.5 100 H350.5 M339.4 95.4 L348.6 104.6 M348.6 95.4 L339.4 104.6"/></g>' +
    // floating discharge pipeline on its floats, then down the bank
    '<path class="dl-pipe" d="M168 58 H46 Q30 58 26 72 L14 112"/>' +
    '<path class="dl-flow" d="M168 58 H46 Q30 58 26 72 L14 112"/>' +
    '<g class="dl-floats"><ellipse cx="150" cy="62" rx="5" ry="2.4"/><ellipse cx="120" cy="62" rx="5" ry="2.4"/><ellipse cx="90" cy="62" rx="5" ry="2.4"/><ellipse cx="60" cy="62" rx="5" ry="2.4"/></g>' +
    // the progress bar: a spoil bank, with the shore pipe extending along it
    '<rect class="dl-track" x="10" y="120" width="340" height="12" rx="6"/>' +
    '<rect class="dl-fill" x="10" y="120" width="340" height="12" rx="6"/>' +
    '<rect class="dl-shore" x="10" y="112" width="340" height="3" rx="1.5"/>' +
    '<g class="dl-tip"><path class="dl-nozzle" d="M7 110 h6 l-1 6 h-4 z"/><circle class="dl-clod" cx="10" cy="119" r="2.2"/><circle class="dl-clod two" cx="11.5" cy="119" r="1.7"/></g>' +
    '<defs><pattern id="dl-spoil" width="9" height="12" patternUnits="userSpaceOnUse">' +
    '<rect width="9" height="12" fill="var(--dpwh-orange-soft)"/><circle cx="3" cy="8" r="2.2" fill="var(--spoil-mid)"/><circle cx="7" cy="4" r="2.2" fill="var(--spoil-light)"/><circle cx="7.5" cy="10" r="1.5" fill="var(--spoil-deep)"/>' +
    '</pattern></defs>' +
    '</svg>';

  function create(label, opts) {
    opts = opts || {};
    var box = document.createElement('div');
    box.className = 'dredge' + (opts.compact ? ' compact' : '');
    box.setAttribute('role', 'progressbar');
    box.setAttribute('aria-label', label);
    box.setAttribute('aria-valuemin', '0');
    box.setAttribute('aria-valuemax', '100');
    box.setAttribute('aria-valuenow', '0');
    box.innerHTML = DRAWING;
    var text = document.createElement('p');
    text.className = 'dredge-text';
    text.textContent = label;
    box.appendChild(text);

    var p = 0, cap = 0.15, timer = null, finished = false;
    function paint() {
      box.style.setProperty('--p', p.toFixed(4));
      box.setAttribute('aria-valuenow', String(Math.round(p * 100)));
    }
    // Creep toward the next step while waiting, slowing as it gets close.
    function tick() { if (p < cap) { p += (cap - p) * 0.06; paint(); } }
    timer = setInterval(tick, 120);
    paint();
    // Fast loads show nothing at all.
    box.hidden = true;
    var showTimer = setTimeout(function () { if (!finished) box.hidden = false; }, opts.delay === undefined ? 400 : opts.delay);

    return {
      el: box,
      /** A real part of the load finished: share = how far along (0 to 1). */
      step: function (share, words) {
        p = Math.max(p, Math.min(share, 0.95));
        cap = Math.min(0.95, p + (1 - p) * 0.6);
        if (words) { text.textContent = words; box.setAttribute('aria-valuetext', words); }
        paint();
      },
      /** Everything arrived: finish the bar, then remove it. */
      done: function () {
        finished = true;
        clearInterval(timer); clearTimeout(showTimer);
        if (box.hidden) { if (box.parentNode) box.parentNode.removeChild(box); return Promise.resolve(); }
        p = 1; paint();
        box.classList.add('finished');
        return new Promise(function (resolve) {
          setTimeout(function () { if (box.parentNode) box.parentNode.removeChild(box); resolve(); }, 260);
        });
      },
      /** Stop without finishing (an error is about to be shown). */
      stop: function () {
        finished = true;
        clearInterval(timer); clearTimeout(showTimer);
        if (box.parentNode) box.parentNode.removeChild(box);
      }
    };
  }

  window.FWLoader = { create: create };
})();
