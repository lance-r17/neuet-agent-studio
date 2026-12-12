import {
  FAIL_CLOSED_RUNTIME_CAPABILITIES,
  compareDecimalCursors,
  isValidDecimalCursor,
  validatePairTargetRequest,
  validateReplayListResponse,
  validateReplayTimelineResponse,
  validateResolveGateRequest,
  validateRuntimeCapabilities,
  validateRuntimeErrorEnvelope,
  validateRuntimeEvent,
  validateStartRunRequest,
  validateTargetCapabilities,
  type AgentRuntimeAdapter,
  type ApprovalGateResolution,
  type MutationAcceptedResponse,
  type PairTargetRequest,
  type RuntimeCapabilities,
  type RuntimeErrorCode,
  type RuntimeEvent,
  type RuntimeEventListener,
  type RuntimeReplayDescriptor,
  type RuntimeReplayTimelineResponse,
  type RuntimeRunRequest,
  type RuntimeTargetCapabilities,
} from '@nas/shared-contracts';

export type LiveConnectionPhase = 'demo' | 'connecting' | 'connected' | 'reconnecting' | 'error';

export class LiveRuntimeMutationError extends Error {
  readonly status: number;
  readonly code: RuntimeErrorCode;
  readonly recoveryHint?: string;
  readonly currentVersion?: string;
  readonly resyncRequired?: boolean;

  constructor(opts: {
    status: number;
    code: RuntimeErrorCode;
    message: string;
    recoveryHint?: string;
    currentVersion?: string;
    resyncRequired?: boolean;
  }) {
    super(opts.message);
    this.name = 'LiveRuntimeMutationError';
    this.status = opts.status;
    this.code = opts.code;
    this.recoveryHint = opts.recoveryHint;
    this.currentVersion = opts.currentVersion;
    this.resyncRequired = opts.resyncRequired;
  }
}

export interface LiveSseAdapterOptions {
  baseUrl: string;
  getAuthToken: () => string | null;
  onPhaseChange?: (phase: LiveConnectionPhase, errorMessage?: string | null) => void;
  onCapabilitiesChange?: (capabilities: RuntimeCapabilities) => void;
  onCursorExpired?: (error: LiveRuntimeMutationError) => void;
  fetchImpl?: typeof fetch;
  reconnectBaseDelayMs?: number;
  maxReconnectAttempts?: number;
}

const DEFAULT_RECONNECT_BASE_MS = 250;
const MAX_RECONNECT_DELAY_MS = 4000;
const DEFAULT_MAX_RECONNECT_ATTEMPTS = 5;
const MAX_DEDUPE_PER_TARGET = 2000;

function scrubSecretFromMessage(msg: string, secret?: string): string {
  const trimmed = secret?.trim();
  if (!trimmed || !msg.includes(trimmed)) return msg;
  return msg.split(trimmed).join('[redacted]');
}

function parseSseFrameJson(rawJson: string): { ok: true; value: unknown } | { ok: false } {
  try {
    return { ok: true, value: JSON.parse(rawJson) };
  } catch {
    return { ok: false };
  }
}

const OPTIONAL_MUTATION_STRING_FIELDS = ['runId', 'gateId', 'correlationId', 'message'] as const;

async function parseMutationAcceptedResponse(
  res: Response,
  label: string,
): Promise<MutationAcceptedResponse> {
  let raw: unknown;
  try {
    raw = await res.json();
  } catch {
    throw new LiveRuntimeMutationError({
      status: 500,
      code: 'INTERNAL',
      message: `Invalid ${label} response: malformed JSON`,
    });
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || !('accepted' in raw) || raw.accepted !== true) {
    throw new LiveRuntimeMutationError({
      status: 500,
      code: 'INTERNAL',
      message: `Invalid ${label} response: expected { accepted: true }`,
    });
  }
  const out: MutationAcceptedResponse = { accepted: true };
  for (const key of OPTIONAL_MUTATION_STRING_FIELDS) {
    const desc = Object.getOwnPropertyDescriptor(raw, key);
    if (desc && desc.value !== undefined) {
      if (typeof desc.value !== 'string') {
        throw new LiveRuntimeMutationError({
          status: 500,
          code: 'INTERNAL',
          message: `Invalid ${label} response: field "${key}" must be a string`,
        });
      }
      out[key] = desc.value;
    }
  }
  return out;
}

