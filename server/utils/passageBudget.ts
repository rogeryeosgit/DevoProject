import bibleBooks from '../../data/bible-books.json'

// ESV's terms (api.esv.org, read 23 Dec 2026): no more than 500 verses stored,
// or half of any one book, whichever is less. Kept far below both on purpose
// (Roger, 23 Dec 2026): don't raise these without re-reading the terms.
export const MAX_STORED_VERSES = 150
export const MAX_STORED_SHARE_OF_BOOK = 1 / 3

export type VersesByBook = Record<string, number>

const total = (verses: VersesByBook) => Object.values(verses).reduce((sum, n) => sum + n, 0)

/**
 * Verses per book in an ESV response, from its `parsed` ranges of verse ids
 * (BBCCCVVV: 4031025 = Numbers 31:25). Null if they can't be counted, in which
 * case the passage mustn't be stored.
 */
export function countVerses(parsed: unknown): VersesByBook | null {
  if (!Array.isArray(parsed) || !parsed.length) return null
  const counts: VersesByBook = {}
  for (const range of parsed) {
    if (!Array.isArray(range) || range.length !== 2 || !range.every(Number.isInteger)) return null
    const [start, end] = range as [number, number]
    const book = Math.floor(start / 1_000_000)
    const chapters = bibleBooks[book - 1]?.bookVerses
    // A range is always within one book; anything else isn't a shape we know.
    if (!chapters || end < start || Math.floor(end / 1_000_000) !== book) return null
    const chapterOf = (id: number) => Math.floor(id / 1000) % 1000
    const first = chapterOf(start)
    const last = chapterOf(end)
    if (first < 1 || last > chapters.length) return null
    let n = 0
    for (let chapter = first; chapter <= last; chapter++) {
      const from = chapter === first ? Math.max(start % 1000, 1) : 1
      const to = chapter === last ? Math.min(end % 1000, chapters[chapter - 1]!) : chapters[chapter - 1]!
      n += Math.max(to - from + 1, 0)
    }
    if (!n) return null
    counts[book] = (counts[book] ?? 0) + n
  }
  return counts
}

/** Whether these passages may be stored together. Overlaps count twice, which errs on the low side. */
export function withinBudget(passages: VersesByBook[]): boolean {
  const books: VersesByBook = {}
  for (const verses of passages) {
    for (const [book, n] of Object.entries(verses)) books[book] = (books[book] ?? 0) + n
  }
  return total(books) <= MAX_STORED_VERSES && Object.entries(books).every(([book, n]) => {
    const size = bibleBooks[Number(book) - 1]?.bookVerses.reduce((sum, v) => sum + v, 0) ?? 0
    return n <= size * MAX_STORED_SHARE_OF_BOOK
  })
}

/** Splits passages, given in order of priority, into those that fit the budget and those to drop. */
export function fitBudget<T extends { verses: VersesByBook }>(passages: T[]): { keep: T[]; drop: T[] } {
  const keep: T[] = []
  const drop: T[] = []
  for (const p of passages) {
    if (withinBudget([...keep, p].map((k) => k.verses))) keep.push(p)
    else drop.push(p)
  }
  return { keep, drop }
}
