/* 過去問まわりの DOM 配線: 問題演習の出題元・出典表示、模擬試験のモード選択と過去問モード。 */
const test = require('node:test');
const assert = require('node:assert');
const { openMock, openPractice, memoryBackend } = require('./fakedom.js');

const mk = (id, over) => Object.assign({ id, domain: 'strategy', category: '法務', q: '問題 ' + id,
  choices: ['a', 'b', 'c', 'd'], answer: 0, explanation: '解説 ' + id, wrong_notes: ['', 'bの注', '', ''], terms: [] }, over);
const pmk = (no, over) => mk('p2026r08-' + String(no).padStart(3, '0'), Object.assign({
  exam: '2026r08', exam_label: '令和8年度 公開問題', no, source: '出典：令和8年度 ITパスポート試験 公開問題 問' + no,
  domain: ['strategy', 'management', 'technology'][(no - 1) % 3], category: '過去' + ((no - 1) % 3) }, over));
const OWN = [mk('q1'), mk('q2', { domain: 'management', category: '計画' }), mk('q3', { domain: 'technology', category: '通信' })];
const PAST = [pmk(3, { source_note: '表を描き直しています', needs_reference: true }), pmk(1), pmk(2)];
const SPEC = { verified: true, totalQuestions: 3, minutes: 1, domains: { strategy: 1, management: 1, technology: 1 },
  scored: { officialQuestions: 100, total: 92 } };
const T0 = 1800000000000;
const KEY = 'itp:v1:exam:current';

/* ---- 問題演習 ---- */
function practice(past) {
  const backend = memoryBackend();
  const data = { questions: past ? OWN.concat(PAST) : OWN, terms: [] };
  return Object.assign({ backend }, openPractice({ backend, data, past }));
}

test('問題演習: 過去問があると出題元の選択肢（自作・回ごと）が入る', () => {
  const p = practice(true);
  assert.deepStrictEqual(p.$('practice-origin').children.map((o) => o.value), ['original', 'past:2026r08']);
  assert.strictEqual(p.$('practice-origin').children[1].textContent, '過去問：令和8年度 公開問題');
});

test('問題演習: 過去問が無いページには出題元の要素がない（従来どおり）', () => {
  const p = practice(false);
  assert.ok(!p.$('practice-origin'));
  assert.match(p.$('practice-match').textContent, /該当 3 問/);
});

test('問題演習: 出題元の絞込が該当数と中分類に連動する', () => {
  const p = practice(true);
  assert.match(p.$('practice-match').textContent, /該当 6 問/);
  p.setValue('practice-origin', 'past:2026r08');
  assert.match(p.$('practice-match').textContent, /該当 3 問/);
  assert.deepStrictEqual(p.$('practice-category').children.map((o) => o.value), ['', '過去0', '過去1', '過去2']);
  p.setValue('practice-origin', 'original');
  assert.match(p.$('practice-match').textContent, /該当 3 問/);
  assert.deepStrictEqual(p.$('practice-category').children.map((o) => o.value), ['', '計画', '法務', '通信'].sort());
});

test('問題演習: 過去問を出すと出典・改変の注記と出題資料リンクが問題文の下に出る', () => {
  const p = practice(true);
  p.setValue('practice-origin', 'past:2026r08');
  p.$('practice-start').click();
  const stem = p.$('practice-stem').textContent;
  assert.match(stem, /^問題 p2026r08-/);
  const notes = p.notes();
  assert.strictEqual(notes.length, 1);
  const no = Number(/-(\d+)$/.exec(stem.replace('問題 ', ''))[1]);
  const expected = '出典：令和8年度 ITパスポート試験 公開問題 問' + no + (no === 3 ? '（表を描き直しています）' : '');
  assert.ok(notes[0].textContent.startsWith(expected), notes[0].textContent);
  const links = notes[0].children.filter((c) => c.tagName === 'A');
  assert.strictEqual(links.length, no === 3 ? 1 : 0);
  if (links.length) {
    assert.strictEqual(links[0].href, 'reference.html');
    assert.strictEqual(links[0].target, '_blank');
    assert.strictEqual(links[0].rel, 'noopener');
  }
});

