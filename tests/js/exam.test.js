const test = require('node:test');
const assert = require('node:assert');
const { pickQuestions, remainingMs, scoreByDomain, totalScore } = require('../../src/js/exam.js');

function lcg(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
function pool(counts) {
  const out = [];
  Object.keys(counts).forEach((d) => {
    for (let i = 0; i < counts[d]; i++) out.push({ id: d + i, domain: d });
  });
  return out;
}
const SPEC = { domains: { strategy: 3, management: 2, technology: 4 } };
const countBy = (qs) => qs.reduce((m, q) => { m[q.domain] = (m[q.domain] || 0) + 1; return m; }, {});

test('十分なプールで分野別枚数が spec どおり・重複なし', () => {
  const r = pickQuestions(pool({ strategy: 10, management: 6, technology: 12 }), SPEC, lcg(1));
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.questions.length, 9);
  assert.deepStrictEqual(countBy(r.questions), { strategy: 3, management: 2, technology: 4 });
  assert.strictEqual(new Set(r.questions.map((q) => q.id)).size, 9);
});

test('入力を変更しない', () => {
  const p = pool({ strategy: 5, management: 5, technology: 5 });
  const snap = JSON.stringify(p);
  const spec = JSON.parse(JSON.stringify(SPEC));
  pickQuestions(p, spec, lcg(2));
  assert.strictEqual(JSON.stringify(p), snap);
  assert.deepStrictEqual(spec, SPEC);
});

test('同じ rng なら同じ結果、異なる rng なら（通常）異なる', () => {
  const p = pool({ strategy: 10, management: 10, technology: 10 });
  const ids = (s) => pickQuestions(p, SPEC, lcg(s)).questions.map((q) => q.id);
  assert.deepStrictEqual(ids(7), ids(7));
  assert.notDeepStrictEqual(ids(7), ids(8));
});

test('分野が混ざる（分野順に並ばない）', () => {
  const p = pool({ strategy: 20, management: 20, technology: 20 });
  const spec = { domains: { strategy: 10, management: 10, technology: 10 } };
  const doms = pickQuestions(p, spec, lcg(3)).questions.map((q) => q.domain);
  const sorted = doms.slice().sort();
  assert.notDeepStrictEqual(doms, sorted);
  assert.notDeepStrictEqual(doms, doms.slice().sort().reverse());
});

test('strategy が 1 問不足なら ok:false と shortages', () => {
  const r = pickQuestions(pool({ strategy: 2, management: 2, technology: 4 }), SPEC, lcg(1));
  assert.deepStrictEqual(r, { ok: false, shortages: { strategy: 1 } });
});

test('複数分野の不足は不足分野のみ返す', () => {
  const r = pickQuestions(pool({ strategy: 0, management: 1, technology: 4 }), SPEC, lcg(1));
  assert.deepStrictEqual(r, { ok: false, shortages: { strategy: 3, management: 1 } });
});

test('必要数 0 の分野は問題なし', () => {
  const r = pickQuestions(pool({ strategy: 2 }), { domains: { strategy: 2, management: 0 } }, lcg(1));
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.questions.length, 2);
});

test('remainingMs は残り時間、負にならない', () => {
  assert.strictEqual(remainingMs(1000, 400), 600);
  assert.strictEqual(remainingMs(1000, 5000), 0);
  assert.strictEqual(remainingMs(1000, 1000), 0);
});

const QS = [
  { domain: 'strategy', answer: 0 }, { domain: 'strategy', answer: 1 },
  { domain: 'technology', answer: 2 },
];

test('scoreByDomain は null を不正解として数える', () => {
  assert.deepStrictEqual(scoreByDomain(QS, [0, null, 2]), {
    strategy: { correct: 1, total: 2 }, technology: { correct: 1, total: 1 } });
});

