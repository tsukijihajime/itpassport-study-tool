const test = require('node:test');
const assert = require('node:assert');
const { filterTerms } = require('../../src/js/glossary.js');

const TERMS = [
  { id: 't1', name: 'CPU', name_en: 'Central Processing Unit', domain: 'technology', importance: '◎', desc: '演算を行う装置です。', plain: '頭脳にあたる部品です。' },
  { id: 't2', name: 'SWOT分析', name_en: 'SWOT analysis', domain: 'strategy', importance: '○', desc: '強みと弱みを整理します。', plain: '自社を見直す表です。' },
  { id: 't3', name: 'WBS', name_en: 'Work Breakdown Structure', domain: 'management', importance: '◎', desc: '作業を分解します。', plain: '仕事の細かい一覧です。' },
];
const none = { query: '', domain: '', importance: '' };

test('クエリ空・絞込なしで全件', () => {
  assert.strictEqual(filterTerms(TERMS, none).length, 3);
  assert.strictEqual(filterTerms(TERMS, {}).length, 3);
});

test('domain で絞り込む', () => {
  assert.deepStrictEqual(filterTerms(TERMS, { ...none, domain: 'strategy' }).map(t => t.id), ['t2']);
});

test('英語名は大文字小文字を無視して一致する', () => {
  assert.deepStrictEqual(filterTerms(TERMS, { ...none, query: 'central processing' }).map(t => t.id), ['t1']);
  assert.deepStrictEqual(filterTerms(TERMS, { ...none, query: 'swot' }).map(t => t.id), ['t2']);
});

test('name・desc・plain も検索対象', () => {
  assert.deepStrictEqual(filterTerms(TERMS, { ...none, query: '分解' }).map(t => t.id), ['t3']);
  assert.deepStrictEqual(filterTerms(TERMS, { ...none, query: '頭脳' }).map(t => t.id), ['t1']);
});

test('importance で絞り込む', () => {
  assert.deepStrictEqual(filterTerms(TERMS, { ...none, importance: '◎' }).map(t => t.id), ['t1', 't3']);
});

test('条件は AND', () => {
  assert.deepStrictEqual(filterTerms(TERMS, { query: 'u', domain: 'technology', importance: '◎' }).map(t => t.id), ['t1']);
  assert.deepStrictEqual(filterTerms(TERMS, { query: 'cpu', domain: 'strategy', importance: '' }), []);
});

test('該当なしは空配列', () => {
  assert.deepStrictEqual(filterTerms(TERMS, { ...none, query: 'zzzz存在しない' }), []);
});
