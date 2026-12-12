import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { THEMES } from '../../engine/themes';
import type { ThemeId } from '../../engine/types';
import {
  type ContextCarrierKind,
  type ContextCarrierPhase,
  ContextDeliveryCarrier,
  type ContextDeliveryCarrierProps,
} from '../stage/ChoreographyGlyphs';
import {
  type EphemeralHoloRigKind,
  EphemeralHoloRigSvg,
  type EphemeralHoloRigSvgProps,
  type HoloRigPhase,
  type HoloRigVerdict,
} from '../stage/EphemeralHoloRigSvg';

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(CURRENT_DIR, '../../../../..');

const ALL_THEMES: readonly ThemeId[] = ['daylight', 'cyber', 'watercolor'];
const ALL_RIG_KINDS: readonly EphemeralHoloRigKind[] = [
  'holo_easel',
  'fold_diff_rig',
  'audit_spec_grid',
  'citation_pinboard',
];
const ALL_RIG_PHASES: readonly HoloRigPhase[] = ['materialize', 'active', 'dissolve'];
const ALL_CARRIER_KINDS: readonly ContextCarrierKind[] = [
  'code_pr',
  'design_kit',
  'spec_dossier',
  'audit_verdict',
];
const ALL_CARRIER_PHASES: readonly ContextCarrierPhase[] = ['carry', 'handoff', 'seal'];
const ALL_VERDICTS: readonly HoloRigVerdict[] = ['PASS', 'REVISE'];

const ZERO_EMOJI_AND_ARROWS_RE = new RegExp(
  [
    '[\\u{1F000}-\\u{1FAFF}]',
    '[\\u2600-\\u27BF]',
    '[\\u2B00-\\u2BFF]',
    '[\\u2190-\\u21FF]',
    '[\\uFE0F\\u200D]',
    '[\\u2713\\u2715\\u2726\\u25CF\\u25CB\\u2600\\u2615\\u26A0\\u26A1\\u2190\\u2192\\u21BB\\u23F0\\u{1F504}]',
  ].join('|'),
  'u',
);

const CJK_RE = /[\u4E00-\u9FFF\u3400-\u4DBF]/;

const BANNED_GLOSSARY_RE =
  /\b(?:seats?|workers?|bots?|sprites?|packets?|files?|briefs?|deliverables?|results?|artifacts?|maps?|nodes?|spaces?|zones?|auras?|buffs?|popups?|widgets?|chat\s+rooms?|tiles?)\b/i;

const RAW_TOKEN_LEAK_RE =
  /\b(?:role_[a-z_]+|mcp_[a-z_]+|term_[a-z_]+|proto_[a-z_]+|ui_[a-z_]+|orchestrator|builder|strategist|creator|auditor|run\.started|task\.assigned|tool\.invoked|dossier\.relayed|qa\.completed|hitl\.requested|hitl\.resolved|output\.archived)\b/;

const STORE_IMPORT_RE = /\bfrom\s*['"`][^'"`]*\/store(?:\/[^'"`]*)?['"`]/;

