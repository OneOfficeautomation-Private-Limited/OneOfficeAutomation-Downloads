// The releases list (render.mjs allPage) in the browser. The site is static, so the page is built for the plain
// address only; this script reads the address (?q=…&product=…&channel=…&line=…&platform=…&page=2&per=50), filters
// the rows kept in <template id="dl-rows"> and redraws the table, the chips, the count and the pager in the page
// kit's own markup. The words come from the page (data-words), so no English lives here. Without the script the
// plain first page still works.
(function () {
  'use strict';
  var PER_PAGE = [25, 50, 100];

  function esc(v) {
    return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function fill(s, vars) {
    return String(s).replace(/\{(\w+)\}/g, function (m, k) { return k in vars ? String(vars[k]) : m; });
  }

  function run() {
    var box = document.querySelector('.dl-list');
    var tpl = document.getElementById('dl-rows');
    if (!box || !tpl || !tpl.content) return;
    var all = Array.prototype.slice.call(tpl.content.querySelectorAll('tr'));
    if (!all.length) return;
    var base = box.getAttribute('data-base') || location.pathname;
    var filters = JSON.parse(box.getAttribute('data-filters') || '[]');
    var w = JSON.parse(box.getAttribute('data-words') || '{}');
    var query = new URLSearchParams(location.search);

    // the state, read the same way as kit.mjs listState
    var n = function (v, d) { var x = Number(v); return Number.isInteger(x) && x > 0 ? x : d; };
    var st = { q: (query.get('q') || '').trim(), page: n(query.get('page'), 1), per: 25, f: {} };
    if (PER_PAGE.indexOf(n(query.get('per'), 0)) >= 0) st.per = n(query.get('per'), 25);
    filters.forEach(function (f) {
      var v = query.get(f.name);
      if (v && f.options.some(function (o) { return String(o.value) === v; })) st.f[f.name] = v;
    });
    var active = Object.keys(st.f).length > 0;
    if (!st.q && !active && st.page === 1 && st.per === 25) return; // the page as built is right

    // hrefWith: the query with changes (null removes); page goes back to 1 unless it is changed itself
    function hrefWith(changes) {
      var q = new URLSearchParams(query.toString());
      if (!('page' in changes)) q.delete('page');
      Object.keys(changes).forEach(function (k) {
        var v = changes[k];
        if (v === null || v === undefined || v === '') q.delete(k); else q.set(k, String(v));
      });
      var s = q.toString();
      return s ? base + '?' + s : base;
    }

    // filter, then cut one page
    var words = st.q.toLowerCase().split(/\s+/).filter(Boolean);
    var hits = all.filter(function (tr) {
      var hay = tr.getAttribute('data-find') || '';
      if (!words.every(function (x) { return hay.indexOf(x) >= 0; })) return false;
      return Object.keys(st.f).every(function (k) { return tr.getAttribute('data-' + k) === st.f[k]; });
    });
    var total = hits.length;
    var pages = Math.max(1, Math.ceil(total / st.per));
    var page = Math.min(st.page, pages);
    var start = (page - 1) * st.per;
    var shown = hits.slice(start, start + st.per);
    var from = total ? start + 1 : 0;
    var to = Math.min(start + st.per, total);

    // the toolbar shows the state
    var form = box.querySelector('form.ok-filters');
    if (form) {
      var qIn = form.querySelector('input[name="q"]');
      if (qIn) qIn.value = st.q;
      filters.forEach(function (f) {
        var sel = form.querySelector('select[name="' + f.name + '"]');
        if (sel) sel.value = st.f[f.name] || '';
      });
      if (query.get('per') && !form.querySelector('input[name="per"]')) {
        var h = document.createElement('input');
        h.type = 'hidden'; h.name = 'per'; h.value = String(st.per);
        form.insertBefore(h, form.firstChild);
      }
    }

    // chips, Clear all, count
    var clearChanges = { q: null };
    filters.forEach(function (f) { clearChanges[f.name] = null; });
    var chips = [];
    if (st.q) chips.push('<span class="ok-chip">“' + esc(st.q) + '”<a href="' + esc(hrefWith({ q: null })) + '" aria-label="' + esc(fill(w['kit.removeFilter'], { label: st.q })) + '">×</a></span>');
    filters.forEach(function (f) {
      var v = st.f[f.name];
      if (!v) return;
      var opt = f.options.filter(function (o) { return String(o.value) === v; })[0];
      var label = f.label + ': ' + (opt ? opt.label : v);
      var ch = {}; ch[f.name] = null;
      chips.push('<span class="ok-chip">' + esc(label) + '<a href="' + esc(hrefWith(ch)) + '" aria-label="' + esc(fill(w['kit.removeFilter'], { label: label })) + '">×</a></span>');
    });
    var clearAll = chips.length ? '<a class="ok-clear" href="' + esc(hrefWith(clearChanges)) + '">' + esc(w['kit.clearAll']) + '</a>' : '';
    var status = box.querySelector('.ok-status');
    if (status) status.innerHTML = chips.join('') + clearAll + '<span class="ok-count" role="status">' + esc(fill(w['kit.showing'], { from: from, to: to, total: total })) + '</span>';

    // the table, numbered on from the page's first row, or the empty message
    var results = box.querySelector('.ok-results');
    var tableBox = box.querySelector('.ok-table-box');
    var empty = box.querySelector('.ok-empty');
    if (empty) empty.parentNode.removeChild(empty);
    if (tableBox) {
      var tbody = tableBox.querySelector('tbody');
      while (tbody.firstChild) tbody.removeChild(tbody.firstChild);
      shown.forEach(function (tr, i) {
        var row = document.importNode(tr, true);
        var no = row.querySelector('.ok-num');
        if (no) no.textContent = String(from + i);
        tbody.appendChild(row);
      });
      tableBox.hidden = total === 0;
    }
    if (!total && results) {
      var div = document.createElement('div');
      div.className = 'ok-empty';
      div.innerHTML = '<strong>' + esc(w['kit.none']) + '</strong><p>' + esc(w['kit.noneHint']) + '</p>' + clearAll;
      results.insertBefore(div, results.firstChild);
    }

    // the pager (rows per page, page numbers), as kit.mjs draws it
    var old = box.querySelector('.ok-pager');
    if (old) old.parentNode.removeChild(old);
    if (total && results) {
      var links = [];
      var win = [1, pages, page - 1, page, page + 1].filter(function (x, i, a) { return x >= 1 && x <= pages && a.indexOf(x) === i; }).sort(function (a, b) { return a - b; });
      var last = 0;
      win.forEach(function (x) {
        if (x - last > 1) links.push('<span class="ok-gap">…</span>');
        links.push(x === page ? '<span class="ok-page" aria-current="page">' + x + '</span>' : '<a class="ok-page" href="' + esc(hrefWith({ page: x })) + '">' + x + '</a>');
        last = x;
      });
      var prev = page > 1 ? '<a class="ok-page" href="' + esc(hrefWith({ page: page - 1 })) + '" aria-label="' + esc(w['kit.prev']) + '">‹</a>' : '<span class="ok-page ok-off" aria-hidden="true">‹</span>';
      var next = page < pages ? '<a class="ok-page" href="' + esc(hrefWith({ page: page + 1 })) + '" aria-label="' + esc(w['kit.next']) + '">›</a>' : '<span class="ok-page ok-off" aria-hidden="true">›</span>';
      var per = PER_PAGE.map(function (x) { return x === st.per ? '<span aria-current="true">' + x + '</span>' : '<a href="' + esc(hrefWith({ per: x })) + '">' + x + '</a>'; }).join('');
      var nav = document.createElement('nav');
      nav.className = 'ok-pager';
      nav.setAttribute('aria-label', w['kit.page']);
      nav.innerHTML = '<span class="ok-per">' + esc(w['kit.rowsPerPage']) + ' ' + per + '</span><span class="ok-pages">' + prev + links.join('') + next + '</span>';
      results.appendChild(nav);
    }

    // the grouped list marks the entry whose filters are the ones in the address
    Array.prototype.forEach.call(box.querySelectorAll('.ok-groups a'), function (a) {
      var q = new URLSearchParams(a.getAttribute('href').split('?')[1] || '');
      var same = !st.q && filters.every(function (f) { return (q.get(f.name) || '') === (st.f[f.name] || ''); });
      if (same) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run); else run();
}());
