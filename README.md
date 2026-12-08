# State M&E Platform

A statewide Monitoring & Evaluation platform and installable PWA for a sub-national government:
budget performance, capital projects with geotagged site visits, a results framework with
scorecards and evaluations, a no-login citizen feedback portal, open data and public dashboards,
executive/MDA/LGA dashboards with PDF/Excel exports, document ingestion, and optional AI assistance.

**Nothing about a particular state is in the code.** The name, logo, colours, currency, fiscal
years, area levels (e.g. LGA → Ward → Community), LGAs, wards, sectors and MDAs all come from the
first-run setup wizard / admin settings (stored in the database), optionally seeded from a JSON
config file and CSV files. `npm test` includes a check that fails if a real state name (or the
national currency) appears in the source.

## Stack

Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS 4 · PostgreSQL + Drizzle ORM ·
Redis + BullMQ worker · local disk or S3-compatible media · argon2 passwords · Leaflet maps ·
service worker + IndexedDB for offline field capture · poppler (`pdftotext`), SheetJS, mammoth
for document parsing · optional Replicate models for AI.

## Modules

| Area | What it does |
|---|---|
| Setup & geography | First-run wizard (profile, branding, currency, fiscal years, area levels, areas, sectors, MDAs); CSV importer; admin settings later. Theme is applied at runtime from settings. |
| Budget performance | Budget lines per MDA/programme/area with appropriation, revised, releases and expenditure by quarter; quarterly views; imports via the ingestion queue. |
| Projects | Milestones, payments, RAG status, Leaflet map, offline geotagged site visits (`/field`) with photos, four-eyes verification. Photo checks flag reused or far-from-site photos. |
| Results framework | Goals → outcomes → indicators with baselines/targets; submitted values are verified then approved (never by the same person); MDA scorecards; evaluations with recommendations and management responses. |
| Citizen feedback | `/report` (no login, honeypot + timing + rate limiting, optional GPS and photos) returns a tracking code; `/track`; internal triage, moderation, status updates. |
| Open data | `/open-data`: public dashboard, scorecard, map, downloadable datasets (CSV/JSON/XLSX) — published data only, no personal details. |
| Dashboards & exports | Executive, MDA and LGA dashboards; PDF and Excel exports. |
| Drill-down | Every number links to `/explore` with shareable URL filters and breadcrumbs; breakdowns reconcile with their totals (tested). Public pages drill down over published data. |
| Document ingestion | Upload CSV, XLSX/XLS, PDF, DOCX → parsed in the worker → column mapping (AI suggestions optional) → review queue with side-by-side preview → human approval writes records that link back to the file and page/row. |
| Lifecycle & visibility | All content follows draft → in_review → published → archived, plus trash/restore/purge, with audit. Each source file is public or private; the public sees "Source: internal document" for private sources. |
| RBAC & audit | Six roles (super admin, M&E directorate, MDA officer, field officer, LGA officer, read-only viewer), MDA/LGA scoping, approvals, full audit trail. |
| M&E reports | Annual, quarterly and monthly reports (`/me-reports`, "M&E reports" in the main nav) with type/year/quarter/month filters, newest first; detail pages with highlights and a PDF (uploaded or generated); a home-page block; search by period ("Q2 2025 report", "annual report 2024"). Staff create them under **M&E reports** (`/publications`) and they follow draft → review → published with RBAC and audit. |
| M&E office & leadership | **Admin → M&E office & leadership** (`office.manage`): office name, head, title, photo (optionally stored exactly as uploaded), mandate, functions and contact, plus a leadership list with display order and show/hide. Rendered on `/about`, as a compact strip on the home page and as the publisher of reports. |
| Featured headlines | News items can be marked as public headlines with a cover photo (content editor); featured items lead the home page's news block. |
| AI (optional) | Triage + translation of citizen reports, photo checks, narrative drafts, anomaly flags, and Q&A that answers only from database queries and lists its sources. Model names are admin settings; usage and cost are audited. Every AI output is a suggestion a human accepts. Without `REPLICATE_API_TOKEN` everything works with rule-based or manual steps. |

## Run locally

Requirements: Node 24, PostgreSQL 15+, Redis 7, `poppler-utils` (for PDF ingestion).

```bash
cp .env.example .env          # set DATABASE_URL, REDIS_URL, SESSION_SECRET (long random string)
npm install
npm run db:migrate
npm run seed:demo -- config/abia.json   # optional: WIPES data and loads a state's full seed data
npm run dev                   # http://localhost:3300
npm run worker                # in another terminal: background jobs
```

