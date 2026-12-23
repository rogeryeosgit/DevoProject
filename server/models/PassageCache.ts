import mongoose, { type Model } from 'mongoose'
import { queryTiming } from '../utils/queryTiming'

const { Schema, model, models } = mongoose

// Bible text kept for up to a day so a restarted instance needn't ask the ESV
// API again. How much may be kept is limited by ESV's terms: only read and
// write it through server/utils/passageStore.ts, which enforces that.
// The nightly backup skips this collection by name (deploy/backup-job.yaml):
// 30 days of copies would break the same terms. Keep the two in step.
export const PASSAGE_CACHE_COLLECTION = 'passagecache'

export interface PassageCacheDocument {
  _id: string // the reference, as asked for
  response: Record<string, unknown>
  // Verses per book number (1-66), e.g. { "4": 30 }
  verses: Record<string, number>
  fetchedAt: Date
  expiresAt: Date
}

const PassageCacheSchema = new Schema<PassageCacheDocument>({
  _id: { type: String, required: true },
  response: { type: Schema.Types.Mixed, required: true },
  verses: { type: Schema.Types.Mixed, required: true },
  fetchedAt: { type: Date, required: true },
  expiresAt: { type: Date, required: true }
}, { collection: PASSAGE_CACHE_COLLECTION, versionKey: false, minimize: false })

// MongoDB deletes each passage itself once it expires.
PassageCacheSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 })
PassageCacheSchema.plugin(queryTiming)

export const PassageCacheModel: Model<PassageCacheDocument> =
  models.PassageCache || model<PassageCacheDocument>('PassageCache', PassageCacheSchema)
