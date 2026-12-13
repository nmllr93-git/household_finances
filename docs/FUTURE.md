# Future features

Ideas we've talked about, roughly in the order we'd likely do them. Nothing here is promised or scheduled.

## Dashboard layout and display preferences (released)

- Everything's default section order follows the tab order. Shared sections appear once in Everything but remain available on their existing tabs; saved custom layouts keep their order.
- Scrolling Everything highlights the current category, including in phone menus, without changing the selected tab.
- Waiting receipts start collapsed; Rules start open. Both remember their open/closed state per device.
- Transactions **Rows** sets the initial row count per device (5, 10, 25, 50, 100 or 200; default 50). Show more still adds 100.
- The user chose a sample preview instead of resetting existing collapse preferences. The full test suite passed; physical-device checks remain. Windows, Linux, Mac, Android APK and Docker releases succeeded; iPhone build 37 uploaded, with Apple processing and tester availability unverified. See `handoff.md` for platform status.

## Receipt inbox: save a receipt without waiting for the transaction (released)

**The problem.** Previously, saving a receipt photo right away meant attaching it to a manually-typed transaction. When the real bank-sync transaction posts later, the dashboard flags the pair as a possible duplicate (see `Section 5` of `handoff.md` and the 2026-11-27 fix, commit `da9c399`, that moves the receipt onto whichever side survives). That works, but it means every receipt-while-shopping still creates a throwaway transaction and a manual review step. Nobody wants to carry a paper receipt around for three days waiting for it to post — the goal is: snap it, toss it, walk away, and have it find its own transaction later with no extra typing.

**The fix: receipts can exist with no transaction attached yet**, and get matched to one automatically when it posts (or picked manually if nothing matches).

### Data model

- `core/books.js`'s `receipts` doc allows an empty `txKey`; a compare-and-set endpoint safely edits or attaches the same receipt without replacing it.
- Receipt docs store `vendor`, `total`, optional `tip`, `date`, and `tipIncluded` so matching can use the corrected details without counting a tip twice.
- `cleanDoc` in `core/books.js` validates the receipt fields for host and phone-only storage.

### Capture flow (standalone, not inside "add a transaction")

