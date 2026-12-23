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
