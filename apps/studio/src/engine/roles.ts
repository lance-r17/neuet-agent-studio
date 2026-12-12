import {
  MCP_MODULE_CONTRACTS,
  MCP_MODULE_ORDER,
  PROTOCOL_ORDER,
  ROLE_MCP_ACCESS,
  ROLE_ORDER,
  ROLES_CONTRACT_SPEC,
  getOrderedMcpModulesForRole,
  migrateLoadoutForRole,
  validateAgentLoadout,
  type McpAccess,
} from '@nas/shared-contracts';
import {
  MCP_MODULE_ICON_MAP,
  PRIMARY_TERMINAL_ICON_MAP,
  PROTOCOL_ICON_MAP,
  ROLE_ICON_MAP,
  type VectorIconId,
} from './icons';
import type {
  McpModuleId,
  PrimaryTerminalId,
  ProtocolId,
  RoleId,
} from './types';

export {
  MCP_MODULE_ORDER,
  ROLE_MCP_ACCESS,
  ROLE_ORDER,
  getOrderedMcpModulesForRole,
  migrateLoadoutForRole,
  validateAgentLoadout,
};

export interface McpModuleDef {
  id: McpModuleId;
  name: string;
  icon: VectorIconId;
}

function buildMcpModules(): Record<McpModuleId, McpModuleDef> {
  // SAFETY: loop iterates every McpModuleId in MCP_MODULE_ORDER.
  const out = {} as Record<McpModuleId, McpModuleDef>;
  for (const id of MCP_MODULE_ORDER) {
    out[id] = {
      id,
      name: MCP_MODULE_CONTRACTS[id].name,
      icon: MCP_MODULE_ICON_MAP[id],
    };
  }
  return out;
}

export const MCP_MODULES: Record<McpModuleId, McpModuleDef> = buildMcpModules();

function buildProtocols(): Record<ProtocolId, { id: ProtocolId; icon: VectorIconId }> {
  // SAFETY: loop iterates every ProtocolId in PROTOCOL_ORDER.
  const out = {} as Record<ProtocolId, { id: ProtocolId; icon: VectorIconId }>;
  for (const id of PROTOCOL_ORDER) {
    out[id] = { id, icon: PROTOCOL_ICON_MAP[id] };
  }
  return out;
}

export const PROTOCOLS: Record<ProtocolId, { id: ProtocolId; icon: VectorIconId }> =
  buildProtocols();

interface RoleProtocolSpec {
  id: ProtocolId;
  name: string;
  icon: VectorIconId;
  desc: string;
}

export interface RoleSpec {
  id: RoleId;
  name: string;
  color: string;
  icon: VectorIconId;
  lockedPrimary: {
    id: PrimaryTerminalId;
    name: string;
    icon: VectorIconId;
    desc: string;
  };
  defaultMcp: McpModuleId;
  defaultProtocol: ProtocolId;
  backendMap: string;
  stationAffinity: string;
  mcpAccess: Record<McpModuleId, McpAccess>;
  protocols: readonly RoleProtocolSpec[];
}

function buildRolesSpec(): Record<RoleId, RoleSpec> {
  // SAFETY: loop iterates every RoleId in ROLE_ORDER.
  const spec = {} as Record<RoleId, RoleSpec>;
  for (const roleId of ROLE_ORDER) {
    const contract = ROLES_CONTRACT_SPEC[roleId];
    spec[roleId] = {
      id: contract.id,
      name: contract.name,
      color: contract.color,
      icon: ROLE_ICON_MAP[roleId],
      lockedPrimary: {
        id: contract.lockedPrimary.id,
        name: contract.lockedPrimary.name,
        icon: PRIMARY_TERMINAL_ICON_MAP[contract.lockedPrimary.id],
        desc: contract.lockedPrimary.desc,
      },
      defaultMcp: contract.defaultMcp,
      defaultProtocol: contract.defaultProtocol,
      backendMap: contract.backendMap,
      stationAffinity: contract.stationAffinity,
      mcpAccess: ROLE_MCP_ACCESS[roleId],
      protocols: contract.protocols.map((p) => ({
        id: p.id,
        name: p.name,
        icon: PROTOCOLS[p.id].icon,
        desc: p.desc,
      })),
    };
  }
  return spec;
}

export const ROLES_SPEC: Record<RoleId, RoleSpec> = buildRolesSpec();
