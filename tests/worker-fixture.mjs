import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DEFAULT_KIT_DIR, initStoreIfNeeded } from '../src/core/store.mjs';

export function createTempDir(prefix = 'source-hub-worker-test-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

export function removeTempDir(dir) {
  if (dir && fs.existsSync(dir)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

export function setupSeededStore(dir) {
  return initStoreIfNeeded(dir, DEFAULT_KIT_DIR, { seedBlueprints: true });
}

export function setupZeroOverwriteFixture(dir) {
  fs.mkdirSync(path.join(dir, 'sources'), { recursive: true });
  const customPolicy = '# Custom Policy Keep Me\n';
  const customCard = [
    '---',
    'id: SRC-900',
    'slug: custom-source',
    'name: Custom Managed Source',
    'domain: code',
    'adapter: cli',
    'auth: none',
    'ops: read',
    'status: active',
    '---',
    '',
    '# Custom Managed Source',
    '',
    '> [!summary] Preserve this custom card on cold start.',
    ''
  ].join('\n');
  fs.writeFileSync(path.join(dir, 'POLICY.md'), customPolicy, 'utf8');
  fs.writeFileSync(path.join(dir, 'sources', 'custom-source.md'), customCard, 'utf8');
  initStoreIfNeeded(dir, DEFAULT_KIT_DIR, { seedBlueprints: true });
  return {
    policyAfter: fs.readFileSync(path.join(dir, 'POLICY.md'), 'utf8'),
    cardAfter: fs.readFileSync(path.join(dir, 'sources', 'custom-source.md'), 'utf8'),
    customPolicy,
    customCard
  };
}

export function createLeakGlobalSkillsDir(baseDir) {
  const globalDir = path.join(baseDir, 'global-skills');
  fs.mkdirSync(path.join(globalDir, 'source-advisor'), { recursive: true });
  fs.mkdirSync(path.join(globalDir, 'xiaohongshu-cli'), { recursive: true });
  return globalDir;
}

export function createDirtyAuditDir(baseDir) {
  const dirtyDir = path.join(baseDir, 'dirty-audit');
  fs.mkdirSync(dirtyDir, { recursive: true });
  const syntheticHome = '/' + 'Us' + 'ers/demo/private/file.txt';
  const syntheticToken = 'gh' + 'p_' + 'a'.repeat(36);
  fs.writeFileSync(
    path.join(dirtyDir, 'notes.md'),
    `path: ${syntheticHome}\ntoken: ${syntheticToken}\n`,
    'utf8'
  );
  return dirtyDir;
}
