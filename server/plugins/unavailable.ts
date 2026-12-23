import { createError, type H3Event } from 'h3'
import { isDatabaseUnreachable } from '../utils/database'

// A database connection that drops during a request (or so recently that
// server/middleware/database.ts couldn't know yet) is a 503, not a 500.
export default defineNitroPlugin((nitroApp) => {
  const handle = nitroApp.h3App.handler
  nitroApp.h3App.handler = async (event: H3Event) => {
    try {
      return await handle(event)
    } catch (err) {
      if (!isDatabaseUnreachable(err)) throw err
      throw createError({ statusCode: 503, statusMessage: 'Service temporarily unavailable', cause: (err as any)?.cause ?? err })
    }
  }
})
