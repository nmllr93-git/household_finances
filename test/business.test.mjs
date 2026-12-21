// Parity test for public/business.js, the first workflow extracted from
// page.js (Dec 2026). Expected values were captured by running the original
// page.js block (lines 4144-4184) in a vm with these same stubs BEFORE the
// extraction; outputs were byte-identical after the move. Keep them in step
// if the helpers change: re-run the probe against page.js history if unsure.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs'; import path from 'node:path'; import vm from 'node:vm';

const stored = {
  business: { list: [{ name: 'Shop', sqft: 200, accounts: ['Checking'], sells: true }, { name: '', sqft: 0 }, { name: 'Yard', sqft: 100 }], setAside: 30, receiptMin: 50 },
  'mileage-2026': [{ id: 't1', biz: 'Shop', miles: 10 }],
  'bizyear-2026': { biz: { Shop: { carMethod: 'actuals', invBegin: 5 } }, payments: [{ amt: 1 }], priorTax: 12 }
};
const txns = [{ book: 'book1', biz: 'Shop' }, { book: 'other', biz: 'Shop' }, { book: 'book1' }];
// page.js keeps these helpers inside its own function and hands them over as window.FDPage.
// They are deliberately NOT globals here: business.js must not call them by bare name
// (that threw "prefRows is not defined" in the browser and left the transaction editor half-updated).
let curBook = 'book1', setResult; // the open dashboard; other dashboards have nothing stored
const ctx = {
  window: {
    FDBusiness: (t, opts) => ({ txnCount: t.length, opts }), FDSchedC: [['income', 'Income line'], ['rent', 'Rent line']],
    FDPage: {
      prefRows: (k) => (curBook === 'book1' && stored[k] ? [{ createdAt: '2026-01-01T00:00:00.000Z', json: JSON.stringify(stored[k]) }] : []),
      prefGet: (k, def) => (curBook === 'book1' && k in stored ? stored[k] : def),
      prefSet: () => setResult,
      rows: (c) => (c === 'txns' ? txns : []),
      book: () => curBook,
      rcptKeys: () => [],
      drawTiles: () => {}
    }
  }
};
const code = fs.readFileSync(path.join(import.meta.dirname, '..', 'public', 'business.js'), 'utf8');
vm.createContext(ctx);
vm.runInContext(code + '\n;globalThis.__api = { BIZ, hasBiz, tripsFor, yearData, acctMap, sells, bizSum, csvEsc, lineName, oneBiz, prefSetC, pick: (b) => { BIZ(); BZSEL.biz = b; } };', ctx);
const A = ctx.__api;
const J = (v) => JSON.parse(JSON.stringify(v)); // vm objects are cross-realm; normalize before deepEqual

test('business settings: stored list is filtered to named entries, defaults fill the rest', () => {
  assert.deepEqual(J(A.BIZ()), { setAside: 30, receiptMin: 50, list: [{ name: 'Shop', sqft: 200, accounts: ['Checking'], sells: true }, { name: 'Yard', sqft: 100 }] });
  assert.equal(A.hasBiz(), true);
  assert.equal(A.oneBiz(), '');
});

test('trips and year data fall back to empty defaults', () => {
  assert.deepEqual(J(A.tripsFor(2026)), [{ id: 't1', biz: 'Shop', miles: 10 }]);
  assert.deepEqual(J(A.tripsFor(2025)), []);
  assert.deepEqual(J(A.yearData(2026)), { biz: { Shop: { carMethod: 'actuals', invBegin: 5 } }, payments: [{ amt: 1 }], priorTax: 12, highIncome: false });
  assert.deepEqual(J(A.yearData(2025)), { biz: {}, payments: [], priorTax: null, highIncome: false });
});

test('account map and sells checks', () => {
  assert.deepEqual(J(A.acctMap()), { Checking: 'Shop' });
  assert.equal(A.sells('Shop'), true);
  assert.equal(A.sells('Yard'), false);
  assert.equal(A.sells(''), true);
});

test('bizSum assembles the same arguments as before the extraction', () => {
  const all = A.bizSum(2026, '');
  assert.equal(all.txnCount, 2); // only this book's transactions
  assert.equal(all.opts.homeSqft, 300);
  assert.equal(all.opts.carMethod, '');
  assert.deepEqual(J(all.opts.inventory), { begin: 5, end: 0 });
  const shop = A.bizSum(2026, 'Shop');
  assert.equal(shop.opts.homeSqft, 200);
  assert.equal(shop.opts.carMethod, 'actuals');
  assert.equal(shop.opts.setAside, 30);
});

test('csv escaping and Schedule C line names', () => {
  assert.equal(A.csvEsc('a,b'), '"a,b"');
  assert.equal(A.csvEsc('plain'), 'plain');
  assert.equal(A.csvEsc('say "hi"'), '"say ""hi"""');
  assert.equal(A.csvEsc('=2+5'), "'=2+5"); // spreadsheet formula-injection guard (remote security fix, merged on rebase)
  assert.equal(A.csvEsc('@cmd'), "'@cmd");
  assert.equal(A.csvEsc('-1'), "'-1");
  assert.equal(A.lineName('income'), 'Income');
  assert.equal(A.lineName('zzz'), 'zzz');
});

test('with nothing stored, defaults apply; then a fresh cached edit wins until the server catches up', () => {
  delete stored.business;
  assert.deepEqual(J(A.BIZ()), { setAside: 25, receiptMin: 75, list: [] });
  assert.equal(A.hasBiz(), false);
  A.prefSetC('business', { list: [{ name: 'Cached' }], setAside: 99 });
  assert.deepEqual(J(A.BIZ()), { setAside: 99, receiptMin: 75, list: [{ name: 'Cached' }] });
});

test('page.js hands business.js every helper it calls through window.FDPage', () => {
  const page = fs.readFileSync(path.join(import.meta.dirname, '..', 'public', 'page.js'), 'utf8');
  const line = page.split('\n').find((l) => l.includes('window.FDPage = {'));
  assert.ok(line, 'page.js sets window.FDPage');
  const given = new Set([...line.matchAll(/(\w+): \(/g)].map((m) => m[1]));
  const used = new Set([...code.matchAll(/PG\(\)\.(\w+)\(/g)].map((m) => m[1]));
  assert.ok(used.size > 0);
  for (const n of used) assert.ok(given.has(n), `window.FDPage is missing ${n}`);
});

test('business settings and the picked business stay in their own dashboard', async () => {
  curBook = 'book1'; setResult = true;
  await A.prefSetC('business', { list: [{ name: 'Personal shop' }] });
  A.pick('Personal shop');
  assert.equal(J(A.BIZ()).list[0].name, 'Personal shop');
  curBook = 'shared';
  assert.deepEqual(J(A.BIZ()).list, [], 'the shared dashboard does not see the personal business');
  assert.equal(A.hasBiz(), false);
  assert.equal(A.oneBiz(), '', 'no business is picked in the shared dashboard');
  curBook = 'book1';
  assert.equal(J(A.BIZ()).list[0].name, 'Personal shop', 'switching back still shows it');
});

test('a failed save does not leave its edit showing', async () => {
  curBook = 'other2'; setResult = false;
  assert.equal(await A.prefSetC('business', { list: [{ name: 'Never saved' }] }), false);
  assert.deepEqual(J(A.BIZ()).list, []);
  curBook = 'book1'; setResult = undefined;
});
