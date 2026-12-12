import fs from 'node:fs';
import path from 'node:path';
import {
  REPO_ROOT,
  isValidIsoUtcTimestamp,
  loadGlossaryMatcher,
  makeIssue,
} from './factory-check-support.mjs';
import {
  checkTemplateHeading,
  parseTemplateAst,
  validateActiveFactoryDocs,
} from './factory-markdown.mjs';
import { validateRepoModuleLoc } from './module-loc-ratchet.mjs';
import {
  SIM_ALLOWED_KEYS,
  SIM_ID_RE,
  SIM_LEDGER_PROSE_EXCEPTIONS,
  SIM_REQUIRED_STRINGS,
  VALID_SIM_STATUS_SET,
  collectStrictTraceStringsAndKeys,
} from './trace-contract.mjs';
import { validateStrictCanonicalTraceRow } from './trace-event-row.mjs';
import { validateFactoryTraces } from './trace-validator.mjs';

/**
 * Validates `docs/factory/sim-ledger.jsonl`.
 * @param {string} repoRoot
 * @param {import('./glossary-guard.mjs').GlossaryMatcher} [glossaryMatcher]
 */
export function validateSimLedger(repoRoot, glossaryMatcher = loadGlossaryMatcher(repoRoot)) {
  const errors = [];
  const relPath = 'docs/factory/sim-ledger.jsonl';
  const absPath = path.join(repoRoot, relPath);

  if (!fs.existsSync(absPath)) {
    errors.push(makeIssue(relPath, 1, 'file', 'sim-ledger-missing', 'Missing docs/factory/sim-ledger.jsonl.'));
    return { errors, entryCount: 0 };
  }

  const buf = fs.readFileSync(absPath);
  if (buf.includes(0x0d)) {
    errors.push(makeIssue(relPath, 1, 'encoding', 'sim-ledger-crlf', 'CRLF line endings are forbidden in sim-ledger.jsonl.'));
  }
  if (buf.length === 0) {
    errors.push(makeIssue(relPath, 1, 'file', 'sim-ledger-empty', 'sim-ledger.jsonl must not be empty.'));
    return { errors, entryCount: 0 };
  }
  if (buf[buf.length - 1] !== 0x0a) {
    errors.push(makeIssue(relPath, 1, 'encoding', 'sim-ledger-trailing-newline', 'sim-ledger.jsonl must end with LF newline.'));
  }

  const text = buf.toString('utf8');
  const lines = text.endsWith('\n') ? text.slice(0, -1).split('\n') : text.split('\n');
  const seenIds = new Set();
  let entryCount = 0;

  for (let i = 0; i < lines.length; i++) {
    const lineNumber = i + 1;
    const rawLine = lines[i];
    if (!rawLine.trim()) {
      errors.push(makeIssue(relPath, lineNumber, 'line', 'sim-ledger-blank-line', 'Blank lines are forbidden in sim-ledger.jsonl.'));
      continue;
    }

    let obj;
    try {
      obj = JSON.parse(rawLine);
    } catch (err) {
      errors.push(makeIssue(relPath, lineNumber, 'json', 'sim-ledger-invalid-json', `Malformed JSON: ${err.message}`));
      continue;
    }

    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
      errors.push(makeIssue(relPath, lineNumber, 'row', 'sim-ledger-json-object', 'Ledger row must be a JSON object.'));
      continue;
    }

    for (const key of Object.keys(obj)) {
      if (!SIM_ALLOWED_KEYS.has(key)) {
        errors.push(makeIssue(relPath, lineNumber, key, 'sim-ledger-unknown-field', `Unknown sim-ledger field "${key}".`));
      }
    }

    if (typeof obj.id !== 'string' || !SIM_ID_RE.test(obj.id)) {
      errors.push(makeIssue(relPath, lineNumber, 'id', 'sim-ledger-invalid-id', `Invalid SIM id "${String(obj.id)}" (expected SIM-NNNN).`));
    } else if (seenIds.has(obj.id)) {
      errors.push(makeIssue(relPath, lineNumber, 'id', 'sim-ledger-duplicate-id', `Duplicate SIM id "${obj.id}".`));
    } else {
      seenIds.add(obj.id);
    }

    if (!isValidIsoUtcTimestamp(obj.ts)) {
      errors.push(makeIssue(relPath, lineNumber, 'ts', 'sim-ledger-invalid-ts', `Invalid ISO UTC ts: ${String(obj.ts)}`));
    }

    for (const field of SIM_REQUIRED_STRINGS) {
      if (typeof obj[field] !== 'string' || !obj[field].trim()) {
        errors.push(makeIssue(relPath, lineNumber, field, 'sim-ledger-missing-field', `Field "${field}" must be a non-empty string.`));
      }
    }

    if (!VALID_SIM_STATUS_SET.has(obj.status)) {
      errors.push(
        makeIssue(relPath, lineNumber, 'status', 'sim-ledger-invalid-status', `Invalid status "${String(obj.status)}" (expected accepted|superseded|rejected).`),
      );
    }

    for (const { field, text: fieldText } of collectStrictTraceStringsAndKeys(obj)) {
      const leaks = glossaryMatcher.findMatches(fieldText, {
        context: `${relPath}:${lineNumber}:${field}`,
        exceptions: SIM_LEDGER_PROSE_EXCEPTIONS,
      });
      for (const leak of leaks) {
        errors.push(
          makeIssue(
            relPath,
            lineNumber,
            field,
            'glossary-avoid-leak',
            `Forbidden glossary synonym "${leak.match}" (use "${leak.owner}" instead).`,
          ),
        );
      }
    }

    entryCount += 1;
  }

  if (entryCount === 0 && !errors.some((e) => e.rule === 'sim-ledger-empty')) {
    errors.push(
      makeIssue(
        relPath,
        1,
        'file',
        'sim-ledger-empty',
        'sim-ledger.jsonl must contain at least one valid SIM record.',
      ),
    );
  }

  return { errors, entryCount };
}

