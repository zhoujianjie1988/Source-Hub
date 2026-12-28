export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const BASE_CSS = `
:root {
  color-scheme: light dark;
  --sh-bg: var(--orca-background, #ffffff);
  --sh-card: var(--orca-card, #f8fafc);
  --sh-fg: var(--orca-foreground, #0f172a);
  --sh-muted: var(--orca-muted-foreground, #475569);
  --sh-border: var(--orca-border, #e2e8f0);
  --sh-accent: var(--orca-primary, #0284c7);
  --sh-ok: #15803d;
  --sh-warn: #b45309;
  --sh-err: #b91c1c;
}
@media (prefers-color-scheme: dark) {
  :root {
    --sh-bg: var(--orca-background, #0f172a);
    --sh-card: var(--orca-card, #1e293b);
    --sh-fg: var(--orca-foreground, #f1f5f9);
    --sh-muted: var(--orca-muted-foreground, #94a3b8);
    --sh-border: var(--orca-border, #334155);
    --sh-accent: var(--orca-primary, #38bdf8);
    --sh-ok: #4ade80;
    --sh-warn: #fbbf24;
    --sh-err: #f87171;
  }
}
.sh-wrap {
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  background: var(--sh-bg);
  color: var(--sh-fg);
  border: 1px solid var(--sh-border);
  border-radius: 12px;
  padding: 16px;
  line-height: 1.5;
  font-size: 13px;
}
.sh-header { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; margin-bottom: 12px; }
.sh-title { margin: 0; font-size: 15px; font-weight: 600; }
.sh-meta { color: var(--sh-muted); font-size: 12px; }
.sh-badges { display: flex; flex-wrap: wrap; gap: 6px; margin: 6px 0 10px; }
.sh-badge { display: inline-block; padding: 2px 8px; border-radius: 999px; border: 1px solid var(--sh-border); background: var(--sh-card); font-size: 11px; }
.sh-ok { color: var(--sh-ok); border-color: var(--sh-ok); }
.sh-warn { color: var(--sh-warn); border-color: var(--sh-warn); }
.sh-err { color: var(--sh-err); border-color: var(--sh-err); }
.sh-table { width: 100%; border-collapse: collapse; margin-top: 8px; }
.sh-table th, .sh-table td { text-align: left; padding: 7px 8px; border-bottom: 1px solid var(--sh-border); vertical-align: top; }
.sh-table th { color: var(--sh-muted); font-weight: 600; font-size: 12px; }
.sh-card { background: var(--sh-card); border: 1px solid var(--sh-border); border-radius: 8px; padding: 10px 12px; margin-top: 8px; }
details.sh-details { margin-top: 8px; border: 1px solid var(--sh-border); border-radius: 8px; padding: 8px 10px; background: var(--sh-card); }
details.sh-details summary { cursor: pointer; font-weight: 600; }
ul.sh-list { margin: 6px 0 0 18px; padding: 0; }
`.trim();

function wrapHtml(title, bodyHtml) {
  return [
    '<!doctype html>',
    '<html lang="zh-CN">',
    '<head>',
    '<meta charset="utf-8" />',
    `<title>${escapeHtml(title)}</title>`,
    `<style>${BASE_CSS}</style>`,
    '</head>',
    '<body>',
    `<section class="sh-wrap">${bodyHtml}</section>`,
    '</body>',
    '</html>'
  ].join('\n');
}

function renderIndex(data = {}) {
  const sources = Array.isArray(data.cards) ? data.cards : Array.isArray(data.sources) ? data.sources : [];
  const rows = sources
    .map(
      (s) =>
        `<tr><td><code>${escapeHtml(s.id)}</code></td><td><strong>${escapeHtml(s.name)}</strong><div class="sh-meta">${escapeHtml(s.slug)}</div></td><td>${escapeHtml(s.domain)}</td><td>${escapeHtml(s.adapter)}</td><td>${escapeHtml(s.auth)}</td><td>${escapeHtml(s.status)}</td><td>${escapeHtml(s.summary)}</td></tr>`
    )
    .join('');

  const body = `
    <div class="sh-header">
      <h2 class="sh-title">Source-Hub 外源总览</h2>
      <span class="sh-meta">共 ${sources.length} 个已纳管源</span>
    </div>
    <table class="sh-table">
      <thead><tr><th>ID</th><th>名称</th><th>领域</th><th>接入</th><th>鉴权</th><th>状态</th><th>摘要</th></tr></thead>
      <tbody>${rows || '<tr><td colspan="7" class="sh-meta">暂无已纳管外部信息源</td></tr>'}</tbody>
    </table>
  `;
  return wrapHtml('Source-Hub Index', body);
}

