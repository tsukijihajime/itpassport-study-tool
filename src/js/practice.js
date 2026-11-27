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
  if (!dataEl || !app || !ITP.store || !ITP.recordAnswer) return;

  var SESSION_SIZE = 10;
  var MARKS = ['ア', 'イ', 'ウ', 'エ'];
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

  var session = [], idx = 0, correct = 0, answered = 0, missed = [], locked = false;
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
    locked = false;
    progressEl.textContent = '第 ' + (idx + 1) + ' 問 / ' + session.length + ' 問';
    cardEl.hidden = false;
    stemEl.textContent = q.q;
    figEl.textContent = '';
    if (q.figure) {
      /* figure は作者管理データ。ビルド時に schema で <script>・on*=・javascript: 等を禁止済み。 */
      figEl.innerHTML = q.figure;
      figEl.setAttribute('role', 'img');
      figEl.setAttribute('aria-label', q.figure_alt || '図');
      figEl.hidden = false;
    } else {
      figEl.removeAttribute('role');
      figEl.removeAttribute('aria-label');
      figEl.hidden = true;
    }
    choicesEl.textContent = '';
    fbEl.hidden = true;
    fbEl.textContent = '';
    q.choices.forEach(function (c, i) {
      var li = el('li');
      var b = el('button', 'quiz-choice', MARKS[i] + '　' + c);
      b.type = 'button';
      b.addEventListener('click', function () { answer(i); });
      li.appendChild(b);
      choicesEl.appendChild(li);
    });
  }

  function termLinks(q) {
    var ids = (q.terms || []).filter(function (id) { return termNames[id]; });
    if (!ids.length) return null;
    var box = el('div');
    box.appendChild(el('h3', null, '関連用語（用語集で確認）'));
    var ul = el('ul', 'quiz-missed');
    ids.forEach(function (id) {
      var li = el('li');
      var a = el('a', null, termNames[id]);
      a.href = 'glossary.html#' + encodeURIComponent(id);
      li.appendChild(a);
      ul.appendChild(li);
    });
    box.appendChild(ul);
    return box;
  }

  function answer(i) {
    if (locked) return;
    locked = true;
    var q = session[idx];
    var btns = choicesEl.querySelectorAll('button');
    var ok = i === q.answer;
    answered++;
    if (ok) correct++; else missed.push(q);
    ITP.recordAnswer(ITP.store, q.id, ok);
    for (var k = 0; k < btns.length; k++) {
      btns[k].disabled = true;
      if (k === q.answer) btns[k].classList.add('is-correct');
      else if (k === i) btns[k].classList.add('is-wrong');
    }
    renderAccuracy();
    fbEl.textContent = '';
    fbEl.appendChild(el('p', ok ? 'quiz-result ok' : 'quiz-result ng', ok ? '正解' : '不正解'));
    fbEl.appendChild(el('p', null, '正解は ' + MARKS[q.answer] + '「' + q.choices[q.answer] + '」です。'));
    fbEl.appendChild(el('h3', null, '解説'));
    fbEl.appendChild(el('p', null, q.explanation));
    if (!ok && q.wrong_notes && q.wrong_notes[i]) {
      fbEl.appendChild(el('h3', null, '選んだ ' + MARKS[i] + ' について'));
      fbEl.appendChild(el('p', null, q.wrong_notes[i]));
    }
    var links = termLinks(q);
    if (links) fbEl.appendChild(links);
    var last = idx + 1 >= session.length;
    var next = el('button', 'quiz-next', last ? '結果を見る' : '次へ');
    next.type = 'button';
    next.addEventListener('click', function () {
      if (last) { finish(); return; }
      idx++;
      showQuestion();
      stemEl.focus();
    });
    fbEl.appendChild(next);
    fbEl.hidden = false;
    next.focus();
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
