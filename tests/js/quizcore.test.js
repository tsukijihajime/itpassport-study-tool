const test = require('node:test');
const assert = require('node:assert');
const { shuffle, makeTermQuiz } = require('../../src/js/quizcore.js');

function lcg(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

function mk(id, name, domain, extra) {
  return Object.assign({ id, name, name_en: '', domain, importance: '○', desc: '説明文 ' + id + ' です。', plain: 'やさしい' }, extra || {});
}

const TERMS = [
  mk('a1', '経営戦略', 'strategy'), mk('a2', 'SWOT分析', 'strategy'), mk('a3', 'KPI', 'strategy'), mk('a4', 'ROI', 'strategy'),
  mk('b1', 'WBS', 'management'), mk('b2', 'ガントチャート', 'management'),
  mk('c1', 'CPU', 'technology'), mk('c2', 'RAM', 'technology'), mk('c3', 'HTTP', 'technology'),
];

test('shuffle は固定 rng で決定的', () => {
  const a = shuffle([1, 2, 3, 4, 5, 6], lcg(42));
  const b = shuffle([1, 2, 3, 4, 5, 6], lcg(42));
  assert.deepStrictEqual(a, b);
  assert.deepStrictEqual(a.slice().sort(), [1, 2, 3, 4, 5, 6]);
});

test('shuffle は元配列を変更せず新しい配列を返す', () => {
  const src = [1, 2, 3, 4, 5];
  const out = shuffle(src, lcg(1));
  assert.deepStrictEqual(src, [1, 2, 3, 4, 5]);
  assert.notStrictEqual(out, src);
});

test('各問 4 択・重複なし・choices[answer] が正しい用語名（複数 seed）', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const qs = makeTermQuiz(TERMS, 9, lcg(seed));
    assert.strictEqual(qs.length, 9);
    const used = new Set();
    qs.forEach((q) => {
      const t = TERMS.find((x) => x.id === q.termId);
      assert.ok(t);
      assert.ok(!used.has(q.termId));
      used.add(q.termId);
      assert.strictEqual(q.choices.length, 4);
      assert.strictEqual(new Set(q.choices).size, 4);
      assert.strictEqual(q.choices[q.answer], t.name);
      q.choices.forEach((c) => assert.ok(TERMS.some((x) => x.name === c)));
    });
  }
});

test('誤答は同分野を優先する', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const q = makeTermQuiz(TERMS, 9, lcg(seed)).find((x) => x.termId === 'a1');
    const dom = TERMS.filter((t) => t.domain === 'strategy').map((t) => t.name);
    q.choices.forEach((c) => assert.ok(dom.includes(c)));
  }
});

test('同分野が足りなければ他分野から補う', () => {
  const q = makeTermQuiz(TERMS, 9, lcg(3)).find((x) => x.termId === 'b1');
  assert.strictEqual(q.choices.length, 4);
  assert.strictEqual(new Set(q.choices).size, 4);
});

test('4 語未満なら []', () => {
  assert.deepStrictEqual(makeTermQuiz(TERMS.slice(0, 3), 10, lcg(1)), []);
  assert.deepStrictEqual(makeTermQuiz([], 10, lcg(1)), []);
});

test('n が用語数より大きければ用語数まで（重複なし）', () => {
  const qs = makeTermQuiz(TERMS, 100, lcg(5));
  assert.strictEqual(qs.length, TERMS.length);
  assert.strictEqual(new Set(qs.map((q) => q.termId)).size, TERMS.length);
});

test('n が小さければ n 問', () => {
  assert.strictEqual(makeTermQuiz(TERMS, 4, lcg(5)).length, 4);
});

test('desc が用語名を含む場合は「◯◯」で伏せる', () => {
  const terms = TERMS.map((t) => t.id === 'c1'
    ? Object.assign({}, t, { name_en: 'Central Processing Unit', desc: 'CPUは中央演算処理装置（central processing unit）で、CPUが命令を実行する。' })
    : t);
  const q = makeTermQuiz(terms, 9, lcg(2)).find((x) => x.termId === 'c1');
  assert.strictEqual(q.prompt, '「◯◯」は中央演算処理装置（「◯◯」）で、「◯◯」が命令を実行する。');
  assert.ok(!q.prompt.includes('CPU'));
});

test('desc が用語名を含まなければそのまま', () => {
  const q = makeTermQuiz(TERMS, 9, lcg(2)).find((x) => x.termId === 'a1');
  assert.strictEqual(q.prompt, TERMS[0].desc);
});

test('正規表現記号を含む名前でも壊れず伏せる', () => {
  const terms = TERMS.map((t) => t.id === 'a3' ? Object.assign({}, t, { name: 'C++(基礎)', desc: 'C++(基礎)は言語です。' }) : t);
  const q = makeTermQuiz(terms, 9, lcg(2)).find((x) => x.termId === 'a3');
  assert.strictEqual(q.prompt, '「◯◯」は言語です。');
});
