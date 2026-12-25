# Suitability Notes

An advisor enters a client's profile and a recommendation: a product to buy, or a 401(k) rollover to an IRA. Suitability Notes checks the recommendation against the profile, drafts the suitability note with Claude (or a template without a key), and lets the advisor edit it and approve it. A note cannot be approved while something blocks it, while the draft still has a gap, while it promises a return, or before every warning has been accepted.

![suitability-notes demo](docs/demo.gif)

## Features

- **Client profiles:** age, income, net worth, liquid net worth, experience, risk tolerance, time horizon, liquidity needs and objective. Each note keeps the profile it was opened with, so a later change never rewrites what an approved note was based on.
- **11 suitability checks**, each a warning or a block: product risk above risk tolerance, a lock-up longer than the time horizon, a short horizon for a risky product, concentration above 25% (warning) or 50% (block) of liquid net worth, liquidity needs, objective, complex products for inexperienced clients, age, and for rollovers higher yearly costs and missing written reasons.
- **Drafts:** Claude writes the reasons, risks, alternatives and an answer to each check; the layout around them is fixed. Without a key, or when the model keeps failing, a template fills in the facts on file and says plainly what only the advisor can write.
- **Review:** every edit is a new version, and a stale save (someone saved first) is refused. Approval locks one version, records who approved it and which warnings they accepted, and the note cannot change after that.
- **Promise detector:** wording such as "guaranteed", "risk-free" or "you'll see 10% a year" is flagged in every version and blocks approval.

| Method   | Path                              | What it does                                                                      |
| -------- | --------------------------------- | --------------------------------------------------------------------------------- |
| GET      | `/v1/clients`                     | Clients, with `q`, `limit`, `offset`                                              |
| POST     | `/v1/clients`                     | Add a client (accepts `Idempotency-Key`)                                          |
| GET, PUT | `/v1/clients/:id`                 | Read or change a client's profile                                                 |
| POST     | `/v1/notes`                       | Open a recommendation: checks it and queues the draft (accepts `Idempotency-Key`) |
| GET      | `/v1/notes`                       | Notes, by `status` and `clientId`, newest first, with a `before` cursor           |
| GET      | `/v1/notes/:id`                   | A note with its checks, every version and any promising wording                   |
| PUT      | `/v1/notes/:id/text`              | Save an edit as a new version: `{ text, baseVersion }`                            |
| POST     | `/v1/notes/:id/redraft`           | Draft it again from the start (earlier versions stay)                             |
| POST     | `/v1/notes/:id/approve`           | `{ approver, acknowledged: [codes] }`                                             |
| GET      | `/v1/summary`                     | Notes per status                                                                  |
| GET      | `/healthz`, `/readyz`, `/metrics` | Liveness, readiness, Prometheus                                                   |

Every `/v1` route needs `Authorization: Bearer <key>`, and each key sees only its own clients and notes.

**Frontend:** built, because the product is a review step. An advisor reads the checks beside the draft, edits it, ticks each warning and signs it off; an API alone would not show whether that works. Pages: the review queue, clients, a client with its recommendation form, and a note with its editor, approval and history.

## Run

```bash
cp .env.example .env                          # set POSTGRES_PASSWORD
docker compose up -d --build --wait           # postgres, api on :3000, worker, web on :3001
docker compose exec api node dist/keys.js web # prints an API key once: put it in .env as WEB_API_KEY
docker compose up -d --wait web
scripts/smoke.sh http://localhost:3000 "$(docker compose exec -T api node dist/keys.js smoke)"   # client, note, draft, approval
```

Set `ANTHROPIC_API_KEY` in `.env` for Claude's drafts. Development needs Node 24, pnpm 12 and Docker:

```bash
pnpm install && pnpm lint && pnpm typecheck && pnpm build
DATABASE_URL=postgres://postgres:postgres@localhost:5432/postgres pnpm test  # integration tests skip without it
cd apps/web && pnpm e2e                                                      # Playwright, against the running stack
```

## Tech

```
apps/api/   Express 5: TypeScript (ESM, strict), Postgres 17 via pg, zod, pino, prom-client, Sentry, Anthropic SDK
  src/modules/clients/   profile schema, repository, routes
  src/modules/notes/     checks.ts (the 11 checks), language.ts (promises), draft.ts (layout, template), claude.ts,
                         service.ts (approval rules, drafting), repository (versions, approval under a row lock, queue), routes
  src/modules/auth/, health/
  src/worker.ts          drafts queued notes
apps/web/   Next.js 16 (App Router, React 19, Tailwind 4), server-rendered; writes via server actions
ops/prometheus/  scrape config, p95/p99 recording rules, alerts
scripts/    smoke.sh, backup.sh, restore.sh, backup-restore-test.sh
```

