import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(CURRENT_DIR, '../../../../..');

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
    const engineFiles = collectNonTestFiles(path.join(REPO_ROOT, 'apps/studio/src/engine'));
    const storeFiles = collectNonTestFiles(path.join(REPO_ROOT, 'apps/studio/src/store'));
    const targetFiles = [...engineFiles, ...storeFiles];

    expect(engineFiles).toContain('apps/studio/src/engine/portraitFraming.ts');
    expect(engineFiles).toContain('apps/studio/src/engine/types.ts');
    expect(engineFiles).toContain('apps/studio/src/engine/urlHarness.ts');
    expect(storeFiles).toContain('apps/studio/src/store/createWorkspaceStore.ts');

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

const IMPORT_SPECIFIER_RE =
  /\b(?:from\s*|import\s*\(\s*|import\s+)(['"`])([^'"`]+)\1/g;

function findPackageBoundaryViolations(
  relPath: string,
  source: string,
  forbiddenPatterns: ReadonlyArray<{ rule: string; test: (spec: string) => boolean }>,
): Array<{ file: string; line: number; rule: string; specifier: string }> {
  const stripped = stripCommentsPreservingLines(source);
  const violations: Array<{ file: string; line: number; rule: string; specifier: string }> = [];
  IMPORT_SPECIFIER_RE.lastIndex = 0;

  for (const match of stripped.matchAll(IMPORT_SPECIFIER_RE)) {
    const specifier = match[2];
    const line = stripped.slice(0, match.index ?? 0).split('\n').length;
    for (const pat of forbiddenPatterns) {
      if (pat.test(specifier)) {
        violations.push({ file: relPath, line, rule: pat.rule, specifier });
      }
    }
  }
  return violations;
}

describe('Monorepo Package Boundary Guards (@nas/studio, @nas/shared-contracts, @nas/runtime-server)', () => {
  it('forbids @nas/studio from depending on or importing @nas/runtime-server or adapter packages', () => {
    const studioPkg = JSON.parse(
      fs.readFileSync(path.join(REPO_ROOT, 'apps/studio/package.json'), 'utf8'),
    ) as { dependencies?: Record<string, string>; devDependencies?: Record<string, string> };
    const allStudioDeps = Object.keys({
      ...(studioPkg.dependencies ?? {}),
      ...(studioPkg.devDependencies ?? {}),
    });
    expect(allStudioDeps.filter((d) => /runtime-server|adapter/.test(d))).toEqual([]);

    const studioFiles = collectNonTestFiles(path.join(REPO_ROOT, 'apps/studio/src'));
    expect(studioFiles).toContain('apps/studio/src/engine/liveSseAdapter.ts');
    const forbiddenStudioImports = [
      {
        rule: 'studio-no-runtime-server',
        test: (spec: string) =>
          spec === '@nas/runtime-server' ||
          spec.startsWith('@nas/runtime-server/') ||
          spec.includes('packages/runtime-server'),
      },
      {
        rule: 'studio-no-adapter-pkg',
        test: (spec: string) => /^@nas\/.*adapter/.test(spec),
      },
    ];

    const violations = studioFiles.flatMap((rel) =>
      findPackageBoundaryViolations(
        rel,
        fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8'),
        forbiddenStudioImports,
      ),
    );
    expect(violations).toEqual([]);
  });

  it('keeps @nas/shared-contracts pure ES2022 with zero external deps, zero Node APIs, and zero React/DOM', () => {
    const sharedPkg = JSON.parse(
      fs.readFileSync(path.join(REPO_ROOT, 'packages/shared-contracts/package.json'), 'utf8'),
    ) as { dependencies?: Record<string, string> };
    expect(Object.keys(sharedPkg.dependencies ?? {})).toEqual([]);

    const sharedTsconfig = JSON.parse(
      fs.readFileSync(path.join(REPO_ROOT, 'packages/shared-contracts/tsconfig.json'), 'utf8'),
    ) as { compilerOptions: { lib?: string[]; types?: string[] } };
    expect(sharedTsconfig.compilerOptions.lib).toEqual(['ES2022']);
    expect(sharedTsconfig.compilerOptions.types).toEqual([]);

    const sharedFiles = collectNonTestFiles(path.join(REPO_ROOT, 'packages/shared-contracts/src'));
    expect(sharedFiles).toContain('packages/shared-contracts/src/validators.ts');

    const forbiddenSharedImports = [
      {
        rule: 'shared-no-node',
        test: (spec: string) => spec.startsWith('node:') || /^(?:fs|path|http|crypto|os)$/.test(spec),
      },
      {
        rule: 'shared-no-react-or-server',
        test: (spec: string) =>
          spec === 'react' ||
          spec.startsWith('react/') ||
          spec === 'react-dom' ||
          spec.startsWith('@nas/runtime-server') ||
          spec.startsWith('@nas/studio'),
      },
    ];

    const violations = sharedFiles.flatMap((rel) =>
      findPackageBoundaryViolations(
        rel,
        fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8'),
        forbiddenSharedImports,
      ),
    );
    expect(violations).toEqual([]);
  });

  it('forbids @nas/runtime-server from importing @nas/studio', () => {
    const serverPkg = JSON.parse(
      fs.readFileSync(path.join(REPO_ROOT, 'packages/runtime-server/package.json'), 'utf8'),
    ) as { dependencies?: Record<string, string> };
    expect(Object.keys(serverPkg.dependencies ?? {})).toEqual(['@nas/shared-contracts']);

    const serverFiles = collectNonTestFiles(path.join(REPO_ROOT, 'packages/runtime-server/src'));
    const violations = serverFiles.flatMap((rel) =>
      findPackageBoundaryViolations(
        rel,
        fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8'),
        [
          {
            rule: 'server-no-studio',
            test: (spec: string) => spec.startsWith('@nas/studio') || spec.includes('apps/studio'),
          },
        ],
      ),
    );
    expect(violations).toEqual([]);
  });
});
