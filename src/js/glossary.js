/* 用語集: 検索・絞り込み・ソートの純ロジック（DOM 非依存）と、DOM 配線（DOM がある時のみ）。 */
(function (root) {
  'use strict';
  var DOMAIN_ORDER = ['strategy', 'management', 'technology'];
  var IMPORTANCE_ORDER = ['◎', '○', '△'];
  var DOMAIN_LABEL = { strategy: 'ストラテジ系', management: 'マネジメント系', technology: 'テクノロジ系' };

  function filterTerms(terms, opts) {
    opts = opts || {};
    var q = String(opts.query || '').trim().toLowerCase();
    var domain = opts.domain || '';
    var importance = opts.importance || '';
    return terms.filter(function (t) {
      if (domain && t.domain !== domain) return false;
      if (importance && t.importance !== importance) return false;
      if (!q) return true;
      var aliases = Array.isArray(t.aliases) ? t.aliases : [];
      return [t.name, t.name_en, t.desc, t.plain].concat(aliases).some(function (s) {
        return String(s || '').toLowerCase().indexOf(q) !== -1;
      });
    });
  }

  function rank(list, v) {
    var i = list.indexOf(v);
    return i === -1 ? list.length : i;
  }

  /* 重要度 ◎→○→△、分野順、名前（日本語照合）。元の配列は変更しない。 */
  function sortTerms(terms) {
    return terms.slice().sort(function (a, b) {
      return rank(IMPORTANCE_ORDER, a.importance) - rank(IMPORTANCE_ORDER, b.importance) ||
        rank(DOMAIN_ORDER, a.domain) - rank(DOMAIN_ORDER, b.domain) ||
        String(a.name).localeCompare(String(b.name), 'ja');
    });
  }

  var api = { filterTerms: filterTerms, sortTerms: sortTerms };
  var ITP = root.ITP = root.ITP || {};
  for (var k in api) ITP[k] = api[k];
  if (typeof module !== 'undefined' && module.exports) module.exports = api;

  /* ---- DOM 配線（ブラウザのみ） ---- */
  if (typeof document === 'undefined') return;
  var dataEl = document.getElementById('itp-data');
  var listEl = document.getElementById('term-list');
  if (!dataEl || !listEl) return;

  var terms = sortTerms(JSON.parse(dataEl.textContent));
  var byId = {};
  terms.forEach(function (t) { byId[t.id] = t; });

  var queryEl = document.getElementById('term-query');
  var domainEl = document.getElementById('term-domain');
  var importanceEl = document.getElementById('term-importance');
  var countEl = document.getElementById('term-count');
  var detailEl = document.getElementById('term-detail');
  var detailPane = document.getElementById('detail-pane');
  var placeholderEl = document.getElementById('term-placeholder');
  var narrow = window.matchMedia('(max-width: 600px)');
  var selectedId = '';

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function currentFilter() {
    return { query: queryEl.value, domain: domainEl.value, importance: importanceEl.value };
  }

  /* 詳細の置き場所: 広い画面は右ペイン、狭い画面は選択項目の直下（項目が絞り込みで消えていれば一覧の下）。 */
  function placeDetail() {
    detailEl.hidden = !selectedId;
    placeholderEl.hidden = !!selectedId || narrow.matches;
    if (!selectedId) { detailPane.appendChild(detailEl); return; }
    var li = listEl.querySelector('li[data-id="' + selectedId + '"]');
    if (narrow.matches) {
      if (li) li.appendChild(detailEl);
      else listEl.parentNode.appendChild(detailEl);
    } else {
      detailPane.appendChild(detailEl);
    }
  }

  function renderDetail() {
    detailEl.textContent = '';
    var t = byId[selectedId];
    if (!t) return;
    detailEl.appendChild(el('h2', 'term-name', t.name));
    if (t.name_en) detailEl.appendChild(el('p', 'term-en', t.name_en));
    var meta = el('p', 'term-meta');
    ['重要度 ' + t.importance, DOMAIN_LABEL[t.domain] || t.domain, t.category].forEach(function (s) {
      if (s) meta.appendChild(el('span', 'badge', s));
    });
    detailEl.appendChild(meta);

    detailEl.appendChild(el('h3', null, 'やさしい言い換え'));
    detailEl.appendChild(el('p', 'term-plain', t.plain));
    detailEl.appendChild(el('h3', null, '説明'));
    detailEl.appendChild(el('p', null, t.desc));

    var rel = (t.related || []).filter(function (id) { return byId[id]; });
    if (rel.length) {
      detailEl.appendChild(el('h3', null, '関連語'));
      var ul = el('ul', 'chips');
      rel.forEach(function (id) {
        var li = el('li');
        var b = el('button', 'chip', byId[id].name);
        b.type = 'button';
        b.addEventListener('click', function () { jumpTo(id); });
        li.appendChild(b);
        ul.appendChild(li);
      });
      detailEl.appendChild(ul);
    }
  }

  function renderList() {
    /* 詳細を一覧の外へ退避してから一覧を作り直す */
    detailPane.appendChild(detailEl);
    var shown = filterTerms(terms, currentFilter());
    countEl.textContent = shown.length + ' 件 / 全 ' + terms.length + ' 件';
    listEl.textContent = '';
    shown.forEach(function (t) {
      var li = el('li', 'term-item');
      li.setAttribute('data-id', t.id);
      var b = el('button', 'term-btn');
      b.type = 'button';
      b.appendChild(el('span', 'term-imp', t.importance));
      b.appendChild(el('span', 'term-label', t.name));
      b.appendChild(el('span', 'term-dom', DOMAIN_LABEL[t.domain] || t.domain));
      if (t.id === selectedId) b.setAttribute('aria-current', 'true');
      b.addEventListener('click', function () { select(t.id, false); });
      li.appendChild(b);
      listEl.appendChild(li);
    });
    if (!shown.length) listEl.appendChild(el('li', 'muted', '該当する用語がありません。'));
    placeDetail();
  }

  function markCurrent() {
    var btns = listEl.querySelectorAll('.term-btn');
    for (var i = 0; i < btns.length; i++) {
      var on = btns[i].parentNode.getAttribute('data-id') === selectedId;
      if (on) btns[i].setAttribute('aria-current', 'true');
      else btns[i].removeAttribute('aria-current');
    }
  }

  function select(id, focusItem) {
    if (!byId[id]) return;
    selectedId = id;
    try { history.replaceState(null, '', '#' + id); } catch (e) { /* 保存不可環境では無視 */ }
    renderDetail();
    markCurrent();
    placeDetail();
    if (focusItem) {
      var li = listEl.querySelector('li[data-id="' + id + '"]');
      var btn = li && li.querySelector('.term-btn');
      if (btn) {
        btn.focus();
        if (btn.scrollIntoView) btn.scrollIntoView({ block: 'nearest' });
      }
    }
  }

  /* 関連語・ハッシュ: 絞り込みで隠れていれば解除して一覧に出し、選択する */
  function jumpTo(id) {
    var t = byId[id];
    if (!t) return;
    if (filterTerms([t], currentFilter()).length === 0) {
      queryEl.value = ''; domainEl.value = ''; importanceEl.value = '';
      renderList();
    }
    select(id, true);
  }

  function fromHash() {
    var id = '';
    try { id = decodeURIComponent((location.hash || '').replace(/^#/, '')); } catch (e) { return; }
    if (byId[id]) jumpTo(id);
  }

  [queryEl, domainEl, importanceEl].forEach(function (c) {
    c.addEventListener(c === queryEl ? 'input' : 'change', renderList);
  });
  if (narrow.addEventListener) narrow.addEventListener('change', placeDetail);
  window.addEventListener('hashchange', fromHash);

  renderList();
  fromHash();
})(typeof window !== 'undefined' ? window : globalThis);
