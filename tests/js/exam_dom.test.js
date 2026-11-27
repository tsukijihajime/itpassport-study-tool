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

/* ---- E1: 2 タブ ---- */
const GONE_TEXT = 'この試験は別のタブで提出されたか、終了しました。';
/* A が開始し、B が同じ試験を再開した状態を作る */
function twoTabs() {
  const env = setup();
  const a = open(env);
  a.click('mock-begin');
  const b = open(env);
  assert.deepStrictEqual(b.visibleScreen(), ['mock-resume']);
  b.click('mock-resume-yes');
  assert.deepStrictEqual(b.visibleScreen(), ['mock-exam']);
  return { env, a, b };
}
function submitAll(tab) {
  tab.click('mock-submit');
  tab.click('mock-confirm-yes');
}
function assertGone(tab) {
  assert.ok(!tab.$('mock-gone').hidden, '終了済みの表示が出ていない');
  assert.strictEqual(tab.$('mock-gone-text').textContent, GONE_TEXT);
  assert.strictEqual(tab.$('mock-gone').getAttribute('role'), 'alert');
  assert.strictEqual(tab.$('mock-submit').disabled, true);
  assert.ok(tab.$('mock-result').hidden, '結果を出してはいけない');
  assert.ok(tab.$('mock-choices').querySelectorAll('button').every((x) => x.disabled), '回答できてしまう');
}

test('E1: 開始・再開した試験は examId を持ち、再開しても同じ ID', () => {
  const { env } = twoTabs();
  const s = savedOf(env);
  assert.strictEqual(typeof s.examId, 'string');
  assert.ok(s.examId.length > 0);
});

test('E1: A が提出した後に B が回答しても書き戻さず、終了済み表示になる', () => {
  const { env, a, b } = twoTabs();
  a.choose(0);
  submitAll(a);
  assert.deepStrictEqual(a.visibleScreen(), ['mock-result']);
  assert.strictEqual(env.backend.getItem(KEY), null);
  const before = env.backend.getItem('itp:v1:progress');
  b.choose(1);
  assert.strictEqual(env.backend.getItem(KEY), null, '提出済みの試験が書き戻された');
  assertGone(b);
  submitAll(b);
  assert.strictEqual(env.backend.getItem('itp:v1:progress'), before, '回答が二重に記録された');
  const c = open(env);
  assert.deepStrictEqual(c.visibleScreen(), ['mock-start'], 'リロード後に再開が出た');
});

test('E1: A が提出した後に B が（回答せず）提出しても記録しない', () => {
  const { env, a, b } = twoTabs();
  a.choose(0);
  submitAll(a);
  const before = env.backend.getItem('itp:v1:progress');
  b.choose(0);  // gone になる前に B の回答を試みる場合も含め、記録は増えない
  b.click('mock-confirm-yes');
  assert.strictEqual(env.backend.getItem('itp:v1:progress'), before);
  assertGone(b);
});

test('E1: submit 直前の判定（回答なしで提出確認まで進んだ B）', () => {
  const { env, a, b } = twoTabs();
  b.click('mock-submit');
  a.choose(0);
  submitAll(a);
  const before = env.backend.getItem('itp:v1:progress');
  b.click('mock-confirm-yes');
  assert.strictEqual(env.backend.getItem('itp:v1:progress'), before, 'B の提出で記録が増えた');
  assertGone(b);
});

test('E1: storage イベントで他タブの提出を検知して終了済みにする', () => {
  const { env, a, b } = twoTabs();
  submitAll(a);
  b.fireWindow('storage', { key: KEY, newValue: null });
  assertGone(b);
  assert.strictEqual(env.backend.getItem(KEY), null);
});

test('E1: 無関係なキーの storage イベントでは何もしない', () => {
  const { b } = twoTabs();
  b.fireWindow('storage', { key: 'itp:v1:progress', newValue: '{}' });
  assert.ok(b.$('mock-gone').hidden);
});

test('E1: 他タブで別の試験が始まったら、古いタブの回答は書かない', () => {
  const { env, a, b } = twoTabs();
  submitAll(a);
  a.click('mock-begin');  // 「もう一度受ける」の後の開始と同じ
  const newer = env.backend.getItem(KEY);
  b.choose(2);
  assert.strictEqual(env.backend.getItem(KEY), newer, '別の試験を上書きした');
  assertGone(b);
});

test('E1: 終了済みのタブから新しい試験を始められる', () => {
  const { env, a, b } = twoTabs();
  submitAll(a);
  b.choose(1);
  b.click('mock-gone-new');
  assert.deepStrictEqual(b.visibleScreen(), ['mock-start']);
  b.click('mock-begin');
  assert.ok(b.$('mock-gone').hidden);
  assert.strictEqual(b.$('mock-submit').disabled, false);
  b.choose(1);
  assert.strictEqual(savedOf(env).answers.filter((x) => x === 1).length, 1);
});

