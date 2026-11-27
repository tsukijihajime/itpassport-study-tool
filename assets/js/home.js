/* トップページ: 進捗サマリ描画（ストアは common.js が ITP.store に用意する）。 */
(function () {
  'use strict';
  var ITP = window.ITP;
  var el = document.getElementById('progress-summary');
  if (!el) return;
  var s = ITP.summary(ITP.store);
  if (s.answered === 0) {
    el.innerHTML = '<p class="muted">まだ学習記録がありません。</p>';
    return;
  }
  el.innerHTML = '<ul class="progress-list">' +
    '<li>解答した問題: <strong>' + s.answered + '</strong> 問</li>' +
    '<li>正解: <strong>' + s.correct + '</strong> 問</li>' +
    '<li>復習が必要な問題: <strong>' + s.wrong + '</strong> 問</li></ul>';
})();
