# UI Evidence, Redesign Controls & Rule 9 Exemption Card

Load on every PR audit to verify Hard Rule 9 (`pnpm ui:evidence`) compliance or a zero-render-delta exemption.

## Checklist

1. **Deterministic PR Gate (`--check-pr <PR#>`)**:
   - Run `node scripts/check-factory.mjs --check-pr <PR#>` and confirm exit `0`.
   - For UI/render-affecting PRs, verify the PR body embeds a single populated `### Visual Evidence (\`origin/main\` @ \`<base>\` -> \`HEAD\` @ \`<head>\`)` table whose `HEAD` SHA matches `headRefOid` (exact 40-hex or exact 7-hex prefix) and whose `raw.githubusercontent.com` image URLs return HTTP `200`.
2. **Control Scenes & URL-Harness Inflation**:
   - Verify the evidence matrix includes `>= 1` same-theme control scene resolving identically on `origin/main` (e.g., `inspector-cyber`).
   - When new URL-harness params cause `origin/main` baseline diffs to inflate (`~86-89%`), ignore the theme-inverted delta noise and judge regressions from the same-theme control scene plus visual PNG inspection.
3. **Redesign-PR Control Clause**:
   - On intentional full-shell redesign PRs, require: (1) explicit naming of redesigned vs. control shells, (2) untouched-shell control scenes at `~0.00%` diff (any non-zero control diff explained or fixed), and (3) Hard Rule 11 + multimodal PNG inspection over diff percentage.
4. **Consecutive-After Retention Across Revisions**:
   - On initial audits, copy the evidence branch's `After` PNGs locally (`git archive origin/ui-evidence/pr-<PR#> | tar -x`) before worktree cleanup.
   - On revision re-audits, run `pixelmatch` (`old-After` vs `new-After`) to confirm fixes moved only the intended pixel regions.
5. **Hard Rule 9 Zero-Render-Delta Exemption**:
   - Accept an exemption **only** when `gh pr diff --name-only` confirms zero non-test `src/`, `index.html`, `public/`, `docs/factory/traces/`, or `docs/reference/` render/DOM/CSS/SVG/behavioral changes and the PR body states an explicit labeled **Hard Rule 9 Exemption** section.
