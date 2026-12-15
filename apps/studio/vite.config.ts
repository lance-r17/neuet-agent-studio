import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const STUDIO_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(STUDIO_DIR, '../..');

const REFERENCE_HTML_FILES = [
  'legacy-workspace-step2.html',
  'role-loadout-blueprints-v3.html',
  'bot-avatars.html',
];

function redactTraceHostPaths(raw: string): string {
  return raw
    .replace(/\/home\/node\/orca\/workspaces/g, 'orca/workspaces')
    .replace(/\/home\/node(?=[/\u0022\u0027\s\\]|$)/g, '<workspace-home>');
}

export function sanitizeFactoryTracesRawPlugin(): Plugin {
  return {
    name: 'neuet-sanitize-factory-traces-raw',
    enforce: 'pre',
    load(id) {
      const [filePath, query = ''] = id.split('?');
      if (
        !query.split('&').includes('raw') ||
        !/docs[/\\]factory[/\\]traces[/\\]issue-[^/\\]+\.jsonl$/.test(filePath)
      ) {
        return null;
      }
      if (!fs.existsSync(filePath)) {
        return null;
      }
      const raw = fs.readFileSync(filePath, 'utf8');
      return `export default ${JSON.stringify(redactTraceHostPaths(raw))};`;
    },
  };
}

function referenceAssetsPlugin(): Plugin {
  const refDir = path.resolve(REPO_ROOT, 'docs/reference');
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
      const outRefDir = path.resolve(STUDIO_DIR, 'dist/reference');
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

function devHealthPlugin(): Plugin {
  return {
    name: 'neuet-dev-health',
    configureServer(server) {
      // Answer the root-level probe before Vite enforces the Studio base path.
      server.middlewares.use((req, res, next) => {
        if (req.method !== 'GET' || req.url !== '/health') {
          next();
          return;
        }
        res.writeHead(200, {
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'no-store',
        });
        res.end('ok\n');
      });
    },
  };
}

export default defineConfig({
  base: '/neuet-agent-studio/',
  plugins: [sanitizeFactoryTracesRawPlugin(), react(), referenceAssetsPlugin(), devHealthPlugin()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    allowedHosts: ['.ts.net'],
    fs: {
      allow: [
        STUDIO_DIR,
        path.resolve(REPO_ROOT, 'docs/factory/traces'),
        path.resolve(REPO_ROOT, 'packages/shared-contracts'),
        path.resolve(REPO_ROOT, 'node_modules'),
      ],
    },
  },
  preview: {
    host: '0.0.0.0',
    port: 4173,
    allowedHosts: ['.ts.net'],
  },
});