test('scoreByDomain 全問正解・全 null', () => {
  assert.deepStrictEqual(scoreByDomain(QS, [0, 1, 2]), {
    strategy: { correct: 2, total: 2 }, technology: { correct: 1, total: 1 } });
  assert.deepStrictEqual(scoreByDomain(QS, [null, null, null]), {
    strategy: { correct: 0, total: 2 }, technology: { correct: 0, total: 1 } });
});

test('totalScore は合計を返す', () => {
  assert.deepStrictEqual(totalScore(scoreByDomain(QS, [0, null, 2])), { correct: 2, total: 3 });
});

test('provisionalNotice: verified が false のときだけ仮設定の注記を返す', () => {
  const { provisionalNotice } = require('../../src/js/exam.js');
  assert.strictEqual(provisionalNotice({ verified: false }), '出題数・時間は仮設定です。');
  assert.strictEqual(provisionalNotice({ verified: true }), '');
  assert.strictEqual(provisionalNotice({}), '');
  assert.strictEqual(provisionalNotice(null), '');
});

test('結果画面でも provisionalNotice を使って注記を出す（renderResult が参照している）', () => {
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '../../src/js/exam.js'), 'utf8');
  const body = src.slice(src.indexOf('function renderResult'), src.indexOf('/* ---- 配線 ---- */'));
  assert.ok(/provisionalNotice\(spec\)/.test(body), 'renderResult に注記がない');
});

const SPEC_FULL = {
  verified: true, source: 'IPA 試験要綱 Ver.5.6', totalQuestions: 30,
  scored: { officialQuestions: 100, total: 92, domains: { strategy: 32, management: 18, technology: 42 } },
  pass: { scale: 1000, total: 600, perDomain: 300 },
};

test('resultGuide: IRT の注記・合格基準・採点対象問題数・出典を返す', () => {
  const { resultGuide } = require('../../src/js/exam.js');
  const lines = resultGuide(SPEC_FULL);
  const text = lines.join('\n');
  assert.ok(text.includes('IRT'), 'IRT の説明がない');
  assert.ok(text.includes('目安'), '目安の注記がない');
  assert.ok(text.includes('600') && text.includes('300') && text.includes('1000'), '合格基準の数値がない');
  assert.ok(text.includes('出題 100 問のうち 92 問') && !text.includes('30 問のうち'), '本試験の出題数は模擬試験の問題数でなく公式値を使う');
  assert.ok(text.includes('92 問') && text.includes('ストラテジ系 32 問') && text.includes('マネジメント系 18 問') && text.includes('テクノロジ系 42 問'), '採点対象の内訳がない');
  assert.ok(text.includes('Ver.5.6'), '出典がない');
  assert.ok(lines.every((l) => typeof l === 'string' && l.length > 0));
});

test('resultGuide: pass が無い spec では IRT の目安注記だけを返し、数値は書かない', () => {
  const { resultGuide } = require('../../src/js/exam.js');
  const text = resultGuide({ verified: true }).join('\n');
  assert.ok(text.includes('目安'));
  assert.ok(!/\d{3}/.test(text), '根拠のない数値を書いてはいけない');
  assert.deepStrictEqual(resultGuide(null).length > 0, true);
});

test('結果画面が resultGuide(spec) を使い、開始画面が domainsNote を出す', () => {
  const fs = require('node:fs'), path = require('node:path');
  const src = fs.readFileSync(path.join(__dirname, '../../src/js/exam.js'), 'utf8');
  const body = src.slice(src.indexOf('function renderResult'), src.indexOf('/* ---- 配線 ---- */'));
  assert.ok(/resultGuide\(spec\)/.test(body), 'renderResult に resultGuide がない');
  assert.ok(/domainsNote/.test(src), '開始画面に domainsNote の表示がない');
});


