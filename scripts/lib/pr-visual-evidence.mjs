import { isRenderAffectingPath } from './ci-diff-classifier.mjs';
import { MD, makeIssue } from './factory-check-support.mjs';
import { extractAstTable, getInlineVisibleText } from './factory-markdown.mjs';

const LEGACY_PRE_PR22_CANONICAL_EVIDENCE_SCENES = [
  'stage-daylight',
  'inspector-cyber',
  'space-edit-watercolor',
  'squads-synergy-dex',
];

const CANONICAL_EVIDENCE_SCENES = [
  'stage-daylight',
  'inspector-cyber',
  'space-edit-watercolor',
  'role-codex',
];

function getRequiredCanonicalEvidenceScenes(prNumber) {
  const num = prNumber === null || prNumber === undefined ? Number.NaN : Number(prNumber);
  if (Number.isInteger(num) && num > 0 && num < 22) {
    return LEGACY_PRE_PR22_CANONICAL_EVIDENCE_SCENES;
  }
  return CANONICAL_EVIDENCE_SCENES;
}

function matchesExpectedEvidenceFilename(fileName, sceneSlug, viewportInfo) {
  const lower = fileName.toLowerCase();
  if (viewportInfo.isCanonicalDesktop) {
    return lower === `${sceneSlug}-desktop.png`;
  }
  if (viewportInfo.isCanonicalMobile) {
    return lower === `${sceneSlug}-mobile.png`;
  }
  if (lower === `${sceneSlug}.png`) {
    return true;
  }
  if (!lower.startsWith(`${sceneSlug}-`) || !lower.endsWith('.png')) {
    return false;
  }
  const viewportId = lower.slice(sceneSlug.length + 1, -4);
  if (!/^[a-z0-9][a-z0-9_-]*$/.test(viewportId)) {
    return false;
  }
  if (viewportInfo.isDesktopKind && viewportId === 'mobile') {
    return false;
  }
  if (viewportInfo.isMobileKind && viewportId === 'desktop') {
    return false;
  }
  return true;
}

const CONTROL_NOTE_LABEL_RE =
  /\b(?:(?:Hard\s+Rule\s+9\s+)?(?:Redesign-PR\s+Control\s+Clause|Same-Shell\s+Control(?:\s+Note)?|Untouched[- ]Shell\s+Control(?:\s+Note)?|Unchanged[- ]Shell\s+Control(?:\s+Note)?|Same-Theme\s+Control(?:\s+Scenes?|\s+Shots?|\s+Note)?|Control\s+Scenes?(?:\s+Note)?|Control\s+Shots?(?:\s+Note)?))\b/i;

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function collectControlCandidateBlocks(tokens) {
  const blocks = [];

  const collectTextUntil = (startIdx, closeType) => {
    const parts = [];
    for (let j = startIdx; j < tokens.length; j++) {
      const t = tokens[j];
      if (t.type === closeType) {
        return { text: parts.join('\n').trim(), endIndex: j };
      }
      if (t.type === 'inline') {
        const visible = getInlineVisibleText(t, { includeCode: true }).trim();
        if (visible) parts.push(visible);
      }
    }
    return { text: parts.join('\n').trim(), endIndex: tokens.length - 1 };
  };

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok.type === 'blockquote_open') {
      const res = collectTextUntil(i + 1, 'blockquote_close');
      if (res.text) blocks.push(res.text);
      i = res.endIndex;
    } else if (tok.type === 'list_item_open') {
      const res = collectTextUntil(i + 1, 'list_item_close');
      if (res.text) blocks.push(res.text);
      i = res.endIndex;
    } else if (tok.type === 'heading_open' && tokens[i + 1]?.type === 'inline') {
      const parts = [getInlineVisibleText(tokens[i + 1], { includeCode: true }).trim()];
      for (let j = i + 3; j < tokens.length; j++) {
        if (tokens[j].type === 'heading_open' || tokens[j].type === 'table_open') break;
        if (tokens[j].type === 'inline') {
          const visible = getInlineVisibleText(tokens[j], { includeCode: true }).trim();
          if (visible) parts.push(visible);
        }
      }
      const combined = parts.filter(Boolean).join('\n').trim();
      if (combined) blocks.push(combined);
      i += 1;
    } else if (tok.type === 'inline') {
      const visible = getInlineVisibleText(tok, { includeCode: true }).trim();
      if (visible) blocks.push(visible);
    }
  }

  return blocks;
}

