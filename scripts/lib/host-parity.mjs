import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { REPO_ROOT, makeIssue, sha256Hex } from './factory-check-support.mjs';

const HOST_BOT_ROSTER = [
  { roleKey: 'ara-orchestrator', botName: 'NAS Orchestrator (Ara)' },
  { roleKey: 'miro-strategist', botName: 'NAS Strategist (Miro)' },
  { roleKey: 'zoe-creator', botName: 'NAS Creator (Zoe)' },
  { roleKey: 'kai-builder', botName: 'NAS Builder (Kai)' },
  { roleKey: 'leo-auditor', botName: 'NAS Auditor (Leo)' },
];

const MANAGED_SKILL_NAMES = ['nas-factory-protocol', 'audit-checks'];

function collectSkillFilesMap(rootDir) {
  const map = new Map();
  if (!fs.existsSync(rootDir)) return map;

  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const abs = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(abs);
      } else if (entry.isFile()) {
        const rel = path.relative(rootDir, abs).split(path.sep).join('/');
        const buf = fs.readFileSync(abs);
        map.set(rel, { bytes: buf.length, sha256: sha256Hex(buf) });
      }
    }
  }

  walk(rootDir);
  return map;
}

/**
 * Checks read-only parity of host `SOUL.md` charters and managed skills under `<homeDir>/.orca/bots`.
 * @param {{ repoRoot?: string; homeDir?: string }} [options]
 */
export function checkHostParity({
  repoRoot = REPO_ROOT,
  homeDir = os.homedir(),
} = {}) {
  const errors = [];
  const botsRoot = path.join(homeDir, '.orca/bots');
  if (!fs.existsSync(botsRoot)) {
    errors.push(
      makeIssue(
        botsRoot,
        1,
        'botsRoot',
        'host-bots-dir-missing',
        `Missing Orca bots directory at ${botsRoot}. Run: bash scripts/sync-nas-bots.sh`,
      ),
    );
    return { ok: false, errors, checkedBots: 0 };
  }

  const homesByName = new Map();
  for (const entry of fs.readdirSync(botsRoot, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const botDir = path.join(botsRoot, entry.name);
    const botJsonPath = path.join(botDir, 'bot.json');
    if (!fs.existsSync(botJsonPath)) continue;
    try {
      const meta = JSON.parse(fs.readFileSync(botJsonPath, 'utf8'));
      if (typeof meta?.name === 'string' && meta.name.trim()) {
        const list = homesByName.get(meta.name) ?? [];
        list.push(botDir);
        homesByName.set(meta.name, list);
      }
    } catch (err) {
      errors.push(
        makeIssue(botJsonPath, 1, 'bot.json', 'host-bot-json-invalid', `Invalid bot.json: ${err.message}`),
      );
    }
  }

  let checkedBots = 0;

  for (const { roleKey, botName } of HOST_BOT_ROSTER) {
    const matchedHomes = homesByName.get(botName) ?? [];
    if (matchedHomes.length === 0) {
      errors.push(
        makeIssue(
          botsRoot,
          1,
          botName,
          'host-bot-home-missing',
          `No bot.json home matched "${botName}" under ${botsRoot}. Run: bash scripts/sync-nas-bots.sh`,
        ),
      );
      continue;
    }
    if (matchedHomes.length > 1) {
      errors.push(
        makeIssue(
          botsRoot,
          1,
          botName,
          'host-bot-home-duplicate',
          `Duplicate bot.json homes matched "${botName}": ${matchedHomes.join(', ')}`,
        ),
      );
      continue;
    }

    const botHome = matchedHomes[0];
    checkedBots += 1;

    const repoSoulPath = path.join(repoRoot, 'docs/factory/bots', roleKey, 'SOUL.md');
    const hostSoulPath = path.join(botHome, 'SOUL.md');
    if (!fs.existsSync(hostSoulPath)) {
      errors.push(
        makeIssue(
          hostSoulPath,
          1,
          'SOUL.md',
          'host-soul-missing',
          `Missing host SOUL.md for "${botName}". Run: bash scripts/sync-nas-bots.sh`,
        ),
      );
    } else {
      const repoSha = sha256Hex(fs.readFileSync(repoSoulPath));
      const hostSha = sha256Hex(fs.readFileSync(hostSoulPath));
      if (repoSha !== hostSha) {
        errors.push(
          makeIssue(
            hostSoulPath,
            1,
            'SOUL.md',
            'host-soul-drift',
            `SOUL.md drift for "${botName}" (repo ${repoSha.slice(0, 12)} vs host ${hostSha.slice(0, 12)}). Run: bash scripts/sync-nas-bots.sh`,
          ),
        );
      }
    }

    for (const skillName of MANAGED_SKILL_NAMES) {
      const repoSkillDir = path.join(repoRoot, 'docs/factory/skills', skillName);
      const hostSkillDir = path.join(botHome, 'skills', skillName);
      const expectedFiles = collectSkillFilesMap(repoSkillDir);

      if (!fs.existsSync(hostSkillDir)) {
        errors.push(
          makeIssue(
            hostSkillDir,
            1,
            skillName,
            'host-skill-missing',
            `Missing managed skill "${skillName}" for "${botName}". Run: bash scripts/sync-nas-bots.sh`,
          ),
        );
        continue;
      }

      const actualFiles = collectSkillFilesMap(hostSkillDir);
      for (const [relFile, exp] of expectedFiles.entries()) {
        const act = actualFiles.get(relFile);
        if (!act) {
          errors.push(
            makeIssue(
              path.join(hostSkillDir, relFile),
              1,
              skillName,
              'host-skill-file-missing',
              `Missing managed skill file "${skillName}/${relFile}" for "${botName}". Run: bash scripts/sync-nas-bots.sh`,
            ),
          );
        } else if (act.sha256 !== exp.sha256 || act.bytes !== exp.bytes) {
          errors.push(
            makeIssue(
              path.join(hostSkillDir, relFile),
              1,
              skillName,
              'host-skill-file-drift',
              `Byte/SHA-256 drift in "${skillName}/${relFile}" for "${botName}". Run: bash scripts/sync-nas-bots.sh`,
            ),
          );
        }
      }

      for (const relFile of actualFiles.keys()) {
        if (!expectedFiles.has(relFile)) {
          errors.push(
            makeIssue(
              path.join(hostSkillDir, relFile),
              1,
              skillName,
              'host-skill-extra-file',
              `Unexpected extra file "${skillName}/${relFile}" in managed skill folder for "${botName}". Run: bash scripts/sync-nas-bots.sh`,
            ),
          );
        }
      }
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    checkedBots,
  };
}
