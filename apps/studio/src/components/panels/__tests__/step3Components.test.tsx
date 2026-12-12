import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { AGENT_ORDER, createDefaultLoadout } from '../../../engine/catalog';
import { scanSourceForViewportViolations } from '../../../engine/__tests__/viewportContainmentGate.test';
import type {
  AgentId,
  AgentLoadout,
  ApprovalGateDecision,
  ApprovalGateKind,
  ArchivedOutputEntry,
  AuditVerdict,
  HarnessScenarioParam,
  MobileAgentSubTab,
  PendingApprovalGate,
  RuntimeEvent,
  RuntimeEventType,
  ScenarioOptionItem,
  ScenarioPresetId,
  StudioInspectorTab,
  ThemeId,
  ThreadEntry,
  WorkflowRunStatus,
} from '../../../engine/types';
import {
  ApprovalGateOverlayCard,
  type ApprovalGateOverlayCardProps,
} from '../../stage/ApprovalGateOverlayCard';
import {
  CommandBarComposer,
  type CommandBarComposerProps,
  CommandTargetSegment,
} from '../CommandBarComposer';
import {
  attachActiveNowInterval,
  computeActiveParallelElapsedMs,
  MobileAgentSubTabBar,
  type MobileAgentSubTabBarProps,
  OutputsPanelContent,
  type OutputsPanelContentProps,
  ThreadPanelContent,
  type ThreadPanelContentProps,
} from '../WorkflowPanels';
import { createWorkspaceStore } from '../../../store/createWorkspaceStore';

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(CURRENT_DIR, '../../../../../..');

const ALL_THEMES: readonly ThemeId[] = ['daylight', 'watercolor', 'cyber'];

const ALL_RUN_STATUSES: readonly WorkflowRunStatus[] = [
  'idle',
  'running',
  'awaiting_approval',
  'completed',
];

const ALL_GATE_KINDS: readonly ApprovalGateKind[] = [
  'pre_publish',
  'spec_signoff',
  'merge_signoff',
];

const ALL_EVENT_TYPES: readonly RuntimeEventType[] = [
  'run.started',
  'task.assigned',
  'tool.invoked',
  'dossier.relayed',
  'qa.completed',
  'hitl.requested',
  'hitl.resolved',
  'output.archived',
];

const ALL_SCENARIO_IDS: readonly ScenarioPresetId[] = [
  'launch_campaign',
  'full_stack_feature',
  'factory_issue_4',
  'factory_issue_2',
  'factory_issue_3',
  'factory_issue_23',
];

const ZERO_EMOJI_ARROW_CJK_RE = new RegExp(
  [
    '[\\u{1F000}-\\u{1FAFF}]',
    '[\\u2600-\\u27BF]',
    '[\\u2B00-\\u2BFF]',
    '[\\u4E00-\\u9FFF]',
    '[\\uFE0F\\u200D]',
    '[\\u2713\\u2715\\u2726\\u25CF\\u25CB\\u2600\\u2615\\u26A0\\u26A1\\u2190\\u2192\\u21BB\\u23F0\\u{1F504}]',
  ].join('|'),
  'u',
);

const BANNED_GLOSSARY_RE =
  /\b(?:deliverables?|artifacts?|popups?|modal\s+alerts?|briefs?|packets?|auras?|buffs?|zones?|widgets?|workers?|sprites?)\b/i;

const LEAKED_DOMAIN_PREFIX_RE = /\b(?:term|mcp|proto|role)_[a-z0-9_]+\b/;
const LEAKED_RAW_ROLE_ID_RE = /\b(?:orchestrator|builder|strategist|creator|auditor)\b/;
const LEAKED_SNAKE_STATE_RE =
  /\b(?:awaiting_approval|pre_publish|spec_signoff|merge_signoff)\b/;

function buildAllLoadouts(): Record<AgentId, AgentLoadout> {
  const map = {} as Record<AgentId, AgentLoadout>;
  for (const id of AGENT_ORDER) {
    map[id] = createDefaultLoadout(id);
  }
  return map;
}

const SAMPLE_SCENARIOS: ScenarioOptionItem[] = [
  {
    id: 'launch_campaign',
    label: 'September Launch Campaign',
    badge: '4-Step HITL',
    description: 'Strategist research Dossier to Creator draft, QA scan, and Approval Gate.',
    kind: 'scenario',
  },
  {
    id: 'full_stack_feature',
    label: 'Full-Stack Spatial Feature',
    badge: '5-Role Loop',
    description: 'Orchestrator decomposes work across Strategist, Creator, Builder, and Auditor.',
    kind: 'scenario',
  },
  {
    id: 'factory_issue_4',
    label: 'Sprint #4: Spatial Loops & Outbox',
    badge: '16 Events',
    description: 'Replay PR #25 with Auditor REVISE -> PASS loop and Gate 2 sign-off.',
    kind: 'factory_replay',
  },
  {
    id: 'factory_issue_2',
    label: 'Sprint #2: Zero-Emoji Vector Kit',
    badge: '11 Events',
    description: 'Replay PR #11 across 80 vector glyphs and 10 Agent portraits.',
    kind: 'factory_replay',
  },
  {
    id: 'factory_issue_3',
    label: 'Sprint #3: Role-Locked Loadouts',
    badge: '16 Events',
    description: 'Replay PR #22 with Gate 1 Spec sign-off and GLOSSARY audit revision.',
    kind: 'factory_replay',
  },
  {
    id: 'factory_issue_23',
    label: 'Sprint #23: 2D Viewport Containment',
    badge: '26 Events',
    description: 'Replay PR #24 hardware telemetry probe and clip-safe lock.',
    kind: 'factory_replay',
  },
];

