# Changelog

Each release on the releases page uses its section below as its description. Add a new section (newest first) before releasing.
Headings must be exactly `## Desktop <version>` or `## Android <version>`.

## Unreleased

- iPhone: the app now needs iOS 16 or later (it was iOS 15). This comes from the app framework update (Capacitor 9); iPhones that can't update past iOS 15 (iPhone 6s, 6s Plus, 7, 7 Plus, first-generation SE) can't install new builds

## Desktop 1.0.48

- Text sizes now follow one small set of steps (from 19 different sizes on a desktop screen down to 9), so headings, labels and numbers line up more evenly; small print is a touch larger
- Results of an action (saved, synced, added budgets, couldn’t refresh, and errors that used to pop up a browser alert) now show as a short message at the bottom of the screen that a page refresh can’t wipe away
- Calendar link: with a link turned on, “Show amounts” and “Remind me the day before each bill” now change the link too (same address), not only the downloaded file
- Desktop: choosing “Someone already set it up on another computer” while this computer is hosting now asks first, since it stops Larenest for every device that connects here
- Connect screen: the Windows Firewall tip now names the entry Windows actually shows (Node.js), and the desktop app's connect screen no longer talks about “this phone”
- Shared balances: someone with a view-only login can still share balances from their own dashboard into a shared one, but can only add or remove their own. A login that can edit the dashboard can now also hide a shared balance (⚙ next to it under Shared with this dashboard), on top of choosing where it counts
- Security (Desktop and self-hosted server): sign-in tokens and the weekly-email password are no longer stored as plain text, a new data folder and its settings file are private to your account on Linux and Mac, and a few smaller hardening fixes. You stay signed in through the update
- Security (Desktop): pages from the computer you connect to can no longer use the app's setup features or send the window to another address; links to other sites open in your browser, and each trusted certificate is tied to that computer's address
- Security (Desktop and self-hosted server): SimpleFIN bank sync now only ever connects to public, secure (https) addresses, including the address SimpleFIN sends back and on every sync, and no longer follows redirects
- Security (Android and Desktop): when a computer you've connected to securely before suddenly answers only without encryption, the connect screen now stops and warns you instead of quietly switching, since another device on the Wi-Fi could be pretending to be your computer. Scanning the QR code is the safe way back
- Security: wrong-password limits are now counted per login and for the encryption password, so signing in correctly as yourself no longer resets the count of wrong guesses against someone else's login. After a few wrong tries in a row each answer also takes a little longer. Sign-in now refuses requests sent from other websites
- Fixed: bills paid by autopay (phone, insurance, loan payments) were counted as transfers and left out of spending. Only credit card payments count as transfers now
- Fixed: a credit card refund could be paired with an unrelated purchase or paycheck of the same amount and both would disappear as a transfer
- Fixed: after switching between Personal and Shared, the Business section could show (and save) the other dashboard’s businesses, and a layout change made just before switching could be saved into the other dashboard
- Docker: the key files for “Unlock automatically” and bank connections now live in their own volume (`/keys`), so updating the image no longer locks an encrypted database or drops bank connections. Add `- larenest-keys:/keys` to your compose file (see docs/LINUX.md); after this update you may need to unlock with your password and reconnect banks one last time
- Fixed: when a change couldn’t be saved (on a view-only dashboard, or when the computer running Larenest couldn’t be reached), the app could carry on as if it had saved. A banner now says the change wasn’t saved, and “Apply to selected” keeps the transactions that didn’t save selected so you can try again
- Fixed: Chase checking statements imported every row with the description “DEBIT” or “CREDIT” instead of the payee
- Fixed: a statement with one Amount column could import with every amount backwards (a savings statement that is mostly deposits, for example), and the same account could import one way one month and the other way the next. Larenest now reads the sign from rows like deposits, pay and purchases, and remembers it for that account
- Fixed: a split line with an amount but no category was dropped when saving, so the split no longer added up to the purchase. Business “Mark these” also no longer clears a purchase’s split or who-it’s-for shares
- Fixed: after switching between Personal and Shared, your own report tabs, an open transaction editor and a selection could carry over into the other dashboard
- Fixed: “Sync now” approved newly found bank accounts as if you had pressed Save accounts. New accounts now wait until you save them, as the screen says
- Desktop: when Larenest started at sign-in, “Open dashboard” in the tray and opening the app from its shortcut did nothing; they now open the window. A desktop app set to connect to another computer now shows its connect screen when that computer is off, instead of no window at all
- Faster loading: the app's files are now sent compressed (the main script goes from about 670 KB to 190 KB), and unchanged files aren't downloaded again
- “Where the income went”: the Rent or Mortgage slice is now orange instead of white, so it shows up on the light theme. The extra space between Getting started and the tabs is gone
- Fixed: “today” and “this month” were worked out in UTC, so in a US evening the app was already on tomorrow. A bill due today dropped off Upcoming bills in the late afternoon, a one-time bill added for today never reached the forecast, and on the last evening of a month “Spent this month” switched to the next, empty month. They now follow your own clock
- Fixed: a monthly bill on the 29th to 31st drifted into the next month and skipped February (Jan 31 went to Mar 3) in Upcoming bills, the forecast and the bills calendar. It now falls on the last day of short months and goes back to its own day after
- Fixed: the net worth chart dropped an account in the months between its balances (an account you record once a quarter, for example), which showed as false dips. Each account now keeps its last known balance until a newer one comes in
- Fixed: Business “Print or save as PDF” opened the summary but never showed the print dialog
- Fixed: saving a budget with the amount left blank saved it as $0; it now asks for an amount
- Fixed: choosing a different backup file after the “Yes, replace everything here” step kept the restore armed for the new file. Choosing a file now starts the check over
- Fixed: a link to the dashboard with an unusual ending after # could stop the dashboard from loading
- Deleting a holding, a home, vehicle or other asset, a typed-in transaction or a goal, and removing a confirmed bill or payday, now asks first. None of these can be undone
- Mac: the app now has the usual app and Edit menus, so Cmd+Q, Cmd+C and Cmd+V work, and clicking the Dock icon opens the window
- Business: clearer wording that the quarterly figures are your own set-aside targets, not tax advice. “Download tax packet” is now “Download records for your tax preparer”, and the estimates table says “Your target” and “Left of target”
- Settings: “Backup & restore”, “Data sources” and the shared-balance options no longer disappear until a reload after one failed request; they try again on their own. Holdings, Markets and Economy say they couldn’t reach the data right now instead of saying it isn’t available in this copy. If the very first request fails when the dashboard opens, it tries again instead of staying empty
- Phones: larger text and bigger tap targets (buttons, checkboxes, menus); the Getting started list folds to one line after you’ve seen it once (Show opens it), so the tabs are closer to the top; the + button no longer covers Import and Settings; Ignore moved into the transaction editor (tap a row) instead of a red button on every row
- Import history is folded by default, and balance-only records are grouped into one line per account that opens to show them. On phones each record now reads as a labelled card
- Settings, Arrange, Refresh, the menu, fold arrows and the small ⓘ and × buttons now use one set of line icons instead of text symbols, so they look the same on every device (Android no longer draws some as emoji)
- One colour palette everywhere: the phone and desktop connect screen now uses the Larenest terracotta instead of blue, the desktop window no longer flashes dark slate before the dashboard appears, and in dark mode the money rings use colours made for dark backgrounds
- Dates in Transactions, Biggest purchases, Import history, manual entries and the editor now read “Nov 27” (with the year only when it isn’t this year), like the bills list, instead of 2026-11-27. Downloaded files keep the 2026-11-27 form
- Business print-out: the header now says the records are for your tax preparer, not “a starting point for your tax return”

## Android 1.6.32

