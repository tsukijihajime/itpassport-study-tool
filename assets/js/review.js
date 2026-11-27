/* 復習。reviewQuestions は DOM 非依存の純関数、下部が DOM 配線（Node では実行しない）。 */
(function (root) {
  'use strict';

  /* wrongIds の順に、questions に存在する問題だけを返す。未知 id は除外、重複は 1 問。入力は変更しない。 */
  function reviewQuestions(questions, wrongIds) {
    var byId = {};
    (questions || []).forEach(function (q) { byId[q.id] = q; });
    var seen = {}, out = [];
    (wrongIds || []).forEach(function (id) {
      if (byId[id] && !seen[id]) { seen[id] = true; out.push(byId[id]); }
    });
    return out;
  }

  function reviewHeading(count) { return '復習する問題が ' + count + ' 問あります'; }
  function reviewSummary(remain) { return 'あと ' + remain + ' 問が復習対象です。'; }

  var api = { reviewQuestions: reviewQuestions, reviewHeading: reviewHeading, reviewSummary: reviewSummary };
  var ITP = root.ITP = root.ITP || {};
  for (var k in api) ITP[k] = api[k];
  if (typeof module !== 'undefined' && module.exports) module.exports = api;

  /* ---- DOM 配線 ---- */
  if (typeof document === 'undefined') return;
  var dataEl = document.getElementById('itp-data');
  var app = document.getElementById('review-app');
  if (!dataEl || !app || !ITP.store || !ITP.recordAnswer || !ITP.wrongIds || !ITP.qview) return;

  var SESSION_SIZE = 10; /* 問題演習と同じ 1 回の上限 */
  var data = JSON.parse(dataEl.textContent);
  var allQuestions = data.questions || [];
  var termNames = {};
  (data.terms || []).forEach(function (t) { termNames[t.id] = t.name; });
  var el = ITP.qview.el;

  function $(id) { return document.getElementById(id); }
  var headEl = $('review-head'), progressEl = $('review-progress'), emptyEl = $('review-empty');
  var cardEl = $('review-card'), stemEl = $('review-stem'), figEl = $('review-figure');
  var choicesEl = $('review-choices'), fbEl = $('review-feedback'), sumEl = $('review-summary');

  var session = [], idx = 0, correct = 0;

  var view = ITP.qview.create({
    stemEl: stemEl, figEl: figEl, choicesEl: choicesEl, fbEl: fbEl, termNames: termNames,
    onAnswer: function (ok, q) {
      if (ok) correct++;
      ITP.recordAnswer(ITP.store, q.id, ok);
    },
    onNext: function () {
      if (idx + 1 >= session.length) { finish(); return; }
      idx++;
      showQuestion();
      stemEl.focus();
    },
    nextLabel: function () { return idx + 1 >= session.length ? '結果を見る' : '次へ'; }
  });

  function pending() { return reviewQuestions(allQuestions, ITP.wrongIds(ITP.store)); }

  function showEmpty() {
    headEl.hidden = true;
    progressEl.hidden = true;
    cardEl.hidden = true;
    sumEl.hidden = true;
    emptyEl.hidden = false;
  }

  function start() {
    var list = pending();
    if (!list.length) { showEmpty(); return; }
    session = list.slice(0, SESSION_SIZE);
    idx = 0; correct = 0;
    emptyEl.hidden = true;
    sumEl.hidden = true;
    headEl.textContent = reviewHeading(list.length);
    headEl.hidden = false;
    progressEl.hidden = false;
    showQuestion();
    stemEl.focus();
  }

  function showQuestion() {
    progressEl.textContent = '第 ' + (idx + 1) + ' 問 / ' + session.length + ' 問';
    cardEl.hidden = false;
    view.show(session[idx]);
  }

  function finish() {
    var remain = pending().length;
    headEl.hidden = true; /* 終了サマリの残数と食い違わないよう隠す。続行時は start() が再表示 */
    cardEl.hidden = true;
    progressEl.textContent = '終了';
    sumEl.textContent = '';
    sumEl.appendChild(el('h2', null, '復習の結果'));
    sumEl.appendChild(el('p', 'quiz-score', correct + ' / ' + session.length + ' 問正解'));
    sumEl.appendChild(el('p', null, reviewSummary(remain)));
    var focusEl;
    if (remain > 0) {
      focusEl = el('button', 'quiz-next', '続けて復習する');
      focusEl.type = 'button';
      focusEl.addEventListener('click', start);
      sumEl.appendChild(focusEl);
    } else {
      sumEl.appendChild(el('p', null, '復習する問題はすべて解き終わりました。'));
    }
    sumEl.hidden = false;
    (focusEl || sumEl.firstChild).tabIndex = focusEl ? 0 : -1;
    (focusEl || sumEl.firstChild).focus();
  }

  start();
})(typeof window !== 'undefined' ? window : globalThis);
