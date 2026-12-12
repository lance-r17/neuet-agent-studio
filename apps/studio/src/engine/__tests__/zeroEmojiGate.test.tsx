import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { App } from '../../App';
import { SCENARIO_CATALOG } from '../agentRuntime';
import { ROOM_BLUEPRINTS } from '../blueprints/roomBlueprints';
import {
  AGENT_ORDER,
  AGENT_ROSTER,
  MODULE_CATALOG,
  PROP_METADATA,
  TEAMS,
} from '../catalog';
import {
  ALL_VECTOR_ICON_IDS,
  isVectorIconId,
  MCP_MODULE_ICON_MAP,
  PRIMARY_TERMINAL_ICON_MAP,
  PROP_ICON_MAP,
  PROTOCOL_ICON_MAP,
  ROLE_ICON_MAP,
  ROOM_ICON_MAP,
  TEAM_ICON_MAP,
  type ToastIcon,
} from '../icons';
import { MCP_MODULE_ORDER, MCP_MODULES, PROTOCOLS, ROLE_ORDER, ROLES_SPEC } from '../roles';
import type {
  DeskScreenMode,
  DeskSideDockKind,
  ExecutionFieldKind,
  RuntimeEventType,
  ScenarioPresetId,
  StationCapability,
  ThemeId,
} from '../types';
import { parseHarnessParams } from '../urlHarness';
import { createWorkspaceStore } from '../../store/createWorkspaceStore';

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(CURRENT_DIR, '../../../../..');
const SRC_DIR = path.join(REPO_ROOT, 'apps/studio/src');

const ZERO_EMOJI_RE = new RegExp(
  [
    '[\\u{1F000}-\\u{1FAFF}]',
    '[\\u2600-\\u27BF]',
    '[\\u2B00-\\u2BFF]',
    '[\\uFE0F\\u200D]',
    '[\\u2713\\u2715\\u2726\\u25CF\\u25CB\\u2600\\u2615\\u26A0\\u26A1\\u2190\\u2192\\u21BB\\u23F0\\u{1F504}]',
  ].join('|'),
  'u',
);

const LEAKED_DOMAIN_PREFIX_RE = /\b(?:term|mcp|proto|role)_[a-z0-9_]+\b/;
const LEAKED_RAW_ROLE_ID_RE = /\b(?:orchestrator|builder|strategist|creator|auditor)\b/;
const RAW_SPATIAL_LOOP_SNAKE_TOKENS: ReadonlyArray<
  StationCapability | DeskScreenMode | DeskSideDockKind | ExecutionFieldKind
> = [
  'pitch_board',
  'deep_focus',
  'fuzz_rig',
  'compaction_lounge',
  'qa_review',
  'builder_sandbox',
  'builder_webhook',
  'dual_ui_code',
  'creator_brand',
  'creator_ab_forecast',
  'orchestrator_dag',
  'strategist_rag',
  'auditor_guardrail',
  'sandbox_rig',
  'webhook_node',
  'stylus_pad',
  'brand_tube',
  'memory_tube',
  'high_reasoning',
  'redteam_fuzz',
  'memory_compaction',
];

const RAW_STEP3_EVENT_TYPES: readonly RuntimeEventType[] = [
  'run.started',
  'task.assigned',
  'tool.invoked',
  'dossier.relayed',
  'qa.completed',
  'hitl.requested',
  'hitl.resolved',
  'output.archived',
];

const RAW_STEP3_SCENARIO_IDS: readonly ScenarioPresetId[] = SCENARIO_CATALOG.map((item) => item.id);

const RAW_STEP3_SNAKE_STATE_RE =
  /\b(?:awaiting_approval|pre_publish|spec_signoff|merge_signoff)\b/;

function collectNonTestSourceFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const absPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectNonTestSourceFiles(absPath));
      continue;
    }
    if (!/\.(ts|tsx)$/.test(entry.name)) continue;
    const rel = path.relative(REPO_ROOT, absPath).split(path.sep).join('/');
    if (
      rel.includes('/__tests__/') ||
      rel.endsWith('.test.ts') ||
      rel.endsWith('.test.tsx') ||
      rel.endsWith('.spec.ts') ||
      rel.endsWith('.spec.tsx')
    ) {
      continue;
    }
    results.push(rel);
  }
  return results.sort();
}

