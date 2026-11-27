const test = require('node:test');
const assert = require('node:assert');
const { recordAnswer, wrongIds, summary, answeredIds } = require('../../src/js/progress.js');

function memStore() {
  const m = {};
  return { get: (k, fb) => (k in m ? JSON.parse(JSON.stringify(m[k])) : fb), set: (k, v) => { m[k] = JSON.parse(JSON.stringify(v)); }, available: true };
}

test('誤答は wrongIds に出る', () => {
  const s = memStore();
  recordAnswer(s, 'q1', false);
  assert.deepStrictEqual(wrongIds(s), ['q1']);
});

test('同じ問題を正解すると wrongIds から消える', () => {
  const s = memStore();
  recordAnswer(s, 'q1', false);
  recordAnswer(s, 'q1', true);
  assert.deepStrictEqual(wrongIds(s), []);
});

test('誤答の重複登録をしない', () => {
  const s = memStore();
  recordAnswer(s, 'q1', false);
  recordAnswer(s, 'q1', false);
  assert.deepStrictEqual(wrongIds(s), ['q1']);
});

test('summary の数が合う', () => {
  const s = memStore();
  recordAnswer(s, 'q1', true);
  recordAnswer(s, 'q2', false);
  recordAnswer(s, 'q3', false);
  recordAnswer(s, 'q3', true);
  assert.deepStrictEqual(summary(s), { answered: 3, correct: 2, wrong: 1 });
});

test('データ構造は answered/wrong で ts を持つ', () => {
  const s = memStore();
  recordAnswer(s, 'q1', true);
  const p = s.get('progress', null);
  assert.strictEqual(p.answered.q1.correct, true);
  assert.strictEqual(typeof p.answered.q1.ts, 'number');
  assert.deepStrictEqual(p.wrong, []);
});

test('空の store の summary は全て 0', () => {
  assert.deepStrictEqual(summary(memStore()), { answered: 0, correct: 0, wrong: 0 });
});

test('answeredIds は回答済み問題 id を返す（正誤問わず）', () => {
  const s = memStore();
  assert.deepStrictEqual(answeredIds(s), []);
  recordAnswer(s, 'q1', true);
  recordAnswer(s, 'q2', false);
  assert.deepStrictEqual(answeredIds(s).sort(), ['q1', 'q2']);
});
