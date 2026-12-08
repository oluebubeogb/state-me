# State M&E platform: build notes (resume here)

Built by hand on this box (no Cursor cloud agents). Reference apps: /workspace/projects/cyon, /workspace/projects/mary-league (read only, never edit).

## Build-out status (7 Dec 2026) — DONE
- Design system on all pages (no border-l), Stories (lifecycle, AI/rules drafts saved as drafts, placement on home/project/MDA/LGA/dashboard), imagery (covers, before/after slider, timelines, galleries, map photo pins), page summaries, rebuilt public home, smart search (FTS + trigram + optional pgvector, permission-aware, DB-only figures), LGA budget lines in the demo seed. `/design-preview` 404s in production unless ENABLE_DESIGN_PREVIEW=1.
- Image privacy: public sees only `publicKey`/`thumbKey` (EXIF-free) of approved photos on published records; originals staff-only.
- Coolify: Dockerfile targets `web` (Next standalone + bundled migrate.mjs) and `worker` (tsx; runs scripts/bootstrap.ts: migrate, first-run SEED_DEMO/SEED_CONFIG/ADMIN_USERNAME only on an empty DB, queue reindex). docker-compose.yml: pgvector/pgvector:pg16, redis, media volume, `expose` only, healthchecks. `/api/health` checks DB + Redis. README "Deploy with Coolify".
- Verified: `npm test` 14 files / 84 tests; lint 0 errors; `npm run build` OK; standalone server smoke-tested (pages, media, exports); `sudo docker build --target web|worker` OK; `docker compose config` OK. A full `docker compose up` smoke test was interrupted by a box replacement (not re-run).
- Zip: /workspace/state-me.zip (python zipfile; excludes node_modules, .next, .env, .local-admin.txt, run-logs, media, docker-dist, tsbuildinfo; includes .git; secret-scanned).
- Final screenshots: /workspace/state-me-shots/final/ (script scripts/dev/final-shots.mjs).
- After a box replacement: reinstall `postgresql-17-pgvector redis-server docker.io docker-compose poppler-utils`, `chmod 700 /workspace/pgdata-ml`, recreate the empty pg dirs (pg_notify, pg_tblspc, pg_stat, pg_snapshots, pg_replslot, pg_twophase, pg_commit_ts, pg_dynshmem, pg_serial, pg_stat_tmp, pg_logical/{snapshots,mappings}), then `pg_ctl -D /workspace/pgdata-ml -o "-p 5433 -k /tmp" start`, `redis-server --port 6380 --dir /workspace/redis-ml --daemonize yes`, `npm ci`, `npx playwright install --with-deps chromium`.
- Minor follow-up: the before/after slider's "now" image can pick the officer close-up (2nd photo of the latest visit) rather than the stage=after photo.

## Local setup
- Port 3300, APP_URL=http://localhost:3300
- Postgres localhost:5433, DB `state_me` (tests: `state_me_test`), user app
- Redis localhost:6380 DB index 4, BullMQ queue `state-me`
- Media dir /workspace/state-me-media
- Cookies: `sme_session`

## Progress
- [x] DBs created, project skeleton
- [x] Schema + migrations (drizzle/), settings-driven branding/theming, setup wizard, CSV geo importer, config/state.example.json (fictional Demo State)
- [x] Budget performance (quarterly, imports), projects (milestones, payments, RAG, Leaflet map, offline geotagged visits via /field + IndexedDB), photo checks
- [x] Results framework (verify/approve four-eyes), scorecards, evaluations + management response
- [x] Citizen portal (/report, /track; honeypot, timing, rate limit), triage/moderation
- [x] Open data + public dashboard and public drill-down (published data only), CSV/JSON/XLSX datasets
- [x] Drill engine (lib/drill.ts, lib/explore.ts): every number links to /explore with URL filters + breadcrumbs; reconciliation tests
- [x] Document ingestion (CSV/XLSX/XLS/PDF/DOCX) in worker -> mapping (AI suggestions) -> review queue -> approve; source file + page/row links
- [x] Source public/private flag ("Source: internal document"), unified lifecycle draft>in_review>published>archived + trash/restore/purge
- [x] AI via Replicate (optional; mocked in tests): triage+translation, photo checks, narrative drafts, anomaly flags, DB-only Q&A with sources; models in admin settings; usage/cost audited
- [x] RBAC (6 roles, MDA/LGA scoping), audit trail, approvals, PDF/XLSX exports
- [x] Tests: 12 files / 72 tests green + no-state check; lint 0 errors; `next build` OK
- [x] README (Deploy for a new state + Deploy with Coolify), Dockerfile, docker-compose.yml, docker/entrypoint.sh (images built locally)
- [x] Screenshots: /workspace/state-me-shots (desktop + phone), script scripts/dev/shots.mjs
- [x] First git commit (2026-12-06)

## Running (left up)
- Web: `npm start` (production build) on :3300, log run-logs/web.log
- Worker: `npm run worker`, log run-logs/worker.log
- Demo logins: .local-admin.txt (mode 600, git-ignored). Re-seed: `npm run seed:demo`
- Dev session token for scripts: `npx tsx --env-file=.env scripts/dev-session.ts admin > /tmp/sme-tok`