async function parseErrorResponse(
  res: Response,
  fallbackMsg: string,
  secretToScrub?: string,
): Promise<LiveRuntimeMutationError> {
  let nonJsonFallback = false;
  try {
    const raw: unknown = await res.json();
    const parsed = validateRuntimeErrorEnvelope(raw);
    if (parsed.ok) {
      return new LiveRuntimeMutationError({
        status: res.status,
        code: parsed.value.error.code,
        message: scrubSecretFromMessage(parsed.value.error.message, secretToScrub),
        recoveryHint: parsed.value.error.recoveryHint
          ? scrubSecretFromMessage(parsed.value.error.recoveryHint, secretToScrub)
          : undefined,
        currentVersion: parsed.value.error.currentVersion,
        resyncRequired: parsed.value.error.resyncRequired,
      });
    }
  } catch {
    nonJsonFallback = true;
  }
  void nonJsonFallback;
  return new LiveRuntimeMutationError({
    status: res.status,
    code: res.status === 401 ? 'UNAUTHORIZED' : res.status === 403 ? 'FORBIDDEN' : 'INTERNAL',
    message: scrubSecretFromMessage(`${fallbackMsg} (HTTP ${res.status})`, secretToScrub),
  });
}

export class LiveSseAdapter implements AgentRuntimeAdapter {
  readonly mode = 'live_sse' as const;

  private readonly baseUrl: string;
  private readonly getAuthToken: () => string | null;
  private readonly onPhaseChange?: (phase: LiveConnectionPhase, errorMessage?: string | null) => void;
  private readonly onCapabilitiesChange?: (capabilities: RuntimeCapabilities) => void;
  private readonly onCursorExpired?: (error: LiveRuntimeMutationError) => void;
  private readonly fetchImpl: typeof fetch;
  private readonly reconnectBaseDelayMs: number;
  private readonly maxReconnectAttempts: number;

  private readonly listeners = new Set<RuntimeEventListener>();
  private readonly cursorByTarget = new Map<string, string>();
  private readonly seenCursorsByTarget = new Map<string, string[]>();
  private readonly seenEventKeysByTarget = new Map<string, string[]>();

  private capabilities: RuntimeCapabilities = { ...FAIL_CLOSED_RUNTIME_CAPABILITIES };
  private activeTargetId = 'local-host';
  private disposed = false;
  private streamAbort: AbortController | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private streamGen = 0;

