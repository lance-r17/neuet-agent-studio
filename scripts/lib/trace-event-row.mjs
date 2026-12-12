import { isValidIsoUtcTimestamp, makeIssue } from './factory-check-support.mjs';
import {
  ACTOR_BEARING_KEYS,
  CANONICAL_DECISION_SET,
  CANONICAL_EVENT_SET,
  CANONICAL_GATE_SET,
  CANONICAL_MCP_SET,
  CANONICAL_PROTOCOL_SET,
  CANONICAL_ROLE_SET,
  CANONICAL_STATION_SET,
  FACTORY_AGENT_SET,
  FIELD_REPORT_PATH_RE,
  HISTORICAL_ACTOR_SET,
  LEGACY_GATE_SET,
  LEGACY_STATION_SET,
  STRICT_BASE_KEYS,
  STRICT_BOOLEAN_KEYS,
  STRICT_EVENT_EXTRA_KEYS,
  TRACE_PROSE_EXCEPTIONS,
  VALID_VERDICT_SET,
  collectStrictTraceStringsAndKeys,
} from './trace-contract.mjs';

export function validateLegacyBaselineRow(relPath, lineNumber, rawObj, expectedIssue, errors) {
  if (!rawObj || typeof rawObj !== 'object' || Array.isArray(rawObj)) {
    errors.push(makeIssue(relPath, lineNumber, 'row', 'trace-json-object', 'Row must be a JSON object.'));
    return;
  }
  if (!isValidIsoUtcTimestamp(rawObj.ts)) {
    errors.push(makeIssue(relPath, lineNumber, 'ts', 'trace-invalid-ts', `Invalid ISO UTC ts: ${String(rawObj.ts)}`));
  }
  if (rawObj.issue !== expectedIssue) {
    errors.push(
      makeIssue(relPath, lineNumber, 'issue', 'trace-issue-mismatch', `Expected issue ${expectedIssue}, got ${String(rawObj.issue)}`),
    );
  }
  if (!CANONICAL_EVENT_SET.has(rawObj.event)) {
    errors.push(makeIssue(relPath, lineNumber, 'event', 'trace-invalid-event', `Unknown event: ${String(rawObj.event)}`));
  }
  if (!HISTORICAL_ACTOR_SET.has(rawObj.from)) {
    errors.push(makeIssue(relPath, lineNumber, 'from', 'trace-invalid-actor', `Invalid from: ${String(rawObj.from)}`));
  }
  if (!HISTORICAL_ACTOR_SET.has(rawObj.to)) {
    errors.push(makeIssue(relPath, lineNumber, 'to', 'trace-invalid-actor', `Invalid to: ${String(rawObj.to)}`));
  }
  if (!CANONICAL_ROLE_SET.has(rawObj.role)) {
    errors.push(makeIssue(relPath, lineNumber, 'role', 'trace-invalid-role', `Invalid role: ${String(rawObj.role)}`));
  }
  if (!LEGACY_STATION_SET.has(rawObj.station)) {
    errors.push(makeIssue(relPath, lineNumber, 'station', 'trace-invalid-station', `Invalid station: ${String(rawObj.station)}`));
  }
  if (rawObj.event === 'qa.completed' && !VALID_VERDICT_SET.has(rawObj.verdict)) {
    errors.push(makeIssue(relPath, lineNumber, 'verdict', 'trace-invalid-verdict', `Invalid verdict: ${String(rawObj.verdict)}`));
  }
  if ((rawObj.event === 'hitl.requested' || rawObj.event === 'hitl.resolved') && !LEGACY_GATE_SET.has(rawObj.gate)) {
    errors.push(makeIssue(relPath, lineNumber, 'gate', 'trace-invalid-gate', `Invalid gate: ${String(rawObj.gate)}`));
  }
}

