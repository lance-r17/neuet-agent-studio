#!/usr/bin/env node
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';
import { installSimulatedVisualViewportInitScript } from './lib/simulate-visual-viewport.mjs';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(SCRIPT_DIR, '..');

const CANONICAL_SCENES = [
  { name: 'stage-daylight', query: 'theme=daylight' },
  { name: 'inspector-cyber', query: 'theme=cyber&agent=kai&tab=agent&detent=half' },
  { name: 'space-edit-watercolor', query: 'theme=watercolor&splice=1&tab=build&detent=half' },
  { name: 'role-codex', query: 'theme=daylight&tab=dex&detent=half' },
];

const VIEWPORTS = [
  {
    id: 'desktop',
    label: 'Desktop (1440x900)',
    width: 1440,
    height: 900,
    isMobile: false,
    hasTouch: false,
    thumbWidth: 320,
    visualViewport: null,
    safeAreaInsetX: 0,
  },
  {
    id: 'mobile',
    label: 'Mobile (390x844)',
    width: 390,
    height: 844,
    isMobile: true,
    hasTouch: true,
    thumbWidth: 160,
    visualViewport: null,
    safeAreaInsetX: 0,
  },
];

/**
 * Parses `--viewport <id>=<W>x<H>[,vv=<w>x<h>[+<offX>[+<offY>]]][,mobile][,inset=<px>][,scene=<name>][,query=<qs>][,click=<id1>+<id2>]`.
 * When `query=` or `scene=` is present on a `--viewport` flag, it captures a single targeted shot
 * rather than cross-multiplying across every canonical scene.
 */
function parseViewportSpec(spec) {
  const eqIdx = spec.indexOf('=');
  if (eqIdx <= 0) {
    throw new Error(
      `Invalid --viewport "${spec}" (expected <id>=<W>x<H>[,vv=<w>x<h>[+<offX>]][,mobile][,inset=<px>][,query=<qs>])`,
    );
  }
  const id = spec
    .slice(0, eqIdx)
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '-');
  const tokens = spec
    .slice(eqIdx + 1)
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);

  if (tokens.length === 0) {
    throw new Error(`Invalid --viewport "${spec}": missing <W>x<H> dimensions`);
  }

  const dimMatch = tokens[0].match(/^(\d+)x(\d+)$/i);
  if (!dimMatch) {
    throw new Error(`Invalid --viewport dimensions "${tokens[0]}" in "${spec}" (expected <W>x<H>)`);
  }

  const width = Number(dimMatch[1]);
  const height = Number(dimMatch[2]);
  let isMobile = false;
  let safeAreaInsetX = 0;
  let visualViewport = null;
  let sceneName = null;
  let query = null;
  const clickTestIds = [];

  for (const tok of tokens.slice(1)) {
    if (tok === 'mobile') {
      isMobile = true;
    } else if (tok.startsWith('vv=')) {
      const vvMatch = tok
        .slice(3)
        .match(/^(\d+)x(\d+)(?:\+(\d+))?(?:\+(\d+))?$/i);
      if (!vvMatch) {
        throw new Error(`Invalid vv= spec "${tok}" in --viewport "${spec}"`);
      }
      visualViewport = {
        width: Number(vvMatch[1]),
        height: Number(vvMatch[2]),
        offsetLeft: vvMatch[3] ? Number(vvMatch[3]) : 0,
        offsetTop: vvMatch[4] ? Number(vvMatch[4]) : 0,
        scale: 1,
      };
    } else if (tok.startsWith('inset=')) {
      const px = Number(tok.slice(6));
      if (!Number.isFinite(px) || px < 0) {
        throw new Error(`Invalid inset= spec "${tok}" in --viewport "${spec}"`);
      }
      safeAreaInsetX = px;
    } else if (tok.startsWith('scene=')) {
      sceneName = tok
        .slice(6)
        .trim()
        .replace(/[^a-zA-Z0-9_-]/g, '-');
    } else if (tok.startsWith('query=')) {
      query = tok.slice(6).trim().replace(/^\?/, '');
    } else if (tok.startsWith('click=')) {
      for (const rawId of tok.slice(6).split('+')) {
        const cleaned = rawId.trim();
        if (cleaned) clickTestIds.push(cleaned);
      }
    } else {
      throw new Error(`Unrecognized --viewport option "${tok}" in "${spec}"`);
    }
  }

  const labelParts = [`${width}x${height}`];
  if (visualViewport) {
    const offSuffix =
      visualViewport.offsetLeft || visualViewport.offsetTop
        ? `+${visualViewport.offsetLeft}${visualViewport.offsetTop ? `+${visualViewport.offsetTop}` : ''}`
        : '';
    labelParts.push(`vv ${visualViewport.width}x${visualViewport.height}${offSuffix}`);
  }
  if (safeAreaInsetX > 0) {
    labelParts.push(`inset ${safeAreaInsetX}px`);
  }
  const rolePrefix = isMobile ? 'Mobile' : 'Desktop';
  const label = `${rolePrefix} (${labelParts.join(', ')})`;

  return {
    viewport: {
      id,
      label,
      width,
      height,
      isMobile,
      hasTouch: isMobile,
      thumbWidth: isMobile && width <= 500 ? 160 : 280,
      visualViewport,
      safeAreaInsetX,
      clickTestIds,
    },
    sceneName,
    query,
  };
}

