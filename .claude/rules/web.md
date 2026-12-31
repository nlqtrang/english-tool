---
paths:
  - "apps/web/**"
---

# Web app rules (Vite + Preact, GitHub Pages)

- Mobile-first; visible focus states; touch targets at least 44px; respect `prefers-reduced-motion`.
- Every action has a keyboard shortcut on desktop (see spec 5.7).
- Vite `base` must match the GitHub Pages repo path (`/english-tool/`).
- Never render API- or user-derived strings as raw HTML.
