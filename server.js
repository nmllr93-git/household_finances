#!/usr/bin/env node
// Larenest — self-hosted server.
// No npm packages needed: uses Node's built-in http, crypto and sqlite (Node 22.13+).
//
//   node server.js                         start the server
//   node server.js add-user <name> <books> add a login, e.g. add-user alex personal,shared
//   node server.js passwd <name>           change a password
//   node server.js users                   list logins and their budgets
//   node server.js backup                  write a backup copy of the database now
//   node server.js budgets                 list budgets (dashboards)
//   node server.js add-budget <id> <name>  create (or rename) a budget
//   node server.js where                   show where the data, settings and keys are
//   node server.js mode local|host         only this computer, or other devices too
'use strict';

const http = require('node:http');
const https = require('node:https');
const net = require('node:net');
const TLS = require('./core/tlscert.js');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const readline = require('node:readline');
const { DatabaseSync } = require('node:sqlite');

const ROOT = __dirname;
const PUBLIC = path.join(ROOT, 'public');
const os = require('node:os');
const zlib = require('node:zlib');
// Where data lives, first match wins:
//   1. DATA_DIR environment variable, or --data <folder> on the command line
//   2. "dataDir" in a config.json next to server.js (handy for a portable install)
//   3. the desktop/phone apps set FD_APPMODE, which uses the per-user folder:
//        Windows %APPDATA%\HouseholdFinances · macOS ~/Library/Application Support/HouseholdFinances · Linux ~/.local/share/household-finances
// Brand note: the app is Larenest, but those folder names (and the hf_session cookie,
// FD_* globals, and phone IndexedDB name) deliberately keep their pre-Larenest values.
// Renaming any of them would orphan existing installs' data or sign everyone out.
//   4. otherwise ./data next to server.js (how the self-hosted install has always worked)
const argOf = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : ''; };
const readCfg = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '')) || {}; } catch { return {}; } };
function userDataDir() {
  const h = os.homedir();
  if (process.platform === 'win32') return path.join(process.env.APPDATA || path.join(h, 'AppData', 'Roaming'), 'HouseholdFinances');
  if (process.platform === 'darwin') return path.join(h, 'Library', 'Application Support', 'HouseholdFinances');
  return path.join(process.env.XDG_DATA_HOME || path.join(h, '.local', 'share'), 'household-finances');
}
const APP_CFG = readCfg(path.join(ROOT, 'config.json'));
const DATA_DIR = path.resolve(process.env.DATA_DIR || argOf('--data') || APP_CFG.dataDir || (process.env.FD_APPMODE ? userDataDir() : path.join(ROOT, 'data')));
const BACKUP_DIR = path.join(DATA_DIR, 'backups');
fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 }); // a new data folder is private to this account (Linux/Mac)
// Per-install settings live in <data>/config.json: { "mode": "local" | "host", "port": 8080 }
//   local = only this computer can open it (127.0.0.1); host = other devices on your network or Tailscale can too.
// Environment variables PORT and HOST still win, so existing setups keep working unchanged.
const CFG_FILE = path.join(DATA_DIR, 'config.json');
const CFG = { mode: 'host', port: 8080, ...readCfg(CFG_FILE) };
const PORT = Number(process.env.PORT || argOf('--port') || CFG.port || 8080);
const HOST = process.env.HOST || (CFG.mode === 'local' ? '127.0.0.1' : '0.0.0.0');
const saveCfg = (patch) => { Object.assign(CFG, patch); fs.writeFileSync(CFG_FILE, JSON.stringify(CFG, null, 2), { mode: 0o600 }); try { fs.chmodSync(CFG_FILE, 0o600); } catch {} }; // holds the cloud-copy key
try { if (fs.existsSync(CFG_FILE)) fs.chmodSync(CFG_FILE, 0o600); } catch {}
const SESSION_DAYS = 60;
const MAX_BODY = 2 * 1024 * 1024; // 2 MB (a 5,000-row statement fits)

try { fs.mkdirSync(BACKUP_DIR, { recursive: true }); } catch (e) { console.error(`Can't create ${BACKUP_DIR}: ${e.code || e.message}`); }
// "attempt to write a readonly database" means Windows won't let this user change the database files:
// usually a Read-only flag (from copying/restoring) or the folder being created by another account / as Administrator.
// Clear the Read-only flag where we're allowed to, then check that writing works and explain if not.
const DB_FILE = path.join(DATA_DIR, 'finance.db');
for (const f of [DB_FILE, DB_FILE + '-wal', DB_FILE + '-shm']) {
  try { if (fs.existsSync(f)) { try { fs.accessSync(f, fs.constants.W_OK); } catch { fs.chmodSync(f, process.platform === 'win32' ? 0o666 : 0o600); } } } catch {}
}
const WRITE_HELP = `The server can't save to ${DATA_DIR}. Windows is blocking changes to the database files. Fix: in File Explorer right-click that folder → Properties → untick "Read-only" → Apply to all files; then Security tab → make sure your Windows user has "Modify". If the folder was made by an Administrator terminal or another account, either fix the permissions there or copy the folder to a new one you create (e.g. in Documents) and choose that folder instead.`;
let DB_WRITABLE = true;
try { fs.accessSync(DATA_DIR, fs.constants.W_OK); } catch { DB_WRITABLE = false; }
const db = new DatabaseSync(DB_FILE);
// ---- encryption at rest (optional; core/crypt.js). Reads decrypt automatically; the few writes of financial data encrypt. ----
const CRYPT = require('./core/crypt');
let DEK = null; // the data key, in memory only while unlocked
{ const prep = db.prepare.bind(db);
  const dec = (r) => { if (!r || !DEK) return r; for (const k in r) { const v = r[k]; if (CRYPT.isEncBuf(v)) r[k] = CRYPT.decBuf(DEK, v); else if (CRYPT.sealedWith(DEK, v)) r[k] = CRYPT.decStr(DEK, v); } return r; };
  db.prepare = (sql) => { const st = prep(sql); if (!/^\s*SELECT/i.test(sql)) return st; const g = st.get.bind(st), al = st.all.bind(st); st.get = (...x) => dec(g(...x)); st.all = (...x) => al(...x).map(dec); return st; }; }
let ENC_ON = false; // set once the enc_meta table is read
const lockedErr = () => Object.assign(new Error('The data is locked. Unlock it with the encryption password first.'), { code: 423 });
const E = (s) => (DEK ? CRYPT.encStr(DEK, s) : ENC_ON ? (() => { throw lockedErr(); })() : s);
const EB = (b) => (DEK ? CRYPT.encBuf(DEK, b) : ENC_ON ? (() => { throw lockedErr(); })() : b);
const SCHEMA = `
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS tls_self (id INTEGER PRIMARY KEY CHECK (id = 1), cert TEXT NOT NULL, key TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS books (id TEXT PRIMARY KEY, name TEXT NOT NULL, label TEXT NOT NULL, sort INTEGER DEFAULT 0);
  CREATE TABLE IF NOT EXISTS users (username TEXT PRIMARY KEY, salt TEXT NOT NULL, hash TEXT NOT NULL, created TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS members (username TEXT NOT NULL REFERENCES users(username) ON DELETE CASCADE,
    book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE, PRIMARY KEY (username, book_id));
  CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, username TEXT NOT NULL REFERENCES users(username) ON DELETE CASCADE, expires INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS seed (book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE, dataset TEXT NOT NULL, json TEXT NOT NULL,
    PRIMARY KEY (book_id, dataset));
  CREATE TABLE IF NOT EXISTS docs (id TEXT PRIMARY KEY, book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
    coll TEXT NOT NULL, json TEXT NOT NULL, created TEXT NOT NULL, created_by TEXT);
  CREATE INDEX IF NOT EXISTS docs_book ON docs (book_id, coll);
  CREATE TABLE IF NOT EXISTS files (id TEXT PRIMARY KEY, book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE, mime TEXT NOT NULL, data BLOB NOT NULL, created TEXT NOT NULL, created_by TEXT);
  CREATE TABLE IF NOT EXISTS invites (token TEXT PRIMARY KEY, data TEXT NOT NULL, created_by TEXT, created TEXT NOT NULL, expires INTEGER NOT NULL, used_by TEXT);
  CREATE TABLE IF NOT EXISTS enc_meta (id INTEGER PRIMARY KEY CHECK (id = 1), json TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS activity (at TEXT NOT NULL, username TEXT, book_id TEXT NOT NULL, action TEXT NOT NULL, coll TEXT, summary TEXT);
  CREATE INDEX IF NOT EXISTS activity_book ON activity (book_id, at);
  CREATE TABLE IF NOT EXISTS cal_feeds (token TEXT PRIMARY KEY, book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
    username TEXT NOT NULL REFERENCES users(username) ON DELETE CASCADE, amounts INTEGER NOT NULL DEFAULT 1, reminders INTEGER NOT NULL DEFAULT 0, created TEXT NOT NULL);
`;
try { db.exec(SCHEMA); } catch (e) { if (!/readonly/i.test(e.message)) throw e; DB_WRITABLE = false; try { db.exec('PRAGMA foreign_keys = ON;'); } catch {} }

// ---------- first run: create the three budgets and load the sheet history ----------
function seedIfEmpty() {
  if (db.prepare('SELECT COUNT(*) n FROM books').get().n > 0) return;
  // seed/books.json is optional (it holds your own sheet imports and is kept out of git); without it you get two empty budgets
  let cfg = { books: [{ id: 'personal', name: 'Personal', label: 'Personal' }, { id: 'shared', name: 'Shared household', label: 'Shared' }] };
  try { cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'seed', 'books.json'), 'utf8')); } catch {}
  const addBook = db.prepare('INSERT INTO books (id, name, label, sort) VALUES (?, ?, ?, ?)');
  const addSeed = db.prepare('INSERT INTO seed (book_id, dataset, json) VALUES (?, ?, ?)');
  cfg.books.forEach((b, i) => {
    addBook.run(b.id, b.name, b.label, i);
    for (const ds of ['sheet_history', 'sheet_balances', 'sheet_budgets']) {
      const file = b.seed && b.seed[ds] ? path.join(ROOT, 'seed', b.seed[ds]) : null;
      let rows = []; try { rows = file ? JSON.parse(fs.readFileSync(file, 'utf8')).rows || [] : []; } catch {}
      addSeed.run(b.id, ds, JSON.stringify(rows));
    }
  });
  console.log(`Created ${cfg.books.length} budgets: ${cfg.books.map((b) => b.name).join(', ')}`);
}
// read-only logins: members.role is 'edit' (default) or 'view' (added to databases made before this existed)
try { if (!db.prepare('PRAGMA table_info(members)').all().some((c) => c.name === 'role')) db.exec("ALTER TABLE members ADD COLUMN role TEXT NOT NULL DEFAULT 'edit'"); } catch {}
try { if (!db.prepare('PRAGMA table_info(cal_feeds)').all().some((c) => c.name === 'reminders')) db.exec("ALTER TABLE cal_feeds ADD COLUMN reminders INTEGER NOT NULL DEFAULT 0"); } catch {}
if (DB_WRITABLE) { try { db.exec('CREATE TABLE IF NOT EXISTS _write_check (x INTEGER); DELETE FROM _write_check;'); } catch (e) { DB_WRITABLE = false; } }
if (!DB_WRITABLE) console.error('\n*** ' + WRITE_HELP + '\n');
try { seedIfEmpty(); } catch (e) { if (!/readonly/i.test(e.message)) throw e; }