test('E1: 旧形式（examId なし）の保存データは破棄せず ID を付けて再開する', () => {
  const env = setup();
  putSaved(env, { questionIds: ['q1', 'q2', 'q3'], answers: [0, null, null], deadlineMs: T0 + 30000 });
  const tab = open(env);
  tab.click('mock-resume-yes');
  const s = savedOf(env);
  assert.strictEqual(typeof s.examId, 'string');
  assert.deepStrictEqual(s.answers, [0, null, null]);
  tab.choose(3);
  assert.ok(tab.$('mock-gone').hidden);
});

/* ---- E3 ---- */
test('E3: 確認パネルを開いたまま回答すると未回答数が更新される', () => {
  const env = setup();
  const tab = open(env);
  tab.click('mock-begin');
  tab.click('mock-submit');
  assert.ok(tab.$('mock-confirm-text').textContent.includes('未回答の問題が 3 問'));
  tab.choose(0);
  assert.ok(!tab.$('mock-confirm').hidden);
  assert.ok(tab.$('mock-confirm-text').textContent.includes('未回答の問題が 2 問'), tab.$('mock-confirm-text').textContent);
  tab.click('mock-next'); tab.choose(0);
  tab.click('mock-next'); tab.choose(0);
  tab.click('mock-submit');
  assert.ok(tab.$('mock-confirm-text').textContent.includes('全問に解答済み'));
});

/* ---- E6 ---- */
const EXPIRED_TEXT = '試験時間が終了したため、提出済みとして採点しました。';
const resultFirst = (tab) => tab.$('mock-result').children[0].textContent;
const resultText = (tab) => tab.$('mock-result').textContent;

test('E6: 期限切れで自動提出されたら結果の先頭に注記を出す', () => {
  const env = setup();
  const tab = open(env);
  tab.click('mock-begin');
  tab.choose(0);
  env.clock.t = T0 + 60000;
  tab.tick();
  assert.deepStrictEqual(tab.visibleScreen(), ['mock-result']);
  assert.strictEqual(resultFirst(tab), EXPIRED_TEXT);
});

test('E6: 開いた時点で期限切れなら提出扱いにして注記を出す', () => {
  const env = setup();
  putSaved(env, { examId: 'e1', questionIds: ['q1', 'q2', 'q3'], answers: [0, null, null], deadlineMs: T0 - 1 });
  const tab = open(env);
  assert.deepStrictEqual(tab.visibleScreen(), ['mock-result']);
  assert.strictEqual(resultFirst(tab), EXPIRED_TEXT);
  assert.strictEqual(progressOf(env).answered.q1.correct, true);
});

test('E6: 再開画面のまま期限が過ぎてから再開を押しても注記を出す', () => {
  const env = setup();
  putSaved(env, { examId: 'e1', questionIds: ['q1', 'q2', 'q3'], answers: [0, null, null], deadlineMs: T0 + 1000 });
  const tab = open(env);
  env.clock.t = T0 + 2000;
  tab.click('mock-resume-yes');
  assert.strictEqual(resultFirst(tab), EXPIRED_TEXT);
});

test('E6: 通常の提出では注記を出さない', () => {
  const env = setup();
  const tab = open(env);
  tab.click('mock-begin');
  tab.click('mock-submit');
  tab.click('mock-confirm-yes');
  assert.deepStrictEqual(tab.visibleScreen(), ['mock-result']);
  assert.ok(!resultText(tab).includes(EXPIRED_TEXT));
});

test('E6: bfcache からの復帰（pageshow persisted）で期限切れを検知して提出する', () => {
  const env = setup();
  const tab = open(env);
  tab.click('mock-begin');
  env.clock.t = T0 + 120000;
  tab.fireWindow('pageshow', { persisted: true });
  assert.deepStrictEqual(tab.visibleScreen(), ['mock-result']);
  assert.strictEqual(resultFirst(tab), EXPIRED_TEXT);
});

test('E6: bfcache 復帰時に他タブでの提出も検知する', () => {
  const { env, a, b } = twoTabs();
  submitAll(a);
  b.fireWindow('pageshow', { persisted: true });
  assertGone(b);
  assert.strictEqual(env.backend.getItem(KEY), null);
});

/* ---- E7 ---- */
const LOAD_ERROR = '模擬試験を読み込めませんでした。ページを再読み込みしてください。';
function assertLoadError(tab) {
  const e = tab.$('mock-load-error');
  assert.ok(e, 'テンプレートに #mock-load-error が無い');
  assert.strictEqual(e.hidden, false);
  assert.strictEqual(e.getAttribute('role'), 'alert');
  assert.strictEqual(e.textContent, LOAD_ERROR);
  assert.deepStrictEqual(tab.visibleScreen(), []);
}

test('E7: 読込エラー表示は通常は hidden', () => {
  const tab = open(setup());
  assert.strictEqual(tab.$('mock-load-error').hidden, true);
});

test('E7: ITP.recordAnswer が無い（progress.js 読込失敗）なら読込エラーを出す', () => {
  assertLoadError(open(setup(), { scripts: ['storage.js', 'common.js', 'qview.js', 'exam.js'] }));
});