test('問題演習: 自作問題では出典行が出ず、回答後の解説に過去問は出典が出る', () => {
  const p = practice(true);
  p.setValue('practice-origin', 'original');
  p.$('practice-start').click();
  assert.strictEqual(p.notes().length, 0);
  p.setValue('practice-origin', 'past:2026r08');
  p.$('practice-start').click();
  p.choose(1); /* 誤答 */
  assert.strictEqual(p.$('practice-feedback').descendants().filter((e) => e.className === 'source-note').length, 1);
});

test('問題演習: 結果の誤答一覧に出典が出る', () => {
  const p = practice(true);
  p.setValue('practice-origin', 'past:2026r08');
  p.$('practice-start').click();
  for (let i = 0; i < 3; i++) {
    p.choose(1); /* 全問誤答 */
    p.$('practice-feedback').descendants().filter((e) => e.tagName === 'BUTTON').pop().click();
  }
  const sum = p.$('practice-summary');
  assert.strictEqual(sum.descendants().filter((e) => e.className === 'source-note').length, 3);
});

test('問題演習: 出典は textContent で出す（HTML を差し込まない）', () => {
  const backend = memoryBackend();
  const data = { questions: [pmk(1, { source: '出典：<img src=x onerror=1>' })], terms: [] };
  const p = openPractice({ backend, data, past: true });
  p.$('practice-start').click();
  const n = p.notes()[0];
  assert.strictEqual(n.textContent, '出典：<img src=x onerror=1>');
  assert.strictEqual(n.innerHTML, '');
});

/* ---- 模擬試験 ---- */
function mock(data, env) {
  env = env || { backend: memoryBackend(), clock: { t: T0 } };
  return Object.assign({ env }, openMock({ backend: env.backend, clock: env.clock, data }));
}
const PAST_DATA = { questions: OWN, past: PAST, terms: [], spec: SPEC };

test('模擬試験: 過去問が無いデータではモード選択がなく従来どおり', () => {
  const t = mock({ questions: OWN, terms: [], spec: SPEC });
  assert.ok(!t.$('mock-mode'));
  t.click('mock-begin');
  assert.deepStrictEqual(t.visibleScreen(), ['mock-exam']);
});

test('模擬試験: モード選択にランダムと過去問が並び、既定はランダム', () => {
  const t = mock(PAST_DATA);
  const m = t.$('mock-mode');
  assert.deepStrictEqual(m.children.map((o) => o.value), ['random', 'past:2026r08']);
  assert.match(m.children[1].textContent, /令和8年度 公開問題/);
  assert.strictEqual(t.$('mock-mode-note').hidden, true);
});

test('模擬試験: 過去問モードでは採点対象外の注記を spec の数値で出す', () => {
  const t = mock(PAST_DATA);
  t.$('mock-mode').value = 'past:2026r08';
  t.$('mock-mode').dispatch('change', {});
  assert.strictEqual(t.$('mock-mode-note').hidden, false);
  assert.strictEqual(t.$('mock-mode-note').textContent,
    '本試験では 100 問のうち 8 問が採点対象外ですが、ここでは全問を採点します。');
  t.$('mock-mode').value = 'random';
  t.$('mock-mode').dispatch('change', {});
  assert.strictEqual(t.$('mock-mode-note').hidden, true);
});

test('模擬試験: 自作問題のプールが足りなければランダムは選択肢に出ない', () => {
  const t = mock({ questions: [], past: PAST, terms: [], spec: SPEC });
  assert.deepStrictEqual(t.$('mock-mode').children.map((o) => o.value), ['past:2026r08']);
  t.click('mock-begin');
  assert.deepStrictEqual(t.visibleScreen(), ['mock-exam']);
});

test('模擬試験: 過去問モードは no 順に全問出し、mode と exam を保存する', () => {
  const t = mock(PAST_DATA);
  t.$('mock-mode').value = 'past:2026r08';
  t.click('mock-begin');
  const s = JSON.parse(t.env.backend.getItem(KEY));
  assert.deepStrictEqual(s.questionIds, ['p2026r08-001', 'p2026r08-002', 'p2026r08-003']);
  assert.strictEqual(s.mode, 'past');
  assert.strictEqual(s.exam, '2026r08');
  assert.strictEqual(t.$('mock-stem').textContent, '問題 p2026r08-001');
  assert.strictEqual(t.$('mock-progress').textContent, '第 1 問 / 3 問');
});

