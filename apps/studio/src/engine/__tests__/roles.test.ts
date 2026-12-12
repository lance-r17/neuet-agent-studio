import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  createGlossaryMatcher,
    type GlossaryException,
} from '../../../../../scripts/lib/glossary-guard.mjs';
import { AGENT_ORDER, AGENT_ROSTER, createDefaultLoadout } from '../catalog';
import { isVectorIconId } from '../icons';
import {
  getOrderedMcpModulesForRole,
  MCP_MODULE_ORDER,
  MCP_MODULES,
  migrateLoadoutForRole,
  PROTOCOLS,
  ROLE_MCP_ACCESS,
  ROLE_ORDER,
  ROLES_SPEC,
  validateAgentLoadout,
} from '../roles';
import type { AgentId, PrimaryTerminalId, ProtocolId, RoleId } from '../types';

const CJK_RE = /[\u3400-\u9fff]/;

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

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(CURRENT_DIR, '../../../../..');
const GLOSSARY_MATCHER = createGlossaryMatcher(
  fs.readFileSync(path.join(REPO_ROOT, 'GLOSSARY.md'), 'utf8'),
);

/**
 * Narrow span-contained exceptions for legitimate English engineering / product words in ROLES_SPEC
 * that happen to collide with unrelated GLOSSARY.md _Avoid_ entries (`user`, `build`, `node`, `channel`).
 * Never globally suppresses any avoid term.
 */
const ROLES_COPY_EXCEPTIONS: GlossaryException[] = [
  {
    id: 'roles-user-prompt',
    term: 'user',
    pattern: /\bparses the user prompt\b/g,
    contexts: ['ROLES_SPEC.orchestrator.lockedPrimary.desc'],
    reason: 'Refers to the human operator prompt, not an AI Agent.',
  },
  {
    id: 'roles-notifies-user',
    term: 'user',
    pattern: /\bnotifies the user immediately\b/g,
    contexts: ['ROLES_SPEC.auditor.protocols.proto_hitl.desc'],
    reason: 'Refers to the human operator receiving an escalation.',
  },
  {
    id: 'roles-build-role',
    term: 'build',
    pattern: /\bNot a build Role\b/g,
    contexts: [/^ROLES_SPEC\.orchestrator\.mcpAccess\.mcp_sandbox\.reason$/],
    reason: 'Engineering/coding capability noun, not a Loadout.',
  },
  {
    id: 'roles-build-log-stream',
    term: 'build',
    pattern: /\bbuild-log stream\b/g,
    contexts: ['ROLES_SPEC.builder.lockedPrimary.desc'],
    reason: 'Refers to CI/compiler build output stream.',
  },
  {
    id: 'roles-pair-build',
    term: 'build',
    pattern: /\bPair Build & QA Link\b/g,
    contexts: ['ROLES_SPEC.builder.protocols.proto_pair.name'],
    reason: 'Canonical Protocol title for engineering build + QA review.',
  },
  {
    id: 'roles-build-dossier-relay',
    term: 'build',
    pattern: /\bBuild Dossier Relay\b/g,
    contexts: ['ROLES_SPEC.builder.protocols.proto_handoff.name'],
    reason: 'Canonical Protocol title for relaying software build Dossiers.',
  },
  {
    id: 'roles-preview-build',
    term: 'build',
    pattern: /\bpreview build\b/g,
    contexts: ['ROLES_SPEC.builder.protocols.proto_handoff.desc'],
    reason: 'Refers to the compiled application preview artifact.',
  },
  {
    id: 'roles-pipeline-nodes',
    term: 'node',
    pattern: /\bpublishing pipeline nodes\b/g,
    contexts: ['ROLES_SPEC.builder.mcpAccess.mcp_api.effect'],
    reason: 'Refers to external webhook/API graph endpoints, not a Station.',
  },
  {
    id: 'roles-multi-channel-copy',
    term: 'channel',
    pattern: /\bmulti-channel campaign copy\b/g,
    contexts: ['ROLES_SPEC.creator.lockedPrimary.desc'],
    reason: 'Refers to external marketing distribution channels, not a Squad.',
  },
];