function hasExplicitControlNoteInAst(tokens, validRows) {
  const capturedSlugs = Array.from(new Set(validRows.map((r) => r.sceneSlug).filter(Boolean)));
  const hasDesktop = validRows.some((r) => r.isDesktopKind);
  const hasMobile = validRows.some((r) => r.isMobileKind);

  for (const blockText of collectControlCandidateBlocks(tokens)) {
    const labelMatch = CONTROL_NOTE_LABEL_RE.exec(blockText);
    if (!labelMatch) continue;
    const afterLabel = blockText
      .slice((labelMatch.index ?? 0) + labelMatch[0].length)
      .replace(/^\s*(?:\([^)\n]*\)\s*)?[:\-—]*\s*/, '')
      .trim();
    if (afterLabel.length < 15) continue;

    const namesCapturedScene = capturedSlugs.some((slug) =>
      new RegExp(`(?<![a-z0-9_-])${escapeRegExp(slug)}(?![a-z0-9_-])`, 'i').test(blockText),
    );
    const namesCapturedViewport =
      (hasDesktop && /\bdesktop\b/i.test(afterLabel)) ||
      (hasMobile && /\bmobile\b/i.test(afterLabel));

    if (namesCapturedScene || namesCapturedViewport) {
      return true;
    }
  }

  return false;
}

function findRule9ExemptionInAst(tokens) {
  const headingExemptionRe = /Hard\s+Rule\s+9[^\n]*\b(?:Exemption|exempt)\b/i;
  const inlineExemptionRe =
    /^Hard\s+Rule\s+9[^\n:]*\b(?:Exemption|exempt)\b[^\n:]*:\s*([\s\S]*)$/i;

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok.type === 'heading_open' && /^h[234]$/.test(tok.tag) && tokens[i + 1]?.type === 'inline') {
      const headingText = getInlineVisibleText(tokens[i + 1], { includeCode: true }).trim();
      if (headingExemptionRe.test(headingText)) {
        const parts = [];
        for (let j = i + 3; j < tokens.length; j++) {
          const next = tokens[j];
          if (next.type === 'heading_open' && /^h[1234]$/.test(next.tag)) break;
          if (next.type === 'inline') {
            const visible = getInlineVisibleText(next, { includeCode: true }).trim();
            if (visible) parts.push(visible);
          }
        }
        return { found: true, rationale: parts.join(' ').trim() };
      }
    }

    if (tok.type === 'blockquote_open' || tok.type === 'paragraph_open') {
      const closeType = tok.type === 'blockquote_open' ? 'blockquote_close' : 'paragraph_close';
      const parts = [];
      let endIdx = i;
      for (let j = i + 1; j < tokens.length; j++) {
        if (tokens[j].type === closeType) {
          endIdx = j;
          break;
        }
        if (tokens[j].type === 'inline') {
          const visible = getInlineVisibleText(tokens[j], { includeCode: true }).trim();
          if (visible) parts.push(visible);
        }
      }
      const blockText = parts.join(' ').trim();
      const m = inlineExemptionRe.exec(blockText);
      if (m) {
        return { found: true, rationale: (m[1] ?? '').trim() };
      }
      i = endIdx;
    }
  }

  return { found: false, rationale: '' };
}

