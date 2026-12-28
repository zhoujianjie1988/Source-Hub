#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const SOURCE_SOUL = path.join(REPO_ROOT, 'bot', 'SOUL.md');

function expandHome(p) {
  if (!p) return '';
  if (p === '~') return os.homedir();
  if (p.startsWith('~/') || p.startsWith('~\\')) {
    return path.join(os.homedir(), p.slice(2));
  }
  return p;
}

function parseArgs(argv) {
  const opts = {
    botName: '外源管理',
    botsDir: path.join(os.homedir(), '.orca', 'bots'),
    dryRun: false,
    help: false
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') opts.help = true;
    else if (arg === '--dry-run') opts.dryRun = true;
    else if (arg === '--bot-name' && argv[i + 1]) opts.botName = argv[++i];
    else if (arg === '--bots-dir' && argv[i + 1]) opts.botsDir = expandHome(argv[++i]);
  }
  return opts;
}

function printHelp() {
  console.log(`Source-Hub Bot Setup

Usage:
  node scripts/setup-bot.mjs [options]

Options:
  --bot-name <name>   Target Orca Bot name (default: 外源管理)
  --bots-dir <dir>    Orca bots root directory (default: ~/.orca/bots)
  --dry-run           Preview target path and backup plan without writing
  -h, --help          Show this help message
`);
}

function findMatchingBotDir(botsDir, botName) {
  const directDir = path.join(botsDir, botName);
  if (!fs.existsSync(botsDir)) {
    return { targetDir: directDir, matchedBy: 'new-directory' };
  }
  const entries = fs.readdirSync(botsDir, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const candidate = path.join(botsDir, entry.name);
    if (entry.name === botName) {
      return { targetDir: candidate, matchedBy: 'directory-name' };
    }
    for (const metaName of ['bot.json', 'config.json', 'manifest.json']) {
      const metaPath = path.join(candidate, metaName);
      if (!fs.existsSync(metaPath)) continue;
      try {
        const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
        if (meta?.name === botName || meta?.displayName === botName || meta?.id === botName) {
          return { targetDir: candidate, matchedBy: `${metaName}:name` };
        }
      } catch {
        // ignore invalid json
      }
    }
  }
  return { targetDir: directDir, matchedBy: 'new-directory' };
}

export function runSetupBot(argv = process.argv.slice(2)) {
  const opts = parseArgs(argv);
  if (opts.help) {
    printHelp();
    return { ok: true, help: true };
  }
  if (!fs.existsSync(SOURCE_SOUL)) {
    throw new Error(`Missing template file: ${SOURCE_SOUL}`);
  }

  const { targetDir, matchedBy } = findMatchingBotDir(opts.botsDir, opts.botName);
  const targetSoul = path.join(targetDir, 'SOUL.md');
  const exists = fs.existsSync(targetSoul);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupPath = exists ? path.join(targetDir, `SOUL.md.${stamp}.bak`) : null;

  const plan = {
    ok: true,
    dryRun: opts.dryRun,
    botName: opts.botName,
    matchedBy,
    sourceTemplate: 'bot/SOUL.md',
    targetSoul,
    willBackupExisting: exists,
    backupPath
  };

  if (opts.dryRun) {
    console.log(JSON.stringify(plan, null, 2));
    return plan;
  }

  fs.mkdirSync(targetDir, { recursive: true });
  if (exists && backupPath) {
    fs.copyFileSync(targetSoul, backupPath);
  }
  fs.copyFileSync(SOURCE_SOUL, targetSoul);
  console.log(JSON.stringify(plan, null, 2));
  return plan;
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  try {
    runSetupBot();
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  }
}
