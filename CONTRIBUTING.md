# Contributing to Larenest

Larenest is developed by one person with heavy AI assistance, and contributions
are welcome. Please keep changes small, focused, and tested. Release decisions
stay with the maintainer; see [handoff.md](handoff.md) for the release runbook.

## Setup

- Node.js 22.13 or newer (see [.nvmrc](.nvmrc); CI pins Node 22).
- The server has **zero runtime dependencies**. Dev tools (ESLint, Prettier)
  are installed from the root lockfile only:

```
npm ci          # root dev tools
npm test        # full Node test suite (15 suites in test/)
npm run lint    # ESLint correctness checks
npm run format:check
```

Desktop and mobile have their own lockfiles. Use `npm ci` there too, never a
bare `npm install`, so builds stay reproducible:

```
cd desktop && npm ci   # first time downloads Electron (~250 MB)
cd mobile && npm ci
```

## Formatting and lint

- [.editorconfig](.editorconfig) sets CRLF line endings (LF for `*.sh`),
  2-space indent, final newline, and trimmed trailing whitespace.
- [.prettierrc.json](.prettierrc.json) formats JSON, Markdown, and YAML.
  JavaScript is not yet fully Prettier-formatted (the large legacy bundles in
  `public/` predate it); run `npm run format` on files you touch in those
  areas, and do not reformat whole legacy files in an unrelated change.
- ESLint ([eslint.config.mjs](eslint.config.mjs)) enforces correctness rules
  (`no-undef`, duplicate keys/cases). Unused variables are warnings for now.

## Branches and releases

- Work on `main`. Releases happen only when `main` is pushed to the `release`
  branch (`git push origin main:release`), gated by the version in
  `package.json`, `desktop/package.json`, and `mobile/package.json`.
- The iPhone TestFlight version stays frozen at **1.6.14** (see the iOS
  section in [mobile/README.md](mobile/README.md)). Do not bump it casually:
  reusing an approved version means no new beta review for testers.
- iOS builds run only by hand and only when asked (Mac minutes cost 10x).
- Bump `CHANGELOG.md` with user-visible changes.
- Before each release, check the minimum OS versions against the previous
  release: Android `minSdk`, the iOS deployment target, and the desktop OS
  floors that come with the Electron version. If any went up, say so in
  `CHANGELOG.md` (see the release runbook in [handoff.md](handoff.md)).

## Pull requests

- `npm test`, `npm run lint`, and `npm run format:check` pass.
- New behavior gets a regression test in `test/` following the existing
  harness style (temp `DATA_DIR`, `server.js` module API, fetch against a
  `port: 0` instance).
- No new runtime dependencies for the server. Anything that weakens the
  security model in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) needs a clear
  justification in the PR description.
- Never commit secrets, keystores, `.env` files, or real financial data.
  Use the demo/seed tooling instead (see [tools/](tools/)).

## Licensing of contributions

Larenest is proprietary, not open source (see [LICENSE](LICENSE)). By
submitting a contribution, you confirm you have the right to submit it and you
grant the maintainer a perpetual, irrevocable, royalty-free right to use,
modify, and distribute it as part of Larenest under any terms, including
commercial ones.

## Reporting security issues

Please do not open a public issue for vulnerabilities. Follow
[SECURITY.md](SECURITY.md).
