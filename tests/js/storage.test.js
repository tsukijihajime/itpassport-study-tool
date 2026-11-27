const test = require('node:test');
const assert = require('node:assert');
const { createStore, initStorageWarning, STORAGE_WARNING_TEXT } = require('../../src/js/storage.js');

function fakeBackend(overrides = {}) {
  const m = new Map();
  return Object.assign({
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    _m: m,
  }, overrides);
}

test('正常 backend で set → get が往復し、キーは itp:v1: 接頭辞', () => {
  const b = fakeBackend();
  const s = createStore(b);
  assert.strictEqual(s.available, true);
  s.set('a', { x: [1, 2] });
  assert.deepStrictEqual(s.get('a', null), { x: [1, 2] });
  assert.ok(b._m.has('itp:v1:a'));
});

test('未保存キーは fallback を返す', () => {
  assert.strictEqual(createStore(fakeBackend()).get('none', 7), 7);
});

test('壊れた JSON は fallback を返す', () => {
  const b = fakeBackend();
  b.setItem('itp:v1:bad', '{oops');
  assert.strictEqual(createStore(b).get('bad', 'fb'), 'fb');
});

test('getItem が例外を投げる backend は available=false でメモリ動作', () => {
  const b = fakeBackend({ getItem() { throw new Error('blocked'); } });
  const s = createStore(b);
  assert.strictEqual(s.available, false);
  s.set('k', 1);
  assert.strictEqual(s.get('k', 0), 1);
});

test('setItem が例外を投げたら値を失わず available=false に切替', () => {
  let fail = false;
  const b = fakeBackend({ setItem(k, v) { if (fail) throw new Error('quota'); this._m.set(k, v); } });
  const s = createStore(b);
  assert.strictEqual(s.available, true);
  fail = true;
  s.set('k', { v: 1 });
  assert.strictEqual(s.available, false);
  assert.deepStrictEqual(s.get('k', null), { v: 1 });
});

test('メモリ切替前に保存済みの値も切替後に読める', () => {
  let fail = false;
  const b = fakeBackend({ setItem(k, v) { if (fail) throw new Error('q'); this._m.set(k, v); } });
  const s = createStore(b);
  s.set('a', 1);
  fail = true;
  s.set('b', 2);
  assert.strictEqual(s.get('a', 0), 1);
  assert.strictEqual(s.get('b', 0), 2);
});

test('backend 省略時、window が無ければメモリ store', () => {
  const s = createStore();
  assert.strictEqual(s.available, false);
  s.set('k', 'v');
  assert.strictEqual(s.get('k', null), 'v');
});

test('initStorageWarning: 不可なら表示し文言を設定、可なら隠す', () => {
  const el = { hidden: true, textContent: '' };
  const doc = { getElementById: (id) => (id === 'storage-warning' ? el : null) };
  initStorageWarning({ available: false }, doc);
  assert.strictEqual(el.hidden, false);
  assert.strictEqual(el.textContent, 'このブラウザでは学習履歴が保存されません。学習は続けられます。');
  assert.strictEqual(STORAGE_WARNING_TEXT, el.textContent);
  initStorageWarning({ available: true }, doc);
  assert.strictEqual(el.hidden, true);
  initStorageWarning({ available: false }, { getElementById: () => null });
});

test('setItem だけ throw する backend は作成直後に available=false', () => {
  const b = fakeBackend({ setItem() { throw new Error('quota 0'); } });
  const s = createStore(b);
  assert.strictEqual(s.available, false);
  s.set('k', 1);
  assert.strictEqual(s.get('k', 0), 1);
});

test('onUnavailable: 後から書込みで flip したとき通知される', () => {
  let fail = false;
  const b = fakeBackend({ setItem(k, v) { if (fail) throw new Error('q'); this._m.set(k, v); } });
  const s = createStore(b);
  let n = 0;
  s.onUnavailable(() => { n++; });
  assert.strictEqual(n, 0);
  fail = true;
  s.set('a', 1);
  assert.strictEqual(n, 1);
  s.onUnavailable(() => { n++; });
  assert.strictEqual(n, 2);
});

test('プローブのキーは残らない', () => {
  const b = fakeBackend({ removeItem(k) { this._m.delete(k); } });
  createStore(b);
  assert.strictEqual(b._m.size, 0);
});

test('remove: 存在しないキーの削除は例外なく何もしない', () => {
  const b = fakeBackend({ removeItem(k) { this._m.delete(k); } });
  const s = createStore(b);
  s.remove('none');
  assert.strictEqual(s.get('none', 'fb'), 'fb');
  const m = createStore(null);
  m.remove('none');
  assert.strictEqual(m.get('none', 'fb'), 'fb');
});

test('remove: backend とメモリの両方から消える', () => {
  const b = fakeBackend({ removeItem(k) { this._m.delete(k); } });
  const s = createStore(b);
  s.set('a', { x: 1 });
  s.remove('a');
  assert.strictEqual(b._m.has('itp:v1:a'), false);
  assert.strictEqual(s.get('a', null), null);
  assert.strictEqual(s.available, true);
});

test('remove: メモリ store（backend なし）でも消える', () => {
  const s = createStore(null);
  s.set('a', 1);
  s.remove('a');
  assert.strictEqual(s.get('a', null), null);
});

test('remove: removeItem が例外を投げたらメモリへ切替え、そのキーは消えている', () => {
  const b = fakeBackend({ removeItem(k) { if (k === 'itp:v1:a') throw new Error('blocked'); this._m.delete(k); } });
  const s = createStore(b);
  s.set('a', 1);
  s.set('keep', 2);
  s.remove('a');
  assert.strictEqual(s.available, false);
  assert.strictEqual(s.get('a', null), null);
  assert.strictEqual(s.get('keep', 0), 2);
});

test('get: backend 上で他タブがキーを消したら fallback（メモリの古い値で復活させない）', () => {
  const b = fakeBackend({ removeItem(k) { this._m.delete(k); } });
  const s = createStore(b);
  s.set('exam', { id: 'x' });
  b._m.delete('itp:v1:exam');
  assert.strictEqual(s.get('exam', null), null);
});
