export type AgentId =
  | 'ara'
  | 'miro'
  | 'remi'
  | 'ace'
  | 'zoe'
  | 'kai'
  | 'luna'
  | 'leo'
  | 'nia'
  | 'finn';

export type WireActorId = AgentId | 'owner' | 'archive' | 'squad';

export type RoleId = 'orchestrator' | 'builder' | 'strategist' | 'creator' | 'auditor';

export type PrimaryTerminalId =
  | 'term_dispatch'
  | 'term_dev'
  | 'term_scanner'
  | 'term_canvas'
  | 'term_probe';

export type McpModuleId =
  | 'mcp_comms'
  | 'mcp_memory'
  | 'mcp_sandbox'
  | 'mcp_api'
  | 'mcp_search'
  | 'mcp_brand'
  | 'mcp_redteam'
  | 'mcp_stylus_bridge';

export type ProtocolId = 'proto_hitl' | 'proto_consensus' | 'proto_pair' | 'proto_handoff';

export type LoadoutSlotId = 'primary' | 'mcp' | 'protocol';

export type EditableLoadoutSlotId = 'mcp' | 'protocol';

export interface AgentLoadout {
  role: RoleId;
  primary: PrimaryTerminalId;
  mcp: McpModuleId;
  protocol: ProtocolId;
}

export const ROLE_ORDER: readonly RoleId[] = [
  'orchestrator',
  'builder',
  'strategist',
  'creator',
  'auditor',
];

export const MCP_MODULE_ORDER: readonly McpModuleId[] = [
  'mcp_comms',
  'mcp_memory',
  'mcp_sandbox',
  'mcp_api',
  'mcp_search',
  'mcp_brand',
  'mcp_redteam',
  'mcp_stylus_bridge',
];

export const PROTOCOL_ORDER: readonly ProtocolId[] = [
  'proto_hitl',
  'proto_consensus',
  'proto_pair',
  'proto_handoff',
];

export const AGENT_ID_LIST: readonly AgentId[] = [
  'ara',
  'miro',
  'remi',
  'ace',
  'zoe',
  'kai',
  'luna',
  'leo',
  'nia',
  'finn',
];

export interface McpModuleContractDef {
  id: McpModuleId;
  name: string;
}

export const MCP_MODULE_CONTRACTS: Readonly<Record<McpModuleId, McpModuleContractDef>> = {
  mcp_comms: { id: 'mcp_comms', name: 'Omni-Comms Headset' },
  mcp_memory: { id: 'mcp_memory', name: 'Context Graph Tube' },
  mcp_sandbox: { id: 'mcp_sandbox', name: 'Container Sandbox Pack' },
  mcp_api: { id: 'mcp_api', name: 'Webhook Bridge Rig' },
  mcp_search: { id: 'mcp_search', name: 'Live Search Optics' },
  mcp_brand: { id: 'mcp_brand', name: 'Brand System Tube' },
  mcp_redteam: { id: 'mcp_redteam', name: 'Adversarial Optics' },
  mcp_stylus_bridge: { id: 'mcp_stylus_bridge', name: 'UI-Code Dual Bridge' },
};

export type McpAccess =
  | { allowed: true; tag: string; effect: string }
  | { allowed: false; reason: string; curated: boolean };

export interface RoleProtocolContract {
  id: ProtocolId;
  name: string;
  desc: string;
}

export interface RoleContractSpec {
  id: RoleId;
  name: string;
  color: string;
  lockedPrimary: {
    id: PrimaryTerminalId;
    name: string;
    desc: string;
  };
  defaultMcp: McpModuleId;
  defaultProtocol: ProtocolId;
  backendMap: string;
  stationAffinity: string;
  mcpAccess: Record<McpModuleId, McpAccess>;
  protocols: readonly RoleProtocolContract[];
}

