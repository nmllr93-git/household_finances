# Device verification checklist

Physical-device checks do not happen in CI and cannot be claimed from
screenshots alone. This file tracks what is still owed on real hardware.
Tick items off only after running them on a device; add the build tested.

## Android (physical phone)

- [ ] Receipt capture: photograph a receipt, OCR reads vendor/date/total, tip-in-total choice works.
- [ ] Receipt matching: confident single match attaches; waiting panel edit, manual attach, and discard all work.
- [ ] QR scan on the connect screen pairs to a PC host (re-pin after a certificate change warns correctly).
- [ ] Face ID / fingerprint unlock (Biometric) and the app-lock gate.
- [ ] Home-screen widgets: all five types render, refresh button and background refresh work, hide-amounts respected.
- [ ] Bill reminders fire on the picked days/times, including after a reboot.
- [ ] Phone-only mode: create dashboard, import a statement, download a backup, restore it on a PC.
- [ ] Dashboard layout changes: Arrange mode, scrolling highlight, remembered display preferences, large-phone menu/table overflow.

## iPhone (physical, TestFlight)

- [ ] Confirm the newest 1.6.14 build finished Apple processing and is available in TestFlight.
- [ ] Face ID unlock, receipt scanning (OCR + QR), and the Budget & bills widget.
- [ ] Receipt inbox: capture before the transaction arrives, correct details, attach/discard from the waiting panel.
- [ ] Scan QR code button pairs to a PC host; certificate-change warning appears.
- [ ] Opening screen, error page, and Switch server when the server is unreachable or the phone switches networks (the blank-screen freeze report).
- [ ] Large-iPhone layout: no menu or table overflow (tester report pending screenshot).
- [ ] Phone-only mode on iPhone: storage, backup download/share, restore on a PC.

## Windows desktop

- [ ] Electron 45 build: first run, host mode tray controls, phone pairing, auto-update check.
- [ ] Azure Artifact Signing status (setup started Nov 2026, status unknown): once signed, confirm no SmartScreen warning on a clean machine.
- [ ] Defender flag on the Play bundle zip (1.6.21): record threat name and hash result here when received.

## Release-day manual steps (not device checks, listed here once)

- [ ] Upload the signed Play bundle from the Android release workflow artifact to Play Console closed testing.
- [ ] Mac DMGs verified in the release assets (last verified run in `handoff.md`).
- [ ] iOS: ask before every Apple build; keep TestFlight version at 1.6.14.
