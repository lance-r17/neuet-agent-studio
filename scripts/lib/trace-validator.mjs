import fs from 'node:fs';
import path from 'node:path';
import { loadGlossaryMatcher, makeIssue, sha256Hex } from './factory-check-support.mjs';
import { validateLegacyBaselineRow, validateStrictCanonicalTraceRow } from './trace-event-row.mjs';
import { FROZEN_TRACE_MANIFEST } from './trace-manifest.mjs';

/**
 * Validates `docs/factory/traces/issue-*.jsonl` against the frozen historical manifest and strict canonical contract.
 * @param {string} repoRoot
 * @param {import('./glossary-guard.mjs').GlossaryMatcher} [glossaryMatcher]
 */
export function validateFactoryTraces(repoRoot, glossaryMatcher = loadGlossaryMatcher(repoRoot)) {
  const errors = [];
  const tracesDir = path.join(repoRoot, 'docs/factory/traces');
  const manifestMap = new Map(FROZEN_TRACE_MANIFEST.map((entry) => [entry.path, entry]));

  if (!fs.existsSync(tracesDir)) {
    errors.push(makeIssue('docs/factory/traces', 1, 'directory', 'trace-dir-missing', 'Missing docs/factory/traces directory.'));
    return { errors, checkedFiles: 0, frozenRows: 0, strictRows: 0 };
  }

  for (const entry of FROZEN_TRACE_MANIFEST) {
    const abs = path.join(repoRoot, entry.path);
    if (!fs.existsSync(abs)) {
      errors.push(makeIssue(entry.path, 1, 'file', 'trace-manifest-missing', `Frozen historical trace missing: ${entry.path}`));
    }
  }

  const traceFiles = fs
    .readdirSync(tracesDir)
    .filter((name) => /^issue-\d+\.jsonl$/.test(name))
    .sort();

  let frozenRows = 0;
  let strictRows = 0;

  for (const fileName of traceFiles) {
    const relPath = `docs/factory/traces/${fileName}`;
    const absPath = path.join(tracesDir, fileName);
    const issueNum = Number(/^issue-(\d+)\.jsonl$/.exec(fileName)[1]);
    const buf = fs.readFileSync(absPath);

    if (buf.includes(0x0d)) {
      errors.push(makeIssue(relPath, 1, 'encoding', 'trace-crlf-forbidden', 'CRLF line endings are forbidden in JSONL traces (use LF).'));
    }

    const manifestEntry = manifestMap.get(relPath);
    if (manifestEntry) {
      let prefixOk = true;
      if (buf.length < manifestEntry.bytes) {
        prefixOk = false;
        errors.push(
          makeIssue(
            relPath,
            1,
            'prefix',
            'trace-manifest-prefix-drift',
            `Frozen prefix truncated: expected at least ${manifestEntry.bytes} bytes, got ${buf.length}.`,
          ),
        );
      } else {
        const prefixBuf = buf.subarray(0, manifestEntry.bytes);
        const actualSha = sha256Hex(prefixBuf);
        if (actualSha !== manifestEntry.sha256) {
          prefixOk = false;
          errors.push(
            makeIssue(
              relPath,
              1,
              'prefix',
              'trace-manifest-prefix-drift',
              `Frozen historical prefix SHA-256 mismatch (expected ${manifestEntry.sha256}, got ${actualSha}). Historical rows are immutable; append new canonical rows only.`,
            ),
          );
        }
        if (prefixBuf[prefixBuf.length - 1] !== 0x0a) {
          prefixOk = false;
          errors.push(
            makeIssue(relPath, manifestEntry.lines, 'prefix', 'trace-manifest-prefix-drift', 'Frozen prefix must end with LF newline.'),
          );
        }
        const prefixLines = prefixBuf.toString('utf8').slice(0, -1).split('\n');
        if (prefixLines.length !== manifestEntry.lines) {
          prefixOk = false;
          errors.push(
            makeIssue(
              relPath,
              1,
              'prefix',
              'trace-manifest-prefix-drift',
              `Expected ${manifestEntry.lines} frozen prefix lines, got ${prefixLines.length}.`,
            ),
          );
        }
        for (let i = 0; i < prefixLines.length; i++) {
          const lineNumber = i + 1;
          const lineText = prefixLines[i];
          if (!lineText.trim()) {
            errors.push(makeIssue(relPath, lineNumber, 'line', 'trace-blank-line', 'Blank lines are forbidden in JSONL traces.'));
            continue;
          }
          try {
            const parsed = JSON.parse(lineText);
            validateLegacyBaselineRow(relPath, lineNumber, parsed, issueNum, errors);
            if (prefixOk) frozenRows += 1;
          } catch (err) {
            errors.push(makeIssue(relPath, lineNumber, 'json', 'trace-invalid-json', `Malformed JSON: ${err.message}`));
          }
        }
      }

      if (buf.length > manifestEntry.bytes) {
        const suffixBuf = buf.subarray(manifestEntry.bytes);
        if (suffixBuf[suffixBuf.length - 1] !== 0x0a) {
          errors.push(
            makeIssue(relPath, manifestEntry.lines + 1, 'suffix', 'trace-trailing-newline', 'Appended trace suffix must end with a single LF newline.'),
          );
        }
        const suffixStr = suffixBuf.toString('utf8');
        const suffixLines = suffixStr.endsWith('\n') ? suffixStr.slice(0, -1).split('\n') : suffixStr.split('\n');
        for (let i = 0; i < suffixLines.length; i++) {
          const lineNumber = manifestEntry.lines + i + 1;
          const lineText = suffixLines[i];
          if (!lineText.trim()) {
            errors.push(makeIssue(relPath, lineNumber, 'line', 'trace-blank-line', 'Blank lines are forbidden in appended JSONL trace rows.'));
            continue;
          }
          try {
            const parsed = JSON.parse(lineText);
            validateStrictCanonicalTraceRow(relPath, lineNumber, parsed, issueNum, glossaryMatcher, errors);
            strictRows += 1;
          } catch (err) {
            errors.push(makeIssue(relPath, lineNumber, 'json', 'trace-invalid-json', `Malformed JSON: ${err.message}`));
          }
        }
      }
    } else {
      if (buf.length === 0) {
        errors.push(makeIssue(relPath, 1, 'file', 'trace-empty', 'Trace file must contain at least one JSONL event.'));
        continue;
      }
      if (buf[buf.length - 1] !== 0x0a) {
        errors.push(makeIssue(relPath, 1, 'encoding', 'trace-trailing-newline', 'Trace file must end with LF newline.'));
      }
      const rawText = buf.toString('utf8');
      const lines = rawText.endsWith('\n') ? rawText.slice(0, -1).split('\n') : rawText.split('\n');
      for (let i = 0; i < lines.length; i++) {
        const lineNumber = i + 1;
        const lineText = lines[i];
        if (!lineText.trim()) {
          errors.push(makeIssue(relPath, lineNumber, 'line', 'trace-blank-line', 'Blank lines are forbidden in JSONL traces.'));
          continue;
        }
        try {
          const parsed = JSON.parse(lineText);
          validateStrictCanonicalTraceRow(relPath, lineNumber, parsed, issueNum, glossaryMatcher, errors);
          strictRows += 1;
        } catch (err) {
          errors.push(makeIssue(relPath, lineNumber, 'json', 'trace-invalid-json', `Malformed JSON: ${err.message}`));
        }
      }
    }
  }

  return { errors, checkedFiles: traceFiles.length, frozenRows, strictRows };
}
