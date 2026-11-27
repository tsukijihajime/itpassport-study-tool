/* 用語クイズの純ロジック（DOM 非依存）。 */
(function (root) {
  'use strict';
  var MASK = '「◯◯」';
  var MASK_BARE = '◯◯';            /* 長い語（著作権法など）の一部を伏せるときは括弧を付けない */
  var ASCII_ONLY = /^[\x00-\x7F]+$/;
  var LETTER = /[A-Za-z]/;
  var WORD_JA = /[\u3005\u30A0-\u30FF\u4E00-\u9FFF\uFF66-\uFF9F]/;  /* 漢字・カタカナ（語の続き） */

  /* Fisher-Yates。元配列は変更せず新しい配列を返す。 */
  function shuffle(arr, rng) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(rng() * (i + 1));
      var tmp = a[i]; a[i] = a[j]; a[j] = tmp;
    }
    return a;
  }

  function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

  /* 用語の呼び名すべて（name・name_en・aliases）。長い順（長い名前を先に照合する）。 */
  function termNames(term) {
    var list = [term.name, term.name_en].concat(Array.isArray(term.aliases) ? term.aliases : []);
    var seen = {}, out = [];
    list.forEach(function (s) {
      if (typeof s !== 'string' || !s.trim()) return;
      var key = s.toLowerCase();
      if (!seen[key]) { seen[key] = true; out.push(s); }
    });
    return out.sort(function (a, b) { return b.length - a.length; });
  }

  /* text 中の names の出現をたどり、onHit(一致文字列, 直前の文字, 直後の文字) の戻り値で置き換える。
     ASCII だけの名前は、前後が英字のとき（macOS の OS など）は語の一部とみなして一致にしない。 */
  function scanNames(text, names, onHit) {
    if (!names.length) return text;
    var re = new RegExp(names.map(escapeRe).join('|'), 'gi');
    return text.replace(re, function (m, offset, str) {
      var before = str.charAt(offset - 1), after = str.charAt(offset + m.length);
      if (ASCII_ONLY.test(m) && (LETTER.test(before) || LETTER.test(after))) return m;
      return onHit(m, before, after);
    });
  }

  /* 説明文中の自身の呼び名（name・name_en・aliases）を伏せる（答えの漏れ防止）。
     漢字・カタカナに続いて長い語の一部になっている所（著作権法など）は、名前の部分だけを括弧なしの ◯◯ にする。 */
  function maskPrompt(term) {
    return scanNames(String(term.desc || ''), termNames(term), function (m, before, after) {
      return WORD_JA.test(before) || WORD_JA.test(after) ? MASK_BARE : MASK;
    });
  }

  /* text に用語 term の呼び名が出ているか（maskPrompt と同じ境界の規則）。 */
  function mentions(text, term) {
    var hit = false;
    scanNames(String(text || ''), termNames(term), function (m) { hit = true; return m; });
    return hit;
  }

  /* 誤答の候補順: 出題文に名前が出ない用語を優先し（同分野 → 他分野）、
     それで 3 つに足りないときだけ出題文に出る用語を使う（同分野 → 他分野）。 */
  function makeTermQuiz(terms, n, rng) {
    if (!terms || terms.length < 4) return [];
    var count = Math.max(0, Math.min(n, terms.length));
    var picked = shuffle(terms, rng).slice(0, count);
    var out = [];
    picked.forEach(function (t) {
      var prompt = maskPrompt(t);
      var others = terms.filter(function (o) { return o.id !== t.id && o.name !== t.name; });
      var clean = others.filter(function (o) { return !mentions(prompt, o); });
      var named = others.filter(function (o) { return mentions(prompt, o); });
      function byDomain(list, same) {
        return shuffle(list.filter(function (o) { return (o.domain === t.domain) === same; }), rng);
      }
      var order = byDomain(clean, true).concat(byDomain(clean, false), byDomain(named, true), byDomain(named, false));
      var names = [];
      order.forEach(function (o) {
        if (names.length < 3 && names.indexOf(o.name) === -1) names.push(o.name);
      });
      if (names.length < 3) return;
      var choices = shuffle(names.concat([t.name]), rng);
      out.push({ termId: t.id, prompt: prompt, choices: choices, answer: choices.indexOf(t.name) });
    });
    return out;
  }

  var api = { shuffle: shuffle, makeTermQuiz: makeTermQuiz, termMentions: mentions };
  var ITP = root.ITP = root.ITP || {};
  for (var k in api) ITP[k] = api[k];
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
