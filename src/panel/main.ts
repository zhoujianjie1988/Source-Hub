import '../protocol.ts';
import type {
  AuditReport,
  BlueprintsResponse,
  GitDiffResult,
  GitHistory,
  HealthReport,
  RouteResult,
  SettingsStatus,
  SourceCard,
  SourceSnapshot
} from '../protocol.ts';

type TabId = 'sources' | 'route' | 'health' | 'blueprints';

interface PanelState {
  tab: TabId;
  loading: boolean;
  error: string;
  toast: string;
  settings: SettingsStatus | null;
  snapshot: SourceSnapshot | null;
  blueprints: BlueprintsResponse | null;
  routeDemandText: string;
  routeResult: RouteResult | null;
  probeVersion: boolean;
  healthReport: HealthReport | null;
  auditReport: AuditReport | null;
  filters: {
    query: string;
    domain: string;
    adapter: string;
    auth: string;
    status: string;
  };
  drawerCard: SourceCard | null;
  historyOpen: boolean;
  history: GitHistory | null;
  selectedDiff: GitDiffResult | null;
  botDraft: string;
  sendingBot: boolean;
}

const state: PanelState = {
  tab: 'sources',
  loading: true,
  error: '',
  toast: '',
  settings: null,
  snapshot: null,
  blueprints: null,
  routeDemandText: '',
  routeResult: null,
  probeVersion: false,
  healthReport: null,
  auditReport: null,
  filters: {
    query: '',
    domain: '',
    adapter: '',
    auth: '',
    status: ''
  },
  drawerCard: null,
  historyOpen: false,
  history: null,
  selectedDiff: null,
  botDraft: '',
  sendingBot: false
};

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  opts?: { className?: string; text?: string; attrs?: Record<string, string> },
  children?: (Node | string | null | undefined)[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (opts?.className) node.className = opts.className;
  if (opts?.text !== undefined) node.textContent = opts.text;
  if (opts?.attrs) {
    for (const [k, v] of Object.entries(opts.attrs)) {
      node.setAttribute(k, v);
    }
  }
  if (children) {
    for (const child of children) {
      if (child === null || child === undefined) continue;
      node.append(typeof child === 'string' ? document.createTextNode(child) : child);
    }
  }
  return node;
}

function makeBadge(text: string, tone: '' | 'ok' | 'warn' | 'err' = ''): HTMLElement {
  return el('span', { className: tone ? `badge ${tone}` : 'badge', text });
}

function applyTheme(colorScheme: 'light' | 'dark'): void {
  document.documentElement.classList.toggle('light', colorScheme === 'light');
  document.documentElement.classList.toggle('dark', colorScheme === 'dark');
}

async function refreshAll(): Promise<void> {
  state.loading = true;
  state.error = '';
  render();
  try {
    const [settings, snapshot, blueprints] = await Promise.all([
      orca.plugin.request('source.settingsStatus'),
      orca.plugin.request('source.snapshot'),
      orca.plugin.request('source.blueprints')
    ]);
    state.settings = settings;
    state.snapshot = snapshot;
    state.blueprints = blueprints;
  } catch (err) {
    state.error = err instanceof Error ? err.message : String(err);
  } finally {
    state.loading = false;
    render();
  }
}

async function runRouteSimulation(): Promise<void> {
  const demand = state.routeDemandText.trim();
  if (!demand) return;
  try {
    state.routeResult = await orca.plugin.request('source.route', { demand });
    state.toast = '需求路由分析完成';
  } catch (err) {
    state.error = err instanceof Error ? err.message : String(err);
  }
  render();
}

async function runHealthCheck(): Promise<void> {
  state.toast = '正在执行只读健康巡检...';
  render();
  try {
    state.healthReport = await orca.plugin.request('source.health', {
      probeVersion: state.probeVersion
    });
    state.toast = `巡检完成：健康 ${state.healthReport.summary.healthy} / 警告 ${state.healthReport.summary.warn} / 异常 ${state.healthReport.summary.error}`;
  } catch (err) {
    state.error = err instanceof Error ? err.message : String(err);
  }
  render();
}

