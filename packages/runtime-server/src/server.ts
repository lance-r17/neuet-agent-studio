import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import {
  compareDecimalCursors,
  validatePairTargetRequest,
  validateReplayListResponse,
  validateReplayTimelineResponse,
  validateResolveGateRequest,
  validateRuntimeCapabilities,
  validateRuntimeEvent,
  validateSelectTargetRequest,
  validateStartRunRequest,
  type RuntimeBackendProvider,
  type RuntimeCapabilities,
  type RuntimeSseEventRecord,
} from '@nas/shared-contracts';
import { RuntimeProviderError } from './fixtureProvider.js';
import {
  applyCorsHeaders,
  assertBindSecurity,
  normalizeAllowedOrigins,
  sendErrorJson,
  validateBearerAuth,
  validateOriginAndHost,
} from './security.js';

export interface RuntimeServerOptions {
  provider: RuntimeBackendProvider;
  host?: string;
  port?: number;
  authToken?: string;
  allowedOrigins?: readonly string[];
  allowedHosts?: readonly string[];
  heartbeatIntervalMs?: number;
  maxBodyBytes?: number;
  maxSseClients?: number;
}

export interface RuntimeServerHandle {
  readonly host: string;
  readonly port: number;
  readonly url: string;
  start(): Promise<{ host: string; port: number; url: string }>;
  stop(): Promise<void>;
}

const DEFAULT_HOST = '127.0.0.1';
const DEFAULT_PORT = 4174;
const DEFAULT_HEARTBEAT_MS = 15_000;
const DEFAULT_MAX_BODY_BYTES = 64 * 1024;
const DEFAULT_MAX_SSE_CLIENTS = 32;

async function readJsonBody(
  req: IncomingMessage,
  maxBytes: number,
): Promise<{ ok: true; value: unknown } | { ok: false; status: number; message: string }> {
  const chunks: Buffer[] = [];
  let total = 0;

  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > maxBytes) {
      return { ok: false, status: 413, message: 'Request JSON body exceeds size limit.' };
    }
    chunks.push(buf);
  }

  const text = Buffer.concat(chunks).toString('utf8').trim();
  if (!text) {
    return { ok: false, status: 400, message: 'Request body cannot be empty.' };
  }
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch {
    return { ok: false, status: 400, message: 'Malformed JSON request body.' };
  }
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

function containsKeyDeep(value: unknown, forbiddenKey: string): boolean {
  if (!value || typeof value !== 'object') return false;
  if (Array.isArray(value)) {
    return value.some((item) => containsKeyDeep(item, forbiddenKey));
  }
  if (forbiddenKey in value) return true;
  return Object.values(value).some((child) => containsKeyDeep(child, forbiddenKey));
}

