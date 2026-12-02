# Database cost: stay on MongoDB Atlas, move to the free tier, or move to Firestore?

Written 28 Nov 2026 at Roger's request. Goal: save the **US$8/month** Atlas **Flex** cluster that only the QT app uses
(production `devoProjDB`, plus staging `devoProjDB_staging` on the same cluster).

## The facts this is based on (production, measured 28 Nov 2026, read-only)

| | |
|---|---|
| Total data | **5.5 MB** (10 MB on disk incl. overhead, 0.4 MB indexes) |
| `qtentries` (journal) | 2,959 entries, ~1.9 KB each; 35 users have entries (largest: 1,540); ~164 new entries in the last 30 days. `thoughts` and `applicationImplication` are **encrypted** by `mongoose-field-encryption` (AES, with `__enc_*` flags) |
| `users` | 83 docs (`email`, `planChosen`, `pendingVerification`) |
| `plans` | 2 docs (~32 KB each: month → day → passage) |
| Query shapes in the code | Simple: ~14 `findOne`, 3 `find`, `findOneAndUpdate`, `updateOne`/`updateMany` (moving users off a deleted plan), `deleteOne`, `exists`; one list with `sort({date:-1}).skip().limit()` (the journal list). No aggregations, regex, joins or transactions. |
| Firestore in project `qtapp-3b06e` | Already has a `(default)` database, created 2020, in **Datastore mode** in **Tokyo** (`asia-northeast1`). Both are **permanent** settings. |

So this is a very small database with simple queries. That makes both moves technically feasible. What decides it is
the effort and risk compared with US$8/month (≈ US$96/year).

## Option A: move to Atlas's free tier (M0) — **recommended**

Same MongoDB, same code. Only the connection string changes.

- **Limits vs. our usage:**
  - 512 MB storage (we use ~10 MB, about 2%);
  - 100 operations/second (we peak at a handful);
  - 500 connections (we use ≤ ~20 per instance, at most 2 + 1 staging instances);
  - 10 GB of data in/out per week (tiny for us).
- **Region:** pick AWS Singapore (`ap-southeast-1`), the same as now. If Atlas doesn't offer M0 there, the nearest
  region adds a few ms.
- **What we lose:** Flex includes automatic daily backups; **M0 has no automatic backups.** That's the one real gap
  (see the "backup" step below). M0 is also shared hardware, so occasional slower queries are possible. The app
  already logs SLOW lines, so we'd see them.
- **Effort:** about one short session, no code change, minutes of downtime:
  1. **Roger, in Atlas:** create a Free (M0) cluster in AWS Singapore. Atlas allows one free cluster per project; if
     the project already has one, use a new Atlas project. Create the two DB users (`qtapp` with readWrite on
     `devoProjDB`, `qtapp-staging` with readWrite on `devoProjDB_staging` only) and set Network Access to `0.0.0.0/0`.
  2. **Copy the data:** both databases, all collections and indexes. The encrypted fields are copied as-is, so no
     decryption is involved. Then verify counts and that entries still decrypt on staging.
  3. **Staging first:** point `qtapp-staging-env` at the new cluster, deploy, and test sign-in and the journal.
  4. **Production at a quiet hour:**
     1. a short write freeze, or simply a final re-copy of `qtentries` and `users` just before switching;
     2. update `qtapp-env`, then "Promote to production" (or `gcloud run services update`) to roll a new revision;
     3. check health and the journal;
     4. destroy the old secret versions.
  5. **Backup to replace Flex's:** a small scheduled export (a Cloud Run Job + 1 Cloud Scheduler job, or a GitHub
     Actions schedule) dumping both databases to a private Cloud Storage bucket. Keep 30 daily copies via a lifecycle
     rule. The cost is cents a month. The journal fields stay encrypted in the dump.
  6. Keep the Flex cluster **paused** for a week as a rollback, then delete it. Flex can't be paused, so instead take a
     final snapshot download, then terminate it.
- **Saving:** the full US$8/month, from the next billing period.

## Option B: move to Firestore — possible, but not worth it for cost alone

**Free tier:** only the `(default)` database in a project is free, and ours is in **Datastore mode in Tokyo**. That
means:
- It can't be used with the normal Firestore (Native) APIs.
- It adds ~70 ms of distance to every query from Singapore, and a page makes several sequential queries.
- If it's empty it *might* be switched to Native mode, but it would stay in Tokyo. It may also already be used by
  another NavTech app (created 2020): check before touching it.

The realistic choice is a **named Firestore database in Native mode in `asia-southeast1`**. It's not free, but at our
volume it costs cents. Estimate: ~5–10k reads and a few hundred writes a day → about US$0.10–0.30/month. So the
saving is still ~US$8/month.

**What the move would take:**
1. **Data layer rewrite:**
   - Replace Mongoose with the Firestore Admin SDK in 3 models and ~15 API handlers (`server/api/**`), the Mongo
     plugin, `/api/health` and the query-timing plugin.
   - Map the data:
     - Mongo `ObjectId`s become document IDs, kept identical so existing `/journalList/<id>` links keep working.
     - `Date` becomes `Timestamp`.
     - `plans.passages` (nested maps) fits in one document (~32 KB, under the 1 MiB limit).
     - `users` keyed by email, or kept by id with a query.
   - Replace the journal list's `skip()` paging with cursor paging (Firestore bills skipped documents as reads, and
     offsets get slow), which touches the client store too.
   - `updateMany` (moving users off a deleted plan) becomes a batched update.
   - Add a composite index for `creatorEmail + date desc`.