`seed:demo` takes a state config (default `STATE_CONFIG`, else `config/state.example.json`). If the config
names a seed content file (`"seed": "abia/seed.json"`), that file's budget totals, projects, matched photo
sets, stories, news, M&E reports, office profile and leadership are loaded; anything it leaves out is
generated around the config's own places and MDAs. Images are read from the content folder
(`config/<state>/images`) and copied into media storage. Logins go to `.local-admin.txt` (mode 600,
git-ignored); the password is never printed. Without seed data, open `/setup` for the first-run wizard.

Create another admin at any time: `npm run admin:create -- <username> "Full Name"` (password from
`ADMIN_PASSWORD` or generated, appended to `.local-admin.txt`).

Production: `npm run build && npm start` (port `PORT`, default 3300) plus `npm run worker`.
If `REDIS_URL` is empty, jobs run in-process (fine for development, not for production).

### Tests

```bash
npm test     # no-state check + vitest (needs TEST_DATABASE_URL, a database whose name contains "test")
npm run lint
```

Tests cover branding, budget math, RBAC scoping, drill-down reconciliation, the lifecycle,
source visibility, the citizen report flow, offline visit sync, open-data downloads, document
ingestion for every file type, AI features (with the model transport mocked), the stories lifecycle,
image privacy (originals and unapproved photos never public, public copies without EXIF), search
visibility and permission scoping, search answers matching the database totals, and `/api/health`.

Money is shown in the configured currency (code, symbol, locale; e.g. NGN / ₦ / en-NG gives ₦56.7bn) on every page, export and answer. PDFs whose font lacks the symbol print the currency code instead.

## Deploy for a new state

1. **Prepare the state's configuration** (no code changes):
   - Copy `config/state.example.json` to e.g. `config/my-state.json` and fill in `profile`
     (name, official name, executive title, M&E unit name, colours, logo file, currency code/symbol/
     locale, time zone, map centre, fiscal years), `areaLevels` (labels such as LGA / Ward /
     Community), sectors and MDAs. Put the logo (SVG/PNG) next to the JSON.
   - Or prepare CSVs like those in `config/examples/`:
     `lgas.csv` (`code,name,lat,lng`), `wards.csv` and `communities.csv`
     (`code,name,parent_code,lat,lng`), `sectors.csv` (`code,name`),
     `mdas.csv` (`code,name,short_name,kind,sector_code`).
2. **Provision**: deploy with Coolify (below) or plain Docker: copy `.env.example` to `.env` and set
   `POSTGRES_PASSWORD`, `SESSION_SECRET` (`openssl rand -base64 48`), `APP_URL` (the public https URL),
   `SETUP_TOKEN` (protects the first-run wizard), and optionally S3, SMTP and `REPLICATE_API_TOKEN`.
3. **Start**: `docker compose up -d --build` (add a `ports:` mapping for `web`, or a reverse proxy,
   when not using Coolify). Both containers apply migrations on start under a Postgres advisory lock.
   To apply your JSON config automatically on an empty database, mount it and set
   `SEED_CONFIG=/app/config/my-state.json`. Leave `SEED_DEMO=false` on a real deployment.
4. **First-run setup**: open `APP_URL/setup`, enter the `SETUP_TOKEN`, and walk through the wizard
   (profile & branding, area levels, areas, sectors & MDAs, fiscal years, first super admin). You can
   upload the CSVs there or later from **Admin → Geography**, or run
   `docker compose exec worker npm run import:geo -- areas /path/lgas.csv --level 0`
   (`--level 1` for wards, etc.; `mdas` and `sectors` kinds also supported).
5. **Users**: create MDA, LGA and field officers in **Admin → Users**, each scoped to an MDA and/or area.
   Or `docker compose exec worker npm run admin:create -- <username>` (credentials written to
   `/data/local-admin.txt` in the `media` volume).
6. **Data**: upload budget, project and indicator files in **Ingest** (or enter them directly),
   review and approve. Publish what the public should see; mark source files public or private.
7. **AI (optional)**: set `REPLICATE_API_TOKEN`, then choose models in **Admin → AI**. Leave it
   unset to run without AI.
8. **Field officers**: open the site on a phone, "Add to Home Screen", and use **Field visits**;
   visits queue offline and sync when back online.

Back up the `pgdata` and `media` volumes. Restart only the worker with
`docker compose restart worker`.

## Deploy with Coolify

