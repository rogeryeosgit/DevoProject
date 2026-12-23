import mongoose from 'mongoose'

/**
 * Whether MongoDB is connected, waiting up to waitMs if the first connection
 * is still being made (a cold start: Cloud Run wakes an instance and sends it
 * a request at the same moment).
 */
export async function databaseReady(waitMs: number): Promise<boolean> {
  if (mongoose.connection.readyState === mongoose.ConnectionStates.connecting) {
    await Promise.race([
      mongoose.connection.asPromise().catch(() => {}),
      new Promise((resolve) => setTimeout(resolve, waitMs))
    ])
  }
  return mongoose.connection.readyState === mongoose.ConnectionStates.connected
}

/** An error that means MongoDB couldn't be reached, not that a query was wrong. */
export function isDatabaseUnreachable(err: unknown): boolean {
  for (let e = err as any, depth = 0; e && depth < 4; e = e.cause, depth++) {
    if (/^Mongo(oose)?(ServerSelection|Network|NetworkTimeout|NotConnected|PoolCleared|TopologyClosed)Error$/.test(e.name ?? '')) return true
    if (e.name === 'MongooseError' && /buffering timed out/.test(e.message)) return true
  }
  return false
}
