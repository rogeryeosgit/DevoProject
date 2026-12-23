import { getHeader, getRequestIP, type H3Event } from 'h3'

/**
 * Counts requests per visitor in fixed windows, in this instance's memory
 * (Cloud Run runs at most 2, so the real ceiling is up to twice the limit).
 */
export function createRateLimiter({ windowMs, max }: { windowMs: number; max: number }) {
  const visitors = new Map<string, { count: number; windowStart: number }>()
  return (visitor: string, now = Date.now()): boolean => {
    const entry = visitors.get(visitor)
    if (!entry || now - entry.windowStart > windowMs) {
      if (visitors.size >= 5000) visitors.clear() // bounded memory
      visitors.set(visitor, { count: 1, windowStart: now })
      return true
    }
    return ++entry.count <= max
  }
}

/**
 * The visitor's address behind Cloudflare and Cloud Run. The first
 * X-Forwarded-For entry is whatever the client claimed, so it isn't used:
 * Cloudflare sets CF-Connecting-IP itself, and without Cloudflare the last
 * entry is the one Google added. (Someone calling the run.app address directly
 * can still invent a CF-Connecting-IP; this limits casual abuse, not that.)
 */
export function visitorIp(event: H3Event): string {
  return getHeader(event, 'cf-connecting-ip')
    ?? getHeader(event, 'x-forwarded-for')?.split(',').pop()?.trim()
    ?? getRequestIP(event)
    ?? 'unknown'
}
