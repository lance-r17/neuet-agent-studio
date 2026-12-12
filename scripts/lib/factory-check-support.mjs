import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import MarkdownIt from 'markdown-it';
import { createGlossaryMatcher } from './glossary-guard.mjs';

const LIB_DIR = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(LIB_DIR, '../..');
export const MD = new MarkdownIt({ html: true });

export const TARGET_REPO_SLUG = 'lance-r17/neuet-agent-studio';
export const DEPLOY_PAGES_WORKFLOW_PATH = '.github/workflows/deploy-pages.yml';
export const DEPLOY_PAGES_RUN_URL_RE =
  /^https:\/\/github\.com\/lance-r17\/neuet-agent-studio\/actions\/runs\/\d+(?:\/attempts\/\d+)?$/;
const FULL_HEX_40_RE = /^[0-9a-f]{40}$/i;
export const ALL_ZERO_40_RE = /^0{40}$/;
export const GATE2_SUMMARY_LINE =
  'Gate 2: explicit human approval required after independent Audit PASS, green checks and candidate preview';

const STRICT_ISO_UTC_RE =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?Z$/;

export function isValidIsoUtcTimestamp(ts) {
  if (typeof ts !== 'string') return false;
  const m = STRICT_ISO_UTC_RE.exec(ts);
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const hour = Number(m[4]);
  const minute = Number(m[5]);
  const second = Number(m[6]);
  const ms = m[7] ? Number(m[7].padEnd(3, '0')) : 0;
  const parsed = new Date(ts);
  if (Number.isNaN(parsed.getTime())) return false;
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() + 1 === month &&
    parsed.getUTCDate() === day &&
    parsed.getUTCHours() === hour &&
    parsed.getUTCMinutes() === minute &&
    parsed.getUTCSeconds() === second &&
    parsed.getUTCMilliseconds() === ms
  );
}

export function isValidFullSha40(sha) {
  return typeof sha === 'string' && FULL_HEX_40_RE.test(sha) && !ALL_ZERO_40_RE.test(sha);
}

export function compareCodePoint(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function sha256Hex(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

export function makeIssue(file, line, field, rule, message) {
  return { file, line, field, rule, message };
}

export function loadGlossaryMatcher(repoRoot) {
  const glossaryPath = path.join(repoRoot, 'GLOSSARY.md');
  const glossaryText = fs.readFileSync(glossaryPath, 'utf8');
  return createGlossaryMatcher(glossaryText);
}

export function defaultGitExec(repoRoot, args, options = {}) {
  try {
    const stdout = execFileSync('git', args, {
      cwd: repoRoot,
      encoding: null,
      maxBuffer: options.maxBuffer ?? 64 * 1024 * 1024,
      input: options.input,
      stdio: [options.input !== undefined ? 'pipe' : 'ignore', 'pipe', 'pipe'],
    });
    return { ok: true, stdout };
  } catch (err) {
    return {
      ok: false,
      stdout: Buffer.alloc(0),
      stderr: err?.stderr ? Buffer.from(err.stderr).toString('utf8') : String(err?.message ?? err),
    };
  }
}

export function defaultGhExec(repoRoot, args) {
  try {
    const stdout = execFileSync('gh', args, {
      cwd: repoRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return { ok: true, stdout };
  } catch (err) {
    return {
      ok: false,
      stdout: '',
      stderr: err?.stderr ? String(err.stderr).trim() : String(err?.message ?? err),
    };
  }
}
