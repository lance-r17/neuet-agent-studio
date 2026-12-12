import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  isLoopbackHostname,
  parseRuntimeOriginUrl,
  type RuntimeErrorCode,
  type RuntimeErrorEnvelope,
} from '@nas/shared-contracts';

export function isLoopbackHost(host: string): boolean {
  return isLoopbackHostname(host.trim());
}

export interface BindSecurityConfig {
  host: string;
  authToken?: string;
}

export function assertBindSecurity({ host, authToken }: BindSecurityConfig): void {
  if (!isLoopbackHost(host) && (!authToken || !authToken.trim())) {
    throw new Error(
      `Refusing to bind @nas/runtime-server to non-loopback host "${host}" without a non-empty NAS_RUNTIME_AUTH_TOKEN.`,
    );
  }
}

export function defaultAllowedOrigins(ports: readonly number[] = [5173, 4173, 4175, 4176]): string[] {
  const origins: string[] = [];
  for (const port of ports) {
    origins.push(`http://localhost:${port}`, `http://127.0.0.1:${port}`);
  }
  return origins;
}

export function normalizeAllowedOrigins(rawOrigins?: readonly string[]): Set<string> {
  const allowed = new Set<string>();
  const source = rawOrigins && rawOrigins.length > 0 ? rawOrigins : defaultAllowedOrigins();
  for (const candidate of source) {
    const parsed = parseRuntimeOriginUrl(candidate);
    if (parsed.ok) {
      allowed.add(parsed.origin);
    }
  }
  return allowed;
}

export interface SecurityCheckFailure {
  ok: false;
  status: number;
  code: RuntimeErrorCode;
  message: string;
}

export interface OriginHostCheckSuccess {
  ok: true;
  corsOrigin: string | null;
}

export function validateOriginAndHost(
  req: IncomingMessage,
  opts: {
    boundHost: string;
    boundPort: number;
    allowedOrigins: ReadonlySet<string>;
    allowedHosts?: ReadonlySet<string>;
  },
): OriginHostCheckSuccess | SecurityCheckFailure {
  const hostHeader = typeof req.headers.host === 'string' ? req.headers.host.trim().toLowerCase() : '';
  if (!hostHeader) {
    return {
      ok: false,
      status: 403,
      code: 'FORBIDDEN',
      message: 'Missing Host header.',
    };
  }

  const permittedHosts = new Set<string>(opts.allowedHosts ?? []);
  const normBoundHost = opts.boundHost.trim().toLowerCase();
  if (opts.boundPort > 0) {
    permittedHosts.add(`${normBoundHost}:${opts.boundPort}`);
  }
  permittedHosts.add(normBoundHost);
  if (isLoopbackHost(normBoundHost)) {
    for (const alias of ['localhost', '127.0.0.1', '[::1]']) {
      if (opts.boundPort > 0) {
        permittedHosts.add(`${alias}:${opts.boundPort}`);
      }
      permittedHosts.add(alias);
    }
  }

  if (!permittedHosts.has(hostHeader)) {
    return {
      ok: false,
      status: 403,
      code: 'FORBIDDEN',
      message: 'Host header is not permitted for this runtime server.',
    };
  }

  const rawOrigin = req.headers.origin;
  if (rawOrigin === undefined) {
    return { ok: true, corsOrigin: null };
  }

  const originVal = Array.isArray(rawOrigin) ? rawOrigin[0] : rawOrigin;
  const parsedOrigin = parseRuntimeOriginUrl(originVal);
  if (!parsedOrigin.ok || !opts.allowedOrigins.has(parsedOrigin.origin)) {
    return {
      ok: false,
      status: 403,
      code: 'FORBIDDEN',
      message: 'Origin is not permitted by runtime server policy.',
    };
  }

  return { ok: true, corsOrigin: parsedOrigin.origin };
}

function constantTimeTokenMatch(expected: string, actual: string): boolean {
  const expectedDigest = crypto.createHash('sha256').update(expected, 'utf8').digest();
  const actualDigest = crypto.createHash('sha256').update(actual, 'utf8').digest();
  return crypto.timingSafeEqual(expectedDigest, actualDigest);
}

export function validateBearerAuth(
  req: IncomingMessage,
  authToken?: string,
): { ok: true } | SecurityCheckFailure {
  const expected = authToken?.trim();
  if (!expected) {
    return { ok: true };
  }

  const header = req.headers.authorization;
  if (typeof header !== 'string' || !header.startsWith('Bearer ')) {
    return {
      ok: false,
      status: 401,
      code: 'UNAUTHORIZED',
      message: 'Authorization Bearer token is required.',
    };
  }

  const provided = header.slice('Bearer '.length).trim();
  if (!provided || !constantTimeTokenMatch(expected, provided)) {
    return {
      ok: false,
      status: 401,
      code: 'UNAUTHORIZED',
      message: 'Invalid Authorization Bearer token.',
    };
  }

  return { ok: true };
}

export function applyCorsHeaders(res: ServerResponse, corsOrigin: string | null): void {
  res.setHeader('Vary', 'Origin');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');
  if (corsOrigin) {
    res.setHeader('Access-Control-Allow-Origin', corsOrigin);
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, Last-Event-ID');
    res.setHeader('Access-Control-Max-Age', '300');
  }
}

function scrubSensitiveText(
  message: string,
  sensitiveValues: readonly (string | undefined)[] = [],
): string {
  let sanitized = message;
  for (const val of sensitiveValues) {
    const trimmed = val?.trim();
    if (trimmed && sanitized.includes(trimmed)) {
      sanitized = sanitized.split(trimmed).join('[redacted]');
    }
  }
  return sanitized;
}

export function sendErrorJson(
  res: ServerResponse,
  status: number,
  code: RuntimeErrorCode,
  message: string,
  extra?: {
    recoveryHint?: string;
    currentVersion?: string;
    resyncRequired?: boolean;
    sensitiveValues?: readonly (string | undefined)[];
  },
): void {
  const body: RuntimeErrorEnvelope = {
    error: {
      code,
      message: scrubSensitiveText(message, extra?.sensitiveValues),
      ...(extra?.recoveryHint
        ? { recoveryHint: scrubSensitiveText(extra.recoveryHint, extra?.sensitiveValues) }
        : {}),
      ...(extra?.currentVersion ? { currentVersion: extra.currentVersion } : {}),
      ...(extra?.resyncRequired !== undefined ? { resyncRequired: extra.resyncRequired } : {}),
    },
  };
  const json = JSON.stringify(body);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(json);
}
