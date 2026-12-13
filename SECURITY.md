# Security policy

## Reporting a vulnerability

Email the maintainer at the address on the [Larenest website](https://larenest.app)
instead of opening a public issue. Please include steps to reproduce, the
affected version (desktop, Android, iPhone, or server), and whether a live
server was involved. You should get an acknowledgement within a few days.
This is a solo project with no bug bounty; fixes are released as normal
versions and credited unless you prefer otherwise.

## Security model in one paragraph

The server runs on your own machine (or your own Docker host) with no runtime
dependencies, scrypt password hashing, HttpOnly SameSite=Strict session
cookies, an optional AES-256-GCM encryption-at-rest mode, and backups that
never contain session tokens, invite tokens, or the TLS private key
(see [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the full model).
Linux server downloads carry signed provenance on top of their checksum: the
release workflow Ed25519-signs the checksum file (private key held only as the
`LARENEST_SIGNING_KEY` Actions secret; public key pinned in
[scripts/larenest-release.pub](scripts/larenest-release.pub)), publishes the
signature beside it, and the installer verifies both fail-closed before use.

## Known limitations to be aware of

- First connection to a server over plain http pins whatever certificate the
  server presents (trust on first use). Prefer connecting over Tailscale or
  another trusted network, and scan the QR code from the server itself.
- Cloud-folder backup copies leave your machine. They contain no sessions or
  keys, but the financial contents are readable unless encryption at rest is
  on.
- Desktop (Windows) installers are not code-signed yet, so SmartScreen may
  warn. Verify downloads from the releases page checksums where offered.
- The phone apps allow plain-http home servers on the local network by
  design, because most home servers have no HTTPS certificate.
