// Bills calendar (.ics): which dates go in, and that the file is valid calendar text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ICS = require('../public/ics.js');

const subs = [
  { vendor: 'Netflix', lastCharge: 15.49, yearly: 185.88, cadence: 'monthly', lastDate: '2026-11-20' },
  { vendor: 'Gym, Inc; Downtown', lastCharge: 12, yearly: 624, cadence: 'weekly', lastDate: '2026-12-08' },
  { vendor: 'Rent', lastCharge: 1450, yearly: 17400, cadence: 'monthly', lastDate: '2026-12-01' },
  { vendor: 'Domain', lastCharge: 20, yearly: 20, cadence: 'yearly', lastDate: '2026-03-02' },
];
const confirmed = [{ id: 'r1', key: '2027-01-01', date: '2027-01-01', label: 'Rent', amt: -1500, confirmed: true, replaces: 'Rent' },
  { id: 'p1', key: '2026-12-15', date: '2026-12-15', label: 'ACME pay', amt: 2350, confirmed: true, replaces: '' }];

test('occurrences: cadences, horizon, and confirmed bills replace their estimate', () => {
  const o = ICS.occurrences({ subs, confirmed, today: '2026-12-11', days: 60 });
  const by = (n) => o.filter((x) => x.name === n);
  assert.deepEqual(by('Netflix').map((x) => x.date), ['2026-12-20', '2027-01-20']);
  assert.equal(by('Gym, Inc; Downtown').length, 9); // weekly from Dec 15 through Feb 9
  assert.equal(by('Gym, Inc; Downtown')[0].date, '2026-12-15');
  assert.equal(by('Domain').length, 0); // next one is in March, past 60 days
  const rent = by('Rent'); assert.equal(rent.length, 1); assert.equal(rent[0].amount, 1500); assert.ok(rent[0].confirmed);
  const pay = by('ACME pay'); assert.equal(pay[0].kind, 'pay');
  assert.ok(o.every((x, i) => !i || o[i - 1].date <= x.date));
  assert.equal(new Set(o.map((x) => x.uid)).size, o.length);
});

test('build: valid all-day events, escaping, folding, amounts can be hidden', () => {
  const items = ICS.occurrences({ subs, confirmed, today: '2026-12-11', days: 30 });
  const t = ICS.build({ name: 'Personal', items, now: '2026-12-11T00:00:00Z' });
  assert.match(t, /^BEGIN:VCALENDAR\r\n/); assert.match(t, /END:VCALENDAR\r\n$/);
  assert.equal((t.match(/BEGIN:VEVENT/g) || []).length, items.length);
  assert.match(t, /DTSTART;VALUE=DATE:20261220\r\nDTEND;VALUE=DATE:20261221/);
  assert.match(t, /SUMMARY:Netflix due · \$15\.49/);
  assert.match(t, /SUMMARY:Gym\x5c, Inc\x5c; Downtown due/);
  assert.match(t, /SUMMARY:Payday: ACME pay · \+\$2\\,350/);
  for (const line of t.split('\r\n')) assert.ok(Buffer.byteLength(line) <= 75, line);
  const bills = items.filter((x) => x.kind !== 'pay').length;
  assert.doesNotMatch(t, /BEGIN:VALARM/); // reminders are off unless asked for
  const reminded = ICS.build({ name: 'Personal', items, reminders: true, now: '2026-12-11T00:00:00Z' });
  assert.equal((reminded.match(/BEGIN:VALARM/g) || []).length, bills); // one reminder per bill, none on paydays
  assert.match(reminded, /BEGIN:VALARM\r\nACTION:DISPLAY\r\nDESCRIPTION:Netflix due · \$15\.49\r\nTRIGGER:-P1D\r\nEND:VALARM/);
  const hidden = ICS.build({ name: 'Personal', items, amounts: false, reminders: true });
  assert.doesNotMatch(hidden, /\$/);
  assert.equal((hidden.match(/BEGIN:VALARM/g) || []).length, bills);
  assert.doesNotMatch(hidden, /DESCRIPTION:[^\r\n]*\d/); // alarm text carries no amounts when amounts are hidden
  assert.doesNotMatch(t, /REFRESH-INTERVAL/); assert.match(ICS.build({ items, feed: true }), /REFRESH-INTERVAL/);
});

test('occurrences: a bill on the 31st steps to the end of short months and back, never skipping one', () => {
  const o = ICS.occurrences({ subs: [{ vendor: 'Card', lastCharge: 50, yearly: 600, cadence: 'monthly', lastDate: '2026-12-31' }], today: '2027-01-01', days: 100 });
  assert.deepEqual(o.map((x) => x.date), ['2027-01-31', '2027-02-28', '2027-03-31']);
});

test('occurrences: with no date given, today is the local date, not the UTC one', () => {
  const d = new Date(), loc = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const o = ICS.occurrences({ confirmed: [{ id: 'x', key: loc, date: loc, label: 'Due today', amt: -5 }], days: 5 });
  assert.equal(o.length, 1);
});
