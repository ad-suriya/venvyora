#!/usr/bin/env bash
# Deploys Venvyora to Google Cloud Run: the API (venvyora-api) and the web app (venvyora-web, nginx serving the build).
#
#   ./deploy/gcp/deploy.sh            # from the repo root, on the branch you want live (main)
#
# Needs: gcloud signed in with an account that is Owner or Editor on $PROJECT, and billing on the project.
# Safe to re-run: every step skips what already exists.
# Secrets are read from server/.env on this machine and stored in Secret Manager; they never go in git.
set -euo pipefail

PROJECT="${PROJECT:-venvyor}"
REGION="${REGION:-asia-south1}"           # Mumbai, same region as Vertex AI
SERVICE="${SERVICE:-venvyora-api}"
WEB_SERVICE="${WEB_SERVICE:-venvyora-web}"
MIN_INSTANCES="${MIN_INSTANCES:-1}"       # 1 = no cold start during a demo (small always-on cost); 0 = free when idle
EXTRA_ORIGINS="${EXTRA_ORIGINS:-https://venvyora.vercel.app}"  # other sites allowed to call the API (comma-separated): the Vercel web app
SA_NAME="venvyora-api"
SA="$SA_NAME@$PROJECT.iam.gserviceaccount.com"

cd "$(dirname "$0")/../.."
say() { printf '\n\033[1m== %s\033[0m\n' "$*"; }
# Reads KEY from an .env file the way dotenv does: strips surrounding quotes, a trailing "# comment",
# whitespace and \r. A plain `cut` would store "key   # note" in Secret Manager and every call would fail auth.
envval() {
  local file="${2:-server/.env}" v
  v="$(grep -E "^$1=" "$file" 2>/dev/null | head -1 | cut -d= -f2- | tr -d '\r')" || true
  v="$(printf '%s' "$v" | sed -E 's/^[[:space:]]+//')"
  case "$v" in
    \"*) v="${v#\"}"; v="${v%%\"*}" ;;
    \'*) v="${v#\'}"; v="${v%%\'*}" ;;
    *)   v="$(printf '%s' "$v" | sed -E 's/^#.*$//; s/[[:space:]]+#.*$//; s/[[:space:]]+$//')" ;;
  esac
  printf '%s' "$v"
}

say "Project $PROJECT, region $REGION, branch $(git rev-parse --abbrev-ref HEAD) @ $(git rev-parse --short HEAD)"
gcloud projects describe "$PROJECT" --format='value(projectId)' >/dev/null \
  || { echo "This gcloud account cannot open $PROJECT. Run: gcloud auth login (with an Owner/Editor account)"; exit 1; }

say "1/7 Enable APIs"
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com \
  aiplatform.googleapis.com secretmanager.googleapis.com --project "$PROJECT"

say "2/7 Service account for the API (Vertex AI User + Secret Accessor)"
gcloud iam service-accounts describe "$SA" --project "$PROJECT" >/dev/null 2>&1 \
  || { gcloud iam service-accounts create "$SA_NAME" --display-name "Venvyora API" --project "$PROJECT"; sleep 15; }
for role in roles/aiplatform.user roles/secretmanager.secretAccessor; do
  for try in 1 2 3; do   # a new service account can take a few seconds to be grantable
    gcloud projects add-iam-policy-binding "$PROJECT" --member "serviceAccount:$SA" --role "$role" --condition=None --quiet >/dev/null && break
    [ "$try" = 3 ] && exit 1; sleep 10
  done
done

say "3/7 Secrets from server/.env -> Secret Manager"
SECRETS=()
for name in VERTEX_API_KEY GEMINI_API_KEY GROQ_API_KEY OPENROUTER_API_KEY OPENAI_API_KEY ANTHROPIC_API_KEY \
            SUPABASE_URL SUPABASE_ANON_KEY SUPABASE_SERVICE_ROLE_KEY; do
  val="$(envval "$name")"
  [ -z "$val" ] && continue
  gcloud secrets describe "$name" --project "$PROJECT" >/dev/null 2>&1 \
    || gcloud secrets create "$name" --replication-policy automatic --project "$PROJECT" >/dev/null
  printf '%s' "$val" | gcloud secrets versions add "$name" --data-file=- --project "$PROJECT" >/dev/null
  SECRETS+=("$name=$name:latest")
  echo "  $name stored"
done
SECRET_FLAG=()
[ ${#SECRETS[@]} -gt 0 ] && SECRET_FLAG=(--set-secrets "$(IFS=,; echo "${SECRETS[*]}")")

say "4/7 Deploy the API to Cloud Run (builds from server/, takes a few minutes)"
gcloud run deploy "$SERVICE" --source server --region "$REGION" --project "$PROJECT" \
  --service-account "$SA" --allow-unauthenticated \
  --timeout 600 --memory 512Mi --min-instances "$MIN_INSTANCES" --max-instances 3 \
  --env-vars-file deploy/gcp/env.yaml ${SECRET_FLAG[@]+"${SECRET_FLAG[@]}"} --quiet
API_URL="$(gcloud run services describe "$SERVICE" --region "$REGION" --project "$PROJECT" --format 'value(status.url)')"
echo "  API: $API_URL"
curl -fsS "$API_URL/api/health" && echo

say "5/7 Build the web app against the API"
# Vite bakes client/.env into the bundle; without these two the hosted site silently runs in browser-only demo mode.
for name in VITE_SUPABASE_URL VITE_SUPABASE_ANON_KEY; do
  [ -n "$(envval "$name" client/.env)" ] || echo "  WARNING: $name is empty in client/.env, so the site will run in demo mode (no Supabase)"
done
npm --prefix client ci --silent
VITE_API_URL="$API_URL" npm --prefix client run build

say "6/7 Deploy the web app to Cloud Run (nginx serving client/dist)"
WEB_CTX="$(mktemp -d)"
trap 'rm -rf "$WEB_CTX"' EXIT
cp deploy/gcp/web/Dockerfile deploy/gcp/web/nginx.conf "$WEB_CTX"/
cp -R client/dist "$WEB_CTX"/dist
gcloud run deploy "$WEB_SERVICE" --source "$WEB_CTX" --region "$REGION" --project "$PROJECT" \
  --allow-unauthenticated --memory 256Mi --min-instances 0 --max-instances 3 --quiet
SITE="$(gcloud run services describe "$WEB_SERVICE" --region "$REGION" --project "$PROJECT" --format 'value(status.url)')"

say "7/7 Allow the site to call the API (CORS)"
gcloud run services update "$SERVICE" --region "$REGION" --project "$PROJECT" --quiet \
  --update-env-vars "^@^CLIENT_ORIGIN=$SITE,${EXTRA_ORIGINS:+$EXTRA_ORIGINS,}http://localhost:5173"

say "Done"
echo "  Site: $SITE"
echo "  API:  $API_URL/api/health"
