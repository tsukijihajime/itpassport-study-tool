/* 学習進捗。store は引数で受け取る（storage.js に依存しない）。 */
(function (root) {
  'use strict';
  var KEY = 'progress';

  function load(store) {
    var p = store.get(KEY, null);
    if (!p || typeof p !== 'object') p = {};
    if (!p.answered || typeof p.answered !== 'object') p.answered = {};
    if (!Array.isArray(p.wrong)) p.wrong = [];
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
    for (var i = 0; i < ids.length; i++) if (p.answered[ids[i]].correct) correct++;
    return { answered: ids.length, correct: correct, wrong: p.wrong.length };
  }

  var api = { recordAnswer: recordAnswer, wrongIds: wrongIds, answeredIds: answeredIds, summary: summary };
  var ITP = root.ITP = root.ITP || {};
  for (var k in api) ITP[k] = api[k];
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
