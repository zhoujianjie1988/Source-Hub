import type { Disposable, OrcaWorkerApi } from 'orca/worker';
import './protocol.ts';
import type {
  AuditReport,
  BlueprintsResponse,
  GitDiffResult,
  GitHistory,
  HealthReport,
  RouteResult,
  SendToBotResult,
  SettingsStatus,
  SourceCard,
  SourceSnapshot
} from './protocol.ts';
import {
  collapseHome,
  DEFAULT_KIT_DIR,
  getBlueprint,
  getCommitDiff,
  getHistory,
  getSnapshot,
  getSource,
  listBlueprints,
  listSources,
  resolveSourcesDir,
  sendToSourceBot
} from './core/store.mjs';
import { routeDemand } from './core/router.mjs';
import { checkHealth } from './core/health.mjs';
import { runPrivacyAudit } from './core/audit.mjs';
import { watchSourcesDir } from './core/watch.mjs';

let disposables: Disposable[] = [];
let stopWatcher: (() => void) | null = null;
let currentOrca: OrcaWorkerApi | null = null;

async function readPluginSettings(orca: OrcaWorkerApi): Promise<{ sourcesDir: string; botName: string }> {
  try {
    const raw = await orca.settings.get();
    const sourcesDir = typeof raw?.sourcesDir === 'string' ? raw.sourcesDir.trim() : '';
    const botName =
      typeof raw?.botName === 'string' && raw.botName.trim() ? raw.botName.trim() : '外源管理';
    return { sourcesDir, botName };
  } catch {
    return { sourcesDir: '', botName: '外源管理' };
  }
}

async function resolveDirForRequest(orca: OrcaWorkerApi, explicitDir?: string): Promise<string> {
  if (typeof explicitDir === 'string' && explicitDir.trim()) {
    return resolveSourcesDir(explicitDir);
  }
  const settings = await readPluginSettings(orca);
  return resolveSourcesDir(settings.sourcesDir || undefined);
}

async function updateStatusBar(orca: OrcaWorkerApi, dir?: string): Promise<SourceSnapshot> {
  const targetDir = await resolveDirForRequest(orca, dir);
  const snapshot = getSnapshot(targetDir, DEFAULT_KIT_DIR) as SourceSnapshot;
  const activeCount = snapshot.cards.filter((c) => c.status === 'active').length;
  const totalCount = snapshot.cards.length;
  const text = snapshot.exists ? `Sources: ${activeCount} active` : 'Sources: 未初始化';
  const tone = !snapshot.exists ? 'warning' : activeCount > 0 ? 'success' : 'neutral';
  const tooltip = snapshot.exists
    ? `外源库 ${snapshot.sourcesDir}：活跃 ${activeCount} / 总计 ${totalCount} / 蓝图 ${snapshot.blueprintCount}`
    : `外源库 ${snapshot.sourcesDir} 尚未初始化（只读看板不会自动覆写）`;

  if (orca.host.has('statusBar.update')) {
    try {
      await orca.host.call('statusBar.update', {
        id: 'source-summary',
        text,
        tone,
        tooltip
      });
    } catch {
      // ignore if desktop status bar is unavailable
    }
  }
  return snapshot;
}

function setupWatcher(orca: OrcaWorkerApi, dir: string): void {
  if (stopWatcher) {
    stopWatcher();
    stopWatcher = null;
  }
  stopWatcher = watchSourcesDir(dir, () => {
    void updateStatusBar(orca, dir).then((snap) => {
      orca.panels.post('source.updated', {
        sourcesDir: snap.sourcesDir,
        activeCount: snap.cards.filter((c) => c.status === 'active').length,
        updatedAt: snap.updatedAt
      });
    });
  });
}

