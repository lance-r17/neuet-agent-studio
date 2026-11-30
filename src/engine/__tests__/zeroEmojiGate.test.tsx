import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { App } from '../../App';
import { ROOM_BLUEPRINTS } from '../blueprints/roomBlueprints';
import {
  AGENT_ORDER,
  AGENT_ROSTER,
  LOADOUT_ITEMS,
  MODULE_CATALOG,
  PROP_METADATA,
  ROLE_CLASSES,
  SYNERGY_RECIPES,
  TEAMS,
} from '../catalog';
import {
  ALL_VECTOR_ICON_IDS,
  isVectorIconId,
  LOADOUT_ITEM_ICON_MAP,
  PROP_ICON_MAP,
  ROLE_CLASS_ICON_MAP,
  ROOM_ICON_MAP,
  SYNERGY_ICON_MAP,
  TEAM_ICON_MAP,
  type ToastIcon,
} from '../icons';
import type { ThemeId } from '../types';
import { createWorkspaceStore } from '../../store/createWorkspaceStore';

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(CURRENT_DIR, '../../..');
const SRC_DIR = path.join(REPO_ROOT, 'src');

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

  it('enforces valid VectorIconId icons, zero emoji strings, and no Agent emoji field across catalog & blueprints', () => {
    for (const team of TEAMS) {
      expect(isVectorIconId(team.icon)).toBe(true);
      expect(team.icon).toBe(TEAM_ICON_MAP[team.id]);
      expect(ZERO_EMOJI_RE.test(team.name)).toBe(false);
      expect(ZERO_EMOJI_RE.test(team.sub)).toBe(false);
    }

    for (const [roleId, roleDef] of Object.entries(ROLE_CLASSES)) {
      expect(isVectorIconId(roleDef.icon)).toBe(true);
      expect(roleDef.icon).toBe(ROLE_CLASS_ICON_MAP[roleId as keyof typeof ROLE_CLASS_ICON_MAP]);
      expect(ZERO_EMOJI_RE.test(roleDef.name)).toBe(false);
    }

    for (const [itemId, itemDef] of Object.entries(LOADOUT_ITEMS)) {
      expect(isVectorIconId(itemDef.icon)).toBe(true);
      expect(itemDef.icon).toBe(
        LOADOUT_ITEM_ICON_MAP[itemId as keyof typeof LOADOUT_ITEM_ICON_MAP],
      );
      expect(ZERO_EMOJI_RE.test(itemDef.name)).toBe(false);
      expect(ZERO_EMOJI_RE.test(itemDef.tag)).toBe(false);
      expect(ZERO_EMOJI_RE.test(itemDef.desc)).toBe(false);
    }

    for (const syn of SYNERGY_RECIPES) {
      expect(isVectorIconId(syn.icon)).toBe(true);
      expect(syn.icon).toBe(SYNERGY_ICON_MAP[syn.id]);
      expect(ZERO_EMOJI_RE.test(syn.name)).toBe(false);
      expect(ZERO_EMOJI_RE.test(syn.perk)).toBe(false);
      expect(ZERO_EMOJI_RE.test(syn.actionLabel)).toBe(false);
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
      expect(ZERO_EMOJI_RE.test(meta.role)).toBe(false);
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
      random: () => 0.25,
    });

    const checkCurrentStorePayloads = () => {
      const st = store.getState();
      assertValidToastIcon(st.toast.icon);
      expect(ZERO_EMOJI_RE.test(st.toast.text)).toBe(false);
      for (const fx of st.floatingFx) {
        expect(typeof fx.text).toBe('string');
        expect(ZERO_EMOJI_RE.test(fx.text)).toBe(false);
        if (fx.icon !== undefined) {
          expect(isVectorIconId(fx.icon)).toBe(true);
        }
      }
    };

    try {
      checkCurrentStorePayloads();

      // Agent selection, dispatch, join/leave -> portrait ToastIcon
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

      // System, theme, prop, loadout, synergy & reroll actions -> icon ToastIcon + structured FloatingFx
      store.actions.switchTheme('daylight');
      checkCurrentStorePayloads();

      store.actions.toggleHoloTableMode();
      checkCurrentStorePayloads();

      store.actions.toggleSpliceMode(true);
      checkCurrentStorePayloads();

      store.actions.handlePropClick('coffee_cart');
      checkCurrentStorePayloads();

      store.actions.assignRoleClassToSelected('debugger');
      checkCurrentStorePayloads();

      store.actions.equipItemInSlot('relic', 'espresso');
      checkCurrentStorePayloads();

      store.actions.rerollAgentLoadout('miro');
      checkCurrentStorePayloads();

      store.actions.rerollEntireSquadLoadouts();
      checkCurrentStorePayloads();

      store.actions.equipSynergyRecipeFromDex('overclocked_hacker');
      checkCurrentStorePayloads();

      for (const syn of SYNERGY_RECIPES) {
        store.actions.triggerActiveSynergyPerk(syn.id);
        checkCurrentStorePayloads();
      }

      store.actions.deployAllTenAgents();
      checkCurrentStorePayloads();

      store.actions.resetTeamDefaultAgents();
      checkCurrentStorePayloads();

      store.actions.zoomToCloseup();
      checkCurrentStorePayloads();

      expect(store.getState().floatingFx.length).toBeGreaterThan(0);
    } finally {
      store.dispose();
    }
  });

  it('renders full App across all 3 themes, modals, Space Edit badges, toasts & floating FX with zero emoji and zero leaked icon IDs', () => {
    const themes: ThemeId[] = ['daylight', 'cyber', 'watercolor'];
    const store = createWorkspaceStore({
      autoAnimate: false,
      initialPreset: 'mega',
      initialTheme: 'cyber',
    });

    try {
      store.actions.deployAllTenAgents();
      store.actions.toggleSlotDrawer('relic');
      store.actions.toggleSpliceMode(true);
      store.actions.setManageTeamModalOpen(true);
      store.actions.setSynergyDexModalOpen(true);
      store.actions.spawnAgentFloatingFx('ara', { icon: 'ui_dice', text: 'NEW BUILD!' });
      store.actions.selectAgent('ara');

      for (const theme of themes) {
        store.actions.switchTheme(theme);
        const iconToastHtml = renderToStaticMarkup(<App store={store} />);
        expect(ZERO_EMOJI_RE.test(iconToastHtml)).toBe(false);
        expect(iconToastHtml).toContain(`data-theme="${theme}"`);

        store.actions.selectAgent('ara');
        const portraitToastHtml = renderToStaticMarkup(<App store={store} />);
        expect(ZERO_EMOJI_RE.test(portraitToastHtml)).toBe(false);
        expect(portraitToastHtml).toContain('id="toastIcon"');

        // Ensure no raw VectorIconId token leaked as visible text between tags
        const visibleText = portraitToastHtml.replace(/<[^>]+>/g, ' ');
        for (const iconId of ALL_VECTOR_ICON_IDS) {
          expect(
            visibleText.includes(iconId),
            `Raw VectorIconId "${iconId}" leaked into rendered text`,
          ).toBe(false);
        }
      }
    } finally {
      store.dispose();
    }
  });
});
