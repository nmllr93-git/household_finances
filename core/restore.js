// Restore a backup into a data folder: a plain backup copy (finance-….db) or an encrypted cloud copy
// (finance-….lnbak, opened with the backup password or recovery key). Used by the desktop app's guided restore,
// both on first setup on a new computer and from Options → Data & backups. Runs in its own process (started with
// the bundled Node runtime, which has SQLite) while the server is stopped, so nothing has the database open.
//   inspect(file)                      → { encrypted } and, for a plain file, the check below
//   open(file, { password | recovery }) → database bytes (throws code 'locked' when the secret is missing or wrong)
//   check(bytes)                       → { ok, detail, docs, files, books } after SQLite's integrity check
//   install(dataDir, bytes)            → keeps the current finance.db as backups/finance-before-restore-….db, then puts the backup in its place
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const CRYPT = require('./crypt');

const SQLITE = Buffer.from('SQLite format 3\0');

function open(file, secret) {
  const buf = fs.readFileSync(file);
  if (CRYPT.isBackupBlob(buf)) {
    const s = secret || {};
    if (!s.password && !s.recovery) throw Object.assign(new Error('This backup is encrypted. Enter its backup password or recovery key.'), { code: 'locked' });
    const out = CRYPT.openBackup(buf, s);
    if (!out) throw Object.assign(new Error('That backup password or recovery key doesn’t open this file.'), { code: 'locked' });
    return out;
  }
  if (!buf.subarray(0, 16).equals(SQLITE)) throw new Error('This isn’t a Larenest backup. Pick a finance-….db or finance-….lnbak file from a "backups" or "Larenest backups" folder.');
  return buf;
}

function check(bytes) {
  const { DatabaseSync } = require('node:sqlite');
  const tmp = path.join(os.tmpdir(), `larenest-restore-${process.pid}-${Date.now()}.db`);
  let c;
  try {
    fs.writeFileSync(tmp, bytes, { mode: 0o600 });
    c = new DatabaseSync(tmp, { readOnly: true });
    const ic = c.prepare('PRAGMA integrity_check').get(); const ok = !!ic && Object.values(ic)[0] === 'ok';
    const n = (t) => { try { return c.prepare(`SELECT COUNT(*) n FROM ${t}`).get().n; } catch { return null; } };
    const docs = n('docs'), files = n('files'), books = n('books');
    if (books == null || docs == null) return { ok: false, detail: 'This database isn’t from Larenest.' };
    return { ok, detail: ok ? '' : String(Object.values(ic || {})[0] || 'integrity check failed').slice(0, 200), docs, files, books };
  } catch (e) { return { ok: false, detail: String(e.message || e).slice(0, 200) }; }
  finally { try { c && c.close(); } catch {} try { fs.unlinkSync(tmp); } catch {} }
}

function inspect(file) {
  const buf = fs.readFileSync(file);
  if (CRYPT.isBackupBlob(buf)) return { encrypted: true };
  return { encrypted: false, ...check(open(file)) };
}

function install(dataDir, bytes) {
  fs.mkdirSync(dataDir, { recursive: true });
  const db = path.join(dataDir, 'finance.db');
  let savedAs = '';
  if (fs.existsSync(db)) {
    const bdir = path.join(dataDir, 'backups'); fs.mkdirSync(bdir, { recursive: true });
    savedAs = path.join(bdir, `finance-before-restore-${new Date().toISOString().replace(/[:T]/g, '-').slice(0, 16)}.db`);
    for (let i = 2; fs.existsSync(savedAs); i++) savedAs = savedAs.replace(/(-\d+)?\.db$/, `-${i}.db`);
    fs.copyFileSync(db, savedAs);
    for (const ext of ['-wal', '-shm']) { const f = db + ext; if (fs.existsSync(f)) fs.copyFileSync(f, savedAs + ext); }
  }
  const tmp = db + '.restoring'; fs.writeFileSync(tmp, bytes);
  for (const ext of ['-wal', '-shm']) { try { fs.unlinkSync(db + ext); } catch {} }
  fs.renameSync(tmp, db);
  return { ok: true, savedAs };
}

module.exports = { open, check, inspect, install };

// Run as its own process by the desktop app: one request over IPC, one reply, then exit.
if (require.main === module && process.send) {
  process.on('message', (m) => {
    let r;
    try {
      if (m.cmd === 'inspect') r = inspect(m.file);
      else if (m.cmd === 'install') {
        const bytes = open(m.file, { password: m.password, recovery: m.recovery });
        const c = check(bytes); if (!c.ok) throw new Error('This backup didn’t pass the check: ' + (c.detail || 'unreadable'));
        r = { ...install(m.dataDir, bytes), ...c };
      } else throw new Error('unknown command');
      process.send({ ok: true, value: r });
    } catch (e) { process.send({ ok: false, error: String(e.message || e), code: e.code || '' }); }
    setTimeout(() => process.exit(0), 50);
  });
}
