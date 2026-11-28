#!/usr/bin/env bash
# Deploys an already-pushed image to a Cloud Run service, health-gated.
# Used by .github/workflows/deploy-staging.yml and promote-production.yml.
#
#   scripts/cloudrun-deploy.sh <service> <image>
#
# The image starts as a no-traffic revision tagged "candidate". Traffic moves
# to it only once its own /api/health answers 200 (app up, MongoDB reachable);
# otherwise the script fails and users stay on the previous revision.
# Needs PROJECT and REGION in the environment, and an authenticated gcloud.
set -euo pipefail

service="$1"
image="$2"
: "${PROJECT:?}" "${REGION:?}"

gcloud run deploy "$service" --project="$PROJECT" --region="$REGION" \
  --image="$image" --no-traffic --tag=candidate --quiet

described=$(gcloud run services describe "$service" --project="$PROJECT" --region="$REGION" --format=json)
revision=$(jq -r '.status.latestCreatedRevisionName' <<< "$described")
candidate_url=$(jq -r '.status.traffic[] | select(.tag == "candidate") | .url' <<< "$described")

# Up to ~60s: a cold start plus the first database connection.
code=none
for attempt in $(seq 1 20); do
  code=$(curl -s -o /dev/null -w '%{http_code}' "$candidate_url/api/health" || true)
  [ "$code" = "200" ] && break
  sleep 3
done
if [ "$code" != "200" ]; then
  echo "::error::$service: $revision failed its health check (/api/health last answered HTTP $code). Traffic stays on the previous revision."
  exit 1
fi

gcloud run services update-traffic "$service" --project="$PROJECT" --region="$REGION" \
  --to-revisions="$revision=100" --quiet

echo "$service: $revision is healthy and now serves 100% of traffic ($image)"
if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
  {
    echo "### $service updated"
    echo ""
    echo "Revision \`$revision\` serves 100% of traffic."
    echo ""
    echo "Image: \`$image\`"
  } >> "$GITHUB_STEP_SUMMARY"
fi
