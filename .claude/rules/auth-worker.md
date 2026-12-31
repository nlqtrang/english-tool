---
paths:
  - "apps/auth-worker/**"
---

# Auth worker rules (Cloudflare Workers)

- Follow the `workers-best-practices` skill in `.claude/skills/`.
- The Google client secret only comes from `env` (set with `wrangler secret put`); `.dev.vars` stays gitignored.
- CORS allowlist only: the pinned `chrome-extension://<id>` origin and the GitHub Pages origin. Validate `redirect_uri` against an allowlist; no open redirects.
- Never echo upstream error bodies that may contain tokens; return a generic error and log a redacted message.
