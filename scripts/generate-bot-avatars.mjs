#!/usr/bin/env node
/**
 * Generates full-bleed 512x512 Ligne Claire avatar SVGs and PNGs for the 5 NAS
 * Software Factory Orca Bots directly from the canonical 2D front-facing character
 * portraits in `docs/reference/role-loadout-blueprints-v3.html`.
 *
 * Usage:
 *   node scripts/generate-bot-avatars.mjs [--theme daylight|cyber|watercolor]
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');

const themeArgIdx = process.argv.indexOf('--theme');
const themeName =
  themeArgIdx >= 0 && process.argv[themeArgIdx + 1]
    ? process.argv[themeArgIdx + 1]
    : 'daylight';

const PORTRAIT_THEMES = {
  daylight: {
    ink: '#2a2421',
    ara: {
      bgTop: '#fff3db',
      bgBot: '#fde2b8',
      accent: '#2563eb',
      hair: '#e87a3d',
      hairS: '#c45b24',
      top: '#f2c96b',
      inner: '#ffffff',
      skin: '#fbd3b6',
      skinS: '#e6b493',
    },
    miro: {
      bgTop: '#e8f7fc',
      bgBot: '#cdecf7',
      accent: '#7c3aed',
      hair: '#45b6e5',
      hairS: '#298ec0',
      top: '#8ab87a',
      inner: '#e2e8f0',
      skin: '#c99372',
      skinS: '#ad7757',
    },
    zoe: {
      bgTop: '#fdf0f5',
      bgBot: '#f9dce8',
      accent: '#db2777',
      hair: '#9c4a35',
      hairS: '#783422',
      top: '#e5989b',
      inner: '#ffffff',
      skin: '#fce0cb',
      skinS: '#e5bea2',
      glasses: '#3b2e26',
    },
    kai: {
      bgTop: '#eef8f1',
      bgBot: '#d5ede0',
      accent: '#059669',
      hair: '#262322',
      hairS: '#141211',
      top: '#588157',
      inner: '#dad7cd',
      skin: '#f0c4a5',
      skinS: '#d4a382',
      beanie: '#d97706',
    },
    leo: {
      bgTop: '#fff7ed',
      bgBot: '#fed7aa',
      accent: '#d97706',
      hair: '#463f3a',
      hairS: '#2b2623',
      top: '#4a5d73',
      inner: '#f8fafc',
      skin: '#eab999',
      skinS: '#cc9876',
      beard: true,
    },
  },
  cyber: {
    ink: '#120f24',
    ara: {
      bgTop: '#2b2354',
      bgBot: '#191536',
      accent: '#22d3ee',
      hair: '#f27238',
      hairS: '#c7511e',
      top: '#353154',
      inner: '#22d3ee',
      skin: '#fbd3b6',
      skinS: '#e6b493',
      headphones: '#22d3ee',
    },
    miro: {
      bgTop: '#26204d',
      bgBot: '#171432',
      accent: '#a855f7',
      hair: '#22d3ee',
      hairS: '#0891b2',
      top: '#353257',
      inner: '#a855f7',
      skin: '#c99372',
      skinS: '#ad7757',
      headphones: '#a855f7',
    },
    zoe: {
      bgTop: '#312054',
      bgBot: '#1b1336',
      accent: '#f472b6',
      hair: '#c084fc',
      hairS: '#9333ea',
      top: '#3b2e5e',
      inner: '#22d3ee',
      skin: '#fce0cb',
      skinS: '#e5bea2',
      glasses: '#22d3ee',
    },
    kai: {
      bgTop: '#1e2c4f',
      bgBot: '#131b33',
      accent: '#38bdf8',
      hair: '#1e1b2e',
      hairS: '#0f0d1a',
      top: '#2b3954',
      inner: '#38bdf8',
      skin: '#f0c4a5',
      skinS: '#d4a382',
      beanie: '#312e81',
      scouter: '#22d3ee',
    },
    leo: {
      bgTop: '#2c2246',
      bgBot: '#18132b',
      accent: '#ec4899',
      hair: '#64748b',
      hairS: '#334155',
      top: '#282547',
      inner: '#22d3ee',
      skin: '#eab999',
      skinS: '#cc9876',
      beard: true,
      visor: true,
    },
  },
  watercolor: {
    ink: '#3b2e26',
    ara: {
      bgTop: '#fbf3e4',
      bgBot: '#efe0c6',
      accent: '#b45309',
      hair: '#d96b38',
      hairS: '#b04e22',
      top: '#7ca37e',
      inner: '#fffbeb',
      skin: '#fbd3b6',
      skinS: '#e6b493',
      beret: '#d97757',
    },
    miro: {
      bgTop: '#eef4ef',
      bgBot: '#dce8de',
      accent: '#4d7c6f',
      hair: '#4a8fa8',
      hairS: '#346d82',
      top: '#d9825b',
      inner: '#fef3c7',
      skin: '#c99372',
      skinS: '#ad7757',
    },
    zoe: {
      bgTop: '#faf0ea',
      bgBot: '#eedbcf',
      accent: '#be6a54',
      hair: '#8c5a44',
      hairS: '#69402e',
      top: '#d99b82',
      inner: '#fffdf7',
      skin: '#fce0cb',
      skinS: '#e5bea2',
      glasses: '#5c4033',
    },
    kai: {
      bgTop: '#eef3ec',
      bgBot: '#d9e4d5',
      accent: '#4f6e5b',
      hair: '#362c28',
      hairS: '#211a17',
      top: '#6b8e78',
      inner: '#f4ebd9',
      skin: '#f0c4a5',
      skinS: '#d4a382',
      beanie: '#c86d51',
    },
    leo: {
      bgTop: '#f5efe6',
      bgBot: '#e5d9c7',
      accent: '#6b5c4b',
      hair: '#52463e',
      hairS: '#382f29',
      top: '#6d7a68',
      inner: '#fbf8f1',
      skin: '#eab999',
      skinS: '#cc9876',
      beard: true,
    },
  },
};

const BOT_TARGETS = [
  { folder: 'ara-orchestrator', agentId: 'ara' },
  { folder: 'miro-strategist', agentId: 'miro' },
  { folder: 'zoe-creator', agentId: 'zoe' },
  { folder: 'kai-builder', agentId: 'kai' },
  { folder: 'leo-auditor', agentId: 'leo' },
];

export function renderBotAvatarSvg(agentId, paletteName = 'daylight', size = 512) {
  const T = PORTRAIT_THEMES[paletteName] || PORTRAIT_THEMES.daylight;
  const C = T[agentId];
  const ink = T.ink;

  let backHair = '';
  let frontHair = '';
  let headwear = '';
  let collarDetails = '';

  if (agentId === 'ara') {
    backHair = `<path d="M16,28 C12,38 12,53 15,62 L49,62 C52,53 52,38 48,28 Z" fill="${C.hairS}" stroke="${ink}" stroke-width="2"/>`;
    frontHair = `<path d="M17,29 C16,16 24,11 33,11 C42,11 48,17 47,29 C44,23 38,20 31,21 C27,18 21,22 19,29 Z" fill="${C.hair}" stroke="${ink}" stroke-width="2" stroke-linejoin="round"/>`;
  } else if (agentId === 'miro') {
    frontHair = `<path d="M16,29 C11,25 13,16 20,15 C22,9 32,8 37,12 C45,11 51,19 47,28 C43,22 36,20 29,21 C23,21 19,24 16,29 Z" fill="${C.hair}" stroke="${ink}" stroke-width="2.1" stroke-linejoin="round"/>`;
  } else if (agentId === 'zoe') {
    backHair = `
      <circle cx="19" cy="14" r="6.5" fill="${C.hairS}" stroke="${ink}" stroke-width="2"/>
      <circle cx="45" cy="14" r="6.5" fill="${C.hair}" stroke="${ink}" stroke-width="2"/>
    `;
    frontHair = `<path d="M18,28 C18,15 25,12 32,12 C39,12 46,15 46,28 C43,22 37,20 32,23 C27,20 21,22 18,28 Z" fill="${C.hair}" stroke="${ink}" stroke-width="2"/>`;
  } else if (agentId === 'kai') {
    frontHair = `<path d="M18,24 L22,28 L27,22 L32,27 L38,22 L43,27 L46,24 Z" fill="${C.hair}" stroke="${ink}" stroke-width="1.8"/>`;
    headwear = `
      <path d="M17,23 C17,10 47,10 47,23 Z" fill="${C.beanie}" stroke="${ink}" stroke-width="2"/>
      <rect x="15.5" y="19.5" width="33" height="5.5" rx="2.5" fill="${C.beanie}" stroke="${ink}" stroke-width="2"/>
      <line x1="24" y1="19.5" x2="24" y2="25" stroke="${ink}" stroke-width="1.2" opacity="0.45"/>
      <line x1="32" y1="19.5" x2="32" y2="25" stroke="${ink}" stroke-width="1.2" opacity="0.45"/>
      <line x1="40" y1="19.5" x2="40" y2="25" stroke="${ink}" stroke-width="1.2" opacity="0.45"/>
    `;
  } else if (agentId === 'leo') {
    frontHair = `<path d="M18,27 C17,13 24,10 33,10 C42,10 47,14 46,27 C43,19 37,17 31,17 C25,17 20,20 18,27 Z" fill="${C.hair}" stroke="${ink}" stroke-width="2"/>`;
  }

  if (C.beret) {
    headwear += `<path d="M15,20 C18,9 46,10 48,20 Z" fill="${C.beret}" stroke="${ink}" stroke-width="1.9"/>`;
  }

  if (agentId === 'leo') {
    collarDetails = `
      <polygon points="27,47 37,47 32,59" fill="${C.inner}" stroke="${ink}" stroke-width="1.5"/>
      <polyline points="23,48 32,59 41,48" fill="none" stroke="${ink}" stroke-width="1.6" stroke-linejoin="round"/>
    `;
  } else {
    collarDetails = `
      <polygon points="26.5,47 37.5,47 32,55" fill="${C.inner}" stroke="${ink}" stroke-width="1.5" stroke-linejoin="round"/>
      <line x1="28.5" y1="51" x2="28.5" y2="59" stroke="${ink}" stroke-width="1.3" stroke-linecap="round"/>
      <line x1="35.5" y1="51" x2="35.5" y2="59" stroke="${ink}" stroke-width="1.3" stroke-linecap="round"/>
    `;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64">
  <defs>
    <linearGradient id="bg_${agentId}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${C.bgTop}"/>
      <stop offset="100%" stop-color="${C.bgBot}"/>
    </linearGradient>
  </defs>
  <rect x="0" y="0" width="64" height="64" fill="url(#bg_${agentId})"/>
  <circle cx="32" cy="30" r="24" fill="${C.accent}" opacity="${paletteName === 'cyber' ? '0.18' : '0.10'}"/>
  <g transform="translate(32, 34) scale(1.12) translate(-32, -33)">
    ${backHair}
    <path d="M8,66 C9.5,51 19.5,47 32,47 C44.5,47 54.5,51 56,66 Z" fill="${C.top}" stroke="${ink}" stroke-width="2.1"/>
    ${collarDetails}
    <rect x="27.5" y="40" width="9" height="9.5" rx="3" fill="${C.skinS}" stroke="${ink}" stroke-width="1.8"/>
    <circle cx="17.5" cy="31" r="3.4" fill="${C.skinS}" stroke="${ink}" stroke-width="1.8"/>
    <circle cx="46.5" cy="31" r="3.4" fill="${C.skinS}" stroke="${ink}" stroke-width="1.8"/>
    <path d="M18.5,25 C18.5,14.5 45.5,14.5 45.5,25 C45.5,36.5 40,43 32,43 C24,43 18.5,36.5 18.5,25 Z" fill="${C.skin}" stroke="${ink}" stroke-width="2.1"/>
    ${
      C.beard
        ? `<path d="M19.5,33 C20.5,41.5 43.5,41.5 44.5,33 C41.5,36.8 37,37.8 32,37.8 C27,37.8 22.5,36.8 19.5,33 Z" fill="${C.hair}" opacity="0.88"/>
           <path d="M28.5,35.5 Q32,34 35.5,35.5" fill="none" stroke="${C.hair}" stroke-width="1.8" stroke-linecap="round"/>`
        : ''
    }
    ${
      C.visor
        ? `<rect x="20.5" y="26" width="23" height="7.5" rx="3" fill="#161329" stroke="${ink}" stroke-width="1.8"/>
           <line x1="24" y1="29.8" x2="40" y2="29.8" stroke="#ec4899" stroke-width="1.6" stroke-linecap="round"/>`
        : `<path d="M24,26.2 Q26.8,24.6 29.2,26.2" fill="none" stroke="${ink}" stroke-width="1.4" stroke-linecap="round"/>
           <path d="M34.8,26.2 Q37.2,24.6 40,26.2" fill="none" stroke="${ink}" stroke-width="1.4" stroke-linecap="round"/>
           <ellipse cx="26.8" cy="29.8" rx="1.7" ry="2.2" fill="${ink}"/>
           <ellipse cx="37.2" cy="29.8" rx="1.7" ry="2.2" fill="${ink}"/>
           <circle cx="26.2" cy="29" r="0.65" fill="#ffffff"/>
           <circle cx="36.6" cy="29" r="0.65" fill="#ffffff"/>
           <path d="M32,29.5 L31.2,32.5 L32.8,32.8" fill="none" stroke="${C.skinS}" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>
           ${!C.beard ? `<path d="M29.2,36.2 Q32,38.2 34.8,36.2" fill="none" stroke="${ink}" stroke-width="1.5" stroke-linecap="round"/>` : ''}`
    }
    ${
      C.glasses
        ? `<circle cx="26.6" cy="29.8" r="4.4" fill="rgba(255,255,255,0.18)" stroke="${C.glasses}" stroke-width="1.6"/>
           <circle cx="37.4" cy="29.8" r="4.4" fill="rgba(255,255,255,0.18)" stroke="${C.glasses}" stroke-width="1.6"/>
           <line x1="31" y1="29.8" x2="33" y2="29.8" stroke="${C.glasses}" stroke-width="1.6"/>`
        : ''
    }
    ${
      C.scouter
        ? `<rect x="33.5" y="26.5" width="9" height="6.5" rx="1.8" fill="rgba(34,211,238,0.42)" stroke="#22d3ee" stroke-width="1.5"/>`
        : ''
    }
    ${frontHair}
    ${headwear}
    ${
      C.headphones
        ? `<rect x="14.5" y="26.5" width="4.2" height="8.5" rx="2" fill="${C.headphones}" stroke="${ink}" stroke-width="1.6"/>
           <rect x="45.3" y="26.5" width="4.2" height="8.5" rx="2" fill="${C.headphones}" stroke="${ink}" stroke-width="1.6"/>`
        : ''
    }
  </g>
</svg>
`;
}

async function main() {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 512, height: 512 },
      deviceScaleFactor: 1,
    });

    for (const { folder, agentId } of BOT_TARGETS) {
      const outDir = path.join(REPO_ROOT, 'docs', 'factory', 'bots', folder);
      await fs.mkdir(outDir, { recursive: true });

      const svg = renderBotAvatarSvg(agentId, themeName, 512);
      const svgPath = path.join(outDir, 'avatar.svg');
      const pngPath = path.join(outDir, 'avatar.png');

      await fs.writeFile(svgPath, svg, 'utf8');
      await page.setContent(
        `<!doctype html><html><body style="margin:0;padding:0;overflow:hidden;background:transparent">${svg}</body></html>`,
      );
      await page.screenshot({ path: pngPath, type: 'png' });
      const stat = await fs.stat(pngPath);
      console.log(`Generated ${folder}/avatar.png (512x512, ${stat.size} bytes, theme=${themeName})`);
    }
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
