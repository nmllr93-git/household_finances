// Password-guessing limits (security review 2026-12-21, M5 and L3): a correct sign-in as one login must not reset the
// count of wrong guesses against another, and sign-in refuses requests sent from another website.
// Its own file (own server process) so the lockouts here can't affect other tests, which all sign in from 127.0.0.1.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';

const require = createRequire(import.meta.url);
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'fd-limits-'));
process.env.DATA_DIR = DIR;
const srv = require('../server.js');
let base = '';

const login = async (u, pw, headers = {}) => (await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify({ username: u, password: pw }) })).status;

before(async () => {
  const [b1] = srv.books().map((b) => b.id);
  srv.addUser('owner', 'owner-pass-1', [b1]);
  srv.addUser('viewer', 'viewer-pass-1', [b1 + ':view']);
  srv.addUser('third', 'third-pass-1', [b1]);
  const i = await srv.start({ mode: 'local', port: 0, quiet: true });
  base = `http://127.0.0.1:${i.port}`;
});
after(async () => { await srv.stop(); try { fs.rmSync(DIR, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {} });

test('sign-in from another website is refused before the password is checked', async () => {
  assert.equal(await login('owner', 'owner-pass-1', { Origin: 'https://evil.example' }), 403);
  assert.equal(await login('owner', 'owner-pass-1', { Origin: 'not a url' }), 403);
  assert.equal(await login('owner', 'owner-pass-1', { Origin: base }), 200); // the app's own page
});

test('signing in as yourself does not reset the wrong-guess count against another login', async () => {
  // The attack from the review: 9 wrong guesses at the owner, one correct sign-in as the viewer, repeat.
  let refused = false;
  for (let round = 0; round < 3 && !refused; round++) {
    for (let i = 0; i < 9; i++) { const s = await login('owner', 'guess-' + round + '-' + i); if (s === 429) { refused = true; break; } assert.equal(s, 401); }
    if (!refused) assert.equal(await login('viewer', 'viewer-pass-1'), 200);
  }
  assert.ok(refused, 'guessing was never locked out');
  // Even the right password is refused for that login now, until the 15 minutes pass
  assert.equal(await login('owner', 'owner-pass-1'), 429);
});

test('the lockout also covers the address, so switching to another login name does not help', async () => {
  assert.equal(await login('third', 'third-pass-1'), 429);
});
