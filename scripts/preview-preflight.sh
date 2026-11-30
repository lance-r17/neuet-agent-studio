#!/usr/bin/env bash
# preview-preflight.sh — Verify Playwright Chromium OS dependencies and live
# Local + container-local Tailscale (.ts.net) preview reachability.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "${REPO_ROOT}"

PREVIEW_PORT="${PREVIEW_PORT:-5173}"
TAILSCALE_HOST="${TAILSCALE_HOST:-orca-devcontainer.taila12076.ts.net}"
LOCAL_URL="http://localhost:${PREVIEW_PORT}/neuet-agent-studio/"
TAILSCALE_URL="http://${TAILSCALE_HOST}:${PREVIEW_PORT}/neuet-agent-studio/"

if ! chromium_err="$(
  node --input-type=module -e "import { chromium } from '@playwright/test'; const b = await chromium.launch(); await b.close();" 2>&1
)"; then
  echo "[FAIL] Playwright headless Chromium failed to launch." >&2
  echo "${chromium_err}" >&2
  echo "Remediation: restore Chromium OS shared libraries after a devcontainer rebuild:" >&2
  echo "  sudo env PATH=\"\$PATH\" pnpm exec playwright install-deps chromium" >&2
  exit 1
fi
echo "[PASS] Playwright headless Chromium launched and closed cleanly."

local_code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 "${LOCAL_URL}" || true)"
if [[ "${local_code}" != "200" ]]; then
  echo "[FAIL] Local preview returned HTTP ${local_code:-000} at ${LOCAL_URL} (expected 200)." >&2
  echo "Remediation: start or restart the Vite preview server bound to 0.0.0.0:${PREVIEW_PORT}:" >&2
  echo "  pnpm dev --host 0.0.0.0 --port ${PREVIEW_PORT} --strictPort" >&2
  exit 1
fi
echo "[PASS] Local preview returned HTTP 200 (${LOCAL_URL})."

ts_code="$(
  curl -s -o /dev/null -w '%{http_code}' --max-time 5 \
    --resolve "${TAILSCALE_HOST}:${PREVIEW_PORT}:127.0.0.1" \
    "${TAILSCALE_URL}" || true
)"
if [[ "${ts_code}" != "200" ]]; then
  echo "[FAIL] Tailscale Host-header preview returned HTTP ${ts_code:-000} at ${TAILSCALE_URL} via 127.0.0.1 (expected 200)." >&2
  echo "Remediation: ensure Vite binds 0.0.0.0:${PREVIEW_PORT} with allowedHosts: ['.ts.net']:" >&2
  echo "  pnpm dev --host 0.0.0.0 --port ${PREVIEW_PORT} --strictPort" >&2
  echo "  curl --resolve ${TAILSCALE_HOST}:${PREVIEW_PORT}:127.0.0.1 -I ${TAILSCALE_URL}" >&2
  exit 1
fi
echo "[PASS] Tailscale Host-header preview returned HTTP 200 (${TAILSCALE_URL} via 127.0.0.1)."