export default function activate(orca: OrcaWorkerApi): void {
  deactivate();
  currentOrca = orca;

  disposables.push(
    orca.panels.handle('source.snapshot', async (input) => {
      const dir = await resolveDirForRequest(orca, input?.dir);
      const snap = getSnapshot(dir, DEFAULT_KIT_DIR) as SourceSnapshot;
      return snap;
    })
  );

  disposables.push(
    orca.panels.handle('source.get', async (input) => {
      const dir = await resolveDirForRequest(orca, input?.dir);
      const card = getSource(dir, input?.idOrSlug) as SourceCard | null;
      return card;
    })
  );

  disposables.push(
    orca.panels.handle('source.route', async (input) => {
      const dir = await resolveDirForRequest(orca, input?.dir);
      const sources = listSources(dir, { includeArchived: false });
      const blueprints = listBlueprints(DEFAULT_KIT_DIR);
      return routeDemand(input?.demand || '', { sources, blueprints }) as RouteResult;
    })
  );

  disposables.push(
    orca.panels.handle('source.health', async (input) => {
      const dir = await resolveDirForRequest(orca, input?.dir);
      return checkHealth(dir, {
        probeVersion: Boolean(input?.probeVersion),
        globalSkillDirs: input?.globalSkillDirs,
        credPathOverrides: input?.credPathOverrides
      }) as HealthReport;
    })
  );

  disposables.push(
    orca.panels.handle('source.audit', async (input) => {
      const dir = await resolveDirForRequest(orca, input?.targetDir);
      return runPrivacyAudit(dir) as AuditReport;
    })
  );

  disposables.push(
    orca.panels.handle('source.blueprints', async (input) => {
      const blueprints = listBlueprints(DEFAULT_KIT_DIR) as SourceCard[];
      const selected = input?.slug ? (getBlueprint(DEFAULT_KIT_DIR, input.slug) as SourceCard | null) : null;
      const res: BlueprintsResponse = {
        count: blueprints.length,
        blueprints,
        selected
      };
      return res;
    })
  );

  disposables.push(
    orca.panels.handle('source.history', async (input) => {
      const dir = await resolveDirForRequest(orca, input?.dir);
      return getHistory(dir, input?.limit ?? 15) as GitHistory;
    })
  );

  disposables.push(
    orca.panels.handle('source.diff', async (input) => {
      const dir = await resolveDirForRequest(orca, input?.dir);
      return getCommitDiff(dir, input?.hash || 'HEAD') as GitDiffResult;
    })
  );

  disposables.push(
    orca.panels.handle('source.sendToBot', async (input) => {
      const settings = await readPluginSettings(orca);
      const dir = await resolveDirForRequest(orca, input?.dir);
      const botName = input?.botName?.trim() || settings.botName;
      return sendToSourceBot({
        botName,
        message: input?.message || '',
        sourcesDir: dir
      }) as SendToBotResult;
    })
  );

  disposables.push(
    orca.panels.handle('source.settingsStatus', async (input) => {
      const settings = await readPluginSettings(orca);
      const dir = await resolveDirForRequest(orca, input?.dir);
      const snap = getSnapshot(dir, DEFAULT_KIT_DIR) as SourceSnapshot;
      const status: SettingsStatus = {
        sourcesDir: collapseHome(dir),
        configuredSourcesDir: settings.sourcesDir,
        botName: settings.botName,
        exists: snap.exists,
        readOnlyDashboard: true
      };
      return status;
    })
  );

  disposables.push(
    orca.commands.register('sourceHub.refresh', async () => {
      const snap = await updateStatusBar(orca);
      const activeCount = snap.cards.filter((c) => c.status === 'active').length;
      orca.panels.post('source.updated', {
        sourcesDir: snap.sourcesDir,
        activeCount,
        updatedAt: snap.updatedAt
      });
      return `Source-Hub 已刷新：活跃源 ${activeCount} / 总计 ${snap.cards.length}（${snap.sourcesDir}）`;
    })
  );

  disposables.push(
    orca.settings.onDidChange(() => {
      void resolveDirForRequest(orca).then((dir) => {
        setupWatcher(orca, dir);
        return updateStatusBar(orca, dir);
      });
    })
  );

  void resolveDirForRequest(orca).then((dir) => {
    if (currentOrca !== orca) return;
    setupWatcher(orca, dir);
    return updateStatusBar(orca, dir);
  });

  orca.log('Source-Hub worker activated (read-only dashboard mode).');
}

export function deactivate(): void {
  if (stopWatcher) {
    stopWatcher();
    stopWatcher = null;
  }
  for (const d of disposables) {
    try {
      d.dispose();
    } catch {
      // ignore dispose errors
    }
  }
  disposables = [];
  currentOrca = null;
}
