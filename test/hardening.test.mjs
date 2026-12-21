// Small hardening items from the 2026-12-21 security review (L4, L5, L6, L9).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const require = createRequire(import.meta.url);
const DIR = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'fd-hard-')), 'data'); // not created yet: the server makes it
process.env.DATA_DIR = DIR;
const srv = require('../server.js');
let base = '', ck = '';
const raw = (sql, ...a) => { const d = new DatabaseSync(path.join(DIR, 'finance.db')); try { return d.prepare(sql).all(...a); } finally { d.close(); } };

before(async () => {
  srv.addUser('owner', 'owner-pass-1', srv.books().map((b) => b.id));
  base = `http://127.0.0.1:${(await srv.start({ mode: 'local', port: 0, quiet: true })).port}`;
  const r = await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'owner', password: 'owner-pass-1' }) });
  ck = (r.headers.get('set-cookie') || '').split(';')[0];
});
after(async () => { await srv.stop(); try { fs.rmSync(path.dirname(DIR), { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {} });

test('sign-in tokens are stored hashed; an older plain token still works and is converted', async () => {
  const tok = ck.split('=')[1];
  const rows = raw('SELECT token FROM sessions');
  assert.ok(rows.length >= 1); assert.ok(!rows.some((r) => r.token === tok), 'the cookie value is not in the database');
  assert.equal((await fetch(base + '/api/me', { headers: { Cookie: ck } })).status, 200);
  // a session saved by an older version (plain token)
  const old = 'legacy-token-' + 'x'.repeat(30);
  raw('INSERT INTO sessions (token, username, expires) VALUES (?, ?, ?)', old, 'owner', Date.now() + 864e5);
  assert.equal((await fetch(base + '/api/me', { headers: { Cookie: 'hf_session=' + old } })).status, 200);
  assert.equal(raw('SELECT 1 FROM sessions WHERE token = ?', old).length, 0, 'converted to the hashed form');
  assert.equal((await fetch(base + '/api/me', { headers: { Cookie: 'hf_session=' + old } })).status, 200);
  // the stored hash itself can't be used as a cookie
  const h = raw('SELECT token FROM sessions').map((r) => r.token)[0];
  assert.equal((await fetch(base + '/api/me', { headers: { Cookie: 'hf_session=' + h } })).status, 401);
  // sign out removes it
  assert.equal((await fetch(base + '/api/logout', { method: 'POST', headers: { Cookie: 'hf_session=' + old } })).status, 200);
  assert.equal((await fetch(base + '/api/me', { headers: { Cookie: 'hf_session=' + old } })).status, 401);
});

test('the mail password is not stored as plain text', async () => {
  const r = await fetch(base + '/api/digest', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: ck }, body: JSON.stringify({ smtp: { host: 'smtp.example.test', port: 587, user: 'me', from: 'me@example.test', pass: 'Sup3r-secret-pw' } }) });
  assert.equal(r.status, 200);
  const file = fs.readFileSync(path.join(DIR, 'digest.json'), 'utf8');
  assert.ok(!file.includes('Sup3r-secret-pw'));
  const g = await (await fetch(base + '/api/digest', { headers: { Cookie: ck } })).json();
  assert.equal(g.smtp.passSet, true); assert.ok(!JSON.stringify(g).includes('Sup3r'));
});

test('data folder and config are private on Linux and Mac', { skip: process.platform === 'win32' }, () => {
  assert.equal(fs.statSync(DIR).mode & 0o077, 0, 'data folder');
  if (fs.existsSync(path.join(DIR, 'config.json'))) assert.equal(fs.statSync(path.join(DIR, 'config.json')).mode & 0o077, 0, 'config.json');
});

test('a broken address is a bad request, not a server error', async () => {
  assert.equal((await fetch(base + '/%E0%A4%A')).status, 400);
  assert.equal((await fetch(base + '/a%00b.html')).status, 400);
  assert.equal((await fetch(base + '/../server.js')).status, 404);
});

test('pages get a stricter Content-Security-Policy', async () => {
  const csp = (await fetch(base + '/')).headers.get('content-security-policy');
  for (const d of ["base-uri 'self'", "form-action 'self'", "object-src 'none'"]) assert.ok(csp.includes(d), d);
});

test('ping tells other websites the app is here, but not its version', async () => {
  const own = await (await fetch(base + '/api/ping')).json();
  assert.equal(own.app, 'larenest'); assert.ok(own.version);
  const other = await (await fetch(base + '/api/ping', { headers: { Origin: 'https://example.test' } })).json();
  assert.equal(other.app, 'larenest'); assert.equal(other.version, undefined);
});
