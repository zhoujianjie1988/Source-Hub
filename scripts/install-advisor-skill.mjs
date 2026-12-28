#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const ADVISOR_SKILL_SRC = path.join(REPO_ROOT, 'skills', 'source-advisor');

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
    target: 'both',
    skill: 'source-advisor',
    geminiDir: path.join(os.homedir(), '.gemini', 'config', 'skills'),
    agentsDir: path.join(os.homedir(), '.agents', 'skills'),
    dryRun: false,
    force: false,
    help: false
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') opts.help = true;
    else if (arg === '--dry-run') opts.dryRun = true;
    else if (arg === '--force') opts.force = true;
    else if (arg === '--target' && argv[i + 1]) opts.target = argv[++i];
    else if (arg === '--skill' && argv[i + 1]) opts.skill = argv[++i];
    else if (arg === '--gemini-dir' && argv[i + 1]) opts.geminiDir = expandHome(argv[++i]);
    else if (arg === '--agents-dir' && argv[i + 1]) opts.agentsDir = expandHome(argv[++i]);
  }
  return opts;
}

function printHelp() {
  console.log(`Source-Hub Global Advisor Skill Installer

Safely symlinks ONLY skills/source-advisor into global skill directories.
Per-source CLI skills are strictly refused from global installation.

Usage:
  node scripts/install-advisor-skill.mjs [options]

Options:
  --target <gemini|agents|both>  Install target (default: both)
  --gemini-dir <dir>             Override Gemini global skills dir
  --agents-dir <dir>             Override Agents global skills dir
  --dry-run                      Preview symlink actions without modifying disk
  --force                        Replace an existing link/dir at destination
  -h, --help                     Show this help message
`);
}

function resolveTargets(opts) {
  const list = [];
  if (opts.target === 'gemini' || opts.target === 'both') {
    list.push({ name: 'gemini', baseDir: opts.geminiDir, dest: path.join(opts.geminiDir, 'source-advisor') });
  }
  if (opts.target === 'agents' || opts.target === 'both') {
    list.push({ name: 'agents', baseDir: opts.agentsDir, dest: path.join(opts.agentsDir, 'source-advisor') });
  }
  if (list.length === 0) {
    throw new Error(`Invalid --target "${opts.target}". Expected gemini, agents, or both.`);
  }
  return list;
}

export function runInstallAdvisorSkill(argv = process.argv.slice(2)) {
  const opts = parseArgs(argv);
  if (opts.help) {
    printHelp();
    return { ok: true, help: true };
  }
  if (opts.skill !== 'source-advisor') {
    throw new Error(
      `Refused: "${opts.skill}" is not permitted in global skill directories. Only "source-advisor" may be installed globally; per-source CLI skills must remain isolated in ~/.orca/sources/skills/.`
    );
  }
  if (!fs.existsSync(ADVISOR_SKILL_SRC)) {
    throw new Error(`Missing source-advisor skill directory: ${ADVISOR_SKILL_SRC}`);
  }

  const targets = resolveTargets(opts);
  const actions = [];

  for (const t of targets) {
    let existing = null;
    try {
      const lstat = fs.lstatSync(t.dest);
      existing = lstat.isSymbolicLink()
        ? { type: 'symlink', target: fs.readlinkSync(t.dest) }
        : { type: lstat.isDirectory() ? 'directory' : 'file' };
    } catch {
      existing = null;
    }

    if (existing && !opts.force) {
      actions.push({
        target: t.name,
        dest: t.dest,
        status: 'skipped_exists',
        existing,
        note: 'Destination already exists; re-run with --force to replace.'
      });
      continue;
    }

    if (opts.dryRun) {
      actions.push({
        target: t.name,
        dest: t.dest,
        source: ADVISOR_SKILL_SRC,
        status: existing ? 'would_replace_symlink' : 'would_create_symlink'
      });
      continue;
    }

    fs.mkdirSync(t.baseDir, { recursive: true });
    if (existing && opts.force) {
      fs.rmSync(t.dest, { recursive: true, force: true });
    }
    fs.symlinkSync(ADVISOR_SKILL_SRC, t.dest, 'dir');
    actions.push({
      target: t.name,
      dest: t.dest,
      source: ADVISOR_SKILL_SRC,
      status: existing ? 'replaced_symlink' : 'created_symlink'
    });
  }

  const result = {
    ok: true,
    dryRun: opts.dryRun,
    skill: 'source-advisor',
    actions
  };
  console.log(JSON.stringify(result, null, 2));
  return result;
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  try {
    runInstallAdvisorSkill();
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  }
}