export function validateStrictCanonicalTraceRow(relPath, lineNumber, rawObj, expectedIssue, glossaryMatcher, errors) {
  if (!rawObj || typeof rawObj !== 'object' || Array.isArray(rawObj)) {
    errors.push(makeIssue(relPath, lineNumber, 'row', 'trace-json-object', 'Row must be a JSON object.'));
    return;
  }

  if (!isValidIsoUtcTimestamp(rawObj.ts)) {
    errors.push(makeIssue(relPath, lineNumber, 'ts', 'trace-strict-ts', `Invalid strict ISO UTC timestamp: ${String(rawObj.ts)}`));
  }

  if (!Number.isInteger(rawObj.issue) || rawObj.issue <= 0 || (expectedIssue !== null && rawObj.issue !== expectedIssue)) {
    errors.push(
      makeIssue(
        relPath,
        lineNumber,
        'issue',
        'trace-strict-issue',
        expectedIssue !== null
          ? `Expected positive integer issue ${expectedIssue}, got ${String(rawObj.issue)}`
          : `Expected positive integer issue, got ${String(rawObj.issue)}`,
      ),
    );
  }

  if (!CANONICAL_EVENT_SET.has(rawObj.event)) {
    errors.push(makeIssue(relPath, lineNumber, 'event', 'trace-strict-event', `Invalid canonical event: ${String(rawObj.event)}`));
    return;
  }

  const allowedKeys = new Set([
    ...STRICT_BASE_KEYS,
    ...(STRICT_EVENT_EXTRA_KEYS[rawObj.event] ?? []),
  ]);
  for (const key of Object.keys(rawObj)) {
    if (!allowedKeys.has(key)) {
      errors.push(
        makeIssue(relPath, lineNumber, key, 'trace-strict-unknown-field', `Disallowed or unknown trace field "${key}" for event ${rawObj.event}.`),
      );
    }
  }

  if (!CANONICAL_ROLE_SET.has(rawObj.role)) {
    errors.push(makeIssue(relPath, lineNumber, 'role', 'trace-strict-role', `Invalid canonical role: ${String(rawObj.role)}`));
  }

  if (!CANONICAL_STATION_SET.has(rawObj.station)) {
    errors.push(
      makeIssue(
        relPath,
        lineNumber,
        'station',
        'trace-strict-station',
        `Non-canonical station "${String(rawObj.station)}" (must be StationCapability token).`,
      ),
    );
  }

  for (const actorKey of ACTOR_BEARING_KEYS) {
    const val = rawObj[actorKey];
    if (val === 'host' || val === 'fallback-auditor') {
      errors.push(
        makeIssue(
          relPath,
          lineNumber,
          actorKey,
          'trace-strict-banned-alias',
          `Legacy actor alias "${val}" in field "${actorKey}" is forbidden in canonical traces.`,
        ),
      );
    }
  }

  if (rawObj.agentId !== undefined) {
    if (!FACTORY_AGENT_SET.has(rawObj.agentId)) {
      errors.push(
        makeIssue(
          relPath,
          lineNumber,
          'agentId',
          'trace-strict-actor',
          `agentId must be one of ara|miro|zoe|kai|leo, got ${String(rawObj.agentId)}`,
        ),
      );
    } else if (rawObj.agentId !== rawObj.from && rawObj.agentId !== rawObj.to) {
      errors.push(
        makeIssue(
          relPath,
          lineNumber,
          'agentId',
          'trace-strict-actor-mismatch',
          `agentId "${rawObj.agentId}" must match from ("${String(rawObj.from)}") or to ("${String(rawObj.to)}").`,
        ),
      );
    }
  }

  if (rawObj.targetAgentId !== undefined && !FACTORY_AGENT_SET.has(rawObj.targetAgentId)) {
    errors.push(
      makeIssue(
        relPath,
        lineNumber,
        'targetAgentId',
        'trace-strict-actor',
        `targetAgentId must be one of ara|miro|zoe|kai|leo, got ${String(rawObj.targetAgentId)}`,
      ),
    );
  }

  if (rawObj.target !== undefined) {
    if (!FACTORY_AGENT_SET.has(rawObj.target) && rawObj.target !== 'squad') {
      errors.push(
        makeIssue(
          relPath,
          lineNumber,
          'target',
          'trace-strict-actor',
          `target must be a Factory Agent or squad, got ${String(rawObj.target)}`,
        ),
      );
    } else if (rawObj.target !== rawObj.to) {
      errors.push(
        makeIssue(
          relPath,
          lineNumber,
          'target',
          'trace-strict-actor-mismatch',
          `target "${rawObj.target}" must match to ("${String(rawObj.to)}").`,
        ),
      );
    }
  }

  if (rawObj.gateKind !== undefined) {
    if (!CANONICAL_GATE_SET.has(rawObj.gateKind)) {
      errors.push(
        makeIssue(
          relPath,
          lineNumber,
          'gateKind',
          'trace-strict-gate-kind',
          `Non-canonical gateKind "${String(rawObj.gateKind)}".`,
        ),
      );
    }
    if (rawObj.gate !== undefined && rawObj.gateKind !== rawObj.gate) {
      errors.push(
        makeIssue(
          relPath,
          lineNumber,
          'gateKind',
          'trace-strict-gate-mismatch',
          `gateKind "${String(rawObj.gateKind)}" contradicts gate "${String(rawObj.gate)}".`,
        ),
      );
    }
  }

  if (rawObj.mcp !== undefined && !CANONICAL_MCP_SET.has(rawObj.mcp)) {
    errors.push(
      makeIssue(
        relPath,
        lineNumber,
        'mcp',
        'trace-strict-mcp',
        `Invalid canonical mcp "${String(rawObj.mcp)}".`,
      ),
    );
  }

  if (rawObj.protocol !== undefined && !CANONICAL_PROTOCOL_SET.has(rawObj.protocol)) {
    errors.push(
      makeIssue(
        relPath,
        lineNumber,
        'protocol',
        'trace-strict-protocol',
        `Invalid canonical protocol "${String(rawObj.protocol)}".`,
      ),
    );
  }

  switch (rawObj.event) {
    case 'run.started': {
      if (!FACTORY_AGENT_SET.has(rawObj.from) && rawObj.from !== 'owner') {
        errors.push(makeIssue(relPath, lineNumber, 'from', 'trace-strict-actor', `run.started from must be a Factory Agent or owner, got ${String(rawObj.from)}`));
      }
      if (!FACTORY_AGENT_SET.has(rawObj.to) && rawObj.to !== 'squad') {
        errors.push(makeIssue(relPath, lineNumber, 'to', 'trace-strict-actor', `run.started to must be a Factory Agent or squad, got ${String(rawObj.to)}`));
      }
      break;
    }
    case 'task.assigned': {
      if (!FACTORY_AGENT_SET.has(rawObj.from)) {
        errors.push(makeIssue(relPath, lineNumber, 'from', 'trace-strict-actor', `task.assigned from must be one of ara|miro|zoe|kai|leo, got ${String(rawObj.from)}`));
      }
      if (!FACTORY_AGENT_SET.has(rawObj.to) && rawObj.to !== 'squad') {
        errors.push(makeIssue(relPath, lineNumber, 'to', 'trace-strict-actor', `task.assigned to must be a Factory Agent or squad, got ${String(rawObj.to)}`));
      }
      break;
    }
    case 'tool.invoked': {
      if (!FACTORY_AGENT_SET.has(rawObj.from)) {
        errors.push(makeIssue(relPath, lineNumber, 'from', 'trace-strict-actor', `tool.invoked from must be a Factory Agent, got ${String(rawObj.from)}`));
      }
      if (!FACTORY_AGENT_SET.has(rawObj.to)) {
        errors.push(makeIssue(relPath, lineNumber, 'to', 'trace-strict-actor', `tool.invoked to must be a Factory Agent, got ${String(rawObj.to)}`));
      }
      if (typeof rawObj.tool !== 'string' || !rawObj.tool.trim()) {
        errors.push(makeIssue(relPath, lineNumber, 'tool', 'trace-strict-required-field', 'tool.invoked requires a non-empty string tool field.'));
      }
      break;
    }
    case 'dossier.relayed': {
      if (!FACTORY_AGENT_SET.has(rawObj.from)) {
        errors.push(makeIssue(relPath, lineNumber, 'from', 'trace-strict-actor', `dossier.relayed from must be a Factory Agent, got ${String(rawObj.from)}`));
      }
      if (!FACTORY_AGENT_SET.has(rawObj.to)) {
        errors.push(makeIssue(relPath, lineNumber, 'to', 'trace-strict-actor', `dossier.relayed to must be a Factory Agent, got ${String(rawObj.to)}`));
      }
      if (typeof rawObj.dossierKind !== 'string' || !rawObj.dossierKind.trim()) {
        errors.push(makeIssue(relPath, lineNumber, 'dossierKind', 'trace-strict-required-field', 'dossier.relayed requires a non-empty string dossierKind.'));
      }
      break;
    }
    case 'qa.completed': {
      if (rawObj.from !== 'leo') {
        errors.push(makeIssue(relPath, lineNumber, 'from', 'trace-strict-actor', `qa.completed from must be "leo", got ${String(rawObj.from)}`));
      }
      if (!FACTORY_AGENT_SET.has(rawObj.to)) {
        errors.push(makeIssue(relPath, lineNumber, 'to', 'trace-strict-actor', `qa.completed to must be a Factory Agent, got ${String(rawObj.to)}`));
      }
      if (rawObj.station !== 'qa_review') {
        errors.push(makeIssue(relPath, lineNumber, 'station', 'trace-strict-station', `qa.completed station must be "qa_review", got ${String(rawObj.station)}`));
      }
      if (!VALID_VERDICT_SET.has(rawObj.verdict)) {
        errors.push(makeIssue(relPath, lineNumber, 'verdict', 'trace-strict-verdict', `qa.completed verdict must be PASS or REVISE, got ${String(rawObj.verdict)}`));
      }
      if (typeof rawObj.auditEngine !== 'string' || !rawObj.auditEngine.trim()) {
        errors.push(makeIssue(relPath, lineNumber, 'auditEngine', 'trace-strict-required-field', 'qa.completed requires a non-empty auditEngine string.'));
      }
      break;
    }
    case 'hitl.requested': {
      if (!FACTORY_AGENT_SET.has(rawObj.from)) {
        errors.push(makeIssue(relPath, lineNumber, 'from', 'trace-strict-actor', `hitl.requested from must be a Factory Agent, got ${String(rawObj.from)}`));
      }
      if (rawObj.to !== 'owner') {
        errors.push(makeIssue(relPath, lineNumber, 'to', 'trace-strict-actor', `hitl.requested to must be "owner", got ${String(rawObj.to)}`));
      }
      if (!CANONICAL_GATE_SET.has(rawObj.gate)) {
        errors.push(makeIssue(relPath, lineNumber, 'gate', 'trace-strict-gate', `Non-canonical gate "${String(rawObj.gate)}".`));
      }
      break;
    }
    case 'hitl.resolved': {
      if (rawObj.from !== 'owner') {
        errors.push(makeIssue(relPath, lineNumber, 'from', 'trace-strict-actor', `hitl.resolved from must be "owner", got ${String(rawObj.from)}`));
      }
      if (!FACTORY_AGENT_SET.has(rawObj.to)) {
        errors.push(makeIssue(relPath, lineNumber, 'to', 'trace-strict-actor', `hitl.resolved to must be a Factory Agent, got ${String(rawObj.to)}`));
      }
      if (!CANONICAL_GATE_SET.has(rawObj.gate)) {
        errors.push(makeIssue(relPath, lineNumber, 'gate', 'trace-strict-gate', `Non-canonical gate "${String(rawObj.gate)}".`));
      }
      if (typeof rawObj.decision !== 'string' || !rawObj.decision.trim()) {
        errors.push(makeIssue(relPath, lineNumber, 'decision', 'trace-strict-required-field', 'hitl.resolved requires a non-empty decision string.'));
      } else if (!CANONICAL_DECISION_SET.has(rawObj.decision)) {
        errors.push(
          makeIssue(
            relPath,
            lineNumber,
            'decision',
            'trace-strict-decision',
            `Non-canonical hitl.resolved decision "${rawObj.decision}".`,
          ),
        );
      }
      break;
    }
    case 'output.archived': {
      if (!FACTORY_AGENT_SET.has(rawObj.from)) {
        errors.push(makeIssue(relPath, lineNumber, 'from', 'trace-strict-actor', `output.archived from must be a Factory Agent, got ${String(rawObj.from)}`));
      }
      if (rawObj.to !== 'archive') {
        errors.push(makeIssue(relPath, lineNumber, 'to', 'trace-strict-actor', `output.archived to must be "archive", got ${String(rawObj.to)}`));
      }
      if (rawObj.station !== 'outbox') {
        errors.push(makeIssue(relPath, lineNumber, 'station', 'trace-strict-station', `output.archived station must be "outbox", got ${String(rawObj.station)}`));
      }
      if (!Number.isInteger(rawObj.pr) || rawObj.pr <= 0) {
        errors.push(makeIssue(relPath, lineNumber, 'pr', 'trace-strict-required-field', `output.archived requires a positive integer pr, got ${String(rawObj.pr)}`));
      }
      if (typeof rawObj.fieldReport !== 'string' || !FIELD_REPORT_PATH_RE.test(rawObj.fieldReport)) {
        errors.push(
          makeIssue(
            relPath,
            lineNumber,
            'fieldReport',
            'trace-strict-required-field',
            `output.archived requires fieldReport matching docs/factory/field-reports/NNNN-*.md, got ${String(rawObj.fieldReport)}`,
          ),
        );
      }
      break;
    }
  }

  for (const boolKey of STRICT_BOOLEAN_KEYS) {
    if (rawObj[boolKey] !== undefined && typeof rawObj[boolKey] !== 'boolean') {
      errors.push(
        makeIssue(
          relPath,
          lineNumber,
          boolKey,
          'trace-strict-field-type',
          `Field "${boolKey}" must be a boolean, got ${typeof rawObj[boolKey]}.`,
        ),
      );
    }
  }

  if (
    rawObj.eventId !== undefined &&
    (typeof rawObj.eventId !== 'string' || !rawObj.eventId.trim())
  ) {
    errors.push(
      makeIssue(
        relPath,
        lineNumber,
        'eventId',
        'trace-strict-event-id',
        `Field "eventId" must be a non-empty string, got ${String(rawObj.eventId)}.`,
      ),
    );
  }

  if (
    rawObj.lifecycle !== undefined &&
    rawObj.lifecycle !== 'started' &&
    rawObj.lifecycle !== 'completed'
  ) {
    errors.push(
      makeIssue(
        relPath,
        lineNumber,
        'lifecycle',
        'trace-strict-lifecycle',
        `Field "lifecycle" must be "started" or "completed", got ${String(rawObj.lifecycle)}.`,
      ),
    );
  }

  if (rawObj.startedAt !== undefined && !isValidIsoUtcTimestamp(rawObj.startedAt)) {
    errors.push(
      makeIssue(
        relPath,
        lineNumber,
        'startedAt',
        'trace-strict-started-at',
        `Invalid strict ISO UTC startedAt: ${String(rawObj.startedAt)}`,
      ),
    );
  }

  if (rawObj.endedAt !== undefined && !isValidIsoUtcTimestamp(rawObj.endedAt)) {
    errors.push(
      makeIssue(
        relPath,
        lineNumber,
        'endedAt',
        'trace-strict-ended-at',
        `Invalid strict ISO UTC endedAt: ${String(rawObj.endedAt)}`,
      ),
    );
  }

  if (
    isValidIsoUtcTimestamp(rawObj.startedAt) &&
    isValidIsoUtcTimestamp(rawObj.endedAt) &&
    Date.parse(rawObj.endedAt) < Date.parse(rawObj.startedAt)
  ) {
    errors.push(
      makeIssue(
        relPath,
        lineNumber,
        'endedAt',
        'trace-strict-duration-order',
        `endedAt (${rawObj.endedAt}) must not precede startedAt (${rawObj.startedAt}).`,
      ),
    );
  }

  if (
    rawObj.durationMs !== undefined &&
    (typeof rawObj.durationMs !== 'number' ||
      !Number.isFinite(rawObj.durationMs) ||
      rawObj.durationMs < 0)
  ) {
    errors.push(
      makeIssue(
        relPath,
        lineNumber,
        'durationMs',
        'trace-strict-duration',
        `Field "durationMs" must be a non-negative finite number, got ${String(rawObj.durationMs)}.`,
      ),
    );
  }

  for (const { field, text } of collectStrictTraceStringsAndKeys(rawObj)) {
    const leaks = glossaryMatcher.findMatches(text, {
      context: `${relPath}:${lineNumber}:${field}`,
      exceptions: TRACE_PROSE_EXCEPTIONS,
    });
    for (const leak of leaks) {
      errors.push(
        makeIssue(
          relPath,
          lineNumber,
          field,
          'glossary-avoid-leak',
          `Forbidden glossary synonym "${leak.match}" (use "${leak.owner}" instead).`,
        ),
      );
    }
  }
}