  constructor(options: LiveSseAdapterOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, '');
    this.getAuthToken = options.getAuthToken;
    this.onPhaseChange = options.onPhaseChange;
    this.onCapabilitiesChange = options.onCapabilitiesChange;
    this.onCursorExpired = options.onCursorExpired;
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
    this.reconnectBaseDelayMs = Math.max(20, options.reconnectBaseDelayMs ?? DEFAULT_RECONNECT_BASE_MS);
    this.maxReconnectAttempts = Math.max(0, options.maxReconnectAttempts ?? DEFAULT_MAX_RECONNECT_ATTEMPTS);
  }

  subscribe(listener: RuntimeEventListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  getCapabilities(): RuntimeCapabilities {
    return this.capabilities;
  }

  getActiveTargetId(): string {
    return this.activeTargetId;
  }

  getLastCursor(targetId = this.activeTargetId): string | null {
    return this.cursorByTarget.get(targetId) ?? null;
  }

  resetTargetScope(targetId: string): void {
    this.activeTargetId = targetId;
    this.cursorByTarget.delete(targetId);
    this.seenCursorsByTarget.delete(targetId);
    this.seenEventKeysByTarget.delete(targetId);
  }

  private buildHeaders(extra?: Record<string, string>): Record<string, string> {
    const headers: Record<string, string> = { ...(extra ?? {}) };
    const token = this.getAuthToken()?.trim();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    return headers;
  }

  private recordBoundedKey(map: Map<string, string[]>, targetId: string, key: string): boolean {
    let arr = map.get(targetId);
    if (!arr) {
      arr = [];
      map.set(targetId, arr);
    }
    if (arr.includes(key)) {
      return false;
    }
    arr.push(key);
    if (arr.length > MAX_DEDUPE_PER_TARGET) {
      arr.shift();
    }
    return true;
  }

  private emitValidatedEvent(targetId: string, cursor: string | null, ev: RuntimeEvent): void {
    if (cursor) {
      if (!isValidDecimalCursor(cursor)) {
        return;
      }
      const prevCursor = this.cursorByTarget.get(targetId);
      if (prevCursor && compareDecimalCursors(cursor, prevCursor) <= 0) {
        return;
      }
      if (!this.recordBoundedKey(this.seenCursorsByTarget, targetId, cursor)) {
        return;
      }
      this.cursorByTarget.set(targetId, cursor);
    }

    if (ev.eventId && ev.eventId.trim().length > 0) {
      const dedupeKey = `${targetId}::${ev.runId ?? ''}::${ev.eventId}::${ev.event}::${ev.lifecycle ?? ''}`;
      if (!this.recordBoundedKey(this.seenEventKeysByTarget, targetId, dedupeKey)) {
        return;
      }
    }

    for (const listener of [...this.listeners]) {
      listener(ev);
    }
  }

  async fetchCapabilities(signal?: AbortSignal): Promise<RuntimeCapabilities> {
    const res = await this.fetchImpl(`${this.baseUrl}/api/runtime/capabilities`, {
      method: 'GET',
      headers: this.buildHeaders(),
      signal,
    });
    if (!res.ok) {
      throw await parseErrorResponse(res, 'Failed to fetch runtime capabilities');
    }
    const raw: unknown = await res.json();
    const parsed = validateRuntimeCapabilities(raw);
    if (!parsed.ok) {
      throw new LiveRuntimeMutationError({
        status: 500,
        code: 'INTERNAL',
        message: `Invalid capabilities payload: ${parsed.reason}`,
      });
    }
    this.capabilities = parsed.value;
    if (parsed.value.targets?.activeTargetId) {
      this.activeTargetId = parsed.value.targets.activeTargetId;
    }
    this.onCapabilitiesChange?.(parsed.value);
    return parsed.value;
  }

  async connect(signal?: AbortSignal): Promise<RuntimeCapabilities> {
    this.stopStreamLoop();
    if (this.disposed) {
      return { ...FAIL_CLOSED_RUNTIME_CAPABILITIES };
    }
    this.onPhaseChange?.('connecting', null);

    try {
      const caps = await this.fetchCapabilities(signal);
      if (this.disposed || signal?.aborted) {
        return caps;
      }
      if (caps.supportsLiveStream) {
        await this.openSseLoop(0, signal);
      } else {
        this.onPhaseChange?.('connected', null);
      }
      return caps;
    } catch (err) {
      if (this.disposed || signal?.aborted) {
        return { ...FAIL_CLOSED_RUNTIME_CAPABILITIES };
      }
      const message =
        err instanceof Error ? err.message : 'Unable to connect to live runtime server.';
      this.capabilities = { ...FAIL_CLOSED_RUNTIME_CAPABILITIES };
      this.onCapabilitiesChange?.(this.capabilities);
      this.onPhaseChange?.('error', message);
      throw err;
    }
  }

  private stopStreamLoop(): void {
    this.streamGen += 1;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.streamAbort) {
      this.streamAbort.abort();
      this.streamAbort = null;
    }
  }

  private async openSseLoop(attempt: number, externalSignal?: AbortSignal): Promise<void> {
    if (this.disposed || externalSignal?.aborted) return;

    const myGen = ++this.streamGen;
    const ctrl = new AbortController();
    this.streamAbort = ctrl;

    const onExternalAbort = () => ctrl.abort();
    externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

    const targetId = this.activeTargetId;
    const lastCursor = this.cursorByTarget.get(targetId);
    const headers = this.buildHeaders({
      Accept: 'text/event-stream',
      ...(lastCursor ? { 'Last-Event-ID': lastCursor } : {}),
    });

    const eventsUrl = `${this.baseUrl}/api/runtime/events?targetId=${encodeURIComponent(targetId)}`;

    try {
      const res = await this.fetchImpl(eventsUrl, {
        method: 'GET',
        headers,
        signal: ctrl.signal,
      });

      if (this.disposed || myGen !== this.streamGen || ctrl.signal.aborted) {
        return;
      }

      if (!res.ok) {
        const err = await parseErrorResponse(res, 'SSE connection failed');
        if (err.code === 'INVALID_CURSOR' || err.code === 'EXPIRED_CURSOR') {
          this.capabilities = { ...FAIL_CLOSED_RUNTIME_CAPABILITIES };
          this.onCapabilitiesChange?.(this.capabilities);
          this.onPhaseChange?.(
            'error',
            err.recoveryHint ? `${err.message} ${err.recoveryHint}` : err.message,
          );
          this.onCursorExpired?.(err);
          return;
        }
        if (res.status === 401 || res.status === 403 || res.status === 404) {
          this.capabilities = { ...FAIL_CLOSED_RUNTIME_CAPABILITIES };
          this.onCapabilitiesChange?.(this.capabilities);
          this.onPhaseChange?.('error', err.message);
          return;
        }
        throw err;
      }

      if (!res.body) {
        this.onPhaseChange?.('connected', null);
        return;
      }

      this.onPhaseChange?.('connected', null);
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let evId: string | null = null;
      let evName = '';
      let evDataLines: string[] = [];

      const flushFrame = () => {
        if (evDataLines.length === 0) {
          evId = null;
          evName = '';
          return;
        }
        const rawJson = evDataLines.join('\n');
        const frameCursor = evId;
        const frameEventName = evName;
        evId = null;
        evName = '';
        evDataLines = [];

        if (frameEventName && frameEventName !== 'runtime_event' && frameEventName !== 'message') {
          return;
        }
        const parsedJson = parseSseFrameJson(rawJson);
        if (!parsedJson.ok) {
          return;
        }
        const valid = validateRuntimeEvent(parsedJson.value);
        if (!valid.ok) {
          return;
        }
        this.emitValidatedEvent(targetId, frameCursor, valid.value);
      };

      const processLine = (line: string) => {
        if (line === '') {
          flushFrame();
          return;
        }
        if (line.startsWith(':')) {
          // Heartbeat or SSE comment; never advance cursor
          return;
        }
        const colonIdx = line.indexOf(':');
        const field = colonIdx === -1 ? line : line.slice(0, colonIdx);
        let value = colonIdx === -1 ? '' : line.slice(colonIdx + 1);
        if (value.startsWith(' ')) {
          value = value.slice(1);
        }
        if (field === 'id') {
          if (!/[\0\r\n]/.test(value)) {
            evId = value.trim();
          }
        } else if (field === 'event') {
          evName = value.trim();
        } else if (field === 'data') {
          evDataLines.push(value);
        }
      };

      const consumePump = async (): Promise<void> => {
        try {
          while (!this.disposed && myGen === this.streamGen && !ctrl.signal.aborted) {
            const { value, done } = await reader.read();
            if (done) {
              buffer += decoder.decode();
              break;
            }
            buffer += decoder.decode(value, { stream: true });
            let nlIdx: number;
            while ((nlIdx = buffer.search(/\r\n|\r|\n/)) !== -1) {
              const line = buffer.slice(0, nlIdx);
              const sep = buffer[nlIdx] === '\r' && buffer[nlIdx + 1] === '\n' ? 2 : 1;
              buffer = buffer.slice(nlIdx + sep);
              processLine(line);
            }
          }
          if (buffer.length > 0) {
            processLine(buffer);
            buffer = '';
          }
          flushFrame();
        } catch (err) {
          if (this.disposed || myGen !== this.streamGen || ctrl.signal.aborted) {
            return;
          }
          throw err;
        } finally {
          externalSignal?.removeEventListener('abort', onExternalAbort);
          try {
            reader.releaseLock();
          } catch {
            ctrl.abort();
          }
        }

        if (!this.disposed && myGen === this.streamGen && !ctrl.signal.aborted) {
          this.scheduleReconnect(attempt + 1, externalSignal);
        }
      };

      // Run pump in background once connected so connect() resolves cleanly on open stream
      void consumePump().catch((err) => {
        if (!this.disposed && myGen === this.streamGen && !ctrl.signal.aborted) {
          this.scheduleReconnect(
            attempt + 1,
            externalSignal,
            err instanceof Error ? err.message : undefined,
          );
        }
      });
    } catch (err) {
      externalSignal?.removeEventListener('abort', onExternalAbort);
      if (this.disposed || myGen !== this.streamGen || ctrl.signal.aborted) {
        return;
      }
      if (attempt === 0) {
        throw err;
      }
      this.scheduleReconnect(
        attempt + 1,
        externalSignal,
        err instanceof Error ? err.message : undefined,
      );
    }
  }

  private scheduleReconnect(
    nextAttempt: number,
    externalSignal?: AbortSignal,
    reason?: string,
  ): void {
    if (this.disposed || externalSignal?.aborted) return;
    if (nextAttempt > this.maxReconnectAttempts) {
      this.capabilities = { ...FAIL_CLOSED_RUNTIME_CAPABILITIES };
      this.onCapabilitiesChange?.(this.capabilities);
      this.onPhaseChange?.(
        'error',
        reason ?? 'Live runtime SSE connection dropped after maximum retries.',
      );
      return;
    }
    this.onPhaseChange?.('reconnecting', reason ?? 'Reconnecting to runtime stream...');
    const delayMs = Math.min(
      MAX_RECONNECT_DELAY_MS,
      this.reconnectBaseDelayMs * Math.pow(2, nextAttempt - 1),
    );
    const expectedGen = this.streamGen;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.disposed || expectedGen !== this.streamGen || externalSignal?.aborted) {
        return;
      }
      void this.openSseLoop(nextAttempt, externalSignal);
    }, delayMs);
  }

  async listReplays(signal?: AbortSignal): Promise<RuntimeReplayDescriptor[]> {
    if (!this.capabilities.hasHistoricalReplays) {
      return [];
    }
    const res = await this.fetchImpl(`${this.baseUrl}/api/runtime/replays`, {
      method: 'GET',
      headers: this.buildHeaders(),
      signal,
    });
    if (!res.ok) {
      throw await parseErrorResponse(res, 'Failed to list historical replays');
    }
    const raw: unknown = await res.json();
    const valid = validateReplayListResponse(raw);
    if (!valid.ok) {
      throw new LiveRuntimeMutationError({
        status: 500,
        code: 'INTERNAL',
        message: `Invalid replay list response: ${valid.reason}`,
      });
    }
    return valid.value.replays;
  }

  async fetchReplayTimeline(
    replayId: string,
    signal?: AbortSignal,
  ): Promise<RuntimeReplayTimelineResponse> {
    if (!this.capabilities.hasHistoricalReplays) {
      throw new LiveRuntimeMutationError({
        status: 403,
        code: 'CAPABILITY_DENIED',
        message: 'Historical replays are disabled by runtime capabilities.',
      });
    }
    const res = await this.fetchImpl(
      `${this.baseUrl}/api/runtime/replays/${encodeURIComponent(replayId)}`,
      {
        method: 'GET',
        headers: this.buildHeaders(),
        signal,
      },
    );
    if (!res.ok) {
      throw await parseErrorResponse(res, `Failed to load replay ${replayId}`);
    }
    const raw: unknown = await res.json();
    const valid = validateReplayTimelineResponse(raw);
    if (!valid.ok) {
      throw new LiveRuntimeMutationError({
        status: 500,
        code: 'INTERNAL',
        message: `Invalid replay timeline response: ${valid.reason}`,
      });
    }
    return valid.value;
  }

  async startRun(request: RuntimeRunRequest): Promise<MutationAcceptedResponse> {
    if (!this.capabilities.canStartRuns) {
      throw new LiveRuntimeMutationError({
        status: 403,
        code: 'CAPABILITY_DENIED',
        message:
          this.capabilities.readOnlyReason ??
          'Starting runs is disabled on this runtime backend.',
      });
    }
    const payloadCheck = validateStartRunRequest({
      prompt: request.prompt,
      scenarioId: request.scenarioId,
      target: request.target,
      correlationId: request.correlationId,
      targetId: request.targetId ?? this.activeTargetId,
    });
    if (!payloadCheck.ok) {
      throw new LiveRuntimeMutationError({
        status: 422,
        code: 'UNPROCESSABLE',
        message: payloadCheck.reason,
      });
    }

    const res = await this.fetchImpl(`${this.baseUrl}/api/runtime/runs`, {
      method: 'POST',
      headers: this.buildHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payloadCheck.value),
    });
    if (!res.ok) {
      throw await parseErrorResponse(res, 'Failed to start live run');
    }
    return parseMutationAcceptedResponse(res, 'start run');
  }

  async resolveApprovalGate(
    resolution: ApprovalGateResolution,
  ): Promise<MutationAcceptedResponse> {
    if (!this.capabilities.canResolveGates) {
      throw new LiveRuntimeMutationError({
        status: 403,
        code: 'CAPABILITY_DENIED',
        message:
          this.capabilities.readOnlyReason ??
          'Resolving Approval Gates is disabled on this runtime backend.',
      });
    }
    const payloadCheck = validateResolveGateRequest({
      decision: resolution.decision,
      feedback: resolution.feedback,
      expectedVersion: resolution.expectedVersion ?? 'v1',
      runId: resolution.runId,
      correlationId: resolution.correlationId,
      targetId: resolution.targetId ?? this.activeTargetId,
    });
    if (!payloadCheck.ok) {
      throw new LiveRuntimeMutationError({
        status: 422,
        code: 'UNPROCESSABLE',
        message: payloadCheck.reason,
      });
    }

    const res = await this.fetchImpl(
      `${this.baseUrl}/api/runtime/gates/${encodeURIComponent(resolution.gateId)}/resolve`,
      {
        method: 'POST',
        headers: this.buildHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(payloadCheck.value),
      },
    );
    if (!res.ok) {
      throw await parseErrorResponse(res, 'Failed to resolve Approval Gate');
    }
    return parseMutationAcceptedResponse(res, 'resolve gate');
  }

  async pairTarget(request: PairTargetRequest): Promise<RuntimeTargetCapabilities> {
    if (!this.capabilities.targets?.supportsPairing) {
      throw new LiveRuntimeMutationError({
        status: 403,
        code: 'CAPABILITY_DENIED',
        message: 'Target pairing is not supported by this runtime backend.',
      });
    }
    const check = validatePairTargetRequest(request);
    if (!check.ok) {
      throw new LiveRuntimeMutationError({
        status: 422,
        code: 'UNPROCESSABLE',
        message: check.reason,
      });
    }

    const res = await this.fetchImpl(`${this.baseUrl}/api/runtime/targets/pair`, {
      method: 'POST',
      headers: this.buildHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(check.value),
    });
    if (!res.ok) {
      throw await parseErrorResponse(res, 'Failed to pair runtime target', check.value.pairingUri);
    }
    return this.applyTargetMutation(res);
  }

  private async applyTargetMutation(
    res: Response,
    removedTargetId?: string,
  ): Promise<RuntimeTargetCapabilities> {
    const json: unknown = await res.json();
    const rawTargets = json && typeof json === 'object' && 'targets' in json ? json.targets : null;
    const validTargets = validateTargetCapabilities(rawTargets);
    if (!validTargets.ok) {
      throw new LiveRuntimeMutationError({
        status: 500,
        code: 'INTERNAL',
        message: validTargets.reason,
      });
    }
    this.capabilities = { ...this.capabilities, targets: validTargets.value };
    if (removedTargetId) {
      this.cursorByTarget.delete(removedTargetId);
      this.seenCursorsByTarget.delete(removedTargetId);
      this.seenEventKeysByTarget.delete(removedTargetId);
    }
    this.resetTargetScope(validTargets.value.activeTargetId);
    return validTargets.value;
  }

  async selectTarget(targetId: string): Promise<RuntimeTargetCapabilities> {
    if (!this.capabilities.targets) {
      throw new LiveRuntimeMutationError({
        status: 403,
        code: 'CAPABILITY_DENIED',
        message: 'Target switching is not enabled on this runtime backend.',
      });
    }
    const res = await this.fetchImpl(`${this.baseUrl}/api/runtime/targets/select`, {
      method: 'POST',
      headers: this.buildHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ targetId }),
    });
    if (!res.ok) {
      throw await parseErrorResponse(res, 'Failed to select runtime target');
    }
    return this.applyTargetMutation(res);
  }

  async removeTarget(targetId: string): Promise<RuntimeTargetCapabilities> {
    if (!this.capabilities.targets?.supportsPairing) {
      throw new LiveRuntimeMutationError({
        status: 403,
        code: 'CAPABILITY_DENIED',
        message: 'Removing paired targets is not supported on this runtime backend.',
      });
    }
    const res = await this.fetchImpl(
      `${this.baseUrl}/api/runtime/targets/${encodeURIComponent(targetId)}`,
      {
        method: 'DELETE',
        headers: this.buildHeaders(),
      },
    );
    if (!res.ok) {
      throw await parseErrorResponse(res, 'Failed to remove paired target');
    }
    return this.applyTargetMutation(res, targetId);
  }

  disconnect(nextPhase: LiveConnectionPhase = 'demo'): void {
    this.stopStreamLoop();
    this.onPhaseChange?.(nextPhase, null);
  }

  dispose(): void {
    this.disposed = true;
    this.stopStreamLoop();
    this.listeners.clear();
  }
}
