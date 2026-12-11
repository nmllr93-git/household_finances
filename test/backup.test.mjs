// Backups: encrypted copies in the cloud folder, and the guided restore (core/restore.js) on a new computer.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';

const require = createRequire(import.meta.url);
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'fd-bak-')), CLOUD = fs.mkdtempSync(path.join(os.tmpdir(), 'fd-cloud-')), NEW = fs.mkdtempSync(path.join(os.tmpdir(), 'fd-new-'));
process.env.DATA_DIR = DIR;
const srv = require('../server.js');
const R = require('../core/restore.js');
after(() => { for (const d of [DIR, CLOUD, NEW]) try { fs.rmSync(d, { recursive: true, force: true }); } catch {} });
const inCloud = () => fs.readdirSync(path.join(CLOUD, 'Larenest backups')).sort();

test('cloud copies are readable files until encryption is turned on, then sealed', () => {
  srv.setCloudDir(CLOUD);
  assert.ok(inCloud().some((f) => /\.db$/.test(f)));
  assert.equal(srv.cloudInfo().encrypted, false);
  assert.throws(() => srv.setCloudEncryption({ password: 'short' }));
  const r = srv.setCloudEncryption({ password: 'backup-pass-1' });
  assert.match(r.recovery, /^([A-Z2-9]{4}-){5}[A-Z2-9]{4}$/);
  assert.equal(r.encrypted, true); assert.ok(r.removed >= 1);
  assert.ok(!inCloud().some((f) => /\.db$/.test(f)), 'readable copies are removed from the cloud folder');
  const f = path.join(CLOUD, 'Larenest backups', inCloud().find((x) => /\.lnbak$/.test(x)));
  assert.ok(!fs.readFileSync(f).includes(Buffer.from('SQLite format 3')), 'the sealed copy is not a readable database');
  srv.backup(); assert.ok(inCloud().filter((x) => /\.lnbak$/.test(x)).length >= 2, 'daily backups keep going to the cloud sealed');
  test.recovery = r.recovery; test.file = f;
});

test('restore: an encrypted copy needs its password or recovery key, then installs into a new data folder', () => {
  assert.deepEqual(R.inspect(test.file), { encrypted: true });
  assert.throws(() => R.open(test.file), (e) => e.code === 'locked');
  assert.throws(() => R.open(test.file, { password: 'wrong-password' }), (e) => e.code === 'locked');
  const viaKey = R.open(test.file, { recovery: test.recovery.toLowerCase().replace(/-/g, ' ') });
  const bytes = R.open(test.file, { password: 'backup-pass-1' });
  assert.ok(bytes.equals(viaKey));
  const c = R.check(bytes); assert.equal(c.ok, true); assert.ok(c.books >= 1);
  const r1 = R.install(NEW, bytes); assert.equal(r1.savedAs, '');
  assert.ok(fs.readFileSync(path.join(NEW, 'finance.db')).subarray(0, 15).equals(Buffer.from('SQLite format 3')));
  const r2 = R.install(NEW, bytes); assert.match(path.basename(r2.savedAs), /^finance-before-restore-.*\.db$/); assert.ok(fs.existsSync(r2.savedAs), 'what was there is kept first');
});

test('restore: a plain backup copy is checked, and a file that isn’t a backup is refused', () => {
  const plain = srv.backup();
  const i = R.inspect(plain); assert.equal(i.encrypted, false); assert.equal(i.ok, true);
  const junk = path.join(NEW, 'notes.db'); fs.writeFileSync(junk, 'hello');
  assert.throws(() => R.open(junk), /isn’t a Larenest backup/);
});

test('changing the backup password keeps the recovery key working; turning it off writes readable copies again', () => {
  srv.setCloudEncryption({ password: 'backup-pass-2' }); srv.backup();
  const D = path.join(CLOUD, 'Larenest backups'), f = inCloud().filter((x) => /\.lnbak$/.test(x)).map((x) => path.join(D, x)).sort((a, b) => fs.statSync(a).mtimeMs - fs.statSync(b).mtimeMs).pop(); // newest copy
  assert.ok(R.open(f, { password: 'backup-pass-2' })); assert.ok(R.open(f, { recovery: test.recovery }));
  assert.equal(srv.setCloudEncryption({ off: true }).encrypted, false); srv.backup();
  assert.ok(inCloud().some((x) => /\.db$/.test(x)));
});

test('password-protected backup files (phone and browser) open only with their password', async () => {
  const BC = require('../public/backupcrypt.js');
  const text = JSON.stringify({ docs: { budgets: [{ category: 'Groceries', amount: 400 }] }, exportedAt: '2026-12-11' });
  await assert.rejects(() => BC.encrypt(text, 'short'));
  const sealed = await BC.encrypt(text, 'phone-pass-1'), o = JSON.parse(sealed);
  assert.equal(BC.isEncrypted(o), true); assert.ok(!sealed.includes('Groceries'));
  assert.equal(await BC.decrypt(o, 'wrong-pass-1'), null);
  assert.equal(await BC.decrypt(o, 'phone-pass-1'), text);
  assert.equal(BC.isEncrypted(JSON.parse(text)), false);
});
