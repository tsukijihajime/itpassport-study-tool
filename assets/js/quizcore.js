/* 用語クイズの純ロジック（DOM 非依存）。 */
(function (root) {
  'use strict';
  var MASK = '「◯◯」';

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

  /* 説明文中の自身の用語名（日本語名・英語名）を「◯◯」に置換する（答えの漏れ防止）。 */
  function maskPrompt(term) {
    var text = String(term.desc || '');
    var names = [term.name, term.name_en].filter(function (s) { return s && String(s).trim(); })
      .map(String).sort(function (a, b) { return b.length - a.length; });
    if (!names.length) return text;
    return text.replace(new RegExp(names.map(escapeRe).join('|'), 'gi'), MASK);
  }

  function makeTermQuiz(terms, n, rng) {
    if (!terms || terms.length < 4) return [];
    var count = Math.max(0, Math.min(n, terms.length));
    var picked = shuffle(terms, rng).slice(0, count);
    var out = [];
    picked.forEach(function (t) {
      var others = terms.filter(function (o) { return o.id !== t.id && o.name !== t.name; });
      var same = shuffle(others.filter(function (o) { return o.domain === t.domain; }), rng);
      var diff = shuffle(others.filter(function (o) { return o.domain !== t.domain; }), rng);
      var names = [];
      same.concat(diff).forEach(function (o) {
        if (names.length < 3 && names.indexOf(o.name) === -1) names.push(o.name);
      });
      if (names.length < 3) return;
      var choices = shuffle(names.concat([t.name]), rng);
      out.push({ termId: t.id, prompt: maskPrompt(t), choices: choices, answer: choices.indexOf(t.name) });
    });
    return out;
  }

  var api = { shuffle: shuffle, makeTermQuiz: makeTermQuiz };
  var ITP = root.ITP = root.ITP || {};
  for (var k in api) ITP[k] = api[k];
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
