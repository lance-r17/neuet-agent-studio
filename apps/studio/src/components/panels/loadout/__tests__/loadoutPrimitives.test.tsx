import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type {
  LoadoutSlotId,
  McpModuleId,
  ProtocolId,
  RoleId,
  ThemeId,
} from '../../../../engine/types';
import {
  LoadoutSlotTile,
  type LoadoutSlotTileProps,
  McpModuleOption,
  type McpModuleOptionProps,
  ProtocolOption,
  type ProtocolOptionProps,
  RoleTabButton,
  type RoleTabButtonProps,
} from '../LoadoutPrimitives';

const ALL_THEMES: ThemeId[] = ['daylight', 'watercolor', 'cyber'];
const ALL_ROLES: RoleId[] = ['orchestrator', 'builder', 'strategist', 'creator', 'auditor'];

const FORBIDDEN_EMOJI_OR_CJK_RE = new RegExp(
  [
    '[\\u{1F000}-\\u{1FAFF}]',
    '[\\u2600-\\u27BF]',
    '[\\u2B00-\\u2BFF]',
    '[\\u4E00-\\u9FFF]',
    '[\\uFE0F\\u200D]',
  ].join('|'),
  'u',
);

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(CURRENT_DIR, '../../../../../../..');

interface ButtonElementProps {
  disabled?: boolean;
  onClick?: () => void;
}

function getButtonProps(el: { props: unknown }): ButtonElementProps {
  return el.props as ButtonElementProps;
}

