import type { CSSProperties, ReactElement } from 'react';
import {
  MCP_MODULE_ICON_MAP,
  PROTOCOL_ICON_MAP,
  ROLE_ICON_MAP,
  type VectorIconId,
} from '../../../engine/icons';
import type {
  LoadoutSlotId,
  McpModuleId,
  ProtocolId,
  RoleId,
  ThemeId,
} from '../../../engine/types';
import { VectorIconSvg } from '../../icons/VectorIconSvg';

const DEFAULT_SLOT_BADGE: Record<LoadoutSlotId, string> = {
  primary: 'LOCKED',
  mcp: 'MCP SLOT',
  protocol: 'PROTOCOL',
};

export interface LoadoutSlotTileProps {
  slot: LoadoutSlotId;
  icon: VectorIconId;
  label: string;
  badgeText?: string;
  subtitle?: string;
  locked?: boolean;
  active?: boolean;
  accentColor?: string;
  theme?: ThemeId;
  onClick?: () => void;
  'data-testid'?: string;
}

export function LoadoutSlotTile({
  slot,
  icon,
  label,
  badgeText,
  subtitle,
  locked,
  active = false,
  accentColor,
  theme,
  onClick,
  'data-testid': dataTestId,
}: LoadoutSlotTileProps): ReactElement {
  const isLocked = locked ?? slot === 'primary';
  const resolvedBadge = badgeText ?? DEFAULT_SLOT_BADGE[slot];
  const resolvedTestId = dataTestId ?? `loadout-slot-${slot}`;
  const customStyle: (CSSProperties & { '--loadout-accent': string }) | undefined = accentColor
    ? { '--loadout-accent': accentColor }
    : undefined;

  return (
    <button
      type="button"
      data-testid={resolvedTestId}
      data-slot={slot}
      data-locked={String(isLocked)}
      data-active={String(active)}
      data-theme={theme}
      disabled={isLocked}
      aria-disabled={isLocked ? true : undefined}
      aria-pressed={isLocked ? undefined : active}
      onClick={isLocked ? undefined : onClick}
      style={customStyle}
      className="loadout-slot-tile"
    >
      <span className="loadout-slot-tile__icon">
        <VectorIconSvg icon={icon} size={24} theme={theme} className="pointer-events-none" />
      </span>
      <span className="loadout-slot-tile__label">{label}</span>
      {subtitle ? <span className="loadout-slot-tile__subtitle">{subtitle}</span> : null}
      <span className="loadout-slot-tile__badge" data-slot-kind={slot}>
        {isLocked ? (
          <VectorIconSvg icon="ui_lock" size={11} theme={theme} className="pointer-events-none" />
        ) : null}
        <span>{resolvedBadge}</span>
      </span>
    </button>
  );
}

export interface McpModuleOptionProps {
  moduleId: McpModuleId;
  name: string;
  icon?: VectorIconId;
  tag?: string;
  effect?: string;
  active?: boolean;
  locked?: boolean;
  lockReason?: string;
  theme?: ThemeId;
  onSelect?: (moduleId: McpModuleId) => void;
  'data-testid'?: string;
}

export function McpModuleOption({
  moduleId,
  name,
  icon,
  tag,
  effect,
  active = false,
  locked = false,
  lockReason,
  theme,
  onSelect,
  'data-testid': dataTestId,
}: McpModuleOptionProps): ReactElement {
  const resolvedIcon = icon ?? MCP_MODULE_ICON_MAP[moduleId];
  const resolvedTestId = dataTestId ?? `mcp-option-${moduleId}`;
  const isActive = !locked && active;

  return (
    <button
      type="button"
      data-testid={resolvedTestId}
      data-module-id={moduleId}
      data-locked={String(locked)}
      data-active={String(isActive)}
      data-theme={theme}
      disabled={locked}
      aria-disabled={locked ? true : undefined}
      aria-pressed={locked ? undefined : isActive}
      onClick={locked ? undefined : () => onSelect?.(moduleId)}
      className="loadout-mcp-option"
    >
      <span className="loadout-mcp-option__icon">
        <VectorIconSvg
          icon={locked ? 'ui_lock' : resolvedIcon}
          size={locked ? 18 : 22}
          theme={theme}
          className="pointer-events-none"
        />
      </span>
      <span className="loadout-mcp-option__body">
        <span className="loadout-mcp-option__header">
          <span className={`loadout-mcp-option__name${locked ? ' line-through' : ''}`}>{name}</span>
          {locked ? (
            <span className="loadout-mcp-option__lock-pill">LOCKED</span>
          ) : (
            <span className="loadout-mcp-option__badges">
              {tag ? <span className="loadout-mcp-option__tag">{tag}</span> : null}
              {isActive ? (
                <VectorIconSvg
                  icon="ui_check"
                  size={13}
                  theme={theme}
                  className="pointer-events-none"
                />
              ) : null}
            </span>
          )}
        </span>
        {locked ? (
          <span
            data-testid={`mcp-lock-reason-${moduleId}`}
            className="loadout-mcp-option__reason"
          >
            {lockReason ?? 'Restricted for active Role'}
          </span>
        ) : effect ? (
          <span className="loadout-mcp-option__effect">{effect}</span>
        ) : null}
      </span>
    </button>
  );
}

