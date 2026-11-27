/* 入門講座: 進数変換ウィジェットの配線（ロジックは radix.js）。 */
(function () {
  'use strict';
  var ITP = window.ITP;
  var input = document.getElementById('rw-input');
  if (!input || !ITP || !ITP.convertBase) return;
  var fromSel = document.getElementById('rw-from');
  var toSel = document.getElementById('rw-to');
  var result = document.getElementById('rw-result');
  var steps = document.getElementById('rw-steps');
  var NAMES = { 2: '2進数', 8: '8進数', 10: '10進数', 16: '16進数' };

  function digit(n) { return n.toString(16).toUpperCase(); }

  function render() {
    var from = Number(fromSel.value);
    var to = Number(toSel.value);
    var text = input.value.trim();
    result.className = 'widget-result';
    steps.innerHTML = '';
    if (text === '') { result.textContent = '数を入力してください。'; return; }
    var r = ITP.convertBase(text, from, to);
    if (!r.ok) {
      result.className = 'widget-result is-error';
      result.textContent = r.error;
      return;
    }
    result.textContent = NAMES[from] + 'の ' + text + ' は、' + NAMES[to] + 'では ' + r.value + ' です。';
    if (from === 10) {
      var n = Number(text);
      if (!isFinite(n) || !Number.isSafeInteger(n)) return;
      var rows = ITP.divisionSteps(n, to);
      var html = '<table><caption>' + n + ' を ' + to + ' で割り続ける（余りを下から上へ読む）</caption>' +
        '<thead><tr><th scope="col">計算</th><th scope="col">商</th><th scope="col">余り</th></tr></thead><tbody>';
      rows.forEach(function (row) {
        html += '<tr><td>' + row.dividend + ' ÷ ' + to + '</td><td>' + row.quotient + '</td><td>' +
          digit(row.remainder) + '</td></tr>';
      });
      steps.innerHTML = html + '</tbody></table>';
    }
  }

  input.addEventListener('input', render);
  fromSel.addEventListener('change', render);
  toSel.addEventListener('change', render);
  render();
})();
