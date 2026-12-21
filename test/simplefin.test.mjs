import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { createSimpleFin, guessKind, splitAccess } = createRequire(import.meta.url)('../core/simplefin.js');

const ACCESS = 'https://u1:p%402@bridge.example/simplefin';
function fake() {
  const state = {}, docs = { imports: [], accounts: [] }, calls = [];
  let txns = [
    { id: 't1', posted: 1767268800, amount: '-12.50', description: 'COFFEE SHOP' },
    { id: 't2', posted: 1767355200, amount: '1500.00', description: 'PAYROLL' },
    { id: 't3', posted: 0, amount: '-9.99', description: 'PENDING THING', pending: true },
  ];
  const sf = createSimpleFin({
    request: async (method, url, headers) => {
      calls.push({ method, url, headers });
      if (url.startsWith('https://claim.example/')) return { status: 200, text: ACCESS };
      return { status: 200, text: JSON.stringify({ errors: [], accounts: [
        { id: 'a1', name: 'Everyday Checking', org: { name: 'Hills Bank' }, currency: 'USD', balance: '2100.25', 'balance-date': 1767355200, transactions: txns },
        { id: 'a2', name: 'Rewards VISA\uFFFD\uFFFD Card', org: { name: 'Card Co' }, currency: 'USD', balance: '-340.10', 'balance-date': 1767355200, transactions: [] } ] }) };
    },
    load: (id) => state[id] || null, save: (id, st) => { if (st) state[id] = JSON.parse(JSON.stringify(st)); else delete state[id]; },
    bookData: () => docs, addDoc: (id, coll, doc) => { docs[coll].push(doc); },
  });
  return { sf, state, docs, calls, setTxns: (t) => { txns = t; } };
}
const body = (o) => async () => o;
const token = Buffer.from('https://claim.example/abc').toString('base64');

test('splitAccess moves credentials into a Basic header', () => {
  const { base, auth } = splitAccess(ACCESS);
  assert.equal(base, 'https://bridge.example/simplefin');
  assert.equal(auth, 'Basic ' + Buffer.from('u1:p@2').toString('base64'));
});

test('guessKind', () => { assert.equal(guessKind('Rewards Visa'), 'credit:card'); assert.equal(guessKind('Roth IRA'), 'investment:roth_ira'); assert.equal(guessKind('Checking'), 'deposit:checking'); });

test('connect, sync posted only, no duplicates, owed balances positive', async () => {
  const f = fake();
  const c = await f.sf.handle('POST', [], 'b1', body({ token }));
  assert.equal(c.status, 200); assert.equal(c.body.connected, true); assert.equal(c.body.accounts.length, 2);
  assert.ok(c.body.accounts.some((a) => a.name === 'Rewards VISA Card' && a.map === 'Rewards VISA Card'), 'broken symbols are dropped from names');
  assert.ok(!JSON.stringify(c.body).includes('p%402'), 'access URL is never sent to the page');
  // new accounts wait for review: nothing comes in until they're saved
  assert.ok(c.body.accounts.every((a) => a.review));
  assert.equal((await f.sf.syncAll(['b1'])).b1.added, 0); assert.equal(f.docs.imports.length, 0);
  f.state.b1.lastTry = 0;
  await f.sf.handle('POST', [], 'b1', body({ accounts: Object.fromEntries(c.body.accounts.map((a) => [a.id, {}])) }));
  const s = await f.sf.handle('POST', ['sync'], 'b1', body({}));
  assert.equal(s.status, 200); assert.equal(s.body.added, 2);
  const chk = f.docs.imports.find((d) => d.accountName === 'Everyday Checking');
  assert.deepEqual(chk.txns.map((t) => t.amount), [12.5, -1500]);
  assert.equal(chk.balance, 2100.25);
  assert.equal(f.docs.imports.find((d) => d.accountName === 'Rewards VISA Card').balance, 340.1);
  assert.equal(f.docs.accounts.length, 2);
  // too soon for another manual sync
  assert.equal((await f.sf.handle('POST', ['sync'], 'b1', body({}))).status, 429);
  f.state.b1.lastTry = 0;
  const again = await f.sf.handle('POST', ['sync'], 'b1', body({}));
  assert.equal(again.body.added, 0); assert.equal(f.docs.imports.length, 2);
});

