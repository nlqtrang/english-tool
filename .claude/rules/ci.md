---
paths:
  - ".github/**"
---

# CI rules (GitHub Actions)

- Pin third-party actions to a full commit SHA, with a version comment.
- Top-level `permissions: contents: read`; elevate per job only (`pages: write` + `id-token: write` for Pages; `contents: write` only in the release job).
- No `pull_request_target`. Never interpolate `${{ github.event.* }}` into `run:`; pass it through `env:`.
- Expose secrets only to the steps that need them.
- The release zip is built with `wxt zip` from a tag; check it contains no `.env` files and no source maps with secrets.