const CSS_CONTAINMENT_FORBIDDEN_RE =
  /@media\b|\bposition\s*:\s*['"]?fixed\b|\d*\.?\d+(?:s|l|d)?v[wh]\b|\b(?:min-|max-)?w-screen\b/g;

function extractVisibleText(html: string): string {
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&gt;/g, '>')
    .replace(/&lt;/g, '<')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

function assertCleanRenderedSvg(html: string): void {
  const visibleText = extractVisibleText(html);
  expect(ZERO_EMOJI_AND_ARROWS_RE.test(html)).toBe(false);
  expect(CJK_RE.test(html)).toBe(false);
  expect(BANNED_GLOSSARY_RE.test(visibleText)).toBe(false);
  expect(RAW_TOKEN_LEAK_RE.test(visibleText)).toBe(false);
  expect(html).not.toContain('<canvas');

  const ids = [...html.matchAll(/(?<![a-zA-Z0-9_-])id="([^"]+)"/g)].map((m) => m[1]);
  expect(ids.length).toBeGreaterThan(0);
  for (const id of ids) {
    expect(id).toMatch(/^[a-zA-Z0-9_-]+$/);
    expect(id).not.toContain(':');
  }
}

describe('Issue #42 Stage 2 Phase A Holo-Rigs & Context-Aware Delivery Carriers', () => {
  it('renders all 4 Ligne Claire EphemeralHoloRigSvg kinds across 3 phases, 3 themes, facing directions, and ASCII-safe rigIds', () => {
    const planeGradientsByTheme = new Map<ThemeId, string>();

    for (const theme of ALL_THEMES) {
      const T = THEMES[theme];
      for (const kind of ALL_RIG_KINDS) {
        for (const phase of ALL_RIG_PHASES) {
          for (const facing of [1, -1] as const) {
            for (const reducedMotion of [false, true] as const) {
              const props: EphemeralHoloRigSvgProps = {
                x: 120,
                y: 84,
                kind,
                phase,
                phaseProgress: 0.5,
                facing,
                scale: 1.1,
                verdict: kind === 'audit_spec_grid' ? 'PASS' : undefined,
                rigId: 'rig:42/draft \u03B1',
                theme,
                T: facing === 1 ? T : undefined,
                reducedMotion,
              };
              const html = renderToStaticMarkup(
                <svg>
                  <EphemeralHoloRigSvg {...props} />
                </svg>,
              );
              assertCleanRenderedSvg(html);
              expect(html).toContain('data-testid="ephemeral-holo-rig"');
              expect(html).toContain('pointer-events="none"');
              expect(html).toContain('stroke-width="1.65"');
              expect(html).toContain(`stroke="${T.ink}"`);
              expect(html).toContain(`data-rig-kind="${kind}"`);
              expect(html).toContain(`data-rig-phase="${phase}"`);
              expect(html).toContain(`data-theme="${theme}"`);
              expect(html).toContain(`data-reduced-motion="${reducedMotion ? 'true' : 'false'}"`);
              expect(html).toContain('id="holo-rig-plane-rig_42_draft___');
              expect(html).toContain('id="holo-rig-glow-rig_42_draft___');

              if (reducedMotion) {
                expect(html).not.toContain('holo-rig-active-plane');
                expect(html).not.toContain('holo-rig-scan');
              } else if (phase === 'active') {
                expect(html).toContain('holo-rig-active-plane');
              }

              if (kind === 'holo_easel' && phase === 'active' && facing === 1 && !reducedMotion) {
                const stopMatches = [...html.matchAll(/stop-color="([^"]+)"/g)].map((m) => m[1]);
                planeGradientsByTheme.set(theme, stopMatches.slice(0, 2).join('|'));
              }
            }
          }
        }
      }
    }

    expect(planeGradientsByTheme.size).toBe(3);
    expect(new Set(planeGradientsByTheme.values()).size).toBe(3);
  });

  it('clamps phaseProgress smoothly and uses discrete reduced-motion step frames on EphemeralHoloRigSvg', () => {
    const negMatHtml = renderToStaticMarkup(
      <svg>
        <EphemeralHoloRigSvg
          x={0}
          y={0}
          kind="holo_easel"
          phase="materialize"
          phaseProgress={-0.5}
          theme="daylight"
        />
      </svg>,
    );
    expect(negMatHtml).toContain('opacity="0.3"');
    expect(negMatHtml).toContain('transform="scale(1, 0.25)"');

    const nanDissolveHtml = renderToStaticMarkup(
      <svg>
        <EphemeralHoloRigSvg
          x={0}
          y={0}
          kind="fold_diff_rig"
          phase="dissolve"
          phaseProgress={Number.NaN}
          theme="cyber"
        />
      </svg>,
    );
    expect(nanDissolveHtml).toContain('opacity="1"');
    expect(nanDissolveHtml).toContain('transform="scale(1, 1)"');

    const overDissolveHtml = renderToStaticMarkup(
      <svg>
        <EphemeralHoloRigSvg
          x={0}
          y={0}
          kind="citation_pinboard"
          phase="dissolve"
          phaseProgress={1.75}
          theme="watercolor"
        />
      </svg>,
    );
    expect(overDissolveHtml).toContain('opacity="0.2"');
    expect(overDissolveHtml).toContain('transform="scale(1, 0.2)"');

    const reducedMatHtml = renderToStaticMarkup(
      <svg>
        <EphemeralHoloRigSvg
          x={0}
          y={0}
          kind="holo_easel"
          phase="materialize"
          phaseProgress={0.1}
          theme="daylight"
          reducedMotion={true}
        />
      </svg>,
    );
    expect(reducedMatHtml).toContain('opacity="0.78"');
    expect(reducedMatHtml).toContain('transform="scale(1, 0.62)"');

    const reducedDissolveHtml = renderToStaticMarkup(
      <svg>
        <EphemeralHoloRigSvg
          x={0}
          y={0}
          kind="holo_easel"
          phase="dissolve"
          phaseProgress={0.95}
          theme="daylight"
          reducedMotion={true}
        />
      </svg>,
    );
    expect(reducedDissolveHtml).toContain('opacity="0.52"');
    expect(reducedDissolveHtml).toContain('transform="scale(1, 0.48)"');
  });

  it('distinguishes PASS, REVISE, and neutral omitted verdict on audit_spec_grid by both polygon shape and ASCII text', () => {
    for (const theme of ALL_THEMES) {
      for (const facing of [1, -1] as const) {
        const passHtml = renderToStaticMarkup(
          <svg>
            <EphemeralHoloRigSvg
              x={40}
              y={50}
              kind="audit_spec_grid"
              phase="active"
              phaseProgress={1}
              facing={facing}
              verdict="PASS"
              theme={theme}
            />
          </svg>,
        );
        const reviseHtml = renderToStaticMarkup(
          <svg>
            <EphemeralHoloRigSvg
              x={40}
              y={50}
              kind="audit_spec_grid"
              phase="active"
              phaseProgress={1}
              facing={facing}
              verdict="REVISE"
              theme={theme}
            />
          </svg>,
        );
        const neutralHtml = renderToStaticMarkup(
          <svg>
            <EphemeralHoloRigSvg
              x={40}
              y={50}
              kind="audit_spec_grid"
              phase="active"
              phaseProgress={1}
              facing={facing}
              theme={theme}
            />
          </svg>,
        );

        assertCleanRenderedSvg(passHtml);
        assertCleanRenderedSvg(reviseHtml);
        assertCleanRenderedSvg(neutralHtml);

        expect(passHtml).toContain('data-rig-verdict="PASS"');
        expect(passHtml).toContain('data-testid="holo-rig-verdict-pass"');
        expect(extractVisibleText(passHtml)).toBe('PASS');

        expect(reviseHtml).toContain('data-rig-verdict="REVISE"');
        expect(reviseHtml).toContain('data-testid="holo-rig-verdict-revise"');
        expect(extractVisibleText(reviseHtml)).toBe('REVISE');

        expect(neutralHtml).toContain('data-rig-verdict="neutral"');
        expect(neutralHtml).toContain('data-testid="holo-rig-verdict-neutral"');
        expect(extractVisibleText(neutralHtml)).toBe('AUDIT');
        expect(extractVisibleText(neutralHtml)).not.toContain('PASS');
        expect(extractVisibleText(neutralHtml)).not.toContain('REVISE');

        const passShape = passHtml.match(/data-testid="holo-rig-verdict-pass"><polygon points="([^"]+)"/)?.[1];
        const reviseShape = reviseHtml.match(/data-testid="holo-rig-verdict-revise"><polygon points="([^"]+)"/)?.[1];
        expect(passShape).toBeDefined();
        expect(reviseShape).toBeDefined();
        expect(passShape).not.toBe(reviseShape);
        expect(neutralHtml).not.toContain('holo-rig-verdict-pass');
        expect(neutralHtml).not.toContain('holo-rig-verdict-revise');

        if (facing === -1) {
          expect(passHtml).toContain('transform="translate(0, -34) scale(-1, 1)"');
        }
      }
    }
  });

  it('renders all 4 ContextDeliveryCarrier kinds across 3 phases, 3 themes, facing, outputNumber, and reducedMotion', () => {
    for (const theme of ALL_THEMES) {
      const T = THEMES[theme];
      for (const kind of ALL_CARRIER_KINDS) {
        for (const phase of ALL_CARRIER_PHASES) {
          for (const facing of [1, -1] as const) {
            for (const reducedMotion of [false, true] as const) {
              const props: ContextDeliveryCarrierProps = {
                kind,
                phase,
                theme,
                T: facing === 1 ? T : undefined,
                x: 18,
                y: -26,
                scale: 1,
                facing,
                verdict: kind === 'audit_verdict' ? 'PASS' : undefined,
                outputNumber: phase === 'seal' ? 42 : undefined,
                reducedMotion,
              };
              const html = renderToStaticMarkup(
                <svg>
                  <ContextDeliveryCarrier {...props} />
                </svg>,
              );
              assertCleanRenderedSvg(html);
              expect(html).toContain('data-testid="glyph-context-carrier"');
              expect(html).toContain('pointer-events="none"');
              expect(html).toContain('stroke-width="1.65"');
              expect(html).toContain(`stroke="${T.ink}"`);
              expect(html).toContain(`data-carrier-kind="${kind}"`);
              expect(html).toContain(`data-carrier-phase="${phase}"`);
              expect(html).toContain(`data-theme="${theme}"`);
              expect(html).toContain(`data-reduced-motion="${reducedMotion ? 'true' : 'false'}"`);
              expect(html).toMatch(/id="context-carrier-grad-[a-zA-Z0-9_-]+"/);

              if (phase === 'handoff') {
                if (kind === 'code_pr') {
                  expect(html).toContain('data-testid="carrier-code-pr-handoff"');
                } else if (kind === 'design_kit') {
                  expect(html).toContain('data-testid="carrier-design-kit-unfurled"');
                } else if (kind === 'spec_dossier') {
                  expect(html).toContain('data-testid="carrier-spec-dossier-spread"');
                } else {
                  expect(html).toContain('data-testid="carrier-audit-handoff"');
                }
                if (reducedMotion) {
                  expect(html).not.toContain('carrier-dock-pulse');
                } else {
                  expect(html).toContain('carrier-dock-pulse');
                }
              }

              if (phase === 'seal') {
                expect(html).toContain('data-testid="carrier-seal-clasp"');
                expect(html).toContain('data-output-number="42"');
                expect(extractVisibleText(html)).toContain('#42');
              } else {
                expect(html).not.toContain('data-output-number=');
              }
            }
          }
        }
      }
    }
  });

  it('distinguishes PASS, REVISE, and neutral omitted verdict on audit_verdict carrier by both shape and ASCII text', () => {
    for (const theme of ALL_THEMES) {
      for (const verdict of ALL_VERDICTS) {
        const html = renderToStaticMarkup(
          <svg>
            <ContextDeliveryCarrier
              kind="audit_verdict"
              phase="carry"
              theme={theme}
              verdict={verdict}
            />
          </svg>,
        );
        assertCleanRenderedSvg(html);
        expect(html).toContain(`data-carrier-verdict="${verdict}"`);
        expect(extractVisibleText(html)).toBe(verdict);
      }

      const passHtml = renderToStaticMarkup(
        <svg>
          <ContextDeliveryCarrier
            kind="audit_verdict"
            phase="carry"
            theme={theme}
            verdict="PASS"
          />
        </svg>,
      );
      const reviseHtml = renderToStaticMarkup(
        <svg>
          <ContextDeliveryCarrier
            kind="audit_verdict"
            phase="carry"
            theme={theme}
            verdict="REVISE"
          />
        </svg>,
      );
      const neutralHtml = renderToStaticMarkup(
        <svg>
          <ContextDeliveryCarrier kind="audit_verdict" phase="carry" theme={theme} />
        </svg>,
      );

      assertCleanRenderedSvg(neutralHtml);
      expect(neutralHtml).toContain('data-carrier-verdict="neutral"');
      expect(neutralHtml).toContain('data-testid="carrier-verdict-neutral"');
      expect(extractVisibleText(neutralHtml)).toBe('AUDIT');
      expect(extractVisibleText(neutralHtml)).not.toContain('PASS');
      expect(extractVisibleText(neutralHtml)).not.toContain('REVISE');

      const passShape = passHtml.match(/data-testid="carrier-verdict-pass"><polygon points="([^"]+)"/)?.[1];
      const reviseShape = reviseHtml.match(/data-testid="carrier-verdict-revise"><polygon points="([^"]+)"/)?.[1];
      expect(passShape).toBeDefined();
      expect(reviseShape).toBeDefined();
      expect(passShape).not.toBe(reviseShape);
    }
  });

  it('enforces strict static invariants across Phase A files (Zero Emoji/Arrows, Zero CJK, Zero Store Imports, Hard Rule 13, GLOSSARY)', () => {
    const sourceFiles = [
      'apps/studio/src/components/stage/EphemeralHoloRigSvg.tsx',
      'apps/studio/src/components/stage/ChoreographyGlyphs.tsx',
    ];

    for (const relPath of sourceFiles) {
      const raw = fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
      const glossarySafe = raw.replace(/\.map\s*\(/g, '.iter(');
      expect(ZERO_EMOJI_AND_ARROWS_RE.test(raw), `Emoji or arrow in ${relPath}`).toBe(false);
      expect(CJK_RE.test(raw), `CJK in ${relPath}`).toBe(false);
      expect(STORE_IMPORT_RE.test(raw), `Store import in ${relPath}`).toBe(false);
      expect(raw.includes('React.FC'), `React.FC in ${relPath}`).toBe(false);
      expect(raw.includes('export default'), `export default in ${relPath}`).toBe(false);
      expect(raw.includes('innerHTML'), `innerHTML in ${relPath}`).toBe(false);
      expect(raw.includes('dangerouslySetInnerHTML'), `dangerouslySetInnerHTML in ${relPath}`).toBe(
        false,
      );
      expect(raw.includes('<canvas'), `<canvas in ${relPath}`).toBe(false);
      expect(
        BANNED_GLOSSARY_RE.test(glossarySafe),
        `Banned GLOSSARY term in ${relPath}`,
      ).toBe(false);
    }

    const cssRaw = fs.readFileSync(path.join(REPO_ROOT, 'apps/studio/src/components/choreography.css'), 'utf8');
    expect(ZERO_EMOJI_AND_ARROWS_RE.test(cssRaw)).toBe(false);
    expect(CJK_RE.test(cssRaw)).toBe(false);
    expect(CSS_CONTAINMENT_FORBIDDEN_RE.test(cssRaw)).toBe(false);

    const cssSelectors = cssRaw.match(/\.[a-zA-Z][a-zA-Z0-9_-]*/g) ?? [];
    for (const selector of cssSelectors) {
      expect(
        BANNED_GLOSSARY_RE.test(selector),
        `Banned GLOSSARY term in CSS selector ${selector}`,
      ).toBe(false);
    }

    const cssComments = cssRaw.match(/\/\*[\s\S]*?\*\//g) ?? [];
    for (const comment of cssComments) {
      expect(
        BANNED_GLOSSARY_RE.test(comment),
        `Banned GLOSSARY term in CSS comment ${comment}`,
      ).toBe(false);
    }

    expect(cssRaw).toContain('.ephemeral-holo-rig');
    expect(cssRaw).toContain('.holo-rig-active-plane');
    expect(cssRaw).toContain('.holo-rig-scan');
    expect(cssRaw).toContain('.context-delivery-carrier');
    expect(cssRaw).toContain('.carrier-dock-pulse');
    expect(cssRaw).toContain('[data-reduced-motion="true"] .holo-rig-active-plane');
    expect(cssRaw).toContain('body[data-freeze="true"] .carrier-dock-pulse');
  });
});
