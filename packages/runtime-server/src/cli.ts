#!/usr/bin/env node
import { parseRuntimeOriginUrl } from '@nas/shared-contracts';
import { createFixtureRuntimeProvider, type FixturePreset } from './fixtureProvider.js';
import { defaultAllowedOrigins } from './security.js';
import { createRuntimeServer } from './server.js';

interface CliOptions {
  host: string;
  port: number;
  fixture: FixturePreset | null;
  origins: string[];
}

function parseCliArgs(argv: string[]): CliOptions {
  const opts: CliOptions = {
    host: '127.0.0.1',
    port: 4174,
    fixture: null,
    origins: [],
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--host' && argv[i + 1]) {
      opts.host = argv[++i];
    } else if (arg === '--port' && argv[i + 1]) {
      const portNum = Number(argv[++i]);
      if (!Number.isInteger(portNum) || portNum < 0 || portNum > 65535) {
        throw new Error(`Invalid --port value.`);
      }
      opts.port = portNum;
    } else if (arg === '--fixture' && argv[i + 1]) {
      const preset = argv[++i];
      if (preset !== 'interactive' && preset !== 'readonly' && preset !== 'pairing') {
        throw new Error(`Unsupported --fixture "${preset}" (use interactive | readonly | pairing).`);
      }
      opts.fixture = preset;
    } else if (arg === '--origin' && argv[i + 1]) {
      const raw = argv[++i];
      const parsed = parseRuntimeOriginUrl(raw);
      if (!parsed.ok) {
        throw new Error(`Invalid --origin "${raw}": ${parsed.reason}`);
      }
      opts.origins.push(parsed.origin);
    } else {
      throw new Error(`Unknown or incomplete CLI flag "${arg}".`);
    }
  }

  return opts;
}

async function main(): Promise<void> {
  const opts = parseCliArgs(process.argv.slice(2));
  if (!opts.fixture) {
    throw new Error(
      'Explicit provider mode required: pass --fixture interactive | readonly | pairing.',
    );
  }

  const provider = createFixtureRuntimeProvider({ preset: opts.fixture });
  if (opts.fixture === 'readonly') {
    provider.pushEvent({
      event: 'run.started',
      ts: '2026-12-12T00:15:00Z',
      eventId: 'ro-seed-start',
      runId: 'ro-mirror-1',
      from: 'ara',
      to: 'kai',
      role: 'orchestrator',
      title: 'Read-Only Mirror Run',
      summary: 'Observing read-only runtime telemetry.',
      provenance: {
        sourceLabel: 'Mirror Host',
        runRef: 'ro-mirror-1',
        issueUrl: 'https://github.com/lance-r17/neuet-agent-studio/issues/38',
      },
    });
    provider.pushEvent({
      event: 'dossier.relayed',
      ts: '2026-12-12T00:15:04Z',
      eventId: 'ro-seed-relay',
      lifecycle: 'completed',
      runId: 'ro-mirror-1',
      from: 'kai',
      to: 'archive',
      role: 'builder',
      summary: 'Archive relay delivered on host.',
    });
    provider.pushEvent({
      event: 'hitl.requested',
      ts: '2026-12-12T00:15:08Z',
      eventId: 'ro-seed-gate',
      lifecycle: 'started',
      runId: 'ro-mirror-1',
      from: 'kai',
      to: 'owner',
      agentId: 'kai',
      role: 'builder',
      gateId: 'ro-gate-1',
      gateKind: 'pre_publish',
      title: 'Host Approval Gate (Read-Only)',
      summary: 'Managed on host; inspect draft only.',
      draftMarkdown: '### Read-Only Gate Draft\n\nInspectable while host manages approval.',
      qaVerified: true,
      interactiveGate: true,
      version: 'v1',
    });
  }
  const allowedOrigins = opts.origins.length > 0 ? opts.origins : defaultAllowedOrigins();
  const authToken = process.env.NAS_RUNTIME_AUTH_TOKEN?.trim() || undefined;

  const handle = createRuntimeServer({
    provider,
    host: opts.host,
    port: opts.port,
    authToken,
    allowedOrigins,
  });

  const info = await handle.start();
  process.stdout.write(
    `${JSON.stringify({
      status: 'listening',
      url: info.url,
      host: info.host,
      port: info.port,
      fixture: opts.fixture,
    })}\n`,
  );

  const shutdown = async () => {
    provider.dispose?.();
    await handle.stop();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

main().catch((err) => {
  process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