// ---------- passwords and sessions ----------
const hashPw = (pw, salt) => crypto.scryptSync(pw, salt, 64).toString('hex');
function checkPw(username, pw) {
  const u = db.prepare('SELECT salt, hash FROM users WHERE username = ?').get(username);
  if (!u) { hashPw(pw, 'x'); return false; } // same work either way
  const a = Buffer.from(hashPw(pw, u.salt), 'hex'), b = Buffer.from(u.hash, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function setPassword(username, pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  db.prepare(`INSERT INTO users (username, salt, hash, created) VALUES (?, ?, ?, ?)
    ON CONFLICT(username) DO UPDATE SET salt = excluded.salt, hash = excluded.hash`).run(username, salt, hashPw(pw, salt), new Date().toISOString());
  db.prepare('DELETE FROM sessions WHERE username = ?').run(username);
}
// The database keeps a SHA-256 of each sign-in token, not the token itself, so a copy of the database can't be used to sign in.
const tokHash = (t) => 'h:' + crypto.createHash('sha256').update(String(t)).digest('base64url');
function newSession(username) {
  const token = crypto.randomBytes(32).toString('base64url');
  db.prepare('INSERT INTO sessions (token, username, expires) VALUES (?, ?, ?)').run(tokHash(token), username, Date.now() + SESSION_DAYS * 864e5);
  return token;
}
// ---------- encryption at rest: turn on/off, unlock, change password, unlock automatically on this computer ----------
const encRec = () => { const r = db.prepare('SELECT json FROM enc_meta WHERE id = 1').get(); return r ? JSON.parse(r.json) : null; };
const encSave = (rec) => { if (rec) db.prepare('INSERT OR REPLACE INTO enc_meta (id, json) VALUES (1, ?)').run(JSON.stringify(rec)); else db.prepare('DELETE FROM enc_meta').run(); };
// The automatic-unlock key lives outside the data folder, so a copy of the data folder (or a backup) can't open itself.
const AUTO_DIR = process.env.HF_KEY_DIR || path.join(os.homedir(), '.larenest-keys');
const autoFile = () => path.join(AUTO_DIR, 'unlock-' + crypto.createHash('sha256').update(path.resolve(DATA_DIR)).digest('hex').slice(0, 16) + '.key');
const autoKey = (make) => { try { return Buffer.from(fs.readFileSync(autoFile(), 'utf8').trim(), 'base64'); } catch { if (!make) return null; }
  const k = crypto.randomBytes(32); fs.mkdirSync(AUTO_DIR, { recursive: true, mode: 0o700 }); fs.writeFileSync(autoFile(), k.toString('base64'), { mode: 0o600 }); return k; };
const ENC_COLS = [['docs', 'id', 'json', 's'], ['seed', 'rowid', 'json', 's'], ['activity', 'rowid', 'summary', 's'], ['files', 'id', 'data', 'b']];
function encConvert(on) { // rewrite every financial value encrypted (on) or plain (off); DEK must be set
  db.exec('BEGIN');
  try {
    for (const [t, k, c, kind] of ENC_COLS) {
      const up = db.prepare(`UPDATE ${t} SET ${c} = ? WHERE ${k} = ?`);
      for (const r of db.prepare(`SELECT ${k} AS k, ${c} AS v FROM ${t}`).all()) { // already decrypted by the read wrapper
        if (r.v == null) continue;
        up.run(on ? (kind === 'b' ? CRYPT.encBuf(DEK, r.v) : CRYPT.encStr(DEK, r.v)) : r.v, r.k);
      }
    }
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
  // squeeze the old copies out of the database file and its journal
  try { db.exec('PRAGMA wal_checkpoint(TRUNCATE)'); db.exec('VACUUM'); db.exec('PRAGMA wal_checkpoint(TRUNCATE)'); } catch {}
}
const encStatus = () => { const r = encRec(); return { on: !!r, locked: !!r && !DEK, since: r?.since || null, autoUnlock: !!(r && r.auto && autoKey(false)), plainBackups: r ? plainBackups().length : 0 }; };
function encStartup() {
  const r = encRec(); ENC_ON = !!r; if (!r) return;
  if (r.auto) { const k = autoKey(false); if (k) DEK = CRYPT.autoUnwrap(r.auto, k); }
  if (!DEK && process.env.HF_ENC_PASSWORD) DEK = CRYPT.unwrap(r, { password: process.env.HF_ENC_PASSWORD }); // Docker/servers: unlock from a secret
  if (!DEK) console.log('Data is encrypted and locked. Open the app to unlock it.');
}
const pwOk = (p) => typeof p === 'string' && p.length >= 8;
function encEnable(password) {
  if (encRec()) throw Object.assign(new Error('Encryption is already on.'), { code: 409 });
  if (!pwOk(password)) throw Object.assign(new Error('Use a password of at least 8 characters.'), { code: 400 });
  const recovery = CRYPT.newRecoveryKey();
  DEK = CRYPT.newDek(); encConvert(true); encSave(CRYPT.wrapAll(DEK, password, recovery)); ENC_ON = true;
  return recovery;
}
function encDisable(secret) {
  const r = encRec(); if (!r) return;
  const k = CRYPT.unwrap(r, secret); if (!k) throw Object.assign(new Error('Wrong password or recovery key.'), { code: 403 });
  DEK = k; encConvert(false); encSave(null); ENC_ON = false; DEK = null;
  try { fs.unlinkSync(autoFile()); } catch {}
}
function encUnlock(secret) { const r = encRec(); if (!r) return true; const k = CRYPT.unwrap(r, secret); if (!k) return false; DEK = k; return true; }
function encChange(secret, newPassword, newRecovery) {
  const r = encRec(); const k = r && CRYPT.unwrap(r, secret); if (!k) throw Object.assign(new Error('Wrong password or recovery key.'), { code: 403 });
  if (!pwOk(newPassword)) throw Object.assign(new Error('Use a password of at least 8 characters.'), { code: 400 });
  const recovery = newRecovery ? CRYPT.newRecoveryKey() : null;
  const out = CRYPT.wrapAll(k, newPassword, recovery, r); encSave(out); DEK = k; return recovery;
}
function encAuto(on) {
  const r = encRec(); if (!r || !DEK) throw lockedErr();
  if (on) r.auto = CRYPT.autoWrap(DEK, autoKey(true)); else { delete r.auto; try { fs.unlinkSync(autoFile()); } catch {} }
  encSave(r);
}
// backups written before encryption was turned on still hold readable data
const plainBackups = () => { const r = encRec(); if (!r) return []; const t = Date.parse(r.since);
  try { return fs.readdirSync(BACKUP_DIR).filter((f) => /\.db$/.test(f)).map((f) => path.join(BACKUP_DIR, f)).filter((f) => fs.statSync(f).mtimeMs < t); } catch { return []; } };
encStartup();
function sessionUser(req) {
  const m = /(?:^|;\s*)hf_session=([^;]+)/.exec(req.headers.cookie || '');
  if (!m) return null;
  let s = db.prepare('SELECT username, expires FROM sessions WHERE token = ?').get(tokHash(m[1]));
  if (!s && !m[1].startsWith('h:')) { // signed in before tokens were stored hashed: keep it, stored the new way from now on
    s = db.prepare('SELECT username, expires FROM sessions WHERE token = ?').get(m[1]);
    if (s) try { db.prepare('UPDATE sessions SET token = ? WHERE token = ?').run(tokHash(m[1]), m[1]); } catch {}
  }
  if (!s || s.expires < Date.now()) return null;
  return s.username;
}
const userBooks = (u) => db.prepare(`SELECT b.id, b.name, b.label, m.role FROM books b JOIN members m ON m.book_id = b.id
  WHERE m.username = ? ORDER BY b.label = 'Shared', b.sort`).all(u).map((b) => ({ ...b, readOnly: b.role === 'view' }));
const roleOf = (u, bookId) => (db.prepare('SELECT role FROM members WHERE username = ? AND book_id = ?').get(u, bookId) || {}).role;
const canUse = (u, bookId) => !!db.prepare('SELECT 1 FROM members WHERE username = ? AND book_id = ?').get(u, bookId);

// Slow down password guessing: 10 failures per 15 minutes, counted per address AND per target (the login name, or the
// encryption password), so signing in correctly as yourself never wipes the count against someone else's password.
const FAIL_WINDOW = 15 * 60e3, FAIL_MAX = 10, fails = new Map();
const failKeys = (ip, target) => ['ip:' + ip, ...(target ? [target] : [])];
const tooMany = (ip, target) => failKeys(ip, target).some((k) => { const f = fails.get(k); return f && f.n >= FAIL_MAX && Date.now() - f.t < FAIL_WINDOW; });
const noteFail = (ip, target) => {
  const now = Date.now();
  if (fails.size > 5000) for (const [k, f] of fails) if (now - f.t >= FAIL_WINDOW) fails.delete(k); // don't grow forever
  let n = 0;
  for (const k of failKeys(ip, target)) { const f = fails.get(k); const v = f && now - f.t < FAIL_WINDOW ? { n: f.n + 1, t: f.t } : { n: 1, t: now }; fails.set(k, v); n = Math.max(n, v.n); }
  // A growing pause after the third miss in a row makes scripted guessing slower still (at most 2 seconds)
  return n > 3 ? new Promise((r) => setTimeout(r, Math.min(2000, 125 * 2 ** (n - 3)))) : null;
};
// A success clears only the count for what was just proven (that login, or the encryption password); the address count runs out on its own.
const clearFail = (target) => { if (target) fails.delete(target); };

// ---------- HTTP helpers ----------
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
const SECURITY = {
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'X-Frame-Options': 'DENY',
  // Plaid Link runs in their own frames from their own sites, only when you connect a bank with your own keys
  'Content-Security-Policy': "default-src 'self'; script-src 'self' https://cdn.plaid.com; frame-src https://cdn.plaid.com https://*.plaid.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' https://*.plaid.com; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'",
};
function send(res, code, body, headers = {}) {
  const isObj = body !== null && typeof body === 'object' && !Buffer.isBuffer(body);
  res.writeHead(code, { ...SECURITY, 'Cache-Control': 'no-store', ...(isObj ? { 'Content-Type': 'application/json' } : {}), ...headers });
  res.end(isObj ? JSON.stringify(body) : body);
}
function readJson(req, max = MAX_BODY) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > max) { reject(Object.assign(new Error('Too large'), { code: 413 })); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); } catch { reject(Object.assign(new Error('Bad JSON'), { code: 400 })); } });
    req.on('error', reject);
  });
}
function serveStatic(req, res, urlPath) {
  let rel; try { rel = decodeURIComponent(urlPath === '/' ? '/index.html' : urlPath); } catch { return send(res, 400, 'Bad request'); }
  if (rel.includes('\0')) return send(res, 400, 'Bad request');
  const file = path.normalize(path.join(PUBLIC, rel));
  if (!file.startsWith(PUBLIC + path.sep)) return send(res, 404, 'Not found');
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) return send(res, 404, 'Not found');
    const ext = path.extname(file);
    // no-cache: always check for a newer copy, so an update never mixes old and new files. The ETag makes that check
    // cheap (304, nothing sent); text files go out gzipped (page.js is ~4x smaller), kept in memory until they change.
    const etag = `"${st.size.toString(36)}-${Math.floor(st.mtimeMs).toString(36)}"`;
    const gz = GZIP_TYPES.has(ext) && /\bgzip\b/.test(String(req.headers['accept-encoding'] || '')) && st.size > 1024;
    const head = { ...SECURITY, 'Content-Type': TYPES[ext] || 'application/octet-stream', 'Cache-Control': 'no-cache', ETag: gz ? etag.slice(0, -1) + '-gz"' : etag, Vary: 'Accept-Encoding' };
    if (String(req.headers['if-none-match'] || '') === head.ETag) { res.writeHead(304, head); return res.end(); }
    if (!gz) { res.writeHead(200, head); return fs.createReadStream(file).pipe(res); }
    const hit = GZ_CACHE.get(file);
    if (hit && hit.etag === etag) { res.writeHead(200, { ...head, 'Content-Encoding': 'gzip', 'Content-Length': hit.buf.length }); return res.end(hit.buf); }
    fs.readFile(file, (e2, raw) => {
      if (e2) return send(res, 404, 'Not found');
      zlib.gzip(raw, (e3, buf) => {
        if (e3) { res.writeHead(200, head); return res.end(raw); }
        GZ_CACHE.set(file, { etag, buf });
        res.writeHead(200, { ...head, 'Content-Encoding': 'gzip', 'Content-Length': buf.length }); res.end(buf);
      });
    });
  });
}
const GZIP_TYPES = new Set(['.js', '.css', '.html', '.json', '.svg', '.webmanifest', '.txt', '.map']);
const GZ_CACHE = new Map();
// A reverse proxy that handles HTTPS in front of Larenest is only believed when you say you have one (LARENEST_TRUST_PROXY=1).
const trustProxy = () => process.env.LARENEST_TRUST_PROXY === '1' || CFG.trustProxy === true;
const isHttps = (req) => !!(req.socket && req.socket.encrypted) || (trustProxy() && req.headers['x-forwarded-proto'] === 'https');
const isLoopback = (req) => /^(127\.|::1$|::ffff:127\.)/.test(String((req.socket && req.socket.remoteAddress) || ''));
// Unencrypted (http://) sign-in and data from OTHER devices is off by default: they're sent to the https:// address instead.
// The computer itself (localhost) can always use http. Host options → "Allow unencrypted connections" (or LARENEST_ALLOW_HTTP=1) turns it back on.
const allowHttp = () => process.env.LARENEST_ALLOW_HTTP === '1' || CFG.allowHttp === true;
function setAllowHttp(on) { saveCfg({ allowHttp: !!on }); return { allowHttp: !!on }; }
const cookie = (req, v, maxAge) => `hf_session=${v}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${isHttps(req) ? '; Secure' : ''}`;