async function runAuditCheck(): Promise<void> {
  state.toast = '正在执行隐私与凭据脱敏审计...';
  render();
  try {
    state.auditReport = await orca.plugin.request('source.audit');
    state.toast = state.auditReport.ok
      ? `脱敏审计通过（扫描 ${state.auditReport.scannedFiles} 文件，0 错误）`
      : `脱敏审计发现 ${state.auditReport.errors.length} 项阻断错误`;
  } catch (err) {
    state.error = err instanceof Error ? err.message : String(err);
  }
  render();
}

async function openHistoryModal(): Promise<void> {
  state.historyOpen = true;
  state.selectedDiff = null;
  render();
  try {
    state.history = await orca.plugin.request('source.history', { limit: 15 });
    if (state.history.commits.length > 0) {
      state.selectedDiff = await orca.plugin.request('source.diff', {
        hash: state.history.commits[0].hash
      });
    }
  } catch (err) {
    state.error = err instanceof Error ? err.message : String(err);
  }
  render();
}

async function selectCommitDiff(hash: string): Promise<void> {
  try {
    state.selectedDiff = await orca.plugin.request('source.diff', { hash });
  } catch (err) {
    state.error = err instanceof Error ? err.message : String(err);
  }
  render();
}

async function sendBotProposal(): Promise<void> {
  const message = state.botDraft.trim();
  if (!message || state.sendingBot) return;
  state.sendingBot = true;
  render();
  try {
    const res = await orca.plugin.request('source.sendToBot', { message });
    if (res.delivered) {
      state.botDraft = '';
      state.toast =
        res.mode === 'orca_bot'
          ? `已发送至「${res.botName}」Bot`
          : `Bot 通道未连接，已降级保存至 ${res.inboxPath || '_inbox/'}`;
    } else {
      state.toast = res.reason || '发送失败';
    }
  } catch (err) {
    state.toast = err instanceof Error ? err.message : String(err);
  } finally {
    state.sendingBot = false;
    render();
  }
}

function uniqueValues(cards: SourceCard[], key: 'domain' | 'adapter' | 'auth' | 'status'): string[] {
  return Array.from(new Set(cards.map((c) => c[key]).filter(Boolean))).sort();
}