describe('5-Role Governance Domain Module (src/engine/roles.ts)', () => {
  it('enforces a total 5-Role <-> 5-PrimaryTerminal bijection and exhaustive 5x8 MCP access matrix', () => {
    expect(ROLE_ORDER).toEqual([
      'orchestrator',
      'builder',
      'strategist',
      'creator',
      'auditor',
    ]);
    expect(MCP_MODULE_ORDER).toHaveLength(8);
    expect(Object.keys(MCP_MODULES)).toHaveLength(8);
    expect(Object.keys(PROTOCOLS)).toHaveLength(4);

    const seenTerminals = new Set<PrimaryTerminalId>();

    for (const roleId of ROLE_ORDER) {
      const spec = ROLES_SPEC[roleId];
      expect(spec.id).toBe(roleId);
      expect(isVectorIconId(spec.icon)).toBe(true);
      expect(spec.color).toMatch(/^#[0-9a-f]{6}$/i);

      // Locked Slot 1 primary terminal bijection
      expect(isVectorIconId(spec.lockedPrimary.icon)).toBe(true);
      expect(spec.lockedPrimary.name.length).toBeGreaterThan(3);
      expect(spec.lockedPrimary.desc.startsWith('Role-locked:')).toBe(true);
      seenTerminals.add(spec.lockedPrimary.id);

      // Default MCP & Protocol must pass validation for their own Role
      expect(spec.mcpAccess[spec.defaultMcp].allowed).toBe(true);
      expect(spec.protocols.some((p) => p.id === spec.defaultProtocol)).toBe(true);
      expect(validateAgentLoadout(roleId, spec.defaultMcp, spec.defaultProtocol)).toEqual({
        ok: true,
      });

      // Every Role x all 8 MCP Modules resolves deterministically with non-empty copy
      const ordered = getOrderedMcpModulesForRole(roleId);
      expect(ordered).toHaveLength(8);
      expect(new Set(ordered).size).toBe(8);

      for (const modId of MCP_MODULE_ORDER) {
        const access = ROLE_MCP_ACCESS[roleId][modId];
        expect(access).toBe(spec.mcpAccess[modId]);
        if (access.allowed) {
          expect(access.tag.length).toBeGreaterThan(0);
          expect(access.effect.length).toBeGreaterThan(10);
        } else {
          expect(access.reason.length).toBeGreaterThan(8);
        }
      }

      // Protocols have valid icons and non-empty contextual names/descriptions
      expect(spec.protocols.length).toBeGreaterThanOrEqual(2);
      for (const proto of spec.protocols) {
        expect(isVectorIconId(proto.icon)).toBe(true);
        expect(proto.name.length).toBeGreaterThan(3);
        expect(proto.desc.length).toBeGreaterThan(10);
      }
    }

    expect(seenTerminals.size).toBe(5);
    expect(Array.from(seenTerminals).sort()).toEqual([
      'term_canvas',
      'term_dev',
      'term_dispatch',
      'term_probe',
      'term_scanner',
    ]);
  });

  it('enforces Gate 1 Q4 dual-spec overrides (mcp_stylus_bridge on Builder & Creator only; proto_consensus on Creator)', () => {
    const stylusAllowedRoles = ROLE_ORDER.filter(
      (rId) => ROLES_SPEC[rId].mcpAccess.mcp_stylus_bridge.allowed,
    );
    expect(stylusAllowedRoles).toEqual(['builder', 'creator']);

    const builderStylus = ROLES_SPEC.builder.mcpAccess.mcp_stylus_bridge;
    const creatorStylus = ROLES_SPEC.creator.mcpAccess.mcp_stylus_bridge;
    expect(builderStylus.allowed && builderStylus.tag).toBe('DUAL-SPEC');
    expect(creatorStylus.allowed && creatorStylus.tag).toBe('DUAL-SPEC');

    for (const blockedRole of ['orchestrator', 'strategist', 'auditor'] as RoleId[]) {
      const blocked = ROLES_SPEC[blockedRole].mcpAccess.mcp_stylus_bridge;
      expect(blocked).toEqual({
        allowed: false,
        reason: 'Reserved for Builder / Creator',
        curated: false,
      });
    }

    const creatorConsensus = ROLES_SPEC.creator.protocols.find(
      (p) => p.id === 'proto_consensus',
    );
    expect(creatorConsensus).toBeDefined();
    expect(creatorConsensus?.name).toBe('Creative Sector Pitch');
  });

  it('validates all 10 v3 AGENT_ROSTER default Roles, titles, and Loadouts (including Zoe & Luna)', () => {
    const expectedRosterRolesAndTitles: Record<AgentId, { role: RoleId; title: string }> = {
      ara: { role: 'orchestrator', title: 'Lead Orchestrator' },
      miro: { role: 'creator', title: 'Campaign Copywriter' },
      remi: { role: 'strategist', title: 'Data & RAG Analyst' },
      ace: { role: 'auditor', title: 'Compliance & Ops QA' },
      zoe: { role: 'creator', title: 'Product UI Designer' },
      kai: { role: 'builder', title: 'Full-Stack Builder' },
      luna: { role: 'creator', title: 'Brand Illustrator' },
      leo: { role: 'orchestrator', title: 'Principal Architect' },
      nia: { role: 'strategist', title: 'AI Eval Researcher' },
      finn: { role: 'auditor', title: 'Red-Team Stress QA' },
    };

    expect(AGENT_ORDER).toHaveLength(10);

    for (const agentId of AGENT_ORDER) {
      const meta = AGENT_ROSTER[agentId];
      expect(meta.defaultRole).toBe(expectedRosterRolesAndTitles[agentId].role);
      expect(meta.title).toBe(expectedRosterRolesAndTitles[agentId].title);

      const ld = createDefaultLoadout(agentId);
      expect(ld.role).toBe(meta.defaultRole);
      expect(ld.primary).toBe(ROLES_SPEC[ld.role].lockedPrimary.id);
      expect(validateAgentLoadout(ld.role, ld.mcp, ld.protocol)).toEqual({ ok: true });
    }

    // Explicit Gate 1 Q4 assertions for Zoe & Luna
    const zoeDefault = createDefaultLoadout('zoe');
    expect(zoeDefault).toEqual({
      role: 'creator',
      primary: 'term_canvas',
      mcp: 'mcp_stylus_bridge',
      protocol: 'proto_handoff',
    });
    expect(validateAgentLoadout(zoeDefault.role, zoeDefault.mcp, zoeDefault.protocol)).toEqual({
      ok: true,
    });

    const lunaDefault = createDefaultLoadout('luna');
    expect(lunaDefault).toEqual({
      role: 'creator',
      primary: 'term_canvas',
      mcp: 'mcp_brand',
      protocol: 'proto_consensus',
    });
    expect(
      validateAgentLoadout(lunaDefault.role, lunaDefault.mcp, lunaDefault.protocol),
    ).toEqual({ ok: true });
  });

  it('rejects curated MCP blocks, derived cross-Role MCP blocks, and disallowed Protocols with exact reasons', () => {
    // 1. Curated block: Creator mounting Container Sandbox Pack
    const creatorSandbox = validateAgentLoadout('creator', 'mcp_sandbox', 'proto_hitl');
    expect(creatorSandbox).toEqual({
      ok: false,
      violations: [
        {
          slot: 'mcp',
          id: 'mcp_sandbox',
          reason: 'Content-safety isolation: server terminal access is blocked.',
        },
      ],
    });

    // 2. Protocol violation: Builder attempting HITL Approval Gate
    const builderHitl = validateAgentLoadout('builder', 'mcp_sandbox', 'proto_hitl');
    expect(builderHitl).toEqual({
      ok: false,
      violations: [
        {
          slot: 'protocol',
          id: 'proto_hitl',
          reason: 'Reserved for Orchestrator / Creator / Auditor',
        },
      ],
    });

    // 3. Auto-derived block: Builder mounting Omni-Comms Headset -> Reserved for Orchestrator
    const builderComms = validateAgentLoadout('builder', 'mcp_comms', 'proto_pair');
    expect(builderComms).toEqual({
      ok: false,
      violations: [
        {
          slot: 'mcp',
          id: 'mcp_comms',
          reason: 'Reserved for Orchestrator',
        },
      ],
    });

    // 4. Simultaneous MCP + Protocol violations
    const doubleInvalid = validateAgentLoadout('auditor', 'mcp_sandbox', 'proto_consensus');
    expect(doubleInvalid.ok).toBe(false);
    if (!doubleInvalid.ok) {
      expect(doubleInvalid.violations).toEqual([
        { slot: 'mcp', id: 'mcp_sandbox', reason: 'Reserved for Builder' },
        {
          slot: 'protocol',
          id: 'proto_consensus',
          reason: 'Reserved for Orchestrator / Strategist / Creator',
        },
      ]);
    }
  });

  it('migrates Loadouts cleanly and idempotently across Role switches (preserving compatible dual-spec slots)', () => {
    // Zoe (creator: term_canvas + mcp_stylus_bridge + proto_handoff) -> builder
    // Retains mcp_stylus_bridge and proto_handoff; updates primary -> term_dev
    const zoeCreator = createDefaultLoadout('zoe');
    const zoeToBuilder = migrateLoadoutForRole(zoeCreator, 'builder');
    expect(zoeToBuilder).toEqual({
      loadout: {
        role: 'builder',
        primary: 'term_dev',
        mcp: 'mcp_stylus_bridge',
        protocol: 'proto_handoff',
      },
      migrated: ['primary'],
    });
    expect(
      validateAgentLoadout(
        zoeToBuilder.loadout.role,
        zoeToBuilder.loadout.mcp,
        zoeToBuilder.loadout.protocol,
      ),
    ).toEqual({ ok: true });

    // Idempotent second call on same Role
    expect(migrateLoadoutForRole(zoeToBuilder.loadout, 'builder')).toEqual({
      loadout: zoeToBuilder.loadout,
      migrated: [],
    });

    // Luna (creator: term_canvas + mcp_brand + proto_consensus) -> auditor
    // All 3 slots incompatible -> migrates ['primary', 'mcp', 'protocol'] to auditor defaults
    const lunaCreator = createDefaultLoadout('luna');
    const lunaToAuditor = migrateLoadoutForRole(lunaCreator, 'auditor');
    expect(lunaToAuditor).toEqual({
      loadout: {
        role: 'auditor',
        primary: 'term_probe',
        mcp: 'mcp_redteam',
        protocol: 'proto_pair',
      },
      migrated: ['primary', 'mcp', 'protocol'],
    });
    expect(migrateLoadoutForRole(lunaToAuditor.loadout, 'auditor')).toEqual({
      loadout: lunaToAuditor.loadout,
      migrated: [],
    });
  });

  it('enforces strict copy hygiene across all ROLES_SPEC and MCP_MODULES strings (zero CJK, zero emoji, zero banned glossary terms)', () => {
    const allStrings: Array<{ path: string; value: string }> = [];

    for (const modId of MCP_MODULE_ORDER) {
      allStrings.push({ path: `MCP_MODULES.${modId}.name`, value: MCP_MODULES[modId].name });
    }

    for (const roleId of ROLE_ORDER) {
      const r = ROLES_SPEC[roleId];
      allStrings.push(
        { path: `ROLES_SPEC.${roleId}.name`, value: r.name },
        { path: `ROLES_SPEC.${roleId}.lockedPrimary.name`, value: r.lockedPrimary.name },
        { path: `ROLES_SPEC.${roleId}.lockedPrimary.desc`, value: r.lockedPrimary.desc },
        { path: `ROLES_SPEC.${roleId}.backendMap`, value: r.backendMap },
        { path: `ROLES_SPEC.${roleId}.stationAffinity`, value: r.stationAffinity },
      );

      for (const modId of MCP_MODULE_ORDER) {
        const acc = r.mcpAccess[modId];
        if (acc.allowed) {
          allStrings.push(
            { path: `ROLES_SPEC.${roleId}.mcpAccess.${modId}.tag`, value: acc.tag },
            { path: `ROLES_SPEC.${roleId}.mcpAccess.${modId}.effect`, value: acc.effect },
          );
        } else {
          allStrings.push({
            path: `ROLES_SPEC.${roleId}.mcpAccess.${modId}.reason`,
            value: acc.reason,
          });
        }
      }

      for (const proto of r.protocols) {
        allStrings.push(
          { path: `ROLES_SPEC.${roleId}.protocols.${proto.id}.name`, value: proto.name },
          { path: `ROLES_SPEC.${roleId}.protocols.${proto.id}.desc`, value: proto.desc },
        );
      }
    }

    // Also include protocol violation reasons across all 4 ProtocolIds
    const allProtocols: ProtocolId[] = [
      'proto_hitl',
      'proto_consensus',
      'proto_pair',
      'proto_handoff',
    ];
    for (const roleId of ROLE_ORDER) {
      for (const pId of allProtocols) {
        const res = validateAgentLoadout(roleId, ROLES_SPEC[roleId].defaultMcp, pId);
        if (!res.ok) {
          for (const v of res.violations) {
            allStrings.push({
              path: `validateAgentLoadout(${roleId}, ${pId})`,
              value: v.reason,
            });
          }
        }
      }
    }

    expect(allStrings.length).toBeGreaterThan(70);

    for (const { path, value } of allStrings) {
      expect(CJK_RE.test(value), `${path} must contain zero CJK: "${value}"`).toBe(false);
      expect(ZERO_EMOJI_RE.test(value), `${path} must contain zero emoji: "${value}"`).toBe(
        false,
      );
      const glossaryViolations = GLOSSARY_MATCHER.findMatches(value, {
        context: path,
        exceptions: ROLES_COPY_EXCEPTIONS,
      });
      expect(
        glossaryViolations,
        `${path} must contain zero disallowed glossary terms: "${value}"`,
      ).toEqual([]);
    }
  });
});