/* ---- E2: 再開・提出の状態管理（純関数） ---- */
const exam = require('../../src/js/exam.js');
const ALLQ = [
  { id: 'q1', domain: 'strategy', answer: 0, choices: ['a', 'b', 'c', 'd'] },
  { id: 'q2', domain: 'technology', answer: 1, choices: ['a', 'b', 'c', 'd'] },
  { id: 'q3', domain: 'management', answer: 2, choices: ['a', 'b', 'c'] },
];
const NOW = 1000000;
const saved = (o) => Object.assign({ examId: 'e1', questionIds: ['q1', 'q2', 'q3'], answers: [0, null, 2], deadlineMs: NOW + 60000 }, o);

test('restoreExam: 保存なし・壊れた値・型違いは none', () => {
  for (const bad of [null, undefined, {}, [], 'x', 42, true]) {
    assert.strictEqual(exam.restoreExam(bad, ALLQ, NOW).action, 'none', JSON.stringify(bad));
  }
});

test('restoreExam: deadlineMs が有限数でなければ none', () => {
  for (const d of [NaN, 'x', String(NOW + 60000), Infinity, -Infinity, null, undefined]) {
    assert.strictEqual(exam.restoreExam(saved({ deadlineMs: d }), ALLQ, NOW).action, 'none', String(d));
  }
});

test('restoreExam: questionIds が非配列・空なら none、answers が非配列なら none', () => {
  assert.strictEqual(exam.restoreExam(saved({ questionIds: 'q1' }), ALLQ, NOW).action, 'none');
  assert.strictEqual(exam.restoreExam(saved({ questionIds: {} }), ALLQ, NOW).action, 'none');
  assert.strictEqual(exam.restoreExam(saved({ questionIds: [] }), ALLQ, NOW).action, 'none');
  assert.strictEqual(exam.restoreExam(saved({ answers: 'x' }), ALLQ, NOW).action, 'none');
});

test('restoreExam: 未知の問題 ID を含めば discard', () => {
  assert.strictEqual(exam.restoreExam(saved({ questionIds: ['q1', 'zz', 'q3'] }), ALLQ, NOW).action, 'discard');
  assert.strictEqual(exam.restoreExam(saved({ questionIds: ['q1', 5] }), ALLQ, NOW).action, 'discard');
  assert.strictEqual(exam.restoreExam(saved(), null, NOW).action, 'discard');
});

test('restoreExam: 期限前は resume（問題・回答・期限・ID を返す）', () => {
  const r = exam.restoreExam(saved(), ALLQ, NOW);
  assert.strictEqual(r.action, 'resume');
  assert.deepStrictEqual(r.questions.map((q) => q.id), ['q1', 'q2', 'q3']);
  assert.deepStrictEqual(r.answers, [0, null, 2]);
  assert.strictEqual(r.deadlineMs, NOW + 60000);
  assert.strictEqual(r.examId, 'e1');
  assert.strictEqual(exam.restoreExam(saved({ deadlineMs: NOW + 1 }), ALLQ, NOW).action, 'resume');
});

test('restoreExam: 期限ちょうど（remainingMs=0）・期限後は expired（保存済み回答を返す）', () => {
  const r = exam.restoreExam(saved({ deadlineMs: NOW }), ALLQ, NOW);
  assert.strictEqual(r.action, 'expired');
  assert.deepStrictEqual(r.answers, [0, null, 2]);
  assert.strictEqual(r.questions.length, 3);
  assert.strictEqual(exam.restoreExam(saved({ deadlineMs: NOW - 5000 }), ALLQ, NOW).action, 'expired');
});

test('restoreExam: answers が短ければ null で補い、長ければ切り詰め、範囲外・型違いは null', () => {
  assert.deepStrictEqual(exam.restoreExam(saved({ answers: [1] }), ALLQ, NOW).answers, [1, null, null]);
  assert.deepStrictEqual(exam.restoreExam(saved({ answers: [0, 1, 2, 3, 0] }), ALLQ, NOW).answers, [0, 1, 2]);
  assert.deepStrictEqual(exam.restoreExam(saved({ answers: [4, -1, 3] }), ALLQ, NOW).answers, [null, null, null]);
  assert.deepStrictEqual(exam.restoreExam(saved({ answers: ['0', 1.5, true] }), ALLQ, NOW).answers, [null, null, null]);
});