The repo deploys as a Coolify **Docker Compose** resource: `web` (Next.js standalone), `worker`
(BullMQ jobs, first-run seeding), `postgres` (`pgvector/pgvector:pg16`, needed for vector search) and
`redis`, plus volumes for the database, Redis and media. No host ports are published; Coolify's proxy
(Traefik/Caddy) terminates TLS and forwards to `web:3300`.

1. Push this repo to GitHub/GitLab (or any Git server Coolify can reach).
2. In Coolify: **+ New → Resource → Public/Private Repository**, pick the repo and branch, and set
   **Build Pack = Docker Compose**, compose file `/docker-compose.yml`.
3. **Domains**: on the `web` service set your domain with the container port, e.g.
   `https://me.example.gov:3300`. Leave the other services without domains.
4. **Environment variables** (Coolify lists the ones the compose file needs):
   - `APP_URL` – the same https URL (no trailing slash). Cookies become `Secure` automatically.
   - `SESSION_SECRET` – long random string (`openssl rand -base64 48`). Keep it stable; changing it
     signs everyone out.
   - `POSTGRES_PASSWORD` – random string; `POSTGRES_USER` / `POSTGRES_DB` are optional.
   - `SETUP_TOKEN` – recommended; asked by the `/setup` wizard.
   - First admin (choose one): open `/setup` and use the wizard, **or** set `ADMIN_USERNAME`
     (+ optional `ADMIN_PASSWORD`) so the worker creates a super admin on the first start.
   - Seeded instance: `SEED_DEMO=true` plus `SEED_CONFIG=/app/config/<state>.json` loads that state's
     full seed data once, on an empty database (it never wipes an existing one). Logins go to
     `/data/local-admin.txt`. `ADMIN_USERNAME` is honoured in every case: after seeding (or on any later
     start) the worker creates that super admin if it does not exist, with `ADMIN_PASSWORD` or a
     generated password appended to `/data/local-admin.txt`. Existing accounts are never changed.
   - Optional: `S3_*` (otherwise photos and files live in the `media` volume), `SMTP_*`/`MAIL_FROM`,
     `REPLICATE_API_TOKEN` (AI drafting, captions, search answers and embeddings).
5. **Deploy**. The first build takes a few minutes. When healthy:
   - `web` answers `GET /api/health` → `{"ok":true,"db":"ok","redis":"ok"}` (used by the healthcheck);
   - the worker log shows `[bootstrap] migrations applied` and `[worker] ready`.
6. Read generated credentials (if any) from the worker's terminal in Coolify:
   `cat /data/local-admin.txt`. Delete the file once you have stored the password safely.
7. **Backups**: enable Coolify's scheduled backups for the `postgres` service, and back up the
   `media` volume (or use S3 storage).

### Reseeding an existing Coolify deployment

Seeding only runs on an empty database. To replace what is there with a state's seed data:

1. Set `SEED_DEMO=true` and `SEED_CONFIG=/app/config/<state>.json` on the resource (and optionally
   `ADMIN_USERNAME` / `ADMIN_PASSWORD`), then redeploy so the new code and config are in the image.
2. Either open the **worker** terminal in Coolify and run
   `node --import tsx src/seed/demo.ts /app/config/<state>.json` (wipes all data, keeps the schema), **or**
   stop the stack, delete the `pgdata` volume and redeploy (the worker seeds the empty database).
3. Read the logins with `cat /data/local-admin.txt` in the worker terminal.
4. Set `SEED_DEMO=false` afterwards so a future empty database is not seeded by accident.

Seed images ship in the repo (`config/<state>/images`, about 6 MB) and are copied into the `media` volume
(or S3) during seeding; nothing needs to be uploaded by hand.

Notes
- The app trusts `X-Forwarded-Proto` / `X-Forwarded-For` from the proxy for secure cookies, rate limits
  and citizen-report IP hashing; don't expose `web:3300` directly to the internet.
- Search runs on Postgres full-text + trigram. With Replicate configured and an **Embedding model** set
  in **Admin → AI**, the worker also stores pgvector embeddings and results blend both. Rebuild the
  index any time from **Admin → AI** or `docker compose exec worker npm run bootstrap`.
- Updating: push and redeploy; migrations run automatically.

## Layout

`src/app/(app)` internal pages · `src/app/(public)` public site · `src/app/actions` server actions ·
`src/lib` domain logic (drill, explore, rbac, lifecycle, ingest, ai, budget, projects) ·
`src/worker` BullMQ jobs · `src/db` schema and migrations (`drizzle/`) · `src/seed` config and seed data
seeding · `scripts/` no-state check, admin creation · `tests/`.
