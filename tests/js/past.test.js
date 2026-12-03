/* 過去問まわりの純関数: 出典文字列・出題元の絞込・過去問モードの問題列・保存形式。 */
const test = require('node:test');
const assert = require('node:assert');
const { selectPractice, originOptions } = require('../../src/js/practice.js');
const exam = require('../../src/js/exam.js');
const { sourceText, REFERENCE_URL } = require('../../src/js/qview.js');
const { reviewQuestions } = require('../../src/js/review.js');

const rng = () => 0.3;
const own = (id, d, c) => ({ id, domain: d, category: c });
const past = (exam_, no, d, c) => ({ id: 'p' + exam_ + '-' + String(no).padStart(3, '0'), domain: d, category: c,
  exam: exam_, exam_label: 'ラベル' + exam_, no, source: '出典' + no, choices: ['a', 'b', 'c', 'd'], answer: 0 });
const QS = [own('q1', 'strategy', '法務'), own('q2', 'technology', 'ネットワーク'),
  past('2026r08', 2, 'technology', 'ネットワーク'), past('2026r08', 1, 'strategy', '法務'),
  past('2025r01', 1, 'strategy', '法務')];
const base = { domain: '', category: '', unansweredFirst: false, answeredIds: [] };
const ids = (a) => a.map((q) => q.id).sort();

test('sourceText: 出典と改変の注記を組み立てる', () => {
  assert.strictEqual(sourceText({ source: '出典：A 問3' }), '出典：A 問3');
  assert.strictEqual(sourceText({ source: '出典：A 問3', source_note: '表を描き直しています' }),
    '出典：A 問3（表を描き直しています）');
  assert.strictEqual(sourceText({ source: '出典：A 問3', source_note: '' }), '出典：A 問3');
});

test('sourceText: 出典が無ければ空文字（自作問題は何も出ない）', () => {
  assert.strictEqual(sourceText({ q: 'x' }), '');
  assert.strictEqual(sourceText({ source: '', source_note: 'n' }), '');
  assert.strictEqual(sourceText(null), '');
});

test('REFERENCE_URL は reference.html', () => {
  assert.strictEqual(REFERENCE_URL, 'reference.html');
});

test('selectPractice: origin 未指定・空は全件', () => {
  assert.strictEqual(selectPractice(QS, base, rng).length, 5);
  assert.strictEqual(selectPractice(QS, Object.assign({}, base, { origin: '' }), rng).length, 5);
});

test('selectPractice: origin=original は自作のみ', () => {
  const r = selectPractice(QS, Object.assign({}, base, { origin: 'original' }), rng);
  assert.deepStrictEqual(ids(r), ['q1', 'q2']);
});

test('selectPractice: origin=past:<exam> はその回の過去問のみ', () => {
  const r = selectPractice(QS, Object.assign({}, base, { origin: 'past:2026r08' }), rng);
  assert.deepStrictEqual(ids(r), ['p2026r08-001', 'p2026r08-002']);
  assert.deepStrictEqual(selectPractice(QS, Object.assign({}, base, { origin: 'past:none' }), rng), []);
});

test('selectPractice: origin は分野・中分類と組み合わさる', () => {
  const r = selectPractice(QS, { origin: 'past:2026r08', domain: 'strategy', category: '法務' }, rng);
  assert.deepStrictEqual(ids(r), ['p2026r08-001']);
  assert.deepStrictEqual(selectPractice(QS, { origin: 'original', category: 'ネットワーク' }, rng).length, 1);
});

test('originOptions: 過去問が無ければ空（選択肢を出さない）', () => {
  assert.deepStrictEqual(originOptions([own('q1', 'strategy', 'x')]), []);
  assert.deepStrictEqual(originOptions(undefined), []);
});

test('originOptions: すべて・自作問題・回ごとの過去問（回の降順）', () => {
  assert.deepStrictEqual(originOptions(QS), [
    { value: '', label: 'すべて' },
    { value: 'original', label: '自作問題' },
    { value: 'past:2026r08', label: '過去問：ラベル2026r08' },
    { value: 'past:2025r01', label: '過去問：ラベル2025r01' },
  ]);
});