**Type safety:** TypeScript strict with `noUncheckedIndexedAccess`, and typescript-eslint's type-checked rules. Every SQL query has a typed row, and the JSON a note stores is parsed with the same zod schema it was validated with. zod also validates env, requests, Claude's answers and every API response the web app reads.

**Operations:**

- **Queue:** a note waiting for a draft is a Postgres row claimed with `SKIP LOCKED` and a lease. Workers can be added; a dead worker's note is picked up again, and a worker whose lease was taken over writes nothing.
- **Races:** saving an edit and approving both lock the note's row, so two saves on the same version give one new version and one 409, and approval checks the version it locks.
- **Failures:** Claude is retried on overload and timeouts (the SDK's 2 retries, then `JOB_MAX_ATTEMPTS` with backoff); after that the template drafts the note, so no note is stuck.
- **Database pool:** `DB_POOL_MAX` is 10 per process. Keep (API + worker replicas) × 10 below Postgres `max_connections` (100 by default, so up to 9 processes).
- **Shutdown:** SIGTERM fails readiness, drains requests, lets running drafts finish, then closes the pool under `SHUTDOWN_TIMEOUT_MS`. `docker compose stop` exits 0 for every service.
- **What to watch:** `ops/prometheus/alerts.yml` covers the API or worker down, 5xx rate, p99 latency, readiness, a stalled worker, drafts piling up and failing Claude calls. `docker compose --profile monitoring up` starts Prometheus on :9090. Errors go to Sentry when `SENTRY_DSN` is set.
- **Rollback:** images are tagged with the git SHA, so a rollback redeploys the previous tag. Migrations only add (expand, then contract in a later release), so the previous image still runs.
- **Backups:** `backup.sh` and `restore.sh` use `pg_dump` and `pg_restore`. `backup-restore-test.sh` restores into a scratch database and compares row counts.

**Security:** client data is personal financial data, so the product keeps little of it: a label the advisor chooses instead of a name, and no account numbers, addresses or identity documents. With an Anthropic key, the profile, the recommendation and the advisor's reasons go to Claude, never the label. Everything the advisor typed is data to Claude: it is told so, and the tags around it are escaped; answers to checks that were not raised are dropped. API keys are random, stored as SHA-256 hashes and shown once. Rate limits apply per IP, and per key for opening notes and redrafts (each queues a model call). Bodies are capped at 10 kB for clients and 64 kB for notes. CORS allows only `CORS_ORIGINS` (none by default). Credential headers and query strings stay out of the logs, and clients never see 5xx details. Containers run as non-root, read-only, with all capabilities dropped. `.trivyignore` lists two busybox findings that had no published fix, with an expiry date.

**Measured** (API on the host, Postgres in Docker, MacBook, k6 for 45 s): 2,000 clients and 50,000 notes with 100,000 versions in the database. 30 advisors read the summary, page through the queue, open notes, list and search clients and edit notes in review, while 5 recommendations a second are opened. That is 23,424 requests at 520 req/s with 0 failures. p95 was 42 ms for a page of the queue, 43 ms for one note, 62 ms for the summary, 76 ms for a client search and 92 ms for opening a recommendation; in the first run, 76 ms for the client list and 40 ms for saving an edit. The queue and a note's versions are index-only or index scans under 0.5 ms.

## Tradeoffs

- **Not advice, and not a compliance decision.** The checks are prompts a reviewer would ask; the thresholds (25% and 50% of liquid assets, a 2-step risk gap, age 75) are my own and would be set by each firm's policy. Nothing here has been reviewed by a compliance officer.
- **Claude was tested against a stand-in only** (no API key here): the request, escaping, retries and fallback are covered by tests, but not the quality of real drafts.
- **Two kinds of recommendation:** buying one product, and a 401(k) to IRA rollover. Portfolios, sales, switches and annuities are out. A product's risk and liquidity are what the advisor enters; there is no product database.
- **US RIA wording only.** Rollover reasons follow the Department of Labor's PTE 2020-02; Reg BI, FINRA and Canadian KYC rules are not modelled.
- **The promise detector is a list of patterns.** It catches the common phrasings and misses others; it does not replace reading the note.
- **No sign-in per advisor:** a key is per firm, and the approver types their name. Real use needs accounts, roles and a four-eyes rule.
- **No CRM or custodian import, no PDF export,** and the client list's review count is computed per row (24 ms at offset 1,000 of 2,000 clients). The checklist's suggested pgvector and Redis/BullMQ were not used: nothing is searched by meaning, and a Postgres queue is enough.