2. **Encryption:**
   - `mongoose-field-encryption` only works with Mongoose. Either re-implement its exact cipher format, or decrypt every
     entry during migration and re-encrypt it with our own AES-GCM code.
   - Either way the encryption secret handling must be perfect: **a mistake here makes users' journals unreadable.**
     This is the riskiest part.
3. **Access and testing setup:**
   - Firestore needs real credentials (unlike today's token check): the Cloud Run accounts need the Datastore user
     role on that database only.
   - Dev needs the Firestore emulator (Java) or the dev Firebase project's Firestore.
   - Staging needs its own database or prefix.
4. **Migration:**
   - A one-off script copying users, plans and entries (decrypting and re-encrypting if we choose that route).
   - Verify counts and spot-check decryption per user. Rehearse on staging with a copy of production first.
   - Then a write freeze at cutover (otherwise entries written during the copy would be lost) and a final delta copy.
5. **Afterwards:** keep Atlas for a week as rollback (paid), set up Firestore backups (scheduled backups/PITR cost
   extra, small), and update the docs, `docker/mongo-init.js`, local dev setup and seed data.

**Effort:** realistically **4–6 working sessions**, plus careful testing, plus a risky one-way data move of encrypted,
irreplaceable journals. That's **for ~US$96/year, which Option A also saves in about one session.**

**Firestore makes sense for other reasons only:**
- one vendor and bill (everything in Google Cloud);
- password-free IAM access;
- about 0.6 s less on cold starts, since there's no MongoDB connection handshake;
- or Firebase features later (real-time updates, offline sync in the client).

If those start to matter, e.g. as part of the Phase 2 redesign, revisit it then. Option A doesn't make that move any
harder later.

## Option C: stay on Flex

Zero effort, and automatic backups included. Costs US$96/year.

## Progress

- **29 Nov 2026:** Atlas checks done: project "Devotional" has only the Flex `FirstCluster` (AWS Singapore, MongoDB 8.0), no M0 yet; M0 is offered in AWS `AP_SOUTHEAST_1`; Flex keeps one snapshot a day (06:15 UTC) for 8 days; only `devoProjDB` and `devoProjDB_staging` live on the cluster. Note: the production user `qtappaccess` has `readWriteAnyDatabase`; it only needs `readWrite` on `devoProjDB`.
- **29 Nov 2026:** our own nightly backup is live and restore-tested (`docs/backups.md`).
- **29 Nov 2026 — Option A done** (Roger's go-ahead; Atlas changes made with a temporary Project Owner API key, since deleted from rogerUbuntu):
  1. `qtappaccess` (production app user) tightened from `readWriteAnyDatabase` to `readWrite` on `devoProjDB`; checked that it's refused on staging's DB and that the live site was unaffected.
  2. Free cluster **`QTFree`** created: M0, AWS `AP_SOUTHEAST_1`, MongoDB 8.0.39, termination protection on, host `qtfree.7aj8ckg.mongodb.net`. The project-wide DB users (`qtappaccess`, `qtapp-staging`, `qtapp-backup`, `RogerYeo`) work on it unchanged.
  3. Both databases copied with mongodump/mongorestore as each database's own app user; counts and indexes matched and all 5,838 production journal fields decrypted on QTFree.
  4. **Staging** switched first (`qtapp-staging-env` v2 → QTFree, revision `qtapp-staging-00004-hsf`).
  5. **Production** at 01:00 SGT, with no traffic in the previous 10 minutes: final `--drop` copy at 00:59:31, `qtapp-env` v2 → QTFree, new revision `qtapp-00014-fip` health-checked on its candidate URL, then 100% at 01:00:42. A full document-by-document comparison of Flex and QTFree afterwards: identical (2 plans, 83 users, 2,960 entries), so nothing written in the 71-second window was missed. No errors since.
  6. Nightly backup switched (`qtapp-backup-uri` v2 → QTFree); a run from QTFree completed.
  - **Fallback until Flex is deleted:** version 1 of `qtapp-env`, `qtapp-staging-env` and `qtapp-backup-uri` still points at Flex (`FirstCluster`, untouched). To roll back: add a new secret version with v1's content and roll a revision (and first copy anything written to QTFree since 01:00 on 29 Nov back to Flex).
  - **3 Dec 2026 — finished:** Roger deleted the Flex cluster `FirstCluster`, so the US$8/month stops. Version 1 of `qtapp-env`, `qtapp-backup-uri` and `qtapp-staging-env` (the Flex connection strings) was destroyed after checking that every service and the backup job read `latest` (v2, QTFree). Both sites healthy and a backup run succeeded afterwards.

## Recommendation

**Option A** (Atlas M0 free + our own daily backup to Cloud Storage). It gives the same saving as Firestore for a
fraction of the work and none of the encryption risk. Do staging first, then production at a quiet hour. Revisit
Firestore only if there's a product reason.

## To confirm before starting Option A
- Whether the Atlas **project already has an M0 cluster** (only one allowed per project).
- Whether **M0 is offered in AWS Singapore** in the Atlas "create cluster" screen.
- What **backups Flex currently keeps** (so the replacement keeps at least as much), and whether anything else uses the
  Flex cluster.
