#!/usr/bin/env bash
# sync-nas-bots.sh — Sync repo-owned NAS Software Factory SOUL.md charters,
# shared managed skills (`nas-factory-protocol`, `audit-checks`), and optional
# Single-Flight Queue automation into local Orca Bots (~/.orca/bots/*).
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ORCA_BIN="${ORCA_CLI_COMMAND:-/home/node/.config/orca/cli/bin/orca}"
BOTS_ROOT="${HOME}/.orca/bots"
SKILLS_ROOT="${REPO_ROOT}/docs/factory/skills"
MANAGED_SKILLS=("nas-factory-protocol" "audit-checks")

SYNC_AUTOMATION=0
if [[ "${1:-}" == "--sync-automation" ]]; then
  SYNC_AUTOMATION=1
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

if [[ "$SYNC_AUTOMATION" -eq 1 ]]; then
  ara_listed="$(echo "$ACTIVE_ROSTER_JSON" | jq -r '.result.bots[]? | select(.name == "NAS Orchestrator (Ara)") | .id' | head -n1)"
  if [[ -z "$ara_listed" ]]; then
    echo ""
    echo "[skip] NAS Orchestrator (Ara) is not created yet; re-run with --sync-automation after accepting her Create-bot card."
    exit 0
  fi

  existing_auto="$("$ORCA_BIN" automations list --json 2>/dev/null | jq -r '.result.automations[]? | select(.name == "NAS Single-Flight Queue Poll") | .id' | head -n1)"
  precheck_cmd='test "$(gh pr list --repo lance-r17/neuet-agent-studio --state open --json number --jq length)" = "0" && test "$(gh issue list --repo lance-r17/neuet-agent-studio --state open --label factory:queued --json number --jq length)" -gt "0"'
  prompt_txt='Single-Flight Queue check passed (0 open PRs and >=1 open issue labeled factory:queued on lance-r17/neuet-agent-studio). Read /workspaces/projects/experiments/neuet-agent-studio/docs/factory/README.md, pick the lowest-numbered unblocked factory:queued issue, create a Bot Item for it, swap factory:queued -> factory:in-flight, and start Stage 1 by handing off to NAS Strategist (Miro).'

  if [[ -z "$existing_auto" ]]; then
    "$ORCA_BIN" automations create \
      --environment local \
      --name "NAS Single-Flight Queue Poll" \
      --bot "NAS Orchestrator (Ara)" \
      --trigger "*/15 * * * *" \
      --timezone "Asia/Hong_Kong" \
      --precheck "$precheck_cmd" \
      --prompt "$prompt_txt" \
      --json >/dev/null
    echo ""
    echo "[ok] Created zero-token HKT Single-Flight Queue automation for NAS Orchestrator (Ara)."
  else
    echo ""
    echo "[ok] Automation 'NAS Single-Flight Queue Poll' already exists (${existing_auto})."
  fi
fi
