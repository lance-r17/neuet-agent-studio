import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { expect, it } from 'vitest';

it('serves a direct, unauthenticated health response from the Studio dev server', async () => {
  const server = await createServer({
    root: fileURLToPath(new URL('../../', import.meta.url)),
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { host: '127.0.0.1', port: 15173, ws: false, watch: null },
  });

  try {
    await server.listen();
    const address = server.httpServer?.address();
    if (!address || typeof address === 'string') throw new Error('No Studio TCP listener');
    const origin = `http://127.0.0.1:${address.port}`;

    const health = await fetch(`${origin}/health`, { redirect: 'manual' });
    expect(health.status).toBe(200);
    expect(health.headers.get('content-type')).toBe('text/plain; charset=utf-8');
    expect(health.headers.get('cache-control')).toBe('no-store');
    expect(await health.text()).toBe('ok\n');

    const post = await fetch(`${origin}/health`, { method: 'POST', redirect: 'manual' });
    expect(post.status).toBe(404);
    const studio = await fetch(`${origin}/neuet-agent-studio/`, { redirect: 'manual' });
    expect(studio.status).toBe(200);
  } finally {
    await server.close();
  }
});
