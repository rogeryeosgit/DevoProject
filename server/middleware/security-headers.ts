// Security headers on every response the app produces.
//
// The full content policy is report-only: browsers don't block anything, they
// report what it would have blocked to /api/csp-report (CSP: lines in the
// log). Once those only show browser extensions, move it to the enforced
// header. The part enforced now covers only things this app never does.
const ENFORCED = "base-uri 'self'; object-src 'none'"

export default defineEventHandler((event) => {
  setResponseHeaders(event, {
    // Always https from now on, for 180 days after each visit.
    'strict-transport-security': 'max-age=15552000',
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
    'referrer-policy': 'strict-origin-when-cross-origin',
    'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=()'
  })
  if (event.path.startsWith('/api/')) return

  // Google sign-in runs in a frame on the Firebase project's own domain,
  // which differs between staging and production.
  const { authDomain } = useRuntimeConfig(event).public.firebase
  setResponseHeaders(event, {
    'content-security-policy': `${ENFORCED}; frame-ancestors 'none'`,
    'content-security-policy-report-only': [
      "default-src 'self'",
      // Nuxt's page data and the analytics snippet are inline scripts.
      // Cloudflare adds its visitor statistics (Web Analytics) to our pages on
      // the way out; it isn't in this repo. Kept on purpose (Roger, 23 Dec 2026).
      "script-src 'self' 'unsafe-inline' https://www.googletagmanager.com https://apis.google.com https://static.cloudflareinsights.com",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: https://*.google-analytics.com https://www.googletagmanager.com",
      "font-src 'self' data:",
      "connect-src 'self' https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://apis.google.com https://*.google-analytics.com https://*.analytics.google.com https://www.google.com https://www.googletagmanager.com https://cloudflareinsights.com",
      `frame-src https://${authDomain}`,
      "form-action 'self'",
      ENFORCED,
      'report-uri /api/csp-report'
    ].join('; ')
  })
})