test('pastExamQuestions: その回を no 昇順で全問返す（入力は変更しない）', () => {
  const pool = [past('2026r08', 3, 'a', 'c'), past('2025r01', 1, 'a', 'c'), past('2026r08', 1, 'a', 'c'), past('2026r08', 2, 'a', 'c')];
  const snap = JSON.stringify(pool);
  const r = exam.pastExamQuestions(pool, '2026r08');
  assert.deepStrictEqual(r.map((q) => q.no), [1, 2, 3]);
  assert.strictEqual(JSON.stringify(pool), snap);
  assert.deepStrictEqual(exam.pastExamQuestions(pool, 'zzz'), []);
  assert.deepStrictEqual(exam.pastExamQuestions(undefined, '2026r08'), []);
});

const SPEC = { totalQuestions: 3, minutes: 5, domains: { strategy: 1, management: 1, technology: 1 },
  scored: { officialQuestions: 100, total: 92 } };

test('examModes: プールが足りればランダムも出し、そろった回を過去問モードに出す', () => {
  const pool = [own('a', 'strategy'), own('b', 'management'), own('c', 'technology')];
  const pa = [past('2026r08', 1, 'strategy'), past('2026r08', 2, 'management'), past('2026r08', 3, 'technology'),
    past('2025r01', 1, 'strategy')];
  const m = exam.examModes(pool, pa, SPEC);
  assert.deepStrictEqual(m.map((x) => x.value), ['random', 'past:2026r08']);
  assert.match(m[0].label, /ランダム/);
  assert.match(m[1].label, /ラベル2026r08/);
});

test('examModes: プール不足ならランダムは出さない。過去問が無ければ過去問モードも出ない', () => {
  const pa = [past('2026r08', 1, 'strategy'), past('2026r08', 2, 'management'), past('2026r08', 3, 'technology')];
  assert.deepStrictEqual(exam.examModes([], pa, SPEC).map((x) => x.value), ['past:2026r08']);
  const pool = [own('a', 'strategy'), own('b', 'management'), own('c', 'technology')];
  assert.deepStrictEqual(exam.examModes(pool, [], SPEC).map((x) => x.value), ['random']);
});

test('pastScoringNote: spec の数値から作る。無ければ空', () => {
  assert.strictEqual(exam.pastScoringNote(SPEC), '本試験では 100 問のうち 8 問が採点対象外ですが、ここでは全問を採点します。');
  assert.strictEqual(exam.pastScoringNote({}), '');
  assert.strictEqual(exam.pastScoringNote({ scored: { officialQuestions: 100 } }), '');
  assert.strictEqual(exam.pastScoringNote({ scored: { officialQuestions: 100, total: 100 } }), '');
});

const ALLQ = [past('2026r08', 1, 'a', 'c'), past('2026r08', 2, 'a', 'c'), own('q1', 'strategy')];
ALLQ.forEach((q) => { q.choices = ['a', 'b', 'c', 'd']; });
const NOW = 1800000000000;
const saved = (o) => Object.assign({ examId: 'e1', questionIds: ['p2026r08-001', 'p2026r08-002'], answers: [0, null],
  deadlineMs: NOW + 60000 }, o || {});

test('restoreExam: mode と exam を復元する', () => {
  const r = exam.restoreExam(saved({ mode: 'past', exam: '2026r08' }), ALLQ, NOW);
  assert.strictEqual(r.action, 'resume');
  assert.strictEqual(r.mode, 'past');
  assert.strictEqual(r.exam, '2026r08');
});

test('restoreExam: 旧形式（mode なし）はランダム扱いで読める', () => {
  const r = exam.restoreExam(saved({ questionIds: ['q1'], answers: [null] }), ALLQ, NOW);
  assert.strictEqual(r.action, 'resume');
  assert.strictEqual(r.mode, 'random');
  assert.strictEqual(r.exam, null);
});

test('restoreExam: 不正な mode はランダム扱い。none/discard でも mode を持つ', () => {
  assert.strictEqual(exam.restoreExam(saved({ mode: 'x', exam: 5 }), ALLQ, NOW).mode, 'random');
  assert.strictEqual(exam.restoreExam(saved({ mode: 'past' }), ALLQ, NOW).exam, null);
  assert.strictEqual(exam.restoreExam(null, ALLQ, NOW).mode, 'random');
});

test('復習: 過去問の誤答も reviewQuestions で拾える', () => {
  const r = reviewQuestions(ALLQ, ['p2026r08-002', 'q1']);
  assert.deepStrictEqual(r.map((q) => q.id), ['p2026r08-002', 'q1']);
});
