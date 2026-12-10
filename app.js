(function () {
  'use strict';
  var TOKEN_KEY = 'fw_id_token';
  var PAGES = ['dashboard', 'signin', 'request', 'approvals'];
  var q = new URLSearchParams(location.search);
  var BOOT = {
    page: PAGES.indexOf(q.get('page')) >= 0 ? q.get('page') : 'dashboard',
    status: q.get('status') === 'all' ? 'all' : 'pending',
    focusId: /^\d{1,9}$/.test(q.get('id') || '') ? Number(q.get('id')) : null,
    baseUrl: location.pathname,
    clientId: ''
  };
  var state = { session: null };

  // ---------- helpers ----------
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
  function token() { try { return sessionStorage.getItem(TOKEN_KEY) || ''; } catch (e) { return ''; } }
  function setToken(t) { try { t ? sessionStorage.setItem(TOKEN_KEY, t) : sessionStorage.removeItem(TOKEN_KEY); } catch (e) {} }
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
    chip.textContent = signedIn ? s.role : '';
    $('#signout').hidden = !signedIn;
    $('#signin-link').hidden = !!signedIn;
    $all('[data-admin-only]').forEach(function (n) { n.hidden = !(s && s.role === 'ADMIN'); });
    var dash = $('#dash-action');
    if (dash && s && (s.role === 'ADMIN' || s.role === 'USER')) dash.hidden = true;
  }

  // ---------- Google sign-in ----------
  var gsiReady = null;
  function loadGsi() {
    if (gsiReady) return gsiReady;
    gsiReady = new Promise(function (resolve, reject) {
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
    });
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
      panel.appendChild(el('p', {}, state.session.email + ' has the ' + state.session.role + ' role.'));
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
    if (s.inactive) { body.appendChild(el('p', { 'class': 'notice error' }, 'This account is inactive. Ask an ADMIN to restore it.')); return; }
    if (s.pending) {
      var w = el('div', { 'class': 'panel' });
      w.appendChild(el('h2', {}, 'Request #' + s.pending.approvalId + ' is waiting'));
      w.appendChild(el('p', {}, 'You asked for the ' + s.pending.requestedRole + ' role. An ADMIN will review it; reload this page later to see the result.'));
      body.appendChild(w); return;
    }
    if (s.role === 'ADMIN') { body.appendChild(el('p', { 'class': 'notice' }, 'You already have the ADMIN role, the highest there is.')); return; }

    body.appendChild(document.importNode($('#tpl-request-form').content, true));
    var form = $('form', body);
    var known = !!s.userId;
    if (known) {
      $('[data-names]', form).hidden = true;
      form.insertBefore(el('p', {}, 'Requesting as ' + [s.givenName, s.middleName, s.familyName].filter(Boolean).join(' ') + ' (' + s.role + ').'), form.firstChild);
    } else {
      $('#f-last', form).value = s.familyName || '';
      $('#f-first', form).value = s.givenName || '';
    }
    if (s.role === 'USER') {
      $('input[value="2"]', form).closest('.choice').remove();
      $('input[value="1"]', form).checked = true;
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
          input.closest('.field').setAttribute('aria-invalid', ok ? 'false' : 'true');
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
        ok.appendChild(el('p', {}, 'Every active ADMIN has been emailed. You keep guest access until one of them approves.'));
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
    if (s.role !== 'ADMIN') {
      body.appendChild(el('p', { 'class': 'notice' }, 'Only an ADMIN can review role requests. You are signed in as ' + s.role + '.'));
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
        var empty = el('div', { 'class': 'empty' });
        empty.appendChild(el('h2', {}, BOOT.status === 'all' ? 'No requests yet' : 'Nothing is waiting'));
        empty.appendChild(el('p', {}, BOOT.status === 'all'
          ? 'Requests appear here when someone asks for the USER or ADMIN role.'
          : 'Every request has been decided. Past decisions are under All requests.'));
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
    c = cell('Now'); c.v.textContent = r.currentRole; tr.appendChild(c.td);
    c = cell('Asks for'); c.v.textContent = r.requestedRole; tr.appendChild(c.td);
    c = cell('Requested', 'date'); c.v.textContent = r.requested; tr.appendChild(c.td);
    c = cell('Status'); c.v.appendChild(statusChip(r.status));
    if (r.decided) c.v.appendChild(el('span', { 'class': 'sub' }, r.decidedBy + ', ' + r.decided));
    tr.appendChild(c.td);
    c = cell('Action');
    if (r.status !== 'Pending') c.v.appendChild(el('span', { 'class': 'sub' }, 'Decided'));
    else if (r.isOwn) c.v.appendChild(el('span', { 'class': 'sub' }, 'Your request: another ADMIN decides'));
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
      ? 'Give ' + (r.name || r.email) + ' the ' + r.requestedRole + ' role?'
      : 'Deny ' + (r.name || r.email) + '’s request for ' + r.requestedRole + '?';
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
        loadLedger(region);
      }).catch(function (e) {
        if (isAuthError(e)) { setToken(''); start(); return; }
        yes.disabled = false; no.disabled = false; yes.removeAttribute('aria-busy');
        yes.textContent = decision === 'APPROVE' ? 'Yes, approve' : 'Yes, deny';
        msg.textContent = niceError(e); msg.classList.add('error');
      });
    });
  }

  // ---------- start ----------
  function start() {
    var cfg = BOOT.clientId ? Promise.resolve() : call('config').then(function (c) { BOOT.clientId = c.clientId; });
    cfg.then(function () { return call('session'); }).then(function (s) {
      if (token() && !s.signedIn) setToken(''); // expired or refused: back to guest
      state.session = s;
      paintAccount();
      if (BOOT.page === 'signin') renderSignin();
      if (BOOT.page === 'request') renderRequest();
      if (BOOT.page === 'approvals') renderApprovals();
    }).catch(function (e) {
      var main = $('[data-page="' + BOOT.page + '"]');
      var box = el('p', { 'class': 'notice error', role: 'alert' }, 'The site could not start: ' + niceError(e));
      main.appendChild(box);
    });
  }

  wireNav();
  start();
})();
