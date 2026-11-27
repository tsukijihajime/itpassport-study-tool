/* 模擬試験の DOM 配線（exam.js 下部）を偽 DOM（fakedom.js）で動かすテスト。 */
const test = require('node:test');
const assert = require('node:assert');
const { openMock, memoryBackend } = require('./fakedom.js');

const KEY = 'itp:v1:exam:current';
const QUESTIONS = [
  { id: 'q1', domain: 'strategy', q: '問1', choices: ['a', 'b', 'c', 'd'], answer: 0, explanation: '解説1', terms: [] },
  { id: 'q2', domain: 'management', q: '問2', choices: ['a', 'b', 'c', 'd'], answer: 1, explanation: '解説2', terms: [],
    figure: '<svg viewBox="0 0 10 10"><rect width="10" height="10"/></svg>', figure_alt: '四角形の図' },
  { id: 'q3', domain: 'technology', q: '問3', choices: ['a', 'b', 'c', 'd'], answer: 2, explanation: '解説3', terms: [] },
];
const DATA = {
  questions: QUESTIONS, terms: [],
  spec: { verified: true, totalQuestions: 3, minutes: 1, domains: { strategy: 1, management: 1, technology: 1 } },
};
const T0 = 1800000000000;

function setup(over) {
  const backend = (over && over.backend) || memoryBackend();
  const clock = (over && over.clock) || { t: T0 };
  return Object.assign({ backend, clock }, over || {});
}
const open = (env, extra) => openMock(Object.assign({ backend: env.backend, clock: env.clock, data: DATA }, extra || {}));
const savedOf = (env) => JSON.parse(env.backend.getItem(KEY));
const progressOf = (env) => JSON.parse(env.backend.getItem('itp:v1:progress') || 'null');
const putSaved = (env, v) => env.backend.setItem(KEY, JSON.stringify(v));
/* 表示中の問題の id */
const currentId = (tab) => QUESTIONS.find((q) => q.q === tab.$('mock-stem').textContent).id;

test('開始すると試験画面になり、3 問の試験が保存される', () => {
  const env = setup();
  const tab = open(env);
  assert.deepStrictEqual(tab.visibleScreen(), ['mock-start']);
  tab.click('mock-begin');
  assert.deepStrictEqual(tab.visibleScreen(), ['mock-exam']);
  const s = savedOf(env);
  assert.strictEqual(s.questionIds.length, 3);
  assert.deepStrictEqual(s.answers, [null, null, null]);
});

test('E2: 再開時は restoreExam と同じく整数でない・範囲外の回答を未回答にする', () => {
  const env = setup();
  putSaved(env, { examId: 'e1', questionIds: ['q1', 'q2', 'q3'], answers: [1.5, 9, 2], deadlineMs: T0 + 30000 });
  const tab = open(env);
  assert.deepStrictEqual(tab.visibleScreen(), ['mock-resume']);
  tab.click('mock-resume-yes');
  const labels = tab.$('mock-nav').querySelectorAll('button').map((b) => b.getAttribute('aria-label'));
  assert.deepStrictEqual(labels, ['第1問 未回答', '第2問 未回答', '第3問 回答済み']);
});

test('E2: 期限を過ぎた後（次の tick 前）の回答は採用も保存もしない', () => {
  const env = setup();
  const tab = open(env);
  tab.click('mock-begin');
  env.clock.t = T0 + 60000;  // 期限ちょうど
  tab.choose(0);
  const s = env.backend.getItem(KEY) === null ? null : savedOf(env);
  if (s) assert.deepStrictEqual(s.answers, [null, null, null]);
  const p = progressOf(env);
  assert.ok(!p || Object.keys(p.answered).length === 0, '期限後の回答が記録された');
});
