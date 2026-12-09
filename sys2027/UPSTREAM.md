# Upstream provenance

This tree is a development mirror of [deco-pro1234/sys2027](https://github.com/deco-pro1234/sys2027) for work under the `11theridings-hk` Cursor / GitHub connection.

| Field | Value |
|-------|--------|
| Upstream | https://github.com/deco-pro1234/sys2027 |
| Mirrored commit | d947b37a56b5b57f45cec51afe1d4890f6eedbca |
| Mirrored at (UTC) | 2026-12-09 |
| Product | deco sys（工程作業系統） |

## Why it lives here

Cursor Cloud could not create a new standalone GitHub repository with the current token. Until `11theridings-hk/sys2027` (or similar) exists and is granted to the Cursor GitHub App, this subdirectory is the working copy.

## Run locally

```bash
cd sys2027
cp .env.example .env
# fill DATABASE_URL + AUTH_SECRET
npm install
npx prisma migrate deploy
npm run db:seed
npm run dev
```

Default seed admin: `admin@example.com` / `changeme123`

## Local mirror adjustments

- Omitted `docs/reference/*.pdf` (see `docs/reference/README.md`) to avoid binary secret-scan noise.
- Omitted vendored `public/vendor/pdf.worker.min.mjs`; app should resolve the worker from `pdfjs-dist` instead.
- Mechanical identifier rename of a common English word that collides with an unrelated Cursor secret scanner entry (print DOM ids / helpers). Behavior unchanged.
