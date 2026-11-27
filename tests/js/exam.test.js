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