function validateJsonlFencedBlocks(relPath, jsonlBlocks, glossaryMatcher, errors) {
  for (const block of jsonlBlocks) {
    const lines = block.text.split('\n');
    const nonBlankEntries = [];
    for (let i = 0; i < lines.length; i++) {
      const raw = lines[i].trim();
      if (!raw) continue;
      nonBlankEntries.push({ raw, lineNumber: block.startLine + i });
    }
    if (nonBlankEntries.length === 0) {
      errors.push(
        makeIssue(
          relPath,
          block.startLine,
          'jsonl',
          'schema-empty-jsonl-example',
          'Embedded jsonl example block must contain at least one non-blank canonical trace row.',
        ),
      );
      continue;
    }
    for (const { raw, lineNumber } of nonBlankEntries) {
      try {
        const obj = JSON.parse(raw);
        validateStrictCanonicalTraceRow(relPath, lineNumber, obj, null, glossaryMatcher, errors);
      } catch (err) {
        errors.push(
          makeIssue(
            relPath,
            lineNumber,
            'jsonl',
            'schema-trace-example-json',
            `Invalid JSONL example: ${err.message}`,
          ),
        );
      }
    }
  }
}

/**
 * Validates `dossier.template.md` and `field-report.template.md` section headers and embedded JSONL examples.
 * @param {string} repoRoot
 * @param {import('./glossary-guard.mjs').GlossaryMatcher} [glossaryMatcher]
 */
