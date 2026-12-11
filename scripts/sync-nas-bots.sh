#!/usr/bin/env bash
# sync-nas-bots.sh — Sync repo-owned NAS Software Factory SOUL.md charters,
# shared managed skills (`nas-factory-protocol`, `audit-checks`), and optional
# Single-Flight Queue automation into local Orca Bots (~/.orca/bots/*).
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ORCA_BIN="${ORCA_CLI_COMMAND:-/home/node/.config/orca/cli/bin/orca}"
BOTS_ROOT="${ORCA_BOTS_DIR:-${HOME}/.orca/bots}"
SKILLS_ROOT="${REPO_ROOT}/docs/factory/skills"
MANAGED_SKILLS=("nas-factory-protocol" "audit-checks")

SYNC_AUTOMATION=0
if [[ "$#" -gt 0 ]]; then
  if [[ "$#" -eq 1 && "$1" == "--sync-automation" ]]; then
    SYNC_AUTOMATION=1
  else
    echo "[error] Unsupported arguments: $*. Usage: bash scripts/sync-nas-bots.sh [--sync-automation]" >&2
    exit 2
  fi
fi

if [[ "$SYNC_AUTOMATION" -eq 1 ]]; then
  if ! command -v flock >/dev/null 2>&1; then
    echo "[error] flock is required to serialize --sync-automation reconciliation." >&2
    exit 1
  fi
  lock_dir="$(dirname "$BOTS_ROOT")"
  mkdir -p "$lock_dir"
  lock_file="${lock_dir}/.sync-nas-bots-automation.lock"
  exec 9>"$lock_file"
  flock -x 9
fi

declare -A ROLE_BOT_NAMES=(
  [ara-orchestrator]="NAS Orchestrator (Ara)"
  [miro-strategist]="NAS Strategist (Miro)"
  [zoe-creator]="NAS Creator (Zoe)"
  [kai-builder]="NAS Builder (Kai)"
  [leo-auditor]="NAS Auditor (Leo)"
)

declare -A ROLE_ENGINES=(
  [ara-orchestrator]="antigravity"
  [miro-strategist]="pi"
  [zoe-creator]="antigravity"
  [kai-builder]="antigravity"
  [leo-auditor]="pi"
)

