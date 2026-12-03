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

  /* 過去問プールから、回 examId の問題を no 昇順（本試験の順）で全問返す。入力は変更しない。該当なしは []。 */
  function pastExamQuestions(pastPool, examId) {
    return (pastPool || []).filter(function (q) { return q.exam === examId; })
      .sort(function (a, b) { return a.no - b.no; });
  }

  function specTotal(spec) {
    var s = spec || {}, t = 0;
    if (typeof s.totalQuestions === 'number') return s.totalQuestions;
    Object.keys(s.domains || {}).forEach(function (d) { t += s.domains[d]; });
    return t;
  }

  /* 開始画面で選べる出題方法 [{value, label}]。
     'random': 自作問題のプールが spec.domains を満たすとき。'past:<exam>': 過去問が spec の問題数そろっている回（新しい順）。 */
  function examModes(pool, past, spec) {
    var modes = [], total = specTotal(spec);
    if (pickQuestions(pool, spec, function () { return 0; }).ok) {
      modes.push({ value: 'random', label: 'ランダム（自作問題から、本番と同じ比率で ' + total + ' 問）' });
    }
    var by = {}, order = [];
    (past || []).forEach(function (q) {
      if (!by[q.exam]) { by[q.exam] = []; order.push(q.exam); }
      by[q.exam].push(q);
    });
    order.sort(function (a, b) { return a < b ? 1 : a > b ? -1 : 0; });
    order.forEach(function (e) {
      if (total > 0 && by[e].length === total) {
        modes.push({ value: 'past:' + e, label: '過去問：' + (by[e][0].exam_label || e) + '（問 1〜問 ' + total + ' を、本番と同じ順番で）' });
      }
    });
    return modes;
  }

  /* 過去問モードの開始画面の注記。本試験の採点対象外の問題数は spec（scored）から作る。作れなければ空文字。 */
  function pastScoringNote(spec) {
    var sc = spec && spec.scored;
    if (!sc || typeof sc.officialQuestions !== 'number' || typeof sc.total !== 'number') return '';
    var excluded = sc.officialQuestions - sc.total;
    if (excluded <= 0) return '';
    return '本試験では ' + sc.officialQuestions + ' 問のうち ' + excluded + ' 問が採点対象外ですが、ここでは全問を採点します。';
  }

  /* 残り時間（ミリ秒）。0 未満にならない。 */
  function remainingMs(deadlineMs, nowMs) {
    return Math.max(0, deadlineMs - nowMs);
  }

  /* answers[i] は選択肢番号または null。null・欠け（answers 自体が null や短い配列）は不正解として数える。 */
  function scoreByDomain(questions, answers) {
    var out = {};
    var ans = Array.isArray(answers) ? answers : [];
    (questions || []).forEach(function (q, i) {
      var s = out[q.domain] || (out[q.domain] = { correct: 0, total: 0 });
      s.total++;
      if (ans[i] !== null && ans[i] !== undefined && ans[i] === q.answer) s.correct++;
    });
    return out;
  }

  function isPlainObject(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }

  /* 試験ごとの ID（時刻と乱数の組合せ）。 */
  function newExamId(nowMs, rng) {
    var r = Math.floor((rng || Math.random)() * 2176782336);  // 36^6
    return Number(nowMs || 0).toString(36) + '-' + ('00000' + r.toString(36)).slice(-6);
  }

  /* 保存済みの試験（exam:current）を問題に解決し、次の動作を決める。入力は変更しない。
     action: 'none'（保存なし・壊れている）/ 'discard'（未知の問題 ID）/ 'expired'（期限切れ。保存済み回答で提出扱い）/ 'resume'。
     answers は questionIds の長さに揃え、範囲外・整数でない値は null。examId が無い旧形式には新しい ID を付ける。 */
  function restoreExam(saved, allQuestions, nowMs, rng) {
    var empty = function (action) {
      return { action: action, questions: [], answers: [], deadlineMs: 0, examId: null, mode: 'random', exam: null };
    };
    if (!isPlainObject(saved) || !Array.isArray(saved.questionIds) || !saved.questionIds.length ||
        !Array.isArray(saved.answers) || typeof saved.deadlineMs !== 'number' || !isFinite(saved.deadlineMs)) {
      return empty('none');
    }
    var byId = {};
    (allQuestions || []).forEach(function (q) { byId[q.id] = q; });
    var qs = [];
    for (var i = 0; i < saved.questionIds.length; i++) {
      var id = saved.questionIds[i];
      var q = typeof id === 'string' && Object.prototype.hasOwnProperty.call(byId, id) ? byId[id] : null;
      if (!q) return empty('discard');
      qs.push(q);
    }
    var ans = qs.map(function (q, i) {
      var a = saved.answers[i];
      return (typeof a === 'number' && a % 1 === 0 && a >= 0 && a < q.choices.length) ? a : null;
    });
    var examId = typeof saved.examId === 'string' && saved.examId ? saved.examId : newExamId(nowMs, rng);
    /* mode: 'past'（exam に回の ID）または 'random'。旧形式（mode なし）・不正な値はランダム扱い。 */
    var past = saved.mode === 'past' && typeof saved.exam === 'string' && saved.exam !== '';
    return { action: remainingMs(saved.deadlineMs, nowMs) === 0 ? 'expired' : 'resume',
             questions: qs, answers: ans, deadlineMs: saved.deadlineMs, examId: examId,
             mode: past ? 'past' : 'random', exam: past ? saved.exam : null };
  }

  /* 未回答（null・欠け）の数。 */
  function unansweredCount(answers) {
    if (!Array.isArray(answers)) return 0;
    return answers.filter(function (a) { return a === null || a === undefined; }).length;
  }

  /* 保存済みの試験（exam:current）と、このタブの試験 ID の関係。
     'gone'（保存なし・不正。他タブで提出・破棄された）/ 'other'（別の試験）/ 'active'（このタブの試験）。 */
  function examStatus(saved, ownId) {
    if (!isPlainObject(saved) || !Array.isArray(saved.questionIds)) return 'gone';
    return typeof ownId === 'string' && saved.examId === ownId ? 'active' : 'other';
  }

  /* 回答を受け付けてよいか（提出済み・期限（remainingMs が 0）後は false）。 */
  function canAnswer(deadlineMs, nowMs, submitted) {
    return !submitted && typeof deadlineMs === 'number' && remainingMs(deadlineMs, nowMs) > 0;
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

  /* 結果画面に添える説明文（段落ごとの文字列配列）。本試験は IRT 採点で、この模擬試験の正解率は目安であること、
     公式の合格基準・採点対象問題数・出典を、spec にある項目だけ書く（根拠のない数値は書かない）。 */
  var GUIDE_LABELS = { strategy: 'ストラテジ系', management: 'マネジメント系', technology: 'テクノロジ系' };
  function resultGuide(spec) {
    var s = spec || {};
    var lines = ['本試験は IRT（項目応答理論）という方式で採点されます。ここでの正解率は目安であり、本試験の点数とは一致しません。'];
    var p = s.pass;
    if (p && p.scale && p.total && p.perDomain) {
      lines.push('本試験の合格基準は、総合評価点が ' + p.total + '／' + p.scale + ' 点以上で、かつストラテジ系・マネジメント系・テクノロジ系の各分野別評価点が ' +
        p.perDomain + '／' + p.scale + ' 点以上です。');
    }
    var sc = s.scored;
    if (sc && sc.total && sc.domains && sc.officialQuestions) {
      var parts = Object.keys(sc.domains).map(function (d) { return (GUIDE_LABELS[d] || d) + ' ' + sc.domains[d] + ' 問'; });
      lines.push('本試験では出題 ' + sc.officialQuestions + ' 問のうち ' + sc.total + ' 問が採点対象です（' + parts.join('・') + '）。');
    }
    if (s.source) lines.push('出典：' + s.source);
    return lines;
  }

  var api = { pickQuestions: pickQuestions, pastExamQuestions: pastExamQuestions, examModes: examModes,
              pastScoringNote: pastScoringNote, remainingMs: remainingMs,
              scoreByDomain: scoreByDomain, totalScore: totalScore,
              provisionalNotice: provisionalNotice, resultGuide: resultGuide,
              newExamId: newExamId, restoreExam: restoreExam, canAnswer: canAnswer,
              examStatus: examStatus, unansweredCount: unansweredCount };
  var ITP = root.ITP = root.ITP || {};
  for (var k in api) ITP[k] = api[k];
  if (typeof module !== 'undefined' && module.exports) module.exports = api;

  /* ---- DOM 配線 ---- */
  if (typeof document === 'undefined') return;
  var dataEl = document.getElementById('itp-data');
  var app = document.getElementById('mock-app');
  if (!app) return;
  /* 依存スクリプトの読込失敗・データ破損では白紙にせず、再読み込みを促す。 */
  function loadError() {
    var e = document.getElementById('mock-load-error');
    if (!e) return;
    e.textContent = '模擬試験を読み込めませんでした。ページを再読み込みしてください。';
    e.hidden = false;
  }
  var data = null;
  try { data = dataEl ? JSON.parse(dataEl.textContent) : null; } catch (e) { data = null; }
  if (!data || typeof data !== 'object' || !ITP.store || !ITP.recordAnswer || !ITP.qview) { loadError(); return; }

  var KEY = 'exam:current';
  var MARKS = ['ア', 'イ', 'ウ', 'エ'];
  var DOMAIN_LABELS = { strategy: 'ストラテジ系', management: 'マネジメント系', technology: 'テクノロジ系' };
  var allQuestions = data.questions || [];
  var pastQuestions = data.past || [];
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
  var domainsNoteEl = $('mock-domains-note');
  if (domainsNoteEl && spec.domainsNote) { domainsNoteEl.textContent = spec.domainsNote; domainsNoteEl.hidden = false; }

  /* examId: このタブの試験の ID。ended: 他タブで提出・破棄されたため、このタブでは続けられない。 */
  var questions = [], answers = [], deadlineMs = 0, idx = 0, submitted = false, timer = null;
  var examId = null, ended = false;
  var mode = 'random', examOf = null;  /* 出題方法（'random' / 'past'）と、過去問モードの回の ID */
  var srcOpts = { figEl: $('mock-figure') };

  function writeSaved() {
    var rec = { examId: examId, questionIds: questions.map(function (q) { return q.id; }),
                answers: answers.slice(), deadlineMs: deadlineMs, mode: mode };
    if (mode === 'past') rec.exam = examOf;
    store.set(KEY, rec);
  }
  /* 保存済みの試験がこのタブの試験のままか。違えば終了済みにして false。 */
  function stillActive() {
    if (ended) return false;
    if (examStatus(store.get(KEY, null), examId) === 'active') return true;
    endElsewhere();
    return false;
  }
  /* 保存済みの試験が同じ examId のときだけ書く（他タブが提出・破棄した試験を復活させない）。 */
  function save() {
    if (!stillActive()) return false;
    writeSaved();
    return true;
  }
  function clearSaved() { store.remove(KEY); }

  /* 他タブで提出・破棄・別の試験の開始があった：回答・提出を止め、結果は出さない。 */
  function endElsewhere() {
    if (ended || submitted) return;
    ended = true;
    stopTimer();
    $('mock-confirm').hidden = true;
    $('mock-submit').disabled = true;
    var btns = $('mock-choices').querySelectorAll('button');
    for (var k = 0; k < btns.length; k++) btns[k].disabled = true;
    var gone = $('mock-gone');
    gone.hidden = false;
    $('mock-gone-text').textContent = 'この試験は別のタブで提出されたか、終了しました。';
  }
  /* 試験中に限り、他タブの変化を確かめる。 */
  function checkElsewhere() {
    if (examId && !submitted && !ended) stillActive();
  }

  function fmt(ms) {
    var s = Math.ceil(ms / 1000);
    var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
    return (h ? h + ':' + pad(m) : pad(m)) + ':' + pad(s % 60);
  }
  function tick() {
    if (submitted) return;
    var rem = remainingMs(deadlineMs, Date.now());
    $('mock-time').textContent = fmt(rem);
    if (rem === 0) submit(true);
  }
  function stopTimer() { if (timer) { clearInterval(timer); timer = null; } }
  function startTimer() {
    stopTimer();
    tick();
    if (!submitted) timer = setInterval(tick, 1000);
  }
  document.addEventListener('visibilitychange', function () { checkElsewhere(); if (timer) tick(); });
  /* bfcache から戻ったとき（タイマーが止まっていた間に期限切れ・他タブでの提出がありうる）。 */
  if (typeof root.addEventListener === 'function') {
    root.addEventListener('pageshow', function (e) {
      if (!e || !e.persisted) return;
      checkElsewhere();
      if (timer) tick();
    });
  }

  /* ---- 開始・再開 ---- */
  /* restoreExam の結果をこのタブの試験として引き継ぐ（旧形式に付けた新しい ID も保存する）。 */
  function adopt(r) {
    questions = r.questions; answers = r.answers; deadlineMs = r.deadlineMs; examId = r.examId;
    mode = r.mode; examOf = r.exam;
    submitted = false; ended = false;
    writeSaved();
  }

  function begin() {
    idx = 0; submitted = false; ended = false;
    $('mock-confirm').hidden = true;
    $('mock-gone').hidden = true;
    $('mock-submit').disabled = false;
    /* 問題一覧は狭い画面では閉じて始める（タイマーと問題を先に見せる）。 */
    $('mock-nav-box').open = !(typeof root.matchMedia === 'function' && root.matchMedia('(max-width: 600px)').matches);
    renderNav();
    showQuestion();
    show('mock-exam');
    startTimer();
    $('mock-stem').focus();
  }

  /* 開始画面の出題方法の選択（過去問が無いページには選択がなく、常にランダム）。 */
  var modeEl = $('mock-mode');
  function selectedMode() { return modeEl && modeEl.value ? modeEl.value : 'random'; }
  function renderModeInfo() {
    var descEl = $('mock-mode-desc'), noteEl = $('mock-mode-note');
    var past = selectedMode().indexOf('past:') === 0;
    if (descEl) {
      descEl.textContent = past
        ? 'その回の問題を、問 1 から順に全問出題します。'
        : '分野の割合に合わせて問題がランダムに選ばれます。';
    }
    if (noteEl) {
      var note = past ? pastScoringNote(spec) : '';
      noteEl.textContent = note;
      noteEl.hidden = !note;
    }
  }
  if (modeEl) {
    examModes(allQuestions, pastQuestions, spec).forEach(function (m) {
      var o = el('option', null, m.label);
      o.value = m.value;
      modeEl.appendChild(o);
    });
    modeEl.addEventListener('change', renderModeInfo);
    renderModeInfo();
  }

  function startNew() {
    var sel = selectedMode();
    var picked, newMode = 'random', newExam = null;
    if (sel.indexOf('past:') === 0) {
      newMode = 'past';
      newExam = sel.slice(5);
      picked = pastExamQuestions(pastQuestions, newExam);
      if (!picked.length) {
        $('mock-start-error').textContent = '問題を読み込めないため開始できません。';
        return;
      }
    } else {
      var r = pickQuestions(allQuestions, spec, Math.random);
      if (!r.ok) {
        $('mock-start-error').textContent = '問題数が足りないため開始できません。';
        return;
      }
      picked = r.questions;
    }
    mode = newMode; examOf = newExam;
    questions = picked;
    answers = picked.map(function () { return null; });
    deadlineMs = Date.now() + spec.minutes * 60 * 1000;
    examId = newExamId(Date.now(), Math.random);
    writeSaved();
    begin();
  }

  /* 保存済みの試験を読む（判定は純関数 restoreExam）。 */
  function restore() {
    return restoreExam(store.get(KEY, null), allQuestions.concat(pastQuestions), Date.now());
  }

  /* ---- 解答画面 ---- */
  function renderNav() {
    var n = unansweredCount(answers);
    $('mock-nav-summary').textContent = '問題一覧（未回答 ' + n + ' 問）';
    $('mock-unanswered').textContent = '未回答 ' + n + ' 問';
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
    ITP.qview.renderFigure($('mock-figure'), q);
    ITP.qview.renderSource(srcOpts, q);
    var ul = $('mock-choices');
    ul.textContent = '';
    q.choices.forEach(function (c, i) {
      var li = el('li');
      var b = el('button', 'quiz-choice', MARKS[i] + '　' + c);
      b.type = 'button';
      b.disabled = ended;
      b.setAttribute('aria-pressed', answers[idx] === i ? 'true' : 'false');
      b.addEventListener('click', function () { choose(i); });
      li.appendChild(b);
      ul.appendChild(li);
    });
    $('mock-prev').disabled = idx === 0;
    $('mock-next').disabled = idx === questions.length - 1;
  }

  function choose(i) {
    if (ended) return;
    if (!canAnswer(deadlineMs, Date.now(), submitted)) { tick(); return; }
    if (!stillActive()) return;
    answers[idx] = i;
    if (!save()) return;
    var btns = $('mock-choices').querySelectorAll('button');
    for (var k = 0; k < btns.length; k++) btns[k].setAttribute('aria-pressed', k === i ? 'true' : 'false');
    renderNav();
    if (!$('mock-confirm').hidden) confirmText();  // 確認パネルを開いたままの回答でも未回答数を最新にする
  }

  function confirmText() {
    var n = unansweredCount(answers);
    $('mock-confirm-text').textContent = n
      ? '未回答の問題が ' + n + ' 問あります。このまま提出しますか？提出すると解答は変更できません。'
      : '全問に解答済みです。提出しますか？提出すると解答は変更できません。';
  }

  function openConfirm() {
    confirmText();
    $('mock-confirm').hidden = false;
    $('mock-confirm-yes').focus();
  }

  /* ---- 提出・結果 ---- */
  /* expired: 期限切れによる提出（結果に注記を出す）。 */
  function submit(expired) {
    if (submitted || ended) return;
    if (!stillActive()) return;  // 他タブで提出済みなら recordAnswer を呼ばない
    submitted = true;
    stopTimer();
    questions.forEach(function (q, i) {
      if (answers[i] !== null) ITP.recordAnswer(store, q.id, answers[i] === q.answer);
    });
    clearSaved();
    renderResult(expired === true);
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

  function renderResult(expired) {
    var by = scoreByDomain(questions, answers);
    var tot = totalScore(by);
    var box = $('mock-result');
    box.textContent = '';
    if (expired) box.appendChild(el('p', 'mock-notice', '試験時間が終了したため、提出済みとして採点しました。'));
    box.appendChild(el('h2', null, '結果'));
    var notice = provisionalNotice(spec);
    if (notice) box.appendChild(el('p', 'mock-notice', notice));
    resultGuide(spec).forEach(function (line) { box.appendChild(el('p', 'mock-notice', line)); });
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
        var src = ITP.qview.sourceEl(q, true);
        if (src) item.appendChild(src);
        if (q.figure) {
          var fig = item.appendChild(el('div', 'practice-figure'));
          ITP.qview.renderFigure(fig, q);
        }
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
  $('mock-confirm-yes').addEventListener('click', function () { submit(false); });
  $('mock-confirm-no').addEventListener('click', function () {
    $('mock-confirm').hidden = true;
    $('mock-submit').focus();
  });
  $('mock-resume-yes').addEventListener('click', function () {
    var r = restore();
    if (r.action === 'resume') { adopt(r); begin(); }
    else if (r.action === 'expired') { adopt(r); submit(true); }
    else { clearSaved(); show('mock-start'); }
  });
  $('mock-gone-new').addEventListener('click', function () {
    show('mock-start');
    $('mock-begin').focus();
  });
  /* 他タブでの提出・破棄を storage イベントで検知する（store が localStorage のときだけ届く）。 */
  if (typeof root.addEventListener === 'function') {
    root.addEventListener('storage', function (e) {
      if (store.available && (e.key === 'itp:v1:' + KEY || e.key === null)) checkElsewhere();
    });
  }
  $('mock-resume-no').addEventListener('click', function () {
    clearSaved();
    show('mock-start');
    $('mock-begin').focus();
  });

  var saved = restore();
  if (saved.action === 'none' || saved.action === 'discard') {
    if (store.get(KEY, null) !== null) clearSaved();
    show('mock-start');
  } else if (saved.action === 'expired') {
    adopt(saved);
    submit(true);
  } else {
    show('mock-resume');
  }
})(typeof window !== 'undefined' ? window : globalThis);
