// Tests for statement CSV reading in public/import.js (column detection and amount signs). Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const SRC = fs.readFileSync(new URL('../public/import.js', import.meta.url), 'utf8');
function load() {
  const noop = () => {};
  const document = { querySelectorAll: () => [], querySelector: () => null, getElementById: () => null, createElement: () => ({ style: {}, append: noop, appendChild: noop, addEventListener: noop }) };
  const window = { FD: { money2: (x) => String(x) } };
  const dash = { draw: noop, data: () => ({ status: 'pending' }), calc: noop };
  vm.runInNewContext(SRC, { window, document, dash, console, Date, Math, JSON, setTimeout, FormData: class {} });
  return window.FDImport;
}

test('Chase checking CSV uses Description, not the DEBIT/CREDIT Details column', () => {
  const S = load();
  const rows = S.readGrid([
    'Details,Posting Date,Description,Amount,Type,Balance,Check or Slip #,',
    'DEBIT,10/03/2026,"HY-VEE GROCERY 1234 DES MOINES IA",-54.21,DEBIT_CARD,1945.79,,',
    'CREDIT,10/01/2026,"ACME CORP PAYROLL PPD ID: 1",2000.00,ACH_CREDIT,2000.00,,',
    'DEBIT,10/04/2026,"T-MOBILE AUTO PAY",-80.00,ACH_DEBIT,1865.79,,',
  ].join('\n'));
  assert.equal(rows.length, 3);
  assert.ok(rows.every((r) => !/^(DEBIT|CREDIT)$/.test(r.description)), 'payee is the description');
  assert.match(rows.find((r) => r.date === '2026-10-03').description, /HY-VEE/);
  assert.equal(rows.find((r) => r.date === '2026-10-03').amount, 54.21, 'money out is positive');
  assert.equal(rows.find((r) => r.date === '2026-10-01').amount, -2000, 'money in is negative');
});

test('a plain Date/Description/Amount file still reads', () => {
  const S = load();
  const rows = S.readGrid('Date,Description,Amount\n2026-10-03,COFFEE,-4.50\n2026-10-04,GAS,-40.00\n2026-10-05,REFUND,10.00');
  assert.equal(rows.length, 3);
  assert.equal(rows[0].description, 'COFFEE');
  assert.equal(rows[0].amount, 4.5);
});