function assertCleanRenderedHtml(html: string, context: string): void {
  expect(
    ZERO_EMOJI_ARROW_CJK_RE.test(html),
    `Forbidden emoji, dingbat, arrow, or CJK in HTML (${context})`,
  ).toBe(false);

  const visibleText = html.replace(/<[^>]+>/g, ' ');
  expect(
    BANNED_GLOSSARY_RE.test(visibleText),
    `Banned GLOSSARY term in visible text (${context}): ${visibleText}`,
  ).toBe(false);
  expect(
    LEAKED_DOMAIN_PREFIX_RE.test(visibleText),
    `Leaked term_/mcp_/proto_/role_ token in visible text (${context})`,
  ).toBe(false);
  expect(
    LEAKED_RAW_ROLE_ID_RE.test(visibleText),
    `Leaked lowercase RoleId in visible text (${context}): ${visibleText}`,
  ).toBe(false);
  expect(
    LEAKED_SNAKE_STATE_RE.test(visibleText),
    `Leaked raw status/gate snake_case token in visible text (${context})`,
  ).toBe(false);

  for (const eventType of ALL_EVENT_TYPES) {
    expect(
      visibleText.includes(eventType),
      `Raw RuntimeEventType "${eventType}" leaked into visible text (${context})`,
    ).toBe(false);
  }

  for (const scenarioId of ALL_SCENARIO_IDS) {
    expect(
      visibleText.includes(scenarioId),
      `Raw ScenarioPresetId "${scenarioId}" leaked into visible text (${context})`,
    ).toBe(false);
  }
}

function findElementByProp(
  node: unknown,
  propName: string,
  expectedValue: unknown,
): React.ReactElement<Record<string, unknown>> | null {
  if (!node || typeof node !== 'object') return null;
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findElementByProp(child, propName, expectedValue);
      if (found) return found;
    }
    return null;
  }
  if (React.isValidElement<Record<string, unknown>>(node)) {
    if (node.props[propName] === expectedValue) {
      return node;
    }
    return findElementByProp(node.props.children, propName, expectedValue);
  }
  return null;
}

describe('Step 3 Domain Type Contracts & Factory JSONL Trace Compatibility', () => {
  it('exercises StudioInspectorTab, MobileAgentSubTab, HarnessScenarioParam, ApprovalGateDecision, AuditVerdict, and 8-variant RuntimeEvent union', () => {
    const studioTabs: readonly StudioInspectorTab[] = ['inspector', 'thread', 'outputs', 'roster'];
    const mobileSubTabs: readonly MobileAgentSubTab[] = ['inspector', 'thread', 'outputs'];
    const harnessParams: readonly HarnessScenarioParam[] = [
      'hitl',
      'completed',
      'factory4',
      'factory2',
    ];
    const decisions: readonly ApprovalGateDecision[] = ['approved', 'revisions_requested'];
    const verdicts: readonly AuditVerdict[] = ['PASS', 'REVISE'];

    expect(studioTabs).toHaveLength(4);
    expect(mobileSubTabs).toHaveLength(3);
    expect(harnessParams).toHaveLength(4);
    expect(decisions).toHaveLength(2);
    expect(verdicts).toHaveLength(2);

    const sampleEvents: readonly RuntimeEvent[] = [
      {
        ts: '2026-12-02T10:00:00Z',
        runId: 'run_1',
        event: 'run.started',
        scenarioId: 'launch_campaign',
        target: 'squad',
        summary: 'Started September Launch Campaign workflow.',
      },
      {
        ts: '2026-12-02T10:01:00Z',
        runId: 'run_1',
        event: 'task.assigned',
        from: 'ara',
        to: 'remi',
        role: 'strategist',
        mcp: 'mcp_search',
        station: 'board',
        summary: 'Assigned live search telemetry analysis to Remi.',
      },
      {
        ts: '2026-12-02T10:02:00Z',
        runId: 'run_1',
        event: 'tool.invoked',
        agentId: 'kai',
        role: 'builder',
        mcp: 'mcp_sandbox',
        tool: 'container_preview_build',
        summary: 'Executed isolated preview build in container sandbox.',
      },
      {
        ts: '2026-12-02T10:03:00Z',
        runId: 'run_1',
        event: 'dossier.relayed',
        from: 'remi',
        to: 'miro',
        role: 'strategist',
        dossierKind: 'research',
        delivered: true,
        summary: 'Relayed cited conversion Dossier to Miro.',
      },
      {
        ts: '2026-12-02T10:04:00Z',
        runId: 'run_1',
        event: 'qa.completed',
        from: 'ace',
        to: 'miro',
        role: 'auditor',
        verdict: 'PASS',
        auditEngine: 'pi',
        summary: 'Stamped QA PASS after over-the-shoulder assertion scan.',
      },
      {
        ts: '2026-12-02T10:05:00Z',
        runId: 'run_1',
        event: 'hitl.requested',
        from: 'miro',
        to: 'owner',
        role: 'creator',
        gateId: 'gate_1',
        gateKind: 'pre_publish',
        qaVerified: true,
        summary: 'Paused at Pre-Publish Approval Gate.',
      },
      {
        ts: '2026-12-02T10:06:00Z',
        runId: 'run_1',
        event: 'hitl.resolved',
        from: 'owner',
        to: 'miro',
        role: 'creator',
        gateId: 'gate_1',
        gateKind: 'pre_publish',
        decision: 'approved',
        summary: 'Human approved campaign release.',
      },
      {
        ts: '2026-12-02T10:07:00Z',
        runId: 'run_1',
        event: 'output.archived',
        from: 'miro',
        to: 'archive',
        role: 'creator',
        outputNumber: 9,
        outputTitle: 'Q3 Launch Copy Deck',
        qaVerified: true,
        destinationLabel: 'Output Outbox (Arcade & Supply)',
        summary: 'Sealed OUTPUT #9 at Output Outbox.',
      },
    ];

    expect(sampleEvents.map((e) => e.event)).toEqual(ALL_EVENT_TYPES);

    // Parse real docs/factory/traces/issue-4.jsonl lines as RuntimeEvent
    const issue4Path = path.join(REPO_ROOT, 'docs/factory/traces/issue-4.jsonl');
    const parsedTrace: RuntimeEvent[] = fs
      .readFileSync(issue4Path, 'utf8')
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line) as RuntimeEvent);

    expect(parsedTrace.length).toBeGreaterThanOrEqual(16);
    expect(parsedTrace.some((ev) => ev.event === 'qa.completed' && ev.verdict === 'REVISE')).toBe(
      true,
    );
    expect(parsedTrace.some((ev) => ev.event === 'qa.completed' && ev.verdict === 'PASS')).toBe(
      true,
    );
    expect(parsedTrace.some((ev) => ev.event === 'output.archived')).toBe(true);
  });
});

