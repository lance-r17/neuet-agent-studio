import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Children, isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { THEMES } from '../../engine/themes';
import type { ThemeId } from '../../engine/types';
import {
  ActiveNowParallelDeck,
  type ActiveNowParallelDeckProps,
  type ActiveParallelAgentItem,
  OutputProvenanceStrip,
  type OutputProvenanceStripProps,
  SettledEventDurationPill,
  type SettledEventDurationPillProps,
  ThreadCardReplayControls,
  type ThreadCardReplayControlsProps,
} from '../panels/WorkflowChoreographyViews';
import {
  CarriedDossierFolio,
  type CarriedDossierFolioProps,
  CarriedOutputCase,
  type CarriedOutputCaseProps,
  DiagnosticAuditProbe,
  type DiagnosticAuditProbeProps,
  ReplayFootstepChevrons,
  type ReplayFootstepChevronsProps,
  type ReplayFootstepPoint,
  StagePosturePulseRing,
  type StagePosturePulseRingProps,
} from '../stage/ChoreographyGlyphs';
import {
  type PendingLiveGateNotice,
  STAGE_REPLAY_DIMMED_OPACITY,
  StageMemoryLens,
  type StageMemoryLensProps,
  StageReplayPill,
  type StageReplayPillProps,
} from '../stage/StageReplayChrome';

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(CURRENT_DIR, '../../..');

const ALL_THEMES: readonly ThemeId[] = ['daylight', 'cyber', 'watercolor'];

const ZERO_EMOJI_GATE_RE = new RegExp(
  [
    '[\\u{1F000}-\\u{1FAFF}]',
    '[\\u2600-\\u27BF]',
    '[\\u2B00-\\u2BFF]',
    '[\\uFE0F\\u200D]',
    '[\\u2713\\u2715\\u2726\\u25CF\\u25CB\\u2600\\u2615\\u26A0\\u26A1\\u2190\\u2192\\u21BB\\u23F0\\u{1F504}]',
  ].join('|'),
  'u',
);

const CJK_RE = /[\u4E00-\u9FFF\u3400-\u4DBF]/;

const BANNED_GLOSSARY_RE =
  /\b(?:seats?|workers?|bots?|sprites?|packets?|briefs?|artifacts?|deliverables?|maps?|nodes?|spaces?|zones?|auras?|buffs?|popups?|widgets?|chat\s+rooms?|tiles?)\b/i;

const RAW_TOKEN_LEAK_RE =
  /\b(?:role_[a-z_]+|mcp_[a-z_]+|term_[a-z_]+|proto_[a-z_]+|ui_[a-z_]+|orchestrator|builder|strategist|creator|auditor|run\.started|task\.assigned|tool\.invoked|dossier\.relayed|qa\.completed|hitl\.requested|hitl\.resolved|output\.archived)\b/;

const STORE_IMPORT_RE = /\bfrom\s*['"`][^'"`]*\/store(?:\/[^'"`]*)?['"`]/;

const CSS_CONTAINMENT_FORBIDDEN_RE =
  /@media\b|\bposition\s*:\s*['"]?fixed\b|\d*\.?\d+(?:s|l|d)?vw\b|\b(?:min-|max-)?w-screen\b/g;

function extractVisibleText(html: string): string {
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&gt;/g, '>')
    .replace(/&lt;/g, '<')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

function assertCleanRenderedHtml(html: string): void {
  const visibleText = extractVisibleText(html);
  expect(ZERO_EMOJI_GATE_RE.test(html)).toBe(false);
  expect(CJK_RE.test(html)).toBe(false);
  expect(BANNED_GLOSSARY_RE.test(visibleText)).toBe(false);
  expect(RAW_TOKEN_LEAK_RE.test(visibleText)).toBe(false);
}

function findElementByTestId(node: ReactNode, testId: string): ReactElement | null {
  if (!node) return null;
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findElementByTestId(child, testId);
      if (found) return found;
    }
    return null;
  }
  if (!isValidElement(node)) return null;
  const props = node.props as Record<string, unknown>;
  if (props['data-testid'] === testId) {
    return node;
  }
  if (props.children) {
    for (const child of Children.toArray(props.children as ReactNode)) {
      const found = findElementByTestId(child, testId);
      if (found) return found;
    }
  }
  return null;
}