interface RawRoleConfig {
  id: RoleId;
  name: string;
  color: string;
  lockedPrimary: {
    id: PrimaryTerminalId;
    name: string;
    desc: string;
  };
  defaultMcp: McpModuleId;
  defaultProtocol: ProtocolId;
  backendMap: string;
  stationAffinity: string;
  allowedMcp: Partial<Record<McpModuleId, { tag: string; effect: string }>>;
  curatedBlocks: Partial<Record<McpModuleId, string>>;
  protocols: readonly RoleProtocolContract[];
}

const RAW_ROLES: Record<RoleId, RawRoleConfig> = {
  orchestrator: {
    id: 'orchestrator',
    name: 'Orchestrator',
    color: '#2563eb',
    lockedPrimary: {
      id: 'term_dispatch',
      name: 'Dispatch Command Folio',
      desc: 'Role-locked: parses the user prompt, dispatches sub-tasks across the Squad, and consolidates the final draft.',
    },
    defaultMcp: 'mcp_comms',
    defaultProtocol: 'proto_hitl',
    backendMap: 'Supervisor Agent - Task Decomposition - Multi-Agent Router',
    stationAffinity: 'Command Desk / Holo Roundtable / Focus Suite',
    allowedMcp: {
      mcp_comms: {
        tag: 'SYNC',
        effect: 'Summons project teammates to the Holo Roundtable for a quick context-alignment stand-up.',
      },
      mcp_memory: {
        tag: 'RAG',
        effect: 'Projects a shared-memory context ring onto the floor around nearby executing Agents.',
      },
    },
    curatedBlocks: {
      mcp_sandbox: 'Not a build Role: may not modify production code containers.',
      mcp_redteam: 'Not a QA Role: does not run red-team stress scripts.',
    },
    protocols: [
      {
        id: 'proto_hitl',
        name: 'HITL Approval Gate',
        desc: 'Suspends at key milestones and raises a human Approval Gate.',
      },
      {
        id: 'proto_consensus',
        name: 'Roundtable Consensus',
        desc: 'Hosts a multi-Agent roundtable debate and converges on a final decision.',
      },
    ],
  },

  builder: {
    id: 'builder',
    name: 'Builder',
    color: '#10b981',
    lockedPrimary: {
      id: 'term_dev',
      name: 'Engineering Terminal',
      desc: 'Role-locked: wakes the multi-screen IDE and build-log stream when seated.',
    },
    defaultMcp: 'mcp_sandbox',
    defaultProtocol: 'proto_pair',
    backendMap: 'Code Interpreter - Git/Docker MCP - Live Preview Sandbox',
    stationAffinity: 'Triple-Monitor Command Desk / Dual Dev Studio',
    allowedMcp: {
      mcp_sandbox: {
        tag: 'EXEC',
        effect: 'Docks beside the desk when seated; the center screen renders a live runtime preview.',
      },
      mcp_api: {
        tag: 'WEBHOOK',
        effect: 'Connects external databases and automated publishing pipeline nodes.',
      },
      mcp_stylus_bridge: {
        tag: 'DUAL-SPEC',
        effect: '[Restricted dual-spec] Evolves into a Design Engineer, shipping UI and code solo.',
      },
    },
    curatedBlocks: {
      mcp_brand: 'Brand publishing rights are isolated: sign-off belongs to the Creator.',
      mcp_search: 'External trend research is owned by the Strategist, who relays a research Dossier.',
    },
    protocols: [
      {
        id: 'proto_pair',
        name: 'Pair Build & QA Link',
        desc: 'Lets an Auditor or second Builder take the partner Slot for a paired scan.',
      },
      {
        id: 'proto_handoff',
        name: 'Build Dossier Relay',
        desc: 'Relays the finished preview build to the QA desk or pitch roundtable.',
      },
    ],
  },

  strategist: {
    id: 'strategist',
    name: 'Strategist',
    color: '#0891b2',
    lockedPrimary: {
      id: 'term_scanner',
      name: 'RAG Telemetry Slate',
      desc: 'Role-locked: pulls live web pages and internal metrics into a cited, structured research Dossier.',
    },
    defaultMcp: 'mcp_search',
    defaultProtocol: 'proto_handoff',
    backendMap: 'Web Search MCP - SQL/Telemetry Reader - Citation Verifier',
    stationAffinity: 'Standing Pitch Whiteboard / Holo Roundtable',
    allowedMcp: {
      mcp_search: {
        tag: 'SEARCH',
        effect: 'Lights a LIVE signal at the pitch whiteboard and refreshes competitor funnel charts.',
      },
      mcp_memory: {
        tag: 'VECTOR',
        effect: 'Draws a blue data-sync line between whiteboard and roundtable so the Squad shares citations.',
      },
    },
    curatedBlocks: {
      mcp_sandbox: 'Read-only analysis scope: container write operations are blocked.',
      mcp_redteam: 'Dedicated to intelligence input; does not join destructive stress tests.',
    },
    protocols: [
      {
        id: 'proto_handoff',
        name: 'Research Dossier Relay',
        desc: 'Carries the finished research Dossier across Room Modules to downstream Creators or Builders.',
      },
      {
        id: 'proto_consensus',
        name: 'Evidence Projection',
        desc: 'Lights the blue evidence-data sector at the Holo Roundtable.',
      },
    ],
  },

  creator: {
    id: 'creator',
    name: 'Creator',
    color: '#db2777',
    lockedPrimary: {
      id: 'term_canvas',
      name: 'Pro Creative Pad',
      desc: 'Role-locked: drafts multi-channel campaign copy, social schedules, and visual storyboards.',
    },
    defaultMcp: 'mcp_brand',
    defaultProtocol: 'proto_hitl',
    backendMap: 'Copywriting & Visual Gen - Brand Guard - CMS Draft Stage',
    stationAffinity: 'Dual Dev Studio / Pitch Whiteboard / Focus Suite',
    allowedMcp: {
      mcp_brand: {
        tag: 'BRAND',
        effect: 'Stands beside the desk when seated, unfolding standard color swatches and locking brand voice.',
      },
      mcp_search: {
        tag: 'DUAL-SPEC',
        effect: '[Restricted dual-spec] Evolves into a Growth Creator with roundtable A/B conversion forecasts.',
      },
      mcp_stylus_bridge: {
        tag: 'DUAL-SPEC',
        effect: '[Restricted dual-spec] Evolves into a Design Engineer, syncing UI and code solo.',
      },
    },
    curatedBlocks: {
      mcp_sandbox: 'Content-safety isolation: server terminal access is blocked.',
      mcp_redteam: 'Does not run security attack-and-defense tests.',
    },
    protocols: [
      {
        id: 'proto_hitl',
        name: 'Mandatory Pre-Publish Gate',
        desc: 'Before anything ships, raises a NEEDS YOU Approval Gate card above the Agent for human sign-off.',
      },
      {
        id: 'proto_handoff',
        name: 'Draft Pin & Archive',
        desc: 'Once approved, sends the final draft to the Output Outbox to be sealed as an Output.',
      },
      {
        id: 'proto_consensus',
        name: 'Creative Sector Pitch',
        desc: 'Lights the pink creative-proposal sector at the Holo Roundtable during multi-Agent consensus.',
      },
    ],
  },

  auditor: {
    id: 'auditor',
    name: 'Auditor',
    color: '#d97706',
    lockedPrimary: {
      id: 'term_probe',
      name: 'Diagnostic Audit Probe',
      desc: "Role-locked: never drafts first versions; fact-checks, regression-tests, and safety-stamps teammates' work.",
    },
    defaultMcp: 'mcp_redteam',
    defaultProtocol: 'proto_pair',
    backendMap: 'Critic/Judge LLM - E2E Test Runner - Guardrail Policy',
    stationAffinity: 'Partner Review Slot / NEUET Stress-Test Rig / Outbox',
    allowedMcp: {
      mcp_redteam: {
        tag: 'FUZZ',
        effect: 'Plugs into the arcade stress-test rig for high-concurrency and prompt-injection drills.',
      },
      mcp_api: {
        tag: 'ASSERT',
        effect: "Scans a teammate's screen over the shoulder and stamps a green PASS seal on success.",
      },
    },
    curatedBlocks: {
      mcp_brand: 'Referee and player stay separate: Auditors never draft outbound releases.',
      mcp_memory: 'Keeps an independent, zero-contamination context for objective hallucination checks.',
    },
    protocols: [
      {
        id: 'proto_pair',
        name: 'Over-the-Shoulder Scan',
        desc: 'Walks to the partner Slot behind a Builder or Creator and projects a scan sector.',
      },
      {
        id: 'proto_hitl',
        name: 'Risk Circuit Breaker',
        desc: 'Flags high-risk hallucinations or privilege overreach in red and notifies the user immediately.',
      },
    ],
  },
};

