/* 問題 1 問の表示・回答ロック・解説表示の共有部品（問題演習・復習で使用）。DOM 前提のため Node では何も実行しない。 */
(function (root) {
  'use strict';
  var ITP = root.ITP = root.ITP || {};

  var REFERENCE_URL = 'reference.html';

  /* 過去問の出典行の文字列。出典が無い問題（自作問題）は空文字。改変の注記があれば括弧で添える。 */
  function sourceText(q) {
    if (!q || typeof q.source !== 'string' || !q.source) return '';
    return q.source + (typeof q.source_note === 'string' && q.source_note ? '（' + q.source_note + '）' : '');
  }

  ITP.sourceText = sourceText;
  if (typeof module !== 'undefined' && module.exports) module.exports = { sourceText: sourceText, REFERENCE_URL: REFERENCE_URL };
  if (typeof document === 'undefined') return;

  var MARKS = ['ア', 'イ', 'ウ', 'エ'];

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  /* figEl に問題 q の図を出す（図が無ければ隠す）。問題演習・復習・模擬試験で共有する。 */
  function renderFigure(figEl, q) {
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
  }

  /* 過去問の出典行（出典・改変の注記と、出題資料へのリンク）。過去問でなければ null。textContent で出力する。 */
  function sourceEl(q, withLink) {
    var t = sourceText(q);
    if (!t) return null;
    var p = el('p', 'source-note', t);
    if (withLink && q.needs_reference) {
      p.appendChild(document.createTextNode(' '));
      var a = el('a', null, '出題資料（擬似言語・表計算ソフトの説明）を開く');
      a.href = REFERENCE_URL;
      a.target = '_blank';
      a.rel = 'noopener';
      p.appendChild(a);
    }
    return p;
  }

  /* 問題文と図の間に出典行を出す（要素は初回に作って使い回す。過去問でなければ隠す）。 */
  function renderSource(opts, q) {
    var host = opts.figEl.parentNode;
    var srcEl = opts.srcEl;
    if (!srcEl) {
      if (!host) return;
      srcEl = opts.srcEl = el('div', 'source-box');
      host.insertBefore(srcEl, opts.figEl);
    }
    srcEl.textContent = '';
    var p = sourceEl(q, true);
    if (p) srcEl.appendChild(p);
    srcEl.hidden = !p;
  }

  /* opts: stemEl, figEl, choicesEl, fbEl, termNames({id: name}),
           onAnswer(ok, q, i): 回答確定時（解説表示の直前）に 1 回だけ呼ぶ,
           nextLabel(q): 次へボタンの文言, onNext(): 次へボタン押下時 */
  function create(opts) {
    var locked = false, current = null;

    function termLinks(q) {
      var names = opts.termNames || {};
      var ids = (q.terms || []).filter(function (id) { return names[id]; });
      if (!ids.length) return null;
      var box = el('div');
      box.appendChild(el('h3', null, '関連用語（用語集で確認）'));
      var ul = el('ul', 'quiz-missed');
      ids.forEach(function (id) {
        var li = el('li');
        var a = el('a', null, names[id]);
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
      var q = current;
      var btns = opts.choicesEl.querySelectorAll('button');
      var ok = i === q.answer;
      opts.onAnswer(ok, q, i);
      for (var k = 0; k < btns.length; k++) {
        btns[k].disabled = true;
        if (k === q.answer) btns[k].classList.add('is-correct');
        else if (k === i) btns[k].classList.add('is-wrong');
      }
      var fbEl = opts.fbEl;
      fbEl.textContent = '';
      fbEl.appendChild(el('p', ok ? 'quiz-result ok' : 'quiz-result ng', ok ? '正解' : '不正解'));
      fbEl.appendChild(el('p', null, '正解は ' + MARKS[q.answer] + '「' + q.choices[q.answer] + '」です。'));
      fbEl.appendChild(el('h3', null, '解説'));
      fbEl.appendChild(el('p', null, q.explanation));
      if (!ok && q.wrong_notes && q.wrong_notes[i]) {
        fbEl.appendChild(el('h3', null, '選んだ ' + MARKS[i] + ' について'));
        fbEl.appendChild(el('p', null, q.wrong_notes[i]));
      }
      var src = sourceEl(q, false);
      if (src) fbEl.appendChild(src);
      var links = termLinks(q);
      if (links) fbEl.appendChild(links);
      var next = el('button', 'quiz-next', opts.nextLabel(q));
      next.type = 'button';
      next.addEventListener('click', function () { opts.onNext(); });
      fbEl.appendChild(next);
      fbEl.hidden = false;
      next.focus();
    }

    /* 問題を表示する（フォーカス移動は呼び出し側。stemEl は tabindex=-1 前提） */
    function show(q) {
      current = q;
      locked = false;
      opts.stemEl.textContent = q.q;
      renderFigure(opts.figEl, q);
      renderSource(opts, q);
      opts.choicesEl.textContent = '';
      opts.fbEl.hidden = true;
      opts.fbEl.textContent = '';
      q.choices.forEach(function (c, i) {
        var li = el('li');
        var b = el('button', 'quiz-choice', MARKS[i] + '　' + c);
        b.type = 'button';
        b.addEventListener('click', function () { answer(i); });
        li.appendChild(b);
        opts.choicesEl.appendChild(li);
      });
    }

    return { show: show };
  }

  ITP.qview = { create: create, el: el, MARKS: MARKS, renderFigure: renderFigure, renderSource: renderSource,
                sourceEl: sourceEl, sourceText: sourceText };
})(typeof window !== 'undefined' ? window : globalThis);