// ---------- clean up what the page sends before storing it ----------
// Dashboard data rules (validation, load, save, export, restore) live in core/books.js, shared with the phone app.
const CORE = require('./core/books.js');
const { cleanDoc } = CORE;
const BOOKS_STORE = {
  seedRows: (bookId) => db.prepare('SELECT dataset, json FROM seed WHERE book_id = ?').all(bookId),
  listDocs: (bookId, coll) => db.prepare('SELECT id, json, created, created_by FROM docs WHERE book_id = ? AND coll = ? ORDER BY created').all(bookId, coll),
  insertDoc: (r) => {
    if (r.coll === 'edits') {
      const doc = JSON.parse(r.json);
      if (!doc.receiptPatch) r = { ...r, json: JSON.stringify(CORE.orderTransactionEdit(BOOKS_STORE.listDocs(r.bookId, 'edits'), doc)) };
    }
    return db.prepare('INSERT INTO docs (id, book_id, coll, json, created, created_by) VALUES (?, ?, ?, ?, ?, ?)').run(r.id, r.bookId, r.coll, E(r.json), r.created, r.createdBy);
  },
  // Several inserts as one transaction, for a batch add (core/books.js addDocs) — e.g. applying a dozen starter
  // budgets at once instead of one request and one dashboard reload per budget.
  insertDocs: (rows) => {
    db.exec('BEGIN');
    try { for (const r of rows) BOOKS_STORE.insertDoc(r); db.exec('COMMIT'); }
    catch (e) { db.exec('ROLLBACK'); throw e; }
  },
  deleteDoc: (bookId, coll, id) => db.prepare('DELETE FROM docs WHERE id = ? AND book_id = ? AND coll = ?').run(id, bookId, coll),
  compareAndSetDoc: (bookId, coll, id, expected, json) => {
    const r = db.prepare('SELECT json FROM docs WHERE id = ? AND book_id = ? AND coll = ?').get(id, bookId, coll);
    if (!r || r.json !== expected) return false;
    db.prepare('UPDATE docs SET json = ? WHERE id = ? AND book_id = ? AND coll = ?').run(E(json), id, bookId, coll);
    return true;
  },
  attachReceipt: (bookId, id, expected, json, txKey, expectedEdits, expectedInputs, edit, source) => {
    db.exec('BEGIN');
    try {
      const current = db.prepare("SELECT json FROM docs WHERE id = ? AND book_id = ? AND coll = 'receipts'").get(id, bookId);
      const inputs = Object.fromEntries(CORE.RECEIPT_INPUTS.map((c) => [c, BOOKS_STORE.listDocs(bookId, c)]));
      const edits = BOOKS_STORE.listDocs(bookId, 'edits');
      if (!current || current.json !== expected || !CORE.sameReceiptEdits(edits, txKey, expectedEdits) || (source && !CORE.sameReceiptEdits(edits, source.key, source.edits)) || !CORE.sameReceiptInputs(inputs, expectedInputs)) { db.exec('ROLLBACK'); return false; }
      db.prepare('UPDATE docs SET json = ? WHERE id = ? AND book_id = ? AND coll = ?').run(E(json), id, bookId, 'receipts');
      if (edit) BOOKS_STORE.insertDoc(edit);
      db.exec('COMMIT'); return true;
    } catch (e) { db.exec('ROLLBACK'); throw e; }
  },
  discardReceipt: (bookId, id, expected, fileId) => {
    db.exec('BEGIN');
    try {
      const current = db.prepare("SELECT json FROM docs WHERE id = ? AND book_id = ? AND coll = 'receipts'").get(id, bookId);
      if (!current || current.json !== expected) { db.exec('ROLLBACK'); return false; }
      const others = BOOKS_STORE.listDocs(bookId, 'receipts').filter((r) => r.id !== id).some((r) => JSON.parse(r.json).fileId === fileId);
      db.prepare("DELETE FROM docs WHERE id = ? AND book_id = ? AND coll = 'receipts'").run(id, bookId);
      if (fileId && !others) db.prepare('DELETE FROM files WHERE id = ? AND book_id = ?').run(fileId, bookId);
      db.exec('COMMIT'); return true;
    } catch (e) { db.exec('ROLLBACK'); throw e; }
  },
  replaceBookDocs: (bookId, rows) => {
    db.exec('BEGIN');
    try { db.prepare('DELETE FROM docs WHERE book_id = ?').run(bookId); const ins = db.prepare('INSERT INTO docs (id, book_id, coll, json, created, created_by) VALUES (?, ?, ?, ?, ?, ?)');
      for (const r of rows) ins.run(r.id, bookId, r.coll, E(r.json), r.created, r.createdBy); db.exec('COMMIT'); }
    catch (e) { db.exec('ROLLBACK'); throw e; }
  },
  // restore: documents and photos replaced in ONE transaction (files null = keep this book's photos as they are)
  replaceBook: (bookId, rows, files) => {
    db.exec('BEGIN');
    try { db.prepare('DELETE FROM docs WHERE book_id = ?').run(bookId); const ins = db.prepare('INSERT INTO docs (id, book_id, coll, json, created, created_by) VALUES (?, ?, ?, ?, ?, ?)');
      for (const r of rows) ins.run(r.id, bookId, r.coll, E(r.json), r.created, r.createdBy);
      if (files) { db.prepare('DELETE FROM files WHERE book_id = ?').run(bookId); const fi = db.prepare('INSERT INTO files (id, book_id, mime, data, created, created_by) VALUES (?, ?, ?, ?, ?, ?)');
        for (const f of files) fi.run(f.id, bookId, f.mime, EB(Buffer.from(f.data, 'base64')), new Date().toISOString(), ''); }
      if (BOOKS_STORE._failAfterDocs) throw new Error('test: forced failure during photo replacement');
      db.exec('COMMIT'); }
    catch (e) { db.exec('ROLLBACK'); throw e; }
  },
  removeMany: (bookId, docs, fileIds) => {
    db.exec('BEGIN');
    try { const d = db.prepare('DELETE FROM docs WHERE id = ? AND book_id = ? AND coll = ?'); for (const x of docs) d.run(x.id, bookId, x.coll);
      const f = db.prepare('DELETE FROM files WHERE id = ? AND book_id = ?'); for (const id of fileIds || []) f.run(id, bookId);
      if (BOOKS_STORE._failRemove) throw new Error('test: forced failure during undo');
      db.exec('COMMIT'); }
    catch (e) { db.exec('ROLLBACK'); throw e; }
  },
  newId: () => crypto.randomBytes(10).toString('base64url'),
  backup: () => { const f = backup(); if (!f) throw new Error('the backup didn’t complete'); return f; },
  putFile: (f) => db.prepare('INSERT INTO files (id, book_id, mime, data, created, created_by) VALUES (?, ?, ?, ?, ?, ?)').run(f.id, f.bookId, f.mime, EB(Buffer.from(f.data, 'base64')), f.created, f.createdBy),
  getFile: (bookId, id) => { const r = db.prepare('SELECT mime, data FROM files WHERE id = ? AND book_id = ?').get(id, bookId); return r ? { mime: r.mime, data: Buffer.from(r.data).toString('base64') } : null; },
  deleteFile: (bookId, id) => db.prepare('DELETE FROM files WHERE id = ? AND book_id = ?').run(id, bookId),
  listFiles: (bookId) => db.prepare('SELECT id, mime, data FROM files WHERE book_id = ?').all(bookId).map((r) => ({ id: r.id, mime: r.mime, data: Buffer.from(r.data).toString('base64') })),
  replaceBookFiles: (bookId, files) => { db.exec('BEGIN'); try { db.prepare('DELETE FROM files WHERE book_id = ?').run(bookId); const ins = db.prepare('INSERT INTO files (id, book_id, mime, data, created, created_by) VALUES (?, ?, ?, ?, ?, ?)');
    for (const f of files) ins.run(f.id, bookId, f.mime, EB(Buffer.from(f.data, 'base64')), new Date().toISOString(), ''); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } },
};
const BOOKS = CORE.createBookApi(BOOKS_STORE);

// ---------- API ----------
// ---- stock quotes: Finnhub and/or Financial Modeling Prep when keys are set, otherwise Stooq (no key) ----
// Keys come from FINNHUB_KEY / FMP_KEY or data/api-keys.json: { "finnhub": "...", "fmp": "..." }
let KEYNOTE = '';
function apiKeys() {
  let f = {}; KEYNOTE = '';
  const file = path.join(DATA_DIR, 'api-keys.json');
  if (fs.existsSync(file)) {
    try { f = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '').replace(/[\u201C\u201D]/g, '"')) || {}; }
    catch (e) { KEYNOTE = `Found ${file} but couldn't read it (${e.message}). Check it looks exactly like the README example.`; }
  } else if (fs.existsSync(file + '.txt')) KEYNOTE = `Found ${file}.txt. Windows added a hidden .txt ending; rename it to api-keys.json.`;
  else KEYNOTE = `No key file at ${file}.`;
  const pick = (o, ...names) => { for (const n of names) { const k = Object.keys(o).find((x) => x.toLowerCase() === n); if (k && String(o[k]).trim()) return String(o[k]).trim(); } return ''; };
  return { finnhub: process.env.FINNHUB_KEY || pick(f, 'finnhub', 'finnhub_key', 'finnhubkey'), fmp: process.env.FMP_KEY || pick(f, 'fmp', 'fmp_key', 'fmpkey', 'financialmodelingprep'), fred: process.env.FRED_KEY || pick(f, 'fred', 'fred_key'), bls: process.env.BLS_KEY || pick(f, 'bls', 'bls_key'), eia: process.env.EIA_KEY || pick(f, 'eia', 'eia_key'), state: (process.env.LARENEST_STATE || pick(f, 'state')).toUpperCase().replace(/[^A-Z]/g, '').slice(0, 2) };
}
// Market, economy, price and vehicle data (and their pacing/caching) live in core/market.js, shared with the phone app.
const CACHE_FILES = { market: 'market-cache.json', econ: 'econ-cache.json', sectors: 'sector-cache.json' };
const cacheFile = (name) => path.join(DATA_DIR, CACHE_FILES[name] || `cache-${name.replace(/[^a-z0-9-]/gi, '')}.json`);
const MARKET = require('./core/market.js').createMarketData({
  getJson: async (u) => { const r = await fetch(u, { signal: AbortSignal.timeout(8000), headers: { 'User-Agent': 'household-finance' } }); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); },
  getText: async (u) => (await fetch(u, { signal: AbortSignal.timeout(8000) })).text(),
  postJson: async (u, body) => (await fetch(u, { method: 'POST', signal: AbortSignal.timeout(15000), headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json(),
  keys: () => apiKeys(), keyNote: () => { apiKeys(); return KEYNOTE; },
  load: (name) => { try { return JSON.parse(fs.readFileSync(cacheFile(name), 'utf8')); } catch { return null; } },
  save: (name, obj) => { try { fs.writeFileSync(cacheFile(name), JSON.stringify(obj)); } catch {} },
});

// ---------- SimpleFIN bank sync (core/simplefin.js); connections live in data/simplefin.json, not in the database or backups ----------
const SF_FILE = path.join(DATA_DIR, 'simplefin.json');
const sfAll = () => { try { return JSON.parse(fs.readFileSync(SF_FILE, 'utf8')) || {}; } catch { return {}; } };
const SIMPLEFIN = require('./core/simplefin.js').createSimpleFin({
  // no redirects: a redirect would skip the address check in core/simplefin.js
  request: async (method, url, headers) => { const r = await fetch(url, { method, headers: { 'User-Agent': 'household-finance', ...headers }, redirect: 'error', signal: AbortSignal.timeout(60000) }); return { status: r.status, text: await r.text() }; },
  load: (id) => openObj(sfAll()[id]) || null,
  save: (id, st) => { const a = sfAll(); if (st) a[id] = sealObj(st); else delete a[id]; privWrite(SF_FILE, a); },
  bookData: (id) => { const p = (r) => { try { return JSON.parse(r.json); } catch { return {}; } }; return { imports: BOOKS_STORE.listDocs(id, 'imports').map(p), accounts: BOOKS_STORE.listDocs(id, 'accounts').map(p) }; },
  addDoc: async (id, coll, doc) => { const book = db.prepare('SELECT id, name, label FROM books WHERE id = ?').get(id); const r = await BOOKS.handle('POST', [coll], book, async () => doc, 'SimpleFIN');
    try { logActivity('SimpleFIN', id, 'POST', coll, r, null); } catch {} },
});
// ---------- your own Plaid keys (core/banklinks.js); keys and connections in private files, not in backups ----------
const BK_FILE = path.join(DATA_DIR, 'banklink-keys.json');
const bankKeys = () => { try { return openObj(JSON.parse(fs.readFileSync(BK_FILE, 'utf8'))) || {}; } catch { return {}; } };
const privWrite = (f, obj, pretty) => { fs.writeFileSync(f, pretty ? JSON.stringify(obj, null, 2) : JSON.stringify(obj)); try { fs.chmodSync(f, 0o600); } catch {} };
// A second machine-bound key (same mechanism as the auto-unlock key above, a separate file so compromising one
// doesn't also open the other), used to wrap bank-sync credentials (SimpleFIN access URLs, Plaid access tokens
// and client secret) at rest. Unlike the database, these files are deliberately kept outside backups and outside
// the user's own at-rest-encryption toggle — so without this, the single strongest credential in the app would
// sit as plaintext JSON protected only by file permissions. This wrapping is always on, independent of that toggle.
const credKeyFile = () => path.join(AUTO_DIR, 'creds-' + crypto.createHash('sha256').update(path.resolve(DATA_DIR)).digest('hex').slice(0, 16) + '.key');
const credKey = () => { try { return Buffer.from(fs.readFileSync(credKeyFile(), 'utf8').trim(), 'base64'); } catch {}
  const k = crypto.randomBytes(32); fs.mkdirSync(AUTO_DIR, { recursive: true, mode: 0o700 }); fs.writeFileSync(credKeyFile(), k.toString('base64'), { mode: 0o600 }); return k; };
const sealObj = (obj) => ({ _sealed: CRYPT.seal(credKey(), Buffer.from(JSON.stringify(obj), 'utf8')).toString('base64') });
// Back-compat: a file saved before this change is still plain JSON, so it loads as-is until the next save reseals it.
const openObj = (rec) => { if (rec && typeof rec === 'object' && typeof rec._sealed === 'string') { try { return JSON.parse(CRYPT.open(credKey(), Buffer.from(rec._sealed, 'base64')).toString('utf8')); } catch { return null; } } return rec; };
// plain HTTPS to the bank-sync service
const tlsRequest = (method, url, headers, body, tls) => new Promise((resolve, reject) => {
  const u = new URL(url); const r = require('node:https').request({ method, hostname: u.hostname, path: u.pathname + u.search, headers: { 'User-Agent': 'Larenest', ...headers, ...(body ? { 'Content-Length': Buffer.byteLength(body) } : {}) }, ...(tls ? { cert: tls.cert, key: tls.key } : {}), timeout: 60000 }, (res) => {
    let t = ''; res.setEncoding('utf8'); res.on('data', (c) => { t += c; if (t.length > 20e6) r.destroy(new Error('Response too large')); }); res.on('end', () => resolve({ status: res.statusCode, text: t })); });
  r.on('timeout', () => r.destroy(new Error('Timed out'))); r.on('error', (e) => reject(new Error(/certificate|key|PEM|asn1/i.test(e.message) ? 'A certificate problem reaching the bank-sync service: ' + e.message : 'Couldn’t reach the bank-sync service: ' + e.message)));
  if (body) r.write(body); r.end(); });
const BANKLINKS = require('./core/banklinks.js'), BANKSYNC = {};
for (const [id, make] of [['plaid', BANKLINKS.createPlaid]]) {
  const file = path.join(DATA_DIR, id + '.json'), all = () => { try { return JSON.parse(fs.readFileSync(file, 'utf8')) || {}; } catch { return {}; } };
  const label = 'Plaid';
  BANKSYNC[id] = { all, engine: require('./core/simplefin.js').createBankSync({
    provider: make({ request: tlsRequest, keys: bankKeys }),
    load: (b) => openObj(all()[b]) || null,
    save: (b, st) => { const a = all(); if (st) a[b] = sealObj(st); else delete a[b]; privWrite(file, a); },
    bookData: (b) => { const p = (r) => { try { return JSON.parse(r.json); } catch { return {}; } }; return { imports: BOOKS_STORE.listDocs(b, 'imports').map(p), accounts: BOOKS_STORE.listDocs(b, 'accounts').map(p) }; },
    addDoc: async (b, coll, doc) => { const book = db.prepare('SELECT id, name, label FROM books WHERE id = ?').get(b); const r = await BOOKS.handle('POST', [coll], book, async () => doc, label); try { logActivity(label, b, 'POST', coll, r, null); } catch {} },
  }) };
}
// ---------- home-screen widget summary (core/widgetdata.js runs the dashboard's own calcs.js) ----------
const WIDGETS = require('./core/widgetdata.js');
let CALCS_SRC = null;
async function widgetSummary(book, sp) {
  if (!CALCS_SRC) CALCS_SRC = fs.readFileSync(path.join(__dirname, 'public', 'calcs.js'), 'utf8');
  const data = (await BOOKS.handle('GET', ['data'], book, async () => ({}))).body;
  const get = WIDGETS.runCalcs(CALCS_SRC, data, { range: '6m' });
  const label = book.label, mine = (rows) => (rows || []).filter((r) => r.book === label);
  const prefs = mine(data.prefs).filter((p) => p.key === 'watch').sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt))).pop();
  let watch = []; try { watch = prefs ? JSON.parse(prefs.value) || [] : []; } catch {}
  const holdings = mine(data.holdings);
  const syms = [...new Set([...holdings.map((h) => String(h.symbol || '').toUpperCase()), ...watch.map((w) => String(w.symbol || '').toUpperCase())].filter((x) => /^[A-Z0-9.\-^]{1,12}$/.test(x)))].slice(0, 30);
  const want = String(sp.get('parts') || 'budget,bills,invest,markets').split(',');
  const quotes = syms.length ? await MARKET.quotes(syms) : {};
  const history = want.includes('invest') && holdings.length ? await MARKET.history(holdings.map((h) => String(h.symbol || '').toUpperCase()).filter(Boolean).slice(0, 30)) : {};
  let sectors = [], movers = {}; if (want.includes('markets')) { try { const mk = (await MARKET.markets(false)) || {}; sectors = mk.sectors || []; movers = { gainers: mk.gainers || [], losers: mk.losers || [] }; } catch {} }
  return WIDGETS.build({ name: book.name, label, budget: (get('budget_totals') || []).find((r) => r.key === label), subs: mine(get('subs')), spend: mine(get('spend_alerts')), holdings, quotes, history, watch, sectors, movers,
    follow: String(sp.get('follow') || '').split('|').map((x) => x.trim()).filter(Boolean).slice(0, 12), moverMin: sp.has('min') ? Number(sp.get('min')) || 0 : 5, moverLev: sp.get('lev') !== '1', marketOpen: MARKET.marketOpen() });
}
// ---------- bills calendar (.ics): the same bills the forecast uses, for a calendar app that subscribes to a link ----------
const ICS = require('./public/ics.js');
let CALC_FNS = null;
function calcFns() { // calcs.js's plain helpers (scheduleOccurrences), run once outside the browser
  if (CALC_FNS) return CALC_FNS;
  if (!CALCS_SRC) CALCS_SRC = fs.readFileSync(path.join(__dirname, 'public', 'calcs.js'), 'utf8');
  const ctx = { dash: { calc() {}, params: () => ({}) }, console: { log() {}, warn() {}, error() {} } };
  require('node:vm').runInNewContext(CALCS_SRC, ctx, { timeout: 2000 });
  return (CALC_FNS = { schedule: ctx.scheduleOccurrences });
}
async function calendarText(book, amounts, reminders) {
  if (!CALCS_SRC) CALCS_SRC = fs.readFileSync(path.join(__dirname, 'public', 'calcs.js'), 'utf8');
  const data = (await BOOKS.handle('GET', ['data'], book, async () => ({}))).body;
  const get = WIDGETS.runCalcs(CALCS_SRC, data, { range: '12m' });
  const label = book.label, mine = (rows) => (rows || []).filter((r) => r.book === label);
  const pref = mine(data.prefs).filter((p) => p.key === 'schedules').sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt))).pop();
  let sched = []; try { sched = pref ? JSON.parse(pref.value) || [] : []; } catch {}
  const today = new Date().toISOString().slice(0, 10), days = 365;
  const confirmed = Array.isArray(sched) && sched.length ? calcFns().schedule(sched, today, days) : [];
  return ICS.build({ name: book.name, amounts, reminders: !!reminders, feed: true, items: ICS.occurrences({ subs: mine(get('subs')), confirmed, today, days }) });
}
const calFeedOf = (user, bookId) => db.prepare('SELECT token, amounts, reminders, created FROM cal_feeds WHERE username = ? AND book_id = ?').get(user, bookId);