function assertValidToastIcon(toastIcon: ToastIcon) {
  expect(toastIcon && typeof toastIcon === 'object').toBe(true);
  if (toastIcon.kind === 'icon') {
    expect(isVectorIconId(toastIcon.icon)).toBe(true);
  } else {
    expect(toastIcon.kind).toBe('portrait');
    expect(AGENT_ORDER).toContain(toastIcon.agentId);
  }
}

function assertZeroLeakedTokensInVisibleText(html: string, context: string) {
  const visibleText = html.replace(/<[^>]+>/g, ' ');
  for (const iconId of ALL_VECTOR_ICON_IDS) {
    expect(
      visibleText.includes(iconId),
      `Raw VectorIconId "${iconId}" leaked into visible text (${context})`,
    ).toBe(false);
  }
  expect(
    LEAKED_DOMAIN_PREFIX_RE.test(visibleText),
    `Raw term_/mcp_/proto_/role_ key leaked into visible text (${context})`,
  ).toBe(false);
  expect(
    LEAKED_RAW_ROLE_ID_RE.test(visibleText),
    `Raw lowercase RoleId leaked into visible text (${context})`,
  ).toBe(false);
  for (const rawToken of RAW_SPATIAL_LOOP_SNAKE_TOKENS) {
    expect(
      visibleText.includes(rawToken),
      `Raw spatial loop ID "${rawToken}" leaked into visible text (${context})`,
    ).toBe(false);
  }
  for (const evType of RAW_STEP3_EVENT_TYPES) {
    expect(
      visibleText.includes(evType),
      `Raw RuntimeEventType "${evType}" leaked into visible text (${context})`,
    ).toBe(false);
  }
  for (const scId of RAW_STEP3_SCENARIO_IDS) {
    expect(
      visibleText.includes(scId),
      `Raw ScenarioPresetId "${scId}" leaked into visible text (${context})`,
    ).toBe(false);
  }
  expect(
    RAW_STEP3_SNAKE_STATE_RE.test(visibleText),
    `Raw Step 3 status/gate snake_case token leaked into visible text (${context})`,
  ).toBe(false);
}

