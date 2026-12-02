# Move the QT app (qt.navigators.tech) to Google Cloud Run

> Phase 1 Round C of `docs/nextupdateOct2026.md` is **on hold** (its plan is saved there). This migration comes first.

## Context
Roger wants the QT app off the self-hosted VPS (PM2 + nginx + SSH deploys) and onto Cloud Run, the same way Domain
Musing moved in Nov 2026 (`domainmusing/docs/gcp-migration-plan.md` is the template: region, keyless GitHub
builds, one secret per app, cost controls). **The database stays on MongoDB Atlas.** The app keeps connecting with the
same connection string; only Atlas's network access list changes.

**Decisions (Roger, 28 Nov 2026):**
- **Project:** `qtapp-3b06e` ("NavTechApps", Roger's personal Google account). It's also the **live Firebase project**,
  and will host other NavTech projects; its own billing account has a $20/month budget. Only add or change
  `qtapp`-named resources there.
- **Git flow, unchanged:** development happens in `rogeryeosgit/DevoProject`; production deploys only when Roger merges
  into `NavigatorsTech/DevoProject` master.
- **Atlas access:** allow from anywhere (`0.0.0.0/0`, already set). No Cloud NAT or static IP. The cluster is on AWS
  Singapore (ap-southeast-1), close to `asia-southeast1`.
- **Scaling:** scale to zero (`min-instances 0`). The first visit after an idle spell takes about 3–6s longer.
- **Deploys:** automatic when a PR is merged into `NavigatorsTech/DevoProject` master. The new version only gets
  traffic after `/api/health` passes on it.

**What the code review found** (the app is mostly Cloud Run-ready: stateless Nitro server, `PORT` env, SIGTERM
handled by Nitro's `close` hook, secrets already via `NUXT_*` env vars):

| Issue | On Cloud Run | Fix |
|---|---|---|
| `QTApp.log` file logging (`server/utils/logger.ts`) | The container disk is temporary memory and is wiped on every restart | Console only, as one JSON line per log entry with `severity`, which Cloud Logging understands. Keep 365 days in a log bucket. |
| SSR "today" uses the server's local date (`server/api/passages/today.get.ts:39`) | The container runs in UTC. Between 00:00 and 08:00 Singapore time the first paint would show yesterday's passage. | Set `TZ=Asia/Singapore` in the image (same as the VPS today) |
| Daily SUMMARY on a midnight timer (`server/plugins/logging.ts:164`) | Scale-to-zero and throttled CPU between requests mean the timer may never fire | Write the summary on the first request after midnight SGT and when an instance shuts down |
| `appVersion` from `git rev-parse` (`nuxt.config.ts:7`) | No `.git` inside the Docker build | Fall back to an `APP_GIT_SHA` build argument |
| `fb-service-account.json` read from a file (`server/plugins/firebase-admin.ts`) | — | **No key needed** (found 28 Nov): the server only verifies sign-in tokens, which needs just the project ID. `NUXT_FIREBASE_SERVICE_ACCOUNT_PATH=none` (`631318f`). |
| In-memory caches and rate limits (ESV cache, token cache, client-log limits, once-a-day warnings) | Kept per instance and lost on scale-to-zero | Acceptable: a few extra ESV calls a day, well under ESV's limits. No change. |
| Client IP for rate limiting (`getRequestIP` with X-Forwarded-For) | Cloudflare → Google adds to the chain; the first entry is still the visitor | No change; check it in testing |

## Phase 0: Google Cloud setup (Roger does the account parts)
1. **Roger:**
   - Run `gcloud auth login` (his personal Google account) on this PC (it opens a browser), and tell me NavTechApps' project
     **id**.
   - Confirm the project has billing, and add a **budget alert** of $5/month (emails at 50/90/100%).
2. **Me:**
   - Enable the Run, Artifact Registry, Secret Manager and IAM Credentials APIs.
   - Set the default region to `asia-southeast1`.
   - First look at what already runs in NavTechApps, so nothing existing gets touched.
3. **Artifact Registry repo `qtapp`** (Docker, asia-southeast1). Set the cleanup policy **before the first push**:
   keep the 3 newest images, and delete untagged images older than 7 days.
4. **Service accounts:**
   - `qtapp-site`, the runtime account: only `secretAccessor` on its secret.
   - `qtapp-deployer`: `artifactregistry.writer` on the `qtapp` repo, `run.developer` on the `qtapp` service, and
     `iam.serviceAccountUser` on `qtapp-site`.
   - Never use the default compute account.
5. **Workload Identity Federation:** pool `github`, provider `navigatorstech-devoproject`. Condition:
   `repository == 'NavigatorsTech/DevoProject'` and `ref == 'refs/heads/master'`. No keys stored in GitHub.
6. **Roger, in Atlas:**
   - Add `0.0.0.0/0` to Network Access, keeping the existing VPS entry until cutover.
   - Confirm the production DB user can only reach the app's database, and has a long random password.
   - Note the cluster's region, ideally Singapore, to match `asia-southeast1`.
7. **Log retention (recommended):** a log bucket `qtapp-logs` with **365-day** retention and a sink for the
   `qtapp` service. This matches the year of `QTApp.log` kept today, at about $0.05/month at today's volume.

## Phase 1: Code changes (local commits on master, one per step; not pushed until Roger says)
1. **`Dockerfile` + `.dockerignore`:**
   - Multi-stage build on `node:24-slim`: `npm ci` then `npm run build` with the `APP_GIT_SHA` build argument.
   - The runtime stage copies only `.output/`, which is self-contained, and runs as the non-root `node` user.
   - `ENV NODE_ENV=production PORT=8080 TZ=Asia/Singapore`.
   - `CMD ["node", "--env-file-if-exists=/secrets/env/app.env", ".output/server/index.mjs"]`. Node 24 loads the
     mounted dotenv secret; real env vars still win.
   - `.dockerignore` excludes `.env`, `fb-service-account.json`, `*.pem`, `logs/`, `.output`, `.nuxt`,
     `node_modules`, `.data`.
2. **`nuxt.config.ts`:** use `process.env.APP_GIT_SHA` when `git rev-parse` fails.
3. **Logger, Cloud Run mode** (`server/utils/logger.ts` and the `nuxt.config.ts` runtimeConfig):
   - `NUXT_LOG_DIR=none` turns the file off.
   - New `NUXT_LOG_FORMAT=json` prints `{"severity":"WARNING","message":"…","ref":"K7Q2XA"}`, mapping
     debug/info/warn/error/fatal → DEBUG/INFO/WARNING/ERROR/CRITICAL.
   - The message text stays exactly as today (`SERVER ROUTER: …`, `SLOW …`, `CLIENT: …`), so the same searches work
     in Logs Explorer: an error ref becomes `jsonPayload.ref="K7Q2XA"`.
   - Dev keeps the text format and the weekly files.
4. **Daily SUMMARY** (`server/plugins/logging.ts`): **keep all of its contents** (Roger, 28 Nov). It's triggered by
   the first request after 00:00 SGT, plus a final one in the `close` hook (instance stopping). The midnight timer
   goes. With up to 2 instances, each writes its own summary line.
5. **Deploy workflow** (`.github/workflows/deploy.yml`, rewritten):
   - **Validate:** `npm ci` and `npm run build`.
   - **Build:** `docker buildx` with `--provenance=false --sbom=false`, pushed as `qtapp:<sha>`.
   - **Deploy:**
     1. `gcloud run deploy qtapp --image … --no-traffic --tag candidate`.
     2. Poll `https://candidate---qtapp-….run.app/api/health` for up to about 60s.
     3. If it passes: `gcloud run services update-traffic qtapp --to-latest`.
     4. If it fails, the job fails and **users stay on the previous revision**. That's the automatic rollback,
        replacing today's `git reset` dance.
   - Auth uses `google-github-actions/auth` (WIF). The project, provider and SA come from GitHub **repo variables**
     on NavigatorsTech, not secrets.
   - The deploy job has `if: github.repository == 'NavigatorsTech/DevoProject'`, so pushes to rogeryeosgit never
     deploy.
   - **During Phases 2–3 the new workflow is `workflow_dispatch` only** (a separate `deploy-cloudrun.yml`). The SSH
     deploy stays as it is until cutover.
6. **Mongo connection options, only if testing shows a problem:**
   - `maxPoolSize: 10`.
   - `maxIdleTimeMS: 60000` if a request after a long idle hits a dead pooled socket. The driver already retries
     reads and writes once.

## Phase 2: First deploy, tested on the run.app URL (the live site stays on the VPS)
1. **Secrets** (Roger provides the production values; I only ever print key names):
   - `qtapp-env`: one dotenv file with `NUXT_MONGODB_ACCESS`, `NUXT_MONGOOSE_SECRET`, `NUXT_ESV_API_KEY`,
     `NUXT_CACHE_TTL=86400`.
   - One active version; destroy old versions after any update. (No Firebase key secret, see above.)
2. **Service `qtapp`:**
   - `--region asia-southeast1 --service-account qtapp-site`.
   - `--min-instances 0 --max-instances 2 --cpu 1 --memory 512Mi --concurrency 80 --timeout 60`.
   - Request-based CPU, no CPU boost, `--allow-unauthenticated`.
   - `--set-secrets /secrets/env/app.env=qtapp-env:latest`.
   - `--set-env-vars NUXT_FIREBASE_SERVICE_ACCOUNT_PATH=none,NUXT_LOG_DIR=none,NUXT_LOG_FORMAT=json`.
   - Then give `qtapp-deployer` `run.developer` on this service only.
   - Max 2 instead of 1: one slow instance doesn't stall everyone, and runaway cost is still capped.
3. **Roger:** temporarily add the run.app hostname to Firebase Auth's authorised domains, for Google sign-in.
4. **Tests on the run.app URL** (production database, so only Roger's own account, and test entries deleted
   afterwards):
   - **Basics:** the home page renders today's passage, and `/api/passages/today` returns the **Singapore** day even
     before 08:00 SGT. `/api/health` returns 200.
   - **Logged-in flows:** log in (email and Google); open, create, edit and delete a journal entry; plans list and
     editor; opening a journal entry URL directly.
   - **Logs:** the startup line shows `qtapp 2.0.0+<sha>`, levels show correctly in Logs Explorer, and searching an
     error ref finds its line.
   - **Cold start and idle:** wait about 20 minutes for scale-to-zero, then time the first load (target under 6s). A
     second test after a long idle with the instance kept alive checks that the database still answers.
   - **Memory:** compare rss in the logs with the VPS's SUMMARY lines; adjust from 512Mi if needed.
   - **Deploy rollback:** deploy a commit with health deliberately broken, using `workflow_dispatch` on a throwaway
     commit. Traffic must stay on the old revision.

## Phase 3: Cutover of qt.navigators.tech (at a quiet hour, with the VPS as instant rollback)
1. **Roger:** make sure that Google account is a verified owner of `navigators.tech` in Search Console (a TXT record
   in Cloudflare). This is needed for the domain mapping.
2. **Before switching:**
   - Note the current Cloudflare DNS record for `qt` (for rollback).
   - Check the zone's SSL mode; the target is **Full (strict)**.
3. **Map the domain:**
   - Create the domain mapping `qt.navigators.tech` → `qtapp` (free; no load balancer).
   - Change the `qt` record to `CNAME ghs.googlehosted.com`, **DNS-only (grey)** while Google issues the
     certificate, typically 15–30 minutes. Visitors may see errors in that window.
   - Once the certificate is active, switch the Cloudflare proxy back on (orange).
4. **Check the live site:**
   - Run the Phase 2 checks again on `https://qt.navigators.tech`, plus a password-reset/verification email, whose
     links point to the same host.
   - Remove the temporary run.app authorised domain.
5. **Rollback** (any time until Phase 5): put the old DNS record back. PM2 on the VPS is still running.

## Phase 4: Switch deploys over
- Point `deploy.yml` at Cloud Run (`push` to master), and delete the SSH job and the `SSH_*` repo secrets
  (Roger, on NavigatorsTech).
- The next real merge proves the full path: build, candidate health check, traffic switch.

## Phase 5: Retire the VPS side (Roger, after about a week of quiet logs)
1. Archive `/home/roger/qtapp-logs`, the old `QTApp.log` history, to this PC (e.g. `/diskd`).
2. Run `pm2 delete qtapp && pm2 save`, remove the nginx site and the Let's Encrypt renewal for `qt`, and remove the
   VPS IP from Atlas Network Access.
3. Decide whether the VPS is still needed for anything else.

## Phase 6: Docs and memory
- **`CLAUDE.md`:** deployment section (Cloud Run, service flags, how to deploy and roll back:
  `gcloud run services update-traffic qtapp --to-revisions <rev>=100`); logging section (Cloud Logging queries; file
  logs are dev only); the PM2 notes become history.
- **`README`:** update; mark `ecosystem.config.cjs.example` as legacy.
- **Migration record:** save this plan as `docs/cloud-run-migration-plan.md`, with a progress log and no real IPs,
  logins or key values.
- **Roadmap:** update "Pick up here" in `docs/nextupdateOct2026.md` (migration first; Round C afterwards).
- **Memory:** update `devoproject-two-remotes.md` (production is now Cloud Run).

## Cost controls (checked at each phase)
| Control | Setting |
|---|---|
| Budget alert | $20/month on NavTechApps' billing account (Roger, 28 Nov; shared with other NavTech projects) |
| Cloud Run | min 0 / max 2, request-based CPU, 512Mi: within the free tier at QT app traffic |
| Artifact Registry | keep 3 images, untagged deleted after 7 days; policy set before the first push |
| Secret Manager | 1 secret (`qtapp-env`), one active version, old versions destroyed |
| Builds | GitHub Actions (free), no Cloud Build |
| Networking | no load balancer, NAT or static IP; domain mapping only |
| Logs | 365-day bucket for the qtapp service only (about cents/month) |

**Expected:** under $1/month.

## Verification (end to end)
- **Locally:**
  - `npm run typecheck` and `npm run build`.
  - Build the image locally if Docker access allows, otherwise in Actions. Run it with `TZ` unset vs
    `TZ=Asia/Singapore`, and check `/api/passages/today` near the SGT/UTC day boundary using a faked clock.
  - Check that JSON log lines parse, and that `NUXT_LOG_DIR=none` creates no files.
- **On Cloud Run:** the Phase 2 checklist (passage day, login, journal CRUD, error ref in Logs Explorer, cold start,
  idle reconnect, health-gated rollback).
- **After cutover:** the live-site checks, then the first real merge deploys through the new workflow.

## Progress log
| Date | Phase | What happened |
|---|---|---|
| 2026-11-28 | — | Plan written and approved by Roger. Phase 1 Round C of the roadmap is on hold until the move is done. |
| 2026-11-28 | 1 | **Steps 1–5 done** (local commits `38afe0b` Dockerfile, `48bfd2b` APP_GIT_SHA, `5537834` JSON logging, `e27f7fa` request-driven summary, `7af20b3` manual Cloud Run workflow). Tested on this PC with the built output: the container's start command loads secrets from a dotenv file, serves on 8080, `TZ=Asia/Singapore` gives the Singapore day at 04:30 SGT (UTC gave the day before), `NUXT_LOG_DIR=none` + `NUXT_LOG_FORMAT=json` writes valid JSON lines with severity and ref and no files, dev text mode unchanged, and the summary is written after a (faked) midnight and on shutdown. The image itself is first built by Actions (no Docker access on this PC). Step 6 (Mongo pool options) only if Phase 2 shows a need. **Note:** `workflow_dispatch` only works once the workflow is on NavigatorsTech's master, so Phase 2 starts with merging these commits; they're safe on the VPS (file logging and the summary behave the same there). |
| 2026-11-28 | 0 | **Done.** Billing on, budget $20 (Roger). APIs enabled (Run, Artifact Registry, Secret Manager, IAM, IAM Credentials, STS). Artifact Registry `qtapp` (asia-southeast1): keep newest 3, delete the rest after 7 days. SAs `qtapp-site` (no roles yet) and `qtapp-deployer` (writer on `qtapp` registry, serviceAccountUser on `qtapp-site`; `run.developer` added on the service in Phase 2). WIF pool `github`, provider `navigatorstech-devoproject` (condition: NavigatorsTech/DevoProject's repository and owner **ids** and `refs/heads/master`), bound to `qtapp-deployer` for that repository id only. Log bucket `qtapp-logs` (asia-southeast1, 365 days) + sink `qtapp-logs-1y` for the `qtapp` service (logs also stay in `_Default` for 30 days, so Logs Explorer shows them by default). Also `631318f`: firebase-admin runs without a key on Cloud Run, so only one secret is needed. |
| 2026-11-28 | 2 | **First deploy done.** Secret `qtapp-env` (asia-southeast1, 4 keys, accessor `qtapp-site` only; local copy shredded). Service `qtapp` created with the planned flags and a placeholder image, then `qtapp-deployer` given `run.developer` on it. PR (Roger) merged into NavigatorsTech; the SSH deploy stayed green. "Deploy to Cloud Run" (manual run) built image `f166bb187ece` (85 MB), and revision `qtapp-00002-zay` passed its health check and took 100%. Checked: `/api/health` 200; today's passage matches the live site (Numbers 17, same Singapore day); startup line `qtapp 2.0.0+f166bb1`, firebase-admin keyless (project qtapp-3b06e); JSON severities show in Logs Explorer; an error ref is found with `jsonPayload.ref="…"` in `_Default` and (about a minute later) in the 365-day `qtapp-logs` bucket. **Safety net:** a revision with a broken DB address deployed with `--no-traffic` answered 503 while users stayed on `00002`; the env override was then removed (service env back to the 3 intended vars). Still to do: cold-start timing, signed-in flows (needs the run.app host in Firebase authorised domains), the SGT-day check between 00:00 and 08:00 SGT. |
| 2026-11-28 | 2 | **Phase 2 done.** Cold start 4.0s (container ~1.7s, DB connect 0.6s, ESV fetch ~1.3s because the passage cache starts empty), then 0.1s warm. Instances stop after ~15 min idle and write their "server stopping" summary; rss ~112 MB of 512 MiB. Lines without a ref (startup, summaries) land as `textPayload` with the right severity; lines with a ref as `jsonPayload`. Roger added the run.app host to Firebase authorised domains and tested email + Google sign-in, journal list, direct entry URL, create/edit/delete (twice, both deleted) and the plans pages: no errors. `navigators.tech` is already a verified domain for Roger's account, so the domain mapping can be created. Next: Phase 3 cutover. |
| 2026-11-28 | 3 | **Cutover in progress.** Roger switched the Cloudflare `qt` record to CNAME `ghs.googlehosted.com` (grey) before the mapping existed, so the site was briefly unreachable; the domain mapping `qt.navigators.tech` → `qtapp` was created straight away. Certificate (Google Trust Services, expires 26 Feb 2027, auto-renewed) provisioned at 19:17 SGT and served from 19:24. Downtime about 15–20 minutes. Checked live: `/api/health` 200, today's passage correct, `server: Google Frontend`. Next: proxy back on (orange), SSL mode check, Roger's sign-in and password-reset test, remove the run.app host from Firebase authorised domains. |
| 2026-11-28 | 3 | **Cutover done.** Cloudflare proxy back on (orange); the live site is served via Cloudflare from Cloud Run (`/api/health` 0.17s), so the zone's SSL mode is compatible (Full or Full strict). Roger signed in, opened the journal and tested a password-reset link on qt.navigators.tech. One expected WARN: the first health check on a cold start can see the DB still connecting (503 for ~0.5s); the deploy workflow's retries cover it. Left for Roger: remove the run.app host from Firebase authorised domains. |
| 2026-11-28 | 4 + 6 | **Prepared locally** (`1b4e215`, `468ab29`): `deploy-cloudrun.yml` now also runs on push to master; the SSH `deploy.yml` is removed; CLAUDE.md, README and `ecosystem.config.cjs.example` (marked legacy) describe Cloud Run. Takes effect when merged into NavigatorsTech; that merge is itself the first automatic Cloud Run deploy. Afterwards Roger deletes the `SSH_*` repository secrets on NavigatorsTech. |
| 2026-11-28 | 4 | **Done.** Roger merged; the push to NavigatorsTech master ran "Deploy to Cloud Run" automatically (1m59s): revision `qtapp-00006-jik` (`2.0.0+7e592d1`) took 100% after its health check. No SSH deploy ran. `SSH_*` repository secrets deleted (none left); the 3 `GCP_*` variables stay. Registry holds 2 images. **Next: Phase 5** (retire the old server's QT app, about a week after cutover, i.e. from ~5 Dec 2026) and one check of the Singapore day between 00:00 and 08:00 SGT. |
| 2026-11-28 | + | **Staging added** (Roger's choice: merge → staging automatically, a manual button → production; separate staging DB; dev Firebase; run.app address). Service `qtapp-staging` (SA `qtapp-staging-site`, secret `qtapp-staging-env`, min 0 / max 1, `NUXT_PUBLIC_FIREBASE_*` = navtech-dev-apps), first revision on the current production image `7e592d1`: health 200, page and server on navtech-dev-apps, passages from the staging DB. Atlas user `qtapp-staging` (Roger): readWrite on `devoProjDB_staging` only, checked that it's refused on `devoProjDB`. Default plan copied from production (78 months to Nov 2026). `qtapp-deployer` got `run.developer` on `qtapp-staging` and serviceAccountUser on `qtapp-staging-site`. Workflows (`14c7364`): `deploy-staging.yml` (replaces `deploy-cloudrun.yml`) and `promote-production.yml`, both via `scripts/cloudrun-deploy.sh`. The promote step's image lookup was dry-run against staging (resolves the serving revision's digest). Roger to add the staging host to navtech-dev-apps' authorised domains. |
| 2026-11-28 | + | **Staging flow proven end to end.** Roger merged: "Deploy to staging" ran on the push (1m44s) → `qtapp-staging-00002-fox` (`2.0.0+353c0c7`, navtech-dev-apps). He checked staging, then ran "Promote to production" (56s) → `qtapp-00008-ves` on the **same image digest** (`sha256:6cb717cd…`), still on qtapp-3b06e Firebase. Both `/api/health` 200. |
| 2026-11-28 | + | **Staging moved to the dev project** (Roger: staging shouldn't live in the production project). In `navtech-dev-apps` (shared with other NavTech apps; only `qtapp`-named resources added): registry `qtapp` (keep 3 / 7 days), SAs `qtapp-staging-site` (reads `qtapp-staging-env` only) and `qtapp-staging-deployer` (writer on that registry, `run.developer` on the service, serviceAccountUser on the runtime SA), WIF pool `github` / provider `navigatorstech-devoproject` (same repo-id/owner-id/master condition), secret `qtapp-staging-env` (copied from the old one), service `qtapp-staging` (same flags; https://qtapp-staging-345652936642.asia-southeast1.run.app). The production deployer `qtapp-deployer` got read-only access there: `artifactregistry.reader` on the dev `qtapp` registry and `run.viewer` on `qtapp-staging`. Workflows updated; the old staging in `qtapp-3b06e` is removed once the new one is proven. Note: Roger's $20 budget covers only `qtapp-3b06e`. |
| 2026-11-28 | + | **Dev-project staging proven; old staging removed.** Roger merged: "Deploy to staging" built in `navtech-dev-apps` and deployed `qtapp-staging-00002-duv`; "Promote to production" copied it with crane and deployed `qtapp-00010-gic`: the **same digest** (`sha256:82fcd555…`) in both projects. Both healthy, each on its own Firebase project. Then deleted from `qtapp-3b06e`: service `qtapp-staging`, secret `qtapp-staging-env`, SA `qtapp-staging-site` (their IAM bindings went with them). `qtapp-3b06e` now holds only production's QT resources (other NavTech `save-*` resources there were left alone). |
| 2026-11-29 | + | **Deploy approvals.** GitHub environments on NavigatorsTech/DevoProject (created via `gh api`, Roger's go-ahead): `staging` and `production` require rogeryeosgit's approval (admins can't bypass); `staging-direct` and `production-direct` have none; all four accept `master` only. The workflows (`dd8cdc3`) pick `-direct` when `github.triggering_actor` is rogeryeosgit, otherwise the approval environment. Both WIF providers now also require `assertion.environment` to be the approval one, or the `-direct` one with `assertion.actor_id == '19966267'`. Checked: Roger's merge → staging-direct, his promote → production-direct, and a re-run of the staging deploy after the tightened rules → staging-direct, all passing. Other admins (trusted, per Roger) keep admin rights. |
| 2026-12-03 | 5 | **Done.** Roger deleted the old server (PM2/nginx); the Atlas Flex cluster was deleted the same day. No deploy keys remain on either GitHub repo, the `SSH_*` secrets were already gone, and `qt.navigators.tech` resolves only through Cloudflare to Cloud Run. The old server's `QTApp.log` history (Oct–Nov 2026) was not found on rogerUbuntu; Cloud Logging holds everything since 28 Nov 2026 (365 days in `qtapp-logs`). **The migration is complete.** |
