// A page opened this recently is still the same sitting: an entry started at
// 23:50 and saved at 00:10 belongs to the day it was started. Older than that
// it's a tab left open overnight, and the entry belongs to the day it's saved.
const SAME_SITTING_MS = 3 * 60 * 60 * 1000
// Real-world UTC offsets run from -12:00 to +14:00.
const MIN_OFFSET_MINUTES = -12 * 60
const MAX_OFFSET_MINUTES = 14 * 60

/**
 * When a new entry was written, and which calendar day it was for its writer.
 * The day is stored because it can't be worked out later: the same moment is
 * a different day once the writer (or the server) is in another timezone.
 *
 * Only the server's clock is trusted. The browser says when the page was
 * opened, which counts only if it's within the last few hours, and its UTC
 * offset, which nothing but the browser knows. A page loaded before this
 * existed sends no offset: its entry gets no day, and is shown by its moment
 * like every older entry.
 */
export function resolveEntryDay(openedAt: unknown, utcOffsetMinutes: unknown): { date: Date; day?: string } {
  const now = Date.now()
  const opened = typeof openedAt === 'string' ? Date.parse(openedAt) : NaN
  const date = new Date(opened <= now && now - opened <= SAME_SITTING_MS ? opened : now)

  if (typeof utcOffsetMinutes !== 'number' || !Number.isInteger(utcOffsetMinutes)
    || utcOffsetMinutes < MIN_OFFSET_MINUTES || utcOffsetMinutes > MAX_OFFSET_MINUTES) {
    return { date }
  }
  return { date, day: new Date(date.getTime() + utcOffsetMinutes * 60_000).toISOString().slice(0, 10) }
}
