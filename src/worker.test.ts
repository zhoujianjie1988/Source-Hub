import { assert, describe, mockHost, mountWorker, test } from 'orca/testing';
import * as worker from './worker.ts';
import {
  createDirtyAuditDir,
  createLeakGlobalSkillsDir,
  createTempDir,
  removeTempDir,
  setupSeededStore,
  setupZeroOverwriteFixture
} from '../tests/worker-fixture.mjs';

describe('Source-Hub Orca Worker', () => {
  test('cold-start zero-overwrite preserves customized POLICY.md and sources/*.md', async () => {
    const dir = createTempDir();
    try {
      const check = setupZeroOverwriteFixture(dir);
      assert.equal(check.policyAfter, check.customPolicy);
      assert.equal(check.cardAfter, check.customCard);

      const host = mockHost({
        settings: { sourcesDir: dir, botName: '外源管理' }
      });
      const mounted = await mountWorker(worker, { host });
      try {
        const snap = await mounted.request('source.snapshot');
        assert.equal(snap.exists, true);
        assert.equal(snap.cards.length, 1);
        assert.equal(snap.cards[0].slug, 'custom-source');
      } finally {
        await mounted.deactivate();
      }
    } finally {
      removeTempDir(dir);
    }
  });

  test('handles snapshot, get, route, blueprints, settingsStatus, history, diff, and refresh', async () => {
    const dir = createTempDir();
    try {
      setupSeededStore(dir);
      const host = mockHost({
        settings: { sourcesDir: dir, botName: '外源管理' }
      });
      const mounted = await mountWorker(worker, { host });
      try {
        const settingsStatus = await mounted.request('source.settingsStatus');
        assert.equal(settingsStatus.botName, '外源管理');
        assert.equal(settingsStatus.readOnlyDashboard, true);
        assert.equal(settingsStatus.exists, true);

        const snap = await mounted.request('source.snapshot');
        assert.equal(snap.cards.length, 6);
        assert.equal(snap.blueprintCount, 6);

        const card = await mounted.request('source.get', { idOrSlug: 'SRC-003' });
        assert.ok(card);
        assert.equal(card.slug, 'deepxiv');

        const routed = await mounted.request('source.route', {
          demand: '需要检索小红书口碑评论与笔记'
        });
        assert.equal(routed.recommendation.primary?.slug, 'xiaohongshu-cli');

        const blueprints = await mounted.request('source.blueprints', { slug: 'zhihu-cli' });
        assert.equal(blueprints.count, 6);
        assert.equal(blueprints.selected?.slug, 'zhihu-cli');

        const history = await mounted.request('source.history', { limit: 5 });
        assert.equal(history.available, true);
        assert.ok(history.commits.length >= 1);

        const diff = await mounted.request('source.diff', { hash: history.commits[0].hash });
        assert.equal(diff.ok, true);
        assert.match(diff.diff, /POLICY\.md/);

        const refreshResult = await mounted.command('sourceHub.refresh');
        assert.match(String(refreshResult), /Source-Hub 已刷新/);
        assert.ok(mounted.posts.some((p) => p.event === 'source.updated'));
      } finally {
        await mounted.deactivate();
      }
    } finally {
      removeTempDir(dir);
    }
  });

  test('health detects global skill leaks and audit catches synthetic leaks cleanly', async () => {
    const dir = createTempDir();
    try {
      setupSeededStore(dir);
      const leakGlobalDir = createLeakGlobalSkillsDir(dir);
      const dirtyDir = createDirtyAuditDir(dir);

      const host = mockHost({
        settings: { sourcesDir: dir, botName: '外源管理' }
      });
      const mounted = await mountWorker(worker, { host });
      try {
        const health = await mounted.request('source.health', {
          globalSkillDirs: [leakGlobalDir]
        });
        assert.equal(health.isolation.ok, false);
        assert.equal(health.isolation.leaks.length, 1);
        assert.equal(health.isolation.leaks[0].entry, 'xiaohongshu-cli');

        const cleanAudit = await mounted.request('source.audit', { targetDir: dir + '/sources' });
        assert.equal(cleanAudit.ok, true);
        assert.equal(cleanAudit.errors.length, 0);

        const dirtyAudit = await mounted.request('source.audit', { targetDir: dirtyDir });
        assert.equal(dirtyAudit.ok, false);
        assert.ok(dirtyAudit.errors.length >= 2);
      } finally {
        await mounted.deactivate();
      }
    } finally {
      removeTempDir(dir);
    }
  });
});