const sfSyncAll = () => { SIMPLEFIN.syncAll(Object.keys(sfAll())).catch(() => {}); for (const v of Object.values(BANKSYNC)) v.engine.syncAll(Object.keys(v.all())).catch(() => {}); };

// ---------- activity log: who changed what on each dashboard (settings, colors and shared balances aren't logged) ----------
const ACT_SKIP = new Set(['prefs', 'shares', 'files']);
const NOUN = { imports: 'statement', manual: 'manual entry', edits: 'transaction edit', rules: 'rule', budgets: 'budget', accounts: 'account', goals: 'savings goal', holdings: 'holding', receipts: 'receipt photo' };
function describeDoc(coll, d) {
  if (!d) return '';
  const m = (v) => (v == null || v === '' ? '' : '$' + Math.round(Number(v)).toLocaleString('en-US'));
  switch (coll) {
    case 'imports': return `${d.accountName || 'account'}${d.rowCount ? ` · ${d.rowCount} transactions` : ''}${d.balance != null ? ` · balance ${m(d.balance)}` : ''}`;
    case 'manual': return `${d.vendor || d.category || ''} ${m(d.amount)} on ${d.date || ''}`.trim();
    case 'edits': return d.ignored ? 'ignored a transaction' : [d.vendor, d.category, d.type].filter(Boolean).join(' · ') || 'edited a transaction';
    case 'rules': return d.ignore ? `ignore “${d.match || 'matching'}”` : `“${d.match || (d.conds && d.conds[0] && d.conds[0].value) || 'matching'}” → ${d.category || d.vendor || d.type || 'changes'}`;
    case 'budgets': return `${d.category} ${d.amount ? m(d.amount) + '/mo' : 'removed'} from ${d.from}`;
    case 'accounts': return d.name || '';
    case 'goals': return `${d.name || ''} ${m(d.target)}`.trim();
    case 'receipts': return d.name || '';
    case 'holdings': return `${d.symbol || ''}${d.lots && d.lots.length ? ` · ${d.lots.reduce((t, l) => t + l.qty, 0)} shares` : ''}`;
    default: return '';
  }
}
function logActivity(user, bookId, method, coll, r, before) {
  if (ACT_SKIP.has(coll)) return;
  let action = '', doc = null;
  if (coll === 'restore') { action = 'restored a backup'; }
  else if (method === 'POST') { const row = r.body && r.body.id && db.prepare('SELECT json FROM docs WHERE id = ?').get(r.body.id); doc = row ? JSON.parse(row.json) : null; action = `added ${/^[aeiou]/.test(NOUN[coll] || '') ? 'an' : 'a'} ${NOUN[coll] || coll}`; }
  else if (method === 'DELETE') { doc = before ? JSON.parse(before.json) : null; action = `removed ${/^[aeiou]/.test(NOUN[coll] || '') ? 'an' : 'a'} ${NOUN[coll] || coll}`; }
  if (!action) return;
  db.prepare('INSERT INTO activity (at, username, book_id, action, coll, summary) VALUES (?, ?, ?, ?, ?, ?)').run(new Date().toISOString(), user, bookId, action, coll, E(String(describeDoc(coll, doc)).slice(0, 200)));
  db.prepare("DELETE FROM activity WHERE book_id = ? AND at < ?").run(bookId, new Date(Date.now() - 400 * 864e5).toISOString());
}

// ---------- weekly email digest (settings in <data>/digest.json; mail sent with the server owner's SMTP account) ----------
const DIGEST = require('./digest.js');
const DIGEST_FILE = () => path.join(DATA_DIR, 'digest.json');
const digestCfg = () => { try { return JSON.parse(fs.readFileSync(DIGEST_FILE(), 'utf8')) || {}; } catch { return {}; } };
const digestSave = (c) => privWrite(DIGEST_FILE(), c, true);
// The mail password is sealed with this computer's key, like bank credentials (older files kept it as plain text)
const smtpPass = (p) => (typeof p === 'string' ? p : (p && openObj(p)) || '');
const smtpOf = (c) => (c.smtp ? { ...c.smtp, pass: smtpPass(c.smtp.pass) } : c.smtp);
const ownerName = () => (db.prepare('SELECT username FROM users ORDER BY rowid LIMIT 1').get() || {}).username;
async function digestFor(username) {
  const parts = []; let total = '';
  for (const b of userBooks(username)) { const book = db.prepare('SELECT id, name, label FROM books WHERE id = ?').get(b.id); const d = DIGEST.buildDigest(book, await BOOKS.data(book.id)); if (!d.empty) parts.push(d); }
  if (!parts.length) return null;
  total = parts.map((p) => p.subject).join(' | ');
  return { subject: parts.length === 1 ? parts[0].subject : `Your week: ${total}`.slice(0, 180), text: parts.map((p) => p.text).join('\n\n'), html: parts.map((p) => p.html).join('<hr style="border:0;border-top:1px solid #e3e7eb;margin:22px 0">') + '<p style="font:12px sans-serif;color:#8a939d;margin-top:22px">Sent by your Larenest server. Turn it off under ⚙ Settings → Weekly email.</p>' };
}
async function sendDigest(username) {
  const c = digestCfg(), u = (c.users || {})[username];
  if (!c.smtp || !c.smtp.host) throw new Error('The server owner hasn’t set up email sending yet.');
  if (!u || !u.email) throw new Error('Add your email address first.');
  const d = await digestFor(username); if (!d) throw new Error('Nothing to report yet: import some transactions first.');
  await DIGEST.sendMail(smtpOf(c), { to: u.email, ...d });
  const c2 = digestCfg(); ((c2.users = c2.users || {})[username] = { ...(c2.users[username] || {}), lastSent: Date.now() }); digestSave(c2);
}
let digestBusy = false;
async function checkDigests() {
  if (digestBusy) return; digestBusy = true;
  try { const c = digestCfg(), now = new Date();
    for (const [name, u] of Object.entries(c.users || {})) {
      if (!u.on || !u.email || Number(u.day) !== now.getDay() || Number(u.hour) !== now.getHours()) continue;
      if (u.lastSent && Date.now() - u.lastSent < 6 * 864e5) continue;
      try { await sendDigest(name); } catch (e) { console.error(`Weekly email to ${name} failed: ${e.message}`); }
    } } finally { digestBusy = false; }
}
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,24}$/i;

// A browser names the page that sent a request in Origin: refuse one from another site (no header = not a browser page)
const badOrigin = (req) => { if (!req.headers.origin) return false; try { return new URL(req.headers.origin).host !== req.headers.host; } catch { return true; } };

