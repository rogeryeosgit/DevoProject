import { createError, type H3Event } from 'h3'
import { databaseReady, isDatabaseUnreachable } from '../utils/database'

// While the database is down, answer 503 ("temporarily unavailable", see
// error.vue) straight away, instead of making people wait ~5s per request for
// a generic 500.
const COLD_START_WAIT_MS = 5000

// These handle a missing database themselves, or don't use it.
const WITHOUT_DATABASE = ['/api/health', '/api/passages', '/api/client-log', '/api/csp-report']

const unavailable = (cause?: unknown) => createError({ statusCode: 503, statusMessage: 'Service temporarily unavailable', cause })

export default defineNitroPlugin((nitroApp) => {
  const handle = nitroApp.h3App.handler
  nitroApp.h3App.handler = async (event: H3Event) => {
    const needsDatabase = event.path.startsWith('/api/') && !WITHOUT_DATABASE.some(path => event.path.startsWith(path))
    if (needsDatabase && !(await databaseReady(COLD_START_WAIT_MS))) throw unavailable()
    try {
      return await handle(event)
    } catch (err) {
      // The connection dropped during this request, or just before it.
      if (isDatabaseUnreachable(err)) throw unavailable((err as any)?.cause ?? err)
      throw err
    }
  }
})
