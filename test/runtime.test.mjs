// The dashboard loader (public/runtime.js): only the newest load may change what's shown (review R5).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

function setup() {
  const pending = [];
  const fake = { querySelectorAll: () => [], getElementById: () => null, createElement: () => ({ setAttribute() {}, append() {}, addEventListener() {}, style: {} }), body: { prepend() {} }, activeElement: null };
  const win = { innerWidth: 1000, addEventListener() {}, FDStore: { json: (m, u) => new Promise((res, rej) => pending.push({ u, res, rej })) } };
  const ctx = { window: win, document: fake, navigator: { onLine: true }, requestAnimationFrame: (f) => f(), setTimeout, clearTimeout, setInterval: () => 0, clearInterval() {}, history: { replaceState() {} }, console };
  win.window = win; vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(new URL('../public/runtime.js', import.meta.url), 'utf8'), ctx);
  return { HF: win.HF, dash: win.dash, pending, claude: win.claude };
}
const flush = () => new Promise((r) => setImmediate(r));

test('a late answer for an earlier load of the same dashboard is ignored', async () => {
  const { HF, dash, pending } = setup();
  HF.load('a'); HF.load('a');
  pending[1].res({ rules: [{ match: 'NEW' }] }); await flush();
  pending[0].res({ rules: [{ match: 'OLD' }] }); await flush();
  assert.equal(dash.data('rules').data[0].match, 'NEW');
});
test('a late failure after switching dashboards doesn\'t break the open one', async () => {
  const { HF, dash, pending } = setup();
  HF.load('a'); HF.load('b');
  pending[1].res({ rules: [{ match: 'B' }] }); await flush();
  pending[0].rej(new Error('boom')); await flush();
  assert.equal(dash.data('rules').status, 'ok'); assert.equal(dash.data('rules').data[0].match, 'B');
});
test('a failure of the current load still shows as an error', async () => {
  const { HF, dash, pending } = setup();
  HF.load('a'); pending[0].rej(new Error('offline')); await flush();
  assert.equal(dash.data('rules').status, 'error');
});

// E1: adding several documents at once (e.g. the budget starter) is one write request plus one follow-up
// load, not one of each per document.
test('addBatch sends one request for all documents, then one follow-up load', async () => {
  const { HF, dash, pending, claude } = setup();
  HF.load('a'); pending[0].res({ rules: [] }); await flush();
  const db = await claude.use('db');
  const p = db.collection('data/household/budgets').addBatch([{ category: 'A' }, { category: 'B' }, { category: 'C' }]);
  await flush();
  assert.equal(pending.length, 2); // just the GET load plus one POST, not three POSTs
  assert.match(pending[1].u, /\/budgets\/batch$/);
  pending[1].res({ ids: ['1', '2', '3'], count: 3 });
  await flush();
  assert.equal(pending.length, 3); // the one follow-up load addBatch triggers
  assert.match(pending[2].u, /\/data$/);
  pending[2].res({ rules: [] });
  await p;
  assert.equal(pending.length, 3); // still just the one POST and the one follow-up load
});
