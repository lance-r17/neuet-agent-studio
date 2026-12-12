#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(SCRIPT_DIR, '..');
const WORKSPACE_ROOTS = ['apps', 'packages'];
const SKIP_DIR_NAMES = new Set(['dist', 'node_modules', '.git']);

/**
 * Strict Zero-Emoji & Banned Dingbat/Symbol Gate:
 * - Pictographs: U+1F000-U+1FAFF
 * - Misc Symbols & Dingbats: U+2600-U+27BF
 * - Misc Symbols & Arrows: U+2B00-U+2BFF
 * - Variation Selector-16 & ZWJ: U+FE0F, U+200D
 * - Explicit legacy UI glyphs: ✓✕✦●○☀☕⚠⚡←→↻⏰🔄
 */
export const ZERO_EMOJI_VIOLATION_RE = new RegExp(
  [
    '[\\u{1F000}-\\u{1FAFF}]',
    '[\\u2600-\\u27BF]',
    '[\\u2B00-\\u2BFF]',
    '[\\uFE0F\\u200D]',
    '[\\u2713\\u2715\\u2726\\u25CF\\u25CB\\u2600\\u2615\\u26A0\\u26A1\\u2190\\u2192\\u21BB\\u23F0\\u{1F504}]',
  ].join('|'),
  'gu',
);

export function isTestSourcePath(relPath) {
  const normalized = relPath.split(path.sep).join('/');
  return (
    normalized.includes('/__tests__/') ||
    normalized.endsWith('.test.ts') ||
    normalized.endsWith('.test.tsx') ||
    normalized.endsWith('.spec.ts') ||
    normalized.endsWith('.spec.tsx')
  );
}

export function collectNonTestSourceFiles(dir = REPO_ROOT, rootDir = REPO_ROOT) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory() && SKIP_DIR_NAMES.has(entry.name)) continue;
    const absPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectNonTestSourceFiles(absPath, rootDir));
      continue;
    }
    if (!/\.(ts|tsx)$/.test(entry.name)) continue;
    const relPath = path.relative(rootDir, absPath).split(path.sep).join('/');
    if (!isTestSourcePath(relPath)) {
      results.push({ absPath, relPath });
    }
  }
  return results.sort((a, b) => a.relPath.localeCompare(b.relPath));
}

export function scanZeroEmojiViolations(rootDir = REPO_ROOT) {
  const scanRoots = WORKSPACE_ROOTS
    .map((segment) => path.join(rootDir, segment))
    .filter((candidate) => fs.existsSync(candidate));
  const legacySrcDir = path.join(rootDir, 'src');
  if (fs.existsSync(legacySrcDir)) {
    scanRoots.push(legacySrcDir);
  }

  const files = scanRoots
    .flatMap((scanDir) => collectNonTestSourceFiles(scanDir, rootDir))
    .sort((a, b) => a.relPath.localeCompare(b.relPath));

  if (files.length === 0) {
    throw new Error(
      `Zero-Emoji Gate FAILED: scanned 0 non-test source files under ${rootDir}.`,
    );
  }

  const violations = [];

  for (const { absPath, relPath } of files) {
    const content = fs.readFileSync(absPath, 'utf8');
    const lines = content.split('\n');
    for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
      const line = lines[lineIdx];
      ZERO_EMOJI_VIOLATION_RE.lastIndex = 0;
      for (const match of line.matchAll(ZERO_EMOJI_VIOLATION_RE)) {
        const glyph = match[0];
        const cp = glyph.codePointAt(0);
        const hex = `U+${cp.toString(16).toUpperCase().padStart(4, '0')}`;
        violations.push({
          file: relPath,
          line: lineIdx + 1,
          col: (match.index ?? 0) + 1,
          codepoint: hex,
          glyph,
          snippet: line.trim(),
        });
      }
    }
  }

  return { scannedFiles: files.length, violations };
}

const isDirectCli =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectCli) {
  const { scannedFiles, violations } = scanZeroEmojiViolations();
  if (violations.length > 0) {
    console.error(
      `Zero-Emoji Gate FAILED: ${violations.length} violation(s) across ${scannedFiles} non-test source files:`,
    );
    for (const v of violations) {
      console.error(`  ${v.file}:${v.line}:${v.col} [${v.codepoint} "${v.glyph}"] ${v.snippet}`);
    }
    process.exit(1);
  }
  console.log(`Zero-Emoji Gate PASSED: 0 violations across ${scannedFiles} non-test source files.`);
}