describe('ApprovalGateOverlayCard', () => {
  it('renders NEEDS YOU status, human-readable gate kinds, QA PASS seal, 268px desktop & 244px mobile widths, and revise input across all 3 themes', () => {
    for (const theme of ALL_THEMES) {
      for (const gateKind of ALL_GATE_KINDS) {
        const gate: PendingApprovalGate = {
          gateId: `gate_${gateKind}`,
          runId: 'run_step3',
          agentId: 'miro',
          role: 'creator',
          gateKind,
          title: 'September Launch Multi-Channel Copy',
          summary: 'Awaiting human sign-off before sealing Output #9 into the workspace archive.',
          draftMarkdown: '## Launch Headline\n- Verified conversion metrics',
          qaVerified: gateKind !== 'spec_signoff',
          revisionCount: gateKind === 'merge_signoff' ? 2 : 0,
        };

        const desktopProps: ApprovalGateOverlayCardProps = {
          gate,
          agentName: 'Miro',
          left: 412,
          top: 184,
          theme,
          reviseOpen: false,
          onReviewDraft: () => {},
          onApprove: () => {},
          onRequestRevisions: () => {},
        };

        const closedHtml = renderToStaticMarkup(<ApprovalGateOverlayCard {...desktopProps} />);
        assertCleanRenderedHtml(closedHtml, `gate-closed-${theme}-${gateKind}`);
        expect(closedHtml).toContain('data-testid="approval-gate-card"');
        expect(closedHtml).toContain(`data-gate-id="gate_${gateKind}"`);
        expect(closedHtml).toContain('data-agent-id="miro"');
        expect(closedHtml).toContain(`data-gate-kind="${gateKind}"`);
        expect(closedHtml).toContain(`data-theme="${theme}"`);
        expect(closedHtml).toContain('position:absolute');
        expect(closedHtml).toContain('width:268px');
        expect(closedHtml).toContain('NEEDS YOU');
        expect(closedHtml).toContain('Miro | Creator');
        expect(closedHtml).toContain('data-portrait-agent="miro"');
        expect(closedHtml).toContain('data-testid="approval-gate-review-btn"');
        expect(closedHtml).toContain('Review Draft');
        expect(closedHtml).toContain('data-testid="approval-gate-approve-btn"');
        expect(closedHtml).toContain('Approve &amp; Publish');
        expect(closedHtml).toContain('data-testid="approval-gate-revise-toggle"');
        expect(closedHtml).not.toContain('data-testid="approval-gate-revise-input"');

        if (gate.qaVerified) {
          expect(closedHtml).toContain('data-testid="approval-gate-qa-badge"');
          expect(closedHtml).toContain('QA PASS');
        } else {
          expect(closedHtml).not.toContain('data-testid="approval-gate-qa-badge"');
        }

        if (gateKind === 'merge_signoff') {
          expect(closedHtml).toContain('Merge Sign-Off');
          expect(closedHtml).toContain('Rev #2');
        } else if (gateKind === 'pre_publish') {
          expect(closedHtml).toContain('Pre-Publish');
        } else {
          expect(closedHtml).toContain('Spec Sign-Off');
        }

        // Mobile 244px width with reviseOpen=true
        const mobileOpenHtml = renderToStaticMarkup(
          <ApprovalGateOverlayCard {...desktopProps} width={244} reviseOpen />,
        );
        assertCleanRenderedHtml(mobileOpenHtml, `gate-open-mobile-${theme}-${gateKind}`);
        expect(mobileOpenHtml).toContain('width:244px');
        expect(mobileOpenHtml).toContain('data-testid="approval-gate-revise-input"');
        expect(mobileOpenHtml).toContain('data-testid="approval-gate-revise-submit"');
      }
    }
  });
});

