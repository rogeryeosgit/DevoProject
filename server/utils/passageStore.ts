import mongoose from 'mongoose'
import { PassageCacheModel } from '../models/PassageCache'
import { countVerses, fitBudget, withinBudget, type VersesByBook } from './passageBudget'
import { logger } from './logger'

// The store only saves time: a page never waits longer than this for it, and
// never fails because of it.
const STORE_TIMEOUT_MS = 1000
const DAY_SECONDS = 86400

type Stored = { _id: string; verses: VersesByBook; fetchedAt: Date }

async function attempt<T>(what: string, work: () => Promise<T>): Promise<T | undefined> {
  if (mongoose.connection.readyState !== mongoose.ConnectionStates.connected) return undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      work(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`no answer within ${STORE_TIMEOUT_MS}ms`)), STORE_TIMEOUT_MS)
      })
    ])
  } catch (err: any) {
    logger.warn(`BRService : ${what} the passage store failed - ${err?.message}`)
    return undefined
  } finally {
    clearTimeout(timer)
  }
}

export function readStoredPassage(reference: string): Promise<Record<string, unknown> | undefined> {
  return attempt('reading', async () => {
    // MongoDB's own expiry runs about once a minute, hence the date check.
    const doc = await PassageCacheModel.findOne({ _id: reference, expiresAt: { $gt: new Date() } }).lean()
    return doc?.response
  })
}

/**
 * Stores a passage just fetched from the ESV API, if the budget allows.
 * makeRoom: older passages may be removed for it (today's passage); otherwise
 * it's only stored if there's space left (looking back at old entries).
 */
export async function storePassage(
  reference: string,
  response: Record<string, unknown>,
  { makeRoom, ttlSeconds }: { makeRoom: boolean; ttlSeconds: number }
): Promise<void> {
  const verses = countVerses(response.parsed)
  if (!verses || !withinBudget([verses])) return

  await attempt('writing to', async () => {
    const now = new Date()
    await PassageCacheModel.deleteMany({ expiresAt: { $lte: now } })
    const others = (await listStored()).filter((p) => p._id !== reference)
    const { drop } = fitBudget([{ _id: reference, verses, fetchedAt: now }, ...others])
    if (drop.length && !makeRoom) return
    // Room is made before the new text goes in, so the store never exceeds
    // the budget on the way.
    await remove(drop)
    await PassageCacheModel.updateOne(
      { _id: reference },
      { $set: { response, verses, fetchedAt: now, expiresAt: new Date(now.getTime() + Math.min(ttlSeconds, DAY_SECONDS) * 1000) } },
      { upsert: true }
    )
    // Another instance may have stored something at the same moment.
    await remove(fitBudget(await listStored()).drop)
  })
}

// Newest first, so the oldest are the ones dropped.
function listStored(): Promise<Stored[]> {
  return PassageCacheModel.find({}, { verses: 1, fetchedAt: 1 }).sort({ fetchedAt: -1, _id: 1 }).lean<Stored[]>().exec()
}

async function remove(passages: Stored[]): Promise<void> {
  if (passages.length) await PassageCacheModel.deleteMany({ _id: { $in: passages.map((p) => p._id) } })
}
