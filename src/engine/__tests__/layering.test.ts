import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(CURRENT_DIR, '../../..');

// Architectural Layering Invariant:
// Downward imports (`components/` -> `engine/` | `store/`, and `store/` -> `engine/`) are legal.
// Upward imports from `src/engine/` or `src/store/` into `components/` are forbidden.

interface LayeringViolation {
  file: string;
  line: number;
  specifier: string;
}

const STRING_OR_COMMENT_RE = /(['"`])(?:\\.|(?!\1)[\s\S])*?\1|\/\*[\s\S]*?\*\/|\/\/[^\n]*/g;

const UPWARD_COMPONENTS_IMPORT_RE =
  /\b(?:from\s*|import\s*\(\s*|import\s+)(['"`])([^'"`]*?(?:^|\/)components(?:\/[^'"`]*)?)\1/g;

function isTestPath(relPath: string): boolean {
  return (
    relPath.includes('/__tests__/') ||
    relPath.endsWith('.test.ts') ||
    relPath.endsWith('.test.tsx') ||
    relPath.endsWith('.spec.ts') ||
    relPath.endsWith('.spec.tsx')
  );
}

function collectNonTestFiles(absDir: string): string[] {
  const collected: string[] = [];
  for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
    const absPath = path.join(absDir, entry.name);
    if (entry.isDirectory()) {
      collected.push(...collectNonTestFiles(absPath));
      continue;
    }
    if (!/\.(ts|tsx)$/.test(entry.name)) {
      continue;
    }
    const relPath = path.relative(REPO_ROOT, absPath).split(path.sep).join('/');
    if (!isTestPath(relPath)) {
      collected.push(relPath);
    }
  }
  return collected.sort();
}

function stripCommentsPreservingLines(source: string): string {
  return source.replace(STRING_OR_COMMENT_RE, (match, quote?: string) =>
    quote ? match : match.replace(/[^\n]/g, ' '),
  );
}

function findUpwardComponentImports(relPath: string, source: string): LayeringViolation[] {
  const stripped = stripCommentsPreservingLines(source);
  const violations: LayeringViolation[] = [];
  UPWARD_COMPONENTS_IMPORT_RE.lastIndex = 0;

  for (const match of stripped.matchAll(UPWARD_COMPONENTS_IMPORT_RE)) {
    const idx = match.index ?? 0;
    const line = stripped.slice(0, idx).split('\n').length;
    violations.push({
      file: relPath,
      line,
      specifier: match[2],
    });
  }

  return violations;
}

describe('Module Layering Guard: src/engine/ & src/store/ never import from components/', () => {
  it('scans all non-test .ts/.tsx files under src/engine/ and src/store/ with zero upward components/ imports', () => {
    const engineFiles = collectNonTestFiles(path.join(REPO_ROOT, 'src/engine'));
    const storeFiles = collectNonTestFiles(path.join(REPO_ROOT, 'src/store'));
    const targetFiles = [...engineFiles, ...storeFiles];

    expect(engineFiles).toContain('src/engine/portraitFraming.ts');
    expect(engineFiles).toContain('src/engine/types.ts');
    expect(engineFiles).toContain('src/engine/urlHarness.ts');
    expect(storeFiles).toContain('src/store/createWorkspaceStore.ts');

    const violations: LayeringViolation[] = [];
    for (const relPath of targetFiles) {
      const source = fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
      violations.push(...findUpwardComponentImports(relPath, source));
    }

    expect(violations).toEqual([]);
  });

  it('detects static, type-only, multi-line, re-export, side-effect, and dynamic upward imports into components/', () => {
    const offendingSnippet = [
      '// Downward components/ -> engine/ | store/ is legal; comments mentioning',
      "// import { MobileDock } from '../components/mobile/MobileDock' are ignored.",
      "import { MobileDock } from '../components/mobile/MobileDock';",
      "import type { SheetDetent } from '../components/mobile/SnapSheet';",
      'import {',
      '  PORTRAIT_MIN_ZOOM,',
      "} from '../../components/mobile/portraitFraming';",
      "export type { MobileTabId } from '../components/mobile/MobileDock';",
      "export * from '../components/panels/Modals';",
      "import '../components/mobile/MobileShell';",
      "const lazyStage = () => import('../components/stage/IsoCanvas');",
      "import type { MobileTabId as LegalTabId } from './types';",
      "import { PORTRAIT_MAX_ZOOM } from '../engine/portraitFraming';",
    ].join('\n');

    const violations = findUpwardComponentImports('src/store/syntheticSample.ts', offendingSnippet);

    expect(violations).toEqual([
      {
        file: 'src/store/syntheticSample.ts',
        line: 3,
        specifier: '../components/mobile/MobileDock',
      },
      {
        file: 'src/store/syntheticSample.ts',
        line: 4,
        specifier: '../components/mobile/SnapSheet',
      },
      {
        file: 'src/store/syntheticSample.ts',
        line: 7,
        specifier: '../../components/mobile/portraitFraming',
      },
      {
        file: 'src/store/syntheticSample.ts',
        line: 8,
        specifier: '../components/mobile/MobileDock',
      },
      {
        file: 'src/store/syntheticSample.ts',
        line: 9,
        specifier: '../components/panels/Modals',
      },
      {
        file: 'src/store/syntheticSample.ts',
        line: 10,
        specifier: '../components/mobile/MobileShell',
      },
      {
        file: 'src/store/syntheticSample.ts',
        line: 11,
        specifier: '../components/stage/IsoCanvas',
      },
    ]);
  });
});