function extractEvidenceImageUrl(cellText, prNumber, headOid, expectedKind) {
  const imgMatch = /<img\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/i.exec(cellText);
  if (!imgMatch) {
    return { ok: false, rule: 'pr-missing-evidence-img', reason: `Missing <img> tag in ${expectedKind} cell.` };
  }
  const src = imgMatch[1].trim();
  const urlRe = /^https:\/\/raw\.githubusercontent\.com\/lance-r17\/neuet-agent-studio\/ui-evidence\/pr-(\d+)\/([0-9a-f]{7,40})\/(before|after)\/([a-zA-Z0-9_.-]+\.png)$/i;
  const m = urlRe.exec(src);
  if (!m) {
    return {
      ok: false,
      rule: 'pr-invalid-visual-evidence-url',
      reason: `Invalid ${expectedKind} image URL "${src}" (must point to lance-r17/neuet-agent-studio ui-evidence/pr-${prNumber}/<sha>/${expectedKind}/*.png).`,
    };
  }
  if (Number(m[1]) !== Number(prNumber)) {
    return {
      ok: false,
      rule: 'pr-invalid-visual-evidence-url',
      reason: `${expectedKind} image URL targets PR #${m[1]} instead of PR #${prNumber}.`,
    };
  }
  if (m[3].toLowerCase() !== expectedKind) {
    return {
      ok: false,
      rule: 'pr-invalid-visual-evidence-url',
      reason: `${expectedKind} cell image URL must reference /${expectedKind}/ directory, got /${m[3]}/.`,
    };
  }
  const urlSha = m[2].toLowerCase();
  const expectedShort7 = headOid.slice(0, 7);
  const shaOk =
    urlSha.length === 40
      ? urlSha === headOid
      : urlSha.length === 7 && urlSha === expectedShort7;
  if (!shaOk) {
    return {
      ok: false,
      rule: 'pr-stale-visual-evidence-url',
      reason: `${expectedKind} image URL SHA "${urlSha}" does not match PR headRefOid "${headOid}".`,
    };
  }
  return { ok: true, url: src, fileName: m[4] };
}

/**
 * Verifies PR Visual Evidence SHA + table or explicit zero-render-delta Hard Rule 9 Exemption.
 * @param {{
 *   number: number;
 *   headRefOid: string;
 *   headRefName?: string;
 *   state?: string;
 *   body?: string;
 *   files?: Array<{ path: string } | string>;
 * }} prData
 */