- Text sizes now follow one small set of steps (from 19 different sizes on a desktop screen down to 9), so headings, labels and numbers line up more evenly; small print is a touch larger
- Results of an action (saved, synced, added budgets, couldn’t refresh, and errors that used to pop up a browser alert) now show as a short message at the bottom of the screen that a page refresh can’t wipe away
- Calendar link: with a link turned on, “Show amounts” and “Remind me the day before each bill” now change the link too (same address), not only the downloaded file
- Connect screen: the Windows Firewall tip now names the entry Windows actually shows (Node.js), and the desktop app's connect screen no longer talks about “this phone”
- Android: Android's cloud backup of the app's data to your Google account is now off unless you turn it on in Settings → This phone → Cloud backup. Moving to a new phone with Android's transfer still brings your data along
- Shared balances: someone with a view-only login can still share balances from their own dashboard into a shared one, but can only add or remove their own. A login that can edit the dashboard can now also hide a shared balance (⚙ next to it under Shared with this dashboard), on top of choosing where it counts
- Security (Android): links from your computer's pages to other websites now open in your browser instead of inside the app, only the app's own start screen can trust a computer's certificate, and each trusted certificate is tied to that computer's address
- Security (Android and Desktop): when a computer you've connected to securely before suddenly answers only without encryption, the connect screen now stops and warns you instead of quietly switching, since another device on the Wi-Fi could be pretending to be your computer. Scanning the QR code is the safe way back
- Security: wrong-password limits are now counted per login and for the encryption password, so signing in correctly as yourself no longer resets the count of wrong guesses against someone else's login. After a few wrong tries in a row each answer also takes a little longer. Sign-in now refuses requests sent from other websites
- Fixed: bills paid by autopay (phone, insurance, loan payments) were counted as transfers and left out of spending. Only credit card payments count as transfers now
- Fixed: a credit card refund could be paired with an unrelated purchase or paycheck of the same amount and both would disappear as a transfer
- Fixed: after switching between Personal and Shared, the Business section could show (and save) the other dashboard’s businesses, and a layout change made just before switching could be saved into the other dashboard
- Fixed: when a change couldn’t be saved (on a view-only dashboard, or when the computer running Larenest couldn’t be reached), the app could carry on as if it had saved. A banner now says the change wasn’t saved, and “Apply to selected” keeps the transactions that didn’t save selected so you can try again
- Fixed: Chase checking statements imported every row with the description “DEBIT” or “CREDIT” instead of the payee
- Fixed: a statement with one Amount column could import with every amount backwards (a savings statement that is mostly deposits, for example), and the same account could import one way one month and the other way the next. Larenest now reads the sign from rows like deposits, pay and purchases, and remembers it for that account
- Fixed: a split line with an amount but no category was dropped when saving, so the split no longer added up to the purchase. Business “Mark these” also no longer clears a purchase’s split or who-it’s-for shares
- Fixed: after switching between Personal and Shared, your own report tabs, an open transaction editor and a selection could carry over into the other dashboard
- Fixed: “Sync now” approved newly found bank accounts as if you had pressed Save accounts. New accounts now wait until you save them, as the screen says
- Faster loading: the app's files are now sent compressed (the main script goes from about 670 KB to 190 KB), and unchanged files aren't downloaded again
- “Where the income went”: the Rent or Mortgage slice is now orange instead of white, so it shows up on the light theme. The extra space between Getting started and the tabs is gone
- Fixed: “today” and “this month” were worked out in UTC, so in a US evening the app was already on tomorrow. A bill due today dropped off Upcoming bills in the late afternoon, a one-time bill added for today never reached the forecast, and on the last evening of a month “Spent this month” switched to the next, empty month. They now follow your own clock
- Fixed: a monthly bill on the 29th to 31st drifted into the next month and skipped February (Jan 31 went to Mar 3) in Upcoming bills, the forecast and the bills calendar. It now falls on the last day of short months and goes back to its own day after
- Fixed: the net worth chart dropped an account in the months between its balances (an account you record once a quarter, for example), which showed as false dips. Each account now keeps its last known balance until a newer one comes in
- Fixed: Business “Print or save as PDF” opened the summary but never showed the print dialog
- Fixed: saving a budget with the amount left blank saved it as $0; it now asks for an amount
- Fixed: choosing a different backup file after the “Yes, replace everything here” step kept the restore armed for the new file. Choosing a file now starts the check over
- Fixed: a link to the dashboard with an unusual ending after # could stop the dashboard from loading
- Deleting a holding, a home, vehicle or other asset, a typed-in transaction or a goal, and removing a confirmed bill or payday, now asks first. None of these can be undone
- Business: clearer wording that the quarterly figures are your own set-aside targets, not tax advice. “Download tax packet” is now “Download records for your tax preparer”, and the estimates table says “Your target” and “Left of target”
- Settings: “Backup & restore”, “Data sources” and the shared-balance options no longer disappear until a reload after one failed request; they try again on their own. Holdings, Markets and Economy say they couldn’t reach the data right now instead of saying it isn’t available in this copy. If the very first request fails when the dashboard opens, it tries again instead of staying empty
- Phones: larger text and bigger tap targets (buttons, checkboxes, menus); the Getting started list folds to one line after you’ve seen it once (Show opens it), so the tabs are closer to the top; the + button no longer covers Import and Settings; Ignore moved into the transaction editor (tap a row) instead of a red button on every row
- Import history is folded by default, and balance-only records are grouped into one line per account that opens to show them. On phones each record now reads as a labelled card
- Settings, Arrange, Refresh, the menu, fold arrows and the small ⓘ and × buttons now use one set of line icons instead of text symbols, so they look the same on every device (Android no longer draws some as emoji)
- One colour palette everywhere: the phone and desktop connect screen now uses the Larenest terracotta instead of blue, the desktop window no longer flashes dark slate before the dashboard appears, and in dark mode the money rings use colours made for dark backgrounds
- Dates in Transactions, Biggest purchases, Import history, manual entries and the editor now read “Nov 27” (with the year only when it isn’t this year), like the bills list, instead of 2026-11-27. Downloaded files keep the 2026-11-27 form
- Business print-out: the header now says the records are for your tax preparer, not “a starting point for your tax return”

## Desktop 1.0.47

- Fixed: the Business section, the business picker in Edit transaction and business tiles disappeared in the last update, as if no business had been added. Your businesses and business-marked transactions were never removed; they show again after this update
- Fixed: the Subscriptions & recurring bills section and bill reminders could fail to show in the last update
- Fixed: when you edited several transactions in a row, the Edit transaction panel could keep showing the previous transaction’s date, amount and description (and its receipts, split and rule text). It now always shows the one you opened

## Android 1.6.31

- Fixed: the Business section, the business picker in Edit transaction and business tiles disappeared in the last update, as if no business had been added. Your businesses and business-marked transactions were never removed; they show again after this update
- Fixed: the Subscriptions & recurring bills section and bill reminders could fail to show in the last update
- Fixed: when you edited several transactions in a row, the Edit transaction panel could keep showing the previous transaction’s date, amount and description (and its receipts, split and rule text). It now always shows the one you opened
- Android: the app now needs Android 8.0 or newer. Version 1.6.30 tried to bring back Android 7 but it would not open on Android 7 phones. 1.6.28 is the last version for Android 7

## Android 1.6.30

- Fixed: this update again supports Android 7 phones. The previous update had raised the minimum to Android 8 by accident; everything else is the same as 1.6.29

## Android 1.6.29

- Subscriptions & recurring bills: weekly, every-2-weeks and yearly charges are now caught (not just monthly ones), each shows how often it comes, and the yearly cost, upcoming bills, forecast and bill reminders use the right schedule
- Needs attention: a one-time heads-up when a new recurring charge or subscription first shows up, instead of it quietly joining the list
- Spending pace alerts now also cover individual stores (not subscriptions or regular bills), with a setting to turn that part off, and a single regular bill like rent no longer counts as "running ahead" early in the month
- Spending by vendor: "Price history" in each vendor's ⋯ menu shows what a visit there cost, month by month, over the last 2 years, and a "Getting pricier per visit" line points out stores whose average purchase went up 10% or more
- Subscriptions & recurring bills: "Price history" in each row's ⋯ menu charts every charge from the last 3 years
- Backup files can be protected with a password before they're saved or shared (phones and the browser), and restoring asks for it
- Android/iPhone (phone-only mode): a reminder notification to save a backup file off the phone, every week, 2 weeks (default) or month
- Weekly email summary: lists categories and stores running ahead of usual this month
- Android: a new phone alert for a category or store running well ahead of its usual month (Settings → Phone alerts)
- Subscriptions & recurring bills: a "Make it a bill" button adds a detected charge to Confirmed bills & paydays with its usual amount, how often and next date, so the forecast uses it
- Shared dashboards: one purchase can be marked as all for one person, or given its own % split, from the transaction editor ("Who it's for"); Who paid what and Settling up count it that way
- Upcoming bills: "Download calendar file" saves the next 12 months of bills and confirmed paydays as a calendar file to import into Google Calendar, Outlook or Apple Calendar, with or without amounts. Calendar reminders are off unless you tick "Remind me the day before each bill"
- Year in review: "Make a share card" draws an image of your year to save or post, with percentages and ranks only and never dollar amounts (share of income kept, best month, top categories by share, changes vs last year, and optionally your most-visited store). It's made on your device and nothing is uploaded
- Phone setup is calmer: one walkthrough that finishes on the Overview tab at the top of the page, with a new Simple-or-Full step explaining each view and where to change it later (⚙ Settings → View)
- Fixed: bill-reminder permission no longer pops up on its own during setup or browsing; it only asks when you turn reminders on, and reminders start off
- Switching tabs now lands at the top of the page
- Updated the app's underlying framework (Capacitor 9) with code shrinking on release builds. No user-visible change

## Desktop 1.0.46