export function createRuntimeServer(options: RuntimeServerOptions): RuntimeServerHandle {
  const boundHost = (options.host ?? DEFAULT_HOST).trim() || DEFAULT_HOST;
  const requestedPort = options.port ?? DEFAULT_PORT;
  const authToken = options.authToken?.trim() || undefined;

  assertBindSecurity({ host: boundHost, authToken });

  const allowedOrigins = normalizeAllowedOrigins(options.allowedOrigins);
  const allowedHosts = options.allowedHosts
    ? new Set(options.allowedHosts.map((h) => h.trim().toLowerCase()).filter(Boolean))
    : undefined;
  const heartbeatIntervalMs = Math.max(50, options.heartbeatIntervalMs ?? DEFAULT_HEARTBEAT_MS);
  const maxBodyBytes = Math.max(1024, options.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES);
  const maxSseClients = Math.max(1, options.maxSseClients ?? DEFAULT_MAX_SSE_CLIENTS);

  let actualPort = requestedPort;
  const activeSseCleanups = new Set<() => void>();

  async function loadValidatedCapabilities(): Promise<RuntimeCapabilities> {
    const rawCaps = await options.provider.getCapabilities();
    const res = validateRuntimeCapabilities(rawCaps);
    if (!res.ok) {
      throw new RuntimeProviderError(
        'INTERNAL',
        500,
        `Runtime provider returned invalid capabilities: ${res.reason}`,
      );
    }
    return res.value;
  }

  function handleProviderError(
    res: ServerResponse,
    err: unknown,
    sensitiveValues: readonly (string | undefined)[] = [],
  ): void {
    if (err instanceof RuntimeProviderError) {
      sendErrorJson(res, err.status, err.code, err.message, {
        recoveryHint: err.recoveryHint,
        currentVersion: err.currentVersion,
        resyncRequired: err.resyncRequired,
        sensitiveValues,
      });
      return;
    }
    const msg = err instanceof Error ? err.message : 'Unexpected runtime provider error.';
    sendErrorJson(res, 500, 'INTERNAL', msg, { sensitiveValues });
  }

  async function handleRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const hostCheck = validateOriginAndHost(req, {
      boundHost,
      boundPort: actualPort,
      allowedOrigins,
      allowedHosts,
    });
    if (!hostCheck.ok) {
      applyCorsHeaders(res, null);
      sendErrorJson(res, hostCheck.status, hostCheck.code, hostCheck.message);
      return;
    }

    applyCorsHeaders(res, hostCheck.corsOrigin);

    const method = (req.method ?? 'GET').toUpperCase();
    const rawUrl = req.url ?? '/';
    const qIdx = rawUrl.indexOf('?');
    const pathname = qIdx >= 0 ? rawUrl.slice(0, qIdx) : rawUrl;
    const queryStr = qIdx >= 0 ? rawUrl.slice(qIdx + 1) : '';
    const queryParams = new URLSearchParams(queryStr);

    if (method === 'OPTIONS') {
      if (pathname.startsWith('/api/runtime/')) {
        res.statusCode = 204;
        res.end();
        return;
      }
      sendErrorJson(res, 404, 'NOT_FOUND', 'Route not found.');
      return;
    }

    const authCheck = validateBearerAuth(req, authToken);
    if (!authCheck.ok) {
      sendErrorJson(res, authCheck.status, authCheck.code, authCheck.message);
      return;
    }

    try {
      if (method === 'GET' && pathname === '/api/runtime/capabilities') {
        const caps = await loadValidatedCapabilities();
        sendJson(res, 200, caps);
        return;
      }

      if (method === 'GET' && pathname === '/api/runtime/events') {
        const caps = await loadValidatedCapabilities();
        if (!caps.supportsLiveStream) {
          sendErrorJson(
            res,
            403,
            'CAPABILITY_DENIED',
            'Live SSE event streaming is disabled on this runtime.',
          );
          return;
        }
        if (activeSseCleanups.size >= maxSseClients) {
          sendErrorJson(
            res,
            429,
            'BAD_REQUEST',
            'Maximum concurrent SSE client connections reached.',
          );
          return;
        }

        const rawLastEventId = req.headers['last-event-id'];
        const lastEventId =
          typeof rawLastEventId === 'string' && rawLastEventId.trim().length > 0
            ? rawLastEventId.trim()
            : null;
        const requestedTargetId = queryParams.get('targetId')?.trim() || null;

        let catchingUp = true;
        let lastDeliveredCursor: string | null = lastEventId;
        const liveQueue: RuntimeSseEventRecord[] = [];
        let headersWritten = false;
        let closed = false;
        let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
        let unsubscribe: (() => void) | null = null;

        const writeSseRecord = (record: RuntimeSseEventRecord) => {
          if (closed || !headersWritten) return;
          if (lastDeliveredCursor && compareDecimalCursors(record.cursor, lastDeliveredCursor) <= 0) {
            return;
          }
          const validEv = validateRuntimeEvent(record.event);
          if (!validEv.ok) {
            return;
          }
          lastDeliveredCursor = record.cursor;
          res.write(`id: ${record.cursor}\nevent: runtime_event\ndata: ${JSON.stringify(validEv.value)}\n\n`);
        };

        const cleanup = () => {
          if (closed) return;
          closed = true;
          activeSseCleanups.delete(cleanup);
          if (heartbeatTimer) {
            clearInterval(heartbeatTimer);
            heartbeatTimer = null;
          }
          if (unsubscribe) {
            const activeUnsub = unsubscribe;
            unsubscribe = null;
            try {
              activeUnsub();
            } catch {
              activeSseCleanups.delete(cleanup);
            }
          }
          if (!res.writableEnded) {
            res.end();
          }
        };

        const catchUpRecords: RuntimeSseEventRecord[] = [];
        unsubscribe = await options.provider.subscribeEvents({
          lastEventId,
          targetId: requestedTargetId,
          onEvent(record) {
            if (closed) return;
            if (catchingUp && !headersWritten) {
              catchUpRecords.push(record);
            } else if (catchingUp) {
              liveQueue.push(record);
            } else {
              writeSseRecord(record);
            }
          },
          onClose() {
            cleanup();
          },
        });

        res.statusCode = 200;
        res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, no-transform');
        res.setHeader('Connection', 'keep-alive');
        res.setHeader('X-Accel-Buffering', 'no');
        res.flushHeaders?.();
        headersWritten = true;
        activeSseCleanups.add(cleanup);

        for (const rec of catchUpRecords) {
          writeSseRecord(rec);
        }
        catchingUp = false;
        for (const rec of liveQueue) {
          writeSseRecord(rec);
        }
        liveQueue.length = 0;

        heartbeatTimer = setInterval(() => {
          if (!closed && !res.writableEnded) {
            res.write(': heartbeat\n\n');
          }
        }, heartbeatIntervalMs);

        req.on('close', cleanup);
        res.on('close', cleanup);
        return;
      }

      if (method === 'GET' && pathname === '/api/runtime/replays') {
        const caps = await loadValidatedCapabilities();
        if (!caps.hasHistoricalReplays) {
          sendErrorJson(
            res,
            403,
            'CAPABILITY_DENIED',
            'Historical replays are not supported on this runtime.',
          );
          return;
        }
        const rawList = await options.provider.listReplays();
        const valid = validateReplayListResponse(rawList);
        if (!valid.ok) {
          sendErrorJson(res, 500, 'INTERNAL', `Invalid replay list payload: ${valid.reason}`);
          return;
        }
        sendJson(res, 200, valid.value);
        return;
      }

      if (method === 'GET' && pathname.startsWith('/api/runtime/replays/')) {
        const caps = await loadValidatedCapabilities();
        if (!caps.hasHistoricalReplays) {
          sendErrorJson(
            res,
            403,
            'CAPABILITY_DENIED',
            'Historical replays are not supported on this runtime.',
          );
          return;
        }
        const rawReplayId = pathname.slice('/api/runtime/replays/'.length);
        const replayId = decodeURIComponent(rawReplayId).trim();
        if (!replayId || replayId.includes('/')) {
          sendErrorJson(res, 404, 'NOT_FOUND', 'Replay not found.');
          return;
        }
        const rawTimeline = await options.provider.getReplay(replayId);
        if (!rawTimeline) {
          sendErrorJson(res, 404, 'NOT_FOUND', `Replay "${replayId}" not found.`);
          return;
        }
        const valid = validateReplayTimelineResponse(rawTimeline);
        if (!valid.ok) {
          sendErrorJson(res, 500, 'INTERNAL', `Invalid replay timeline payload: ${valid.reason}`);
          return;
        }
        sendJson(res, 200, valid.value);
        return;
      }

      if (method === 'POST' && pathname === '/api/runtime/runs') {
        const caps = await loadValidatedCapabilities();
        if (!caps.canStartRuns) {
          sendErrorJson(
            res,
            403,
            'CAPABILITY_DENIED',
            caps.readOnlyReason ?? 'Starting live runs is disabled by runtime capabilities.',
          );
          return;
        }
        const bodyRes = await readJsonBody(req, maxBodyBytes);
        if (!bodyRes.ok) {
          sendErrorJson(res, bodyRes.status, 'BAD_REQUEST', bodyRes.message);
          return;
        }
        const parsed = validateStartRunRequest(bodyRes.value);
        if (!parsed.ok) {
          sendErrorJson(res, 422, 'UNPROCESSABLE', parsed.reason);
          return;
        }
        const result = await options.provider.startRun(parsed.value);
        sendJson(res, 202, result);
        return;
      }

      if (
        method === 'POST' &&
        pathname.startsWith('/api/runtime/gates/') &&
        pathname.endsWith('/resolve')
      ) {
        const caps = await loadValidatedCapabilities();
        if (!caps.canResolveGates) {
          sendErrorJson(
            res,
            403,
            'CAPABILITY_DENIED',
            caps.readOnlyReason ?? 'Resolving Approval Gates is disabled by runtime capabilities.',
          );
          return;
        }
        const inner = pathname.slice(
          '/api/runtime/gates/'.length,
          pathname.length - '/resolve'.length,
        );
        const gateId = decodeURIComponent(inner).trim();
        if (!gateId || gateId.includes('/')) {
          sendErrorJson(res, 404, 'NOT_FOUND', 'Approval Gate not found.');
          return;
        }
        const bodyRes = await readJsonBody(req, maxBodyBytes);
        if (!bodyRes.ok) {
          sendErrorJson(res, bodyRes.status, 'BAD_REQUEST', bodyRes.message);
          return;
        }
        const parsed = validateResolveGateRequest(bodyRes.value);
        if (!parsed.ok) {
          sendErrorJson(res, 422, 'UNPROCESSABLE', parsed.reason);
          return;
        }
        if (
          caps.targets &&
          parsed.value.targetId !== undefined &&
          parsed.value.targetId !== caps.targets.activeTargetId
        ) {
          sendErrorJson(
            res,
            409,
            'CONFLICT',
            `Approval Gate belongs to target "${parsed.value.targetId}", active target is "${caps.targets.activeTargetId}".`,
            {
              recoveryHint:
                'Switch back to the owning runtime target and reload before resubmitting.',
            },
          );
          return;
        }
        const result = await options.provider.resolveGate(gateId, parsed.value);
        sendJson(res, 202, result);
        return;
      }

      if (method === 'POST' && pathname === '/api/runtime/targets/pair') {
        const caps = await loadValidatedCapabilities();
        if (!caps.targets?.supportsPairing || !options.provider.pairTarget) {
          sendErrorJson(
            res,
            403,
            'CAPABILITY_DENIED',
            'Target pairing is not supported by this runtime provider.',
          );
          return;
        }
        const bodyRes = await readJsonBody(req, maxBodyBytes);
        if (!bodyRes.ok) {
          sendErrorJson(res, bodyRes.status, 'BAD_REQUEST', bodyRes.message);
          return;
        }
        const parsed = validatePairTargetRequest(bodyRes.value);
        if (!parsed.ok) {
          const maybeUri =
            bodyRes.value &&
            typeof bodyRes.value === 'object' &&
            'pairingUri' in bodyRes.value &&
            typeof bodyRes.value.pairingUri === 'string'
              ? bodyRes.value.pairingUri
              : undefined;
          sendErrorJson(res, 422, 'UNPROCESSABLE', parsed.reason, {
            sensitiveValues: [maybeUri],
          });
          return;
        }
        const sensitiveUri = parsed.value.pairingUri;
        try {
          const result = await options.provider.pairTarget(parsed.value);
          if (containsKeyDeep(result, 'pairingUri')) {
            sendErrorJson(
              res,
              500,
              'INTERNAL',
              'Provider attempted to echo sensitive pairingUri.',
              { sensitiveValues: [sensitiveUri] },
            );
            return;
          }
          sendJson(res, 200, result);
        } catch (err) {
          handleProviderError(res, err, [sensitiveUri]);
        }
        return;
      }

      if (method === 'POST' && pathname === '/api/runtime/targets/select') {
        const caps = await loadValidatedCapabilities();
        if (!caps.targets || !options.provider.selectTarget) {
          sendErrorJson(
            res,
            403,
            'CAPABILITY_DENIED',
            'Target selection is not supported by this runtime provider.',
          );
          return;
        }
        const bodyRes = await readJsonBody(req, maxBodyBytes);
        if (!bodyRes.ok) {
          sendErrorJson(res, bodyRes.status, 'BAD_REQUEST', bodyRes.message);
          return;
        }
        const parsed = validateSelectTargetRequest(bodyRes.value);
        if (!parsed.ok) {
          sendErrorJson(res, 422, 'UNPROCESSABLE', parsed.reason);
          return;
        }
        const result = await options.provider.selectTarget(parsed.value);
        sendJson(res, 200, result);
        return;
      }

      if (method === 'DELETE' && pathname.startsWith('/api/runtime/targets/')) {
        const caps = await loadValidatedCapabilities();
        if (!caps.targets?.supportsPairing || !options.provider.removeTarget) {
          sendErrorJson(
            res,
            403,
            'CAPABILITY_DENIED',
            'Removing paired targets is not supported by this runtime provider.',
          );
          return;
        }
        const rawTargetId = pathname.slice('/api/runtime/targets/'.length);
        const targetId = decodeURIComponent(rawTargetId).trim();
        if (!targetId || targetId.includes('/')) {
          sendErrorJson(res, 404, 'NOT_FOUND', 'Target not found.');
          return;
        }
        const result = await options.provider.removeTarget(targetId);
        sendJson(res, 200, result);
        return;
      }

      sendErrorJson(res, 404, 'NOT_FOUND', `Unknown runtime endpoint: ${method} ${pathname}`);
    } catch (err) {
      handleProviderError(res, err);
    }
  }

  const server = http.createServer((req, res) => {
    void handleRequest(req, res).catch((err) => {
      if (!res.headersSent) {
        handleProviderError(res, err);
      } else if (!res.writableEnded) {
        res.end();
      }
    });
  });

  async function start(): Promise<{ host: string; port: number; url: string }> {
    assertBindSecurity({ host: boundHost, authToken });
    await new Promise<void>((resolve, reject) => {
      const onError = (err: Error) => {
        server.off('listening', onListening);
        reject(err);
      };
      const onListening = () => {
        server.off('error', onError);
        const addr = server.address();
        if (addr && typeof addr === 'object' && typeof addr.port === 'number') {
          actualPort = addr.port;
        }
        resolve();
      };
      server.once('error', onError);
      server.once('listening', onListening);
      server.listen(requestedPort, boundHost);
    });
    const hostDisplay = boundHost.includes(':') && !boundHost.startsWith('[') ? `[${boundHost}]` : boundHost;
    return {
      host: boundHost,
      port: actualPort,
      url: `http://${hostDisplay}:${actualPort}`,
    };
  }

  async function stop(): Promise<void> {
    for (const cleanup of [...activeSseCleanups]) {
      cleanup();
    }
    activeSseCleanups.clear();
    if (!server.listening) return;
    await new Promise<void>((resolve, reject) => {
      server.close((err) => {
        if (err) reject(err);
        else resolve();
      });
    });
  }

  return {
    get host() {
      return boundHost;
    },
    get port() {
      return actualPort;
    },
    get url() {
      const hostDisplay =
        boundHost.includes(':') && !boundHost.startsWith('[') ? `[${boundHost}]` : boundHost;
      return `http://${hostDisplay}:${actualPort}`;
    },
    start,
    stop,
  };
}
