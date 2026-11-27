/* 模擬試験の DOM 配線テスト用の最小限の偽 DOM。src/templates/mock.html の id 付き要素を登録し、
   storage.js → progress.js → common.js → qview.js → exam.js を vm の別コンテキスト（= 別タブ）で実行する。 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const SRC = path.join(__dirname, '../../src');

class El {
  constructor(tag, doc) {
    this.tagName = tag.toUpperCase();
    this.doc = doc;
    this.children = [];
    this._text = '';
    this._html = '';
    this.attrs = {};
    this.listeners = {};
    this.hidden = false;
    this.disabled = false;
    this.open = false;
    this.className = '';
    this.id = '';
    this.type = '';
    this.href = '';
  }
  get textContent() { return this._text + this.children.map((c) => c.textContent).join(''); }
  set textContent(v) { this.children = []; this._html = ''; this._text = v == null ? '' : String(v); }
  get innerHTML() { return this._html; }
  set innerHTML(v) { this.children = []; this._text = ''; this._html = String(v); }
  appendChild(c) { this.children.push(c); return c; }
  get classList() {
    const self = this;
    const list = () => self.className.split(/\s+/).filter(Boolean);
    return {
      add(c) { if (!list().includes(c)) self.className = list().concat(c).join(' '); },
      remove(c) { self.className = list().filter((x) => x !== c).join(' '); },
      contains(c) { return list().includes(c); },
    };
  }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; }
  removeAttribute(k) { delete this.attrs[k]; }
  addEventListener(t, f) { (this.listeners[t] = this.listeners[t] || []).push(f); }
  dispatch(t, ev) { (this.listeners[t] || []).slice().forEach((f) => f(ev || {})); }
  click() { if (!this.disabled) this.dispatch('click', {}); }
  focus() { this.doc.activeElement = this; }
  descendants() { return this.children.reduce((a, c) => a.concat(c, c.descendants()), []); }
  querySelectorAll(sel) { return this.descendants().filter((e) => e.tagName === sel.toUpperCase()); }
}

/* localStorage 互換（複数タブで共有する）。 */
function memoryBackend() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
    _m: m,
  };
}

/* opts: backend（共有 localStorage）, clock（{t}）, data（埋め込み JSON）, narrow（幅 600px 以下か）,
         scripts（読み込むスクリプト。省略時は全部） */
function openMock(opts) {
  const doc = { activeElement: null, readyState: 'complete', listeners: {} };
  const byId = {};
  const tpl = fs.readFileSync(path.join(SRC, 'templates/mock.html'), 'utf8');
  for (const m of tpl.matchAll(/<(\w+)([^>]*?)\bid="([^"]+)"([^>]*)>/g)) {
    const e = new El(m[1], doc);
    e.id = m[3];
    e.hidden = /\shidden(\s|$|>)/.test(m[2] + ' ' + m[4] + ' ');
    const role = /\brole="([^"]+)"/.exec(m[2] + m[4]);
    if (role) e.setAttribute('role', role[1]);
    const after = tpl.slice(m.index + m[0].length);
    const text = /^([^<]*)</.exec(after);
    if (text && text[1].trim()) e._text = text[1];
    byId[e.id] = e;
  }
  const dataEl = new El('script', doc);
  dataEl._text = JSON.stringify(opts.data);
  byId['itp-data'] = dataEl;
  doc.getElementById = (id) => byId[id] || null;
  doc.createElement = (tag) => new El(tag, doc);
  doc.addEventListener = (t, f) => { (doc.listeners[t] = doc.listeners[t] || []).push(f); };

  const clock = opts.clock || { t: Date.now() };
  class FakeDate extends Date { static now() { return clock.t; } }
  const winListeners = {};
  const intervals = [];
  const sandbox = {
    document: doc, console, JSON, Math, Object, Array, String, Number, isFinite,
    Date: FakeDate,
    localStorage: opts.backend,
    setInterval: (f) => { intervals.push(f); return intervals.length; },
    clearInterval: (id) => { if (id) intervals[id - 1] = null; },
    matchMedia: (q) => ({ matches: /max-width:\s*600px/.test(q) ? !!opts.narrow : false }),
    addEventListener: (t, f) => { (winListeners[t] = winListeners[t] || []).push(f); },
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  const scripts = opts.scripts || ['storage.js', 'progress.js', 'common.js', 'qview.js', 'exam.js'];
  for (const s of scripts) {
    vm.runInContext(fs.readFileSync(path.join(SRC, 'js', s), 'utf8'), sandbox, { filename: s });
  }
  const $ = (id) => byId[id];
  return {
    win: sandbox, doc, $, clock,
    click: (id) => $(id).click(),
    /* 現在表示中の選択肢ボタン i を押す */
    choose: (i) => $('mock-choices').querySelectorAll('button')[i].click(),
    /* setInterval の 1 回分（tick）を進める */
    tick: () => intervals.forEach((f) => f && f()),
    fireWindow: (t, ev) => (winListeners[t] || []).slice().forEach((f) => f(ev || {})),
    fireDoc: (t, ev) => (doc.listeners[t] || []).slice().forEach((f) => f(ev || {})),
    visibleScreen: () => ['mock-start', 'mock-resume', 'mock-exam', 'mock-result'].filter((id) => !$(id).hidden),
  };
}

module.exports = { openMock, memoryBackend, El };
