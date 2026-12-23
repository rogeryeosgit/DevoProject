// Replaces the Vue 2 global `dateFormatter` filter (filters are removed in Vue 3).
// Used directly in templates as {{ dateFormatter(entry.date) }}.
const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
]

// A plain calendar day ("2026-12-22"), as journal entries store the day they
// were written. new Date() would read it as midnight UTC - the day before,
// anywhere west of Greenwich - so it's taken apart as local time instead.
const CALENDAR_DAY = /^(\d{4})-(\d{2})-(\d{2})$/

export function toLocalDate(input: string | Date): Date {
  const day = typeof input === 'string' ? CALENDAR_DAY.exec(input) : null
  return day ? new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3])) : new Date(input)
}

export function dateFormatter(inputDate: string | Date): string {
  const date = toLocalDate(inputDate)
  return `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`
}