describe('CommandBarComposer', () => {
  const loadouts = buildAllLoadouts();
  const activeAgents: AgentId[] = ['ara', 'miro', 'remi', 'zoe', 'kai', 'leo'];

  it('renders @Squad and @Agent mentions, all WorkflowRunStatus submit labels, and upward Target/Scenario/Replay popover across all 3 themes', () => {
    for (const theme of ALL_THEMES) {
      for (const runStatus of ALL_RUN_STATUSES) {
        const closedProps: CommandBarComposerProps = {
          selectedAgentId: runStatus === 'idle' ? 'miro' : 'zoe',
          selectedMention: runStatus === 'idle' ? 'squad' : 'zoe',
          activeAgentIds: activeAgents,
          agentLoadouts: loadouts,
          promptValue: 'Coordinate launch assets and run QA scan',
          runStatus,
          popoverKind: null,
          scenarios: SAMPLE_SCENARIOS,
          theme,
          onPromptChange: () => {},
          onSelectMention: () => {},
          onTogglePopover: () => {},
          onSelectScenario: () => {},
          onSubmitPrompt: () => {},
        };

        const closedHtml = renderToStaticMarkup(<CommandBarComposer {...closedProps} />);
        assertCleanRenderedHtml(closedHtml, `composer-closed-${theme}-${runStatus}`);
        expect(closedHtml).toContain('data-testid="command-bar-composer"');
        expect(closedHtml).toContain(`data-run-status="${runStatus}"`);
        expect(closedHtml).toContain('data-testid="command-target-group"');
        expect(closedHtml).toContain('data-testid="command-target-squad"');
        expect(closedHtml).toContain('data-testid="command-target-selected"');
        expect(closedHtml).toContain('data-testid="command-agent-switcher-btn"');
        expect(closedHtml).toContain('data-testid="command-prompt-input"');
        expect(closedHtml).toContain('data-testid="command-presets-btn"');
        expect(closedHtml).toContain('data-testid="command-submit-btn"');
        expect(closedHtml).not.toContain('data-testid="command-mention-btn"');
        expect(closedHtml).not.toContain('data-testid="command-mention-popover"');
        expect(closedHtml).not.toContain('data-testid="command-agent-popover"');
        expect(closedHtml).not.toContain('data-testid="command-presets-popover"');

        if (runStatus === 'idle') {
          expect(closedHtml).toContain('@Squad');
          expect(closedHtml).toContain('@Miro');
          expect(closedHtml).toContain('data-portrait-agent="miro"');
          expect(closedHtml).toContain('data-vector-icon="ui_people"');
          expect(closedHtml).toMatch(/data-testid="command-target-squad"[^>]*aria-pressed="true"/);
          expect(closedHtml).toMatch(/data-testid="command-target-selected"[^>]*aria-pressed="false"/);
          expect(closedHtml).toContain('>Run<');
        } else if (runStatus === 'running') {
          expect(closedHtml).toContain('@Zoe');
          expect(closedHtml).toContain('data-portrait-agent="zoe"');
          expect(closedHtml).toMatch(/data-testid="command-target-squad"[^>]*aria-pressed="false"/);
          expect(closedHtml).toMatch(/data-testid="command-target-selected"[^>]*aria-pressed="true"/);
          expect(closedHtml).toContain('>Running...<');
        } else if (runStatus === 'awaiting_approval') {
          expect(closedHtml).toContain('>Paused<');
        } else {
          expect(closedHtml).toContain('>Run<');
        }
      }

      const agentOpenHtml = renderToStaticMarkup(
        <CommandBarComposer
          selectedAgentId="ara"
          selectedMention="ara"
          activeAgentIds={activeAgents}
          agentLoadouts={loadouts}
          promptValue=""
          runStatus="idle"
          popoverKind="agent"
          compact
          scenarios={SAMPLE_SCENARIOS}
          theme={theme}
          onPromptChange={() => {}}
          onSelectMention={() => {}}
          onTogglePopover={() => {}}
          onSelectScenario={() => {}}
          onSubmitPrompt={() => {}}
        />,
      );

      assertCleanRenderedHtml(agentOpenHtml, `composer-agent-open-${theme}`);
      expect(agentOpenHtml).toContain('data-testid="command-agent-popover"');
      expect(agentOpenHtml).not.toContain('data-testid="command-presets-popover"');
      expect(agentOpenHtml).not.toContain('data-testid="mention-option-squad"');
      expect(agentOpenHtml).not.toContain('data-testid="scenario-option-');
      for (const agentId of activeAgents) {
        expect(agentOpenHtml).toContain(`data-testid="mention-option-${agentId}"`);
      }

      const presetsOpenHtml = renderToStaticMarkup(
        <CommandBarComposer
          selectedAgentId="ara"
          selectedMention="squad"
          activeAgentIds={activeAgents}
          agentLoadouts={loadouts}
          promptValue=""
          runStatus="idle"
          popoverKind="presets"
          compact
          scenarios={SAMPLE_SCENARIOS}
          theme={theme}
          onPromptChange={() => {}}
          onSelectMention={() => {}}
          onTogglePopover={() => {}}
          onSelectScenario={() => {}}
          onSubmitPrompt={() => {}}
        />,
      );

      assertCleanRenderedHtml(presetsOpenHtml, `composer-presets-open-${theme}`);
      expect(presetsOpenHtml).toContain('data-testid="command-presets-popover"');
      expect(presetsOpenHtml).not.toContain('data-testid="command-agent-popover"');
      expect(presetsOpenHtml).not.toContain('data-testid="mention-option-');
      for (const sc of SAMPLE_SCENARIOS) {
        expect(presetsOpenHtml).toContain(`data-testid="scenario-option-${sc.id}"`);
        expect(presetsOpenHtml).toContain(sc.label.replace(/&/g, '&amp;'));
      }
      expect(presetsOpenHtml).toContain('Factory Sprint Replays');
    }

    const stageSegmentHtml = renderToStaticMarkup(
      <CommandTargetSegment
        selectedAgentId="kai"
        selectedMention="squad"
        theme="cyber"
        compact
        showAgentSwitcher={false}
        onSelectMention={() => {}}
      />,
    );
    expect(stageSegmentHtml).toContain('data-testid="command-target-squad"');
    expect(stageSegmentHtml).toContain('data-testid="command-target-selected"');
    expect(stageSegmentHtml).toContain('@Kai');
    expect(stageSegmentHtml).not.toContain('data-testid="command-agent-switcher-btn"');
  });

  it('wires CommandTargetSegment callbacks directly and keeps CommandBarComposer aria-controls synchronized across compact and desktop renders', () => {
    const onSelectMention = vi.fn<(target: AgentId | 'squad') => void>();
    const onToggleAgentPopover = vi.fn();

    const segTree = CommandTargetSegment({
      selectedAgentId: 'kai',
      selectedMention: 'squad',
      theme: 'cyber',
      showAgentSwitcher: true,
      agentPopoverOpen: false,
      agentPopoverId: 'seg-agent-pop',
      onSelectMention,
      onToggleAgentPopover,
    });

    (
      findElementByProp(segTree, 'data-testid', 'command-target-squad')!.props
        .onClick as () => void
    )();
    (
      findElementByProp(segTree, 'data-testid', 'command-target-selected')!.props
        .onClick as () => void
    )();
    (
      findElementByProp(segTree, 'data-testid', 'command-agent-switcher-btn')!.props
        .onClick as () => void
    )();
    expect(onSelectMention).toHaveBeenNthCalledWith(1, 'squad');
    expect(onSelectMention).toHaveBeenNthCalledWith(2, 'kai');
    expect(onToggleAgentPopover).toHaveBeenCalledTimes(1);

    const desktopAgentHtml = renderToStaticMarkup(
      <CommandBarComposer
        selectedAgentId="ara"
        selectedMention="squad"
        activeAgentIds={['ara', 'kai']}
        agentLoadouts={loadouts}
        promptValue="Ship it"
        runStatus="idle"
        popoverKind="agent"
        scenarios={SAMPLE_SCENARIOS}
        theme="cyber"
        onPromptChange={() => {}}
        onSelectMention={() => {}}
        onTogglePopover={() => {}}
        onSelectScenario={() => {}}
        onSubmitPrompt={() => {}}
      />,
    );
    const agentPopIdMatch = desktopAgentHtml.match(
      /id="([^"]+)"[^>]*data-testid="command-agent-popover"/,
    );
    expect(agentPopIdMatch).not.toBeNull();
    expect(desktopAgentHtml).toContain(`aria-controls="${agentPopIdMatch![1]}"`);
    expect(desktopAgentHtml).toMatch(/data-testid="command-agent-switcher-btn"[^>]*aria-expanded="true"/);
    expect(desktopAgentHtml).toMatch(/data-testid="command-presets-btn"[^>]*aria-expanded="false"/);

    const desktopPresetsHtml = renderToStaticMarkup(
      <CommandBarComposer
        selectedAgentId="ara"
        selectedMention="ara"
        activeAgentIds={['ara', 'kai']}
        agentLoadouts={loadouts}
        promptValue="Ship it"
        runStatus="idle"
        popoverKind="presets"
        scenarios={SAMPLE_SCENARIOS}
        theme="daylight"
        onPromptChange={() => {}}
        onSelectMention={() => {}}
        onTogglePopover={() => {}}
        onSelectScenario={() => {}}
        onSubmitPrompt={() => {}}
      />,
    );
    const presetsPopIdMatch = desktopPresetsHtml.match(
      /id="([^"]+)"[^>]*data-testid="command-presets-popover"/,
    );
    expect(presetsPopIdMatch).not.toBeNull();
    expect(desktopPresetsHtml).toContain(`aria-controls="${presetsPopIdMatch![1]}"`);
    expect(desktopPresetsHtml).toMatch(/data-testid="command-presets-btn"[^>]*aria-expanded="true"/);
    expect(desktopPresetsHtml).toMatch(/data-testid="command-agent-switcher-btn"[^>]*aria-expanded="false"/);
  });
});

