import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(CURRENT_DIR, '../../../../..');

export interface ContainmentAllowlistEntry {
  id: string;
  file: string;
  snippet: string;
  reason: string;
}

/**
 * Permanent 2-entry `position: fixed` allowlist (Hard Rule 13).
 * Pinned strictly by file + exact snippet (never line numbers) so any drift or silent expansion fails CI.
 */
export const VIEWPORT_CONTAINMENT_ALLOWLIST: readonly ContainmentAllowlistEntry[] = [
  {
    id: 'F1',
    file: 'apps/studio/src/index.css',
    snippet: '#root,\n.app-root-shell {\n  position: fixed;',
    reason:
      'Sole 2D visual-viewport root shell anchored via --app-width, --app-height, --app-offset-left, and --app-offset-top (Hard Rule 13).',
  },
  {
    id: 'F9',
    file: 'apps/studio/src/hooks/useViewportMode.ts',
    snippet:
      'position:fixed;top:0;left:0;width:0;height:100vh;height:100dvh;pointer-events:none;visibility:hidden;z-index:-1;',
    reason:
      'Zero-width 1D 100dvh ResizeObserver height probe for iOS Safari dynamic browser chrome.',
  },
] as const;

export interface ContainmentViolation {
  file: string;
  line: number;
  rule:
    | 'position-fixed'
    | 'tailwind-fixed'
    | 'raw-vw-unit'
    | 'w-screen'
    | 'media-query'
    | 'tailwind-breakpoint'
    | 'stale-allowlist';
  snippet: string;
}

