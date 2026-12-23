import { logger, logStats, nextEsvAccessCount, recordTiming } from './logger'
import { readStoredPassage, storePassage } from './passageStore'

const ESV_URL = 'https://api.esv.org/v3/passage/text/'

// The ESV passage/text response (only `passages` is rendered; the rest is
// passed through to the client as-is). Spelled out as $fetch's type argument
// because inferring it makes Nitro's typed $fetch compare the URL against
// every internal API route, which overflows tsc (TS2321) since Nuxt 4.6.
const SLOW_ESV_MS = 2000
// Per attempt; $fetch retries once. It has no limit of its own, so an ESV API
// that stopped answering used to hang the page with it.
const ESV_TIMEOUT_MS = 4000

type EsvPassageResponse = Record<string, unknown> & { passages?: string[] }

const runtimeConfig = useRuntimeConfig()

// Fetches under way, so people asking for the same passage at the same moment
// share one ESV call.
const inFlight = new Map<string, Promise<EsvPassageResponse>>()

/**
 * A passage's text: from the store in MongoDB if it's there, otherwise from
 * the ESV API. The store survives Cloud Run stopping idle instances, which an
 * in-memory cache didn't (88% of ESV calls were repeats, Dec 2026). There is
 * deliberately no in-memory copy as well: ESV limits how much may be kept, and
 * one store is one place to enforce it (server/utils/passageBudget.ts).
 *
 * makeRoom: see storePassage.
 */
export async function getPassage(passage: string, { makeRoom = false } = {}): Promise<EsvPassageResponse> {
  const stored = await readStoredPassage(passage)
  if (stored) {
    logStats.esvCacheHits++
    logger.debug(`BRService : ${passage} found in the passage store`)
    return stored
  }
  let fetching = inFlight.get(passage)
  if (!fetching) {
    fetching = fetchPassage(passage)
      .then(async (result) => {
        await storePassage(passage, result, { makeRoom, ttlSeconds: Number(runtimeConfig.cacheTtl) || 3600 })
        return result
      })
      .finally(() => inFlight.delete(passage))
    inFlight.set(passage, fetching)
  }
  return fetching
}

// Each run is a real ESV API call (the API is rate-limited, hence the lifetime
// counter the old BRService logged).
async function fetchPassage(passage: string): Promise<EsvPassageResponse> {
  logStats.esvCalls++
  logger.info(`BRService : ESVAPI Access Count : ${nextEsvAccessCount()} (${passage})`)
  const started = Date.now()
  const timingStart = performance.now()
  try {
    const result = await $fetch<EsvPassageResponse>(ESV_URL, {
      timeout: ESV_TIMEOUT_MS,
      headers: { Authorization: `Token ${runtimeConfig.esvApiKey}` },
      params: {
        q: passage,
        'include-passage-references': false,
        'include-footnotes': false,
        'include-headings': false
      }
    })
    const ms = Date.now() - started
    if (ms > SLOW_ESV_MS) logger.warn(`BRService : slow ESV API response ${ms}ms (${passage})`)
    return result
  } catch (err: any) {
    const status = err?.statusCode ?? err?.response?.status
    if (status === 429) {
      logger.error(`BRService Error : ESV API rate limit reached (429) while fetching ${passage}`)
    } else {
      logger.error(`BRService Error : ${passage} - HTTP ${status ?? 'no response'} -`, err)
    }
    throw err
  } finally {
    recordTiming(`ESV API (${passage})`, timingStart)
  }
}