- Subscriptions & recurring bills: weekly, every-2-weeks and yearly charges are now caught (not just monthly ones), each shows how often it comes, and the yearly cost, upcoming bills, forecast and bill reminders use the right schedule
- Needs attention: a one-time heads-up when a new recurring charge or subscription first shows up, instead of it quietly joining the list
- Spending pace alerts now also cover individual stores (not subscriptions or regular bills), with a setting to turn that part off, and a single regular bill like rent no longer counts as "running ahead" early in the month
- Spending by vendor: "Price history" in each vendor's ⋯ menu shows what a visit there cost, month by month, over the last 2 years, and a "Getting pricier per visit" line points out stores whose average purchase went up 10% or more
- Subscriptions & recurring bills: "Price history" in each row's ⋯ menu charts every charge from the last 3 years
- Desktop: "Encrypt the cloud copies" (Host options → Data & backups) seals each backup in your cloud folder with its own backup password and recovery key, even when data-folder encryption is off; readable copies already there are removed
- Desktop: guided restore. Pick a backup (a local copy or an encrypted cloud copy), enter its password if needed, and Larenest puts it in place, keeping what was there first. The setup screen on a new computer offers the same, so moving to a new PC is one step
- Backup files can be protected with a password before they're saved or shared (phones and the browser), and restoring asks for it
- Weekly email summary: lists categories and stores running ahead of usual this month
- Subscriptions & recurring bills: a "Make it a bill" button adds a detected charge to Confirmed bills & paydays with its usual amount, how often and next date, so the forecast uses it
- Shared dashboards: one purchase can be marked as all for one person, or given its own % split, from the transaction editor ("Who it's for"); Who paid what and Settling up count it that way
- Upcoming bills: "Download calendar file" saves the next 12 months of bills and confirmed paydays as a calendar file to import into Google Calendar, Outlook or Apple Calendar, with or without amounts. Calendar reminders are off unless you tick "Remind me the day before each bill"
- PC host: a private "Calendar link" a calendar app can subscribe to so bills stay up to date on their own; you can make a new link or turn it off any time (Google Calendar can only use links reachable on the internet, so use the file for Google)
- Year in review: "Make a share card" draws an image of your year to save or post, with percentages and ranks only and never dollar amounts (share of income kept, best month, top categories by share, changes vs last year, and optionally your most-visited store). It's made on your device and nothing is uploaded
- Switching tabs now lands at the top of the page
- Fixed: on rare fresh installs the generated HTTPS certificate could be rejected, leaving HTTPS off

## Android 1.6.28

- Security/hardening: closed out the findings from the 2026-12-10 code review — bank-sync setup can no longer be pointed at an address on the server's own network, credential files are always permissioned to the owner only, CSV/spreadsheet exports neutralize values that would otherwise run as a formula when opened, a data field that happened to resemble already-encrypted text can no longer slip past encryption-at-rest unencrypted, outgoing email no longer accepts an address containing a line break, and SimpleFIN/Plaid bank-sync credentials are now encrypted at rest with a machine-bound key independent of the database encryption toggle. No user-visible change.
- Receipt capture: the scanned vendor name now prefers the plain typed business name over a stylized logo line when both are on the receipt, and checks every early line (not just the first) against vendor names already in this book before guessing
- Android/iPhone: opening a transaction to edit it now adds a step the phone's back button understands — pressing back closes the editor and returns you to the transaction list, instead of leaving the app
- Transactions: on phones, the list no longer needs a sideways scroll to see the amount, category or Edit/Ignore buttons — everything now fits the screen width
- Accounts: editing an account now shows just the basics (name, type, rate, owner) with everything else — notes, sharing, merging duplicates, closing an account — tucked behind a "More options" disclosure, so a quick edit isn't a wall of fields
- Simple view is now actually simpler, not just Full with some tabs removed: the account and transaction editors drop their advanced fields (merging, sharing, splitting a purchase, assigning to a business, making a rule), the customization tools (Arrange, + Report, Columns, Merge categories, Rules) are hidden, and Everything shows your accounts, budget and transactions first instead of Full's leftover order

## Desktop 1.0.45

- Security/hardening: closed out the findings from the 2026-12-10 code review — bank-sync setup can no longer be pointed at an address on the server's own network, credential files are always permissioned to the owner only, CSV/spreadsheet exports neutralize values that would otherwise run as a formula when opened, a data field that happened to resemble already-encrypted text can no longer slip past encryption-at-rest unencrypted, outgoing email no longer accepts an address containing a line break, and SimpleFIN/Plaid bank-sync credentials are now encrypted at rest with a machine-bound key independent of the database encryption toggle. No user-visible change.
- Security/hardening: the Desktop app's underlying Electron runtime is updated to close out 32 known security advisories that had built up against the older version. No user-visible change.
- Receipt capture: the scanned vendor name now prefers the plain typed business name over a stylized logo line when both are on the receipt, and checks every early line (not just the first) against vendor names already in this book before guessing
- Accounts: editing an account now shows just the basics (name, type, rate, owner) with everything else — notes, sharing, merging duplicates, closing an account — tucked behind a "More options" disclosure, so a quick edit isn't a wall of fields
- Simple view is now actually simpler, not just Full with some tabs removed: the account and transaction editors drop their advanced fields (merging, sharing, splitting a purchase, assigning to a business, making a rule), the customization tools (Arrange, + Report, Columns, Merge categories, Rules) are hidden, and Everything shows your accounts, budget and transactions first instead of Full's leftover order

## Android 1.6.27

- Android/iPhone: the very first time you open the app, it now asks plainly whether you're connecting to a computer that already has Larenest, or keeping everything on this phone — instead of landing on the "enter a server address" form as if a server already exists
- Transactions: dragging a column border now resizes it like a spreadsheet instead of just stretching the table, and the sheet always fills the available width instead of sometimes needing a sideways scroll just to reach Edit
- Receipt capture: when the scanned store name doesn't quite match anything, we check it against vendor names already in this book and suggest the close one, so a logo or stylized font that reads wrong (e.g. "Hy-Vee" as "Ilvee") gets fixed automatically once that vendor has shown up before
- Settings: the main settings box for a dashboard now always shows first, above Business and Help & feedback, and its settings are grouped under labels (General, Display & layout, This phone, Other dashboards & server, Alerts, Categories & sections) instead of one long flat list
- Needs attention: after you've typed in 10 or more income/expense entries by hand, a one-time tip points out that importing a statement or turning on bank sync can save the retyping
- Transactions: click the vendor name, or anywhere else on a row, to open that transaction — no need to find the Edit button
- Needs attention: once you've recategorized the same vendor to the same category by hand more than once, a one-time nudge offers to make a rule for it, pre-filled and ready to save

## Desktop 1.0.44

- Transactions: dragging a column border now resizes it like a spreadsheet instead of just stretching the table, and the sheet always fills the available width instead of sometimes needing a sideways scroll just to reach Edit
- Receipt capture: when the scanned store name doesn't quite match anything, we check it against vendor names already in this book and suggest the close one, so a logo or stylized font that reads wrong (e.g. "Hy-Vee" as "Ilvee") gets fixed automatically once that vendor has shown up before
- Settings: the main settings box for a dashboard now always shows first, above Business and Help & feedback, and its settings are grouped under labels (General, Display & layout, This phone, Other dashboards & server, Alerts, Categories & sections) instead of one long flat list
- Needs attention: after you've typed in 10 or more income/expense entries by hand, a one-time tip points out that importing a statement or turning on bank sync can save the retyping
- Transactions: click the vendor name, or anywhere else on a row, to open that transaction — no need to find the Edit button
- Needs attention: once you've recategorized the same vendor to the same category by hand more than once, a one-time nudge offers to make a rule for it, pre-filled and ready to save

## Android 1.6.26

- Everything's default section order now follows the tabs; customized layouts are kept
- Choose how many transactions to show initially on each device; Show more still reveals additional rows
- Rules can be collapsed, and their open or closed state is remembered on this device
- On Everything, the navigation highlights the category currently being viewed while you scroll
- Waiting receipts are collapsed by default, and their open or closed state is remembered on this device
- Take a receipt photo with the camera or choose an existing photo or PDF
- Choose an optional category and business for a receipt; matching transactions use those choices and flag differences for review
- Show the selected receipt photo or PDF immediately, before it is saved
- Improved spacing around the receipt-saved confirmation

## Desktop 1.0.43

- Everything's default section order now follows the tabs; customized layouts are kept
- Choose how many transactions to show initially on each device; Show more still reveals additional rows
- Rules can be collapsed, and their open or closed state is remembered on this device
- On Everything, the navigation highlights the category currently being viewed while you scroll
- Waiting receipts are collapsed by default, and their open or closed state is remembered on this device
- Take a receipt photo with the camera or choose an existing photo or PDF
- Choose an optional category and business for a receipt; matching transactions use those choices and flag differences for review
- Show the selected receipt photo or PDF immediately, before it is saved
- Improved spacing around the receipt-saved confirmation