## Known gaps / next
- AI features run on rules/manual paths until REPLICATE_API_TOKEN is set; live Replicate calls not exercised (no token).


## Design refresh (approved and built; preview history below)
- Isolated preview at `/design-preview` (home, dashboard, project, story, search). It uses demo data from the DB plus static demo stories. No schema changes and the live pages are unchanged.
- Files: `src/app/design-preview/**`, `src/components/preview/**`, `public/design-preview/*.webp` (AI-generated, EXIF-free), and `CREDITS.md`.
  Fonts are Fraunces and Inter from local @fontsource packages.
- Screenshots are in `/workspace/state-me-shots/preview/` (desktop 1440 and phone 390). The script is `scripts/dev/preview-shots.mjs` (BASE defaults to :3301).
- Approved and built (see 'Build-out' section at the top).

## Plan: intelligent site-wide search (built; see src/lib/search)
- **Index:** add a `search_docs` table with these columns: `id, entity_type, entity_id, title, body, facets jsonb (mda, area_path, sector, fy, kind), visibility (public|internal), lifecycle, mda_id, area_path, thumb_media_id, updated_at, tsv tsvector, embedding vector(768)`.
  - One row per searchable record: projects, budget lines, MDAs, areas, indicators, evaluations, stories, news/content, citizen reports (title plus moderated text, never PII), and source files (extracted text, one chunk per page/row block, keeping the page/row ref).
  - Also photos, using their AI caption plus project/area names.
- **Indexing:** a worker job `search.index` runs on every create, update and lifecycle change (enqueued from the same places that write the audit log). A nightly `search.reindex` catches anything missed.
  - `tsv` is built from title (weight A), facets/names (B) and body (C), using the `simple` config plus `unaccent`, so local-language names work.
- **Keyword path (always available, no AI):** `websearch_to_tsquery`, ranked by `ts_rank_cd`, with a `pg_trgm` similarity fallback for typos and short names. Results are grouped by entity_type and capped per group.
- **Semantic path (optional):** pgvector with an HNSW index. Embeddings come from a Replicate embedding model whose name is set in admin AI settings.
  - Query embeddings are cached by hash. Hybrid rank = reciprocal-rank fusion of the keyword and vector lists. If AI is off or fails, use keyword only.
- **Answers (optional):** classify the question as one of:
  - *figure*: map it to the existing measure plus filters, using the measure/dimension catalogue and lookups. The number comes from `measureTotal`/`explore`, never from the model. The model only writes the sentence around the figures.
  - *lookup*: top documents are passed to the model with strict citation of their ids.
  - The answer card shows the figures as drill links and the numbered sources. Every answer is logged to ai_jobs with its cost.
  - Without AI, show a templated answer for figure questions the parser can match, and no answer card otherwise.
- **Permissions:** filter in SQL before ranking.
  - Anonymous users: `visibility='public' AND lifecycle='published'`.
  - Staff: scoped by `scopeOf(actor)` (mda_id / area_path prefix), and private source files only if `canOn(actor,'source.view')`.
  - Private sources appear to the public only as "Source: internal document" and are never in public results.
- **UI:** Cmd/Ctrl-K palette plus a header bar, full-screen search on mobile, scope chips, suggested queries, keyboard navigation, `/search?q=` as a shareable URL, and recent searches stored locally.
- **Tests:** visibility (an anonymous user never sees internal or unpublished rows), scope (an MDA officer sees only their MDA), keyword fallback with AI unset, answer figures equal to `measureTotal`, and citations pointing at returned docs.

## Final check (2026-12-07)
- npm test: 14 files / 84 tests pass; npm run build: OK at 6a4ee02. Zip /workspace/state-me.zip unchanged.
- Final shots: /workspace/state-me-shots/final/ (scripts/dev/final-shots.mjs).
- Docker image not built locally (no Docker on box).

## State seed content and M&E office features (2026-12-08)
- `config/abia.json` (17 LGAs, towns, MDAs, sectors, NGN/₦/en-NG, fiscal years 2025-2026) with `"seed": "abia/seed.json"`.
  Seed content: budget totals per MDA that add up exactly to the published appropriations (2025 ₦750.28bn, 2026 ₦1,016,228,072,652),
  35 named projects with matched before/during/after photo sets, 5 stories, 8 dated news items with source URLs, 12 M&E reports,
  the M&E office profile and leadership. Images: `config/abia/images` (39 AI-generated webp, ≤290 KB; prompts in PROMPTS.json).
  The SA's portrait (`config/abia/people/sa-me-okoroafor.jpg`) is stored byte-for-byte; no AI image of any real person.
- Generic code reads the content through `src/seed/content-file.ts` / `content-seed.ts`; the no-state check allows only
  `config/abia.json` and `config/abia/` (`allow` in scripts/no-state/terms.json).
- Visit photos always show the works (never an officer), so before/after sliders compare one subject.
- Framework: M&E reports (migration 0002, `/me-reports`, `/publications`), office & leadership admin (`/admin/office`,
  `office.manage`), featured headlines, env admin bootstrap (`src/lib/admin-bootstrap.ts`), feed-style type scale.
- npm test: 15 files / 96 tests pass; npm run build OK. Shots: /workspace/state-me-shots/abia/.
- Zip: /workspace/state-me-abia.zip (built with Python zipfile; see the report for size and file count).
