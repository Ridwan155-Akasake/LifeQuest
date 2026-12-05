#!/usr/bin/env bash
# Creates the BETA copy's .env (lifequest.arcnir.com). Run it yourself, from the beta clone:
#   cd ~/lifequest-beta && bash deploy/setup-beta-env.sh
#
# - Never overwrites an existing .env.
# - Fresh secrets for this copy only: database password, session secret, ticker secret, push keys.
#   Nothing is shared with HQ (hq.ridwansharif.com) — separate database, separate everything.
# - Asks (hidden input) for YOUR admin password on the beta and the Cloudflare tunnel token.
# - No SecondBrain / Telegram / ARCNIR / Google values: those are HQ-only.
# - Prints no secrets. Result is chmod 600.
set -euo pipefail

ENV=.env
if [ -e "$ENV" ]; then
  echo "✋ $ENV already exists — not touching it. Delete it first if you really want a fresh one." >&2
  exit 1
fi
if [ "$(basename "$PWD")" = "hq" ]; then
  echo "✋ This looks like HQ's folder (~/hq). Run this in the beta clone (~/lifequest-beta)." >&2
  exit 1
fi
command -v node >/dev/null || { echo "node is required (used only to hash the password and make push keys)" >&2; exit 1; }
command -v openssl >/dev/null || { echo "openssl is required" >&2; exit 1; }

echo "Setting up the LifeQuest beta (lifequest.arcnir.com)."
echo

# ── Your admin password on the beta (hidden, typed twice) ───────────────────
while true; do
  read -r -s -p "Your admin password for the beta (min 10 chars, can differ from HQ): " PW1; echo
  read -r -s -p "Same again: " PW2; echo
  if [ "$PW1" != "$PW2" ]; then echo "Didn't match, try again."; continue; fi
  if [ "${#PW1}" -lt 10 ]; then echo "Too short, use at least 10 characters."; continue; fi
  break
done
OWNER_LINES="$(HQ_PW="$PW1" node -e '
const c = require("crypto");
const salt = c.randomBytes(16);
const hash = c.pbkdf2Sync(process.env.HQ_PW, salt, 100000, 64, "sha512");
console.log("OWNER_PASSWORD_HASH=" + hash.toString("hex"));
console.log("OWNER_PASSWORD_SALT=" + salt.toString("hex"));
console.log("OWNER_SESSION_SECRET=" + c.randomBytes(32).toString("hex"));
')"
unset PW1 PW2

# ── Cloudflare tunnel token (hidden; can be added later) ────────────────────
echo
echo "Paste the Cloudflare tunnel token for lifequest.arcnir.com (from the arcnir.com Cloudflare account)."
read -r -s -p "Token (Enter to skip and add CF_TUNNEL_TOKEN later): " CF_TOKEN; echo
CF_TOKEN="$(printf '%s' "$CF_TOKEN" | tr -d ' \r\n')"
# People often paste the whole command: keep just the token.
CF_TOKEN="${CF_TOKEN##*install}"
CF_TOKEN="${CF_TOKEN##*--token}"   # …or the Docker command ("… run --token <token>")

# ── Web Push keys for this copy ──────────────────────────────────────────────
VAPID_LINES="$(node -e '
const c = require("crypto");
const e = c.createECDH("prime256v1"); e.generateKeys();
console.log("VAPID_PUBLIC_KEY=" + e.getPublicKey().toString("base64url"));
const priv = e.getPrivateKey();
console.log("VAPID_PRIVATE_KEY=" + Buffer.concat([Buffer.alloc(32 - priv.length), priv]).toString("base64url"));
')"

umask 077
{
  echo "# LifeQuest beta (lifequest.arcnir.com) — made by deploy/setup-beta-env.sh. Keep private."
  echo "# These four keep this copy separate from HQ on the same server:"
  echo "COMPOSE_PROJECT_NAME=lqbeta"
  echo "IMAGE_PREFIX=lqbeta"
  echo "WEB_PORT=3101"
  echo "COMPOSE_PROFILES=tunnel"
  echo
  echo 'APP_NAME="LifeQuest beta"'
  echo "APP_URL=https://lifequest.arcnir.com"
  echo "APP_TIMEZONE=America/Chicago"
  echo "WEB_BIND=127.0.0.1"
  echo "COOKIE_SECURE=true"
  echo "DIGEST_TIME=08:00"
  echo "BACKUP_KEEP_DAYS=21"
  echo "BACKUP_HOUR=03"
  echo
  echo "POSTGRES_PASSWORD=$(openssl rand -hex 24)"
  echo "CRON_SECRET=$(openssl rand -hex 24)"
  echo "$OWNER_LINES"
  echo
  echo "# Keep the push keys forever: changing them breaks everyone's phone notifications."
  echo "$VAPID_LINES"
  echo "VAPID_SUBJECT=https://lifequest.arcnir.com"
  echo
  echo "CF_TUNNEL_TOKEN=$CF_TOKEN"
} > "$ENV"
chmod 600 "$ENV"

echo
echo "✓ $ENV created (chmod 600): database password, session + ticker secrets, your admin login, push keys$( [ -n "$CF_TOKEN" ] && echo ", tunnel token")."
[ -z "$CF_TOKEN" ] && echo "  ⚠ No tunnel token yet: add a CF_TUNNEL_TOKEN=… line to $ENV before going public."
echo "  Nothing secret was printed."