test('restoreExam: 旧形式（examId なし）は破棄せず新しい ID を付ける', () => {
  const old = saved();
  delete old.examId;
  const r = exam.restoreExam(old, ALLQ, NOW, () => 0.5);
  assert.strictEqual(r.action, 'resume');
  assert.strictEqual(typeof r.examId, 'string');
  assert.ok(r.examId.length > 0);
  assert.notStrictEqual(exam.restoreExam(saved({ examId: '' }), ALLQ, NOW).examId, '');
  assert.notStrictEqual(exam.restoreExam(saved({ examId: 7 }), ALLQ, NOW).examId, 7);
});

test('restoreExam: 入力を変更しない', () => {
  const s = saved({ answers: [9] });
  const snap = JSON.stringify(s);
  exam.restoreExam(s, ALLQ, NOW);
  assert.strictEqual(JSON.stringify(s), snap);
});

test('canAnswer: 期限前かつ未提出のときだけ true', () => {
  assert.strictEqual(exam.canAnswer(NOW + 1, NOW, false), true);
  assert.strictEqual(exam.canAnswer(NOW, NOW, false), false);
  assert.strictEqual(exam.canAnswer(NOW - 1, NOW, false), false);
  assert.strictEqual(exam.canAnswer(NOW + 60000, NOW, true), false);
  assert.strictEqual(exam.canAnswer(NaN, NOW, false), false);
});

test('scoreByDomain: answers が null・undefined・短い配列でも例外を投げず未回答扱い', () => {
  const none = { strategy: { correct: 0, total: 2 }, technology: { correct: 0, total: 1 } };
  assert.deepStrictEqual(scoreByDomain(QS, null), none);
  assert.deepStrictEqual(scoreByDomain(QS, undefined), none);
  assert.deepStrictEqual(scoreByDomain(QS, [0]), { strategy: { correct: 1, total: 2 }, technology: { correct: 0, total: 1 } });
});

/* ---- E1: 他タブでの終了検知 ---- */
test('examStatus: 保存なし・不正は gone、別 ID は other、同じ ID は active', () => {
  for (const bad of [null, undefined, 'x', 1, [], {}]) {
    assert.strictEqual(exam.examStatus(bad, 'e1'), 'gone', JSON.stringify(bad));
  }
  assert.strictEqual(exam.examStatus({ examId: 'e2', questionIds: ['q1'] }, 'e1'), 'other');
  assert.strictEqual(exam.examStatus({ questionIds: ['q1'] }, 'e1'), 'other');
  assert.strictEqual(exam.examStatus({ examId: 'e1', questionIds: ['q1'] }, 'e1'), 'active');
  assert.strictEqual(exam.examStatus({ examId: 'e1', questionIds: ['q1'] }, null), 'other');
});

test('newExamId: 時刻と乱数から文字列を作り、乱数が違えば別の ID', () => {
  const a = exam.newExamId(NOW, () => 0.1), b = exam.newExamId(NOW, () => 0.2);
  assert.strictEqual(typeof a, 'string');
  assert.notStrictEqual(a, b);
  assert.strictEqual(exam.newExamId(NOW, () => 0.1), a);
});

/* ---- E3 ---- */
test('unansweredCount: null・undefined（欠け）を未回答として数える', () => {
  assert.strictEqual(exam.unansweredCount([null, 1, null, 0]), 2);
  assert.strictEqual(exam.unansweredCount([0, 1]), 0);
  assert.strictEqual(exam.unansweredCount([undefined, 2]), 1);
  assert.strictEqual(exam.unansweredCount([]), 0);
  assert.strictEqual(exam.unansweredCount(null), 0);
});
