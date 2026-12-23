import { warnOncePerDay } from '../utils/logger'
import { createRateLimiter, visitorIp } from '../utils/rateLimit'

// Today's passage is the one endpoint anyone can call without logging in that
// does real work (a plan lookup, sometimes an ESV API call). A visitor needs
// it once or twice per page. The limit is far above that because a whole
// church or conference can share one address.
const PATH = '/api/passages/today'
const WINDOW_MS = 60_000
const allow = createRateLimiter({ windowMs: WINDOW_MS, max: 300 })

export default defineEventHandler((event) => {
  if (event.path.split('?')[0] !== PATH) return
  // The app's own calls while rendering a page aren't a visitor's.
  if (event.context.trail?.parent) return
  if (allow(visitorIp(event))) return

  warnOncePerDay('rate-limit', `PASSAGE: a visitor passed the rate limit on ${PATH} - answering 429 (logged once a day)`)
  // Answered, not thrown: an error would write a log line per request.
  setResponseStatus(event, 429)
  setResponseHeader(event, 'retry-after', WINDOW_MS / 1000)
  return { statusCode: 429, statusMessage: 'Too many requests' }
})
