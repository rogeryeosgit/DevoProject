# QT app database backups

Set up 29 Nov 2026 (see `docs/database-cost-options.md` for why). Since the move to the free Atlas cluster `QTFree`
(29 Nov) and the deletion of the Flex cluster (3 Dec), **these are the only backups**: M0 has none of its own. Act
on any failure alert.

## What runs

| | |
|---|---|
| Schedule | Cloud Scheduler `qtapp-db-backup-nightly` (project `qtapp-3b06e`, asia-southeast1): **03:00 Singapore time** daily, 1 retry |
| Job | Cloud Run Job `qtapp-db-backup`, defined in **`deploy/backup-job.yaml`**: official `mongo:8.0` image, `mongodump --gzip --archive` per database. Apply changes with `gcloud run jobs replace deploy/backup-job.yaml --project=qtapp-3b06e --region=asia-southeast1` |
| What's backed up | `devoProjDB` (production) and `devoProjDB_staging`, on the Atlas cluster **`QTFree`** (free M0, since 29 Nov 2026; before that the Flex cluster `FirstCluster`): all collections and indexes **except `passagecache`** (Bible text kept for a day; ESV's terms limit how much may be stored, so it must never be in the backups. The app refills it by itself). Journal `thoughts`/`applicationImplication` stay **encrypted** (they're encrypted in the database) |
| Where | `gs://qtapp-3b06e-backups/daily/<SGT date>/<HHMM>/<db>.archive.gz`. Private bucket: public access prevention enforced, uniform access, in asia-southeast1 |
| Kept | **30 days** (bucket lifecycle rule), plus 7 days of soft delete after that |
| Atlas user | `qtapp-backup`: `read` on `devoProjDB` and `devoProjDB_staging` only (checked: writes are refused). Its connection string is the secret `qtapp-backup-uri` |
| Job account | `qtapp-backup-job`: reads `qtapp-backup-uri`; on the bucket only `objectCreator` + `objectViewer`, so it can add backups but **can't overwrite or delete them** (each run writes to its own `<HHMM>` folder for that reason); `run.invoker` on the job (used by the scheduler) |
| Alerts | Email to **contact@navigators.tech** (Cloud Monitoring channel "QT app alerts"): policy **"QT app: nightly DB backup failed"** (any failed execution of `qtapp-db-backup`) and **"QT app: nightly DB backup could not be started"** (Cloud Scheduler error for `qtapp-db-backup-nightly`). Tested 29 Nov 2026 with one deliberately failing run (`--args="-c,…; exit 1"`, an override for that run only) |
| Cost | A few MB a day, about 100 MB held at any time: cents a month |

**Restore drill, done 29 Nov 2026:** the first backup was restored into a throwaway database on the local MongoDB.
Counts matched live production exactly (2 plans, 83 users, 2,960 entries), the indexes were restored, and all 5,838
encrypted journal fields decrypted with production's secret. The copy was then dropped.

## Checking it

```bash
gcloud run jobs executions list --job=qtapp-db-backup --region=asia-southeast1 --project=qtapp-3b06e --limit=5
gcloud storage ls -r gs://qtapp-3b06e-backups/daily/ --project=qtapp-3b06e | tail -4
gcloud logging read 'resource.type="cloud_run_job" AND resource.labels.job_name="qtapp-db-backup" AND textPayload:"BACKUP:"' --project=qtapp-3b06e --freshness=2d --format='value(textPayload)'
```

Run one now (e.g. before risky maintenance): `gcloud run jobs execute qtapp-db-backup --region=asia-southeast1 --project=qtapp-3b06e --wait`.

## Restoring

You need MongoDB's database tools (`mongorestore`); on rogerUbuntu they're unpacked under
`~/.local/opt/mongodb-database-tools-*/bin/`.

1. **Download the backup you want:**
   ```bash
   gcloud storage cp gs://qtapp-3b06e-backups/daily/<date>/<HHMM>/devoProjDB.archive.gz . --project=qtapp-3b06e
   ```
2. **Restore it.**
   - **Rehearse first** into a scratch database: on the local Docker MongoDB, or a new database name on Atlas.
     `--nsFrom/--nsTo` renames on the way in:
     ```bash
     mongorestore --uri="<target cluster URI>" --archive=devoProjDB.archive.gz --gzip \
       --nsFrom='devoProjDB.*' --nsTo='devoProjDB_restore.*'
     ```
   - **Real recovery** (e.g. onto a new cluster): restore without renaming. Add `--drop` **only** if the target
     database's current contents should be replaced.
3. **Point the app at it** if it's a new cluster or database:
   1. Add a new version of `qtapp-env` with the new `NUXT_MONGODB_ACCESS`.
   2. Roll a new revision: run "Promote to production" with the current image tag, or by hand
      `gcloud run services update qtapp --region=asia-southeast1 --project=qtapp-3b06e --update-labels=restored=<date>
      --no-traffic --tag=candidate`, check `https://candidate---…run.app/api/health` answers 200, then
      `gcloud run services update-traffic qtapp --to-revisions=<new revision>=100 …`. (Traffic is pinned to a
      revision, so a plain `services update` creates the revision but doesn't move traffic.)
   3. Destroy the old secret version.
4. **Check:**
   - `/api/health`;
   - sign in;
   - open a journal entry (it must decrypt: the database must be used with **the same `NUXT_MONGOOSE_SECRET`** as
     when it was backed up).

Never restore production data into staging's database: staging has a different encryption secret, and staging
accounts aren't production users.