function deriveOwningRoleNamesForMcp(moduleId: McpModuleId): string {
  return ROLE_ORDER.filter((rId) => Boolean(RAW_ROLES[rId].allowedMcp[moduleId]))
    .map((rId) => RAW_ROLES[rId].name)
    .join(' / ');
}

function deriveOwningRoleNamesForProtocol(protocolId: ProtocolId): string {
  return ROLE_ORDER.filter((rId) =>
    RAW_ROLES[rId].protocols.some((p) => p.id === protocolId),
  )
    .map((rId) => RAW_ROLES[rId].name)
    .join(' / ');
}

function buildMcpAccessEntry(raw: (typeof RAW_ROLES)[RoleId], modId: McpModuleId): McpAccess {
  const allowedEntry = raw.allowedMcp[modId];
  if (allowedEntry) {
    return { allowed: true, tag: allowedEntry.tag, effect: allowedEntry.effect };
  }
  const curatedReason = raw.curatedBlocks[modId];
  if (curatedReason) {
    return { allowed: false, reason: curatedReason, curated: true };
  }
  return {
    allowed: false,
    reason: `Reserved for ${deriveOwningRoleNamesForMcp(modId)}`,
    curated: false,
  };
}

function buildRoleMcpMap(roleId: RoleId): Record<McpModuleId, McpAccess> {
  const raw = RAW_ROLES[roleId];
  return {
    mcp_comms: buildMcpAccessEntry(raw, 'mcp_comms'),
    mcp_memory: buildMcpAccessEntry(raw, 'mcp_memory'),
    mcp_sandbox: buildMcpAccessEntry(raw, 'mcp_sandbox'),
    mcp_api: buildMcpAccessEntry(raw, 'mcp_api'),
    mcp_search: buildMcpAccessEntry(raw, 'mcp_search'),
    mcp_brand: buildMcpAccessEntry(raw, 'mcp_brand'),
    mcp_redteam: buildMcpAccessEntry(raw, 'mcp_redteam'),
    mcp_stylus_bridge: buildMcpAccessEntry(raw, 'mcp_stylus_bridge'),
  };
}

