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

/* ---- aliases・境界・誤答候補の除外 ---- */
const fs = require('node:fs');
const path = require('node:path');
const REAL = JSON.parse(fs.readFileSync(path.join(__dirname, '../../data/terms.json'), 'utf8'));

function namesOf(t) {
  return [t.name, t.name_en].concat(t.aliases || []).filter((s) => s && String(s).trim());
}
/* テスト側の独立実装: text に用語 t の名前（name・name_en・aliases）が出ているか。
   ASCII だけの名前は前後が英字でない位置だけを数える（macOS の OS は数えない）。 */
function mentioned(text, t) {
  const low = text.toLowerCase();
  return namesOf(t).some((n) => {
    const key = n.toLowerCase();
    const ascii = /^[\x00-\x7F]+$/.test(n);
    for (let i = low.indexOf(key); i !== -1; i = low.indexOf(key, i + 1)) {
      if (!ascii) return true;
      const b = text.charAt(i - 1), a = text.charAt(i + key.length);
      if (!/[A-Za-z]/.test(b) && !/[A-Za-z]/.test(a)) return true;
    }
    return false;
  });
}

test('aliases も出題文で伏せる', () => {
  const terms = TERMS.map((t) => t.id === 'b1'
    ? Object.assign({}, t, { name: 'SLA', name_en: 'Service Level Agreement', aliases: ['サービスレベルアグリーメント'],
      desc: 'サービスレベルアグリーメントの略で、SLA は品質の合意です。' })
    : t);
  const q = makeTermQuiz(terms, 9, lcg(2)).find((x) => x.termId === 'b1');
  assert.strictEqual(q.prompt, '「◯◯」の略で、「◯◯」 は品質の合意です。');
});

test('ASCII の名前は英字の境界でだけ伏せる（macOS の OS は残す）', () => {
  const terms = TERMS.map((t) => t.id === 'c1'
    ? Object.assign({}, t, { name: 'OS', name_en: 'Operating System', aliases: ['オペレーティングシステム'],
      desc: 'オペレーティングシステムの略です。Windows、macOS、Linux などが例で、OS は基本ソフトです。Cost は無関係。' })
    : t);
  const q = makeTermQuiz(terms, 9, lcg(2)).find((x) => x.termId === 'c1');
  assert.strictEqual(q.prompt, '「◯◯」の略です。Windows、macOS、Linux などが例で、「◯◯」 は基本ソフトです。Cost は無関係。');
});

test('日本語の名前が長い語の一部のときは名前の部分だけを括弧なしの ◯◯ にする', () => {
  const terms = TERMS.map((t) => t.id === 'a1'
    ? Object.assign({}, t, { name: '著作権', name_en: 'Copyright',
      desc: '著作権法で保護されます。著作権は自動的に発生します。' })
    : t);
  const q = makeTermQuiz(terms, 9, lcg(2)).find((x) => x.termId === 'a1');
  assert.strictEqual(q.prompt, '◯◯法で保護されます。「◯◯」は自動的に発生します。');
});

test('実データ 30 語: 出題文に自分の名前（name・name_en・aliases）が残らない', () => {
  const qs = makeTermQuiz(REAL, REAL.length, lcg(7));
  assert.strictEqual(qs.length, REAL.length);
  qs.forEach((q) => {
    const t = REAL.find((x) => x.id === q.termId);
    assert.ok(!mentioned(q.prompt, t), t.id + ': ' + q.prompt);
  });
});

test('実データ 30 語・多数の seed: 誤答の選択肢の名前が出題文に出ない', () => {
  let hits = [];
  for (let seed = 1; seed <= 300; seed++) {
    makeTermQuiz(REAL, REAL.length, lcg(seed)).forEach((q) => {
      q.choices.forEach((c, i) => {
        if (i === q.answer) return;
        const o = REAL.find((x) => x.name === c);
        if (mentioned(q.prompt, o)) hits.push(seed + ':' + q.termId + '<-' + o.id);
      });
    });
  }
  assert.deepStrictEqual(hits, []);
});

test('実データ: 報告された組み合わせが誤答に出ない', () => {
  const bad = { t019: 't018', t028: 't023', t010: 't004', t002: 't001' };  // 出題語: 出てはいけない誤答
  const byId = Object.fromEntries(REAL.map((t) => [t.id, t]));
  for (let seed = 1; seed <= 200; seed++) {
    makeTermQuiz(REAL, REAL.length, lcg(seed)).forEach((q) => {
      if (!bad[q.termId]) return;
      assert.ok(!q.choices.includes(byId[bad[q.termId]].name), seed + ' ' + q.termId);
    });
  }
});

test('除外で候補が足りないときは他分野から補い、それでも足りなければ出題文に出る用語も使う', () => {
  const terms = [
    mk('s0', '対象語', 'strategy', { desc: '同分野語Aと同分野語Bと他分野語Zに関係します。' }),
    mk('s1', '同分野語A', 'strategy'), mk('s2', '同分野語B', 'strategy'),
    mk('o1', '他分野語X', 'technology'), mk('o2', '他分野語Y', 'technology'), mk('o3', '他分野語Z', 'technology'),
  ];
  for (let seed = 1; seed <= 50; seed++) {
    const q = makeTermQuiz(terms, 6, lcg(seed)).find((x) => x.termId === 's0');
    assert.ok(q, 'seed ' + seed);
    assert.strictEqual(q.choices.length, 4);
    assert.strictEqual(new Set(q.choices).size, 4);
    assert.strictEqual(q.choices[q.answer], '対象語');
    const wrong = q.choices.filter((c) => c !== '対象語');
    assert.ok(wrong.includes('他分野語X') && wrong.includes('他分野語Y'), wrong.join(','));
    // 3 つ目は出題文に出る語から（同分野を優先）
    assert.ok(wrong.includes('同分野語A') || wrong.includes('同分野語B'), wrong.join(','));
  }
});