export interface ProtocolOptionProps {
  protocolId: ProtocolId;
  name: string;
  description: string;
  icon?: VectorIconId;
  active?: boolean;
  theme?: ThemeId;
  onSelect?: (protocolId: ProtocolId) => void;
  'data-testid'?: string;
}

export function ProtocolOption({
  protocolId,
  name,
  description,
  icon,
  active = false,
  theme,
  onSelect,
  'data-testid': dataTestId,
}: ProtocolOptionProps): ReactElement {
  const resolvedIcon = icon ?? PROTOCOL_ICON_MAP[protocolId];
  const resolvedTestId = dataTestId ?? `protocol-option-${protocolId}`;

  return (
    <button
      type="button"
      data-testid={resolvedTestId}
      data-protocol-id={protocolId}
      data-active={String(active)}
      data-theme={theme}
      aria-pressed={active}
      onClick={() => onSelect?.(protocolId)}
      className="loadout-protocol-option"
    >
      <span className="loadout-protocol-option__icon">
        <VectorIconSvg
          icon={resolvedIcon}
          size={22}
          theme={theme}
          className="pointer-events-none"
        />
      </span>
      <span className="loadout-protocol-option__body">
        <span className="loadout-protocol-option__header">
          <span className="loadout-protocol-option__name">{name}</span>
          {active ? (
            <VectorIconSvg
              icon="ui_check"
              size={13}
              theme={theme}
              className="pointer-events-none"
            />
          ) : null}
        </span>
        <span className="loadout-protocol-option__desc">{description}</span>
      </span>
    </button>
  );
}

export interface RoleTabButtonProps {
  roleId: RoleId;
  name: string;
  icon?: VectorIconId;
  subtitle?: string;
  count?: number;
  accentColor?: string;
  active?: boolean;
  disabled?: boolean;
  role?: 'tab' | 'button';
  theme?: ThemeId;
  onClick?: (roleId: RoleId) => void;
  'data-testid'?: string;
}

export function RoleTabButton({
  roleId,
  name,
  icon,
  subtitle,
  count,
  accentColor,
  active = false,
  disabled = false,
  role = 'tab',
  theme,
  onClick,
  'data-testid': dataTestId,
}: RoleTabButtonProps): ReactElement {
  const resolvedIcon = icon ?? ROLE_ICON_MAP[roleId];
  const resolvedTestId = dataTestId ?? `role-tab-${roleId}`;
  const customStyle: (CSSProperties & { '--role-tab-accent': string }) | undefined = accentColor
    ? { '--role-tab-accent': accentColor }
    : undefined;

  return (
    <button
      type="button"
      role={role === 'tab' ? 'tab' : undefined}
      aria-selected={role === 'tab' ? active : undefined}
      aria-pressed={role === 'button' ? active : undefined}
      disabled={disabled}
      aria-disabled={disabled ? true : undefined}
      data-testid={resolvedTestId}
      data-role-id={roleId}
      data-active={String(active)}
      data-theme={theme}
      onClick={disabled ? undefined : () => onClick?.(roleId)}
      style={customStyle}
      className="loadout-role-tab"
    >
      <VectorIconSvg icon={resolvedIcon} size={17} theme={theme} className="pointer-events-none" />
      <span className="loadout-role-tab__text">
        <span className="loadout-role-tab__name">{name}</span>
        {subtitle ? <span className="loadout-role-tab__subtitle">{subtitle}</span> : null}
      </span>
      {count !== undefined ? <span className="loadout-role-tab__count">{count}</span> : null}
    </button>
  );
}
