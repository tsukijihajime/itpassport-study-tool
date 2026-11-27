/* 進数変換の純ロジック（DOM 非依存）。BigInt で 64 桁まで厳密に変換する。 */
(function (root) {
  'use strict';
  var BASES = [2, 8, 10, 16];
  var DIGITS = '0123456789ABCDEF';
  var MAX_DIGITS = 64;

  function allowedText(base) {
    if (base === 2) return '0 と 1';
    if (base === 8) return '0 から 7 までの数字';
    if (base === 10) return '0 から 9 までの数字';
    return '0〜9 と A〜F（a〜f も可）';
  }

  function fail(error) { return { ok: false, error: error }; }

  function convertBase(text, from, to) {
    if (BASES.indexOf(from) < 0 || BASES.indexOf(to) < 0) {
      return fail('変換できる進数は 2・8・10・16 進数だけです。');
    }
    var s = String(text == null ? '' : text).trim();
    if (s === '') return fail('数を入力してください。');
    if (s.charAt(0) === '-' || s.charAt(0) === '+') {
      return fail('符号（+ や -）は使えません。0 以上の整数を入力してください。');
    }
    if (s.length > MAX_DIGITS) {
      return fail('入力は ' + MAX_DIGITS + ' 桁までです（' + s.length + ' 桁入力されています）。');
    }
    var big = BigInt(0);
    var b = BigInt(from);
    for (var i = 0; i < s.length; i++) {
      var ch = s.charAt(i);
      var d = DIGITS.indexOf(ch.toUpperCase());
      if (d < 0 || d >= from) {
        var shown = ch === ' ' ? '空白' : '「' + ch + '」';
        return fail(from + '進数に使えるのは ' + allowedText(from) + ' だけです（' + shown + 'は使えません）。');
      }
      big = big * b + BigInt(d);
    }
    return { ok: true, value: big.toString(to).toUpperCase() };
  }

  function divisionSteps(n, base) {
    if (typeof n !== 'number' || !isFinite(n) || Math.floor(n) !== n || n < 0) {
      throw new RangeError('n は 0 以上の整数で指定してください。');
    }
    if (typeof base !== 'number' || Math.floor(base) !== base || base < 2) {
      throw new RangeError('base は 2 以上の整数で指定してください。');
    }
    if (n === 0) return [{ dividend: 0, quotient: 0, remainder: 0 }];
    var rows = [];
    var cur = n;
    while (cur > 0) {
      var q = Math.floor(cur / base);
      rows.push({ dividend: cur, quotient: q, remainder: cur - q * base });
      cur = q;
    }
    return rows;
  }

  var api = { convertBase: convertBase, divisionSteps: divisionSteps };
  var ITP = root.ITP = root.ITP || {};
  for (var k in api) ITP[k] = api[k];
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
