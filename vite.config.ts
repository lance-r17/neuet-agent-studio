import fs from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

const REFERENCE_HTML_FILES = [
  'legacy-workspace-step2.html',
  'role-loadout-blueprints-v3.html',
  'bot-avatars.html',
];

function referenceAssetsPlugin(): Plugin {
  const refDir = path.resolve(__dirname, 'docs/reference');
  return {
    name: 'neuet-reference-assets',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const urlPath = (req.url || '').split('?')[0];
        for (const file of REFERENCE_HTML_FILES) {
          if (
            urlPath === `/neuet-agent-studio/reference/${file}` ||
            urlPath === `/reference/${file}`
          ) {
            const fullPath = path.join(refDir, file);
            if (fs.existsSync(fullPath)) {
              res.setHeader('Content-Type', 'text/html; charset=utf-8');
              res.end(fs.readFileSync(fullPath));
              return;
            }
          }
        }
        next();
      });
    },
    closeBundle() {
      const outRefDir = path.resolve(__dirname, 'dist/reference');
      fs.mkdirSync(outRefDir, { recursive: true });
      for (const file of REFERENCE_HTML_FILES) {
        const srcPath = path.join(refDir, file);
        if (fs.existsSync(srcPath)) {
          fs.copyFileSync(srcPath, path.join(outRefDir, file));
        }
      }
    },
  };
}

export default defineConfig({
  base: '/neuet-agent-studio/',
  plugins: [react(), referenceAssetsPlugin()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    allowedHosts: ['.ts.net'],
  },
  preview: {
    host: '0.0.0.0',
    port: 4173,
    allowedHosts: ['.ts.net'],
  },
  test: {
    include: ['src/**/*.{test,spec}.{ts,tsx}'],
  },
});