async function api(req, res, url) {
  const parts = url.pathname.split('/').filter(Boolean); // ['api', ...]
  const ip = req.socket.remoteAddress;
  // Tailscale addresses are 100.64.0.0–100.127.255.255: note when another device last reached us that way (for the Host options checklist)
  { const m = /(?:^|:)100\.(\d+)\.\d+\.\d+$/.exec(ip || ''); if (m && +m[1] >= 64 && +m[1] <= 127 && !lanAddrs().includes(ip.replace(/^::ffff:/, ''))) TS_SEEN = Date.now(); }

  // ping: lets the desktop/phone connect screen confirm an address really is this app (no login, no data)
  if (parts[1] === 'ping') { res.setHeader('Access-Control-Allow-Origin', '*'); if (!CFG.serverId) { try { saveCfg({ serverId: crypto.randomBytes(9).toString('base64url') }); } catch {} } return send(res, 200, { app: 'larenest', ...(req.headers.origin ? {} : { version: require('./package.json').version }), id: CFG.serverId || '', name: os.hostname(), tls: SELFTLS ? { fp: SELFTLS.fp } : null, tsUrl: tsHttps().url }); }

  // encryption: status and unlock work without signing in (the password is the permission); everything else waits for unlock
  if (parts[1] === 'encryption' && (parts[2] === 'status' || parts[2] === 'unlock')) {
    if (parts[2] === 'status') return send(res, 200, encStatus());
    if (req.method !== 'POST') return send(res, 405, { error: 'Use POST' });
    if (badOrigin(req)) return send(res, 403, { error: 'Bad origin' });
    if (tooMany(ip, 'unlock')) return send(res, 429, { error: 'Too many attempts. Try again in 15 minutes.' });
    const b = await readJson(req);
    if (!encUnlock({ password: b.password ?? null, recovery: b.recovery ?? null })) { await noteFail(ip, 'unlock'); return send(res, 403, { error: 'Wrong password or recovery key.' }); }
    clearFail('unlock'); return send(res, 200, encStatus());
  }
  if (ENC_ON && !DEK) return send(res, 423, { error: 'The data on this server is encrypted and locked.', locked: true });

  if (parts[1] === 'login' && req.method === 'POST') {
    if (badOrigin(req)) return send(res, 403, { error: 'Bad origin' });
    const { username, password } = await readJson(req);
    const u = String(username || '').trim().toLowerCase();
    if (tooMany(ip, u && 'user:' + u)) return send(res, 429, { error: 'Too many attempts. Try again in 15 minutes.' });
    if (!u || !password || !checkPw(u, String(password))) { await noteFail(ip, u && 'user:' + u); return send(res, 401, { error: 'Wrong username or password.' }); }
    clearFail('user:' + u);
    return send(res, 200, { ok: true }, { 'Set-Cookie': cookie(req, newSession(u), SESSION_DAYS * 86400) });
  }
  if (parts[1] === 'logout' && req.method === 'POST') {
    const m = /(?:^|;\s*)hf_session=([^;]+)/.exec(req.headers.cookie || '');
    if (m) db.prepare('DELETE FROM sessions WHERE token IN (?, ?)').run(tokHash(m[1]), m[1]);
    return send(res, 200, { ok: true }, { 'Set-Cookie': cookie(req, '', 0) });
  }

  // Invite links: see what the invite gives, then choose a login and password (no sign-in needed; the link is the permission)
  if (parts[1] === 'join' && parts[2]) {
    const inv = inviteInfo(parts[2]);
    if (!inv) return send(res, 404, { error: 'This invite link has expired or was already used. Ask for a new one.' });
    if (req.method === 'GET') return send(res, 200, inv.view);
    if (req.method === 'POST') {
      if (badOrigin(req)) return send(res, 403, { error: 'Bad origin' });
      if (tooMany(ip)) return send(res, 429, { error: 'Too many attempts. Try again in 15 minutes.' });
      const b = await readJson(req), u = String(b.username || '').trim().toLowerCase();
      if (db.prepare('SELECT 1 FROM users WHERE username = ?').get(u)) return send(res, 400, { error: 'That login name is taken. Pick another.' });
      try {
        const ids = (inv.data.books || []).filter((x) => db.prepare('SELECT 1 FROM books WHERE id = ?').get(x.id)).map((x) => x.id + (x.role === 'view' ? ':view' : ''));
        if (inv.data.newBook) { const nb = createBook(inv.data.newBook.name, false); ids.unshift(nb.id); }
        addUser(u, String(b.password || ''), ids);
      } catch (e) { await noteFail(ip); return send(res, 400, { error: e.message }); }
      db.prepare('UPDATE invites SET used_by = ? WHERE token = ?').run(u, inv.row.token);
      return send(res, 200, { ok: true }, { 'Set-Cookie': cookie(req, newSession(u), SESSION_DAYS * 86400) });
    }
  }

  // Calendar link: calendar apps can't sign in, so the link's own random token is the permission (turned off or replaced in the app)
  if (parts[1] === 'cal' && parts[2] && (req.method === 'GET' || req.method === 'HEAD')) {
    const tok = String(parts[2]).replace(/\.ics$/i, ''), row = /^[\w-]{20,60}$/.test(tok) ? db.prepare('SELECT book_id, username, amounts, reminders FROM cal_feeds WHERE token = ?').get(tok) : null;
    if (!row || !canUse(row.username, row.book_id)) return send(res, 404, 'Not found', { 'Content-Type': 'text/plain' });
    const book = db.prepare('SELECT id, name, label FROM books WHERE id = ?').get(row.book_id);
    return send(res, 200, await calendarText(book, !!row.amounts, !!row.reminders), { 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': 'inline; filename="larenest-bills.ics"', 'Cache-Control': 'private, max-age=3600' });
  }

  const user = sessionUser(req);
  if (!user) return send(res, 401, { error: 'Not signed in' });
  // Writes must come from this site's own pages.
  if (req.method !== 'GET' && badOrigin(req)) return send(res, 403, { error: 'Bad origin' });

  if (parts[1] === 'encryption') { // turn on/off, change password, automatic unlock: server owner only
    const owner = ownerName();
    if (req.method === 'GET') return send(res, 200, { ...encStatus(), canEdit: user === owner, owner });
    if (user !== owner) return send(res, 403, { error: `Only ${owner} (who set up this server) can change encryption.` });
    const b = await readJson(req), sec = { password: b.password ?? null, recovery: b.recovery ?? null };
    if (parts[2] === 'enable') { const recovery = encEnable(String(b.newPassword || '')); return send(res, 200, { ...encStatus(), recovery }); }
    if (parts[2] === 'disable') { encDisable(sec); return send(res, 200, encStatus()); }
    if (parts[2] === 'password') { const recovery = encChange(sec, String(b.newPassword || ''), !!b.newRecovery); return send(res, 200, { ...encStatus(), recovery }); }
    if (parts[2] === 'auto') { encAuto(!!b.on); return send(res, 200, encStatus()); }
    if (parts[2] === 'lock') { if (encRec()) DEK = null; return send(res, 200, encStatus()); }
    if (parts[2] === 'purge-backups') { let n = 0; for (const f of plainBackups()) { try { fs.unlinkSync(f); n++; } catch {} } return send(res, 200, { ...encStatus(), removed: n }); }
    return send(res, 404, { error: 'Not found' });
  }
  if (parts[1] === 'dividends' && req.method === 'GET') {
    const syms = [...new Set(String(url.searchParams.get('s') || '').toUpperCase().split(',').map((x) => x.trim()).filter((x) => /^[A-Z0-9.\-^]{1,12}$/.test(x)))].slice(0, 40);
    return send(res, 200, { dividends: await MARKET.dividends(syms) });
  }
  if (parts[1] === 'history' && req.method === 'GET') {
    const syms = [...new Set(String(url.searchParams.get('s') || '').toUpperCase().split(',').map((x) => x.trim()).filter((x) => /^[A-Z0-9.\-^]{1,12}$/.test(x)))].slice(0, 30);
    return send(res, 200, { history: await MARKET.history(syms) });
  }
  if (parts[1] === 'quotes' && req.method === 'GET') {
    const syms = [...new Set(String(url.searchParams.get('s') || '').toUpperCase().split(',').map((x) => x.trim()).filter((x) => /^[A-Z0-9.\-^]{1,12}$/.test(x)))].slice(0, 60);
    return send(res, 200, { sources: MARKET.sources(), quotes: await MARKET.quotes(syms) });
  }
  if (parts[1] === 'keys' && parts[2] === 'test' && req.method === 'POST') { const b = await readJson(req); return send(res, 200, await MARKET.testKey(String(b.id || ''), String(b.key || ''))); }
  if (parts[1] === 'bankkeys') {
    // your own Plaid keys: only the server owner sees or changes them; the secrets themselves are never sent back
    const owner = ownerName(), k = bankKeys(), canEdit = user === owner;
    const show = () => ({ canEdit, owner, plaid: { clientId: k.plaid?.clientId ? '••••' + k.plaid.clientId.slice(-4) : '', env: k.plaid?.env || 'production', hasSecret: !!k.plaid?.secret } });
    if (req.method === 'GET') return send(res, 200, show());
    if (req.method !== 'POST') return send(res, 405, { error: 'Not allowed' });
    if (!canEdit) return send(res, 403, { error: `Only ${owner} (who set up this server) can change bank-sync keys.` });
    const b = await readJson(req);
    try {
      if (b.plaid) { const pl = { ...(k.plaid || {}) }, x = b.plaid;
        if (typeof x.clientId === 'string' && x.clientId.trim()) pl.clientId = x.clientId.trim().replace(/[^\w-]/g, '').slice(0, 80);
        if (typeof x.secret === 'string' && x.secret.trim()) pl.secret = x.secret.trim().replace(/[^\w-]/g, '').slice(0, 120);
        if (['sandbox', 'production'].includes(x.env)) pl.env = x.env;
        if (x.clear) delete k.plaid; else k.plaid = pl; }
    } catch (e) { return send(res, e.code || 400, { error: e.message }); }
    privWrite(BK_FILE, sealObj(k)); return send(res, 200, show());
  }
  if (parts[1] === 'keys') {
    // API keys page: which keys are set (never the keys themselves). Only the first account created (the server owner) can change them.
    const owner = (db.prepare('SELECT username FROM users ORDER BY rowid LIMIT 1').get() || {}).username;
    const file = path.join(DATA_DIR, 'api-keys.json'); let cur = {}; try { cur = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, '')) || {}; } catch {}
    if (req.method === 'GET') { const k = apiKeys(); return send(res, 200, { canEdit: user === owner, owner, state: k.state || '', set: Object.fromEntries(Object.entries(k).filter(([n]) => n !== 'state').map(([n, v]) => [n, v ? '••••' + String(v).slice(-4) : ''])), fromEnv: Object.fromEntries(Object.keys(k).map((n) => [n, !!process.env[n.toUpperCase() + '_KEY']])) }); }
    if (req.method === 'POST') {
      if (user !== owner) return send(res, 403, { error: `Only ${owner} (who set up this server) can change API keys.` });
      const body = await readJson(req); const allowed = ['finnhub', 'fmp', 'fred', 'bls', 'eia'];
      if (typeof body.state === 'string') { const v = body.state.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 2); if (v) cur.state = v; else delete cur.state; }
      for (const n of allowed) if (typeof body[n] === 'string') { const v = body[n].trim().replace(/[^\w\-.]/g, '').slice(0, 120); if (v) cur[n] = v; else delete cur[n]; }
      privWrite(file, cur, true); await MARKET.resetKeys();
      return send(res, 200, { ok: true });
    }
  }
  if (parts[1] === 'stock' && req.method === 'GET') {
    const sym = String(url.searchParams.get('s') || '').toUpperCase().replace(/[^A-Z0-9.\-^]/g, '').slice(0, 12);
    if (!sym) return send(res, 400, { error: 'symbol?' });
    return send(res, 200, await MARKET.stock(sym));
  }
  if (parts[1] === 'screener' && req.method === 'GET') { const sp = url.searchParams; return send(res, 200, await MARKET.screener({ sector: String(sp.get('sector') || '').slice(0, 40), cap: Number(sp.get('cap')) || 0, yield: Number(sp.get('yield')) || 0, maxPrice: Number(sp.get('maxPrice')) || 0 })); }
  if (parts[1] === 'econ' && req.method === 'GET') return send(res, 200, await MARKET.econ(url.searchParams.get('refresh') === '1'));
  if (parts[1] === 'vehicle' && req.method === 'GET') { try { return send(res, 200, await MARKET.vehicle(url.searchParams.get('vin'))); } catch (e) { return send(res, 502, { error: 'Couldn’t reach NHTSA: ' + e.message }); } }
  if (parts[1] === 'markets' && req.method === 'GET') {
    const m = await MARKET.markets(url.searchParams.get('refresh') === '1'), open = MARKET.marketOpen();
    return send(res, 200, { ...m, hist: undefined, open, nextRefresh: open ? m.at + 3600e3 : null });
  }
  if (parts[1] === 'digest') {
    const owner = ownerName(), c = digestCfg(); c.users = c.users || {};
    if (req.method === 'GET' && !parts[2]) { const sm = c.smtp || {}; return send(res, 200, { canEditSmtp: user === owner, owner, smtp: { host: sm.host || '', port: sm.port || 587, user: sm.user || '', from: sm.from || '', passSet: !!sm.pass }, me: { email: '', on: false, day: 1, hour: 7, ...(c.users[user] || {}) } }); }
    if (req.method === 'POST' && parts[2] === 'test') { try { await sendDigest(user); return send(res, 200, { ok: true }); } catch (e) { return send(res, 400, { error: e.message }); } }
    if (req.method === 'POST' && !parts[2]) {
      const b = await readJson(req);
      if (b.smtp) { if (user !== owner) return send(res, 403, { error: `Only ${owner} (who set up this server) can change the email account.` });
        const old = c.smtp || {}, sm = b.smtp; c.smtp = { host: String(sm.host || '').trim().slice(0, 120), port: Math.max(1, Math.min(65535, Number(sm.port) || 587)), user: String(sm.user || '').trim().slice(0, 120), from: String(sm.from || '').trim().slice(0, 120), pass: typeof sm.pass === 'string' && sm.pass ? sealObj(sm.pass.slice(0, 200)) : old.pass ? (typeof old.pass === 'string' ? sealObj(old.pass) : old.pass) : '' }; }
      if (b.me) { const m = b.me, email = String(m.email || '').trim(); if (email && !EMAIL_RE.test(email)) return send(res, 400, { error: 'That email address doesn’t look right.' });
        c.users[user] = { ...(c.users[user] || {}), email, on: !!m.on && !!email, day: Math.max(0, Math.min(6, Number(m.day) || 0)), hour: Math.max(0, Math.min(23, Number(m.hour) || 0)) }; }
      digestSave(c); return send(res, 200, { ok: true });
    }
  }
  // Delete your own login (App Store rule: an account made in the app can be deleted in the app). Budgets stay: they belong to the household.
  if (parts[1] === 'delete-login' && req.method === 'POST') {
    const b = await readJson(req);
    if (!checkPw(user, String(b.password || ''))) return send(res, 403, { error: 'That password isn’t right.' });
    if (user === ownerName()) return send(res, 400, { error: 'This is the login that set up the server, so it can’t be deleted here. To remove everything, uninstall Larenest from that computer and delete its data folder.' });
    db.prepare('DELETE FROM users WHERE username = ?').run(user); // members and sessions go with it
    try { db.prepare('UPDATE invites SET created_by = NULL WHERE created_by = ?').run(user); } catch {}
    console.log(`Login ${user} was deleted by its owner.`);
    return send(res, 200, { ok: true }, { 'Set-Cookie': cookie(req, '', 0) });
  }
  if (parts[1] === 'me' && req.method === 'GET') return send(res, 200, { username: user, books: userBooks(user) });
  // Backup health: what's kept where, and the last time a copy was checked. Folder paths only for the owner.
  if (parts[1] === 'backup-health') {
    const isOwner = user === ownerName();
    if (req.method === 'POST' && parts[2] === 'check') { if (!isOwner) return send(res, 403, { error: `Only ${ownerName()} (who set up this server) can check the server's backup files.` }); return send(res, 200, backupHealth(true, isOwner)); }
    if (req.method === 'GET') return send(res, 200, backupHealth(false, isOwner));
  }
  // addresses other devices can use (for the "Connect a phone" QR code); empty when the server only listens on this computer
  // The server owner manages other logins from Settings: set a new password, or remove the login
  if (parts[1] === 'logins') {
    const owner = ownerName();
    if (user !== owner) return send(res, 403, { error: `Only ${owner} (who set up this server) can manage logins.` });
    const name = parts[2] ? decodeURIComponent(parts[2]).toLowerCase() : '';
    if (req.method === 'GET' && !name) {
      const bk = new Map(db.prepare('SELECT id, name FROM books').all().map((b) => [b.id, b.name]));
      return send(res, 200, { owner, logins: db.prepare('SELECT username, created FROM users ORDER BY username').all().filter((u) => u.username !== owner).map((u) => ({ name: u.username, created: u.created,
        books: db.prepare('SELECT book_id, role FROM members WHERE username = ?').all(u.username).map((m) => ({ name: bk.get(m.book_id) || m.book_id, role: m.role })) })) });
    }
    if (!name || name === owner) return send(res, 400, { error: 'Choose another login. Your own password is changed on the host computer.' });
    if (!db.prepare('SELECT 1 FROM users WHERE username = ?').get(name)) return send(res, 404, { error: 'There’s no login called ' + name + '.' });
    if (req.method === 'POST' && parts[3] === 'password') { const b = await readJson(req); try { resetPassword(name, String(b.password || '')); } catch (e) { return send(res, 400, { error: e.message }); } console.log(`${user} set a new password for ${name}.`); return send(res, 200, { ok: true }); }
    if (req.method === 'DELETE') { db.prepare('DELETE FROM users WHERE username = ?').run(name); try { db.prepare('UPDATE invites SET created_by = NULL WHERE created_by = ?').run(name); } catch {} console.log(`${user} removed the login ${name}.`); return send(res, 200, { ok: true }); }
    return send(res, 404, { error: 'Not found' });
  }
  if (parts[1] === 'invites') {
    if (user !== ownerName()) return send(res, 403, { error: `Only ${ownerName()} (who set up this server) can invite people.` });
    if (req.method === 'GET') { const names = new Map(db.prepare('SELECT id, name FROM books').all().map((b) => [b.id, b.name]));
      return send(res, 200, { books: [...names].map(([id, name]) => ({ id, name })), pending: db.prepare('SELECT token, data, expires FROM invites WHERE used_by IS NULL AND expires > ? ORDER BY created DESC').all(Date.now()).map((r) => { let d = {}; try { d = JSON.parse(r.data); } catch {} return { token: r.token, name: d.name || '', expires: r.expires }; }) }); }
    if (req.method === 'DELETE' && parts[2]) { db.prepare('DELETE FROM invites WHERE token = ? AND used_by IS NULL').run(parts[2]); return send(res, 200, { ok: true }); }
    if (req.method === 'POST') {
      const b = await readJson(req), all = new Set(db.prepare('SELECT id FROM books').all().map((x) => x.id));
      const books = (Array.isArray(b.books) ? b.books : []).filter((x) => x && all.has(String(x.id))).map((x) => ({ id: String(x.id), role: x.role === 'view' ? 'view' : 'edit' }));
      const newBook = b.newBook && String(b.newBook.name || '').trim() ? { name: String(b.newBook.name).trim().slice(0, 40) } : null;
      if (!books.length && !newBook) return send(res, 400, { error: 'Choose at least one dashboard for them, or give them a new one of their own.' });
      const token = crypto.randomBytes(18).toString('base64url'), days = Math.min(Math.max(Number(b.days) || 7, 1), 30);
      db.prepare('INSERT INTO invites (token, data, created_by, created, expires, used_by) VALUES (?, ?, ?, ?, ?, NULL)').run(token, JSON.stringify({ name: String(b.name || '').slice(0, 40), books, newBook }), user, new Date().toISOString(), Date.now() + days * 864e5);
      return send(res, 200, { token, expires: Date.now() + days * 864e5 });
    }
  }
  if (parts[1] === 'connect-info' && req.method === 'GET') return send(res, 200, { addrs: RUN && RUN.host !== '127.0.0.1' ? lanAddrs().map((a) => `${SELFTLS ? 'https' : 'http'}://${a}:${RUN.port}`) : [], fp: SELFTLS ? SELFTLS.fp : '', ts: tsHttps(), hostOnly: !RUN || RUN.host === '127.0.0.1' });

  if (parts[1] === 'books' && parts[2]) {
    const bookId = parts[2];
    if (!canUse(user, bookId)) return send(res, 403, { error: 'No access to this budget' });
    const book = db.prepare('SELECT id, name, label FROM books WHERE id = ?').get(bookId);
    let body; const getBody = async (max) => (body !== undefined ? body : (body = await readJson(req, max))); // read once, so a check below can look first
    if (parts[3] === 'activity' && req.method === 'GET') return send(res, 200, db.prepare('SELECT at, username, action, coll, summary FROM activity WHERE book_id = ? ORDER BY at DESC LIMIT 300').all(bookId));
    const writing = req.method !== 'GET';
    if (writing && roleOf(user, bookId) === 'view' && parts[3] !== 'shares' && parts[3] !== 'calfeed') return send(res, 403, { error: 'This login can view this dashboard but not change it.' });
    // A view-only login may still share balances from its own dashboard into this one (owners decide where they count, or
    // hide them, in Shared with this dashboard). It can only add or remove entries that come from a dashboard it can edit.
    if (writing && parts[3] === 'shares' && roleOf(user, bookId) === 'view') {
      const mine = (src) => !!src && roleOf(user, String(src)) !== undefined && roleOf(user, String(src)) !== 'view';
      const have = () => BOOKS_STORE.listDocs(bookId, 'shares').map((r) => { try { return { id: r.id, ...JSON.parse(r.json) }; } catch { return { id: r.id }; } });
      if (req.method === 'POST' && !parts[4]) {
        const b = await getBody(); if (!b || !mine(b.src)) return send(res, 403, { error: 'This login can only share balances from a dashboard it can edit.' });
        if (have().filter((d) => d.src === String(b.src)).length >= 100) return send(res, 400, { error: 'Too many shared balances from that dashboard.' });
      } else if (req.method === 'DELETE' && parts[4]) {
        const d = have().find((x) => x.id === parts[4]); if (d && !mine(d.src)) return send(res, 403, { error: 'This login can view this dashboard but not change it.' });
      } else return send(res, 403, { error: 'This login can view this dashboard but not change it.' });
    }
    if (parts[3] === 'plaid') { const r = await BANKSYNC[parts[3]].engine.handle(req.method, parts.slice(4), bookId, getBody); return send(res, r.status, r.body); }
    if (parts[3] === 'simplefin') { const r = await SIMPLEFIN.handle(req.method, parts.slice(4), bookId, getBody); return send(res, r.status, r.body); }
    if (parts[3] === 'calfeed') {
      // this login's calendar link for this dashboard: GET shows it, POST makes a new one (the old link stops working), DELETE turns it off
      if (req.method === 'GET') { const f = calFeedOf(user, bookId); return send(res, 200, f ? { on: true, token: f.token, amounts: !!f.amounts, reminders: !!f.reminders, created: f.created } : { on: false }); }
      if (req.method === 'POST') { const b = await getBody();
        if (b.keep === true) { // change "show amounts" / reminders for the existing link, keeping its address
          const f = calFeedOf(user, bookId); if (!f) return send(res, 404, { error: 'There is no calendar link to change.' });
          const am = typeof b.amounts === 'boolean' ? (b.amounts ? 1 : 0) : (f.amounts ? 1 : 0), rm = typeof b.reminders === 'boolean' ? (b.reminders ? 1 : 0) : (f.reminders ? 1 : 0);
          db.prepare('UPDATE cal_feeds SET amounts = ?, reminders = ? WHERE token = ?').run(am, rm, f.token);
          return send(res, 200, { on: true, token: f.token, amounts: !!am, reminders: !!rm, created: f.created }); }
        const token = crypto.randomBytes(24).toString('base64url'), amounts = b.amounts === false ? 0 : 1, reminders = b.reminders === true ? 1 : 0;
        db.prepare('DELETE FROM cal_feeds WHERE username = ? AND book_id = ?').run(user, bookId);
        db.prepare('INSERT INTO cal_feeds (token, book_id, username, amounts, reminders, created) VALUES (?, ?, ?, ?, ?, ?)').run(token, bookId, user, amounts, reminders, new Date().toISOString());
        return send(res, 200, { on: true, token, amounts: !!amounts, reminders: !!reminders }); }
      if (req.method === 'DELETE') { db.prepare('DELETE FROM cal_feeds WHERE username = ? AND book_id = ?').run(user, bookId); return send(res, 200, { on: false }); }
    }
    if (parts[3] === 'widgets' && req.method === 'GET') {
      // the phone's home-screen widgets: same numbers as the dashboard, computed here so a widget can refresh without the app open
      try { return send(res, 200, await widgetSummary(book, url.searchParams)); } catch (e) { return send(res, 500, { error: 'Couldn’t build the widget summary: ' + e.message }); }
    }
    const before = req.method === 'DELETE' && parts[4] ? db.prepare('SELECT json FROM docs WHERE id = ? AND book_id = ?').get(parts[4], bookId) : null;
    let r; try { r = await BOOKS.handle(req.method, parts.slice(3), book, getBody, user); } catch (e) { if (e.code >= 400 && e.code < 500) return send(res, e.code, { error: e.message }); throw e; }
    if (writing && r.status < 300) { try { logActivity(user, bookId, req.method, parts[3], r, before); } catch {} }
    if (r.headers && r.headers.file) return send(res, 200, Buffer.from(r.body.data, 'base64'), { 'Content-Type': r.body.mime, 'Cache-Control': 'private, max-age=86400' });
    if (r.headers && r.headers.download) return send(res, r.status, JSON.stringify(r.body, null, 1), { 'Content-Type': 'application/json', 'Content-Disposition': `attachment; filename="${r.headers.download}"` });
    return send(res, r.status, r.body);
  }
  return send(res, 404, { error: 'Not found' });
}

