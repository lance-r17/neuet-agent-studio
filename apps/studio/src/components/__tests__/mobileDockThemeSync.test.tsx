import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import {
  syncBodyViewportMode,
  syncThemeColorMeta,
  THEME_CHROME_SURFACE_SOLID,
} from '../../App';
import type { ThemeId } from '../../engine/types';

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(CURRENT_DIR, '../../../../..');

function extractCssBlock(css: string, selector: string): string {
  const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const ruleRe = /([^{}]+)\{([^{}]*)\}/g;
  for (const match of withoutComments.matchAll(ruleRe)) {
    const sel = match[1].trim();
    if (sel === selector) {
      return match[2];
    }
  }
  return '';
}

function createFakeMetaDocument(initialColors: string[] = ['#141126']) {
  interface FakeMeta {
    attrs: Map<string, string>;
    setAttribute: (name: string, value: string) => void;
    getAttribute: (name: string) => string | null;
    remove: () => void;
  }

  const headChildren: FakeMeta[] = [];
  const makeMeta = (color?: string): FakeMeta => {
    const attrs = new Map<string, string>();
    attrs.set('name', 'theme-color');
    if (color !== undefined) attrs.set('content', color);
    const node: FakeMeta = {
      attrs,
      setAttribute: (name, value) => {
        attrs.set(name, value);
      },
      getAttribute: (name) => attrs.get(name) ?? null,
      remove: () => {
        const idx = headChildren.indexOf(node);
        if (idx !== -1) headChildren.splice(idx, 1);
      },
    };
    return node;
  };

  for (const color of initialColors) {
    headChildren.push(makeMeta(color));
  }

  const bodyAttrs = new Map<string, string>();

  const doc = {
    head: {
      appendChild: vi.fn((node: FakeMeta) => {
        headChildren.push(node);
        return node;
      }),
    },
    body: {
      setAttribute: vi.fn((k: string, v: string) => {
        bodyAttrs.set(k, v);
      }),
      getAttribute: vi.fn((k: string) => bodyAttrs.get(k) ?? null),
      removeAttribute: vi.fn((k: string) => {
        bodyAttrs.delete(k);
      }),
    },
    querySelectorAll: vi.fn((selector: string) => {
      if (selector === 'meta[name="theme-color"]') {
        return [...headChildren];
      }
      return [];
    }),
    createElement: vi.fn(() => makeMeta()),
  };

  return { doc: doc as unknown as Document, headChildren, bodyAttrs };
}

