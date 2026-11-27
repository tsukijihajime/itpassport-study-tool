/* localStorage ラッパ。UMD（ブラウザは window.ITP、Node は module.exports）。 */
(function (root) {
  'use strict';
  var PREFIX = 'itp:v1:';
  var STORAGE_WARNING_TEXT = 'このブラウザでは学習履歴が保存されません。学習は続けられます。';

  function defaultBackend() {
    try {
      if (typeof root !== 'undefined' && root.localStorage) return root.localStorage;
    } catch (e) { /* アクセサ自体が例外を投げる場合 */ }
    return null;
  }

  function createStore(backend) {
    var b = backend === undefined ? defaultBackend() : backend;
    var mem = {};
    var store = { available: !!b };
    var listeners = [];
    store.onUnavailable = function (cb) {
      if (!store.available) cb(); else listeners.push(cb);
    };

    // 書き込み不能になった時点で、それまでの値をメモリへ移して以降はメモリのみ使う。
    function toMemory() {
      var was = store.available;
      store.available = false;
      b = null;
      if (was) {
        var ls = listeners.splice(0);
        for (var i = 0; i < ls.length; i++) { try { ls[i](); } catch (e) { /* 無視 */ } }
      }
    }

    store.get = function (key, fallback) {
      var raw;
      if (b) {
        try { raw = b.getItem(PREFIX + key); } catch (e) { toMemory(); }
      }
      if (!b) {
        return Object.prototype.hasOwnProperty.call(mem, key) ? clone(mem[key]) : fallback;
      }
      // backend が使える間は backend が正。他タブが消したキーをメモリの古い値で復活させない。
      if (raw === null || raw === undefined) return fallback;
      try { return JSON.parse(raw); } catch (e) { return fallback; }
    };

    store.set = function (key, value) {
      var json = JSON.stringify(value);
      mem[key] = JSON.parse(json);
      if (b) {
        try { b.setItem(PREFIX + key, json); } catch (e) { toMemory(); }
      }
    };

    store.remove = function (key) {
      delete mem[key];
      if (b) {
        try { b.removeItem(PREFIX + key); } catch (e) { toMemory(); }
      }
    };

    // 起動時の読み取り可否を確認（getItem が投げる backend を検出）。
    if (b) {
      try {
        b.getItem(PREFIX + '__probe');
        b.setItem(PREFIX + '__probe', '1');
      } catch (e) { toMemory(); }
      if (b && typeof b.removeItem === 'function') {
        try { b.removeItem(PREFIX + '__probe'); } catch (e) { /* 無視 */ }
      }
    }
    return store;
  }

  function clone(v) { return JSON.parse(JSON.stringify(v)); }

  function initStorageWarning(store, doc) {
    var d = doc || (typeof document !== 'undefined' ? document : null);
    var el = d && d.getElementById('storage-warning');
    if (!el) return;
    if (store && store.available === false) {
      el.textContent = STORAGE_WARNING_TEXT;
      el.hidden = false;
    } else {
      el.hidden = true;
    }
  }

  var api = { createStore: createStore, initStorageWarning: initStorageWarning, STORAGE_WARNING_TEXT: STORAGE_WARNING_TEXT };
  var ITP = root.ITP = root.ITP || {};
  for (var k in api) ITP[k] = api[k];
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