const TS_STRING_OR_COMMENT_RE = /(['"`])(?:\\.|(?!\1)[\s\S])*?\1|\/\*[\s\S]*?\*\/|\/\/[^\n]*/g;
const CSS_STRING_OR_COMMENT_RE = /(['"])(?:\\.|(?!\1)[\s\S])*?\1|\/\*[\s\S]*?\*\//g;

const POSITION_FIXED_RE = /\bposition\s*:\s*['"]?fixed\b/g;
const CLASS_ATTR_RE =
  /\bclass(?:Name)?\s*=\s*(?:"([^"]*)"|'([^']*)'|`([\s\S]*?)`|\{([\s\S]*?)\})/g;
const TAILWIND_FIXED_TOKEN_RE = /(?<![-\w])(?:[a-z0-9]+:)*!?fixed(?![-\w])/g;
const RAW_VW_RE = /\d*\.?\d+(?:s|l|d)?vw\b/g;
const ALLOWED_APP_WIDTH_VAR_RE = /var\(\s*--app-width\s*,\s*100dvw\s*\)/g;
const ALLOWED_ROOT_APP_WIDTH_DECL_RE = /--app-width\s*:\s*100dvw\s*;/g;
const W_SCREEN_RE = /\b(?:min-|max-)?w-screen\b/g;
const CSS_MEDIA_QUERY_RE = /@media\b/g;
const TAILWIND_BREAKPOINT_RE = /(?<![-\w])(?:sm|md|lg|xl|2xl):(?=[!a-z\[])/g;

function isTestPath(relPath: string): boolean {
  return (
    relPath.includes('/__tests__/') ||
    relPath.endsWith('.test.ts') ||
    relPath.endsWith('.test.tsx') ||
    relPath.endsWith('.spec.ts') ||
    relPath.endsWith('.spec.tsx')
  );
}

function collectNonTestSourceFiles(absDir: string): string[] {
  const collected: string[] = [];
  for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
    const absPath = path.join(absDir, entry.name);
    if (entry.isDirectory()) {
      collected.push(...collectNonTestSourceFiles(absPath));
      continue;
    }
    if (!/\.(ts|tsx|css)$/.test(entry.name)) {
      continue;
    }
    const relPath = path.relative(REPO_ROOT, absPath).split(path.sep).join('/');
    if (!isTestPath(relPath)) {
      collected.push(relPath);
    }
  }
  return collected.sort();
}

function stripCommentsPreservingLines(relPath: string, source: string): string {
  const re = relPath.endsWith('.css') ? CSS_STRING_OR_COMMENT_RE : TS_STRING_OR_COMMENT_RE;
  return source.replace(re, (match, quote?: string) =>
    quote ? match : match.replace(/[^\n]/g, ' '),
  );
}

function lineNumberAt(source: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index && i < source.length; i++) {
    if (source.charCodeAt(i) === 10) line++;
  }
  return line;
}

export function scanSourceForViewportViolations(
  relPath: string,
  rawSource: string,
  allowlist: readonly ContainmentAllowlistEntry[] = VIEWPORT_CONTAINMENT_ALLOWLIST,
): ContainmentViolation[] {
  const normalized = rawSource.replace(/\r\n/g, '\n');
  let masked = stripCommentsPreservingLines(relPath, normalized);
  const violations: ContainmentViolation[] = [];

  // Verify and mask file-matched allowlist snippets while preserving line numbers
  for (const entry of allowlist) {
    if (entry.file !== relPath) continue;
    if (!entry.reason.trim()) {
      violations.push({
        file: relPath,
        line: 1,
        rule: 'stale-allowlist',
        snippet: `Allowlist entry ${entry.id} is missing a reason`,
      });
      continue;
    }
    const firstIdx = masked.indexOf(entry.snippet);
    const lastIdx = masked.lastIndexOf(entry.snippet);
    if (firstIdx === -1 || firstIdx !== lastIdx) {
      violations.push({
        file: relPath,
        line: 1,
        rule: 'stale-allowlist',
        snippet: `Allowlist entry ${entry.id} snippet not uniquely matched in ${relPath}`,
      });
      continue;
    }
    const blanked = entry.snippet.replace(/[^\n]/g, ' ');
    masked =
      masked.slice(0, firstIdx) + blanked + masked.slice(firstIdx + entry.snippet.length);
  }

  // (a) position: fixed (CSS or inline style object/string)
  POSITION_FIXED_RE.lastIndex = 0;
  for (const match of masked.matchAll(POSITION_FIXED_RE)) {
    const idx = match.index ?? 0;
    violations.push({
      file: relPath,
      line: lineNumberAt(masked, idx),
      rule: 'position-fixed',
      snippet: match[0],
    });
  }

  // (b) Tailwind `fixed` utility token in class/className attributes or template literals
  if (!relPath.endsWith('.css')) {
    CLASS_ATTR_RE.lastIndex = 0;
    for (const attrMatch of masked.matchAll(CLASS_ATTR_RE)) {
      const attrIdx = attrMatch.index ?? 0;
      const body = attrMatch[1] ?? attrMatch[2] ?? attrMatch[3] ?? attrMatch[4] ?? '';
      TAILWIND_FIXED_TOKEN_RE.lastIndex = 0;
      for (const tokenMatch of body.matchAll(TAILWIND_FIXED_TOKEN_RE)) {
        const innerOffset = attrMatch[0].indexOf(body) + (tokenMatch.index ?? 0);
        violations.push({
          file: relPath,
          line: lineNumberAt(masked, attrIdx + Math.max(0, innerOffset)),
          rule: 'tailwind-fixed',
          snippet: tokenMatch[0],
        });
      }
    }
  }

  // (c) Raw vw / svw / lvw / dvw units except `var(--app-width, 100dvw)` (and `:root` `--app-width: 100dvw;` in src/index.css)
  let vwMaskable = masked.replace(ALLOWED_APP_WIDTH_VAR_RE, (m) => m.replace(/[^\n]/g, ' '));
  if (relPath === 'apps/studio/src/index.css' || relPath === 'src/index.css') {
    vwMaskable = vwMaskable.replace(ALLOWED_ROOT_APP_WIDTH_DECL_RE, (m) =>
      m.replace(/[^\n]/g, ' '),
    );
  }
  RAW_VW_RE.lastIndex = 0;
  for (const match of vwMaskable.matchAll(RAW_VW_RE)) {
    const idx = match.index ?? 0;
    violations.push({
      file: relPath,
      line: lineNumberAt(vwMaskable, idx),
      rule: 'raw-vw-unit',
      snippet: match[0],
    });
  }

  // (d) Tailwind w-screen / min-w-screen / max-w-screen
  W_SCREEN_RE.lastIndex = 0;
  for (const match of masked.matchAll(W_SCREEN_RE)) {
    const idx = match.index ?? 0;
    violations.push({
      file: relPath,
      line: lineNumberAt(masked, idx),
      rule: 'w-screen',
      snippet: match[0],
    });
  }

  // (e) CSS @media queries in src/**/*.css (use @container desktop-shell instead)
  if (relPath.endsWith('.css')) {
    CSS_MEDIA_QUERY_RE.lastIndex = 0;
    for (const match of masked.matchAll(CSS_MEDIA_QUERY_RE)) {
      const idx = match.index ?? 0;
      violations.push({
        file: relPath,
        line: lineNumberAt(masked, idx),
        rule: 'media-query',
        snippet: match[0],
      });
    }
  }

  // (f) Tailwind viewport breakpoint prefixes (sm:, md:, lg:, xl:, 2xl:) in src/**/*.{ts,tsx}
  if (!relPath.endsWith('.css')) {
    TAILWIND_BREAKPOINT_RE.lastIndex = 0;
    for (const match of masked.matchAll(TAILWIND_BREAKPOINT_RE)) {
      const idx = match.index ?? 0;
      violations.push({
        file: relPath,
        line: lineNumberAt(masked, idx),
        rule: 'tailwind-breakpoint',
        snippet: match[0],
      });
    }
  }

  return violations;
}

describe('2D Visual-Viewport Containment Source Gate (Hard Rule 13)', () => {
  it('locks the permanent allowlist to exact 2 non-stale entries (F1 #root.app-root-shell + F9 1D probe) and scans src/**/*.{ts,tsx,css} with zero violations', () => {
    expect(VIEWPORT_CONTAINMENT_ALLOWLIST).toHaveLength(2);
    expect(VIEWPORT_CONTAINMENT_ALLOWLIST.map((e) => e.id)).toEqual(['F1', 'F9']);
    expect(VIEWPORT_CONTAINMENT_ALLOWLIST[1].snippet).toContain('width:0');

    const files = collectNonTestSourceFiles(path.join(REPO_ROOT, 'apps/studio/src'));
    expect(files).toContain('apps/studio/src/index.css');
    expect(files).toContain('apps/studio/src/hooks/useViewportMode.ts');
    expect(files).toContain('apps/studio/src/App.tsx');
    expect(files).toContain('apps/studio/src/components/panels/Modals.tsx');
    expect(files).toContain('apps/studio/src/components/stage/IsoCanvas.tsx');
    expect(files).toContain('apps/studio/src/components/debug/ViewportDebugPill.tsx');

    // Every allowlist entry must reference an actual scanned file
    for (const entry of VIEWPORT_CONTAINMENT_ALLOWLIST) {
      expect(
        files,
        `Allowlist entry ${entry.id} points to missing/excluded file ${entry.file}`,
      ).toContain(entry.file);
      expect(entry.reason.trim().length).toBeGreaterThan(10);
    }

    const allViolations: ContainmentViolation[] = [];
    for (const relPath of files) {
      const source = fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
      allViolations.push(...scanSourceForViewportViolations(relPath, source));
    }

    expect(allViolations).toEqual([]);
  });

  it('rejects every forbidden fixed / vw / w-screen / @media / tailwind-breakpoint / stale-allowlist pattern and accepts contained equivalents', () => {
    const forbiddenCases: ReadonlyArray<{
      label: string;
      file: string;
      source: string;
      expectedRule: ContainmentViolation['rule'];
    }> = [
      {
        label: 'CSS position: fixed',
        file: 'src/synthetic.css',
        source: '.rogue-overlay { position: fixed; inset: 0; }',
        expectedRule: 'position-fixed',
      },
      {
        label: 'Inline React style position: "fixed"',
        file: 'src/synthetic.tsx',
        source: 'export const X = () => <div style={{ position: "fixed", top: 0 }} />;',
        expectedRule: 'position-fixed',
      },
      {
        label: 'Tailwind className="fixed inset-0"',
        file: 'src/synthetic.tsx',
        source: 'export const X = () => <div className="fixed inset-0 z-50" />;',
        expectedRule: 'tailwind-fixed',
      },
      {
        label: 'Tailwind template literal fixed token',
        file: 'src/synthetic.tsx',
        source:
          'export const X = ({ a }: { a: boolean }) => <div className={`p-2 ${a ? "!fixed" : "absolute"}`} />;',
        expectedRule: 'tailwind-fixed',
      },
      {
        label: 'Tailwind arbitrary w-[24vw]',
        file: 'src/synthetic.tsx',
        source: 'export const X = () => <div className="w-[24vw]" />;',
        expectedRule: 'raw-vw-unit',
      },
      {
        label: 'Raw 100vw',
        file: 'src/synthetic.css',
        source: '.bar { max-width: calc(100vw - 24px); }',
        expectedRule: 'raw-vw-unit',
      },
      {
        label: 'Raw 100svw',
        file: 'src/synthetic.css',
        source: '.bar { width: 100svw; }',
        expectedRule: 'raw-vw-unit',
      },
      {
        label: 'Raw 100lvw',
        file: 'src/synthetic.css',
        source: '.bar { width: 100lvw; }',
        expectedRule: 'raw-vw-unit',
      },
      {
        label: 'Raw 100dvw outside var(--app-width, 100dvw)',
        file: 'src/synthetic.css',
        source: '.bar { width: 100dvw; }',
        expectedRule: 'raw-vw-unit',
      },
      {
        label: 'Tailwind w-screen',
        file: 'src/synthetic.tsx',
        source: 'export const X = () => <div className="w-screen h-full" />;',
        expectedRule: 'w-screen',
      },
      {
        label: 'Tailwind min-w-screen',
        file: 'src/synthetic.tsx',
        source: 'export const X = () => <div className="min-w-screen" />;',
        expectedRule: 'w-screen',
      },
      {
        label: 'Tailwind max-w-screen',
        file: 'src/synthetic.tsx',
        source: 'export const X = () => <div className="max-w-screen" />;',
        expectedRule: 'w-screen',
      },
      {
        label: 'CSS @media viewport query',
        file: 'src/synthetic.css',
        source: '@media (max-width: 1279px) { .bar { display: none; } }',
        expectedRule: 'media-query',
      },
      {
        label: 'Tailwind sm: breakpoint prefix',
        file: 'src/synthetic.tsx',
        source: 'export const X = () => <span className="hidden sm:inline">Dispatch to:</span>;',
        expectedRule: 'tailwind-breakpoint',
      },
      {
        label: 'Tailwind lg: / 2xl: breakpoint prefix in helper string',
        file: 'src/synthetic.ts',
        source: 'export const GRID_CLS = "grid-cols-1 lg:grid-cols-12 2xl:!gap-6";',
        expectedRule: 'tailwind-breakpoint',
      },
    ];

    for (const tc of forbiddenCases) {
      const found = scanSourceForViewportViolations(tc.file, tc.source, []);
      expect(found.length, `Expected violation for ${tc.label}`).toBeGreaterThan(0);
      expect(found[0].rule, `Expected rule ${tc.expectedRule} for ${tc.label}`).toBe(
        tc.expectedRule,
      );
    }

    // Stale allowlist entry MUST fail cleanly
    const staleViolations = scanSourceForViewportViolations(
      'apps/studio/src/index.css',
      '.app-root-shell { position: absolute; }',
      VIEWPORT_CONTAINMENT_ALLOWLIST,
    );
    expect(staleViolations).toEqual([
      expect.objectContaining({ file: 'apps/studio/src/index.css', rule: 'stale-allowlist' }),
    ]);

    // Valid contained patterns (@container, cqw, shell-mode classes, plain TS object keys) pass with 0 violations
    const validCss = [
      '/* position: fixed, 100vw, and @media mentioned in comments are ignored */',
      '.shell {',
      '  position: absolute;',
      '  width: var(--app-width, 100dvw);',
      '  max-width: var(--app-width, 100dvw);',
      '}',
      '@container desktop-shell (max-width: 1279px) {',
      '  .card { width: clamp(288px, 24cqw, 324px); }',
      '}',
    ].join('\n');
    expect(scanSourceForViewportViolations('src/valid.css', validCss, [])).toEqual([]);

    const validTsx = [
      '// className="fixed sm:inline" in comments is ignored',
      'const spacing = { sm: 8, md: 12, lg: 16 };',
      'export const Valid = ({ embedded }: { embedded: boolean }) => (',
      '  <div data-pad={spacing.sm} className={`fixed-header table-fixed absolute inset-0 ${embedded ? "grid-cols-1" : "grid-cols-2"} max-w-[calc(100%-24px)]`} />',
      ');',
    ].join('\n');
    expect(scanSourceForViewportViolations('src/valid.tsx', validTsx, [])).toEqual([]);
  });
});
