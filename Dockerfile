# Production image for Cloud Run (see docs/cloud-run-migration-plan.md).
# Built by GitHub Actions; there's no local Docker workflow.

# --- Build: same steps as the old server-side deploy (npm ci, npm run build) ---
FROM node:24.18.0-slim AS build
WORKDIR /app
# Stamped into the startup log line and browser error reports
# (nuxt.config.ts) - there's no .git in the build context to read it from.
ARG APP_GIT_SHA
ENV APP_GIT_SHA=$APP_GIT_SHA
COPY . .
RUN npm ci && npm run build

# --- Runtime: .output is self-contained (its own trimmed node_modules) ---
FROM node:24.18.0-slim
WORKDIR /app
# TZ: the server works out "today" for the first paint of the home page from
# its own clock (server/api/passages/today.get.ts) - keep it on Singapore
# time, as the VPS was, or 00:00-08:00 SGT would show yesterday's passage.
ENV NODE_ENV=production \
    PORT=8080 \
    TZ=Asia/Singapore
COPY --from=build --chown=node:node /app/.output ./.output
USER node
EXPOSE 8080
# Secrets come from Secret Manager, mounted by Cloud Run as a dotenv file
# (NUXT_MONGODB_ACCESS etc.); variables set on the service itself win.
CMD ["node", "--env-file-if-exists=/secrets/env/app.env", ".output/server/index.mjs"]