function parseCropSpec(spec) {
  const eqIdx = spec.indexOf('=');
  if (eqIdx <= 0) {
    throw new Error(`Invalid --crop "${spec}" (expected <name>=<file>,<x>,<y>,<w>,<h>)`);
  }
  const name = spec.slice(0, eqIdx).trim().replace(/[^a-zA-Z0-9_-]/g, '-');
  const rest = spec.slice(eqIdx + 1).split(',');
  if (rest.length !== 5) {
    throw new Error(`Invalid --crop "${spec}" (expected <name>=<file>,<x>,<y>,<w>,<h>)`);
  }
  const file = path.basename(rest[0].trim());
  const x = Number.parseInt(rest[1].trim(), 10);
  const y = Number.parseInt(rest[2].trim(), 10);
  const w = Number.parseInt(rest[3].trim(), 10);
  const h = Number.parseInt(rest[4].trim(), 10);
  if (!file || ![x, y, w, h].every((n) => Number.isFinite(n)) || w <= 0 || h <= 0) {
    throw new Error(`Invalid --crop coordinates in "${spec}"`);
  }
  return { name, file, x, y, w, h };
}

function writeUpscaledPngCrop(srcPath, dstPath, rect) {
  const src = PNG.sync.read(fs.readFileSync(srcPath));
  const sx = Math.max(0, Math.min(src.width - 1, rect.x));
  const sy = Math.max(0, Math.min(src.height - 1, rect.y));
  const cw = Math.max(1, Math.min(src.width - sx, rect.w));
  const ch = Math.max(1, Math.min(src.height - sy, rect.h));
  const out = new PNG({ width: cw * 2, height: ch * 2 });

  for (let row = 0; row < ch; row++) {
    for (let col = 0; col < cw; col++) {
      const si = ((sy + row) * src.width + (sx + col)) * 4;
      const r = src.data[si];
      const g = src.data[si + 1];
      const b = src.data[si + 2];
      const a = src.data[si + 3];
      for (let dy = 0; dy < 2; dy++) {
        for (let dx = 0; dx < 2; dx++) {
          const di = ((row * 2 + dy) * out.width + (col * 2 + dx)) * 4;
          out.data[di] = r;
          out.data[di + 1] = g;
          out.data[di + 2] = b;
          out.data[di + 3] = a;
        }
      }
    }
  }
  fs.writeFileSync(dstPath, PNG.sync.write(out));
}

function parseCliArgs(argv) {
  const opts = {
    baseRef: 'origin/main',
    outDir: path.join(REPO_ROOT, '.ui-evidence'),
    basePort: 4175,
    headPort: 4176,
    publishPr: null,
    runtimeFixture: null,
    customScenes: [],
    extraViewports: [],
    targetedShots: [],
    crops: [],
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--base-ref' && argv[i + 1]) {
      opts.baseRef = argv[++i];
    } else if (arg === '--out-dir' && argv[i + 1]) {
      opts.outDir = path.resolve(REPO_ROOT, argv[++i]);
    } else if (arg === '--base-port' && argv[i + 1]) {
      opts.basePort = Number(argv[++i]);
    } else if (arg === '--head-port' && argv[i + 1]) {
      opts.headPort = Number(argv[++i]);
    } else if (arg === '--publish-pr' && argv[i + 1]) {
      const rawPr = argv[++i].replace(/^#/, '');
      if (!/^\d+$/.test(rawPr)) {
        throw new Error(`Invalid --publish-pr value "${rawPr}" (expected integer PR number)`);
      }
      opts.publishPr = rawPr;
    } else if (arg === '--runtime-fixture' && argv[i + 1]) {
      const mode = argv[++i].trim();
      if (mode !== 'interactive' && mode !== 'readonly' && mode !== 'pairing') {
        throw new Error(`Invalid --runtime-fixture "${mode}" (expected interactive | readonly | pairing)`);
      }
      opts.runtimeFixture = mode;
    } else if (arg === '--scene' && argv[i + 1]) {
      const spec = argv[++i];
      const eqIdx = spec.indexOf('=');
      if (eqIdx <= 0) {
        throw new Error(`Invalid --scene "${spec}" (expected <name>=<query>)`);
      }
      const name = spec
        .slice(0, eqIdx)
        .trim()
        .replace(/[^a-zA-Z0-9_-]/g, '-');
      const query = spec.slice(eqIdx + 1).trim().replace(/^\?/, '');
      opts.customScenes.push({ name, query });
    } else if (arg === '--viewport' && argv[i + 1]) {
      const parsed = parseViewportSpec(argv[++i]);
      if (parsed.query !== null || parsed.sceneName !== null) {
        opts.targetedShots.push({
          sceneName: parsed.sceneName || parsed.viewport.id,
          query: parsed.query || 'theme=daylight',
          viewport: parsed.viewport,
        });
      } else {
        opts.extraViewports.push(parsed.viewport);
      }
    } else if (arg === '--crop' && argv[i + 1]) {
      opts.crops.push(parseCropSpec(argv[++i]));
    }
  }

  return opts;
}