describe('Zero-Emoji Gate: Non-Test Source Tree, Catalogs, Blueprints & Store Payloads', () => {
  it('scans every non-test src/**/*.{ts,tsx} file with zero emoji or banned symbol hits', () => {
    const files = collectNonTestSourceFiles(SRC_DIR);
    expect(files.length).toBeGreaterThanOrEqual(25);

    const violations: string[] = [];
    for (const relPath of files) {
      const content = fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
      const lines = content.split('\n');
      lines.forEach((line, idx) => {
        if (ZERO_EMOJI_RE.test(line)) {
          violations.push(`${relPath}:${idx + 1}: ${line.trim()}`);
        }
      });
    }

    expect(violations).toEqual([]);
  });

  it('enforces valid VectorIconId icons, zero emoji strings, and no Agent emoji field across catalog, roles & blueprints', () => {
    for (const team of TEAMS) {
      expect(isVectorIconId(team.icon)).toBe(true);
      expect(team.icon).toBe(TEAM_ICON_MAP[team.id]);
      expect(ZERO_EMOJI_RE.test(team.name)).toBe(false);
      expect(ZERO_EMOJI_RE.test(team.sub)).toBe(false);
    }

    for (const roleId of ROLE_ORDER) {
      const roleDef = ROLES_SPEC[roleId];
      expect(isVectorIconId(roleDef.icon)).toBe(true);
      expect(roleDef.icon).toBe(ROLE_ICON_MAP[roleId]);
      expect(roleDef.lockedPrimary.icon).toBe(PRIMARY_TERMINAL_ICON_MAP[roleDef.lockedPrimary.id]);
      expect(ZERO_EMOJI_RE.test(roleDef.name)).toBe(false);
      expect(ZERO_EMOJI_RE.test(roleDef.lockedPrimary.name)).toBe(false);
      expect(ZERO_EMOJI_RE.test(roleDef.lockedPrimary.desc)).toBe(false);
    }

    for (const modId of MCP_MODULE_ORDER) {
      const modDef = MCP_MODULES[modId];
      expect(isVectorIconId(modDef.icon)).toBe(true);
      expect(modDef.icon).toBe(MCP_MODULE_ICON_MAP[modId]);
      expect(ZERO_EMOJI_RE.test(modDef.name)).toBe(false);
    }

    for (const [protoId, protoDef] of Object.entries(PROTOCOLS)) {
      expect(isVectorIconId(protoDef.icon)).toBe(true);
      expect(protoDef.icon).toBe(PROTOCOL_ICON_MAP[protoId as keyof typeof PROTOCOL_ICON_MAP]);
    }

    for (const [propKey, propDef] of Object.entries(PROP_METADATA)) {
      expect(isVectorIconId(propDef.icon)).toBe(true);
      expect(propDef.icon).toBe(PROP_ICON_MAP[propKey as keyof typeof PROP_ICON_MAP]);
      expect(ZERO_EMOJI_RE.test(propDef.title)).toBe(false);
      expect(ZERO_EMOJI_RE.test(propDef.mod)).toBe(false);
    }

    for (const agentId of AGENT_ORDER) {
      const meta = AGENT_ROSTER[agentId];
      expect('emoji' in (meta as unknown as Record<string, unknown>)).toBe(false);
      expect(ZERO_EMOJI_RE.test(meta.name)).toBe(false);
      expect(ZERO_EMOJI_RE.test(meta.title)).toBe(false);
      expect(ZERO_EMOJI_RE.test(meta.bio)).toBe(false);
    }

    for (const [roomKind, bp] of Object.entries(ROOM_BLUEPRINTS)) {
      expect(isVectorIconId(bp.icon)).toBe(true);
      expect(bp.icon).toBe(ROOM_ICON_MAP[roomKind as keyof typeof ROOM_ICON_MAP]);
      expect(MODULE_CATALOG[roomKind as keyof typeof MODULE_CATALOG].icon).toBe(bp.icon);
      expect(ZERO_EMOJI_RE.test(bp.name)).toBe(false);
      expect(ZERO_EMOJI_RE.test(bp.desc)).toBe(false);
    }
  });

  it('produces structured ToastIcon and FloatingFx payloads with zero emoji across WorkspaceStore actions', () => {
    const store = createWorkspaceStore({
      autoAnimate: false,
      initialTheme: 'cyber',
      initialPreset: 'quad',
    });

    const checkCurrentStorePayloads = () => {
      const st = store.getState();
      assertValidToastIcon(st.toast.icon);
      expect(ZERO_EMOJI_RE.test(st.toast.text)).toBe(false);
      expect(LEAKED_DOMAIN_PREFIX_RE.test(st.toast.text)).toBe(false);
      expect(LEAKED_RAW_ROLE_ID_RE.test(st.toast.text)).toBe(false);
      for (const fx of st.floatingFx) {
        expect(typeof fx.text).toBe('string');
        expect(ZERO_EMOJI_RE.test(fx.text)).toBe(false);
        expect(LEAKED_DOMAIN_PREFIX_RE.test(fx.text)).toBe(false);
        if (fx.icon !== undefined) {
          expect(isVectorIconId(fx.icon)).toBe(true);
        }
      }
    };

    try {
      checkCurrentStorePayloads();

      store.actions.selectAgent('miro');
      expect(store.getState().toast.icon).toEqual({ kind: 'portrait', agentId: 'miro' });
      checkCurrentStorePayloads();

      store.actions.dispatchSelectedAgentTo('coffee');
      expect(store.getState().toast.icon).toEqual({ kind: 'portrait', agentId: 'miro' });
      checkCurrentStorePayloads();

      store.actions.toggleAgentInTeam('kai');
      expect(store.getState().toast.icon).toEqual({ kind: 'portrait', agentId: 'kai' });
      checkCurrentStorePayloads();

      store.actions.toggleAgentInTeam('kai');
      expect(store.getState().toast.icon).toEqual({ kind: 'portrait', agentId: 'kai' });
      checkCurrentStorePayloads();

      store.actions.switchTheme('daylight');
      checkCurrentStorePayloads();

      store.actions.toggleHoloTableMode();
      checkCurrentStorePayloads();

      store.actions.toggleSpliceMode(true);
      checkCurrentStorePayloads();

      store.actions.handlePropClick('coffee_cart');
      checkCurrentStorePayloads();

      store.actions.selectAgent('miro');
      store.actions.equipMcpModule('mcp_sandbox'); // blocked -> lock reason toast
      checkCurrentStorePayloads();

      store.actions.equipMcpModule('mcp_stylus_bridge'); // allowed dual-spec
      checkCurrentStorePayloads();

      store.actions.assignRoleToSelected('builder'); // migration
      checkCurrentStorePayloads();

      store.actions.equipProtocol('proto_hitl'); // blocked on builder
      checkCurrentStorePayloads();

      store.actions.equipProtocol('proto_pair'); // allowed on builder
      checkCurrentStorePayloads();

      for (const roleId of ROLE_ORDER) {
        store.actions.assignRoleToSelected(roleId);
        checkCurrentStorePayloads();
      }

      store.actions.deployAllTenAgents();
      checkCurrentStorePayloads();

      store.actions.resetTeamDefaultAgents();
      checkCurrentStorePayloads();

      store.actions.zoomToCloseup();
      checkCurrentStorePayloads();

      // Spatial loops: Dossier relay, Output relay, degraded capability fallback, and bridge-lock removeRoomAt
      store.actions.triggerDossierRelay({ kind: 'dossier' });
      checkCurrentStorePayloads();

      store.actions.triggerDossierRelay({ kind: 'output' });
      checkCurrentStorePayloads();

      store.actions.applyPresetLayout('lshape');
      checkCurrentStorePayloads();

      store.actions.removeRoomAt(0, 0); // bridge-locked on lshape -> ui_lock toast
      checkCurrentStorePayloads();

      store.actions.dispatchSelectedAgentTo('arcade'); // degraded fallback -> hint toast
      checkCurrentStorePayloads();

      expect(store.getState().floatingFx.length).toBeGreaterThan(0);
    } finally {
      store.dispose();
    }
  });

  it('renders full App across all 3 themes, drawers, Role Codex, Space Edit badges, toasts & floating FX with zero emoji and zero leaked domain IDs', () => {
    const themes: ThemeId[] = ['daylight', 'cyber', 'watercolor'];
    const store = createWorkspaceStore({
      autoAnimate: false,
      initialPreset: 'mega',
      initialTheme: 'cyber',
    });

    try {
      store.actions.deployAllTenAgents();
      store.actions.setManageTeamModalOpen(true);
      store.actions.setRoleCodexModalOpen(true);
      store.actions.spawnAgentFloatingFx('ara', { icon: 'role_orchestrator', text: 'ORCHESTRATOR' });
      store.actions.selectAgent('zoe');
      store.actions.toggleSlotDrawer('mcp');

      for (const theme of themes) {
        store.actions.switchTheme(theme);

        // Desktop with Inspector + MCP drawer + Role Codex modal open
        store.actions.toggleSpliceMode(false);
        store.actions.toggleSlotDrawer('mcp');
        const desktopHtml = renderToStaticMarkup(<App store={store} viewportMode="desktop" />);
        expect(ZERO_EMOJI_RE.test(desktopHtml)).toBe(false);
        expect(desktopHtml).toContain(`data-theme="${theme}"`);
        assertZeroLeakedTokensInVisibleText(desktopHtml, `desktop-mcp-${theme}`);

        // Desktop with Protocol drawer open
        store.actions.toggleSlotDrawer('protocol');
        const protoHtml = renderToStaticMarkup(<App store={store} viewportMode="desktop" />);
        expect(ZERO_EMOJI_RE.test(protoHtml)).toBe(false);
        assertZeroLeakedTokensInVisibleText(protoHtml, `desktop-protocol-${theme}`);

        // Desktop in Space Edit + portrait toast
        store.actions.toggleSpliceMode(true);
        store.actions.selectAgent('ara');
        const portraitToastHtml = renderToStaticMarkup(
          <App store={store} viewportMode="desktop" />,
        );
        expect(ZERO_EMOJI_RE.test(portraitToastHtml)).toBe(false);
        expect(portraitToastHtml).toContain('id="toastIcon"');
        assertZeroLeakedTokensInVisibleText(portraitToastHtml, `desktop-splice-${theme}`);

        // Mobile on Role Codex tab ('dex') and Agent tab ('agent' + 'mcp')
        store.actions.selectMobileTab('dex');
        const mobileDexHtml = renderToStaticMarkup(<App store={store} viewportMode="mobile" />);
        expect(ZERO_EMOJI_RE.test(mobileDexHtml)).toBe(false);
        assertZeroLeakedTokensInVisibleText(mobileDexHtml, `mobile-dex-${theme}`);

        store.actions.selectMobileTab('agent');
        store.actions.toggleSlotDrawer('mcp');
        const mobileAgentHtml = renderToStaticMarkup(<App store={store} viewportMode="mobile" />);
        expect(ZERO_EMOJI_RE.test(mobileAgentHtml)).toBe(false);
        assertZeroLeakedTokensInVisibleText(mobileAgentHtml, `mobile-agent-${theme}`);

        // Full ?loop=all spatial loops showcase across all 3 themes
        const loopsStore = createWorkspaceStore({
          autoAnimate: false,
          harness: parseHarnessParams(`?theme=${theme}&preset=mega&loop=all&freeze=1`),
        });
        try {
          const loopsHtml = renderToStaticMarkup(
            <App store={loopsStore} viewportMode="desktop" />,
          );
          expect(ZERO_EMOJI_RE.test(loopsHtml)).toBe(false);
          expect(loopsHtml).toContain('data-testid="output-outbox-station"');
          expect(loopsHtml).toContain('data-testid="holo-consensus-prism"');
          expect(loopsHtml).toContain('data-testid="smart-transfer"');
          expect(loopsHtml).toContain('data-testid="smart-transfer-portal"');
          assertZeroLeakedTokensInVisibleText(loopsHtml, `desktop-loops-all-${theme}`);
        } finally {
          loopsStore.dispose();
        }

        // Step 3 Approval Gate, Thread, Outputs, Composer Popover & Factory Sprint Replay across all 3 themes
        for (const step3Query of [
          `?theme=${theme}&scenario=hitl&panel=thread&freeze=1`,
          `?theme=${theme}&preset=mega&scenario=completed&panel=outputs&freeze=1`,
          `?theme=${theme}&preset=mega&scenario=factory4&panel=thread&freeze=1`,
          `?theme=${theme}&thread=factory-14&panel=thread&replay=1&freeze=1`,
        ]) {
          const step3Store = createWorkspaceStore({
            autoAnimate: false,
            harness: parseHarnessParams(step3Query),
          });
          try {
            step3Store.actions.toggleCommandPopover(true);
            const desktopStep3Html = renderToStaticMarkup(
              <App store={step3Store} viewportMode="desktop" />,
            );
            expect(ZERO_EMOJI_RE.test(desktopStep3Html)).toBe(false);
            assertZeroLeakedTokensInVisibleText(desktopStep3Html, `desktop-${step3Query}`);

            step3Store.actions.selectMobileTab('agent');
            const mobileStep3Html = renderToStaticMarkup(
              <App store={step3Store} viewportMode="mobile" />,
            );
            expect(ZERO_EMOJI_RE.test(mobileStep3Html)).toBe(false);
            assertZeroLeakedTokensInVisibleText(mobileStep3Html, `mobile-${step3Query}`);
          } finally {
            step3Store.dispose();
          }
        }
      }
    } finally {
      store.dispose();
    }
  });
});