describe('LoadoutPrimitives (LoadoutSlotTile, McpModuleOption, ProtocolOption, RoleTabButton)', () => {
  it('renders LoadoutSlotTile for locked primary vs interactive mcp and protocol slots across all 3 themes', () => {
    const onPrimaryClick = vi.fn();
    const onMcpClick = vi.fn();
    const slots: LoadoutSlotId[] = ['primary', 'mcp', 'protocol'];
    expect(slots).toHaveLength(3);

    for (const theme of ALL_THEMES) {
      const primaryProps: LoadoutSlotTileProps = {
        slot: 'primary',
        icon: 'term_dev',
        label: 'Engineering Terminal',
        subtitle: 'Role-Locked',
        theme,
        onClick: onPrimaryClick,
      };
      const primaryHtml = renderToStaticMarkup(<LoadoutSlotTile {...primaryProps} />);
      expect(primaryHtml).toContain('data-testid="loadout-slot-primary"');
      expect(primaryHtml).toContain('data-locked="true"');
      expect(primaryHtml).toContain('disabled=""');
      expect(primaryHtml).toContain('LOCKED');
      expect(primaryHtml).toContain('data-vector-icon="term_dev"');
      expect(primaryHtml).toContain('data-vector-icon="ui_lock"');
      expect(FORBIDDEN_EMOJI_OR_CJK_RE.test(primaryHtml)).toBe(false);

      const primaryBtnProps = getButtonProps(LoadoutSlotTile(primaryProps));
      expect(primaryBtnProps.disabled).toBe(true);
      expect(primaryBtnProps.onClick).toBeUndefined();

      const mcpProps: LoadoutSlotTileProps = {
        slot: 'mcp',
        icon: 'mcp_sandbox',
        label: 'Container Sandbox',
        active: true,
        accentColor: '#10b981',
        theme,
        onClick: onMcpClick,
      };
      const mcpHtml = renderToStaticMarkup(<LoadoutSlotTile {...mcpProps} />);
      expect(mcpHtml).toContain('data-testid="loadout-slot-mcp"');
      expect(mcpHtml).toContain('data-locked="false"');
      expect(mcpHtml).toContain('data-active="true"');
      expect(mcpHtml).toContain('aria-pressed="true"');
      expect(mcpHtml).toContain('MCP SLOT');
      expect(mcpHtml).not.toContain('disabled=""');

      getButtonProps(LoadoutSlotTile(mcpProps)).onClick?.();

      const protoHtml = renderToStaticMarkup(
        <LoadoutSlotTile
          slot="protocol"
          icon="proto_pair"
          label="Pair Build"
          active={false}
          theme={theme}
        />,
      );
      expect(protoHtml).toContain('data-testid="loadout-slot-protocol"');
      expect(protoHtml).toContain('PROTOCOL');
    }

    expect(onPrimaryClick).not.toHaveBeenCalled();
    expect(onMcpClick).toHaveBeenCalledTimes(ALL_THEMES.length);
  });

  it('renders McpModuleOption allowed vs blocked with ui_lock, line-through, disabled, and wrapping in-flow lockReason', () => {
    const onSelectAllowed = vi.fn<(id: McpModuleId) => void>();
    const onSelectBlocked = vi.fn<(id: McpModuleId) => void>();

    for (const theme of ALL_THEMES) {
      const allowedProps: McpModuleOptionProps = {
        moduleId: 'mcp_stylus_bridge',
        name: 'UI-Code Dual Bridge',
        tag: 'DUAL-SPEC',
        effect: 'Synchronizes design canvas tokens and frontend component code in real time.',
        active: true,
        theme,
        onSelect: onSelectAllowed,
      };
      const allowedHtml = renderToStaticMarkup(<McpModuleOption {...allowedProps} />);
      expect(allowedHtml).toContain('data-testid="mcp-option-mcp_stylus_bridge"');
      expect(allowedHtml).toContain('data-locked="false"');
      expect(allowedHtml).toContain('data-active="true"');
      expect(allowedHtml).toContain('data-vector-icon="mcp_stylus_bridge"');
      expect(allowedHtml).toContain('data-vector-icon="ui_check"');
      expect(allowedHtml).toContain('DUAL-SPEC');
      expect(allowedHtml).not.toContain('line-through');
      expect(allowedHtml).not.toContain('disabled=""');
      expect(FORBIDDEN_EMOJI_OR_CJK_RE.test(allowedHtml)).toBe(false);

      getButtonProps(McpModuleOption(allowedProps)).onClick?.();

      const lockReason =
        'Content isolation: Creator Agents cannot execute production container shells. Reserved for Builder.';
      const blockedProps: McpModuleOptionProps = {
        moduleId: 'mcp_sandbox',
        name: 'Container Sandbox Pack',
        locked: true,
        active: true,
        lockReason,
        theme,
        onSelect: onSelectBlocked,
      };
      const blockedHtml = renderToStaticMarkup(<McpModuleOption {...blockedProps} />);
      expect(blockedHtml).toContain('data-testid="mcp-option-mcp_sandbox"');
      expect(blockedHtml).toContain('data-locked="true"');
      expect(blockedHtml).toContain('data-active="false"');
      expect(blockedHtml).toContain('disabled=""');
      expect(blockedHtml).toContain('aria-disabled="true"');
      expect(blockedHtml).toContain('data-vector-icon="ui_lock"');
      expect(blockedHtml).toContain('line-through');
      expect(blockedHtml).toContain('data-testid="mcp-lock-reason-mcp_sandbox"');
      expect(blockedHtml).toContain(lockReason);
      expect(blockedHtml).not.toContain('title="');
      expect(FORBIDDEN_EMOJI_OR_CJK_RE.test(blockedHtml)).toBe(false);

      const blockedBtnProps = getButtonProps(McpModuleOption(blockedProps));
      expect(blockedBtnProps.disabled).toBe(true);
      expect(blockedBtnProps.onClick).toBeUndefined();
    }

    expect(onSelectAllowed).toHaveBeenCalledWith('mcp_stylus_bridge');
    expect(onSelectAllowed).toHaveBeenCalledTimes(ALL_THEMES.length);
    expect(onSelectBlocked).not.toHaveBeenCalled();
  });

  it('renders ProtocolOption and RoleTabButton cleanly across all 3 themes and ARIA modes', () => {
    const onSelectProto = vi.fn<(id: ProtocolId) => void>();
    const onSelectRole = vi.fn<(id: RoleId) => void>();

    for (const theme of ALL_THEMES) {
      const protoProps: ProtocolOptionProps = {
        protocolId: 'proto_consensus',
        name: 'Roundtable Consensus',
        description: 'Convenes multi-Agent debate around the Holo Roundtable to converge decisions.',
        active: true,
        theme,
        onSelect: onSelectProto,
      };
      const protoHtml = renderToStaticMarkup(<ProtocolOption {...protoProps} />);
      expect(protoHtml).toContain('data-testid="protocol-option-proto_consensus"');
      expect(protoHtml).toContain('data-vector-icon="proto_consensus"');
      expect(protoHtml).toContain('data-vector-icon="ui_check"');
      expect(protoHtml).toContain('aria-pressed="true"');
      expect(FORBIDDEN_EMOJI_OR_CJK_RE.test(protoHtml)).toBe(false);

      getButtonProps(ProtocolOption(protoProps)).onClick?.();

      for (const roleId of ALL_ROLES) {
        const tabProps: RoleTabButtonProps = {
          roleId,
          name: roleId.toUpperCase(),
          subtitle: 'Governing Role',
          count: 2,
          accentColor: '#2563eb',
          active: roleId === 'creator',
          role: 'tab',
          theme,
          onClick: onSelectRole,
        };
        const tabHtml = renderToStaticMarkup(<RoleTabButton {...tabProps} />);
        expect(tabHtml).toContain(`data-testid="role-tab-${roleId}"`);
        expect(tabHtml).toContain(`data-vector-icon="role_${roleId}"`);
        expect(tabHtml).toContain('role="tab"');
        expect(tabHtml).toContain(`aria-selected="${String(roleId === 'creator')}"`);
        expect(FORBIDDEN_EMOJI_OR_CJK_RE.test(tabHtml)).toBe(false);
      }

      const buttonModeProps: RoleTabButtonProps = {
        roleId: 'orchestrator',
        name: 'Orchestrator',
        active: true,
        role: 'button',
        theme,
        onClick: onSelectRole,
      };
      const buttonModeHtml = renderToStaticMarkup(<RoleTabButton {...buttonModeProps} />);
      expect(buttonModeHtml).toContain('aria-pressed="true"');
      expect(buttonModeHtml).not.toContain('role="tab"');
      getButtonProps(RoleTabButton(buttonModeProps)).onClick?.();
    }

    expect(onSelectProto).toHaveBeenCalledWith('proto_consensus');
    expect(onSelectRole).toHaveBeenCalledWith('orchestrator');
  });

  it('contains zero store/ imports, zero React.FC, zero innerHTML, and pure 7-bit ASCII in LoadoutPrimitives.tsx', () => {
    const absPath = path.join(REPO_ROOT, 'apps/studio/src/components/panels/loadout/LoadoutPrimitives.tsx');
    const source = fs.readFileSync(absPath, 'utf8');

    expect(source).not.toMatch(/\bfrom\s+['"`][^'"`]*store\b/);
    expect(source).not.toMatch(/\bimport\s*\(\s*['"`][^'"`]*store\b/);
    expect(source).not.toContain('React.FC');
    expect(source).not.toContain('innerHTML');
    expect(source).not.toContain('dangerouslySetInnerHTML');
    expect(FORBIDDEN_EMOJI_OR_CJK_RE.test(source)).toBe(false);
    expect(/^[\x00-\x7F]*$/.test(source)).toBe(true);
  });
});
