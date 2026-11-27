/* 問題演習。selectPractice は DOM 非依存の純関数、下部が DOM 配線（Node では実行しない）。 */
(function (root) {
  'use strict';

  function shuffle(arr, rng) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(rng() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  /* 分野・中分類で絞り込み、rng でシャッフルする。unansweredFirst なら未回答を先に並べる。
     入力は変更しない。該当なしは []。 */
  function selectPractice(questions, opts, rng) {
    opts = opts || {};
    var picked = (questions || []).filter(function (q) {
      return (!opts.domain || q.domain === opts.domain) &&
             (!opts.category || q.category === opts.category);
    });
    var out = shuffle(picked, rng);
    if (opts.unansweredFirst) {
      var done = {};
      (opts.answeredIds || []).forEach(function (id) { done[id] = true; });
      out = out.filter(function (q) { return !done[q.id]; })
        .concat(out.filter(function (q) { return done[q.id]; }));
    }
    return out;
  }

  var api = { selectPractice: selectPractice };
  var ITP = root.ITP = root.ITP || {};
  for (var k in api) ITP[k] = api[k];
  if (typeof module !== 'undefined' && module.exports) module.exports = api;

  /* ---- DOM 配線 ---- */
  if (typeof document === 'undefined') return;
  var dataEl = document.getElementById('itp-data');
  var app = document.getElementById('practice-app');
  if (!dataEl || !app || !ITP.store || !ITP.recordAnswer || !ITP.qview) return;

  var SESSION_SIZE = 10;
  var data = JSON.parse(dataEl.textContent);
  var allQuestions = data.questions || [];
  var termNames = {};
  (data.terms || []).forEach(function (t) { termNames[t.id] = t.name; });

  function $(id) { return document.getElementById(id); }
  var setupEl = $('practice-setup'), domainEl = $('practice-domain'), catEl = $('practice-category');
  var unansEl = $('practice-unanswered'), startEl = $('practice-start'), matchEl = $('practice-match');
  var statusEl = $('practice-status'), progressEl = $('practice-progress');
  var timeEl = $('practice-time'), accEl = $('practice-accuracy');
  var cardEl = $('practice-card'), stemEl = $('practice-stem'), figEl = $('practice-figure');
  var choicesEl = $('practice-choices'), fbEl = $('practice-feedback'), sumEl = $('practice-summary');

  var session = [], idx = 0, correct = 0, answered = 0, missed = [];
  var startedAt = 0, timer = null;
  var view = ITP.qview.create({
    stemEl: stemEl, figEl: figEl, choicesEl: choicesEl, fbEl: fbEl, termNames: termNames,
    onAnswer: onAnswer, onNext: onNext,
    nextLabel: function () { return idx + 1 >= session.length ? '結果を見る' : '次へ'; }
  });

  var el = ITP.qview.el;
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function renderTime() {
    var s = Math.floor((Date.now() - startedAt) / 1000);
    timeEl.textContent = pad(Math.floor(s / 60)) + ':' + pad(s % 60);
  }
  function renderAccuracy() {
    accEl.textContent = answered
      ? '正答率 ' + Math.round(correct * 100 / answered) + '%（' + correct + '/' + answered + '）'
      : '正答率 -';
  }
  function stopTimer() { if (timer) { clearInterval(timer); timer = null; } }

  function answeredIds() {
    return ITP.answeredIds ? ITP.answeredIds(ITP.store) : [];
  }

  function refreshCategories() {
    var d = domainEl.value, seen = {}, cats = [];
    allQuestions.forEach(function (q) {
      if ((!d || q.domain === d) && !seen[q.category]) { seen[q.category] = true; cats.push(q.category); }
    });
    cats.sort();
    var prev = catEl.value;
    catEl.textContent = '';
    var all = el('option', null, 'すべて');
    all.value = '';
    catEl.appendChild(all);
    cats.forEach(function (c) {
      var o = el('option', null, c);
      o.value = c;
      catEl.appendChild(o);
    });
    if (cats.indexOf(prev) >= 0) catEl.value = prev;
    refreshMatch();
  }

  function refreshMatch() {
    var n = selectPractice(allQuestions, { domain: domainEl.value, category: catEl.value }, Math.random).length;
    matchEl.textContent = n
      ? '該当 ' + n + ' 問（1 回につき最大 ' + SESSION_SIZE + ' 問）'
      : 'この条件に合う問題はありません。';
    startEl.disabled = n === 0;
  }

  function start() {
    session = selectPractice(allQuestions, {
      domain: domainEl.value, category: catEl.value,
      unansweredFirst: unansEl.checked, answeredIds: answeredIds()
    }, Math.random).slice(0, SESSION_SIZE);
    if (!session.length) { refreshMatch(); return; }
    idx = 0; correct = 0; answered = 0; missed = [];
    sumEl.hidden = true;
    setupEl.hidden = true;
    statusEl.hidden = false;
    stopTimer();
    startedAt = Date.now();
    renderTime();
    timer = setInterval(renderTime, 1000);
    renderAccuracy();
    showQuestion();
    stemEl.focus();
  }

  function showQuestion() {
    var q = session[idx];
    progressEl.textContent = '第 ' + (idx + 1) + ' 問 / ' + session.length + ' 問';
    cardEl.hidden = false;
    view.show(q);
  }

  function onAnswer(ok, q) {
    answered++;
    if (ok) correct++; else missed.push(q);
    ITP.recordAnswer(ITP.store, q.id, ok);
    renderAccuracy();
  }

  function onNext() {
    if (idx + 1 >= session.length) { finish(); return; }
    idx++;
    showQuestion();
    stemEl.focus();
  }

  function finish() {
    stopTimer();
    renderTime();
    cardEl.hidden = true;
    progressEl.textContent = '終了';
    sumEl.textContent = '';
    sumEl.appendChild(el('h2', null, '結果'));
    sumEl.appendChild(el('p', 'quiz-score', correct + ' / ' + session.length + ' 問正解（正答率 ' +
      Math.round(correct * 100 / session.length) + '%）'));
    sumEl.appendChild(el('p', 'muted', '所要時間 ' + timeEl.textContent));
    if (missed.length) {
      sumEl.appendChild(el('h3', null, '間違えた問題（要復習に入りました）'));
      var ul = el('ul', 'quiz-missed');
      missed.forEach(function (q) { ul.appendChild(el('li', null, q.q)); });
      sumEl.appendChild(ul);
    } else {
      sumEl.appendChild(el('p', null, '全問正解です。'));
    }
    var again = el('button', 'quiz-next', '条件を選び直す');
    again.type = 'button';
    again.addEventListener('click', function () {
      sumEl.hidden = true;
      statusEl.hidden = true;
      setupEl.hidden = false;
      refreshMatch();
      startEl.focus();
    });
    sumEl.appendChild(again);
    sumEl.hidden = false;
    again.focus();
  }

  domainEl.addEventListener('change', refreshCategories);
  catEl.addEventListener('change', refreshMatch);
  startEl.addEventListener('click', start);
  refreshCategories();
})(typeof window !== 'undefined' ? window : globalThis);
