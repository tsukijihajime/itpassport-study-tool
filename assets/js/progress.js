/* 学習進捗。store は引数で受け取る（storage.js に依存しない）。 */
(function (root) {
  'use strict';
  var KEY = 'progress';

  function isPlainObject(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }

  /* 保存値を { answered: {id: {correct, ts}}, wrong: [id] } の形に正規化する。
     壊れた部分（配列・null・型違い）は捨てて初期形から続行し、読める記録は残す。 */
  function load(store) {
    var raw = store.get(KEY, null);
    var p = isPlainObject(raw) ? raw : {};
    var answered = {};
    if (isPlainObject(p.answered)) {
      Object.keys(p.answered).forEach(function (id) {
        if (isPlainObject(p.answered[id])) answered[id] = p.answered[id];
      });
    }
    var wrong = Array.isArray(p.wrong)
      ? p.wrong.filter(function (id, i, a) { return typeof id === 'string' && a.indexOf(id) === i; })
      : [];
    p.answered = answered;
    p.wrong = wrong;
    return p;
  }

  function recordAnswer(store, qid, correct) {
    var p = load(store);
    p.answered[qid] = { correct: !!correct, ts: Date.now() };
    var i = p.wrong.indexOf(qid);
    if (correct) {
      if (i >= 0) p.wrong.splice(i, 1);
    } else if (i < 0) {
      p.wrong.push(qid);
    }
    store.set(KEY, p);
  }

  function wrongIds(store) {
    return load(store).wrong.slice();
  }

  function answeredIds(store) {
    return Object.keys(load(store).answered);
  }

  function summary(store) {
    var p = load(store);
    var ids = Object.keys(p.answered);
    var correct = 0;
    for (var i = 0; i < ids.length; i++) if (p.answered[ids[i]].correct === true) correct++;
    return { answered: ids.length, correct: correct, wrong: p.wrong.length };
  }

  var api = { recordAnswer: recordAnswer, wrongIds: wrongIds, answeredIds: answeredIds, summary: summary };
  var ITP = root.ITP = root.ITP || {};
  for (var k in api) ITP[k] = api[k];
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