// ---------- backups: one copy a day, keep the last 30 ----------
// A backup must never carry live credentials: anyone holding the file could
// sign in with a copied session token, redeem a copied invite, or impersonate
// the server with its TLS private key. So every backup is scrubbed before it
// is kept or copied anywhere: sessions, invite tokens, and the tls_self key
// are deleted, then the file is VACUUMed so the deleted rows are gone from
// the bytes, not just marked free. Logins stay, so a restore is still usable;
// restoring signs everyone out once and phones re-pair to the new certificate.
function scrubBackupFile(file) {
  let c;
  try {
    c = new DatabaseSync(file);
    const has = new Set(c.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((r) => r.name));
    c.exec('BEGIN');
    try {
      if (has.has('sessions')) c.exec('DELETE FROM sessions');
      if (has.has('invites')) c.exec('DELETE FROM invites');
      if (has.has('tls_self')) c.exec('DELETE FROM tls_self');
      c.exec('COMMIT');
    } catch (e) { try { c.exec('ROLLBACK'); } catch {} throw e; }
    c.exec('VACUUM');
  } finally { try { c && c.close(); } catch {} }
}
function backup() {
  const stem = path.join(BACKUP_DIR, `finance-${new Date().toISOString().replace(/[:T]/g, '-').slice(0, 16)}`);
  let file = stem + '.db';
  for (let i = 2; fs.existsSync(file); i++) file = `${stem}-${i}.db`;
  db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
  try { scrubBackupFile(file); } catch (e) { try { fs.unlinkSync(file); } catch {} throw e; } // fail closed: no unscrubbed backup is kept
  try { fs.chmodSync(file, 0o600); } catch {}
  const all = fs.readdirSync(BACKUP_DIR).filter((f) => /^finance-.*\.db$/.test(f)).sort();
  for (const f of all.slice(0, Math.max(0, all.length - 30))) fs.unlinkSync(path.join(BACKUP_DIR, f));
  cloudCopy(file);
  return file;
}
// Optional: also keep backups in a cloud-synced folder (OneDrive, iCloud Drive, Google Drive, Dropbox…), so a copy
// leaves this computer without any service of ours. Keeps the newest 14 there. Copies are the scrubbed backup
// files (no sessions, invites, or TLS key), but the financial contents are readable unless encryption at rest is on.
const cloudTarget = () => (CFG.cloudDir ? path.join(CFG.cloudDir, 'Larenest backups') : '');
// With "encrypt cloud copies" on, each copy there is sealed with its own backup key (core/crypt.js sealBackup) as
// finance-….lnbak, openable on any computer with the backup password or recovery key. This is separate from
// encrypting the data folder: the copies on this computer stay as they are.
const CLOUD_RE = /^finance-.*\.(db|lnbak)$/;
function cloudCopy(file) {
  const dir = cloudTarget(); if (!dir) return null;
  try {
    if (!fs.existsSync(CFG.cloudDir)) throw new Error('The cloud folder isn\u2019t there any more. Is that app still installed and signed in?');
    fs.mkdirSync(dir, { recursive: true });
    let out = path.join(dir, path.basename(file));
    if (CFG.cloudEnc && CFG.cloudEnc.key) {
      out = out.replace(/\.db$/, '.lnbak');
      const tmp = out + '.part'; fs.writeFileSync(tmp, CRYPT.sealBackup(Buffer.from(CFG.cloudEnc.key, 'base64'), CFG.cloudEnc.hdr, fs.readFileSync(file))); fs.renameSync(tmp, out);
    } else fs.copyFileSync(file, out);
    const all = fs.readdirSync(dir).filter((f) => CLOUD_RE.test(f)).sort();
    for (const f of all.slice(0, Math.max(0, all.length - 14))) { try { fs.unlinkSync(path.join(dir, f)); } catch {} }
    saveCfg({ cloudLast: new Date().toISOString(), cloudError: '' }); return out;
  } catch (e) { try { saveCfg({ cloudError: e.message }); } catch {} return null; }
}
// Turn encryption of the cloud copies on (password, 8+ characters; returns a recovery key to write down), change its
// password (keeps the same recovery key), or turn it off. Turning it on removes the readable copies already in the cloud folder
// (only Larenest's own finance-*.db files in its "Larenest backups" folder) and writes an encrypted one straight away.
function setCloudEncryption(o) {
  o = o || {};
  if (o.off) { saveCfg({ cloudEnc: undefined }); return cloudInfo(); }
  if (!pwOk(o.password)) throw new Error('Use a backup password of at least 8 characters.');
  if (CFG.cloudEnc && CFG.cloudEnc.key) { // change the password, keep the key and the recovery key
    const bek = Buffer.from(CFG.cloudEnc.key, 'base64'); saveCfg({ cloudEnc: { key: CFG.cloudEnc.key, hdr: CRYPT.wrapAll(bek, o.password, null, CFG.cloudEnc.hdr) } }); return { ...cloudInfo(), recovery: null };
  }
  const bek = CRYPT.newDek(), recovery = CRYPT.newRecoveryKey();
  saveCfg({ cloudEnc: { key: bek.toString('base64'), hdr: CRYPT.wrapAll(bek, o.password, recovery) } });
  const dir = cloudTarget(); let removed = 0;
  if (dir && fs.existsSync(dir)) {
    const latest = fs.readdirSync(BACKUP_DIR).filter((f) => /^finance-.*\.db$/.test(f)).sort().pop(); if (latest) { const f = path.join(BACKUP_DIR, latest); try { scrubBackupFile(f); } catch {} cloudCopy(f); } else backup();
    for (const f of fs.readdirSync(dir).filter((f) => /^finance-.*\.db$/.test(f))) { try { fs.unlinkSync(path.join(dir, f)); removed++; } catch {} }
  }
  return { ...cloudInfo(), recovery, removed };
}
function setCloudDir(dir) {
  dir = dir ? String(dir) : '';
  if (dir && !fs.existsSync(dir)) throw new Error('That folder doesn\u2019t exist.');
  saveCfg({ cloudDir: dir, cloudError: '' });
  if (dir) { const latest = fs.readdirSync(BACKUP_DIR).filter((f) => /^finance-.*\.db$/.test(f)).sort().pop(); if (latest) { const f = path.join(BACKUP_DIR, latest); try { scrubBackupFile(f); cloudCopy(f); } catch (e) { try { saveCfg({ cloudError: 'That backup could not be made safe to copy: ' + e.message }); } catch {} } } else backup(); }
  return cloudInfo();
}
// Open the newest backup copy read-only and make sure it's a whole, readable database (PRAGMA integrity_check),
// then count what's in it. A copy in the cloud folder only proves the file was written there, not that the
// provider uploaded it, so that's reported separately.
function checkBackupFile(file) {
  let c; try { c = new DatabaseSync(file, { readOnly: true });
    const ic = c.prepare('PRAGMA integrity_check').get(); const ok = ic && Object.values(ic)[0] === 'ok';
    const docs = c.prepare('SELECT COUNT(*) n FROM docs').get().n, files = c.prepare('SELECT COUNT(*) n FROM files').get().n, books = c.prepare('SELECT COUNT(*) n FROM books').get().n;
    return { ok, detail: ok ? '' : String(Object.values(ic || {})[0] || 'integrity check failed').slice(0, 200), docs, files, books };
  } catch (e) { return { ok: false, detail: e.message.slice(0, 200) }; } finally { try { c && c.close(); } catch {} }
}
function backupHealth(runCheck, showPaths) {
  const list = (() => { try { return fs.readdirSync(BACKUP_DIR).filter((f) => /^finance-.*\.db$/.test(f)).sort(); } catch { return []; } })();
  const latest = list.length ? list[list.length - 1] : '', lf = latest ? path.join(BACKUP_DIR, latest) : '';
  const st = lf ? fs.statSync(lf) : null;
  if (runCheck && lf) { const r = checkBackupFile(lf); saveCfg({ backupCheck: { at: new Date().toISOString(), file: latest, ...r } }); }
  const cl = cloudInfo();
  return { kind: 'server', count: list.length, keep: 30, latest: latest ? { name: latest, at: st.mtime.toISOString(), bytes: st.size } : null, photos: true,
    folder: showPaths ? BACKUP_DIR : '', cloud: { on: !!cl.dir, encrypted: cl.encrypted, folder: showPaths ? cl.target : '', lastCopy: cl.last, error: cl.error, note: 'A copy written to the cloud folder shows the file got there. Whether the provider has uploaded it is up to its app.' },
    check: CFG.backupCheck || null, canCheck: showPaths };
}
const cloudInfo = () => ({ dir: CFG.cloudDir || '', target: cloudTarget(), last: CFG.cloudLast || '', error: CFG.cloudError || '', encrypted: !!(CFG.cloudEnc && CFG.cloudEnc.key) });

