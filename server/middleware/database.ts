import { databaseReady } from '../utils/database'

// While the database is down, answer 503 ("temporarily unavailable", see
// error.vue) straight away, instead of making people wait ~5s per request for
// a generic 500. A connection that drops mid-request is handled in
// server/plugins/unavailable.ts.
const COLD_START_WAIT_MS = 5000

// These handle a missing database themselves, or don't use it.
const WITHOUT_DATABASE = ['/api/health', '/api/passages', '/api/client-log', '/api/csp-report']

export default defineEventHandler(async (event) => {
  if (!event.path.startsWith('/api/') || WITHOUT_DATABASE.some(path => event.path.startsWith(path))) return
  if (!(await databaseReady(COLD_START_WAIT_MS))) {
    throw createError({ statusCode: 503, statusMessage: 'Service temporarily unavailable' })
  }
})