test('skip and rename accounts; disconnect forgets the access URL', async () => {
  const f = fake();
  await f.sf.handle('POST', [], 'b1', body({ token }));
  await f.sf.handle('POST', [], 'b1', body({ accounts: { a1: { map: 'Joint Checking', kind: 'deposit:checking' }, a2: { skip: true } } }));
  await f.sf.handle('POST', ['sync'], 'b1', body({}));
  assert.deepEqual(f.docs.imports.map((d) => d.accountName), ['Joint Checking']);
  await f.sf.handle('DELETE', [], 'b1', body({}));
  assert.equal(f.state.b1, undefined);
});

test('bad token gives a friendly error', async () => {
  const f = fake();
  const r = await f.sf.handle('POST', [], 'b1', body({ token: 'nope' }));
  assert.equal(r.status, 400); assert.match(r.body.error, /setup token/);
});

test('a problem right after connecting keeps the connection (setup tokens work only once)', async () => {
  const state = {};
  const sf = createSimpleFin({
    request: async (m, url) => (url.startsWith('https://claim.example/') ? { status: 200, text: ACCESS } : { status: 402, text: 'Payment required' }),
    load: (id) => state[id] || null, save: (id, st) => { state[id] = st ? JSON.parse(JSON.stringify(st)) : undefined; }, bookData: () => ({}), addDoc: () => {},
  });
  const r = await sf.handle('POST', [], 'b1', async () => ({ token }));
  assert.equal(r.status, 200); assert.equal(r.body.connected, true); assert.match(r.body.lastError, /payment required/i);
});

// Security review 2026-12-21, M6: the address SimpleFIN sends back must pass the same guard as the token's address.
test('address guard: private, Tailscale and IPv4-in-IPv6 addresses are refused', () => {
  const { isPrivateAddress } = createRequire(import.meta.url)('../core/simplefin.js');
  for (const a of ['127.0.0.1', '10.1.2.3', '192.168.1.1', '172.20.0.1', '169.254.1.1', '100.64.0.1', '100.101.102.103', '0.0.0.0', '::1', '[::1]', 'fe80::1', 'fd12::1',
    '::ffff:127.0.0.1', '::ffff:7f00:1', '[::ffff:c0a8:101]', '::127.0.0.1', '64:ff9b::a00:1', 'localhost', 'router.local']) assert.equal(isPrivateAddress(a), true, a);
  for (const a of ['8.8.8.8', '100.63.0.1', '100.128.0.1', 'bridge.example', '2606:4700::1111', '::ffff:808:808']) assert.equal(isPrivateAddress(a), false, a);
});

test('address guard: a returned access URL on the home network is refused and never contacted', async () => {
  for (const bad of ['https://user:pw@192.168.1.1:8080/internal', 'http://user:pw@bridge.example/simplefin', 'https://user:pw@[::ffff:7f00:1]/x', 'https://user:pw@100.100.1.1/x']) {
    const calls = [];
    const sf = createSimpleFin({
      request: async (method, url) => { calls.push(url); return url.startsWith('https://claim.example/') ? { status: 200, text: bad } : { status: 200, text: 'secret router page' }; },
      load: () => null, save: () => {}, bookData: () => ({ imports: [], accounts: [] }), addDoc: () => {},
    });
    const r = await sf.handle('POST', [], 'b1', body({ token }));
    assert.equal(r.status, 400, bad); assert.match(r.body.error, /won’t connect/);
    assert.deepEqual(calls, ['https://claim.example/abc'], 'only the claim address was contacted: ' + bad);
    assert.ok(!JSON.stringify(r.body).includes('secret router page'));
  }
});

test('address guard: a saved connection that points somewhere private is refused before each sync', async () => {
  const calls = [], state = { b1: { access: 'https://u:p@10.0.0.5/simplefin', accounts: { a1: { name: 'Checking' } } } };
  const sf = createSimpleFin({
    request: async (method, url) => { calls.push(url); return { status: 200, text: '{"accounts":[]}' }; },
    load: (id) => state[id] || null, save: (id, st) => { if (st) state[id] = st; }, bookData: () => ({ imports: [], accounts: [] }), addDoc: () => {},
  });
  const s = await sf.handle('POST', ['sync'], 'b1', body({}));
  assert.notEqual(s.status, 200); assert.match(s.body.error, /won’t connect/); assert.equal(calls.length, 0);
});