function renderDetail(data = {}) {
  const b = data.boundaries || {};
  const listSection = (label, items) => {
    const arr = Array.isArray(items) ? items : [];
    const li = arr.length
      ? `<ul class="sh-list">${arr.map((x) => `<li>${escapeHtml(x)}</li>`).join('')}</ul>`
      : '<p class="sh-meta">暂无记录</p>';
    return `<details class="sh-details" open><summary>${escapeHtml(label)} (${arr.length})</summary>${li}</details>`;
  };
  const body = `
    <div class="sh-header">
      <h2 class="sh-title">${escapeHtml(data.name || data.slug || '未命名源')}</h2>
      <span class="sh-meta">${escapeHtml(data.id || '')} · ${escapeHtml(data.version || '')}</span>
    </div>
    <div class="sh-badges">
      <span class="sh-badge">领域: ${escapeHtml(data.domain)}</span>
      <span class="sh-badge">接入: ${escapeHtml(data.adapter)}</span>
      <span class="sh-badge">鉴权: ${escapeHtml(data.auth)}</span>
      <span class="sh-badge">权限: ${escapeHtml(data.ops)}</span>
      <span class="sh-badge">状态: ${escapeHtml(data.status)}</span>
    </div>
    <div class="sh-card">${escapeHtml(data.summary || '无摘要')}</div>
    ${listSection('已验证可用能力', b.available)}
    ${listSection('写操作 / 门禁边界', b.writeGated)}
    ${listSection('不支持 / 已知盲区', b.unsupported)}
    ${listSection('已知坑点与排障', b.pitfalls)}
  `;
  return wrapHtml(`Source Detail - ${data.name || data.slug || ''}`, body);
}

function renderRoute(data = {}) {
  const evalRows = (data.existingEvaluation || [])
    .map(
      (e) =>
        `<tr><td><strong>${escapeHtml(e.name)}</strong></td><td>${escapeHtml(e.domain)} / ${escapeHtml(e.auth)}</td><td>${escapeHtml(e.grade)}</td><td>${escapeHtml(e.rationale)}</td></tr>`
    )
    .join('');
  const primary = data.recommendation?.primary;
  const alts = data.recommendation?.alternatives || [];
  const altHtml = alts.length
    ? `<ul class="sh-list">${alts
        .map((a) => `<li><strong>${escapeHtml(a.name)}</strong>（${escapeHtml(a.kind)}）— ${escapeHtml(a.rationale)}</li>`)
        .join('')}</ul>`
    : '<p class="sh-meta">无备选方案</p>';

  const body = `
    <div class="sh-header">
      <h2 class="sh-title">需求路由分析</h2>
      <span class="sh-meta">${data.webSearchSufficient ? '轻量查询：内置检索即可' : '垂直源路由'}</span>
    </div>
    <div class="sh-card"><strong>需求：</strong>${escapeHtml(data.demand || '')}</div>
    <div class="sh-card">
      <strong>首选推荐：</strong>${escapeHtml(primary?.name || '无')}（${escapeHtml(primary?.grade || '')}）
      <div class="sh-meta">${escapeHtml(primary?.rationale || '')}</div>
      <div style="margin-top:6px;"><strong>下一步：</strong>${escapeHtml(data.nextStep || '')}</div>
    </div>
    <details class="sh-details" open>
      <summary>备选方案 (${alts.length})</summary>
      ${altHtml}
    </details>
    <details class="sh-details" open>
      <summary>已纳管源适配评估 (${(data.existingEvaluation || []).length})</summary>
      <table class="sh-table">
        <thead><tr><th>源</th><th>4D 概览</th><th>适配度</th><th>说明</th></tr></thead>
        <tbody>${evalRows || '<tr><td colspan="4" class="sh-meta">当前无已纳管源</td></tr>'}</tbody>
      </table>
    </details>
  `;
  return wrapHtml('Source-Hub Route', body);
}

