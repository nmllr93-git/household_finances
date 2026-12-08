// Receipt scanning: read the store, date and total from a receipt photo, on the phone itself.
// The text recognition is the phone's own (Android: ML Kit, iPhone: Apple's Vision). Nothing is uploaded anywhere.
//   FDReceipt.available()        → true where this device can read text from photos
//   FDReceipt.read(base64Jpeg)   → { text, vendor, date: 'YYYY-MM-DD' | '', total: number | null, tip: number | null }
//   FDReceipt.parse(text)        → the same from text already read (used by the tests too)
(function (root) {
  'use strict';
  const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
    ene: 1, abr: 4, ago: 8, dic: 12 };
  const pad = (n) => String(n).padStart(2, '0');
  const okDate = (y, m, d) => { if (y < 100) y += 2000; if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return ''; const dt = new Date(Date.UTC(y, m - 1, d)); if (dt.getUTCMonth() !== m - 1) return ''; return `${y}-${pad(m)}-${pad(d)}`; };
  const money = (s) => { const m = String(s).replace(/[Oo](?=\d)|(?<=\d)[Oo]/g, '0').match(/-?\$?\s?(\d{1,3}(?:,\d{3})+|\d+)[.,](\d{2})(?!\d)/); return m ? Number(m[1].replace(/,/g, '') + '.' + m[2]) : null; };
  const allMoney = (s) => { const out = []; const re = /\$?\s?(\d{1,3}(?:,\d{3})+|\d+)[.,](\d{2})(?!\d)/g; let m; while ((m = re.exec(s))) out.push(Number(m[1].replace(/,/g, '') + '.' + m[2])); return out; };

  function findDate(text) {
    const t = String(text);
    let m;
    const iso = /\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/.exec(t); if (iso && (m = okDate(+iso[1], +iso[2], +iso[3]))) return m;
    const us = /\b(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})\b/g; let u; while ((u = us.exec(t))) { if ((m = okDate(+u[3], +u[1], +u[2]))) return m; }
    const named = /\b(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec|ene|abr|ago|dic)[a-z]*\.?\s+(\d{1,2}),?\s+(\d{2,4})\b/i.exec(t);
    if (named && (m = okDate(+named[3], MONTHS[named[1].toLowerCase()], +named[2]))) return m;
    const named2 = /\b(\d{1,2})\s+(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec|ene|abr|ago|dic)[a-z]*\.?,?\s+(\d{2,4})\b/i.exec(t);
    if (named2 && (m = okDate(+named2[3], MONTHS[named2[2].toLowerCase()], +named2[1]))) return m;
    return '';
  }

  function findTotal(lines) {
    // the line that says TOTAL (not subtotal, total savings, tax or items), preferring the last such line with an amount
    const L = lines.map((l) => l.trim()).filter(Boolean);
    const isTotal = (l) => /\b(grand\s*total|total\s*(due|amount|sale|charged|paid)?|amount\s*(due|paid)|balance\s*due|total\s*a\s*pagar|importe)\b/i.test(l) && !/sub\s*-?\s*total|total\s*(savings|saved|discount|items?|qty|tax)|you\s*saved|items?\s*sold|#\s*of\s*items/i.test(l);
    for (let i = L.length - 1; i >= 0; i--) {
      if (!isTotal(L[i])) continue;
      const here = allMoney(L[i]); if (here.length) return here[here.length - 1];
      for (let j = i + 1; j <= Math.min(L.length - 1, i + 2); j++) { const nx = allMoney(L[j]); if (nx.length) return nx[0]; } // amount printed on the next line
    }
    // no TOTAL line: card receipts often print the charged amount next to the card type
    for (let i = L.length - 1; i >= 0; i--) if (/\b(visa|mastercard|amex|discover|debit|credit|card|charge)\b/i.test(L[i])) { const a = allMoney(L[i]); if (a.length) return a[a.length - 1]; }
    // last resort: the largest amount on the receipt
    const all = L.flatMap((l) => allMoney(l)).filter((x) => x > 0 && x < 100000);
    return all.length ? Math.max(...all) : null;
  }

  function findTip(lines) {
    for (let i = 0; i < lines.length; i++) {
      const m = /^\s*(?:tip|gratuity)\s*[:$]?\s*(.*)$/i.exec(lines[i]);
      if (!m || /%/.test(m[1])) continue;
      const here = money(m[1]); if (here !== null) return here;
      if (!m[1].trim() && i + 1 < lines.length && /^\s*\$?\s*\d+[.,]\d{2}\s*$/.test(lines[i + 1])) return money(lines[i + 1]);
    }
    return null;
  }

  // A store's logo is usually set in a stylized font that OCR struggles with, and the plain-text business
  // name often sits a line or two below it. The old code took the first line that merely looked plausible,
  // which meant a garbled logo line beat the clean name beneath it. Now every early candidate line is
  // gathered first; a confident match against a vendor this book has already seen wins outright regardless
  // of which line it's on, and otherwise the least garbled-looking candidate wins (a logo's wide letter
  // spacing and stylized strokes tend to OCR into single-letter "words", long consonant runs, or very few
  // vowels; a plain typed name doesn't).
  function findVendor(lines, knownVendors) {
    const skip = /^(welcome|thank|receipt|store\s*#|st#|tel|phone|www\.|http|\d|#|order|server|table|guest|cashier|date|time|invoice|ticket|terminal|merchant|sale|copy|customer)/i;
    const candidates = [];
    for (const raw of lines.slice(0, 8)) {
      const l = raw.replace(/[^A-Za-z0-9&'.\- ]+/g, ' ').replace(/\s+/g, ' ').trim();
      if (l.length < 3 || skip.test(l) || /\d{3}[-. ]\d{3,4}/.test(l) || (/\b(st|street|ave|avenue|rd|road|blvd|dr|hwy|suite|ste)\b\.?/i.test(l) && /\d/.test(l))) continue;
      if (!/[A-Za-z]{3}/.test(l)) continue;
      candidates.push(l);
    }
    if (!candidates.length) return '';
    const clip = (v) => v.length > 32 ? v.slice(0, 32).trim() : v;
    const titleCase = (v) => v === v.toUpperCase() ? v.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase()).replace(/\b(Llc|Inc)\b/g, (x) => x.toUpperCase()) : v;

    if (knownVendors && knownVendors.length) {
      for (const raw of candidates) {
        const c = clip(raw), suggestion = suggestVendor(c, knownVendors);
        if (suggestion !== c) return suggestion;
      }
    }

    const garbleScore = (v) => {
      const words = v.split(' ').filter(Boolean);
      const letters = v.replace(/[^A-Za-z]/g, '');
      if (!letters.length) return 3;
      const vowels = (letters.match(/[aeiouAEIOU]/g) || []).length;
      const runs = v.toUpperCase().match(/[^AEIOU\s0-9&'.\-]+/g) || [];
      const longestConsonantRun = runs.reduce((m, s) => Math.max(m, s.length), 0);
      let score = 0;
      if (words.length >= 2 && words.filter((w) => w.length === 1).length / words.length >= 0.5) score += 2; // logo letters OCR'd as separate single-char "words"
      if (letters.length >= 5 && vowels / letters.length < 0.2) score += 1; // letter salad, not a pronounceable name
      if (longestConsonantRun >= 6) score += 1;
      return score;
    };
    const ranked = candidates.map((c, i) => ({ c, i, s: garbleScore(c) })).sort((a, b) => a.s - b.s || a.i - b.i);
    return titleCase(clip(ranked[0].c));
  }

  function parse(text, knownVendors) {
    const lines = String(text || '').split(/\r?\n/);
    return { text: String(text || ''), vendor: findVendor(lines, knownVendors), date: findDate(text), total: findTotal(lines), tip: findTip(lines) };
  }

  // Text recognition doesn't know store names, so a logo or stylized font can come out garbled ("Ilvee" for
  // "Hy-Vee"). It does usually get a few letters right, though, so check the raw guess against vendor names
  // already seen in this book's own transactions (clean, short names, not full bank-statement text) and prefer
  // a close single match. Only ever a suggestion for the editable field, never applied silently.
  const squash = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');
  function levenshtein(a, b) {
    if (!a.length) return b.length; if (!b.length) return a.length;
    let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i];
      for (let j = 1; j <= b.length; j++) cur[j] = a[i - 1] === b[j - 1] ? prev[j - 1] : 1 + Math.min(prev[j - 1], prev[j], cur[j - 1]);
      prev = cur;
    }
    return prev[b.length];
  }
  function longestCommonSubstring(a, b) {
    let best = 0, prevRow = new Array(b.length + 1).fill(0);
    for (let i = 1; i <= a.length; i++) {
      const row = new Array(b.length + 1).fill(0);
      for (let j = 1; j <= b.length; j++) { if (a[i - 1] === b[j - 1]) { row[j] = prevRow[j - 1] + 1; if (row[j] > best) best = row[j]; } }
      prevRow = row;
    }
    return best;
  }
  function suggestVendor(raw, knownVendors) {
    const r = squash(raw);
    if (r.length < 4) return raw;
    let best = null, bestD = Infinity, tie = false; const seen = new Set();
    for (const name of knownVendors || []) {
      const n = squash(name);
      if (!n || n === r || n.length < 4 || seen.has(n)) continue;
      seen.add(n);
      if (Math.abs(n.length - r.length) > 3) continue; // too different in length for a plausible misread
      if (longestCommonSubstring(r, n) < 3) continue; // needs a real anchor in common, not just similar length
      const d = levenshtein(r, n);
      if (d > Math.max(2, Math.floor(Math.max(r.length, n.length) / 3))) continue;
      if (d < bestD) { bestD = d; best = name; tie = false; } else if (d === bestD) tie = true; // two equally-close known vendors: don't guess
    }
    return best && !tie ? best : raw;
  }

  // the phone's own text recognition: the app plugin (phone-only mode), or the Android app's bridge (pages from your computer)
  let ocrP = null;
  const plugin = () => { const C = root.Capacitor; if (!C) return null; if (C.Plugins && C.Plugins.Ocr) return C.Plugins.Ocr;
    if (!ocrP && C.registerPlugin && C.getPlatform && C.getPlatform() === 'ios') { try { ocrP = C.registerPlugin('Ocr'); } catch (e) {} } return ocrP; };
  const bridge = () => (root.LarenestWidgetNative && typeof root.LarenestWidgetNative.ocr === 'function' ? root.LarenestWidgetNative : null);
  async function read(b64, knownVendors) {
    let text = '';
    if (plugin()) { const r = await plugin().read({ data: b64 }); text = (r && r.text) || ''; }
    else if (bridge()) text = bridge().ocr(b64) || '';
    else throw new Error('This device can’t read receipts.');
    return parse(text, knownVendors);
  }
  // a PDF receipt (an e-receipt or invoice): its text is already in the file, so any device can read it (pdf.js, bundled)
  async function readPdf(buffer, knownVendors) {
    if (!root.FDPdf) throw new Error('This device can’t read PDFs.');
    const lines = await root.FDPdf.readLines(buffer);
    return parse(lines.map((l) => l.text).join('\n'), knownVendors);
  }
  function matches(receipts, transactions) {
    const normalize = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
    const day = (s) => { if (!/^\d{4}-\d{2}-\d{2}$/.test(s || '')) return NaN; const n = Date.parse(s + 'T00:00:00Z'); return Number.isFinite(n) && new Date(n).toISOString().slice(0, 10) === s ? n : NaN; };
    const grouped = new Map();
    for (const t of transactions || []) {
      if (!t || !t.key || t.ignored || t.type !== 'expense' || !(Number(t.amount) > 0)) continue;
      const key = t.splitOf || t.key, prev = grouped.get(key);
      if (prev) prev.amount += Number(t.amount); else grouped.set(key, { ...t, key, amount: Number(t.amount) });
    }
    const occupied = new Set((receipts || []).filter((r) => r.txKey).map((r) => r.book + '|' + r.txKey));
    const pending = (receipts || []).filter((r) => r && !r.txKey);
    const candidates = new Map();
    for (const r of pending) {
      const name = normalize(r.vendor), at = day(r.date), total = Number(r.total), tip = r.tip == null || r.tip === '' ? 0 : Number(r.tip);
      if (name.replace(/ /g, '').length < 4 || !Number.isFinite(at) || r.total == null || r.total === '' || !(total > 0) || !Number.isFinite(tip) || tip < 0 || (tip > 0 && typeof r.tipIncluded !== 'boolean')) continue;
      const cents = Math.round(total * 100) + (r.tipIncluded ? 0 : Math.round(tip * 100));
      const list = [...grouped.values()].filter((t) => {
        const gap = day(t.date) - at, vendor = normalize(t.vendor), description = normalize(t.description);
        const similar = (s) => s === name || (name.length >= 5 && s.startsWith(name + ' '));
        return t.book === r.book && !occupied.has(t.book + '|' + t.key) && gap >= 0 && gap <= 3 * 864e5 &&
          Math.round(t.amount * 100) === cents && (similar(vendor) || similar(description));
      });
      candidates.set(r, list);
    }
    const counts = new Map();
    for (const list of candidates.values()) for (const t of list) counts.set(t.book + '|' + t.key, (counts.get(t.book + '|' + t.key) || 0) + 1);
    return [...candidates].filter(([, list]) => list.length === 1 && counts.get(list[0].book + '|' + list[0].key) === 1)
      .map(([receipt, list]) => ({ receipt, transaction: list[0] }));
  }
  const isAged = (receipt, now = Date.now()) => {
    const at = Date.parse(receipt.createdAt || receipt.date || '');
    return Number.isFinite(at) && now - at >= 14 * 864e5;
  };
  const FDReceipt = { available: () => !!(plugin() || bridge()), read, readPdf, parse, matches, isAged, suggestVendor };
  if (typeof module !== 'undefined' && module.exports) module.exports = FDReceipt; else root.FDReceipt = FDReceipt;
})(typeof window !== 'undefined' ? window : globalThis);
