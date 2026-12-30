(function () {
  'use strict';
  if (!window.FWMotion) return; // motion.js did not arrive: index.html then says so, with a Reload button
  var TOKEN_KEY = 'fw_id_token';
  var SESSION_KEY = 'fw_session';
  var DASH_KEY = 'fw_dashboard2'; // a new name whenever the dashboard's answer changes shape, so a copy saved before is never drawn
  var HOME_KEY = 'fw_home_figures';
  var LIST_KEY = 'fw_requests'; // the last few request pages seen, so going back shows them at once
  var CLIENT_KEY = 'fw_client_id';
  var HELLO_KEY = 'fw_hello'; // set once the eagle has welcomed this tab
  var LIST_AT_KEY = 'fw_list_at'; // the list as it was last seen (search, filters, page), for "All requests" on a request
  var FLASH_KEY = 'fw_flash'; // a confirmation to show on the next page (after a save that opens another page)
  var NEWER_KEY = 'fw_newer'; // what a page that loads a newer version of the site by itself leaves for the next one (D-187)
  var ROTATE_KEY = 'fw_tip_rotate'; // set once the "turn your phone sideways" tip was dismissed
  var PAGES = ['home', 'dashboard', 'new', 'requests', 'fund', 'signin', 'request', 'approvals', 'users', 'choices', 'simulate'];
  var q = new URLSearchParams(location.search);
  var BOOT = {
    page: PAGES.indexOf(q.get('page')) >= 0 ? q.get('page') : 'dashboard',
    // No page in the address: the site picks one by role (D-072, D-082): members get their front page,
    // people signed in without a role get Request access, everyone else the welcome page.
    auto: PAGES.indexOf(q.get('page')) < 0,
    status: q.get('status') === 'all' ? 'all' : 'pending',
    // D-132: the Approvals page holds role requests and change requests (kind=changes)
    kind: q.get('kind') === 'changes' ? 'changes' : 'roles',
    focusId: /^\d{1,9}$/.test(q.get('id') || '') ? Number(q.get('id')) : null,
    // D-168: the part of a request page that is open (part=evaluation, part=history); none = status and documents
    part: ['evaluation', 'history'].indexOf(q.get('part')) >= 0 ? q.get('part') : 'work',
    baseUrl: location.pathname,
    // People page filters (D-105): role and access live in the web address; active people by default.
    people: {
      role: ['OWNER', 'ADMIN', 'USER'].indexOf(q.get('role')) >= 0 ? q.get('role') : '',
      access: ['inactive', 'all'].indexOf(q.get('access')) >= 0 ? q.get('access') : 'active'
    },
    // Requests list state lives in the web address, so a filtered view can be shared or bookmarked.
    list: {
      search: (q.get('q') || '').slice(0, 80),
      status: /^\d{1,3}$/.test(q.get('st') || '') ? q.get('st') : '',
      purpose: /^\d{1,3}$/.test(q.get('pu') || '') ? q.get('pu') : '',
      sort: ['id', 'received', 'total', 'status', 'missing', 'project', 'purpose', 'waiting'].indexOf(q.get('sort')) >= 0 ? q.get('sort') : 'id',
      dir: q.get('dir') === 'asc' ? 'asc' : 'desc',
      page: /^\d{1,5}$/.test(q.get('pg') || '') ? Number(q.get('pg')) : 1
    },
    // Dashboard filters (D-080), also in the web address: fund source, region, purpose, equipment.
    dash: {
      // each may hold several ticked values joined by commas (D-101)
      fs: /^(all|\d{1,3}(,\d{1,3}){0,29})$/.test(q.get('fs') || '') ? q.get('fs') : '',
      rg: /^[A-Za-z0-9 -]{1,20}(,[A-Za-z0-9 -]{1,20}){0,29}$/.test(q.get('rg') || '') ? q.get('rg') : '',
      pu: /^\d{1,3}(,\d{1,3}){0,29}$/.test(q.get('dpu') || '') ? q.get('dpu') : '',
      eq: /^\d{1,6}(,\d{1,6}){0,99}$/.test(q.get('eq') || '') ? q.get('eq') : ''
    },
    clientId: ''
  };
  BOOT.clientId = store('browser', CLIENT_KEY) || '';
  var state = { session: null };

  // ---------- helpers ----------
  // Browser storage can be switched off, and then even naming it fails; every read and write is guarded.
  // where: 'tab' (gone when the tab closes) or 'browser' (stays).
  function store(where, key, value) {
    try {
      var area = where === 'browser' ? window.localStorage : window.sessionStorage;
      if (value === undefined) return area.getItem(key);
      if (value === null) area.removeItem(key); else area.setItem(key, value);
    } catch (e) {}
    return null;
  }
  // Without it the site still shows the dashboard, but a sign-in cannot be kept from page to page (D-192).
  function keepsSignIn() { var k = 'fw_try'; store('tab', k, '1'); var ok = store('tab', k) === '1'; store('tab', k, null); return ok; }
  // Something on this page is the person's own work (typed, chosen, being saved or read): the page is not loaded again by itself (D-187).
  function mine() { state.inHand = true; if (state.stay) state.stay(); }
  function isMember(s) { return !!(s && s.signedIn && s.userId && (s.role === 'OWNER' || s.role === 'ADMIN' || s.role === 'USER')); }
  function isNewcomer(s) { return !!(s && s.signedIn && !isMember(s) && !isAdmin(s)); }
  // Members open their front page, people without a role the access request, and
  // anyone not signed in the welcome page with the sign-in button (D-082).
  function landing(s) { return isMember(s) || isAdmin(s) ? 'home' : isNewcomer(s) ? 'request' : 'signin'; }
  function isAdmin(s) { return !!(s && s.signedIn && (s.role === 'OWNER' || s.role === 'ADMIN')); }
  function roleLabel(r) { return { OWNER: 'Owner', ADMIN: 'Admin', USER: 'User', GUEST: 'Guest' }[r] || r; }
  // A number the way people write it: 4612500.50, 4,612,500.50, ₱ 1 500. null when empty, NaN when it cannot be read with
  // certainty: a comma or a space counts only between groups of three digits (D-192; the back office has the same rule, typedNumber_).
  function typedNumber(v) {
    if (typeof v === 'number') return v;
    var t = grouped(String(v === null || v === undefined ? '' : v).replace(/\s+/g, ' ').trim().replace(/^[\u2212\u2013]/, '-').replace(/^(-?)\s*(\u20b1|PHP|P)?\s*/i, '$1'));
    if (t === '') return null;
    return /^-?(\d{1,3}([ ,]\d{3})+|\d+)(\.\d*)?$/.test(t) ? Number(t.replace(/[ ,]/g, '')) : NaN;
  }
  function grouped(t) { return t.replace(/\s*([.,])\s*/g, '$1'); } // a space beside a comma or a point says nothing
  // An amount in pesos, or NaN: at most 2 decimals and 12 digits before the point.
  function typedPesos(v) {
    var n = typedNumber(v), cents = /\. ?(\d*) ?$/.exec(String(v === null || v === undefined ? '' : v).replace(/\s+/g, ' '));
    return n !== null && Math.abs(Math.round(n * 100) / 100) < 1e12 && (typeof v === 'number' || !cents || cents[1].length <= 2) ? n : n === null ? null : NaN;
  }
  var AMOUNT_HOW = 'Write it like 1,250,000.50: a dot before the centavos, and commas or spaces only between groups of three.';
  // The date in Manila now, not when the page was opened; never before the back office's own date, in case this computer's clock is behind (D-192).
  function today() { var here = new Date(Date.now() + 288e5).toISOString().slice(0, 10); return state.day && state.day > here ? state.day : here; }
  function fmt(n) { return Number(n || 0).toLocaleString('en-PH'); }
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function el(tag, attrs, text) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) { n.setAttribute(k, attrs[k]); });
    if (text !== undefined && text !== null) n.textContent = String(text);
    return n;
  }
  function url(page, extra) {
    var q = '?page=' + encodeURIComponent(page);
    Object.keys(extra || {}).forEach(function (k) { q += '&' + k + '=' + encodeURIComponent(extra[k]); });
    return BOOT.baseUrl + q;
  }
  // D-127: the tab keeps the site pass (or, on pages opened before, the Google token). Kept per
  // tab on purpose: closing the tab ends it there, which suits shared office computers.
  function token() { return store('tab', TOKEN_KEY) || ''; }
  function setToken(t) {
    store('tab', TOKEN_KEY, t || null);
    store('tab', SESSION_KEY, null); // a new or cleared token means the saved session is stale
    store('tab', DASH_KEY, null); store('tab', HOME_KEY, null);
    store('tab', LIST_KEY, null); store('tab', LIST_AT_KEY, null);
  }
  function niceError(err) {
    var m = String((err && err.message) || err || 'Something went wrong.');
    return m.replace(/^(Exception|Error):\s*/, '').replace(/^(AUTH|DENIED|INPUT|CONFIG|DATA|SAVE|AI):\s*/, '');
  }
  // A server message shown on its own line reads as a sentence.
  function sentence(err) {
    var m = niceError(err);
    return m.charAt(0).toUpperCase() + m.slice(1);
  }
  // A save or a reading that failed, said where the person pressed. When the sign-in ended meanwhile, the page stays as it is and
  // the sign-in comes to it (D-192). words: something else to say than the message itself.
  function tell(msg, err, words) {
    msg.textContent = words || sentence(err); msg.classList.add('error');
    if (isAuthError(err)) signInHere(msg, err);
  }
  // Only the back office's own word at the start counts: a message that repeats somebody's remark may hold "AUTH:" too (D-192).
  function isAuthError(err) { return /^((Exception|Error):\s*)*AUTH:/.test(String((err && err.message) || err)); }
  // D-127: saves carry a once-key, so sending one again after its answer was lost never saves it twice.
  var ONCE_ACTIONS = ['saveRequest', 'evaluate', 'saveAllotment', 'saveSaa', 'checklistUpload', 'optionalUpload', 'programUpload', 'decide', 'updateUser', 'requestRole', 'addChoice', 'setChoiceStatus', 'changeTotal', 'askChange', 'decideChange', 'editRemarks', 'refreshAnswers'];
  // Long work: when it ends while the person is on another tab, this tab's title says so.
  var LONG_ACTIONS = ONCE_ACTIONS.concat(['readProgram', 'readUnitPrices', 'readRequest']);
  var NO_RETRY = ['uploadStart', 'uploadChunk', 'signOut', 'simStart', 'simSeed', 'simStep', 'simFinish'];
  function onceKey() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    var b = new Uint8Array(16); crypto.getRandomValues(b); b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
    var h = Array.prototype.map.call(b, function (x) { return (x + 256).toString(16).slice(1); }).join('');
    return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
  }
  var titleBefore = null; // the page's own title while a mark is shown
  function markDone(ok) {
    if (!document.hidden) return;
    if (titleBefore === null) titleBefore = document.title;
    document.title = (ok ? '\u2713 Done: ' : '! Needs a look: ') + titleBefore;
  }
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && titleBefore !== null) { document.title = titleBefore; titleBefore = null; }
  });
  // A page in the background, or a dropped connection, can lose an answer: wait until the page
  // is in front again, then ask once more (readings are kept by the back office, saves have a once-key).
  function whenVisible() {
    return new Promise(function (res) {
      if (!document.hidden) { setTimeout(res, 1500); return; }
      var on = function () { if (!document.hidden) { document.removeEventListener('visibilitychange', on); setTimeout(res, 800); } };
      document.addEventListener('visibilitychange', on);
    });
  }
  // How long an answer may take. The back office stops its own work after 6 minutes; a page is read in seconds (D-192).
  var WAIT_MS = 60000, WAIT_LONG_MS = 390000;
  // No answer that can be read. again: worth asking once more at once.
  function noAnswer(text, again) { var e = new Error(text); e.noAnswer = true; e.lost = again; return e; }
  // D-192: the same save pressed again after its answer was lost carries the same once-key, so the first answer comes back
  // and nothing is saved twice. A save with something else in it is another save. Kept as a short mark, not the file itself, for
  // every such save by itself. It ends with an answer that says "saved", or when the page has read the list or the request afresh:
  // then the person sees what is there, and the same press is a new wish (removed, restored, removed again). A sign-in that ended does not end it.
  var unanswered = {}, asks = 0; // 'action mark' -> { once, at }
  var FRESH_LOOK = ['fund', 'listUsers', 'listApprovals', 'listChanges', 'listChoices'];
  function saveMark(args) {
    var t = JSON.stringify(args), a = 5381, b = 52711;
    for (var i = 0; i < t.length; i++) { var c = t.charCodeAt(i); a = (a * 33 ^ c) >>> 0; b = (b * 31 + c) >>> 0; }
    return t.length + ':' + a + ':' + b;
  }
  // Every call goes to the Apps Script back office as a plain POST (no
  // preflight), with the site pass (or Google sign-in token) so the server knows who asks.
  function call(action) { return callAs('', action, Array.prototype.slice.call(arguments, 1)); }
  // pass: a sign-in to try for this one question, before the page takes it over (signedInHere).
  function callAs(pass, action, args) {
    if (!window.FW_CONFIG || !FW_CONFIG.apiUrl) return Promise.reject(new Error('CONFIG: the back-office address is missing in config.js.'));
    var once = ONCE_ACTIONS.indexOf(action) >= 0, long = LONG_ACTIONS.indexOf(action) >= 0 || NO_RETRY.indexOf(action) >= 0;
    if (long) mine(); // a save, an upload or a reading
    var req = { action: action, idToken: '', args: args }, mark = once ? action + ' ' + saveMark(args) : '';
    if (once) req.once = unanswered[mark] ? unanswered[mark].once : onceKey();
    var at = ++asks; // a look counts only when it was asked for after the answer got lost
    function lost() { unanswered[mark] = { once: req.once, at: ++asks }; }
    var send = function () {
      req.idToken = pass || token();
      var stop = window.AbortController ? new AbortController() : null, late = false;
      var clock = setTimeout(function () { late = true; if (stop) stop.abort(); }, long || action === 'fileData' ? WAIT_LONG_MS : WAIT_MS);
      return fetch(FW_CONFIG.apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        signal: stop ? stop.signal : undefined,
        body: JSON.stringify(req)
      }).then(function (r) {
        if (!r.ok) throw noAnswer('Could not reach the back office (' + r.status + '). Try again in a moment.', r.status >= 500);
        return r.text();
      }).then(function (t) {
        // Google sometimes answers with a web page of its own instead of the back office's answer.
        try { return JSON.parse(t); } catch (x) { throw noAnswer('The back office gave no proper answer. Try again in a moment.', true); }
      }).catch(function (e) {
        if (e && e.noAnswer) throw e;
        throw late ? noAnswer('The back office takes too long to answer. Try again in a moment.', false)
          : noAnswer('Could not reach the back office. Check the connection and try again.', true);
      }).then(function (j) { clearTimeout(clock); return j; }, function (e) { clearTimeout(clock); throw e; });
    };
    if (once || action === 'uploadStart' || action === 'uploadChunk') inWork(1);
    var out = send().catch(function (e) {
      if (once && e && e.noAnswer) lost();
      if (!e || !e.lost || NO_RETRY.indexOf(action) >= 0) throw e;
      return whenVisible().then(send);
    }).then(function (j) {
      if (!j || !j.ok) {
        var no = new Error((j && j.error) || 'Something went wrong.');
        no.pass = req.idToken; no.unsure = !!unanswered[mark];
        throw no;
      }
      delete unanswered[mark];
      if (FRESH_LOOK.indexOf(action) >= 0) Object.keys(unanswered).forEach(function (k) { if (unanswered[k].at < at) delete unanswered[k]; });
      return j.data;
    }, function (e) {
      if (once && e.noAnswer) {
        lost();
        var why = e; e = new Error('No answer came back, so it is not sure yet that this was saved. Check the connection, then press the button again without changing anything: it is never saved twice.');
        e.noAnswer = true; e.why = why.message;
      }
      throw e;
    });
    if (once || action === 'uploadStart' || action === 'uploadChunk') { var off = function () { inWork(-1); }; out.then(off, off); }
    if (LONG_ACTIONS.indexOf(action) >= 0) out.then(function () { markDone(true); }, function () { markDone(false); });
    return out;
  }

  // ---------- leaving with work in hand (D-192) ----------
  // Like a colleague at the door: "you left your form on the desk". It asks only when something typed here is not saved yet, or a
  // save is still on its way. Links of the site are asked about in our own words; closing the tab, Back and reload in the browser's.
  var working = 0;
  function inWork(n) { working += n; }
  // The words of the button pressed last, so that a sign-in that ended can name it ("press “Save the request” once more"). Choosing a file or
  // from a list is no button.
  ['pointerdown', 'keydown', 'click', 'change'].forEach(function (t) {
    document.addEventListener(t, function (e) {
      if (t === 'change') { if (e.target.matches('select, input[type=file]')) state.pressed = ''; return; }
      var b = (t !== 'keydown' || e.key === ' ' || e.key === 'Enter') && e.target.closest && e.target.closest('button');
      if (b && !b.closest('.sign-here')) state.pressed = ($('.btn-word', b) || b).textContent.replace(/\s+/g, ' ').trim();
    }, true);
  });
  // Words or a file are work; one list, date or tick alone is not, two are.
  function typedIn(box, one) {
    return $all('input, select, textarea', box).reduce(function (n, i) {
      if (i.type === 'file') return n + (i.files && i.files.length ? 2 : 0);
      if (i.type === 'checkbox' || i.type === 'radio') return n + (i.checked !== i.defaultChecked ? 1 : 0);
      if (i.tagName === 'SELECT') return n + (i.value && !(i.options[i.selectedIndex] || {}).defaultSelected ? 1 : 0);
      return n + (i.value.trim() && i.value !== i.defaultValue ? (i.type === 'date' ? 1 : 2) : 0);
    }, 0) > (one ? 0 : 1);
  }
  function typedHere() { return $all('#main [data-typed]').some(function (box) { return !box.closest('.leaving') && typedIn(box); }); }
  function leaveWords() {
    return state.free ? '' : working > 0 ? 'Something is still being saved. If you leave now, you will not see whether it worked. Leave this page?'
      : typedHere() ? 'What you filled in on this page is not saved yet. Leave this page and lose it?' : '';
  }
  // Leaving on purpose after a save, or to a page this page opens itself.
  function goTo(address) { state.free = true; location.href = address; }
  function guardLeaving() {
    ['input', 'change'].forEach(function (t) {
      document.addEventListener(t, function (e) {
        var box = e.target.closest && !e.target.closest('.toolbar, .pick, .dash-filters, .choice-filter, [data-page="simulate"]') && e.target.closest('.allot-editor, #main .confirm, #main form');
        if (box) box.setAttribute('data-typed', '');
      }, true);
    });
    window.addEventListener('click', function (e) {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || !e.target.closest) return;
      var a = e.target.closest('a[href]'), out = e.target.closest('#signout');
      if (!out) {
        if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download') || !/^https?:/.test(a.href)) return;
        if (a.closest('.part-tabs') || a.href.split('#')[0] === location.href.split('#')[0]) return; // a tab of this same page
      }
      var words = leaveWords();
      if (!words) return;
      if (window.confirm(words)) { state.free = true; setTimeout(function () { state.free = false; }, 1500); return; } // asked once, not again by the browser
      e.preventDefault(); e.stopImmediatePropagation();
    }, true);
    window.addEventListener('beforeunload', function (e) { if (leaveWords()) { e.preventDefault(); e.returnValue = ''; } });
  }

  // ---------- shell ----------
  // Typed values are kept in capitals (D-083): a field marked "caps" turns what
  // you type into capitals as you type, and the server saves it that way too.
  function capsField(e) {
    var t = e.target;
    if (!t || !t.classList || !t.classList.contains('caps') || e.isComposing) return;
    var up = t.value.toUpperCase();
    if (up === t.value) return;
    var a = t.selectionStart, b = t.selectionEnd;
    t.value = up;
    try { t.setSelectionRange(a, b); } catch (x) {}
  }
  document.addEventListener('input', capsField);
  document.addEventListener('compositionend', capsField); // typing with an input method ends without an input event in some browsers
  // "More" in the phone's menu (D-162): opens the admin pages above the bar. A choice, Escape or a tap elsewhere closes it.
  function wireMore() {
    var btn = $('.dock .more-btn'), box = btn && btn.closest('.more');
    if (!btn) return; // a browser may still hold the page from before "More"
    var open = function (on) { btn.setAttribute('aria-expanded', String(on)); };
    btn.addEventListener('click', function () { open(btn.getAttribute('aria-expanded') !== 'true'); });
    document.addEventListener('click', function (e) { if (!btn.contains(e.target)) open(false); });
    box.addEventListener('focusout', function (e) { if (e.relatedTarget && !box.contains(e.relatedTarget)) open(false); });
    box.addEventListener('keydown', function (e) { if (e.key === 'Escape' && btn.getAttribute('aria-expanded') === 'true') { open(false); btn.focus(); } });
  }
  function wireNav() {
    wireMore();
    $all('[data-nav]').forEach(function (a) { a.setAttribute('href', url(a.getAttribute('data-nav'))); });
    $all('[data-home]').forEach(function (a) { a.setAttribute('href', BOOT.baseUrl); }); // the seal: your own landing page
    showPage(BOOT.page);
    $('#signout').addEventListener('click', function () {
      // Ends the site pass on the server too (D-127); keepalive lets it go out although the page moves on.
      if (token() && window.FW_CONFIG && FW_CONFIG.apiUrl) {
        try {
          fetch(FW_CONFIG.apiUrl, { method: 'POST', keepalive: true, headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify({ action: 'signOut', idToken: token(), args: [] }) }).catch(function () {});
        } catch (e) { /* the pass still ends with the tab */ }
      }
      setToken('');
      if (window.google && google.accounts && google.accounts.id) google.accounts.id.disableAutoSelect();
      goTo(url('signin'));
    });
  }

  // Shows one page and marks it in the floating menu. The menu is hidden on
  // the front page, which has its own big buttons (D-072).
  function showPage(p) {
    BOOT.page = p;
    $all('[data-page]').forEach(function (sec) { sec.hidden = sec.getAttribute('data-page') !== p; });
    document.body.setAttribute('data-view', p);
    var here = p === 'fund' ? 'requests' : p; // a request's own page sits under Requests
    $all('.dock a[data-nav]').forEach(function (a) {
      if (a.getAttribute('data-nav') === here) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    // On phones the admin pages sit behind "More" (D-162), so "More" is marked while you are on one of them.
    var more = $('.dock .more-btn');
    if (more && $('.dock .more-list a[aria-current]')) more.setAttribute('aria-current', 'true'); else if (more) more.removeAttribute('aria-current');
    FWMotion.placeDock();
  }

  function paintAccount() {
    var s = state.session;
    var signedIn = s && s.signedIn;
    $('#who').textContent = signedIn ? s.email : 'Guest';
    var chip = $('#role');
    chip.hidden = !signedIn;
    chip.textContent = signedIn ? roleLabel(s.role) : '';
    $('#signout').hidden = !signedIn;
    $('#signin-link').hidden = !!signedIn;
    $all('[data-admin-only]').forEach(function (n) { n.hidden = !isAdmin(s); });
    $all('[data-member-only]').forEach(function (n) { n.hidden = !isMember(s); });
    $all('[data-newcomer-only]').forEach(function (n) { n.hidden = !isNewcomer(s); });
    $all('[data-guest-only]').forEach(function (n) { n.hidden = !!(s && s.signedIn); });
    FWMotion.placeDock(); // the places shown may have changed (D-165)
  }

  // ---------- Google sign-in ----------
  var gsiReady = null;
  // The sign-in client id arrives with the first session answer, then is kept in the browser.
  var gotClientId;
  var clientIdReady = new Promise(function (r) { gotClientId = r; });
  if (BOOT.clientId) gotClientId();
  function loadGsi() {
    if (gsiReady) return gsiReady;
    gsiReady = clientIdReady.then(function () { return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client';
      s.async = true;
      if (window.google && google.accounts && google.accounts.id) { s = null; } // already here (or the preview's stand-in)
      var ready = function () {
        if (!BOOT.clientId) { reject(new Error('Sign-in is not set up yet: OAUTH_CLIENT_ID is missing in Script Properties.')); return; }
        google.accounts.id.initialize({
          client_id: BOOT.clientId,
          callback: function (resp) { onCredential(resp.credential); },
          auto_select: true,
          cancel_on_tap_outside: true,
          use_fedcm_for_prompt: true
        });
        resolve();
      };
      if (!s) { ready(); return; }
      s.onload = ready;
      s.onerror = function () { reject(new Error('Could not reach Google sign-in. Check the connection and reload.')); };
      document.head.appendChild(s);
    }); });
    return gsiReady;
  }

  function signInPanel(container, why, welcome) {
    container.textContent = '';
    container.appendChild(document.importNode($(welcome ? '#tpl-signin-welcome' : '#tpl-signin').content, true));
    if (why) $('[data-why]', container).textContent = why;
    var msg = $('[data-msg]', container);
    if (!keepsSignIn()) { // blocked in the browser's settings: signing in would end with the next page
      msg.textContent = 'This browser blocks site data for this site, and a sign-in needs it. Allow site data (cookies) for this site in the browser’s settings, then reload the page. The dashboard works without it.';
      msg.classList.add('error');
      return;
    }
    loadGsi().then(function () {
      // On the welcome page the button is a pill like the site's own buttons, so it sits in the card naturally.
      google.accounts.id.renderButton($('[data-gsi]', container), welcome
        ? { theme: 'outline', size: 'large', text: 'signin_with', shape: 'pill', logo_alignment: 'left', width: Math.max(200, Math.min(360, Math.floor($('[data-gsi]', container).getBoundingClientRect().width) || 360)) }
        : { theme: 'outline', size: 'large', text: 'signin_with', shape: 'rectangular' });
    }).catch(function (e) { msg.textContent = e.message; msg.classList.add('error'); });
  }

  // The sign-in ended while something was being filled in (D-192): the page stays, and the sign-in button comes to the place where
  // the person pressed. Only the same person goes on here; the form is not somebody else's.
  // o: what failed when it was not a save (why), and what to do afterwards when it is not the button pressed last (then).
  function signInHere(msg, err, o) {
    var was = state.session || {}, old = $('.sign-here'), unsure = !!(err && err.unsure);
    var then = (o && o.then) || (state.pressed ? 'press “' + state.pressed + '” once more' : 'do it once more');
    if (err && err.pass !== undefined && token() && token() !== err.pass) { // signed in again while this answer was on its way
      msg.textContent = 'You are signed in again. Now ' + then + '.'; msg.classList.remove('error');
      return;
    }
    setToken('');
    if (old) old.remove();
    msg.textContent = 'Your sign-in ended, ' + (unsure ? 'and it is still not sure that this was saved.' : 'so ' + ((o && o.why) || 'nothing was saved') + '.')
      + ' What you filled in is still here: sign in again as ' + (was.email || 'the same person') + ', then ' + then
      + (unsure ? ' without changing anything: it is never saved twice.' : '.');
    var box = el('div', { 'class': 'sign-here' }), place = box.appendChild(el('div', { 'data-gsi': '' }));
    msg.parentNode.insertBefore(box, msg.nextSibling);
    state.again = { email: was.email || '', msg: msg, box: box, then: then };
    loadGsi().then(function () {
      google.accounts.id.renderButton(place, { theme: 'outline', size: 'large', text: 'signin_with', shape: 'rectangular' });
    }).catch(function (e) { msg.textContent = e.message; });
    // The words and the button both in view, not half under the phone's menu.
    var dock = $('.dock'), foot = dock && dock.getBoundingClientRect(), low = foot && foot.height && foot.top > innerHeight / 2 ? foot.top : innerHeight;
    if (msg.getBoundingClientRect().top < 70 || box.getBoundingClientRect().bottom > low - 8) box.scrollIntoView({ block: 'center', behavior: stillMotion() ? 'auto' : 'smooth' });
  }
  // The new sign-in is only tried first. The page takes it over once it is known to be the same person's: until then every button
  // here is still signed out, so the form cannot be sent under another name (D-192).
  function signedInHere(cred, a) {
    a.msg.classList.remove('error'); a.msg.textContent = 'Signing you in…';
    callAs(cred, 'session', []).then(function (s) {
      delete s.clientId;
      if (!s.signedIn) throw new Error('Google did not confirm the sign-in. Try again.');
      if (!a.email) throw new Error('It is not known who filled in this page, so it cannot be saved from here. Copy what you typed, then reload the page.');
      if (String(s.email).toLowerCase() !== a.email.toLowerCase()) throw new Error('That is the account ' + s.email + '. This page was filled in by ' + a.email + ', so sign in with that account to save it.');
      setToken(s.siteToken || cred);
      delete s.siteToken;
      var now = state.again || a; // pressed again meanwhile: the sign-in moved with it
      state.session = s; state.again = null;
      store('tab', SESSION_KEY, JSON.stringify(s));
      $all('.sign-here').forEach(function (b) { b.remove(); });
      [a, now].forEach(function (x) { x.msg.classList.remove('error'); x.msg.textContent = 'You are signed in again. Now ' + x.then + '.'; });
      if (!a.msg.isConnected && !now.msg.isConnected) toast('You are signed in again.'); // the form it stood in is closed
    }).catch(function (e) { a.msg.textContent = sentence(e); a.msg.classList.add('error'); if (!a.msg.isConnected) toast(sentence(e)); });
  }

  // After Google sign-in, find out the role first, then open that person's landing page.
  function onCredential(cred) {
    // Somebody worked on this page: only that person goes on here, also when the sign-in button is gone again (its form was closed).
    var was = state.session;
    if (state.again || (was && was.signedIn)) { signedInHere(cred, state.again || { email: was.email || '', msg: el('p'), then: '' }); return; }
    var msg = $('[data-msg]');
    if (msg) { msg.classList.remove('error'); msg.textContent = 'Signing you in…'; }
    callAs(cred, 'session', []).then(function (s) {
      delete s.clientId;
      if (!s.signedIn) throw new Error('Google did not confirm the sign-in. Try again.');
      setToken(s.siteToken || cred); // from now on the site pass, not the one-hour Google token (D-127)
      delete s.siteToken;
      store('tab', SESSION_KEY, JSON.stringify(s));
      // Signed in from a page's own sign-in panel (a shared link, the drill page): stay on that page.
      // From the welcome page, or without a role yet: go to the landing page for the role.
      var stay = BOOT.page !== 'signin' && !BOOT.auto && isMember(s);
      goTo(stay ? location.pathname + location.search : url(landing(s)));
    }).catch(function (e) {
      if (msg) { msg.textContent = sentence(e); msg.classList.add('error'); }
    });
  }

  // ---------- pages ----------
  function renderSignin() {
    var panel = $('[data-signin-panel]');
    if (state.session.signedIn) {
      panel.textContent = '';
      var s = state.session;
      panel.appendChild(el('p', { 'class': 'welcome-who' }, 'You are signed in as ' + s.email + (s.role && s.role !== 'GUEST' ? ', with the ' + roleLabel(s.role).toLowerCase() + ' role.' : '.')));
      var a = el('div', { 'class': 'actions' });
      var land = landing(s);
      a.appendChild(el('a', { 'class': 'btn primary', href: url(land) }, land === 'home' ? 'Open your front page' : land === 'request' ? 'Request access' : 'Open the dashboard'));
      panel.appendChild(a);
      return;
    }
    signInPanel(panel, null, true);
  }

  function renderRequest() {
    var body = $('#request-body');
    var s = state.session;
    body.textContent = '';
    if (!s.signedIn) {
      var p = el('div', { 'class': 'panel' }); body.appendChild(p);
      signInPanel(p, 'Sign in first, so the request is tied to your Google account.');
      return;
    }
    if (s.inactive) { body.appendChild(el('p', { 'class': 'notice error' }, 'This account was removed, so it cannot ask for a role. Ask an admin to restore it.')); return; }
    if (s.pending) {
      var w = el('div', { 'class': 'panel' });
      w.appendChild(el('h2', {}, 'Request #' + s.pending.approvalId + ' is waiting'));
      w.appendChild(el('p', {}, 'You asked for the ' + roleLabel(s.pending.requestedRole).toLowerCase() + ' role. An admin will review it; reload this page later to see the result.'));
      body.appendChild(w); return;
    }
    if (s.denied && s.denied.days > 0) { // D-192: said here, not only after the whole form is filled in and sent
      var dn = el('div', { 'class': 'panel' });
      deniedCard(dn, s.denied, 'h2');
      body.appendChild(dn); return;
    }
    if (isAdmin(s)) { body.appendChild(el('p', { 'class': 'notice' }, 'You already have the ' + roleLabel(s.role).toLowerCase() + ' role, so there is nothing to request.')); return; }

    if (s.denied) deniedCard(body.appendChild(el('div', { 'class': 'notice' })), s.denied);
    body.appendChild(document.importNode($('#tpl-request-form').content, true));
    var form = $('form', body);
    var known = !!s.userId;
    if (known) {
      $('[data-names]', form).hidden = true;
      form.insertBefore(el('p', {}, 'Requesting as ' + [s.givenName, s.middleName, s.familyName].filter(Boolean).join(' ') + ' (' + roleLabel(s.role).toLowerCase() + ').'), form.firstChild);
    } else {
      $('#f-last', form).value = (s.familyName || '').toUpperCase();
      $('#f-first', form).value = (s.givenName || '').toUpperCase();
    }
    if (s.role === 'USER') {
      $('input[value="3"]', form).closest('.choice').remove();
      $('input[value="2"]', form).checked = true;
    }
    var msg = $('[data-msg]', form);
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      msg.textContent = ''; msg.classList.remove('error');
      var bad = null;
      if (!known) {
        [['f-last', 'h-last', true], ['f-first', 'h-first', true], ['f-middle', 'h-middle', false]].forEach(function (f) {
          var input = $('#' + f[0], form), help = $('#' + f[1], form), v = input.value.trim();
          var up = v.toUpperCase();
          var ok = (!v && !f[2]) || (/^[A-Za-zÀ-ÖØ-öø-ÿŸÑñ][A-Za-zÀ-ÖØ-öø-ÿŸÑñ .'-]{0,59}$/.test(v) && up.length <= 60);
          input.setAttribute('aria-invalid', ok ? 'false' : 'true');
          input.setAttribute('aria-describedby', f[1]);
          help.textContent = ok ? '' : (v ? 'Use letters, spaces, dots, dashes or apostrophes.' : 'Required.');
          help.classList.toggle('error', !ok);
          if (!ok && !bad) bad = input;
        });
      }
      if (bad) { bad.focus(); return; }
      var btn = $('button[type="submit"]', form);
      var bar = FWMotion.progress(btn, 'Sending…'); // D-164: the button is its own progress bar
      call('requestRole', {
        lastName: known ? '' : $('#f-last', form).value,
        firstName: known ? '' : $('#f-first', form).value,
        middleName: known ? '' : $('#f-middle', form).value,
        requestedRoleId: Number($('input[name="role"]:checked', form).value)
      }).then(function (r) { return bar.done('Sent').then(function () { return r; }); }).then(function (r) {
        body.textContent = '';
        var ok = el('div', { 'class': 'panel' });
        ok.appendChild(el('h2', {}, 'Request #' + r.approvalId + ' sent'));
        ok.appendChild(el('p', {}, (r.adminsEmailed === false ? 'It waits on the admins’ Approvals page. No email could be sent to them today, so tell one of them if it is urgent.' : 'Every active admin has been emailed.') + ' You keep the access you have until one of them approves.'));
        store('tab', SESSION_KEY, null);
        body.appendChild(ok);
        ok.setAttribute('tabindex', '-1'); ok.focus();
      }).catch(function (e) {
        bar.fail();
        tell(msg, e);
      });
    });
  }

  function renderApprovals() {
    var body = $('#approvals-body');
    var s = state.session;
    body.textContent = '';
    if (!s.signedIn) {
      var p = el('div', { 'class': 'panel' }); body.appendChild(p);
      signInPanel(p, 'Sign in with Google to review requests. Opening this page from an email does not approve anything.');
      return;
    }
    if (!isAdmin(s)) {
      body.appendChild(el('p', { 'class': 'notice' }, 'Only an admin can review role requests and change requests. You are signed in as ' + roleLabel(s.role).toLowerCase() + '.'));
      return;
    }
    // D-132: two kinds of approvals on one page, each with Waiting and All. D-165: a tab changes only the list under it.
    var kinds = approvalTabs('tabs', 'Kind of approval', [['roles', 'Role requests'], ['changes', 'Change requests']]);
    var tabs = approvalTabs('tabs tabs-sub', 'Filter requests', [['pending', 'Waiting'], ['all', 'All requests']]);
    var holder = el('div', { 'aria-live': 'polite' });
    var line = el('div', { 'class': 'tab-line' }); // D-170: one line on computers, two on phones
    line.appendChild(kinds); line.appendChild(tabs);
    body.appendChild(line); body.appendChild(holder);
    var markKinds = null, markTabs = null;
    function mark() {
      $all('a', kinds).forEach(function (a) {
        var k = a.getAttribute('data-tab'), extra = { kind: k };
        if (BOOT.status === 'all') extra.status = 'all';
        a.setAttribute('href', url('approvals', extra));
        if (BOOT.kind === k) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
      });
      $all('a', tabs).forEach(function (a) {
        var st = a.getAttribute('data-tab');
        a.setAttribute('href', url('approvals', { kind: BOOT.kind, status: st }));
        if (BOOT.status === st) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
      });
      if (markKinds) { markKinds(); markTabs(); } else { markKinds = FWMotion.tabs(kinds); markTabs = FWMotion.tabs(tabs); }
    }
    // dir: which way the new list comes in: 1 from the right, -1 from the left, 0 on the first showing
    function open(dir) {
      mark();
      holder.textContent = ''; // the list before this one is taken off the page, so a late answer for it changes nothing
      var region = el('div', { 'aria-busy': 'true', 'class': 'list-region' });
      holder.appendChild(region);
      if (dir) FWMotion.move(region, [{ opacity: 0, transform: 'translateX(' + dir * 20 + 'px)' }, { opacity: 1, transform: 'none' }], { duration: 280, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' });
      if (BOOT.kind === 'changes') loadChanges(region, { small: !!dir }); else loadLedger(region, { small: !!dir });
    }
    function go(kind, status) {
      var place = function (k, st) { return (k === 'changes' ? 2 : 0) + (st === 'all' ? 1 : 0); };
      var dir = place(kind, status) > place(BOOT.kind, BOOT.status) ? 1 : -1;
      BOOT.kind = kind; BOOT.status = status; BOOT.focusId = null;
      open(dir);
    }
    body.onclick = function (e) {
      var a = e.target.closest('.tabs a');
      if (!a || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      if (a.hasAttribute('aria-current')) return;
      var isKind = kinds.contains(a), t = a.getAttribute('data-tab');
      try { history.pushState(null, '', a.href); } catch (x) { /* the list still changes */ }
      go(isKind ? t : BOOT.kind, isKind ? BOOT.status : t);
    };
    window.onpopstate = function () { // Back and Forward between tabs
      if (BOOT.page !== 'approvals' || !holder.isConnected) return;
      var now = new URLSearchParams(location.search);
      go(now.get('kind') === 'changes' ? 'changes' : 'roles', now.get('status') === 'all' ? 'all' : 'pending');
    };
    open(0);
  }
  function approvalTabs(cls, label, list) {
    var nav = el('nav', { 'class': cls, 'aria-label': label });
    list.forEach(function (t) { nav.appendChild(el('a', { 'data-tab': t[0] }, t[1])); });
    return nav;
  }

  // ---------- change requests (D-132) ----------
  var CH_COLS = ['No.', 'Request', 'Change', 'Reason for asking', 'Asked by', 'Status', 'Action']; // the other reason, why it was denied, stands under Action (D-195)
  function changesShell() {
    var table = el('table', { 'class': 'ledger changes slips' });
    table.appendChild(el('caption', { 'class': 'visually-hidden' }, BOOT.status === 'all' ? 'All change requests' : 'Change requests waiting for a decision'));
    var tr = el('tr');
    CH_COLS.forEach(function (c) { tr.appendChild(el('th', { scope: 'col' }, c)); });
    var thead = el('thead'); thead.appendChild(tr); table.appendChild(thead);
    table.appendChild(el('tbody'));
    return table;
  }
  // D-166: how a list is fetched. The first time: grey rows and the page's loading screen (small = the small loader inside the
  // list, after a tab). again: after a decision the list stays where it is, dimmed, until the fresh one is in.
  function listWait(region, shell, cols, label, scene, o) {
    region.setAttribute('aria-busy', 'true');
    if (o.again) { FWMotion.hush(region, true); return { done: function () { return Promise.resolve(); }, stop: function () {} }; }
    region.textContent = '';
    var table = shell();
    for (var i = 0; i < 3; i++) {
      var tr = el('tr', { 'class': 'skeleton', 'aria-hidden': 'true' });
      cols.forEach(function (c) { var x = cell(c); x.v.appendChild(el('span')); x.v.style.width = '100%'; tr.appendChild(x.td); });
      $('tbody', table).appendChild(tr);
    }
    var ld = loaderIn(region, label, o.small ? { compact: true, delay: 300 } : { scene: scene });
    region.appendChild(table);
    return ld;
  }
  function listReady(region) { region.setAttribute('aria-busy', 'false'); FWMotion.hush(region, false); }
  function changeValue(r, v) { return r.say ? r.say(v) : v === '' || v === null || v === undefined ? '(empty)' : r.money ? peso(Number(v)) : v; }
  // D-192: said above a list that was fetched again: somebody else was first, or the link of an email is about something already decided.
  function sayOnTop(region, text, link) {
    var note = el('p', { 'class': 'notice warn', role: 'alert', tabindex: '-1' }, text + (link ? ' ' : ''));
    if (link) note.appendChild(link);
    region.insertBefore(note, region.firstChild);
    note.focus({ preventScroll: true });
  }
  function sayDecided(region, res, id, what, extra) { // the row the address asks for is not in the list
    if (!BOOT.focusId || res.rows.some(function (r) { return r[id] === BOOT.focusId; })) return;
    var no = BOOT.focusId; BOOT.focusId = null;
    if (BOOT.status === 'all') sayOnTop(region, what + ' #' + no + ' was not found.');
    else sayOnTop(region, what + ' #' + no + ' is not waiting any more.', el('a', { href: url('approvals', Object.assign({ status: 'all', id: no }, extra)) }, 'See what was decided'));
  }
  function loadChanges(region, o) {
    o = o || {};
    var ld = listWait(region, changesShell, CH_COLS, 'Loading change requests', 'roles', o);
    call('listChanges', BOOT.status).then(function (res) {
      return ld.done().then(function () { return res; });
    }).then(function (res) {
      listReady(region);
      FWMotion.redraw(region, function () { drawChanges(region, res, o.again && !o.old); });
      if (o.old) sayOnTop(region, o.old); else if (!o.again && res.ready !== false) sayDecided(region, res, 'changeId', 'Change request', { kind: 'changes' });
      var f = $('tr.focus', region);
      if (f && !o.again) f.scrollIntoView({ block: 'center' });
    }).catch(function (e) {
      ld.stop();
      listReady(region);
      if (isAuthError(e)) { setToken(''); start(); return; }
      errorBox(region, 'change requests', e, function () { loadChanges(region); });
    });
  }
  function drawChanges(region, res, focusAfter) {
    region.textContent = '';
    if (res.ready === false) {
      region.appendChild(emptyBox('inbox', 'Change requests are not set up yet', 'This sheet has no MODIFICATIONS_APPROVAL_LOG tab yet. Role requests work as before.'));
      return;
    }
    if (!res.rows.length) {
      var empty = BOOT.status === 'all'
        ? emptyBox('inbox', 'No change requests yet', 'They appear here when someone asks to change a detail of a request, such as its purpose or amount.')
        : emptyBox('check', 'Nothing is waiting', 'Every change request has been decided. Past decisions are under All requests.');
      if (BOOT.status !== 'all') empty.appendChild(el('a', { 'class': 'btn', href: url('approvals', { kind: 'changes', status: 'all' }) }, 'See all change requests'));
      region.appendChild(empty);
      if (focusAfter) { var l = $('a', empty); if (l) l.focus(); }
      return;
    }
    var t = changesShell();
    res.rows.forEach(function (r) { r.canWhy = res.whyReady; $('tbody', t).appendChild(changeRow(r, region)); });
    tableRoles(t);
    var wrap = el('div', { 'class': 'table-scroll', tabindex: '0', role: 'region', 'aria-label': 'Change requests, table, scrolls sideways' });
    wrap.appendChild(t);
    region.appendChild(wrap);
    // after a decision, keyboard focus goes to the next change waiting, not back to the top of the page
    if (focusAfter) { var nb = $('.ledger.changes button.go', region) || wrap; nb.focus({ preventScroll: true }); }
  }
  function changeRow(r, region) {
    var tr = el('tr', r.changeId === BOOT.focusId ? { 'class': 'focus' } : {});
    tr.setAttribute('data-row', 'c' + r.changeId);
    var c;
    c = cell('No.', 'num'); c.v.textContent = '#' + r.changeId; tr.appendChild(c.td);
    c = cell('Request'); c.v.appendChild(el('a', { href: url('fund', { id: r.fundId }) }, 'Request #' + r.fundId)); tr.appendChild(c.td);
    c = cell('Change');
    c.v.appendChild(el('span', { 'class': 'ch-label' }, r.label));
    c.v.appendChild(changeMove(r, r.from, r.to));
    // D-143: a status request can carry a fund source change with it; both are decided together.
    if (r.to && r.sourceTo) {
      c.v.appendChild(el('span', { 'class': 'ch-label' }, 'Fund source'));
      c.v.appendChild(changeMove(r, r.sourceFrom, r.sourceTo));
    }
    if (r.field === 'fund_status' && r.status === 'Pending' && !r.closing && r.evaluated !== null && r.evaluated !== undefined) c.v.appendChild(el('span', { 'class': 'sub' }, 'Evaluated amount ' + peso(r.evaluated)));
    if (r.over && r.status === 'Pending') c.v.appendChild(el('span', { 'class': 'sub warn-text' }, 'Puts ' + (r.overSource || 'the fund source') + ' ' + peso(r.over) + ' over its total allotment'));
    if (r.closing && r.status === 'Pending') c.v.appendChild(el('span', { 'class': 'sub warn-text' }, 'Closes the request for good'));
    if (r.field === 'fund_purpose' && r.status === 'Pending' && r.checklistFiles) {
      c.v.appendChild(el('span', { 'class': 'sub warn-text' }, fmt(r.checklistFiles) + (r.checklistFiles === 1 ? ' checklist file' : ' checklist files') + ' will be deleted from the request'));
    }
    tr.appendChild(c.td);
    c = cell('Reason for asking'); c.v.textContent = r.reason || 'No reason given'; if (!r.reason) c.v.classList.add('muted'); tr.appendChild(c.td);
    c = cell('Asked by'); c.v.appendChild(el('span', {}, r.askedBy)); c.v.appendChild(el('span', { 'class': 'sub' }, r.requested)); tr.appendChild(c.td);
    c = cell('Status'); c.v.appendChild(statusChip(r.status));
    if (r.decided) c.v.appendChild(el('span', { 'class': 'sub' }, r.decidedBy + ', ' + r.decided));
    tr.appendChild(c.td);
    c = cell('Action');
    if (r.status !== 'Pending') decidedNote(c.v, r);
    else if (r.isOwn) c.v.appendChild(el('span', { 'class': 'sub' }, 'Your request: another admin or the owner decides'));
    else changeButtons(c.v, r, region);
    tr.appendChild(c.td);
    return tr;
  }
  function changeMove(r, from, to) {
    var move = el('span', { 'class': 'ch-move' });
    move.appendChild(el('span', { 'class': 'ch-from' }, changeValue(r, from)));
    move.appendChild(el('span', { 'aria-hidden': 'true' }, ' → '));
    move.appendChild(el('span', { 'class': 'visually-hidden' }, ' to '));
    move.appendChild(el('span', { 'class': 'ch-to' }, changeValue(r, to)));
    return move;
  }
  function changeButtons(cellEl, r, region) {
    cellEl.textContent = '';
    var wrap = el('div', { 'class': 'actions' });
    [['APPROVE', 'Approve'], ['DENY', 'Deny']].forEach(function (d) {
      var b = el('button', { type: 'button', 'class': 'btn ' + (d[0] === 'APPROVE' ? 'go' : 'stop'), 'aria-label': d[1] + ' change #' + r.changeId + ' to request #' + r.fundId }, d[1]);
      b.addEventListener('click', function () { changeConfirm(cellEl, r, d[0], region); });
      wrap.appendChild(b);
    });
    cellEl.appendChild(wrap);
  }
  function changeConfirm(cellEl, r, decision, region) {
    $all('.ledger .confirm [data-cancel]').forEach(function (b) { b.click(); });
    var box = el('div', { 'class': 'confirm' });
    var what = (/^[A-Z]{2}/.test(r.label) ? r.label : r.label.toLowerCase()) + ' of request #' + r.fundId; // "SAA control number" keeps its capitals
    var target = r.to ? changeValue(r, r.to) : changeValue(r, r.sourceTo);
    if (r.to && r.sourceTo) target += ' and its fund source to ' + r.sourceTo;
    var q = decision === 'APPROVE' ? 'Change the ' + what + ' to ' + target + '?' : 'Deny the change to the ' + what + '?';
    box.appendChild(el('p', { id: 'cq-' + r.changeId }, q));
    var closingApprove = decision === 'APPROVE' && r.closing;
    if (closingApprove) {
      // D-145: a closed request stays closed; only the owner can reopen it.
      var parts = ['Request #' + r.fundId + ' closes for good.'];
      if (r.evaluated !== null && r.evaluated !== undefined) parts.push('Its evaluated amount of ' + peso(r.evaluated) + ' stops counting as allotted.');
      if (r.saa) parts.push('It keeps SAA number ' + r.saa + ' as history.');
      parts.push('Only the owner can reopen it.');
      box.appendChild(el('p', { 'class': 'help warn-text', id: 'cw-' + r.changeId }, parts.join(' ')));
    }
    if (decision === 'APPROVE' && r.field === 'fund_purpose') {
      box.appendChild(el('p', { 'class': 'help warn-text', id: 'cw-' + r.changeId }, (r.checklistFiles
        ? (r.checklistFiles === 1 ? 'The one file' : 'All ' + fmt(r.checklistFiles) + ' files') + ' uploaded in its checklist will be deleted. '
        : '') + 'The checklist starts again with the new purpose’s documents, all MISSING.'));
    }
    if (decision === 'APPROVE' && r.over) box.appendChild(el('p', { 'class': 'help warn-text', id: 'cw-' + r.changeId }, 'This puts ' + (r.overSource || 'the fund source') + ' ' + peso(r.over) + ' over its total allotment.'));
    var warned = decision === 'APPROVE' && (r.field === 'fund_purpose' || r.closing || r.over);
    var why = decision === 'DENY' ? whyBox(box, r, 'c' + r.changeId, 'Kept in the request’s history and sent to ' + r.askedBy + ' by email.') : null;
    // D-163: closing a request for good, or deleting its checklist files, is held; any other decision is one press.
    var careful = closingApprove || (decision === 'APPROVE' && r.field === 'fund_purpose' && r.checklistFiles > 0);
    confirmButtons(box, {
      yes: careful ? 'Hold to approve' : decision === 'APPROVE' ? 'Yes, approve' : 'Yes, deny', careful: careful, plain: 'Yes, approve',
      ids: 'cq-' + r.changeId + (warned ? ' cw-' + r.changeId : ''),
      busy: decision === 'APPROVE' ? 'Approving…' : 'Denying…', done: decision === 'APPROVE' ? 'Approved' : 'Denied',
      cancel: function () { swapIn(cellEl, function () { changeButtons(cellEl, r, region); }); focusStill($('button', cellEl)); },
      send: function () { return why ? call('decideChange', r.changeId, decision, why.value) : call('decideChange', r.changeId, decision); },
      after: function (res) {
        store('tab', DASH_KEY, null); store('tab', HOME_KEY, null); store('tab', LIST_KEY, null);
        var extra = res && res.notMoved && res.notMoved.length ? ' ' + res.notMoved.length + ' file(s) could not be moved in Drive; they are off the request all the same.' : '';
        toast('Change #' + r.changeId + (decision === 'APPROVE' ? ' approved. Request #' + r.fundId + ' is updated.' : ' denied.') + ' Saved and logged.' + extra + overNote(res) + askerNote(res) + uploaderNote(res));
        loadChanges(region, { again: true });
      },
      old: function (words) { loadChanges(region, { again: true, old: words }); }
    });
    swapIn(cellEl, function () { cellEl.textContent = ''; cellEl.appendChild(box); });
    focusStill($(careful ? '[data-cancel]' : '.btn.primary', box));
  }

  // D-195: one optional line that says why something is denied. Not asked for on a sheet that has no place to keep it.
  // What was typed stays with the row, so opening another row's question does not lose it.
  function whyBox(box, r, id, help) {
    if (!r.canWhy) return null;
    var d = el('div', { 'class': 'field why-field' });
    d.appendChild(el('label', { 'for': 'why-' + id }, 'Reason for denying (optional)'));
    var t = el('textarea', { id: 'why-' + id, 'class': 'caps', maxlength: '300', rows: '2', 'aria-describedby': 'why-' + id + '-h' });
    t.value = r.typedWhy || '';
    t.addEventListener('input', function () { r.typedWhy = t.value; grow(t); });
    setTimeout(function () { grow(t); }, 0); // once it is on the page
    d.appendChild(t);
    d.appendChild(el('p', { 'class': 'help', id: 'why-' + id + '-h' }, help));
    box.appendChild(d);
    return t;
  }
  // The box is as tall as what stands in it, so a long reason can be read back before it is sent.
  function grow(t) {
    if (window.CSS && CSS.supports && CSS.supports('field-sizing', 'content')) return; // the browser does it by itself (styles.css)
    t.style.height = 'auto'; t.style.height = (t.scrollHeight + t.offsetHeight - t.clientHeight) + 'px';
  }
  function askerNote(res) {
    if (!res || !res.askerEmail) return '';
    if (res.askerEmail === 'NONE') return ' Nobody was emailed: the person who asked has no active account or address here.';
    return res.askerEmail === 'SENT' ? ' The person who asked was emailed.' : ' The email to the person who asked could not be sent, so please tell them yourself.';
  }
  // In both lists a decided row has no buttons: why it was denied stands in their place.
  function decidedNote(v, r) {
    v.appendChild(el('span', { 'class': 'sub' }, r.why ? 'Reason for denying' : 'Decided'));
    if (r.why) v.appendChild(el('span', { 'class': 'why-said' }, r.why));
  }

  // D-189: gives the keyboard its place without moving the page, which already rides along with what opens.
  function focusStill(n) { if (n) n.focus({ preventScroll: true }); }
  // A question, or its answer, in the place of the buttons it came from: the row opens for it and folds up again.
  function swapIn(place, draw) { FWMotion.fold(place, draw, { leave: place, host: place.closest('tr') }); }

  // The two buttons under a "sure?" question (D-163, D-164). A careful step (it closes, removes, deletes or hands over)
  // is held until the button fills; any other step is one press. The button then shows the saving itself.
  // o: yes, careful, plain, ids (what describes the button), busy, done, cancel(), send() -> promise, after(answer),
  //    old(words): somebody else was first, so what is on the screen is no longer true: fetch it again and say so (D-192)
  function confirmButtons(box, o) {
    var yes = el('button', { type: 'button', 'class': 'btn ' + (o.careful ? 'stop' : 'primary'), 'aria-describedby': o.ids }, o.yes);
    var no = el('button', { type: 'button', 'class': 'btn', 'data-cancel': '' }, o.no || 'Cancel');
    var msg = el('p', { 'class': 'help', role: 'status' });
    var grip = null;
    box.appendChild(yes); box.appendChild(no); box.appendChild(msg);
    function run() {
      msg.textContent = ''; msg.classList.remove('error');
      no.disabled = true;
      var bar = FWMotion.progress(yes, o.busy);
      o.send().then(function (res) { return bar.done(o.done).then(function () { o.after(res); }); }).catch(function (e) {
        if (o.old && /\bwas already (approved|denied|removed|restored)\b|no longer possible|changed while your page was open/.test(String(e && e.message))) { bar.fail(); o.old(sentence(e)); return; } // somebody else was first
        no.disabled = false;
        bar.fail();
        if (grip) grip.again();
        tell(msg, e);
        if (!document.activeElement || document.activeElement === document.body) yes.focus(); // it was off while saving
      });
    }
    no.addEventListener('click', o.cancel);
    if (o.careful) grip = FWMotion.hold(yes, { plain: o.plain, hint: msg, confirm: run });
    else { // one press, but one that was meant for it: not the second tap of a double tap, nor a key that is still held down from the button before (D-189)
      var born = Date.now();
      yes.addEventListener('click', function () { if (Date.now() - born > 500) run(); });
      yes.addEventListener('keydown', function (e) { if (e.repeat) e.preventDefault(); });
    }
    return { yes: yes, no: no };
  }

  var COLS = ['No.', 'Person', 'Now', 'Asks for', 'Requested', 'Status', 'Action'];

  function ledgerShell() {
    var table = el('table', { 'class': 'ledger slips' });
    var cap = el('caption', { 'class': 'visually-hidden' }, BOOT.status === 'all' ? 'All role requests' : 'Role requests waiting for a decision');
    table.appendChild(cap);
    var tr = el('tr');
    COLS.forEach(function (c) { tr.appendChild(el('th', { scope: 'col' }, c)); });
    var thead = el('thead'); thead.appendChild(tr); table.appendChild(thead);
    var tbody = el('tbody'); table.appendChild(tbody);
    return table;
  }

  function loadLedger(region, o) {
    o = o || {};
    var ld = listWait(region, ledgerShell, COLS, 'Loading role requests', 'roles', o);
    call('listApprovals', BOOT.status).then(function (res) {
      return ld.done().then(function () { return res; });
    }).then(function (res) {
      listReady(region);
      FWMotion.redraw(region, function () { drawLedger(region, res, o.again && !o.old); });
      if (o.old) sayOnTop(region, o.old); else if (!o.again) sayDecided(region, res, 'approvalId', 'Role request', { kind: 'roles' });
      var f = $('tr.focus', region);
      if (f && !o.again) f.scrollIntoView({ block: 'center' });
    }).catch(function (e) {
      ld.stop();
      listReady(region);
      if (isAuthError(e)) { setToken(''); start(); return; }
      errorBox(region, 'requests', e, function () { loadLedger(region); });
    });
  }
  function drawLedger(region, res, focusAfter) {
    region.textContent = '';
    if (!res.rows.length) {
      var empty = BOOT.status === 'all'
        ? emptyBox('inbox', 'No requests yet', 'Requests appear here when someone asks for the user or admin role.')
        : emptyBox('check', 'Nothing is waiting', 'Every request has been decided. Past decisions are under All requests.');
      if (BOOT.status !== 'all') empty.appendChild(el('a', { 'class': 'btn', href: url('approvals', { status: 'all' }) }, 'See all requests'));
      region.appendChild(empty);
      if (focusAfter) { var l = $('a', empty); if (l) l.focus(); }
      return;
    }
    var t = ledgerShell();
    res.rows.forEach(function (r) { r.canWhy = res.whyReady; $('tbody', t).appendChild(ledgerRow(r, region)); });
    tableRoles(t);
    region.appendChild(t);
    if (focusAfter) { var nb = $('button.go', t) || $('.tabs a[aria-current]'); if (nb) nb.focus({ preventScroll: true }); }
  }

  function statusChip(status) {
    var cls = { Pending: 'wait', Approved: 'ok', Denied: 'no' }[status] || '';
    return el('span', { 'class': 'chip ' + cls }, status === 'Pending' ? 'Waiting' : status);
  }

  function cell(label, cls) {
    var td = el('td', cls ? { 'class': cls, 'data-label': label } : { 'data-label': label });
    var v = el('div', { 'class': 'v' });
    td.appendChild(v);
    return { td: td, v: v };
  }

  function ledgerRow(r, region) {
    var tr = el('tr', r.approvalId === BOOT.focusId ? { 'class': 'focus' } : {});
    tr.setAttribute('data-row', 'r' + r.approvalId);
    var c;
    c = cell('No.', 'num'); c.v.textContent = '#' + r.approvalId; tr.appendChild(c.td);
    c = cell('Person'); c.v.appendChild(el('span', {}, r.name || '(no name)')); c.v.appendChild(el('span', { 'class': 'sub' }, r.email)); tr.appendChild(c.td);
    c = cell('Now'); c.v.textContent = r.removed ? 'Removed' : roleLabel(r.currentRole);
    if (r.removed && r.status === 'Pending') c.v.appendChild(el('span', { 'class': 'sub why' }, 'Removed after asking. Restore them on the People page first, or deny this request.')); // D-192
    tr.appendChild(c.td);
    c = cell('Asks for'); c.v.textContent = roleLabel(r.requestedRole); tr.appendChild(c.td);
    c = cell('Requested', 'date'); c.v.textContent = r.requested; tr.appendChild(c.td);
    c = cell('Status'); c.v.appendChild(statusChip(r.status));
    if (r.decided) c.v.appendChild(el('span', { 'class': 'sub' }, r.decidedBy + ', ' + r.decided));
    tr.appendChild(c.td);
    c = cell('Action');
    if (r.status !== 'Pending') decidedNote(c.v, r);
    else if (r.isOwn) c.v.appendChild(el('span', { 'class': 'sub' }, 'Your request: another admin decides'));
    else actionButtons(c.v, r, region);
    tr.appendChild(c.td);
    return tr;
  }

  function actionButtons(cell, r, region) {
    cell.textContent = '';
    var wrap = el('div', { 'class': 'actions' });
    [['APPROVE', 'Approve'], ['DENY', 'Deny']].slice(r.removed ? 1 : 0).forEach(function (d) {
      var b = el('button', { type: 'button', 'class': 'btn ' + (d[0] === 'APPROVE' ? 'go' : 'stop'), 'aria-label': d[1] + ' request #' + r.approvalId + ' from ' + (r.name || r.email) }, d[1]);
      b.addEventListener('click', function () { confirmStep(cell, r, d[0], region); });
      wrap.appendChild(b);
    });
    cell.appendChild(wrap);
  }

  function confirmStep(cell, r, decision, region) {
    // Only one confirm open at a time keeps one primary button on screen.
    $all('.ledger .confirm [data-cancel]').forEach(function (b) { b.click(); });
    var box = el('div', { 'class': 'confirm' });
    var q = decision === 'APPROVE'
      ? 'Give ' + (r.name || r.email) + ' the ' + roleLabel(r.requestedRole).toLowerCase() + ' role?'
      : 'Deny ' + (r.name || r.email) + '’s request for the ' + roleLabel(r.requestedRole).toLowerCase() + ' role?';
    var p = el('p', { id: 'q-' + r.approvalId }, q);
    box.appendChild(p);
    var why = decision === 'DENY' ? whyBox(box, r, 'r' + r.approvalId, 'They see it in their email and when they open the site.') : null;
    confirmButtons(box, {
      yes: decision === 'APPROVE' ? 'Yes, approve' : 'Yes, deny', ids: 'q-' + r.approvalId,
      busy: decision === 'APPROVE' ? 'Approving…' : 'Denying…', done: decision === 'APPROVE' ? 'Approved' : 'Denied',
      cancel: function () { swapIn(cell, function () { actionButtons(cell, r, region); }); focusStill($('button', cell)); },
      send: function () { return why ? call('decide', r.approvalId, decision, why.value) : call('decide', r.approvalId, decision); },
      after: function (res) {
        store('tab', DASH_KEY, null); store('tab', HOME_KEY, null); store('tab', LIST_KEY, null);
        toast('Request #' + r.approvalId + (decision === 'APPROVE' ? ' approved' : ' denied') + '. Saved and logged.' + askerNote(res));
        loadLedger(region, { again: true });
      },
      old: function (words) { loadLedger(region, { again: true, old: words }); }
    });
    swapIn(cell, function () { cell.textContent = ''; cell.appendChild(box); });
    focusStill($('.btn.primary', box));
  }

  // ---------- shared states ----------
  function errorBox(region, what, e, retry) {
    region.setAttribute('aria-busy', 'false');
    region.textContent = '';
    var box = el('div', { 'class': 'notice error', role: 'alert' });
    box.appendChild(el('p', {}, 'Could not load ' + what + ': ' + niceError(e)));
    var b = el('button', { type: 'button', 'class': 'btn' }, 'Try again');
    b.addEventListener('click', retry);
    var a = el('div', { 'class': 'actions' }); a.appendChild(b); box.appendChild(a);
    region.appendChild(box);
  }

  // A short confirmation after a save. It slides in, stays 5 seconds, and is
  // read out by screen readers through the polite live region.
  function toast(text) {
    var host = $('#toasts');
    if (!host) return;
    var t = el('div', { 'class': 'toast' });
    t.appendChild(icon('check'));
    t.appendChild(el('span', {}, text));
    host.appendChild(t);
    setTimeout(function () { t.classList.add('leaving'); setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 220); }, 5000);
  }

  // The loading screen (web/loader.js): in front of the whole page for a
  // first load, or over one area (compact) when only that area refreshes.
  // opts.scene picks what the eagle is doing for that page (dashboard, upload, update, people, roles).
  function loaderIn(region, label, opts) {
    var ld = window.FWLoader ? FWLoader.create(label, opts) : { el: el('p', { 'class': 'visually-hidden' }, label), step: function () {}, done: function () { return Promise.resolve(); }, stop: function () {} };
    if (opts && opts.compact) region.insertBefore(ld.el, region.firstChild);
    else document.body.appendChild(ld.el);
    // D-192: a slow answer is said, so nobody wonders whether the page still works; after a minute call() gives up and the page offers Try again
    setTimeout(function () { if (ld.el.isConnected && !ld.el.classList.contains('ready')) ld.step(0, 'This takes longer than usual. Still waiting for the back office'); }, 15000);
    return ld;
  }

  // ---------- icons (line icons, 1.8px stroke, DESIGN.md 2.3) ----------
  var ICONS = {
    inbox: 'M4 13h4l2 3h4l2-3h4M5.5 5h13L21 13v6H3v-6z',
    people: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c.6-3.6 3.3-6 6.5-6s5.9 2.4 6.5 6M16 4.3a3.5 3.5 0 0 1 0 6.4M18 14.5c2 .8 3.2 2.8 3.5 5.5',
    check: 'M4 12.5l5 5L20 6.5',
    rotate: 'M8 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM10 18h2M19 8a5 5 0 0 1 2 4M21 12l-2-1.5M21 12l1-2.3',
    up: 'M12 19V5M6 11l6-6 6 6',
    down: 'M12 5v14M6 13l6 6 6-6',
    flat: 'M5 12h14',
    turnLeft: 'M5 4.5v5h5M5 9.5A7.5 7.5 0 1 1 6.6 17.2',
    turnRight: 'M19 4.5v5h-5M19 9.5A7.5 7.5 0 1 0 17.4 17.2',
    zoomOut: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.2 15.2L20 20M7.5 10.5h6',
    zoomIn: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.2 15.2L20 20M7.5 10.5h6M10.5 7.5v6',
    expand: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
    shrink: 'M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5'
  };
  function icon(name, cls) {
    var NS = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('focusable', 'false');
    svg.setAttribute('class', 'icon' + (cls ? ' ' + cls : ''));
    var p = document.createElementNS(NS, 'path'); p.setAttribute('d', ICONS[name]); svg.appendChild(p);
    return svg;
  }
  function emptyBox(iconName, title, text) {
    var box = el('div', { 'class': 'empty' });
    box.appendChild(icon(iconName, 'empty-icon'));
    box.appendChild(el('h2', {}, title));
    box.appendChild(el('p', {}, text));
    return box;
  }

  // ---------- dashboard ----------
  // Every figure comes from the sheet through the back office; none are typed in here.
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  function monthName(ym, back) {
    var y = Number(ym.slice(0, 4)), m = Number(ym.slice(5, 7)) - 1 - (back || 0);
    if (m < 0) { m += 12; y -= 1; }
    return MONTHS[m];
  }
  function trendLine(data) {
    if (typeof data.thisMonth !== 'number' || !data.month) return null;
    var diff = data.thisMonth - data.lastMonth;
    var p = el('p', { 'class': 'trend ' + (diff > 0 ? 'up' : diff < 0 ? 'down' : 'flat') });
    p.appendChild(icon(diff > 0 ? 'up' : diff < 0 ? 'down' : 'flat'));
    var now = monthName(data.month), before = monthName(data.month, 1);
    p.appendChild(el('span', {}, fmt(data.thisMonth) + ' received in ' + now + ', ' +
      (diff === 0 ? 'the same as ' + before : (diff > 0 ? fmt(diff) + ' more than ' : fmt(-diff) + ' fewer than ') + before + ' (' + fmt(data.lastMonth) + ')')));
    return p;
  }

  // ---------- line art for the dashboard cards (D-069) ----------
  // Small isometric drawings, drawn as thin lines with one orange part, like
  // an engineer's sketch. Points are (x, y, z) on a flat grid; iso() tilts
  // them 30 degrees. Shapes are listed back to front and filled with the card
  // colour, so a nearer shape hides the lines behind it.
  function iso(p) { return [(p[0] - p[1]) * 0.866, (p[0] + p[1]) * 0.5 - p[2]]; }
  function box(x, y, z, w, d, h) {
    // the three faces you can see: right side, front side, top
    return [
      [[x + w, y, z], [x + w, y + d, z], [x + w, y + d, z + h], [x + w, y, z + h]],
      [[x, y + d, z], [x + w, y + d, z], [x + w, y + d, z + h], [x, y + d, z + h]],
      [[x, y, z + h], [x + w, y, z + h], [x + w, y + d, z + h], [x, y + d, z + h]]
    ];
  }
  function flat(x, y, z, w, d) { return [[x, y, z], [x + w, y, z], [x + w, y + d, z], [x, y + d, z]]; }
  function line(a, b) { return { pts: [a, b], open: true }; }
  var ART = {
    // a tray of request papers with an orange tab on the top sheet
    requests: function () {
      var s = [];
      box(0, 0, 0, 64, 44, 12).forEach(function (f) { s.push({ pts: f }); });
      [0, 1, 2].forEach(function (i) { s.push({ pts: flat(6 + 3 * i, 4 - 1 * i, 14 + 5 * i, 50, 34) }); });
      var z = 24;
      [10, 16, 22].forEach(function (y, i) { s.push(line([16, y, z], [i === 2 ? 40 : 52, y, z])); });
      s.push({ pts: flat(48, 26, z + 0.5, 10, 6), accent: true });
      return s;
    },
    // a request letter on a tray with an orange arrow rising straight up out of it:
    // uploading a new request (D-091). The arrow is one solid piece, like a cut-out
    // with thickness: its front face is the whole arrow outline, with the right
    // side of the shaft and the right slope of the point showing its depth.
    upload: function () {
      var s = [];
      box(0, 0, 0, 60, 44, 3).forEach(function (f) { s.push({ pts: f }); });
      s.push({ pts: flat(7, 6, 3, 46, 32) });
      [12, 18, 24, 30].forEach(function (y, i) { s.push(line([13, y, 3], [i === 3 ? 30 : 46, y, 3])); });
      var cx = 30, y0 = 20, y1 = 24.5, sw = 3.5, hw = 10.5, foot = 3, base = 24, tip = 39;
      s.push({ pts: [[cx + sw, y0, foot], [cx + sw, y1, foot], [cx + sw, y1, base], [cx + sw, y0, base]], accent: true });
      s.push({ pts: [[cx + hw, y0, base], [cx + hw, y1, base], [cx, y1, tip], [cx, y0, tip]], accent: true });
      s.push({ pts: [[cx - sw, y1, foot], [cx + sw, y1, foot], [cx + sw, y1, base], [cx + hw, y1, base], [cx, y1, tip],
        [cx - hw, y1, base], [cx - sw, y1, base]], accent: true });
      return s;
    },
    // a clipboard: three rows ticked, one still missing (orange)
    checklist: function () {
      var s = [];
      box(0, 0, 0, 46, 62, 3).forEach(function (f) { s.push({ pts: f }); });
      box(15, -3, 3, 16, 7, 4).forEach(function (f) { s.push({ pts: f }); });
      [14, 26, 38, 50].forEach(function (y, i) {
        var missing = i === 3;
        s.push({ pts: flat(6, y - 3, 3, 7, 7), accent: missing });
        s.push(line([17, y, 3], [missing ? 32 : 40, y, 3]));
        if (!missing) s.push({ pts: [[7.5, y, 3], [9.5, y + 2.5, 3], [12, y - 2.5, 3]], open: true });
      });
      return s;
    },
    // a small bar chart on a plate, the tallest bar orange: the summary
    chart: function () {
      var s = [];
      box(0, 0, 0, 70, 46, 3).forEach(function (f) { s.push({ pts: f }); });
      [[8, 14], [27, 30], [46, 22]].forEach(function (b, i) {
        box(b[0], 16, 3, 13, 13, b[1]).forEach(function (f) { s.push({ pts: f, accent: i === 1 }); });
      });
      s.push(line([6, 38, 3], [62, 38, 3]));
      return s;
    },
    // two stacks of coins, the top coin orange: the allotment (D-080)
    coins: function () {
      var s = [];
      function coin(cx, cy, z, r, h, accent) {
        var side = [], top = [], ring = [];
        for (var a = -45; a <= 135; a += 9) { var t = a * Math.PI / 180; side.push([cx + r * Math.cos(t), cy + r * Math.sin(t), z]); }
        for (var b = 135; b >= -45; b -= 9) { var u = b * Math.PI / 180; side.push([cx + r * Math.cos(u), cy + r * Math.sin(u), z + h]); }
        for (var c = 0; c <= 360; c += 12) { var w = c * Math.PI / 180; top.push([cx + r * Math.cos(w), cy + r * Math.sin(w), z + h]); ring.push([cx + r * 0.62 * Math.cos(w), cy + r * 0.62 * Math.sin(w), z + h]); }
        s.push({ pts: side }); s.push({ pts: top, accent: accent });
        if (accent) s.push({ pts: ring, open: true });
      }
      [0, 1].forEach(function (i) { coin(4, 20, i * 5, 13, 5, false); });
      [0, 1, 2, 3].forEach(function (i) { coin(26, 16, i * 5, 13, 5, i === 3); });
      return s;
    },
    // an amphibious excavator seen from the side: two long floats with tracks around them, the cab high above the water,
    // a long arm and an orange bucket: the projects at work (D-080, D-183). Points are on the page itself, not on the blocks' slant.
    excavator: function () {
      var s = [];
      function part(pts, more) { s.push(Object.assign({ pts: pts, side: true }, more)); }
      function wave(x, y, n) { var w = []; for (var i = 0; i <= n * 8; i++) w.push([x + i, y - Math.sin(i / 4 * Math.PI) * 0.9]); part(w, { open: true }); }
      part([[14, 27], [17, 23.5], [66, 23.5], [70, 27], [66, 33], [18, 33]], { soft: true }); // the float on the far side
      part([[23, 29], [27, 23], [45, 23], [49, 29]]); // the frame that carries the cab above the floats
      part([[5, 32], [9, 28.5], [57, 28.5], [61, 32], [55.5, 41], [10.5, 41]], { soft: true }); // the float on this side, pointed like a boat
      [13, 21, 29, 37, 45, 52].forEach(function (x) { part([[x, 28.5], [x, 26.8], [x + 2.4, 26.8], [x + 2.4, 28.5]]); }); // the ribs of its track
      part([[47, 20.5], [48.5, 15], [62, -1], [66, -2.5], [85, 3], [84, 6.5], [66.5, 2], [64.5, 3], [52, 20.5]]); // the arm
      part([[81.5, 0.5], [85.5, 1.5], [92, 25], [89, 26]]);
      part([[87.5, 25], [93, 24], [96.5, 29], [94.5, 35], [88, 37.5], [81.5, 35], [86, 31.5]], { accent: true });
      part([[26, 23], [26, 20.5], [44, 20.5], [44, 23]]);
      part([[14, 20.5], [14, 11.5], [16.5, 9.5], [36, 9.5], [36, 20.5]]); // the engine
      [12.5, 15, 17.5].forEach(function (y) { part([[17, y], [23, y]], { open: true }); });
      part([[34, 20.5], [34, 5], [36, 3], [45, 3], [49, 12], [49, 20.5]]); // the cab and its window
      part([[37, 6], [43.5, 6], [46, 12], [46, 14.5], [37, 14.5]]);
      wave(0, 44, 12);
      return s;
    },
    // two ID cards, the top one with an orange on/off switch: switching accounts off or on
    team: function () {
      var s = [];
      box(6, 8, 0, 58, 38, 2.5).forEach(function (f) { s.push({ pts: f }); });
      box(0, 0, 6, 58, 38, 2.5).forEach(function (f) { s.push({ pts: f }); });
      var z = 8.5, head = [], shoulders = [];
      for (var a = 0; a <= 24; a++) { var t = a / 24 * Math.PI * 2; head.push([13 + 3.4 * Math.cos(t), 14 + 3.4 * Math.sin(t), z]); }
      for (var b = 0; b <= 12; b++) { var u = Math.PI + b / 12 * Math.PI; shoulders.push([13 + 5.6 * Math.cos(u), 26 + 4.6 * Math.sin(u), z]); }
      s.push({ pts: head, open: true }); s.push({ pts: shoulders, open: true });
      [12, 19].forEach(function (y) { s.push(line([26, y, z], [50, y, z])); });
      box(36, 26, z, 16, 6, 2).forEach(function (f) { s.push({ pts: f, accent: true }); });
      return s;
    },
    // a panel of three switches, the middle one orange and switched on: the form choices (D-095)
    switches: function () {
      var s = [];
      box(0, 0, 0, 64, 44, 3).forEach(function (f) { s.push({ pts: f }); });
      [9, 21, 33].forEach(function (y, i) {
        s.push(line([7, y + 1, 3], [27, y + 1, 3]));
        box(36, y - 2, 3, 20, 7, 2).forEach(function (f) { s.push({ pts: f, accent: i === 1 }); });
        box(i === 1 ? 47 : 37, y - 1.5, 5, 8, 6, 2.5).forEach(function (f) { s.push({ pts: f }); });
      });
      return s;
    },
    // an ID card with an orange clip: someone asking for access
    people: function () {
      var s = [];
      box(0, 0, 0, 62, 42, 2.5).forEach(function (f) { s.push({ pts: f }); });
      s.push({ pts: flat(6, 9, 2.5, 17, 24) });
      var head = [], shoulders = [];
      for (var a = 0; a <= 24; a++) { var t = a / 24 * Math.PI * 2; head.push([14.5 + 3.6 * Math.cos(t), 17 + 3.6 * Math.sin(t), 2.5]); }
      for (var b = 0; b <= 12; b++) { var u = Math.PI + b / 12 * Math.PI; shoulders.push([14.5 + 6 * Math.cos(u), 30 + 5 * Math.sin(u), 2.5]); }
      s.push({ pts: head, open: true });
      s.push({ pts: shoulders, open: true });
      [14, 21, 28].forEach(function (y, i) { s.push(line([29, y, 2.5], [i === 1 ? 46 : 55, y, 2.5])); });
      box(25, -5, 2.5, 12, 6, 3).forEach(function (f) { s.push({ pts: f, accent: true }); });
      return s;
    }
  };
  function drawArt(name) {
    var NS = 'http://www.w3.org/2000/svg';
    var shapes = ART[name](), minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9;
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'art art-' + name); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('focusable', 'false');
    shapes.forEach(function (sh, i) {
      var d = sh.pts.map(function (p, j) {
        var q = sh.side ? p : iso(p);
        minX = Math.min(minX, q[0]); maxX = Math.max(maxX, q[0]); minY = Math.min(minY, q[1]); maxY = Math.max(maxY, q[1]);
        return (j ? 'L' : 'M') + q[0].toFixed(1) + ' ' + q[1].toFixed(1);
      }).join('') + (sh.open ? '' : 'Z');
      var path = document.createElementNS(NS, 'path');
      path.setAttribute('d', d);
      path.setAttribute('pathLength', '1');
      if (sh.accent) path.setAttribute('class', 'accent');
      else if (sh.open || sh.soft) path.setAttribute('class', sh.soft ? 'soft' : 'open');
      path.style.setProperty('--i', String(i));
      svg.appendChild(path);
    });
    var pad = 3;
    svg.setAttribute('viewBox', [minX - pad, minY - pad, maxX - minX + 2 * pad, maxY - minY + 2 * pad].map(function (n) { return n.toFixed(1); }).join(' '));
    return svg;
  }

  // Big figures count up from zero on the first showing. The real number is in
  // the page for screen readers from the start; only the moving copy is hidden.
  // format: how the moving copy is written (default: whole numbers); spoken: the full
  // value for screen readers (default: the same text as shown at the end).
  function figure(cls, value, animate, format, spoken) {
    format = format || fmt;
    var p = el('p', spoken ? { 'class': cls, title: spoken } : { 'class': cls });
    p.setAttribute('data-len', format(value).length);
    var shown = el('span', { 'aria-hidden': 'true' }, animate ? format(0) : format(value));
    p.appendChild(shown);
    p.appendChild(el('span', { 'class': 'visually-hidden' }, spoken || format(value)));
    if (animate && value > 0 && window.requestAnimationFrame) {
      var t0 = null, ms = 900;
      var stepFn = function (t) {
        if (t0 === null) t0 = t;
        var k = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - k, 3);
        shown.textContent = format(k < 1 ? (format === fmt ? Math.round(value * e) : value * e) : value);
        if (k < 1) requestAnimationFrame(stepFn);
      };
      setTimeout(function () { requestAnimationFrame(stepFn); }, 250);
    } else shown.textContent = format(value);
    return p;
  }
  function stillMotion() { return FWMotion.still(); }

  // ---------- front page (D-072) ----------
  // Big numbered doors to the work, drawn by role: users see their work only;
  // admins and the owner also see role requests and people. A door appears
  // only when the page behind it works. Live figures come from the dashboard call.
  // Order asked by Chaste (D-089): Dashboard, Upload requests, Update requests, then People and
  // Approvals for admins (role requests and change requests, D-132).
  function homeTiles(s) {
    var t = [{ page: 'dashboard', art: 'chart', title: 'Dashboard', text: 'The summary of every request, the same one guests see.' },
      { page: 'new', art: 'upload', title: 'Upload requests', text: 'Log a new funding request from its letter or file.' },
      { page: 'requests', art: 'requests', title: 'Update requests', text: 'Open a request to evaluate it and upload its documents.', fig: 'requests' }];
    if (isAdmin(s)) {
      // the account work sits on its own row in its own shade (Chaste, 2026-12-13)
      t.push({ page: 'users', art: 'team', people: true, title: 'People', text: s.role === 'OWNER' ? 'Switch accounts off or back on, and manage admins.' : 'Switch user accounts off or back on.' });
      t.push({ page: 'approvals', art: 'people', people: true, title: 'Approvals', text: 'Approve or deny role requests and changes to request details.', fig: 'waiting' });
      t.push({ page: 'choices', art: 'switches', people: true, title: 'Choices', text: 'Add choices to the form lists, or switch them off and back on.' });
    }
    return t;
  }
  function homeFigure(kind, d) {
    if (!d) return '';
    if (kind === 'requests') return fmt(d.totalRequests) + (d.totalRequests === 1 ? ' request' : ' requests') + ' · ' + fmt(d.checklistMissing) + (d.checklistMissing === 1 ? ' document missing' : ' documents missing');
    if (kind === 'waiting' && typeof d.approvalsWaiting === 'number') return d.approvalsWaiting ? fmt(d.approvalsWaiting) + ' waiting for a decision' : 'Nothing waiting';
    return '';
  }
  function paintHomeFigures(d) {
    $all('#home-body [data-fig]').forEach(function (p) { p.textContent = homeFigure(p.getAttribute('data-fig'), d); });
  }
  // Someone without a role on a page for staff: what is true for them, and what they can do about it (D-192).
  function noRole(s, page, first) {
    var n = el('div', { 'class': 'notice' }), a = n.appendChild(el('div', { 'class': 'actions' }));
    var p = n.insertBefore(el('p', {}, first ? '' : page + ' '), a);
    var link = function (words) { a.appendChild(el('a', { 'class': 'btn' + (first ? ' primary' : ''), href: url('request') }, words)); };
    if (s.inactive) p.appendChild(document.createTextNode('This account was removed. Ask an admin to restore it.'));
    else if (s.pending) { p.appendChild(document.createTextNode('Your request for the ' + roleLabel(s.pending.requestedRole).toLowerCase() + ' role is waiting for an admin.')); link('See your request'); }
    else if (s.denied) { deniedCard(n.insertBefore(el('div'), first ? p : a), s.denied, '', true); if (!s.denied.days) link('Ask again'); } // all of it stands here, so no button to read it again
    else { p.appendChild(document.createTextNode('Ask for access, and an admin will review it.')); link('Request access'); }
    if (first) { // the front page: the news first, and a way on for everyone
      p.appendChild(document.createTextNode((p.firstChild ? ' ' : '') + page));
      a.appendChild(el('a', { 'class': 'btn' + (a.firstChild ? '' : ' primary'), href: url('dashboard') }, 'Open the dashboard'));
    }
    if (!a.firstChild) a.remove();
    return n;
  }
  // D-195: the answer on a role request, the same wherever it is shown: what was denied, why, and what can be done now.
  function deniedCard(box, d, title, where) { // where: also say on which page to ask again
    box.classList.add('denied-card');
    box.appendChild(el(title || 'p', title ? {} : { 'class': 'denied-what' }, 'Your request for ' + (d.role ? 'the ' + roleLabel(d.role).toLowerCase() : 'a') + ' role was denied'));
    if (d.reason) {
      var why = box.appendChild(el('p', { 'class': 'denied-why' }));
      why.appendChild(el('span', { 'class': 'sub' }, 'Reason')); why.appendChild(document.createTextNode(' ')); why.appendChild(el('b', {}, d.reason));
    }
    var next = box.appendChild(el('p', {}, d.days ? 'You can ask again ' + (d.again ? 'after ' + d.again : 'in ' + fmt(d.days) + (d.days === 1 ? ' day' : ' days')) : 'You can ask again now'));
    if (where && d.days) { next.appendChild(document.createTextNode(', on the page ')); next.appendChild(el('a', { href: url('request') }, 'Request access')); }
    next.appendChild(document.createTextNode('. If you think it was a mistake, talk to an admin.'));
    box.appendChild(el('p', { 'class': 'help' }, 'Request #' + d.approvalId + (d.decided ? ', denied on ' + d.decided : '') + '.'));
  }
  function renderHome() {
    var body = $('#home-body');
    var s = state.session;
    body.textContent = '';
    if (!s.signedIn) {
      $('#home-title').textContent = 'Front page';
      var p = el('div', { 'class': 'panel' }); body.appendChild(p);
      signInPanel(p, 'The front page is for signed-in users and admins. Guests can open the dashboard.');
      return;
    }
    if (!isMember(s) && !isAdmin(s)) {
      $('#home-title').textContent = 'Front page';
      $('#home-sub').textContent = ''; // there is nothing to pick yet
      body.appendChild(noRole(s, 'The front page is for users and admins; the dashboard is open to everyone.', true));
      return;
    }
    $('#home-title').textContent = 'Welcome, ' + (s.givenName || roleLabel(s.role));
    $('#home-sub').textContent = isAdmin(s) ? 'Your ' + roleLabel(s.role).toLowerCase() + ' front page. Pick what you want to do.' : 'Pick what you want to do.';
    // D-120: the owner's drill (TEST sheet only) is a small link here, not a tile, so nobody starts it by accident
    if (s.role === 'OWNER') {
      $('#home-sub').appendChild(document.createTextNode(' '));
      $('#home-sub').appendChild(el('a', { href: url('simulate') }, 'Run the many-users drill'));
    }
    var animate = !stillMotion();
    var tiles = homeTiles(s);
    var grid = el('nav', { 'class': 'tiles n' + tiles.length + (animate ? '' : ' calm'), 'aria-label': 'What you can do' });
    tiles.forEach(function (t, i) {
      // two warm shades taken from Chaste's eagle pictures (D-099): sand for the request work, sage for the account work
      var tone = t.people ? 'sage' : 'sand';
      var a = el('a', { 'class': 'tile tone-' + tone, href: url(t.page) });
      a.style.setProperty('--n', String(i));
      a.appendChild(el('span', { 'class': 'brackets', 'aria-hidden': 'true' }));
      a.appendChild(el('span', { 'class': 'kpi-no', 'aria-hidden': 'true' }, ('00' + (i + 1)).slice(-3)));
      a.appendChild(drawArt(t.art));
      var foot = el('span', { 'class': 'tile-foot' });
      foot.appendChild(el('span', { 'class': 'tile-title' }, t.title));
      foot.appendChild(el('span', { 'class': 'tile-text' }, t.text));
      if (t.fig) foot.appendChild(el('span', { 'class': 'tile-fig', 'data-fig': t.fig }));
      a.appendChild(foot);
      grid.appendChild(a);
    });
    // Held upright, a phone stacks the tiles: offer the sideways view once (CSS shows it only then).
    if (!store('browser', ROTATE_KEY)) {
      var tip = el('p', { 'class': 'rotate-tip' });
      tip.appendChild(icon('rotate'));
      tip.appendChild(el('span', {}, 'Turn your phone sideways to see the panels side by side.'));
      var ok = el('button', { type: 'button', 'class': 'btn' }, 'Got it');
      ok.addEventListener('click', function () {
        store('browser', ROTATE_KEY, '1'); tip.hidden = true;
        var first = $('.tile', grid); if (first) first.focus(); // keep keyboard users in place
      });
      tip.appendChild(ok);
      body.appendChild(tip);
    }
    body.appendChild(grid);
    if (s.role === 'USER') {
      var more = el('p', { 'class': 'home-more' });
      more.appendChild(document.createTextNode(s.denied ? 'Your request for the ' + (s.denied.role ? roleLabel(s.denied.role).toLowerCase() + ' ' : '') + 'role was denied on ' + s.denied.decided + '. ' : 'Need the admin role? '));
      more.appendChild(el('a', { href: url('request') }, !s.denied ? 'Ask for it' : s.denied.reason ? 'See why' : 'See your request'));
      body.appendChild(more);
    }
    // figures: the saved ones at once, then fresh ones quietly
    // (every fund source, D-080: the dashboard itself starts on the newest one)
    var saved = null; try { saved = JSON.parse(store('tab', HOME_KEY) || 'null'); } catch (e) {}
    paintHomeFigures(saved);
    call('dashboard', { fs: 'all' }).then(function (d) { keepFigures(HOME_KEY, d); paintHomeFigures(d); }, function () {});
  }

  // Figures kept in this tab for the next look. An answer for staff that comes in after signing out is not kept (D-181).
  function keepFigures(key, d) { if (d && (!d.staff || token())) store('tab', key, JSON.stringify(d)); }

  // ---------- dashboard (D-080) ----------
  // A funding overview after Chaste's reference picture: four figure cards,
  // then funds by region, funding in motion, what we fund, documents still
  // missing and projects missing documents (D-181). Filters live in the web address.
  // Peso amounts come from the server for signed-in staff only (Q-045).
  function pesoShort(n) {
    if (n === null || n === undefined || n === '') return '–';
    var a = Math.abs(n);
    if (a >= 1e9) return '₱' + (n / 1e9).toFixed(3) + 'B';
    if (a >= 1e6) return '₱' + (n / 1e6).toFixed(1) + 'M';
    if (a >= 1e3) return '₱' + (n / 1e3).toFixed(1) + 'K';
    return '₱' + Math.round(n).toLocaleString('en-PH');
  }
  function pct(part, whole) {
    if (!whole) return 0;
    return Math.round(1000 * part / whole) / 10;
  }
  // OFFICE_REF writes regions as NCR, CAR, III, IV-A...; numbered ones read better as "Region III".
  function regionLabel(r) { return /^[IVX]+(-[AB])?$/.test(r) ? 'Region ' + r : r; }
  function isDefaultDash() { return !BOOT.dash.fs && !BOOT.dash.rg && !BOOT.dash.pu && !BOOT.dash.eq; }
  function dashArgs() {
    var a = {};
    if (BOOT.dash.fs) a.fs = BOOT.dash.fs;
    if (BOOT.dash.rg) a.rg = BOOT.dash.rg;
    if (BOOT.dash.pu) a.pu = BOOT.dash.pu;
    if (BOOT.dash.eq) a.eq = BOOT.dash.eq;
    return a;
  }
  function dashUrl() {
    var a = dashArgs(), extra = {};
    if (a.fs) extra.fs = a.fs;
    if (a.rg) extra.rg = a.rg;
    if (a.pu) extra.dpu = a.pu;
    if (a.eq) extra.eq = a.eq;
    return url('dashboard', extra);
  }
  // A filter the server could not use (an old link, a hidden choice) falls back to
  // its default there; drop it from the address too so the page and link agree.
  function syncDash(f) {
    if (!f) return;
    var drop = {}, val = function (v) { return v === null || v === undefined ? '' : String(v); };
    // keep what the server really used (unknown or repeated ticks fall away)
    if (BOOT.dash.fs && String(BOOT.dash.fs) !== val(f.fs)) drop.fs = val(f.fs);
    if (BOOT.dash.rg && String(BOOT.dash.rg) !== val(f.rg)) drop.rg = val(f.rg);
    if (BOOT.dash.pu && String(BOOT.dash.pu) !== val(f.pu)) drop.pu = val(f.pu);
    if (BOOT.dash.eq && String(BOOT.dash.eq) !== val(f.eq)) drop.eq = val(f.eq);
    if (!Object.keys(drop).length) return;
    Object.keys(drop).forEach(function (k) { BOOT.dash[k] = drop[k]; });
    try { history.replaceState(null, '', dashUrl()); } catch (e) {}
  }
  function dashCall() { return isDefaultDash() ? call('dashboard') : call('dashboard', dashArgs()); }

  // The filters are drawn once and kept, so picking one never loses your place.
  // Each is a short button that opens a list of tick boxes (D-101: a year can have
  // several fund sources, so any filter can take more than one). A tick applies at
  // once; quick ticks in a row are sent together.
  var DASH_FILTERS = [
    { key: 'fs', label: 'Fund source', all: 'All fund sources' },
    { key: 'rg', label: 'Region', all: 'All regions' },
    { key: 'pu', label: 'Purpose', all: 'All purposes' },
    { key: 'eq', label: 'Equipment', all: 'All equipment' }];
  function dashFilters(data) {
    var body = $('#dash-body');
    var form = $('form.dash-filters', body);
    var o = data.options || { sources: [], regions: [], purposes: [], equipment: [] }, fl = data.filters || {};
    var lists = {
      fs: o.sources.map(function (x) { return [String(x.id), x.name + (x.off ? ' (switched off)' : '')]; }), // still there while a request uses it (D-192)
      rg: o.regions.map(function (x) { return [x, regionLabel(x)]; }),
      pu: o.purposes.map(function (x) { return [String(x.id), x.name + (x.off ? ' (switched off)' : '')]; }),
      eq: o.equipment.map(function (x) { return [String(x.id), x.name]; })
    };
    if (!form) {
      form = el('form', { 'class': 'dash-filters', 'aria-label': 'Filter the dashboard' });
      DASH_FILTERS.forEach(function (f) {
        var d = el('details', { 'class': 'pick', 'data-key': f.key });
        var sum = el('summary', {});
        sum.appendChild(el('span', { 'class': 'pick-label' }, f.label));
        sum.appendChild(el('span', { 'class': 'pick-value' }));
        d.appendChild(sum);
        var box = el('fieldset', { 'class': 'pick-list' });
        box.appendChild(el('legend', { 'class': 'visually-hidden' }, f.label));
        d.appendChild(box);
        form.appendChild(d);
        // only one list open at a time; Escape or a click elsewhere closes it
        d.addEventListener('toggle', function () { if (d.open) $all('details.pick[open]', form).forEach(function (x) { if (x !== d) x.open = false; }); });
        d.addEventListener('keydown', function (e) { if (e.key === 'Escape' && d.open) { d.open = false; sum.focus(); } });
      });
      document.addEventListener('click', function (e) { if (!form.contains(e.target)) $all('details.pick[open]', form).forEach(function (x) { x.open = false; }); });
      form.addEventListener('submit', function (e) { e.preventDefault(); });
      var wait = null;
      form.addEventListener('change', function (e) {
        var t = e.target, d = t.closest('details.pick'); if (!d) return;
        var key = d.getAttribute('data-key');
        var boxes = $all('input[data-v]', d), allBox = $('input[data-all]', d);
        if (t === allBox) boxes.forEach(function (b) { b.checked = false; });
        var on = boxes.filter(function (b) { return b.checked; }).map(function (b) { return b.getAttribute('data-v'); });
        allBox.checked = !on.length;
        paintPick(d, lists[key], on, DASH_FILTERS.filter(function (f) { return f.key === key; })[0]);
        var over = {}; over[key] = on.length ? on.join(',') : (key === 'fs' ? 'all' : '');
        clearTimeout(wait);
        wait = setTimeout(function () { setDash(over); }, 450);
      });
      body.insertBefore(form, body.firstChild);
    }
    DASH_FILTERS.forEach(function (f) {
      var d = $('details.pick[data-key="' + f.key + '"]', form), box = $('fieldset', d);
      var v = fl[f.key], on = v === null || v === undefined || v === '' || v === 'all' ? [] : String(v).split(',');
      var sig = lists[f.key].map(function (x) { return x[0] + '=' + x[1]; }).join('|');
      if (box.getAttribute('data-sig') !== sig) {
        $all('label', box).forEach(function (l) { box.removeChild(l); });
        var allRow = el('label', { 'class': 'pick-row pick-all' });
        allRow.appendChild(el('input', { type: 'checkbox', 'data-all': '1' }));
        allRow.appendChild(el('span', {}, f.all));
        box.appendChild(allRow);
        lists[f.key].forEach(function (x) {
          var row = el('label', { 'class': 'pick-row' });
          row.appendChild(el('input', { type: 'checkbox', 'data-v': x[0] }));
          row.appendChild(el('span', {}, x[1]));
          box.appendChild(row);
        });
        box.setAttribute('data-sig', sig);
      }
      $all('input[data-v]', box).forEach(function (b) { b.checked = on.indexOf(b.getAttribute('data-v')) >= 0; });
      $('input[data-all]', box).checked = !on.length;
      paintPick(d, lists[f.key], on, f);
    });
  }
  // the button shows what is ticked: one name, or the first name and how many more
  function paintPick(d, list, on, f) {
    var names = list.filter(function (x) { return on.indexOf(x[0]) >= 0; }).map(function (x) { return x[1]; });
    var text = !names.length ? f.all : names.length === 1 ? names[0] : names[0] + ' and ' + (names.length - 1) + ' more';
    $('.pick-value', d).textContent = text;
    $('summary', d).setAttribute('aria-label', f.label + ': ' + (names.length ? names.join(', ') : f.all));
  }

  function setDash(over) {
    Object.keys(over).forEach(function (k) { BOOT.dash[k] = over[k]; });
    try { history.replaceState(null, '', dashUrl()); } catch (e) {}
    var body = $('#dash-body'), figs = $('#dash-figures');
    body.setAttribute('aria-busy', 'true');
    if (figs) figs.classList.add('updating');
    var mine = state.dashAsk = (state.dashAsk || 0) + 1;
    dashCall().then(function (d) {
      if (mine !== state.dashAsk) return; // a newer pick is on its way
      if (isDefaultDash()) keepFigures(DASH_KEY, d);
      renderDashboard(d, false);
    }, function (e) {
      if (mine !== state.dashAsk) return;
      var region = $('#dash-figures') || body;
      region.classList.remove('updating');
      body.setAttribute('aria-busy', 'false');
      errorBox(region, 'the summary', e, function () { setDash({}); });
    });
  }

  // D-178: a pane of the dashboard shows a name, one big figure and a few words. Pressing it opens a drawer right under
  // its row with the rest: what the figure means, exact amounts, bars and tables. One drawer is open at a time.
  // o: id, no, tone, cls, title, fig, say, share (0 to 100 draws a bar), art, body (drawn under the name instead of a figure),
  // more (sentences for the drawer), chart (its bars or table)
  function pane(grid, o) {
    var p = el('section', { 'class': 'pane tone-' + o.tone + (o.cls ? ' ' + o.cls : ''), 'aria-labelledby': o.id });
    p.style.setProperty('--n', String(grid.childNodes.length / 2));
    p.appendChild(el('span', { 'class': 'kpi-no', 'aria-hidden': 'true' }, o.no));
    var b = el('button', { type: 'button', id: o.id, 'aria-expanded': 'false', 'aria-controls': o.id + '-more' }, o.title);
    p.appendChild(el('h2')).appendChild(b);
    var cue = p.appendChild(el('span', { 'class': 'pane-cue', 'aria-hidden': 'true' }));
    cue.appendChild(el('span', {}, 'Details'));
    if (o.fig) {
      var row = p.appendChild(el('div', { 'class': 'pane-fig' }));
      row.appendChild(o.fig);
      if (o.art) row.appendChild(drawArt(o.art));
    }
    if (o.say) p.appendChild(o.say.nodeType ? o.say : el('p', { 'class': 'say' }, o.say));
    if (o.share !== null && o.share !== undefined) {
      var m = el('span', { 'class': 'kmeter', 'aria-hidden': 'true' });
      m.appendChild(el('span')).style.width = Math.max(0, Math.min(100, o.share)) + '%';
      p.appendChild(m);
    }
    if (o.body) p.appendChild(o.body);
    var d = el('div', { 'class': 'pane-more tone-' + o.tone, id: o.id + '-more', role: 'group', 'aria-label': o.title + ', details', hidden: '' });
    var notes = d.appendChild(el('div', { 'class': 'pane-notes' }));
    o.more.forEach(function (x) { if (x) notes.appendChild(x.nodeType ? x : el('p', {}, x)); });
    if (o.chart) { var c = d.appendChild(el('div', { 'class': 'pane-chart' })); o.chart.forEach(function (x) { c.appendChild(x); }); }
    b.addEventListener('click', function () { openPane(grid, b.getAttribute('aria-expanded') === 'true' ? null : p); });
    grid.appendChild(p); grid.appendChild(d);
    if (!state.paneKeys) { // once for the page: Escape closes the open drawer, and turning a tablet joins it again
      state.paneKeys = true;
      document.addEventListener('keydown', function (e) {
        var on = e.key === 'Escape' && !e.target.closest('.dash-filters') && $('.pane.open');
        if (on) { openPane(on.parentNode, null); $('h2 button', on).focus(); }
      });
      window.addEventListener('resize', function () { var on = $('.pane.open'); if (on) joinPane(on); });
    }
    return p;
  }
  // Figures of one row share one size, set by the longest of them, so none is cut and all line up.
  function fitFigures(grid) {
    var full = $('.pane.full', grid), rows = [[], []];
    $all('.pane', grid).forEach(function (p) { if (p !== full) rows[full && full.compareDocumentPosition(p) & 4 ? 1 : 0].push(p); });
    rows.forEach(function (row) {
      var len = Math.max.apply(null, [6].concat(row.map(function (p) { return Number($('.figure', p).getAttribute('data-len')) || 0; })));
      row.forEach(function (p) { p.style.setProperty('--len', String(len)); });
    });
  }
  function setPane(p, on) {
    p.classList.toggle('open', on);
    $('h2 button', p).setAttribute('aria-expanded', String(on));
    $('.pane-cue span', p).textContent = on ? 'Close' : 'Details';
    p.nextElementSibling.hidden = !on;
  }
  // Pane and drawer share one straight side where the pane stands at the edge.
  function joinPane(p) {
    var d = p.nextElementSibling, at = p.offsetLeft - d.offsetLeft;
    [p, d].forEach(function (n) { n.classList.toggle('at-start', at < 2); n.classList.toggle('at-end', d.offsetWidth - at - p.offsetWidth < 2); });
  }
  // p: the pane to open, or null to close the open one. quiet: put back after a redraw, so nothing moves.
  function openPane(grid, p, quiet) {
    var was = $('.pane.open', grid);
    state.dashPane = p ? $('h2 button', p).id : null; // stays open when a filter or fresh figures draw the page again
    var change = function () { if (was) setPane(was, false); if (p) { setPane(p, true); joinPane(p); } };
    if (quiet) change(); else FWMotion.morph(grid, was, p, change);
  }
  // Horizontal bars as a real table (a screen reader reads the figures; the
  // bars are drawing only). series: [{ key, label, cls, text(v), exact(v) }].
  // first: the rows after so many stand in a part of their own, which can be put away.
  function barTable(caption, rowHead, rows, labelOf, series, look, first) {
    var max = 1;
    rows.forEach(function (r) { series.forEach(function (sr) { max = Math.max(max, r[sr.key] || 0); }); });
    // The rows are laid out as a grid, so the table roles are spelt out for screen readers.
    var t = el('table', { 'class': 'hbars' + (series.length > 1 ? ' two' : '') + (look ? ' ' + look : ''), role: 'table' });
    t.appendChild(el('caption', { 'class': 'visually-hidden' }, caption));
    var hr = el('tr', { role: 'row' }); hr.appendChild(el('th', { scope: 'col', role: 'columnheader' }, rowHead));
    series.forEach(function (sr) { hr.appendChild(el('th', { scope: 'col', role: 'columnheader' }, sr.label)); });
    var th = el('thead', { 'class': 'visually-hidden', role: 'rowgroup' }); th.appendChild(hr); t.appendChild(th);
    var tb = el('tbody', { role: 'rowgroup' });
    rows.forEach(function (r, i) {
      var tr = el('tr', { role: 'row' });
      tr.style.setProperty('--r', String(i));
      var name = labelOf(r), th1 = tr.appendChild(el('th', { scope: 'row', role: 'rowheader' }, name.nodeType ? null : name));
      if (name.nodeType) th1.appendChild(name);
      series.forEach(function (sr) {
        var v = r[sr.key] || 0;
        var td = el('td', { title: sr.label + ': ' + sr.exact(v), role: 'cell' });
        var bar = el('span', { 'class': 'hbar ' + sr.cls + (v ? '' : ' zero'), 'aria-hidden': 'true' });
        td.style.setProperty('--f', (v / max).toFixed(3)); // for the bar, and for the amount that travels at its end
        td.appendChild(bar);
        td.appendChild(el('span', { 'class': 'hval', 'aria-hidden': 'true' }, sr.text(v)));
        td.appendChild(el('span', { 'class': 'visually-hidden' }, sr.exact(v)));
        tr.appendChild(td);
      });
      if (i === first) { t.appendChild(tb); tb = el('tbody', { 'class': 'rest', role: 'rowgroup' }); }
      tb.appendChild(tr);
    });
    t.appendChild(tb);
    return t;
  }
  function legend(items) {
    var ul = el('ul', { 'class': 'legend' });
    items.forEach(function (x) { var li = el('li'); li.appendChild(el('span', { 'class': 'sw ' + x[0], 'aria-hidden': 'true' })); li.appendChild(document.createTextNode(x[1])); ul.appendChild(li); });
    return ul;
  }
  var PESO = { text: pesoShort, exact: peso };
  var COUNT = { text: function (v) { return fmt(v); }, exact: function (v) { return fmt(v) + (v === 1 ? ' request' : ' requests'); } };

  // animate: true on the first showing in this page; later redraws (fresh
  // figures arriving, a filter picked) swap the numbers without replaying any movement.
  function renderDashboard(data, animate) {
    var body = $('#dash-body');
    var s = state.session;
    if (animate === undefined) animate = !state.dashShown;
    if (stillMotion()) animate = false;
    state.dashShown = true;
    state.dashStaff = !!data.staff;
    body.setAttribute('aria-busy', 'false');
    if (!data.options || data.fundedRequests === undefined) return; // figures saved by an older version of the site: wait for fresh ones
    syncDash(data.filters);
    dashFilters(data);
    var figs = $('#dash-figures', body);
    if (!figs) { figs = el('div', { id: 'dash-figures' }); body.appendChild(figs); }
    var focused = figs.contains(document.activeElement) ? document.activeElement.id : ''; // fresh figures must not take the keyboard's place away
    figs.textContent = '';
    figs.classList.remove('updating');
    figs.classList.toggle('calm', !animate);
    var said = $('#dash-said', body);
    if (!said) { said = el('p', { 'class': 'visually-hidden', role: 'status', id: 'dash-said' }); body.appendChild(said); }
    said.textContent = 'Showing ' + fmt(data.totalRequests) + (data.totalRequests === 1 ? ' funding request.' : ' funding requests.');

    var staff = !!data.staff;
    if (!staff) {
      var hint = el('p', { 'class': 'dash-hint' }, 'Peso amounts are shown to signed-in staff. ');
      if (!s || !s.signedIn) hint.appendChild(el('a', { href: url('signin') }, 'Sign in'));
      figs.appendChild(hint);
    }
    var grid = el('div', { 'class': 'panes' + (staff ? '' : ' guest') });
    figs.appendChild(grid);
    var fsOn = String(data.filters.fs === undefined ? 'all' : data.filters.fs).split(',');
    var fsNames = (data.options.sources || []).filter(function (x) { return fsOn.indexOf(String(x.id)) >= 0; }).map(function (x) { return x.name; });
    var trend = trendLine(data);
    var count = function (n, one, many) { return fmt(n) + ' ' + (n === 1 ? one : many); };
    var requests = function (n) { return count(n, 'request', 'requests'); };
    var words = function (text) { return el('p', { 'class': 'figure words' }, text); };
    // Which requests the money figures and charts leave out: those with no fund source yet, even under all fund sources (D-110),
    // and those sent back for evaluation, which keep their source but are not counted under it (D-116).
    var out = [];
    if (data.noSourceYet) out.push(requests(data.noSourceYet) + ' with no fund source yet');
    if (data.sentBack) out.push((out.length ? fmt(data.sentBack) : requests(data.sentBack)) + ' returned to the evaluator');
    var leftOut = out.length && data.totalRequests ? 'Left out here: ' + out.join(' and ') + '. They still count in the request figures.' : null;
    var evalShare = data.totalRequests ? pct(data.evaluatedCount, data.totalRequests) : null;
    var evalMore = [data.totalRequests ? evalShare + '% of the requests are evaluated' + (data.waitingCount ? '; ' + fmt(data.waitingCount) + ' still FOR EVALUATION' : '')
      + (data.closedUnseen ? '; ' + fmt(data.closedUnseen) + ' closed before an evaluation (cancelled, lapsed or invalidated).' : '.') : null, 'Every request counts here, with or without a fund source.', trend];
    if (staff) {
      // Money (D-110): the ticked fund sources' total, what is allotted (approved, D-100) and what is left.
      var hasTotal = data.allotment !== null && data.allotment !== undefined;
      var sources = (data.bySource || []).filter(function (r) { return r.allotment !== null; });
      var noTotal = (data.bySource || []).filter(function (r) { return r.allotment === null; }), picked = (data.bySource || []).length;
      var namesOf = function (list) { return list.map(function (r) { return r.name; }).join(', '); };
      var ofTotals = data.approvedOfTotals === undefined ? data.approved || 0 : data.approvedOfTotals; // allotted from the sources that have a total
      // D-192: what is left of a fund is the same whatever region, purpose or equipment is ticked; what is allotted there is not.
      var whole = data.whole || { approved: data.approved || 0, onWay: data.onTheWay || 0, onWayCount: data.onTheWayCount || 0 };
      var narrowed = !!(data.filters.rg || data.filters.pu || data.filters.eq);
      // A fund source without a total: money may be allotted from it, but nothing can be left of it, so it stays out of "left" (D-192).
      var loose = whole.noTotal || [], looseSum = loose.reduce(function (n, r) { return n + r.approved; }, 0);
      var looseLine = loose.length && hasTotal ? peso(looseSum) + ' more is allotted from ' + namesOf(loose) + ', which ' + (loose.length === 1 ? 'has' : 'have') + ' no total in the sheet, so it is not taken off here.' : null;
      var ofTotal = function (n) { return pct(n, data.allotment) + '% of the total funds'; };
      pane(grid, { id: 'kpi-allot', no: '001', tone: 'dark', title: 'Total funds', art: 'coins',
        fig: hasTotal ? figure('figure', data.allotment, animate, pesoShort, peso(data.allotment)) : words('No total'),
        say: fsNames.length === 1 ? fsNames[0] : !fsNames.length ? 'All fund sources added up' : sources.length === 1 ? 'Only ' + sources[0].name + ' has a total' : fmt(sources.length) + ' fund sources added up',
        more: [hasTotal && sources.length !== 1 ? exact('Total funds', data.allotment) : null, sources.length ? 'Only approved requests count as allotted. Amounts on their way are released but not approved yet, so they are not taken off.' : 'None of the fund sources picked has a total in the sheet. Admins add it on the Choices page.',
          sources.length && noTotal.length ? noTotal.map(function (r) {
            var some = [r.approved ? peso(r.approved) + ' is allotted from it' : '', r.onTheWay ? peso(r.onTheWay) + ' is on its way' : ''].filter(Boolean);
            return r.name + ' has no total in the sheet' + (some.length ? '; ' + some.join(' and ') : '') + '.';
          }).join(' ') : null,
          narrowed && sources.length ? 'The table shows each whole fund source, not only the region, purpose or equipment ticked above.' : null],
        chart: sources.length ? [sourceTable(sources)] : null });
      pane(grid, { id: 'kpi-approved', no: '002', tone: 'cream', title: 'Allotted', fig: figure('figure', data.approved || 0, animate, pesoShort, peso(data.approved || 0)),
        say: hasTotal ? ofTotal(ofTotals) : 'No total to compare with', share: hasTotal ? pct(ofTotals, data.allotment) : null,
        more: [exact('Allotted', data.approved || 0), data.approvedCount ? 'The evaluated totals of ' + count(data.approvedCount, 'approved request', 'approved requests') + '.' : narrowed ? 'No approved request matches what is ticked above.' : 'No request approved yet.',
          hasTotal && data.approved - ofTotals > 0.005 ? peso(data.approved - ofTotals) + ' of it comes from ' + (data.approvedNoTotal || []).join(', ') + ', without a total in the sheet, so the share of the total funds leaves it out.' : null,
          narrowed ? 'Only what matches the region, purpose or equipment ticked above. In all, ' + peso(whole.approved) + ' is allotted from ' + (picked === 1 ? 'this fund source.' : 'these ' + fmt(picked) + ' fund sources.') : null, leftOut] });
      pane(grid, { id: 'kpi-left', no: '003', tone: 'cream', title: 'Funds left', fig: hasTotal ? figure('figure', data.left, animate, pesoShort, peso(data.left)) : words('No total'),
        say: !hasTotal ? null : data.left < 0 ? 'More is allotted than the total' : ofTotal(data.left) + (narrowed ? ', whatever is ticked' : ''), share: hasTotal ? pct(Math.max(0, data.left), data.allotment) : null,
        more: [hasTotal ? exact('Funds left', data.left) : null, narrowed ? 'Total funds minus everything allotted from ' + (sources.length === 1 ? 'the fund source' : 'the fund sources') + (noTotal.length ? ' with a total' : '') + ', in every region and for every purpose.' : 'Total funds minus what is allotted.', looseLine,
          sources.length > 1 ? 'What is left of each fund source is in the table under Total funds.' : null,
          whole.onWay ? pesoShort(whole.onWay) + ' more will come off once the ' + (whole.onWayCount === 1 ? 'one released request is' : fmt(whole.onWayCount) + ' released requests are') + ' approved.' : null] });
      pane(grid, { id: 'kpi-eval', no: '004', tone: 'cream', title: 'Requests evaluated', fig: figure('figure', data.evaluatedCount, animate),
        say: 'of ' + requests(data.totalRequests), share: evalShare, more: evalMore });
    } else {
      pane(grid, { id: 'kpi-total', no: '001', tone: 'dark', title: 'Funding requests', fig: figure('figure', data.totalRequests, animate), art: 'coins',
        say: data.waitingCount ? fmt(data.waitingCount) + ' still FOR EVALUATION' : null, more: ['Every request counts here, with or without a fund source.', trend] });
      pane(grid, { id: 'kpi-eval', no: '002', tone: 'cream', title: 'Requests evaluated', fig: figure('figure', data.evaluatedCount, animate),
        say: 'of ' + requests(data.totalRequests), share: evalShare, more: evalMore.slice(0, 2) });
    }

    if (!data.totalRequests) {
      var empty;
      if (data.allRequests) {
        empty = emptyBox('inbox', 'No requests match these filters', 'Try another region, purpose or unit.');
        var reset = el('button', { type: 'button', 'class': 'btn' }, 'Show all requests');
        reset.addEventListener('click', function () { setDash({ fs: 'all', rg: '', pu: '', eq: '' }); });
        empty.appendChild(reset);
      } else {
        empty = emptyBox('inbox', 'No funding requests yet', 'The charts appear here once the first funding request is logged on this site.');
        if (!s || !s.signedIn) empty.appendChild(el('a', { 'class': 'btn', href: url('signin') }, 'Sign in'));
        else if (isNewcomer(s)) empty.appendChild(el('a', { 'class': 'btn', href: url('request') }, 'Request access'));
      }
      figs.appendChild(empty);
      again();
      return;
    }

    // Where every request stands (D-110): every request at each status, fund source or not.
    var ul = el('ul', { 'class': 'stand' });
    data.byStatus.forEach(function (r, i) {
      var li = el('li', { 'class': (/^FOR EVALUATION/i.test(r.status) ? 'attn' : '') + (r.count ? '' : ' zero') });
      li.style.setProperty('--r', String(i));
      li.appendChild(el('b', {}, fmt(r.count)));
      li.appendChild(el('span', {}, r.status));
      ul.appendChild(li);
    });
    pane(grid, { id: 'd-stand', no: '01', tone: 'dark', cls: 'full', title: 'Where every request stands', body: ul,
      more: ['How many requests are at each status, in the order the work moves. Every request counts, with or without a fund source.', 'An orange edge marks the ones that wait for the evaluator.'] });

    var noFunded = data.fundedRequests === 0;
    // none under the ticked sources is not the same as none with a source: the others may be under another one
    var noneYet = data.noSourceYet >= data.totalRequests ? 'No request has a fund source yet'
      : 'No request under ' + (fsNames.length === 1 ? fsNames[0] : fsNames.length ? 'these fund sources' : 'a fund source') + ' yet';
    var noFundedText = noneYet + '. A request gets its fund source when it goes FOR SIGNATURE OF SECTION CHIEFS.';
    // the biggest one goes on the face of the pane, all of them in the drawer
    var most = function (rows, key) { return rows.reduce(function (a, r) { return !a || (r[key] || 0) > (a[key] || 0) ? r : a; }, null); };
    var big = staff ? 'requested' : 'count';
    // whose figure it is, so that it is never taken for the total
    var counted = data.fundedRequests < data.totalRequests ? '. Counts ' + fmt(data.fundedRequests) + ' of ' + requests(data.totalRequests) + '.' : '';
    var whose = function (before, name, rows, all) {
      var p = el('p', { 'class': 'say' }, (staff ? 'requested ' : 'requests ') + before + ' ');
      p.appendChild(el('b', {}, name));
      p.appendChild(document.createTextNode(rows.length < 2 ? counted : counted ? ', the most among ' + fmt(data.fundedRequests) + ' of ' + requests(data.totalRequests) + '.' : ', the most of any ' + all));
      return p;
    };
    var bigFig = function (r) { return !r ? words('None yet') : staff ? figure('figure', r[big] || 0, animate, pesoShort, peso(r[big] || 0)) : figure('figure', r[big] || 0, animate); };
    // Where the funds go (requests with a ticked fund source)
    var topR = noFunded ? null : most(data.byRegion, big);
    pane(grid, { id: 'd-where', no: '02', tone: 'plain', title: 'Where the funds go', fig: bigFig(topR),
      say: topR ? whose(staff ? 'by' : 'from', regionLabel(topR.region), data.byRegion, 'region') : noFunded ? noneYet : 'No requesting office yet',
      more: [staff ? 'Requested and evaluated amounts, by the region of the requesting office.' : 'Requests received and evaluated, by the region of the requesting office.',
        noFunded ? noFundedText : topR ? null : 'No request has a requesting office yet, so there is no region to show.',
        data.noRegion && !noFunded ? fmt(data.noRegion) + (data.noRegion === 1 ? ' request is' : ' requests are') + ' not shown here: no requesting office yet.' : null,
        leftOut],
      chart: topR && [legend(staff ? [['req', 'Requested'], ['eval', 'Evaluated']] : [['req', 'Requests'], ['eval', 'Evaluated']]),
        barTable('Funds by region', 'Region', data.byRegion, function (r) { return regionLabel(r.region); }, staff
          ? [Object.assign({ key: 'requested', label: 'Requested', cls: 'req' }, PESO), Object.assign({ key: 'evaluated', label: 'Evaluated', cls: 'eval' }, PESO)]
          : [Object.assign({ key: 'count', label: 'Requests', cls: 'req' }, COUNT), Object.assign({ key: 'evaluatedCount', label: 'Evaluated', cls: 'eval' }, COUNT)])] });

    // What we fund
    var topP = noFunded ? null : most(data.byPurpose, big);
    pane(grid, { id: 'd-what', no: '03', tone: 'cream', title: 'What we fund', fig: bigFig(topP),
      say: topP ? whose('for', topP.purpose, data.byPurpose, 'purpose') : noneYet,
      more: [(staff ? 'Requested amount' : 'Funding requests') + ' by fund purpose.', noFunded ? noFundedText : null, leftOut],
      chart: topP && [barTable('Requests by fund purpose', 'Purpose', data.byPurpose, function (r) { return r.purpose; },
          [staff ? Object.assign({ key: 'requested', label: 'Requested', cls: 'req' }, PESO) : Object.assign({ key: 'count', label: 'Requests', cls: 'req' }, COUNT)], 'stack')] });

    // Documents to upload (called Ready for review before D-178): checklist documents still missing
    pane(grid, { id: 'd-docs', no: '04', tone: 'plain', title: 'Documents to upload', fig: figure('figure', data.checklistMissing, animate), art: 'checklist',
      say: data.checklistMissing ? 'still missing from the checklists' : 'No open request misses documents',
      more: [data.checklistMissing ? 'A request is ready for review once every document on its checklist is in. This adds up the ones still missing on all of them.' : 'Closed requests are left out.',
        staff && data.checklistMissing ? seeMissing() : null] });

    // Projects missing documents (D-181; per piece of equipment before that). A guest gets the number, never the names.
    var lacking = data.projectsMissing, listed = data.byProject || [];
    pane(grid, { id: 'd-projects', no: '05', tone: 'cream', title: 'Projects missing documents', fig: figure('figure', lacking, animate), art: 'excavator',
      say: !data.projectsTotal ? 'No project yet' : lacking ? 'of ' + count(data.projectsTotal, 'project', 'projects') : 'No open request misses documents',
      more: [lacking ? 'A project counts once, even when several of its requests miss documents. Closed requests are left out.' : data.projectsTotal ? 'Closed requests are left out.' : 'A project appears here with its first request.',
        data.noProjectMissing ? count(data.noProjectMissing, 'request', 'requests') + ' without a project ' + (data.noProjectMissing === 1 ? 'misses ' : 'miss ') + count(data.noProjectDocs, 'document', 'documents') + ' and ' + (data.noProjectMissing === 1 ? 'is' : 'are') + ' not counted here.' : null,
        lacking && !staff ? 'The names of the projects are shown to signed-in staff.' : null, staff && lacking ? seeMissing() : null],
      chart: listed.length ? projectList() : null });
    var forms = shortForms(body); // with the fund sources in the filters
    if (forms) figs.appendChild(forms);
    again(); // last, when the page has its full height again, so it does not jump

    // the five projects missing the most, and all of them (up to the 25 that are sent) at a press
    function projectList() {
      var box = el('div'), title = box.appendChild(el('p', { 'class': 'chart-title' })), b;
      box.appendChild(barTable('Missing documents per project', 'Project', listed, projectLabel,
        [{ key: 'missing', label: 'Missing documents', cls: 'unit', text: function (v) { return fmt(v) + ' missing'; }, exact: function (v) { return count(v, 'document', 'documents') + ' missing on its requests'; } }], 'stack', 5));
      var rest = $('tbody.rest', box);
      if (rest) {
        b = box.appendChild(el('button', { type: 'button', 'class': 'btn all-rows', id: 'all-projects' }));
        b.addEventListener('click', function () { state.allProjects = !state.allProjects; FWMotion.fold(rest, draw, { hold: state.allProjects ? box : b, back: false }); }); // the rows open above the button and push it along; they fold up into it, and it stays under the mouse (D-189)
      }
      function draw() {
        var all = !rest || !!state.allProjects;
        title.textContent = !all || lacking > listed.length ? 'The ' + fmt(all ? listed.length : 5) + ' projects missing the most' : 'Most missing first';
        if (!rest) return;
        rest.hidden = !all;
        b.setAttribute('aria-expanded', String(all));
        b.textContent = all ? 'Show only the first 5' : lacking > listed.length ? 'Show the first ' + fmt(listed.length) + ' projects' : 'Show all ' + fmt(lacking) + ' projects';
      }
      draw();
      return [box];
    }
    function seeMissing() { return el('a', { 'class': 'more', href: url('requests', { sort: 'missing' }) }, 'See the requests missing documents'); }
    function exact(name, v) { var p = el('p', { 'class': 'exact' }, name + ' '); p.appendChild(el('b', {}, peso(v))); return p; }
    function again() {
      fitFigures(grid);
      var b = state.dashPane && document.getElementById(state.dashPane);
      if (b) openPane(grid, b.closest('.pane'), true);
      if (state.backTo) { window.scrollTo(0, state.backTo); state.backTo = 0; } // the same place after a newer version was loaded (D-187)
      if (focused && document.getElementById(focused)) document.getElementById(focused).focus({ preventScroll: true });
    }
  }
  // D-198: "REGION III" is never cut in two at the end of a line; in a list of names the town and the province are enough.
  function siteText(place) { return String(place || '').replace(/REGION (\S+)$/, 'REGION\u00a0$1'); }
  function shortSite(place) { return String(place || '').replace(/, [^,]+$/, ''); }
  function projectLine(p) { return '#' + p.id + ' ' + p.title + (p.place ? ' (' + shortSite(p.place) + ')' : ''); }
  // A project's title with the requests that miss something, each one press away (D-181)
  function projectLabel(r) {
    var f = document.createDocumentFragment(), more = r.requests - r.funds.length;
    f.appendChild(document.createTextNode((r.project || 'Project #' + r.id) + ' '));
    if (r.place) { f.appendChild(el('span', { 'class': 'at' }, siteText(shortSite(r.place)))); f.appendChild(document.createTextNode(' ')); }
    var on = f.appendChild(el('span', { 'class': 'on' }));
    r.funds.forEach(function (q, i) { // with several requests each says how many it misses, so it is clear which to open first
      on.appendChild(el('a', { href: url('fund', { id: q.id }) }, (i ? '' : 'Request ') + '#' + q.id + (r.requests > 1 ? ' (' + fmt(q.missing) + ' missing)' : '')));
      on.appendChild(document.createTextNode(' '));
    });
    if (more > 0) on.appendChild(document.createTextNode('and ' + fmt(more) + ' more'));
    return f;
  }
  // Funds by fund source (staff): total, allotted, left, and what is on its way (D-110)
  function sourceTable(rows) {
    var t = el('table', { 'class': 'srcs' });
    t.appendChild(el('caption', { 'class': 'visually-hidden' }, 'Funds by fund source'));
    var hr = el('tr');
    ['Fund source', 'Total', 'Allotted', 'Left'].forEach(function (h, i) { hr.appendChild(el('th', { scope: 'col', 'class': i ? 'num' : '' }, h)); });
    t.appendChild(el('thead')).appendChild(hr);
    var tb = t.appendChild(el('tbody'));
    rows.forEach(function (r, i) {
      var tr = tb.appendChild(el('tr')); tr.style.setProperty('--r', String(i));
      var nm = tr.appendChild(el('th', { scope: 'row' }, r.name + (r.off ? ' (switched off)' : '')));
      if (r.onTheWay) nm.appendChild(el('span', { 'class': 'way' }, peso(r.onTheWay) + ' on its way'));
      [['Total', r.allotment], ['Allotted', r.approved], ['Left', r.left]].forEach(function (c) { tr.appendChild(el('td', { 'class': 'num' + (c[1] < 0 ? ' over' : ''), 'data-label': c[0] }, peso(c[1]))); });
    });
    return t;
  }

  function dashboardLoading() {
    var body = $('#dash-body');
    body.setAttribute('aria-busy', 'true');
    var figs = $('#dash-figures', body);
    if (!figs) { figs = el('div', { id: 'dash-figures' }); body.appendChild(figs); }
    figs.textContent = '';
    var grid = el('div', { 'class': 'panes skeleton', 'aria-hidden': 'true' });
    ['dark', 'cream', 'cream', 'cream'].forEach(function (tone) {
      var d = el('div', { 'class': 'pane tone-' + tone });
      d.appendChild(el('span')); d.appendChild(el('span', { 'class': 'tall' }));
      grid.appendChild(d);
    });
    figs.appendChild(grid);
    state.dashLoader = loaderIn(body, 'Preparing the dashboard', { scene: 'dashboard' });
  }

  // Shows the last saved figures at once (if any, default view only), then
  // fetches fresh ones. The promise gives null when the fresh figures are the
  // same as the saved ones, so nothing is redrawn and nothing flickers.
  function loadDashboard() {
    var cached = null, raw = isDefaultDash() ? store('tab', DASH_KEY) || 'null' : 'null';
    try { cached = JSON.parse(raw); } catch (e) {}
    if (cached && !cached.options) cached = null; // saved by an older version of the site
    state.dashLoader = null;
    if (cached) renderDashboard(cached); else dashboardLoading();
    var mine = state.dashAsk = (state.dashAsk || 0) + 1;
    return dashCall().then(function (d) {
      if (mine !== state.dashAsk) return null; // a filter was picked meanwhile; its answer wins
      var fresh = JSON.stringify(d);
      if (isDefaultDash()) keepFigures(DASH_KEY, d);
      return cached && fresh === raw ? null : d;
    }, function (e) {
      if (mine !== state.dashAsk) return null;
      if (cached && !isAuthError(e)) return null; // keep the saved figures rather than blank the page
      throw e;
    });
  }

  // ---------- funding requests list ----------
  // One page of 50 at a time. Search, filters and sorting run on the server
  // (Apps Script), so 10,000 requests feel the same as 10. Everything the
  // person picks is written into the web address.
  var RCOLS = [
    { key: 'id', label: 'No.', cls: 'num', sort: 'id' },
    { key: 'received', label: 'Received', cls: 'date', sort: 'received' },
    { key: 'project', label: 'Project', sort: 'project' },
    { key: 'equipment', label: 'Equipment' }, // D-141: the units this request would fund
    { key: 'total', label: 'Amount requested', cls: 'num', sort: 'total' },
    { key: 'status', label: 'Status', sort: 'status' },
    { key: 'missing', label: 'Missing documents', cls: 'num', sort: 'missing' }
  ];
  function peso(n) {
    if (n === null || n === undefined || n === '') return '–';
    return '₱' + Number(n).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function listUrl(over) {
    var L = Object.assign({}, BOOT.list, over || {});
    var extra = {};
    if (L.search) extra.q = L.search;
    if (L.status !== '') extra.st = L.status;
    if (L.purpose) extra.pu = L.purpose;
    if (L.sort !== 'id') extra.sort = L.sort;
    if (L.dir !== 'desc') extra.dir = L.dir;
    if (L.page > 1) extra.pg = L.page;
    return url('requests', extra);
  }
  function statusTone(name) {
    var n = String(name).toUpperCase();
    if (/APPROV|RELEASED|COMPLETE/.test(n)) return 'ok';
    if (/REJECT|DENIED|CANCEL|INVALID|LAPSED|^RETURNED/.test(n)) return 'no'; // RETURNED = back to the requester, usually rejected (D-117)
    return 'wait';
  }

  // D-154: how long a request has stood at its status. Approved and closed requests wait for nobody, so nothing is said.
  function stageDays(n) {
    if (n === null || n === undefined) return '';
    return n === 0 ? 'In this stage since today' : fmt(n) + (n === 1 ? ' day' : ' days') + ' in this stage';
  }

  function renderRequests() {
    var body = $('#requests-body');
    var s = state.session;
    body.textContent = '';
    if (!s.signedIn) {
      var p = el('div', { 'class': 'panel' }); body.appendChild(p);
      signInPanel(p, 'Sign in with Google to see the list of funding requests. Guests can open the dashboard.');
      return;
    }
    if (!isMember(s)) {
      body.appendChild(noRole(s, 'The requests list is for users and admins.'));
      return;
    }
    var form = el('form', { 'class': 'toolbar', role: 'search', 'aria-label': 'Search and filter requests' });
    function field(id, label, control) {
      var f = el('div', { 'class': 'field' });
      f.appendChild(el('label', { 'for': id }, label));
      f.appendChild(control);
      form.appendChild(f);
      return control;
    }
    var search = field('r-search', 'Search', el('input', { id: 'r-search', type: 'search', name: 'q', maxlength: '80', placeholder: 'Project, place, status or #number', autocomplete: 'off' }));
    search.value = BOOT.list.search;
    var status = field('r-status', 'Status', el('select', { id: 'r-status', name: 'st' }));
    var purpose = field('r-purpose', 'Purpose', el('select', { id: 'r-purpose', name: 'pu' }));
    [status, purpose].forEach(function (sel) { sel.appendChild(el('option', { value: '' }, 'All')); });
    var SORTS = [['id:desc', 'Newest first'], ['id:asc', 'Oldest first'], ['waiting:desc', 'Longest waiting'], ['total:desc', 'Largest amount'], ['total:asc', 'Smallest amount'], ['missing:desc', 'Most missing documents'], ['received:desc', 'Latest received']];
    var sortSel = field('r-sort', 'Sort', el('select', { id: 'r-sort', name: 'sort' }));
    var nowSort = BOOT.list.sort + ':' + BOOT.list.dir;
    SORTS.forEach(function (o) { sortSel.appendChild(el('option', { value: o[0] }, o[1])); });
    if (!SORTS.some(function (o) { return o[0] === nowSort; })) sortSel.appendChild(el('option', { value: nowSort }, 'Column you picked'));
    sortSel.value = nowSort;
    var go = el('button', { type: 'submit', 'class': 'btn primary' }, 'Search');
    var acts = el('div', { 'class': 'actions toolbar-actions' }); acts.appendChild(go);
    var clear = el('a', { 'class': 'linkish', href: listUrl({ search: '', status: '', purpose: '', page: 1, sort: 'id', dir: 'desc' }) }, 'Clear');
    acts.appendChild(clear);
    form.appendChild(acts);
    body.appendChild(form);
    // The count is announced; the table itself is not read out on every change.
    var said = el('p', { 'class': 'visually-hidden', role: 'status', id: 'requests-said' });
    body.appendChild(said);
    var region = el('div', { 'class': 'list-region' });
    body.appendChild(region);

    // What is typed in the search box counts with every filter, also when Search was not pressed first (D-192).
    function typedToo(over) { return Object.assign({ search: search.value.trim().slice(0, 80), page: 1 }, over); }
    function apply(over) {
      Object.assign(BOOT.list, over);
      var ns = BOOT.list.sort + ':' + BOOT.list.dir;
      if (!$('option[value="' + ns + '"]', sortSel)) sortSel.appendChild(el('option', { value: ns }, 'Column you picked'));
      sortSel.value = ns;
      history.replaceState(null, '', listUrl());
      loadRequests(region, status, purpose);
    }
    form.addEventListener('submit', function (ev) { ev.preventDefault(); apply(typedToo()); });
    status.addEventListener('change', function () { apply(typedToo({ status: status.value })); });
    purpose.addEventListener('change', function () { apply(typedToo({ purpose: purpose.value })); });
    sortSel.addEventListener('change', function () { var v = sortSel.value.split(':'); apply(typedToo({ sort: v[0], dir: v[1] })); });
    region.addEventListener('click', function (ev) {
      var a = ev.target.closest('a[data-list]');
      if (!a || ev.ctrlKey || ev.metaKey || ev.shiftKey) return;
      ev.preventDefault();
      apply(JSON.parse(a.getAttribute('data-list')));
      var h = $('#requests-title'); if (h) h.focus({ preventScroll: false });
    });
    loadRequests(region, status, purpose);
  }

  function fillMenu(sel, items, chosen) {
    var keep = sel.options[0];
    sel.textContent = '';
    sel.appendChild(keep);
    items.forEach(function (it) {
      var o = el('option', { value: String(it.id) }, it.name + ' (' + fmt(it.count) + ')');
      sel.appendChild(o);
    });
    if (chosen !== '' && !items.some(function (it) { return String(it.id) === String(chosen); })) {
      sel.appendChild(el('option', { value: String(chosen) }, 'Chosen filter (0)'));
    }
    sel.value = chosen;
  }

  // D-156: unit names one by one, so F16-71 never breaks at its dash. The list shows the first three;
  // the request page shows them all, after a press when there are many.
  function unitsInto(box, text, most) {
    var all = String(text || '').split(', ').filter(Boolean);
    box.classList.add('unit-list');
    if (!all.length) { box.textContent = '–'; return; }
    function put(list) { list.forEach(function (u, i) { if (i) box.appendChild(document.createTextNode(', ')); box.appendChild(el('span', {}, u)); }); }
    var rest = all.length - most;
    put(rest > 1 ? all.slice(0, most) : all); // "and 1 more" would take as much room as the unit itself
    return rest > 1 ? { rest: rest, showAll: function () { box.textContent = ''; put(all); } } : null;
  }

  // D-161: the full words, as Chaste gave them. GLOSSARY.md says the same (a test compares the two).
  var SHORT_FORMS = [['FED', 'Floating Equipment Division'], ['BOE', 'Bureau of Equipment'], ['SAA', 'Sub-allotment Advice'],
    ['MOOE', 'Maintenance and Other Operating Expenses'], ['DBA', 'Dredging by Administration'], ['OKB', 'Oplan Kontra Baha'],
    ['OSEC', 'Office of the Secretary'], ['DPCN', 'DPWH Property Code Number'],
    ['DUPA', 'Detailed unit price analysis']];
  // A closed line, like the key of a map: it opens to the short forms that are on this page now, and no others.
  // region: where to look for them. Returns the line, or null when there is nothing to explain.
  function shortForms(region) {
    function here(skip) {
      var walk = document.createTreeWalker(region, NodeFilter.SHOW_TEXT), words = [];
      for (var n; (n = walk.nextNode());) if (!skip || !skip.contains(n)) words.push(n.data);
      var text = words.join(' ');
      return SHORT_FORMS.filter(function (f) { return new RegExp('\\b' + f[0] + '\\b').test(text); });
    }
    if (!here().length) return null;
    var box = el('details', { 'class': 'short-forms' });
    box.appendChild(el('summary', {}, 'What the short forms mean'));
    var dl = box.appendChild(el('dl'));
    box.open = !!state.formsOpen; // stays open when a filter or fresh figures draw the page again
    box.addEventListener('toggle', function () {
      if (box.classList.contains('folding')) return; // on its way shut (D-189)
      state.formsOpen = box.open;
      if (box.open) box._fill();
    });
    var last = '';
    box._fill = function () { // before it opens, so its height is known; looked up again each time: the change history arrives later than the page
      var list = here(box), now = list.map(function (f) { return f[0]; }).join();
      if (now === last) return;
      last = now;
      dl.textContent = '';
      list.forEach(function (f) {
        var row = dl.appendChild(el('div'));
        row.appendChild(el('dt', {}, f[0]));
        row.appendChild(el('dd', {}, f[1]));
      });
    };
    return box;
  }

  // On phones and tablets these tables are laid out as slips; some screen readers then stop calling them
  // tables, so the parts are named outright (like barTable).
  function tableRoles(t) {
    t.setAttribute('role', 'table');
    [['thead, tbody', 'rowgroup'], ['tr', 'row'], ['th', 'columnheader'], ['td', 'cell']].forEach(function (p) {
      $all(p[0], t).forEach(function (x) { x.setAttribute('role', p[1]); });
    });
    return t;
  }

  // ---------- the detailed unit price analysis (DUPA), element by element (D-171 to D-173) ----------
  // One sheet = { item, page, elements: [{ group, name, unit, submitted, evaluated, separateFund, check, off }], subtotals, costs }.
  // A side (submitted, evaluated) = [how many, hours, price of one, amount]: numbers, words such as RENT-FREE, or null.
  var UNIT_GROUPS = [['LABOR', 'Labor'], ['EQUIPMENT', 'Equipment'], ['MATERIALS', 'Materials, fuel and other fees']];
  var UNIT_SIDES = [['submitted', 'As submitted'], ['evaluated', 'As evaluated']];
  var UNIT_CELLS = { LABOR: ['No. of persons', 'No. of hours', 'Hourly rate', 'Amount'], EQUIPMENT: ['No. of units', 'No. of hours', 'Hourly rate', 'Amount'],
    MATERIALS: ['Quantity', '', 'Unit cost', 'Amount'] };
  // The next two do what unitCell_ and checkUnitSheet_ (src/UnitPrices.gs) do; a test compares them.
  function unitCell(v) {
    if (typeof v === 'number') return isFinite(v) && Math.abs(v) < 1e13 ? v : null;
    var t = String(v === null || v === undefined ? '' : v).replace(/(?:[\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180f\u200b-\u200f\u202a-\u202e\u2060-\u206f\u2800\u3164\ufe00-\ufe0f\ufeff\uffa0\ufff9-\ufffb]|\udb40[\udc00-\udfff])+/g, '').replace(/[\u0000-\u001f\u007f-\u009f]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (t.length > 60) t = t.slice(0, 59) + '…';
    if (!t || /^[-–—.\s]+$/.test(t)) return null;
    if (/\.[\d\s]*,/.test(t)) return t.toUpperCase();
    var n = grouped(t.replace(/^[−–](?=\s*[\d₱P])/i, '-').replace(/^(-?)\s*(₱|PHP|P)?\s*/i, '$1'));
    if (/[ ,]/.test(n) && !/^-?\d{1,3}([ ,]\d{3})+(\.\d+)?$/.test(n)) return t.toUpperCase(); // a comma or a space that is not between groups of three (D-192)
    n = n.replace(/[ ,]/g, '');
    return /^-?\d{1,13}(\.\d{1,6})?$/.test(n) ? Number(n) : t.toUpperCase();
  }
  function unitCheck(s) {
    function isNum(v) { return typeof v === 'number'; }
    // An amount with digits that is not a plain number, such as "(4,000.00)": no sum can hold it.
    function odd(x, of) { x.odd = ['submitted', 'evaluated'].filter(function (side) { return typeof of(side) === 'string' && /\d/.test(of(side)); }); if (!x.odd.length) delete x.odd; }
    s.elements.forEach(function (e) {
      odd(e, function (side) { return e[side][3]; });
      e.off = ['submitted', 'evaluated'].filter(function (side) {
        var c = e[side];
        if (!isNum(c[0]) || !isNum(c[2]) || !isNum(c[3])) return false;
        var times = c[0] * (isNum(c[1]) ? c[1] : 1);
        return Math.abs(times * c[2] - c[3]) > Math.abs(times) * 0.005 + 0.011;
      });
      if (!e.off.length) delete e.off;
    });
    s.subtotals.forEach(function (t) {
      odd(t, function (side) { return t[side]; });
      t.off = ['submitted', 'evaluated'].filter(function (side) {
        if (!isNum(t[side])) return false;
        var mine = s.elements.filter(function (e) { return e.group === t.group && !e.separateFund && isNum(e[side][3]); });
        var sum = mine.reduce(function (n, e) { return n + e[side][3]; }, 0);
        return Math.abs(sum - t[side]) > 0.01 * mine.length + 0.051;
      });
      if (!t.off.length) delete t.off;
    });
    return s;
  }
  function unitMoney(v) { return typeof v === 'number' ? '₱' + v.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 4 }) : v; }
  function unitBad(x) { return !!(x.check || x.off || x.odd); }
  function unitOff(s) { return s.elements.concat(s.subtotals).filter(unitBad).length; }
  function unitNum(n) { return n.toLocaleString('en-PH', { maximumFractionDigits: 6 }); }
  // The same sheet written a little differently, as unitSame_ (src/UnitPrices.gs) has it.
  function unitSame(title) { return String(title).toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim(); }
  function unitCount(n) { return fmt(n) + (n === 1 ? ' element' : ' elements'); }
  function apartOf(s) { return s.elements.filter(function (e) { return e.separateFund; }); }
  function unitAdd(list, side) { return list.reduce(function (n, e) { return n + (typeof e[side][3] === 'number' ? e[side][3] : 0); }, 0); }
  // The money of a separate fund that a written sub-total counts after all, all of it or some of the elements; 0 when it does not.
  function unitCounted(s, sum, side) {
    if (typeof sum[side] !== 'number' || !sum.off || sum.off.indexOf(side) < 0) return 0;
    var mine = s.elements.filter(function (e) { return e.group === sum.group && typeof e[side][3] === 'number'; });
    var apart = mine.filter(function (e) { return e.separateFund && e[side][3]; }).map(function (e) { return e[side][3]; });
    var gap = sum[side] - unitAdd(mine.filter(function (e) { return !e.separateFund; }), side), near = 0.01 * mine.length + 0.051, best = 0;
    var tries = apart.length > 10 ? [apart] : [];
    if (!tries.length) for (var m = (1 << apart.length) - 1; m > 0; m--) tries.push(apart.filter(function (v, i) { return m & (1 << i); }));
    tries.forEach(function (t) { var n = t.reduce(function (a, b) { return a + b; }, 0), off = Math.abs(n - gap); if (off <= near) { near = off; best = n; } });
    return best;
  }
  // Why a row says "Check", and what the figures on it do give (D-177), so nobody has to work it out again.
  function unitNotes(s, x) {
    var out = x.check ? ['The AI was not sure of a figure.'] : [], item = x.name !== undefined;
    function as(side) { return side === 'submitted' ? 'As submitted, ' : 'As evaluated, '; }
    (x.odd || []).forEach(function (side) {
      out.push(as(side) + 'the ' + (item ? 'amount' : 'sub-total') + ' "' + (item ? x[side][3] : x[side]) + '" is not a plain number, so ' + (item ? 'it is in no sum here.' : 'it cannot be checked.'));
    });
    return out.concat((x.off || []).map(function (side) {
      if (item) {
        var c = x[side], hours = typeof c[1] === 'number', what = x.group === 'MATERIALS' ? ['quantity', 'unit cost'] : ['number', 'rate'];
        return as(side) + what[0] + (hours ? ' × hours' : '') + ' × ' + what[1] + ' gives ' + peso(c[0] * (hours ? c[1] : 1) * c[2]) + '.';
      }
      var mine = s.elements.filter(function (e) { return e.group === x.group; }), own = mine.filter(function (e) { return !e.separateFund; });
      var gives = peso(unitAdd(own, side)), counted = unitCounted(s, x, side), apart = unitAdd(mine.filter(function (e) { return e.separateFund; }), side);
      var odd = own.filter(function (e) { return e.odd && e.odd.indexOf(side) >= 0; }).length;
      return as(side) + (counted ? 'this counts ' + peso(counted) + ' charged to a separate fund. Without it: ' + gives + '.'
        : (apart ? 'without the ' + peso(apart) + ' of a separate fund, ' : '') + 'the amounts above add up to ' + gives + (odd ? ', not counting ' + fmt(odd) + ' that ' + (odd === 1 ? 'is no plain number' : 'are no plain numbers') : '') + '.');
    }));
  }
  // One side of an element in two lines: the amount (or the words in its place), then what it is made of.
  function unitFigure(e, side) {
    var c = e[side], n = c[0], word = c.filter(function (x) { return typeof x === 'string'; })[0], top = c[3];
    if (c.every(function (x) { return x === null; })) return { top: '–', sub: '' };
    if (top === null) top = word !== undefined ? word : 'No amount';
    function many(one, more) { return typeof n === 'number' ? unitNum(n) + ' ' + (n === 1 ? one : more) : n; }
    var parts = [n === null ? null : e.group === 'LABOR' ? many('person', 'persons') : e.group === 'EQUIPMENT' ? many('unit', 'units') : many(e.unit || '', e.unit || ''),
      typeof c[1] === 'number' ? unitNum(c[1]) + ' h' : c[1], unitMoney(c[2])];
    parts = parts.filter(function (x) { return x !== null && x !== top; }).map(function (x) { return String(x).trim().replace(/^([\d,.]+) (?=.{1,12}$)/, '$1\u00a0'); }); // a line breaks at the ×, not inside a figure
    return { top: typeof top === 'number' ? peso(top) : top, sub: parts.join(typeof c[2] === 'number' ? ' × ' : ', ') };
  }
  // The sheet as a table: Element, As submitted, As evaluated. Narrow places lay each row out as a slip (styles.css).
  // edit = { now, open(x, name), fields(x) } on the review form: every row can be corrected, one at a time.
  // s.all = the name of a table that holds only s.costs: all sheets added up (unitTotals).
  function unitTable(s, edit) {
    var t = el('table', { 'class': 'unit-t' });
    t.appendChild(el('caption', { 'class': 'visually-hidden' }, (s.all || s.item + ': every element') + ', as submitted and as evaluated'));
    var hr = el('tr');
    hr.appendChild(el('th', { scope: 'col' }, s.all || 'Element'));
    UNIT_SIDES.forEach(function (d) { hr.appendChild(el('th', { scope: 'col', 'class': 'num' }, d[1])); });
    t.appendChild(el('thead')).appendChild(hr);
    function section(title) {
      var tb = t.appendChild(el('tbody')), tr = tb.appendChild(el('tr', { 'class': 'unit-group' }));
      tr.appendChild(el('th', { scope: 'rowgroup', colspan: '3' }, title));
      return tb;
    }
    function row(tb, x, cls, name, figure, chips, notes) {
      if (edit && edit.now === x) {
        tb.appendChild(el('tr', { 'class': 'unit-edit' })).appendChild(el('td', { colspan: '3' })).appendChild(edit.fields(x, name));
        return;
      }
      var tr = tb.appendChild(el('tr', cls ? { 'class': cls } : {})), th = tr.appendChild(el('th', { scope: 'row' }));
      th.appendChild(el('span', { 'class': 'unit-name' }, name));
      chips.forEach(function (c) { th.appendChild(el('span', { 'class': 'chip' + (c === 'Check' ? ' wait' : '') }, c)); });
      if (edit) {
        var fix = th.appendChild(el('button', { type: 'button', 'class': 'linkish', 'aria-label': 'Edit ' + name }, 'Edit')); // not "Correct": beside a figure that reads as "this is right"
        fix.addEventListener('click', function () { edit.open(x); });
        fix._unit = x;
      }
      notes.forEach(function (n) { th.appendChild(el('span', { 'class': 'unit-note' }, n)); });
      UNIT_SIDES.forEach(function (d) {
        var v = figure(d[0]), td = tr.appendChild(el('td', { 'class': 'num', 'data-label': d[1] }));
        td.appendChild(el('span', { 'class': 'unit-top' }, v.top));
        if (v.sub) td.appendChild(el('span', { 'class': 'sub' }, v.sub));
      });
    }
    function plain(o) { return function (side) { var v = o[side]; return { top: v === null || v === undefined ? '–' : typeof v === 'number' ? peso(v) : v, sub: '' }; }; }
    UNIT_GROUPS.forEach(function (g) {
      var mine = s.elements.filter(function (e) { return e.group === g[0]; }), sum = s.subtotals.filter(function (x) { return x.group === g[0]; })[0];
      if (!mine.length && !sum) return;
      var tb = section(g[1]);
      mine.forEach(function (e) {
        var chips = [];
        if (e.separateFund) chips.push('Separate fund');
        if (unitBad(e)) chips.push('Check');
        row(tb, e, e.separateFund ? 'apart' : '', e.name, function (side) { return unitFigure(e, side); }, chips, unitNotes(s, e));
      });
      if (sum) row(tb, sum, 'unit-sum', 'Sub-total, ' + g[1].toLowerCase(), plain(sum), unitBad(sum) ? ['Check'] : [], unitNotes(s, sum));
    });
    if (s.costs.length) {
      var cb = s.all ? t.appendChild(el('tbody')) : section('Cost build-up');
      s.costs.forEach(function (c) { row(cb, c, c.sum ? 'unit-sum' : '', c.label, plain(c), [], []); });
    }
    // Laid out as slips, some screen readers stop calling this a table, so its parts are named outright.
    t.setAttribute('role', 'table');
    [['thead, tbody', 'rowgroup'], ['tr', 'row'], ['thead th', 'columnheader'], ['tbody th', 'rowheader'], ['td', 'cell']].forEach(function (p) {
      $all(p[0], t).forEach(function (x) { x.setAttribute('role', p[1]); });
    });
    return t;
  }
  // One sheet, closed until it is pressed: its name, how many elements, how many to look at.
  // o.changed(): the sheet can be corrected (review form), and this is told each time; o.wrong(box): a figure that cannot be kept; o.lead: words before the name.
  function unitSheet(s, o) {
    o = o || {};
    var d = el('details', { 'class': 'read-table unit-sheet' }), name = d.appendChild(el('summary')), body = d.appendChild(el('div', { 'class': 'unit-body' }));
    function title() {
      var off = unitOff(s), apart = apartOf(s).length;
      name.textContent = (o.lead || '') + s.item + ' (' + unitCount(s.elements.length) + (apart ? ', ' + fmt(apart) + ' for a separate fund' : '') + (off ? ', ' + fmt(off) + ' to check' : '') + (s.earlier ? ', kept from an earlier reading' : '') + ')';
    }
    var edit = o.changed ? { now: null, open: open, fields: fields } : null;
    function draw() {
      title();
      body.textContent = '';
      var apart = apartOf(s).length;
      if (apart) {
        var counted = [];
        s.subtotals.forEach(function (t) { UNIT_SIDES.forEach(function (d) { var n = unitCounted(s, t, d[0]); if (n) counted.push('the ' + t.group.toLowerCase() + ' sub-total ' + d[1].toLowerCase() + ' still counts ' + peso(n) + ' of it'); }); });
        body.appendChild(el('p', { 'class': counted.length ? 'notice warn' : 'help' }, unitCount(apart) + ' charged to a separate fund: part of the project, but not to be counted in the amount asked for here.' +
          (counted.length ? ' Here ' + counted.join(', and ') + '.' : '')));
      }
      body.appendChild(unitTable(s, edit));
      if (!edit) return;
      var add = body.appendChild(el('button', { type: 'button', 'class': 'btn unit-add' }, 'Add an element'));
      add.addEventListener('click', function () {
        if (stuck()) return;
        var e = { group: 'LABOR', name: '', unit: '', submitted: [null, null, null, null], evaluated: [null, null, null, null], separateFund: false };
        s.elements.push(e); o.changed();
        open(e);
      });
    }
    // One row at a time: a figure that cannot be kept is put right first.
    function stuck() {
      var bad = $('[aria-invalid="true"]', body);
      if (bad) o.wrong(bad);
      return !!bad;
    }
    function open(x) {
      if (stuck()) return;
      turn(x);
      if (o.go) o.go(); // the file beside the form turns to the page of this sheet
      focusStill($('.unit-edit input', body));
    }
    function close(x) {
      if (stuck()) return;
      turn(null, x);
      focusStill(fixOf(x) || $('.unit-add', body));
    }
    function fixOf(x) { return $all('.linkish', body).filter(function (b) { return b._unit === x; })[0]; }
    // The row itself opens into its boxes, and the one that was open folds back into its row (D-189).
    function turn(x, back) {
      var row = x && fixOf(x) && fixOf(x).closest('tr'), card = $('.unit-edit', body), was = edit.now || back;
      var from = row ? row.offsetHeight : 0, open = card ? card.offsetHeight : 0;
      function top(n) { return n.getBoundingClientRect().top; }
      function now() { return $('.unit-edit', body) || (fixOf(was) && fixOf(was).closest('tr')) || body; }
      FWMotion.fold([], function () { edit.now = x; draw(); }, { host: body, at: top(row || card || $('.unit-add', body)), spot: function () { return top(now()); }, fresh: function () {
        var out = [], c = x && $('.unit-card', body), r = card && fixOf(was) && fixOf(was).closest('tr');
        if (c) out.push({ n: c, a: Math.max(0, from - (c.closest('tr').offsetHeight - c.offsetHeight)) });
        if (r) out.push({ n: r, a: open });
        return out;
      } });
    }
    // What is typed goes into the sheet at once, so Save never misses it.
    function fields(x, what) {
      var card = el('div', { 'class': 'unit-card', role: 'group', 'aria-label': 'Edit ' + (what || 'a new element') });
      // The reason for "Check" stays in sight while the figure is put right (D-177).
      var why = el('div', { 'class': 'unit-why' });
      function again() {
        unitCheck(s); title(); o.changed();
        why.textContent = '';
        unitNotes(s, x).forEach(function (n) { why.appendChild(el('p', { 'class': 'unit-note' }, n)); });
      }
      function field(into, label, value, set, k) {
        var id = 'unit-f' + (++unitSheet.n), w = into.appendChild(el('div', { 'class': 'field' + (k.wide ? ' wide' : k.last ? ' last' : '') }));
        w.appendChild(el('label', { 'for': id }, label));
        var i = w.appendChild(el('input', { id: id, autocomplete: 'off', maxlength: String(k.max || 60) }));
        if (k.caps) i.classList.add('caps');
        i.value = value === null || value === undefined ? '' : typeof value === 'number' ? unitNum(value) : String(value);
        function look() {
          var v = i.value.trim(), bad = k.need ? !v : !k.caps && /\d/.test(v) && typeof unitCell(v) === 'string';
          if (bad) i.setAttribute('aria-invalid', 'true'); else i.removeAttribute('aria-invalid');
          i.setAttribute('data-say', k.need ? 'Every element needs a name.' : label + ' takes a number, or words only, such as RENT-FREE.');
          return v;
        }
        if (k.need) look();
        i.addEventListener('input', function () {
          var v = look();
          set(k.caps ? v.toUpperCase() : unitCell(v));
          delete x.check; // a person looked at it
          again();
        });
      }
      var foot = el('div', { 'class': 'unit-foot' }), sides = el('div', { 'class': 'unit-sides' });
      if (!x.elements && x.name !== undefined) {
        var top = card.appendChild(el('div', { 'class': 'unit-grid names' }));
        field(top, 'Element', x.name, function (v) { x.name = v; }, { caps: true, need: true, max: 200, wide: true });
        var kw = top.appendChild(el('div', { 'class': 'field' })), kid = 'unit-f' + (++unitSheet.n);
        kw.appendChild(el('label', { 'for': kid }, 'Kind'));
        var kind = kw.appendChild(el('select', { id: kid }));
        UNIT_GROUPS.forEach(function (g) { kind.appendChild(el('option', { value: g[0] }, g[1].split(',')[0])).selected = g[0] === x.group; });
        field(top, 'Unit', x.unit, function (v) { x.unit = v; }, { caps: true, max: 20 });
        kind.addEventListener('change', function () {
          var bad = $('[aria-invalid="true"]', sides); // its box is about to be drawn again
          if (bad) { kind.value = x.group; o.wrong(bad); return; }
          x.group = kind.value;
          if (x.group === 'MATERIALS') { x.submitted[1] = null; x.evaluated[1] = null; }
          figures(); again();
        });
        var lab = foot.appendChild(el('label', { 'class': 'unit-apart' })), apart = lab.appendChild(el('input', { type: 'checkbox' }));
        apart.checked = !!x.separateFund;
        lab.appendChild(el('span', {}, 'Charged to a separate fund'));
        apart.addEventListener('change', function () { x.separateFund = apart.checked; again(); });
        var rm = foot.appendChild(el('button', { type: 'button', 'class': 'btn quiet' }, 'Remove'));
        rm.addEventListener('click', function () {
          var at = s.elements.indexOf(x);
          s.elements.splice(at, 1); unitCheck(s); o.changed();
          card.textContent = ''; // its boxes no longer count
          close(s.elements[at] || s.elements[at - 1]);
        });
      } else card.appendChild(el('p', { 'class': 'unit-side' }, what));
      function figures() {
        sides.textContent = '';
        if (x.name === undefined) {
          var g2 = sides.appendChild(el('div', { 'class': 'unit-grid' }));
          UNIT_SIDES.forEach(function (d) { field(g2, d[1], x[d[0]], function (v) { x[d[0]] = v; }, {}); });
          return;
        }
        UNIT_SIDES.forEach(function (d) {
          var g = sides.appendChild(el('div', { role: 'group', 'aria-label': d[1] }));
          g.appendChild(el('p', { 'class': 'unit-side' }, d[1]));
          var grid = g.appendChild(el('div', { 'class': 'unit-grid' }));
          UNIT_CELLS[x.group].forEach(function (label, i) {
            // A material has no hours, unless the file gave some.
            if (label || x[d[0]][i] !== null) field(grid, label || 'No. of hours', x[d[0]][i], function (v) { x[d[0]][i] = v; }, { last: i === 3 });
          });
        });
      }
      figures();
      unitNotes(s, x).forEach(function (n) { why.appendChild(el('p', { 'class': 'unit-note' }, n)); });
      card.appendChild(why);
      card.appendChild(sides);
      card.appendChild(el('p', { 'class': 'help' }, x.name !== undefined ? 'Type what the file says. The amount and the sub-totals are not worked out again.' : 'Type what the file says, even when it does not add up.'));
      if (o.go && o.page) foot.appendChild(el('button', { type: 'button', 'class': 'btn quiet unit-page' }, 'Show page ' + o.page)).addEventListener('click', function () { o.go(true); });
      foot.appendChild(el('button', { type: 'button', 'class': 'btn' }, 'Done')).addEventListener('click', function () { close(x); });
      card.appendChild(foot);
      // Enter keeps this row; it never saves the whole form by surprise.
      card.addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); close(x); } });
      return card;
    }
    d.addEventListener('toggle', function () { if (d.open && o.go && !d.classList.contains('folding')) o.go(); });
    draw();
    return d;
  }
  unitSheet.n = 0;
  // The DUPA sheets on the review form. The first reading names them; their elements are read next, while the person checks the rest.
  // Each sheet has its own line in the file's order. ask(list) asks the back office for these sheets; without ask they are the saved ones,
  // open to corrections (a change made by hand). o = { tick(item, name, by, page, top), changed(), wrong(box) }.
  function unitReview(list, ask, o) {
    var refs = list.map(function (r) { return { title: r.title || r.item, page: r.page || 0, top: r.top || 0, state: ask ? 'loading' : 'ready', sheet: ask ? null : r, why: '', box: el('div', { 'class': 'read-item tick-head is-table' }) }; });
    var news = el('div', { 'class': 'unit-news' }), line = news.appendChild(el('p', { role: 'status' }));
    var again = el('button', { type: 'button', 'class': 'btn' }, 'Read them again');
    again.addEventListener('click', function () { line.setAttribute('tabindex', '-1'); line.focus(); load(of('failed')); });
    function of(state) { return refs.filter(function (r) { return r.state === state; }); }
    function sheets(n) { return fmt(n) + (n === 1 ? ' DUPA sheet' : ' DUPA sheets'); }
    function say() {
      var wait = of('loading').length, bad = of('failed'), ok = of('ready');
      line.textContent = !refs.length ? 'The AI found no detailed unit price analysis (DUPA) in this file.'
        : wait ? 'The AI is now reading every element of ' + sheets(wait) + '. This can take a few minutes: check the rest meanwhile.'
        : (ok.length ? sheets(ok.length) + ' read: ' + unitCount(ok.reduce(function (n, r) { return n + r.sheet.elements.length; }, 0)) + '.' : '') +
          (bad.length ? (ok.length ? ' ' : '') + 'Not read: ' + bad.map(function (r) { return r.title; }).join(', ') + '. ' + bad[0].why : '');
      if (bad.length && !wait) news.appendChild(again); else if (again.parentNode) news.removeChild(again);
    }
    function paint(r) {
      r.box.textContent = '';
      r.box.setAttribute('aria-busy', String(r.state === 'loading'));
      if (r.state !== 'ready') {
        r.box.appendChild(el('p', { 'class': 'unit-wait' }, 'DUPA: ' + r.title + (r.state === 'loading' ? ' (reading every element…)' : ' (not read)')));
        return;
      }
      // Only the person's own tick counts here: correcting one figure does not mean that the whole sheet was looked at.
      if (ask) r.box.appendChild(o.tick(el('span'), r.title, unitOff(r.sheet) ? '' : 'ai', r.page, r.top));
      if (r.out) { r.box.appendChild(el('p', { 'class': 'unit-wait' }, 'Taken out when you save: ' + r.title)); return; }
      r.box.appendChild(unitSheet(r.sheet, { changed: o.changed, wrong: o.wrong, lead: ask ? 'DUPA: ' : '', page: r.page, go: r.page ? function (up) { o.go(r.page, r.top, up); } : null }));
      // A copy kept from an earlier reading may be the same sheet under another name: the person can take it out (D-177).
      if (!ask && r.sheet.earlier && refs.some(function (q) { return !q.sheet.earlier && q.sheet.elements.some(function (e) { return r.sheet.elements.some(function (m) { return m.group === e.group && m.name === e.name; }); }); })) {
        var box = r.box.appendChild(el('div', { 'class': 'unit-twice' })), hint = el('p', { 'class': 'help', role: 'status' }), gone = el('button', { type: 'button', 'class': 'btn stop' }, 'Hold to take this sheet out');
        box.appendChild(el('p', { 'class': 'help' }, 'Kept from an earlier reading. Take it out only when the same sheet is here under another name.'));
        box.appendChild(gone); box.appendChild(hint);
        FWMotion.hold(gone, { alone: true, plain: 'Take this sheet out', hint: hint, confirm: function () { r.out = true; r.sheet.elements = []; r.sheet.twice = true; paint(r); o.changed(); var p = $('p', r.box); p.setAttribute('tabindex', '-1'); p.focus(); } });
      }
    }
    function load(some) {
      some.forEach(function (r) { r.state = 'loading'; paint(r); });
      say(); o.changed();
      ask(some.map(function (r) { return { title: r.title, page: r.page }; })).then(function (a) {
        some.forEach(function (r) {
          r.sheet = a.sheets.filter(function (s) { return s.item === r.title; })[0] || null;
          r.state = r.sheet ? 'ready' : 'failed'; r.why = r.sheet ? '' : 'Read them again, or save without them: they stay in the file.';
        });
      }, function (e) { some.forEach(function (r) { r.state = 'failed'; r.why = niceError(e); }); }).then(function () { some.forEach(paint); say(); o.changed(); });
    }
    refs.forEach(paint);
    if (ask) say();
    return { refs: refs, news: news, start: function () { if (ask && refs.length) load(refs); },
      sheets: function () { return of('ready').map(function (r) { return r.sheet; }); },
      waiting: function () { return of('loading').length > 0; },
      missing: function () { return refs.filter(function (r) { return r.state !== 'ready'; }).map(function (r) { return r.title; }); } };
  }
  // Above the sheets: what the office asked for against what was allowed, over all sheets, what another fund pays, and what to look at (D-177).
  function unitTotals(u) {
    var box = el('div', { 'class': 'unit-all' }), mine = [], apart = [], names = [], look = [];
    function few(list) { return list.slice(0, 5).join(', ') + (list.length > 5 ? ' and ' + fmt(list.length - 5) + ' more' : ''); }
    u.sheets.forEach(function (s) {
      s.elements.forEach(function (e) { if (e.separateFund) { apart.push(e); names.push(e.name + ' (' + s.item + ')'); } else mine.push(e); });
      var bad = s.elements.concat(s.subtotals).filter(unitBad).map(function (x) { return x.name !== undefined ? x.name : x.group.toLowerCase() + ' sub-total'; });
      if (bad.length) look.push(s.item + ': ' + few(bad));
    });
    // Figures but no amount that can be added, and no word such as RENT-FREE or OMIT that says why: the sums are without it, so say so.
    function bare(e, side) {
      var c = e[side];
      return typeof c[3] !== 'number' && ((e.odd && e.odd.indexOf(side) >= 0) || (c.some(function (x) { return x !== null; }) && !c.some(function (x) { return typeof x === 'string' && !/\d/.test(x); })));
    }
    var out = mine.filter(function (e) { return bare(e, 'submitted') || bare(e, 'evaluated'); }).length;
    function any(list, side) { return list.some(function (e) { return typeof e[side][3] === 'number'; }); }
    function sum(list, side) { return any(list, side) ? unitAdd(list, side) : 'No amount'; }
    function line(label, list, all) { return { label: label, submitted: sum(list, 'submitted'), evaluated: sum(list, 'evaluated'), sum: all }; }
    var rows = UNIT_GROUPS.map(function (g) { return [g[1], mine.filter(function (e) { return e.group === g[0]; })]; }).filter(function (g) { return g[1].length; }).map(function (g) { return line(g[0], g[1]); });
    if (rows.length) {
      rows.push(line('Together', mine, true));
      box.appendChild(unitTable({ all: 'All sheets added up', elements: [], subtotals: [], costs: rows }));
    }
    if (look.length) box.appendChild(el('p', { 'class': 'notice warn' }, 'Look at the file for ' + look.slice(0, 5).join('; ') + (look.length > 5 ? '; and ' + fmt(look.length - 5) + ' more sheets' : '') + '.'));
    var old = u.sheets.filter(function (s) { return s.earlier; }).map(function (s) { return s.item; });
    if (old.length) box.appendChild(el('p', { 'class': 'notice warn' }, 'Kept from an earlier reading, because the last one did not bring ' + (old.length === 1 ? 'it' : 'them') + ': ' + few(old) + '. If a sheet is here twice under two names, its amounts are counted twice.'));
    var silent = apart.filter(function (e) { return !any([e], 'submitted') && !any([e], 'evaluated'); }).length;
    if (apart.length) box.appendChild(el('p', {}, 'Left out of these sums, because a separate fund pays: ' + few(names) + '. ' +
      (UNIT_SIDES.some(function (d) { return any(apart, d[0]); }) ? 'Their amounts: ' + UNIT_SIDES.map(function (d) { return (any(apart, d[0]) ? peso(unitAdd(apart, d[0])) : 'no amount given') + ' ' + d[1].toLowerCase(); }).join(', ') + '.' + (silent ? ' ' + fmt(silent) + ' of them ' + (silent === 1 ? 'has' : 'have') + ' no amount on the sheet.' : '') : 'The sheets give no amounts for them.')));
    box.appendChild(el('p', { 'class': 'help' }, 'Added up by this site from the amounts in the sheets below, before overhead and tax, so it is not meant to match the evaluated total.' +
      (out ? ' ' + unitCount(out) + (out === 1 ? ' has' : ' have') + ' no amount that can be added.' : '') + (u.missing.length ? ' Sheets that are only in the file are not in it.' : '')));
    return box;
  }
  // On the request page: every element kept with this request, sheet by sheet, for whoever has to look back at it later.
  function unitSaved(f) {
    var u = f.units, sec = el('section', { 'class': 'fund-block', 'aria-labelledby': 'units-title', id: 'unit-prices' });
    sec.appendChild(el('h2', { id: 'units-title' }, 'Detailed unit prices (DUPA)'));
    if (!u) {
      sec.appendChild(el('p', { 'class': 'help' }, 'The labor, equipment and materials of the DUPA are not kept with this request yet.' + (amountHold(f) ? '' : ' Press "Read the file again with AI" to add them.')));
      return sec;
    }
    var from = sec.appendChild(el('p', { 'class': 'help' }, u.sheets.length || u.missing.length ? 'Every element, as the office submitted it and as it was evaluated' : 'The AI found no detailed unit price analysis in the program of work'));
    if (u.document) { from.appendChild(document.createTextNode(', ')); from.appendChild(fileLink(f, u.document)); }
    var newest = programFile(f);
    from.appendChild(document.createTextNode('.' + (u.document && newest && newest.id > u.document ? ' The newer program of work, file #' + newest.id + ', has not been read yet.' : '')));
    if (u.sheets.length) {
      from.appendChild(document.createTextNode(' "Check" means that figures do not work out, so look at the file.'));
      sec.appendChild(unitTotals(u));
    }
    u.sheets.forEach(function (s) { sec.appendChild(unitSheet(s)); });
    if (u.missing.length) sec.appendChild(el('p', { 'class': 'notice warn' }, 'Not kept with this request, only in the file: ' + u.missing.join(', ') + '.'));
    return sec;
  }

  function requestsTable(res) {
    var t = el('table', { 'class': 'ledger list requests' });
    t.appendChild(el('caption', { 'class': 'visually-hidden' }, 'Funding requests, page ' + res.page + ' of ' + res.pages));
    var hr = el('tr');
    RCOLS.forEach(function (c) {
      var th = el('th', { scope: 'col', 'class': c.cls || '' });
      if (!c.sort) { th.textContent = c.label; hr.appendChild(th); return; } // several units in one cell: nothing to sort by (D-192)
      var on = BOOT.list.sort === c.sort;
      if (on) th.setAttribute('aria-sort', BOOT.list.dir === 'asc' ? 'ascending' : 'descending');
      var next = { sort: c.sort, dir: on && BOOT.list.dir === 'desc' ? 'asc' : 'desc', page: 1 };
      var a = el('a', { href: listUrl(next), 'data-list': JSON.stringify(next), 'class': 'sorter' + (on ? ' on' : '') }, c.label);
      a.appendChild(icon(on && BOOT.list.dir === 'asc' ? 'up' : 'down', 'sort-icon'));
      th.appendChild(a);
      hr.appendChild(th);
    });
    var thead = el('thead'); thead.appendChild(hr); t.appendChild(thead);
    var tb = el('tbody');
    var frag = document.createDocumentFragment();
    res.rows.forEach(function (r) {
      var tr = el('tr');
      var c;
      c = cell('No.', 'num'); c.v.appendChild(el('a', { href: url('fund', { id: r.id }), 'aria-label': 'Open request #' + r.id }, '#' + r.id)); tr.appendChild(c.td);
      c = cell('Received', 'date'); c.v.textContent = r.received || '–'; tr.appendChild(c.td);
      c = cell('Project');
      c.v.appendChild(el('span', { 'class': 'main' }, r.project || 'Project not read yet'));
      if (r.place) c.v.appendChild(el('span', { 'class': 'sub site' }, siteText(r.place))); // D-198: beside the name, not in it
      c.v.appendChild(el('span', { 'class': 'sub' }, [r.purpose, r.source].filter(Boolean).join(' · ') || 'Purpose not set'));
      tr.appendChild(c.td);
      c = cell('Equipment');
      var more = unitsInto(c.v, r.equipment, 3);
      if (more) c.v.appendChild(document.createTextNode(' and ' + fmt(more.rest) + ' more'));
      if (!r.equipment) c.td.classList.add('none');
      tr.appendChild(c.td);
      c = cell('Amount requested', 'num'); c.v.textContent = peso(r.total);
      if (r.evaluated !== null && r.evaluated !== undefined) c.v.appendChild(el('span', { 'class': 'sub' }, 'Evaluated ' + peso(r.evaluated)));
      tr.appendChild(c.td);
      c = cell('Status'); c.v.appendChild(el('span', { 'class': 'chip dot ' + statusTone(r.status) }, r.status));
      if (stageDays(r.days)) c.v.appendChild(el('span', { 'class': 'sub' }, stageDays(r.days)));
      tr.appendChild(c.td);
      c = cell('Missing documents', 'num'); c.v.textContent = fmt(r.missing); if (r.missing) c.td.classList.add('warn'); tr.appendChild(c.td);
      frag.appendChild(tr);
    });
    tb.appendChild(frag);
    t.appendChild(tb);
    return tableRoles(t);
  }

  function pager(res) {
    var nav = el('nav', { 'class': 'pager', 'aria-label': 'Pages' });
    var from = res.total ? (res.page - 1) * res.size + 1 : 0, to = Math.min(res.total, res.page * res.size);
    nav.appendChild(el('p', { 'class': 'pager-count' }, fmt(from) + '–' + fmt(to) + ' of ' + fmt(res.total) + (res.total !== res.all ? ' (filtered from ' + fmt(res.all) + ')' : '')));
    var btns = el('div', { 'class': 'actions' });
    function link(label, page, rel) {
      if (page < 1 || page > res.pages || page === res.page) {
        btns.appendChild(el('span', { 'class': 'btn', 'aria-disabled': 'true' }, label));
        return;
      }
      btns.appendChild(el('a', { 'class': 'btn', href: listUrl({ page: page }), 'data-list': JSON.stringify({ page: page }), rel: rel }, label));
    }
    link('Previous', res.page - 1, 'prev');
    btns.appendChild(el('span', { 'class': 'pager-page' }, 'Page ' + fmt(res.page) + ' of ' + fmt(res.pages)));
    link('Next', res.page + 1, 'next');
    nav.appendChild(btns);
    return nav;
  }

  var listSeq = 0, listLoader = null;
  // Saved request pages (D-065): up to 8 recent views, kept for this browser tab only.
  function listArgs(L) { return { page: L.page, size: 50, search: L.search, status: L.status, purpose: L.purpose, sort: L.sort, dir: L.dir }; }
  function listAll() { var all = null; try { all = JSON.parse(store('tab', LIST_KEY) || 'null'); } catch (e) {} return all || []; }
  function listSaved(args) {
    var k = JSON.stringify(args), hit = listAll().filter(function (x) { return x.k === k; })[0];
    return hit ? hit.v : null;
  }
  function listSave(args, res) {
    if (!token()) return; // signed out while the list was on its way
    var k = JSON.stringify(args);
    store('tab', LIST_KEY, JSON.stringify([{ k: k, v: res }].concat(listAll().filter(function (x) { return x.k !== k; })).slice(0, 8)));
  }
  // Fetch the first page quietly once sign-in is known, so opening Requests needs no wait.
  function prefetchRequests() {
    var args = listArgs({ page: 1, search: '', status: '', purpose: '', sort: 'id', dir: 'desc' });
    if (listSaved(args)) return;
    call('listRequests', args).then(function (res) { listSave(args, res); }, function () {});
  }

  function loadRequests(region, statusSel, purposeSel) {
    var seq = ++listSeq;
    var args = listArgs(BOOT.list), saved = listSaved(args);
    if (saved) {
      // Show the saved page straight away (no loading screen), then check quietly for changes.
      if (listLoader) { listLoader.stop(); listLoader = null; }
      drawList(region, saved, statusSel, purposeSel);
      call('listRequests', args).then(function (res) {
        if (seq !== listSeq) return;
        listSave(args, res);
        if (JSON.stringify(res) !== JSON.stringify(saved)) drawList(region, res, statusSel, purposeSel, true);
      }).catch(function (e) {
        if (seq === listSeq && isAuthError(e)) { setToken(''); start(); }
      });
      return;
    }
    if (listLoader) { listLoader.stop(); listLoader = null; }
    region.setAttribute('aria-busy', 'true');
    var old = $('table', region);
    if (old) {
      old.classList.add('stale');
    } else {
      region.textContent = '';
      var t = requestsTable({ rows: [], page: 1, pages: 1 });
      for (var i = 0; i < 6; i++) {
        var tr = el('tr', { 'class': 'skeleton', 'aria-hidden': 'true' });
        RCOLS.forEach(function (c) { var x = cell(c.label); x.v.appendChild(el('span')); tr.appendChild(x.td); });
        $('tbody', t).appendChild(tr);
      }
      region.appendChild(t);
    }
    var prev = $('.loading-screen', region); if (prev) prev.parentNode.removeChild(prev);
    var ld = listLoader = loaderIn(region, old ? 'Loading the next page' : 'Gathering funding requests', old ? { compact: true } : { scene: 'update' });
    call('listRequests', args).then(function (res) {
      if (seq !== listSeq) return null;
      return ld.done().then(function () { return res; });
    }).then(function (res) {
      if (!res || seq !== listSeq) return;
      listLoader = null;
      listSave(args, res);
      drawList(region, res, statusSel, purposeSel);
    }).catch(function (e) {
      ld.stop();
      if (seq !== listSeq) return;
      listLoader = null;
      if (isAuthError(e)) { setToken(''); start(); return; }
      errorBox(region, 'the requests', e, function () { loadRequests(region, statusSel, purposeSel); });
    });
  }

  // quiet: a background refresh found changes; swap the rows without the slide-in.
  function drawList(region, res, statusSel, purposeSel, quiet) {
    var L = BOOT.list;
    region.setAttribute('aria-busy', 'false');
    region.textContent = '';
    var said = $('#requests-said');
    if (said) said.textContent = fmt(res.total) + (res.total === 1 ? ' request' : ' requests') + ', page ' + fmt(res.page) + ' of ' + fmt(res.pages);
    BOOT.list.page = res.page;
    store('tab', LIST_AT_KEY, listUrl().slice(BOOT.baseUrl.length)); // D-192: the way back leads here, not to page 1 of everything
    fillMenu(statusSel, res.statuses, L.status);
    fillMenu(purposeSel, res.purposes, L.purpose);
    var head = el('h2', { id: 'requests-title', 'class': 'list-title', tabindex: '-1' }, fmt(res.total) + (res.total === 1 ? ' request' : ' requests'));
    var top = region.appendChild(el('div', { 'class': 'list-head' }));
    top.appendChild(head);
    if (!res.total) {
      var filtered = res.all > 0;
      var empty = filtered
        ? emptyBox('inbox', 'No request matches', 'Try another word, or clear the filters to see all ' + fmt(res.all) + ' requests.')
        : emptyBox('inbox', 'No funding requests yet', 'Requests appear here once the first one is logged on this site.');
      if (filtered) empty.appendChild(el('a', { 'class': 'btn', href: listUrl({ search: '', status: '', purpose: '', page: 1 }), 'data-list': JSON.stringify({ search: '', status: '', purpose: '', page: 1 }) }, 'Clear filters'));
      region.appendChild(empty);
      return;
    }
    var wrap = el('div', { 'class': 'table-scroll' + (quiet || stillMotion() ? '' : ' enter') });
    wrap.appendChild(requestsTable(res));
    $all('tbody tr', wrap).forEach(function (tr, i) { if (i < 12) tr.style.setProperty('--r', String(i)); });
    region.appendChild(wrap);
    var forms = shortForms($('#requests-body')); // with the names in the Status filter
    if (forms) top.appendChild(forms);
    region.appendChild(pager(res));
  }

  // ---------- one funding request (slice 3) ----------
  function renderFund() {
    var body = $('#fund-body');
    var s = state.session;
    body.textContent = '';
    if (!s.signedIn) {
      var p = el('div', { 'class': 'panel' }); body.appendChild(p);
      signInPanel(p, 'Sign in with Google to open a funding request. Guests can open the dashboard.');
      return;
    }
    if (!isMember(s)) {
      body.appendChild(noRole(s, 'Funding requests are for users and admins.'));
      return;
    }
    if (!BOOT.focusId) {
      var e = emptyBox('inbox', 'No request chosen', 'Open a request from the list to see its allotment.');
      e.appendChild(el('a', { 'class': 'btn', href: url('requests') }, 'Go to the list'));
      body.appendChild(e);
      return;
    }
    var was = store('tab', LIST_AT_KEY) || '';
    if (/^\?page=requests(&(q|st|pu|sort|dir|pg)=[^&#]*)*$/.test(was)) $('[data-page="fund"] .back a').setAttribute('href', BOOT.baseUrl + was);
    loadFund(body);
  }

  // o.again: after a save the page stays, dimmed, until the fresh one is in (D-166); o.show: the part to bring into view and light up;
  // o.done: an open allotment is saved or given up, so it may go; o.old: this page was out of date: what to say where the person pressed.
  // Returns false when the page is left as it is, because an allotment is open that would be cleared (D-192).
  function loadFund(region, o) {
    o = o || {};
    if (o.again && !o.done && $('.allot-editor:not(.leaving)', region)) { state.behind = true; return false; }
    state.behind = false;
    var typed = o.again ? typedOnFund(region, o) : o.typed;
    region.setAttribute('aria-busy', 'true');
    if (o.again) FWMotion.hush(region, true); else { region.textContent = ''; dropPreviews(); }
    var ld = o.again ? { done: function () { return Promise.resolve(); }, stop: function () {} } : loaderIn(region, 'Opening request #' + BOOT.focusId, { scene: 'update' });
    call('fund', BOOT.focusId).then(function (f) {
      return ld.done().then(function () { return f; });
    }).then(function (f) {
      var at = window.scrollY;
      if (o.again) dropPreviews();
      listReady(region);
      region.textContent = '';
      $('#fund-title').textContent = 'Request #' + f.id;
      $('#fund-sub').textContent = f.project || 'Project not read yet'; $('#fund-sub').classList.toggle('name', !!f.project);
      workSite(f);
      document.title = 'Request #' + f.id + ' · Funding requests';
      region.appendChild(fundFacts(f));
      // D-168: a request is a folder with three dividers, so each part fits on a screen instead of one page four screens long.
      // Status and documents: where it stands on the left (with the SAA number and "change a detail"), its papers on the right.
      var work = el('div', { 'class': 'work-pair' }), side = el('div', { 'class': 'work-side' });
      if ((f.canEvaluate && f.choices) || f.saaStatus || f.saa) {
        var card = side.appendChild(el('div', { 'class': 'fund-card' }));
        if (f.canEvaluate && f.choices) card.appendChild(evaluateBlock(f, region));
        if (f.saaStatus || f.saa) card.appendChild(saaBlock(f, region));
      }
      if (f.changesReady || (f.changes && f.changes.length)) side.appendChild(el('div', { 'class': 'fund-card' })).appendChild(changeBlock(f, region)); // D-132
      if (side.firstChild) work.appendChild(side);
      if (f.checklist) work.appendChild(checklistBlock(f, region));
      // Evaluation: the amounts, then what else was read from the same file (D-141).
      var money = el('div');
      money.appendChild(allotmentBlock(f, region));
      if (f.units || (f.canEvaluate && f.aiReady && f.lastReadDocId !== null && f.lastReadDocId !== undefined)) money.appendChild(unitSaved(f)); // D-171
      if (f.read && (f.read.tables.length || f.read.details.length || f.read.leftOut || f.read.detailsLeftOut)) money.appendChild(readBlock(f));
      // D-128: the history is asked for after the page shows (an older back office still sends it with the page)
      var past = el('div');
      past.appendChild(f.history && !f.history.later ? historyBlock(f.history, f) : historyLater(f));
      fundParts(region, [['work', 'Status and documents', work], ['evaluation', 'Evaluation', money], ['history', 'History', past]]);
      var forms = shortForms(region);
      if (forms) region.appendChild(forms);
      if (o.again) {
        window.scrollTo({ top: at, behavior: 'instant' });
        FWMotion.move(region, [{ opacity: 0.4 }, { opacity: 1 }], { duration: 240, easing: 'ease-out' });
        savedHere(o.show ? $(o.show, region) : null);
        if (o.old) sayOld(region, o);
      }
      putBackOnFund(region, typed);
    }).catch(function (e) {
      ld.stop();
      FWMotion.hush(region, false);
      if (isAuthError(e) && !(typed && typed.length)) { setToken(''); start(); return; }
      if (/was not found|not a request number/.test(String(e && e.message))) {
        region.setAttribute('aria-busy', 'false');
        region.textContent = '';
        var box = emptyBox('inbox', 'Request #' + BOOT.focusId + ' was not found', 'It may have a different number. Search for it in the list.');
        box.appendChild(el('a', { 'class': 'btn', href: url('requests') }, 'Go to the list'));
        region.appendChild(box);
        return;
      }
      errorBox(region, 'request #' + BOOT.focusId, e, function () { loadFund(region, { typed: typed }); }); // what was typed comes back with it
      if (isAuthError(e)) signInHere($('.notice.error p', region), e, { why: 'the page could not be loaded again', then: 'press “Try again”' });
    });
  }

  // D-192: saving one thing never clears what is typed in another form of the page. What was just saved starts empty again.
  var FUND_FORMS = [['#evaluation', ['e-status', 'e-source', 'e-remarks']], ['#saa-title', ['s-no']], ['#changes', ['chg-field', 'chg-value', 'chg-reason']], ['#ad-form', ['ad-pick', 'ad-name', 'ad-file']]];
  function typedOnFund(region, o) {
    var kept = [];
    FUND_FORMS.forEach(function (g) {
      var first = $('#' + g[1][0], region), form = first && first.closest('form');
      if (!form || !form.hasAttribute('data-typed') || form.closest('.leaving') || (o.show === g[0] && !o.old) || (g[0] === '#ad-form' && /^#od-/.test(o.show || '') && o.added)) return;
      var box = { form: g[0], values: {} };
      g[1].forEach(function (id) { var i = $('#' + id, form); if (i && (i.type === 'file' ? i.files.length : i.value)) box.values[id] = i.type === 'file' ? i.files : i.value; });
      if (o.old && g[0] === '#evaluation') delete box.values['e-status']; // the request stands somewhere else now: the next status is chosen again, the remarks stay
      if (typedIn(form, true)) kept.push(box);
    });
    return kept;
  }
  function putBackOnFund(region, kept) {
    var fill = function (box) {
      state.putting = true; // the page fills it in, so nothing slides
      Object.keys(box.values).forEach(function (id) {
        var i = $('#' + id, region), v = box.values[id];
        if (!i) return;
        if (i.type === 'file') { try { i.files = v; } catch (e) { /* picked again by the person */ } return; }
        i.value = v;
        if (i.tagName === 'SELECT' && i.value !== v) { i.value = ''; return; } // not offered any more
        i.dispatchEvent(new Event(i.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
      });
      state.putting = false;
    };
    (kept || []).forEach(function (box) {
      var open = box.form === '#changes' ? $('[aria-controls="chg-form"]', region) : box.form === '#ad-form' ? $('[aria-controls="ad-form"]', region) : null;
      if (open) { open._after = function () { fill(box); }; open.click(); } else fill(box);
    });
  }
  // Somebody else changed the request while this page was open (D-192): it shows the new state now, and says so where the person pressed.
  function sayOld(region, o) {
    var head = $(o.show, region), sec = head && head.closest('section');
    if (!sec) { toast(oldWords(o.old)); return; }
    var note = el('p', { 'class': 'notice warn', role: 'alert', tabindex: '-1' }, oldWords(o.old));
    $('h2', sec).insertAdjacentElement('afterend', note);
    note.focus({ preventScroll: true });
  }
  function oldWords(t) { return /nothing had to be saved/.test(t) ? t : 'Nothing was saved. ' + t; } // the first thing the person wants to know
  function isOld(err) { return /changed while your page was open/.test(String((err && err.message) || err)); }

  // Where a save landed: brought into view if it is off the screen, lit for a moment, and focused for the keyboard.
  function savedHere(node) {
    if (!node) return;
    openPartOf(node);
    var part = node.closest('li, section') || node, r = part.getBoundingClientRect();
    if (r.top < 0 || r.bottom > window.innerHeight - 90) part.scrollIntoView({ block: 'center' });
    FWMotion.glow(node.closest('.fund-card') || part);
    var head = node.matches('section') ? $('h2, h3', node) : node;
    if (head) { head.setAttribute('tabindex', '-1'); head.classList.add('saved-head'); head.focus({ preventScroll: true }); }
  }

  // D-118: FOR EVALUATION (RETURNED) = sent back to the evaluator, to be evaluated again (by name, D-074;
  // the plain FOR EVALUATION after an evaluation is read the same way, for the sheet before D-118).
  // RETURNED (NEEDS RESUBMISSION) goes back to the requester and is treated like a rejection (D-117).
  function sentBack(f) {
    var n = String(f.status || '').trim().toUpperCase();
    return !!f.evaluation && (n === 'FOR EVALUATION (RETURNED)' || n === 'FOR EVALUATION');
  }
  // D-198: where the project is, on a line of its own beside the name. A back office from before that sends no place at all.
  function workSite(f) {
    var line = $('#fund-place');
    line.textContent = ''; line.hidden = f.place === undefined || !f.project;
    if (!line.hidden) { line.appendChild(document.createTextNode('Work site: ')); line.appendChild(el('b', {}, siteText(f.place) || 'Not known')); }
  }

  function fundFacts(f) {
    var dl = el('dl', { 'class': 'facts' });
    function fact(label, value) {
      var d = el('div');
      d.appendChild(el('dt', {}, label));
      var dd = el('dd');
      if (value && value.nodeType) dd.appendChild(value); else dd.textContent = value === '' || value === null || value === undefined ? '–' : value;
      d.appendChild(dd);
      dl.appendChild(d);
    }
    var stands = el('div');
    stands.appendChild(el('span', { 'class': 'chip dot ' + statusTone(f.status) }, f.status));
    if (f.waiting) { // D-154
      var wait = el('span', { 'class': 'sub' }, stageDays(f.waiting.days));
      if (f.waiting.days) { wait.appendChild(document.createTextNode(', ')); wait.appendChild(el('span', {}, 'since ' + f.waiting.since)); }
      stands.appendChild(wait);
    }
    fact('Status', stands);
    fact('Amount requested', peso(f.requestTotal));
    fact(sentBack(f) && f.evaluated !== null && f.evaluated !== undefined ? 'Evaluated total (previous evaluation)' : 'Evaluated total', peso(f.evaluated));
    fact('Purpose', f.purpose);
    fact('Fund source', f.source);
    fact('Received', f.received);
    if (f.equipment !== undefined) fact('Equipment', unitsFact(f.equipment)); // D-156 (an older back office does not send it)
    fact('Missing documents', fmt(f.missing));
    if (f.saa) fact('SAA control number', f.saa);
    return dl;
  }

  function unitsFact(text) {
    var box = el('div'), names = box.appendChild(el('div')), more = unitsInto(names, text, 6);
    if (more) {
      var b = el('button', { type: 'button', 'class': 'linkish' }, 'Show ' + fmt(more.rest) + ' more');
      b.addEventListener('click', function () { FWMotion.fold(box, function () { more.showAll(); names.setAttribute('tabindex', '-1'); focusStill(names); b.remove(); }); });
      box.appendChild(b);
    }
    return box;
  }

  // D-168: the parts of a request, like the dividers of a folder: one is open, the others wait behind their tab. The open one is
  // kept in the address (a reload or a shared link opens the same part) without adding a step to Back, which leads to the list.
  // The parts stay on the page while hidden, so a reading being checked is not lost by a look at the documents.
  function fundParts(region, list) {
    var nav = region.appendChild(el('nav', { 'class': 'tabs part-tabs', 'aria-label': 'Parts of this request' }));
    list.forEach(function (p) {
      var a = nav.appendChild(el('a', { href: partUrl(p[0]), 'data-part': p[0] }, p[1]));
      a.addEventListener('click', function (e) {
        if (e.ctrlKey || e.metaKey || e.shiftKey) return;
        e.preventDefault();
        openPart(p[0]);
      });
      p[2].classList.add('part');
      p[2].id = 'part-' + p[0];
      region.appendChild(p[2]);
    });
    openPart(BOOT.part);
  }
  function partUrl(key) { return url('fund', Object.assign({ id: BOOT.focusId }, key === 'work' ? {} : { part: key })); }
  function openPart(key) {
    var nav = $('.part-tabs');
    if (!nav) return;
    BOOT.part = key;
    $all('a', nav).forEach(function (a) {
      var on = a.getAttribute('data-part') === key;
      if (on) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
      $('#part-' + a.getAttribute('data-part')).hidden = !on;
    });
    FWMotion.tabs(nav);
    history.replaceState(null, '', partUrl(key));
    if (nav.getBoundingClientRect().top < 0) nav.scrollIntoView({ block: 'start' });
  }
  function openPartOf(node) {
    var part = node && node.closest('.part');
    if (part && part.hidden) openPart(part.id.slice(5));
  }

  // ---------- Ask for a change (D-132) ----------
  // Like a "change of details" slip: say what should change and why; an admin or the owner signs it
  // off, and only then does the request change. Changes that wait are listed so nobody asks twice.
  function changeBlock(f, region) {
    var sec = el('section', { 'class': 'fund-block', 'aria-labelledby': 'chg-title', id: 'changes' });
    sec.appendChild(el('h2', { id: 'chg-title' }, 'Change a detail'));
    var waiting = f.changes || [];
    if (waiting.length) {
      var box = el('div', { 'class': 'notice' });
      box.appendChild(el('p', {}, waiting.length === 1 ? 'One change waits for an admin:' : fmt(waiting.length) + ' changes wait for an admin:'));
      var ul = el('ul', { 'class': 'chg-wait' });
      waiting.forEach(function (c) {
        var li = el('li');
        li.appendChild(el('b', {}, c.label + ': '));
        li.appendChild(document.createTextNode(changeValue(c, c.from) + ' → ' + changeValue(c, c.to)));
        li.appendChild(el('span', { 'class': 'sub' }, ' Change #' + c.id + ', asked by ' + c.askedBy + ', ' + c.requested));
        ul.appendChild(li);
      });
      box.appendChild(ul);
      sec.appendChild(box);
    }
    if (!f.changesReady) return sec;
    sec.appendChild(el('p', { 'class': 'help' }, (f.purposeLock ? 'Project' : 'Purpose, project') + ', amount requested or date received wrong? Ask for a change. An admin or the owner approves it before the request changes, and both are logged.'));
    var open = el('button', { type: 'button', 'class': 'btn', 'aria-expanded': 'false', 'aria-controls': 'chg-form' }, 'Ask for a change');
    var place = el('div'), act = el('div', { 'class': 'actions' }); act.appendChild(open); place.appendChild(act); sec.appendChild(place);
    var holder = el('div', { id: 'chg-form' }); place.appendChild(holder);
    function shut() { holder.textContent = ''; act.hidden = false; open.setAttribute('aria-expanded', 'false'); }
    open.addEventListener('click', function () {
      if (open.getAttribute('aria-expanded') === 'true') return;
      open.setAttribute('aria-expanded', 'true');
      holder.textContent = '';
      holder.setAttribute('aria-busy', 'true');
      var ld = loaderIn(holder, 'Loading the lists');
      call('changeForm').then(function (L) { return ld.done().then(function () { return L; }); }).then(function (L) {
        FWMotion.fold(place, function () {
          holder.removeAttribute('aria-busy'); act.hidden = true;
          holder.appendChild(changeForm(f, L, region, function () { FWMotion.fold(place, shut, { leave: holder }); focusStill(open); }));
        });
        if (open._after) { open._after(); open._after = null; } else focusStill($('select, input', holder));
      }).catch(function (e) {
        ld.stop(); holder.removeAttribute('aria-busy');
        if (isAuthError(e)) { open.setAttribute('aria-expanded', 'false'); tell(holder.appendChild(el('p', { 'class': 'help', role: 'status' })), e); return; }
        act.hidden = true;
        errorBox(holder, 'the change form', e, function () { shut(); open.click(); });
      });
    });
    return sec;
  }

  function changeForm(f, L, region, close) {
    var form = el('form', { 'class': 'fields chg-form', novalidate: '' });
    var busy = {};
    (f.changes || []).forEach(function (c) { busy[c.field] = true; });
    var now = { fund_purpose: f.purpose || '–', fund_project_id: (f.project || '–') + (f.place ? ' (' + siteText(f.place) + ')' : ''), request_total: peso(f.requestTotal), request_received: f.received || '–' };
    var sel = el('select', { required: '' });
    sel.appendChild(el('option', { value: '' }, 'Choose…'));
    (L.fields || []).forEach(function (fd) {
      var shut = busy[fd.field] ? 'a change already waits' : fd.field === 'fund_purpose' && f.purposeLock ? 'locked at this stage' : '';
      var o = el('option', { value: fd.field }, fd.label + (shut ? ' (' + shut + ')' : ''));
      if (shut) o.disabled = true;
      sel.appendChild(o);
    });
    formField(form, 'chg-field', 'Detail to change', sel, 'One detail per request. Ask again for another.');
    if (f.purposeLock) form.appendChild(el('p', { 'class': 'help' }, 'The purpose is locked at this stage, because a new one starts a new checklist.' + (f.checklistClosed ? '' : ' To change it, send the request back to FOR EVALUATION (RETURNED) first.')));
    var slot = el('div'); form.appendChild(slot);
    var input = null, warn = null;
    function draw() {
      slot.textContent = ''; input = null; warn = null;
      var fd = sel.value;
      if (!fd) return;
      var help = 'Now: ' + now[fd] + '.';
      if (fd === 'fund_purpose') {
        input = formField(slot, 'chg-value', 'New purpose', choicesSelect(L.purposes.filter(function (p) { return p.name !== f.purpose; }), 'Choose…', null), help);
        // D-132 (Chaste): the person is told the checklist files will be deleted. They are kept in a separate Drive folder.
        warn = el('p', { 'class': 'notice warn', id: 'chg-warn' }, 'Changing the purpose deletes every file uploaded in this request’s checklist. The checklist starts again with the new purpose’s documents, all MISSING.');
        slot.appendChild(warn);
      } else if (fd === 'fund_project_id') {
        input = formField(slot, 'chg-value', 'New project', choicesSelect(L.projects, 'Choose…', null, projectLine), help + ' Only projects already in the list can be chosen.');
      } else if (fd === 'request_total') {
        input = formField(slot, 'chg-value', 'New amount requested (pesos)', el('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', required: '' }), help + ' For example 1,250,000.50.');
      } else if (fd === 'request_received') {
        input = formField(slot, 'chg-value', 'New date received', el('input', { type: 'date', required: '', max: today() }), help);
      }
      if (warn) input.setAttribute('aria-describedby', 'chg-value-h chg-warn');
    }
    sel.addEventListener('change', function () { if (state.putting) draw(); else FWMotion.fold(slot, draw, { hold: form }); }); // put back by the page: at once
    var reason = formField(form, 'chg-reason', 'Reason (optional)', el('textarea', { rows: '3', maxlength: '300', 'class': 'caps' }), 'A reason helps the approver decide faster, for example "WRONG ' + (f.purposeLock ? 'PROJECT' : 'PURPOSE') + ' PICKED WHEN LOGGED".');
    reason.addEventListener('input', function () { var p = reason.selectionStart; reason.value = reason.value.toUpperCase(); try { reason.setSelectionRange(p, p); } catch (ignore) {} });
    var msg = el('p', { 'class': 'help', role: 'status' }); form.appendChild(msg);
    var send = el('button', { type: 'submit', 'class': 'btn primary' }, 'Send for approval');
    var cancel = el('button', { type: 'button', 'class': 'btn' }, 'Cancel');
    var act = el('div', { 'class': 'actions' }); act.appendChild(send); act.appendChild(cancel); form.appendChild(act);
    cancel.addEventListener('click', close);
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      msg.textContent = ''; msg.classList.remove('error');
      flag(sel, sel.value ? '' : 'Choose the detail to change.');
      if (!sel.value) { sel.focus(); return; }
      var v = input ? input.value.trim() : '';
      if (input) {
        var bad = '';
        if (!v) bad = sel.value === 'request_total' ? 'Type the new amount.' : sel.value === 'request_received' ? 'Pick the date.' : 'Choose from the list.';
        else if (sel.value === 'request_total' && !(typedPesos(v) > 0)) bad = typedPesos(v) === 0 ? 'Type an amount above 0.' : 'This amount cannot be read with certainty. ' + AMOUNT_HOW;
        else if (sel.value === 'request_received' && v > today()) bad = 'The date received cannot be in the future.';
        flag(input, bad);
        if (bad) { input.focus(); return; }
      }
      if (readingOpen(msg)) return;
      cancel.disabled = true;
      var bar = FWMotion.progress(send, 'Sending…');
      call('askChange', { fundId: f.id, field: sel.value, value: sel.value === 'request_total' ? String(typedPesos(v)) : v, reason: reason.value }).then(function (r) { return bar.done('Sent').then(function () { return r; }); }).then(function (r) {
        store('tab', DASH_KEY, null); store('tab', HOME_KEY, null); // the Approvals count changed
        toast('Change #' + r.changeId + ' sent for approval. An admin or the owner decides it; the request stays as it is until then.');
        loadFund(region, { again: true, show: '#changes' });
      }).catch(function (err) {
        cancel.disabled = false; bar.fail();
        tell(msg, err);
        msg.setAttribute('tabindex', '-1'); msg.focus();
      });
    });
    return form;
  }

  // D-125: the dredging benchmarks of an operational fund, copied from the evaluated program of work.
  var OP_FIELDS = [
    { key: 'outputRate', label: 'Output rate', unit: 'cu.m. per hour', field: 'Output rate (cu.m. per hour)', mode: 'decimal' },
    { key: 'dredgingHours', label: 'Dredging hours, whole project', unit: 'hours', field: 'Dredging hours, whole project', mode: 'decimal' },
    { key: 'projectDuration', label: 'Project duration', unit: 'calendar days', field: 'Project duration (calendar days)', mode: 'numeric', whole: true },
    { key: 'unworkableDays', label: 'Unworkable days', unit: 'days', field: 'Unworkable days', mode: 'numeric', whole: true },
    { key: 'targetVolume', label: 'Target volume', unit: 'cu.m.', field: 'Target volume (cu.m.)', mode: 'decimal' }
  ];
  function opText(fd, v) {
    return v === null || v === undefined || v === '' ? '–' : Number(v).toLocaleString('en-PH', { maximumFractionDigits: 2 }) + ' ' + fd.unit;
  }
  function benchmarksView(f) {
    var box = el('div', { 'class': 'bench' });
    box.appendChild(el('h3', {}, 'Dredging benchmarks'));
    if (!f.operation) {
      box.appendChild(el('p', { 'class': 'help' }, 'None saved yet. They are read from the evaluated program of work with the lines; use "Change the allotment" to type them.'));
      return box;
    }
    box.appendChild(el('p', { 'class': 'help' }, 'From the evaluated program of work, saved with the allotment. – means the file does not state it.'));
    var dl = el('dl', { 'class': 'facts bench-facts' });
    OP_FIELDS.forEach(function (fd) {
      var d = el('div');
      d.appendChild(el('dt', {}, fd.label));
      d.appendChild(el('dd', {}, opText(fd, f.operation[fd.key])));
      dl.appendChild(d);
    });
    box.appendChild(dl);
    return box;
  }

  function allotmentBlock(f, region) {
    var a = f.allotment;
    var sec = el('section', { 'class': 'fund-block', 'aria-labelledby': 'allot-title', id: 'allotment' });
    sec.appendChild(el('h2', { id: 'allot-title' }, 'Allotment by work item'));
    if (sentBack(f) && (a.rows.length || (f.evaluated !== null && f.evaluated !== undefined))) {
      var read = f.lastReadDocId !== null && f.lastReadDocId !== undefined ? ', read from file #' + f.lastReadDocId : '';
      sec.appendChild(el('p', { 'class': 'notice warn' }, 'This request was returned to the evaluator: its status is ' + f.status + '. The evaluated total and allotment below are from the previous evaluation' + read +
        '. They are replaced when the new evaluated program of work is read and saved. Until it is back at FOR SIGNATURE OF SECTION CHIEFS, the dashboard does not count it as evaluated or under its fund source.'));
    }
    if (!a.rows.length) {
      if (!f.evaluation || !f.workItems) {
        sec.appendChild(emptyBox('inbox', 'No allotment yet', 'The amounts per work item appear here once this request is evaluated and its program of work is read.'));
        return sec;
      }
      sec.appendChild(amountHold(f) ? el('p', { 'class': 'notice' }, amountHold(f)) : allotmentStart(f, region, sec));
      return sec;
    }
    var note;
    if (sentBack(f)) note = null; // the sent-back notice above already says what these figures are (D-116)
    else if (a.check === 'ok') note = el('p', { 'class': 'notice ok' }, (a.rows.length === 1 ? 'The one work item is' : 'The ' + a.rows.length + ' work items add up to') + ' the evaluated total of ' + peso(f.evaluated) + '.');
    else if (a.check === 'off') note = el('p', { 'class': 'notice warn' }, 'The work items add up to ' + peso(a.total) + ', which is ' + peso(Math.abs(a.diff)) + (a.diff > 0 ? ' more' : ' less') + ' than the evaluated total of ' + peso(f.evaluated) + '. Check the program of work.');
    else note = el('p', { 'class': 'notice' }, 'There is no evaluated total yet to compare these amounts with.');
    if (note) sec.appendChild(note);
    var t = el('table', { 'class': 'ledger list allot' });
    t.appendChild(el('caption', { 'class': 'visually-hidden' }, 'Allotment of request #' + f.id + ' by work item, largest amount first'));
    var hr = el('tr');
    [['Work item', ''], ['Quantity', 'num'], ['Unit', ''], ['Amount', 'num'], ['Share of total', 'share']].forEach(function (h) {
      hr.appendChild(el('th', { scope: 'col', 'class': h[1] }, h[0]));
    });
    var thead = el('thead'); thead.appendChild(hr); t.appendChild(thead);
    var tb = el('tbody');
    a.rows.forEach(function (r) {
      var tr = el('tr'), c;
      c = cell('Work item'); c.v.textContent = r.item; tr.appendChild(c.td);
      c = cell('Quantity', 'num'); c.v.textContent = r.quantity === null ? '–' : Number(r.quantity).toLocaleString('en-PH'); tr.appendChild(c.td);
      c = cell('Unit'); c.v.textContent = r.unit || '–'; tr.appendChild(c.td);
      c = cell('Amount', 'num'); c.v.textContent = peso(r.amount); tr.appendChild(c.td);
      c = cell('Share of total', 'share');
      var bar = el('span', { 'class': 'meter', 'aria-hidden': 'true' });
      var fill = el('span'); fill.style.width = Math.max(1, Math.round(r.share)) + '%'; bar.appendChild(fill);
      c.v.appendChild(bar); c.v.appendChild(el('span', { 'class': 'pct' }, r.share.toLocaleString('en-PH', { maximumFractionDigits: 1 }) + '%'));
      tr.appendChild(c.td);
      tb.appendChild(tr);
    });
    t.appendChild(tb);
    var foot = el('tfoot'), fr = el('tr');
    fr.appendChild(el('th', { scope: 'row', colspan: '3' }, 'Total'));
    fr.appendChild(el('td', { 'class': 'num' }, peso(a.total)));
    fr.appendChild(el('td', { 'class': 'share' }, ''));
    foot.appendChild(fr); t.appendChild(foot);
    var wrap = el('div', { 'class': 'table-scroll', tabindex: '0', role: 'region', 'aria-label': 'Allotment table, scrolls sideways' }); wrap.appendChild(t);
    sec.appendChild(wrap);
    if (f.dupa && f.dupa.length) sec.appendChild(dupaTable(f.dupa, 'DUPA: cost per unit', 'As read from the DUPA and saved with the allotment.'));
    if (f.operational) sec.appendChild(benchmarksView(f));
    if (f.workItems && f.evaluation) sec.appendChild(allotmentChange(f, region, sec));
    return sec;
  }

  // The DUPA per item (D-114): read by the AI with the program of work and kept in fund_details. Shown, not edited.
  function dupaTable(list, title, note) {
    var box = el('div', { 'class': 'dupa' });
    box.appendChild(el('h3', {}, title));
    if (note) box.appendChild(el('p', { 'class': 'help' }, note));
    var t = el('table', { 'class': 'ledger list dupa-t' });
    t.appendChild(el('caption', { 'class': 'visually-hidden' }, 'DUPA: cost per unit of each item'));
    var cols = [['Item', 'item', ''], ['Unit', 'unit', ''], ['Materials', 'materials', 'num'], ['Labor', 'labor', 'num'], ['Equipment', 'equipment', 'num'],
      ['Direct cost', 'direct_cost', 'num'], ['Indirect cost', 'indirect_cost', 'num'], ['VAT', 'vat', 'num'], ['Unit cost', 'unit_cost', 'num']];
    var hr = el('tr');
    cols.forEach(function (c) { hr.appendChild(el('th', { scope: 'col', 'class': c[2] }, c[0])); });
    var thead = el('thead'); thead.appendChild(hr); t.appendChild(thead);
    var tb = el('tbody');
    list.forEach(function (d) {
      var tr = el('tr');
      cols.forEach(function (c) {
        var x = cell(c[0], c[2]);
        x.v.textContent = c[2] ? peso(d[c[1]]) : (d[c[1]] || '–');
        if (c[1] === 'item' && d.check) x.v.appendChild(el('span', { 'class': 'chip wait' }, 'Check'));
        tr.appendChild(x.td);
      });
      tb.appendChild(tr);
    });
    t.appendChild(tb);
    var wrap = el('div', { 'class': 'table-scroll', tabindex: '0', role: 'region', 'aria-label': title + ', table, scrolls sideways' }); wrap.appendChild(t);
    box.appendChild(wrap);
    return box;
  }

  // A saved allotment can be changed: from a newer program of work read by the AI, or by hand (D-054).
  // D-150: the evaluated amount is open only while the request is being evaluated and no status request waits.
  function amountHold(f) {
    if (f.amountLock) return f.amountLock.charAt(0).toUpperCase() + f.amountLock.slice(1);
    return f.statusWaiting ? 'A status request waits for an admin, so the evaluated amount and program of work stay as they are until it is decided.' : '';
  }
  function allotmentChange(f, region, sec) {
    var box = el('div', { 'class': 'allot-change' });
    if (amountHold(f)) { box.appendChild(el('p', { 'class': 'notice' }, amountHold(f))); return box; }
    var file = programFile(f);
    var wasRead = f.lastReadDocId !== null && f.lastReadDocId !== undefined;
    var newer = file && wasRead && file.id > f.lastReadDocId;
    var byHand = file && !wasRead;
    if (newer) box.appendChild(el('p', { 'class': 'notice warn' }, 'A newer program of work (file #' + file.id + ') was uploaded after this allotment was read. Read it to see what changed; nothing is saved until you confirm.'));
    else if (byHand && f.aiReady) box.appendChild(el('p', { 'class': 'help' }, 'This allotment was typed by hand. You can read ' + readingWhat(f) + ' with AI to compare; nothing is saved until you confirm.'));
    var again = function () { return allotmentChange(f, region, sec); };
    var open = function (editor) { openEditor(sec, box, editor); };
    var acts = el('div', { 'class': 'actions' });
    var msg = el('p', { 'class': 'help', role: 'status' });
    var current = (f.details && f.details.length ? f.details : f.allotment.rows.map(function (r) {
      return { itemId: r.itemId, description: r.item, quantity: r.quantity, unit: r.unit, amount: r.amount };
    }));
    if (f.aiReady && file) {
      var readLabel = newer ? 'Read the newer file with AI' : byHand ? 'Read the file with AI' : 'Read the file again with AI';
      var read = el('button', { type: 'button', 'class': newer || byHand ? 'btn primary' : 'btn' }, readLabel);
      read.addEventListener('click', function () {
        var bar = FWMotion.progress(read, 'Reading…');
        msg.classList.remove('error');
        msg.textContent = 'The AI is reading ' + readingWhat(f) + '. This can take up to a minute. You can switch to another tab meanwhile: this tab\'s title shows \u2713 Done when it is ready.';
        hand.disabled = true; // one form at a time: the reading opens in its place
        call('readProgram', { fundId: f.id, documentId: file.id }).then(function (p) {
          p.update = true;
          open(allotmentEditor(f, region, p, sec, again));
        }).catch(function (e) {
          hand.disabled = false; bar.fail();
          tell(msg, e);
          msg.setAttribute('tabindex', '-1'); msg.focus();
        });
      });
      acts.appendChild(read);
    }
    var hand = el('button', { type: 'button', 'class': 'btn' }, 'Change the allotment' + (f.units && f.units.sheets.length ? ' or unit prices' : ''));
    hand.addEventListener('click', function () {
      open(allotmentEditor(f, region, { fromAi: false, update: true, lines: current }, sec, again));
    });
    acts.appendChild(hand);
    box.appendChild(acts);
    box.appendChild(msg);
    return box;
  }

  // The same grouping the server uses: lines of one work item are added up; mixed units become 1 LOT.
  function groupLines(lines) {
    var g = {}, order = [];
    lines.forEach(function (l) {
      var a = typedNumber(l.amount), amt = Math.round(a * 100) / 100;
      if (!l.itemId || a === null || !isFinite(amt)) return;
      var said = String(l.quantity || '').trim() !== '' && !(Number(l.quantity) === 1 && /^\s*lots?\s*$/i.test(l.unit || ''));
      var q = typedNumber(l.quantity), qn = q === null || !isFinite(q) ? null : q, unit = String(l.unit || '').replace(/\s+/g, ' ').trim().toUpperCase().slice(0, 20);
      var x = g[l.itemId];
      if (!x) { x = g[l.itemId] = { itemId: l.itemId, quantity: qn, unit: unit, amount: 0, mixed: false }; order.push(l.itemId); }
      else if (x.unit !== unit || x.quantity === null || qn === null) x.mixed = true;
      else x.quantity = Math.round((x.quantity + qn) * 100) / 100;
      x.amount = Math.round((x.amount + amt) * 100) / 100;
      if (said) x.lost = true;
    });
    // lost: a quantity somebody wrote does not come through, because the lines have no single unit; the form says so (D-192).
    return order.map(function (id) { var x = g[id]; if (x.mixed || x.quantity === null || !x.unit) { x.quantity = 1; x.unit = 'LOT'; } else delete x.lost; return x; });
  }

  // ---------- SAA control number (D-103): typed once the status is APPROVED FOR SAA ----------
  function saaBlock(f, region) {
    var sec = el('section', { 'class': 'fund-block', 'aria-labelledby': 'saa-title' });
    sec.appendChild(el('h2', { id: 'saa-title' }, 'SAA control number'));
    if (!f.canEvaluate) { sec.appendChild(el('p', {}, f.saa || 'Not typed yet.')); return sec; }
    var direct = !f.saa || f.approvesDirectly !== false, w = f.saaWaiting; // D-150: a user's correction waits for an admin
    if (w) {
      var note = el('div', { 'class': 'notice', role: 'status' });
      note.appendChild(el('p', {}, 'Waiting for an admin: ' + w.from + ' → ' + w.to + '. Asked by ' + w.askedBy + ' on ' + w.requested + '.'));
      if (direct && w.userId !== f.meId) note.appendChild(el('a', { href: url('approvals', { kind: 'changes', id: w.changeId }) }, 'Approve or deny change request #' + w.changeId));
      sec.appendChild(note);
      if (!direct) return sec;
    }
    var BTN = !f.saa ? 'Save SAA control number' : direct ? 'Save the correction' : 'Send for approval';
    var form = el('form', { 'class': 'fields', novalidate: '' });
    var d = el('div', { 'class': 'field' });
    d.appendChild(el('label', { 'for': 's-no' }, 'SAA control number'));
    var input = el('input', { id: 's-no', 'class': 'caps', autocomplete: 'off', maxlength: '60', required: '', 'aria-describedby': 's-no-h' });
    input.value = f.saa || '';
    d.appendChild(input); form.appendChild(d);
    var help = f.saa ? 'Saved. Change it only to correct a mistake; the old number stays in the history.' + (direct ? '' : ' An admin approves your correction first.') : 'Type it as written on the SAA (Sub-allotment Advice). Letters, numbers, spaces and - / . # ( ) only.';
    var h = el('p', { 'class': 'help', id: 's-no-h' }, help);
    form.appendChild(h);
    var msg = el('p', { 'class': 'help', role: 'status', id: 's-no-msg' });
    form.appendChild(msg);
    var btn = el('button', { type: 'submit', 'class': 'btn primary' }, BTN);
    form.appendChild(el('div', { 'class': 'actions' })).appendChild(btn);
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      msg.textContent = ''; msg.classList.remove('error'); input.removeAttribute('aria-invalid'); input.setAttribute('aria-describedby', 's-no-h');
      var v = input.value.replace(/\s+/g, ' ').trim().toUpperCase();
      if (!/^[A-Z0-9]([A-Z0-9 .\/#()-]{0,58}[A-Z0-9)])?$/.test(v)) {
        input.setAttribute('aria-invalid', 'true'); input.setAttribute('aria-describedby', 's-no-h s-no-msg');
        msg.textContent = 'Type the SAA control number with letters, numbers, spaces and - / . # ( ) only, up to 60 characters.'; msg.classList.add('error');
        input.focus(); return;
      }
      if (v === (f.saa || '')) { msg.textContent = 'Nothing changed. That number is already saved.'; msg.classList.add('error'); input.focus(); return; }
      if (readingOpen(msg)) return;
      var bar = FWMotion.progress(btn, 'Saving…');
      call('saveSaa', { fundId: f.id, saaCtrlNumber: v, shownNumber: f.saa || '' }).then(function (r) { return bar.done(r.pending ? 'Sent' : 'Saved').then(function () { return r; }); }).then(function (r) {
        store('tab', LIST_KEY, null);
        if (r.pending) { store('tab', DASH_KEY, null); store('tab', HOME_KEY, null); } // the Approvals count changed
        toast(r.pending ? 'Sent for approval as change request #' + r.changeId + '. An admin approves or denies it.' : 'SAA control number saved: ' + r.saaCtrlNumber + '.');
        loadFund(region, { again: true, show: '#saa-title' });
      }).catch(function (err) {
        bar.fail();
        if (isOld(err)) { loadFund(region, { again: true, show: '#saa-title', old: sentence(err) }); return; }
        tell(msg, err);
        msg.setAttribute('tabindex', '-1'); msg.focus();
      });
    });
    sec.appendChild(form);
    return sec;
  }

  // ---------- evaluation form (slice 3 PR 2) ----------
  // Files up to 50 MB (D-123). Up to 10 MB a file goes inside the save, as before; a bigger
  // one is sent first in parts of 4 MB, like a sofa carried through a narrow door in pieces.
  var UPLOAD_MAX = 50 * 1024 * 1024;
  var UPLOAD_INLINE_MAX = 10 * 1024 * 1024;
  var UPLOAD_TOO_BIG = 'This file is larger than 50 MB. Save a smaller copy.';
  var UPLOAD_TYPES = { 'application/pdf': 'PDF', 'image/png': 'PNG', 'image/jpeg': 'JPG' };
  function readBase64(file) {
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onload = function () { resolve(String(r.result).replace(/^data:[^,]*,/, '')); };
      r.onerror = function () { reject(new Error('The file could not be read. Attach it again.')); };
      r.readAsDataURL(file);
    });
  }
  // What a save sends for a picked file: { mime, data } or, for a big one already sent in
  // parts, { uploadId }. Kept per file, so reading it with the AI and then saving it sends it once.
  // onProgress(share) is told how far a big file is (0 to 1).
  function sendFile(picked, mime, onProgress) {
    // Everyone waiting on this file hears how far it is (Save pressed while the AI reading is still uploading).
    if (onProgress) (picked._fwHear = picked._fwHear || []).push(onProgress);
    if (picked._fwSent) return picked._fwSent;
    var tell = function (share) { (picked._fwHear || []).forEach(function (f) { f(share); }); };
    var p;
    if (picked.size <= UPLOAD_INLINE_MAX) {
      p = readBase64(picked).then(function (data) { return { mime: mime, data: data }; });
    } else {
      p = call('uploadStart', { mime: mime, size: picked.size }).then(function (s) {
        var tries = 0;
        function part(offset) {
          tell(offset / picked.size);
          return readBase64(picked.slice(offset, Math.min(picked.size, offset + s.part))).then(function (data) {
            return call('uploadChunk', { uploadId: s.uploadId, offset: offset, data: data });
          }).then(function (r) {
            tries = 0;
            if (r.done) { tell(1); return { mime: mime, uploadId: s.uploadId }; }
            return part(r.got);
          }, function (err) {
            // A slow or dropped connection: try the same part again (the server never stores a part twice).
            if (++tries <= 2 && /Could not reach|did not answer in time|refused a part|no proper answer|too long to answer/.test(String(err && err.message))) return part(offset);
            throw err;
          });
        }
        return part(0);
      });
    }
    picked._fwSent = p;
    p.then(function () { picked._fwHear = []; }, function () { picked._fwHear = []; if (picked._fwSent === p) picked._fwSent = null; });
    return p;
  }
  // The server no longer holds the uploaded file (used, or waited too long): send it afresh next time.
  function forgetSent(picked, err) {
    if (picked && /attach (it|the file) again/i.test(String((err && err.message) || err))) picked._fwSent = null;
  }
  // D-136: the status is recorded on its own. The evaluated program of work is uploaded on its checklist item.
  // D-143 to D-146: only the moves the status path allows are offered; a USER's change waits for an admin;
  // an admin confirms (a closing move is held, D-163); remarks go with every change.
  // D-147: after a status change the person who uploaded the request is emailed; say so, or say to tell them by hand.
  function overNote(res) { return res && res.over ? ' The fund source is now ' + peso(res.over) + ' over its total allotment.' : ''; }
  function uploaderNote(res) {
    if (!res || !res.uploaderEmail) return '';
    return res.uploaderEmail === 'SENT' ? ' The person who uploaded the request was emailed.'
      : ' The email to the person who uploaded the request could not be sent, so please tell them yourself.';
  }
  var KIND_HELP = { forward: 'Optional: anything the next person should know.', back: 'Required: say what the evaluator must look at again.',
    close: 'Required: say why the request is closed. A closed request stays closed; a resubmission comes in as a new request.',
    reopen: 'Required: say why the request is reopened.' };
  var OVER_HELP = 'Required: say why it is approved over the fund’s total allotment.';
  function evaluateBlock(f, region) {
    var ev = f.evaluation;
    var sec = el('section', { 'class': 'fund-block', 'aria-labelledby': 'eval-title', id: 'evaluation' });
    sec.appendChild(el('h2', { id: 'eval-title' }, 'Evaluation status'));
    var direct = f.approvesDirectly !== false;
    var moves = f.statusMoves || f.choices.statuses.map(function (c) { return { id: c.id, name: c.name, kind: 'forward', source: c.source }; });
    var w = f.statusWaiting;
    if (w) {
      var note = el('div', { 'class': 'notice', role: 'status' });
      note.appendChild(el('p', {}, 'Waiting for an admin: ' + (w.to ? 'status ' + (w.from || '–') + ' → ' + w.to : 'fund source ' + (w.sourceFrom || '–') + ' → ' + w.sourceTo) +
        (w.to && w.sourceTo ? ', fund source ' + w.sourceTo : '') + '. Asked by ' + w.askedBy + ' on ' + w.requested + '.'));
      if (w.reason) note.appendChild(el('p', { 'class': 'help' }, 'Remarks: ' + w.reason));
      if (direct && w.userId !== f.meId) note.appendChild(el('a', { href: url('approvals', { kind: 'changes', id: w.changeId }) }, 'Approve or deny change request #' + w.changeId));
      sec.appendChild(note);
      if (!direct) return sec; // one status request waits at a time
    }
    if (!moves.length) {
      sec.appendChild(el('p', { 'class': 'help' }, 'This request is ' + f.status + ', so it is closed. A closed request stays closed; a resubmission comes in as a new request. Only the owner can reopen it.'));
      return sec;
    }
    sec.appendChild(el('p', { 'class': 'help' }, (direct
      ? 'Record where this request stands now. You will be asked to confirm.'
      : 'Choose where this request should stand. An admin approves or denies your change before it is saved.')));
    var form = el('form', { 'class': 'fields', novalidate: '' });
    function selectField(id, label, list, value, help) {
      var d = el('div', { 'class': 'field' });
      d.appendChild(el('label', { 'for': id }, label));
      var sel = el('select', { id: id, required: '', 'aria-describedby': id + '-h' });
      sel.appendChild(el('option', { value: '' }, 'Choose…'));
      list.forEach(function (c) { var o = el('option', { value: String(c.id) }, c.name); if (c.id === value) o.defaultSelected = o.selected = true; sel.appendChild(o); });
      d.appendChild(sel);
      form.appendChild(d);
      d.appendChild(el('p', { 'class': 'help', id: id + '-h' }, help || ''));
      return sel;
    }
    var st = selectField('e-status', 'Next status (now ' + f.status + ')', moves, null, 'Only the moves allowed from here are listed.');
    // D-114: the server says, per status, whether the fund source is needed ('need', from FOR SIGNATURE OF SECTION CHIEFS on).
    var sources = f.choices.sources.filter(function (s) { return String(s.name).trim().toUpperCase() !== 'N/A'; });
    // D-192: a fund source switched off since stays with the request, so it is still there to be kept.
    var saved0 = ev && ev.source !== null && ev.source !== undefined ? ev.source : null;
    if (saved0 !== null && f.source && String(f.source).trim().toUpperCase() !== 'N/A' && !sources.some(function (s) { return s.id === saved0; })) sources = sources.concat({ id: saved0, name: f.source + ' (switched off)' });
    var src = selectField('e-source', 'Fund source', sources, saved0, '');
    var srcHelp = $('#e-source-h', form);
    var srcBox = [src.parentNode, srcHelp];
    var SOURCE_HELP = { ask: 'Optional for now: where the money will come from, if you already know.',
      need: 'Where the money comes from. It is needed from FOR SIGNATURE OF SECTION CHIEFS on.' };
    var rmBox = el('div', { 'class': 'field' });
    rmBox.appendChild(el('label', { 'for': 'e-remarks' }, 'Remarks'));
    var rm = el('textarea', { id: 'e-remarks', rows: '3', maxlength: '300', 'aria-describedby': 'e-remarks-h' });
    rmBox.appendChild(rm); form.appendChild(rmBox);
    var rmHelp = el('p', { 'class': 'help', id: 'e-remarks-h' }, KIND_HELP.forward);
    rmBox.appendChild(rmHelp);
    function chosen() { return moves.filter(function (x) { return String(x.id) === st.value; })[0] || null; }
    function sourceRule() { var c = chosen(); return (c && c.source) || ''; }
    var gapBox = el('div', { 'class': 'notice warn', hidden: '' });
    form.appendChild(gapBox);
    // D-150: approving past a fund's total is allowed (a fund can be topped up), but with remarks and never unseen.
    var overBox = el('p', { 'class': 'notice warn', hidden: '' });
    form.appendChild(overBox);
    function over() {
      var c = chosen(), b = c && f.budget && /APPROVED/.test(c.name) && f.budget[src.value];
      return b && f.evaluated ? Math.max(0, Math.round((b.approved + f.evaluated - b.allotment) * 100) / 100) : 0;
    }
    function overText() {
      var s = src.options[src.selectedIndex];
      return 'Approving this puts ' + (s ? s.text : 'the fund source') + ' ' + peso(over()) + ' over its total allotment of ' + peso(f.budget[src.value].allotment) + '.';
    }
    function gaps() { var c = chosen(); return (c && c.kind === 'forward' && f.statusGaps && f.statusGaps[c.id]) || []; }
    function showChoice() {
      var rule = sourceRule(), c = chosen();
      srcBox.forEach(function (n) { n.hidden = !rule; });
      rmBox.hidden = !c; // D-168: the remarks show once there is a status to remark on
      if (rule === 'need') src.setAttribute('required', ''); else src.removeAttribute('required');
      if (rule && !srcHelp.classList.contains('error')) srcHelp.textContent = SOURCE_HELP[rule];
      var kind = c ? c.kind : 'forward';
      var past = over(), need = kind !== 'forward' || past > 0;
      overBox.hidden = !past;
      overBox.textContent = past ? overText() + ' You can still go on, but the remarks must say why.' : '';
      if (need) rm.setAttribute('required', ''); else rm.removeAttribute('required');
      if (!rmHelp.classList.contains('error')) rmHelp.textContent = past ? OVER_HELP : KIND_HELP[kind] || KIND_HELP.forward;
      var g = gaps();
      gapBox.textContent = '';
      gapBox.hidden = !g.length;
      if (g.length) {
        gapBox.appendChild(el('p', {}, c.name + ' needs more first:'));
        var ul = el('ul'); g.forEach(function (x) { ul.appendChild(el('li', {}, x.charAt(0).toUpperCase() + x.slice(1) + '.')); });
        gapBox.appendChild(ul);
      }
      return rule;
    }
    showChoice();
    // What a status asks for opens under it, and folds up again for one that does not (D-189)
    // A question that is open asks about the status picked before, so another pick closes it: what is asked and what is saved stay the same.
    function choose() { FWMotion.fold((confirmBox ? [acts] : []).concat(srcBox, rmBox, gapBox, overBox), function () { if (confirmBox) closeConfirm(); showChoice(); }, { host: form, hold: form, leave: confirmBox }); }
    // A red line belongs to what was picked before, so another pick takes it away (D-192).
    function calm() {
      msg.textContent = ''; msg.classList.remove('error');
      [src, st].forEach(function (i) { var h = $('#' + i.id + '-h', form); if (h.classList.contains('error')) { h.textContent = helpText[i.id] || ''; h.classList.remove('error'); } i.removeAttribute('aria-invalid'); });
      rmHelp.classList.remove('error'); rm.removeAttribute('aria-invalid');
    }
    [st, src].forEach(function (i) { i.addEventListener('change', function () { calm(); if (state.putting) showChoice(); else choose(); }); });
    rm.addEventListener('input', function () { if (rm.value.trim() && rmHelp.classList.contains('error')) { rmHelp.classList.remove('error'); rm.removeAttribute('aria-invalid'); showChoice(); } });
    var msg = el('p', { 'class': 'help', role: 'status' });
    form.appendChild(msg);
    var acts = el('div', { 'class': 'actions' });
    var BTN = direct ? 'Save status' : 'Send for approval';
    var btn = el('button', { type: 'submit', 'class': 'btn primary' }, BTN);
    acts.appendChild(btn); form.appendChild(acts);
    var confirmBox = null;

    function mark(input, text) {
      var help = $('#' + input.id + '-h', form);
      input.setAttribute('aria-invalid', text ? 'true' : 'false');
      help.classList.toggle('error', !!text);
      if (text) help.textContent = text;
      return text ? input : null;
    }
    var helpText = {};
    [src, st].forEach(function (i) { helpText[i.id] = $('#' + i.id + '-h', form).textContent; });
    function closeConfirm() { if (confirmBox) confirmBox.remove(); confirmBox = null; btn.hidden = false; }
    function save(rule) {
      return call('evaluate', { fundId: f.id, fundSource: rule && src.value ? Number(src.value) : null, fundStatus: Number(st.value), remarks: rm.value.trim(), file: null,
        shownStatus: ev ? ev.status : null, shownSource: saved0 }); // what this page showed: an old page never writes over a newer save (D-192)
    }
    function saved(res) {
      store('tab', DASH_KEY, null); store('tab', HOME_KEY, null); store('tab', LIST_KEY, null);
      toast(res && res.pending ? 'Sent for approval as change request #' + res.changeId + '. An admin approves or denies it.' : 'Status saved and logged.' + overNote(res) + uploaderNote(res));
      loadFund(region, { again: true, show: '#evaluation' });
    }
    function wasOld(words) { loadFund(region, { again: true, show: '#evaluation', old: words }); }
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (confirmBox) return;
      msg.textContent = ''; msg.classList.remove('error');
      [src, st].forEach(function (i) { $('#' + i.id + '-h', form).textContent = helpText[i.id]; mark(i, ''); });
      rmHelp.classList.remove('error'); rm.setAttribute('aria-invalid', 'false');
      var rule = showChoice(), c = chosen();
      var bad = (!st.value && mark(st, 'Choose a status.')) ||
        (rule === 'need' && !src.value && mark(src, 'Choose a fund source. It is needed from FOR SIGNATURE OF SECTION CHIEFS on.')) ||
        (c && c.kind !== 'forward' && !rm.value.trim() && mark(rm, 'Write the remarks: ' + KIND_HELP[c.kind].replace(/^Required: /, ''))) ||
        (over() && !rm.value.trim() && mark(rm, 'Write the remarks: ' + OVER_HELP.replace(/^Required: /, '')));
      if (bad) { bad.focus(); return; }
      if (readingOpen(msg)) return;
      if (gaps().length) { gapBox.setAttribute('tabindex', '-1'); gapBox.focus(); return; }
      if (!direct) { // a user's change goes to an admin
        var bar = FWMotion.progress(btn, 'Sending…');
        save(rule).then(function (res) { return bar.done('Sent').then(function () { saved(res); }); }).catch(function (err) {
          bar.fail();
          if (isOld(err)) { wasOld(sentence(err)); return; }
          tell(msg, err);
          msg.setAttribute('tabindex', '-1'); msg.focus();
        });
        return;
      }
      // An admin or the owner confirms; a closing move is held until the button fills (D-163).
      var closing = c.kind === 'close';
      confirmBox = el('div', { 'class': 'confirm', role: 'group', 'aria-labelledby': 'e-confirm-q' });
      confirmBox.appendChild(el('p', { id: 'e-confirm-q' }, 'Change request #' + f.id + ' from ' + f.status + ' to ' + c.name +
        (rule && src.value && Number(src.value) !== saved0 ? ', and its fund source ' + (f.source ? 'from ' + f.source + ' ' : '') + 'to ' + src.options[src.selectedIndex].text : '') + '?'));
      if (closing) {
        confirmBox.appendChild(el('p', { 'class': 'help warn-text', id: 'e-confirm-w' }, 'This closes the request for good' +
          (f.evaluated ? ': its evaluated ' + peso(f.evaluated) + ' is no longer counted as allotted or on its way' : '') +
          (f.saa ? ', and SAA control number ' + f.saa + ' stays only as history' : '') + '. Only the owner can reopen it.'));
      }
      var past = over();
      if (past) confirmBox.appendChild(el('p', { 'class': 'help warn-text', id: 'e-confirm-w' }, overText()));
      var pair = confirmButtons(confirmBox, {
        yes: closing ? 'Hold to close the request' : 'Confirm', careful: closing, plain: 'Yes, close the request',
        ids: 'e-confirm-q' + (closing || past ? ' e-confirm-w' : ''), busy: 'Saving…', done: 'Saved',
        cancel: function () { FWMotion.fold(acts, closeConfirm, { leave: confirmBox }); focusStill(btn); },
        send: function () { return save(rule); }, after: saved, old: wasOld
      });
      FWMotion.fold(acts, function () { acts.appendChild(confirmBox); btn.hidden = true; });
      focusStill(pair.no);
    });
    sec.appendChild(form);
    return sec;
  }

  // ---------- D-126: a preview of the file being checked, beside the lines (on a phone, above them) ----------
  var LOCAL_FILES = {};   // document id -> the file this page just uploaded, so it is not fetched back
  var PREVIEW_BLOBS = {}; // document id -> the file fetched once for a preview on this page
  var PREVIEW_URLS = [], PREVIEW_N = 0;
  function dropPreviews() {
    var open = document.querySelectorAll('dialog.doc-full');
    for (var i = 0; i < open.length; i++) { if (open[i].open) open[i].close(); if (open[i].parentNode) open[i].parentNode.removeChild(open[i]); }
    PREVIEW_URLS.splice(0).forEach(function (u) { try { URL.revokeObjectURL(u); } catch (e) { /* already gone */ } });
    var drawn = document.querySelectorAll('.doc-page canvas');
    for (var j = 0; j < drawn.length; j++) emptyCanvas(drawn[j]);
    PDF_TASKS.slice().forEach(closeTask);
    document.documentElement.classList.remove('doc-full-open');
  }
  // The browser's PDF viewer takes keyboard focus when it loads, which would pull the caret out of a
  // field the person is typing in. Focus that lands in a preview while it is still loading, without a
  // Tab, goes back where it was. An iframe never matches :focus once its page has focus, so the ring
  // is a class.
  var FRAME_TAB = 0, FRAME_LAST_FOCUS = null, FRAME_SETTLE_MS = 2000;
  document.addEventListener('keydown', function (e) { if (e.key === 'Tab') FRAME_TAB = Date.now(); }, true);
  function frameSettling(f) { return Date.now() < Number(f.getAttribute('data-settled') || 0); }
  window.addEventListener('blur', function () {
    var before = FRAME_LAST_FOCUS;
    setTimeout(function () {
      var f = document.activeElement;
      if (!f || !f.classList || !f.classList.contains('doc-frame')) return;
      if (Date.now() - FRAME_TAB < 800 || !frameSettling(f)) { f.classList.add('in-focus'); return; }
      if (before && before !== f && document.contains(before) && before.focus) before.focus({ preventScroll: true });
      else f.blur();
    }, 0);
  });
  document.addEventListener('focusin', function (e) {
    if (!e.target.classList || !e.target.classList.contains('doc-frame')) FRAME_LAST_FOCUS = e.target;
    var on = document.querySelectorAll('.doc-frame.in-focus');
    for (var i = 0; i < on.length; i++) if (on[i] !== e.target) on[i].classList.remove('in-focus');
  });
  window.addEventListener('focus', function () {
    var on = document.querySelectorAll('.doc-frame.in-focus');
    for (var i = 0; i < on.length; i++) on[i].classList.remove('in-focus');
  });
  // Files kept for previews on this page: the last three, so a long session does not pile them up.
  function keepFew(map, key, value) {
    delete map[key];
    map[key] = value;
    var keys = Object.keys(map);
    while (keys.length > 3) delete map[keys.shift()];
  }
  function b64Blob(data, mime) {
    var bin = atob(data), bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: mime });
  }
  // D-133: rotate and zoom. PDFs are drawn page by page with PDF.js (Apache-2.0, web/vendor, loaded
  // only when a PDF preview opens), so they also show on phones whose browser has no PDF viewer.
  // If PDF.js cannot open a file, the browser's own viewer is used as before.
  // The module that loads PDF.js (web/vendor/pdfjs-entry.js); the version tag of app.js keeps it fresh.
  var PDFJS_ENTRY = 'vendor/pdfjs-entry.js';
  var APP_TAG = ((document.currentScript && /[?&]v=([^&]+)/.exec(document.currentScript.src)) || [])[1] || 'dev';
  var PDFJS_P = null, PDF_TASKS = [];
  function pdfLib() {
    if (!PDFJS_P) {
      PDFJS_P = new Promise(function (ok, no) {
        if (window.FW_PDFJS) return ok(window.FW_PDFJS);
        // A browser too old for modules never loads it: its own PDF viewer is used instead.
        if (!('noModule' in document.createElement('script'))) return no(new Error('No modules in this browser.'));
        var s = document.createElement('script');
        s.type = 'module';
        s.src = new URL(PDFJS_ENTRY, document.baseURI).href + '?v=' + encodeURIComponent(APP_TAG);
        s.onload = function () { if (window.FW_PDFJS) ok(window.FW_PDFJS); else no(new Error('PDF.js did not start.')); };
        s.onerror = function () { no(new Error('PDF.js could not be loaded.')); };
        document.head.appendChild(s);
      }).then(function (pdf) {
        pdf.lib.GlobalWorkerOptions.workerSrc = pdf.base + 'pdf.worker.min.js';
        return pdf;
      });
      PDFJS_P.catch(function () { PDFJS_P = null; });
    }
    return PDFJS_P;
  }
  // Each open PDF keeps a helper (a worker) with the parsed file. Only the last three on this page
  // stay; closing the loading task frees its document and worker, also while it is still loading.
  function keepTask(task) {
    PDF_TASKS.push(task);
    while (PDF_TASKS.length > 3) closeTask(PDF_TASKS.shift());
  }
  function closeTask(task) {
    var i = PDF_TASKS.indexOf(task);
    if (i >= 0) PDF_TASKS.splice(i, 1);
    try { task.destroy(); } catch (e) { /* already closed */ }
  }
  // Phones run out of canvas memory sooner, so their pages are drawn with fewer pixels.
  function canvasCap() { return window.matchMedia && matchMedia('(pointer: coarse)').matches ? 5e6 : 12e6; }
  function emptyCanvas(c) { if (c) { c.width = 0; c.height = 0; if (c.parentNode) c.parentNode.removeChild(c); } }
  var ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4], ZOOM_FIT = 2;
  var VIEW_STATE = {}; // file -> { turn: quarter turns clockwise, zoom: index in ZOOMS }, so a rebuilt preview keeps them
  // The scroll box both viewers share. Pages fit its width at zoom 100%.
  function viewBox(label) {
    return el('div', { 'class': 'doc-view', tabindex: '0', role: 'region', 'aria-label': label + ', scrolls' });
  }
  function boxWidth(box) {
    var cs = getComputedStyle(box);
    return box.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
  }
  function pdfView(doc, label, st) {
    var box = viewBox(label + ', ' + doc.numPages + (doc.numPages === 1 ? ' page' : ' pages'));
    var pages = [], scale = 0, turnDrawn = -1;
    var near = new IntersectionObserver(function (seen) {
      seen.forEach(function (s) { var p = s.target._page; p.near = s.isIntersecting; if (p.near && p.want !== p.drawn && p.pending !== p.want) draw(p); });
    }, { root: box, rootMargin: '100% 0px' });
    var far = new IntersectionObserver(function (seen) {
      seen.forEach(function (s) { if (!s.isIntersecting) release(s.target._page); });
    }, { root: box, rootMargin: '400% 0px' });
    // Canvases that are dropped are emptied at once: waiting for the browser to tidy them can fill a phone's memory.
    function stop(p) {
      if (p.task) { p.task.cancel(); p.task = null; }
      emptyCanvas(p.next); p.next = null;
      p.pending = '';
    }
    function release(p) {
      stop(p);
      emptyCanvas(p.canvas); p.canvas = null;
      p.drawn = '';
    }
    function draw(p) {
      stop(p);
      var vp = p.vp, want = p.want, dpr = Math.min(window.devicePixelRatio || 1, 2), cap = canvasCap();
      if (vp.width * vp.height * dpr * dpr > cap) dpr = Math.sqrt(cap / (vp.width * vp.height));
      var c = document.createElement('canvas');
      p.next = c;
      c.width = Math.max(1, Math.floor(vp.width * dpr));
      c.height = Math.max(1, Math.floor(vp.height * dpr));
      var task = p.page.render({ canvas: c, viewport: vp, transform: dpr === 1 ? null : [dpr, 0, 0, dpr, 0, 0] });
      p.task = task; p.pending = want;
      task.promise.then(function () {
        if (p.task !== task) return;
        p.task = null; p.pending = ''; p.next = null;
        c.setAttribute('aria-hidden', 'true');
        emptyCanvas(p.canvas);
        p.slot.appendChild(c);
        p.canvas = c; p.drawn = want;
        p.slot.classList.remove('failed');
      }).catch(function (e) {
        if (p.next === c) p.next = null;
        emptyCanvas(c);
        if (e && e.name === 'RenderingCancelledException') return;
        if (p.task === task) { p.task = null; p.pending = ''; }
        p.slot.classList.add('failed');
      });
    }
    // Sizes every page for the current turn and zoom; the pages in view are drawn again, the old
    // drawing stays stretched in place until the new one is ready (unless the page turned).
    function layout() {
      var w = boxWidth(box);
      if (w < 60 || !pages.length) return;
      var widest = 0;
      pages.forEach(function (p) { widest = Math.max(widest, p.page.getViewport({ scale: 1, rotation: (p.page.rotate + st.turn * 90) % 360 }).width); });
      var s = w / widest * ZOOMS[st.zoom];
      if (s === scale && st.turn === turnDrawn) return;
      // After a turn the page that was in view comes back to the top; after a zoom the same spot stays in the middle.
      var turned = turnDrawn !== -1 && st.turn !== turnDrawn;
      var atTop = box.scrollTop < 4, inView = pages[0];
      pages.forEach(function (p) { if (p.slot.offsetTop <= box.scrollTop + box.clientHeight / 3) inView = p; });
      var keepY = (box.scrollTop + box.clientHeight / 2) / Math.max(1, box.scrollHeight);
      var keepX = box.scrollWidth > box.clientWidth ? (box.scrollLeft + box.clientWidth / 2) / box.scrollWidth : 0.5;
      if (st.turn !== turnDrawn) pages.forEach(release);
      scale = s; turnDrawn = st.turn;
      pages.forEach(function (p) {
        p.vp = p.page.getViewport({ scale: s, rotation: (p.page.rotate + st.turn * 90) % 360 });
        p.want = s + ':' + st.turn;
        p.slot.style.width = Math.floor(p.vp.width) + 'px';
        p.slot.style.height = Math.floor(p.vp.height) + 'px';
        if (p.near) draw(p);
      });
      if (turned) box.scrollTop = inView.slot.offsetTop - (parseFloat(getComputedStyle(box).paddingTop) || 0);
      else if (!atTop) box.scrollTop = keepY * box.scrollHeight - box.clientHeight / 2;
      box.scrollLeft = keepX * box.scrollWidth - box.clientWidth / 2;
    }
    var ready = (function next(n) {
      if (n > doc.numPages) return Promise.resolve();
      return doc.getPage(n).then(function (page) {
        var slot = el('div', { 'class': 'doc-page', role: 'img', 'aria-label': 'Page ' + n + ' of ' + doc.numPages });
        var p = { n: n, page: page, slot: slot, canvas: null, next: null, task: null, drawn: '', want: '', pending: '', near: false };
        slot._page = p;
        pages.push(p);
        box.appendChild(slot);
        return next(n + 1);
      });
    })(1).then(function () {
      layout();
      pages.forEach(function (p) { near.observe(p.slot); far.observe(p.slot); });
    });
    // D-153: brings a page (and a spot on it, 0 to 100 down) into view.
    function goTo(n, top) {
      var p = pages[Math.min(n, pages.length) - 1];
      if (!p) return;
      var down = st.turn ? 0 : Math.max(0, (top || 0) - 8) / 100 * p.slot.offsetHeight;
      box.scrollTop = p.slot.offsetTop - (parseFloat(getComputedStyle(box).paddingTop) || 0) + down;
    }
    return { el: box, ready: ready, layout: layout, goTo: goTo };
  }
  // A picture keeps its <img> (and its alt text); turning it only moves it inside a box of the turned size.
  function imageView(src, label, st) {
    var box = viewBox(label);
    var pic = el('div', { 'class': 'doc-pic' });
    var img = el('img', { src: src, alt: label });
    pic.appendChild(img);
    box.appendChild(pic);
    function layout() {
      var w = img.naturalWidth, h = img.naturalHeight, room = boxWidth(box);
      if (!w || !h || room < 60) return;
      var side = st.turn % 2 === 1;
      var s = room / (side ? h : w) * ZOOMS[st.zoom];
      img.style.width = Math.round(w * s) + 'px';
      img.style.height = Math.round(h * s) + 'px';
      img.style.transform = 'translate(-50%, -50%) rotate(' + (st.turn * 90) + 'deg)';
      pic.style.width = Math.round((side ? h : w) * s) + 'px';
      pic.style.height = Math.round((side ? w : h) * s) + 'px';
    }
    var ready = new Promise(function (ok, no) {
      if (img.complete && img.naturalWidth) ok();
      img.addEventListener('load', function () { ok(); });
      img.addEventListener('error', function () { no(new Error('The picture could not be shown.')); });
    }).then(layout);
    return { el: box, ready: ready, layout: layout };
  }
  // src: { file } for a file picked on this page, or { documentId, link } for a saved one. label names the file.
  function docPreview(src, label) {
    var id = 'pv' + (++PREVIEW_N);
    var key = src.file ? 'f:' + src.file.name + ':' + src.file.size + ':' + src.file.lastModified : 'd:' + src.documentId;
    var st = VIEW_STATE[key] || (VIEW_STATE[key] = { turn: 0, zoom: ZOOM_FIT });
    var box = el('section', { 'class': 'doc-preview', 'aria-labelledby': id + '-t' });
    var head = el('div', { 'class': 'doc-preview-head' });
    head.appendChild(el('h3', { id: id + '-t' }, 'The file'));
    var toggle = el('button', { type: 'button', 'class': 'btn quiet doc-toggle', 'aria-expanded': 'true', 'aria-controls': id + '-b' }, 'Hide the preview');
    head.appendChild(toggle);
    box.appendChild(head);
    box.appendChild(el('p', { 'class': 'help' }, label + '. Check the lines against it.'));
    // One status line that stays, so a screen reader hears how the loading ended.
    var status = el('p', { 'class': 'help', role: 'status' }, 'Loading the preview…');
    box.appendChild(status);
    var body = el('div', { 'class': 'doc-preview-body', id: id + '-b' });
    box.appendChild(body);
    toggle.addEventListener('click', function () {
      var shut = toggle.getAttribute('aria-expanded') === 'true';
      toggle.setAttribute('aria-expanded', String(!shut));
      toggle.textContent = shut ? 'Show the preview' : 'Hide the preview';
      var split = box.closest('.review-split'), draw = function () {
        body.hidden = shut;
        box.classList.toggle('is-closed', shut);
        // On a computer the form takes the whole width while the preview is hidden.
        if (split) split.classList.toggle('preview-closed', shut);
      };
      // Above the form it folds up like everything else (D-189). Beside it the lines take its room and wrap anew, so there is no edge to follow.
      if (window.matchMedia('(min-width: 64rem)').matches) draw(); else FWMotion.fold(body, draw, { hold: box });
    });
    function driveLink(text) {
      if (!src.link) return null;
      var a = el('a', { href: src.link, target: '_blank', rel: 'noopener' }, text);
      a.appendChild(el('span', { 'class': 'visually-hidden' }, ' (Google Drive, new tab)'));
      return a;
    }
    // ----- the tools: rotate, zoom, full screen -----
    var view = null, jump = null, waiting = null;
    // D-153: the review shows a page of the file beside what was read from it. Asked for while the file is still loading, it waits.
    box._goTo = function (n, top) {
      if (box.classList.contains('is-closed')) toggle.click();
      if (jump) jump(n, top); else waiting = [n, top];
    };
    var tools = el('div', { 'class': 'doc-tools', role: 'group', 'aria-label': 'Preview tools' });
    function toolBtn(name, text) {
      var b = el('button', { type: 'button', 'class': 'btn doc-tool', 'aria-label': text, title: text });
      b.appendChild(icon(name));
      return b;
    }
    var left = toolBtn('turnLeft', 'Rotate left'), right = toolBtn('turnRight', 'Rotate right');
    var smaller = toolBtn('zoomOut', 'Zoom out'), bigger = toolBtn('zoomIn', 'Zoom in');
    var zoomText = el('span', { 'class': 'doc-zoom', 'aria-hidden': 'true' });
    var say = el('span', { 'class': 'visually-hidden', role: 'status' });
    var full = el('button', { type: 'button', 'class': 'btn doc-full-btn' });
    var turnGroup = el('span', { 'class': 'doc-tool-group' }), zoomGroup = el('span', { 'class': 'doc-tool-group' });
    turnGroup.appendChild(left); turnGroup.appendChild(right);
    zoomGroup.appendChild(smaller); zoomGroup.appendChild(zoomText); zoomGroup.appendChild(bigger);
    tools.appendChild(turnGroup); tools.appendChild(zoomGroup); tools.appendChild(full); tools.appendChild(say);
    function paintTools() {
      var pct = Math.round(ZOOMS[st.zoom] * 100) + '%';
      zoomText.textContent = pct;
      // aria-disabled, not disabled: a disabled button would drop the keyboard focus at 50% or 400%.
      smaller.setAttribute('aria-disabled', String(st.zoom === 0));
      bigger.setAttribute('aria-disabled', String(st.zoom === ZOOMS.length - 1));
      smaller.setAttribute('aria-label', 'Zoom out (now ' + pct + ')');
      bigger.setAttribute('aria-label', 'Zoom in (now ' + pct + ')');
      full.textContent = '';
      full.appendChild(icon(dlg ? 'shrink' : 'expand'));
      full.appendChild(document.createTextNode(dlg ? 'Close full screen' : 'Full screen'));
    }
    function turn(by) {
      st.turn = (st.turn + by + 4) % 4;
      if (view) view.layout();
      say.textContent = st.turn ? 'Turned ' + (st.turn * 90) + ' degrees to the right.' : 'Turned back upright.';
    }
    function zoom(by) {
      var to = Math.max(0, Math.min(ZOOMS.length - 1, st.zoom + by));
      if (to === st.zoom) return;
      st.zoom = to;
      paintTools();
      if (view) view.layout();
      say.textContent = 'Zoom ' + Math.round(ZOOMS[st.zoom] * 100) + '%.';
    }
    left.addEventListener('click', function () { turn(-1); });
    right.addEventListener('click', function () { turn(1); });
    smaller.addEventListener('click', function () { zoom(-1); });
    bigger.addEventListener('click', function () { zoom(1); });
    // Full screen: the preview moves into a dialog over the whole page and comes back when it closes.
    var dlg = null, mark = null, lastSpot = null;
    // Moving the preview resets its scroll box, so the spot in the middle of it is put back. Esc has
    // already hidden the dialog when closeFull runs, so the spot is also noted while scrolling there.
    function spot() {
      var v = view && view.el;
      return v ? { el: v, y: (v.scrollTop + v.clientHeight / 2) / Math.max(1, v.scrollHeight), x: (v.scrollLeft + v.clientWidth / 2) / Math.max(1, v.scrollWidth) } : null;
    }
    function backTo(at) {
      if (!at || !document.contains(at.el)) return;
      var v = at.el;
      v.scrollTop = at.y * v.scrollHeight - v.clientHeight / 2;
      v.scrollLeft = at.x * v.scrollWidth - v.clientWidth / 2;
    }
    function openFull() {
      var at = spot();
      mark = document.createComment('preview');
      box.parentNode.insertBefore(mark, box);
      dlg = el('dialog', { 'class': 'doc-full', 'aria-labelledby': id + '-t' });
      dlg.addEventListener('close', closeFull);
      document.body.appendChild(dlg);
      dlg.appendChild(box);
      box.classList.add('is-full');
      document.documentElement.classList.add('doc-full-open');
      paintTools();
      dlg.showModal();
      full.focus();
      backTo(at);
      lastSpot = spot();
      if (view) view.el.addEventListener('scroll', remember, { passive: true });
    }
    function remember() { if (dlg && dlg.open) lastSpot = spot(); }
    function closeFull() {
      if (!dlg) return;
      var d = dlg, at = d.open ? spot() : lastSpot;
      if (view) view.el.removeEventListener('scroll', remember);
      dlg = null;
      box.classList.remove('is-full');
      document.documentElement.classList.remove('doc-full-open');
      if (mark && mark.parentNode) { mark.parentNode.insertBefore(box, mark); mark.parentNode.removeChild(mark); }
      mark = null;
      if (d.open) d.close();
      if (d.parentNode) d.parentNode.removeChild(d);
      paintTools();
      backTo(at);
      if (document.contains(full)) full.focus();
    }
    full.addEventListener('click', function () { if (dlg) closeFull(); else openFull(); });
    if (!window.HTMLDialogElement || !document.createElement('dialog').showModal) full.hidden = true;
    // The page width changes when the window, the full screen or the scroll bar changes.
    var sized = 0, resize = window.ResizeObserver ? new ResizeObserver(function () {
      clearTimeout(sized);
      sized = setTimeout(function () { if (view) view.layout(); }, 120);
    }) : null;
    function useView(v, open) {
      view = v;
      paintTools();
      body.appendChild(tools);
      body.appendChild(v.el);
      body.appendChild(open);
      if (resize) resize.observe(v.el);
      return v.ready.then(function () {
        jump = function (n, top) { if (v.goTo) v.goTo(n, top); };
        if (waiting) { jump(waiting[0], waiting[1]); waiting = null; }
        status.textContent = 'The preview has loaded.';
        status.classList.add('visually-hidden');
      });
    }
    function show(blob) {
      var url = URL.createObjectURL(blob);
      PREVIEW_URLS.push(url);
      body.textContent = '';
      var open = el('div', { 'class': 'actions' });
      open.appendChild(el('a', { href: url, target: '_blank', rel: 'noopener', 'class': 'btn' }, 'Open it in a new tab'));
      if (blob.type !== 'application/pdf') {
        useView(imageView(url, label, st), open).catch(function () { fail('The picture could not be shown here.'); });
        return;
      }
      var task = null;
      pdfLib().then(function (pdf) {
        return blob.arrayBuffer().then(function (buf) {
          task = pdf.lib.getDocument({
            data: new Uint8Array(buf), wasmUrl: pdf.base + 'wasm/', standardFontDataUrl: pdf.base + 'standard_fonts/',
            iccUrl: pdf.base + 'iccs/', enableXfa: false
          });
          keepTask(task);
          return task.promise;
        });
      }).then(function (doc) {
        return useView(pdfView(doc, label, st), open);
      }).catch(function () {
        if (task) closeTask(task);
        if (document.contains(box)) browserViewer(url, open);
      });
    }
    // The browser's own PDF viewer (it has its own rotate and zoom), when PDF.js could not open the file.
    function browserViewer(url, open) {
      view = null;
      body.textContent = '';
      jump = function (n) {
        var fr = $('.doc-frame', body);
        if (!fr) return;
        fr.setAttribute('data-settled', String(Date.now() + FRAME_SETTLE_MS));
        fr.src = url + '#page=' + n + '&view=FitH';
      };
      status.textContent = 'The preview has loaded.';
      status.classList.add('visually-hidden');
      // Phones such as Android cannot show a PDF inside a page: they get a button that opens it instead.
      if (navigator.pdfViewerEnabled === false) body.appendChild(el('p', { 'class': 'notice' }, 'This browser cannot show this PDF inside the page. Open it in a new tab to check the lines against it.'));
      else {
        // Settling ends 2 s after the viewer loads, or after 8 s if it never says so.
        var frame = el('iframe', { src: url + '#view=FitH', title: label, 'class': 'doc-frame', 'data-settled': String(Date.now() + 8000) });
        frame.addEventListener('load', function () {
          frame.setAttribute('data-settled', String(Math.min(Number(frame.getAttribute('data-settled')), Date.now() + FRAME_SETTLE_MS)));
        });
        body.appendChild(frame);
      }
      body.appendChild(open);
    }
    function fail(text) {
      view = null;
      body.textContent = '';
      status.textContent = '';
      var p = el('p', { 'class': 'notice warn', role: 'alert' }, text + ' ');
      var a = driveLink('Open it in Google Drive');
      if (a) p.appendChild(a);
      body.appendChild(p);
    }
    if (src.file) show(src.file.type ? src.file : new Blob([src.file], { type: fileKind(src.file) }));
    else if (LOCAL_FILES[src.documentId]) show(LOCAL_FILES[src.documentId]);
    else if (PREVIEW_BLOBS[src.documentId]) show(PREVIEW_BLOBS[src.documentId]);
    else call('fileData', src.documentId).then(function (d) {
      keepFew(PREVIEW_BLOBS, src.documentId, b64Blob(d.data, d.mime));
      show(PREVIEW_BLOBS[src.documentId]);
    }).catch(function (e) { fail(isAuthError(e) ? 'Your sign-in ended, so the file cannot be shown here.' : sentence(e)); }); // the form beside it stays (D-192)
    return box;
  }
  // The file comes first (on a phone it sits above the form); on a computer CSS puts it beside the form.
  function withPreview(main, preview) {
    var split = el('div', { 'class': 'review-split' + (preview ? ' has-preview' : '') });
    if (preview) split.appendChild(el('div', { 'class': 'doc-side' })).appendChild(preview);
    split.appendChild(main);
    return split;
  }

  // ---------- allotment: AI reading and review before saving (slice 3 PR 3) ----------
  // The newest evaluated program of work, with its DUPA in the same file (D-115).
  function programFile(f) {
    return (f.documents || []).filter(function (d) { return docKindOf(d) === 'program'; })[0] || null;
  }
  function readingWhat(f) {
    return 'program of work file #' + programFile(f).id + ' (with its DUPA)';
  }
  function allotmentStart(f, region, sec) {
    var box = emptyBox('inbox', 'No allotment yet', f.aiReady
      ? 'Let the AI read the evaluated program of work and its DUPA, then check the lines and the total before saving. Or type the work items yourself.'
      : 'Type the work items from the evaluated program of work. AI reading switches on once the AI key is added.');
    var acts = el('div', { 'class': 'actions' });
    var file = programFile(f);
    var msg = el('p', { 'class': 'help', role: 'status' });
    if (f.aiReady && file) {
      var read = el('button', { type: 'button', 'class': 'btn primary' }, 'Read with AI');
      read.addEventListener('click', function () {
        var bar = FWMotion.progress(read, 'Reading…');
        msg.classList.remove('error');
        msg.textContent = 'The AI is reading ' + readingWhat(f) + '. This can take up to a minute. You can switch to another tab meanwhile: this tab\'s title shows \u2713 Done when it is ready.';
        hand.disabled = true; // one form at a time: the reading opens in its place
        call('readProgram', { fundId: f.id, documentId: file.id }).then(function (p) {
          openEditor(sec, box, allotmentEditor(f, region, p, sec));
        }).catch(function (e) {
          hand.disabled = false; bar.fail();
          tell(msg, e);
          msg.setAttribute('tabindex', '-1'); msg.focus();
        });
      });
      acts.appendChild(read);
    }
    var hand = el('button', { type: 'button', 'class': 'btn' }, 'Type the work items');
    hand.addEventListener('click', function () {
      openEditor(sec, box, allotmentEditor(f, region, { fromAi: false, lines: [] }, sec));
    });
    acts.appendChild(hand);
    box.appendChild(acts);
    box.appendChild(msg);
    return box;
  }

  // The checking starts at the top of the screen, so the list and the file beside it get all of its height (D-169).
  function showEditor(ed) {
    openPartOf(ed);
    focusStill($('.ai-ready', ed) || $('.line-row select', ed));
    if (ed.scrollIntoView) ed.scrollIntoView({ block: 'start', behavior: stillMotion() ? 'auto' : 'smooth' });
  }
  // The buttons give way to the lines to check: the section opens while the page takes them to the top of the screen, as one movement (D-189).
  function openEditor(sec, box, ed) {
    var seen = FWMotion.fold([], function () { sec.replaceChild(ed, box); }, { host: sec, key: sec, fresh: function () { return [{ n: ed }]; }, top: function () { return ed.getBoundingClientRect().top; } });
    if (seen) focusStill($('.ai-ready', ed) || $('.line-row select', ed)); else showEditor(ed);
  }

  // D-153: what was read, laid out in the order of the file: page by page, from the top of each page down.
  // Items whose place is not known come last; with no places at all (typed by hand) it is one plain list.
  function fileOrder(f, p, opSrc, units) {
    var parts = [], seen = {};
    // Items of one kind on one page stay together (kind + page); tables stand alone.
    function put(kind, at, item, alone) {
      var page = at && at.page ? at.page : 0, top = page ? at.top || 0 : 0, key = kind + ':' + page;
      var g = alone ? null : seen[key];
      if (!g) {
        g = { kind: kind, page: page, top: top, n: parts.length, items: [] };
        parts.push(g);
        if (!alone) seen[key] = g;
      }
      g.top = Math.min(g.top, top);
      g.items.push(item);
    }
    if (p.fromAi) (p.details || []).forEach(function (d) { put('facts', d, d); });
    if (f.operational) OP_FIELDS.forEach(function (fd) {
      var v = opSrc[fd.key];
      put('bench', v === null || v === undefined ? null : (opSrc.places || {})[fd.key], fd);
    });
    (p.lines && p.lines.length ? p.lines : [null]).forEach(function (l) { put('lines', l, l); });
    if (p.fromAi) (p.tables || []).forEach(function (t) { put('table', t, t, true); });
    if (units) units.refs.forEach(function (r) { put('unit', r, r, !!p.fromAi); });
    // Typed by hand: the lines come first, as before.
    var rank = p.fromAi ? { facts: 0, bench: 1, lines: 2, table: 3, unit: 4 } : { lines: 0, bench: 1, unit: 2 };
    parts.sort(function (a, b) {
      return (a.page || Infinity) === (b.page || Infinity) ? a.top - b.top || rank[a.kind] - rank[b.kind] || a.n - b.n : (a.page || Infinity) - (b.page || Infinity);
    });
    return parts;
  }

  function allotmentEditor(f, region, p, sec, back) {
    var wrap = el('div', { 'class': 'allot-editor' });
    var form = el('form', { novalidate: '' });
    var preview = null, anyway = false;
    var printed = p.fromAi && p.evaluatedTotal !== null && p.evaluatedTotal !== undefined ? Number(p.evaluatedTotal) : null;
    // A total that does not match means at least one line is wrong, and nobody knows which: no line starts ticked.
    var printedOff = printed !== null && Math.abs((p.lines || []).reduce(function (t, l) { return t + (Number(l.amount) || 0); }, 0) - printed) >= 0.005;

    // ----- the ticks: one per line, benchmark, group of facts and table -----
    function ticks() { return $all('.tick input', form); }
    function openTicks() { return ticks().filter(function (b) { return !b.checked; }); }
    function setTick(b, by) {
      b.checked = !!by;
      b.parentNode.setAttribute('data-by', by);
      $('.tick-state', b.parentNode).textContent = by === 'ai' ? 'Ticked by the AI' : by === 'you' ? 'Checked by you' : 'Not checked yet';
    }
    function tick(item, name, by, page, top) {
      var lab = el('label', { 'class': 'tick' }), b = el('input', { type: 'checkbox' });
      lab.appendChild(b);
      lab.appendChild(el('span', { 'class': 'visually-hidden tick-name' }, name + ': '));
      lab.appendChild(el('span', { 'class': 'tick-state' }));
      setTick(b, by);
      lab.title = 'Tick it once you have checked it against the file';
      if (page) { b.setAttribute('data-page', String(page)); b.setAttribute('data-top', String(top || 0)); }
      b.addEventListener('change', function (e) { e.stopPropagation(); setTick(b, b.checked ? 'you' : ''); paintBar(); });
      // Correcting a figure means the person looked at it.
      item.addEventListener('input', function (e) { if (e.target !== b && lab.getAttribute('data-by') !== 'you') { setTick(b, 'you'); paintBar(); } });
      return lab;
    }

    // ----- the bar that stays in view: how far the check is, the total, Save -----
    var bar = el('div', { 'class': 'check-bar' });
    var barText = el('div', { 'class': 'check-count' });
    var done = el('p', { role: 'status' }), barSum = el('p', { 'class': 'num' });
    if (p.fromAi) barText.appendChild(done);
    barText.appendChild(barSum);
    bar.appendChild(barText);
    var barActs = el('div', { 'class': 'actions' });
    var nextBtn = el('button', { type: 'button', 'class': 'btn' }, 'Next');
    nextBtn.appendChild(el('span', { 'class': 'bar-more' }, '\u00a0to check')); // out of sight on a phone, so the bar is one row there
    if (p.fromAi) barActs.appendChild(nextBtn);
    var saveWord = p.pending ? 'Save the file and the details' : 'Save the allotment';
    var save = el('button', { type: 'submit', 'class': 'btn primary' }, saveWord);
    barActs.appendChild(save);
    bar.appendChild(barActs);
    var msg = el('p', { 'class': 'help', role: 'status' });
    bar.appendChild(msg);
    form.appendChild(bar);
    // The heading of a DUPA sheet stays in view right under this bar, so it has to know how tall the bar is.
    if (window.ResizeObserver) new ResizeObserver(function () { form.style.setProperty('--bar', bar.offsetHeight + 'px'); }).observe(bar);
    var badNow = 0;
    function paintBar(bad) {
      if (bad !== undefined) badNow = bad;
      if (anyway) { anyway = false; save.textContent = saveWord; msg.textContent = ''; msg.classList.remove('error'); }
      var all = ticks().length, left = openTicks().length;
      var t = (left ? (all - left) + ' of ' + all + ' checked' : 'All ' + all + ' checked') + (units && units.waiting() ? ', DUPA still coming' : '');
      if (done.textContent !== t) done.textContent = t;
      nextBtn.setAttribute('aria-disabled', String(!left));
      // The coloured button is the next thing to do: check while something is left, then save (D-177).
      if (p.fromAi) { nextBtn.classList.toggle('primary', left > 0); save.classList.toggle('primary', !left && !(units && units.waiting())); }
      barSum.textContent = 'Total ' + peso(sumNow) + (badNow ? ', ' + badNow + ' without an amount' : printed === null ? '' : Math.abs(sumNow - printed) < 0.005 ? ', as on the file' : ', the file says ' + peso(printed));
    }
    nextBtn.addEventListener('click', function () {
      var all = ticks(), from = nextBtn._last ? all.indexOf(nextBtn._last) : -1;
      var to = all.slice(from + 1).concat(all.slice(0, from + 1)).filter(function (b) { return !b.checked; })[0];
      if (!to) return;
      nextBtn._last = to;
      var shut = to.closest('details'); if (shut) shut.open = true;
      to.focus({ preventScroll: true });
      (to.closest('.line-row, .field') || to.closest('.read-item') || to).scrollIntoView({ block: 'center', behavior: stillMotion() ? 'auto' : 'smooth' });
      if (preview && to.getAttribute('data-page')) preview._goTo(Number(to.getAttribute('data-page')), Number(to.getAttribute('data-top')));
    });

    if (p.fromAi) {
      var n = el('div', { 'class': 'notice warn ai-ready', tabindex: '-1', role: 'group', 'aria-labelledby': 'ai-ready-p' });
      var lead = el('p', { id: 'ai-ready-p' });
      n.appendChild(lead);
      // The count is in the bar under it, and only there: the DUPA sheets still add to it (Q-100).
      lead.textContent = 'Check what the AI did not tick against the file, then save. Nothing is saved yet.';
      var over = [[p.detailsLeftOut, 'fact', 80], [p.tablesLeftOut, 'table', 60]].filter(function (c) { return c[0]; });
      if (over.length) n.appendChild(el('p', {}, over.map(function (c) { return fmt(c[0]) + ' ' + c[1] + (c[0] === 1 ? '' : 's') + ' past the first ' + c[2]; }).join(' and ') + ' will not be kept, only in the file.'));
      var file = p.pending ? null : programFile(f);
      if (file && file.link) { var a = el('a', { href: file.link, target: '_blank', rel: 'noopener' }, 'Open the file'); a.appendChild(el('span', { 'class': 'visually-hidden' }, ' (Google Drive, new tab)')); n.appendChild(a); }
      if (p.notes) {
        var more = n.appendChild(el('button', { type: 'button', 'class': 'linkish ai-notes', 'aria-expanded': 'false' }, 'What the AI noted'));
        var said = n.appendChild(el('p', { hidden: '' }, p.notes));
        more.addEventListener('click', function () { FWMotion.fold(n, function () { said.hidden = !said.hidden; more.setAttribute('aria-expanded', String(!said.hidden)); }); });
      }
      wrap.appendChild(n);
    }
    // D-171: the DUPA sheets: of this file, their elements read next; or, for a change made by hand, the saved ones.
    // Turns the file beside the form to a page. up = also go to it: on a phone it sits above the form.
    function goPage(page, top, up) {
      if (!preview) return;
      preview._goTo(page, top || 0);
      if (up && !window.matchMedia('(min-width: 64rem)').matches) preview.scrollIntoView({ block: 'start', behavior: stillMotion() ? 'auto' : 'smooth' });
    }
    var unitHelp = { tick: tick, go: goPage, changed: function () { paintBar(); }, wrong: function (box) {
      msg.textContent = box.getAttribute('data-say'); msg.classList.add('error');
      var shut = box.closest('details'); if (shut) shut.open = true;
      box.focus();
    } };
    var units = p.fromAi ? p.unitSheets && unitReview(p.unitSheets, function (list) {
      return (p.pending && !p.saved ? p.pending.sent() : Promise.resolve(null)).then(function (sent) {
        return call('readUnitPrices', sent ? { fundId: f.id, file: sent, sheets: list } : { fundId: f.id, documentId: p.documentId, sheets: list });
      }).catch(function (e) { if (p.pending) forgetSent(p.pending.picked, e); throw e; });
    }, unitHelp) : f.units && f.units.sheets.length && !p.pending ? unitReview(JSON.parse(JSON.stringify(f.units.sheets)), null, unitHelp) : null;
    if (units && p.fromAi) $('.ai-ready', wrap).appendChild(units.news);

    // ----- the items, in the order of the file -----
    var opSrc = (p.fromAi && p.operation ? p.operation : f.operation) || {};
    var ai = p.fromAi && p.operation ? p.operation : null;
    var parts = fileOrder(f, p, opSrc, units), paged = parts.some(function (g) { return g.page; });
    var H = paged ? 'h4' : 'h3', lineLists = [], pageBox = null, pageNow = -1;
    var add = el('button', { type: 'button', 'class': 'btn' }, 'Add a line');
    function linesBlock(g) {
      var box = el('div', { 'class': 'read-item' });
      box.appendChild(el(H, {}, 'Work items'));
      // Said once for the whole list, not under every line (D-169).
      if (printedOff) box.appendChild(el('p', { 'class': 'line-note', id: 'lines-off' }, 'The lines do not add up to the total on the file, so check every line.'));
      var list = el('div', { 'class': 'line-list' });
      var head = el('div', { 'class': 'line-row line-head', 'aria-hidden': 'true' });
      ['', 'Work item', 'What the line says', 'Quantity', 'Unit', 'Amount', ''].forEach(function (h) { head.appendChild(el('span', {}, h)); });
      list.appendChild(head);
      box.appendChild(list);
      lineLists.push({ el: list, lines: g.items, box: box });
      return box;
    }
    // D-125: the dredging benchmarks of an operational fund, from this same file. All five are optional.
    function benchBlock(g) {
      var opBox = el('fieldset', { 'class': 'bench-fields read-item' });
      opBox.appendChild(el('legend', {}, 'Dredging benchmarks'));
      opBox.appendChild(el('p', { 'class': 'help' }, p.fromAi && paged && !g.page ? 'The AI did not find these, or not where they are. Leave a box empty when the file does not state it.'
        : 'As written on the file. Leave a box empty when the file does not state it.'));
      var grid = el('div', { 'class': 'bench-grid' });
      g.items.forEach(function (fd) {
        var id = 'op-' + fd.key, d = el('div', { 'class': 'field' });
        d.appendChild(el('label', { 'for': id }, fd.field));
        var top = d.appendChild(el('div', { 'class': 'tick-head' }));
        var i = el('input', { id: id, 'data-op': fd.key, inputmode: fd.mode, autocomplete: 'off', maxlength: '16' });
        var none = opSrc[fd.key] === null || opSrc[fd.key] === undefined;
        if (!none) i.value = String(opSrc[fd.key]);
        top.appendChild(i);
        var unsure = ai && (ai.check || []).indexOf(fd.key) >= 0, byHand = ai && (ai.handwritten || []).indexOf(fd.key) >= 0;
        if (ai && (unsure || byHand || none)) {
          if (unsure) d.classList.add('check');
          i.setAttribute('aria-describedby', id + '-note');
          d.appendChild(el('p', { 'class': 'bench-note', id: id + '-note' }, unsure ? 'Check this figure: the AI was not sure' + (byHand ? ' (handwritten).' : '.') : none ? 'The AI found no figure.' : 'Taken from handwriting.'));
        }
        var at = (opSrc.places || {})[fd.key] || {};
        if (ai) top.insertBefore(tick(d, fd.label, unsure || none ? '' : 'ai', at.page, at.top), top.firstChild);
        i.addEventListener('input', function () { i.removeAttribute('aria-invalid'); });
        grid.appendChild(d);
      });
      opBox.appendChild(grid);
      // The comparison list follows the figures as they are typed, like the lines.
      opBox.addEventListener('input', function (e) { if (e.target.hasAttribute('data-op')) refresh(); });
      return opBox;
    }
    function factsBlock(g) {
      var box = el('div', { 'class': 'read-item' });
      var unsure = g.items.filter(function (d) { return d.check; });
      var top = box.appendChild(el('div', { 'class': 'tick-head' }));
      top.appendChild(tick(box, 'Facts in the heading', unsure.length ? '' : 'ai', g.page, g.top));
      top.appendChild(el(H, {}, 'Facts in the heading'));
      box.appendChild(factRows(g.items, ' in-file'));
      if (unsure.length) box.appendChild(el('p', { 'class': 'line-note' }, 'Check: the AI was not sure of ' + unsure.map(function (d) { return d.label; }).join(', ') + '.'));
      return box;
    }
    function tableBlock(g) {
      var t = g.items[0], unsure = (t.check || []).length > 0;
      var box = el('div', { 'class': 'read-item tick-head is-table' });
      box.appendChild(tick(box, t.title, unsure ? '' : 'ai', g.page, g.top));
      box.appendChild(readTable(t, unsure));
      return box;
    }
    function unitBlock(g) {
      if (p.fromAi) return g.items[0].box;
      var box = el('div', { 'class': 'read-item' });
      box.appendChild(el(H, {}, 'Detailed unit prices (DUPA)'));
      box.appendChild(el('p', { 'class': 'help' }, 'As saved. Open a sheet to correct a figure.'));
      g.items.forEach(function (r) { box.appendChild(r.box); });
      return box;
    }
    parts.forEach(function (g) {
      if (!pageBox || g.page !== pageNow) {
        pageNow = g.page;
        pageBox = el('section', { 'class': 'page-group' });
        if (paged) {
          var hd = el('div', { 'class': 'file-page-head' }), hid = 'read-page-' + g.page;
          pageBox.setAttribute('aria-labelledby', hid);
          hd.appendChild(el('h3', { id: hid }, g.page ? 'Page ' + g.page + ' of the file' : 'Not placed on a page'));
          if (g.page) {
            var go = el('button', { type: 'button', 'class': 'btn quiet page-go' }, 'Show page ' + g.page);
            go.addEventListener('click', function () { goPage(g.page, 0, true); });
            hd.appendChild(go);
          }
          pageBox.appendChild(hd);
        }
        form.appendChild(pageBox);
      }
      pageBox.appendChild(g.kind === 'lines' ? linesBlock(g) : g.kind === 'bench' ? benchBlock(g) : g.kind === 'facts' ? factsBlock(g) : g.kind === 'unit' ? unitBlock(g) : tableBlock(g));
    });
    lineLists[lineLists.length - 1].box.appendChild(el('div', { 'class': 'actions' })).appendChild(add);
    function allRows() { return $all('.line-row:not(.line-head)', form); }

    // D-114: the evaluated total is not typed. It is the sum of the lines, saved with them.
    var sum = el('p', { 'class': 'notice', role: 'status' });
    form.appendChild(sum);
    if (p.fromAi && p.dupa && p.dupa.length) form.appendChild(dupaTable(p.dupa, 'What the AI read from the DUPA', 'It is saved with the lines. Check it against the file too.'));
    // On a change, what saving would do to the saved allotment, item by item.
    var cmp = p.update ? el('div', { 'class': 'allot-diff' }) : null;
    if (cmp) form.appendChild(cmp);
    var cancel = el('button', { type: 'button', 'class': 'btn' }, 'Cancel');
    barActs.insertBefore(cancel, save); // beside Save, always in view (D-169)
    // D-126: the file the lines come from, beside them (the one the AI read, or the newest program of work).
    var shown = p.pending ? null : p.documentId ? (f.documents || []).filter(function (d) { return d.id === p.documentId; })[0] || { id: p.documentId, link: '' } : programFile(f);
    preview = p.pending ? docPreview({ file: p.pending.picked }, 'The file you picked, not saved yet')
      : shown ? docPreview({ documentId: shown.id, link: shown.link }, 'Program of work file #' + shown.id) : null;
    wrap.appendChild(withPreview(form, preview));

    var count = 0, sumNow = 0;
    function money(v) { var n = typedPesos(v); return n === null || n !== n ? null : n; }
    function addLine(l, into) {
      count++;
      var row = el('div', { 'class': 'line-row' });
      // The unit cost read by the AI travels with its line, so the details JSON keeps it.
      if (l && l.unitCost !== null && l.unitCost !== undefined) row.setAttribute('data-unit-cost', String(l.unitCost));
      var sel = el('select', { 'aria-label': 'Line ' + count + ' work item', 'data-k': 'item' });
      sel.appendChild(el('option', { value: '' }, 'Choose…'));
      f.workItems.forEach(function (c) { var o = el('option', { value: String(c.id) }, c.name); if (l && l.itemId === c.id) o.defaultSelected = o.selected = true; sel.appendChild(o); });
      function input(k, label, v, mode) {
        var i = el('input', { 'aria-label': 'Line ' + count + ' ' + label, 'data-k': k, autocomplete: 'off', maxlength: k === 'description' ? '200' : '20' });
        if (k === 'description' || k === 'unit') i.classList.add('caps'); // kept in capitals as you type (D-083)
        if (mode) i.setAttribute('inputmode', mode);
        if (v !== null && v !== undefined) i.value = typeof v === 'number' ? unitNum(v) : String(v); // with commas, as on the file
        return i;
      }
      var why = !l || !p.fromAi ? '' : l.check ? 'Check this line: the AI was not sure of a figure' + (l.handwritten ? ' (handwritten).' : '.')
        : !l.itemId ? 'Check this line: pick its work item.'
        : l.amount === null || l.amount === undefined ? 'Check this line: the AI found no amount.'
        : l.off ? 'Check this line: the quantity times the unit cost does not give this amount.' : '';
      var note = why || (l && l.handwritten ? 'Taken from handwriting.' : '');
      // A line the person adds by hand is their own, so it starts as checked by them.
      row.appendChild(p.fromAi ? tick(row, 'Line ' + count, l ? (why || printedOff ? '' : 'ai') : 'you', l && l.page, l && l.top) : el('span'));
      [sel, input('description', 'what the line says', l && l.description), input('quantity', 'quantity', l && l.quantity, 'decimal'),
        input('unit', 'unit', l && l.unit), input('amount', 'amount in pesos', l && l.amount, 'decimal')].forEach(function (x) {
        var cellEl = el('div', { 'class': 'line-cell' }); cellEl.appendChild(x); row.appendChild(cellEl);
      });
      var rm = el('button', { type: 'button', 'class': 'line-x', 'aria-label': 'Remove line ' + count, title: 'Remove this line' }, '×');
      rm.addEventListener('click', function () {
        var next = row.nextElementSibling || row.previousElementSibling;
        if (next && next.classList.contains('line-head')) next = null;
        row.parentNode.removeChild(row); refresh();
        var focusTo = next ? $('select', next) : add; focusTo.focus();
      });
      row.appendChild(rm);
      if (note) {
        if (why) row.classList.add('check');
        $all('select, input[data-k]', row).forEach(function (x) { x.setAttribute('aria-describedby', 'line-note-' + count); });
        row.appendChild(el('p', { 'class': 'line-note', id: 'line-note-' + count }, note));
      } else if (l && printedOff) $all('select, input[data-k]', row).forEach(function (x) { x.setAttribute('aria-describedby', 'lines-off'); });
      var words = function () { sel.title = sel.value ? sel.options[sel.selectedIndex].text : ''; var d = $('[data-k="description"]', row); d.title = d.value; };
      words();
      row.addEventListener('input', function () { words(); refresh(); });
      into.appendChild(row);
      return row;
    }
    function readOp() {
      if (!f.operational) return null;
      var o = {};
      OP_FIELDS.forEach(function (fd) { o[fd.key] = $('[data-op="' + fd.key + '"]', form).value.trim(); });
      return o;
    }
    // A benchmark as a number, null when blank, NaN when it is not a number of 0 or more with at most 2 decimals.
    function opNum(v) {
      var n = typedPesos(v);
      return n === null ? null : n >= 0 && n <= 1e9 ? n : NaN;
    }
    function read() {
      return allRows().map(function (r) {
        var v = function (k) { return $('[data-k="' + k + '"]', r).value.trim(); };
        return { itemId: v('item') ? Number(v('item')) : null, description: v('description'), quantity: v('quantity'), unit: v('unit'), amount: v('amount'),
          unitCost: r.getAttribute('data-unit-cost') };
      });
    }
    function refresh() {
      // Line numbers follow the screen order, so labels match the error messages after a Remove.
      allRows().forEach(function (r, i) {
        var n = i + 1;
        $('select', r).setAttribute('aria-label', 'Line ' + n + ' work item');
        [['description', 'what the line says'], ['quantity', 'quantity'], ['unit', 'unit'], ['amount', 'amount in pesos']].forEach(function (k) {
          $('[data-k="' + k[0] + '"]', r).setAttribute('aria-label', 'Line ' + n + ' ' + k[1]);
        });
        $('.line-x', r).setAttribute('aria-label', 'Remove line ' + n);
        var tk = $('.tick', r);
        if (tk) $('.tick-name', tk).textContent = 'Line ' + n + ': ';
      });
      var lines = read(), s = 0, bad = 0;
      lines.forEach(function (l) { var m = money(l.amount); if (m === null) bad++; else s += m; });
      s = Math.round(s * 100) / 100;
      sumNow = s;
      paintBar(bad);
      // D-115: always a warning: the person checks the total against the file before saving.
      sum.className = 'notice warn';
      if (!lines.length) { sum.textContent = 'No lines yet. Add the work items of the program of work.'; return; }
      var txt = 'Evaluated total: ' + peso(s) + ', the sum of ' + lines.length + (lines.length === 1 ? ' line.' : ' lines.');
      if (bad) txt += ' ' + bad + (bad === 1 ? ' line has' : ' lines have') + ' no amount yet.';
      else if (printed !== null && Math.abs(s - printed) >= 0.005) {
        txt += ' The file says ' + peso(printed) + ', a difference of ' + peso(Math.abs(Math.round((s - printed) * 100) / 100)) + '. Look for a missed or misread line.';
      } else if (printed !== null) txt += ' It is also the total on the file.';
      txt += ' Check that this total is right before saving.';
      var lots = groupLines(lines).filter(function (g) { return g.lost; }).map(function (g) { return (f.workItems.filter(function (c) { return c.id === g.itemId; })[0] || {}).name; });
      if (lots.length) txt += ' ' + lots.join(', ') + (lots.length === 1 ? ' is' : ' are each') + ' saved as 1 LOT, because the lines have no single unit; each line keeps its own quantity in the details.';
      sum.textContent = txt;
      if (cmp) drawDiff();
    }
    function drawDiff() {
      var names = {}; f.workItems.forEach(function (c) { names[c.id] = c.name; });
      var saved = {}; f.allotment.rows.forEach(function (r) { if (!saved[r.itemId]) saved[r.itemId] = r; });
      var items = [], seen = {};
      if (f.evaluated === null || f.evaluated === undefined || Math.abs(sumNow - f.evaluated) >= 0.005) items.push(['Changed', 'Evaluated total', (f.evaluated === null || f.evaluated === undefined ? 'none yet' : peso(f.evaluated)) + ' to ' + peso(sumNow)]);
      groupLines(read()).forEach(function (g) {
        var r = saved[g.itemId]; seen[g.itemId] = true;
        if (!r) { items.push(['New', names[g.itemId], peso(g.amount)]); return; }
        var parts = [];
        if (Math.abs(r.amount - g.amount) >= 0.005) parts.push('amount ' + peso(r.amount) + ' to ' + peso(g.amount));
        if (r.quantity !== g.quantity) parts.push('quantity ' + (r.quantity === null ? '–' : fmt(r.quantity)) + ' to ' + fmt(g.quantity));
        if (String(r.unit || '').toUpperCase() !== g.unit) parts.push('unit ' + (r.unit || '–') + ' to ' + g.unit);
        if (parts.length) items.push(['Changed', names[g.itemId], parts.join(', ')]);
      });
      f.allotment.rows.forEach(function (r) { if (!seen[r.itemId]) items.push(['INACTIVE', r.item, 'was ' + peso(r.amount) + '; the line stays in the sheet, marked INACTIVE']); });
      if (f.operational) {
        var was = f.operation || {}, now = readOp();
        OP_FIELDS.forEach(function (fd) {
          var a = was[fd.key] === undefined ? null : was[fd.key], b = opNum(now[fd.key]);
          if (b !== b) return; // not a number yet: the save will say so
          if (b !== null) b = Math.round(b * 100) / 100;
          if (a === b) return;
          items.push([a === null ? 'New' : 'Changed', fd.label, (a === null ? '' : opText(fd, a) + ' to ') + (b === null ? 'blank' : opText(fd, b))]);
        });
      }
      cmp.textContent = '';
      cmp.appendChild(el('h3', {}, 'Compared with the saved allotment'));
      if (!items.length) { cmp.appendChild(el('p', { 'class': 'help' }, 'No work item changes. Line details may still differ.')); return; }
      var ul = el('ul', { 'class': 'diff-list' });
      items.forEach(function (it) {
        var li = el('li');
        li.appendChild(el('span', { 'class': 'chip ' + (it[0] === 'INACTIVE' ? 'wait' : it[0] === 'New' ? 'ok' : '') }, it[0]));
        li.appendChild(el('b', {}, it[1]));
        li.appendChild(el('span', {}, it[2]));
        ul.appendChild(li);
      });
      cmp.appendChild(ul);
    }
    lineLists.forEach(function (g) { g.lines.forEach(function (l) { addLine(l, g.el); }); });
    add.addEventListener('click', function () { var r = addLine(null, lineLists[lineLists.length - 1].el); refresh(); $('select', r).focus(); });
    cancel.addEventListener('click', function () {
      if (p.pending || state.behind) { loadFund(region, { again: true, show: '#allotment', done: true }); return; } // nothing was saved: the page goes back as it was, or shows what was saved beside it meanwhile
      var start = back ? back() : allotmentStart(f, region, sec);
      FWMotion.fold(sec, function () { sec.replaceChild(start, wrap); }, { leave: wrap });
      focusStill($('button', start));
    });
    refresh();
    if (units) units.start();

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      msg.textContent = ''; msg.classList.remove('error');
      var goAhead = anyway;
      var lines = read();
      var problem = null;
      lines.forEach(function (l, i) {
        if (problem) return;
        var r = allRows()[i];
        if (!l.itemId) problem = [$('select', r), 'Line ' + (i + 1) + ' needs a work item.'];
        else if (money(l.amount) === null) problem = [$('[data-k="amount"]', r), 'Line ' + (i + 1) + (l.amount ? ' has an amount that cannot be read with certainty. ' + AMOUNT_HOW : ' needs an amount in pesos.')];
        // The same checks as the back office, before the file is sent (D-192).
        var q = typedNumber(l.quantity);
        if (!problem && q !== null && !(q >= 0)) problem = [$('[data-k="quantity"]', r), 'Line ' + (i + 1) + ' has a quantity that is not a number. Write it like 1,250.50, or leave it empty.'];
        if (!problem && q !== null && q !== 1 && !l.unit) problem = [$('[data-k="unit"]', r), 'Line ' + (i + 1) + ' has a quantity but no unit. Write the unit too, for example CU.M. or LOT.'];
      });
      if (!problem && !lines.length) problem = [add, 'Add at least one line.'];
      if (!problem && sumNow < 0) problem = [add, 'The lines add up to less than zero. Check the deduction lines.'];
      if (!problem && f.operational) {
        OP_FIELDS.some(function (fd) {
          var i = $('[data-op="' + fd.key + '"]', form), n = opNum(i.value);
          if (n !== n) problem = [i, fd.label + ' must be a number of 0 or more (at most 2 decimals), or left empty.'];
          else if (n !== null && fd.whole && n !== Math.floor(n)) problem = [i, fd.label + ' must be a whole number of days.'];
          if (problem) i.setAttribute('aria-invalid', 'true');
          return !!problem;
        });
      }
      if (problem) { msg.textContent = problem[1]; msg.classList.add('error'); problem[0].focus(); return; }
      var wrong = $('.unit-card [aria-invalid="true"]', form);
      if (wrong) { unitHelp.wrong(wrong); return; }
      // D-153: a line nobody ticked is a reminder, not a lock: a second press saves anyway. The same for a DUPA sheet not read (D-172).
      var left = openTicks(), out = units ? units.missing() : [];
      // A sheet kept from an earlier reading of this same file stays when this reading did not bring it (D-176).
      var stay = p.fromAi && f.units && f.units.document === p.documentId ? out.filter(function (t) { return f.units.sheets.some(function (s) { return unitSame(s.item) === unitSame(t); }); }) : [];
      if ((left.length || out.length) && !goAhead) {
        msg.textContent = (out.length ? (units.waiting() ? 'Still being read: ' : 'Not read: ') + 'DUPA ' + out.join(', ') + '. Saving now ' + (!stay.length ? 'leaves ' + (out.length === 1 ? 'it' : 'them') + ' out' : 'keeps the copy saved before' + (stay.length < out.length ? ' of ' + stay.join(', ') + ' and leaves out the rest' : '')) + '. ' : '') +
          (left.length ? left.length + ' not checked yet: ' + left.slice(0, 3).map(function (b) { return $('.tick-name', b.parentNode).textContent.replace(/: $/, ''); }).join(', ') +
          (left.length > 3 ? ' and ' + (left.length - 3) + ' more' : '') + '. Check them against the file, or press' : (units.waiting() ? 'Wait a moment' : 'Read them again') + ', or press') + ' "Save anyway".';
        msg.classList.add('error');
        anyway = true; save.textContent = 'Save anyway';
        return;
      }
      var bar = FWMotion.progress(save, p.pending && !p.saved ? 'Uploading…' : 'Saving…');
      // D-141: a picked file is saved first (it ticks its checklist item), then the details that point at it.
      var fileFirst = p.pending && !p.saved ? p.pending.save(function (share) { bar.share(share, 'Uploading'); }).then(function (r) {
        p.saved = r; p.documentId = r.documentId;
        if (r.documentId) keepFew(LOCAL_FILES, r.documentId, p.pending.picked); // D-126: shown later without fetching it back
        store('tab', DASH_KEY, null); store('tab', HOME_KEY, null); store('tab', LIST_KEY, null);
      }) : Promise.resolve();
      fileFirst.then(function () {
        bar.wait('Saving…');
        return call('saveAllotment', { fundId: f.id, documentId: p.documentId, details: p.fromAi ? p.details || [] : undefined, tables: p.fromAi ? p.tables || [] : undefined,
          detailsLeftOut: p.detailsLeftOut || 0, tablesLeftOut: p.tablesLeftOut || 0,
          fromAi: !!p.fromAi, lines: lines, update: !!p.update, baseline: f.allotStamp || '', operation: readOp() || undefined,
          unitPrices: units ? units.sheets() : undefined, unitMissing: units ? units.missing() : undefined });
      }).then(function (r) { return bar.done('Saved').then(function () { return r; }); }).then(function (r) {
        store('tab', DASH_KEY, null); store('tab', LIST_KEY, null);
        var bench = r.benchmarks === 'added' ? ' Dredging benchmarks saved.' : r.benchmarks === 'changed' ? ' Dredging benchmarks updated.' : '';
        toast((p.saved ? 'Saved as ' + p.saved.file + '. ' : '') + (r.update ? 'Allotment updated: ' + r.changed + ' changed, ' + r.added + ' new, ' + r.removed + ' set INACTIVE. Every change is in the history.'
          : 'Allotment saved: ' + r.lines + ' work ' + (r.lines === 1 ? 'item' : 'items') + '.') + bench +
          (r.unitSheets ? ' ' + fmt(r.unitSheets) + (r.unitSheets === 1 ? ' DUPA sheet' : ' DUPA sheets') + ' kept.' : '') +
          (r.unitKept && r.unitKept.length ? ' Not in this reading, so kept from the earlier one: ' + r.unitKept.slice(0, 3).join(', ') + (r.unitKept.length > 3 ? ' and ' + fmt(r.unitKept.length - 3) + ' more' : '') + '.' : ''));
        loadFund(region, { again: true, show: '#allotment', done: true });
      }).catch(function (err) {
        bar.fail(p.pending && p.saved ? 'Save the details' : saveWord);
        if (p.pending && p.saved) {
          tell(msg, err, 'The file is saved as ' + p.saved.file + ', but the details are not: ' + niceError(err) + ' Press Save the details again.');
        } else {
          if (p.pending) forgetSent(p.pending.picked, err);
          tell(msg, err);
        }
        msg.setAttribute('tabindex', '-1'); msg.focus();
      });
    });
    return wrap;
  }

  // The request's own checklist (D-030, D-113): each item with its status, its files and an upload button.
  // Uploading a file for an item marks it ACCOMPLISHED; a newer copy can be added later, the old one stays.
  // D-136: every file of a request in one place, like one folder with dividers: the request file,
  // the checklist of its fund purpose (with the evaluated program of work the AI reads), and any
  // other documents (the SAA papers, D-130, and documents people name themselves, D-137).
  function docKindOf(d) { return d.kind || (d.checklist ? 'checklist' : d.optional ? 'optional' : d.description === 'REQUEST' ? 'request' : 'program'); }
  function docGroup(sec, id, title, help) {
    var g = el('div', { 'class': 'doc-group', role: 'group', 'aria-labelledby': id });
    g.appendChild(el('h3', { id: id }, title));
    if (help) g.appendChild(el('p', { 'class': 'help' }, help));
    sec.appendChild(g);
    return g;
  }
  // D-169: one document is one line, like a paper checklist: a round mark (ticked when the file is in), the number and name with
  // its files behind it, and one button on the right. A longer note goes under the name only when there is something to say.
  function docRow(o) {
    var li = el('li', {});
    var isIn = o.status ? o.status === 'ACCOMPLISHED' : !!(o.files && o.files.length); // on the checklist the sheet's own status decides
    var mark = el('span', { 'class': 'row-mark' + (isIn ? ' is-in' : '') });
    if (o.status) mark.appendChild(el('span', { 'class': 'visually-hidden' }, o.status + ': '));
    li.appendChild(mark);
    var main = el('div', { 'class': 'row-main' });
    var name = el('span', { 'class': 'check-name', id: o.key });
    if (o.no !== null && o.no !== undefined) name.appendChild(el('span', { 'class': 'row-no', 'aria-hidden': 'true' }, o.no + '.'));
    name.appendChild(document.createTextNode(o.name));
    main.appendChild(name);
    if (o.files && o.files.length) main.appendChild(fileLinks(o.files));
    if (o.note) main.appendChild(el('p', { 'class': 'help row-note' }, o.note));
    li.appendChild(main);
    if (o.act) li.appendChild(o.act);
    return li;
  }
  function programNote(f, isIn) {
    if (amountHold(f)) return amountHold(f);
    if (isIn) return '';
    return f.aiReady ? 'Send it with its DUPA as one file. The AI reads it, you check the reading, and Save keeps both.'
      : 'Send it with its DUPA as one file. You type its work items, and Save keeps both.';
  }
  function checklistBlock(f, region) {
    var items = f.checklist || [], docs = f.documents || [], o = f.optional;
    var sec = el('section', { 'class': 'fund-block fund-card', 'aria-labelledby': 'check-title', id: 'checklist' });
    sec.appendChild(el('h2', { id: 'check-title' }, f.checklistClosed || !f.purpose ? 'Checklist' : 'Checklist for ' + f.purpose));
    function linkOf(d) { return { id: d.id, link: d.link }; }
    var RULES = 'PDF, PNG or JPG, up to 50 MB. A newer copy never replaces the old one.';

    // D-141: a REJECTED request has no checklist any more; files already in stay listed.
    if (f.checklistClosed) {
      sec.appendChild(el('p', { 'class': 'help' }, 'This request is ' + f.status + ', so its checklist is closed and no document counts as missing. Files uploaded before stay listed.'));
      items = items.filter(function (c) { return c.files.length; });
    } else if (!items.length) sec.appendChild(el('p', { 'class': 'help' }, 'This request has no checklist. Its fund purpose needs no documents.'));
    else {
      var done = items.filter(function (c) { return c.status === 'ACCOMPLISHED'; }).length;
      var bar = el('div', { 'class': 'doc-count' }), meter = el('span', { 'class': 'doc-meter', 'aria-hidden': 'true' });
      meter.appendChild(el('span')).style.width = Math.round(done / items.length * 100) + '%';
      bar.appendChild(el('p', {}, fmt(done) + ' of ' + fmt(items.length) + ' in'));
      bar.appendChild(meter);
      sec.appendChild(bar);
    }
    if (items.length) {
      var ol = el('ol', { 'class': 'doc-rows' });
      items.forEach(function (c) {
        var isIn = c.files.length > 0;
        ol.appendChild(docRow({
          key: 'ck-' + c.elementId, no: c.no, name: c.item, files: c.files, status: f.checklistClosed ? '' : c.status,
          note: c.program && !f.checklistClosed ? programNote(f, isIn) : '',
          // D-141: the program of work is read first and saved only with its checked details
          act: f.checklistClosed || (c.program && amountHold(f)) ? null : c.program ? programAct(f, region, 'ck-' + c.elementId, isIn, function (sent) {
            return call('checklistUpload', { fundId: f.id, elementId: c.elementId, row: c.row, file: sent });
          }) : uploadAct('ck-' + c.elementId, isIn, function (sent) {
            return call('checklistUpload', { fundId: f.id, elementId: c.elementId, row: c.row, file: sent });
          }, function (r, picked) {
            toast('Saved as ' + r.file + '. ' + c.item + ' is ACCOMPLISHED.');
            return loadFund(region, { again: true, show: '#ck-' + c.elementId });
          })
        }));
      });
      sec.appendChild(ol);
    }

    // Every file that is not on the checklist, in one list (D-169): the request letter, a program of work that has no checklist
    // item of its own (fund purpose OTHERS, and files from before D-136), and the other documents (D-137).
    var ul = el('ul', { 'class': 'doc-rows' });
    var reqFiles = docs.filter(function (d) { return docKindOf(d) === 'request'; }).map(linkOf);
    if (reqFiles.length) ul.appendChild(docRow({ key: 'dr-request', name: 'REQUEST', files: reqFiles }));
    var loose = docs.filter(function (d) { return docKindOf(d) === 'program' && !d.checklist; }).map(linkOf);
    if (f.programRow || loose.length) {
      ul.appendChild(docRow({ key: 'dr-program', name: 'EVALUATED PROGRAM OF WORK', files: loose,
        note: f.programRow ? programNote(f, loose.length > 0) : 'Uploaded before this item moved to the checklist. Newer copies go on the checklist item.',
        act: f.programRow && f.canEvaluate && !f.checklistClosed && !amountHold(f) ? programAct(f, region, 'dr-program', loose.length > 0, function (sent) {
          return call('programUpload', { fundId: f.id, file: sent });
        }) : null }));
    }
    if (o) (o.docs || []).forEach(function (d) {
      ul.appendChild(docRow({ key: 'od-' + d.id, name: d.name, files: d.files,
        note: d.canUpload ? '' : d.active !== false && d.gated && !o.open ? 'Newer copies can be added while the status is RELEASED FROM BOE or APPROVED FOR SAA.' : 'No longer offered for new uploads.',
        act: d.canUpload ? uploadAct('od-' + d.id, d.files.length > 0, function (sent) {
          return call('optionalUpload', { fundId: f.id, optionalId: d.id, file: sent });
        }, function (r) {
          toast('Saved as ' + r.file + '.');
          return loadFund(region, { again: true, show: '#od-' + d.id });
        }) : null }));
    });
    if (ul.firstChild || (o && o.names)) {
      var go = docGroup(sec, 'dg-other', 'Other files', !o ? '' : 'None of these counts as missing.' +
        (o.open || !o.saa ? '' : ' The SAA papers can be added while the status is RELEASED FROM BOE or APPROVED FOR SAA.'));
      if (ul.firstChild) go.appendChild(ul);
      if (o && o.names) go.appendChild(addDocBox(f, o, region));
    }
    sec.appendChild(el('p', { 'class': 'help doc-rules' }, RULES));
    return sec;
  }

  // D-137: add any other document. Pick a name from the list or type a new one; a new name is
  // saved to the list for everyone and names the file, and the form says so before anything is sent.
  function addDocBox(f, o, region) {
    var box = el('div', { 'class': 'add-doc' });
    var open = el('button', { type: 'button', 'class': 'btn', 'aria-expanded': 'false', 'aria-controls': 'ad-form' }, 'Add another document');
    var holder = el('div', { id: 'ad-form' });
    var bar = box.appendChild(el('div', { 'class': 'actions' }));
    bar.appendChild(open);
    box.appendChild(holder);
    open.addEventListener('click', function () {
      FWMotion.fold(box, function () {
        bar.hidden = true; open.setAttribute('aria-expanded', 'true');
        holder.appendChild(addDocForm(f, o, region, function () {
          FWMotion.fold(box, function () { holder.textContent = ''; bar.hidden = false; open.setAttribute('aria-expanded', 'false'); }, { leave: holder });
          focusStill(open);
        }));
      });
      if (open._after) { open._after(); open._after = null; } else focusStill($('select, input', holder));
    });
    return box;
  }
  var DOC_NAME_RE = /^[A-Z0-9][A-Z0-9 .()\/-]{1,58}[A-Z0-9).]$/;
  // The same rule as the back office (D-138): a name made only of dates and numbers would be turned into one by Google Sheets.
  var VALUE_WORD_RE = /^(JAN(UARY)?|FEB(RUARY)?|MAR(CH)?|APR(IL)?|MAY|JUNE?|JULY?|AUG(UST)?|SEPT?(EMBER)?|OCT(OBER)?|NOV(EMBER)?|DEC(EMBER)?|MON(DAY)?|TUE(S|SDAY)?|WED(NESDAY)?|THU(R|RS|RSDAY)?|FRI(DAY)?|SAT(URDAY)?|SUN(DAY)?|AM|PM|A|P|E|T|Z|ST|ND|RD|TH|OF|TRUE|FALSE)$/;
  function valueLike(name) {
    return name.split(/[^A-Z0-9]+/).filter(String).every(function (t) { return /^\d+$/.test(t) || /^\d+E\d+$/.test(t) || /^\d+(ST|ND|RD|TH|AM|PM|A|P)$/.test(t) || VALUE_WORD_RE.test(t); });
  }
  function addDocForm(f, o, region, close) {
    var form = el('form', { 'class': 'fields', novalidate: '', 'aria-labelledby': 'ad-title' });
    form.appendChild(el('p', { 'class': 'form-title', id: 'ad-title' }, 'Add another document')); // the button grew into this form, and its words stay
    var names = o.names || [];
    var prefix = (String(f.received || '').slice(0, 4) || '2026') + '-' + ('000' + f.id).slice(-4) + '_';
    var pick = null;
    if (names.length) {
      pick = el('select', { required: '' });
      pick.appendChild(el('option', { value: '' }, 'Choose…'));
      names.forEach(function (n) { pick.appendChild(el('option', { value: String(n.id) }, n.name)); });
      pick.appendChild(el('option', { value: 'new' }, 'A new name…'));
      formField(form, 'ad-pick', 'Document', pick, 'Names used before are listed. Choose "A new name…" when yours is not there.');
    }
    var name = el('input', { 'class': 'caps', autocomplete: 'off', maxlength: '60' });
    var NAME_HELP = 'For example MEMORANDUM OF REJECTION. 3 to 60 letters, numbers, spaces and . ( ) / - only.';
    formField(form, 'ad-name', 'New document name', name, NAME_HELP);
    var nameBox = [name.parentNode, $('#ad-name-h', form)];
    // Said before anything is sent (Chaste: "make the user aware of it").
    var aware = el('p', { 'class': 'notice', id: 'ad-aware' });
    form.appendChild(aware);
    name.setAttribute('aria-describedby', 'ad-name-h ad-aware');
    function typedName() { return name.value.replace(/\s+/g, ' ').trim().toUpperCase(); }
    function isNew() { return !pick || pick.value === 'new'; }
    function showNew() {
      var on = isNew();
      nameBox.forEach(function (n) { n.hidden = !on; });
      aware.hidden = !on;
      var t = typedName(), ok = DOC_NAME_RE.test(t) && !valueLike(t);
      var slug = ok ? t.replace(/[^A-Z0-9]+/g, '-').replace(/^-|-$/g, '') : 'MEMORANDUM-OF-REJECTION';
      aware.textContent = (ok ? t : 'The name you type') + ' will be saved to the list of document names, so anyone can pick it for other requests. ' +
        'The file will be named after it, for example ' + prefix + slug + '_01.pdf. An admin can switch a name off on the Choices page.';
    }
    if (pick) pick.addEventListener('change', function () { FWMotion.fold(nameBox.concat(aware), showNew, { host: form, hold: form }); });
    name.addEventListener('input', showNew);
    showNew();
    var file = el('input', { type: 'file', accept: '.pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg' });
    formField(form, 'ad-file', 'File', file, 'One PDF, PNG or JPG, up to 50 MB.');
    var msg = el('p', { 'class': 'help', role: 'status' });
    form.appendChild(msg);
    var acts = el('div', { 'class': 'actions' });
    var btn = el('button', { type: 'submit', 'class': 'btn primary' }, 'Upload document');
    var cancel = el('button', { type: 'button', 'class': 'btn' }, 'Cancel');
    acts.appendChild(btn); acts.appendChild(cancel); form.appendChild(acts);
    cancel.addEventListener('click', close);
    var inputs = (pick ? [pick] : []).concat([name, file]);
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      msg.textContent = ''; msg.classList.remove('error');
      inputs.forEach(function (i) { flag(i, ''); });
      var picked = file.files && file.files[0], kind = picked ? fileKind(picked) : '';
      var bad = (pick && !pick.value && flag(pick, 'Choose a document, or "A new name…".')) ||
        (isNew() && !DOC_NAME_RE.test(typedName()) && flag(name, 'Type a name of 3 to 60 letters, numbers, spaces and . ( ) / - only, for example MEMORANDUM OF REJECTION.')) ||
        (isNew() && valueLike(typedName()) && flag(name, 'Use a name with a word in it, not only a date or a number. For example MEMORANDUM OF REJECTION.')) ||
        (!picked && flag(file, 'Attach the file.')) ||
        (!UPLOAD_TYPES[kind] && flag(file, 'Attach a PDF, PNG or JPG file.')) ||
        (picked.size > UPLOAD_MAX && flag(file, UPLOAD_TOO_BIG)) ||
        (!picked.size && flag(file, 'This file is empty.'));
      if (bad) { bad.focus(); return; }
      if (readingOpen(msg)) return;
      var what = isNew() ? { newName: typedName() } : { optionalId: Number(pick.value) };
      cancel.disabled = true;
      var bar = FWMotion.progress(btn, 'Uploading…');
      sendFile(picked, kind, function (share) { bar.share(share, 'Uploading'); }).then(function (sent) {
        if (sent.uploadId) bar.wait('Saving…'); // a small file travels inside the save itself
        what.fundId = f.id; what.file = sent;
        return call('optionalUpload', what);
      }).then(function (r) { return bar.done('Uploaded').then(function () { return r; }); }).then(function (r) {
        toast('Saved as ' + r.file + '.' + (r.added ? ' ' + r.name + ' is now in the list of document names.' : ''));
        if (loadFund(region, { again: true, show: '#od-' + r.optionalId, added: true }) === false) close();
      }).catch(function (err) {
        forgetSent(picked, err);
        cancel.disabled = false; bar.fail();
        tell(msg, err);
        msg.setAttribute('tabindex', '-1'); msg.focus();
      });
    });
    return form;
  }

  // The files of a checklist item or optional document, newest first, each opening in Drive.
  function fileLinks(list) {
    var files = el('p', { 'class': 'check-files help' });
    list.forEach(function (d, i) {
      if (i) files.appendChild(document.createTextNode(' · '));
      var label = 'File #' + d.id + (i === 0 && list.length > 1 ? ' (newest)' : '');
      if (d.link) { var a = el('a', { href: d.link, target: '_blank', rel: 'noopener' }, label); a.appendChild(el('span', { 'class': 'visually-hidden' }, ' (opens in Google Drive, new tab)')); files.appendChild(a); }
      else files.appendChild(el('span', {}, label));
    });
    return files;
  }

  // Saving something else draws the request again, which would clear an allotment that is still being checked or typed under Evaluation.
  function readingOpen(msg) {
    var remarks = $all('.remarks-edit[data-typed]').some(function (r) { return !r.closest('.leaving'); });
    if (!remarks && !$('.allot-editor:not(.leaving)')) return false;
    msg.textContent = remarks ? 'Remarks are still open under History, and this would clear them. Save them or press Cancel there first.'
      : 'An allotment is still open under Evaluation, and this would clear it. Save it or press Cancel there first.';
    msg.classList.add('error');
    return true;
  }

  // One upload button with its status line (D-113, D-130). key is the id of the name it belongs to.
  // A PDF, PNG or JPG up to 50 MB is sent (in parts when big), then save(sent) stores it and done(answer) follows.
  function uploadAct(key, hasFiles, save, done) {
    var row = el('div', { 'class': 'check-act' });
    var pick = el('label', { 'class': 'btn upl' });
    var input = el('input', { type: 'file', 'class': 'visually-hidden', accept: '.pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg',
      'aria-describedby': key + ' ' + key + '-m' });
    var idle = hasFiles ? 'Newer copy' : 'Upload file';
    var word = el('span', {}, idle);
    pick.appendChild(input); pick.appendChild(word);
    row.appendChild(pick);
    var msg = el('span', { 'class': 'help', id: key + '-m', role: 'status' });
    row.appendChild(msg);
    input.addEventListener('change', function () {
      var picked = input.files && input.files[0];
      if (!picked) return;
      if (readingOpen(msg)) { input.value = ''; return; }
      var kind = fileKind(picked);
      var bad = !UPLOAD_TYPES[kind] ? 'Attach a PDF, PNG or JPG file.' : picked.size > UPLOAD_MAX ? UPLOAD_TOO_BIG : !picked.size ? 'This file is empty.' : '';
      msg.classList.toggle('error', !!bad);
      if (bad) { msg.textContent = bad; input.value = ''; return; }
      var bar = FWMotion.progress(pick, 'Uploading…');
      msg.textContent = picked.name;
      sendFile(picked, kind, function (share) { bar.share(share, 'Uploading'); }).then(function (sent) {
        if (sent.uploadId) bar.wait('Saving…');
        return save(sent);
      }).then(function (r) { return bar.done('Uploaded').then(function () { return r; }); }).then(function (r) {
        store('tab', DASH_KEY, null); store('tab', HOME_KEY, null); store('tab', LIST_KEY, null);
        if (done(r, picked) === false) { // an allotment was opened meanwhile: this list catches up when it is saved or given up
          input.value = ''; bar.reset();
          msg.textContent = 'Saved as ' + r.file + '. This list is brought up to date once the open allotment is saved or cancelled.';
        }
      }).catch(function (err) {
        forgetSent(picked, err);
        input.value = ''; bar.fail();
        tell(msg, err);
      });
    });
    return row;
  }

  // D-141: the evaluated program of work is READ before it is saved. Picking the file sends it to the AI
  // (or, with no AI key, opens the typing form); the file, its checklist tick and the checked details
  // are saved together when the person presses Save. Nothing is saved before that.
  function programAct(f, region, key, hasFiles, saveFile) {
    // No work items to check against (ITEM_CATALOG empty): the file is simply uploaded, as any other item.
    if (!f.workItems || !f.workItems.length) return uploadAct(key, hasFiles, saveFile, function (r) { toast('Saved as ' + r.file + '.'); return loadFund(region, { again: true, show: '#' + key }); });
    var row = el('div', { 'class': 'check-act' });
    var pick = el('label', { 'class': 'btn upl' });
    var input = el('input', { type: 'file', 'class': 'visually-hidden', accept: '.pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg',
      'aria-describedby': key + ' ' + key + '-m' });
    var idle = hasFiles ? 'Newer copy' : f.aiReady ? 'Read the file' : 'Add the file';
    var word = el('span', {}, idle);
    pick.appendChild(input); pick.appendChild(word);
    row.appendChild(pick);
    var msg = el('span', { 'class': 'help', id: key + '-m', role: 'status' });
    row.appendChild(msg);
    var bar = null;
    function reset(failed) { input.value = ''; if (bar) { if (failed) bar.fail(); else bar.reset(); } bar = null; }
    function open(p, picked, kind) {
      if ($('.allot-editor:not(.leaving)')) { // opened by hand while the AI was reading: neither one clears the other (D-192)
        reset(); msg.classList.remove('error');
        msg.textContent = (p.fromAi ? 'The reading is ready' : 'The file is ready') + ', but an allotment is open under Evaluation. Save it or press Cancel there, then ';
        var go = msg.appendChild(el('button', { type: 'button', 'class': 'linkish' }, 'check ' + picked.name));
        go.addEventListener('click', function () { open(p, picked, kind); });
        return;
      }
      p.pending = { picked: picked, sent: function () { return sendFile(picked, kind); }, save: function (onShare) { return sendFile(picked, kind, onShare).then(saveFile); } };
      p.update = !!((f.allotment && f.allotment.rows.length) || f.details);
      var sec = $('#allotment', region);
      if (!sec) return;
      while (sec.lastChild && sec.lastChild !== sec.firstChild) sec.removeChild(sec.lastChild);
      var ed = allotmentEditor(f, region, p, sec);
      sec.appendChild(ed);
      showEditor(ed);
      reset(); msg.textContent = 'Check the reading under Evaluation, then save.';
    }
    input.addEventListener('change', function () {
      var picked = input.files && input.files[0];
      if (!picked) return;
      if (readingOpen(msg)) { input.value = ''; return; }
      var kind = fileKind(picked);
      var bad = !UPLOAD_TYPES[kind] ? 'Attach a PDF, PNG or JPG file.' : picked.size > UPLOAD_MAX ? UPLOAD_TOO_BIG : !picked.size ? 'This file is empty.' : '';
      msg.classList.toggle('error', !!bad);
      if (bad) { msg.textContent = bad; input.value = ''; return; }
      if (!f.aiReady) { open({ fromAi: false, lines: [] }, picked, kind); return; }
      bar = FWMotion.progress(pick, 'Sending…');
      msg.textContent = 'Sending ' + picked.name + ' to the AI.';
      sendFile(picked, kind, function (share) { if (bar) bar.share(share, 'Sending'); }).then(function (sent) {
        bar.wait('Reading…');
        msg.textContent = 'The AI is reading ' + picked.name + '. This can take up to a minute; nothing is saved yet. You can switch tabs meanwhile: this tab\'s title shows \u2713 Done when it is ready.';
        return call('readProgram', { fundId: f.id, file: sent });
      }).then(function (p) { open(p, picked, kind); }).catch(function (err) {
        forgetSent(picked, err);
        reset(true);
        tell(msg, err);
        if (isAuthError(err)) return;
        msg.appendChild(document.createTextNode(' '));
        var hand = el('button', { type: 'button', 'class': 'linkish' }, 'Type the work items instead');
        hand.addEventListener('click', function () { msg.textContent = ''; msg.classList.remove('error'); open({ fromAi: false, lines: [] }, picked, kind); });
        msg.appendChild(hand);
      });
    });
    return row;
  }

  // D-141: what the AI read besides the lines: the labelled facts of the heading and every table, laid out as in the file.
  // D-180: on the request page they stand in named groups, found from the words of the label (the first match counts). The labels and values stay as
  // written in the file, in its order, and a label that fits nowhere is shown in the last group, so nothing is left out.
  // While a reading is checked they keep the order of the file, so they can be followed line by line next to it (D-153).
  var FACT_GROUPS = ['Project and place', 'Work', 'Schedule', 'Cost and other details'], FACT_REST = FACT_GROUPS[3];
  var FACT_WORDS = [['Cost and other details', /cost|amount|price|\bvat\b|budget|\bfunds?\b|appropriation|profit|\bocm\b|rental|\btotal as\b|\bgrand total\b/i],
    ['Work', /output|volume|hours?\b|quantity|\bscope\b|\bnature\b|haul|distance/i], ['Project and place', /\bstations?\b|station limits|starting station/i],
    ['Schedule', /\bdates?\b|duration|\bdays?\b|\bmonths?\b|schedule|\bstart|completion/i],
    ['Project and place', /project|location|\boffice\b|\blimits\b|region|district|province|\bcity\b|municipality|barangay|\briver\b|\bsite\b/i],
    ['Work', /dredg|equipment|item|description|depth|width|length|capacity|velocity|\barea\b|units?\b|\brate\b/i]];
  function factRows(list, cls) {
    var dl = el('dl', { 'class': 'read-facts' + (cls || '') });
    list.forEach(function (d) {
      var w = dl.appendChild(el('div'));
      var dt = w.appendChild(el('dt'));
      String(d.label).split('/').forEach(function (part, i) { if (i) { dt.appendChild(document.createTextNode('/')); dt.appendChild(el('wbr')); } dt.appendChild(document.createTextNode(part)); }); // MOBILIZATION/DEMOBILIZATION breaks after its slash
      w.appendChild(el('dd', {}, String(d.value).replace(/\b(STA\.?) (?=\d)/g, '$1\u00a0'))); // a station number stays with its STA
    });
    return dl;
  }
  function factGroups(details) {
    var box = el('div', { 'class': 'fact-groups' }), lists = {};
    details.forEach(function (d) {
      var g = (FACT_WORDS.filter(function (w) { return w[1].test(d.label); })[0] || [FACT_REST])[0];
      (lists[g] = lists[g] || []).push(d);
    });
    FACT_GROUPS.forEach(function (g) {
      if (!lists[g]) return;
      var part = box.appendChild(el('div', { 'class': 'fact-group' }));
      part.appendChild(el('h3', {}, g));
      part.appendChild(factRows(lists[g]));
    });
    return box;
  }
  function readTable(t, open) {
    var d = el('details', { 'class': 'read-table' });
    d.open = open;
    var flagged = (t.check || []).length;
    d.appendChild(el('summary', {}, t.title + ' (' + fmt(t.rows.length) + (t.rows.length === 1 ? ' row' : ' rows') + (flagged ? ', ' + fmt(flagged) + ' to check' : '') + ')'));
    var tab = el('table', { 'class': 'ledger list read-t' });
    tab.appendChild(el('caption', { 'class': 'visually-hidden' }, t.title));
    var hr = el('tr');
    t.columns.forEach(function (c) { hr.appendChild(el('th', { scope: 'col' }, c || ' ')); });
    var th = el('thead'); th.appendChild(hr); tab.appendChild(th);
    var tb = el('tbody');
    t.rows.forEach(function (r, i) {
      var tr = el('tr');
      var unsure = (t.check || []).indexOf(i) >= 0;
      if (unsure) tr.classList.add('check');
      r.forEach(function (v, j) {
        // The name of its column goes with every figure: on a phone the table is laid out as slips (D-177).
        var c = cell(t.columns[j] || '');
        c.v.textContent = v || '–';
        if (j === 0 && unsure) c.v.appendChild(el('span', { 'class': 'chip wait' }, 'Check'));
        tr.appendChild(c.td);
      });
      tb.appendChild(tr);
    });
    tab.appendChild(tb);
    var wrap = el('div', { 'class': 'table-scroll', tabindex: '0', role: 'region', 'aria-label': t.title + ', table, scrolls sideways' });
    wrap.appendChild(tab);
    if (flagged) d.appendChild(el('p', { 'class': 'help' }, 'The AI was unsure of the marked ' + (flagged === 1 ? 'row' : 'rows') + '.'));
    d.appendChild(wrap);
    return d;
  }
  // "File #14", as a link when this person may open it.
  function fileLink(f, id) {
    var doc = (f.documents || []).filter(function (d) { return d.id === id; })[0];
    if (!doc || !doc.link) return el('span', {}, 'File #' + id);
    var a = el('a', { href: doc.link, target: '_blank', rel: 'noopener' }, 'File #' + id);
    a.appendChild(el('span', { 'class': 'visually-hidden' }, ' (opens in Google Drive, new tab)'));
    return a;
  }
  function readBlock(f) {
    var read = f.read, tables = read.tables || [];
    var sec = el('section', { 'class': 'fund-block', 'aria-labelledby': 'read-title', id: 'details' });
    sec.appendChild(el('h2', { id: 'read-title' }, 'Details from the program of work'));
    var known = f.lastReadDocId !== null && f.lastReadDocId !== undefined;
    var from = sec.appendChild(el('p', { 'class': 'help' }, 'As written in the evaluated program of work'));
    if (known) {
      from.appendChild(document.createTextNode(', '));
      from.appendChild(fileLink(f, f.lastReadDocId));
    }
    from.appendChild(document.createTextNode('. Read by the AI and saved with the allotment.'));
    if (read.details && read.details.length) sec.appendChild(factGroups(read.details));
    if (tables.length) sec.appendChild(el('h3', { 'class': 'sub-head' }, 'Tables in the file'));
    tables.forEach(function (t) { sec.appendChild(readTable(t, false)); });
    [[read.detailsLeftOut, 'detail', read.details], [read.leftOut, 'table', tables]].forEach(function (c) {
      if (c[0]) sec.appendChild(el('p', { 'class': 'notice warn' }, fmt(c[0]) + (c[2] && c[2].length ? ' more ' : ' ') + c[1] + (c[0] === 1 ? '' : 's') + ' did not fit here. ' + (c[0] === 1 ? 'It is' : 'They are') + ' only in the file.'));
    });
    return sec;
  }

  // D-128: the change history comes after the page is on screen, so a long log never holds up the request.
  function historyLater(f) {
    var fundId = f.id;
    var sec = el('section', { 'class': 'fund-block', 'aria-labelledby': 'hist-title', 'aria-busy': 'true', id: 'history' });
    var head = el('h2', { id: 'hist-title', tabindex: '-1' }, 'Change history');
    sec.appendChild(head);
    var status = el('p', { 'class': 'help', role: 'status' }, 'Looking up the changes to this request…');
    sec.appendChild(status);
    var problem = null;
    var load = function () {
      call('fundHistory', fundId).then(function (h) {
        if (!sec.isConnected) return;
        // Keyboard focus inside the section (on Try again) moves to the new heading, not to the top of the page.
        var hadFocus = sec.contains(document.activeElement);
        var full = historyBlock(h, f);
        sec.replaceWith(full);
        if (hadFocus) { var h2 = $('#hist-title', full); h2.setAttribute('tabindex', '-1'); h2.focus(); }
      }).catch(function (e) {
        if (!sec.isConnected) return;
        if (isAuthError(e) && !typedHere()) { setToken(''); start(); return; }
        sec.setAttribute('aria-busy', 'false');
        status.textContent = ''; status.hidden = true;
        problem = el('p', { 'class': 'notice warn', role: 'alert' }, 'The change history could not be loaded: ' + sentence(e) + ' ');
        var again = el('button', { type: 'button', 'class': 'linkish' }, 'Try again');
        again.addEventListener('click', function () {
          head.focus();
          problem.remove(); problem = null;
          sec.setAttribute('aria-busy', 'true');
          status.hidden = false; status.textContent = 'Looking up the changes to this request…';
          load();
        });
        problem.appendChild(again);
        sec.appendChild(problem);
      });
    };
    load();
    return sec;
  }

  // D-144: every status update with its remarks. The writer, an admin or the owner can correct the remarks; each edit is logged.
  function statusLogTable(h, f) {
    var box = el('div', { 'class': 'status-log' });
    box.appendChild(el('h3', { id: 'slog-title' }, 'Status updates'));
    var t = el('table', { 'class': 'ledger list' });
    t.appendChild(el('caption', { 'class': 'visually-hidden' }, 'Status updates of this request with their remarks, newest first'));
    var hr = el('tr');
    ['When', 'Status', 'Remarks', 'By'].forEach(function (x, i) { hr.appendChild(el('th', { scope: 'col', 'class': i === 0 ? 'date' : '' }, x)); });
    var thead = el('thead'); thead.appendChild(hr); t.appendChild(thead);
    var tb = el('tbody');
    var canAll = isAdmin(state.session);
    h.statusLog.forEach(function (r) {
      var tr = el('tr'), c;
      c = cell('When', 'date'); c.v.textContent = r.when || '–'; tr.appendChild(c.td);
      c = cell('Status');
      if (r.from) { c.v.appendChild(changeMove({}, r.from, r.to)); } else c.v.textContent = r.to;
      tr.appendChild(c.td);
      c = cell('Remarks');
      var text = el('span', {}, r.remarks || 'No remarks');
      if (!r.remarks) text.classList.add('muted');
      c.v.appendChild(text);
      if (canAll || (f && f.meId !== null && f.meId !== undefined && r.writerId === f.meId)) {
        var edit = el('button', { type: 'button', 'class': 'linkish', 'aria-label': 'Edit the remarks of status update #' + r.id }, 'Edit');
        var holder = c.v;
        edit.addEventListener('click', function () { remarksEditor(holder, r, f, edit); });
        c.v.appendChild(edit);
      }
      tr.appendChild(c.td);
      c = cell('By');
      c.v.appendChild(el('span', {}, r.by || '–'));
      if (r.askedBy && r.askedBy !== r.by) c.v.appendChild(el('span', { 'class': 'sub' }, 'asked by ' + r.askedBy));
      tr.appendChild(c.td);
      tb.appendChild(tr);
    });
    t.appendChild(tb);
    var wrap = el('div', { 'class': 'table-scroll', tabindex: '0', role: 'region', 'aria-labelledby': 'slog-title' }); wrap.appendChild(t);
    box.appendChild(wrap);
    return box;
  }
  function remarksEditor(holder, r, f, editBtn) {
    var keep = Array.prototype.filter.call(holder.childNodes, function (n) { return !n.classList || !n.classList.contains('leaving'); }); // not the form that is still folding up
    var id = 'rm-' + r.id;
    var form = el('form', { 'class': 'remarks-edit' });
    form.appendChild(el('label', { 'for': id }, 'Remarks of status update #' + r.id));
    var ta = el('textarea', { id: id, maxlength: '300', rows: '3' });
    ta.value = r.remarks || '';
    if (r.needs) ta.required = true;
    form.appendChild(ta);
    if (r.needs) form.appendChild(el('p', { 'class': 'help' }, 'Required for this update, so it cannot be left empty.'));
    var acts = el('div', { 'class': 'actions' });
    var save = el('button', { type: 'submit', 'class': 'btn primary' }, 'Save remarks');
    var cancel = el('button', { type: 'button', 'class': 'btn' }, 'Cancel');
    acts.appendChild(save); acts.appendChild(cancel); form.appendChild(acts);
    var msg = el('p', { 'class': 'help', role: 'status' }); form.appendChild(msg);
    swapIn(holder, function () { holder.textContent = ''; holder.appendChild(form); });
    focusStill(ta);
    cancel.addEventListener('click', function () {
      swapIn(holder, function () { holder.textContent = ''; keep.forEach(function (n) { holder.appendChild(n); }); });
      focusStill(editBtn);
    });
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      cancel.disabled = true;
      var bar = FWMotion.progress(save, 'Saving…');
      call('editRemarks', { historyId: r.id, remarks: ta.value, shownRemarks: r.remarks || '' }).then(function () { return bar.done('Saved'); }).then(function () {
        toast('Remarks of status update #' + r.id + ' saved and logged.');
        var sec = holder.closest('section');
        var again = historyLater(f);
        if (sec) sec.replaceWith(again);
        var h2 = $('#hist-title', again); if (h2) h2.focus();
      }).catch(function (err) {
        cancel.disabled = false; bar.fail();
        tell(msg, err, isOld(err) ? oldWords(sentence(err)) : '');
        if (isOld(err)) { var now = /these remarks now read: ([\s\S]*)\. Look at them again/.exec(err.message); if (now) r.remarks = now[1] === '(empty)' ? '' : now[1]; } // seen now, so a second press may replace them
      });
    });
  }

  // D-195: what was asked for and denied never changed the request, so it stands apart from the list of changes.
  function deniedTable(h) {
    var box = el('div', { 'class': 'status-log' });
    box.appendChild(el('h3', { id: 'dlog-title' }, 'Denied change requests'));
    var t = el('table', { 'class': 'ledger list denied slips' });
    t.appendChild(el('caption', { 'class': 'visually-hidden' }, 'Change requests for this request that were denied, newest first'));
    var hr = el('tr');
    ['Denied on', 'Asked for', 'Reason for denying', 'By'].forEach(function (x, i) { hr.appendChild(el('th', { scope: 'col', 'class': i === 0 ? 'date' : '' }, x)); });
    var thead = el('thead'); thead.appendChild(hr); t.appendChild(thead);
    var tb = el('tbody');
    h.denied.forEach(function (r) {
      var tr = el('tr'), c;
      c = cell('Denied on', 'date'); c.v.textContent = r.when || '–'; tr.appendChild(c.td);
      c = cell('Asked for');
      if (r.to) { c.v.appendChild(el('span', { 'class': 'ch-label' }, r.label)); c.v.appendChild(changeMove(r, r.from, r.to)); }
      if (r.sourceTo) { c.v.appendChild(el('span', { 'class': 'ch-label' }, 'Fund source')); c.v.appendChild(changeMove(r, r.sourceFrom, r.sourceTo)); }
      if (r.reason) c.v.appendChild(el('span', { 'class': 'sub' }, 'Reason for asking: ' + r.reason));
      tr.appendChild(c.td);
      c = cell('Reason for denying'); c.v.textContent = r.why || 'No reason recorded'; if (!r.why) c.v.classList.add('muted'); tr.appendChild(c.td);
      c = cell('By'); c.v.appendChild(el('span', {}, r.by || '–')); c.v.appendChild(el('span', { 'class': 'sub' }, 'asked by ' + r.askedBy)); tr.appendChild(c.td);
      tb.appendChild(tr);
    });
    t.appendChild(tb); tableRoles(t);
    var wrap = el('div', { 'class': 'table-scroll', tabindex: '0', role: 'region', 'aria-labelledby': 'dlog-title' }); wrap.appendChild(t);
    box.appendChild(wrap);
    return box;
  }

  function historyBlock(h, f) {
    var sec = el('section', { 'class': 'fund-block', 'aria-labelledby': 'hist-title', id: 'history' });
    sec.appendChild(el('h2', { id: 'hist-title' }, 'Change history'));
    var both = h.statusLog && h.statusLog.length, no = h.denied && h.denied.length;
    if (both) sec.appendChild(statusLogTable(h, f));
    if (no) sec.appendChild(deniedTable(h));
    if (!h.rows.length) {
      sec.appendChild(el('p', { 'class': 'help' }, 'No changes are logged for this request yet.'));
      return sec;
    }
    if (both || no) sec.appendChild(el('h3', { 'class': 'sub-head' }, 'Changes made'));
    var t = el('table', { 'class': 'ledger list' });
    t.appendChild(el('caption', { 'class': 'visually-hidden' }, 'Changes to this request, newest first'));
    var hr = el('tr');
    ['When', 'Who', 'What', 'Before', 'After'].forEach(function (x, i) { hr.appendChild(el('th', { scope: 'col', 'class': i === 0 ? 'date' : '' }, x)); });
    var thead = el('thead'); thead.appendChild(hr); t.appendChild(thead);
    var tb = el('tbody');
    h.rows.forEach(function (r) {
      var tr = el('tr'), c;
      c = cell('When', 'date'); c.v.textContent = r.when || '–'; tr.appendChild(c.td);
      c = cell('Who'); c.v.appendChild(el('span', {}, r.who));
      if (r.askedBy && r.askedBy !== r.who) c.v.appendChild(el('span', { 'class': 'sub' }, 'asked by ' + r.askedBy)); // who approved it, and who wanted it (D-192)
      tr.appendChild(c.td);
      c = cell('What'); c.v.textContent = r.what; tr.appendChild(c.td);
      var show = function (v) { return v === '' || v === null || v === undefined ? '–' : r.money && !isNaN(Number(v)) ? peso(v) : v; };
      [['Before', r.from], ['After', r.to]].forEach(function (x) { // on a phone a line with nothing in it is left out
        c = cell(x[0], show(x[1]) === '–' ? 'nil' : ''); c.v.textContent = show(x[1]); tr.appendChild(c.td);
      });
      tb.appendChild(tr);
    });
    t.appendChild(tb);
    var wrap = el('div', { 'class': 'table-scroll', tabindex: '0', role: 'region', 'aria-label': 'Change history, scrolls sideways' }); wrap.appendChild(t);
    sec.appendChild(wrap);
    if (h.more) sec.appendChild(el('p', { 'class': 'help' }, h.more + ' older changes are in the sheet’s logs.'));
    return sec;
  }

  // ---------- people (admins and the owner) ----------
  var ACTION_TEXT = {
    DEACTIVATE: { button: 'Remove', yes: 'Yes, remove', hold: 'Hold to remove', ask: function (u) { return 'Remove ' + who(u) + '? They lose access; their records stay.'; } },
    REACTIVATE: { button: 'Restore', yes: 'Yes, restore', ask: function (u) { return 'Restore ' + who(u) + ' as ' + roleLabel(u.role).toLowerCase() + '?'; } },
    MAKE_USER: { button: 'Make user', yes: 'Yes, make user', ask: function (u) { return 'Change ' + who(u) + ' from admin to user?'; } },
    TRANSFER_OWNER: { button: 'Make owner', yes: 'Yes, hand over', hold: 'Hold to hand over', ask: function (u) { return 'Hand the owner role to ' + who(u) + '? You become an admin, and only the new owner can undo this.'; } }
  };
  function who(u) { return u.name || u.email; }
  var UCOLS = ['No.', 'Person', 'Role', 'Access', 'Action'];

  function renderUsers() {
    var body = $('#users-body');
    var s = state.session;
    body.textContent = '';
    if (!s.signedIn) {
      var p = el('div', { 'class': 'panel' }); body.appendChild(p);
      signInPanel(p, 'Sign in with Google to manage who can use the site.');
      return;
    }
    if (!isAdmin(s)) {
      body.appendChild(el('p', { 'class': 'notice' }, 'Only an admin or the owner can manage people. You are signed in as ' + roleLabel(s.role).toLowerCase() + '.'));
      return;
    }
    var form = el('form', { 'class': 'toolbar two', 'aria-label': 'Filter people' });
    function field(id, label, options, chosen) {
      var f = el('div', { 'class': 'field' });
      f.appendChild(el('label', { 'for': id }, label));
      var sel = el('select', { id: id });
      options.forEach(function (o) { sel.appendChild(el('option', { value: o[0] }, o[1])); });
      sel.value = chosen;
      f.appendChild(sel);
      form.appendChild(f);
      return sel;
    }
    var roleSel = field('u-role', 'Role', [['', 'All roles'], ['OWNER', roleLabel('OWNER')], ['ADMIN', roleLabel('ADMIN')], ['USER', roleLabel('USER')]], BOOT.people.role);
    var accessSel = field('u-access', 'Access', [['active', 'Active'], ['inactive', 'Inactive'], ['all', 'All']], BOOT.people.access);
    var acts = el('div', { 'class': 'actions toolbar-actions' });
    var clear = el('a', { 'class': 'linkish', href: url('users') }, 'Show active people');
    acts.appendChild(clear);
    form.appendChild(acts);
    body.appendChild(form);
    var said = el('p', { 'class': 'visually-hidden', role: 'status', id: 'users-said' });
    body.appendChild(said);
    var region = el('div', { 'aria-busy': 'true' });
    body.appendChild(region);
    function apply(over) { peopleFilter(region, over); }
    form.addEventListener('submit', function (ev) { ev.preventDefault(); });
    roleSel.addEventListener('change', function () { apply({ role: roleSel.value }); });
    accessSel.addEventListener('change', function () { apply({ access: accessSel.value }); });
    clear.addEventListener('click', function (ev) {
      if (ev.ctrlKey || ev.metaKey || ev.shiftKey) return;
      ev.preventDefault();
      apply({ role: '', access: 'active' });
      roleSel.focus();
    });
    peopleRes = null;
    loadUsers(region);
  }

  var peopleRes = null; // the last list from the back office; the filters work on it without asking again
  function peopleFilter(region, over) {
    Object.assign(BOOT.people, over);
    var r = $('#u-role'), a = $('#u-access');
    if (r) r.value = BOOT.people.role;
    if (a) a.value = BOOT.people.access;
    try { history.replaceState(null, '', peopleUrl()); } catch (e) {}
    if (peopleRes) FWMotion.redraw(region, function () { drawPeople(region); }); // D-166: rows that stay glide to their new place
  }
  function peopleUrl() {
    var x = {};
    if (BOOT.people.role) x.role = BOOT.people.role;
    if (BOOT.people.access !== 'active') x.access = BOOT.people.access;
    return url('users', x);
  }
  function peopleMatch(u, role, access) {
    return (!role || u.role === role) && (access === 'all' || (access === 'active') === !!u.active);
  }
  // Each menu shows how many people picking that entry would show, keeping the other filter as it is.
  function peopleCounts(rows) {
    var P = BOOT.people;
    $all('#u-role option').forEach(function (o) {
      var n = rows.filter(function (u) { return peopleMatch(u, o.value, P.access); }).length;
      o.textContent = (o.value ? roleLabel(o.value) : 'All roles') + ' (' + fmt(n) + ')';
    });
    $all('#u-access option').forEach(function (o) {
      var n = rows.filter(function (u) { return peopleMatch(u, P.role, o.value); }).length;
      o.textContent = { active: 'Active', inactive: 'Inactive', all: 'All' }[o.value] + ' (' + fmt(n) + ')';
    });
  }

  function drawPeople(region, focusUserId) {
    var res = peopleRes, P = BOOT.people;
    region.setAttribute('aria-busy', 'false');
    region.textContent = '';
    var said = $('#users-said');
    if (!res.rows.length) {
      if (said) said.textContent = 'Nobody has access yet.';
      region.appendChild(emptyBox('people', 'Nobody has access yet', 'People appear here once an admin approves their role request.'));
      return;
    }
    peopleCounts(res.rows);
    var shown = res.rows.filter(function (u) { return peopleMatch(u, P.role, P.access); });
    if (said) said.textContent = 'Showing ' + fmt(shown.length) + ' of ' + fmt(res.rows.length) + (res.rows.length === 1 ? ' person.' : ' people.');
    if (!shown.length) {
      var empty = emptyBox('people', 'No one matches these filters', 'Pick another role or access, or show everyone.');
      var a = el('div', { 'class': 'actions' });
      var all = el('a', { 'class': 'btn', href: url('users', { access: 'all' }) }, 'Show everyone');
      all.addEventListener('click', function (ev) {
        if (ev.ctrlKey || ev.metaKey || ev.shiftKey) return;
        ev.preventDefault();
        peopleFilter(region, { role: '', access: 'all' });
        var f = $('#u-role'); if (f) f.focus();
      });
      a.appendChild(all); empty.appendChild(a);
      region.appendChild(empty);
    } else {
      var t = usersShell();
      shown.forEach(function (u) { $('tbody', t).appendChild(userRow(u, region)); });
      region.appendChild(t);
    }
    if (focusUserId) {
      // a person who no longer matches (say, just removed while showing active people) leaves the table: focus the filter instead
      var b = $('tr[data-user="' + focusUserId + '"] button', region) || $('#u-access');
      if (b) b.focus();
    }
  }

  function usersShell() {
    var table = el('table', { 'class': 'ledger' });
    table.appendChild(el('caption', { 'class': 'visually-hidden' }, 'People who can sign in'));
    var tr = el('tr');
    UCOLS.forEach(function (c) { tr.appendChild(el('th', { scope: 'col' }, c)); });
    var thead = el('thead'); thead.appendChild(tr); table.appendChild(thead);
    table.appendChild(el('tbody'));
    return table;
  }

  function loadUsers(region, focusUserId, o) {
    peopleRes = null; // a filter change while this loads must not redraw the list from before
    var said = $('#users-said'); if (said) said.textContent = '';
    var ld = listWait(region, usersShell, UCOLS, 'Loading people', 'people', o || {});
    call('listUsers').then(function (res) {
      return ld.done().then(function () { return res; });
    }).then(function (res) {
      peopleRes = res;
      listReady(region);
      FWMotion.redraw(region, function () { drawPeople(region, o && o.old ? null : focusUserId); });
      if (o && o.old) sayOnTop(region, o.old);
      if (focusUserId) FWMotion.glow($('tr[data-user="' + focusUserId + '"]', region));
    }).catch(function (e) {
      ld.stop();
      listReady(region);
      if (isAuthError(e)) { setToken(''); start(); return; }
      errorBox(region, 'people', e, function () { loadUsers(region); });
    });
  }

  function userRow(u, region) {
    var tr = el('tr', { 'data-user': String(u.userId), 'data-row': 'u' + u.userId });
    var c;
    c = cell('No.', 'num'); c.v.textContent = '#' + u.userId; tr.appendChild(c.td);
    c = cell('Person'); c.v.appendChild(el('span', {}, (u.name || '(no name)') + (u.isMe ? ' (you)' : ''))); c.v.appendChild(el('span', { 'class': 'sub' }, u.email)); tr.appendChild(c.td);
    c = cell('Role'); c.v.textContent = roleLabel(u.role); tr.appendChild(c.td);
    c = cell('Access'); c.v.appendChild(el('span', { 'class': 'chip ' + (u.active ? 'ok' : 'no') }, u.active ? 'Active' : 'Inactive')); tr.appendChild(c.td);
    c = cell('Action');
    if (!u.actions.length) c.v.appendChild(el('span', { 'class': 'sub' }, u.isMe ? 'This is you' : u.role === 'OWNER' ? 'The owner cannot be changed here' : 'Only the owner can change admins'));
    else userButtons(c.v, u, region);
    tr.appendChild(c.td);
    return tr;
  }

  function userButtons(cellV, u, region) {
    cellV.textContent = '';
    var wrap = el('div', { 'class': 'actions' });
    u.actions.forEach(function (act) {
      var t = ACTION_TEXT[act];
      if (!t) return;
      var b = el('button', { type: 'button', 'class': 'btn', 'aria-label': t.button + ': ' + who(u) }, t.button);
      b.addEventListener('click', function () { userConfirm(cellV, u, act, region); });
      wrap.appendChild(b);
    });
    cellV.appendChild(wrap);
  }

  function userConfirm(cellV, u, act, region) {
    $all('.ledger .confirm [data-cancel]').forEach(function (b) { b.click(); });
    var t = ACTION_TEXT[act];
    var box = el('div', { 'class': 'confirm' });
    box.appendChild(el('p', { id: 'u-' + u.userId }, t.ask(u)));
    var careful = act === 'DEACTIVATE' || act === 'TRANSFER_OWNER'; // D-163: taking access away or handing the site over is held
    confirmButtons(box, {
      yes: careful ? t.hold : t.yes, careful: careful, plain: t.yes, ids: 'u-' + u.userId, busy: 'Saving…', done: 'Saved',
      cancel: function () { swapIn(cellV, function () { userButtons(cellV, u, region); }); focusStill($('button', cellV)); },
      send: function () { return call('updateUser', u.userId, act); },
      after: function () {
        store('tab', DASH_KEY, null); store('tab', HOME_KEY, null); store('tab', LIST_KEY, null);
        toast({ DEACTIVATE: 'Removed ', REACTIVATE: 'Restored ', MAKE_USER: 'Changed to user: ', TRANSFER_OWNER: 'Owner role handed to ' }[act] + who(u) + '. Saved and logged.');
        if (act === 'TRANSFER_OWNER') { store('tab', SESSION_KEY, null); start(); return; }
        loadUsers(region, u.userId, { again: true });
      },
      old: function (words) { loadUsers(region, u.userId, { again: true, old: words }); }
    });
    swapIn(cellV, function () { cellV.textContent = ''; cellV.appendChild(box); });
    focusStill($(careful ? '[data-cancel]' : '.btn.primary', box));
  }

  // ---------- choices (Chaste, 2026-12-13, D-095) ----------
  // An admin or the owner adds a choice to a form list, or switches one off and
  // back on. Switching off never deletes: old requests keep the name, and new
  // forms stop offering it. Every change is saved and logged by the back office.
  var CHOICE_INTRO = {
    sources: 'Where the money comes from. The dashboard counts with these totals.',
    purposes: 'What a request is for. Each purpose has its own checklist under Checklist items.',
    statuses: 'Where a request stands. The statuses on the path a request follows stay on.',
    checklist: 'The documents each fund purpose needs. A new item gets the next number for its purpose. Adding or switching off an item changes only requests logged after it; older requests keep their own list.',
    optional: 'Names for documents that are not on a checklist, so they are never counted as missing. People also add a name here by typing it when they upload such a document on a request. The name becomes part of the file name, so keep it short. The three SAA papers can be uploaded only while the status is RELEASED FROM BOE or APPROVED FOR SAA. Switching a name off stops new uploads; files already uploaded stay.'
  };

  function renderChoices() {
    var body = $('#choices-body');
    var s = state.session;
    body.textContent = '';
    if (!s.signedIn) {
      var p = el('div', { 'class': 'panel' }); body.appendChild(p);
      signInPanel(p, 'Sign in with Google to manage the choices on the forms.');
      return;
    }
    if (!isAdmin(s)) {
      body.appendChild(el('p', { 'class': 'notice' }, 'Only an admin or the owner can change the choices. You are signed in as ' + roleLabel(s.role).toLowerCase() + '.'));
      return;
    }
    var region = el('div', { 'aria-live': 'polite', 'aria-busy': 'true', 'class': 'list-region' });
    body.appendChild(region);
    loadChoices(region);
    body.appendChild(refreshTool(region));
  }

  // D-139: the site remembers lists and totals so pages open fast. A change made on the site shows at
  // once; a change made in the Google Sheet by a script (or rows inserted or deleted by hand) does not
  // tell the site, so an admin can make it read everything afresh here.
  function refreshTool(region) {
    var sec = el('section', { 'class': 'panel refresh-tool', 'aria-labelledby': 'rf-title' });
    sec.appendChild(el('h2', { id: 'rf-title' }, 'Changed the Google Sheet outside this site?'));
    sec.appendChild(el('p', { 'class': 'help' }, 'To open pages fast, the site remembers lists and totals for up to an hour. Changes saved on this site show at once. ' +
      'After a script changed the sheet, or rows were inserted or deleted by hand, refresh what the site remembers. Nothing in the sheet is changed.'));
    var acts = el('div', { 'class': 'actions' });
    var btn = el('button', { type: 'button', 'class': 'btn' }, 'Refresh the site');
    acts.appendChild(btn); sec.appendChild(acts);
    var msg = el('p', { 'class': 'help', role: 'status' });
    sec.appendChild(msg);
    btn.addEventListener('click', function () {
      msg.textContent = ''; msg.classList.remove('error');
      var bar = FWMotion.progress(btn, 'Refreshing…');
      call('refreshAnswers').then(function () { return bar.done('Refreshed'); }).then(function () {
        store('tab', DASH_KEY, null); store('tab', HOME_KEY, null); store('tab', LIST_KEY, null);
        msg.textContent = 'Refreshed. Every page now reads the sheet afresh; the first visit to each page takes a little longer.';
        loadChoices(region, { again: true });
        bar.reset();
      }).catch(function (e) { bar.fail(); tell(msg, e); });
    });
    return sec;
  }

  // again: a refresh after a save covers only the lists, with the small loader
  function loadChoices(region, keep) {
    keep = keep || {};
    region.setAttribute('aria-busy', 'true');
    if (!keep.again) region.classList.remove('choice-grid'); // the first loader and an error box use the full width
    if (keep.again) FWMotion.hush(region, true); // D-166: the lists stay where they are until the fresh ones are in
    var ld = keep.again ? { done: function () { return Promise.resolve(); }, stop: function () {} } : loaderIn(region, 'Loading the choices', { scene: 'choices' });
    call('listChoices').then(function (res) {
      return ld.done().then(function () { return res; });
    }).then(function (res) {
      var typed = keep.again ? typedChoices(region, keep) : {}, open = keep.again ? openTotals(region, keep) : [];
      listReady(region);
      region.textContent = '';
      region.classList.add('choice-grid'); // two lists side by side on wide screens (D-077: use the whole window)
      var calm = stillMotion() || keep.again;
      res.lists.forEach(function (list, i) {
        var sec = choicePanel(list, res.purposes, region, keep);
        if (!calm) sec.style.setProperty('--n', String(i));
        region.appendChild(sec);
      });
      Object.keys(typed).forEach(function (id) {
        var i = $('#' + id, region);
        if (i) { i.value = typed[id]; i.closest('form').setAttribute('data-typed', ''); }
      });
      open.forEach(function (t) { var b = $('[data-choice="sources-' + t.id + '"] .total-open', region); if (b) b._open(t); });
      if (keep.focus) { var f = $(keep.focus, region); if (f) { f.focus({ preventScroll: true }); FWMotion.glow(f.closest('tr')); } }
    }).catch(function (e) {
      ld.stop();
      listReady(region);
      if (isAuthError(e)) { setToken(''); start(); return; }
      region.classList.remove('choice-grid');
      errorBox(region, 'the choices', e, function () { loadChoices(region); });
    });
  }

  // D-192: a name being typed under one list stays when something else on the page is saved. added: the list whose new name was just saved.
  function typedChoices(region, keep) {
    var typed = {};
    $all('.choice-add', region).forEach(function (form) {
      if (form.getAttribute('data-list-key') === keep.added) return;
      $all('input', form).forEach(function (i) { if (i.value.trim()) typed[i.id] = i.value; });
    });
    return typed;
  }

  // The same for a new total that is being typed. total: the fund whose new total was just saved; old: { id, words } when somebody else was first.
  function openTotals(region, keep) {
    return $all('.total-form', region).filter(function (f) { return !f.closest('.leaving') && f._id !== keep.total; }).map(function (f) {
      return { id: f._id, total: $('input', f).value, why: $('textarea', f).value, typed: f.hasAttribute('data-typed'), say: keep.old && keep.old.id === f._id ? keep.old.words : '' };
    });
  }

  function choicePanel(list, purposes, region, keep) {
    var sec = el('section', { 'class': 'panel choice-panel' + (stillMotion() || keep.again ? '' : ' rise-in'), 'aria-labelledby': 'ch-' + list.key });
    var head = el('div', { 'class': 'choice-head' });
    head.appendChild(el('h2', { id: 'ch-' + list.key }, list.title));
    var on = list.rows.filter(function (r) { return r.active; }).length;
    head.appendChild(el('span', { 'class': 'chip' }, on + ' on · ' + (list.rows.length - on) + ' off'));
    sec.appendChild(head);
    sec.appendChild(el('p', { 'class': 'help' }, CHOICE_INTRO[list.key] || ''));

    // checklist items are many: show one purpose at a time
    var pick = null;
    if (list.grouped) {
      var ids = Object.keys(purposes).map(Number).sort(function (a, b) { return a - b; });
      var chosen = keep.purpose && purposes[keep.purpose] ? keep.purpose : ids[0];
      var f = el('div', { 'class': 'field choice-filter' });
      f.appendChild(el('label', { 'for': 'ch-purpose' }, 'Fund purpose'));
      pick = el('select', { id: 'ch-purpose' });
      ids.forEach(function (id) {
        var o = el('option', { value: String(id) }, purposes[id]);
        if (id === chosen) o.selected = true;
        pick.appendChild(o);
      });
      f.appendChild(pick);
      sec.appendChild(f);
    }

    var cols = ['No.', 'Choice'].concat(list.amount ? ['Total'] : [], ['On the forms']);
    var table = el('table', { 'class': 'ledger choice-table' });
    table.appendChild(el('caption', { 'class': 'visually-hidden' }, list.title));
    var tr = el('tr');
    cols.forEach(function (c) { tr.appendChild(el('th', { scope: 'col' }, c)); });
    var thead = el('thead'); thead.appendChild(tr); table.appendChild(thead);
    var tbody = el('tbody'); table.appendChild(tbody);
    function fill() {
      tbody.textContent = '';
      var g = pick ? Number(pick.value) : null;
      var rows = list.rows.filter(function (r) { return g === null || r.group === g; });
      if (!rows.length) {
        var e = el('tr'); var td = el('td', { colspan: String(cols.length), 'class': 'sub' }, 'Nothing in this list yet.' + (list.noAdd ? '' : ' Add the first one below.'));
        e.appendChild(td); tbody.appendChild(e);
      }
      rows.forEach(function (r) { tbody.appendChild(choiceRow(list, r, cols, region, pick)); });
    }
    fill();
    if (pick) pick.addEventListener('change', fill);
    sec.appendChild(table);
    sec.appendChild(list.noAdd ? el('p', { 'class': 'help' }, list.noAdd) : choiceAddForm(list, region, pick)); // D-192: a status needs its place on the path
    return sec;
  }

  function choiceRow(list, r, cols, region, pick) {
    var tr = el('tr', { 'data-choice': list.key + '-' + r.id, 'class': r.active ? '' : 'is-off' });
    var c = cell('No.', 'num'); c.v.textContent = '#' + r.id; tr.appendChild(c.td);
    c = cell('Choice'); c.v.textContent = r.name; tr.appendChild(c.td);
    if (list.amount) {
      c = cell('Total', 'num');
      var now = el('span', { 'class': 'total-now' }, r.amount === null || r.amount === undefined ? r.written || '—' : peso(r.amount));
      if (r.changed) now.appendChild(el('span', { 'class': 'sub' }, 'Changed ' + r.changed)); // who and why: under "Earlier changes" (D-202)
      c.v.appendChild(now);
      if (list.canTotal && !r.locked) c.v.appendChild(totalButton(tr, r, region));
      if (r.locked && !r.amount) c.td.classList.add('total-none'); // N/A is no fund
      tr.appendChild(c.td);
    }
    c = cell('On the forms');
    if (r.locked) {
      c.v.appendChild(el('span', { 'class': 'chip ok' }, 'Always on'));
      if (!list.noAdd) c.v.appendChild(el('span', { 'class': 'sub' }, 'Used by the site, so it stays on')); // the statuses say it once, above their list
    } else choiceSwitch(c.v, list, r, region, pick);
    tr.appendChild(c.td);
    return tr;
  }

  // ---------- the total of a fund source (Q-103, D-200) ----------
  // Like a line in a passbook: the old total is never rubbed out; the new one is written under it, with why, who and when.
  // The row itself opens for the form and folds up again.
  function totalButton(tr, r, region) {
    var id = 'tot-' + r.id, row = null, slot = null;
    var b = el('button', { type: 'button', 'class': 'btn total-open', 'aria-expanded': 'false', 'aria-label': 'Change total of ' + r.name }, 'Change total');
    function shut() {
      b.setAttribute('aria-expanded', 'false'); b.removeAttribute('aria-controls');
      var old = row; row = null;
      FWMotion.fold(slot, function () { slot.textContent = ''; }, { leave: slot, hold: tr, host: tr.closest('section') });
      setTimeout(function () { old.remove(); }, 900); // an empty row says nothing to a screen reader
    }
    function open(kept) {
      row = el('tr', { 'class': 'total-row' });
      slot = el('div', { id: id, 'class': 'total-slot' });
      row.appendChild(el('td', { colspan: '4' })).appendChild(slot);
      tr.parentNode.insertBefore(row, tr.nextSibling);
      b.setAttribute('aria-expanded', 'true'); b.setAttribute('aria-controls', id);
      var form = totalForm(tr, r, region, kept || null, function () { shut(); focusStill(b); });
      if (kept) { slot.appendChild(form); return; } // the lists were drawn afresh: it stands open as before
      FWMotion.fold(slot, function () { slot.appendChild(form); }, { hold: tr, host: tr.closest('section') });
      var i = $('input', form); focusStill(i); i.select();
    }
    b._open = open;
    b.addEventListener('click', function () { if (row) shut(); else open(); });
    return b;
  }
  function totalWords(n) { return n === null || n === undefined ? 'no total' : typeof n === 'string' ? n : peso(n); } // words: written so in the sheet
  function totalForm(tr, r, region, kept, cancel) {
    var id = 'tot-' + r.id, info = null, looking = null, sure = null, gone = false;
    var form = el('form', { 'class': 'total-form', novalidate: '' });
    form._id = r.id;
    var plain = r.amount === null || r.amount === undefined ? '' : peso(r.amount).replace('₱', '');
    var fa = el('div', { 'class': 'field' });
    fa.appendChild(el('label', { 'for': id + '-n' }, 'New total in pesos'));
    var amt = el('input', { id: id + '-n', inputmode: 'decimal', autocomplete: 'off', value: plain, 'aria-describedby': id + '-nh' });
    fa.appendChild(amt);
    fa.appendChild(el('p', { 'class': 'help', id: id + '-nh' }, 'Leave it empty if no total is known.'));
    form.appendChild(fa);
    var fw = el('div', { 'class': 'field' });
    fw.appendChild(el('label', { 'for': id + '-w' }, 'Reason for the change'));
    var why = el('textarea', { id: id + '-w', 'class': 'caps', maxlength: '300', rows: '2', required: '', 'aria-describedby': id + '-wh' });
    fw.appendChild(why);
    fw.appendChild(el('p', { 'class': 'help', id: id + '-wh' }, 'Needed: it stays in the log.'));
    form.appendChild(fw);
    var acts = el('div', { 'class': 'actions' });
    var go = el('button', { type: 'submit', 'class': 'btn primary' }, 'Check the change'), no = el('button', { type: 'button', 'class': 'btn' }, 'Cancel');
    acts.appendChild(go); acts.appendChild(no); form.appendChild(acts);
    var msg = el('p', { 'class': 'help', role: 'status' }); form.appendChild(msg);
    var log = el('details', { 'class': 'total-log' }), sum = el('summary', {}, 'Earlier changes'), lines = el('div');
    log.appendChild(sum); log.appendChild(lines); form.appendChild(log);
    if (kept) {
      amt.value = kept.total; why.value = kept.why;
      if (kept.typed) form.setAttribute('data-typed', '');
      if (kept.say) { msg.textContent = kept.say; msg.classList.add('error'); }
    }
    setTimeout(function () { grow(why); }, 0);
    lines.appendChild(el('p', { 'class': 'help' }, 'Looking them up…'));
    function look() {
      looking = call('fundTotal', r.id).then(function (x) { info = x; drawLog(); return x; });
      looking.catch(function () { lines.textContent = ''; lines.appendChild(el('p', { 'class': 'help' }, 'The earlier changes could not be read just now.')); });
      return looking;
    }
    function drawLog() {
      sum.textContent = 'Earlier changes (' + info.count + ')';
      lines.textContent = '';
      if (!info.count) { lines.appendChild(el('p', { 'class': 'help' }, 'This total was not changed on this site before.')); return; }
      var top = info.changes[0].to, now = info.written || info.total;
      if (top !== now) lines.appendChild(el('p', { 'class': 'help warn-text' }, 'The total now is ' + totalWords(now) + ', not the one in the newest line: a save was cut short, or it was changed in the Google Sheet itself.'));
      var ul = el('ul', { 'class': 'total-lines' });
      info.changes.forEach(function (c) {
        var li = el('li');
        li.appendChild(el('span', { 'class': 'sub' }, c.when.slice(0, 16) + (c.by ? ' by ' + c.by : '')));
        li.appendChild(totalMove(c.from, c.to));
        li.appendChild(el('span', { 'class': 'total-why' }, c.reason || 'No reason recorded'));
        ul.appendChild(li);
      });
      lines.appendChild(ul);
      if (info.count > info.changes.length) lines.appendChild(el('p', { 'class': 'help' }, 'The newest ' + info.changes.length + ' are shown. The older ones are in the log of the Google Sheet.'));
    }
    look();
    function unsure() { if (sure) sure.remove(); sure = null; go.hidden = no.hidden = false; }
    function back() { FWMotion.fold(acts, unsure, { leave: sure, host: form, hold: acts }); }
    form.addEventListener('input', function (e) { grow(why); e.target.removeAttribute('aria-invalid'); if (sure) back(); }); // another figure, another question
    no.addEventListener('click', function () { gone = true; cancel(); });
    // While the site checks or saves, the boxes hold still: what is saved is what the question shows, never something typed in between (D-201).
    function still(on) { amt.readOnly = why.readOnly = on; }
    function bad(field, words) { msg.textContent = words; msg.classList.add('error'); if (field) { field.setAttribute('aria-invalid', 'true'); field.focus(); } }
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (sure || go.classList.contains('is-progress')) return;
      msg.textContent = ''; msg.classList.remove('error');
      var n = typedPesos(amt.value), had = r.amount === undefined ? null : r.amount;
      if (Math.abs(typedNumber(amt.value)) >= 1e12) { bad(amt, 'This total is too large: it must stay under 1,000,000,000,000 pesos.'); return; }
      if (n !== null && !(n >= 0)) { bad(amt, 'This amount cannot be read with certainty. ' + AMOUNT_HOW); return; }
      if (n === had) { bad(amt, had === null ? 'Type the new total.' : 'This is the total it has now. Type the new one.'); return; }
      if ((why.value.toUpperCase().match(/[A-Z0-9À-ÖØ-Þ]/g) || []).length < 3) { bad(why, 'Write why the total changes, for example TYPING ERROR or FUND WAS TOPPED UP.'); return; }
      // What is already approved from this fund belongs in the question, as it is now and not as it was when the row was opened.
      var bar = FWMotion.progress(go, 'Checking…'), total = amt.value, reason = why.value;
      still(true);
      (info ? look() : looking || look()).then(function () { still(false); bar.reset(); if (!gone && form.isConnected) ask(n, total, reason); })
        .catch(function (err) { still(false); bar.fail(); looking = null; tell(msg, err); });
    });
    function ask(n, total, reason) {
      if ((info.total === null) !== (r.amount === null) || (info.total !== null && info.total !== r.amount)) { wasOld('The total of ' + r.name + ' changed while your page was open. It is now ' + totalWords(info.total) + '.'); return; }
      var q = id + '-q', had = r.amount, asked;
      sure = el('div', { 'class': 'confirm', role: 'group', 'aria-labelledby': q });
      asked = el('p', { id: q }, 'Change the total of '); asked.appendChild(el('strong', {}, r.name)); asked.appendChild(document.createTextNode('?')); sure.appendChild(asked);
      var move = el('p', { 'class': 'total-ask', id: q + 'm' }); move.appendChild(totalMove(info.written || had, n));
      if (n !== null && had !== null) move.appendChild(el('span', { 'class': 'total-diff' }, peso(Math.abs(n - had)) + (n > had ? ' more' : ' less')));
      sure.appendChild(move);
      var far = n && had && (n / had >= 9.5 || had / n >= 9.5), // a zero too many or too few, also when a centavo or two differs
         over = n === null ? 0 : info.approved - n;
      if (far) sure.appendChild(el('p', { 'class': 'help warn-text', id: q + 'f' }, 'The new total is ' + (n > had ? 'about ten times the old one, or more' : 'about a tenth of the old one, or less') + '. Count the zeros once more.'));
      sure.appendChild(el('p', { 'class': 'help' + (over > 0 || n === null ? ' warn-text' : ''), id: q + 'a' }, n === null
        ? (info.approved ? peso(info.approved) + ' is already allotted from this fund (approved for SAA). ' : '') + 'Without a total it no longer counts in “Funds left” on the dashboard, and nobody is warned when more is approved than the fund has.'
        : !info.approved ? 'Nothing is allotted from this fund yet.'
        : peso(info.approved) + ' is already allotted from this fund (approved for SAA), so ' + (over > 0 ? 'it would be ' + peso(over) + ' over its total.' : peso(-over) + ' would be left.')));
      var pair = confirmButtons(sure, {
        yes: 'Yes, change it', ids: [q, q + 'm'].concat(far ? q + 'f' : [], q + 'a').join(' '), busy: 'Saving…', done: 'Changed', no: 'Go back and correct',
        cancel: function () { back(); focusStill(go); },
        send: function () {
          still(true);
          return call('changeTotal', { id: r.id, total: total, reason: reason, shown: had === undefined ? null : had }).catch(function (e) { still(false); throw e; });
        },
        after: function (res) {
          form.removeAttribute('data-typed'); // saved: leaving now loses nothing
          choicesChanged();
          toast('The total of ' + res.name + ' is now ' + totalWords(res.total) + '. Saved and logged.');
          loadChoices(region, { again: true, total: r.id, focus: '[data-choice="sources-' + r.id + '"] .total-open' });
        },
        old: wasOld
      });
      // hold: the page follows the question, not the top of the row, so on a small phone both answers stand above the menu
      FWMotion.fold(acts, function () { go.hidden = no.hidden = true; acts.appendChild(sure); }, { host: form, hold: acts });
      focusStill(pair.no);
    }
    // Somebody else changed it meanwhile: the lists are read afresh and what was typed here stays.
    function wasOld(words) { choicesChanged(); loadChoices(region, { again: true, old: { id: r.id, words: oldWords(words) }, focus: '#' + id + '-n' }); }
    return form;
  }
  function totalMove(from, to) { return changeMove({ say: totalWords }, from, to); }

  // An on/off switch, like the panel in Chaste's picture. Switching off asks
  // first, in place; switching back on is safe, so it saves at once.
  function choiceSwitch(cellV, list, r, region, pick) {
    cellV.textContent = '';
    var sw = el('button', { type: 'button', role: 'switch', 'class': 'switch', 'aria-checked': r.active ? 'true' : 'false', 'aria-label': r.name + ' on the forms' });
    var track = el('span', { 'class': 'switch-track', 'aria-hidden': 'true' });
    track.appendChild(el('span', { 'class': 'switch-knob' }));
    sw.appendChild(track);
    sw.appendChild(el('span', { 'class': 'switch-text', 'aria-hidden': 'true' }, r.active ? 'On' : 'Off'));
    cellV.appendChild(sw);
    sw.addEventListener('click', function () {
      if (!r.active) { switchOn(cellV, sw, list, r, region, pick); return; }
      $all('.choice-table .confirm [data-cancel]').forEach(function (b) { b.click(); });
      var box = el('div', { 'class': 'confirm' });
      var qid = 'cq-' + list.key + '-' + r.id;
      box.appendChild(el('p', { id: qid }, 'Switch off ' + r.name + '? New forms stop offering it. Requests that already use it keep it.'));
      // One press is enough here: a choice can be switched back on at any time (D-163).
      confirmButtons(box, {
        yes: 'Yes, switch off', ids: qid, busy: 'Saving…', done: 'Switched off',
        cancel: function () { swapIn(cellV, function () { choiceSwitch(cellV, list, r, region, pick); }); focusStill($('button', cellV)); },
        send: function () { return call('setChoiceStatus', list.key, r.id, false); },
        after: function () { switched(list, r, false, region, pick); }
      });
      swapIn(cellV, function () { cellV.textContent = ''; cellV.appendChild(box); });
      focusStill($('.btn.primary', box));
    });
  }

  function switched(list, r, active, region, pick) {
    choicesChanged();
    toast((active ? 'Switched on: ' : 'Switched off: ') + r.name + '. Saved and logged.');
    loadChoices(region, { again: true, purpose: pick ? Number(pick.value) : null, focus: '[data-choice="' + list.key + '-' + r.id + '"] .switch' });
  }
  function switchOn(cellV, sw, list, r, region, pick) {
    var show = function (on) { sw.setAttribute('aria-checked', on ? 'true' : 'false'); $('.switch-text', sw).textContent = on ? 'On' : 'Off'; };
    sw.disabled = true; sw.setAttribute('aria-busy', 'true');
    show(true); // the knob moves at once
    call('setChoiceStatus', list.key, r.id, true).then(function () { switched(list, r, true, region, pick); }).catch(function (e) {
      sw.disabled = false; sw.removeAttribute('aria-busy');
      show(false);
      $all('.help', cellV).forEach(function (n) { n.remove(); });
      tell(cellV.appendChild(el('p', { 'class': 'help error', role: 'alert' })), e);
    });
  }

  function choicesChanged() {
    // the dashboard and lists show choice names: fetch them fresh next time
    store('tab', DASH_KEY, null); store('tab', HOME_KEY, null); store('tab', LIST_KEY, null);
  }

  function choiceAddForm(list, region, pick) {
    var form = el('form', { 'class': 'choice-add', novalidate: '', 'data-list-key': list.key });
    var nid = 'ca-' + list.key;
    var f = el('div', { 'class': 'field' });
    f.appendChild(el('label', { 'for': nid }, 'New ' + list.one));
    var name = el('input', { id: nid, 'class': 'caps', maxlength: String(list.max || 160), autocomplete: 'off', required: '' });
    f.appendChild(name);
    form.appendChild(f);
    var amt = null;
    if (list.amount) {
      var fa = el('div', { 'class': 'field' });
      fa.appendChild(el('label', { 'for': nid + '-amt' }, 'Total in pesos (optional)'));
      amt = el('input', { id: nid + '-amt', inputmode: 'decimal', autocomplete: 'off' });
      fa.appendChild(amt);
      form.appendChild(fa);
    }
    var b = el('button', { type: 'submit', 'class': 'btn primary' }, 'Add');
    form.appendChild(b);
    var msg = el('p', { 'class': 'help', role: 'status' });
    form.appendChild(msg);
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      msg.textContent = ''; msg.classList.remove('error');
      var text = name.value.replace(/\s+/g, ' ').trim();
      if (text.length < 2) { msg.textContent = 'Type a name of at least 2 letters.'; msg.classList.add('error'); name.focus(); return; }
      var item = { name: text };
      if (amt && !(typedPesos(amt.value) === null || typedPesos(amt.value) >= 0)) { msg.textContent = 'This amount cannot be read with certainty. ' + AMOUNT_HOW; msg.classList.add('error'); amt.focus(); return; }
      if (amt) item.amount = amt.value;
      if (pick) item.purposeId = Number(pick.value);
      var bar = FWMotion.progress(b, 'Adding…');
      call('addChoice', list.key, item).then(function (res) { return bar.done('Added').then(function () { return res; }); }).then(function (res) {
        form.removeAttribute('data-typed');
        choicesChanged();
        toast('Added ' + res.name + (pick ? ' to ' + pick.options[pick.selectedIndex].text : '') + '. Saved and logged.');
        loadChoices(region, { again: true, purpose: pick ? Number(pick.value) : null, focus: '#' + nid, added: list.key });
      }).catch(function (e) { bar.fail(); tell(msg, e); });
    });
    return form;
  }

  // ---------- start ----------
  // Speed: the page frame shows at once, the last known session paints the
  // header straight away, and the session and dashboard calls go out together.
  // ---------- upload a new request (slice 4, D-091) ----------
  // Step 1 takes the purpose, the date it came in and the file. The AI reads the file when it
  // is switched on; step 2 shows every detail, filled in or blank, to check before saving (Q-055).
  var TITLE_RE = /^[A-Z0-9À-ÖØ-Þ][A-Z0-9À-ÖØ-Þ ,.()'&\/#:;-]{2,198}[A-Z0-9À-ÖØ-Þ).]$/;
  var PLACE_LEVELS = ['Region', 'Province', 'City or municipality', 'Barangay'];
  // Letters often use “ ” ‘ ’ and long dashes: they become plain ' and - (the server does the same).
  function titleText(v) {
    return String(v || '').trim().replace(/\s+/g, ' ').toUpperCase()
      .replace(/[\u201C\u201D\u201E\u2018\u2019\u201A"`\u00B4]/g, "'").replace(/[\u2010-\u2015\u2212]/g, '-');
  }
  function titleProblem(t) {
    if (TITLE_RE.test(t)) return '';
    var odd = t.replace(/[A-Z0-9\u00C0-\u00D6\u00D8-\u00DE ,.()'&\/#:;-]/g, '');
    return odd ? 'The title cannot use ' + Array.from(odd)[0] + ". Use letters, numbers, spaces and , . ( ) ' & / # : ; -"
      : 'Write the title in 4 to 200 letters or numbers, for example DREDGING OF ANGAT RIVER.';
  }
  function fileKind(f) {
    return f ? (f.type || ({ pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg' })[String(f.name).split('.').pop().toLowerCase()] || '') : '';
  }
  function dpcnKey(v) { // F16 60 is written without its dash (the server does the same)
    var t = String(v || '').toUpperCase().replace(/[‐-―−]/g, '-').trim();
    return (t.indexOf('-') < 0 ? t.replace(/\s+/g, '-') : t).replace(/\s+/g, '');
  }
  // A unit from the list, however its number is typed: F16-60, F16 60, F1660 (D-192). Two units that differ only in a dash are never mixed up.
  function dpcnFinder(list) {
    var exact = {}, loose = {}, bare = function (v) { return dpcnKey(v).replace(/[^A-Z0-9]/g, ''); };
    list.forEach(function (e) { exact[dpcnKey(e.dpcn)] = e; (loose[bare(e.dpcn)] = loose[bare(e.dpcn)] || []).push(e); });
    return function (v) { var some = loose[bare(v)] || []; return exact[dpcnKey(v)] || (some.length === 1 ? some[0] : undefined); };
  }

  function renderNew() {
    var body = $('#new-body');
    var s = state.session;
    body.textContent = '';
    if (!s.signedIn) {
      var p = el('div', { 'class': 'panel' }); body.appendChild(p);
      signInPanel(p, 'Sign in with Google to upload a funding request. Guests can open the dashboard.');
      return;
    }
    if (!isMember(s)) {
      body.appendChild(noRole(s, 'Uploading requests is for users and admins.'));
      return;
    }
    loadNew(body);
  }

  function loadNew(region) {
    region.setAttribute('aria-busy', 'true');
    region.textContent = '';
    var ld = loaderIn(region, 'Opening the upload form', { scene: 'upload' });
    call('newRequestForm').then(function (L) {
      return ld.done().then(function () { return L; });
    }).then(function (L) {
      region.setAttribute('aria-busy', 'false');
      region.textContent = '';
      if (!L.purposes.length) {
        region.appendChild(emptyBox('inbox', 'No fund purposes to choose from', 'An admin needs to set at least one fund purpose to ACTIVE in CHOICES_FUND_PURPOSE.'));
        return;
      }
      newRequestForm(region, L);
    }).catch(function (e) {
      ld.stop();
      if (isAuthError(e)) { setToken(''); start(); return; }
      errorBox(region, 'the upload form', e, function () { loadNew(region); });
    });
  }

  // One labelled field with its help line; flag() shows a problem in that help line.
  function formField(form, id, label, control, help) {
    var d = el('div', { 'class': 'field' });
    d.appendChild(el('label', { 'for': id }, label));
    control.id = id;
    control.setAttribute('aria-describedby', id + '-h');
    d.appendChild(control);
    form.appendChild(d);
    var h = el('p', { 'class': 'help', id: id + '-h' }, help || '');
    d.appendChild(h);
    control._help = help || ''; control._h = h;
    return control;
  }
  function flag(input, text) {
    input.setAttribute('aria-invalid', text ? 'true' : 'false');
    input._h.classList.toggle('error', !!text);
    input._h.textContent = text || input._help;
    return text ? input : null;
  }
  function choicesSelect(list, first, chosen, label) {
    var sel = el('select');
    sel.appendChild(el('option', { value: '' }, first));
    list.forEach(function (c) {
      var o = el('option', { value: String(c.id) }, label ? label(c) : c.name);
      if (c.id === chosen) o.selected = true;
      sel.appendChild(o);
    });
    return sel;
  }

  function newRequestForm(region, L) {
    var reading = null; // { file, data, sug } once the AI has read the chosen file
    var readings = 0, sure = false, agreed = false; // which reading is the last one asked for; whether replacing typed details was agreed to
    var details = null; // the "Check the details" section, once shown

    var sec1 = el('section', { 'class': 'fund-block', 'aria-labelledby': 'new-file-title' });
    sec1.appendChild(el('h2', { id: 'new-file-title' }, 'The request file'));
    sec1.appendChild(el('p', { 'class': 'help' }, L.aiReady
      ? 'Choose the purpose and the date the request came in, attach the file, then let the AI read it. You check every detail before saving.'
      : 'Choose the purpose and the date the request came in, and attach the file. Then fill in the details from the letter.'));
    var f1 = el('form', { 'class': 'fields wide three', novalidate: '' });
    var purposeHelp = function (id) {
      var p = L.purposes.filter(function (x) { return x.id === id; })[0];
      if (!p) return 'Sets which documents the checklist asks for.';
      return p.checklist ? 'Its checklist asks for ' + p.checklist + (p.checklist === 1 ? ' document' : ' documents') + '; each starts as MISSING.' : 'This purpose has no checklist.';
    };
    var purpose = formField(f1, 'n-purpose', 'Fund purpose', choicesSelect(L.purposes, 'Choose…', null), purposeHelp(null));
    purpose.setAttribute('required', '');
    purpose.addEventListener('change', function () { purpose._help = purposeHelp(Number(purpose.value)); flag(purpose, ''); });
    state.day = L.today; // see today()
    var date = formField(f1, 'n-date', 'Date received', el('input', { type: 'date', required: '', max: L.today }), 'Today, unless the request came in earlier.');
    date.defaultValue = date.value = L.today;
    date.addEventListener('focus', function () { date.max = today(); }); // the page may have been open since yesterday (D-192)
    ['input', 'change'].forEach(function (t) { date.addEventListener(t, function () { if (date.getAttribute('aria-invalid') === 'true') flag(date, ''); }); });
    var file = formField(f1, 'n-file', 'Request file', el('input', { type: 'file', required: '', accept: '.pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg' }),
      'PDF, PNG or JPG, up to 50 MB. It is stored with the request’s number, for example ' + L.today.slice(0, 4) + '-0012_REQUEST_01.pdf.');
    var msg1 = el('p', { 'class': 'help', role: 'status' });
    var acts1 = el('div', { 'class': 'actions' });
    var readBtn = null;
    if (L.aiReady) {
      readBtn = el('button', { type: 'submit', 'class': 'btn primary' }, 'Read with AI');
      acts1.appendChild(readBtn);
    }
    var hand = el('button', { type: 'button', 'class': 'btn' + (L.aiReady ? '' : ' primary') }, L.aiReady ? 'Fill in by hand' : 'Fill in the details');
    acts1.appendChild(hand);
    f1.appendChild(acts1);
    f1.appendChild(msg1);
    if (!L.aiReady) f1.appendChild(el('p', { 'class': 'help' }, 'AI reading switches on once the AI key is added. Until then, the details are typed from the letter.'));
    sec1.appendChild(f1);
    region.appendChild(sec1);
    var forms = shortForms(region); // under the purpose, where DBA and OKB have to be told apart
    if (forms) f1.insertBefore(forms, acts1);

    function checkFile() {
      var picked = file.files && file.files[0], kind = fileKind(picked);
      return (!picked && flag(file, 'Attach the request file.')) ||
        (!UPLOAD_TYPES[kind] && flag(file, 'Attach a PDF, PNG or JPG file.')) ||
        (picked.size > UPLOAD_MAX && flag(file, UPLOAD_TOO_BIG)) ||
        (!picked.size && flag(file, 'This file is empty.')) || null;
    }
    function show(sug) {
      var next = detailsBlock(L, sug, { purpose: purpose, date: date, file: file, checkFile: checkFile, reading: function () { return reading; } });
      // The details open under the first step, and the page rides along as they do (D-189).
      FWMotion.fold([], function () {
        if (details) region.replaceChild(next, details); else region.appendChild(next);
        details = next;
        hand.hidden = true; // the details are open now; reading again (or a new file) refills them
        acts1.hidden = !readBtn;
      }, { host: region, fresh: function () { return [{ n: next }]; }, top: function () {
        var left = !purpose.value ? purpose : !(file.files && file.files[0]) ? file : null; // a box above that is still empty stays in view
        return (left ? $('label[for="' + left.id + '"]', f1) : next).getBoundingClientRect().top;
      } });
      var h = $('h2', details); h.setAttribute('tabindex', '-1'); focusStill(h);
    }
    // A different file after a reading: the reading no longer belongs to it.
    file.addEventListener('change', function () {
      flag(file, '');
      if (details && details._preview) details._preview(); // D-126: show the new file
      if (reading && details) {
        reading = null;
        var note = $('[data-ai-note]', details);
        if (note) { note.className = 'notice warn'; note.textContent = 'You picked another file, so the AI’s reading no longer matches it. Read it again, or check the details yourself.'; }
        if (details._dropReading) details._dropReading();
      }
    });
    f1.addEventListener('submit', function (e) {
      e.preventDefault();
      if (!readBtn) return;
      msg1.textContent = ''; msg1.classList.remove('error');
      var bad = checkFile();
      if (bad) { bad.focus(); return; }
      // D-192: reading fills the details in again, so what the person typed or corrected there is asked about first.
      if (details && $('[data-typed]', details) && !sure) {
        sure = true;
        readBtn.textContent = 'Read it and replace the details';
        msg1.textContent = 'You already filled in or corrected details below. Reading the file replaces them. Press the button again to go on, or leave it to keep them.';
        return;
      }
      agreed = sure; sure = false;
      var picked = file.files[0], asked = ++readings;
      readBtn.textContent = 'Read with AI';
      var bar = FWMotion.progress(readBtn, 'Sending…');
      sendFile(picked, fileKind(picked), function (share) { bar.share(share, 'Sending'); }).then(function (sent) {
        bar.wait('Reading…');
        msg1.textContent = 'The AI is reading the file. This can take up to a minute. You can switch to another tab meanwhile: this tab\'s title shows \u2713 Done when it is ready.';
        return call('readRequest', { file: sent }).then(function (sug) {
          if (file.files[0] !== picked) { // the file was changed while it was being read (D-192: said, not left waiting)
            if (asked === readings) msg1.textContent = 'You picked another file while the AI was reading ' + picked.name + ', so that reading is not used. Press Read with AI to read ' + (file.files[0] ? file.files[0].name : 'the new file') + '.';
            return;
          }
          if (details && $('[data-typed]', details) && !agreed) { // typed while the AI was reading: neither one clears the other
            msg1.textContent = 'The AI has read the file, but you filled in details meanwhile. They stay as you typed them. ';
            var use = msg1.appendChild(el('button', { type: 'button', 'class': 'linkish' }, 'Use the AI’s reading instead'));
            use.addEventListener('click', function () { reading = { file: picked, sug: sug }; msg1.textContent = ''; show(sug); });
            return;
          }
          reading = { file: picked, sug: sug };
          msg1.textContent = '';
          show(sug);
        });
      }).then(function () { bar.reset(); }, function (err) {
        forgetSent(picked, err);
        bar.fail();
        if (file.files[0] !== picked) { msg1.textContent = 'You picked another file while the AI was reading. Press Read with AI to read it.'; return; }
        tell(msg1, err);
        msg1.setAttribute('tabindex', '-1'); msg1.focus();
      });
    });
    hand.addEventListener('click', function () {
      reading = null;
      show({ fromAi: false, project: { id: null, title: '' }, officeId: null, place: { path: [], id: null, said: '' }, levels: [L.regions],
        equipment: [], unknownDpcn: [], requestTotal: null, notes: '' });
    });
  }

  function detailsBlock(L, sug, step1) {
    var sec = el('section', { 'class': 'fund-block', 'aria-labelledby': 'new-check-title' });
    sec.appendChild(el('h2', { id: 'new-check-title' }, 'Check the details'));
    if (sug.fromAi) {
      var note = el('div', { 'class': 'notice', 'data-ai-note': '' });
      note.appendChild(el('p', {}, 'The AI filled these in from the file. Check each one against the letter before saving.'));
      if (sug.notes) note.appendChild(el('p', {}, 'The AI noted: ' + sug.notes));
      sec.appendChild(note);
    } else sec.appendChild(el('p', { 'class': 'help' }, 'Fill these in from the letter. Everything you type is kept in capitals.'));
    var form = el('form', { 'class': 'fields wide details', novalidate: '' });

    // --- project: one already in the list, or a new one ---
    var fsP = el('fieldset', { 'class': 'pair' });
    fsP.appendChild(el('legend', {}, 'Project'));
    function radio(value, title, text, disabled) {
      var lab = el('label', { 'class': 'choice' });
      var r = el('input', { type: 'radio', name: 'n-project', value: value });
      if (disabled) r.disabled = true;
      lab.appendChild(r); lab.appendChild(el('b', {}, title)); lab.appendChild(el('span', {}, text));
      fsP.appendChild(lab);
      return r;
    }
    var n = L.projects.length;
    var rOld = radio('old', 'A project already in the list', n ? fmt(n) + (n === 1 ? ' project so far.' : ' projects so far.') : 'There are no projects yet.', !n);
    var rNew = radio('new', 'A new project', 'Saved together with this request.');
    form.appendChild(fsP);

    var oldBox = el('div', { 'class': 'sub-fields' });
    var offName = {};
    L.offices.forEach(function (o) { offName[o.id] = o.name; });
    var projSel = formField(oldBox, 'n-project-id', 'Project', choicesSelect(L.projects, 'Choose…', sug.project.id, projectLine), '');
    function projHelp() {
      var p = L.projects.filter(function (x) { return String(x.id) === projSel.value; })[0];
      projSel._help = (p && [offName[p.officeId], p.place].filter(Boolean).join(' · ')) || 'The office and the place come with the project.';
      flag(projSel, '');
    }
    projSel.addEventListener('change', projHelp);
    form.appendChild(oldBox);

    var newBox = el('div', { 'class': 'sub-fields pair' });
    var title = formField(newBox, 'n-title', 'Project title', el('textarea', { 'class': 'caps one-line', autocomplete: 'off', maxlength: '200', rows: '1' }), 'The name only, for example DREDGING OF ANGAT RIVER. The place goes under Work site.');
    title.value = sug.project.id ? '' : String(sug.project.title || '');
    // The whole name is seen while it is checked (D-198); it is one line of text all the same, so Enter saves as in the other boxes.
    title.addEventListener('input', function () { if (/[\r\n]/.test(title.value)) title.value = title.value.replace(/\s*[\r\n]+\s*/g, ' '); grow(title); });
    title.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); if (form.requestSubmit) form.requestSubmit(); } });
    setTimeout(function () { grow(title); }, 0);
    var office = el('select');
    office.appendChild(el('option', { value: '' }, 'Choose…'));
    var groups = {}, order = [];
    L.offices.forEach(function (o) {
      if (!groups[o.region]) { groups[o.region] = el('optgroup', { label: regionLabel(o.region) || 'Other offices' }); order.push(o.region); }
      var opt = el('option', { value: String(o.id) }, o.name);
      if (o.id === sug.officeId) opt.selected = true;
      groups[o.region].appendChild(opt);
    });
    order.forEach(function (r) { office.appendChild(groups[r]); });
    formField(newBox, 'n-office', 'Office that sent it', office, 'From the letterhead or the signatory’s office.');

    // the work site, one level at a time (LOCATION_REF is far too long to load at once)
    var fsW = el('fieldset', { 'class': 'place-pick', 'aria-describedby': 'n-place-h' });
    fsW.appendChild(el('legend', {}, 'Work site'));
    var grid = el('div', { 'class': 'place-grid' });
    var sels = [], items = [[], [], [], []], cache = {};
    PLACE_LEVELS.forEach(function (name, d) {
      var f = el('div', { 'class': 'field' });
      f.appendChild(el('label', { 'for': 'n-place-' + d }, name));
      var sel = el('select', { id: 'n-place-' + d, 'aria-describedby': 'n-place-h' });
      sel.appendChild(el('option', { value: '' }, d ? 'Leave as N/A' : 'Choose…'));
      sel.disabled = d > 0;
      f.appendChild(sel); grid.appendChild(f); sels.push(sel);
      sel.addEventListener('change', function () { onLevel(d); });
    });
    fsW.appendChild(grid);
    var placeHelp = el('p', { 'class': 'help', id: 'n-place-h' });
    fsW.appendChild(placeHelp);
    // D-119: names in the letter that are not written as in the official list, and what they were matched to.
    var checks = sug.fromAi && sug.place && Array.isArray(sug.place.checks) ? sug.place.checks : [];
    var asides = sug.fromAi && sug.place && Array.isArray(sug.place.tell) ? sug.place.tell : []; // D-198: whole sentences about the name and the place
    if (checks.length || asides.length) {
      var checkBox = el('div', { 'class': 'notice warn place-checks', id: 'n-place-c' });
      checks.forEach(function (c) {
        var said = 'The file writes the ' + c.level + ' as "' + c.said + '"';
        var line = c.how === 'spelling' ? said + '. Its official name is ' + c.official + '.'
          : c.how === 'lookup' ? said + '. The AI looked up its official name: ' + c.official + '. Check that this is the right place.'
          : said + ', but no ' + c.level + (c.within ? ' of ' + c.within : '') + ' in the official list matches it, so it is left as N/A. Pick it in the list above if you know which one it is.';
        checkBox.appendChild(el('p', {}, line));
      });
      asides.forEach(function (x) { checkBox.appendChild(el('p', {}, String(x))); });
      fsW.appendChild(checkBox);
      sels.forEach(function (s) { s.setAttribute('aria-describedby', 'n-place-h n-place-c'); });
    }
    newBox.appendChild(fsW);
    form.appendChild(newBox);

    function pathNow() {
      var p = [];
      for (var d = 0; d < 4 && sels[d].value; d++) p.push(sels[d].value);
      return p;
    }
    // The same rule as the server: stopping at a level uses its own row; N/A borrows the level above.
    function placeIdNow(p) {
      var id = null;
      for (var d = 0; d < p.length; d++) {
        var it = items[d].filter(function (x) { return x.name === p[d]; })[0];
        if (!it) return null;
        if (it.id !== null) id = it.id; else if (d === 0 || it.name !== 'N/A') id = null;
      }
      return id;
    }
    function placeText(p) {
      var parts = p.slice(1).filter(function (x) { return x !== 'N/A'; }).reverse();
      if (p.length) parts.push(regionLabel(p[0]));
      return parts.join(', ');
    }
    function fill(d, list, chosen) {
      var sel = sels[d];
      sel.textContent = '';
      sel.appendChild(el('option', { value: '' }, d ? 'Leave as N/A' : 'Choose…'));
      list.forEach(function (it) {
        var o = el('option', { value: it.name }, d ? it.name : regionLabel(it.name));
        if (it.name === chosen) o.selected = true;
        sel.appendChild(o);
      });
      items[d] = list;
      // NCR has no provinces: its only choice is N/A, so it is picked for you and the next level opens.
      var onlyNA = d > 0 && list.length === 1 && list[0].name === 'N/A';
      if (onlyNA) sel.value = 'N/A';
      sel.disabled = !list.length || onlyNA;
      clearBelow(d);
      return onlyNA;
    }
    function clearBelow(d) {
      for (var k = d + 1; k < 4; k++) {
        sels[k].textContent = ''; sels[k].appendChild(el('option', { value: '' }, 'Leave as N/A'));
        sels[k].disabled = true; items[k] = [];
      }
    }
    function load(d, p, chosen) {
      var key = p.join('|');
      var sel = sels[d];
      sel.disabled = true; sel.textContent = ''; sel.appendChild(el('option', { value: '' }, 'Loading…'));
      var got = cache[key] ? Promise.resolve(cache[key]) : call('places', p).then(function (r) { cache[key] = r.items; return r.items; });
      return got.then(function (list) {
        if (pathNow().slice(0, d).join('|') !== key) return; // the person picked something else meanwhile
        if (fill(d, list, chosen) && d < 3) { var it = list[0]; if (it.more) return load(d + 1, p.concat(['N/A'])); }
        showPlace();
      }, function (err) {
        fill(d, [], '');
        placeHelp.className = 'help error';
        if (isAuthError(err)) { signInHere(placeHelp, err, { why: 'this list could not be loaded', then: 'pick the level above once more' }); return; }
        placeHelp.textContent = 'Could not load the ' + PLACE_LEVELS[d].toLowerCase() + ' list: ' + niceError(err) + ' Pick the level above again to retry.';
      });
    }
    function onLevel(d) {
      sels.forEach(function (s) { s.removeAttribute('aria-invalid'); });
      var p = pathNow();
      var picked = sels[d].value ? items[d].filter(function (x) { return x.name === sels[d].value; })[0] : null;
      clearBelow(d);
      if (picked && picked.more && d < 3 && p.length === d + 1) load(d + 1, p);
      showPlace();
    }
    function showPlace() {
      var p = pathNow();
      placeHelp.className = 'help';
      var said = sug.fromAi && sug.place.said ? 'The file names: ' + sug.place.said + '. ' : '';
      if (!p.length) { placeHelp.textContent = said + 'Pick the region, then go as deep as the letter says.'; return; }
      var id = placeIdNow(p);
      if (id === null && p.length < 4) {
        placeHelp.textContent = said + 'Pick a ' + PLACE_LEVELS[p.length].toLowerCase() + ': ' + p[p.length - 1] + ' has no entry of its own.';
        placeHelp.classList.add('error');
      } else placeHelp.textContent = said + 'Saved as ' + placeText(p) + '.';
    }
    // Start from the AI's reading (each level already filled), or from the regions alone.
    var levels = sug.levels || [L.regions];
    levels.forEach(function (list, d) {
      cache[sug.place.path.slice(0, d).join('|')] = list;
      var onlyNA = fill(d, list, sug.place.path[d]);
      // The reading stopped on a level whose only choice is N/A (NCR): open the level below it.
      if (onlyNA && d === levels.length - 1 && d < 3 && list[0].more) load(d + 1, sug.place.path.slice(0, d).concat(['N/A']));
    });
    showPlace();

    // --- equipment ---
    var eqField = el('div', { 'class': 'field' });
    eqField.appendChild(el('label', { 'for': 'n-dpcn' }, 'Equipment (DPCN)'));
    var addRow = el('div', { 'class': 'eq-add' });
    var dpcn = el('input', { id: 'n-dpcn', 'class': 'caps', autocomplete: 'off', maxlength: '30', list: 'n-dpcn-list', 'aria-describedby': 'n-dpcn-h' });
    var dl = el('datalist', { id: 'n-dpcn-list' });
    L.equipment.forEach(function (e) { dl.appendChild(el('option', { value: e.dpcn })); });
    var addBtn = el('button', { type: 'button', 'class': 'btn' }, 'Add');
    addRow.appendChild(dpcn); addRow.appendChild(addBtn); addRow.appendChild(dl);
    eqField.appendChild(addRow);
    var last = form.appendChild(el('div', { 'class': 'pair' })); // the units on the left, the amount on the right
    last.appendChild(eqField);
    var eqHelp = el('p', { 'class': 'help', id: 'n-dpcn-h' }, 'The DPCN is the unit’s DPWH Property Code Number, such as F16-60. Type it and press Add, for every unit the request names.');
    dpcn._help = eqHelp.textContent; dpcn._h = eqHelp;
    eqField.appendChild(eqHelp);
    var chosen = [];
    var eqList = el('ul', { 'class': 'chip-list', 'aria-label': 'Equipment added' });
    eqField.appendChild(eqList);
    var unitOf = dpcnFinder(L.equipment);
    function drawEquipment() {
      eqList.textContent = '';
      chosen.forEach(function (e, i) {
        var li = el('li', { 'class': 'chip' }, e.dpcn);
        var x = el('button', { type: 'button', 'class': 'chip-x', 'aria-label': 'Remove ' + e.dpcn }, '×');
        x.addEventListener('click', function () { chosen.splice(i, 1); drawEquipment(); dpcn.focus(); });
        li.appendChild(x); eqList.appendChild(li);
      });
      eqList.hidden = !chosen.length;
    }
    function addEquipment() {
      var k = dpcnKey(dpcn.value);
      if (!k) return flag(dpcn, 'Type a DPCN first, such as F16-60.');
      var e = unitOf(dpcn.value);
      if (!e) return flag(dpcn, k + ' is not in the equipment list. Check the number, or ask an admin to add it.');
      if (chosen.some(function (c) { return c.id === e.id; })) return flag(dpcn, e.dpcn + ' is already added.');
      chosen.push(e); drawEquipment(); dpcn.value = ''; flag(dpcn, ''); dpcn.focus();
      return null;
    }
    addBtn.addEventListener('click', addEquipment);
    dpcn.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); addEquipment(); } });
    (sug.equipment || []).forEach(function (e) { if (unitOf(e.dpcn)) chosen.push(unitOf(e.dpcn)); });
    drawEquipment();
    var unknown = (sug.unknownDpcn || []).slice();
    var unk = el('div', { 'class': 'notice warn' });
    function drawUnknown() {
      unk.textContent = '';
      unk.hidden = !unknown.length;
      if (!unknown.length) return;
      unk.appendChild(el('p', {}, 'The file also names ' + (unknown.length === 1 ? 'a unit that is' : 'units that are') + ' not in the equipment list, so ' + (unknown.length === 1 ? 'it is' : 'they are') +
        ' not saved with the request. When you save, the admins get an email so they can add ' + (unknown.length === 1 ? 'it' : 'them') + '. Remove any the AI misread.'));
      var ul = el('ul', { 'class': 'chip-list', 'aria-label': 'Units not in the equipment list' });
      unknown.forEach(function (d, i) {
        var li = el('li', { 'class': 'chip wait' }, d);
        var x = el('button', { type: 'button', 'class': 'chip-x', 'aria-label': 'Do not report ' + d }, '×');
        x.addEventListener('click', function () { unknown.splice(i, 1); drawUnknown(); dpcn.focus(); });
        li.appendChild(x); ul.appendChild(li);
      });
      unk.appendChild(ul);
    }
    drawUnknown();
    form.appendChild(unk);
    sec._dropReading = function () { unknown.length = 0; drawUnknown(); };

    // --- amount (the fund source is chosen at evaluation, D-104) ---
    var total = formField(last, 'n-total', 'Amount requested in pesos', el('input', { inputmode: 'decimal', autocomplete: 'off', maxlength: '20' }), 'For example 4,612,500.00');
    total.addEventListener('input', function () { if (total.getAttribute('aria-invalid') === 'true') flag(total, ''); });
    // The amount as it will be saved, so a slip is seen before it counts (D-192).
    total.addEventListener('change', function () { var n = typedPesos(total.value); total._help = n > 0 ? 'Saved as ' + peso(n) + '.' : 'For example 4,612,500.00'; flag(total, total.value.trim() && !(n > 0) ? 'This amount cannot be read with certainty. ' + AMOUNT_HOW : ''); });
    if (sug.requestTotal !== null && sug.requestTotal !== undefined) total.value = String(sug.requestTotal);

    var msg = el('p', { 'class': 'help', role: 'status' });
    var acts = el('div', { 'class': 'actions' });
    var save = el('button', { type: 'submit', 'class': 'btn primary' }, 'Save the request');
    acts.appendChild(save);
    form.appendChild(acts);
    form.appendChild(msg);
    // D-126: the request file beside the details (on a phone, above them). Another file shows in its place.
    var pvSlot = el('div');
    function drawPreview() {
      dropPreviews();
      pvSlot.textContent = '';
      var picked = step1.file.files && step1.file.files[0];
      if (picked && UPLOAD_TYPES[fileKind(picked)]) pvSlot.appendChild(docPreview({ file: picked }, 'The request file, ' + picked.name));
      else pvSlot.appendChild(el('p', { 'class': 'help' }, 'Attach the request file above to see it here while you check the details.'));
    }
    drawPreview();
    sec._preview = drawPreview;
    sec.appendChild(withPreview(form, pvSlot));

    function pickProject() {
      oldBox.hidden = !rOld.checked; newBox.hidden = !rNew.checked;
    }
    if (sug.project.id && n) rOld.checked = true; else rNew.checked = true;
    [rOld, rNew].forEach(function (r) { r.addEventListener('change', function () { FWMotion.fold([oldBox, newBox], pickProject, { host: form, hold: fsP }); }); }); // one folds up while the other opens (D-189)
    pickProject(); projHelp();

    // Saving found a project with the same title (perhaps made after this page opened): choose it instead.
    // maybe: an earlier press got no answer, so that project may be the one of this very request (D-192).
    var unsure = false;
    function useProject(id, t, maybe, at) {
      var p = L.projects.filter(function (x) { return x.id === id; })[0];
      if (!p) {
        p = { id: id, title: t, officeId: null, place: at || '' };
        L.projects.unshift(p);
        projSel.insertBefore(el('option', { value: String(id) }, projectLine(p)), projSel.options[1] || null);
      }
      rOld.disabled = false; rOld.checked = true; pickProject();
      projSel.value = String(id); projHelp();
      var where = at || p.place, mine = placeText(pathNow()).toUpperCase(), other;
      if (!where || where === mine) other = 'If yours is another project, choose "A new project" and add what is different to its title.';
      else if (mine.slice(-where.length - 2) === ', ' + where) other = 'Its work site is only known as ' + siteText(where) + '. If yours is another project, choose "A new project" and add what is different to its title.';
      else other = 'Your letter says ' + siteText(mine) + '. If yours is at another place, choose "A new project" and pick that place as far as you know it.';
      flag(projSel, 'Project #' + id + ' already has this title' + (where ? ' at ' + siteText(where) : '') + ', so it is chosen here. ' + (maybe ? 'It may come from this same request: an earlier press of Save got no answer. Look in the list first, and save again only if the request is not there.' : 'Check it, then save again. ' + other));
      if (maybe) {
        msg.textContent = 'Is it saved already? ';
        msg.appendChild(el('a', { href: url('requests'), target: '_blank', rel: 'opener' }, 'Open the list of requests in a new tab'));
      }
      projSel.focus();
    }

    // D-195: a request with the same project, amount and date is already there. A question, never a wall.
    var sameSeen = [], sameBox = null, sameSlot = el('div');
    form.insertBefore(sameSlot, msg);
    function dropSame(then) {
      if (!sameBox) { if (then) then(); return; }
      FWMotion.fold(sameSlot, function () { sameSlot.textContent = ''; sameBox = null; if (then) then(); }, { leave: sameSlot, host: form });
    }
    function askSame(list, count) { // list: the newest three at most; count: how many there are
      var one = !(count > 1) && list.length === 1;
      sameBox = el('div', { 'class': 'notice warn same-ask', role: 'group', tabindex: '-1', 'aria-labelledby': 'same-t same-q' });
      sameBox.appendChild(el('p', { id: 'same-t', 'class': 'same-title' }, one ? 'Request #' + list[0].id + ' looks the same' : fmt(Math.max(count || 0, list.length)) + ' requests look the same' + (count > list.length ? '. ' + (list.length === 1 ? 'This is the newest' : 'These are the newest ' + fmt(list.length)) : '')));
      sameBox.appendChild(el('p', { id: 'same-q' }, (one ? 'It has' : 'They have') + (rNew.checked ? ' the same project name' : ' the same project') + ', the same amount and the same date received. Is yours a different letter?'));
      var ul = sameBox.appendChild(el('ul', { 'class': 'same-list' }));
      list.forEach(function (r) {
        var li = ul.appendChild(el('li'));
        li.appendChild(el('a', { href: url('fund', { id: r.id }), target: '_blank', rel: 'opener' }, 'Look at request #' + r.id + ' in a new tab'));
        var facts = [r.status, r.by || r.when ? 'logged' + (r.by ? ' by ' + r.by : '') + (r.when ? ' on ' + r.when : '') : ''].filter(Boolean).join(', ');
        if (facts) li.appendChild(el('span', { 'class': 'sub' }, facts));
      });
      if (count > list.length) {
        var pj = rNew.checked ? { title: titleText(title.value) } : L.projects.filter(function (p) { return p.id === Number(projSel.value); })[0];
        if (pj) sameBox.appendChild(el('p', {})).appendChild(el('a', { href: url('requests', { q: pj.title.slice(0, 60).trim() }), target: '_blank', rel: 'opener' }, 'See every request of this project in a new tab'));
      }
      var a = sameBox.appendChild(el('div', { 'class': 'actions' })); // neither one is coloured: both are right, for a different letter
      var no = el('button', { type: 'button', 'class': 'btn' }, 'Same letter: do not save'), yes = el('button', { type: 'button', 'class': 'btn' }, 'Different letter: save it');
      yes.addEventListener('click', function () { sameSeen = sameSeen.concat(list.map(function (r) { return r.id; })); focusStill(save); save.click(); });
      no.addEventListener('click', function () { dropSame(function () { msg.textContent = 'Not saved. What you filled in is still here.'; }); focusStill(save); });
      a.appendChild(no); a.appendChild(yes);
      FWMotion.fold(sameSlot, function () { sameSlot.textContent = ''; sameSlot.appendChild(sameBox); }, { host: form });
      focusStill(sameBox);
    }

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (save.disabled) return; // Enter in the title asks for a save too: not while one is on its way, nor after a half one
      dropSame();
      msg.textContent = ''; msg.classList.remove('error');
      [step1.purpose, step1.date, step1.file, projSel, title, office, total, dpcn].forEach(function (i) { flag(i, ''); });
      var pesos = typedPesos(total.value);
      var t = titleText(title.value);
      sels.forEach(function (s) { s.removeAttribute('aria-invalid'); });
      var p = pathNow();
      var bad = (!step1.purpose.value && flag(step1.purpose, 'Choose a fund purpose.')) ||
        (!/^\d{4}-\d\d-\d\d$/.test(step1.date.value) && flag(step1.date, 'Choose the date the request came in.')) ||
        (step1.date.value > today() && flag(step1.date, 'The date received cannot be in the future.')) ||
        step1.checkFile() ||
        (rOld.checked && !projSel.value && flag(projSel, 'Choose the project.')) ||
        (rNew.checked && titleProblem(t) && flag(title, titleProblem(t))) ||
        (rNew.checked && !office.value && flag(office, 'Choose the office that sent the request.')) ||
        null;
      if (!bad && rNew.checked && (!p.length || placeIdNow(p) === null)) {
        placeHelp.className = 'help error';
        placeHelp.textContent = p.length ? placeHelp.textContent : 'Pick the region of the work site.';
        var at = Math.min(p.length, 3);
        while (at > 0 && sels[at].disabled) at--;
        bad = sels[at]; bad.setAttribute('aria-invalid', 'true');
      }
      // A unit typed in the box but not added yet is added now (or its problem is shown).
      if (!bad && dpcn.value.trim()) bad = addEquipment();
      bad = bad || (!(pesos > 0) && flag(total, !total.value.trim() || pesos === 0 ? 'Type the amount in pesos, for example 4,612,500.00' : 'This amount cannot be read with certainty. ' + AMOUNT_HOW)) || null;
      if (bad) { bad.focus(); return; }
      var picked = step1.file.files[0], rd = step1.reading();
      // Asked before the file is sent, so nothing is stored for a letter that is already there. Not after a save without an answer:
      // that one is sent again as it was, and the back office knows whether it went through (D-127).
      var ask = !unsure, sending = false, bar = FWMotion.progress(save, ask ? 'Checking…' : 'Uploading…');
      var lookSame = function () {
        var q = { received: step1.date.value, requestTotal: String(pesos) };
        if (rOld.checked) q.projectId = Number(projSel.value); else { q.title = t; q.place = p; } // a new project of a known name too (D-198)
        return call('sameRequest', q).catch(function (e) {
          if (/unknown action/i.test(String(e && e.message))) return null; // a back office that does not know the question yet
          throw e;
        });
      };
      (ask ? lookSame() : Promise.resolve(null)).then(function (r) {
        var found = r && r.same ? r.same.filter(function (x) { return sameSeen.indexOf(x.id) < 0; }) : [];
        if (found.length) { var stop = new Error('same'); stop.same = found; stop.count = r.count; throw stop; }
        if (ask) bar.wait('Uploading…');
        return sendFile(picked, fileKind(picked), function (share) { bar.share(share, 'Uploading'); });
      }).then(function (sent) {
        if (sent.uploadId) bar.wait('Saving…'); // a small file travels inside the save itself
        sending = true;
        return call('saveRequest', {
          purposeId: Number(step1.purpose.value), received: step1.date.value, requestTotal: String(pesos),
          project: rOld.checked ? { id: Number(projSel.value) } : { title: t, officeId: Number(office.value), place: p },
          equipmentIds: chosen.map(function (c) { return c.id; }), unknownDpcn: unknown,
          fromAi: !!(rd && rd.file === picked), file: sent, sameOk: sameSeen
        });
      }).then(function (r) { return bar.done('Saved').then(function () { return r; }); }).then(function (r) {
        store('tab', DASH_KEY, null); store('tab', HOME_KEY, null); store('tab', LIST_KEY, null);
        store('tab', FLASH_KEY, 'Request #' + r.fundId + ' saved. The file is stored as ' + r.file + '.' +
          (!r.flagged || !r.flagged.length ? '' : r.adminsEmailed === false ? ' ' + r.flagged.join(', ') + ' is not in the equipment list, and no email could be sent today: please tell an admin.' : ' The admins were told about ' + r.flagged.join(', ') + '.'));
        goTo(url('fund', { id: r.fundId }));
      }).catch(function (err) {
        if (err.same) { bar.fail(); askSame(err.same, err.count); return; }
        forgetSent(picked, err);
        if (err.noAnswer && sending) unsure = true;
        var m = String((err && err.message) || err);
        bar.fail();
        var twin = /request (#[\d, #]+) already has this project, amount/.exec(m); // somebody saved the same letter a moment before
        if (twin) {
          var ids = twin[1].match(/\d+/g).map(function (n) { return { id: Number(n) }; });
          lookSame().then(function (r) { var now = r && r.same ? r.same.filter(function (x) { return sameSeen.indexOf(x.id) < 0; }) : []; askSame(now.length ? now : ids, now.length ? r.count : 0); }, function () { askSame(ids); });
          return;
        }
        if (/only partly saved/.test(m)) {
          save.textContent = 'Not saved'; save.disabled = true;
        } else {
          var same = /project #(\d+) already has this title(?: at (.+?)\. Choose it)?/.exec(m);
          if (same) { useProject(Number(same[1]), t, unsure, same[2]); return; }
        }
        tell(msg, err);
        msg.setAttribute('tabindex', '-1'); msg.focus();
      });
    });
    return sec;
  }

  function renderPage() {
    paintAccount();
    if (BOOT.page === 'home') renderHome();
    if (BOOT.page === 'signin') renderSignin();
    if (BOOT.page === 'request') renderRequest();
    if (BOOT.page === 'approvals') renderApprovals();
    if (BOOT.page === 'users') renderUsers();
    if (BOOT.page === 'requests') renderRequests();
    if (BOOT.page === 'fund') renderFund();
    if (BOOT.page === 'new') renderNew();
    if (BOOT.page === 'choices') renderChoices();
    if (BOOT.page === 'simulate') renderSimulate();
  }

  // ---------- many people at once (D-120): a drill on the TEST sheet, owner only ----------
  // Made-up people log requests and update them at the same moment, through the real
  // saving code. The back office checks the sheet afterwards, removes everything the
  // drill made, and keeps only a report in Drive. Not in the menu: the owner opens ?page=simulate.
  function renderSimulate() {
    var body = $('#simulate-body');
    var s = state.session;
    body.textContent = '';
    if (!s.signedIn) { var p = el('div', { 'class': 'panel' }); body.appendChild(p); signInPanel(p, 'Sign in with Google to run the drill.'); return; }
    if (s.role !== 'OWNER') { body.appendChild(el('p', { 'class': 'notice' }, 'Only the owner can run this drill. You are signed in as ' + roleLabel(s.role).toLowerCase() + '.')); return; }
    var form = el('form', { 'class': 'fields', novalidate: '' });
    form.appendChild(el('p', { 'class': 'notice warn' }, 'Ask everyone to stay off the site until the drill ends (about two minutes, plus about a minute per 1,000 made-up requests). Anything saved during the drill is removed with it.'));
    var f = el('div', { 'class': 'field' });
    f.appendChild(el('label', { 'for': 'sim-n' }, 'Made-up people'));
    var sel = el('select', { id: 'sim-n', 'aria-describedby': 'sim-n-h' });
    for (var i = 2; i <= 8; i++) sel.appendChild(el('option', i === 5 ? { value: String(i), selected: '' } : { value: String(i) }, String(i)));
    f.appendChild(sel);
    f.appendChild(el('p', { 'class': 'help', id: 'sim-n-h' }, 'Each one logs two requests, evaluates someone else\'s, moves one to RELEASED FROM FED and uploads a checklist document, all at the same moment as the others.'));
    form.appendChild(f);
    // D-123: run the drill on a sheet as full as a busy year, and time what people wait for when they read.
    var f2 = el('div', { 'class': 'field' });
    f2.appendChild(el('label', { 'for': 'sim-seed' }, 'Made-up requests already in the sheet'));
    var seedSel = el('select', { id: 'sim-seed', 'aria-describedby': 'sim-seed-h' });
    [[0, 'None'], [1000, '1,000'], [5000, '5,000'], [10000, '10,000']].forEach(function (o) {
      seedSel.appendChild(el('option', o[0] === 1000 ? { value: String(o[0]), selected: '' } : { value: String(o[0]) }, o[1]));
    });
    f2.appendChild(seedSel);
    f2.appendChild(el('p', { 'class': 'help', id: 'sim-seed-h' }, 'Added before the drill starts, with their checklists, evaluations and allotments (the first 1,000 also with their full change log), so the drill runs on a full sheet. The dashboard, the list and a request page are timed while the sheet is quiet and again while everyone saves. About a minute per 1,000. Removed with everything else.'));
    form.appendChild(f2);
    var go = el('button', { type: 'submit', 'class': 'btn primary' }, 'Run the drill');
    form.appendChild(go);
    body.appendChild(form);
    var out = el('div', { 'aria-live': 'polite', 'class': 'sim-out' });
    body.appendChild(out);
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (go.getAttribute('aria-busy') === 'true') return;
      var bar = FWMotion.progress(go, 'Running…');
      sel.disabled = true; seedSel.disabled = true;
      runDrill(Number(sel.value), Number(seedSel.value), out).then(function () { bar.reset(); sel.disabled = false; seedSel.disabled = false; });
    });
  }

  function runDrill(n, seedN, out) {
    out.textContent = '';
    var steps = el('ol', { 'class': 'sim-steps' });
    out.appendChild(el('h2', {}, 'Progress'));
    out.appendChild(steps);
    var tally = [], reads = [];
    function line(text) { var li = el('li', {}, text); steps.appendChild(li); return li; }
    // run every call at once and count what came back
    function phase(label, jobs) {
      var li = line(label + ': ' + jobs.length + ' at the same moment…');
      var t = { label: label, ok: 0, fail: 0, avg: 0, max: 0, wait: 0, line: 0, errors: [] }, total = 0, timed = 0, waited = 0, turns = 0;
      tally.push(t);
      return Promise.all(jobs.map(function (j) {
        return call('simStep', j).then(function (r) {
          total += r.ms; timed++; t.max = Math.max(t.max, r.ms);
          // D-124: how long it waited for others and how long its own turn took
          if (typeof r.wait === 'number') { waited += r.wait; turns += r.line || 0; }
          if (r.ok) t.ok++; else { t.fail++; if (t.errors.indexOf(r.error) < 0) t.errors.push(r.error); }
          return r;
        }, function (err) { t.fail++; var m = niceError(err); if (t.errors.indexOf(m) < 0) t.errors.push(m); return { ok: false, error: m }; });
      })).then(function (res) {
        t.avg = timed ? Math.round(total / timed) : 0;
        t.wait = timed ? Math.round(waited / timed) : 0;
        t.line = timed ? Math.round(turns / timed) : 0;
        li.textContent = label + ': ' + t.ok + ' saved, ' + t.fail + ' refused or failed' + (timed ? ', ' + (t.avg / 1000).toFixed(1) + ' s on average' : '') +
          (t.line ? ' (' + (t.wait / 1000).toFixed(1) + ' s waiting in line, ' + (t.line / 1000).toFixed(1) + ' s for its own turn)' : '') + '.';
        return res;
      });
    }
    // Made-up requests go in 250 at a time, so no single call runs long.
    function seed(added) {
      if (added >= seedN) return Promise.resolve();
      var li = seed.li || (seed.li = line('Adding ' + fmt(seedN) + ' made-up requests…'));
      return call('simSeed', { runId: run.runId, count: Math.min(250, seedN - added) }).then(function (r) {
        li.textContent = r.total >= seedN ? 'Added ' + fmt(r.total) + ' made-up requests.' : 'Adding made-up requests: ' + fmt(r.total) + ' of ' + fmt(seedN) + '…';
        return seed(r.total);
      });
    }
    function timeReads(label) {
      var li = line('Timing the pages people read (' + label + ')…');
      return call('simStep', { runId: run.runId, op: 'read' }).then(function (r) {
        reads.push({ label: label, rows: r.rows });
        var slow = r.rows.filter(function (x) { return !x.ok; }).length;
        var judged = r.rows.filter(function (x) { return x.judgedAt; }).length; // D-129
        li.textContent = 'Timed the pages people read (' + label + '): ' + (slow ? slow + ' slower than the target.' : 'all within their targets.') +
          (judged ? ' ' + judged + (judged === 1 ? ' was' : ' were') + ' judged as right after a save, because a save landed just before.' : '');
      }, function (err) { li.textContent = 'Could not time the pages (' + label + '): ' + niceError(err); });
    }
    var run = null;
    var started = line('Adding ' + n + ' made-up people…');
    return call('simStart', { users: n }).then(function (r) {
      run = r;
      started.textContent = 'Added ' + r.users.length + ' made-up people (SIM USER 1 to ' + r.users.length + ').';
      return seed(0);
    }).then(function () {
      return timeReads('quiet sheet, nobody saving');
    }).then(function () {
      var jobs = [];
      run.users.forEach(function (u) { [1, 2].forEach(function (k) { jobs.push({ runId: run.runId, user: u.n, op: 'new', n: k }); }); });
      // While everyone saves, someone reads: the time a reader waits on a busy day.
      return Promise.all([phase('Log a request', jobs), timeReads('while ' + jobs.length + ' requests are saved')]).then(function (both) { return both[0]; });
    }).then(function (res) {
      var mine = {};
      res.forEach(function (x, i) { var u = Math.floor(i / 2) + 1; mine[u] = mine[u] || []; if (x.ok) mine[u].push(x.result.fundId); });
      var next = function (u) { return u % n + 1; };
      var first = function (u) { return (mine[u] || [])[0]; };
      var second = function (u) { return (mine[u] || [])[1]; };
      var ev = [];
      for (var u = 1; u <= n; u++) if (first(next(u))) ev.push({ runId: run.runId, user: u, op: 'evaluate', fundId: first(next(u)) });
      if (first(1)) ev.push({ runId: run.runId, user: 2, op: 'evaluate', fundId: first(1) }); // two people on the same request
      return phase('Evaluate someone else\'s request (two on the same one)', ev).then(function () {
        var st = [];
        for (var u2 = 1; u2 <= n; u2++) if (first(next(u2))) st.push({ runId: run.runId, user: u2, op: 'status', fundId: first(next(u2)) });
        return phase('Ask an admin to send it back (a status change waits for approval)', st);
      }).then(function () {
        var ck = [];
        for (var u3 = 1; u3 <= n; u3++) if (second(u3)) ck.push({ runId: run.runId, user: u3, op: 'checklist', fundId: second(u3) });
        if (second(1)) ck.push({ runId: run.runId, user: 2, op: 'checklist', fundId: second(1) }); // the same item twice at once
        return phase('Upload a checklist document (two on the same item)', ck);
      });
    }).then(function () { return finish(); }, function (err) {
      line('The drill stopped: ' + niceError(err));
      if (!run && /already running/.test(String(err && err.message))) {
        // the page that started the last drill was closed before it finished
        var again = el('button', { type: 'button', 'class': 'btn' }, 'Clean up the unfinished drill');
        out.appendChild(again);
        again.addEventListener('click', function () { again.disabled = true; run = { runId: 'last' }; finish().then(function () { if (again.parentNode) again.parentNode.removeChild(again); }); });
        return null;
      }
      return run ? finish() : null;
    });
    function finish() {
      var li = line('Checking the sheet and removing everything the drill made…');
      return call('simFinish', { runId: run.runId, tally: tally, reads: reads }).then(function (r) {
        li.textContent = 'Checked the sheet and removed everything the drill made.';
        var bad = r.checks.filter(function (c) { return !c.ok; }).length + (r.after.ok ? 0 : 1);
        out.appendChild(el('h2', {}, 'Result'));
        out.appendChild(el('p', { 'class': 'notice ' + (bad ? 'error' : 'ok') }, bad
          ? bad + (bad === 1 ? ' check failed' : ' checks failed') + '. The report lists which ones.'
          : 'Every check passed, and the sheet is back to how it was before the drill.'));
        var ul = el('ul', { 'class': 'sim-checks' });
        r.checks.concat([{ name: 'Every tab is back to its size before the drill', ok: r.after.ok, note: r.after.note }]).forEach(function (c) {
          ul.appendChild(el('li', { 'class': c.ok ? 'ok' : 'bad' }, (c.ok ? 'Passed: ' : 'Failed: ') + c.name + (c.note ? ' (' + c.note + ')' : '')));
        });
        out.appendChild(ul);
        if (reads.length) out.appendChild(readsTable(reads));
        if (r.report && r.report.url) {
          var rp = el('p');
          rp.appendChild(el('a', { href: r.report.url, target: '_blank', rel: 'noopener' }, 'Open the report in Drive'));
          rp.appendChild(document.createTextNode(' (' + r.report.name + ')'));
          out.appendChild(rp);
        }
      }, function (err) {
        li.textContent = 'Could not finish the clean-up: ' + niceError(err) + ' Start the drill again later: it sweeps away an unfinished run first.';
      });
    }
  }

  // The reading times of a drill (D-123), one row per page and moment.
  function readsTable(reads) {
    var wrap = el('div');
    wrap.appendChild(el('h2', {}, 'Reading times'));
    var t = el('table', { 'class': 'ledger list' });
    t.appendChild(el('caption', { 'class': 'visually-hidden' }, 'How long each page took to read, against its target'));
    var head = el('tr');
    ['Page', 'When', 'Time', 'Target', 'Result'].forEach(function (c, i) { head.appendChild(el('th', i === 2 || i === 3 ? { scope: 'col', 'class': 'num' } : { scope: 'col' }, c)); });
    var thead = el('thead'); thead.appendChild(head); t.appendChild(thead);
    var tbody = el('tbody');
    reads.forEach(function (set) {
      (set.rows || []).forEach(function (x) {
        var tr = el('tr');
        var a = cell('Page'); a.v.textContent = x.name + (x.note ? ' (' + x.note + ')' : ''); tr.appendChild(a.td);
        var b = cell('When'); b.v.textContent = set.label; tr.appendChild(b.td);
        var c = cell('Time', 'num'); c.v.textContent = (x.ms / 1000).toFixed(2) + ' s'; tr.appendChild(c.td);
        var d = cell('Target', 'num'); d.v.textContent = 'under ' + (x.target / 1000).toFixed(1) + ' s'; tr.appendChild(d.td);
        if (x.judgedAt) d.v.appendChild(el('span', { 'class': 'sub' }, 'judged as right after a save: under ' + (x.judgedAt / 1000).toFixed(1) + ' s (a save landed just before)'));
        var e = cell('Result'); e.v.appendChild(el('span', { 'class': 'chip ' + (x.ok ? 'ok' : 'no') }, x.ok ? 'Within target' : 'Slower')); tr.appendChild(e.td);
        tbody.appendChild(tr);
      });
    });
    t.appendChild(tbody);
    wrap.appendChild(t);
    return wrap;
  }

  var GUEST = { signedIn: false, role: 'GUEST', email: '', userId: null, pending: null, inactive: false };
  // Only the parts that change what the page shows. Comparing these (and not
  // the whole answer) stops a needless second drawing of the page (D-069).
  function sameRights(a, b) {
    if (!a || !b) return false;
    return ['signedIn', 'role', 'email', 'userId', 'inactive'].every(function (k) { return (a[k] || null) === (b[k] || null); }) &&
      JSON.stringify([a.pending || null, a.denied || null]) === JSON.stringify([b.pending || null, b.denied || null]);
  }

  function start() {
    var cached = null;
    if (!token()) cached = GUEST;
    else { try { cached = JSON.parse(store('tab', SESSION_KEY) || 'null'); } catch (e) {} }
    // The eagle welcomes each new browser tab once (D-069); later pages open at once.
    var splash = null;
    if (!store('tab', HELLO_KEY) && window.FWLoader && FWLoader.splash) {
      store('tab', HELLO_KEY, '1');
      splash = FWLoader.splash('Floating Equipment Division');
    }
    // Came here from a panel, menu item or link: that page's loading screen is already
    // up (D-099); it is handled like the welcome screen and opens when the page is ready.
    if (!splash && window.FWLoader && FWLoader.arrival) splash = FWLoader.arrival();
    // Pages that load their own data wait for the fresh session, so they never act on stale rights.
    var waits = ['home', 'users', 'approvals', 'request', 'requests', 'fund', 'new', 'choices', 'simulate'].indexOf(BOOT.page) >= 0;
    // A saved sign-in from this tab is shown at once; the server still checks rights on every call,
    // and the page redraws only if the fresh check changes what you may see (D-065).
    // No page in the address: a known sign-in opens its own landing page straight away.
    if (BOOT.auto && cached) showPage(landing(cached));
    if (cached) { state.session = cached; paintAccount(); renderPage(); waits = false; }
    if (waits) {
      var wb = $('#' + BOOT.page + '-body');
      // D-120: one cover for the sign-in check and the page's own loading, never two screens in a row
      if (!splash && wb && !wb.firstChild && window.FWLoader && FWLoader.hold) splash = FWLoader.hold(BOOT.page);
      else if (!splash && wb && !wb.firstChild) state.sessLoader = loaderIn(wb, 'Checking your sign-in');
    }
    if (BOOT.clientId && BOOT.page === 'signin') loadGsi(); // fetch the Google button script early

    var dash = BOOT.page === 'dashboard' ? loadDashboard() : null;
    var sess = call('session').then(function (s) {
      if (s.clientId && s.clientId !== BOOT.clientId) { BOOT.clientId = s.clientId; store('browser', CLIENT_KEY, s.clientId); }
      delete s.clientId;
      gotClientId();
      if (token() && !s.signedIn) setToken(''); // expired or refused: back to guest
      // A tab still holding a Google token from just before D-127 gets a site pass now.
      if (s.siteToken) { var keep = store('tab', SESSION_KEY); setToken(s.siteToken); if (keep) store('tab', SESSION_KEY, keep); }
      delete s.siteToken;
      var changed = !sameRights(s, cached);
      state.session = s;
      if (!isMember(s)) { // no longer staff: what this tab remembered as staff goes at once, not when the next answer comes (D-181)
        [DASH_KEY, HOME_KEY, LIST_KEY].forEach(function (k) { store('tab', k, null); });
        if (BOOT.page === 'dashboard' && state.dashStaff) { state.dashStaff = false; dashboardLoading(); }
      }
      // No page in the address and the fresh check points somewhere else: switch there (no reload).
      if (BOOT.auto && landing(s) !== BOOT.page) {
        showPage(landing(s)); changed = true;
        if (BOOT.page === 'dashboard') loadDashboard().then(function (d) { if (d) renderDashboard(d); }, function () {});
      }
      if (s.signedIn) store('tab', SESSION_KEY, JSON.stringify(s));
      if (isMember(s) && BOOT.page !== 'requests') prefetchRequests();
      if (splash) splash.step(0.5, 'Checking your sign-in');
      var sl = state.sessLoader; state.sessLoader = null;
      if (sl) return sl.done().then(function () { renderPage(); return s; });
      if (changed || waits) renderPage();
      return s;
    });
    sess.catch(function (e) {
      if (state.sessLoader) { state.sessLoader.stop(); state.sessLoader = null; }
      var main = $('[data-page="' + BOOT.page + '"]');
      if ($('.start-error', main)) return;
      var note = el('div', { 'class': 'notice error start-error', role: 'alert' });
      note.appendChild(el('p', {}, 'The site could not start. ' + sentence(e)));
      var slot = BOOT.page === 'signin' ? $('[data-signin-panel]') : null; // on the welcome page, where the button would be
      var acts = note.appendChild(el('div', { 'class': 'actions' })), more = acts.appendChild(el('button', { type: 'button', 'class': 'btn' }, 'Try again'));
      more.addEventListener('click', function () { location.reload(); });
      var empty = !slot && $('[data-gsi]', main); // a sign-in that has no button yet is no way on
      if (empty) (empty.closest('.panel') || empty).remove();
      if (slot) slot.appendChild(note); else main.appendChild(note);
    });
    var settled = [sess];
    if (dash) {
      sess.then(function () { if (state.dashLoader) state.dashLoader.step(0.45, 'Counting funding requests'); }, function () {});
      var drawn = Promise.all([sess, dash]).then(function (r) {
        var ld = state.dashLoader; state.dashLoader = null;
        if (splash) splash.step(0.85, 'Counting funding requests');
        return (ld ? ld.done() : Promise.resolve()).then(function () { if (r[1]) renderDashboard(r[1]); });
      }).catch(function (e) {
        if (state.dashLoader) { state.dashLoader.stop(); state.dashLoader = null; }
        if (isAuthError(e)) { setToken(''); start(); return; }
        errorBox($('#dash-body'), 'the summary', e, function () { start(); });
      });
      settled.push(drawn);
    }
    // A save that opened this page left a confirmation to show here.
    var flash = store('tab', FLASH_KEY);
    if (flash) { state.flash = flash; store('tab', FLASH_KEY, null); setTimeout(function () { toast(flash); }, 600); }
    // The welcome screen leaves once the first answers are in (and any page loader has finished).
    if (splash) Promise.all(settled.map(function (p) { return p.then(null, function () {}); })).then(function () { splash.release(); });
  }

  // The welcome eagle's 8-second loop (D-085), after Hallmark's "loop that can pause" pattern (MIT):
  // it runs only while on screen, rests on hover or keyboard focus, and the Pause button holds it.
  // When the device asks for less motion, CSS gives one calm wave instead and the button stays hidden.
  function eagleLoop() {
    var box = $('[data-eagle-loop]');
    if (!box || stillMotion()) return;
    var btn = $('[data-eagle-toggle]', box);
    var s = { seen: false, hover: false, focus: false, held: false };
    function sync() {
      box.classList.toggle('is-running', s.seen && !s.hover && !s.focus && !s.held);
      btn.textContent = s.held ? 'Play' : 'Pause';
      btn.setAttribute('aria-label', s.held ? 'Play the eagle' : 'Pause the eagle');
    }
    btn.hidden = false;
    btn.addEventListener('click', function () { s.held = !s.held; sync(); });
    [['pointerenter', 'hover', true], ['pointerleave', 'hover', false], ['focusin', 'focus', true], ['focusout', 'focus', false]].forEach(function (t) {
      box.addEventListener(t[0], function () { s[t[1]] = t[2]; sync(); });
    });
    if ('IntersectionObserver' in window) new IntersectionObserver(function (e) { s.seen = e[e.length - 1].isIntersecting; sync(); }).observe(box);
    else s.seen = true;
    sync();
  }

  // The browser may bring a page back from its memory exactly as it was (the Back button). If somebody else sits here now,
  // or nobody is signed in any more, it is hidden and read afresh, so nothing of the person before stays on the screen.
  window.addEventListener('pageshow', function (e) {
    if (!e.persisted) return;
    state.free = false;
    var now = GUEST, was = state.session;
    if (token()) { try { now = JSON.parse(store('tab', SESSION_KEY) || 'null'); } catch (err) { now = null; } }
    if (now && was && (now.email || '') === (was.email || '')) return;
    document.documentElement.style.visibility = 'hidden'; state.free = true;
    location.reload();
  });

  // ---------- a newer version of the site loads by itself (D-187) ----------
  // The site's files carry the moment they were published in their address (app.js?v=20261229132140-32b9cb3). The page asks for
  // its own address again (the page's name only, never the words searched for) and reads that tag; when it is later than its own, the page loads once more. Nobody loses anything by it:
  //   something typed, chosen, saved, uploaded or read by the AI here: it waits, and the next page opened is the new one;
  //   just opened, just back on this tab, or a minute untouched, with nothing open: it loads at once;
  //   anything else (an open pane, a page scrolled down): a small note offers it.
  function keepFresh() {
    var stamp = function (tag) { return (/^(\d{14})-[0-9a-f]+$/.exec(tag || '') || [])[1] || ''; };
    var own = stamp(APP_TAG), newest = own, asked = 0, came = Date.now(), moved = came, pressed = false, first = true, used = false, going = '', note = null, later = '', kept = {};
    if (!own || !window.fetch) return; // a copy that was not published, such as a preview
    var keep = function () { var t = JSON.stringify(kept); store('tab', NEWER_KEY, t); return store('tab', NEWER_KEY) === t; };
    try { kept = JSON.parse(store('tab', NEWER_KEY) || '{}') || {}; } catch (e) {}
    if (kept.from) { // the page before this one loaded this one in its place
      if (own > kept.from) setTimeout(function () { toast('The site was updated.'); }, 900);
      state.dashPane = kept.pane || null; state.backTo = kept.y || 0; // the same pane open, at the same place
      kept = { done: kept.done }; keep();
    }

    var seen = function (sel) { return $all(sel).some(function (n) { return n.getClientRects().length > 0; }); };
    var inHand = function () { // [data-gsi] and a pressed frame: Google's window may be open
      return state.inHand || !!$('.allot-editor:not(.leaving)') || (document.activeElement || {}).tagName === 'IFRAME' || (!first && seen('[data-gsi]'));
    };
    var atRest = function () { // a fresh copy would look the same
      return !used && window.scrollY < 40 && !/^(INPUT|SELECT|TEXTAREA)$/.test((document.activeElement || {}).tagName) && !String(window.getSelection() || '') &&
        !seen('[aria-expanded="true"], details[open], dialog[open], .confirm, [aria-busy="true"]') &&
        !$all('.toolbar input').some(function (n) { return n.value.trim() !== (new URLSearchParams(location.search).get('q') || '').trim(); }); // typed, not searched yet
    };
    function drop() { if (note) { if (note.contains(document.activeElement)) $('#main').focus({ preventScroll: true }); note.remove(); note = null; } }
    // On a slow line the page stays usable for seconds while the new one is fetched. Whoever starts something in that time stays here.
    function stay() {
      if (!going) return;
      going = ''; state.free = false; window.stop(); kept = { done: kept.done }; keep();
      store('tab', FLASH_KEY, null); store('tab', HELLO_KEY, '1');
    }
    state.stay = function () { drop(); stay(); };
    function load(wished) {
      // By itself only once for each page and version, so an old copy still on its way can never send the page round and round.
      var key = newest + ' ' + BOOT.page, done = kept.done || [];
      if (!wished && done.indexOf(key) >= 0) return offer();
      kept = { done: done.concat(key).slice(-20), from: own, pane: state.dashPane || null, y: Math.round(window.scrollY) };
      if (!keep() && !wished) return offer(); // this browser keeps nothing: never by itself
      if (first && state.flash) store('tab', FLASH_KEY, state.flash); // "Request #12 saved" is said again
      if (first && $('.splash')) store('tab', HELLO_KEY, null); // the eagle's welcome starts again
      if (first && window.FWLoader && FWLoader.again) FWLoader.again();
      going = wished ? 'wished' : 'itself'; state.free = true;
      location.reload();
    }
    function offer() {
      if (note || later === newest) return;
      note = el('div', { 'class': 'toast newer' });
      var words = el('div', {}), go = el('button', { type: 'button', 'class': 'linkish' }, 'Show it now'), no = el('button', { type: 'button', 'class': 'linkish' }, 'Later');
      words.appendChild(el('p', {}, 'A newer version of the site is ready.'));
      words.appendChild(go); words.appendChild(no); note.appendChild(icon('turnRight')); note.appendChild(words);
      go.addEventListener('click', function () { if (inHand()) drop(); else load(true); });
      no.addEventListener('click', function () { later = newest; drop(); });
      $('#toasts').appendChild(note);
    }
    function settle() {
      if (newest <= own || going) return;
      if (inHand()) return drop();
      var now = Date.now(), rest = now - moved, justCame = !pressed && now - came < 10000;
      // Not in a tab nobody sees, and not after half an hour without anyone: loading asks the back office who is signed in,
      // and that must never lengthen a sign-in somebody walked away from.
      if ((first && justCame) || (!document.hidden && atRest() && (justCame || (rest > 60000 && rest < 1800000)))) load(); else offer();
    }
    function ask() {
      asked = Date.now();
      fetch(url(BOOT.page), { cache: 'no-cache' }).then(function (r) { return r.ok ? r.text() : ''; }).then(function (page) {
        var found = stamp((/app\.js\?v=([\w-]+)/.exec(page) || [])[1]);
        if (found > newest) newest = found;
        settle();
      }).catch(function () { /* no connection: asked again later */ });
    }
    function back() { came = moved = Date.now(); pressed = false; first = false; if (came - asked > 60000) ask(); else settle(); }
    ['pointerdown', 'keydown', 'wheel', 'touchstart', 'pointermove'].forEach(function (t) {
      document.addEventListener(t, function () { moved = Date.now(); if (t !== 'pointermove') { pressed = true; if (going === 'itself') stay(); } }, { capture: true, passive: true });
    });
    ['input', 'change', 'drop'].forEach(function (t) { // the filters and the search live in the address, so they are not lost
      document.addEventListener(t, function (e) { if (!(e.target.closest && e.target.closest('.toolbar, .pick'))) mine(); }, true);
    });
    document.addEventListener('click', function (e) {
      var on = e.target.closest ? e.target : null;
      if (on && on.closest('input[type="file"]')) mine(); // the window to pick a file opens now; its answer comes later
      else if (on && on.closest('#main button') && !on.closest('.pane, .pane-more, .toolbar, .pick')) used = true;
    }, true);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) back(); });
    window.addEventListener('pageshow', function (e) { if (e.persisted) back(); });
    setInterval(function () { if (Date.now() - asked > 600000) ask(); else settle(); }, 15000);
    ask();
  }

  wireNav();
  guardLeaving();
  eagleLoop();
  keepFresh();
  start();
  document.documentElement.classList.remove('dock-wait');
  window.FW_STARTED = true; // index.html shows a "did not load fully" notice when this never gets set
})();