describe('ThreadPanelContent, OutputsPanelContent & MobileAgentSubTabBar', () => {
  const sampleEntries: ThreadEntry[] = [
    {
      id: 'ev_1',
      ts: '2026-12-02T10:16:00Z',
      lifecycle: 'completed',
      startedAt: '2026-12-02T10:15:56Z',
      endedAt: '2026-12-02T10:16:00Z',
      runId: 'run_4',
      eventType: 'run.started',
      title: 'Sprint #4 Replay Initialized',
      summary: 'Loaded 5-Role Software Factory trace onto the Floorplan.',
      fromAgentId: 'ara',
      role: 'orchestrator',
    },
    {
      id: 'ev_2',
      ts: '2026-12-02T10:16:30Z',
      lifecycle: 'completed',
      startedAt: '2026-12-02T10:16:00Z',
      endedAt: '2026-12-02T10:16:30Z',
      runId: 'run_4',
      eventType: 'task.assigned',
      title: 'Spec Check Assigned',
      summary: 'Ara routed Issue #4 domain and spatial loop audit to Miro.',
      fromAgentId: 'ara',
      toAgentId: 'miro',
      role: 'strategist',
    },
    {
      id: 'ev_3',
      ts: '2026-12-02T10:49:10Z',
      lifecycle: 'completed',
      startedAt: '2026-12-02T10:49:00Z',
      endedAt: '2026-12-02T10:49:10Z',
      runId: 'run_4',
      eventType: 'tool.invoked',
      title: 'Sandbox Verification Run',
      summary: 'Kai executed Vitest and Playwright checks inside the container rig.',
      fromAgentId: 'kai',
      role: 'builder',
      mcp: 'mcp_sandbox',
    },
    {
      id: 'ev_4',
      ts: '2026-12-02T11:31:06Z',
      lifecycle: 'completed',
      startedAt: '2026-12-02T11:30:54Z',
      endedAt: '2026-12-02T11:31:06Z',
      runId: 'run_4',
      eventType: 'dossier.relayed',
      title: 'Implementation Dossier Relayed',
      summary: 'Kai relayed PR #25 implementation Dossier to Ara across Room Modules.',
      fromAgentId: 'kai',
      toAgentId: 'ara',
      role: 'builder',
      pr: 25,
      delivered: true,
    },
    {
      id: 'ev_5',
      ts: '2026-12-02T11:41:07Z',
      lifecycle: 'completed',
      startedAt: '2026-12-02T11:40:55Z',
      endedAt: '2026-12-02T11:41:07Z',
      runId: 'run_4',
      eventType: 'qa.completed',
      title: 'Multimodal PNG Audit Verdict',
      summary: 'Leo flagged foreground stage readout overlap on initial pass.',
      fromAgentId: 'leo',
      toAgentId: 'ara',
      role: 'auditor',
      verdict: 'REVISE',
      auditEngine: 'pi',
      pr: 25,
    },
    {
      id: 'ev_6',
      ts: '2026-12-02T12:15:49Z',
      lifecycle: 'completed',
      startedAt: '2026-12-02T12:15:39Z',
      endedAt: '2026-12-02T12:15:49Z',
      runId: 'run_4',
      eventType: 'qa.completed',
      title: 'Focused Re-Audit Verdict',
      summary: 'Leo verified 0.000% consecutive-After diff and unobstructed stage pills.',
      fromAgentId: 'leo',
      toAgentId: 'ara',
      role: 'auditor',
      verdict: 'PASS',
      auditEngine: 'antigravity',
      pr: 25,
    },
    {
      id: 'ev_7',
      ts: '2026-12-02T12:16:43Z',
      lifecycle: 'completed',
      startedAt: '2026-12-02T12:16:33Z',
      endedAt: '2026-12-02T12:16:43Z',
      runId: 'run_4',
      eventType: 'hitl.requested',
      title: 'Gate 2 Merge & Live-Preview Sign-Off',
      summary: 'Ara paused workflow awaiting human sign-off on PR #25.',
      fromAgentId: 'ara',
      role: 'orchestrator',
      pr: 25,
    },
    {
      id: 'ev_8',
      ts: '2026-12-02T13:02:29Z',
      lifecycle: 'completed',
      startedAt: '2026-12-02T13:02:25Z',
      endedAt: '2026-12-02T13:02:29Z',
      runId: 'run_4',
      eventType: 'hitl.resolved',
      title: 'Human Approved Gate 2',
      summary: 'Owner approved squash-merging PR #25 after live preview check.',
      fromAgentId: 'ara',
      role: 'orchestrator',
      pr: 25,
    },
    {
      id: 'ev_9',
      ts: '2026-12-02T13:03:20Z',
      lifecycle: 'completed',
      startedAt: '2026-12-02T13:03:08Z',
      endedAt: '2026-12-02T13:03:20Z',
      runId: 'run_4',
      eventType: 'output.archived',
      title: 'OUTPUT #9 Sealed at Output Outbox',
      summary: 'Merged PR #25 and archived Field Report #0009.',
      fromAgentId: 'ara',
      role: 'orchestrator',
      pr: 25,
    },
  ];

  it('renders ThreadPanelContent empty state and all 8 RuntimeEventType cards with MCP, QA verdicts, Dossier relays, composerSlot, and Restore Studio Loadouts across all 3 themes', () => {
    const onSelectAgent = vi.fn<(id: AgentId) => void>();
    const onSelectStudioThread = vi.fn<(threadId: string) => void>();

    for (const theme of ALL_THEMES) {
      const emptyHtml = renderToStaticMarkup(
        <ThreadPanelContent runStatus="idle" entries={[]} theme={theme} />,
      );
      assertCleanRenderedHtml(emptyHtml, `thread-empty-${theme}`);
      expect(emptyHtml).toContain('data-testid="workflow-thread-panel"');
      expect(emptyHtml).toContain('data-testid="workflow-thread-empty"');
      expect(emptyHtml).toContain('Standby');

      const threadProps: ThreadPanelContentProps = {
        runStatus: 'awaiting_approval',
        entries: sampleEntries,
        theme,
        onSelectAgent,
        onSelectStudioThread,
        threads: [
          {
            threadId: 'factory-14',
            squadId: 'factory',
            origin: 'recorded',
            title: 'Issue #14: Mobile-Responsive Shell (PR #15)',
            status: 'completed',
            lockedRooms: [],
            participantLoadouts: {},
            participantAgentIds: ['ara', 'kai'],
            entries: sampleEntries,
            archivedOutputs: [],
          },
        ],
        displayedThreadId: 'factory-14',
        displayedSquadId: 'factory',
        activeRunTitle: 'Issue #4 Sprint Replay',
        composerSlot: <div data-testid="mock-mobile-composer">Mobile Composer Slot</div>,
      };

      const fullHtml = renderToStaticMarkup(<ThreadPanelContent {...threadProps} />);
      assertCleanRenderedHtml(fullHtml, `thread-full-${theme}`);
      expect(fullHtml).toContain('data-testid="mock-mobile-composer"');
      expect(fullHtml).toContain('data-testid="workflow-thread-status-badge"');
      expect(fullHtml).toContain('Needs You');
      expect(fullHtml).toContain('data-testid="squad-thread-selector"');
      expect(fullHtml).not.toContain('data-testid="restore-studio-loadouts-btn"');
      expect(fullHtml).toContain('Container Sandbox Pack');
      expect(fullHtml).toContain('Engine: pi');
      expect(fullHtml).toContain('Engine: antigravity');
      expect(fullHtml).toContain('data-verdict="REVISE"');
      expect(fullHtml).toContain('data-verdict="PASS"');
      expect(fullHtml).toContain('Delivered');
      expect(fullHtml).toContain('data-vector-icon="ui_arrow_right"');
      expect(fullHtml).toContain('PR #25');

      for (const entry of sampleEntries) {
        expect(fullHtml).toContain(`data-testid="thread-entry-${entry.id}"`);
      }
    }

    const tree = ThreadPanelContent({
      runStatus: 'completed',
      entries: sampleEntries,
      theme: 'daylight',
      onSelectAgent,
      onSelectStudioThread,
      threads: [
        {
          threadId: 'factory-14',
          squadId: 'factory',
          origin: 'recorded',
          title: 'Issue #14: Mobile-Responsive Shell (PR #15)',
          status: 'completed',
          lockedRooms: [],
          participantLoadouts: {},
          participantAgentIds: ['ara', 'kai'],
          entries: sampleEntries,
          archivedOutputs: [],
        },
      ],
      displayedThreadId: 'factory-14',
    });
    const threadSelect = findElementByProp(tree, 'data-testid', 'squad-thread-select');
    expect(threadSelect).not.toBeNull();
    (threadSelect!.props.onChange as (ev: { target: { value: string } }) => void)({
      target: { value: 'factory-14' },
    });
    expect(onSelectStudioThread).toHaveBeenCalledWith('factory-14');
  });

  it('renders OutputsPanelContent pending draft review card, safe declarative Markdown, OUTPUT #8/#9 destinations, and Request Revisions across all 3 themes', () => {
    const sampleGate: PendingApprovalGate = {
      gateId: 'gate_launch_9',
      runId: 'run_launch',
      agentId: 'miro',
      role: 'creator',
      gateKind: 'pre_publish',
      title: 'Q3 Multi-Channel Launch Deck',
      summary: 'Ready for final human review before Output Outbox archival.',
      draftMarkdown: [
        '### Executive Summary',
        'Validated **3.4x conversion lift** across organic channels with `zero regressions`.',
        '- Hero positioning aligned with Strategist telemetry',
        '- Visual storyboard verified by Auditor scan',
        '> Ready for immediate publication upon sign-off.',
        '```txt',
        'CHANNEL_SCORE=98.4',
        '```',
      ].join('\n'),
      qaVerified: true,
    };

    const sampleOutputs: ArchivedOutputEntry[] = [
      {
        id: 'out_9',
        number: 9,
        title: 'Spatial Loops & Topology Guards Release',
        summary: 'Merged PR #25 with 6 spatial loops and 4-neighbor BFS Floorplan guard.',
        markdownBody:
          '## Sprint #4 Summary\n- Shipped **Output Outbox** in Arcade & Supply\n- Verified `105/105` Vitest and `22/22` E2E checks',
        authorId: 'kai',
        role: 'builder',
        qaVerified: true,
        archivedAt: '2026-12-02T13:03:20Z',
        destinationLabel: 'Output Outbox (Arcade & Supply)',
        degradedFallback: false,
        pr: 25,
        fieldReportPath: 'docs/factory/field-reports/0009-issue-4-spatial-loops-and-guards.md',
      },
      {
        id: 'out_8',
        number: 8,
        title: 'Compact Layout Campaign Copy',
        summary: 'Archived on compact 3-room L-Shape Floorplan via Command Desk fallback.',
        markdownBody: '### Channel Copy\n- Crisp Ligne Claire launch announcement',
        authorId: 'zoe',
        role: 'creator',
        qaVerified: true,
        archivedAt: '2026-12-02T09:42:00Z',
        destinationLabel: 'Command Desk (Compact Floorplan Fallback)',
        degradedFallback: true,
      },
    ];

    for (const theme of ALL_THEMES) {
      const emptyHtml = renderToStaticMarkup(
        <OutputsPanelContent outputs={[]} pendingApprovalGate={null} theme={theme} />,
      );
      assertCleanRenderedHtml(emptyHtml, `outputs-empty-${theme}`);
      expect(emptyHtml).toContain('data-testid="workflow-outputs-empty"');

      const props: OutputsPanelContentProps = {
        outputs: sampleOutputs,
        pendingApprovalGate: sampleGate,
        theme,
      };

      const html = renderToStaticMarkup(<OutputsPanelContent {...props} />);
      assertCleanRenderedHtml(html, `outputs-full-${theme}`);
      expect(html).toContain('data-testid="workflow-outputs-panel"');
      expect(html).toContain('data-testid="outputs-pending-draft-card"');
      expect(html).toContain('Pending Draft Under Review');
      expect(html).toContain('data-testid="outputs-approve-btn"');
      expect(html).toContain('data-testid="outputs-revise-input"');
      expect(html).toContain('data-testid="outputs-revise-submit-btn"');
      expect(html).toContain('data-testid="output-entry-9"');
      expect(html).toContain('data-testid="output-entry-8"');
      expect(html).toContain('OUTPUT #9');
      expect(html).toContain('OUTPUT #8');
      expect(html).toContain('Output Outbox (Arcade &amp; Supply)');
      expect(html).toContain('Command Desk (Compact Floorplan Fallback)');
      expect(html).toContain('data-degraded-fallback="true"');
      expect(html).toContain('Field Report #0009');
      expect(html).toContain('<strong>3.4x conversion lift</strong>');
      expect(html).toContain('<code class="workflow-md__code">zero regressions</code>');
      expect(html).toContain('CHANNEL_SCORE=98.4');

      // Strictly 1 expanded output-request-revisions-btn in DOM at a time
      const reviseBtnMatches = html.match(/data-testid="output-request-revisions-btn"/g) ?? [];
      expect(reviseBtnMatches).toHaveLength(1);

      // Selecting out_8 expands OUTPUT #8's markdown instead
      const selected8Html = renderToStaticMarkup(
        <OutputsPanelContent {...props} selectedOutputId="out_8" />,
      );
      assertCleanRenderedHtml(selected8Html, `outputs-sel8-${theme}`);
      expect(selected8Html).toContain('Crisp Ligne Claire launch announcement');
    }
  });

  it('renders MobileAgentSubTabBar across all 3 sub-tabs with pending gate & output badges', () => {
    const onSelect = vi.fn<(tab: MobileAgentSubTab) => void>();
    const tabs: readonly MobileAgentSubTab[] = ['inspector', 'thread', 'outputs'];

    for (const theme of ALL_THEMES) {
      for (const activeSubTab of tabs) {
        const props: MobileAgentSubTabBarProps = {
          activeSubTab,
          onSelectSubTab: onSelect,
          pendingGateCount: 1,
          outputCount: 9,
          theme,
        };
        const html = renderToStaticMarkup(<MobileAgentSubTabBar {...props} />);
        assertCleanRenderedHtml(html, `mobile-subtabs-${theme}-${activeSubTab}`);
        expect(html).toContain('data-testid="mobile-agent-subtab-bar"');
        expect(html).toContain('data-testid="mobile-subtab-inspector"');
        expect(html).toContain('data-testid="mobile-subtab-thread"');
        expect(html).toContain('data-testid="mobile-subtab-outputs"');
        expect(html).toContain('data-testid="mobile-subtab-thread-gate-badge"');
        expect(html).toContain('data-testid="mobile-subtab-outputs-count-badge"');
        expect(html).toMatch(
          new RegExp(`data-testid="mobile-subtab-${activeSubTab}"[^>]*aria-selected="true"`),
        );
      }
    }

    const tree = MobileAgentSubTabBar({
      activeSubTab: 'inspector',
      onSelectSubTab: onSelect,
      theme: 'cyber',
    });
    (findElementByProp(tree, 'data-testid', 'mobile-subtab-thread')!.props.onClick as () => void)();
    (
      findElementByProp(tree, 'data-testid', 'mobile-subtab-outputs')!.props.onClick as () => void
    )();
    expect(onSelect).toHaveBeenNthCalledWith(1, 'thread');
    expect(onSelect).toHaveBeenNthCalledWith(2, 'outputs');
  });
});

