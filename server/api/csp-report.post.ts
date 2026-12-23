import { logger, warnOncePerDay } from '../utils/logger'
import { createRateLimiter, visitorIp } from '../utils/rateLimit'

// What the report-only content policy (server/middleware/security-headers.ts)
// would have blocked. Public, so: small bodies only, limited per visitor, and
// each distinct problem logged once a day, at most 100 of them per instance.
const MAX_BODY_BYTES = 8192
const MAX_DISTINCT = 100
const allow = createRateLimiter({ windowMs: 5 * 60 * 1000, max: 20 })
const seen = new Set<string>()

const clip = (value: unknown, max: number) => (typeof value === 'string' ? value.replace(/[^\x20-\x7e]/g, '').slice(0, max) : '')
// Origin only: full URLs can carry personal data.
const origin = (value: unknown) => {
  try {
    const url = new URL(String(value))
    return url.host ? clip(`${url.protocol}//${url.host}`, 100) : clip(url.protocol, 30)
  } catch {
    return clip(value, 30) || 'unknown' // "inline", "eval"
  }
}

export default defineEventHandler(async (event) => {
  setResponseStatus(event, 204)
  if (Number(getHeader(event, 'content-length') ?? 0) > MAX_BODY_BYTES || !allow(visitorIp(event))) return null
  try {
    const raw = await readRawBody(event)
    if (!raw || raw.length > MAX_BODY_BYTES) return null
    const report = JSON.parse(raw)['csp-report']
    const key = `CSP: ${clip(report['violated-directive'], 60).split(' ')[0] || 'unknown'} would block ${origin(report['blocked-uri'])} (from ${origin(report['source-file'])})`
    if (!seen.has(key) && seen.size >= MAX_DISTINCT) return null
    seen.add(key)
    warnOncePerDay(key, key)
  } catch {
    logger.debug('CSP: unreadable report')
  }
  return null
})
