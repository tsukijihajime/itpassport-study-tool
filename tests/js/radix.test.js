const test = require('node:test');
const assert = require('node:assert');
const { convertBase, divisionSteps } = require('../../src/js/radix.js');

test('基本変換', () => {
  assert.deepStrictEqual(convertBase('1010', 2, 10), { ok: true, value: '10' });
  assert.deepStrictEqual(convertBase('255', 10, 16), { ok: true, value: 'FF' });
  assert.deepStrictEqual(convertBase('ff', 16, 2), { ok: true, value: '11111111' });
  assert.deepStrictEqual(convertBase('13', 10, 2), { ok: true, value: '1101' });
  assert.deepStrictEqual(convertBase('377', 8, 10), { ok: true, value: '255' });
});

test('前後空白は除去、先頭ゼロは落とす、0 は 0', () => {
  assert.strictEqual(convertBase('  0011  ', 2, 10).value, '3');
  assert.strictEqual(convertBase('000', 10, 2).value, '0');
  assert.strictEqual(convertBase('0', 2, 16).value, '0');
});

test('不正入力は ok:false と日本語エラー', () => {
  for (const [t, f, to] of [['102', 2, 10], ['', 10, 2], ['   ', 10, 2], ['-5', 10, 2],
    ['+5', 10, 2], ['G', 16, 10], ['1 0', 2, 10]]) {
    const r = convertBase(t, f, to);
    assert.strictEqual(r.ok, false, t);
    assert.ok(r.error && r.error.length > 0, t);
  }
  assert.match(convertBase('102', 2, 10).error, /2進数/);
  assert.match(convertBase('102', 2, 10).error, /2/);
});

test('64 桁は厳密に変換、65 桁は拒否', () => {
  const ones = '1'.repeat(64);
  assert.strictEqual(convertBase(ones, 2, 10).value, '18446744073709551615');
  assert.strictEqual(convertBase(ones, 2, 16).value, 'F'.repeat(16));
  assert.strictEqual(convertBase('1'.repeat(65), 2, 10).ok, false);
});

test('不正な基数は ok:false', () => {
  assert.strictEqual(convertBase('1', 3, 10).ok, false);
});

test('divisionSteps', () => {
  const s = divisionSteps(13, 2);
  assert.deepStrictEqual(s.map(r => r.remainder).reverse(), [1, 1, 0, 1]);
  assert.deepStrictEqual(s[0], { dividend: 13, quotient: 6, remainder: 1 });
  assert.deepStrictEqual(divisionSteps(0, 2), [{ dividend: 0, quotient: 0, remainder: 0 }]);
  assert.strictEqual(divisionSteps(255, 16).length, 2);
  for (const bad of [[-1, 2], [1.5, 2], [5, 1], [5, 2.5], [NaN, 2]]) {
    assert.throws(() => divisionSteps(...bad), RangeError);
  }
});
