import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AGENT_ORDER } from '../../engine/catalog';
import { THEMES } from '../../engine/themes';
import type { AgentId, AuditVerdict, ThemeId } from '../../engine/types';
import {
  type OutputMonumentLayoutMode,
  OutputOutboxStation,
  type OutputOutboxStationProps,
} from '../furniture/OutputOutboxStation';
import { bindPropEvents } from '../furniture/types';
import { AeroProbeOrbSvg, type AeroProbeOrbSvgProps } from '../stage/AeroProbeOrbSvg';
import {
  type CelebrationEffectKind,
  CelebrationEffectsSvg,
  type CelebrationEffectsSvgProps,
} from '../stage/CelebrationEffectsSvg';
import {
  type EphemeralHoloRigKind,
  EphemeralHoloRigSvg,
  type EphemeralHoloRigSvgProps,
  type HoloRigPhase,
  type HoloRigVerdict,
} from '../stage/EphemeralHoloRigSvg';
import {
  type SmartTransferKind,
  type SmartTransferPhase,
  SmartTransferSvg,
  type SmartTransferSvgProps,
} from '../stage/SmartTransferSvg';
import {
  VoiceDirectionArcSvg,
  type VoiceDirectionArcSvgProps,
  VoiceProjectionSvg,
  type VoiceProjectionSvgProps,
} from '../stage/VoiceProjectionSvg';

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
const ALL_MONUMENT_MODES: readonly OutputMonumentLayoutMode[] = ['standard', 'compact'];
const ALL_VERDICTS: readonly (AuditVerdict | undefined)[] = ['PASS', 'REVISE', undefined];
const ALL_TRANSFER_KINDS: readonly SmartTransferKind[] = ['portal', 'drone'];
const ALL_TRANSFER_PHASES: readonly SmartTransferPhase[] = ['depart', 'transit', 'arrive'];
const ALL_CELEBRATION_KINDS: readonly CelebrationEffectKind[] = [
  'confetti',
  'lounge_toast',
  'drone_crown',
  'harmonic_wave',
];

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
  /\b(?:seats?|workers?|bots?|sprites?|packets?|files?|briefs?|deliverables?|results?|artifacts?|maps?|nodes?|spaces?|zones?|auras?|buffs?|popups?|widgets?|chat\s+rooms?|tiles?|channels?)\b/i;

const STORE_IMPORT_RE = /\bfrom\s*['"`][^'"`]*\/store(?:\/[^'"`]*)?['"`]/;

