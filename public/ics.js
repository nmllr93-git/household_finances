// Larenest: bills and paydays as a calendar (.ics) file.
//   occurrences({ subs, confirmed, today, days })  upcoming bill dates: detected recurring charges (the Subscriptions &
//                                                  recurring bills list) plus confirmed bills and paydays, with a confirmed
//                                                  bill taking the place of the estimate it stands for (same rule as the forecast)
//   build({ name, items, amounts, now, feed })     the .ics text (all-day events, one per due date)
// The PC server (server.js) uses both for the calendar link; the browser and phone-only mode use them for the downloadable file.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.FDIcs = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const DAY = 864e5;
  const num = (v) => { const n = Number(v); return isFinite(n) ? n : 0; };
  const cadOf = (x) => x.cadence || (Math.abs(num(x.yearly) - num(x.lastCharge) * 12) < 1 ? 'monthly' : 'yearly');
  // monthly and yearly steps keep the bill's own day, shortened in short months: Jan 31 → Feb 28 → Mar 31, never Mar 3
  const step = (d, cad, day) => {
    if (cad === 'weekly' || cad === 'biweekly') { d.setUTCDate(d.getUTCDate() + (cad === 'weekly' ? 7 : 14)); return d; }
    const y = d.getUTCFullYear(), m = d.getUTCMonth() + (cad === 'yearly' ? 12 : 1), last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    d.setUTCFullYear(y, m, Math.min(day || d.getUTCDate(), last)); return d;
  };
  const localISO = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const iso = (d) => d.toISOString().slice(0, 10);
  const slug = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'x';

  // subs: rows of the subs calc for one dashboard; confirmed: scheduleOccurrences() output (calcs.js) for the same window
  function occurrences(i) {
    const today = new Date((i.today ? String(i.today).slice(0, 10) : localISO()) + 'T00:00:00Z');
    const days = Math.max(1, Math.min(400, num(i.days) || 365)), end = today.getTime() + days * DAY, out = [];
    const conf = (i.confirmed || []).filter((c) => c && /^\d{4}-\d{2}-\d{2}$/.test(c.date || ''));
    const replaced = new Set(conf.map((c) => String(c.replaces || '').trim().toLowerCase()).filter(Boolean));
    for (const x of i.subs || []) {
      if (!(num(x.lastCharge) > 0) || !x.lastDate || replaced.has(String(x.vendor || '').trim().toLowerCase())) continue;
      const cad = cadOf(x), d = new Date(String(x.lastDate).slice(0, 10) + 'T00:00:00Z'); if (isNaN(d)) continue;
      const day = d.getUTCDate();
      let g = 0; do step(d, cad, day); while (d < today && ++g < 600);
      for (let k = 0; k < 60 && d.getTime() <= end; k++) { out.push({ uid: 'bill-' + slug(x.vendor) + '-' + iso(d), date: iso(d), name: String(x.vendor || '').slice(0, 60), amount: Math.round(num(x.lastCharge) * 100) / 100, kind: 'bill', confirmed: false, cadence: cad }); step(d, cad, day); }
    }
    for (const c of conf) {
      const t = Date.parse(c.date + 'T00:00:00Z'); if (t < today.getTime() || t > end) continue;
      const pay = num(c.amt) > 0;
      out.push({ uid: (pay ? 'pay-' : 'conf-') + slug(c.id || c.label) + '-' + (c.key || c.date), date: c.date, name: String(c.label || '').slice(0, 60), amount: Math.abs(Math.round(num(c.amt) * 100) / 100), kind: pay ? 'pay' : 'bill', confirmed: true });
    }
    return out.sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name)).slice(0, 1500);
  }

  // RFC 5545 text: escape, then fold lines longer than 75 bytes
  const esc = (s) => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  const ENC = new TextEncoder();
  function fold(line) {
    const out = []; let cur = '', bytes = 0;
    for (const ch of line) { const b = ENC.encode(ch).length; if (bytes + b > (out.length ? 74 : 75)) { out.push(cur); cur = ''; bytes = 0; } cur += ch; bytes += b; }
    out.push(cur); return out.join('\r\n ');
  }
  const money = (n) => '$' + num(n).toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
  const dstamp = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const dval = (s) => s.replace(/-/g, '');
  const next = (s) => iso(new Date(Date.parse(s + 'T00:00:00Z') + DAY));

  function build(i) {
    const name = String(i.name || 'Larenest').slice(0, 60), now = i.now ? new Date(i.now) : new Date(), amounts = i.amounts !== false;
    const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Larenest//Bills//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:' + esc(name + ' bills'),
      'X-WR-CALDESC:' + esc('Upcoming bills and paydays from Larenest')];
    if (i.feed) L.push('REFRESH-INTERVAL;VALUE=DURATION:PT12H', 'X-PUBLISHED-TTL:PT12H');
    for (const e of i.items || []) {
      const amt = amounts && e.amount > 0 ? ' · ' + (e.kind === 'pay' ? '+' : '') + money(e.amount) : '';
      const title = e.kind === 'pay' ? 'Payday: ' + e.name + amt : e.name + ' due' + amt;
      const desc = e.kind === 'pay' ? 'Confirmed payday in Larenest.' : e.confirmed ? 'Confirmed bill in Larenest.' : 'Expected from past charges in Larenest. The date and amount can differ.';
      L.push('BEGIN:VEVENT', 'UID:' + esc(e.uid) + '@larenest', 'DTSTAMP:' + dstamp(now), 'DTSTART;VALUE=DATE:' + dval(e.date), 'DTEND;VALUE=DATE:' + dval(next(e.date)),
        'SUMMARY:' + esc(title), 'DESCRIPTION:' + esc(desc), 'TRANSP:TRANSPARENT');
      if (i.reminders === true && e.kind !== 'pay') L.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + esc(title), 'TRIGGER:-P1D', 'END:VALARM');
      L.push('END:VEVENT');
    }
    L.push('END:VCALENDAR');
    return L.map(fold).join('\r\n') + '\r\n';
  }

  return { occurrences, build };
});