## Android 1.6.25

- Save receipts before their transactions arrive, correct the scanned details and tip, and review or attach waiting receipts; confident single matches attach automatically
- Fixed: when resolving a possible duplicate transaction (bank sync vs. a statement or hand-typed entry), a receipt photo on the copy being dropped now moves to the copy that stays, instead of being orphaned

## Desktop 1.0.42

- Save receipts before their transactions arrive, correct the scanned details and tip, and review or attach waiting receipts; confident single matches attach automatically
- Fixed: when resolving a possible duplicate transaction (bank sync vs. a statement or hand-typed entry), a receipt photo on the copy being dropped now moves to the copy that stays, instead of being orphaned

## Android 1.6.24

- Fixed: an investment account that hasn't had a new statement yet this month now stays in the Investments tile and chart totals (using its last known balance), instead of dropping out until its next update
- The "shared" badge now shows → for an account or asset you're sharing out to another dashboard and ← for one shared in from another, in blue and orange, instead of the same ⇄ for both

## Desktop 1.0.41

- Fixed: an investment account that hasn't had a new statement yet this month now stays in the Investments tile and chart totals (using its last known balance), instead of dropping out until its next update
- The "shared" badge now shows → for an account or asset you're sharing out to another dashboard and ← for one shared in from another, in blue and orange, instead of the same ⇄ for both
- Phones connecting to a computer running Larenest: the section menus at the top no longer push the ⚙ button off the edge of the screen, spread across the full width instead of bunching up on the left, and the investment returns table scrolls sideways instead of running off the screen (already in Android 1.6.22/1.6.23; this brings the computer-hosted pages up to the same fix)

## Android 1.6.23

- Phones: the section menus at the top spread across the full width instead of bunching up on the left

## Android 1.6.22