- A new entry point — "Snap a receipt" — separate from the manual-transaction form. Runs the existing OCR (`public/receipt.js` `read()`/`parse()`), same as today.
- **Detect vendor, total, and tip**, not just vendor/date/total like today. `findTotal` already exists in `receipt.js` as a model to copy: add a `findTip` that scans lines for `/\btip\b|\bgratuity\b/i` with a dollar amount nearby, same style as the existing `isTotal` regex (with the same false-positive guards: don't match "tip" appearing in unrelated text). A receipt with a blank tip line (write-it-in-by-hand restaurant receipts) won't have anything to OCR — `findTip` returns `null`, which is fine; the field just starts empty for the user to fill in.
- **Show an editable form right after OCR runs**, not just the current toast ("Filled in the vendor, total from the receipt"). Vendor / total / tip, pre-filled from OCR, each editable before saving. This is the main ask: fixing a misread amount (e.g. OCR reads $14.17 as $41.17) happens in the moment, looking at the actual receipt, not days later hunting through transactions.
- Saving writes a `receipts` doc with `txKey: ''` and the (possibly corrected) `vendor`/`total`/`tip`/`date`, plus the usual `fileId`/`mime`/`name`.

### Matching

- Same shape as the existing `likelyDupes` in `public/calcs.js` (group by amount, pair within a date window), but comparing unattached receipts against live transactions instead of transactions against each other.
- Match amount is `total + tip` only when the user says the tip is not already included in the total. If it is included, match the total itself.
- Match on exact amount + vendor similarity (reuse whatever normalization `likelyDupes`/`word()` in `simplefin.js` already does for description matching) + a date window after the receipt's date (a few days, same reasoning as `OVERLAP_DAYS`/pending-to-posted gap elsewhere).
- **Only auto-attach on a confident, single match.** If two live transactions both match (same vendor, same amount, twice in a week — e.g. two coffee runs at the same price), don't guess: leave it for the waiting list below. Wrong auto-attach is worse than no auto-attach, since it's not obviously wrong to the user.
- Run the matcher whenever new transactions land (after a sync, after an import) and also when a new unattached receipt is saved (it might match something already sitting in the ledger).

### "Waiting for a transaction" panel

- Same UI pattern as the existing `pendingRows`/`dupReview` panels in `public/page.js` — a small reviewable list, not a dead-end.
- Lists unattached receipts, oldest first, each showing vendor/total/tip/date and a thumbnail.
- Manual "attach to a transaction" picker (search by date/vendor/amount) for anything the matcher couldn't resolve confidently.
- Vendor/total/tip stay editable from this list too, in case a mistake is caught after the fact and the transaction still hasn't shown up.
- A way to discard a receipt that was never going to post (return, cash purchase not tracked, duplicate photo).
- Something never posting shouldn't sit there forever unexplained — show a quiet "still waiting after 2 weeks" note rather than silently deleting it.
- Waiting receipts do not expire. The matching window compares transaction and receipt dates, not the date a statement is imported.

### Implemented build order (two slices)

1. **Tip detection + editable capture form + standalone saving.** Useful on its own even before any matching exists — `findTip` in `receipt.js`, the new receipt-doc fields in `core/books.js`, and the "Snap a receipt" entry point with the editable vendor/total/tip form. No dependency on slice 2.
2. **The matcher + the waiting-list panel.** Builds on slice 1's data. This is where the `total + tip` matching amount and the single-confident-match rule live.

### Risks / open questions to settle before or during the build

- Auto-attachment requires the exact amount, a conservative vendor match, and a transaction dated from the receipt date through three days later.
- Whether "Keep both"/dismiss on the existing dupe-review panel should also learn not to re-flag an already-matched receipt+transaction pair later (shouldn't be an issue if matching sets `txKey` directly rather than creating a second transaction, but worth a test case).

## Languages (medium effort)

- Spanish Beta already implemented
  Keep the focus on US accounts and US dollars, but let the app's wording appear in other languages.

* Move every piece of on-screen text (web app, help pages, desktop Host screens, phone app, server errors) into one English phrase file with a `t('key')` lookup. Ship that first as an English-only release with no visible change.
* Add a language picker for each device. Handle plurals and word order with `Intl.PluralRules`. Re-check tiles and phone menus with longer text.
* Spanish first. A native speaker should review money terms (rollover, sinking fund).
* Estimate: 3–5 sessions to set up, then about 1 session per language.

## Other countries (large effort, staged)

- Groundwork, 4–6 sessions:
  - give each dashboard a country and base currency;
  - convert totals and net worth using the exchange rates the app already pulls;
  - move US account types and limits (401k, IRA, Roth, HSA, 529) out of the code into a "US profile" data file.
- Each country, 3–5 sessions:
  - account types, limits and tax year (UK ISA/SIPP; Canada RRSP/TFSA/FHSA; Australia super);
  - bank CSV/PDF formats (date order, decimal commas) and a bank-sync service (Plaid covers the US, Canada, the UK and the EU; SimpleFIN is US-only);
  - market data, help pages and store listings.
- Start with Canada or the UK.
- Ongoing cost: a tester who lives in each country, and an update of each country's limits every year.

## Pro tier (deciding)

- A one-time license key that can be moved to a new device, for one device or host at a time. No company account, ever.
- Everyone using the app before Pro launches gets a free Pro key.
- Draft split between free and Pro: [PRO-TIERS.md](PRO-TIERS.md).

## Next up (picked up next session)

- Android: turn on R8 code shrinking and resource shrinking for release builds (Play Console "DEX code optimization: Low"). Add keep rules for our plugins (Biometric, Ocr, widgets) and the page bridge (LarenestWidgetNative). Save mapping.txt next to the .aab on each release (Play's "no deobfuscation file" warning) and zip the merged .so files as the Play debug-symbols upload (AGP 9 emits no symbols zip for prebuilt libraries; ML Kit's own native code may still warn). Done Dec 2026 and merged for 1.6.29; android-setup.js also pins minSdk back to 24 so Android 7 devices stay supported after the Capacitor 9 template raised it to 26. Do it on its own branch (not main): have the Android build check also make a shrunk release-style APK as a download, install that on a phone and test the widget, fingerprint unlock and receipt scanning, then merge into main only once it works.
- iPhone: test Face ID unlock, receipt scanning and the Budget & bills widget on a real phone, including the new receipt inbox.
- Mac: the receipt-inbox release includes Apple Silicon and Intel builds.

## Phone2Phone shared household mode (large effort)

Let one phone host the shared dashboard and a second phone view it, without a PC in the loop — same pattern as PC-host + remote-client today, just with a phone as the host.

- Same Wi-Fi, or both phones on the home VPN mesh (extend the existing WireGuard setup; phone B's VPN profile stays on at the OS level so it's reachable from "home network" wherever it physically is). No relay/signaling server, no new external dependency.
- Data model unchanged: phone B never writes independently, no merge logic, no change to core/books.js. Phone A stays the one source of truth.
- Phone B caches the last successful pull and shows it read-only with a "last updated X ago" badge when the host is unreachable — graceful offline viewing, not offline editing.
- Reduce staleness without manual effort, cheapest first: pull-to-refresh/on-open (free, part of the cache design); opportunistic background refresh over the VPN (Android WorkManager, iOS Background App Refresh); a user-set "known-overlap window" in Settings for a scheduled sync attempt (Android: WorkManager can target this reasonably well; iOS: earliestBeginDate is a hint the OS may ignore, so treat as best-effort, not a promise — frame in the UI as "we'll try," not "this updates then"). Do Not Disturb does not block this; it only silences notifications/calls.
- Hosting itself is the ceiling regardless of scheduling: an iOS host can't run a listening server while backgrounded. An Android host could run a foreground service just during the scheduled window. Reliable for Android host + Android client; weak either direction once iOS is the host.
- Push-wake (phone A pings phone B via FCM/APNs on reachability) considered and deferred — needs phone A calling Google's/Apple's push service directly, real new plumbing, not reuse of anything existing. Revisit only if the above proves too unreliable.

Not building: true offline writes or conflict resolution — phone B never becomes a second source of truth.
Estimate: 2–3 sessions for same-Wi-Fi hosting (Android-to-Android), 1–2 more for the VPN-reachability and cache/badge layer, 1 more for the scheduled-window setting. iOS-as-host not realistically buildable under these constraints.

## Ideas review, 2026-12-11

Nine ideas came up and were checked against `public/`, `server.js`, `digest.js`, README.md and CHANGELOG.md before being written down. Several turned out to be partly or fully built, so each entry says what exists and what's left.

### Planned

- **Bills calendar feed (.ics).** Built (Dec 2026): Upcoming bills has "Download calendar file" (all modes, including phone-only; next 12 months, amounts optional) and, on a PC host, a per-login "Calendar link" (`/api/cal/<token>.ics`, revocable, refreshes every 12h). Remaining gaps: Google Calendar can't reach a home-network host, so Google users need the file unless the host is online; a self-signed HTTPS address may be refused by calendar apps. Per-bill reminders added Dec 2026 as opt-in (off by default, per Nate): ticking "Remind me the day before each bill" adds a VALARM for the day before to bill events (file and link; paydays have none), and the alarm text follows the amounts setting. A future prompt may offer to turn calendar notifications on; until then the checkbox is the only opt-in.
- **Encrypted backups to the user's own cloud.** Built on the host: daily backups (30 kept), an optional cloud-synced folder copy (14 kept), backup health checks, and optional data-folder encryption. **Gaps closed 2026-12-11 (committed, not released):** (1) Desktop "Encrypt the cloud copies": cloud copies become `finance-….lnbak` sealed with a separate backup key wrapped by a backup password and a recovery key (`core/crypt.js` `sealBackup`/`openBackup`, `server.js` `setCloudEncryption`); turning it on removes readable `.db` copies from the cloud folder. (2) Phone-only mode: Nate chose password-protected backup files (`public/backupcrypt.js`, WebCrypto PBKDF2 + AES-GCM; restore asks for the password, on phone or PC) plus a reminder notification every 1/2/4 weeks (default 2), rather than an Android-only automatic folder save. Still manual; an automatic off-phone copy was not built. (3) Guided restore (`core/restore.js` + `desktop/ui/restore.js`) in Host options and on the setup screen of a new computer. Not run inside the real Electron app or on a phone in this session.
- **Price history by vendor and recurring payment.** **Built 2026-12-11 (on `main`, not released):** `vendor_prices` in `public/calcs.js` (24 months of per-month visits and average per visit, last-6 vs prior-6 month average with a % change, and every charge from the last 36 months for vendors in `subs`). Spending by vendor has a 📈 button per vendor that opens an average-per-visit chart, plus a "Getting pricier per visit" line (+10% or more, non-recurring, $5+ average). Subscriptions' ⋯ menu has "Price history" charting every charge. Item-level prices from receipts still need line-item OCR and stay out.
- **Shareable year in review.** Built (Dec 2026): "Make a share card" on the Year in review tab draws a 1080×1350 PNG on the device (`yearCardFacts` in `public/calcs.js` picks the facts: % of income kept, months with money left over, best month, like-for-like % change vs last year, biggest category shift, top 3 categories by share, optional most-visited store; no dollar amounts by design, enforced by a test). Save image everywhere; Share… where the browser can share files. Remaining idea: other card sizes (square/story).
- **Debt payoff planner.** Already shipped (Planning → Debt payoff planner: minimum only, avalanche and snowball, extra-per-month slider, debt-free date, interest saved, rollover when a debt is paid off). No new work planned; revisit only if users ask for something it lacks.

### Gaps in things that are mostly built

- **Subscription detector.** Built: `subs` in `public/calcs.js` (Subscriptions category or a known service; otherwise a vendor charged in 3 of the last 12 months within 20% of its usual amount), price-change alerts in Needs attention, "Not recurring", and cancel/review reminders. **Gaps closed 2026-12-11 (on `main`, not released):** weekly, every-2-weeks and yearly cadences are detected from the gaps between similar charges (each row now has `cadence` and `firstDate`); a one-time Needs-attention alert when a recurring charge first appears; and a "Make it a bill" button that adds the charge to Confirmed bills & paydays. Still open: nothing planned.
- **Household split.** Built: Shared dashboards with people and % shares, Who paid what (credited by account owner), a who-owes-whom line, Settling up (close a period, record payment, reopen). Per-purchase split built (Dec 2026): the transaction editor's "Who it's for" sets one purchase to one person or a custom % split; Who paid what and Settling up use it. Remaining gap: no bulk/rule-based per-person split (e.g. "always 100% Alex at this store"). Phone2Phone would make this easier for couples without a PC.
- **Unusual spending alerts.** Built: the "Unusual this month" section and tile (30% and $50 above the 6-month average) and a weekly Needs-attention pace alert. **Gaps closed 2026-12-11 (on `main`, not released):** the pace rule moved into `calcs.js` as `spend_alerts` and now also covers stores (vendors that aren't subscriptions or recurring bills; Settings toggle `paceAlert.vendors`); the weekly email lists them; the Android app's Phone alerts has a "running ahead" switch fed by the widget summary's `alerts`. Still open: iPhone has no phone alerts at all (only phone-only bill reminders), and the "Unusual this month" full-month check itself is still in-app only.

### On hold

- **Sinking funds** for yearly costs. On hold: grouping unrelated yearly costs (car insurance, gifts) into one fund didn't feel right. Revisit with a per-cost design if it comes up again.

## Smaller items

- JavaScript formatting: Prettier checks JSON/Markdown/YAML in CI; the legacy JS bundles under `public/` are not yet Prettier-formatted. Format them file by file as they are touched (never as a drive-by whole-file reformat), starting after the `page.js` split below.
- Split `public/page.js` incrementally (one workflow at a time, with parity tests) instead of in one big move.
- GitHub repo slugs (`household_finances`, `household_finances-releases`) still carry the pre-Larenest name. Renaming them on GitHub is a separate, deliberate step: it must move together with the desktop updater feed, the `RELEASES_TOKEN` scope, and every docs link, or updates break.