function filterCards(cards: SourceCard[]): SourceCard[] {
  const q = state.filters.query.trim().toLowerCase();
  return cards.filter((c) => {
    if (state.filters.domain && c.domain !== state.filters.domain) return false;
    if (state.filters.adapter && c.adapter !== state.filters.adapter) return false;
    if (state.filters.auth && c.auth !== state.filters.auth) return false;
    if (state.filters.status && c.status !== state.filters.status) return false;
    if (q) {
      const hay = `${c.id} ${c.slug} ${c.name} ${c.domain} ${c.adapter} ${c.auth} ${c.summary}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function renderFilterRow(
  label: string,
  values: string[],
  current: string,
  onSelect: (val: string) => void
): HTMLElement {
  const row = el('div', { className: 'chip-group' }, [el('span', { className: 'chip-label', text: `${label}:` })]);
  const allBtn = el('button', {
    className: current === '' ? 'chip active' : 'chip',
    text: '全部',
    attrs: { type: 'button' }
  });
  allBtn.addEventListener('click', () => onSelect(''));
  row.append(allBtn);

  for (const val of values) {
    const btn = el('button', {
      className: current === val ? 'chip active' : 'chip',
      text: val,
      attrs: { type: 'button' }
    });
    btn.addEventListener('click', () => onSelect(current === val ? '' : val));
    row.append(btn);
  }
  return row;
}

function renderSourceCardElement(card: SourceCard): HTMLElement {
  const statusTone = card.status === 'active' ? 'ok' : card.status === 'degraded' ? 'warn' : '';
  const cardEl = el('article', { className: 'card clickable' }, [
    el('div', { className: 'card-head' }, [
      el('div', undefined, [
        el('div', { className: 'card-title', text: card.name }),
        el('div', { className: 'meta', text: `${card.id} · ${card.slug}${card.version ? ` · ${card.version}` : ''}` })
      ]),
      makeBadge(card.status, statusTone)
    ]),
    el('div', { className: 'badges' }, [
      makeBadge(`领域: ${card.domain}`),
      makeBadge(`接入: ${card.adapter}`),
      makeBadge(`鉴权: ${card.auth}`),
      makeBadge(`权限: ${card.ops}`)
    ]),
    el('div', { className: 'meta', text: card.summary || '点击查看实测边界与避坑指南' })
  ]);
  cardEl.addEventListener('click', () => {
    state.drawerCard = card;
    render();
  });
  return cardEl;
}

function renderSourcesTab(): HTMLElement {
  const container = el('section', { className: 'section' });
  const cards = state.snapshot?.cards || [];

  const searchInput = el('input', {
    className: 'input',
    attrs: {
      type: 'search',
      placeholder: '按名称 / Slug / 关键词检索已纳管外部信息源...'
    }
  });
  searchInput.value = state.filters.query;
  searchInput.addEventListener('input', () => {
    state.filters.query = searchInput.value;
    render();
  });

  const filtersBox = el('div', { className: 'filters' }, [
    el('div', { className: 'search-row' }, [searchInput]),
    renderFilterRow('领域', uniqueValues(cards, 'domain'), state.filters.domain, (v) => {
      state.filters.domain = v;
      render();
    }),
    renderFilterRow('接入', uniqueValues(cards, 'adapter'), state.filters.adapter, (v) => {
      state.filters.adapter = v;
      render();
    }),
    renderFilterRow('鉴权', uniqueValues(cards, 'auth'), state.filters.auth, (v) => {
      state.filters.auth = v;
      render();
    }),
    renderFilterRow('状态', uniqueValues(cards, 'status'), state.filters.status, (v) => {
      state.filters.status = v;
      render();
    })
  ]);
  container.append(filtersBox);

  const filtered = filterCards(cards);
  if (filtered.length === 0) {
    const emptyMsg = !state.snapshot?.exists
      ? `外源库目录 ${state.snapshot?.sourcesDir || '~/.orca/sources'} 尚未初始化（只读看板不会自动写入）。可切换至「开箱蓝图库」浏览 6 个脱敏蓝图，或通过命令行运行 source-hub init --seed-blueprints。`
      : '没有匹配当前筛选条件的外部信息源。';
    container.append(el('div', { className: 'card', text: emptyMsg }));
    return container;
  }

  const grid = el('div', { className: 'grid' });
  for (const card of filtered) {
    grid.append(renderSourceCardElement(card));
  }
  container.append(grid);
  return container;
}

function renderRouteTab(): HTMLElement {
  const container = el('section', { className: 'section' });
  const input = el('input', {
    className: 'input',
    attrs: {
      type: 'text',
      placeholder: '输入检索或调研需求，例如：查找最新 arXiv LLM Agent 论文并精读实验章节'
    }
  });
  input.value = state.routeDemandText;
  input.addEventListener('input', () => {
    state.routeDemandText = input.value;
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') void runRouteSimulation();
  });

  const runBtn = el('button', {
    className: 'btn primary',
    text: '模拟双栏路由',
    attrs: { type: 'button' }
  });
  runBtn.addEventListener('click', () => void runRouteSimulation());

  container.append(el('div', { className: 'filters' }, [el('div', { className: 'search-row' }, [input, runBtn])]));

  const res = state.routeResult;
  if (!res) {
    container.append(
      el('div', {
        className: 'card',
        text: '输入任意外部信息检索需求，模拟器将按 POLICY 双栏协议评估现有已纳管源并输出主推荐 + 备选方案。'
      })
    );
    return container;
  }

  const leftWrap = el('div', { className: 'table-wrap' });
  const tbody = el('tbody');
  if (res.existingEvaluation.length === 0) {
    tbody.append(el('tr', undefined, [el('td', { text: '当前库中尚无已纳管源', attrs: { colspan: '4' } })]));
  } else {
    for (const item of res.existingEvaluation) {
      tbody.append(
        el('tr', undefined, [
          el('td', { text: `${item.name} (${item.slug})` }),
          el('td', { text: `${item.domain} / ${item.auth}` }),
          el('td', { text: item.grade }),
          el('td', { text: item.rationale })
        ])
      );
    }
  }
  leftWrap.append(
    el('table', undefined, [
      el('thead', undefined, [
        el('tr', undefined, [
          el('th', { text: '已纳管源' }),
          el('th', { text: '4D' }),
          el('th', { text: '适配度' }),
          el('th', { text: '评估理由' })
        ])
      ]),
      tbody
    ])
  );

  const primary = res.recommendation.primary;
  const rightCard = el('div', { className: 'card' }, [
    el('div', { className: 'card-head' }, [
      el('div', { className: 'card-title', text: '主推荐与备选方案' }),
      makeBadge(res.webSearchSufficient ? '内置 Web Search 即可' : '垂直外源路由', res.webSearchSufficient ? 'ok' : 'warn')
    ]),
    el('div', undefined, [
      el('strong', { text: `首选：${primary?.name || '无'} ` }),
      makeBadge(primary?.grade || '', 'ok')
    ]),
    el('div', { className: 'meta', text: primary?.rationale || '' }),
    el('div', { className: 'meta', text: `下一步：${res.nextStep}` })
  ]);

  if (res.recommendation.alternatives.length > 0) {
    const altList = el('ul', { className: 'list' });
    for (const alt of res.recommendation.alternatives) {
      altList.append(el('li', { text: `${alt.name} [${alt.kind}] — ${alt.rationale}` }));
    }
    rightCard.append(el('strong', { text: '备选方案' }), altList);
  }

  container.append(el('div', { className: 'two-col' }, [leftWrap, rightCard]));
  return container;
}

function renderHealthTab(): HTMLElement {
  const container = el('section', { className: 'section' });

  const probeLabel = el('label', { className: 'meta' });
  const probeBox = el('input', { attrs: { type: 'checkbox' } });
  probeBox.checked = state.probeVersion;
  probeBox.addEventListener('change', () => {
    state.probeVersion = probeBox.checked;
  });
  probeLabel.append(probeBox, document.createTextNode(' 安全探测 --version（自动跳过无凭据 Keychain 弹窗命令）'));

  const healthBtn = el('button', {
    className: 'btn primary',
    text: '一键只读健康巡检',
    attrs: { type: 'button' }
  });
  healthBtn.addEventListener('click', () => void runHealthCheck());

  const auditBtn = el('button', {
    className: 'btn',
    text: '一键脱敏隐私审计',
    attrs: { type: 'button' }
  });
  auditBtn.addEventListener('click', () => void runAuditCheck());

  container.append(
    el('div', { className: 'filters' }, [el('div', { className: 'actions' }, [healthBtn, auditBtn, probeLabel])])
  );

  if (state.healthReport) {
    const h = state.healthReport;
    const summaryCard = el('div', { className: 'card' }, [
      el('div', { className: 'card-head' }, [
        el('div', { className: 'card-title', text: '健康巡检结果（只读）' }),
        makeBadge(
          h.isolation.ok ? '物理隔离：通过' : `物理隔离：发现 ${h.isolation.leaks.length} 处泄露`,
          h.isolation.ok ? 'ok' : 'err'
        )
      ]),
      el('div', { className: 'badges' }, [
        makeBadge(`总计 ${h.summary.total}`),
        makeBadge(`健康 ${h.summary.healthy}`, 'ok'),
        makeBadge(`警告 ${h.summary.warn}`, h.summary.warn > 0 ? 'warn' : ''),
        makeBadge(`异常 ${h.summary.error}`, h.summary.error > 0 ? 'err' : '')
      ])
    ]);

    if (h.isolation.leaks.length > 0) {
      const leakList = el('ul', { className: 'list' });
      for (const leak of h.isolation.leaks) {
        leakList.append(el('li', { text: `${leak.dir}/${leak.entry} — ${leak.reason}` }));
      }
      summaryCard.append(leakList);
    }

    const tbody = el('tbody');
    for (const item of h.items) {
      const tone = item.status === 'healthy' ? 'ok' : item.status === 'warn' ? 'warn' : 'err';
      tbody.append(
        el('tr', undefined, [
          el('td', { text: `${item.id} ${item.name}` }),
          el('td', undefined, [makeBadge(item.status, tone)]),
          el('td', { text: item.bin.message }),
          el('td', { text: item.credential.message }),
          el('td', { text: item.versionProbe.probed ? item.versionProbe.version || item.versionProbe.error || '' : item.versionProbe.reason || '-' })
        ])
      );
    }
    const tableWrap = el('div', { className: 'table-wrap' }, [
      el('table', undefined, [
        el('thead', undefined, [
          el('tr', undefined, [
            el('th', { text: '源' }),
            el('th', { text: '状态' }),
            el('th', { text: '可执行路径' }),
            el('th', { text: '凭据元数据（不读内容）' }),
            el('th', { text: '版本探测' })
          ])
        ]),
        tbody
      ])
    ]);
    container.append(summaryCard, tableWrap);
  }

  if (state.auditReport) {
    const a = state.auditReport;
    const auditCard = el('div', { className: 'card' }, [
      el('div', { className: 'card-head' }, [
        el('div', { className: 'card-title', text: '脱敏与凭据泄露审计' }),
        makeBadge(a.ok ? 'PASS (0 Errors)' : `FAIL (${a.errors.length} Errors)`, a.ok ? 'ok' : 'err')
      ]),
      el('div', {
        className: 'meta',
        text: `已扫描文件 ${a.scannedFiles} 个 · 阻断错误 ${a.errors.length} · 人工警告 ${a.warnings.length}`
      })
    ]);

    if (a.errors.length > 0) {
      const ul = el('ul', { className: 'list' });
      for (const err of a.errors) {
        ul.append(el('li', { text: `[ERROR] ${err.file}:${err.line} (${err.rule}) ${err.message}` }));
      }
      auditCard.append(ul);
    }
    if (a.warnings.length > 0) {
      const ul = el('ul', { className: 'list' });
      for (const w of a.warnings) {
        ul.append(el('li', { text: `[WARN] ${w.file}:${w.line} (${w.rule}) ${w.message}` }));
      }
      auditCard.append(ul);
    }
    container.append(auditCard);
  }

  return container;
}

function renderBlueprintsTab(): HTMLElement {
  const container = el('section', { className: 'section' });
  const bps = state.blueprints?.blueprints || [];
  container.append(
    el('div', {
      className: 'card',
      text: `内置 ${bps.length} 个开箱脱敏源蓝图（零硬编码用户路径、零明文凭据），点击任意卡片查看完整实测边界、命令与坑点清单。`
    })
  );
  const grid = el('div', { className: 'grid' });
  for (const bp of bps) {
    grid.append(renderSourceCardElement(bp));
  }
  container.append(grid);
  return container;
}

function renderCardDrawer(): HTMLElement | null {
  const card = state.drawerCard;
  if (!card) return null;

  const backdrop = el('div', { className: 'drawer-backdrop open' });
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) {
      state.drawerCard = null;
      render();
    }
  });

  const closeBtn = el('button', { className: 'btn', text: '关闭', attrs: { type: 'button' } });
  closeBtn.addEventListener('click', () => {
    state.drawerCard = null;
    render();
  });

  const buildList = (title: string, items: string[]) => {
    const box = el('div', { className: 'card' }, [el('strong', { text: `${title} (${items.length})` })]);
    if (items.length === 0) {
      box.append(el('div', { className: 'meta', text: '暂无记录' }));
    } else {
      const ul = el('ul', { className: 'list' });
      for (const item of items) ul.append(el('li', { text: item }));
      box.append(ul);
    }
    return box;
  };

  const drawer = el('div', { className: 'drawer' }, [
    el('div', { className: 'card-head' }, [
      el('div', undefined, [
        el('div', { className: 'card-title', text: `${card.name}${card.isBlueprint ? '（蓝图）' : ''}` }),
        el('div', {
          className: 'meta',
          text: `${card.id} · ${card.slug} · ${card.version || '未标注版本'} · ${card.repo || '本地源'}`
        })
      ]),
      closeBtn
    ]),
    el('div', { className: 'badges' }, [
      makeBadge(`领域: ${card.domain}`),
      makeBadge(`接入: ${card.adapter}`),
      makeBadge(`鉴权: ${card.auth}`),
      makeBadge(`权限: ${card.ops}`),
      makeBadge(`通道: ${card.channel}`)
    ]),
    el('div', { className: 'meta', text: `bin_path: ${card.bin_path || '-'} | skill_path: ${card.skill_path || '-'}` }),
    buildList('已验证可用能力', card.boundaries?.available || []),
    buildList('写操作 / 门禁边界', card.boundaries?.writeGated || []),
    buildList('不支持 / 已知盲区', card.boundaries?.unsupported || []),
    buildList('已知坑点与排障', card.boundaries?.pitfalls || []),
    el('details', undefined, [
      el('summary', { text: '完整 Markdown 正文预览（只读）' }),
      el('pre', { className: 'pre', text: card.body || '' })
    ])
  ]);

  backdrop.append(drawer);
  return backdrop;
}

function renderHistoryModal(): HTMLElement | null {
  if (!state.historyOpen) return null;
  const backdrop = el('div', { className: 'drawer-backdrop open' });
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) {
      state.historyOpen = false;
      render();
    }
  });

  const closeBtn = el('button', { className: 'btn', text: '关闭', attrs: { type: 'button' } });
  closeBtn.addEventListener('click', () => {
    state.historyOpen = false;
    render();
  });

  const commits = state.history?.commits || [];
  const commitRow = el('div', { className: 'chip-group' });
  for (const c of commits) {
    const active = state.selectedDiff?.hash === c.hash;
    const btn = el('button', {
      className: active ? 'chip active' : 'chip',
      text: `${c.shortHash} ${c.subject}`,
      attrs: { type: 'button' }
    });
    btn.addEventListener('click', () => void selectCommitDiff(c.hash));
    commitRow.append(btn);
  }

  const drawer = el('div', { className: 'drawer' }, [
    el('div', { className: 'card-head' }, [
      el('div', { className: 'card-title', text: '外源库 Git 历史与 Diff（只读）' }),
      closeBtn
    ]),
    commits.length > 0
      ? commitRow
      : el('div', { className: 'meta', text: '当前外源库尚未初始化 Git 历史。' }),
    el('pre', {
      className: 'pre',
      text: state.selectedDiff?.ok
        ? state.selectedDiff.diff
        : state.selectedDiff?.error || '选择上方提交查看变更详情。'
    })
  ]);

  backdrop.append(drawer);
  return backdrop;
}

function renderBotBar(): HTMLElement {
  const botName = state.settings?.botName || '外源管理';
  const input = el('input', {
    className: 'input',
    attrs: {
      type: 'text',
      placeholder: `向「${botName}」Bot 发送只读咨询或新源接入提案（Bot 离线时自动写入 _inbox/）...`
    }
  });
  input.value = state.botDraft;
  input.addEventListener('input', () => {
    state.botDraft = input.value;
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') void sendBotProposal();
  });

  const sendBtn = el('button', {
    className: 'btn primary',
    text: state.sendingBot ? '发送中...' : `发送给 ${botName}`,
    attrs: { type: 'button' }
  });
  sendBtn.disabled = state.sendingBot;
  sendBtn.addEventListener('click', () => void sendBotProposal());

  return el('div', { className: 'bot-bar' }, [input, sendBtn]);
}

function render(): void {
  const root = document.getElementById('app');
  if (!root) return;

  const activeCount = (state.snapshot?.cards || []).filter((c) => c.status === 'active').length;
  const totalCount = (state.snapshot?.cards || []).length;
  const bpCount = state.blueprints?.count ?? state.snapshot?.blueprintCount ?? 6;

  const refreshBtn = el('button', { className: 'btn', text: '刷新', attrs: { type: 'button' } });
  refreshBtn.addEventListener('click', () => void refreshAll());

  const historyBtn = el('button', { className: 'btn', text: 'Git 历史 / Diff', attrs: { type: 'button' } });
  historyBtn.addEventListener('click', () => void openHistoryModal());

  const header = el('header', { className: 'header' }, [
    el('div', { className: 'header-title' }, [
      el('h1', { text: 'Source-Hub 外源管理工作台' }),
      el('div', {
        className: 'meta',
        text: `只读看板 · 目录 ${state.settings?.sourcesDir || state.snapshot?.sourcesDir || '~/.orca/sources'} · 活跃 ${activeCount}/${totalCount} · 蓝图 ${bpCount}`
      })
    ]),
    el('div', { className: 'actions' }, [historyBtn, refreshBtn])
  ]);

  const tabDefs: { id: TabId; label: string }[] = [
    { id: 'sources', label: `已纳管源（4D 视图 · ${totalCount}）` },
    { id: 'route', label: '需求路由模拟器' },
    { id: 'health', label: '健康巡检 & 脱敏审计' },
    { id: 'blueprints', label: `开箱蓝图库（${bpCount} 源）` }
  ];

  const tabs = el('nav', { className: 'tabs' });
  for (const def of tabDefs) {
    const btn = el('button', {
      className: state.tab === def.id ? 'tab active' : 'tab',
      text: def.label,
      attrs: { type: 'button' }
    });
    btn.addEventListener('click', () => {
      state.tab = def.id;
      render();
    });
    tabs.append(btn);
  }

  const children: (Node | null)[] = [header, tabs];
  if (state.error) {
    children.push(el('div', { className: 'card', text: `错误：${state.error}` }));
  }
  if (state.toast) {
    children.push(el('div', { className: 'status-toast', text: state.toast }));
  }
  if (state.loading && !state.snapshot) {
    children.push(el('div', { className: 'card', text: '正在加载外源库状态...' }));
  } else if (state.tab === 'sources') {
    children.push(renderSourcesTab());
  } else if (state.tab === 'route') {
    children.push(renderRouteTab());
  } else if (state.tab === 'health') {
    children.push(renderHealthTab());
  } else {
    children.push(renderBlueprintsTab());
  }

  children.push(renderCardDrawer(), renderHistoryModal(), renderBotBar());
  root.replaceChildren(...children.filter((n): n is Node => n !== null));
}

function boot(): void {
  if (typeof orca !== 'undefined') {
    orca.on('theme', (theme) => applyTheme(theme.colorScheme));
    orca.plugin.on('source.updated', () => {
      void refreshAll();
    });
    void refreshAll();
  } else {
    state.loading = false;
    state.error = 'Orca Frame API 未就绪';
    render();
  }
}

boot();
