/* トップページ: 進捗サマリ描画と保存不可バナー。 */
(function () {
  'use strict';
  var ITP = window.ITP;
  var store = ITP.createStore();
  ITP.initStorageWarning(store, document);
  var el = document.getElementById('progress-summary');
  if (!el) return;
  var s = ITP.summary(store);
  if (s.answered === 0) {
    el.innerHTML = '<p class="muted">まだ学習記録がありません。</p>';
    return;
  }
  el.innerHTML = '<ul class="progress-list">' +
    '<li>解答した問題: <strong>' + s.answered + '</strong> 問</li>' +
    '<li>正解: <strong>' + s.correct + '</strong> 問</li>' +
    '<li>間違えた問題: <strong>' + s.wrong + '</strong> 問</li></ul>';
})();