function renderHealth(data = {}) {
  const s = data.summary || {};
  const rows = (data.items || [])
    .map((item) => {
      const cls = item.status === 'healthy' ? 'sh-ok' : item.status === 'warn' ? 'sh-warn' : 'sh-err';
      return `<tr><td><strong>${escapeHtml(item.name)}</strong></td><td><span class="sh-badge ${cls}">${escapeHtml(item.status)}</span></td><td>${escapeHtml(item.bin?.message)}</td><td>${escapeHtml(item.credential?.message)}</td></tr>`;
    })
    .join('');
  const leaks = data.isolation?.leaks || [];
  const leakHtml = leaks.length
    ? `<ul class="sh-list">${leaks
        .map((l) => `<li><code>${escapeHtml(l.dir)}/${escapeHtml(l.entry)}</code> — ${escapeHtml(l.reason)}</li>`)
        .join('')}</ul>`
    : '<p class="sh-meta">未发现单源 CLI Skill 泄露至全局目录。</p>';

  const body = `
    <div class="sh-header">
      <h2 class="sh-title">外源健康巡检</h2>
      <span class="sh-meta">健康 ${s.healthy || 0} / 警告 ${s.warn || 0} / 异常 ${s.error || 0}</span>
    </div>
    <div class="sh-badges">
      <span class="sh-badge ${data.isolation?.ok ? 'sh-ok' : 'sh-err'}">物理隔离：${data.isolation?.ok ? '通过' : `发现 ${leaks.length} 处泄露`}</span>
    </div>
    <table class="sh-table">
      <thead><tr><th>源</th><th>状态</th><th>可执行路径</th><th>凭据元数据</th></tr></thead>
      <tbody>${rows || '<tr><td colspan="4" class="sh-meta">暂无可巡检源</td></tr>'}</tbody>
    </table>
    <details class="sh-details" ${leaks.length ? 'open' : ''}>
      <summary>全局 Skill 隔离检查 (${leaks.length})</summary>
      ${leakHtml}
    </details>
  `;
  return wrapHtml('Source-Hub Health', body);
}

function renderAudit(data = {}) {
  const errs = data.errors || [];
  const warns = data.warnings || [];
  const renderFindings = (list, emptyText) =>
    list.length
      ? `<ul class="sh-list">${list
          .map(
            (f) =>
              `<li><code>${escapeHtml(f.file)}${f.line ? `:${f.line}` : ''}</code> [${escapeHtml(f.rule)}] ${escapeHtml(f.message)}</li>`
          )
          .join('')}</ul>`
      : `<p class="sh-meta">${escapeHtml(emptyText)}</p>`;

  const body = `
    <div class="sh-header">
      <h2 class="sh-title">隐私与凭据脱敏审计</h2>
      <span class="sh-badge ${data.ok ? 'sh-ok' : 'sh-err'}">${data.ok ? 'PASS (0 Errors)' : `FAIL (${errs.length} Errors)`}</span>
    </div>
    <div class="sh-meta">扫描文件数：${escapeHtml(data.scannedFiles ?? 0)} · 错误：${errs.length} · 警告：${warns.length}</div>
    <details class="sh-details" open>
      <summary>阻断错误 (${errs.length})</summary>
      ${renderFindings(errs, '未发现硬编码宿主路径、明文 Token/Cookie 或敏感凭据文件。')}
    </details>
    <details class="sh-details" ${warns.length ? 'open' : ''}>
      <summary>人工复核警告 (${warns.length})</summary>
      ${renderFindings(warns, '无警告项。')}
    </details>
  `;
  return wrapHtml('Source-Hub Audit', body);
}

export function renderSourceCard({ mode = 'index', data = {} } = {}) {
  switch (mode) {
    case 'detail':
      return renderDetail(data);
    case 'route':
      return renderRoute(data);
    case 'health':
      return renderHealth(data);
    case 'audit':
      return renderAudit(data);
    case 'index':
    default:
      return renderIndex(data);
  }
}
