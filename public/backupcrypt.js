// Password-protected backup files (a dashboard's JSON backup, sealed on the device before it's saved or shared).
// AES-256-GCM with a key from PBKDF2-SHA256 (600,000 rounds, random salt), all with the browser's own WebCrypto, so it
// works the same in the phone app and on the PC. Restoring asks for the password and opens it on the device too.
// File: { "larenest": "encrypted-backup", "v": 1, "kdf": "PBKDF2-SHA256", "iter", "salt", "iv", "data" } (base64 fields).
(function (root) {
  'use strict';
  const ITER = 600000;
  const C = () => (root.crypto && root.crypto.subtle ? root.crypto : null);
  const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
  const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  async function keyFrom(password, salt, iter) {
    const base = await C().subtle.importKey('raw', new TextEncoder().encode(String(password).normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
    return C().subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  const isEncrypted = (o) => !!o && typeof o === 'object' && o.larenest === 'encrypted-backup' && typeof o.data === 'string';
  async function encrypt(text, password) {
    if (!C()) throw new Error('This device can’t encrypt files.');
    if (String(password || '').length < 8) throw new Error('Use a password of at least 8 characters.');
    const salt = C().getRandomValues(new Uint8Array(16)), iv = C().getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await C().subtle.encrypt({ name: 'AES-GCM', iv }, await keyFrom(password, salt, ITER), new TextEncoder().encode(text)));
    return JSON.stringify({ larenest: 'encrypted-backup', v: 1, kdf: 'PBKDF2-SHA256', iter: ITER, salt: b64(salt), iv: b64(iv), data: b64(ct) });
  }
  // returns the backup's JSON text, or null when the password is wrong
  async function decrypt(o, password) {
    if (!C()) throw new Error('This device can’t open encrypted files.');
    const iter = Math.min(5e6, Math.max(1e5, Number(o.iter) || ITER));
    try { return new TextDecoder().decode(await C().subtle.decrypt({ name: 'AES-GCM', iv: unb64(o.iv) }, await keyFrom(password, unb64(o.salt), iter), unb64(o.data))); } catch (e) { return null; }
  }
  root.FDBackupCrypt = { encrypt, decrypt, isEncrypted };
  if (typeof module === 'object' && module.exports) module.exports = root.FDBackupCrypt;
})(typeof self !== 'undefined' ? self : globalThis);
