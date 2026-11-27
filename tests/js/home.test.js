const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const SRC = fs.readFileSync(path.join(__dirname, '../../src/js/home.js'), 'utf8');

function run(summary) {
  const el = { innerHTML: '' };
  const window = { ITP: { store: {}, summary: () => summary } };
  vm.runInNewContext(SRC, { window, document: { getElementById: (id) => (id === 'progress-summary' ? el : null) } });
  return el.innerHTML;
}

test('進捗の誤答数は「復習が必要な問題」と表示する', () => {
  const html = run({ answered: 3, correct: 1, wrong: 2 });
  assert.ok(html.includes('復習が必要な問題: <strong>2</strong> 問'), html);
  assert.ok(!html.includes('間違えた問題'), html);
});

test('記録がなければ案内を出す', () => {
  assert.ok(run({ answered: 0, correct: 0, wrong: 0 }).includes('まだ学習記録がありません。'));
});
