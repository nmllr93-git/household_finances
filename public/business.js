// Personal business (sole proprietor, Schedule C): settings access,
// summary assembly, and small form helpers.
// Extracted from page.js (first incremental split, Dec 2026); loaded before page.js.
// page.js keeps its helpers inside its own function, so the ones this file needs
// (rows, book, prefRows, prefGet, prefSet, rcptKeys, drawTiles) come through
// window.FDPage, which page.js fills in as it loads. Call them as PG().rows('txns') and so on.
// The Business dash.draw sections still live in page.js for now.
// ================= Personal business (sole proprietor, Schedule C) =================
// Everything here stays hidden until a business is added in ⚙ Settings → This dashboard → Business.
// Saved per dashboard: prefs "business" = { list: [{ name, sqft }], setAside, receiptMin }; prefs "mileage-YYYY" = trips.
// quick edits in a row must build on each other, so these settings keep a local copy until the server's newer one arrives
const PG = () => window.FDPage;
// The local copy is kept per dashboard: switching between Personal and Shared doesn't reload the page, so a copy keyed
// only by name would show (and then save) one dashboard's businesses in the other. A save that fails drops its copy.
const PCACHE = {};
const ckey = (key) => PG().book() + '|' + key;
const prefGetC = (key, def) => { const c = PCACHE[ckey(key)], r = PG().prefRows(key).pop(); if (c && (!r || String(r.createdAt) < c.at)) return JSON.parse(JSON.stringify(c.v)); return PG().prefGet(key, def); };
const prefSetC = (key, v) => { const k = ckey(key), entry = { v: JSON.parse(JSON.stringify(v)), at: new Date(Date.now() - 2000).toISOString() }; PCACHE[k] = entry;
  return Promise.resolve(PG().prefSet(key, v)).then((ok) => { if (ok === false && PCACHE[k] === entry) delete PCACHE[k]; return ok; }); };
const BIZ = () => { selForBook(); const b = prefGetC('business', null); return { setAside: 25, receiptMin: 75, ...(b && typeof b === 'object' ? b : {}), list: (b && Array.isArray(b.list) ? b.list : []).filter((x) => x && x.name) }; };
const hasBiz = () => { try { return BIZ().list.length > 0; } catch { return false; } };
const BIZ_IDS = ['biz-summary', 'biz-tx', 'biz-mark', 'biz-tax', 'biz-miles'];
let BZSEL = { biz: '', year: new Date().getFullYear(), book: null };
// The picked business and year belong to the dashboard they were picked in.
function selForBook() { const bk = PG().book(); if (BZSEL.book !== bk) { BZSEL.biz = ''; BZSEL.year = new Date().getFullYear(); BZSEL.book = bk; } }
const tripsFor = (y) => { const v = prefGetC('mileage-' + y, []); return Array.isArray(v) ? v : []; };
const yearData = (y) => { const v = prefGetC('bizyear-' + y, {}); return { biz: {}, payments: [], priorTax: null, highIncome: false, ...(v && typeof v === 'object' ? v : {}) }; };
const setYearData = (y, fn) => { const d = yearData(y); fn(d); return prefSetC('bizyear-' + y, d); };
const acctMap = () => { const m = {}; BIZ().list.forEach((x) => (x.accounts || []).forEach((a) => { m[a] = x.name; })); return m; };
const sells = (biz) => BIZ().list.some((x) => x.sells && (!biz || x.name === biz));
const bizSum = (year = (selForBook(), BZSEL.year), biz = BZSEL.biz) => { const B = BIZ(), Y = yearData(year), per = (n) => Y.biz[n] || {}, names = biz ? [biz] : B.list.map((x) => x.name);
  const methods = [...new Set(names.map((n) => per(n).carMethod || ''))];
  return window.FDBusiness(PG().rows('txns').filter((t) => t.book === PG().book()), { biz, year, receipts: PG().rcptKeys(), trips: tripsFor(year),
    homeSqft: biz ? Number((B.list.find((x) => x.name === biz) || {}).sqft) || 0 : B.list.reduce((s, x) => s + (Number(x.sqft) || 0), 0), setAside: B.setAside, receiptMin: B.receiptMin,
    accounts: acctMap(), inventory: { begin: names.reduce((s, n) => s + (Number(per(n).invBegin) || 0), 0), end: names.reduce((s, n) => s + (Number(per(n).invEnd) || 0), 0) }, carMethod: methods.length === 1 ? methods[0] : '',
    priorTax: Number(Y.priorTax) || null, highIncome: !!Y.highIncome, payments: Y.payments || [] }); };
