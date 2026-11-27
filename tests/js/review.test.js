const test = require('node:test');
const assert = require('node:assert');
const { reviewQuestions } = require('../../src/js/review.js');

const QS = [{ id: 'q1' }, { id: 'q2' }, { id: 'q3' }, { id: 'q4' }];
const ids = (a) => a.map((q) => q.id);

test('wrongIds に含まれる問題だけを返す', () => {
  assert.deepStrictEqual(ids(reviewQuestions(QS, ['q3', 'q1'])), ['q3', 'q1']);
});
test('存在しない id は黙って無視する', () => {
  assert.deepStrictEqual(ids(reviewQuestions(QS, ['zzz', 'q2', 'q9'])), ['q2']);
});
test('空の wrongIds は []', () => {
  assert.deepStrictEqual(reviewQuestions(QS, []), []);
});
test('問題が空・未指定でも []', () => {
  assert.deepStrictEqual(reviewQuestions([], ['q1']), []);
  assert.deepStrictEqual(reviewQuestions(undefined, undefined), []);
});
test('順序は wrongIds に従う', () => {
  assert.deepStrictEqual(ids(reviewQuestions(QS, ['q4', 'q2', 'q1'])), ['q4', 'q2', 'q1']);
});
test('wrongIds の重複は 1 問にまとめる', () => {
  assert.deepStrictEqual(ids(reviewQuestions(QS, ['q2', 'q2', 'q1', 'q2'])), ['q2', 'q1']);
});
test('入力を変更しない', () => {
  const qs = QS.slice(), w = ['q3', 'q1', 'q3'];
  reviewQuestions(qs, w);
  assert.deepStrictEqual(qs, QS);
  assert.deepStrictEqual(w, ['q3', 'q1', 'q3']);
});

const { reviewHeading, reviewSummary } = require('../../src/js/review.js');

test('reviewHeading は対象数を含む見出しを返す', () => {
  assert.strictEqual(reviewHeading(5), '復習する問題が 5 問あります');
  assert.strictEqual(reviewHeading(1), '復習する問題が 1 問あります');
});
test('reviewSummary は残数の文を返す（0 でも矛盾しない）', () => {
  assert.strictEqual(reviewSummary(2), 'あと 2 問が復習対象です。');
  assert.strictEqual(reviewSummary(0), 'あと 0 問が復習対象です。');
});