function buildRoleMcpAccessMatrix(): Record<RoleId, Record<McpModuleId, McpAccess>> {
  return {
    orchestrator: buildRoleMcpMap('orchestrator'),
    strategist: buildRoleMcpMap('strategist'),
    creator: buildRoleMcpMap('creator'),
    builder: buildRoleMcpMap('builder'),
    auditor: buildRoleMcpMap('auditor'),
  };
}

export const ROLE_MCP_ACCESS: Record<RoleId, Record<McpModuleId, McpAccess>> =
  buildRoleMcpAccessMatrix();

function buildSingleRoleContract(roleId: RoleId): RoleContractSpec {
  const raw = RAW_ROLES[roleId];
  return {
    id: raw.id,
    name: raw.name,
    color: raw.color,
    lockedPrimary: { ...raw.lockedPrimary },
    defaultMcp: raw.defaultMcp,
    defaultProtocol: raw.defaultProtocol,
    backendMap: raw.backendMap,
    stationAffinity: raw.stationAffinity,
    mcpAccess: ROLE_MCP_ACCESS[roleId],
    protocols: raw.protocols.map((p) => ({ ...p })),
  };
}

function buildRoleContracts(): Record<RoleId, RoleContractSpec> {
  return {
    orchestrator: buildSingleRoleContract('orchestrator'),
    strategist: buildSingleRoleContract('strategist'),
    creator: buildSingleRoleContract('creator'),
    builder: buildSingleRoleContract('builder'),
    auditor: buildSingleRoleContract('auditor'),
  };
}

