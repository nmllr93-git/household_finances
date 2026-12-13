// Signed release provenance for the Linux server download: the release
// workflow signs the .sha256 checksum with the Larenest Ed25519 release key
// (private half only in the LARENEST_SIGNING_KEY Actions secret), publishes
// the .sig beside it, and install-linux.sh verifies fail-closed against the
// public key pinned in scripts/larenest-release.pub and embedded in the
// installer itself. This test pins that wiring so the halves cannot drift.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPublicKey } from 'node:crypto';
import fs from 'node:fs'; import path from 'node:path';

const root = path.join(import.meta.dirname, '..');
const pub = fs.readFileSync(path.join(root, 'scripts', 'larenest-release.pub'), 'utf8').replace(/\r\n/g, '\n').trim();
const installer = fs.readFileSync(path.join(root, 'scripts', 'install-linux.sh'), 'utf8');
const workflow = fs.readFileSync(path.join(root, '.github', 'workflows', 'desktop-release.yml'), 'utf8');

test('the pinned public key is a real Ed25519 key and matches the installer embedding', () => {
  const key = createPublicKey(pub);
  assert.equal(key.asymmetricKeyType, 'ed25519');
  const b64 = pub.split('\n')[1];
  assert.ok(installer.includes(b64), 'installer embeds the same public key bytes');
  assert.ok(installer.includes('larenest-release.pub'), 'installer names the pinned key file');
});

test('the installer fails closed without a verifiable signature', () => {
  assert.match(installer, /Refusing to install without signed provenance/);
  assert.match(installer, /Release signature verification failed/);
  assert.match(installer, /need openssl/);
});

test('the release workflow signs and publishes the signature, and refuses unsigned releases', () => {
  assert.match(workflow, /LARENEST_SIGNING_KEY/);
  assert.match(workflow, /refusing to publish an unsigned server download/);
  assert.match(workflow, /openssl pkeyutl -sign/);
  assert.match(workflow, /larenest-server-\*\.tar\.gz\.sha256\.sig/);
});
