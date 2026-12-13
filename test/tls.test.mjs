import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import https from 'node:https';
import crypto from 'node:crypto';
import tls from 'node:tls';
const T = createRequire(import.meta.url)('../core/tlscert.js');

test('self-signed certificate works for HTTPS and its fingerprint matches', async () => {
  const c = T.makeSelfSigned({ names: ['localhost'], ips: ['127.0.0.1', '192.168.1.20'] });
  assert.match(c.fp, /^[0-9A-F]{64}$/);
  assert.equal(new crypto.X509Certificate(c.cert).fingerprint256.replace(/:/g, ''), c.fp);
  const srv = https.createServer({ cert: c.cert, key: c.key }, (q, r) => r.end('ok'));
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const body = await new Promise((res, rej) => https.get({ host: '127.0.0.1', port: srv.address().port, ca: c.cert, servername: 'localhost' }, (r) => { let d = ''; r.on('data', (x) => (d += x)); r.on('end', () => res(d)); }).on('error', rej));
  srv.close(); assert.equal(body, 'ok');
  assert.ok(new crypto.X509Certificate(c.cert).checkIP('192.168.1.20'));
});

test('certificate serial with leading zero bytes still parses (minimal DER integer)', () => {
  const orig = crypto.randomBytes;
  crypto.randomBytes = (n, cb) => { const b = Buffer.from([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15].slice(0, n)); if (cb) cb(null, b); return b; };
  try {
    const c = T.makeSelfSigned({ names: ['localhost'], ips: ['127.0.0.1'] });
    assert.ok(new crypto.X509Certificate(c.cert));
    tls.createSecureContext({ key: c.key, cert: c.cert }); // throws on non-minimal INTEGER padding
  } finally { crypto.randomBytes = orig; }
});