test('模擬試験: ランダムモードは自作問題だけで、mode=random を保存する', () => {
  const t = mock(PAST_DATA);
  t.click('mock-begin');
  const s = JSON.parse(t.env.backend.getItem(KEY));
  assert.strictEqual(s.mode, 'random');
  assert.ok(!('exam' in s));
  assert.ok(s.questionIds.every((id) => !id.startsWith('p')));
});

test('模擬試験: 過去問モードの出典行（注記・資料リンク）は問題ごとに出る', () => {
  const t = mock(PAST_DATA);
  t.$('mock-mode').value = 'past:2026r08';
  t.click('mock-begin');
  const note = () => t.body.descendants().filter((e) => e.className === 'source-note');
  assert.ok(note()[0].textContent.startsWith('出典：令和8年度 ITパスポート試験 公開問題 問1'));
  assert.strictEqual(t.$('mock-nav').children.length, 3);
  t.click('mock-next'); t.click('mock-next');
  const sb = t.body.descendants().find((e) => e.className === 'source-box');
  assert.ok(sb.textContent.includes('（表を描き直しています）'));
  assert.strictEqual(sb.hidden, false);
  assert.strictEqual(sb.descendants().filter((e) => e.tagName === 'A').length, 1);
});

test('模擬試験: 過去問モードの途中状態を再開すると、同じ回・同じ順で復元される', () => {
  const env = { backend: memoryBackend(), clock: { t: T0 } };
  const a = mock(PAST_DATA, env);
  a.$('mock-mode').value = 'past:2026r08';
  a.click('mock-begin');
  a.choose(0);
  const b = mock(PAST_DATA, env);
  assert.deepStrictEqual(b.visibleScreen(), ['mock-resume']);
  b.click('mock-resume-yes');
  assert.deepStrictEqual(b.visibleScreen(), ['mock-exam']);
  assert.strictEqual(b.$('mock-stem').textContent, '問題 p2026r08-001');
  const s = JSON.parse(env.backend.getItem(KEY));
  assert.strictEqual(s.mode, 'past');
  assert.strictEqual(s.exam, '2026r08');
  assert.deepStrictEqual(s.answers, [0, null, null]);
});

test('模擬試験: 旧形式（mode なし）の保存は、自作問題のランダム試験として再開できる', () => {
  const env = { backend: memoryBackend(), clock: { t: T0 } };
  env.backend.setItem(KEY, JSON.stringify({ examId: 'e1', questionIds: ['q1', 'q2', 'q3'], answers: [null, null, null],
    deadlineMs: T0 + 30000 }));
  const t = mock(PAST_DATA, env);
  assert.deepStrictEqual(t.visibleScreen(), ['mock-resume']);
  t.click('mock-resume-yes');
  assert.deepStrictEqual(t.visibleScreen(), ['mock-exam']);
  assert.strictEqual(JSON.parse(env.backend.getItem(KEY)).mode, 'random');
});

test('模擬試験: 提出すると結果の誤答一覧に出典と改変の注記が出て、全問を採点する', () => {
  const t = mock(PAST_DATA);
  t.$('mock-mode').value = 'past:2026r08';
  t.click('mock-begin');
  t.choose(0); t.click('mock-next'); t.choose(0); t.click('mock-next'); t.choose(1); /* 問3 だけ誤答 */
  t.click('mock-submit');
  t.click('mock-confirm-yes');
  const res = t.$('mock-result');
  assert.match(res.textContent, /総合 2 \/ 3 問正解/);
  const notes = res.descendants().filter((e) => e.className === 'source-note');
  assert.strictEqual(notes.length, 1);
  assert.ok(notes[0].textContent.startsWith('出典：令和8年度 ITパスポート試験 公開問題 問3（表を描き直しています）'));
  assert.strictEqual(notes[0].children.filter((c) => c.tagName === 'A').length, 1);
});

test('模擬試験: 過去問の誤答は復習の対象になる（recordAnswer で誤答に残る）', () => {
  const env = { backend: memoryBackend(), clock: { t: T0 } };
  const t = mock(PAST_DATA, env);
  t.$('mock-mode').value = 'past:2026r08';
  t.click('mock-begin');
  t.choose(1);
  t.click('mock-submit');
  t.click('mock-confirm-yes');
  assert.deepStrictEqual(t.win.ITP.wrongIds(t.win.ITP.store), ['p2026r08-001']);
});
