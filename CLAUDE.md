# CLAUDE.md

Guidance for Claude Code when working in this repository.

## Project

**qtapp** — a personal "Quiet Time" (QT) Bible devotional and journaling app, live in production at https://qt.navigators.tech (The Navigators ministry). Built around the **PRESS** method (Pray, Read, Examine, Say it back, Share). Cut over from a ~3-year-old Nuxt 2 codebase to a full Nuxt 4 rewrite on 2026-07-23 — see `docs/migration-plan.md` for the full migration history and cutover runbook.

## Current work: start here

The live plan is **`docs/nextupdateOct2026.md`** (and, while it's in progress, the Cloud Run move in
**`docs/cloud-run-migration-plan.md`**, whose progress log says which phase is next). Read the roadmap's
"Pick up here", "How we work" and "Phase 1 rounds" sections first: they say what's in progress, what's next, and the agreed way of working (commit locally on
`master`; push only when Roger explicitly says so; no Claude attribution in commits).

## Repo topology (important — two remotes, only one deploys)

- **`NavigatorsTech/DevoProject`** — the official org repo, and the only one that deploys (Cloud Run, keyless via Workload Identity Federation, which only trusts this repo's `master`). **Merging a PR into its `master` deploys to staging** (`.github/workflows/deploy-staging.yml`); **production is a manual "Promote to production" run** (`.github/workflows/promote-production.yml`), which sends staging's tested image to `qtapp`.
- **`rogeryeosgit/DevoProject`** — where day-to-day development happens (this machine's `origin`). Treat it as the working/backup repo; changes need to be separately pushed/PR'd into `NavigatorsTech/DevoProject` to actually reach production. GitHub shows a fork relationship between the two (NavigatorsTech is technically a fork of rogeryeosgit), so a cross-repo compare/PR works via `https://github.com/NavigatorsTech/DevoProject/compare/master...rogeryeosgit:DevoProject:master`.

## Stack

- **Nuxt 4** (`^4.0.0`), **Vue 3**, SSR (`ssr: true`) — NOT React, NOT Nuxt 2 anymore.
- **Vuetify 3** (via `vuetify-nuxt-module`) for UI (Material Design). Styling is almost entirely Vuetify utility/component classes + theme colors in `nuxt.config.ts`; there is almost no custom CSS.
- **Pinia** for state (`stores/` dir, one module per namespace), **file-based routing** (`pages/` dir, Nuxt 4's `[param]` bracket syntax for dynamic routes — not the old `_param` underscore convention).
- Backend: **Nitro** (`server/api/**/*.{get,post,put,delete}.ts`, built into Nuxt 4 — no separate Express process anymore), **MongoDB Atlas** via **Mongoose 8**, **Firebase** auth (client SDK + `firebase-admin`), **ESV Bible API** for scripture, kept for up to a day in a small MongoDB store (see "ESV passage store").
- Vue 3 **Composition API** (`<script setup lang="ts">`) throughout. **TypeScript** is used for all server code and stores; components mix TS and plain JS depending on complexity. No class components, no Options API.

## Commands

- `npm run dev` — Nuxt dev server (`nuxt dev`), loads `.env` automatically (Nitro's built-in env loading, no `dotenv` package needed).
- `npm run build` — production build, emits `.output/` (Nitro) — NOT `.nuxt` (that was the old Nuxt 2 shape).
- `npm run start` — production server (`node .output/server/index.mjs`).
- `npm run generate` — static site generation.
- `npm run typecheck` — `nuxt typecheck`.

There are **no tests, no test framework, no linter/prettier config, and no CI test suite** (CI exists — see Deployment below — but it only builds and deploys, it doesn't run tests). Do not assume any of these exist. There is a one-off, read-only **data validation script** (`scripts/validate-data.mjs`) used during the migration to sanity-check production data against the new schema — not a general test suite. There's also `scripts/mobile-overflow-check.js`, a paste-into-DevTools-console snippet (not a Node script) for manually checking mobile-viewport overflow/wrap bugs — see its header comment for usage.

## Layout (Nuxt 4 conventions)

- `pages/` — routed views; each `.vue` is a route. Dynamic routes use bracket params: `journalList/[jid]/`, `plansList/[pid]/`.
- `components/` — reusable Vue SFCs (`Passage.vue`, `JournalCard.vue`, `PlanCard.vue`, `PlanEditor.vue`, `PassagePicker.vue` (book/chapter/verse picker, backed by `data/bible-books.json`), `QTJournalEditor.vue`, `StreakCard.vue`).
- `layouts/` — `default.vue` (app-bar + nav drawer). `error.vue` lives at the repo root (Nuxt 4 convention), not under `layouts/`.
- `middleware/` — route guards: `check-auth.ts` (rehydrates token from cookie into the Pinia user store), `login-check.ts` (sends logged-out visitors to `/auth?redirect=<page>`). Attached per-page via `definePageMeta({ middleware: [...] })`.
- `stores/` — Pinia modules: `journal.ts`, `passage.ts`, `plan.ts`, `user.ts`. Access via `useJournalStore()` etc. (auto-imported composables), not `this.$store`.
- `composables/` — `useAuthFetch.ts` (`$fetch` wrapper that attaches the current user's Bearer token, with a 401-retry-once-then-logout backstop).
- `plugins/` — `firebase.client.ts` (initializes Firebase client SDK, syncs ID token refresh + a rolling 3-day idle-cap forced logout into cookies/Pinia — see its file comment for the exact mechanism).
- `server/` — Nitro backend:
  - `api/` — one file per REST endpoint (`plans/index.get.ts`, `qtJournalEntries/index.post.ts`, etc.), replacing the old single `router.js`.
  - `plugins/` — `mongo.ts`, `firebase-admin.ts` (boot-time initialization, Nitro's plugin convention).
  - `models/` — Mongoose models (`Plan.ts`, `QTEntry.ts`, `User.ts`, `PassageCache.ts`).
  - `utils/` — `auth.ts` (`checkUser`/`requireOwner` — token verification + ownership checks), `bible-retrieval.ts` (`getPassage`: store, then ESV API), `passageStore.ts` + `passageBudget.ts` (the store and its limits).
  - `middleware/` — runs on every request: `security-headers.ts` (content policy is report-only, violations logged as `CSP:`), `database.ts` (503 while MongoDB is down), `rate-limit.ts` (today's passage).
  - Validate ids and references from clients with `utils/validate.ts` (`requireId`, `requirePassageReference`); pages turn failed loads into error pages with `pageLoadError` (`composables/useAuthFetch.ts`).
- `nuxt.config.ts` — central config: `runtimeConfig` (server secrets, **must** be supplied via `NUXT_`-prefixed env vars — see below), Vuetify theme (dark-mode-only), modules list.
- `docs/migration-plan.md` — the full Nuxt 2→4 migration history, decisions, and bugs found. `docs/dependency-upgrade-plan.md` — a separate, not-yet-started plan for bringing dependencies (and Node itself) up to current versions.

## Domain model

- **Passage** — a Bible passage fetched from the ESV API. Default fallback: "Proverbs [day-of-month]".
- **Plan** — a reading plan mapping dates → passages; `Plan.passages` is a nested Mongoose `Map` of `Map` (month → day → reference). New users get `"--- Default Nav Plan ---"`.
- **QTEntry** (journal entry) — title, thoughts, applicationImplication, date, day, passageReference. `day` (YYYY-MM-DD) is the writer's own calendar day; entries from before Dec 2026 have none, so always read it through `entryDay()` (`stores/journal.ts`). `thoughts` and `applicationImplication` are **encrypted at rest** via `mongoose-field-encryption` (`server/models/QTEntry.ts`).
- **User** — email + `planChosen` (currently selected plan id).

## ESV passage store

ESV's terms allow storing at most 500 verses, or half of any one book, whichever is less. We stay far below on purpose: **at most 150 verses in total and a third of any book, for at most 24 hours** (`server/utils/passageBudget.ts`; don't raise these without re-reading the terms on api.esv.org). It lives in the MongoDB collection `passagecache` because Cloud Run stops idle instances, which emptied the old in-memory cache.

- Today's passage may push out older ones; a passage looked up for an old journal entry is only stored if there's room. A passage that's too big (e.g. Psalm 119) is fetched each time.
- Don't add a second copy anywhere (in-memory cache, another collection, files). **The nightly backup must keep skipping `passagecache`** (`--excludeCollection` in `deploy/backup-job.yaml`): 30 days of copies would break the terms.
- The store never blocks or fails a page: 1s limit, problems are logged as `BRService : … the passage store failed`.

## API endpoints (`server/api/`)

- `GET /api/passages/today` (optional `?planID=`), `GET /api/passages?passageReference=`
- `POST /api/users/verify` (verifies a Firebase ID token, provisions a default-plan `User` doc on first login), `GET|POST /api/users/planChosen`
- `GET|POST|PUT|DELETE /api/plans` — auth-guarded via `checkUser`; PUT/DELETE also enforce `requireOwner` (only creator can edit/delete, 403 not 401 for non-owners).
- `GET|POST|PUT|DELETE /api/qtJournalEntries` — same auth/ownership pattern.

## Auth flow

Client sign-in/register from `pages/auth/index.vue` → Firebase client SDK directly (email/password or Google) → `plugins/firebase.client.ts`'s `onIdTokenChanged` listener syncs the token into cookies (`jwt`, `expirationTime`, `qtAppID`, `lastActiveAt`) and the Pinia user store. `composables/useAuthFetch.ts` attaches the Bearer token to API calls. Server verifies with `admin.auth().verifyIdToken()` (`server/utils/auth.ts`). A rolling 3-day idle cap force-logs-out if too much time passes between token refreshes — see the plugin's file comment.

## Environment & secrets

Required at runtime, all via `NUXT_`-prefixed env vars (Nitro's `runtimeConfig` convention — **bare names like `MONGODB_ACCESS` get silently baked in at build time and ignored at runtime**, a real bug found during migration): `NUXT_MONGODB_ACCESS`, `NUXT_ESV_API_KEY`, `NUXT_MONGOOSE_SECRET`, `NUXT_CACHE_TTL`. `.env` is loaded automatically by Nitro in dev, no `dotenv` package needed. Dev also uses `fb-service-account.json` (the dev Firebase project's Admin key) at repo root — git-ignored. Production needs no Firebase key: the server only verifies ID tokens, which needs just the project ID, so Cloud Run sets `NUXT_FIREBASE_SERVICE_ACCOUNT_PATH=none` (`server/plugins/firebase-admin.ts`). Production's secrets are the Secret Manager secret `qtapp-env` (a dotenv file mounted at `/secrets/env/app.env`, read via `node --env-file-if-exists`); print key names, never values.

## Logging (`QTApp.log`)

The server writes **`logs/QTApp.log`** (`server/utils/logger.ts`, no logging dependency) — the successor of the Nuxt 2 app's log4js file, same line layout and old prefixes (`SERVER ROUTER:`, `AUTH:`, `BRService`, `DB Connector:`), plus `PASSAGE:` (today's passage silently fell back to Proverbs), `CLIENT:` (browser reports), `SLOW`, `PROCESS:` (crashes) and a daily `SUMMARY`. Lines also go to the console.

**In production (Cloud Run) there is no file**: `NUXT_LOG_DIR=none` + `NUXT_LOG_FORMAT=json` print one `{severity, message, ref}` JSON line per entry to Cloud Logging (project `qtapp-3b06e`, service `qtapp`). Same message text. Find an error ref with `jsonPayload.ref="K7Q2XA"` in Logs Explorer, or `gcloud logging read 'jsonPayload.ref="K7Q2XA"' --project=qtapp-3b06e`; lines without a ref (startup, `SUMMARY`) are plain `textPayload` — search their text. Logs stay 30 days in `_Default`, and a sink (`qtapp-logs-1y`) copies them to the bucket `qtapp-logs` (365 days; query with `--bucket=qtapp-logs --location=asia-southeast1 --view=_AllLogs`). The daily `SUMMARY` is written by the first request after 00:00 SGT, and each instance writes a final one when it stops (Cloud Run scales to zero, so expect several a day). The old server's file history (to 28 Nov 2026) is archived separately (see the migration plan, Phase 5).

- File mode (dev): **timestamps are always Singapore time** (`+08:00`), whatever the server's TZ.
- **One file per week** (Mon–Sun SGT): past weeks become `QTApp.<Monday>.log`, kept **365 days**, capped at 200 MB per file (then WARN+ only) and 5 GB in total (oldest deleted first).
- Settings: `NUXT_LOG_DIR` (default `logs`, relative to the working dir; `none` = no file), `NUXT_LOG_FORMAT` (`text` or `json`), `NUXT_LOG_LEVEL` (`info`; `debug` adds cache hits and stacks — dev only), `NUXT_LOG_RETENTION_DAYS`, `NUXT_LOG_MAX_FILE_MB`, `NUXT_LOG_MAX_TOTAL_MB`.
- **Error reference codes**: every request gets a 6-character code (`server/plugins/logging.ts`) that prefixes its log lines and comes back on failures as the `x-error-ref` header. Users see it as "Error ref: K7Q2XA" (`error.vue`, failure snackbars, via `errorRef`/`withErrorRef` in `composables/useAuthFetch.ts`); look it up with `grep K7Q2XA logs/QTApp*.log` (dev) or in Cloud Logging (production, see above).
- **One error hook logs every failed request** (5xx ERROR, 4xx WARN) — don't add per-handler try/catch just to log. 404s for routes that don't exist — pages or `/api` (vulnerability scanners probing `/.env`, `../` traversal, `/api/graphql`…) — are only counted, with the most-probed paths listed in the daily summary; Nuxt's own message for them embeds the full URL, so it's never logged. A handler's deliberate 404 ("Plan not found") is still logged.
- Browser problems: use `reportClientError(context, err)` / `reportClientEvent(...)` / `reportAuthFailure(...)` (`utils/reportClientError.ts`) instead of a bare `console.error`. They reach the log through the rate-limited `POST /api/client-log`.
- **Never log** tokens, request bodies, journal titles, `thoughts` or `applicationImplication` — identify entries by id. Logged paths keep only the `planID`/`passageReference` query params. User emails are fine (needed to diagnose auth).
- Hooks h3 calls outside the request's async context (`error`, `afterResponse`) must use `logger.forRef(event.context.ref)` to keep the code on their lines.

## Deployment

**Google Cloud Run since 28 Nov 2026** (history, decisions and progress log: `docs/cloud-run-migration-plan.md`). Project `qtapp-3b06e` ("NavTechApps", also the live Firebase project and shared with other NavTech apps: only touch `qtapp`-named resources; pass `--project=qtapp-3b06e` explicitly), region `asia-southeast1`. Database: MongoDB Atlas (AWS Singapore), project "Devotional": since 29 Nov 2026 the **free M0 cluster `QTFree`**, which has no Atlas backups of its own: the nightly backup below is the only one (the old Flex cluster `FirstCluster` was deleted on 3 Dec 2026; see `docs/database-cost-options.md`). Production's DB user `qtappaccess` has `readWrite` on `devoProjDB` only. Changing a secret needs a new revision, and traffic is pinned to revisions: use `--no-traffic --tag=candidate`, check the candidate's `/api/health`, then `update-traffic` (or just run the deploy workflows).

- **Service `qtapp`**: runs as SA `qtapp-site` (only reads secret `qtapp-env`); `--min-instances=0 --max-instances=2 --cpu=1 --memory=512Mi --concurrency=80 --timeout=60`, request-based CPU, no CPU boost, public. Env `NUXT_FIREBASE_SERVICE_ACCOUNT_PATH=none,NUXT_LOG_DIR=none,NUXT_LOG_FORMAT=json`; secret `qtapp-env` mounted at `/secrets/env/app.env`. These settings live on the service and carry over to each deploy. Cold start ~4s (first visit after ~15 min idle), then ~0.1s.
- **Image**: `Dockerfile` (Node 24 slim, only `.output`, non-root, `PORT=8080`, **`TZ=Asia/Singapore`** — SSR's "today" uses the server clock). Artifact Registry `asia-southeast1-docker.pkg.dev/qtapp-3b06e/qtapp/qtapp:<sha12>`, keeps the newest 3.
- **Staging — service `qtapp-staging` in the dev project `navtech-dev-apps`** (https://qtapp-staging-345652936642.asia-southeast1.run.app; that project also hosts other NavTech apps — only touch `qtapp`-named resources): built from the same source as production, with its own registry `qtapp`, SAs `qtapp-staging-site` / `qtapp-staging-deployer`, WIF pool `github` (same repo/branch condition), secret `qtapp-staging-env` (Atlas user `qtapp-staging`, readWrite on **`devoProjDB_staging`** only — it can't read production's `devoProjDB`; its own `NUXT_MONGOOSE_SECRET`), and the **dev Firebase project `navtech-dev-apps`** via `NUXT_PUBLIC_FIREBASE_*` env vars on the service (runtime overrides of the public config baked into the image). Max 1 instance. Seeded with production's default plan (re-copy it when new months are added, if staging should show them).
- **Deploy flow**: merging into `NavigatorsTech/DevoProject` `master` runs **"Deploy to staging"** (build + push `qtapp:<sha12>` to the dev project's registry, deploy to `qtapp-staging`). After checking staging, run **"Promote to production"** (Actions, manual): it copies the image staging is serving, unchanged (crane, same digest), into production's registry under its commit tag and deploys it to `qtapp`; or, given an `image_tag`, rolls production to an already-promoted build. The production deployer has only read access in the dev project (registry reader, `run.viewer` on `qtapp-staging`). Repository variables: `GCP_*` (production) and `GCP_STAGING_*` (dev). Both go through `scripts/cloudrun-deploy.sh`: a **no-traffic revision tagged `candidate`**, its `/api/health` (200 only with MongoDB reachable) polled for ~60s, then 100% traffic. If the check fails, users stay on the previous revision. Auth: SA `qtapp-deployer` via WIF pool `github` / provider `navigatorstech-devoproject` (condition: that repo's id and `refs/heads/master`). Repo variables: `GCP_PROJECT_ID`, `GCP_WORKLOAD_IDENTITY_PROVIDER`, `GCP_DEPLOYER_SERVICE_ACCOUNT`.
- **Who can deploy (since 29 Nov 2026)**: GitHub environments on NavigatorsTech/DevoProject. Runs started by `rogeryeosgit` use `staging-direct` / `production-direct` and deploy immediately; runs started by anyone else (including re-runs of his) use `staging` / `production`, which require his approval (admins can't bypass). All four only accept `master`. The jobs pick the environment from `github.triggering_actor`, and the keyless logins (WIF provider conditions in both projects) only accept `staging`/`production`, or the `-direct` ones when the OIDC token's `actor_id` is his (19966267). To allow another person to deploy without approval, add them in all three places; to add an approver, add them as a reviewer on `staging`/`production`.
- **Roll back** to an earlier revision: `gcloud run revisions list --service=qtapp --region=asia-southeast1 --project=qtapp-3b06e`, then `gcloud run services update-traffic qtapp --to-revisions=<revision>=100 --region=asia-southeast1 --project=qtapp-3b06e`. (The next deploy moves traffic to the new revision again.)
- **Domain**: Cloud Run domain mapping `qt.navigators.tech` (Google-managed cert, auto-renewed) behind the Cloudflare proxy (CNAME `ghs.googlehosted.com`). If a cert renewal ever fails, Cloudflare shows 526: grey-cloud the record while Google retries.
- **Secrets**: change one with `gcloud secrets versions add qtapp-env --data-file=<file> --project=qtapp-3b06e`, redeploy (or `gcloud run services update qtapp …` to roll a new revision), then destroy the old version.
- **Database backups**: nightly at 03:00 SGT, Cloud Run Job `qtapp-db-backup` (`deploy/backup-job.yaml`) → `gs://qtapp-3b06e-backups/daily/<date>/<HHMM>/`, kept 30 days, read-only Atlas user `qtapp-backup`. How to check and restore: **`docs/backups.md`**.
- **Health/read-only checks**: `curl https://qt.navigators.tech/api/health`; `gcloud run services describe qtapp --region=asia-southeast1 --project=qtapp-3b06e`; `gcloud logging read 'resource.labels.service_name="qtapp" AND severity>=WARNING' --project=qtapp-3b06e --freshness=1d`.

Before 28 Nov 2026 production ran on a self-hosted server (PM2 + nginx, deployed over SSH by the now-removed `deploy.yml`); that server was deleted on 3 Dec 2026, and `ecosystem.config.cjs.example` is kept only as a record of that setup.

## Conventions & gotchas

- Match existing style: Vue 3 Composition API (`<script setup>`), Vuetify 3 components, TypeScript on server/store code.
- No automated tests — verify changes by running `npm run dev` and exercising the flow manually. For anything touching auth/journal/plan flows, prefer testing against a throwaway Firebase test account over the user's own real account.
- `npm ci` requires `package-lock.json` to be in sync with `package.json` — if it drifts (e.g. from a stray `npm install` without committing the lock file), `npm ci` fails hard both locally and in CI. Regenerate with `npm install` and verify `npm ci` succeeds clean before committing.
