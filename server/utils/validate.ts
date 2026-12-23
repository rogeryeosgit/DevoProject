import { createError } from 'h3'

/**
 * A MongoDB document id from a request. Anything that can't be one gets the
 * same 404 as an id that doesn't exist, instead of failing the query with a
 * 500. Strings only: a JSON body could otherwise carry a query operator
 * ({ "$ne": null }) in place of an id.
 */
export function requireId(value: unknown, what: string): string {
  if (!isObjectId(value)) throw createError({ statusCode: 404, statusMessage: `${what} not found` })
  return value
}

export function isObjectId(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{24}$/i.test(value)
}

const MAX_REFERENCE_LENGTH = 100

/**
 * A Bible reference such as "1 John 3:16-4:2" or "Matthew 5:3-12, 14". Checks
 * only that it looks like one - the ESV API decides whether it exists.
 */
export function requirePassageReference(value: unknown): string {
  const reference = typeof value === 'string' ? value.trim() : ''
  if (!reference || reference.length > MAX_REFERENCE_LENGTH || !/^(?=.*[a-z])[\w ,;:.\-\u2013\u2014]+$/i.test(reference)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid passage reference' })
  }
  return reference
}

/** A whole number from the query string, kept within min..max. */
export function clampInt(value: unknown, fallback: number, min: number, max: number): number {
  const n = Math.trunc(Number(value))
  if (value == null || value === '' || !Number.isFinite(n)) return fallback
  return Math.min(Math.max(n, min), max)
}