describe('WS3 Mobile Dock Chin Blend, --chrome-surface-solid Parity & <meta name="theme-color">', () => {
  it('keeps exact parity between THEME_CHROME_SURFACE_SOLID and src/index.css --chrome-surface-solid across all 3 themes', () => {
    const css = fs.readFileSync(path.join(REPO_ROOT, 'apps/studio/src/index.css'), 'utf8');
    const expectedByTheme: Record<ThemeId, { solid: string; translucent: string }> = {
      daylight: { solid: '#ffffff', translucent: 'rgba(255, 255, 255, 0.95)' },
      cyber: { solid: '#141126', translucent: 'rgba(20, 17, 38, 0.95)' },
      watercolor: { solid: '#fffcf6', translucent: 'rgba(255, 252, 246, 0.95)' },
    };

    for (const theme of ['daylight', 'cyber', 'watercolor'] as const) {
      const block = extractCssBlock(css, `[data-theme="${theme}"]`);
      expect(block, `Missing [data-theme="${theme}"] block`).not.toBe('');

      const solidMatch = block.match(/--chrome-surface-solid:\s*([^;]+);/);
      expect(solidMatch?.[1]?.trim()).toBe(expectedByTheme[theme].solid);
      expect(THEME_CHROME_SURFACE_SOLID[theme]).toBe(expectedByTheme[theme].solid);

      const translucentMatch = block.match(/--chrome-surface:\s*([^;]+);/);
      expect(translucentMatch?.[1]?.trim()).toBe(expectedByTheme[theme].translucent);
    }
  });

  it('defines seamless .mobile-dock and body[data-viewport-mode="mobile"] rules in src/index.css without altering desktop body', () => {
    const css = fs.readFileSync(path.join(REPO_ROOT, 'apps/studio/src/index.css'), 'utf8');

    const bodyBlock = extractCssBlock(css, 'body');
    expect(bodyBlock).toContain('background: var(--bg-outer);');

    const mobileBodyBlock = extractCssBlock(css, 'body[data-viewport-mode="mobile"]');
    expect(mobileBodyBlock).toContain('background: var(--chrome-surface-solid);');

    const dockBlock = extractCssBlock(css, '.mobile-dock');
    expect(dockBlock).toContain('background: var(--chrome-surface-solid);');
    expect(dockBlock).toContain('border-top: 1.5px solid var(--chrome-border, var(--border-col));');
    expect(dockBlock).toContain('border-bottom: 0;');
    expect(dockBlock).toContain('box-shadow: none;');
  });

  it('ships one static <meta name="theme-color" content="#141126" /> in index.html matching cyber default body', () => {
    const html = fs.readFileSync(path.join(REPO_ROOT, 'apps/studio/index.html'), 'utf8');
    const metaTags = html.match(/<meta\b[^>]*name=["']theme-color["'][^>]*>/gi) ?? [];
    expect(metaTags).toHaveLength(1);
    expect(metaTags[0]).toContain('content="#141126"');
    expect(html).toContain('<body data-theme="cyber">');
  });

  it('updates a single <meta name="theme-color"> across all 3 themes without appending duplicates', () => {
    const { doc, headChildren } = createFakeMetaDocument(['#141126']);

    syncThemeColorMeta('daylight', doc);
    expect(headChildren).toHaveLength(1);
    expect(headChildren[0].getAttribute('content')).toBe('#ffffff');

    syncThemeColorMeta('cyber', doc);
    expect(headChildren).toHaveLength(1);
    expect(headChildren[0].getAttribute('content')).toBe('#141126');

    syncThemeColorMeta('watercolor', doc);
    expect(headChildren).toHaveLength(1);
    expect(headChildren[0].getAttribute('content')).toBe('#fffcf6');

    // Deduplicates extra tags if present
    const dupEnv = createFakeMetaDocument(['#000000', '#111111']);
    syncThemeColorMeta('daylight', dupEnv.doc);
    expect(dupEnv.headChildren).toHaveLength(1);
    expect(dupEnv.headChildren[0].getAttribute('content')).toBe('#ffffff');

    // Creates exactly once if missing
    const emptyEnv = createFakeMetaDocument([]);
    syncThemeColorMeta('watercolor', emptyEnv.doc);
    expect(emptyEnv.headChildren).toHaveLength(1);
    expect(emptyEnv.headChildren[0].getAttribute('content')).toBe('#fffcf6');
  });

  it('syncs body[data-viewport-mode] across mobile/desktop transitions and cleans up cleanly under StrictMode cycles', () => {
    const { doc, bodyAttrs } = createFakeMetaDocument();

    // StrictMode mount 1 -> cleanup 1 -> mount 2 -> mode switch -> unmount
    const cleanupMount1 = syncBodyViewportMode('mobile', doc);
    expect(bodyAttrs.get('data-viewport-mode')).toBe('mobile');
    cleanupMount1();
    expect(bodyAttrs.has('data-viewport-mode')).toBe(false);

    const cleanupMobile = syncBodyViewportMode('mobile', doc);
    expect(bodyAttrs.get('data-viewport-mode')).toBe('mobile');

    const cleanupDesktop = syncBodyViewportMode('desktop', doc);
    expect(bodyAttrs.get('data-viewport-mode')).toBe('desktop');

    // Stale mobile cleanup after mode already moved to desktop must NOT wipe active desktop attribute
    cleanupMobile();
    expect(bodyAttrs.get('data-viewport-mode')).toBe('desktop');

    cleanupDesktop();
    expect(bodyAttrs.has('data-viewport-mode')).toBe(false);
  });
});