describe('Step 3 Phase 1 Source Hygiene (Zero Store, Zero innerHTML, Zero GLOSSARY Drift, Hard Rule 13)', () => {
  it('verifies all 3 new component files and src/index.css pass ASCII, store-free, innerHTML-free, GLOSSARY, and Hard Rule 13 checks', () => {
    const componentFiles = [
      'apps/studio/src/components/stage/ApprovalGateOverlayCard.tsx',
      'apps/studio/src/components/panels/CommandBarComposer.tsx',
      'apps/studio/src/components/panels/WorkflowPanels.tsx',
    ];

    for (const relPath of componentFiles) {
      const source = fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
      expect(source, `${relPath} must not import store/`).not.toMatch(
        /\bfrom\s+['"`][^'"`]*store\b/,
      );
      expect(source, `${relPath} must not use React.FC`).not.toContain('React.FC');
      expect(source, `${relPath} must not use innerHTML`).not.toContain('innerHTML');
      expect(source, `${relPath} must not use dangerouslySetInnerHTML`).not.toContain(
        'dangerouslySetInnerHTML',
      );
      expect(ZERO_EMOJI_ARROW_CJK_RE.test(source), `Emoji/arrow/CJK in ${relPath}`).toBe(false);
      expect(BANNED_GLOSSARY_RE.test(source), `Banned GLOSSARY word in ${relPath}`).toBe(false);
      expect(/^[\x00-\x7F]*$/.test(source), `${relPath} must be pure 7-bit ASCII`).toBe(true);
      expect(scanSourceForViewportViolations(relPath, source)).toEqual([]);
    }

    const cssSource = fs.readFileSync(path.join(REPO_ROOT, 'apps/studio/src/index.css'), 'utf8');
    expect(cssSource).toContain('.approval-gate-card');
    expect(cssSource).toContain('.command-composer');
    expect(cssSource).toContain('.workflow-thread');
    expect(cssSource).toContain('.workflow-outputs');
    expect(scanSourceForViewportViolations('apps/studio/src/index.css', cssSource)).toEqual([]);
  });

  it('Fix 3: gates Active Now interval on primitive boolean without ref churn and preserves monotonic elapsed across Thread remounts', () => {
    vi.useFakeTimers();
    const t0 = new Date('2026-12-04T09:42:00Z').getTime();
    vi.setSystemTime(t0);

    const setIntervalSpy = vi.spyOn(globalThis, 'setInterval');
    const clearIntervalSpy = vi.spyOn(globalThis, 'clearInterval');

    const store = createWorkspaceStore({
      autoAnimate: false,
      harness: { freeze: true, scenario: 'parallel' },
    });

    try {
      // Inactive & cleanup install zero intervals
      const idleCleanup = attachActiveNowInterval(false, () => {}, 1000);
      expect(setIntervalSpy).toHaveBeenCalledTimes(0);
      idleCleanup();

      // Active subscription installs 1 interval; cleanup removes it
      let ticks = 0;
      const activeCleanup = attachActiveNowInterval(true, () => {
        ticks += 1;
      }, 1000);
      expect(setIntervalSpy).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(3000);
      expect(ticks).toBe(3);
      activeCleanup();
      expect(clearIntervalSpy).toHaveBeenCalledTimes(1);

      // Frozen mode displays deterministic relative offsets without 2000ms synthetic floor
      vi.setSystemTime(t0);
      const parallelEntries = store.getState().threadEntries;
      const activeStartedEntries = parallelEntries.filter((e) => e.lifecycle === 'started');
      expect(
        activeStartedEntries.every(
          (e) => typeof e.liveStartedAtMs === 'number' && Number.isFinite(e.liveStartedAtMs),
        ),
      ).toBe(true);
      const maxStartMs = activeStartedEntries.reduce(
        (m, e) => Math.max(m, Date.parse(e.startedAt)),
        0,
      );
      expect(
        activeStartedEntries.map((e) => computeActiveParallelElapsedMs(e, t0, maxStartMs, true)),
      ).toEqual([4000, 2000, 0]);

      // Live (non-frozen) mode uses store-owned liveStartedAtMs -> monotonic across remounts
      const liveStoreEntries: ThreadEntry[] = activeStartedEntries.map((e) => ({
        ...e,
        liveStartedAtMs: t0,
      }));
      const propsMount1: ThreadPanelContentProps = {
        runStatus: 'running',
        entries: liveStoreEntries,
        theme: 'daylight',
        freeze: false,
      };
      const htmlAt0 = renderToStaticMarkup(<ThreadPanelContent {...propsMount1} />);
      expect(htmlAt0).toContain('data-testid="active-now-elapsed-kai"');
      expect(htmlAt0).toContain('>00:00<');

      vi.setSystemTime(t0 + 2000);
      const htmlAt2 = renderToStaticMarkup(<ThreadPanelContent {...propsMount1} />);
      expect(htmlAt2).toContain('>00:02<');

      // Simulated Thread panel unmount -> return after +3s preserves elapsed monotonically without reset
      vi.setSystemTime(t0 + 5000);
      const htmlRemountedAt5 = renderToStaticMarkup(
        <ThreadPanelContent {...propsMount1} entries={[...liveStoreEntries]} />,
      );
      expect(htmlRemountedAt5).toContain('>00:05<');

      // Source guard against returning to activeByAgent array dependency or component-local firstSeenAtRef
      const panelSource = fs.readFileSync(
        path.join(REPO_ROOT, 'apps/studio/src/components/panels/WorkflowPanels.tsx'),
        'utf8',
      );
      expect(panelSource).not.toContain('firstSeenAtRef');
      expect(panelSource).toContain('}, [hasActiveAgents]);');
    } finally {
      setIntervalSpy.mockRestore();
      clearIntervalSpy.mockRestore();
      vi.useRealTimers();
      store.dispose();
    }
  });
});