const HARD_RULE_13_FORBIDDEN_RE =
  /@media\b|\bposition\s*:\s*['"]?fixed\b|\d*\.?\d+(?:s|l|d)?v[wh]\b|\b(?:min-|max-)?w-screen\b|(?<![-\w])(?:sm|md|lg|xl|2xl):(?=[!a-z\[])/g;

function extractVisibleText(html: string): string {
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&gt;/g, '>')
    .replace(/&lt;/g, '<')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

function assertCleanRenderedSvg(html: string, requireDefsId = true): void {
  const visibleText = extractVisibleText(html);
  expect(ZERO_EMOJI_AND_ARROWS_RE.test(html)).toBe(false);
  expect(CJK_RE.test(html)).toBe(false);
  expect(BANNED_GLOSSARY_RE.test(visibleText)).toBe(false);
  expect(html).not.toContain('<canvas');

  const ids = [...html.matchAll(/(?<![a-zA-Z0-9_-])id="([^"]+)"/g)].map((m) => m[1]);
  if (requireDefsId) {
    expect(ids.length).toBeGreaterThan(0);
  }
  for (const id of ids) {
    expect(id).toMatch(/^[a-zA-Z0-9_-]+$/);
    expect(id).not.toContain(':');
  }
}

describe('Issue #47 Stage 2 Phase A Pure Version D SVG Visual Kit', () => {
  it('renders legless Mag-Lev EphemeralHoloRigSvg across all 4 kinds, 3 themes, 3 phases, and unsquashed emitter discs without duplicate QA scan beams', () => {
    const verdicts: readonly (HoloRigVerdict | undefined)[] = ['PASS', 'REVISE', undefined];

    for (const theme of ALL_THEMES) {
      const T = THEMES[theme];
      for (const kind of ALL_RIG_KINDS) {
        for (const phase of ALL_RIG_PHASES) {
          for (const reducedMotion of [false, true] as const) {
            const verdict = kind === 'audit_spec_grid' ? verdicts[reducedMotion ? 1 : 0] : undefined;
            const props: EphemeralHoloRigSvgProps = {
              x: 140,
              y: 96,
              kind,
              phase,
              phaseProgress: 0.45,
              facing: 1,
              scale: 1,
              verdict,
              rigId: 'vd:rig/47',
              theme,
              T,
              reducedMotion,
            };
            const html = renderToStaticMarkup(
              <svg>
                <EphemeralHoloRigSvg {...props} />
              </svg>,
            );
            assertCleanRenderedSvg(html);
            expect(html).toContain('data-testid="ephemeral-holo-rig"');
            expect(html).toContain('data-maglev-disc="true"');
            expect(html).toContain('data-testid="holo-rig-maglev-disc"');
            expect(html).toContain('data-holo-beam="true"');
            expect(html).toContain('pointer-events="none"');
            expect(html).toContain('stroke-width="1.65"');
            expect(html).not.toContain('holo-rig-scan');

            // Emitter disc must sit outside the scaleY unfold container so it is never squashed
            const discIdx = html.indexOf('data-maglev-disc="true"');
            const unfoldIdx = html.indexOf('transform="translate(0, -7)"');
            expect(discIdx).toBeGreaterThan(-1);
            expect(unfoldIdx).toBeGreaterThan(discIdx);

            // Confirm zero tripod/A-frame floor legs touching y=-1
            expect(html).not.toContain('y1="-1"');
            expect(html).not.toContain('points="-11,-1 0,-5 11,-1"');
            expect(html).not.toContain('points="-14,-1 -10.5,-20"');

            // Confirm angled isometric projection polygon instead of flat orthographic board rect
            expect(html).toContain('<polygon');
          }
        }
      }
    }
  });

  it('renders Orbital Showcase Monument OutputOutboxStation in standard and compact modes with optional arrival halo', () => {
    for (const theme of ALL_THEMES) {
      const T = THEMES[theme];
      for (const layoutMode of ALL_MONUMENT_MODES) {
        for (const active of [false, true] as const) {
          for (const arrivalProgress of [undefined, 0.5] as const) {
            const props: OutputOutboxStationProps = {
              x: 210,
              y: 130,
              T,
              theme,
              outputCount: 47,
              active,
              roomAttr: '2,1',
              layoutMode,
              arrivalProgress,
              events: bindPropEvents(
                'boxes',
                'Verified Output Outbox',
                2,
                1,
                'outbox',
                () => {},
              ),
            };
            const html = renderToStaticMarkup(
              <svg>
                <OutputOutboxStation {...props} />
              </svg>,
            );
            assertCleanRenderedSvg(html);
            expect(html).toContain('data-prop="boxes"');
            expect(html).toContain('data-testid="output-outbox-station"');
            expect(html).toContain('data-output-count="47"');
            expect(html).toContain(`data-layout-mode="${layoutMode}"`);
            expect(html).toContain('data-testid="monument-orbital-ring"');
            expect(html).toContain('data-testid="monument-archive-prism"');
            expect(html).toContain('OUTPUT #47');

            // Legacy mail-drop slit removed
            expect(html).not.toContain('y1="-21.5"');

            if (layoutMode === 'standard') {
              expect(html).toContain('Verified Archive');
            }

            if (arrivalProgress === undefined) {
              expect(html).toContain('data-arrival-active="false"');
              expect(html).not.toContain('data-testid="monument-arrival-halo"');
            } else {
              expect(html).toContain('data-arrival-active="true"');
              expect(html).toContain('data-testid="monument-arrival-halo"');
            }
          }
        }
      }
    }
  });

  it('renders VoiceProjectionSvg holo-busts across agents and themes and local-only VoiceDirectionArcSvg endpoint marks', () => {
    const sampleAgents: readonly AgentId[] = AGENT_ORDER;

    for (const theme of ALL_THEMES) {
      for (const agentId of sampleAgents) {
        for (const facing of [1, -1] as const) {
          for (const reducedMotion of [false, true] as const) {
            const bustProps: VoiceProjectionSvgProps = {
              id: `vp:${agentId}`,
              x: 160,
              y: 110,
              agentId,
              theme,
              progress: 0.5,
              facing,
              reducedMotion,
            };
            const bustHtml = renderToStaticMarkup(
              <svg>
                <VoiceProjectionSvg {...bustProps} />
              </svg>,
            );
            assertCleanRenderedSvg(bustHtml);
            expect(bustHtml).toContain('data-testid="voice-projection-bust"');
            expect(bustHtml).toContain(`data-agent-id="${agentId}"`);
            expect(bustHtml).toContain('data-hologram="true"');
            expect(bustHtml).toContain('data-testid="voice-emitter-disc"');
            expect(bustHtml).toContain('data-testid="voice-holo-scanlines"');
            expect(bustHtml).toContain('pointer-events="none"');
            expect(bustHtml).toContain('stroke-width="1.65"');
          }
        }
      }

      const arcProps: VoiceDirectionArcSvgProps = {
        id: `arc:${theme}`,
        from: { x: 40, y: 60 },
        to: { x: 540, y: 360 },
        theme,
        progress: 0.5,
        reducedMotion: false,
      };
      const arcHtml = renderToStaticMarkup(
        <svg>
          <VoiceDirectionArcSvg {...arcProps} />
        </svg>,
      );
      assertCleanRenderedSvg(arcHtml);
      expect(arcHtml).toContain('data-testid="voice-direction-arc"');
      expect(arcHtml).toContain('data-testid="voice-arc-origin"');
      expect(arcHtml).toContain('data-testid="voice-arc-target"');
      expect(arcHtml).toContain('pointer-events="none"');
      // Must NOT render any full-stage connecting <line> element between distant endpoints
      expect(arcHtml).not.toMatch(/<line[\s>]/);
      expect(arcHtml).toContain('translate(40, 60)');
      expect(arcHtml).toContain('translate(540, 360)');
    }
  });

  it('renders AeroProbeOrbSvg across PASS, REVISE, neutral undefined, and compact modes', () => {
    for (const theme of ALL_THEMES) {
      for (const verdict of ALL_VERDICTS) {
        for (const compact of [false, true] as const) {
          for (const reducedMotion of [false, true] as const) {
            const props: AeroProbeOrbSvgProps = {
              id: `probe:${theme}:${verdict ?? 'neutral'}`,
              x: 240,
              y: 120,
              targetX: 280,
              targetY: 165,
              theme,
              progress: 0.4,
              verdict,
              compact,
              reducedMotion,
            };
            const html = renderToStaticMarkup(
              <svg>
                <AeroProbeOrbSvg {...props} />
              </svg>,
            );
            assertCleanRenderedSvg(html);
            expect(html).toContain('data-testid="aero-probe-orb"');
            expect(html).toContain('data-testid="aero-probe-beam"');
            expect(html).toContain('data-testid="aero-probe-verdict"');
            expect(html).toContain(`data-verdict="${verdict ?? 'neutral'}"`);
            expect(html).toContain(`data-compact="${compact ? 'true' : 'false'}"`);
            expect(html).toContain('pointer-events="none"');

            if (compact) {
              expect(html).not.toContain('<text');
            }

            if (verdict === 'PASS') {
              expect(html).toContain('data-testid="aero-probe-verdict-pass"');
              expect(html).toContain('aria-label="QA PASS"');
              expect(html).toContain('<title>QA PASS</title>');
            } else if (verdict === 'REVISE') {
              expect(html).toContain('data-testid="aero-probe-verdict-revise"');
              expect(html).toContain('aria-label="QA REVISE"');
              expect(html).toContain('<title>QA REVISE</title>');
            } else {
              expect(html).toContain('data-testid="aero-probe-verdict-neutral"');
              expect(html).not.toContain('PASS');
              expect(html).not.toContain('REVISE');
              expect(html).not.toContain('#10b981');
              expect(html).not.toContain('#059669');
              expect(html).not.toContain('#34d399');
            }
          }
        }
      }
    }
  });

  it('renders SmartTransferSvg across portal and drone kinds, 3 phases, heading angles, and optional outputNumber', () => {
    for (const theme of ALL_THEMES) {
      for (const kind of ALL_TRANSFER_KINDS) {
        for (const phase of ALL_TRANSFER_PHASES) {
          for (const outputNumber of [undefined, 47] as const) {
            for (const reducedMotion of [false, true] as const) {
              const props: SmartTransferSvgProps = {
                id: `xfer:${kind}:${phase}`,
                kind,
                phase,
                x: 310,
                y: 190,
                headingDeg: phase === 'transit' ? 135 : 0,
                theme,
                progress: 0.5,
                outputNumber,
                reducedMotion,
              };
              const html = renderToStaticMarkup(
                <svg>
                  <SmartTransferSvg {...props} />
                </svg>,
              );
              assertCleanRenderedSvg(html);
              expect(html).toContain('data-testid="smart-transfer"');
              expect(html).toContain(`data-transfer-kind="${kind}"`);
              expect(html).toContain(`data-transfer-phase="${phase}"`);
              expect(html).toContain('pointer-events="none"');
              expect(html).toContain('stroke-width="1.65"');

              if (kind === 'portal') {
                expect(html).toContain('data-testid="smart-transfer-portal"');
              } else {
                expect(html).toContain('data-testid="smart-transfer-drone"');
                expect(html).toContain('data-testid="smart-transfer-output-pod"');
                const rotorCount = (html.match(/data-testid="smart-transfer-rotor"/g) ?? []).length;
                expect(rotorCount).toBe(4);
              }

              if (outputNumber !== undefined) {
                expect(html).toContain('data-testid="smart-transfer-output-badge"');
                expect(extractVisibleText(html)).toContain('#47');
              } else {
                expect(html).not.toContain('data-testid="smart-transfer-output-badge"');
              }
            }
          }
        }
      }
    }
  });

  it('renders CelebrationEffectsSvg across all 4 celebration archetypes, 3 themes, and reducedMotion states', () => {
    for (const theme of ALL_THEMES) {
      for (const kind of ALL_CELEBRATION_KINDS) {
        for (const reducedMotion of [false, true] as const) {
          const props: CelebrationEffectsSvgProps = {
            id: `cel:${kind}`,
            kind,
            x: 185,
            y: 145,
            theme,
            progress: 0.6,
            reducedMotion,
          };
          const html = renderToStaticMarkup(
            <svg>
              <CelebrationEffectsSvg {...props} />
            </svg>,
          );
          assertCleanRenderedSvg(html);
          expect(html).toContain('data-testid="celebration-effect"');
          expect(html).toContain(`data-celebration-kind="${kind}"`);
          expect(html).toContain('pointer-events="none"');
          expect(html).toContain('stroke-width="1.65"');
        }
      }
    }
  });

  it('enforces static invariants across all Phase A files (Zero Emoji/Arrows, Zero CJK, Zero Store Imports, Hard Rule 13, GLOSSARY)', () => {
    const tsxFiles = [
      'apps/studio/src/components/stage/EphemeralHoloRigSvg.tsx',
      'apps/studio/src/components/furniture/OutputOutboxStation.tsx',
      'apps/studio/src/components/stage/VoiceProjectionSvg.tsx',
      'apps/studio/src/components/stage/AeroProbeOrbSvg.tsx',
      'apps/studio/src/components/stage/SmartTransferSvg.tsx',
      'apps/studio/src/components/stage/CelebrationEffectsSvg.tsx',
    ];

    const forbiddenFc = 'React.' + 'FC';
    const forbiddenDefault = 'export ' + 'default';
    const forbiddenInner = 'inner' + 'HTML';
    const forbiddenDangerous = 'dangerouslySet' + 'InnerHTML';
    const forbiddenCanvas = '<can' + 'vas';

    for (const relPath of tsxFiles) {
      const raw = fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
      const glossarySafe = raw.replace(/\.map\s*\(/g, '.iter(');
      expect(ZERO_EMOJI_AND_ARROWS_RE.test(raw), `Emoji or arrow in ${relPath}`).toBe(false);
      expect(CJK_RE.test(raw), `CJK in ${relPath}`).toBe(false);
      expect(STORE_IMPORT_RE.test(raw), `Store import in ${relPath}`).toBe(false);
      expect(raw.includes(forbiddenFc), `React FC in ${relPath}`).toBe(false);
      expect(raw.includes(forbiddenDefault), `Default export in ${relPath}`).toBe(false);
      expect(raw.includes(forbiddenInner), `DOM HTML setter in ${relPath}`).toBe(false);
      expect(raw.includes(forbiddenDangerous), `Dangerous HTML setter in ${relPath}`).toBe(false);
      expect(raw.includes(forbiddenCanvas), `Canvas tag in ${relPath}`).toBe(false);
      expect(BANNED_GLOSSARY_RE.test(glossarySafe), `Banned glossary word in ${relPath}`).toBe(
        false,
      );
      expect(HARD_RULE_13_FORBIDDEN_RE.test(raw), `Hard Rule 13 hit in ${relPath}`).toBe(false);
    }

    const cssRaw = fs.readFileSync(
      path.join(REPO_ROOT, 'apps/studio/src/components/stage/versionDVisuals.css'),
      'utf8',
    );
    expect(ZERO_EMOJI_AND_ARROWS_RE.test(cssRaw)).toBe(false);
    expect(CJK_RE.test(cssRaw)).toBe(false);
    expect(HARD_RULE_13_FORBIDDEN_RE.test(cssRaw)).toBe(false);
    expect(BANNED_GLOSSARY_RE.test(cssRaw)).toBe(false);
    expect(cssRaw).toContain('[data-reduced-motion="true"]');
    expect(cssRaw).toContain('body[data-freeze="true"]');
  });
});