test('E7: ITP.store が無い（storage.js・common.js 読込失敗）なら読込エラーを出す', () => {
  assertLoadError(open(setup(), { scripts: ['progress.js', 'qview.js', 'exam.js'] }));
});

test('E7: 埋め込みデータが壊れていても読込エラーを出す', () => {
  const env = setup();
  assertLoadError(openMock({ backend: env.backend, clock: env.clock, data: undefined }));
});

/* ---- E4 ---- */
const SVG = QUESTIONS[1].figure;
function figuresIn(el) {
  return el.descendants().filter((e) => e.getAttribute('role') === 'img');
}

test('E4: 結果の誤答・未回答リストで図つき問題の図を表示する（role=img・aria-label は figure_alt）', () => {
  const env = setup();
  const tab = open(env);
  tab.click('mock-begin');
  tab.click('mock-submit');
  tab.click('mock-confirm-yes');
  const figs = figuresIn(tab.$('mock-result'));
  assert.strictEqual(figs.length, 1, '図が 1 つだけ出ること（図のない問題には出さない）');
  assert.strictEqual(figs[0].innerHTML, SVG);
  assert.strictEqual(figs[0].getAttribute('aria-label'), '四角形の図');
  assert.ok(figs[0].className.includes('practice-figure'));
});

test('E4: 試験中の図表示も共有部品で行う（図の有無で切り替わる）', () => {
  const env = setup();
  const tab = open(env);
  tab.click('mock-begin');
  for (let i = 0; i < 3; i++) {
    const fig = tab.$('mock-figure');
    if (currentId(tab) === 'q2') {
      assert.strictEqual(fig.hidden, false);
      assert.strictEqual(fig.innerHTML, SVG);
      assert.strictEqual(fig.getAttribute('aria-label'), '四角形の図');
    } else {
      assert.strictEqual(fig.hidden, true);
      assert.strictEqual(fig.getAttribute('role'), null);
    }
    tab.click('mock-next');
  }
});

test('E4: qview.js が無ければ読込エラーを出す', () => {
  assertLoadError(open(setup(), { scripts: ['storage.js', 'progress.js', 'common.js', 'exam.js'] }));
});

test('E4: 図の innerHTML は qview の共有処理だけが行う（exam.js に複製しない）', () => {
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '../../src/js/exam.js'), 'utf8');
  assert.ok(!/innerHTML/.test(src), 'exam.js に innerHTML がある');
  assert.ok(/qview\.renderFigure/.test(src));
});

/* ---- E5 ---- */
test('E5: 問題一覧は details/summary で、見出しに未回答数を出し、回答で更新する', () => {
  const tab = open(setup());
  tab.click('mock-begin');
  assert.strictEqual(tab.$('mock-nav-box').tagName, 'DETAILS');
  assert.strictEqual(tab.$('mock-nav-summary').tagName, 'SUMMARY');
  assert.strictEqual(tab.$('mock-nav-summary').textContent, '問題一覧（未回答 3 問）');
  assert.strictEqual(tab.$('mock-unanswered').textContent, '未回答 3 問');
  tab.choose(1);
  assert.strictEqual(tab.$('mock-nav-summary').textContent, '問題一覧（未回答 2 問）');
  assert.strictEqual(tab.$('mock-unanswered').textContent, '未回答 2 問');
  const labels = tab.$('mock-nav').querySelectorAll('button').map((b) => b.getAttribute('aria-label'));
  assert.strictEqual(labels.filter((l) => l.endsWith('回答済み')).length, 1);
});

test('E5: 幅 600px 以下では問題一覧を閉じて始め、それより広ければ開いて始める', () => {
  const narrow = open(setup(), { narrow: true });
  narrow.click('mock-begin');
  assert.strictEqual(narrow.$('mock-nav-box').open, false);
  const wide = open(setup(), { narrow: false });
  wide.click('mock-begin');
  assert.strictEqual(wide.$('mock-nav-box').open, true);
});

test('E5: 残り時間・進捗の帯は sticky（top:0・背景色・境界線あり）で、問題一覧は帯の後ろ', () => {
  const fs = require('node:fs'), path = require('node:path');
  const css = fs.readFileSync(path.join(__dirname, '../../src/css/style.css'), 'utf8');
  const rule = /\.mock-bar\s*\{([^}]*)\}/.exec(css);
  assert.ok(rule, '.mock-bar の規則がない');
  assert.match(rule[1], /position:\s*sticky/);
  assert.match(rule[1], /top:\s*0/);
  assert.match(rule[1], /background:\s*var\(--surface\)/);
  assert.match(rule[1], /border[^:]*:\s*1px solid var\(--border\)/);
  const tpl = fs.readFileSync(path.join(__dirname, '../../src/templates/mock.html'), 'utf8');
  assert.ok(tpl.indexOf('class="quiz-status mock-bar"') < tpl.indexOf('<details id="mock-nav-box"'));
  assert.ok(tpl.indexOf('<details id="mock-nav-box"') < tpl.indexOf('id="mock-nav"'));
  assert.ok(/<span[^>]*id="mock-time"[^>]*role="timer"/.test(tpl));
});