let SERVER = null, BTIMER = null, DTIMER = null, RUN = null, TS_SEEN = 0;
// The addresses other devices use to reach this server. Inside Docker (bridge network) the container only sees its own
// internal address, so LARENEST_ADDRESSES (e.g. "192.168.1.20,nas.local") says what to show in QR codes and links.
const lanAddrs = () => { const o = String(process.env.LARENEST_ADDRESSES || '').split(',').map((x) => x.trim()).filter((x) => /^[\w.:-]{1,253}$/.test(x));
  return o.length ? o : Object.values(os.networkInterfaces()).flat().filter((n) => n && n.family === 'IPv4' && !n.internal).map((n) => n.address); };
// start({ mode, port, quiet }) → Promise<info>. Used by `node server.js` and by the desktop app (require('./server.js')).
function start(opts = {}) {
  if (SERVER) return Promise.resolve(info());
  let port = opts.port === 0 ? 0 : Number(opts.port || PORT);
  const mode = opts.mode || CFG.mode, host = opts.host || (process.env.HOST && !opts.mode ? process.env.HOST : mode === 'local' ? '127.0.0.1' : '0.0.0.0'), log = opts.quiet ? () => {} : console.log;
  let nUsers = 0; try { nUsers = db.prepare('SELECT COUNT(*) n FROM users').get().n; } catch (e) { if (/readonly/i.test(e.message)) return Promise.reject(new Error(WRITE_HELP)); throw e; }
  if (nUsers === 0) {
    // headless first run (Docker, a Linux service): the first login can come from the environment
    const fu = String(process.env.LARENEST_ADMIN_USER || '').trim(), fp = String(process.env.LARENEST_ADMIN_PASSWORD || '');
    if (fu && fp) { try { addUser(fu, fp, db.prepare('SELECT id FROM books').all().map((b) => b.id)); nUsers = 1; log(`Created the first login, ${fu.toLowerCase()}, with access to every budget. You can remove LARENEST_ADMIN_PASSWORD now.`); } catch (e) { log('Couldn’t create the first login: ' + e.message); } }
    if (!nUsers) log('\nNo logins yet. Create the first one (it can see every budget), then sign in:\n  node server.js add-user alex personal,shared\n(In Docker: docker exec -it larenest node server.js add-user alex personal,shared)\n');
  }
  const handler = async (req, res) => {
    try {
      const url = new URL(req.url, 'http://x');
      if (SELFTLS && !isHttps(req) && !isLoopback(req) && !allowHttp() && url.pathname !== '/api/ping') {
        const to = `https://${String(req.headers.host || '').replace(/[^\w.:\[\]-]/g, '')}${req.url}`;
        if (url.pathname.startsWith('/api/')) return send(res, 403, { error: 'This server only accepts encrypted connections from other devices. Open the https:// address instead.', https: to });
        // pages: go to the encrypted address, bringing this device's own settings along (they're kept per address by the browser)
        if (req.method !== 'GET' || !/\.html$|\/$/.test(url.pathname)) { res.writeHead(307, { Location: to, 'Cache-Control': 'no-store' }); return res.end(); }
        const body = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Larenest</title><p style="font-family:sans-serif">Opening the secure address…</p><script>(function(){var to=${JSON.stringify(to).replace(/</g, '\\u003c')};try{var o={};for(var i=0;i<localStorage.length;i++){var k=localStorage.key(i);if(/^fd-/.test(k)&&k!=='fd-lock')o[k]=localStorage.getItem(k);}if(Object.keys(o).length){to=to.split('#')[0]+'#fdcarry='+btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/\\+/g,'-').replace(/\\//g,'_').replace(/=+$/,'');}}catch(e){}location.replace(to);})();</script><noscript><a href="${to.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')}">Continue to the secure address</a></noscript>`;
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'" }); return res.end(body);
      }
      if (url.pathname.startsWith('/api/')) return await api(req, res, url);
      if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed');
      return serveStatic(req, res, url.pathname);
    } catch (e) {
      const ro = /readonly database|SQLITE_READONLY|attempt to write/i.test(String(e && e.message));
      if (ro) console.error(WRITE_HELP);
      if (!res.headersSent) send(res, ro ? 503 : e.code >= 400 && e.code < 600 ? e.code : 500, { error: ro ? WRITE_HELP : e.code ? e.message : 'Server error' });
      if (!e.code) console.error(e);
    }
  };
  const server = http.createServer(handler);
  // HTTPS on the same port: the first byte of each connection says which (TLS starts with 0x16), so old http:// links keep working
  let hs = null;
  try {
    // kept in the database too, so a restart on the same install keeps the same certificate and paired phones keep working.
    // Backups deliberately exclude this key (see scrubBackupFile), so a restore makes a fresh certificate and phones re-pair once.
    const row = db.prepare('SELECT cert, key FROM tls_self WHERE id = 1').get();
    if (row) SELFTLS = { cert: row.cert, key: row.key, fp: TLS.fingerprint(TLS.derOf(row.cert)) };
    else { SELFTLS = TLS.loadOrMake(path.join(DATA_DIR, 'tls'), lanAddrs()); try { db.prepare('INSERT OR REPLACE INTO tls_self (id, cert, key) VALUES (1, ?, ?)').run(SELFTLS.cert, SELFTLS.key); } catch (e) {} }
    const selfCtx = require('node:tls').createSecureContext({ cert: SELFTLS.cert, key: SELFTLS.key });
    hs = https.createServer({ cert: SELFTLS.cert, key: SELFTLS.key, SNICallback: (name, cb) => cb(null, TSCTX && TSTLS && name === TSTLS.name ? TSCTX : selfCtx) }, handler);
  } catch (e) { SELFTLS = null; console.error('HTTPS is off (couldn’t make this computer’s certificate):', e.message); }
  const front = net.createServer((sock) => {
    sock.setTimeout(30000, () => sock.destroy()); // a connection that never sends anything is closed after 30 seconds
    sock.once('data', (b) => { sock.setTimeout(0); sock.pause(); sock.unshift(b); (hs && b[0] === 0x16 ? hs : server).emit('connection', sock); process.nextTick(() => sock.resume()); });
    sock.on('error', () => {});
  });
  FRONT = front; HTTPS = hs;
  const ready = new Promise((resolve, reject) => {
    front.once('error', (e) => { SERVER = null; FRONT = null; reject(e.code === 'EADDRINUSE' ? Object.assign(new Error(`Port ${port} is already in use. Close the other program or pick another port.`), { code: 'EADDRINUSE' }) : e); });
    front.listen(port, host, () => {
      port = front.address().port; // the real port when 0 was asked for
      if (host !== '127.0.0.1') { tsCertCheck(); if (!TSTIMER) { TSTIMER = setInterval(tsCertCheck, 12 * 3600e3); if (TSTIMER.unref) TSTIMER.unref(); } }
      RUN = { mode, port, host, since: Date.now() };
      log(`Larenest is running on http://localhost:${port}`);
      if (host !== '127.0.0.1') for (const a of lanAddrs()) log(`  on your network: ${SELFTLS ? 'https' : 'http'}://${a}:${port}`);
      if (SELFTLS && host !== '127.0.0.1') log(`  certificate fingerprint (the apps check this; it’s in the QR code): ${SELFTLS.fp.match(/.{4}/g).join(' ')}`);
      else log('  local only: other devices cannot connect (node server.js mode host to change)');
      resolve(info());
    });
  });
  SERVER = server;
  try { db.prepare('DELETE FROM sessions WHERE expires < ?').run(Date.now()); } catch {}
  // after an update (a new version starting for the first time), make a backup straight away
  try { const ver = require('./package.json').version; if (CFG.lastVersion !== ver) { if (CFG.lastVersion) backup(); saveCfg({ lastVersion: ver }); } } catch (e) { console.error('Update backup skipped:', e.code || e.message); }
  try { const last = fs.readdirSync(BACKUP_DIR).filter((f) => f.endsWith('.db')).sort().pop();
    if (!last || Date.now() - fs.statSync(path.join(BACKUP_DIR, last)).mtimeMs > 864e5) backup(); } catch (e) { console.error('Backup skipped:', e.code || e.message); }
  if (!BTIMER) BTIMER = setInterval(() => { if (ENC_ON && !DEK) return; try { backup(); } catch (e) { console.error('Backup failed', e); } }, 864e5);
  if (!DTIMER) { DTIMER = setInterval(() => { if (ENC_ON && !DEK) return; checkDigests().catch(() => {}); sfSyncAll(); }, 15 * 60e3); setTimeout(() => { if (!(ENC_ON && !DEK)) sfSyncAll(); }, 60e3).unref?.(); if (DTIMER.unref) DTIMER.unref(); }
  return ready;
}

// Tailscale's free certificate for this computer's *.ts.net name (browsers trust it), checked at start and twice a day
let FRONT = null, HTTPS = null, SELFTLS = null, TSTLS = null, TSCTX = null, TSTIMER = null;
async function tsCertCheck() {
  try { const r = await TLS.tailscaleCert(path.join(DATA_DIR, 'tls')); TSTLS = r;
    TSCTX = r.state === 'ok' ? require('node:tls').createSecureContext({ cert: r.cert, key: r.key }) : null; } catch (e) { TSTLS = { state: 'error', message: e.message }; TSCTX = null; }
}
const tsHttps = () => (TSTLS ? { state: TSTLS.state, message: TSTLS.message || '', url: TSTLS.state === 'ok' && RUN ? `https://${TSTLS.name}:${RUN.port}` : '' } : { state: 'checking', message: '', url: '' });
// stop() → Promise. Closes open connections so the port frees right away (tray "Stop hosting").
function stop() {
  if (!SERVER) return Promise.resolve();
  const s = SERVER, f = FRONT, h = HTTPS; SERVER = null; FRONT = null; HTTPS = null; RUN = null; if (h && h.closeAllConnections) h.closeAllConnections(); if (BTIMER) { clearInterval(BTIMER); BTIMER = null; } if (DTIMER) { clearInterval(DTIMER); DTIMER = null; }
  return new Promise((r) => { if (f) f.close(() => r()); else r(); if (s.closeAllConnections) s.closeAllConnections(); });
}
// info(): what the tray/settings screen shows.
function info() {
  const lan = RUN && RUN.host !== '127.0.0.1' ? lanAddrs() : [];
  return { running: !!RUN, mode: RUN ? RUN.mode : CFG.mode, port: RUN ? RUN.port : PORT, url: RUN ? `http://localhost:${RUN.port}` : '', lan: lan.map((a) => `${SELFTLS ? 'https' : 'http'}://${a}:${RUN.port}`), dataDir: DATA_DIR, tsSeen: TS_SEEN, writable: DB_WRITABLE, writeHelp: DB_WRITABLE ? '' : WRITE_HELP, users: (() => { try { return db.prepare('SELECT COUNT(*) n FROM users').get().n; } catch { return 0; } })(), since: RUN ? RUN.since : null, allowHttp: allowHttp(), tlsFp: SELFTLS ? SELFTLS.fp : '', tsHttps: tsHttps() };
}
// setMode('local'|'host'): saves it and restarts if running, so the change takes effect immediately.
async function setMode(mode, port) {
  if (!['local', 'host'].includes(mode)) throw new Error('mode must be local or host');
  saveCfg({ mode, ...(port ? { port: Number(port) } : {}) });
  if (SERVER) { const was = RUN && RUN.port; await stop(); return start({ mode, port: port || was || CFG.port, quiet: true }); }
  return info();
}
// addUser(name, password, books): first-run setup screen in the apps (same rules as the add-user command).
// A new dashboard (also used by "Invite someone" when the invite includes a dashboard of their own).
function createBook(name, shared) {
  const nm = String(name || '').trim().slice(0, 40); if (!nm) throw new Error('Give the dashboard a name.');
  let base = nm.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 20) || 'book', id = base, n = 2;
  if (base.length < 2) id = base = 'book';
  while (db.prepare('SELECT 1 FROM books WHERE id = ?').get(id)) id = `${base.slice(0, 20)}-${n++}`;
  const sort = db.prepare('SELECT COALESCE(MAX(sort), -1) + 1 n FROM books').get().n;
  db.prepare('INSERT INTO books (id, name, label, sort) VALUES (?, ?, ?, ?)').run(id, nm, shared ? 'Shared' : 'Personal', sort);
  for (const ds of ['sheet_history', 'sheet_balances', 'sheet_budgets']) db.prepare('INSERT INTO seed (book_id, dataset, json) VALUES (?, ?, ?)').run(id, ds, E('[]'));
  return { id, name: nm };
}
// "Invite someone": a one-time link (good for 7 days) that lets a new person choose their own login and password.
function inviteInfo(token) {
  const r = db.prepare('SELECT * FROM invites WHERE token = ?').get(String(token || ''));
  if (!r || r.used_by || r.expires < Date.now()) return null;
  let d = {}; try { d = JSON.parse(r.data); } catch {}
  const names = new Map(db.prepare('SELECT id, name FROM books').all().map((b) => [b.id, b.name]));
  return { row: r, data: d, view: { from: r.created_by, name: d.name || '', expires: r.expires,
    books: (d.books || []).filter((b) => names.has(b.id)).map((b) => ({ name: names.get(b.id), role: b.role === 'view' ? 'view' : 'edit' })), newBook: d.newBook ? d.newBook.name : '' } };
}

// forgotten password: set a new one from the PC app (whoever can use this computer); signs that login out everywhere
const logins = () => db.prepare('SELECT username FROM users ORDER BY username').all().map((r) => r.username);
function resetPassword(name, pw) {
  const u = String(name || '').toLowerCase();
  if (!db.prepare('SELECT 1 FROM users WHERE username = ?').get(u)) throw new Error('There’s no login called ' + u + '.');
  if (String(pw || '').length < 8) throw new Error('Passwords need at least 8 characters.');
  setPassword(u, pw); return { user: u };
}
function addUser(name, pw, ids) {
  const u = String(name || '').toLowerCase();
  if (!/^[a-z0-9_.-]{2,32}$/.test(u)) throw new Error('Login names are 2–32 letters, numbers, dots, dashes or underscores.');
  if (String(pw || '').length < 8) throw new Error('Passwords need at least 8 characters.');
  const books = db.prepare('SELECT id FROM books').all().map((b) => b.id), all2 = (ids || []).map((x) => String(x)), view = new Set(all2.filter((x) => /:view$/.test(x)).map((x) => x.split(':')[0])), list = all2.map((x) => x.split(':')[0]).filter((id) => books.includes(id));
  if (!list.length) throw new Error('Choose at least one budget.');
  setPassword(u, pw); db.prepare('DELETE FROM members WHERE username = ?').run(u);
  for (const id of list) db.prepare('INSERT INTO members (username, book_id, role) VALUES (?, ?, ?)').run(u, id, view.has(id) ? 'view' : 'edit');
  return { user: u, books: list, viewOnly: [...view] };
}


// ---------- command line ----------
// Reads answers one line at a time; typed passwords are not echoed in a terminal.
let rl = null, muted = false, prompt = '';
const lines = [], waiting = [];
function ask(q, hidden) {
  if (!rl) {
    rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: !!process.stdin.isTTY });
    rl._writeToOutput = (s) => { if (!muted) rl.output.write(s); else if (s.startsWith(prompt)) rl.output.write(prompt); };
    rl.on('line', (l) => { if (muted) process.stdout.write('\n'); muted = false; const w = waiting.shift(); if (w) w(l); else lines.push(l); });
    rl.on('close', () => { while (waiting.length) waiting.shift()(''); });
  }
  prompt = q; muted = !!hidden && !!process.stdin.isTTY;
  rl.setPrompt(q); rl.prompt();
  return new Promise((resolve) => { if (lines.length) { muted = false; resolve(lines.shift()); } else waiting.push(resolve); });
}
async function askPassword() {
  for (;;) {
    const a = await ask('Password (8+ characters): ', true);
    if (a.length < 8) { console.log('Too short.'); continue; }
    if ((await ask('Type it again: ', true)) === a) return a;
    console.log('They did not match. Try again.');
  }
}
async function cli(cmd, args) {
  const books = db.prepare('SELECT id, name FROM books ORDER BY sort').all();
  if (cmd === 'add-user') {
    const [name, list] = args;
    const items = String(list || '').split(',').map((s) => s.trim()).filter(Boolean), ids = items.map((x) => x.split(':')[0]), view = new Set(items.filter((x) => /:view$|:read$/i.test(x)).map((x) => x.split(':')[0]));
    if (!/^[a-z0-9_.-]{2,32}$/i.test(name || '') || !ids.length) {
      console.log(`Usage: node server.js add-user <name> <budgets>   (add :view for read-only, e.g. add-user sam shared:view)\nBudgets: ${books.map((b) => `${b.id} (${b.name})`).join(', ')}`); return;
    }
    const bad = ids.filter((id) => !books.some((b) => b.id === id));
    if (bad.length) { console.log(`Unknown budget: ${bad.join(', ')}. Choose from ${books.map((b) => b.id).join(', ')}`); return; }
    const u = name.toLowerCase();
    setPassword(u, await askPassword());
    db.prepare('DELETE FROM members WHERE username = ?').run(u);
    for (const id of ids) db.prepare('INSERT INTO members (username, book_id, role) VALUES (?, ?, ?)').run(u, id, view.has(id) ? 'view' : 'edit');
    console.log(`Login "${u}" can now see: ${ids.map((id) => id + (view.has(id) ? ' (view only)' : '')).join(', ')}`);
  } else if (cmd === 'passwd') {
    const u = String(args[0] || '').toLowerCase();
    if (!db.prepare('SELECT 1 FROM users WHERE username = ?').get(u)) { console.log('No such login.'); return; }
    setPassword(u, await askPassword());
    console.log('Password changed. That login was signed out everywhere.');
  } else if (cmd === 'users') {
    for (const u of db.prepare('SELECT username FROM users ORDER BY username').all()) console.log(`${u.username}: ${userBooks(u.username).map((b) => b.id + (b.readOnly ? ' (view only)' : '')).join(', ')}`);
  } else if (cmd === 'budgets') {
    for (const b of db.prepare('SELECT id, name FROM books ORDER BY sort').all()) console.log(`${b.id}  ${b.name}`);
  } else if (cmd === 'add-budget') {
    const id = String(args[0] || '').toLowerCase(), name = args.slice(1).join(' ').trim();
    if (!/^[a-z0-9_-]{2,24}$/.test(id) || !name) { console.log('Usage: node server.js add-budget <id> <name>   e.g. add-budget alex "Alex – Personal"'); return; }
    if (db.prepare('SELECT 1 FROM books WHERE id = ?').get(id)) { db.prepare('UPDATE books SET name = ? WHERE id = ?').run(name, id); console.log(`Renamed ${id} to "${name}".`); return; }
    const sort = db.prepare('SELECT COALESCE(MAX(sort), -1) + 1 n FROM books').get().n;
    db.prepare('INSERT INTO books (id, name, label, sort) VALUES (?, ?, ?, ?)').run(id, name, /shared/i.test(id + name) ? 'Shared' : 'Personal', sort);
    for (const ds of ['sheet_history', 'sheet_balances', 'sheet_budgets']) db.prepare('INSERT INTO seed (book_id, dataset, json) VALUES (?, ?, ?)').run(id, ds, E('[]'));
    console.log(`Created budget ${id} ("${name}"). Give a login access with: node server.js add-user <name> ${id},...`);
  } else if (cmd === 'where') {
    console.log(`Data folder:   ${DATA_DIR}\nDatabase:      ${path.join(DATA_DIR, 'finance.db')}\nSettings:      ${CFG_FILE}\nAPI keys:      ${path.join(DATA_DIR, 'api-keys.json')}\nBackups:       ${BACKUP_DIR}\nMode:          ${CFG.mode} (${HOST}:${PORT})`);
  } else if (cmd === 'mode') {
    const m = String(args[0] || '').toLowerCase(); if (!['local', 'host'].includes(m)) { console.log('Use: mode local   or   mode host'); return; }
    saveCfg({ mode: m }); console.log(`Saved. Next start: ${m === 'local' ? 'only this computer' : 'other devices too'}.`);
  } else if (cmd === 'backup') {
    console.log('Backup written to', backup());
  } else {
    console.log('Commands: add-user <name> <budgets> | passwd <name> | users | budgets | add-budget <id> <name> | backup | where | mode local|host   (no command = start the server)');
  }
}

const argv = process.argv.slice(2).filter((a, i, all) => !/^--(data|port)$/.test(a) && !/^--(data|port)$/.test(all[i - 1] || ''));
const [cmd, ...args] = argv;
if (require.main === module) {
  if (cmd) cli(cmd, args).then(() => process.exit(0));
  else start().catch((e) => { console.error(e.message); process.exit(1); });
  const quit = () => stop().then(() => { try { db.close(); } catch {} process.exit(0); });
  process.on('SIGINT', quit); process.on('SIGTERM', quit);
} else {
  module.exports = { _store: BOOKS_STORE, setAllowHttp, start, stop, info, setMode, addUser, resetPassword, logins, backup, setCloudDir, setCloudEncryption, cloudInfo, dataDir: DATA_DIR, books: () => db.prepare('SELECT id, name FROM books ORDER BY sort').all() };
}