find_bot_home_by_name() {
  local target_name="$1"
  local d name
  [[ -d "$BOTS_ROOT" ]] || return 1
  for d in "$BOTS_ROOT"/*/; do
    [[ -f "${d}bot.json" ]] || continue
    name="$(jq -r '.name // empty' "${d}bot.json" 2>/dev/null || true)"
    if [[ "$name" == "$target_name" ]]; then
      echo "${d%/}"
      return 0
    fi
  done
  return 1
}

ACTIVE_ROSTER_JSON="$("$ORCA_BIN" bot list --json 2>/dev/null || echo '{"result":{"bots":[]}}')"

printf "%-28s %-13s %-12s %s\n" "BOT NAME" "TARGET AGENT" "ORCA STATUS" "SYNC ACTION"
printf "%-28s %-13s %-12s %s\n" "----------------------------" "-------------" "------------" "-----------"

for role_key in ara-orchestrator miro-strategist zoe-creator kai-builder leo-auditor; do
  bot_name="${ROLE_BOT_NAMES[$role_key]}"
  expected_agent="${ROLE_ENGINES[$role_key]}"
  soul_src="${REPO_ROOT}/docs/factory/bots/${role_key}/SOUL.md"

  is_listed="$(echo "$ACTIVE_ROSTER_JSON" | jq -r --arg n "$bot_name" '.result.bots[]? | select(.name == $n) | .agent' | head -n1)"

  if [[ -z "$is_listed" ]]; then
    printf "%-28s %-13s %-12s %s\n" "$bot_name" "$expected_agent" "pending-card" "Accept Create-bot card in Orca chat first"
    continue
  fi

  if bot_home="$(find_bot_home_by_name "$bot_name")"; then
    cp "$soul_src" "${bot_home}/SOUL.md"
    mkdir -p "${bot_home}/skills"
    for skill_name in "${MANAGED_SKILLS[@]}"; do
      rm -rf "${bot_home}/skills/${skill_name}"
      cp -R "${SKILLS_ROOT}/${skill_name}" "${bot_home}/skills/${skill_name}"
    done
    printf "%-28s %-13s %-12s %s\n" "$bot_name" "$expected_agent (got: $is_listed)" "active" "Synced SOUL.md + [${MANAGED_SKILLS[*]}] -> ${bot_home}"
  else
    printf "%-28s %-13s %-12s %s\n" "$bot_name" "$expected_agent" "listed" "Home folder not found under ${BOTS_ROOT}"
  fi
done

fetch_local_automations_json() {
  local raw
  if ! raw="$("$ORCA_BIN" automations list --environment local --json)"; then
    echo "[error] Failed to list local Orca automations via '${ORCA_BIN} automations list --environment local --json'." >&2
    return 1
  fi
  if [[ -z "$raw" ]] || ! printf '%s' "$raw" | jq -e 'type == "object" and (.result | type) == "object" and (.result.automations | type) == "array"' >/dev/null 2>&1; then
    echo "[error] Invalid JSON or missing .result.automations array from '${ORCA_BIN} automations list --environment local --json'." >&2
    return 1
  fi
  printf '%s' "$raw"
}

if [[ "$SYNC_AUTOMATION" -eq 1 ]]; then
  ara_count="$(printf '%s' "$ACTIVE_ROSTER_JSON" | jq -r '[.result.bots[]? | select(type == "object" and .name == "NAS Orchestrator (Ara)")] | length')"
  if [[ "$ara_count" -eq 0 ]]; then
    echo ""
    echo "[skip] NAS Orchestrator (Ara) is not created yet; re-run with --sync-automation after accepting her Create-bot card."
    exit 0
  fi
  if [[ "$ara_count" -gt 1 ]]; then
    echo "[error] Found ${ara_count} Orca Bots named 'NAS Orchestrator (Ara)'; refusing to reconcile ambiguous automation owner." >&2
    exit 1
  fi

  ara_listed="$(printf '%s' "$ACTIVE_ROSTER_JSON" | jq -r '[.result.bots[]? | select(type == "object" and .name == "NAS Orchestrator (Ara)")][0] | if (.id | type) == "string" then .id else "" end')"
  if [[ -z "$ara_listed" ]]; then
    echo "[error] NAS Orchestrator (Ara) is missing a valid string .id in bot list; refusing to reconcile automation." >&2
    exit 1
  fi

  auto_name="NAS Single-Flight Queue Poll"
  precheck_cmd='test "$(gh pr list --repo lance-r17/neuet-agent-studio --state open --json number --jq length)" = "0" && test "$(gh issue list --repo lance-r17/neuet-agent-studio --state open --label factory:in-flight --json number --jq length)" = "0" && test "$(gh issue list --repo lance-r17/neuet-agent-studio --state open --label factory:queued --json number --jq length)" -gt "0" && /usr/local/bin/quota recommend --size M --role reasoning --preferred-agent antigravity --allow-degrade --caller nas-orchestrator-ara --json | jq -e '\''.action != "defer"'\'' >/dev/null'
  prompt_txt='Single-Flight Queue check passed (0 open PRs and >=1 open issue labeled factory:queued on lance-r17/neuet-agent-studio). Read /workspaces/projects/experiments/neuet-agent-studio/docs/factory/README.md, pick the lowest-numbered unblocked factory:queued issue, create a Bot Item for it, swap factory:queued -> factory:in-flight, and start Stage 1 by handing off to NAS Strategist (Miro).'

  if ! automations_json="$(fetch_local_automations_json)"; then
    exit 1
  fi

  match_count="$(printf '%s' "$automations_json" | jq -r --arg name "$auto_name" '[.result.automations[] | select(type == "object" and .name == $name)] | length')"
  existing_auto=""

  if [[ "$match_count" -gt 1 ]]; then
    echo "[error] Found ${match_count} local automations named '${auto_name}'; refusing to modify ambiguous duplicates." >&2
    exit 1
  elif [[ "$match_count" -eq 1 ]]; then
    matched_auto_json="$(printf '%s' "$automations_json" | jq -c --arg name "$auto_name" '[.result.automations[] | select(type == "object" and .name == $name)][0]')"
    existing_auto="$(printf '%s' "$matched_auto_json" | jq -r 'if (.id | type) == "string" and (.id | length) > 0 and (.id | startswith("-") | not) then .id else "" end')"
    if [[ -z "$existing_auto" ]]; then
      echo "[error] Matched automation '${auto_name}' has missing or invalid .id; refusing to proceed." >&2
      exit 1
    fi

    if ! printf '%s' "$matched_auto_json" | jq -e --arg ara "$ara_listed" '(.bot | type) == "object" and (.bot.botId | type) == "string" and .bot.botId == $ara' >/dev/null; then
      actual_owner="$(printf '%s' "$matched_auto_json" | jq -r '.bot.botId // "<missing>"')"
      echo "[error] Automation '${auto_name}' (${existing_auto}) is owned by '${actual_owner}', expected NAS Orchestrator (Ara) ('${ara_listed}'); refusing to hijack." >&2
      exit 1
    fi

    if ! printf '%s' "$matched_auto_json" | jq -e 'if .executionTargetId == null then true else .executionTargetId == "local" end' >/dev/null; then
      actual_target="$(printf '%s' "$matched_auto_json" | jq -r '.executionTargetId // "<invalid>"')"
      echo "[error] Automation '${auto_name}' (${existing_auto}) targets '${actual_target}', expected 'local'; refusing to modify non-local automation." >&2
      exit 1
    fi

    if printf '%s' "$matched_auto_json" | jq -e --arg cmd "$precheck_cmd" '(.precheck | type) == "object" and (.precheck.command | type) == "string" and .precheck.command == $cmd' >/dev/null; then
      echo ""
      echo "[ok] Automation '${auto_name}' (${existing_auto}) is already aligned with the 4-clause Quota Broker precheck."
    else
      if ! "$ORCA_BIN" automations edit "$existing_auto" \
        --environment local \
        --precheck "$precheck_cmd" \
        --json >/dev/null; then
        echo "[error] Failed to update precheck on automation '${auto_name}' (${existing_auto}); aborting without creating a duplicate." >&2
        exit 1
      fi
      echo ""
      echo "[ok] Updated precheck on automation '${auto_name}' (${existing_auto})."
    fi
  else
    if ! "$ORCA_BIN" automations create \
      --environment local \
      --name "$auto_name" \
      --bot "NAS Orchestrator (Ara)" \
      --trigger "*/15 * * * *" \
      --timezone "Asia/Hong_Kong" \
      --precheck "$precheck_cmd" \
      --prompt "$prompt_txt" \
      --json >/dev/null; then
      echo "[error] Failed to create automation '${auto_name}' for NAS Orchestrator (Ara)." >&2
      exit 1
    fi
    echo ""
    echo "[ok] Created zero-token HKT Single-Flight Queue automation for NAS Orchestrator (Ara)."
  fi

  if ! verified_json="$(fetch_local_automations_json)"; then
    exit 1
  fi
  verified_count="$(printf '%s' "$verified_json" | jq -r --arg name "$auto_name" '[.result.automations[] | select(type == "object" and .name == $name)] | length')"
  if [[ "$verified_count" -ne 1 ]]; then
    echo "[error] Post-action verification failed: expected 1 local automation named '${auto_name}', found ${verified_count}." >&2
    exit 1
  fi
  verified_auto_json="$(printf '%s' "$verified_json" | jq -c --arg name "$auto_name" '[.result.automations[] | select(type == "object" and .name == $name)][0]')"
  if ! printf '%s' "$verified_auto_json" | jq -e \
    --arg ara "$ara_listed" \
    --arg cmd "$precheck_cmd" \
    --arg expected_id "${existing_auto}" \
    '((.id | type) == "string" and (.id | length) > 0)
     and ($expected_id == "" or .id == $expected_id)
     and ((.bot | type) == "object" and (.bot.botId | type) == "string" and .bot.botId == $ara)
     and (if .executionTargetId == null then true else .executionTargetId == "local" end)
     and ((.precheck | type) == "object" and (.precheck.command | type) == "string" and .precheck.command == $cmd)' >/dev/null; then
    echo "[error] Post-action verification failed for '${auto_name}': single identity, owner, local target, or exact precheck mismatch." >&2
    exit 1
  fi
  verified_id="$(printf '%s' "$verified_auto_json" | jq -r '.id')"
  echo "[verified] Automation '${auto_name}' (${verified_id}) verified: single local identity owned by '${ara_listed}' with exact 4-clause precheck."
fi
