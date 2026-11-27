/* 全ページ共通: 共有ストア ITP.store を作り、保存不可バナーを初期化する。 */
(function () {
  'use strict';
  var ITP = window.ITP;
  var store = ITP.store = ITP.createStore();
  function init() {
    ITP.initStorageWarning(store, document);
    store.onUnavailable(function () { ITP.initStorageWarning(store, document); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