- iPhone app: the Scan QR code button now shows on the Connect screen (the app's own add-ons, like QR reading, receipt scanning and Face ID lock, could load too late for the page to see them)
- Phone apps: while your server's page loads, the app shows where it's going and a Back to connect screen button. If the connection drops mid-load (say the phone switches networks), you get the connect screen with what went wrong instead of a blank screen that stayed blank after reopening
- iPhone app: the connect screen no longer sits under the clock and battery, and Switch server now goes back to the connect screen
- Large phones (iPhone Pro Max and similar): the section menus at the top no longer push the ⚙ button off the edge of the screen, and the new investment returns table scrolls sideways instead of running off the screen

## Android 1.6.21

- **Bulk edit in Transactions:** tick Select, choose transactions (or all shown), then set their category, add a tag, change the type or one-time, or hide them, all at once
- **Move from Mint, Monarch, YNAB or Empower:** import their transaction export as is. Larenest recognises the file, splits it by account and keeps each transaction's category, tags and notes
- **Investment returns:** under Investment accounts, each account's gain for the period with the money you put in taken out, found on statements or bank transfers, or entered as a monthly amount for paycheck 401(k) deposits
- **Donations category:** gifts to charities, churches and nonprofits are filed under Donations automatically, and the Taxes summary counts them as charitable giving

## Desktop 1.0.40

- **Bulk edit in Transactions:** tick Select, choose transactions (or all shown), then set their category, add a tag, change the type or one-time, or hide them, all at once
- **Move from Mint, Monarch, YNAB or Empower:** import their transaction export as is. Larenest recognises the file, splits it by account and keeps each transaction's category, tags and notes
- **Investment returns:** under Investment accounts, each account's gain for the period with the money you put in taken out, found on statements or bank transfers, or entered as a monthly amount for paycheck 401(k) deposits
- **Donations category:** gifts to charities, churches and nonprofits are filed under Donations automatically, and the Taxes summary counts them as charitable giving

## Android 1.6.20

- Fixed: Scan QR code on the Android app could do nothing when tapped. It now opens Google's own scanner screen (no camera permission needed)
- iPhone app: Scan QR code now works too: take a photo of the code on your computer's screen and the app reads it

## Desktop 1.0.39

- **Spending pace alerts:** a heads-up in Needs attention when a category is running well ahead of its usual month (compared with the same point in your last 3 months), at most once a week per category. Set how far ahead counts (default 50%), or turn it off, in Settings for this dashboard
- Accessibility: every form field now has a name screen readers can read out (33 settings and editor fields didn't), messages like "Saved" are announced, and the page language follows the app language. Checked at large text sizes on a phone-sized screen with no sideways scrolling
- A gentle "How's Larenest going?" note in Needs attention after a week of use (and once more after six weeks), with a Send feedback button. Dismiss it and it stays gone
- CSV import reads more bank files: semicolon- and tab-separated files, comma decimals (4,50), title lines above the table, and day-first dates (31/10/2026). Two new choices in the column picker, "Column names are in" and "Dates are", for files it can't work out on its own; they're remembered per account with the other column choices
- The category suggestions list shows each category once: no more "Health/medical" next to your "Health/Medical", and merged names aren't offered
- Merge categories is easier to find: a Merge categories button in Transactions, and links on Spending by category and Budget, open it in Settings
- New setting: hide pending charges from bank sync (Settings for this dashboard → Pending charges). They're never counted either way
- **Pending transactions from bank sync:** charges your bank hasn't posted yet show in a Pending list at the top of Transactions, and as "Pending: $X" under each account. They aren't counted in budgets or totals, and each one leaves the list when it posts, so nothing shows twice
- **Tip and hold check:** when a charge posts well above its pending amount (a big tip, or a gas station or hotel hold that grew), it's flagged in Needs attention. You choose how much counts (default 30% and $2), or turn it off, in Settings for this dashboard
- Bank sync settings now explain the timing: SimpleFIN gets new transactions from your banks about once a day, and Larenest checks SimpleFIN about every 6 hours

## Android 1.6.19

- **Spending pace alerts:** a heads-up in Needs attention when a category is running well ahead of its usual month (compared with the same point in your last 3 months), at most once a week per category. Set how far ahead counts (default 50%), or turn it off, in Settings for this dashboard
- Accessibility: every form field now has a name screen readers can read out (33 settings and editor fields didn't), messages like "Saved" are announced, and the page language follows the app language. Checked at large text sizes on a phone-sized screen with no sideways scrolling
- A gentle "How's Larenest going?" note in Needs attention after a week of use (and once more after six weeks), with a Send feedback button. Dismiss it and it stays gone
- CSV import reads more bank files: semicolon- and tab-separated files, comma decimals (4,50), title lines above the table, and day-first dates (31/10/2026). Two new choices in the column picker, "Column names are in" and "Dates are", for files it can't work out on its own; they're remembered per account with the other column choices
- The category suggestions list shows each category once: no more "Health/medical" next to your "Health/Medical", and merged names aren't offered
- Merge categories is easier to find: a Merge categories button in Transactions, and links on Spending by category and Budget, open it in Settings
- New setting: hide pending charges from bank sync (Settings for this dashboard → Pending charges). They're never counted either way
- **Pending transactions from bank sync:** charges your bank hasn't posted yet show in a Pending list at the top of Transactions, and as "Pending: $X" under each account. They aren't counted in budgets or totals, and each one leaves the list when it posts, so nothing shows twice
- **Tip and hold check:** when a charge posts well above its pending amount (a big tip, or a gas station or hotel hold that grew), it's flagged in Needs attention. You choose how much counts (default 30% and $2), or turn it off, in Settings for this dashboard
- Bank sync settings now explain the timing: SimpleFIN gets new transactions from your banks about once a day, and Larenest checks SimpleFIN about every 6 hours

## Desktop 1.0.38

- **Merge categories** (⚙ Settings → Settings for this dashboard): combine two names that mean the same thing, like Health/Medical and Health/medical. Look-alike names are suggested for you. The old name counts as the new one in transactions, budgets and reports, and Undo brings it back

## Android 1.6.18

- **Merge categories** (⚙ Settings → Settings for this dashboard): combine two names that mean the same thing, like Health/Medical and Health/medical. Look-alike names are suggested for you. The old name counts as the new one in transactions, budgets and reports, and Undo brings it back

## Desktop 1.0.37

- Fixed: possible duplicates weren't found when a statement and bank sync used different names for the same (merged) account, such as "Hills Bank Checking" and "Hills Bank"
- Bank sync: the first sync now brings in up to 90 days of history (was 60), where the bank provides it
- Settings: every group (This dashboard, Bank & data connections, People & devices and so on) can be folded; what you fold is remembered on that device
- Settings: removed a stray "Show" button next to the Logins box
- Desktop app: the daily update check now also happens on a computer that sleeps overnight (it checks when the app starts and once a day)
- Settings for this dashboard: tidier layout, with labels in one column and each setting's explanation in small text under it
- Transaction editor: a little more space between fields; the receipts heading now says Receipts
- Business: editing a business transaction (for example to add a receipt) now returns you to Business transactions, at the same spot, after you save or cancel

## Android 1.6.17

- Fixed: possible duplicates weren't found when a statement and bank sync used different names for the same (merged) account, such as "Hills Bank Checking" and "Hills Bank"
- Bank sync: the first sync now brings in up to 90 days of history (was 60), where the bank provides it
- Settings: every group (This dashboard, Bank & data connections, People & devices and so on) can be folded; what you fold is remembered on that device
- Settings: removed a stray "Show" button next to the Logins box
- Desktop app: the daily update check now also happens on a computer that sleeps overnight (it checks when the app starts and once a day)
- Settings for this dashboard: tidier layout, with labels in one column and each setting's explanation in small text under it
- Transaction editor: a little more space between fields; the receipts heading now says Receipts
- Business: editing a business transaction (for example to add a receipt) now returns you to Business transactions, at the same spot, after you save or cancel

## Desktop 1.0.36

- **Receipts can be PDFs** (e-receipts and invoices): attach them to transactions and manual entries; a PDF receipt fills in the store, date and total on any device
- Fixed: adding a JPG or PNG receipt photo was refused (and saved photos didn't show) when using the dashboard from the PC server
- Fixed: a receipt added in Add income or an expense by hand wasn't kept with the entry
- Host options: spacing next to Connect a phone
- Phones: the Business tab's download buttons are an even, full-width stack

## Android 1.6.16

- **Receipts can be PDFs** (e-receipts and invoices): attach them to transactions and manual entries; a PDF receipt fills in the store, date and total on any device
- Fixed: adding a JPG or PNG receipt photo was refused (and saved photos didn't show) when using the dashboard from the PC server
- Fixed: a receipt added in Add income or an expense by hand wasn't kept with the entry
- Host options: spacing next to Connect a phone
- Phones: the Business tab's download buttons are an even, full-width stack

## Desktop 1.0.35

- **Logins (server owner):** see everyone else who can sign in, set a new password for someone who forgot theirs, or remove a login, from ⚙ Settings in any browser
- **Moving to the https:// address keeps this device's settings** (language, layout, open sections); the old http:// address now carries them over automatically
- **Year in review:** savings rate by month, net worth over the year, biggest category changes vs last year, and top vendors with visits and average spend
- **Copy settings to another dashboard:** layout, chart colors, custom reports, top-row tiles and display choices (⚙ Settings)
- **Subscriptions:** catches slow price creep (a charge that costs 5%+ more than a year ago, with the extra per year), marks rising ones ↑, and 🔔 reminders to cancel, call about the price or review a subscription on a date you pick (Needs attention, and a phone notification when bill reminders are on)
- **App lock (phone-only mode):** a PIN, plus fingerprint or Face ID, whenever the app opens or after time in the background
- **Scan a receipt:** in Add income or an expense by hand, take a photo and the phone fills in the store, date and total; the photo is kept with the entry. Reading the text happens on the phone (Android and iPhone apps)
- **iPhone home-screen widget:** this month's budget and the next bills
- Spanish (beta): the summary line, custom reports, debt and retirement notes, backups, email and Plaid setup, bank download steps and "How the numbers are worked out" are now translated
- Phones: the "Warn me below" box on the cash forecast no longer stretches tall

## Android 1.6.15

- **Logins (server owner):** see everyone else who can sign in, set a new password for someone who forgot theirs, or remove a login, from ⚙ Settings in any browser
- **Moving to the https:// address keeps this device's settings** (language, layout, open sections); the old http:// address now carries them over automatically
- **Year in review:** savings rate by month, net worth over the year, biggest category changes vs last year, and top vendors with visits and average spend
- **Copy settings to another dashboard:** layout, chart colors, custom reports, top-row tiles and display choices (⚙ Settings)
- **Subscriptions:** catches slow price creep (a charge that costs 5%+ more than a year ago, with the extra per year), marks rising ones ↑, and 🔔 reminders to cancel, call about the price or review a subscription on a date you pick (Needs attention, and a phone notification when bill reminders are on)
- **App lock (phone-only mode):** a PIN, plus fingerprint or Face ID, whenever the app opens or after time in the background
- **Scan a receipt:** in Add income or an expense by hand, take a photo and the phone fills in the store, date and total; the photo is kept with the entry. Reading the text happens on the phone (Android and iPhone apps)
- **iPhone home-screen widget:** this month's budget and the next bills
- Spanish (beta): the summary line, custom reports, debt and retirement notes, backups, email and Plaid setup, bank download steps and "How the numbers are worked out" are now translated
- Phones: the "Warn me below" box on the cash forecast no longer stretches tall

## Desktop 1.0.34

- **Delete my login:** people who joined a server with an invite can delete their own login from the ☰ account menu (it asks for the password). Budgets stay for the others who use them; the login that set up the server can't be deleted this way
- iPhone: the camera permission message now mentions scanning the server's QR code as well as receipt photos
- Mac and iPhone apps are now built with Xcode 27 and the iOS 27 / macOS 27 SDKs

## Android 1.6.14

- **Delete my login:** people who joined a server with an invite can delete their own login from the ☰ account menu (it asks for the password). Budgets stay for the others who use them; the login that set up the server can't be deleted this way
- iPhone: the camera permission message now mentions scanning the server's QR code as well as receipt photos
- Mac and iPhone apps are now built with Xcode 27 and the iOS 27 / macOS 27 SDKs

## Desktop 1.0.33

- **Español (beta):** choose it under ⚙ Settings → Language. Most screens are translated, including the built-in example categories; categories and budget items you create stay as you typed them. Some longer help text is still in English
- **Local prices follow your state:** choose it under ⚙ Settings → Data sources. Home prices, home electricity, gas prices and inflation by category then use your state and region; without one they show US figures. Previously these were fixed to one area
- Privacy: removed example names, local business names and setup notes left over from the developer's own data. Vendor cleanup now strips city names using the state code instead of a fixed list of cities

## Android 1.6.13

- **Español (beta):** choose it under ⚙ Settings → Language. Most screens are translated, including the built-in example categories; categories and budget items you create stay as you typed them. Some longer help text is still in English
- **Local prices follow your state:** choose it under ⚙ Settings → Data sources. Home prices, home electricity, gas prices and inflation by category then use your state and region; without one they show US figures. Previously these were fixed to one area
- Privacy: removed example names, local business names and setup notes left over from the developer's own data. Vendor cleanup now strips city names using the state code instead of a fixed list of cities

## Desktop 1.0.32

- **Possible duplicates:** when bank sync brings in a purchase that's already there from a statement or typed in by hand (same account and amount, a few days apart, often a pending charge that posted later), Needs attention points to a list where you keep one copy, keep all the bank-sync copies at once, or mark a pair as not duplicates
- **Notes on transactions:** add a note in the transaction editor (up to 500 characters). Notes show under the vendor, are searchable, and are included in the business and tax packet downloads
- Home, vehicles and other assets shared from another dashboard now show in that list too, marked ⇄
- Fixed: the Net worth tile (and the Cash & investments card) now match the Accounts list: they include your home, vehicles and other assets, and accounts shared into the dashboard
- Account tiles include accounts shared into the dashboard ("incl. $X shared ⇄"), following each share's counted-here checkboxes; new **Home, vehicles & other** tile, on the Accounts tab by default

## Android 1.6.12

- **Possible duplicates:** when bank sync brings in a purchase that's already there from a statement or typed in by hand (same account and amount, a few days apart, often a pending charge that posted later), Needs attention points to a list where you keep one copy, keep all the bank-sync copies at once, or mark a pair as not duplicates
- **Notes on transactions:** add a note in the transaction editor (up to 500 characters). Notes show under the vendor, are searchable, and are included in the business and tax packet downloads
- Home, vehicles and other assets shared from another dashboard now show in that list too, marked ⇄
- Fixed: the Net worth tile (and the Cash & investments card) now match the Accounts list: they include your home, vehicles and other assets, and accounts shared into the dashboard
- Account tiles include accounts shared into the dashboard ("incl. $X shared ⇄"), following each share's counted-here checkboxes; new **Home, vehicles & other** tile, on the Accounts tab by default

## Desktop 1.0.31

- **Business features** for freelancers and side businesses without an LLC (⚙ Settings → This dashboard → Business; hidden until you add one):
  - mark transactions as business, one at a time, in bulk by text or account, or with a rule; a business share % for mixed costs (e.g. 30% of a phone bill); more than one business
  - IRS Schedule C lines picked from the category, or chosen yourself; business income and net profit
  - Business tab: profit and loss, transactions with ⚠ missing-receipt flags, quarterly estimated taxes with due dates and a Needs attention reminder, mileage log at the IRS rate, home office (simplified method)
  - business tiles; downloads as CSV, or print / save as PDF
  - **Download tax packet (ZIP)**: one file for your tax preparer, with the Schedule C summary, business transactions, every transaction for the year (business and personal), mileage log, estimated payments, a printable summary and the receipt photos
  - optional extras, folded away until you open them: business-only accounts, inventory and cost of goods sold for product sellers, vehicle details (Part IV) and standard-rate vs actual car costs, last year's tax for the safe harbor, and estimated payments already made
- Desktop app: **Check for updates** and the version number are now in ⚙ Settings, so computers that connect to another host can update without the hidden menu
- More account types: Roth 401(k), Solo 401(k), TSP, Coverdell ESA, UTMA/UGMA, ABLE account, annuity and Treasury bonds (investments), and FSA (cash)
- Mac app: signed and notarized by Apple, so it opens without the "unidentified developer" warning

## Android 1.6.11

- **Business features** for freelancers and side businesses without an LLC (⚙ Settings → This dashboard → Business; hidden until you add one):
  - mark transactions as business, one at a time, in bulk by text or account, or with a rule; a business share % for mixed costs (e.g. 30% of a phone bill); more than one business
  - IRS Schedule C lines picked from the category, or chosen yourself; business income and net profit
  - Business tab: profit and loss, transactions with ⚠ missing-receipt flags, quarterly estimated taxes with due dates and a Needs attention reminder, mileage log at the IRS rate, home office (simplified method)
  - business tiles; downloads as CSV, or print / save as PDF
  - **Download tax packet (ZIP)**: one file for your tax preparer, with the Schedule C summary, business transactions, every transaction for the year (business and personal), mileage log, estimated payments, a printable summary and the receipt photos
  - optional extras, folded away until you open them: business-only accounts, inventory and cost of goods sold for product sellers, vehicle details (Part IV) and standard-rate vs actual car costs, last year's tax for the safe harbor, and estimated payments already made
- Desktop app: **Check for updates** and the version number are now in ⚙ Settings, so computers that connect to another host can update without the hidden menu
- More account types: Roth 401(k), Solo 401(k), TSP, Coverdell ESA, UTMA/UGMA, ABLE account, annuity and Treasury bonds (investments), and FSA (cash)

## Desktop 1.0.30

- Encrypt the data folder (optional, Settings → Backup & privacy): a password protects transactions, budgets, receipts, Google Sheets history and the activity log. You get a one-time recovery key; change the password any time; turn it off again
- Unlock automatically when this computer starts (host setting). Without it, after a restart the app shows an unlock page and bank sync, email summaries and backups wait until someone unlocks. Docker/Linux can unlock at startup with HF_ENC_PASSWORD. Backups made before encryption can be deleted from the same place
- Tiles now show charts: trend lines for account balances and net worth, month bars for spending, income and savings rate, a meter for budget used, and short lists (top categories, unusual spending, budgets closest to their limit, subscriptions, upcoming paydays and bills, vendors without a category). Your own report tiles show bars or their top items
- Choosing a tab now opens at the top of that tab, with its tiles
- Getting started: "Connect your phone" only shows on a computer, and ticks itself off once a phone opens the dashboard. **Dismiss** removes the list from that dashboard on every device (⚙ Settings can bring it back); Hide folds it to one line on this device
- Needs attention: **Dismiss** any alert, on every device. It comes back only if what it's about changes (for example, a newer statement that also goes stale). "Show them again" restores them
- After dismissing an account's alert, **Don't check this account** stops statement and balance warnings for it for good (**Check again** under the alerts turns them back on)
- Small phones and foldables: the menu bar fits from 344px wide; tabs become drop-down menus below 1060px so ⚙ and ✎ always fit; grids shrink inside narrow sections

## Android 1.6.10

- Encrypt the data folder (optional, Settings → Backup & privacy): a password protects transactions, budgets, receipts, Google Sheets history and the activity log. You get a one-time recovery key; change the password any time; turn it off again
- Unlock automatically when this computer starts (host setting). Without it, after a restart the app shows an unlock page and bank sync, email summaries and backups wait until someone unlocks. Docker/Linux can unlock at startup with HF_ENC_PASSWORD. Backups made before encryption can be deleted from the same place
- Tiles now show charts: trend lines for account balances and net worth, month bars for spending, income and savings rate, a meter for budget used, and short lists (top categories, unusual spending, budgets closest to their limit, subscriptions, upcoming paydays and bills, vendors without a category). Your own report tiles show bars or their top items
- Choosing a tab now opens at the top of that tab, with its tiles
- Getting started: "Connect your phone" only shows on a computer, and ticks itself off once a phone opens the dashboard. **Dismiss** removes the list from that dashboard on every device (⚙ Settings can bring it back); Hide folds it to one line on this device
- Needs attention: **Dismiss** any alert, on every device. It comes back only if what it's about changes (for example, a newer statement that also goes stale). "Show them again" restores them
- After dismissing an account's alert, **Don't check this account** stops statement and balance warnings for it for good (**Check again** under the alerts turns them back on)
- Small phones and foldables: the menu bar fits from 344px wide; tabs become drop-down menus below 1060px so ⚙ and ✎ always fit; grids shrink inside narrow sections

## Desktop 1.0.29

- Tiles for each tab: Accounts, Expenses, Budget, Planning and Transactions each get their own row of tiles at the top; click one to jump to the section behind it
- ✎ Arrange: move, resize, add and remove tiles and sections on any tab. Saved per dashboard and synced across devices; phones use arrows. Tabs you never arrange keep the built-in layout
- Your own reports: spending, income, income minus spending, number or average of purchases, or account balances, grouped by category, vendor, account, tag, month or weekday, with filters, as bars, a line, a table or one number. Place them on any tab or add one as a tile
- Cash forecast: look ahead 90 days, 6 months, 1 year or 2 years
- Wide screens: Accounts, Budget and Overview fill the width. Personal dashboards no longer show Who paid what
- Currency converter in its own box; charts resize to fit their space
- Fixed: deleted accounts stay deleted, whichever way the name is written (owner in front or in brackets, punctuation). If one came back, delete it once more after updating
- Fixed: the economic calendar no longer lists the Fed every day

## Android 1.6.9

- Tiles for each tab, ✎ Arrange (with arrows on phones) and your own reports (see Desktop 1.0.29)
- Cash forecast up to 2 years ahead
- Fixed: deleted accounts stay deleted; the economic calendar no longer lists the Fed every day

## Desktop 1.0.28

- Check a statement adds up: type its opening balance while importing and Larenest compares opening + transactions with the ending balance, to the cent, and points at a missing or sign-flipped row. It never changes anything for you
- Import history: source, rows added and skipped, and whether the statement added up. Undo shows what it removes first; changes and receipts on those transactions go only if you tick them
- Column choices are remembered per account and reused when the same bank's file comes back
- Backup health in ⚙ Settings → Backup & privacy: server copies, cloud folder, a read-only check of the newest copy, and checking a backup file without restoring it
- Settling up on shared dashboards: close a period to save who owes whom; record payments between you (never counted as spending)
- Cash forecast: add confirmed bills and paydays (exact amount and date) that replace their estimates; skip or move one occurrence
- Restoring a backup keeps edits, splits, ignores and receipts attached, and either completes fully or changes nothing; a safety copy (with photos on phones) is required first
- Duplicates are judged per account: identical purchases in different accounts, or genuine repeats on one statement, now both count. OFX/QFX and bank sync use the bank's own transaction IDs. A few totals may go up slightly; that's the correct number
- Statements over 5,000 transactions are refused with the count instead of being cut short
- Other devices must use the encrypted (https) address; Host options has a switch to allow http:// for an old device

## Android 1.6.8

- Statement check, import history with undo, backup health, settling up and confirmed bills in the forecast (see Desktop 1.0.28)
- Phone-only mode: undo and restore are all or nothing; the safety copy before a restore keeps receipt photos
- Switching dashboards quickly no longer shows the wrong dashboard's numbers

## Desktop 1.0.27

- Linux: desktop app as AppImage (updates itself) and .deb, for x86-64 and ARM64
- Linux servers: Docker image (x86-64 and ARM64, including Raspberry Pi 4/5) and a one-line installer that sets Larenest up as a service; see larenest.app/linux
- Forgot a password? Set a new one from Host options on the computer running Larenest
- A backup is made automatically the first time each update starts; restore steps are in Host options
- Copy diagnostic info (⚙ Settings → Help & feedback), also added to feedback emails; never includes financial data
- Sign-in cookie is now marked secure on the app's own HTTPS connections

## Android 1.6.7

- Send feedback now includes diagnostic info (app version, connection, recent errors; never financial data)
- Works with Larenest servers on Linux and Docker

## Desktop 1.0.26

- Vehicle values follow an age curve (steep early, a few % a year after about 7) instead of a flat %; choose Typical, Holds value well or Loses value fast, or keep a fixed %
- Odometer readings: your own miles per month worked out from them, estimated mileage between readings (≈), and a small capped mileage adjustment to the value
- Free value checks: links to Kelley Blue Book, Edmunds and VinAudit; the estimate continues from the value you enter; reminder every 3 months
- Budget tile: the today/pace key shows under the ring whenever the tile is narrow, so nothing spills out
- Tour mentions PDF statements
- Teller removed (its service closed to new sign-ups); bank sync is SimpleFIN or your own Plaid keys

## Android 1.6.6

- Market movers widget hides penny stocks and leveraged/inverse ETFs by default; change it in Settings → Market movers widget
- Stock prices stay visible on the Markets and Market movers widgets with "hide amounts" (your own figures stay hidden)
- Plus the vehicle, budget tile, tour and bank sync changes from Desktop 1.0.26

## Desktop 1.0.25

- Encrypted connections on your home network: your PC makes its own HTTPS certificate (free), and the Larenest apps trust exactly that one via the QR code
- Warns you if a computer's certificate ever changes; the certificate is kept in backups, so restores keep phones paired
- Tailscale HTTPS: a no-warning browser address when Tailscale's free certificates are turned on; status in Host options
- Larenest look for the host window and setup screens
- First-run tour, ending with getting your bank data in (imports and SimpleFIN), plus optional advanced options
- Send feedback (⚙ Settings and the phone ☰ menu)
- "Where your data lives" picture, and how each kind of connection is protected
- SimpleFIN: new accounts wait until you choose them and press Save; clearer six-step guide with cropped pictures
- Investment chart and 7/30-day changes fill in again (second free price-history source)
- "By sector" allocation ring in Holdings
- Phone header: just ⟳ and a ☰ menu (Backup, Sign out, Switch server, Send feedback)

## Android 1.6.5

- Encrypted connection to your PC (HTTPS, trusting only your PC's certificate); phones paired before switch over on their own
- New Market movers widget: today's top gainers and losers, your followed sectors first (★)
- Choose which dashboard each widget shows; tap a widget to open its section
- Phone alerts: a bill due tomorrow, a dashboard passing 90% (and 100%) of its budget
- Investments widget shows its 30-day chart again
- Plus the tour, Send feedback and the other Desktop 1.0.25 changes
- After updating, this device's settings (Larenest look, followed sectors, widget and alert options) reset once, because the encrypted address counts as a new one. Your data isn't affected.

## Desktop 1.0.24

- New Larenest look (logo and warm colors), with an off switch in Settings
- Pull down to refresh on phones
- Accounts from a Google Sheet can now be deleted, including retirement accounts
- Settings no longer shows the date range and summary tiles
- Negative amounts no longer wrap onto two lines
- Supplies the data for the new phone widgets

## Android 1.6.4

- Four home-screen widgets: Budget & bills, Investments (with a 30-day chart), Markets, and Bills & subscriptions
- A refresh button on each widget, plus an optional background refresh (every 1, 2 or 4 hours)
- "Hide amounts" also applies to the widgets
- Larenest look, pull to refresh, and the other fixes from Desktop 1.0.24

## Desktop 1.0.23

### Changes

- **Accounts shared into a dashboard now appear in its Accounts list**, marked ⇄ “Shared from …”, and count in its totals, so duplicates are easy to spot.
- **Old account names can be removed:** Edit an account → _Other names for this account_ → Remove (the account itself stays).
- First-time defaults: the top tiles open as **Ring**; Spending by category opens as **Share** on phones and **Trend** on computers.
- Host options: the cloud backup dropdown matches the rest of the page.

### Fixes

- Switching dashboards closes an open account editor.
- Category boxes show the full list when you tap them, without deleting the current category first.
- No blank space above Settings.

## Android 1.6.3

### Fixes

- Same changes as Desktop 1.0.23.

## Desktop 1.0.22

### Fixes

- **Updates install reliably on Windows:** the app now stops its server before the installer starts, so the installer no longer gives up after the “allow changes” prompt. The installer shows its window (so any problem is visible) and reopens Larenest when it’s done. If you’re on 1.0.21 or earlier, install this version once from [larenest.app/download](https://larenest.app/download/); updates after that install on their own.

## Desktop 1.0.21

### Changes

- **Settings are organized into sections:** This dashboard, Bank & data connections, People & devices, Notifications, Backup & privacy, and a folded **Advanced** section (your own bank keys, phone menus, sections to show, recent changes). The email sending account folds away once it’s set up.
- The dashboard tiles are hidden on the Settings tab; Download backup is a normal button.

### Fixes

- Home-screen widget: pages from your computer can now update it (needs Android 1.6.2), and ⚙ Settings → Phone widget appears on the phone.

## Android 1.6.2

### Fixes

- The widget now works when the app shows your computer’s dashboards; plus the Settings changes from Desktop 1.0.21.

## Desktop 1.0.20

### Phone layout

- Bank sync accounts show as cards; the weekly email has the address on its own row with day and time side by side.
- Saved imports show as cards; the account picker’s + button stays beside the dropdown.
- Dashboard tile view buttons (Numbers / Ring / Bars) always fit on one line.
- Subscriptions: tap a row to show its “Not recurring” button.
- Settings has bigger buttons, boxes and checkboxes on phones; the watchlist alert box matches the symbol box.
- The page can no longer be dragged sideways past its right edge.

### Fixes

- Home-screen widget: dashboards opened from your computer now update it. ⚙ Settings → Phone widget has **Update widget now** and shows whether it worked.

## Android 1.6.1

### Fixes

- Same phone layout and widget fixes as Desktop 1.0.20.

## Desktop 1.0.19

### New

- **Bank sync with your own Teller or Plaid keys:** ⚙ Settings → _Your own bank-sync keys_ (server owner only; kept in a private file outside backups). Connect each bank in Teller’s or Plaid’s own window; mapping, duplicate checks and syncing work like SimpleFIN. **Flip ±** per account if spending shows up as income.
- **Simple / Full view** (⚙ Settings → View, per device): Simple hides Markets, Planning, Year in review and the deeper spending and investment sections.
- **Where your data lives** (⚙ Settings): what’s stored where, and which outside services are turned on here.
- **Connection help:** when a phone or PC can’t reach the host, it lists the likely causes and fixes; if the host drops off while a dashboard is open, a banner says so and keeps retrying.
- **Clearer empty sections:** a new dashboard says what to do; otherwise empty sections point at the date range.
- **Shared accounts can have their own name** on the receiving dashboard (⚙ on the shared row).

### Fixes

- Renaming an account now sticks, including shared accounts and names changed in bank sync.
- Broker position files without a cost basis (e.g. Vanguard) use today’s price instead of $0.
- View toggle labels (Numbers / Ring / Bars) no longer get squeezed on narrow screens.

## Android 1.6.0

### New

- **Home-screen widget:** long-press the home screen → Widgets → Larenest. Shows this month’s budget left, a progress bar and the next bill; tap to open. ⚙ Settings → _Phone widget_ can hide dollar amounts (percentages instead).
- **Phone-only mode can share between dashboards** (e.g. an account from your personal dashboard into the shared one).
- Everything new in Desktop 1.0.19 (Teller/Plaid keys are set on the computer that hosts).

## Desktop 1.0.18

### New

- **Sync now feedback:** the button shows "Syncing…" while it works, then "✓ Synced" with the finish time and how many transactions were added (or why it failed).
- **Net worth shows its math:** the dashboard card reads "owned − owed", and the Accounts table breaks it down (accounts, home and vehicles, shared values). It warns if a home is counted but no mortgage is on that dashboard.

### Fixes

- Net worth now matches everywhere: the Accounts table and the net worth chart include home, vehicles and shared values like the dashboard card.
- Possible duplicates: removing the copy on this dashboard no longer brings the warning right back (its transactions are kept), and pairs marked "Keep both" are no longer counted.

## Android 1.5.1

### Fixes

- Same sync feedback, net worth and duplicate-warning fixes as Desktop 1.0.18.

## Desktop 1.0.17

### New

- **The app is now called Larenest**, with a new icon. Your settings, logins and data carry over; nothing to move. Website: [larenest.app](https://larenest.app).
- **Bank sync guide:** ⚙ Settings → Automatic bank sync now has a step-by-step guide with pictures, from signing up at SimpleFIN Bridge to linking your bank and connecting.
- **Cloud backups:** Host options can also keep the daily backups in OneDrive, iCloud Drive, Google Drive or Dropbox (found automatically), or any folder you choose; the newest 14 are kept there.
- **Download page:** [larenest.app/download](https://larenest.app/download/) picks the right installer for your device.

### Fixes

- Updates no longer fail on Windows: the app stops its built-in server and waits for it to close before installing.
- SimpleFIN: the connection is kept as soon as the setup token is accepted, so a problem fetching accounts no longer wastes the one-time token; SimpleFIN's own error message is shown; broken symbols in bank account names (like "VISA��") are removed.
- Host options are more compact, with App and updates first.

## Android 1.5.0

### New

- **The app is now called Larenest**, with a new icon. This is a new app ID: uninstall the old "Household Finances" app and install this one, then connect again (scan the QR code in Host options). Your data lives on your computer, so nothing is lost.
- The bank sync picture guide and SimpleFIN fixes from Desktop 1.0.17.

## Desktop 1.0.16

### Fixes

- Host options: each address is labelled (home network or Tailscale), the Tailscale number no longer shows twice, and the QR code opens right under the address it belongs to.

## Desktop 1.0.15

### New

- **Easier first run:** setup asks "Who will use this?": just you on this computer, just you on this computer and your own phone or other devices, you and others in your household, or connecting to a computer someone already set up. Port and data folder are under **Advanced**.
- **Connect a phone with a QR code:** shown in Host options and in ⚙ Settings → **Connect a phone**. In the Android app, tap **Scan QR code**; on an iPhone, scan it with the camera to open the dashboard in the browser.
- **Invite someone:** ⚙ Settings → **Invite someone** makes a one-time link and QR code (good for 7 days). They choose their own login and password and get the dashboards you picked, can-edit or view-only, plus an optional new dashboard of their own.
- **Find my PC again:** if the host computer gets a new address on your home network, the phone and desktop apps look for it and reconnect on their own.
- **Use it away from home:** Host options has a step-by-step Tailscale checklist whose steps turn green as you finish them, including when your phone first connects through Tailscale.
- **Sleep check:** Host options shows the computer's sleep setting with a button to open it, and can keep the computer awake while hosting.
- **Try it with sample data:** explore a made-up household before importing anything (view only, never saved).
- **Getting-started checklist** on new dashboards: add your money, set budgets, connect your phone, turn on free data, make a backup.
- **Free data setup:** each data source has a **Test** button that checks the key and saves it if it works. FRED is listed first, and the app works fully without any keys.
- **Import several statements at once:** pick or drag in several files; each is shown in turn with its account guessed from the file.
- **"Where do I find my statement?"** help on the Import page for common banks, card issuers, brokerages and loans.
- **Budget starter:** suggested monthly budgets from your last 3 months of spending; adjust and add them in one step.

## Android 1.4.4

### New

- **Scan QR code** on the connect screen to connect to your computer.
- **Find my PC again:** if your computer's address changes, the app looks for it on your Wi-Fi and reconnects. It also no longer opens to an error page when the computer is off.
- Everything new in Desktop 1.0.15: invites, sample data, getting-started checklist, key Test button, multi-file import, statement help and budget starter.

## Desktop 1.0.14

### New

- **Mac app (test version):** downloads for Intel Macs (`mac-x64.dmg`) and Apple Silicon (`mac-arm64.dmg`), with host, connect-to-a-server and this-Mac-only modes. Needs macOS 12 Monterey or newer. It isn't signed yet: the first time, open it from **System Settings → Privacy & Security → Open Anyway**. While hosting for other devices the Mac stays awake; **Check for updates** opens the download page.

### Improvements

- Phones: a solid strip behind the status bar, so the page no longer shows through it while scrolling.

## Android 1.4.3

### Improvements

- A solid strip behind the status bar, so the page no longer shows through it while scrolling.

## Desktop 1.0.13

### Improvements

- Phones: the section tabs fold into menus (**Overview ▾, Spending ▾, Wealth ▾, More ▾** and ⚙), so the bar fits without scrolling sideways. Computers still show every tab.
- Phones: rename, add, remove and regroup those menus in ⚙ Settings → **Phone menus** (saved per phone; **Reset to default** restores them).
- Phones: the budget ring's today/pace markers get a small key under the ring instead of labels that were cut off.
- The section bar stays below the phone's status bar while scrolling.

## Android 1.4.2

Same changes as Desktop 1.0.13 (phone section menus you can customize, budget ring marker key, section bar below the status bar).

## Desktop 1.0.12

### Improvements

- The ⚙ on each tile now sits in the tile's top-right corner, clear of the chart (easier to tap on phones).
- Mortgage payments now count toward budgets, under **Mortgage**. Each month's payment is counted once: from your bank account if it can be found, otherwise from your imported mortgage statement. Turn it off in ⚙ Settings → **Budgets: mortgage payments**.
- Data sources (API keys) on phones: each source is a card; tap **What's this?** to see its description.
- The frozen section menu is now a tab bar (underlined current section; scrolls sideways on phones).

### Fixes

- Sign-in page: removed the large gaps between the username and password boxes.

## Android 1.4.1

Same changes as Desktop 1.0.12 (tile ⚙ placement, mortgage payments in budgets, data sources cards, tab-bar menu, sign-in spacing).

## Desktop 1.0.11

### New

- **Automatic bank sync (SimpleFIN Bridge).** In ⚙ Settings, paste a SimpleFIN setup token, name each bank account and choose its type, then sync. It syncs about every 6 hours. Only posted transactions are added, ones you already imported are skipped, and the connection isn't included in backups. SimpleFIN is a separate service (about $15/year, paid to SimpleFIN).
- **Show/Hide button** on every password box (sign-in, email settings, API keys, desktop setup).

### Fixes

- Data folder protection: setup no longer accepts a data folder inside the app's own folder (updates replace that folder). An existing setup pointing there is moved to `AppData\Roaming\HouseholdFinances` automatically, with a message.
- The built-in server restarts automatically if it stops unexpectedly (for example, ended in Task Manager).

## Android 1.4.0

### New

- Automatic bank sync (SimpleFIN Bridge), also in phone-only mode (syncs when the app is open; the connection stays on the phone).
- Show/Hide button on password boxes.

## Desktop 1.0.10

The desktop updates since 1.0.4 (1.0.5–1.0.9 did not publish correctly), plus release fixes.

### New

- **Planning:** net worth projection and retirement estimate; tax summary with CSV export.
- **Economy:** Treasury savings options (I bonds, bills, notes, TIPS); exchange rates with a converter; economic calendar (FRED release dates).
- **Stock screener** (Financial Modeling Prep) with add-to-watchlist.
- **Weekly email digest:** a short summary per dashboard on your chosen day and time; the server owner sets up the sending account.
- **View-only logins** (can see a dashboard but not change it) and a **Recent changes** activity log.
- **Receipt photos** on transactions (camera capture, thumbnails, included in backups).
- **"Not recurring"** marker for vendors that look like subscriptions but aren't (for example, Venmo).

### Improvements

- Phones: toggles fit their tiles, content stays clear of the status bar, transaction list shows as cards on narrow screens.

### Fixes

- Phones: the keyboard no longer closes right after it opens (for example, when adding a vehicle).
- PDF statement import now works in iPhone Safari.
- In-app updates: the installer and its update files are published together with matching names, fixing "cannot find latest.yml" and the 404 on download.

## Desktop 1.0.9

Replaced by 1.0.10 (this upload's update file pointed to the wrong installer name). Install 1.0.10 or newer.

## Desktop 1.0.8

Incomplete upload. Install 1.0.10 or newer.

## Android 1.3.0

### New

- Built for Android 16 (API 36) as required by Google Play; a signed Play Store bundle (.aab) is built with each release.
- "Not recurring" marker for vendors.

### Fixes

- Toggles fit their tiles; content stays clear of the status bar; transaction list shows as cards on narrow screens.
- The keyboard no longer closes right after it opens.

## Android 1.2.0

### New

- Phone-only mode: first-run walkthrough, create and rename dashboards on the phone, backup reminder, bill reminder notifications.
- Planning: net worth projection, retirement estimate, tax summary.
- Economy: Treasury savings options, exchange rates, economic calendar; stock screener.
- Receipt photos on transactions (camera).

## Android 1.1.0

### New

- **Phone-only mode:** keep your data on the phone with no PC needed (daily on-phone backups, share a backup file).
- Market, economy and live price data in phone-only mode.
- New start screen: connect to a server or keep data on this phone.

## Desktop 1.0.4

### New

- **Planning tab:** 90-day cash forecast and debt payoff planner.
- Import brokerage positions from a CSV.
- Investment allocation rings.

## Desktop 1.0.3

### New

- **⟳ Refresh** button: reloads the newest version of the page and all data (no more Ctrl+F5).

### Fixes

- Any budget category can be removed, including ones from imported budgets.

## Desktop 1.0.2

### New

- **Host options** tab inside the app (everything from the tray menu), for when the tray isn't reachable (remote desktop, virtual displays).

### Fixes

- Update check reads the desktop release directly.

## Desktop 1.0.1

### Fixes

- Repairs a data folder stuck as read-only and explains the cause; setup checks that the chosen folder can be saved to.

## Android 1.0.0

First Android release: connect to your Household Finances server (on your PC or network) from your phone.

## Desktop 1.0.0

First Windows desktop release: runs the finance server and dashboard in one app, with a tray menu, host or this-PC-only mode, and update checks.