function buildDeterministicQuery(rawQuery) {
  const params = new URLSearchParams(rawQuery);
  if (!params.has('freeze')) {
    params.set('freeze', '1');
  }
  if (!params.has('clock')) {
    params.set('clock', '09:42');
  }
  return params.toString();
}

function gitOutput(args, cwd = REPO_ROOT) {
  return execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
}

function resolveGitHubRepoSlug(remoteUrl) {
  const httpsMatch = remoteUrl.match(/github\.com[/:]([^/]+\/[^/.]+?)(?:\.git)?$/);
  return httpsMatch ? httpsMatch[1] : 'lance-r17/neuet-agent-studio';
}

async function waitForHttpOk(url, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  let lastPollError = null;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return true;
    } catch (err) {
      lastPollError = err;
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  void lastPollError;
  return false;
}

function buildNodeEnvWithCurrentRuntime() {
  const nodeBinDir = path.dirname(process.execPath);
  const currentPath = process.env.PATH ?? '';
  const pathParts = currentPath.split(path.delimiter).filter(Boolean);
  const nextPath =
    pathParts[0] === nodeBinDir
      ? currentPath
      : [nodeBinDir, ...pathParts].join(path.delimiter);
  return {
    ...process.env,
    PATH: nextPath,
  };
}

function startVitePreviewServer(cwd, port) {
  const isMonorepo = fs.existsSync(path.join(cwd, 'apps/studio/package.json'));
  const args = isMonorepo
    ? [
        '--dir',
        'apps/studio',
        'exec',
        '--',
        'vite',
        'preview',
        '--host',
        '127.0.0.1',
        '--port',
        String(port),
        '--strictPort',
      ]
    : [
        'exec',
        'vite',
        'preview',
        '--host',
        '127.0.0.1',
        '--port',
        String(port),
        '--strictPort',
      ];
  const child = spawn('pnpm', args, {
    cwd,
    env: buildNodeEnvWithCurrentRuntime(),
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: false,
  });
  return child;
}

function tryParseListeningJson(line) {
  try {
    return JSON.parse(line);
  } catch {
    return null;
  }
}

async function startFixtureRuntimeServer(preset, allowedOrigin) {
  const cliPath = path.join(REPO_ROOT, 'packages/runtime-server/dist/cli.js');
  if (!fs.existsSync(cliPath)) {
    throw new Error(`Runtime fixture CLI missing at ${cliPath}; run pnpm build first.`);
  }
  const child = spawn(
    process.execPath,
    [cliPath, '--host', '127.0.0.1', '--port', '0', '--fixture', preset, '--origin', allowedOrigin],
    {
      cwd: REPO_ROOT,
      env: buildNodeEnvWithCurrentRuntime(),
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: false,
    },
  );
  const info = await new Promise((resolve, reject) => {
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      reject(new Error(`Timed out waiting for runtime fixture CLI (${stderr.trim()})`));
    }, 15_000);
    child.stdout.on('data', (chunk) => {
      stdout += String(chunk);
      for (const line of stdout.split('\n')) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        const parsed = tryParseListeningJson(trimmed);
        if (parsed && parsed.status === 'listening' && typeof parsed.url === 'string') {
          clearTimeout(timer);
          resolve(parsed);
          return;
        }
      }
    });
    child.stderr.on('data', (chunk) => {
      stderr += String(chunk);
    });
    child.once('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Runtime fixture CLI exited unexpectedly (${code}): ${stderr.trim()}`));
    });
  });
  return { child, url: info.url };
}

function stopProcess(child) {
  if (!child || child.killed) return;
  try {
    child.kill('SIGTERM');
  } catch {
    child.stdout?.destroy();
    child.stderr?.destroy();
  }
}

function computePngDiff(beforePath, afterPath, diffPath, ignoreRect = null) {
  const beforeBuf = fs.readFileSync(beforePath);
  const afterBuf = fs.readFileSync(afterPath);
  const rawByteIdentical = Buffer.compare(beforeBuf, afterBuf) === 0;
  const beforePng = PNG.sync.read(beforeBuf);
  const afterPng = PNG.sync.read(afterBuf);

  if (beforePng.width !== afterPng.width || beforePng.height !== afterPng.height) {
    return null;
  }

  const { width, height } = afterPng;
  const diffPng = new PNG({ width, height });
  const diffPixels = pixelmatch(
    beforePng.data,
    afterPng.data,
    diffPng.data,
    width,
    height,
    { threshold: 0.1 },
  );
  fs.writeFileSync(diffPath, PNG.sync.write(diffPng));
  const diffPct = +((diffPixels / (width * height)) * 100).toFixed(2);

  let outsideIgnorePixels = diffPixels;
  if (ignoreRect) {
    const pad = 2;
    const rx0 = Math.max(0, Math.floor(ignoreRect.x) - pad);
    const ry0 = Math.max(0, Math.floor(ignoreRect.y) - pad);
    const rx1 = Math.min(width, Math.ceil(ignoreRect.x + ignoreRect.width) + pad);
    const ry1 = Math.min(height, Math.ceil(ignoreRect.y + ignoreRect.height) + pad);
    const beforeClone = Buffer.from(beforePng.data);
    const afterClone = Buffer.from(afterPng.data);
    for (let y = ry0; y < ry1; y++) {
      for (let x = rx0; x < rx1; x++) {
        const idx = (y * width + x) * 4;
        beforeClone[idx] = afterClone[idx] = 0;
        beforeClone[idx + 1] = afterClone[idx + 1] = 0;
        beforeClone[idx + 2] = afterClone[idx + 2] = 0;
        beforeClone[idx + 3] = afterClone[idx + 3] = 0;
      }
    }
    outsideIgnorePixels = pixelmatch(beforeClone, afterClone, null, width, height, {
      threshold: 0.1,
    });
  }

  return {
    diffPct,
    diffPixels,
    outsideIgnorePixels,
    rawByteIdentical,
  };
}

