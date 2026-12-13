// Backups must never carry live credentials: session tokens, invite tokens, or
// the server's TLS private key would let anyone holding a backup file sign in
// or impersonate the server. Logins (users/books) stay, so a restore works.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const require = createRequire(import.meta.url);
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'fd-backup-'));
process.env.DATA_DIR = DIR;
const srv = require('../server.js');
let base = '', ck = '', bookId = '';
const raw = (file, sql) => { const d = new DatabaseSync(file, { readOnly: true }); try { return d.prepare(sql).all(); } finally { d.close(); } };
const live = (sql) => raw(path.join(DIR, 'finance.db'), sql);
async function req(method, p, body, cookie = ck) {
  const r = await fetch(base + p, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {} return { status: r.status, json: j };
}
before(async () => {
  bookId = srv.books()[0].id;
  srv.addUser('alice', 'password123', srv.books().map((b) => b.id));
  base = `http://127.0.0.1:${(await srv.start({ mode: 'local', port: 0, quiet: true })).port}`;
  const r = await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'alice', password: 'password123' }) });
  ck = (r.headers.get('set-cookie') || '').split(';')[0];
  assert.equal((await req('POST', '/api/invites', { name: 'Sam', books: [{ id: bookId }] })).status, 200);
});
after(async () => { await srv.stop(); try { fs.rmSync(DIR, { recursive: true, force: true }); } catch {} });

test('a fresh backup holds no sessions, invites, or TLS key, but keeps logins and books', () => {
  assert.ok(live('SELECT token FROM sessions').length >= 1, 'setup: live db has a session');
  assert.equal(live('SELECT COUNT(*) n FROM invites')[0].n, 1, 'setup: live db has an invite');
  assert.equal(live('SELECT COUNT(*) n FROM tls_self')[0].n, 1, 'setup: live db has the TLS key row');
  const token = live('SELECT token FROM sessions LIMIT 1')[0].token;
  const file = srv.backup();
  assert.ok(fs.existsSync(file));
  assert.equal(raw(file, 'SELECT COUNT(*) n FROM sessions')[0].n, 0);
  assert.equal(raw(file, 'SELECT COUNT(*) n FROM invites')[0].n, 0);
  assert.equal(raw(file, 'SELECT COUNT(*) n FROM tls_self')[0].n, 0);
  assert.equal(raw(file, 'SELECT COUNT(*) n FROM users')[0].n, 1, 'logins survive so the restore is usable');
  assert.ok(raw(file, 'SELECT COUNT(*) n FROM books')[0].n >= 1);
  const ic = raw(file, 'PRAGMA integrity_check')[0];
  assert.equal(Object.values(ic)[0], 'ok');
  assert.ok(!fs.readFileSync(file).includes(token), 'session token bytes are gone, not just deleted rows');
});
