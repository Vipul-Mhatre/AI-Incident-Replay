# AI Incident Replay

> When production breaks, replay the crime scene.

Reconstructs production failures into a chronological incident replay, correlates the
evidence deterministically, and explains the most likely root cause — with the evidence
behind every claim.

## Live demo

**https://api-2d69-3000.prg1.zerops.app**

No login, no setup. Click **Replay Demo Incident**, or hit **Simulate Database Failure** on the
incidents page to generate a fresh incident and watch it get analysed.

---

## Problem

During an outage an engineer opens six tabs: logs, metrics, deployment history, environment
variables, database dashboards, traces. Then they manually try to line up timestamps under
time pressure. Most tools answer *"what is broken?"*. Almost none answer *"what changed, and
why did that break things?"*.

## Solution

AI Incident Replay ingests deployments, configuration changes, metrics and application events,
then:

1. **Correlates** them with a deterministic scoring engine (no LLM involved)
2. **Ranks** the strongest evidence for the observed failure
3. **Reasons** over only that ranked evidence with an LLM
4. **Validates** the response and strips anything the model invented
5. **Presents** a causal chain, confidence score, blast radius and a remediation plan

```
event → correlation → causal chain → root cause → evidence → remediation
```

---

## Features

- **Incident replay** — play / pause / 0.5x / 1x / 2x chronological reconstruction
- **AI root cause analysis** with a confidence score and explicit reasoning
- **Evidence panel** — every conclusion links back to the raw event that supports it
- **Causality graph** — an interactive DAG with edges coloured by confidence band
- **Alternative hypotheses** — required whenever confidence falls below 70%
- **"What changed?"** — deployments, env vars, DB config and infra changes before detection
- **Blast radius** — affected services, request/user impact, revenue risk
- **Remediation** — prioritised, risk-rated actions that require human approval
- **Incident simulator** — generate a live incident from three realistic scenarios
- **Graceful degradation** — works fully with zero AI keys configured

---

## Architecture

Diagrams are authored as Mermaid in [`/docs`](./docs) and pre-rendered to themed SVG.
Regenerate with `npm run diagrams`. They are also viewable in-app at `/architecture`.

| Diagram | Source | Shows |
|---|---|---|
| [Deployment topology](./docs/architecture.svg) | [`architecture.mmd`](./docs/architecture.mmd) | The three Zerops services and how requests flow |
| [Analysis pipeline](./docs/analysis-pipeline.svg) | [`analysis-pipeline.mmd`](./docs/analysis-pipeline.mmd) | Correlation → LLM → validation → fallback |
| [Data model](./docs/data-model.svg) | [`data-model.mmd`](./docs/data-model.mmd) | The six related PostgreSQL tables |

```mermaid
graph TB
    subgraph zerops["ZEROPS PROJECT"]
        subgraph api["api · nodejs@20"]
            ui["Incident Replay UI"]
            rest["REST API"]
            corr["Correlation Engine"]
            ai_layer["AI Root Cause"]
            fallback["Deterministic Fallback"]
        end
        db[("db · postgresql@16")]
        cache[("cache · valkey@7.2")]
    end
    llm{{"gemini → openai → groq → anthropic"}}

    ui --> rest
    rest --> db
    rest -.-> cache
    rest --> corr
    corr -->|"ranked evidence only"| ai_layer
    ai_layer --> llm
    llm --> ai_layer
    ai_layer -.->|"all providers fail"| fallback
    fallback --> db
    ai_layer --> db
```

> The diagrams are **pre-rendered rather than shipped as a runtime dependency**. Adding the
> Mermaid library grew the bundle from 69 kB to 224 kB gzipped (3.5 MB raw — katex, cytoscape and
> every diagram engine) for three static images. A tool meant to load fast mid-incident shouldn't
> pay that. Build-time SVGs cost zero JS and load lazily.

### Why PostgreSQL

The incident model is deeply relational — incident → service → deployment → config change →
metric anomaly → error → correlation → analysis → recommendation. Foreign keys, JSONB metadata
and time-range queries across six related tables are exactly what Postgres is good at.

### Why a cache

Assembling a full incident payload touches five tables. Valkey caches the assembled result for
60s. It is strictly an optimisation: if the cache is unreachable the API logs a warning once and
serves directly from Postgres. Verified working in both states.

---

## The correlation engine

