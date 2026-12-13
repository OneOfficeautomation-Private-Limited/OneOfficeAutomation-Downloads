// The downloads pages' own script (served from this site, loaded with defer). Every page works without it; it adds:
//   - Copy buttons beside each SHA-256 (the buttons are drawn hidden and shown here);
//   - the main download for the visitor's system: on a computer that is not Windows, the hero button offers the
//     file for other systems instead (data-alt-* on #main-download);
//   - the browser check on the Verify page: the chosen file's SHA-256 is worked out here (crypto.subtle) and
//     compared with the signed manifest's values (data-known); the file is not uploaded;
//   - for admins of this portal only (the sign-in service's /_sso/me says "Admin"): how often each file was
//     downloaded: from the sign-in service's download log (/_sso/download-counts) with licence-checked downloads,
//     else GitHub's counts (stats.json);
//   - with licence-checked downloads (links to /get/): what the person's licences allow (/_sso/entitlements); a
//     button whose file the licences do not cover says Request access instead. Only a help: /get/ checks again.
(function () {
  'use strict';

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
    return new Promise(function (resolve, reject) {
      var t = document.createElement('textarea');
      t.value = text; t.setAttribute('readonly', ''); t.className = 'sr-only';
      document.body.appendChild(t); t.select();
      try { document.execCommand('copy') ? resolve() : reject(new Error('copy')); } catch (e) { reject(e); } finally { document.body.removeChild(t); }
    });
  }

  function copyButtons() {
    Array.prototype.forEach.call(document.querySelectorAll('button.copy[data-copy]'), function (b) {
      b.hidden = false;
      var label = b.firstChild && b.firstChild.nodeType === 3 ? b.firstChild : null;
      b.addEventListener('click', function () {
        copyText(b.getAttribute('data-copy')).then(function () {
          if (label) { label.nodeValue = 'Copied'; setTimeout(function () { label.nodeValue = 'Copy'; }, 1600); }
        }, function () {
          var code = b.parentNode.querySelector('code');
          if (code && window.getSelection) { var r = document.createRange(); r.selectNodeContents(code); var s = window.getSelection(); s.removeAllRanges(); s.addRange(r); }
        });
      });
    });
  }

  function forThisSystem() {
    var a = document.getElementById('main-download');
    if (!a || !a.getAttribute('data-alt-href')) return;
    var ua = navigator.userAgent || '';
    if (/Windows/i.test(ua) || /Android|iPhone|iPad/i.test(ua)) return; // phones: keep Windows, the usual install
    var label = a.querySelector('.dl-label');
    var sr = a.querySelector('.sr-only');
    var file = document.getElementById('main-file');
    // kept, so the licence check can go back to it when the other file is not in the person's licence
    mainBefore = { href: a.getAttribute('href'), rule: a.getAttribute('data-rule'), label: label ? label.textContent : '', sr: sr ? sr.textContent : '', file: file ? file.textContent : '' };
    a.setAttribute('href', a.getAttribute('data-alt-href'));
    if (a.getAttribute('data-alt-rule')) a.setAttribute('data-rule', a.getAttribute('data-alt-rule'));
    if (label) label.textContent = a.getAttribute('data-alt-label');
    var line = a.getAttribute('data-alt-file') || '';
    if (sr) sr.textContent = ' ' + line.split(' · ')[0];
    if (file) file.textContent = line;
  }
  var mainBefore = null;
  function backToMain(a) {
    var label = a.querySelector('.dl-label');
    var sr = a.querySelector('.sr-only');
    var file = document.getElementById('main-file');
    a.setAttribute('href', mainBefore.href);
    a.setAttribute('data-rule', mainBefore.rule);
    if (label) label.textContent = mainBefore.label;
    if (sr) sr.textContent = mainBefore.sr;
    if (file) file.textContent = mainBefore.file;
    mainBefore = null;
  }

  function hex(buf) {
    return Array.prototype.map.call(new Uint8Array(buf), function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
  }

  function browserCheck() {
    var box = document.getElementById('check-here');
    if (!box || !window.crypto || !crypto.subtle || !window.FileReader) return;
    var known = JSON.parse(box.getAttribute('data-known') || '[]');
    var input = document.getElementById('check-file');
    var out = document.getElementById('check-result');
    box.hidden = false;
    function say(cls, text) { out.className = 'check-result ' + cls; out.textContent = text; }
    input.addEventListener('change', function () {
      var file = input.files && input.files[0];
      if (!file) return;
      say('busy', 'Working out the SHA-256 of ' + file.name + '…');
      file.arrayBuffer().then(function (buf) { return crypto.subtle.digest('SHA-256', buf); }).then(function (d) {
        var sha = hex(d);
        var hit = known.filter(function (k) { return k.sha256 === sha; })[0];
        if (hit) say('pass', 'PASS: this is ' + hit.name + ' of version ' + hit.version + ', as in the signed manifest. SHA-256 ' + sha);
        else if (known.some(function (k) { return k.name === file.name; })) say('fail', 'FAIL: ' + file.name + ' does not match the signed manifest. Do not install it. SHA-256 ' + sha);
        else say('unknown', 'Not one of the files of the release on this site. SHA-256 ' + sha);
      }, function () { say('fail', 'The file could not be read here. Use one of the commands below instead.'); });
    });
  }

  function countsForAdmins() {
    var spots = document.querySelectorAll('[data-count]');
    if (!spots.length || !window.fetch) return;
    fetch('/_sso/me', { credentials: 'same-origin' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (me) {
      var parts = String((me && me.detail) || '').split(' · ');
      if (parts[parts.length - 1] !== 'Admin') return null;
      var stats = function () { return fetch('/stats.json', { credentials: 'same-origin' }).then(function (r) { return r.ok ? r.json() : null; }); };
      return fetch('/_sso/download-counts', { credentials: 'same-origin' }).then(function (r) { return r.ok ? r.json() : stats(); }, stats);
    }).then(function (stats) {
      if (!stats) return;
      var byName = {};
      Object.keys(stats).forEach(function (tag) { Object.keys(stats[tag]).forEach(function (n) { byName[n] = stats[tag][n]; }); });
      Array.prototype.forEach.call(spots, function (s) {
        var n = byName[s.getAttribute('data-count')];
        if (typeof n !== 'number') return;
        s.textContent = n + (n === 1 ? ' download' : ' downloads') + ' (admins only)';
        s.hidden = false;
      });
    }).catch(function () { /* no counts: nothing changes */ });
  }

  // the same words as the page and the sign-in service (src/data/rules.mjs, deploy/vps/sso-gate/downloads.mjs)
  var FEATURES = { workflows: 'Workflows', ai_agents: 'AI agents', event_subscriptions: 'Event subscriptions', git_sync: 'Git sync', insights_business: 'Business insights', sso: 'Single sign-on' };
  function ruleLabel(rule) {
    if (rule === 'public') return 'Everyone signed in';
    var p = String(rule).split(':');
    if (p[0] === 'edition' && p[1]) return p[1].charAt(0).toUpperCase() + p[1].slice(1) + ' licence';
    if (p[0] === 'feature' && p[1]) return 'Licence with ' + (FEATURES[p[1]] || p[1].replace(/_/g, ' '));
    return 'Any licence';
  }
  function allows(rule, e) {
    if (rule === 'public' || e.all) return true;
    var p = String(rule).split(':');
    if (p[0] === 'edition') return (e.editions || []).some(function (x) { return String(x).toLowerCase() === String(p[1]).toLowerCase(); });
    if (p[0] === 'feature') return (e.features || []).indexOf(p[1]) >= 0;
    return e.any_licence === true;
  }

  function byLicence() {
    var links = Array.prototype.filter.call(document.querySelectorAll('a[data-rule]'), function (a) { return /^\/get\//.test(a.getAttribute('href') || ''); });
    if (!links.length || !window.fetch) return;
    fetch('/_sso/entitlements', { credentials: 'same-origin' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (e) {
      // not checked (Licenses did not answer) or not complete: the buttons stay; /get/ says what to do
      if (!e || !e.checked || !e.complete) return;
      var ask = /^https:\/\//.test(e.request_url || '') ? e.request_url : null;
      links.forEach(function (a) {
        // the file for this computer is not in the licence but the usual one is: offer the usual one
        if (a.id === 'main-download' && mainBefore && !allows(a.getAttribute('data-rule'), e) && allows(mainBefore.rule, e)) backToMain(a);
        var rule = a.getAttribute('data-rule');
        if (allows(rule, e)) return;
        var needs = 'Not in your licence: needs ' + ruleLabel(rule);
        a.classList.add('dl-request');
        a.setAttribute('title', needs);
        if (ask) a.setAttribute('href', ask);
        a.removeAttribute('data-alt-href');
        var label = a.querySelector('.dl-label');
        if (label) label.textContent = 'Request access';
        else {
          var sr0 = a.querySelector('.sr-only');
          Array.prototype.forEach.call(a.childNodes, function (n) { if (n.nodeType === 3) n.nodeValue = ''; });
          a.insertBefore(document.createTextNode('Request access'), sr0);
        }
        var sr = a.querySelector('.sr-only');
        if (sr) sr.textContent = ' for ' + sr.textContent.trim() + '. ' + needs;
      });
    }).catch(function () { /* nothing changes: /get/ still checks */ });
  }

  function ready() { copyButtons(); forThisSystem(); browserCheck(); countsForAdmins(); byLicence(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready); else ready();
})();