describe('Issue #31 Phase 1 Spatial Choreography & Replay Visual Kit', () => {
  it('exports STAGE_REPLAY_DIMMED_OPACITY as 0.42', () => {
    expect(STAGE_REPLAY_DIMMED_OPACITY).toBe(0.42);
  });

  it('renders StageReplayPill across all 3 themes, speeds 2x/3x/4x, scrubbing, 100% hold Play Again, source timing, live updates, and nested interrupt chip', () => {
    for (const theme of ALL_THEMES) {
      for (const speed of [2, 3, 4] as const) {
        const notice: PendingLiveGateNotice = {
          runId: 'run-live-99',
          gateId: 'gate-spec-1',
        };
        const pillProps: StageReplayPillProps = {
          theme,
          actorLabel: 'Miro',
          targetLabel: 'Zoe',
          speed,
          progress: 0.45,
          paused: false,
          sourceElapsedMs: 1800,
          sourceDurationMs: 6400,
          unseenLiveEvents: speed === 2 ? 1 : 3,
          pendingLiveGateAlert: notice,
          reducedMotion: theme === 'cyber',
          compact: theme === 'watercolor',
          onSeek: vi.fn(),
          onSpeedChange: vi.fn(),
          onTogglePlayback: vi.fn(),
          onRestart: vi.fn(),
          onReturnToLive: vi.fn(),
          onJumpToLiveGate: vi.fn(),
        };

        const html = renderToStaticMarkup(<StageReplayPill {...pillProps} />);
        assertCleanRenderedHtml(html);

        expect(html).toContain('data-testid="stage-replay-pill"');
        expect(html).toContain(`data-theme="${theme}"`);
        expect(html).toContain(`data-replay-speed="${speed}"`);
        expect(html).toContain(`&gt;&gt; REPLAY ${speed}x`);
        expect(html).toContain('data-testid="stage-replay-route"');
        expect(html).toContain('Miro');
        expect(html).toContain('Zoe');
        expect(html).toContain('01.8s / 06.4s');
        expect(html).toContain('data-testid="stage-replay-scrubber"');
        expect(html).toContain('data-testid="stage-replay-return-live"');
        expect(html).toContain('Return to Live');
        expect(html).toContain('data-testid="stage-replay-jump-gate"');
        expect(html).toContain('! Needs Approval · Jump to Live');
        expect(html).toContain(speed === 2 ? '+1 live update' : '+3 live updates');
        expect(html).not.toContain('data-testid="stage-replay-restart"');
      }
    }

    // Unknown/null sourceDurationMs must NEVER fabricate elapsed latency; 100% progress shows Play Again
    const completedHtml = renderToStaticMarkup(
      <StageReplayPill
        theme="daylight"
        actorLabel="Kai"
        speed={3}
        progress={1.25}
        paused={true}
        sourceElapsedMs={null}
        sourceDurationMs={null}
        unseenLiveEvents={0}
        pendingLiveGateAlert={null}
        onSeek={vi.fn()}
        onSpeedChange={vi.fn()}
        onTogglePlayback={vi.fn()}
        onRestart={vi.fn()}
        onReturnToLive={vi.fn()}
      />,
    );
    assertCleanRenderedHtml(completedHtml);
    expect(completedHtml).toContain('data-replay-complete="true"');
    expect(completedHtml).toContain('data-replay-paused="true"');
    expect(completedHtml).toContain('data-testid="stage-replay-restart"');
    expect(completedHtml).toContain('Play Again');
    expect(completedHtml).toContain('Play');
    expect(completedHtml).not.toContain('data-testid="stage-replay-elapsed"');
    expect(completedHtml).not.toContain('data-testid="stage-replay-live-count"');
    expect(completedHtml).not.toContain('data-testid="stage-replay-jump-gate"');
  });

  it('invokes StageReplayPill callbacks and nests stage-replay-jump-gate inside stage-replay-pill', () => {
    const onSeek = vi.fn();
    const onSpeedChange = vi.fn();
    const onTogglePlayback = vi.fn();
    const onRestart = vi.fn();
    const onReturnToLive = vi.fn();
    const onJumpToLiveGate = vi.fn();

    const tree = StageReplayPill({
      theme: 'daylight',
      actorLabel: 'Ara',
      targetLabel: 'Kai',
      speed: 2,
      progress: 1,
      paused: true,
      pendingLiveGateAlert: { runId: 'r1', gateId: 'g1', label: 'Spec Gate' },
      onSeek,
      onSpeedChange,
      onTogglePlayback,
      onRestart,
      onReturnToLive,
      onJumpToLiveGate,
    });

    const toggleBtn = findElementByTestId(tree, 'stage-replay-toggle');
    const restartBtn = findElementByTestId(tree, 'stage-replay-restart');
    const scrubber = findElementByTestId(tree, 'stage-replay-scrubber');
    const speed4Btn = findElementByTestId(tree, 'stage-replay-speed-4');
    const returnLiveBtn = findElementByTestId(tree, 'stage-replay-return-live');
    const jumpGateBtn = findElementByTestId(tree, 'stage-replay-jump-gate');

    expect(toggleBtn).not.toBeNull();
    expect(restartBtn).not.toBeNull();
    expect(scrubber).not.toBeNull();
    expect(speed4Btn).not.toBeNull();
    expect(returnLiveBtn).not.toBeNull();
    expect(jumpGateBtn).not.toBeNull();

    (toggleBtn!.props as { onClick: () => void }).onClick();
    (restartBtn!.props as { onClick: () => void }).onClick();
    (scrubber!.props as { onChange: (ev: { target: { value: string } }) => void }).onChange({
      target: { value: '0.62' },
    });
    (speed4Btn!.props as { onClick: () => void }).onClick();
    (returnLiveBtn!.props as { onClick: () => void }).onClick();
    (jumpGateBtn!.props as { onClick: () => void }).onClick();

    expect(onTogglePlayback).toHaveBeenCalledTimes(1);
    expect(onRestart).toHaveBeenCalledTimes(1);
    expect(onSeek).toHaveBeenCalledWith(0.62);
    expect(onSpeedChange).toHaveBeenCalledWith(4);
    expect(onReturnToLive).toHaveBeenCalledTimes(1);
    expect(onJumpToLiveGate).toHaveBeenCalledTimes(1);

    // Fallback when onJumpToLiveGate is omitted routes to onReturnToLive
    const fallbackTree = StageReplayPill({
      theme: 'cyber',
      actorLabel: 'Ara',
      speed: 2,
      progress: 0.2,
      paused: false,
      pendingLiveGateAlert: { runId: 'r2', gateId: 'g2' },
      onSeek: vi.fn(),
      onSpeedChange: vi.fn(),
      onTogglePlayback: vi.fn(),
      onRestart: vi.fn(),
      onReturnToLive,
    });
    const fallbackJump = findElementByTestId(fallbackTree, 'stage-replay-jump-gate');
    (fallbackJump!.props as { onClick: () => void }).onClick();
    expect(onReturnToLive).toHaveBeenCalledTimes(2);
  });

  it('renders StageMemoryLens across all 3 themes and returns empty when inactive', () => {
    for (const theme of ALL_THEMES) {
      const activeProps: StageMemoryLensProps = {
        theme,
        reducedMotion: theme === 'cyber',
        active: true,
      };
      const html = renderToStaticMarkup(<StageMemoryLens {...activeProps} />);
      assertCleanRenderedHtml(html);
      expect(html).toContain('data-testid="stage-memory-lens"');
      expect(html).toContain(`data-theme="${theme}"`);
      expect(html).toContain('aria-hidden="true"');
    }

    const inactiveProps: StageMemoryLensProps = { theme: 'daylight', active: false };
    expect(renderToStaticMarkup(<StageMemoryLens {...inactiveProps} />)).toBe('');
  });

  it('renders all 5 declarative ChoreographyGlyphs across all 3 themes with ASCII-only SVG IDs', () => {
    const stepPoints: readonly ReplayFootstepPoint[] = [
      { x: 10, y: 12, angleDeg: 26.5, opacity: 0.9 },
      { x: 24, y: 19, angleDeg: 26.5 },
    ];

    for (const theme of ALL_THEMES) {
      const T = THEMES[theme];

      for (const variant of ['relay', 'review'] as const) {
        const folioProps: CarriedDossierFolioProps = {
          theme,
          T,
          variant,
          x: 16,
          y: -28,
          scale: 1,
        };
        const folioHtml = renderToStaticMarkup(
          <svg>
            <CarriedDossierFolio {...folioProps} />
          </svg>,
        );
        assertCleanRenderedHtml(folioHtml);
        expect(folioHtml).toContain('data-testid="glyph-carried-dossier"');
        expect(folioHtml).toContain(`data-folio-variant="${variant}"`);
        expect(folioHtml).toMatch(/id="dossier-folio-grad-[a-zA-Z0-9_-]+"/);
      }

      const outputProps: CarriedOutputCaseProps = {
        theme,
        T,
        outputNumber: 14,
        x: 20,
        y: -24,
      };
      const outputHtml = renderToStaticMarkup(
        <svg>
          <CarriedOutputCase {...outputProps} />
        </svg>,
      );
      assertCleanRenderedHtml(outputHtml);
      expect(outputHtml).toContain('data-testid="glyph-carried-output"');
      expect(outputHtml).toContain('#14');
      expect(outputHtml).toMatch(/id="output-case-grad-[a-zA-Z0-9_-]+"/);

      for (const verdict of ['PASS', 'REVISE'] as const) {
        const probeProps: DiagnosticAuditProbeProps = {
          theme,
          T,
          verdict,
          x: 120,
          y: 80,
          targetDx: 44,
          targetDy: -18,
          reducedMotion: verdict === 'REVISE',
        };
        const probeHtml = renderToStaticMarkup(
          <svg>
            <DiagnosticAuditProbe {...probeProps} />
          </svg>,
        );
        assertCleanRenderedHtml(probeHtml);
        expect(probeHtml).toContain('data-testid="glyph-audit-probe"');
        expect(probeHtml).toContain(`data-verdict="${verdict}"`);
        expect(probeHtml).toContain(verdict === 'PASS' ? 'QA PASS' : 'QA REVISE');
        expect(probeHtml).toMatch(/id="audit-cone-grad-[a-zA-Z0-9_-]+"/);
        if (verdict === 'REVISE') {
          expect(probeHtml).not.toContain('anim-dash');
        } else {
          expect(probeHtml).toContain('anim-dash');
        }
      }

      const chevronsProps: ReplayFootstepChevronsProps = {
        theme,
        T,
        steps: stepPoints,
        visible: true,
      };
      const chevronsHtml = renderToStaticMarkup(
        <svg>
          <ReplayFootstepChevrons {...chevronsProps} />
        </svg>,
      );
      assertCleanRenderedHtml(chevronsHtml);
      expect(chevronsHtml).toContain('data-testid="glyph-replay-chevrons"');
      expect(chevronsHtml).toContain('data-step-count="2"');

      for (const tone of ['needs_you', 'approved_seal'] as const) {
        const ringProps: StagePosturePulseRingProps = {
          theme,
          T,
          tone,
          x: 50,
          y: 25,
          reducedMotion: tone === 'approved_seal',
        };
        const ringHtml = renderToStaticMarkup(
          <svg>
            <StagePosturePulseRing {...ringProps} />
          </svg>,
        );
        assertCleanRenderedHtml(ringHtml);
        expect(ringHtml).toContain('data-testid="glyph-posture-ring"');
        expect(ringHtml).toContain(`data-ring-tone="${tone}"`);
        expect(ringHtml).toMatch(/id="posture-ring-grad-[a-zA-Z0-9_-]+"/);
        expect(ringHtml).toContain(
          tone === 'approved_seal' ? 'choreo-ring-static' : 'choreo-ring-pulse',
        );
      }
    }

    expect(
      renderToStaticMarkup(
        <svg>
          <ReplayFootstepChevrons theme="daylight" steps={stepPoints} visible={false} />
        </svg>,
      ),
    ).toBe('<svg></svg>');

    expect(
      renderToStaticMarkup(
        <svg>
          <ReplayFootstepChevrons theme="daylight" steps={[]} visible={true} />
        </svg>,
      ),
    ).toBe('<svg></svg>');
  });

  it('renders ActiveNowParallelDeck for 3 parallel Agents without aria-live, invokes onFocusAgent, and hides when empty', () => {
    const items: readonly ActiveParallelAgentItem[] = [
      {
        agentId: 'kai',
        agentName: 'Kai',
        roleId: 'builder',
        roleLabel: 'Builder',
        mcpId: 'mcp_sandbox',
        mcpLabel: 'Sandbox Pack',
        taskSummary: 'Compile stage choreography slices and runtime adapters',
        elapsedLabel: '04.2s',
        progress: 0.65,
      },
      {
        agentId: 'zoe',
        agentName: 'Zoe',
        roleId: 'creator',
        roleLabel: 'Creator',
        mcpId: 'mcp_stylus_bridge',
        mcpLabel: 'UI-Code Bridge',
        taskSummary: 'Tune Ligne Claire replay capsule tokens',
        elapsedLabel: '03.1s',
        progress: null,
      },
      {
        agentId: 'remi',
        agentName: 'Remi',
        roleId: 'strategist',
        roleLabel: 'Strategist',
        taskSummary: 'Verify citation telemetry streams',
        elapsedLabel: '01.9s',
      },
    ];

    for (const theme of ALL_THEMES) {
      const onFocusAgent = vi.fn();
      const deckProps: ActiveNowParallelDeckProps = {
        theme,
        items,
        compact: theme === 'watercolor',
        reducedMotion: theme === 'cyber',
        onFocusAgent,
      };
      const html = renderToStaticMarkup(<ActiveNowParallelDeck {...deckProps} />);
      assertCleanRenderedHtml(html);

      expect(html).toContain('data-testid="thread-active-now-deck"');
      expect(html).toContain('ACTIVE NOW · 3 PARALLEL AGENTS · 1x LIVE');
      expect(html).not.toContain('aria-live');
      expect(html).toContain('data-testid="active-now-row-kai"');
      expect(html).toContain('data-testid="active-now-row-zoe"');
      expect(html).toContain('data-testid="active-now-row-remi"');
      expect(html).toContain('data-testid="active-now-elapsed-kai"');
      expect(html).toContain('04.2s');
      expect(html).toContain('data-progress-mode="determinate"');
      expect(html).toContain('data-progress-mode="indeterminate"');
      expect(html).toContain('width:65%');
    }

    const onFocusAgent = vi.fn();
    const deckTree = ActiveNowParallelDeck({
      theme: 'daylight',
      items,
      onFocusAgent,
    });
    const zoeRow = findElementByTestId(deckTree, 'active-now-row-zoe');
    expect(zoeRow).not.toBeNull();
    (zoeRow!.props as { onClick: () => void }).onClick();
    expect(onFocusAgent).toHaveBeenCalledWith('zoe');

    expect(
      renderToStaticMarkup(
        <ActiveNowParallelDeck theme="daylight" items={[]} onFocusAgent={vi.fn()} />,
      ),
    ).toBe('');
  });

  it('renders SettledEventDurationPill only for valid non-negative finite durations', () => {
    const validCases: ReadonlyArray<{ ms: number; expected: string }> = [
      { ms: 420, expected: '420ms' },
      { ms: 1800, expected: '1.8s' },
      { ms: 72_000, expected: '1m 12s' },
    ];

    for (const theme of ALL_THEMES) {
      for (const tc of validCases) {
        const props: SettledEventDurationPillProps = {
          durationMs: tc.ms,
          theme,
          label: 'Run Duration',
        };
        const html = renderToStaticMarkup(<SettledEventDurationPill {...props} />);
        assertCleanRenderedHtml(html);
        expect(html).toContain('data-testid="thread-duration-pill"');
        expect(html).toContain(tc.expected);
      }
    }

    for (const invalid of [undefined, null, -5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(
        renderToStaticMarkup(
          <SettledEventDurationPill durationMs={invalid} theme="daylight" />,
        ),
      ).toBe('');
    }
  });

  it('renders ThreadCardReplayControls for replayable or active cards and hides non-replayable cards', () => {
    const onStartReplay = vi.fn();

    for (const theme of ALL_THEMES) {
      const settledProps: ThreadCardReplayControlsProps = {
        entryId: 'evt-10',
        theme,
        canReplay: true,
        isReplaying: false,
        onStartReplay,
      };
      const settledHtml = renderToStaticMarkup(<ThreadCardReplayControls {...settledProps} />);
      assertCleanRenderedHtml(settledHtml);
      expect(settledHtml).toContain('data-testid="thread-replay-btn-evt-10"');
      expect(settledHtml).toContain('Replay');
      expect(settledHtml).not.toContain('data-testid="thread-replay-hairline-evt-10"');

      const activeProps: ThreadCardReplayControlsProps = {
        entryId: 'evt-10',
        theme,
        canReplay: true,
        isReplaying: true,
        replayProgress: 0.78,
        reducedMotion: theme === 'cyber',
        onStartReplay,
      };
      const activeHtml = renderToStaticMarkup(<ThreadCardReplayControls {...activeProps} />);
      assertCleanRenderedHtml(activeHtml);
      expect(activeHtml).toContain('Replaying');
      expect(activeHtml).toContain('aria-pressed="true"');
      expect(activeHtml).toContain('data-testid="thread-replay-hairline-evt-10"');
      expect(activeHtml).toContain('width:78%');
    }

    const tree = ThreadCardReplayControls({
      entryId: 'evt-99',
      theme: 'daylight',
      canReplay: true,
      isReplaying: false,
      onStartReplay,
    });
    const replayBtn = findElementByTestId(tree, 'thread-replay-btn-evt-99');
    expect(replayBtn).not.toBeNull();
    (replayBtn!.props as { onClick: () => void }).onClick();
    expect(onStartReplay).toHaveBeenCalledWith('evt-99');

    expect(
      renderToStaticMarkup(
        <ThreadCardReplayControls
          entryId="evt-hidden"
          theme="daylight"
          canReplay={false}
          isReplaying={false}
          onStartReplay={vi.fn()}
        />,
      ),
    ).toBe('');
  });

  it('renders OutputProvenanceStrip only when provenance or actions exist and wires callbacks', () => {
    const onReplaySealing = vi.fn();
    const onViewRunInThread = vi.fn();

    for (const theme of ALL_THEMES) {
      const fullProps: OutputProvenanceStripProps = {
        outputNumber: 12,
        theme,
        canReplaySealing: true,
        canViewRun: true,
        provenanceStationLabel: 'Sealed at Output Outbox',
        onReplaySealing,
        onViewRunInThread,
      };
      const fullHtml = renderToStaticMarkup(<OutputProvenanceStrip {...fullProps} />);
      assertCleanRenderedHtml(fullHtml);
      expect(fullHtml).toContain('data-testid="output-provenance-strip-12"');
      expect(fullHtml).toContain('data-testid="output-provenance-station-12"');
      expect(fullHtml).toContain('Sealed at Output Outbox');
      expect(fullHtml).toContain('data-testid="output-replay-sealing-12"');
      expect(fullHtml).toContain('Replay Sealing');
      expect(fullHtml).toContain('data-testid="output-view-run-12"');
      expect(fullHtml).toContain('View Run in Thread');
    }

    const onlyViewHtml = renderToStaticMarkup(
      <OutputProvenanceStrip
        outputNumber={7}
        theme="daylight"
        canReplaySealing={false}
        canViewRun={true}
        onViewRunInThread={onViewRunInThread}
      />,
    );
    expect(onlyViewHtml).toContain('data-testid="output-view-run-7"');
    expect(onlyViewHtml).not.toContain('data-testid="output-replay-sealing-7"');
    expect(onlyViewHtml).not.toContain('data-testid="output-provenance-station-7"');

    const tree = OutputProvenanceStrip({
      outputNumber: 3,
      theme: 'cyber',
      canReplaySealing: true,
      canViewRun: true,
      onReplaySealing,
      onViewRunInThread,
    });
    const sealBtn = findElementByTestId(tree, 'output-replay-sealing-3');
    const viewBtn = findElementByTestId(tree, 'output-view-run-3');
    (sealBtn!.props as { onClick: () => void }).onClick();
    (viewBtn!.props as { onClick: () => void }).onClick();
    expect(onReplaySealing).toHaveBeenCalledTimes(1);
    expect(onViewRunInThread).toHaveBeenCalledTimes(1);

    expect(
      renderToStaticMarkup(
        <OutputProvenanceStrip
          outputNumber={1}
          theme="daylight"
          canReplaySealing={false}
          canViewRun={false}
          provenanceStationLabel="   "
        />,
      ),
    ).toBe('');
  });

  it('enforces strict static invariants across all Phase 1 files (Zero Emoji, Zero CJK, Zero Store Imports, Hard Rule 13, GLOSSARY)', () => {
    const componentFiles = [
      'src/components/stage/StageReplayChrome.tsx',
      'src/components/stage/ChoreographyGlyphs.tsx',
      'src/components/panels/WorkflowChoreographyViews.tsx',
    ];

    for (const relPath of componentFiles) {
      const raw = fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
      const glossaryCheckSource = raw.replace(/\.map\s*\(/g, '.iter(');
      expect(ZERO_EMOJI_GATE_RE.test(raw), `Zero-emoji violation in ${relPath}`).toBe(false);
      expect(CJK_RE.test(raw), `CJK violation in ${relPath}`).toBe(false);
      expect(STORE_IMPORT_RE.test(raw), `Forbidden store import in ${relPath}`).toBe(false);
      expect(raw.includes('React.FC'), `Forbidden React.FC in ${relPath}`).toBe(false);
      expect(raw.includes('export default'), `Forbidden export default in ${relPath}`).toBe(false);
      expect(raw.includes('dangerouslySetInnerHTML'), `Forbidden innerHTML in ${relPath}`).toBe(false);
      expect(
        BANNED_GLOSSARY_RE.test(glossaryCheckSource),
        `Banned GLOSSARY term in ${relPath}`,
      ).toBe(false);
    }

    const cssRaw = fs.readFileSync(path.join(REPO_ROOT, 'src/components/choreography.css'), 'utf8');
    expect(ZERO_EMOJI_GATE_RE.test(cssRaw)).toBe(false);
    expect(CJK_RE.test(cssRaw)).toBe(false);
    expect(CSS_CONTAINMENT_FORBIDDEN_RE.test(cssRaw)).toBe(false);
    const cssClassSelectors = cssRaw.match(/\.[a-zA-Z][a-zA-Z0-9_-]*/g) ?? [];
    expect(cssClassSelectors.length).toBeGreaterThan(0);
    for (const selector of cssClassSelectors) {
      expect(
        BANNED_GLOSSARY_RE.test(selector),
        `Banned GLOSSARY term in CSS class ${selector}`,
      ).toBe(false);
    }
    const cssComments = cssRaw.match(/\/\*[\s\S]*?\*\//g) ?? [];
    for (const comment of cssComments) {
      expect(
        BANNED_GLOSSARY_RE.test(comment),
        `Banned GLOSSARY term in CSS comment ${comment}`,
      ).toBe(false);
    }
    expect(cssRaw).toContain('@container desktop-shell (max-width: 1279px)');
    expect(cssRaw).toContain('[data-reduced-motion="true"]');
    expect(cssRaw).toContain('position: absolute;');
    expect(cssRaw).toContain('pointer-events: none;');
  });
});