This is the part that makes it more than a ChatGPT wrapper. Handing thousands of raw events to a
model produces confident nonsense. Instead, every event is scored as a candidate cause of the
observed failure across five weighted axes:

| Axis | Weight | What it measures |
|------|--------|------------------|
| Temporal proximity | 0.30 | Exponential decay from the failure. Effects cannot precede causes — anything after the failure scores **0** and is discarded. |
| Causal relevance | 0.25 | An SRE domain matrix: can event type A plausibly cause type B? |
| Service dependency | 0.15 | Graph distance from the candidate's service to the failing one. |
| Anomaly strength | 0.20 | Deviation from metric baseline, saturating at 4x. |
| Change significance | 0.10 | Did something actually change, or is this another symptom? |

### Choosing a defensible root cause

Top-ranked ≠ root cause. The highest scorer is often just the symptom nearest in time to the
failure — naming "timeouts increased" as the cause of "incident detected" is circular. So the
engine prefers, in order:

1. **The most specific change.** `DATABASE_URL changed` beats `deployment completed`; one is
   actionable, the other is a marker.
2. **The earliest non-symptom** in the top scoring band — the head of the cascade, not its tail.
3. The top-ranked event as a last resort.

When no change is recorded at all, it says so plainly rather than inventing a culprit:

> No configuration or deployment change was recorded before this incident, so it does not appear
> to be change-induced. The earliest anomaly in the causal cascade is: Connection pool at 90%
> capacity … but without a recorded change the underlying trigger remains unconfirmed.

---

## AI safety

The model is constrained, not trusted:

- **Structured output** validated against a strict Zod schema
- **Hallucination pruning** — any event ID the model invented is dropped before display
- **Language softening** — "caused the outage" is rewritten to "is the most likely cause"
- **Forced alternatives** — confidence below 70% requires at least two alternative hypotheses
- **No autonomous action** — `automated` is forced to `false` on every recommendation regardless
  of what the model returns. Buttons say *Prepare action*, never *Execute*.
- **Deterministic fallback** — if every provider fails, the correlation engine produces the
  analysis alone, capped at 75% confidence and flagged `degraded` in the UI.

Provider chain, tried in order: **Gemini → OpenAI → Groq → Anthropic**. With no keys at all the
product still fully works.

---

## Tech stack

| Layer | Choice |
|-------|--------|
| Frontend | React 18 + TypeScript + Vite, hand-rolled CSS design system |
| Backend | Node.js 20 + Express + TypeScript |
| Database | PostgreSQL 16 |
| Cache | Valkey 7.2 |
| Validation | Zod |
| Tests | Vitest |
| Hosting | Zerops |

No component library and no charting library — the timeline, causality graph and confidence
meters are purpose-built SVG/CSS, which keeps the bundle at **~69 kB gzipped**.

---

## API

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/health` | Health of Postgres, cache and AI providers |
| `GET` | `/api/services` | List services |
| `GET` | `/api/incidents` | List incidents (`?status=`, `?severity=`) |
| `GET` | `/api/incidents/:id` | Full incident: events, metrics, deploys, config, what-changed |
| `GET` | `/api/incidents/:id/events` | Events only |
| `GET` | `/api/incidents/:id/evidence` | Correlation ranking with per-axis factor breakdown |
| `POST` | `/api/incidents/:id/analyze` | Run analysis (`?force=true` to bypass cache). Rate limited 10/min |
| `GET` | `/api/incidents/:id/replay` | Replay frames with metric deltas |
| `GET` | `/api/incidents/:id/blast-radius` | Impact summary |
| `GET` | `/api/demo/scenarios` | Available simulator scenarios |
| `POST` | `/api/demo/simulate-incident` | Generate a live incident. Rate limited 12/min |

---

## Local development

```bash
# 1. Dependencies
npm install

# 2. Start Postgres + Valkey
docker run -d --name air-pg -e POSTGRES_PASSWORD=postgres \
  -e POSTGRES_DB=incident_replay -p 55432:5432 postgres:16-alpine
docker run -d --name air-redis -p 56379:6379 valkey/valkey:7.2-alpine

# 3. Configure
cp .env.example backend/.env      # set DB_PORT=55432, REDIS_PORT=56379

# 4. Migrate + seed
npm run db:seed --workspace=backend

# 5. Run
npm run dev
```

Frontend on `http://localhost:5173`, API on `http://localhost:3001`.

