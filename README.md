# Intelligence Research & Report Generator — vertical slice

This is a deliberately scoped-down first slice of the PRD: ingest →
keyword search → single-shot report generation, with a mechanical
citation check on the output. No Queues, no entity resolution, no
admin UI, no R2. See "Deferred from the full PRD" below for what's
missing and why, so nothing here is a silent gap.

## Stack

Cloudflare Worker (TypeScript) + D1. No frontend yet — this slice is
API-only, call it with curl or wire up your own UI once the pipeline
quality is validated.

## Setup

```bash
npm install

# 1. Create the D1 database and copy the returned database_id into
#    wrangler.toml (replace REPLACE_WITH_D1_DATABASE_ID)
npx wrangler d1 create intel-report-db

# 2. Apply schema
npm run db:init

# 3. Set secrets (never commit these)
npx wrangler secret put NEWSDATA_API_KEY
npx wrangler secret put OPENROUTER_API_KEY
npx wrangler secret put ADMIN_KEY   # any strong random string, gates /api/admin/*

# 4. Deploy
npm run deploy
```

## Usage

```bash
BASE=https://intel-report-app.<your-subdomain>.workers.dev

# Ingest articles for a subject/topic
curl -X POST "$BASE/api/admin/ingest/run" \
  -H "x-admin-key: $ADMIN_KEY" \
  -H "content-type: application/json" \
  -d '{"q":"Robert Tan","language":"id,en","country":"id"}'

# Search the stored corpus
curl "$BASE/api/articles/search?q=Robert%20Tan&limit=10"

# Generate a report (synchronous — will take 5-20s depending on model latency)
curl -X POST "$BASE/api/reports" \
  -H "content-type: application/json" \
  -d '{"subject_name":"Robert Tan","query":"Generate a profile and risk report"}'

# Fetch a saved report
curl "$BASE/api/reports/<report_id>"
```

## How the citation gate works

Per your call, this is "flag but still show," not "hard reject":
`src/report/citationCheck.ts` walks every claim in the model's
structured JSON output and checks its `citations` array against the
real set of article IDs that were actually sent as evidence. Anything
without a valid citation gets `flagged: true` in the JSON and a
visible `⚠️ UNSOURCED` marker in the rendered markdown. Nothing is
deleted — the model's raw claim is preserved either way, but it's now
distinguishable from something the system could actually verify.

If you later want the stricter mode, change `runCitationCheck` to
filter unsupported claims out instead of flagging them — the plumbing
is already there, it's a one-line change per array.

## Frontend (viewer)

`frontend/index.html` is a single-file, dependency-free viewer — generate
reports, browse recent ones, preview retrieval before spending an LLM
call, and run ingest. Follows the same vanilla-ES5/no-framework
convention as your other single-file apps (Irama, RacketFit, etc):
`document.createElement` only, no backticks/arrow functions/let-const/
async-await, no non-ASCII in script blocks.

Deploy it as its own Cloudflare Pages project (separate from the Worker,
same pattern as Irama/Wandr's frontend+API split):

```bash
cd frontend
npx wrangler pages deploy . --project-name intel-report-frontend --commit-dirty=true
```

Then open the deployed URL, click "Connection settings," and paste in
the Worker's URL (e.g. `https://intel-report-app.<subdomain>.workers.dev`).
Admin key is only needed for the ingest panel.

**Two things to know before you rely on this:**

1. **CORS is wide open (`Access-Control-Allow-Origin: *`) in `src/index.ts`.**
   That's fine for you developing solo, but note it means *any* site can
   call `/api/articles/search` and `/api/reports` from a browser, not just
   your Pages frontend. `/api/admin/*` is still gated by the `x-admin-key`
   header regardless of origin, so ingest is safe — the exposure is read
   access to search/report endpoints. Lock `ALLOWED_ORIGIN` to your actual
   Pages domain before this handles anything you'd mind being public.
2. **The admin key lives in the browser's `localStorage`.** Same tradeoff
   you already made with Wandr's admin PIN — acceptable for a tool only
   you use on your own machine, not something to reuse if this ever gets
   a second user.

## Deferred from the full PRD (on purpose — not forgotten)

- **Cloudflare Queues / async job processing.** Report generation is
  synchronous, capped at 8 articles, to fit inside a single Worker
  request. Raise the cap or add multi-stage summarization and you'll
  need Queues back — don't raise `MAX_ARTICLES` in `pipeline.ts`
  without also solving the timeout problem.
- **Entity resolution / aliases.** Subject search is literal keyword
  matching against `subject_name`. No alias table, no ambiguous-name
  disambiguation UI yet.
- **R2 storage.** Report content lives directly in D1 as TEXT. Fine at
  low volume; move to R2 + a D1 pointer once reports get long or
  numerous.
- **FTS / retrieval quality.** `searchArticles` uses `LIKE` across
  title/description/content. This is the single biggest quality risk
  in the whole system — a bad report from bad retrieval looks just as
  confident as a good one. Swap for D1 FTS5 or a vector index before
  trusting this beyond a demo.
- **ingest_runs logging, admin panel, retry UI.** Ingest results are
  returned in the HTTP response only, not persisted as a log.
- **Multi-stage pipeline (summarize → synthesize → validate).**
  Currently single-stage synthesis over raw (truncated) article
  snippets. Add per-article/per-cluster summarization once article
  counts need to exceed the 8-article cap.
- **PDF/DOCX export.** Markdown only for now.