export function verifyPrEvidence(prData) {
  const errors = [];
  if (!prData || typeof prData !== 'object') {
    errors.push(makeIssue('pr', 1, 'prData', 'pr-unverified', 'Missing PR payload.'));
    return { ok: false, mode: 'unverified', renderFiles: [], errors };
  }

  const headOid = String(prData.headRefOid ?? '').toLowerCase();
  if (!/^[0-9a-f]{40}$/.test(headOid)) {
    errors.push(makeIssue('pr', 1, 'headRefOid', 'pr-invalid-head', `Invalid headRefOid: ${headOid}`));
  }

  const filePaths = Array.isArray(prData.files)
    ? prData.files.map((f) => (typeof f === 'string' ? f : f?.path)).filter(Boolean)
    : [];
  const renderFiles = filePaths.filter(isRenderAffectingPath);
  const tokens = MD.parse(String(prData.body ?? '').replace(/\r\n/g, '\n'), {});
  const requiredCanonicalScenes = getRequiredCanonicalEvidenceScenes(prData.number);
  const requiredCanonicalSceneSet = new Set(requiredCanonicalScenes);

  const headingRe = /^Visual Evidence\s+\(`[^`]+`\s+@\s+`([0-9a-f]{7,40})`\s*->\s*`HEAD`\s+@\s+`([0-9a-f]{7,40})`(?:,\s*[^)\n]+)?\)\s*$/i;
  const evidenceMatches = [];
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok.type === 'heading_open' && tok.tag === 'h3' && tokens[i + 1]?.type === 'inline') {
      const text = getInlineVisibleText(tokens[i + 1], {
        includeCode: true,
        preserveRawBackticks: true,
      }).trim();
      const m = headingRe.exec(text);
      if (m) {
        evidenceMatches.push({ tokenIndex: i, recordedHeadSha: m[2].toLowerCase() });
      }
    }
  }

  if (renderFiles.length > 0) {
    if (evidenceMatches.length === 0) {
      errors.push(
        makeIssue(
          `pr#${prData.number}`,
          1,
          'body',
          'pr-missing-visual-evidence',
          `PR modifies render-affecting paths (${renderFiles.join(', ')}) and lacks a "### Visual Evidence (\`...\` -> \`HEAD\` @ \`<sha>\`)" heading.`,
        ),
      );
      return { ok: false, mode: 'ui-evidence-required', renderFiles, errors };
    }
    if (evidenceMatches.length > 1) {
      errors.push(
        makeIssue(
          `pr#${prData.number}`,
          1,
          'body',
          'pr-duplicate-visual-evidence',
          `PR body contains ${evidenceMatches.length} Visual Evidence headings; expected exactly 1.`,
        ),
      );
    }

    const chosen = evidenceMatches[0];
    const recordedHeadSha = chosen.recordedHeadSha;
    const expectedShort7 = headOid.slice(0, 7);
    const shaMatches =
      recordedHeadSha.length === 40
        ? recordedHeadSha === headOid
        : recordedHeadSha.length === 7 && recordedHeadSha === expectedShort7;

    if (!shaMatches) {
      errors.push(
        makeIssue(
          `pr#${prData.number}`,
          1,
          'visual-evidence-sha',
          'pr-stale-visual-evidence',
          `Visual Evidence HEAD SHA "${recordedHeadSha}" does not match PR headRefOid "${headOid}" (or exact 7-hex prefix "${expectedShort7}").`,
        ),
      );
    }

    let table = null;
    for (let i = chosen.tokenIndex + 3; i < tokens.length; i++) {
      if (tokens[i].type === 'heading_open') break;
      if (tokens[i].type === 'table_open') {
        table = extractAstTable(tokens, i);
        break;
      }
    }

    const headerOk =
      table &&
      table.headers.length === 5 &&
      /^Scene$/i.test(table.headers[0]) &&
      /^Viewport$/i.test(table.headers[1]) &&
      /^Before\b/i.test(table.headers[2]) &&
      /^After\b/i.test(table.headers[3]) &&
      /^Pixel\s+Diff\s*%$/i.test(table.headers[4]);

    if (table && !headerOk) {
      errors.push(
        makeIssue(
          `pr#${prData.number}`,
          1,
          'visual-evidence-table',
          'pr-invalid-visual-evidence-columns',
          'Visual Evidence table header must have all 5 columns: Scene | Viewport | Before | After | Pixel Diff %.',
        ),
      );
    }

    let validRowCount = 0;
    let hasDesktop1440 = false;
    let hasMobile390 = false;
    const seenRowKeys = new Set();
    const canonicalDesktopSeen = new Set();
    const canonicalMobileSeen = new Set();
    const validRows = [];

    if (!table || !headerOk || table.rows.length === 0) {
      errors.push(
        makeIssue(
          `pr#${prData.number}`,
          1,
          'visual-evidence-table',
          'pr-empty-visual-evidence-table',
          'Visual Evidence heading must be followed by a valid 5-column Before | After | Pixel Diff % Markdown table.',
        ),
      );
    } else {
      for (const row of table.rows) {
        if (row.length !== 5) {
          errors.push(
            makeIssue(
              `pr#${prData.number}`,
              1,
              'visual-evidence-table',
              'pr-invalid-visual-evidence-columns',
              `Visual Evidence data row must have 5 cells, got ${row.length}.`,
            ),
          );
          continue;
        }

        const sceneName = row[0].text.trim();
        const sceneSlug = sceneName.toLowerCase();
        const viewportText = row[1].text.trim();
        const beforeCell = row[2].rawHtml;
        const afterCell = row[3].rawHtml;
        const diffCell = row[4].text.trim();

        let rowValid = true;
        if (!sceneName) {
          rowValid = false;
          errors.push(makeIssue(`pr#${prData.number}`, 1, 'visual-evidence-scene', 'pr-invalid-visual-evidence-row', 'Visual Evidence row has empty Scene cell.'));
        }

        const viewportValid = /^(?:(?:Desktop|Mobile)\s*\(\d+x\d+(?:,\s*[^)]+)?\)|\d+x\d+)$/i.test(viewportText);
        const isCanonicalDesktop = /^(?:Desktop\s*\(\s*1440x900\s*\)|1440x900)$/i.test(viewportText);
        const isCanonicalMobile = /^(?:Mobile\s*\(\s*390x844\s*\)|390x844)$/i.test(viewportText);
        const isDesktopKind = /^Desktop\b/i.test(viewportText) || isCanonicalDesktop;
        const isMobileKind = /^Mobile\b/i.test(viewportText) || isCanonicalMobile;

        if (!viewportValid) {
          rowValid = false;
          errors.push(
            makeIssue(
              `pr#${prData.number}`,
              1,
              'visual-evidence-viewport',
              'pr-invalid-visual-evidence-row',
              `Invalid Viewport cell "${viewportText}" (expected Desktop (1440x900) / Mobile (390x844) / <W>x<H>).`,
            ),
          );
        }

        if (sceneName && viewportValid) {
          const normalizedViewport = isCanonicalDesktop
            ? 'desktop (1440x900)'
            : isCanonicalMobile
              ? 'mobile (390x844)'
              : viewportText.toLowerCase().replace(/\s+/g, ' ');
          const rowKey = `${sceneSlug}::${normalizedViewport}`;
          if (seenRowKeys.has(rowKey)) {
            rowValid = false;
            errors.push(
              makeIssue(
                `pr#${prData.number}`,
                1,
                'visual-evidence-table',
                'pr-duplicate-visual-evidence-row',
                `Duplicate Visual Evidence row for (${sceneName}, ${viewportText}).`,
              ),
            );
          } else {
            seenRowKeys.add(rowKey);
          }
        }

        const beforeImg = extractEvidenceImageUrl(beforeCell, prData.number, headOid, 'before');
        if (!beforeImg.ok) {
          rowValid = false;
          errors.push(makeIssue(`pr#${prData.number}`, 1, 'visual-evidence-before', beforeImg.rule, beforeImg.reason));
        }

        const afterImg = extractEvidenceImageUrl(afterCell, prData.number, headOid, 'after');
        if (!afterImg.ok) {
          rowValid = false;
          errors.push(makeIssue(`pr#${prData.number}`, 1, 'visual-evidence-after', afterImg.rule, afterImg.reason));
        }

        if (beforeImg.ok && afterImg.ok) {
          if (beforeImg.url === afterImg.url) {
            rowValid = false;
            errors.push(
              makeIssue(
                `pr#${prData.number}`,
                1,
                'visual-evidence-table',
                'pr-invalid-visual-evidence-row',
                'Before and After cells must reference distinct image URLs.',
              ),
            );
          }
          if (beforeImg.fileName.toLowerCase() !== afterImg.fileName.toLowerCase()) {
            rowValid = false;
            errors.push(
              makeIssue(
                `pr#${prData.number}`,
                1,
                'visual-evidence-table',
                'pr-mismatched-visual-evidence-filename',
                `Before filename "${beforeImg.fileName}" does not match After filename "${afterImg.fileName}" for (${sceneName || '<empty>'}, ${viewportText}).`,
              ),
            );
          }
        }

        if (sceneName && viewportValid) {
          const viewportInfo = {
            isCanonicalDesktop,
            isCanonicalMobile,
            isDesktopKind,
            isMobileKind,
          };
          if (beforeImg.ok && !matchesExpectedEvidenceFilename(beforeImg.fileName, sceneSlug, viewportInfo)) {
            rowValid = false;
            errors.push(
              makeIssue(
                `pr#${prData.number}`,
                1,
                'visual-evidence-before',
                'pr-mismatched-visual-evidence-filename',
                `Before image "${beforeImg.fileName}" does not match Scene "${sceneName}" and Viewport "${viewportText}".`,
              ),
            );
          }
          if (
            afterImg.ok &&
            (!beforeImg.ok || afterImg.fileName.toLowerCase() !== beforeImg.fileName.toLowerCase()) &&
            !matchesExpectedEvidenceFilename(afterImg.fileName, sceneSlug, viewportInfo)
          ) {
            rowValid = false;
            errors.push(
              makeIssue(
                `pr#${prData.number}`,
                1,
                'visual-evidence-after',
                'pr-mismatched-visual-evidence-filename',
                `After image "${afterImg.fileName}" does not match Scene "${sceneName}" and Viewport "${viewportText}".`,
              ),
            );
          }
        }

        let diffValue = Number.NaN;
        if (!/^\d+(?:\.\d+)?%$/.test(diffCell)) {
          rowValid = false;
          errors.push(
            makeIssue(
              `pr#${prData.number}`,
              1,
              'visual-evidence-diff',
              'pr-invalid-visual-evidence-diff',
              `Invalid Pixel Diff % cell "${diffCell}" (expected numeric percentage like 0.00%).`,
            ),
          );
        } else {
          diffValue = Number.parseFloat(diffCell.replace(/%\s*$/, ''));
        }

        if (rowValid) {
          validRowCount += 1;
          if (isCanonicalDesktop) {
            hasDesktop1440 = true;
            if (requiredCanonicalSceneSet.has(sceneSlug)) {
              canonicalDesktopSeen.add(sceneSlug);
            }
          }
          if (isCanonicalMobile) {
            hasMobile390 = true;
            if (requiredCanonicalSceneSet.has(sceneSlug)) {
              canonicalMobileSeen.add(sceneSlug);
            }
          }
          validRows.push({
            sceneName,
            sceneSlug,
            viewportText,
            isCanonicalDesktop,
            isCanonicalMobile,
            isDesktopKind,
            isMobileKind,
            diffValue,
          });
        }
      }

      if (validRowCount < 8 || !hasDesktop1440 || !hasMobile390) {
        errors.push(
          makeIssue(
            `pr#${prData.number}`,
            1,
            'visual-evidence-coverage',
            'pr-incomplete-visual-evidence-coverage',
            `Visual Evidence matrix requires >= 8 valid rows covering both Desktop (1440x900) and Mobile (390x844) (got ${validRowCount} valid rows, desktop1440=${hasDesktop1440}, mobile390=${hasMobile390}).`,
          ),
        );
      }

      const missingCanonicalPairs = [];
      for (const scene of requiredCanonicalScenes) {
        if (!canonicalDesktopSeen.has(scene)) {
          missingCanonicalPairs.push(`(${scene}, Desktop (1440x900))`);
        }
        if (!canonicalMobileSeen.has(scene)) {
          missingCanonicalPairs.push(`(${scene}, Mobile (390x844))`);
        }
      }
      if (missingCanonicalPairs.length > 0) {
        errors.push(
          makeIssue(
            `pr#${prData.number}`,
            1,
            'visual-evidence-canonical-scenes',
            'pr-missing-canonical-evidence-scenes',
            `Visual Evidence matrix must include all 4 canonical scenes (${requiredCanonicalScenes.join(', ')}) on both Desktop (1440x900) and Mobile (390x844); missing ${missingCanonicalPairs.join(', ')}.`,
          ),
        );
      }

      const hasUnchangedControlRow = validRows.some(
        (r) => Number.isFinite(r.diffValue) && r.diffValue <= 0.05,
      );
      if (
        validRowCount > 0 &&
        !hasUnchangedControlRow &&
        !hasExplicitControlNoteInAst(tokens, validRows)
      ) {
        errors.push(
          makeIssue(
            `pr#${prData.number}`,
            1,
            'visual-evidence-control',
            'pr-missing-visual-evidence-control',
            'Visual Evidence requires >= 1 captured row with Pixel Diff <= 0.05% OR an explicit Control Note naming a captured scene or viewport with rationale.',
          ),
        );
      }
    }

    return {
      ok: errors.length === 0,
      mode: 'ui-evidence-required',
      renderFiles,
      recordedHeadSha,
      errors,
    };
  }

  const exemption = findRule9ExemptionInAst(tokens);
  if (!exemption.found) {
    errors.push(
      makeIssue(
        `pr#${prData.number}`,
        1,
        'body',
        'pr-missing-rule9-exemption',
        'Zero-render-delta PR must document an explicit labeled Hard Rule 9 Visual-Evidence Exemption section.',
      ),
    );
    return { ok: false, mode: 'rule9-exemption', renderFiles, errors };
  }

  if (exemption.rationale.length < 15) {
    errors.push(
      makeIssue(
        `pr#${prData.number}`,
        1,
        'body',
        'pr-empty-rule9-exemption',
        'Hard Rule 9 Exemption section must include a concrete zero-render-delta rationale.',
      ),
    );
  }

  return {
    ok: errors.length === 0,
    mode: 'rule9-exemption',
    renderFiles,
    errors,
  };
}