```bash
npm test --workspace=backend    # 20 tests
```

---

## Deploying to Zerops

Two services, both defined in `zerops-project-import.yml`:

1. Create the project via **Import project** using `zerops-project-import.yml`
2. Connect the `api` service to this repository
3. Zerops reads `zerops.yml` and will:
   - build the frontend, build the backend, copy the SPA into `backend/public`
   - run migrations and seed on `initCommands` (both idempotent)
   - start on port 3000 with a health check at `/api/health`
4. Optionally set `GEMINI_API_KEY` (or any provider key) as a **secret env variable**

The frontend and API deploy as a **single Node runtime** — the API serves the built SPA with a
non-`/api` catch-all route for client-side routing. This is a deliberate simplification: one
service, one origin, no CORS in production.

Database credentials are injected by Zerops via `${db_hostname}`, `${db_user}`, `${db_password}`
and are never committed.

### Two things that bit me during deploy

Documented because both fail *silently*:

1. **Valkey requires auth.** Zerops provisions it with a `default` ACL user and a generated
   password. Omitting `REDIS_USER`/`REDIS_PASSWORD` doesn't error — the client connects, fails
   AUTH, and the API quietly falls back to Postgres. Health showed `redis: degraded` while
   everything still worked. Fixed by passing `${cache_password}`.
2. **`enableSubdomainAccess: true` in the import YAML did not take effect.** The service ran
   healthy (internal probes returned 200) but the public URL served a 502. Enable it via the
   GUI, or `PUT /service-stack/{id}/enable-subdomain-access`. Propagation takes ~3 minutes.

---

## Verified in production

Executed against the live Zerops deployment — **16/16 passed**:

- Landing page, SPA deep links and static assets all serve correctly
- Health reports `postgres: ok`, `redis: ok`, `ai: degraded` (no key configured — by design)
- Migrations + seed ran on `initCommands`; 3 incidents present
- Simulator generated a live incident, then analysis identified `DATABASE_URL` at 75% confidence
  and recommended restoring it — **with no LLM configured**
- Config values redacted; no recommendation marked `automated`
- Cache verified serving (`cached: true`, 294ms cold → 205ms warm)
- `400` returned on malformed UUID

## Verified locally

Everything below was executed against real PostgreSQL and Valkey containers:

- Migrations and seed run clean; 3 incidents, 26 events, 27 metric samples
- Health endpoint reports per-dependency status accurately
- Correlation ranking returns sensible decaying scores
- Analysis identifies `DATABASE_URL` and recommends restoring it — **with no AI key configured**
- Simulator generates a 10-event incident that flows through the same pipeline
- Config values redacted to 8× `U+2022`; zero credential strings in any response
- Errors: `400` invalid UUID, `400` invalid enum, `404` missing, `404` unknown route
- Rate limiting returns `429` on request 11 of 13
- Security headers present, `X-Powered-By` suppressed
- Cache failure verified non-fatal — API serves from Postgres and self-heals
- SPA, deep links and static assets all served correctly from the API in production mode

---

## Limitations

Honest about what this MVP is not:

- **Seeded telemetry.** It does not yet ingest live Zerops logs/metrics. The ingestion boundary
  exists (`source` field on every event) but is fed by the seeder and simulator.
- **Static dependency graph.** Service topology is hardcoded rather than discovered.
- **Blast radius figures are demo data**, labelled as such in the UI.
- **Causal matrix is hand-authored.** It encodes common SRE patterns, not learned behaviour.
- **No auth.** Deliberate — a judge should not have to register. Not production-ready as-is.
- **Single-node detection.** Threshold-based grouping, not statistical anomaly detection.

## Future work

- Real OpenTelemetry / Zerops log ingestion at the existing event boundary
- Learned causal weights from historical incident outcomes
- Distributed tracing to replace the static dependency graph
- Automated post-incident report generation
- Streaming updates via SSE for genuinely live incidents

## AI usage

Built with an AI coding agent. It contributed the correlation scoring implementation, the React
component layer and the seed dataset. The design decisions that matter — correlating before
prompting, preferring specific changes over deploy markers, refusing to name a symptom as a root
cause, and forcing every recommendation to require human approval — were identified and
corrected during testing, when the first fallback implementation blamed "timeouts increased" for
an incident. That bug is what produced the candidate-selection logic described above.
