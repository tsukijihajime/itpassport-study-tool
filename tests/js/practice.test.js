const test = require('node:test');
const assert = require('node:assert');
const { selectPractice } = require('../../src/js/practice.js');

function lcg(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
function mk(id, domain, category) { return { id, domain, category }; }

const QS = [
  mk('q1', 'strategy', '法務'), mk('q2', 'strategy', '企業活動'), mk('q3', 'management', 'プロジェクトマネジメント'),
  mk('q4', 'technology', 'ネットワーク'), mk('q5', 'technology', '情報セキュリティ'), mk('q6', 'technology', 'ネットワーク'),
];
const ids = (a) => a.map((q) => q.id);
const base = { domain: '', category: '', unansweredFirst: false, answeredIds: [] };

test('条件なしで全件（順序は rng 次第）', () => {
  assert.deepStrictEqual(ids(selectPractice(QS, base, lcg(1))).sort(), ['q1', 'q2', 'q3', 'q4', 'q5', 'q6']);
});

test('domain で絞り込む', () => {
  const r = selectPractice(QS, Object.assign({}, base, { domain: 'technology' }), lcg(1));
  assert.deepStrictEqual(ids(r).sort(), ['q4', 'q5', 'q6']);
});

test('domain と category の両方で絞り込む', () => {
  const r = selectPractice(QS, Object.assign({}, base, { domain: 'technology', category: 'ネットワーク' }), lcg(2));
  assert.deepStrictEqual(ids(r).sort(), ['q4', 'q6']);
});

test('category のみでも絞り込める', () => {
  const r = selectPractice(QS, Object.assign({}, base, { category: '法務' }), lcg(2));
  assert.deepStrictEqual(ids(r), ['q1']);
});

test('該当なしは空配列', () => {
  assert.deepStrictEqual(selectPractice(QS, Object.assign({}, base, { category: '存在しない' }), lcg(1)), []);
  assert.deepStrictEqual(selectPractice([], base, lcg(1)), []);
});

test('unansweredFirst: 未回答が先、回答済みが後（各群はシャッフル順を保つ）', () => {
  const opts = Object.assign({}, base, { unansweredFirst: true, answeredIds: ['q1', 'q4', 'q6'] });
  const plain = ids(selectPractice(QS, base, lcg(7)));
  const r = ids(selectPractice(QS, opts, lcg(7)));
  assert.deepStrictEqual(r.slice(0, 3).sort(), ['q2', 'q3', 'q5']);
  assert.deepStrictEqual(r.slice(3).sort(), ['q1', 'q4', 'q6']);
  assert.deepStrictEqual(r.slice(0, 3), plain.filter((x) => ['q2', 'q3', 'q5'].includes(x)));
  assert.deepStrictEqual(r.slice(3), plain.filter((x) => ['q1', 'q4', 'q6'].includes(x)));
});

test('unansweredFirst が false なら answeredIds は順序に影響しない', () => {
  const a = ids(selectPractice(QS, Object.assign({}, base, { answeredIds: ['q1', 'q2'] }), lcg(3)));
  const b = ids(selectPractice(QS, base, lcg(3)));
  assert.deepStrictEqual(a, b);
});

test('answeredIds 省略でも動く', () => {
  const r = selectPractice(QS, { domain: '', category: '', unansweredFirst: true }, lcg(3));
  assert.strictEqual(r.length, 6);
});

test('入力配列を変更しない', () => {
  const copy = JSON.stringify(QS);
  selectPractice(QS, Object.assign({}, base, { unansweredFirst: true, answeredIds: ['q1'] }), lcg(5));
  assert.strictEqual(JSON.stringify(QS), copy);
});

test('同じ rng シードなら決定的', () => {
  assert.deepStrictEqual(ids(selectPractice(QS, base, lcg(9))), ids(selectPractice(QS, base, lcg(9))));
});