export const ROLES_CONTRACT_SPEC: Record<RoleId, RoleContractSpec> = buildRoleContracts();

export function getOrderedMcpModulesForRole(role: RoleId): McpModuleId[] {
  const accessMap = ROLE_MCP_ACCESS[role];
  const allowed: McpModuleId[] = [];
  const curatedBlocked: McpModuleId[] = [];
  const derivedBlocked: McpModuleId[] = [];

  for (const modId of MCP_MODULE_ORDER) {
    const acc = accessMap[modId];
    if (acc.allowed) {
      allowed.push(modId);
    } else if (acc.curated) {
      curatedBlocked.push(modId);
    } else {
      derivedBlocked.push(modId);
    }
  }

  return [...allowed, ...curatedBlocked, ...derivedBlocked];
}

export type LoadoutValidationResult =
  | { ok: true }
  | {
      ok: false;
      violations: Array<{
        slot: 'mcp' | 'protocol';
        id: McpModuleId | ProtocolId;
        reason: string;
      }>;
    };

export function validateAgentLoadout(
  role: RoleId,
  mcp: McpModuleId,
  protocol: ProtocolId,
): LoadoutValidationResult {
  const spec = ROLES_CONTRACT_SPEC[role];
  const violations: Array<{
    slot: 'mcp' | 'protocol';
    id: McpModuleId | ProtocolId;
    reason: string;
  }> = [];

  const mcpEntry = spec?.mcpAccess?.[mcp];
  if (!mcpEntry || !mcpEntry.allowed) {
    violations.push({
      slot: 'mcp',
      id: mcp,
      reason: mcpEntry ? mcpEntry.reason : 'Unknown MCP Module.',
    });
  }

  const protoAllowed = Boolean(spec?.protocols.some((p) => p.id === protocol));
  if (!protoAllowed) {
    const owners = PROTOCOL_ORDER.includes(protocol)
      ? deriveOwningRoleNamesForProtocol(protocol)
      : '';
    violations.push({
      slot: 'protocol',
      id: protocol,
      reason: owners ? `Reserved for ${owners}` : 'Protocol unavailable for this Role.',
    });
  }

  if (violations.length === 0) {
    return { ok: true };
  }
  return { ok: false, violations };
}

export function migrateLoadoutForRole(
  prev: AgentLoadout,
  nextRole: RoleId,
): { loadout: AgentLoadout; migrated: LoadoutSlotId[] } {
  const spec = ROLES_CONTRACT_SPEC[nextRole];
  const migrated: LoadoutSlotId[] = [];

  const nextPrimary = spec.lockedPrimary.id;
  if (prev.primary !== nextPrimary) {
    migrated.push('primary');
  }

  const mcpAllowed = Boolean(spec.mcpAccess[prev.mcp]?.allowed);
  const nextMcp = mcpAllowed ? prev.mcp : spec.defaultMcp;
  if (!mcpAllowed) {
    migrated.push('mcp');
  }

  const protoAllowed = spec.protocols.some((p) => p.id === prev.protocol);
  const nextProtocol = protoAllowed ? prev.protocol : spec.defaultProtocol;
  if (!protoAllowed) {
    migrated.push('protocol');
  }

  return {
    loadout: {
      role: nextRole,
      primary: nextPrimary,
      mcp: nextMcp,
      protocol: nextProtocol,
    },
    migrated,
  };
}
