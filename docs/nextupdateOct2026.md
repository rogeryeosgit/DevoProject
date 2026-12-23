# QT App (DevoProject): plan for the next stage

## ▶ Pick up here (last updated 23 Dec 2026)
- **Done (28 Nov – 3 Dec 2026): production moved to Google Cloud Run** with staging in the dev project, approvals,
  the free Atlas cluster and nightly backups (`docs/cloud-run-migration-plan.md`, `docs/backups.md`,
  `docs/database-cost-options.md`). The old server and the Flex cluster are deleted.
- Deployed 23 Oct 2026: Rounds A and B, the journal-entry page fix (`fe52fe1`) and the 5s database timeout.
- **Done 23 Dec 2026, deployed to production: Round R** (security updates and small bugs
  found in the production logs), see the table below.
- **Done 23 Dec 2026, deployed to production (`8d263a0`): C2 and the journal Cancel confirmation.**
- **Done 23 Dec 2026, deployed to production (`121e248`): C3 and C4.** Round C is complete.
- **Done 23 Dec 2026, deployed to production (`6f7ab25`): Round D (D1-D6), the "QT App" title link and the ESV passage
  store** ("extra" rows under D). D7 closed without changes. The nightly backup job was updated first, so it skips the
  store's collection.
- **Security policy (D4), before enforcing it:** Cloudflare's visitor statistics are now allowed (Roger keeps them);
  read the `CSP:` log lines again in early January 2027.
- **Next: Phase 1, Round E** (safety net), see "Phase 1 rounds" below.
- **Phase 0:** done, except item 1 (struck out by Roger).

## How we work (agreed with Roger)
- Commit **locally on `master`** on rogerUbuntu (`/home/roger/work/DevoProject`). **Never push to GitHub, open PRs or
  change remote branches unless Roger explicitly says so in that request.** No feature branches unless he asks.
- **No Claude attribution** in commits or PRs (no `Co-Authored-By: Claude`, no "Generated with" lines).
- Production deploys only when Roger merges a PR from `rogeryeosgit:master` into `NavigatorsTech/DevoProject`.
- Work in **small rounds of small steps**, one commit per step, each tested before the next. **After each round,
  list the next round's steps in full.**
- **Confirm a problem exists, and why, before changing code** (e.g. A2 turned out not to be a bug).
- Testing: `npm run typecheck` and `npm run build`. Then the dev server on this box (localhost:3000, Docker MongoDB),
  or a production build on port 3100 (`node --env-file=.env .output/server/index.mjs`, with `NUXT_LOG_DIR` outside
  the repo). Logged-in flows use a **throwaway `navtech-dev-apps` Firebase user** (firebase-admin custom token, plus
  the session planted in headless Chrome at `/usr/bin/google-chrome`); delete it afterwards. To simulate a database
  outage without sudo, use a small TCP relay in front of MongoDB and kill it.
- Diagnostics: `logs/QTApp.log` (error refs, SLOW breakdowns, CLIENT reports). Production log:
  `/home/roger/qtapp-logs/QTApp.log`.

