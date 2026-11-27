/* 用語クイズの DOM 配線。結果は進捗に保存しない。 */
(function () {
  'use strict';
  if (typeof document === 'undefined') return;
  var dataEl = document.getElementById('itp-data');
  var app = document.getElementById('quiz-app');
  if (!dataEl || !app || !window.ITP || !ITP.makeTermQuiz) return;

  var SET_SIZE = 10;
  var terms = JSON.parse(dataEl.textContent);
  var byId = {};
  terms.forEach(function (t) { byId[t.id] = t; });

  var progressEl = document.getElementById('quiz-progress');
  var timeEl = document.getElementById('quiz-time');
  var accEl = document.getElementById('quiz-accuracy');
  var qEl = document.getElementById('quiz-question');
  var promptEl = document.getElementById('quiz-prompt');
  var choicesEl = document.getElementById('quiz-choices');
  var fbEl = document.getElementById('quiz-feedback');
  var sumEl = document.getElementById('quiz-summary');

  var questions = [], idx = 0, correct = 0, answered = 0, missed = [];
  var startedAt = 0, timer = null;

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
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

  function start() {
    questions = ITP.makeTermQuiz(terms, SET_SIZE, Math.random);
    idx = 0; correct = 0; answered = 0; missed = [];
    sumEl.hidden = true;
    stopTimer();
    if (!questions.length) {
      qEl.hidden = true;
      progressEl.textContent = '出題できる用語が足りません。';
      return;
    }
    startedAt = Date.now();
    renderTime();
    timer = setInterval(renderTime, 1000);
    renderAccuracy();
    showQuestion();
  }

  function showQuestion() {
    var q = questions[idx];
    progressEl.textContent = '第 ' + (idx + 1) + ' 問 / ' + questions.length + ' 問';
    qEl.hidden = false;
    promptEl.textContent = q.prompt;
    choicesEl.textContent = '';
    fbEl.hidden = true;
    fbEl.textContent = '';
    q.choices.forEach(function (c, i) {
      var li = el('li');
      var b = el('button', 'quiz-choice', c);
      b.type = 'button';
      b.addEventListener('click', function () { answer(i); });
      li.appendChild(b);
      choicesEl.appendChild(li);
    });
  }

  function answer(i) {
    var q = questions[idx];
    var btns = choicesEl.querySelectorAll('button');
    var ok = i === q.answer;
    answered++;
    if (ok) correct++; else missed.push(q.termId);
    for (var k = 0; k < btns.length; k++) {
      btns[k].disabled = true;
      if (k === q.answer) btns[k].classList.add('is-correct');
      else if (k === i) btns[k].classList.add('is-wrong');
    }
    renderAccuracy();
    var t = byId[q.termId];
    fbEl.textContent = '';
    fbEl.appendChild(el('p', ok ? 'quiz-result ok' : 'quiz-result ng', ok ? '正解' : '不正解'));
    fbEl.appendChild(el('p', null, '答え: ' + q.choices[q.answer]));
    fbEl.appendChild(el('h3', null, 'やさしい言い換え'));
    fbEl.appendChild(el('p', 'term-plain', t ? t.plain : ''));
    var last = idx + 1 >= questions.length;
    var next = el('button', 'quiz-next', last ? '結果を見る' : '次へ');
    next.type = 'button';
    next.addEventListener('click', function () {
      if (last) { finish(); return; }
      idx++;
      showQuestion();
      var b = choicesEl.querySelector('button');
      if (b) b.focus();
    });
    fbEl.appendChild(next);
    fbEl.hidden = false;
    next.focus();
  }

  function finish() {
    stopTimer();
    renderTime();
    qEl.hidden = true;
    progressEl.textContent = '終了';
    sumEl.textContent = '';
    sumEl.appendChild(el('h2', null, '結果'));
    sumEl.appendChild(el('p', 'quiz-score', correct + ' / ' + questions.length + ' 問正解（正答率 ' +
      Math.round(correct * 100 / questions.length) + '%）'));
    sumEl.appendChild(el('p', 'muted', '所要時間 ' + timeEl.textContent));
    if (missed.length) {
      sumEl.appendChild(el('h3', null, '間違えた用語（用語集で確認）'));
      var ul = el('ul', 'quiz-missed');
      missed.forEach(function (id) {
        var t = byId[id];
        var li = el('li');
        var a = el('a', null, t ? t.name : id);
        a.href = 'glossary.html#' + encodeURIComponent(id);
        li.appendChild(a);
        ul.appendChild(li);
      });
      sumEl.appendChild(ul);
    } else {
      sumEl.appendChild(el('p', null, '全問正解です。'));
    }
    var again = el('button', 'quiz-next', 'もう一度');
    again.type = 'button';
    again.addEventListener('click', function () {
      start();
      var b = choicesEl.querySelector('button');
      if (b) b.focus();
    });
    sumEl.appendChild(again);
    sumEl.hidden = false;
    again.focus();
  }

  start();
})();
