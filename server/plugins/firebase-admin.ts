import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { initializeApp, cert, getApps } from 'firebase-admin/app'
import { logger } from '../utils/logger'

export default defineNitroPlugin(() => {
  if (getApps().length > 0) return

  const config = useRuntimeConfig()

  // The server only verifies sign-in tokens (server/utils/auth.ts), which
  // needs just the project ID - Google's public signing keys, no private key.
  // Cloud Run sets NUXT_FIREBASE_SERVICE_ACCOUNT_PATH=none, so no key file
  // has to be stored or rotated there.
  if (config.firebaseServiceAccountPath === 'none') {
    initializeApp({ projectId: config.public.firebase.projectId })
    logger.info(`firebase-admin: initialized without a key (project ${config.public.firebase.projectId})`)
    return
  }

  const serviceAccountPath = resolve(process.cwd(), config.firebaseServiceAccountPath)
  const serviceAccount = JSON.parse(readFileSync(serviceAccountPath, 'utf-8'))

  initializeApp({ credential: cert(serviceAccount) })
  logger.info('firebase-admin: initialized')
})