## Phase 1 rounds (the step-by-step breakdown of Phase 1)
| Round | Step | Change | Status |
|---|---|---|---|
| **A: quick fixes** | A1 | Deleting a plan moves its users to the default plan; the default plan can't be deleted | ✅ `321ab1d` |
| | A2 | "Plan edit page loads the plan twice" | ✅ dropped: not a bug (ofetch retries a failed GET once) |
| | A3 | `/api/health` (MongoDB ping, 200/503) | ✅ `b8a0339` |
| | A4 | Deploy health check uses `/api/health` (30s of retries; falls back to `/` for older versions) | ✅ `5a8443c` |
| **B: show errors** | B1 | Plan create/update/delete show "Couldn't … (Error ref)" and stay on the page | ✅ `fc0ae8c` |
| | B2 | Journal delete waits, and only leaves the page on success | ✅ `1868fc8` |
| | B3 | Shared `useSnackbar()` replaces the copied snackbar code (no visible change) | ✅ `335bcd6` |
| | extra | Journal entry pages failed when opened directly (live bug since 21 Oct) | ✅ `fe52fe1` |
| | extra | Dev server reloaded error pages forever (`ignore: ['logs/**']`) | ✅ `cb029d7` |
| | extra | Database calls fail after 5s (was 30s); first connection retried | ✅ `7d30d7a` |
| **R: updates and log finds (23 Dec)** | R1 | Security updates by hand (Dependabot #69-#75, PRs closed). One critical `mongodb` alert stays open until Mongoose 9 or a `mongodb://` connection string: see `docs/dependency-upgrade-plan.md`, "Update 2026-12-23" | ✅ `0984bc7` |
| | R2 | Logged-out visitors go to the login page and then on to the page they wanted (was a 404); people still signed in are sent straight back. A message says why they need to log in | ✅ `950d822`, `a26f61d` |
| | R3 | A double tap on Save stored a journal entry (or new plan) twice. **Existing duplicates in production are not cleaned up** | ✅ `78d5bca` |
| | R4 | `/api/health` waits up to 2s for the first connection on a cold start (was a false 503) | ✅ `6ed96dc` |
| | R5 | "Reload the app after a deploy replaced its code files" | ✅ dropped: Nuxt already does it (tested 23 Dec: a missing file reloads the page once and it recovers; the error is only logged first) |
| **C: plan editor** | C1 | Month labels depending on the viewer's timezone | ✅ dropped (Roger, 22 Nov): fine as is, people pick the plan's date as their own current date |
| | C2 | Cancel in the passage picker really undoes the change, and a day's passage can be cleared (`PlanEditor.vue`) | ✅ `d994480` |
| | extra | Cancel on a new or edited journal entry asks before discarding unsaved writing (Roger, 23 Dec) | ✅ `83b282c` |
| | C3 | The second verse can't come before the first (`PassagePicker.vue`) | ✅ `9e5c1bc` |
| | C4 | Leaving an edited journal entry or a plan page with unsaved changes asks first: Cancel, menu or Back (`useUnsavedChangesGuard`) | ✅ `90f694e` |
| **D: security & API safety** | D1 | Malformed IDs return 404, not 500; pages show "not found" instead of the generic error (e.g. a missing journal entry) | ✅ `8124765` |
| | D2 | Journal list capped at 100, passage references checked, a chosen plan must exist, lookups use the login token's email | ✅ `6a7f893` |
| | D3 | Each entry stores its writer's own calendar day (`day`), worked out by the server (`server/utils/entryDay.ts`): the opening time counts only within 3 hours. Older entries have no `day` and are shown as before | ✅ `fc14ed2` |
| | D4 | Security headers (`server/middleware/security-headers.ts`). The full content policy is **report-only**: read the `CSP:` log lines for a week or two after deploying, then enforce it | ✅ `ef6f3ac` |
| | D5 | Database down: 503 at once and a "try again" page. ESV down: reference shown, journaling still works. Token cache bounded | ✅ `94e8298`, `ec2a871` |
| | D6 | Today's passage limited to 300 requests/minute per visitor, in the app (`server/middleware/rate-limit.ts`) | ✅ `bc6deed` |
| | D7 | Firebase API key and authorised domains: nothing to change for now (Roger, 23 Dec), see "D7 findings" below | ✅ closed |
| | extra | The "QT App" title links to the home page, asking first if there's unsaved work (Roger, 23 Dec) | ✅ `0d79c47` |
| | extra | Passage text kept in MongoDB for up to a day, at most 150 verses (ESV allows 500). 88% of ESV calls were repeats, because Cloud Run stopping idle instances emptied the in-memory cache. See "ESV passage store" in `CLAUDE.md` | ✅ `6f7ab25` |
| | extra | `/error` goes to the home page. Before R2, people whose login cookies had run out (after about an hour) were sent to `/error`, and phones kept reopening it (reported by Roger, 23 Dec). Returning to every page after the cookies expire was tested: all fine | ✅ this commit |
| **E: safety net (NEXT)** | E1 | CI on every push to `master`: build, typecheck, audit (`.github/workflows/ci.yml`) | ⬜ |
| | E2 | `typeCheck` on in `nuxt.config.ts`; type the store state | ⬜ |
| | E3 | Refresh outdated docs: README setup; Node version and endpoint list in `CLAUDE.md` | ⬜ |
| | E4 | Fix the `useLayout` and `optimizeDeps` build warnings; local MongoDB to version 8 | ⬜ |
| | E5 | Android keyboard check of the journal text box on a real phone (Roger) | ⬜ |
| | E6 | Logged-in flash for stale sessions (low priority) | ⬜ |

### D7 findings (checked 23 Dec 2026, nothing changed)
- **Authorised domains: nothing to trim.** Production allows only the two Firebase defaults, `qt.navigators.tech` and
  `tms.navigators.tech` (TMS App); `localhost` isn't on it.
- **API key: don't restrict it to QT's domain.** The one browser key in `qtapp-3b06e` is shared by three apps (Devo,
  TMS, Study Materials), so that would break sign-in for the others. It has API restrictions but no website ones.
- **Two ways forward:** (a) list every site that uses the key, then restrict it to all of them; or (b) give QT its own
  key (Identity Toolkit and Secure Token only; `https://qt.navigators.tech/*` and
  `https://qtapp-3b06e.firebaseapp.com/*`), as the dev project's "SSO Browser Key" does. (b) is safe on its own, but
  only helps once the shared key is restricted too.
- **Decision (Roger, 23 Dec): leave it as is.** For later: TMS runs on `tms.navigators.tech`, Study Materials on
  `study.navigators.tech`.
- Low urgency: a Firebase web key is public by design and only identifies the project. It doesn't grant data access.

The detailed Phase 1 notes further down give the background for these steps.

## Context
Roger wants the next round of improvements for **qtapp** (Nuxt 4, live at qt.navigators.tech). The Nuxt 2 → 4
cutover on 2026-07-23 took 76 commits in July. Since then it's been maintenance only.

**Sources reviewed:**
- **GitHub project board "Devo Project Project Board"** (users/rogeryeosgit/projects/2), 59 draft cards:
  29 Done, 24 To do, **5 In progress**, **1 Bug**. This is the main backlog; Roger says it's the most up to date.
- **Repo docs:** `CLAUDE.md`, `README.md`, `docs/migration-plan.md`, `docs/dependency-upgrade-plan.md`, `docs/Notes.md`.
- **Notion:** the QT App wishlist (on the "Projects" page), Mrs Yeun's ideas (on the "NavTech" page), QT-sharing goals
  (on "Servant Team"), and the task **"Update QT passages", due 2026-10-31**.
- **Code review** and **GitHub** (at the time: 0 open issues, 9 Dependabot PRs, 2 unpushed commits).

**Status (22 Oct 2026):**
- **Done and deployed 21 Oct** (PRs #57 and #58 into NavigatorsTech): `QTApp.log` logging (weekly files, SGT
  timestamps, error reference codes, browser/sign-in reports, SLOW-request breakdowns), the typecheck fix, the
  Logout menu duplicate-ID fix, the npm audit update (31 → 15 advisories), Mongo bound to localhost, the local seed
  plan refresh (Jun 2020 – Oct 2026), `pm2 save` in `deploy.yml`, and production `NUXT_LOG_DIR`.
- **On `rogeryeosgit` master, not deployed yet:** the scanner-404 noise fix (`2a69d66`).
- **Committed locally only (not pushed) as of 22 Oct:** Phase 1 Rounds A and B, and **`fe52fe1`, a fix for a bug
  that is live in production:** since the 21 Oct deploy, opening or refreshing a journal entry's page
  (`/journalList/<id>`) directly shows "An error occurred". Opening it from the journal list still works. Deploy
  soon.
- **Most urgent:** production's default reading plan **ends 31 Oct 2026** (see Phase 0.1).

**Overall theme:** the board's 5 "In progress" cards, all untouched since Feb 2025, describe a **redesign**: a
personalised home page, a profile page, and better plan and journal views. Most Notion ideas fit inside that
redesign. So the plan is: clear the urgent items (Phase 0), fix correctness and security (Phase 1), then do the
redesign as the main release (Phase 2), with a backlog after that.

Workflow: commit straight to `master` on `rogeryeosgit/DevoProject` (no feature branches unless Roger asks), then
open a PR from `rogeryeosgit:master` into `NavigatorsTech/DevoProject`. Merging that PR deploys to production.

---

## Phase 0: This week

1. ~~**Extend the reading plan's passages: deadline 31 Oct**~~ **Struck out (Roger, 22 Oct).** Next month's
   passages arrive on the last day of each month, as a JPG, so Roger loads them himself for now; he'll automate it
   later. Production's default plan covers Jun 2020 – Oct 2026 as of 21 Oct. If a month is ever missing, `QTApp.log`
   shows `PASSAGE: … has no passage …` WARN lines. Idea for that automation: read the JPG (OCR), turn it into
   `date,reference` rows, validate them against `data/bible-books.json`, and dry-run before writing `passages.<MMM YYYY>.<D>`.
2. ✅ **"Verification emails / Firebase emails always go to spam"** was already set up by Roger. Checked in public DNS
   on 22 Oct: `firebase=qtapp-3b06e` domain verification, SPF `include:_spf.firebasemail.com`, DKIM
   `firebase1`/`firebase2._domainkey` → firebasemail.com, and DMARC `p=none` with dmarcian reports. The board card
   just needs moving to Done.
3. **Ship and tidy up**
   - ✅ Pushed and deployed. ✅ All Dependabot PRs are closed: #47 (svgo) was obsolete, and the rest closed themselves
     once `4ed8505` was on master.
   - Remaining security alerts (4), none fixable today:
     - `@grpc/grpc-js` (high + low): Firebase's Firestore package pins `~1.9.0`, and the fix is 1.13.6. **Decision
       (21 Oct): wait for Firebase's own update**, no `overrides` entry. The app never loads Firestore, so the
       vulnerable code never runs.
     - `braces`, `node-forge` (high): no fixed release yet. Both are Nuxt build/dev tooling.
   - ✅ The 4th CVE wave and these alerts are recorded in `docs/dependency-upgrade-plan.md` (Phase 0, "Update 2026-10-21").
   - ✅ **Board housekeeping** (Roger, 22 Oct): duplicate "On User deletion" cards merged, Nuxt 2-era cards closed.
     "Connections not closed" was checked on 22 Oct: two bursts of 250 requests left MongoDB at 15–16 open
     connections, with only ~10 new ones opened. That's one shared pool, reused, and closed on shutdown, so no leak.
   - ✅ Notion ideas added to the board as **To do** (22 Oct, after Roger reviewed them): 12 cards, each linking its
     Notion source. Plus Roger's "Let plan creators make a plan public (by choice)" card.
4. ✅ **Production server housekeeping**, done by Roger 22 Oct: old log moved into `/home/roger/qtapp-logs`,
   `~/.pm2/dump.pm2` set to `chmod 600`, the v4test nginx site/folder/port 8443 and `devoProjDB_v4test` retired, ESV key
   rotated, test-vs-production encryption secret checked, dangling `planChosen` reset, Atlas indexes confirmed.
   `ecosystem.config.cjs` is in `.gitignore`.
   - **Decision (22 Oct): Dependabot alerts stay OFF on `NavigatorsTech/DevoProject`** and ON on
     `rogeryeosgit/DevoProject`, which carries the same code.

## Phase 1: Correctness, security and developer hygiene

**Board "To do" items that are really bugs or integrity issues:**
- ✅ **Deleting a plan leaves its users dangling** (Round A1, `321ab1d`, 22 Oct). `DELETE /api/plans` now moves
  users who had chosen the plan to the default plan, and refuses to delete the default plan itself. The one existing
  dangling `planChosen` in production still needs the one-off reset in Phase 0.4.
- **Plans list only shows your own plans plus the default** (`server/api/plans/index.get.ts`). Plans created by
  any other account, including another login of your own, never appear (noticed 22 Oct: a production plan Roger
  can't see). That fits "own plans only", but it contradicts the endpoint's own comment ("browsing plans before
  choosing one is intentional") and the Notion note "Plans are visible to all, but allowed to pick one".
  **Decision (Roger, 22 Oct):** plans should be makeable public *by choice*. It's on the board as "Let plan creators
  make a plan public (by choice)", for the future.
- **Plans named like the default (found 22 Oct).** Any user can create a plan called `--- Default Nav Plan ---`, and
  the app finds the default plan *by name*, so a duplicate could be picked instead. Long-term fix: an `isDefault`
  flag on the Plan model (already suggested in `docs/migration-plan.md`).
- ✅ **Success/failure feedback** (Round B, 22 Oct):
  - B1 `fc0ae8c`: plan create/update/delete report failure, and the pages stay put with "Couldn't … (Error ref: …)".
  - B2 `1868fc8`: a journal entry's delete waits, and only leaves the page on success.
  - B3 `335bcd6`: one shared `useSnackbar()` replaces the copied snackbar code in 8 files.
  - Found while testing: `fe52fe1` fixes direct loads of `/journalList/<id>`, broken since 21 Oct.
    `authFetch`'s `useState()` call threw during server rendering after an `await`.
- **Verse continuity in plan creation.** PassagePicker should require the second verse to come after the first.
  Also fix: Cancel should revert the passage, a day's passage should be clearable, and PlanEditor month keys depend
  on timezone (`PlanEditor.vue:183,220,235`).
- ~~`/plansList/<id>` fetches the plan twice~~ **Not a bug (checked 22 Oct, Round A2 dropped).** Normal loads
  fetch it once. The second request only appears after a **500**: `ofetch` (under `$fetch`) automatically retries a
  failed GET once for 408/409/425/429/500/502/503/504 (`node_modules/ofetch`, `retryStatusCodes`). The 500s seen were
  malformed IDs, which D1 turns into 404s, and those aren't retried.
- **Logged-in flash for stale sessions (low priority).** If a browser still has the login cookies but no Firebase
  session, the page server-renders logged in, then the client logs out during hydration. The result is Vue hydration
  mismatch warnings and a brief logged-in view (seen 21 Oct with cookie-only sessions). Possible fix: render the
  auth-dependent parts client-only, or clear the cookies before mount when Firebase reports no user.
- **Android keyboard regression check.** `auto-grow` is back on `QTJournalEditor.vue:28`, which a Done card had
  removed because the keyboard covered the textarea. Test on a real Android phone, and fix it (cap rows, or
  `scrollIntoView` on focus) if the problem is back.

**"Check APIs for vulnerabilities" and "Firebase security" (board):**
- **Input validation:** add `zod` and use `readValidatedBody`/`getValidatedQuery` in each `server/api` handler.
  - Malformed ObjectIds return 400/404 instead of 500.
  - Cap `limit` in `qtJournalEntries/index.get.ts`.
  - Validate `passageReference`.
  - In `planChosen.post.ts`, check the plan exists.
- **Server-set entry dates:** `qtJournalEntries/index.post.ts` currently trusts the client's `date`. The server
  should set it, using the client's timezone offset. This fixes entries made after midnight landing on the wrong day,
  and stops streaks being gamed with backdated entries.
- **Rate limiting** on the public `/api/passages/today` (nginx `limit_req`). **Security headers/CSP**, via
  `routeRules` or `nuxt-security`. Confirmed 21 Oct: live responses (through Cloudflare) carry **no** HSTS, CSP,
  `X-Frame-Options` or `X-Content-Type-Options`.
- **Bound `tokenCache`** in `server/utils/auth.ts`; `await` and catch `mongoose.connect`; make an ESV outage fail
  gracefully.
- ✅ **Database calls fail after 5s instead of 30s, and the first connection is retried** (`mongo.ts`, 22 Oct).
  Measured: requests during an outage failed after 5.0s (was 30.0s), and the app connects even if the database
  comes up late at startup.
- **Friendly "service temporarily unavailable" when the database is down** (Roger, 22 Oct; on the board). Until
  then, actions wait ~5s during an outage and then hit the generic, misleading "An error occurred / You will
  have to log in" page. The fix: fail fast with a 503 when Mongoose isn't connected; a dedicated 503 message in
  `error.vue` with the Error ref; keep today's passage readable (it comes from ESV, not the database); optionally, a
  banner driven by `/api/health`.
- **Firebase:**
  - Restrict the web API key to the qt.navigators.tech referrer in Google Cloud console.
  - Trim Authorized Domains.
  - Optionally add App Check.
- ✅ **Done (21 Oct, PRs #57/#58, plus `2a69d66` on master): "Log failed login attempts" (board) and structured logs.**
  `logs/QTApp.log` is back, with weekly files kept a year and Singapore timestamps. It logs failed sign-ins
  (through the rate-limited `/api/client-log`), browser errors, error reference codes users can quote, silent
  passage fallbacks, ESV/Mongo problems, slow requests and crashes. See the "Logging" section in `CLAUDE.md`.
  - Still to check in production: the MongoDB `disconnected`/`reconnected` lines (couldn't stop Docker here
    without sudo) and the 3-day idle-cap forced-logout report (needs a real 3-day-idle session).
  - Scanner probes (`/.env`, `../` traversal, `/api/graphql`…) are only counted in the daily summary. 21 Oct check:
    they can't read `.env`, `fb-service-account.json` or `ecosystem.config.cjs`; the live site and the app both
    return 404/400.
- ✅ **`/api/health`** (Round A3, `b8a0339`): 200 when MongoDB answers a ping, 503 plus a `HEALTH:` log line when it
  doesn't. ✅ `deploy.yml` health-checks it (Round A4, `5a8443c`): retried for about 30s, with a fallback to `/` for
  older versions during a rollback.

**Developer hygiene** (worth doing before the redesign, so UI work has a safety net):
- Add a CI workflow `.github/workflows/ci.yml` on push to `master` (work goes straight to master now) running
  `npm ci`, `build`, `typecheck` and `audit --audit-level=critical`. `npm run typecheck` is clean again since
  `7cfdac8`, so it can go in from day one. Today only the deploy workflow builds, and it doesn't typecheck.
- Turn `typeCheck` on (`nuxt.config.ts`) and type the `any` store state.
- Dependabot: keep **alerts** on, but don't merge its PRs. Apply updates by hand instead (Roger, 21 Oct: keeps the
  contributor list clean). Optionally turn off "Dependabot security updates" in the repo settings. No
  `dependabot.yml`.
- Fix the stale docs:
  - README local setup is still Express/HTTPS with bare env names (only its new "Logs" section is current).
  - CLAUDE.md still says Node 20 in the Deployment/CI text, doesn't mention email verification, and is missing
    endpoints (`/api/client-log` is now one more).
  - `scripts/validate-data.mjs` still uses `.js` and the non-`NUXT_` names.
- Small fixes: `vite.optimizeDeps.include`, `prefixComposables` (for the `useLayout` warning), and Docker
  `mongo:6` → `mongo:8`.

## Phase 2: The redesign (board "In progress": the main v2.1 release)

**Start with the Vuetify 3 → 4 upgrade** (dependency-upgrade-plan Phase 3). It means a visual-regression hunt
across every page anyway, so doing it at the start of a redesign avoids doing the visual work twice.
Then start with a short **design pass**: mockups of the home, profile, journal list and plan pages for Roger to
approve before building. New UI code should report failures with `reportClientError` / `withErrorRef` (see
"Logging" in CLAUDE.md), so problems reach `QTApp.log` with a reference code users can quote.

| Area | Board card(s) | Contents (Notion ideas folded in) |
|---|---|---|
| **Personalised home** (`pages/index.vue`) | "Personalize front page after sign in", "BEAUTIFY… overview on the landing page" | Today's passage with **← previous / next day →** (board, user-requested); streak plus **milestone stars** (Mrs Yeun); **PRESS prompt questions** to help beginners get started (Mrs Yeun, Bryan); a **"Your past applications"** card for the same passage or one year ago (Notion; new owner-scoped endpoint, decrypting only `applicationImplication`); a "Write today's QT" button. Logged out: reading-first, no login needed (Notion: "people want to read on arrival"). |
| **Profile page** (new `pages/profile/`) | "Create a profile page…" | Font-size and colour preferences (add a light theme; the app is dark-only today); streak and progress charts; **download my journal** (board) as JSON/Markdown export; **delete my account** (the board's user-deletion cards): deletes entries and the Firebase user, and resolves owned plans (see question 3). |
| **Journal list** (`pages/journalList/`) | "Redesign viewing of journal entries…", "search through journal entries" | Group by month, with filters. **Search:** `thoughts`/`applicationImplication` are encrypted, so the server can only search `title`/`passageReference`. Full-text search over decrypted text would have to run in the browser across loaded pages. Start with title and passage search. |
| **Plans** (`pages/plansList/`) | "Redesign… present details of plan" | A calendar/month view instead of the long table; a picker that scales to 10–20 plans (Notion); fewer clicks from month to day. |
| **Small wins** | "sharing…" (Done, but clipboard only) | After login, **go straight to writing** (Notion). Upgrade Share to `navigator.share()` (opens the WhatsApp/Telegram share sheet) with a clipboard fallback. Double-tap to collapse the passage card (board). |

## Phase 3: Backlog (board "To do", larger or exploratory; pick case by case)
- **Journal entries without a passage** (ETWG, prayer list): make `passageReference` optional, plus an entry `type`
  on the QTEntry model.
- **Other Bible versions** (board and Notion): licensing first (api.bible etc.), then a `version` preference on User.
- **Dictionary / Greek Strong's tooltips**, and **links/articles for devotions**: needs a content source; a spike.
- **Highlight-to-quote while journalling**: select passage text to insert a quote into the editor.
- **"Get in touch" feedback form**: an email or Notion/Sheet relay.
- **AI ideas** (keyword summaries over time, mood-matched images): journals are private and encrypted, so this would
  have to be opt-in, decrypt only for that user, and come with an explicit privacy note. Treat it as its own design
  decision.
- **Ministry stats** ("% of NavTech doing QT", Notion): needs groups and consent-based aggregates. Later.

## Phase 4: Platform upgrades (staging + backup first)
- Mongoose 9, and `mongoose-field-encryption` (unmaintained) or a replacement AES-GCM helper. Do these with a
  re-encrypt migration if the secret needs rotating.
- Gate every step on the updated `validate-data.mjs` and an encrypt/decrypt round trip on a copy of the Atlas data.
- Node 26 LTS (out ~28 Oct): wait until early 2027, and update the interpreter path in `ecosystem.config.cjs`.
- TypeScript 7 once Volar supports it.

---

## Verification
- **Local, on this box:** Docker Mongo plus `npm run dev`, viewed through `ssh -L 3000:localhost:3000`. Always use a
  **throwaway account in the `navtech-dev-apps` Firebase project** (CLAUDE.md), never Roger's real account.
- **Every change:** `npm ci && npm run build && npm run typecheck`. Once Phase 1 adds CI, it runs these on every push
  to `master`.
- **Diagnostics:** `logs/QTApp.log` (SLOW breakdowns, error reference codes, CLIENT reports). For logged-in flows, a
  throwaway `navtech-dev-apps` user signed in through a firebase-admin custom token, driven with headless Chrome
  (`/usr/bin/google-chrome` on this box), worked well on 21 Oct. Delete the user afterwards.
- **Phase 0:** review the `import-plan.mjs --dry-run` output with Roger. Afterwards, `/api/passages/today` returns
  the planned passage, not Proverbs. Check spam placement for verification and reset emails with mail-tester.
- **Phase 1:**
  - curl checks: a bad ObjectId returns 400/404; `limit` is capped; rapid requests are rate-limited; `/api/health`
    fails with Mongo stopped; a backdated entry gets the server's date.
  - Deleting a plan moves its users to the default plan.
  - Android keyboard test on a real phone.
- **Phase 2:**
  - Page-by-page visual check at mobile and desktop widths (`scripts/mobile-overflow-check.js`).
  - Previous/next day navigation.
  - The export downloads every entry decrypted.
  - Account deletion removes Mongo data and the Firebase user.
  - `navigator.share` on a real phone.
- **Release:** PR from `rogeryeosgit:master` into NavigatorsTech. `deploy.yml` validates, deploys, health-checks and
  `pm2 save`s. Then smoke-test qt.navigators.tech and check `/home/roger/qtapp-logs/QTApp.log` for the new
  `Server started (qtapp …+<commit>)` line.

## Questions for Roger
1. Where does the passage list for **Nov 2026 onwards** come from? (Production's plan ends Oct 2026, confirmed
   21 Oct.)
2. Redesign direction: keep it dark-only, or add a light theme? Should I prepare mockups first?
3. Account deletion: what happens to plans the user created that others use? Transfer them to the default
   owner, keep them as anonymous, or delete them?
4. Can the GitHub token get `project` (write) scope, so I can update the board as work lands? (It has read-only
   `read:project` now.)