const bizYears = () => { const ys = new Set([new Date().getFullYear()]); PG().rows('txns').forEach((t) => { if (t.book === PG().book() && t.biz) ys.add(Number(String(t.date || t.month).slice(0, 4))); }); return [...ys].filter(Boolean).sort((a, b) => b - a); };
const lineName = (code) => (code === 'income' ? 'Income' : ((window.FDSchedC || []).find((x) => x[0] === code) || [code, code])[1]);
// Guards against CSV/spreadsheet formula injection: a vendor/note/description field can come from an imported
// bank statement or app export, so it isn't something this app controls. If it starts with a character a
// spreadsheet reads as a formula (=, +, -, @, or a tab/CR), prefix a single quote so Excel/Sheets/LibreOffice
// show it as text instead of executing it. (Merged in from the remote security fix during the Dec 2026 rebase.)
const csvEsc = (v) => { let s2 = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s2)) s2 = "'" + s2; return /[",\r\n]/.test(s2) ? '"' + s2.replace(/"/g, '""') + '"' : s2; };
const bizPickers = (redraw) => { const w = document.createElement('div'); w.className = 'fd-row fd-bizpick';
  const bs = document.createElement('select'); bs.className = 'dash-select'; bs.setAttribute('aria-label', 'Business'); const L = BIZ().list;
  if (L.length > 1) bs.append(new Option('All businesses', '')); L.forEach((x) => bs.append(new Option(x.name, x.name))); if (L.length === 1) BZSEL.biz = L[0].name; bs.value = BZSEL.biz;
  bs.addEventListener('change', () => { BZSEL.biz = bs.value; BIZ_DRAWS.forEach((d) => dash.draw(d)); PG().drawTiles(); });
  const ys = document.createElement('select'); ys.className = 'dash-select'; ys.setAttribute('aria-label', 'Tax year'); bizYears().forEach((y) => ys.append(new Option(String(y), String(y)))); ys.value = String(BZSEL.year);
  ys.addEventListener('change', () => { BZSEL.year = Number(ys.value); BIZ_DRAWS.forEach((d) => dash.draw(d)); PG().drawTiles(); });
  w.append(bs, ys); return w; };
const BIZ_DRAWS = ['bizSummary', 'bizTx', 'bizTax', 'bizMiles'];
// optional extras fold away; each remembers whether it was open (per device)
const optBox = (key, title, fill) => { const d = document.createElement('details'); d.className = 'fd-bizopt'; let o = false; try { o = localStorage.getItem('fd-bizopt-' + key) === '1'; } catch {} d.open = o;
  d.addEventListener('toggle', () => { try { localStorage.setItem('fd-bizopt-' + key, d.open ? '1' : '0'); } catch {} });
  const sm = document.createElement('summary'); sm.textContent = title; d.append(sm); fill(d); return d; };
const bzNum = (val, ph, on, w = '8em') => { const i = document.createElement('input'); i.type = 'number'; i.min = '0'; i.step = '0.01'; i.className = 'fd-in'; i.style.maxWidth = w; i.placeholder = ph; if (val != null && val !== '') i.value = val; i.addEventListener('change', () => on(i.value === '' ? null : Number(i.value))); return i; };
const lbl = (t, ...n) => { const l = document.createElement('label'); l.className = 'fd-field'; l.append(t, ...n); return l; };
const oneBiz = () => BZSEL.biz || (BIZ().list.length === 1 ? BIZ().list[0].name : '');
const stat = (label, val, cls) => { const d = document.createElement('div'); d.className = 'fd-bizstat'; const a = document.createElement('span'); a.textContent = label; const b = document.createElement('b'); b.textContent = val; if (cls) b.className = cls; d.append(a, b); return d; };