async function captureShot(browser, baseUrl, queryString, viewport, outputPath, sceneName = '') {
  const context = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    isMobile: viewport.isMobile,
    hasTouch: viewport.hasTouch,
  });
  if (viewport.visualViewport) {
    await context.addInitScript(installSimulatedVisualViewportInitScript, viewport.visualViewport);
  }
  const page = await context.newPage();
  const isLiveCapture = /(?:^|&)live=1(?:&|$)/.test(queryString);
  try {
    const targetUrl = `${baseUrl}?${queryString}`;
    const response = await page.goto(targetUrl, {
      waitUntil: isLiveCapture ? 'domcontentloaded' : 'networkidle',
      timeout: 25_000,
    });
    if (!response || response.status() >= 400) {
      return { ok: false, pillBox: null };
    }
    await page.locator('#isoSvg').waitFor({ state: 'visible', timeout: 15_000 });
    if (isLiveCapture) {
      let pillSettled = false;
      try {
        const pillLoc = page.getByTestId('runtime-pill').first();
        if ((await pillLoc.count()) > 0) {
          await page
            .locator(
              '[data-testid="runtime-pill"][data-phase="connected"], [data-testid="runtime-pill"][data-phase="read_only"], [data-testid="runtime-pill"][data-phase="unavailable"]',
            )
            .first()
            .waitFor({ state: 'visible', timeout: 5_000 });
        }
        pillSettled = true;
      } catch {
        pillSettled = false;
      }
      void pillSettled;
      await page.waitForTimeout(150);
    }
    if (viewport.safeAreaInsetX > 0) {
      const inset = viewport.safeAreaInsetX;
      // Inject both CSS custom properties (HEAD) and direct left/right safe-area rules so
      // `origin/main` (which predates `--safe-area-left/right`) renders the exact same 59px landscape inset.
      await page.addStyleTag({
        content: [
          `:root { --safe-area-left: ${inset}px !important; --safe-area-right: ${inset}px !important; }`,
          `.desktop-left-column { left: ${12 + inset}px !important; }`,
          `.desktop-right-column { right: ${12 + inset}px !important; }`,
          `.safe-area-x { padding-left: ${inset}px !important; padding-right: ${inset}px !important; }`,
        ].join('\n'),
      });
    }
    if (Array.isArray(viewport.clickTestIds) && viewport.clickTestIds.length > 0) {
      for (const testId of viewport.clickTestIds) {
        const loc = page.getByTestId(testId).first();
        if ((await loc.count()) > 0 && (await loc.isVisible())) {
          await loc.click();
          await page.waitForTimeout(120);
        }
      }
    }
    if (sceneName === 'v47-comms-3x') {
      const desktopSpeed3 = page.getByTestId('stage-replay-speed-3').first();
      const mobileSpeedCycle = page.getByTestId('workbench-speed-cycle').first();
      if ((await desktopSpeed3.count()) > 0 && (await desktopSpeed3.isVisible())) {
        if ((await desktopSpeed3.getAttribute('aria-pressed')) !== 'true') {
          await desktopSpeed3.click();
          await page.waitForTimeout(120);
        }
      } else if ((await mobileSpeedCycle.count()) > 0 && (await mobileSpeedCycle.isVisible())) {
        for (let step = 0; step < 6; step++) {
          const txt = ((await mobileSpeedCycle.textContent()) || '').trim();
          if (txt === '3x') break;
          await mobileSpeedCycle.click();
          await page.waitForTimeout(80);
        }
      }
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    }
    await page.evaluate(async () => {
      if (document.fonts && document.fonts.ready) {
        await document.fonts.ready;
      }
    });
    const screenshotOptions = {
      path: outputPath,
      animations: 'disabled',
      fullPage: false,
    };
    if (viewport.visualViewport) {
      screenshotOptions.clip = {
        x: viewport.visualViewport.offsetLeft ?? 0,
        y: viewport.visualViewport.offsetTop ?? 0,
        width: viewport.visualViewport.width,
        height: viewport.visualViewport.height,
      };
    }
    let pillBox = null;
    try {
      const pillLoc = page.getByTestId('runtime-pill').first();
      if ((await pillLoc.count()) > 0 && (await pillLoc.isVisible())) {
        const rawBox = await pillLoc.boundingBox();
        if (rawBox) {
          const offX = viewport.visualViewport?.offsetLeft ?? 0;
          const offY = viewport.visualViewport?.offsetTop ?? 0;
          pillBox = {
            x: rawBox.x - offX,
            y: rawBox.y - offY,
            width: rawBox.width,
            height: rawBox.height,
          };
        }
      }
    } catch {
      pillBox = null;
    }
    await page.screenshot(screenshotOptions);
    return { ok: true, pillBox };
  } catch (err) {
    console.error(
      `[ui:evidence] captureShot error (${sceneName || 'shot'} / ${viewport.id}):`,
      err instanceof Error ? err.message : String(err),
    );
    return { ok: false, pillBox: null };
  } finally {
    await context.close();
  }
}

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderHtmlReport({ baseRef, baseSha, headSha, rows, assetPrefix = '' }) {
  const cleanPrefix = assetPrefix.replace(/\/+$/, '');
  const prefixRel = (rel) => (cleanPrefix ? `${cleanPrefix}/${rel}` : rel);
  const cardsHtml = rows
    .map((r) => {
      const beforeCell = r.beforeRel
        ? `<img src="${escapeHtml(prefixRel(r.beforeRel))}" alt="Before ${escapeHtml(r.scene)} ${escapeHtml(r.viewportId)}" loading="lazy" />`
        : `<div class="na">N/A (baseline)</div>`;
      const diffCell = r.diffRel
        ? `<img src="${escapeHtml(prefixRel(r.diffRel))}" alt="Diff ${escapeHtml(r.scene)} ${escapeHtml(r.viewportId)}" loading="lazy" />`
        : `<div class="na">N/A</div>`;
      const badgeText = r.diffPct !== null ? `${r.diffPct.toFixed(2)}% diff` : 'N/A (baseline)';
      const filterGroup = r.isMobile ? 'mobile' : 'desktop';
      return `
      <article class="shot-card" data-viewport="${escapeHtml(filterGroup)}">
        <header class="shot-header">
          <div>
            <strong>${escapeHtml(r.scene)}</strong>
            <span class="vp-pill">${escapeHtml(r.viewportLabel)}</span>
            <code>?${escapeHtml(r.query)}</code>
          </div>
          <span class="diff-pill">${escapeHtml(badgeText)}</span>
        </header>
        <div class="shot-grid">
          <figure>
            <figcaption>Before (${escapeHtml(baseRef)} @ ${escapeHtml(baseSha)})</figcaption>
            ${beforeCell}
          </figure>
          <figure>
            <figcaption>After (HEAD @ ${escapeHtml(headSha)})</figcaption>
            <img src="${escapeHtml(prefixRel(r.afterRel))}" alt="After ${escapeHtml(r.scene)} ${escapeHtml(r.viewportId)}" loading="lazy" />
          </figure>
          <figure>
            <figcaption>Pixel Diff</figcaption>
            ${diffCell}
          </figure>
        </div>
      </article>`;
    })
    .join('\n');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Neuet Agent Studio - UI Visual Evidence (${escapeHtml(headSha)})</title>
  <style>
    :root { color-scheme: dark; font-family: Inter, system-ui, sans-serif; }
    body { margin: 0; padding: 20px; background: #0f172a; color: #f1f5f9; }
    header.top { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 20px; }
    .filters { display: flex; gap: 8px; }
    .filters button { padding: 6px 12px; border-radius: 999px; border: 1px solid #334155; background: #1e293b; color: #e2e8f0; cursor: pointer; font-weight: 600; font-size: 12px; }
    .filters button[aria-pressed="true"] { background: #06b6d4; color: #090814; border-color: #06b6d4; }
    .shot-card { background: #1e293b; border: 1px solid #334155; border-radius: 16px; padding: 14px; margin-bottom: 16px; }
    .shot-header { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 12px; font-size: 13px; }
    .vp-pill, .diff-pill { padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 700; background: #334155; margin-left: 6px; }
    .diff-pill { background: rgba(6, 182, 212, 0.18); color: #22d3ee; }
    code { font-size: 11px; color: #94a3b8; margin-left: 8px; }
    .shot-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 12px; }
    figure { margin: 0; background: #0f172a; border-radius: 12px; padding: 8px; border: 1px solid #1e293b; }
    figcaption { font-size: 11px; color: #94a3b8; margin-bottom: 6px; font-weight: 600; }
    img { width: 100%; height: auto; border-radius: 8px; display: block; }
    .na { padding: 36px 12px; text-align: center; color: #64748b; font-size: 12px; }
  </style>
</head>
<body>
  <header class="top">
    <div>
      <h1 style="margin:0;font-size:18px;">UI Visual Evidence Comparison</h1>
      <p style="margin:4px 0 0;font-size:12px;color:#94a3b8;">
        Before: <code>${escapeHtml(baseRef)} (${escapeHtml(baseSha)})</code> vs After: <code>HEAD (${escapeHtml(headSha)})</code>
      </p>
    </div>
    <div class="filters">
      <button type="button" data-filter="all" aria-pressed="true">All (${rows.length})</button>
      <button type="button" data-filter="desktop" aria-pressed="false">Desktop</button>
      <button type="button" data-filter="mobile" aria-pressed="false">Mobile</button>
    </div>
  </header>
  <main id="cards">${cardsHtml}</main>
  <script>
    document.querySelectorAll('[data-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const f = btn.getAttribute('data-filter');
        document.querySelectorAll('[data-filter]').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
        document.querySelectorAll('.shot-card').forEach((card) => {
          card.style.display = f === 'all' || card.getAttribute('data-viewport') === f ? '' : 'none';
        });
      });
    });
  </script>
</body>
</html>`;
}

function renderMarkdownTable({ baseRef, baseSha, headSha, rows, rawBaseUrl }) {
  const lines = [
    `### Visual Evidence (\`${baseRef}\` @ \`${baseSha}\` -> \`HEAD\` @ \`${headSha}\`)`,
    '',
    '| Scene | Viewport | Before (`origin/main`) | After (`HEAD`) | Pixel Diff % |',
    '| :--- | :--- | :---: | :---: | :---: |',
  ];

  for (const r of rows) {
    const beforeUrl = rawBaseUrl && r.beforeRel ? `${rawBaseUrl}/${r.beforeRel}` : r.beforeRel;
    const afterUrl = rawBaseUrl ? `${rawBaseUrl}/${r.afterRel}` : r.afterRel;
    const beforeMd = beforeUrl
      ? `<img src="${beforeUrl}" alt="Before ${r.scene} ${r.viewportId}" width="${r.thumbWidth}" />`
      : '`N/A (baseline)`';
    const afterMd = `<img src="${afterUrl}" alt="After ${r.scene} ${r.viewportId}" width="${r.thumbWidth}" />`;
    const diffText = r.diffPct !== null ? `\`${r.diffPct.toFixed(2)}%\`` : '`N/A (baseline)`';
    lines.push(`| \`${r.scene}\` | ${r.viewportLabel} | ${beforeMd} | ${afterMd} | ${diffText} |`);
  }

  return lines.join('\n');
}

function publishToOrphanBranch({ outDir, prNumber, headSha, remoteUrl, rootHtmlReport }) {
  const branchName = `ui-evidence/pr-${prNumber}`;
  const tmpPubDir = fs.mkdtempSync(path.join(os.tmpdir(), `nas-ui-pub-pr-${prNumber}-`));
  try {
    const cfgName = spawnSync('git', ['config', 'user.name'], { cwd: REPO_ROOT, encoding: 'utf8' });
    const cfgEmail = spawnSync('git', ['config', 'user.email'], { cwd: REPO_ROOT, encoding: 'utf8' });
    const gitName = (cfgName.status === 0 ? cfgName.stdout.trim() : '') || 'NAS Builder (Kai)';
    const gitEmail = (cfgEmail.status === 0 ? cfgEmail.stdout.trim() : '') || 'kai-builder@neuet.local';

    execFileSync('git', ['init', '-b', branchName], { cwd: tmpPubDir, stdio: 'ignore' });
    execFileSync('git', ['config', 'user.name', gitName], { cwd: tmpPubDir, stdio: 'ignore' });
    execFileSync('git', ['config', 'user.email', gitEmail], { cwd: tmpPubDir, stdio: 'ignore' });
    const fetchPrior = spawnSync('git', ['fetch', '--depth=1', remoteUrl, `refs/heads/${branchName}`], {
      cwd: tmpPubDir,
      stdio: 'ignore',
    });
    if (fetchPrior.status === 0) {
      execFileSync('git', ['checkout', 'FETCH_HEAD', '--', '.'], { cwd: tmpPubDir, stdio: 'ignore' });
    }

    const shaDir = path.join(tmpPubDir, headSha);
    fs.rmSync(shaDir, { recursive: true, force: true });
    fs.mkdirSync(shaDir, { recursive: true });
    fs.cpSync(path.join(outDir, 'before'), path.join(shaDir, 'before'), { recursive: true });
    fs.cpSync(path.join(outDir, 'after'), path.join(shaDir, 'after'), { recursive: true });
    fs.cpSync(path.join(outDir, 'diff'), path.join(shaDir, 'diff'), { recursive: true });
    const cropsDir = path.join(outDir, 'crops');
    if (fs.existsSync(cropsDir)) {
      fs.cpSync(cropsDir, path.join(shaDir, 'crops'), { recursive: true });
    }
    fs.copyFileSync(path.join(outDir, 'index.html'), path.join(shaDir, 'index.html'));
    fs.writeFileSync(path.join(tmpPubDir, 'index.html'), rootHtmlReport, 'utf8');
    fs.copyFileSync(path.join(outDir, 'summary.md'), path.join(tmpPubDir, 'summary.md'));

    execFileSync('git', ['add', '-A'], { cwd: tmpPubDir, stdio: 'ignore' });
    execFileSync(
      'git',
      ['commit', '-m', `chore(ui-evidence): publish PR #${prNumber} screenshots (${headSha})`],
      { cwd: tmpPubDir, stdio: 'ignore' },
    );
    execFileSync(
      'git',
      ['push', '--force', remoteUrl, `HEAD:refs/heads/${branchName}`],
      { cwd: tmpPubDir, stdio: 'inherit' },
    );
    const orphanSha = gitOutput(['rev-parse', '--short=7', 'HEAD'], tmpPubDir);
    return { branchName, orphanSha };
  } finally {
    fs.rmSync(tmpPubDir, { recursive: true, force: true });
  }
}

async function main() {
  const opts = parseCliArgs(process.argv.slice(2));
  const scenes = [...CANONICAL_SCENES, ...opts.customScenes];
  const matrixViewports = [...VIEWPORTS, ...opts.extraViewports];
  const headSha = gitOutput(['rev-parse', '--short=7', 'HEAD']);
  let baseSha = 'unavailable';
  try {
    baseSha = gitOutput(['rev-parse', '--short=7', opts.baseRef]);
  } catch {
    baseSha = 'missing';
  }

  fs.rmSync(opts.outDir, { recursive: true, force: true });
  fs.mkdirSync(path.join(opts.outDir, 'before'), { recursive: true });
  fs.mkdirSync(path.join(opts.outDir, 'after'), { recursive: true });
  fs.mkdirSync(path.join(opts.outDir, 'diff'), { recursive: true });

  const tmpBaseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nas-ui-evidence-base-'));
  let baseWorktreeAdded = false;
  let baseServer = null;
  let headServer = null;
  let fixtureRuntime = null;
  let browser = null;

  try {
    if (baseSha === 'missing') {
      throw new Error(`Unable to resolve baseline ref "${opts.baseRef}" (fail-closed, no N/A fallback).`);
    }

    const nodeEnv = buildNodeEnvWithCurrentRuntime();
    execFileSync('git', ['worktree', 'add', '--detach', tmpBaseDir, opts.baseRef], {
      cwd: REPO_ROOT,
      stdio: 'ignore',
    });
    baseWorktreeAdded = true;

    console.log(`[ui:evidence] Installing frozen deps for baseline (${opts.baseRef} @ ${baseSha})...`);
    execFileSync('pnpm', ['install', '--frozen-lockfile'], {
      cwd: tmpBaseDir,
      env: nodeEnv,
      stdio: 'inherit',
    });

    console.log(`[ui:evidence] Building baseline (${opts.baseRef} @ ${baseSha})...`);
    execFileSync('pnpm', ['build'], {
      cwd: tmpBaseDir,
      env: nodeEnv,
      stdio: 'inherit',
    });
    baseServer = startVitePreviewServer(tmpBaseDir, opts.basePort);
    const baseReady = await waitForHttpOk(
      `http://127.0.0.1:${opts.basePort}/neuet-agent-studio/`,
    );
    if (!baseReady) {
      throw new Error(`Baseline preview server (${opts.baseRef} @ ${baseSha}) failed to respond on port ${opts.basePort}`);
    }

    console.log(`[ui:evidence] Building candidate (HEAD @ ${headSha})...`);
    execFileSync('pnpm', ['build'], {
      cwd: REPO_ROOT,
      env: nodeEnv,
      stdio: 'inherit',
    });
    headServer = startVitePreviewServer(REPO_ROOT, opts.headPort);
    const headReady = await waitForHttpOk(
      `http://127.0.0.1:${opts.headPort}/neuet-agent-studio/`,
    );
    if (!headReady) {
      throw new Error(`Candidate preview server failed to respond on port ${opts.headPort}`);
    }

    if (opts.runtimeFixture) {
      fixtureRuntime = await startFixtureRuntimeServer(
        opts.runtimeFixture,
        `http://127.0.0.1:${opts.headPort}`,
      );
      console.log(
        `[ui:evidence] Started live fixture server (${opts.runtimeFixture}) at ${fixtureRuntime.url}`,
      );
    }

    browser = await chromium.launch();
    const shotPlan = [];

    for (const scene of scenes) {
      const resolvedQuery = fixtureRuntime
        ? scene.query.replaceAll('{{RUNTIME_URL}}', encodeURIComponent(fixtureRuntime.url))
        : scene.query;
      const fullQuery = buildDeterministicQuery(resolvedQuery);
      for (const vp of matrixViewports) {
        shotPlan.push({
          sceneName: scene.name,
          fullQuery,
          vp,
          fileName: `${scene.name}-${vp.id}.png`,
        });
      }
    }

    for (const targeted of opts.targetedShots) {
      const resolvedQuery = fixtureRuntime
        ? targeted.query.replaceAll('{{RUNTIME_URL}}', encodeURIComponent(fixtureRuntime.url))
        : targeted.query;
      const fullQuery = buildDeterministicQuery(resolvedQuery);
      const fileStem =
        targeted.sceneName === targeted.viewport.id
          ? targeted.viewport.id
          : `${targeted.sceneName}-${targeted.viewport.id}`;
      shotPlan.push({
        sceneName: targeted.sceneName,
        fullQuery,
        vp: targeted.viewport,
        fileName: `${fileStem}.png`,
      });
    }

    const rows = [];

    for (const item of shotPlan) {
      const { sceneName, fullQuery, vp, fileName } = item;
      const beforeAbs = path.join(opts.outDir, 'before', fileName);
      const afterAbs = path.join(opts.outDir, 'after', fileName);
      const diffAbs = path.join(opts.outDir, 'diff', fileName);

      const beforeRes = await captureShot(
        browser,
        `http://127.0.0.1:${opts.basePort}/neuet-agent-studio/`,
        fullQuery,
        vp,
        beforeAbs,
        sceneName,
      );
      if (!beforeRes.ok || !fs.existsSync(beforeAbs)) {
        throw new Error(`Failed to capture baseline shot ${sceneName} (${vp.id})`);
      }

      const afterRes = await captureShot(
        browser,
        `http://127.0.0.1:${opts.headPort}/neuet-agent-studio/`,
        fullQuery,
        vp,
        afterAbs,
        sceneName,
      );
      if (!afterRes.ok || !fs.existsSync(afterAbs)) {
        throw new Error(`Failed to capture candidate shot ${sceneName} (${vp.id})`);
      }

      const diffMetrics = computePngDiff(beforeAbs, afterAbs, diffAbs, afterRes.pillBox);
      if (!diffMetrics) {
        throw new Error(`Dimension mismatch comparing before vs after for ${sceneName} (${vp.id})`);
      }

      console.log(
        `[ui:evidence] Captured ${sceneName} [${vp.id}] -> ${diffMetrics.diffPct.toFixed(2)}% diff (${diffMetrics.diffPixels} px, outsidePill=${diffMetrics.outsideIgnorePixels} px, byteIdentical=${diffMetrics.rawByteIdentical})`,
      );

      rows.push({
        scene: sceneName,
        query: fullQuery,
        viewportId: vp.id,
        viewportLabel: vp.label,
        isMobile: vp.isMobile,
        thumbWidth: vp.thumbWidth,
        beforeRel: `before/${fileName}`,
        afterRel: `after/${fileName}`,
        diffRel: `diff/${fileName}`,
        diffPct: diffMetrics.diffPct,
      });
    }

    const generatedCrops = [];
    if (opts.crops.length > 0) {
      const cropsDir = path.join(opts.outDir, 'crops');
      fs.mkdirSync(cropsDir, { recursive: true });
      for (const crop of opts.crops) {
        const afterSrc = path.join(opts.outDir, 'after', crop.file);
        if (!fs.existsSync(afterSrc)) {
          throw new Error(`--crop source file not found: ${afterSrc}`);
        }
        const afterCropName = `${crop.name}-after.png`;
        writeUpscaledPngCrop(afterSrc, path.join(cropsDir, afterCropName), crop);
        let beforeCropName = null;
        const beforeSrc = path.join(opts.outDir, 'before', crop.file);
        if (fs.existsSync(beforeSrc)) {
          beforeCropName = `${crop.name}-before.png`;
          writeUpscaledPngCrop(beforeSrc, path.join(cropsDir, beforeCropName), crop);
        }
        generatedCrops.push({ name: crop.name, beforeCropName, afterCropName });
      }
    }

    const htmlReport = renderHtmlReport({
      baseRef: opts.baseRef,
      baseSha,
      headSha,
      rows,
    });
    fs.writeFileSync(path.join(opts.outDir, 'index.html'), htmlReport, 'utf8');

    const localMarkdown = renderMarkdownTable({
      baseRef: opts.baseRef,
      baseSha,
      headSha,
      rows,
      rawBaseUrl: null,
    });
    fs.writeFileSync(path.join(opts.outDir, 'summary.md'), `${localMarkdown}\n`, 'utf8');

    if (opts.publishPr) {
      const remoteUrl = gitOutput(['remote', 'get-url', 'origin']);
      const repoSlug = resolveGitHubRepoSlug(remoteUrl);
      const rootHtmlReport = renderHtmlReport({
        baseRef: opts.baseRef,
        baseSha,
        headSha,
        rows,
        assetPrefix: headSha,
      });
      const { branchName, orphanSha } = publishToOrphanBranch({
        outDir: opts.outDir,
        prNumber: opts.publishPr,
        headSha,
        remoteUrl,
        rootHtmlReport,
      });
      const rawBaseUrl = `https://raw.githubusercontent.com/${repoSlug}/${branchName}/${headSha}`;
      const publishedMarkdown = renderMarkdownTable({
        baseRef: opts.baseRef,
        baseSha,
        headSha,
        rows,
        rawBaseUrl,
      });
      fs.writeFileSync(path.join(opts.outDir, 'summary.md'), `${publishedMarkdown}\n`, 'utf8');
      console.log(
        `\n[ui:evidence] Published ${rows.length} shots to orphan branch ${branchName} (${orphanSha}):\n`,
      );
      console.log(publishedMarkdown);
      if (generatedCrops.length > 0) {
        console.log('\n[ui:evidence] Published 2x crops:');
        for (const c of generatedCrops) {
          if (c.beforeCropName) {
            console.log(`  - ${c.name} before: ${rawBaseUrl}/crops/${c.beforeCropName}`);
          }
          console.log(`  - ${c.name} after:  ${rawBaseUrl}/crops/${c.afterCropName}`);
        }
      }
    } else {
      console.log(`\n[ui:evidence] Wrote ${rows.length} shots to ${opts.outDir}/index.html\n`);
      console.log(localMarkdown);
    }
  } finally {
    if (browser) {
      await browser.close();
    }
    stopProcess(baseServer);
    stopProcess(headServer);
    stopProcess(fixtureRuntime?.child);
    if (baseWorktreeAdded) {
      spawnSync('git', ['worktree', 'remove', '--force', tmpBaseDir], { cwd: REPO_ROOT, stdio: 'ignore' });
    }
    fs.rmSync(tmpBaseDir, { recursive: true, force: true });
    spawnSync('git', ['worktree', 'prune'], { cwd: REPO_ROOT, stdio: 'ignore' });
  }
}

main().catch((err) => {
  console.error(`[ui:evidence] ERROR: ${err.message}`);
  process.exit(1);
});
