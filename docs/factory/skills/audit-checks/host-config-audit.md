# Host Config, Ops Scripts & Preview Audit Card

Load when auditing `scripts/`, `.github/workflows/`, `docs/factory/bots/`, `docs/factory/skills/`, or verifying live port `5173` previews before Gate 2.

## Checklist

1. **Container-Local Tailscale Preview & Vite Binding**:
   - Inside Docker, `*.ts.net` resolves to a fake-IP (`198.18.x.x`), so verify both Local and Tailscale endpoints via `pnpm preview:preflight` (which runs headless Chromium launch + `curl` against `localhost:5173` and `curl --resolve orca-devcontainer.taila12076.ts.net:5173:127.0.0.1`).
   - Confirm Vite listens on `0.0.0.0:5173` from the exact candidate worktree and its `git rev-parse HEAD` matches the PR's `headRefOid`.
2. **Zero Pre-Merge Live Host Mutation**:
   - Verify the PR workflow never mutated `~/.orca/bots/nas-*` or `~/.gemini/` during the PR branch lifecycle. Inspect `checkHostParity` tests strictly against temporary fake `HOME` directories in Vitest.
   - Run `node scripts/check-factory.mjs --check-pr <PR#>` to verify PR evidence/exemption parity; run `node scripts/check-factory.mjs --check-host` post-merge against fast-forwarded `main` after `bash scripts/sync-nas-bots.sh`.
3. **Ops Script Negative-Path & Shell Hygiene Verification**:
   - Verify shell scripts guard `curl -w '%{http_code}'` under `set -euo pipefail` with `|| true` (never `|| echo 000`, which prints `000000` on connection failure) and pass multi-line Markdown bodies via `--body-file` rather than double-quoted `--body`.
   - Test both PASS and FAIL paths (e.g., `PREVIEW_PORT=5999 pnpm preview:preflight` or temp-`HOME` parity drift).
