(function () {
  'use strict';
  var TOKEN_KEY = 'fw_id_token';
  var SESSION_KEY = 'fw_session';
  var DASH_KEY = 'fw_dashboard';
  var CLIENT_KEY = 'fw_client_id';
  var PAGES = ['dashboard', 'signin', 'request', 'approvals', 'users'];
  var q = new URLSearchParams(location.search);
  var BOOT = {
    page: PAGES.indexOf(q.get('page')) >= 0 ? q.get('page') : 'dashboard',
    status: q.get('status') === 'all' ? 'all' : 'pending',
    focusId: /^\d{1,9}$/.test(q.get('id') || '') ? Number(q.get('id')) : null,
    baseUrl: location.pathname,
    clientId: ''
  };
  BOOT.clientId = store(localStorage, CLIENT_KEY) || '';
  var state = { session: null };

  // ---------- helpers ----------
  // Browser storage can be switched off; every read and write is guarded.
  function store(area, key, value) {
    try {
      if (value === undefined) return area.getItem(key);
      if (value === null) area.removeItem(key); else area.setItem(key, value);
    } catch (e) {}
    return null;
  }
  function isAdmin(s) { return !!(s && s.signedIn && (s.role === 'OWNER' || s.role === 'ADMIN')); }
  function roleLabel(r) { return { OWNER: 'Owner', ADMIN: 'Admin', USER: 'User', GUEST: 'Guest' }[r] || r; }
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
  function token() { return store(sessionStorage, TOKEN_KEY) || ''; }
  function setToken(t) {
    store(sessionStorage, TOKEN_KEY, t || null);
    store(sessionStorage, SESSION_KEY, null); // a new or cleared token means the saved session is stale
    store(sessionStorage, DASH_KEY, null);
  }
  function niceError(err) {
    var m = String((err && err.message) || err || 'Something went wrong.');
    return m.replace(/^(Exception|Error):\s*/, '').replace(/^(AUTH|DENIED|INPUT|CONFIG|DATA|SAVE):\s*/, '');
  }
  function isAuthError(err) { return /AUTH:/.test(String((err && err.message) || err)); }
  // Every call goes to the Apps Script back office as a plain POST (no
  // preflight), with the Google sign-in token so the server knows who asks.
  function call(action) {
    var args = Array.prototype.slice.call(arguments, 1);
    if (!window.FW_CONFIG || !FW_CONFIG.apiUrl) return Promise.reject(new Error('CONFIG: the back-office address is missing in config.js.'));
    return fetch(FW_CONFIG.apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: action, idToken: token(), args: args })
    }).then(function (r) {
      if (!r.ok) throw new Error('Could not reach the back office (' + r.status + ').');
      return r.json();
    }, function () {
      throw new Error('Could not reach the back office. Check the connection and try again.');
    }).then(function (j) {
      if (!j || !j.ok) throw new Error((j && j.error) || 'Something went wrong.');
      return j.data;
    });
  }

  // ---------- shell ----------
  function wireNav() {
    $all('[data-nav]').forEach(function (a) {
      var p = a.getAttribute('data-nav');
      a.setAttribute('href', url(p));
      if (p === BOOT.page && a.closest('.nav')) a.setAttribute('aria-current', 'page');
    });
    $('[data-page="' + BOOT.page + '"]').hidden = false;
    $('#signout').addEventListener('click', function () {
      setToken('');
      if (window.google && google.accounts && google.accounts.id) google.accounts.id.disableAutoSelect();
      location.href = url('dashboard');
    });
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
    $all('[data-hide-admin]').forEach(function (n) { n.hidden = isAdmin(s); });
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
      s.onload = function () {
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
      s.onerror = function () { reject(new Error('Could not reach Google sign-in. Check the connection and reload.')); };
      document.head.appendChild(s);
    }); });
    return gsiReady;
  }

  function signInPanel(container, why) {
    container.textContent = '';
    container.appendChild(document.importNode($('#tpl-signin').content, true));
    if (why) $('[data-why]', container).textContent = why;
    var msg = $('[data-msg]', container);
    loadGsi().then(function () {
      google.accounts.id.renderButton($('[data-gsi]', container), { theme: 'outline', size: 'large', text: 'signin_with', shape: 'rectangular' });
    }).catch(function (e) { msg.textContent = e.message; msg.classList.add('error'); });
  }

  function onCredential(cred) {
    setToken(cred);
    start();
  }

  // ---------- pages ----------
  function renderSignin() {
    var panel = $('[data-signin-panel]');
    if (state.session.signedIn) {
      panel.textContent = '';
      panel.appendChild(el('h2', {}, 'You are signed in'));
      panel.appendChild(el('p', {}, state.session.email + ' has the ' + roleLabel(state.session.role).toLowerCase() + ' role.'));
      var a = el('div', { 'class': 'actions' });
      a.appendChild(el('a', { 'class': 'btn primary', href: url('dashboard') }, 'Open the dashboard'));
      if (state.session.role === 'GUEST') a.appendChild(el('a', { 'class': 'btn', href: url('request') }, 'Request access'));
      panel.appendChild(a);
      return;
    }
    signInPanel(panel);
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
    if (isAdmin(s)) { body.appendChild(el('p', { 'class': 'notice' }, 'You already have the ' + roleLabel(s.role).toLowerCase() + ' role, so there is nothing to request.')); return; }

    body.appendChild(document.importNode($('#tpl-request-form').content, true));
    var form = $('form', body);
    var known = !!s.userId;
    if (known) {
      $('[data-names]', form).hidden = true;
      form.insertBefore(el('p', {}, 'Requesting as ' + [s.givenName, s.middleName, s.familyName].filter(Boolean).join(' ') + ' (' + roleLabel(s.role).toLowerCase() + ').'), form.firstChild);
    } else {
      $('#f-last', form).value = s.familyName || '';
      $('#f-first', form).value = s.givenName || '';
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
          var ok = (!v && !f[2]) || /^[A-Za-zÀ-ÖØ-öø-ÿÑñ][A-Za-zÀ-ÖØ-öø-ÿÑñ .'-]{0,59}$/.test(v);
          input.setAttribute('aria-invalid', ok ? 'false' : 'true');
          input.setAttribute('aria-describedby', f[1]);
          help.textContent = ok ? '' : (v ? 'Use letters, spaces, dots, dashes or apostrophes.' : 'Required.');
          help.classList.toggle('error', !ok);
          if (!ok && !bad) bad = input;
        });
      }
      if (bad) { bad.focus(); return; }
      var btn = $('button[type="submit"]', form);
      btn.disabled = true; btn.setAttribute('aria-busy', 'true'); btn.textContent = 'Sending…';
      call('requestRole', {
        lastName: known ? '' : $('#f-last', form).value,
        firstName: known ? '' : $('#f-first', form).value,
        middleName: known ? '' : $('#f-middle', form).value,
        requestedRoleId: Number($('input[name="role"]:checked', form).value)
      }).then(function (r) {
        body.textContent = '';
        var ok = el('div', { 'class': 'panel' });
        ok.appendChild(el('h2', {}, 'Request #' + r.approvalId + ' sent'));
        ok.appendChild(el('p', {}, 'Every active admin has been emailed. You keep guest access until one of them approves.'));
        store(sessionStorage, SESSION_KEY, null);
        body.appendChild(ok);
        ok.setAttribute('tabindex', '-1'); ok.focus();
      }).catch(function (e) {
        if (isAuthError(e)) { setToken(''); start(); return; }
        btn.disabled = false; btn.removeAttribute('aria-busy'); btn.textContent = 'Send request';
        msg.textContent = niceError(e); msg.classList.add('error');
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
      body.appendChild(el('p', { 'class': 'notice' }, 'Only an admin can review role requests. You are signed in as ' + roleLabel(s.role).toLowerCase() + '.'));
      return;
    }
    var tabs = el('nav', { 'class': 'tabs', 'aria-label': 'Filter requests' });
    [['pending', 'Waiting'], ['all', 'All requests']].forEach(function (t) {
      var extra = { status: t[0] };
      var a = el('a', { href: url('approvals', extra) }, t[1]);
      if (BOOT.status === t[0]) a.setAttribute('aria-current', 'true');
      tabs.appendChild(a);
    });
    body.appendChild(tabs);
    var region = el('div', { 'aria-live': 'polite', 'aria-busy': 'true' });
    body.appendChild(region);
    loadLedger(region);
  }

  var COLS = ['No.', 'Person', 'Now', 'Asks for', 'Requested', 'Status', 'Action'];

  function ledgerShell() {
    var table = el('table', { 'class': 'ledger' });
    var cap = el('caption', { 'class': 'visually-hidden' }, BOOT.status === 'all' ? 'All role requests' : 'Role requests waiting for a decision');
    table.appendChild(cap);
    var tr = el('tr');
    COLS.forEach(function (c) { tr.appendChild(el('th', { scope: 'col' }, c)); });
    var thead = el('thead'); thead.appendChild(tr); table.appendChild(thead);
    var tbody = el('tbody'); table.appendChild(tbody);
    return table;
  }

  function loadLedger(region) {
    region.textContent = '';
    region.setAttribute('aria-busy', 'true');
    var table = ledgerShell();
    for (var i = 0; i < 3; i++) {
      var tr = el('tr', { 'class': 'skeleton', 'aria-hidden': 'true' });
      COLS.forEach(function (c) { var x = cell(c); x.v.appendChild(el('span')); x.v.style.width = '100%'; tr.appendChild(x.td); });
      $('tbody', table).appendChild(tr);
    }
    region.appendChild(table);
    region.appendChild(el('p', { 'class': 'visually-hidden' }, 'Loading requests…'));

    call('listApprovals', BOOT.status).then(function (res) {
      region.setAttribute('aria-busy', 'false');
      region.textContent = '';
      if (!res.rows.length) {
        var empty = BOOT.status === 'all'
          ? emptyBox('inbox', 'No requests yet', 'Requests appear here when someone asks for the user or admin role.')
          : emptyBox('check', 'Nothing is waiting', 'Every request has been decided. Past decisions are under All requests.');
        if (BOOT.status !== 'all') empty.appendChild(el('a', { 'class': 'btn', href: url('approvals', { status: 'all' }) }, 'See all requests'));
        region.appendChild(empty);
        return;
      }
      var t = ledgerShell();
      res.rows.forEach(function (r) { $('tbody', t).appendChild(ledgerRow(r, region)); });
      region.appendChild(t);
      var f = $('tr.focus', t);
      if (f) f.scrollIntoView({ block: 'center' });
    }).catch(function (e) {
      region.setAttribute('aria-busy', 'false');
      if (isAuthError(e)) { setToken(''); start(); return; }
      region.textContent = '';
      var box = el('div', { 'class': 'notice error', role: 'alert' });
      box.appendChild(el('p', {}, 'Could not load requests: ' + niceError(e)));
      var retry = el('button', { type: 'button', 'class': 'btn' }, 'Try again');
      retry.addEventListener('click', function () { loadLedger(region); });
      var a = el('div', { 'class': 'actions' }); a.appendChild(retry); box.appendChild(a);
      region.appendChild(box);
    });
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
    var c;
    c = cell('No.', 'num'); c.v.textContent = '#' + r.approvalId; tr.appendChild(c.td);
    c = cell('Person'); c.v.appendChild(el('span', {}, r.name || '(no name)')); c.v.appendChild(el('span', { 'class': 'sub' }, r.email)); tr.appendChild(c.td);
    c = cell('Now'); c.v.textContent = roleLabel(r.currentRole); tr.appendChild(c.td);
    c = cell('Asks for'); c.v.textContent = roleLabel(r.requestedRole); tr.appendChild(c.td);
    c = cell('Requested', 'date'); c.v.textContent = r.requested; tr.appendChild(c.td);
    c = cell('Status'); c.v.appendChild(statusChip(r.status));
    if (r.decided) c.v.appendChild(el('span', { 'class': 'sub' }, r.decidedBy + ', ' + r.decided));
    tr.appendChild(c.td);
    c = cell('Action');
    if (r.status !== 'Pending') c.v.appendChild(el('span', { 'class': 'sub' }, 'Decided'));
    else if (r.isOwn) c.v.appendChild(el('span', { 'class': 'sub' }, 'Your request: another admin decides'));
    else actionButtons(c.v, r, region);
    tr.appendChild(c.td);
    return tr;
  }

  function actionButtons(cell, r, region) {
    cell.textContent = '';
    var wrap = el('div', { 'class': 'actions' });
    [['APPROVE', 'Approve'], ['DENY', 'Deny']].forEach(function (d) {
      var b = el('button', { type: 'button', 'class': 'btn', 'aria-label': d[1] + ' request #' + r.approvalId + ' from ' + (r.name || r.email) }, d[1]);
      b.addEventListener('click', function () { confirmStep(cell, r, d[0], region); });
      wrap.appendChild(b);
    });
    cell.appendChild(wrap);
  }

  function confirmStep(cell, r, decision, region) {
    // Only one confirm open at a time keeps one primary button on screen.
    $all('.ledger .confirm [data-cancel]').forEach(function (b) { b.click(); });
    cell.textContent = '';
    var box = el('div', { 'class': 'confirm' });
    var q = decision === 'APPROVE'
      ? 'Give ' + (r.name || r.email) + ' the ' + roleLabel(r.requestedRole).toLowerCase() + ' role?'
      : 'Deny ' + (r.name || r.email) + '’s request for the ' + roleLabel(r.requestedRole).toLowerCase() + ' role?';
    var p = el('p', { id: 'q-' + r.approvalId }, q);
    box.appendChild(p);
    var yes = el('button', { type: 'button', 'class': 'btn primary', 'aria-describedby': 'q-' + r.approvalId }, decision === 'APPROVE' ? 'Yes, approve' : 'Yes, deny');
    var no = el('button', { type: 'button', 'class': 'btn', 'data-cancel': '' }, 'Cancel');
    var msg = el('p', { 'class': 'help', role: 'status' });
    box.appendChild(yes); box.appendChild(no); box.appendChild(msg);
    cell.appendChild(box);
    yes.focus();
    no.addEventListener('click', function () { actionButtons(cell, r, region); var b = $('button', cell); if (b) b.focus(); });
    yes.addEventListener('click', function () {
      yes.disabled = true; no.disabled = true; yes.setAttribute('aria-busy', 'true'); yes.textContent = 'Saving…';
      call('decide', r.approvalId, decision).then(function () {
        store(sessionStorage, DASH_KEY, null);
        loadLedger(region);
      }).catch(function (e) {
        if (isAuthError(e)) { setToken(''); start(); return; }
        yes.disabled = false; no.disabled = false; yes.removeAttribute('aria-busy');
        yes.textContent = decision === 'APPROVE' ? 'Yes, approve' : 'Yes, deny';
        msg.textContent = niceError(e); msg.classList.add('error');
      });
    });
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

  // ---------- icons (line icons, 1.8px stroke, DESIGN.md 2.3) ----------
  var ICONS = {
    inbox: 'M4 13h4l2 3h4l2-3h4M5.5 5h13L21 13v6H3v-6z',
    people: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c.6-3.6 3.3-6 6.5-6s5.9 2.4 6.5 6M16 4.3a3.5 3.5 0 0 1 0 6.4M18 14.5c2 .8 3.2 2.8 3.5 5.5',
    check: 'M4 12.5l5 5L20 6.5',
    up: 'M12 19V5M6 11l6-6 6 6',
    down: 'M12 5v14M6 13l6 6 6-6',
    flat: 'M5 12h14'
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

  function renderDashboard(data) {
    var body = $('#dash-body');
    var s = state.session;
    body.setAttribute('aria-busy', 'false');
    body.textContent = '';
    var grid = el('div', { 'class': 'kpis' });
    var lead = el('section', { 'class': 'kpi lead', 'aria-labelledby': 'kpi-total' });
    lead.appendChild(el('h2', { id: 'kpi-total', 'class': 'kpi-label' }, 'Funding requests'));
    lead.appendChild(el('p', { 'class': 'figure big' }, fmt(data.totalRequests)));
    var tl = trendLine(data); if (tl) lead.appendChild(tl);
    grid.appendChild(lead);
    var side = el('div', { 'class': 'kpi-side' });
    function small(id, label, value, note, warn) {
      var k = el('section', { 'class': 'kpi' + (warn ? ' warn' : ''), 'aria-labelledby': id });
      k.appendChild(el('h2', { id: id, 'class': 'kpi-label' }, label));
      k.appendChild(el('p', { 'class': 'figure' }, fmt(value)));
      k.appendChild(el('p', { 'class': 'note' }, note));
      side.appendChild(k);
    }
    small('kpi-missing', 'Checklist items missing', data.checklistMissing, data.checklistMissing ? 'Documents still to upload' : 'Nothing missing', data.checklistMissing > 0);
    if (typeof data.approvalsWaiting === 'number') small('kpi-wait', 'Role requests waiting', data.approvalsWaiting, 'Shown to admins only', data.approvalsWaiting > 0);
    grid.appendChild(side);
    body.appendChild(grid);

    if (!data.totalRequests) {
      var empty = emptyBox('inbox', 'No funding requests yet', 'Counts by status appear here once the first funding request is logged on this site.');
      if (!s || !s.signedIn || s.role === 'GUEST') empty.appendChild(el('a', { 'class': 'btn', href: url('request') }, 'Request access'));
      else if (isAdmin(s) && data.approvalsWaiting) empty.appendChild(el('a', { 'class': 'btn', href: url('approvals') }, 'Review waiting role requests'));
      body.appendChild(empty);
      return;
    }
    var max = Math.max.apply(null, data.byStatus.map(function (r) { return r.count; }).concat([1]));
    var t = el('table', { 'class': 'ledger compact bars' });
    t.appendChild(el('caption', {}, 'Requests by status'));
    var hr = el('tr');
    hr.appendChild(el('th', { scope: 'col' }, 'Status'));
    hr.appendChild(el('th', { scope: 'col', 'class': 'num' }, 'Requests'));
    hr.appendChild(el('th', { scope: 'col', 'class': 'share' }, 'Share'));
    var thead = el('thead'); thead.appendChild(hr); t.appendChild(thead);
    var tb = el('tbody');
    data.byStatus.forEach(function (r) {
      var tr = el('tr');
      var a = cell('Status'); a.v.textContent = r.status; tr.appendChild(a.td);
      var b = cell('Requests', 'num'); b.v.textContent = fmt(r.count); tr.appendChild(b.td);
      var c = cell('Share', 'share');
      var pct = Math.round(100 * r.count / data.totalRequests);
      var bar = el('span', { 'class': 'meter', 'aria-hidden': 'true' });
      var fill = el('span'); fill.style.width = Math.round(100 * r.count / max) + '%'; bar.appendChild(fill);
      c.v.appendChild(bar); c.v.appendChild(el('span', { 'class': 'pct' }, pct + '%'));
      tr.appendChild(c.td);
      tb.appendChild(tr);
    });
    t.appendChild(tb);
    body.appendChild(t);
  }

  function dashboardLoading() {
    var body = $('#dash-body');
    body.setAttribute('aria-busy', 'true');
    body.textContent = '';
    var grid = el('div', { 'class': 'kpis skeleton', 'aria-hidden': 'true' });
    var lead = el('div', { 'class': 'kpi lead' }); lead.appendChild(el('span')); lead.appendChild(el('span', { 'class': 'tall' })); grid.appendChild(lead);
    var side = el('div', { 'class': 'kpi-side' });
    for (var i = 0; i < 2; i++) { var d = el('div', { 'class': 'kpi' }); d.appendChild(el('span')); d.appendChild(el('span')); side.appendChild(d); }
    grid.appendChild(side);
    body.appendChild(grid);
    body.appendChild(el('p', { 'class': 'visually-hidden' }, 'Loading the summary…'));
  }

  // Shows the last saved figures at once (if any), then fetches fresh ones.
  function loadDashboard() {
    var cached = null;
    try { cached = JSON.parse(store(sessionStorage, DASH_KEY) || 'null'); } catch (e) {}
    if (cached) renderDashboard(cached); else dashboardLoading();
    return call('dashboard').then(function (d) {
      store(sessionStorage, DASH_KEY, JSON.stringify(d));
      return d;
    }, function (e) {
      if (cached && !isAuthError(e)) return null; // keep the saved figures rather than blank the page
      throw e;
    });
  }

  // ---------- people (admins and the owner) ----------
  var ACTION_TEXT = {
    DEACTIVATE: { button: 'Remove', yes: 'Yes, remove', ask: function (u) { return 'Remove ' + who(u) + '? They lose access; their records stay.'; } },
    REACTIVATE: { button: 'Restore', yes: 'Yes, restore', ask: function (u) { return 'Restore ' + who(u) + ' as ' + roleLabel(u.role).toLowerCase() + '?'; } },
    MAKE_USER: { button: 'Make user', yes: 'Yes, make user', ask: function (u) { return 'Change ' + who(u) + ' from admin to user?'; } },
    TRANSFER_OWNER: { button: 'Make owner', yes: 'Yes, hand over', ask: function (u) { return 'Hand the owner role to ' + who(u) + '? You become an admin, and only the new owner can undo this.'; } }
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
    var region = el('div', { 'aria-live': 'polite', 'aria-busy': 'true' });
    body.appendChild(region);
    loadUsers(region);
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

  function loadUsers(region, focusUserId) {
    region.textContent = '';
    region.setAttribute('aria-busy', 'true');
    var table = usersShell();
    for (var i = 0; i < 3; i++) {
      var tr = el('tr', { 'class': 'skeleton', 'aria-hidden': 'true' });
      UCOLS.forEach(function (c) { var x = cell(c); x.v.appendChild(el('span')); tr.appendChild(x.td); });
      $('tbody', table).appendChild(tr);
    }
    region.appendChild(table);
    region.appendChild(el('p', { 'class': 'visually-hidden' }, 'Loading people…'));
    call('listUsers').then(function (res) {
      region.setAttribute('aria-busy', 'false');
      region.textContent = '';
      if (!res.rows.length) {
        var empty = emptyBox('people', 'Nobody has access yet', 'People appear here once an admin approves their role request.');
        region.appendChild(empty);
        return;
      }
      var t = usersShell();
      res.rows.forEach(function (u) { $('tbody', t).appendChild(userRow(u, region)); });
      region.appendChild(t);
      if (focusUserId) { var b = $('tr[data-user="' + focusUserId + '"] button', t); if (b) b.focus(); }
    }).catch(function (e) {
      if (isAuthError(e)) { setToken(''); start(); return; }
      errorBox(region, 'people', e, function () { loadUsers(region); });
    });
  }

  function userRow(u, region) {
    var tr = el('tr', { 'data-user': String(u.userId) });
    var c;
    c = cell('No.', 'num'); c.v.textContent = '#' + u.userId; tr.appendChild(c.td);
    c = cell('Person'); c.v.appendChild(el('span', {}, (u.name || '(no name)') + (u.isMe ? ' (you)' : ''))); c.v.appendChild(el('span', { 'class': 'sub' }, u.email)); tr.appendChild(c.td);
    c = cell('Role'); c.v.textContent = roleLabel(u.role); tr.appendChild(c.td);
    c = cell('Access'); c.v.appendChild(el('span', { 'class': 'chip ' + (u.active ? 'ok' : 'no') }, u.active ? 'Active' : 'Removed')); tr.appendChild(c.td);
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
    cellV.textContent = '';
    var box = el('div', { 'class': 'confirm' });
    box.appendChild(el('p', { id: 'u-' + u.userId }, t.ask(u)));
    var yes = el('button', { type: 'button', 'class': 'btn primary', 'aria-describedby': 'u-' + u.userId }, t.yes);
    var no = el('button', { type: 'button', 'class': 'btn', 'data-cancel': '' }, 'Cancel');
    var msg = el('p', { 'class': 'help', role: 'status' });
    box.appendChild(yes); box.appendChild(no); box.appendChild(msg);
    cellV.appendChild(box);
    yes.focus();
    no.addEventListener('click', function () { userButtons(cellV, u, region); var b = $('button', cellV); if (b) b.focus(); });
    yes.addEventListener('click', function () {
      yes.disabled = true; no.disabled = true; yes.setAttribute('aria-busy', 'true'); yes.textContent = 'Saving…';
      call('updateUser', u.userId, act).then(function () {
        store(sessionStorage, DASH_KEY, null);
        if (act === 'TRANSFER_OWNER') { store(sessionStorage, SESSION_KEY, null); start(); return; }
        loadUsers(region, u.userId);
      }).catch(function (e) {
        if (isAuthError(e)) { setToken(''); start(); return; }
        yes.disabled = false; no.disabled = false; yes.removeAttribute('aria-busy'); yes.textContent = t.yes;
        msg.textContent = niceError(e); msg.classList.add('error');
      });
    });
  }

  // ---------- start ----------
  // Speed: the page frame shows at once, the last known session paints the
  // header straight away, and the session and dashboard calls go out together.
  function renderPage() {
    paintAccount();
    if (BOOT.page === 'signin') renderSignin();
    if (BOOT.page === 'request') renderRequest();
    if (BOOT.page === 'approvals') renderApprovals();
    if (BOOT.page === 'users') renderUsers();
  }

  var GUEST = { signedIn: false, role: 'GUEST', email: '', userId: null, pending: null, inactive: false };

  function start() {
    var cached = null;
    if (!token()) cached = GUEST;
    else { try { cached = JSON.parse(store(sessionStorage, SESSION_KEY) || 'null'); } catch (e) {} }
    // Pages that load their own data wait for the fresh session, so they never act on stale rights.
    var waits = BOOT.page === 'users' || BOOT.page === 'approvals' || BOOT.page === 'request';
    if (cached) { state.session = cached; paintAccount(); if (!waits) renderPage(); }
    if (BOOT.clientId && BOOT.page === 'signin') loadGsi(); // fetch the Google button script early

    var dash = BOOT.page === 'dashboard' ? loadDashboard() : null;
    var sess = call('session').then(function (s) {
      if (s.clientId && s.clientId !== BOOT.clientId) { BOOT.clientId = s.clientId; store(localStorage, CLIENT_KEY, s.clientId); }
      delete s.clientId;
      gotClientId();
      if (token() && !s.signedIn) setToken(''); // expired or refused: back to guest
      var changed = JSON.stringify(s) !== JSON.stringify(cached);
      state.session = s;
      if (s.signedIn) store(sessionStorage, SESSION_KEY, JSON.stringify(s));
      if (changed || waits) renderPage();
      return s;
    });
    sess.catch(function (e) {
      var main = $('[data-page="' + BOOT.page + '"]');
      if ($('.start-error', main)) return;
      main.appendChild(el('p', { 'class': 'notice error start-error', role: 'alert' }, 'The site could not start: ' + niceError(e)));
    });
    if (dash) {
      Promise.all([sess, dash]).then(function (r) { if (r[1]) renderDashboard(r[1]); }).catch(function (e) {
        if (isAuthError(e)) { setToken(''); start(); return; }
        errorBox($('#dash-body'), 'the summary', e, function () { start(); });
      });
    }
  }

  wireNav();
  start();
})();
