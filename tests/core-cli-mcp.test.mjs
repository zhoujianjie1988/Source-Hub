import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import {
  DEFAULT_KIT_DIR,
  getBlueprint,
  getCommitDiff,
  getHistory,
  getSnapshot,
  getSource,
  initStoreIfNeeded,
  listBlueprints,
  listSources,
  parseFrontmatter,
  rebuildIndex,
  sendToSourceBot,
  serializeFrontmatter
} from '../src/core/store.mjs';
import { routeDemand } from '../src/core/router.mjs';
import { checkHealth } from '../src/core/health.mjs';
import { runPrivacyAudit } from '../src/core/audit.mjs';
import { renderSourceCard } from '../src/core/renderer.mjs';
import { runSetupBot } from '../scripts/setup-bot.mjs';
import { runInstallAdvisorSkill } from '../scripts/install-advisor-skill.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const CLI_PATH = path.join(REPO_ROOT, 'bin', 'source-hub.mjs');
const MCP_PATH = path.join(REPO_ROOT, 'mcp', 'server.mjs');

function makeTmp(prefix = 'source-hub-test-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test('store: zero-overwrite cold start preserves customized POLICY.md and sources/*.md', () => {
  const dir = makeTmp();
  try {
    fs.mkdirSync(path.join(dir, 'sources'), { recursive: true });
    const customPolicy = '# My Custom Policy\nDo not overwrite.\n';
    const customCard = [
      '---',
      'id: SRC-777',
      'slug: my-custom',
      'name: My Custom Source',
      'domain: academic',
      'adapter: cli',
      'auth: none',
      'ops: read',
      'status: active',
      '---',
      '',
      '# My Custom Source',
      '',
      '> [!summary] Custom summary preserved.',
      ''
    ].join('\n');
    fs.writeFileSync(path.join(dir, 'POLICY.md'), customPolicy, 'utf8');
    fs.writeFileSync(path.join(dir, 'sources', 'my-custom.md'), customCard, 'utf8');

    const res = initStoreIfNeeded(dir, DEFAULT_KIT_DIR, { seedBlueprints: true });
    assert.equal(res.seededBlueprints, 0);
    assert.equal(fs.readFileSync(path.join(dir, 'POLICY.md'), 'utf8'), customPolicy);
    assert.equal(fs.readFileSync(path.join(dir, 'sources', 'my-custom.md'), 'utf8'), customCard);
    assert.ok(fs.existsSync(path.join(dir, 'INDEX.md')));
    assert.ok(fs.existsSync(path.join(dir, '.git')));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('store: frontmatter round-trip, 4D filtering, rebuildIndex, blueprints, git history & diff, inbox fallback', () => {
  const dir = makeTmp();
  try {
    const fmObj = {
      id: 'SRC-101',
      slug: 'sample-cli',
      name: 'Sample CLI',
      domain: 'code',
      adapter: 'cli',
      auth: 'oauth-keyring',
      ops: 'read+write-gated',
      status: 'active'
    };
    const serialized = serializeFrontmatter(fmObj, '# Sample CLI\n\n> [!summary] Hello sample.\n');
    const parsed = parseFrontmatter(serialized);
    assert.equal(parsed.data.id, 'SRC-101');
    assert.equal(parsed.data.slug, 'sample-cli');
    assert.equal(parsed.data.ops, 'read+write-gated');

    const bps = listBlueprints(DEFAULT_KIT_DIR);
    assert.equal(bps.length, 6);
    assert.ok(getBlueprint(DEFAULT_KIT_DIR, 'deepxiv'));

    const initRes = initStoreIfNeeded(dir, DEFAULT_KIT_DIR, { seedBlueprints: true });
    assert.equal(initRes.seededBlueprints, 6);
    assert.equal(initRes.gitInitialized, true);

    const videoSources = listSources(dir, { domain: 'video' });
    assert.equal(videoSources.length, 2);

    const writeGated = listSources(dir, { ops: 'write-gated' });
    assert.equal(writeGated.length, 3);

    const searchDeep = listSources(dir, { query: 'arXiv' });
    assert.equal(searchDeep.length, 1);
    assert.equal(searchDeep[0].slug, 'deepxiv');

    const one = getSource(dir, 'SRC-003');
    assert.equal(one?.slug, 'deepxiv');
    assert.ok(one.boundaries.available.length >= 2);
    assert.ok(one.boundaries.pitfalls.length >= 2);

    const idxRes = rebuildIndex(dir);
    assert.equal(idxRes.count, 6);
    const idxContent = fs.readFileSync(path.join(dir, 'INDEX.md'), 'utf8');
    assert.match(idxContent, /douyin-open-cli/);
    assert.match(idxContent, /bilibili-cli/);

    const hist = getHistory(dir, 10);
    assert.equal(hist.available, true);
    assert.ok(hist.commits.length >= 1);

    const diff = getCommitDiff(dir, hist.commits[0].hash);
    assert.equal(diff.ok, true);
    assert.match(diff.diff, /POLICY\.md/);

    const badDiff = getCommitDiff(dir, '--exec=evil');
    assert.equal(badDiff.ok, false);

    const snap = getSnapshot(dir, DEFAULT_KIT_DIR);
    assert.equal(snap.cards.length, 6);
    assert.equal(snap.blueprintCount, 6);

    const botRes = sendToSourceBot({
      botName: '外源管理',
      message: '测试新源接入提案',
      sourcesDir: dir,
      orcaBin: '/nonexistent-orca-cli-for-test'
    });
    assert.equal(botRes.delivered, true);
    assert.equal(botRes.mode, 'inbox_fallback');
    assert.ok(fs.existsSync(botRes.resolvedInboxPath));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('router: evaluates active sources, flags blindspots, suggests web search, recommends blueprints', () => {
  const blueprints = listBlueprints(DEFAULT_KIT_DIR);

  const r1 = routeDemand('查找最新 arXiv LLM Agent 论文并读取方法章节', {
    sources: blueprints,
    blueprints
  });
  assert.equal(r1.webSearchSufficient, false);
  assert.equal(r1.recommendation.primary?.slug, 'deepxiv');
  assert.equal(r1.recommendation.primary?.grade, '✅ 直接可用');

  const r2 = routeDemand('帮我全站搜索抖音达人视频和他人收藏', {
    sources: blueprints,
    blueprints
  });
  const dyEval = r2.existingEvaluation.find((e) => e.slug === 'douyin-open-cli');
  assert.equal(dyEval?.grade, '⚠️ 可用但有盲区');
  assert.ok(dyEval.caveats.some((c) => c.includes('28001007')));

  const r3 = routeDemand('今天天气怎么样', { sources: blueprints, blueprints });
  assert.equal(r3.webSearchSufficient, true);
  assert.equal(r3.recommendation.primary?.kind, 'web_search');

  const r4 = routeDemand('查询 GitHub 开源仓库的 Issues 与 PR 记录', {
    sources: [],
    blueprints
  });
  assert.equal(r4.recommendation.primary?.kind, 'blueprint');
  assert.equal(r4.recommendation.primary?.slug, 'github-cli');
});

test('health: detects global skill leak while allowing source-advisor, checks 0600 cred mode without reading contents, skips unsafe status probes', () => {
  const root = makeTmp();
  try {
    const storeDir = path.join(root, 'store');
    initStoreIfNeeded(storeDir, DEFAULT_KIT_DIR, { seedBlueprints: true });

    const globalClean = path.join(root, 'global-clean');
    fs.mkdirSync(path.join(globalClean, 'source-advisor'), { recursive: true });

    const globalLeaky = path.join(root, 'global-leaky');
    fs.mkdirSync(path.join(globalLeaky, 'source-advisor'), { recursive: true });
    fs.mkdirSync(path.join(globalLeaky, 'xiaohongshu-cli'), { recursive: true });

    const credFile = path.join(root, 'mock-xhs-cred.txt');
    const sentinel = 'DO_NOT_READ_SECRET_SENTINEL';
    fs.writeFileSync(credFile, sentinel, 'utf8');
    fs.chmodSync(credFile, 0o644);

    const missingBiliCred = path.join(root, 'nonexistent-bili.json');

    const reportClean = checkHealth(storeDir, {
      globalSkillDirs: [globalClean],
      probeVersion: true,
      credPathOverrides: {
        'xiaohongshu-cli': credFile,
        'bilibili-cli': missingBiliCred
      }
    });
    assert.equal(reportClean.isolation.ok, true);
    assert.equal(reportClean.isolation.leaks.length, 0);

    const xhsItem = reportClean.items.find((i) => i.slug === 'xiaohongshu-cli');
    assert.equal(xhsItem?.credential.exists, true);
    assert.equal(xhsItem?.credential.modeOk, false);
    assert.ok(!JSON.stringify(reportClean).includes(sentinel));

    const biliItem = reportClean.items.find((i) => i.slug === 'bilibili-cli');
    assert.equal(biliItem?.credential.exists, false);
    assert.equal(biliItem?.versionProbe.skipped, true);
    assert.equal(biliItem?.versionProbe.reason, 'credential_missing_skip_keychain_trap');

    const reportLeaky = checkHealth(storeDir, {
      globalSkillDirs: [globalLeaky]
    });
    assert.equal(reportLeaky.isolation.ok, false);
    assert.equal(reportLeaky.isolation.leaks.length, 1);
    assert.equal(reportLeaky.isolation.leaks[0].entry, 'xiaohongshu-cli');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('audit: repository passes with 0 errors and dynamically synthesized leak fixtures are caught', () => {
  const repoReport = runPrivacyAudit(REPO_ROOT);
  assert.equal(repoReport.ok, true, `Unexpected audit errors: ${JSON.stringify(repoReport.errors)}`);
  assert.equal(repoReport.errors.length, 0);

  const dirtyDir = makeTmp('source-hub-dirty-');
  try {
    const homeLeak = '/' + 'Us' + 'ers/alice/secrets.txt';
    const winLeak = 'C:\\' + 'Users\\alice\\token.txt';
    const ghTok = 'gh' + 'p_' + 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8';
    const awsKey = 'AK' + 'IA0123456789ABCDEF';
    const privKey = '-----BEG' + 'IN RSA PRI' + 'VATE KEY-----';
    const sessCookie = 'SESS' + 'DATA=deadbeef12345678';

    fs.writeFileSync(
      path.join(dirtyDir, 'leak.md'),
      [homeLeak, winLeak, ghTok, awsKey, privKey, sessCookie].join('\n'),
      'utf8'
    );
    fs.writeFileSync(path.join(dirtyDir, 'cookies.json'), '{}', 'utf8');

    const dirtyReport = runPrivacyAudit(dirtyDir);
    assert.equal(dirtyReport.ok, false);
    const rules = new Set(dirtyReport.errors.map((e) => e.rule));
    assert.ok(rules.has('hardcoded-home-path'));
    assert.ok(rules.has('github-token'));
    assert.ok(rules.has('aws-access-key'));
    assert.ok(rules.has('private-key-block'));
    assert.ok(rules.has('cookie-sessdata'));
    assert.ok(rules.has('sensitive-filename'));
  } finally {
    fs.rmSync(dirtyDir, { recursive: true, force: true });
  }
});

test('renderer: all 5 modes render escaped safe HTML with zero scripts or CDNs', () => {
  const xss = '<script>alert("xss")</script>';
  const modes = [
    { mode: 'index', data: { cards: [{ id: 'SRC-1', name: xss, slug: 's1', domain: 'code', adapter: 'cli', auth: 'none', status: 'active', summary: xss }] } },
    { mode: 'detail', data: { id: 'SRC-1', name: xss, slug: 's1', summary: xss, boundaries: { available: [xss], writeGated: [], unsupported: [], pitfalls: [] } } },
    { mode: 'route', data: { demand: xss, webSearchSufficient: false, existingEvaluation: [], recommendation: { primary: { name: xss, grade: 'ok', rationale: xss }, alternatives: [] }, nextStep: xss } },
    { mode: 'health', data: { summary: { healthy: 1, warn: 0, error: 0 }, isolation: { ok: true, leaks: [] }, items: [] } },
    { mode: 'audit', data: { ok: true, scannedFiles: 3, errors: [], warnings: [] } }
  ];

  for (const spec of modes) {
    const html = renderSourceCard(spec);
    assert.ok(html.includes('<!doctype html>'));
    assert.ok(!html.includes('<script'), `Mode ${spec.mode} must not contain script tags`);
    assert.ok(!html.includes('https://cdn'), `Mode ${spec.mode} must not contain external CDN links`);
    if (spec.mode === 'index' || spec.mode === 'detail' || spec.mode === 'route') {
      assert.ok(html.includes('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;'));
    }
  }
});

test('cli: end-to-end JSON subcommands and audit exit codes', () => {
  const dir = makeTmp('source-hub-cli-');
  const dirty = makeTmp('source-hub-cli-dirty-');
  try {
    const initOut = JSON.parse(
      execFileSync(process.execPath, [CLI_PATH, 'init', dir, '--seed-blueprints', '--json'], {
        encoding: 'utf8'
      })
    );
    assert.equal(initOut.seededBlueprints, 6);

    const listOut = JSON.parse(
      execFileSync(process.execPath, [CLI_PATH, 'list', '--dir', dir, '--domain', 'academic', '--json'], {
        encoding: 'utf8'
      })
    );
    assert.equal(listOut.count, 1);
    assert.equal(listOut.sources[0].slug, 'deepxiv');

    const getOut = JSON.parse(
      execFileSync(process.execPath, [CLI_PATH, 'get', 'SRC-005', '--dir', dir, '--json'], {
        encoding: 'utf8'
      })
    );
    assert.equal(getOut.slug, 'github-cli');

    const routeOut = JSON.parse(
      execFileSync(process.execPath, [CLI_PATH, 'route', '查B站视频字幕和AI总结', '--dir', dir, '--json'], {
        encoding: 'utf8'
      })
    );
    assert.equal(routeOut.recommendation.primary.slug, 'bilibili-cli');

    const bpOut = JSON.parse(
      execFileSync(process.execPath, [CLI_PATH, 'blueprints', '--json'], { encoding: 'utf8' })
    );
    assert.equal(bpOut.count, 6);

    const cleanAuditOut = JSON.parse(
      execFileSync(process.execPath, [CLI_PATH, 'audit', dir, '--json'], { encoding: 'utf8' })
    );
    assert.equal(cleanAuditOut.ok, true);

    fs.writeFileSync(path.join(dirty, 'bad.txt'), 'token=' + 'sk' + '-' + 'x'.repeat(28) + '\n', 'utf8');
    let exitCode = 0;
    try {
      execFileSync(process.execPath, [CLI_PATH, 'audit', dirty, '--json'], {
        encoding: 'utf8',
        stdio: 'pipe'
      });
    } catch (err) {
      exitCode = err.status;
    }
    assert.equal(exitCode, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
    fs.rmSync(dirty, { recursive: true, force: true });
  }
});

async function runMcpSession(framing, messages) {
  return await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [MCP_PATH], {
      stdio: ['pipe', 'pipe', 'pipe']
    });
    const responses = [];
    let outBuf = Buffer.alloc(0);
    let errText = '';

    const expectedResponses = messages.filter((m) => m.id !== undefined).length;
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`MCP timeout (${framing}); got ${responses.length}/${expectedResponses}; stderr=${errText}`));
    }, 8000);

    const tryParse = () => {
      while (outBuf.length > 0) {
        if (framing === 'ndjson') {
          const nl = outBuf.indexOf(0x0a);
          if (nl === -1) return;
          const line = outBuf.subarray(0, nl).toString('utf8').trim();
          outBuf = outBuf.subarray(nl + 1);
          if (line) responses.push(JSON.parse(line));
        } else {
          const sep = outBuf.indexOf('\r\n\r\n');
          if (sep === -1) return;
          const header = outBuf.subarray(0, sep).toString('utf8');
          const m = header.match(/Content-Length:\s*(\d+)/i);
          if (!m) return;
          const len = Number(m[1]);
          if (outBuf.length < sep + 4 + len) return;
          const body = outBuf.subarray(sep + 4, sep + 4 + len).toString('utf8');
          outBuf = outBuf.subarray(sep + 4 + len);
          responses.push(JSON.parse(body));
        }
        if (responses.length >= expectedResponses) {
          clearTimeout(timer);
          child.stdin.end();
          child.kill();
          resolve(responses);
          return;
        }
      }
    };

    child.stdout.on('data', (chunk) => {
      outBuf = Buffer.concat([outBuf, chunk]);
      tryParse();
    });
    child.stderr.on('data', (chunk) => {
      errText += chunk.toString('utf8');
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });

    for (const msg of messages) {
      const json = JSON.stringify(msg);
      if (framing === 'ndjson') {
        child.stdin.write(json + '\n');
      } else {
        child.stdin.write(`Content-Length: ${Buffer.byteLength(json, 'utf8')}\r\n\r\n${json}`);
      }
    }
  });
}

test('mcp: stdio server supports both Content-Length and NDJSON framing with 7 tools', async () => {
  const storeDir = makeTmp('source-hub-mcp-');
  try {
    initStoreIfNeeded(storeDir, DEFAULT_KIT_DIR, { seedBlueprints: true });

    const requests = [
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05' } },
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      { jsonrpc: '2.0', id: 2, method: 'ping' },
      { jsonrpc: '2.0', id: 3, method: 'tools/list' },
      { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'source_list', arguments: { dir: storeDir } } },
      { jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'source_route', arguments: { dir: storeDir, demand: '查询知乎高赞回答' } } },
      { jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'source_audit', arguments: { targetDir: storeDir } } },
      { jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'source_blueprints', arguments: {} } },
      { jsonrpc: '2.0', id: 8, method: 'unknown/method' }
    ];

    for (const framing of ['content-length', 'ndjson']) {
      const res = await runMcpSession(framing, requests);
      assert.equal(res.length, 8);
      assert.equal(res[0].result.serverInfo.name, 'source-hub');
      assert.deepEqual(res[1].result, {});
      assert.equal(res[2].result.tools.length, 7);

      const listPayload = JSON.parse(res[3].result.content[0].text);
      assert.equal(listPayload.count, 6);

      const routePayload = JSON.parse(res[4].result.content[0].text);
      assert.equal(routePayload.recommendation.primary.slug, 'zhihu-cli');

      const auditPayload = JSON.parse(res[5].result.content[0].text);
      assert.equal(auditPayload.ok, true);

      const bpPayload = JSON.parse(res[6].result.content[0].text);
      assert.equal(bpPayload.count, 6);

      assert.equal(res[7].error.code, -32601);
    }
  } finally {
    fs.rmSync(storeDir, { recursive: true, force: true });
  }
});

test('scripts: setup-bot --dry-run and install-advisor-skill --dry-run work safely in isolated tmpdirs', () => {
  const root = makeTmp('source-hub-scripts-');
  try {
    const botsDir = path.join(root, 'bots');
    const existingBot = path.join(botsDir, 'bot-01');
    fs.mkdirSync(existingBot, { recursive: true });
    fs.writeFileSync(path.join(existingBot, 'bot.json'), JSON.stringify({ name: '外源管理' }), 'utf8');
    fs.writeFileSync(path.join(existingBot, 'SOUL.md'), '# Existing SOUL\n', 'utf8');

    const botPlan = runSetupBot(['--bot-name', '外源管理', '--bots-dir', botsDir, '--dry-run']);
    assert.equal(botPlan.ok, true);
    assert.equal(botPlan.dryRun, true);
    assert.equal(botPlan.willBackupExisting, true);
    assert.ok(botPlan.backupPath.endsWith('.bak'));

    const geminiDir = path.join(root, 'gemini-skills');
    const agentsDir = path.join(root, 'agents-skills');
    const skillPlan = runInstallAdvisorSkill([
      '--target',
      'both',
      '--gemini-dir',
      geminiDir,
      '--agents-dir',
      agentsDir,
      '--dry-run'
    ]);
    assert.equal(skillPlan.ok, true);
    assert.equal(skillPlan.actions.length, 2);
    assert.equal(skillPlan.actions[0].status, 'would_create_symlink');

    assert.throws(
      () =>
        runInstallAdvisorSkill([
          '--skill',
          'xiaohongshu-cli',
          '--gemini-dir',
          geminiDir,
          '--dry-run'
        ]),
      /Refused/
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