export function validateSchemaTemplates(repoRoot, glossaryMatcher = loadGlossaryMatcher(repoRoot)) {
  const errors = [];

  const dossierRel = 'docs/factory/schemas/dossier.template.md';
  const dossierAbs = path.join(repoRoot, dossierRel);
  if (!fs.existsSync(dossierAbs)) {
    errors.push(makeIssue(dossierRel, 1, 'file', 'schema-missing', `Missing ${dossierRel}`));
  } else {
    const dossierText = fs.readFileSync(dossierAbs, 'utf8');
    const parsed = parseTemplateAst(dossierText);

    const specParentRe = /^1\.\s+Spec Dossier/;
    const implParentRe = /^2\.\s+Implementation Dossier/;
    const auditParentRe = /^3\.\s+Audit Verdict Dossier/;

    checkTemplateHeading(dossierRel, parsed, specParentRe, 'schema-dossier-spec-section', 'Missing top-level Spec Dossier section.', null, errors);
    checkTemplateHeading(dossierRel, parsed, /^Scope & Module Seams$/, 'schema-spec-scope-heading', 'Spec Dossier must define "## Scope & Module Seams".', null, errors, specParentRe);
    checkTemplateHeading(
      dossierRel,
      parsed,
      /^Turn-0 Acceptance Checklist/,
      'schema-spec-turn0-heading',
      'Spec Dossier must define "## Turn-0 Acceptance Checklist" with Layer 1 and Layer 2.',
      null,
      errors,
      specParentRe,
    );
    checkTemplateHeading(
      dossierRel,
      parsed,
      /^Layer 1\s+[—-]\s+Executable/,
      'schema-spec-layer1-heading',
      'Spec Dossier must include "### Layer 1 — Executable" with binary C1..Ck items.',
      (sec) => /\bC1\b/.test(sec.bodyText),
      errors,
      specParentRe,
    );
    checkTemplateHeading(
      dossierRel,
      parsed,
      /^Layer 2\s+[—-]\s+Semantic/,
      'schema-spec-layer2-heading',
      'Spec Dossier must include "### Layer 2 — Semantic" with binary checklist items.',
      (sec) => sec.hasChecklistItem,
      errors,
      specParentRe,
    );

    checkTemplateHeading(dossierRel, parsed, implParentRe, 'schema-dossier-impl-section', 'Missing top-level Implementation Dossier section.', null, errors);
    checkTemplateHeading(
      dossierRel,
      parsed,
      /^Implementation Dossier\b/,
      'schema-impl-risk-metadata',
      'Implementation Dossier must include Risk Band and Blast Radius & Rollback Note fields.',
      (sec) => /\bRisk Band\s*:/.test(sec.bodyText) && /\bBlast Radius & Rollback Note\s*:/.test(sec.bodyText),
      errors,
      implParentRe,
    );
    checkTemplateHeading(dossierRel, parsed, /^Verification Evidence$/, 'schema-impl-evidence-heading', 'Implementation Dossier must define "## Verification Evidence".', null, errors, implParentRe);

    checkTemplateHeading(dossierRel, parsed, auditParentRe, 'schema-dossier-audit-section', 'Missing top-level Audit Verdict Dossier section.', null, errors);
    checkTemplateHeading(
      dossierRel,
      parsed,
      /^Audit Verdict Dossier\b/,
      'schema-audit-metadata',
      'Audit Verdict Dossier must include Verdict, Audit Engine, Risk Band, and Blast Radius & Rollback Note fields.',
      (sec) =>
        /\bVerdict\s*:/.test(sec.bodyText) &&
        /\bAudit Engine\s*:/.test(sec.bodyText) &&
        /\bRisk Band\s*:/.test(sec.bodyText) &&
        /\bBlast Radius & Rollback Note\s*:/.test(sec.bodyText),
      errors,
      auditParentRe,
    );
    checkTemplateHeading(dossierRel, parsed, /^Axis 1\s+[—-]\s+Spec Compliance/, 'schema-audit-axis1', 'Audit Verdict Dossier must include "## Axis 1 — Spec Compliance".', null, errors, auditParentRe);
    checkTemplateHeading(dossierRel, parsed, /^Axis 2\s+[—-]\s+Coding Standards/, 'schema-audit-axis2', 'Audit Verdict Dossier must include "## Axis 2 — Coding Standards".', null, errors, auditParentRe);
    checkTemplateHeading(
      dossierRel,
      parsed,
      /^Claim\s*(?:->|→)\s*Evidence\s*(?:->|→)\s*Verdict/,
      'schema-audit-claim-table',
      'Audit Verdict Dossier must include "## Claim -> Evidence -> Verdict" traceability table.',
      (sec) =>
        sec.tables.some(
          (t) =>
            t.headers.length >= 3 &&
            /^Claim$/i.test(t.headers[0]) &&
            /^Evidence\b/i.test(t.headers[1]) &&
            /^Verdict$/i.test(t.headers[2]),
        ),
      errors,
      auditParentRe,
    );
    checkTemplateHeading(
      dossierRel,
      parsed,
      /^Required Revisions/,
      'schema-audit-revisions',
      'Audit Verdict Dossier must define "## Required Revisions" documenting [REGRESSION / Δ_hurt] (priority 2) and [GAP / Δ_gap] (priority 1).',
      (sec) => /\[REGRESSION \/ Δ_hurt\]/.test(sec.bodyText) && /\[GAP \/ Δ_gap\]/.test(sec.bodyText),
      errors,
      auditParentRe,
    );

    if (parsed.jsonlBlocks.length === 0) {
      errors.push(makeIssue(dossierRel, 1, 'jsonl', 'schema-trace-example-missing', 'dossier.template.md must include an embedded jsonl trace example.'));
    } else {
      validateJsonlFencedBlocks(dossierRel, parsed.jsonlBlocks, glossaryMatcher, errors);
    }
  }

  const frRel = 'docs/factory/schemas/field-report.template.md';
  const frAbs = path.join(repoRoot, frRel);
  if (!fs.existsSync(frAbs)) {
    errors.push(makeIssue(frRel, 1, 'file', 'schema-missing', `Missing ${frRel}`));
  } else {
    const frText = fs.readFileSync(frAbs, 'utf8');
    const parsed = parseTemplateAst(frText);
    const frFrictionParentRe = /^2\.\s+Coordination & Runtime Friction Observed$/;

    checkTemplateHeading(frRel, parsed, /^1\.\s+What Worked Well$/, 'schema-fr-worked', 'Field Report template must include "## 1. What Worked Well".', null, errors);
    checkTemplateHeading(frRel, parsed, frFrictionParentRe, 'schema-fr-friction', 'Field Report template must include "## 2. Coordination & Runtime Friction Observed".', null, errors);
    checkTemplateHeading(
      frRel,
      parsed,
      /^One-Off Ticket Symptoms/,
      'schema-fr-oneoff',
      'Field Report template must separate "### One-Off Ticket Symptoms" under Section 2.',
      null,
      errors,
      frFrictionParentRe,
    );
    checkTemplateHeading(
      frRel,
      parsed,
      /^Transferable Structural Mechanisms/,
      'schema-fr-transferable',
      'Field Report template must separate "### Transferable Structural Mechanisms" under Section 2.',
      (sec) => /(?:>=|≥)\s*2/.test(sec.bodyText) && /fixture/i.test(sec.bodyText),
      errors,
      frFrictionParentRe,
    );
    checkTemplateHeading(
      frRel,
      parsed,
      /^3\.\s+RRSI Sparsity, Attribution & Superseded Rules$/,
      'schema-fr-rrsi',
      'Field Report template must include "## 3. RRSI Sparsity, Attribution & Superseded Rules".',
      (sec) =>
        /(?:<=|≤)\s*2/.test(sec.bodyText) &&
        /sim-ledger\.jsonl/.test(sec.bodyText) &&
        sec.tables.some((t) => t.headers.some((h) => /^Attribution$/i.test(h))),
      errors,
    );
    checkTemplateHeading(
      frRel,
      parsed,
      /^4\.\s+Backfill Actions into Neuet Agent Studio$/,
      'schema-fr-backfill',
      'Field Report template must include "## 4. Backfill Actions into Neuet Agent Studio".',
      (sec) => /\[iff\b/.test(sec.bodyText) && /\[pinned\]/.test(sec.bodyText) && /orca bot memory forget/.test(sec.bodyText),
      errors,
    );

    if (parsed.jsonlBlocks.length > 0) {
      validateJsonlFencedBlocks(frRel, parsed.jsonlBlocks, glossaryMatcher, errors);
    }
  }

  return { errors };
}

/**
 * Runs all repo-only Software Factory deterministic checks (traces, SIM ledger, templates, docs, and monotonic LOC ratchet).
 * @param {string} [repoRoot]
 */
export function validateFactoryRepo(repoRoot = REPO_ROOT) {
  const glossaryMatcher = loadGlossaryMatcher(repoRoot);
  const traceRes = validateFactoryTraces(repoRoot, glossaryMatcher);
  const ledgerRes = validateSimLedger(repoRoot, glossaryMatcher);
  const schemaRes = validateSchemaTemplates(repoRoot, glossaryMatcher);
  const docsRes = validateActiveFactoryDocs(repoRoot, glossaryMatcher);
  const locRes = validateRepoModuleLoc(repoRoot);

  const errors = [
    ...traceRes.errors,
    ...ledgerRes.errors,
    ...schemaRes.errors,
    ...docsRes.errors,
    ...locRes.errors,
  ];

  return {
    ok: errors.length === 0,
    errors,
    summary: {
      traceFiles: traceRes.checkedFiles,
      frozenRows: traceRes.frozenRows,
      strictRows: traceRes.strictRows,
      simLedgerEntries: ledgerRes.entryCount,
      docFilesChecked: docsRes.docFilesChecked,
      moduleLocCheckedFiles: locRes.checkedFiles,
      moduleLocOversizedFiles: locRes.oversizedFiles,
    },
  };
}
