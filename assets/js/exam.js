/* 模擬試験。pickQuestions / remainingMs / scoreByDomain / totalScore は DOM 非依存の純関数、
   下部が DOM 配線（Node では実行しない）。 */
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

  /* spec.domains の分野別必要数を重複なしで抽出し、全体を rng でシャッフルする。
     不足があれば {ok:false, shortages:{分野: 不足数}}（不足分野のみ）。入力は変更しない。 */
  function pickQuestions(pool, spec, rng) {
    var need = (spec && spec.domains) || {};
    var shortages = {}, short = false, picked = [];
    Object.keys(need).forEach(function (d) {
      var n = need[d];
      var cand = (pool || []).filter(function (q) { return q.domain === d; });
      if (cand.length < n) {
        shortages[d] = n - cand.length;
        short = true;
      } else if (n > 0) {
        picked = picked.concat(shuffle(cand, rng).slice(0, n));
      }
    });
    if (short) return { ok: false, shortages: shortages };
    return { ok: true, questions: shuffle(picked, rng) };
  }

  /* 残り時間（ミリ秒）。0 未満にならない。 */
  function remainingMs(deadlineMs, nowMs) {
    return Math.max(0, deadlineMs - nowMs);
  }

  /* answers[i] は選択肢番号または null。null は不正解として数える。 */
  function scoreByDomain(questions, answers) {
    var out = {};
    (questions || []).forEach(function (q, i) {
      var s = out[q.domain] || (out[q.domain] = { correct: 0, total: 0 });
      s.total++;
      if (answers[i] !== null && answers[i] !== undefined && answers[i] === q.answer) s.correct++;
    });
    return out;
  }

  function totalScore(byDomain) {
    var c = 0, t = 0;
    Object.keys(byDomain || {}).forEach(function (d) { c += byDomain[d].correct; t += byDomain[d].total; });
    return { correct: c, total: t };
  }

  /* 試験仕様が未確認（verified === false）のときの注記。確認済み・不明なら空文字。 */
  function provisionalNotice(spec) {
    return spec && spec.verified === false ? '出題数・時間は仮設定です。' : '';
  }

  var api = { pickQuestions: pickQuestions, remainingMs: remainingMs,
              scoreByDomain: scoreByDomain, totalScore: totalScore,
              provisionalNotice: provisionalNotice };
  var ITP = root.ITP = root.ITP || {};
  for (var k in api) ITP[k] = api[k];
  if (typeof module !== 'undefined' && module.exports) module.exports = api;

  /* ---- DOM 配線 ---- */
  if (typeof document === 'undefined') return;
  var dataEl = document.getElementById('itp-data');
  var app = document.getElementById('mock-app');
  if (!dataEl || !app || !ITP.store || !ITP.recordAnswer) return;

  var KEY = 'exam:current';
  var MARKS = ['ア', 'イ', 'ウ', 'エ'];
  var DOMAIN_LABELS = { strategy: 'ストラテジ系', management: 'マネジメント系', technology: 'テクノロジ系' };
  var data = JSON.parse(dataEl.textContent);
  var allQuestions = data.questions || [];
  var spec = data.spec || {};
  var termNames = {};
  (data.terms || []).forEach(function (t) { termNames[t.id] = t.name; });
  var store = ITP.store;

  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }

  var screens = ['mock-start', 'mock-resume', 'mock-exam', 'mock-result'].map($);
  function show(id) {
    screens.forEach(function (s) { s.hidden = s.id !== id; });
  }
  var totalCount = 0;
  Object.keys(spec.domains || {}).forEach(function (d) { totalCount += spec.domains[d]; });
  $('mock-spec').textContent = totalCount + '問・' + spec.minutes + '分';
  $('mock-notice').hidden = spec.verified !== false;

  var questions = [], answers = [], deadlineMs = 0, idx = 0, submitted = false, timer = null;

  function save() {
    store.set(KEY, { questionIds: questions.map(function (q) { return q.id; }),
                     answers: answers.slice(), deadlineMs: deadlineMs });
  }
  function clearSaved() { store.set(KEY, null); }

  function fmt(ms) {
    var s = Math.ceil(ms / 1000);
    var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
    return (h ? h + ':' + pad(m) : pad(m)) + ':' + pad(s % 60);
  }
  function tick() {
    if (submitted) return;
    var rem = remainingMs(deadlineMs, Date.now());
    $('mock-time').textContent = fmt(rem);
    if (rem === 0) submit();
  }
  function stopTimer() { if (timer) { clearInterval(timer); timer = null; } }
  function startTimer() {
    stopTimer();
    tick();
    if (!submitted) timer = setInterval(tick, 1000);
  }
  document.addEventListener('visibilitychange', function () { if (timer) tick(); });

  function unanswered() {
    return answers.filter(function (a) { return a === null; }).length;
  }

  /* ---- 開始・再開 ---- */
  function begin(qs, ans, deadline) {
    questions = qs; answers = ans; deadlineMs = deadline; idx = 0; submitted = false;
    $('mock-confirm').hidden = true;
    renderNav();
    showQuestion();
    show('mock-exam');
    startTimer();
    $('mock-stem').focus();
  }

  function startNew() {
    var r = pickQuestions(allQuestions, spec, Math.random);
    if (!r.ok) {
      $('mock-start-error').textContent = '問題数が足りないため開始できません。';
      return;
    }
    var ans = r.questions.map(function () { return null; });
    questions = r.questions; answers = ans;
    deadlineMs = Date.now() + spec.minutes * 60 * 1000;
    save();
    begin(questions, answers, deadlineMs);
  }

  /* 保存データを問題に解決する。不正・未知 id があれば null。 */
  function restore() {
    var saved = store.get(KEY, null);
    if (!saved || !Array.isArray(saved.questionIds) || !Array.isArray(saved.answers) ||
        typeof saved.deadlineMs !== 'number' || !saved.questionIds.length) return null;
    var byId = {};
    allQuestions.forEach(function (q) { byId[q.id] = q; });
    var qs = [];
    for (var i = 0; i < saved.questionIds.length; i++) {
      var q = byId[saved.questionIds[i]];
      if (!q) return null;
      qs.push(q);
    }
    var ans = qs.map(function (q, i) {
      var a = saved.answers[i];
      return (typeof a === 'number' && a >= 0 && a < q.choices.length) ? a : null;
    });
    return { questions: qs, answers: ans, deadlineMs: saved.deadlineMs };
  }

  /* ---- 解答画面 ---- */
  function renderNav() {
    var nav = $('mock-nav');
    nav.textContent = '';
    questions.forEach(function (q, i) {
      var li = el('li');
      var b = el('button', 'mock-nav-btn', String(i + 1));
      b.type = 'button';
      if (answers[i] !== null) b.classList.add('is-answered');
      if (i === idx) { b.classList.add('is-current'); b.setAttribute('aria-current', 'true'); }
      b.setAttribute('aria-label', '第' + (i + 1) + '問 ' + (answers[i] !== null ? '回答済み' : '未回答'));
      b.addEventListener('click', function () { goto(i); });
      li.appendChild(b);
      nav.appendChild(li);
    });
  }

  function goto(i) {
    if (submitted || i < 0 || i >= questions.length) return;
    idx = i;
    $('mock-confirm').hidden = true;
    renderNav();
    showQuestion();
    $('mock-stem').focus();
  }

  function showQuestion() {
    var q = questions[idx];
    $('mock-progress').textContent = '第 ' + (idx + 1) + ' 問 / ' + questions.length + ' 問';
    $('mock-stem').textContent = q.q;
    var figEl = $('mock-figure');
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
    var ul = $('mock-choices');
    ul.textContent = '';
    q.choices.forEach(function (c, i) {
      var li = el('li');
      var b = el('button', 'quiz-choice', MARKS[i] + '　' + c);
      b.type = 'button';
      b.setAttribute('aria-pressed', answers[idx] === i ? 'true' : 'false');
      b.addEventListener('click', function () { choose(i); });
      li.appendChild(b);
      ul.appendChild(li);
    });
    $('mock-prev').disabled = idx === 0;
    $('mock-next').disabled = idx === questions.length - 1;
  }

  function choose(i) {
    if (submitted) return;
    answers[idx] = i;
    save();
    var btns = $('mock-choices').querySelectorAll('button');
    for (var k = 0; k < btns.length; k++) btns[k].setAttribute('aria-pressed', k === i ? 'true' : 'false');
    renderNav();
  }

  function openConfirm() {
    var n = unanswered();
    $('mock-confirm-text').textContent = n
      ? '未回答の問題が ' + n + ' 問あります。このまま提出しますか？提出すると解答は変更できません。'
      : '全問に解答済みです。提出しますか？提出すると解答は変更できません。';
    $('mock-confirm').hidden = false;
    $('mock-confirm-yes').focus();
  }

  /* ---- 提出・結果 ---- */
  function submit() {
    if (submitted) return;
    submitted = true;
    stopTimer();
    questions.forEach(function (q, i) {
      if (answers[i] !== null) ITP.recordAnswer(store, q.id, answers[i] === q.answer);
    });
    clearSaved();
    renderResult();
  }

  function pct(c, t) { return t ? Math.round(c * 100 / t) : 0; }

  function termLinks(q) {
    var ids = (q.terms || []).filter(function (id) { return termNames[id]; });
    if (!ids.length) return null;
    var box = el('div');
    box.appendChild(el('h4', null, '関連用語（用語集で確認）'));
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

  function renderResult() {
    var by = scoreByDomain(questions, answers);
    var tot = totalScore(by);
    var box = $('mock-result');
    box.textContent = '';
    box.appendChild(el('h2', null, '結果'));
    var notice = provisionalNotice(spec);
    if (notice) box.appendChild(el('p', 'mock-notice', notice));
    box.appendChild(el('p', 'quiz-score', '総合 ' + tot.correct + ' / ' + tot.total + ' 問正解（' + pct(tot.correct, tot.total) + '%）'));
    var ul = el('ul', 'quiz-missed');
    Object.keys(by).forEach(function (d) {
      ul.appendChild(el('li', null, (DOMAIN_LABELS[d] || d) + '：' + by[d].correct + ' / ' + by[d].total +
        ' 問（' + pct(by[d].correct, by[d].total) + '%）'));
    });
    box.appendChild(ul);

    var wrong = [];
    questions.forEach(function (q, i) { if (answers[i] !== q.answer) wrong.push(i); });
    if (wrong.length) {
      box.appendChild(el('h3', null, '間違えた問題・未回答の問題（' + wrong.length + ' 問）'));
      wrong.forEach(function (i) {
        var q = questions[i];
        var item = el('div', 'mock-review');
        item.appendChild(el('p', 'mock-review-q', '第 ' + (i + 1) + ' 問　' + q.q));
        item.appendChild(el('p', null, answers[i] === null
          ? 'あなたの解答：未回答'
          : 'あなたの解答：' + MARKS[answers[i]] + '「' + q.choices[answers[i]] + '」'));
        item.appendChild(el('p', null, '正解：' + MARKS[q.answer] + '「' + q.choices[q.answer] + '」'));
        item.appendChild(el('p', null, q.explanation));
        var links = termLinks(q);
        if (links) item.appendChild(links);
        box.appendChild(item);
      });
    } else {
      box.appendChild(el('p', null, '全問正解です。'));
    }
    var again = el('button', 'quiz-next', 'もう一度受ける');
    again.type = 'button';
    again.addEventListener('click', function () { show('mock-start'); $('mock-begin').focus(); });
    box.appendChild(again);
    show('mock-result');
    box.setAttribute('tabindex', '-1');
    box.focus();
  }

  /* ---- 配線 ---- */
  $('mock-begin').addEventListener('click', startNew);
  $('mock-prev').addEventListener('click', function () { goto(idx - 1); });
  $('mock-next').addEventListener('click', function () { goto(idx + 1); });
  $('mock-submit').addEventListener('click', openConfirm);
  $('mock-confirm-yes').addEventListener('click', submit);
  $('mock-confirm-no').addEventListener('click', function () {
    $('mock-confirm').hidden = true;
    $('mock-submit').focus();
  });
  $('mock-resume-yes').addEventListener('click', function () {
    var r = restore();
    if (!r) { clearSaved(); show('mock-start'); return; }
    begin(r.questions, r.answers, r.deadlineMs);
  });
  $('mock-resume-no').addEventListener('click', function () {
    clearSaved();
    show('mock-start');
    $('mock-begin').focus();
  });

  var saved = restore();
  if (!saved) {
    if (store.get(KEY, null) !== null) clearSaved();
    show('mock-start');
  } else if (remainingMs(saved.deadlineMs, Date.now()) === 0) {
    questions = saved.questions; answers = saved.answers; deadlineMs = saved.deadlineMs;
    submit();
  } else {
    show('mock-resume');
  }
})(typeof window !== 'undefined' ? window : globalThis);
