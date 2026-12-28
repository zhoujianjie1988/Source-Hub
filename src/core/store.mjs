import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const DEFAULT_KIT_DIR = path.resolve(__dirname, '../../kit');

export const CANONICAL_KEYS = [
  'id',
  'slug',
  'name',
  'domain',
  'adapter',
  'auth',
  'ops',
  'channel',
  'version',
  'skill_version',
  'status',
  'bin_path',
  'venv_path',
  'skill_path',
  'repo',
  'created_at',
  'updated_at'
];

const DEFAULT_STORE_GITIGNORE = [
  '.DS_Store',
  '*.key',
  '*.pem',
  '*token*',
  '*secret*',
  '*cookie*',
  'cookies.json',
  'credential.json',
  '.env',
  '.env.*',
  ''
].join('\n');

export function expandHome(inputPath) {
  if (!inputPath || typeof inputPath !== 'string') return '';
  const trimmed = inputPath.trim();
  if (trimmed === '~') return os.homedir();
  if (trimmed.startsWith('~/') || trimmed.startsWith('~\\')) {
    return path.join(os.homedir(), trimmed.slice(2));
  }
  return trimmed;
}

export function collapseHome(inputPath) {
  if (!inputPath || typeof inputPath !== 'string') return '';
  const home = os.homedir();
  const normalized = path.resolve(inputPath);
  if (normalized === home) return '~';
  if (normalized.startsWith(home + path.sep)) {
    return '~/' + normalized.slice(home.length + 1).split(path.sep).join('/');
  }
  return inputPath;
}

export function resolveSourcesDir(overrideDir) {
  const candidate =
    (typeof overrideDir === 'string' && overrideDir.trim()) ||
    (typeof process.env.SOURCE_HUB_DIR === 'string' && process.env.SOURCE_HUB_DIR.trim()) ||
    path.join(os.homedir(), '.orca', 'sources');
  return path.resolve(expandHome(candidate));
}

function parseScalar(raw) {
  const val = raw.trim();
  if (!val) return '';
  if (
    (val.startsWith('"') && val.endsWith('"') && val.length >= 2) ||
    (val.startsWith("'") && val.endsWith("'") && val.length >= 2)
  ) {
    const inner = val.slice(1, -1);
    return val.startsWith('"')
      ? inner.replace(/\\"/g, '"').replace(/\\n/g, '\n').replace(/\\\\/g, '\\')
      : inner.replace(/''/g, "'");
  }
  if (val === 'true') return true;
  if (val === 'false') return false;
  if (val === 'null') return null;
  if (/^-?\d+(\.\d+)?$/.test(val) && !/^0\d+/.test(val)) {
    return Number(val);
  }
  if (val.startsWith('[') && val.endsWith(']')) {
    const inner = val.slice(1, -1).trim();
    if (!inner) return [];
    return inner.split(',').map((item) => parseScalar(item));
  }
  return val;
}

export function parseFrontmatter(raw) {
  const text = String(raw ?? '').replace(/\r\n/g, '\n');
  if (!text.startsWith('---\n')) {
    return { data: {}, body: text };
  }
  const endIdx = text.indexOf('\n---\n', 4);
  const altEndIdx = endIdx === -1 && text.endsWith('\n---') ? text.length - 4 : endIdx;
  if (altEndIdx === -1) {
    return { data: {}, body: text };
  }
  const fmBlock = text.slice(4, altEndIdx);
  const body = text.slice(altEndIdx + 5).replace(/^\n+/, '');
  const data = {};
  const lines = fmBlock.split('\n');
  let activeArrayKey = null;

  for (const line of lines) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const arrMatch = line.match(/^\s*-\s+(.*)$/);
    if (arrMatch && activeArrayKey) {
      if (!Array.isArray(data[activeArrayKey])) data[activeArrayKey] = [];
      data[activeArrayKey].push(parseScalar(arrMatch[1]));
      continue;
    }
    const kvMatch = line.match(/^([A-Za-z0-9_-]+)\s*:\s*(.*)$/);
    if (kvMatch) {
      const key = kvMatch[1];
      const valueStr = kvMatch[2].trim();
      if (valueStr === '') {
        data[key] = [];
        activeArrayKey = key;
      } else {
        data[key] = parseScalar(valueStr);
        activeArrayKey = null;
      }
    }
  }

  for (const [k, v] of Object.entries(data)) {
    if (Array.isArray(v) && v.length === 0) {
      data[k] = '';
    }
  }
  return { data, body };
}

function formatYamlValue(val) {
  if (val === null || val === undefined) return '""';
  if (typeof val === 'boolean' || typeof val === 'number') return String(val);
  if (Array.isArray(val)) {
    return '[' + val.map((item) => formatYamlValue(item)).join(', ') + ']';
  }
  const str = String(val);
  if (
    str === '' ||
    /[:#[\]{}&*!|>'"%@`\n]/.test(str) ||
    /^\s|\s$/.test(str) ||
    str === 'true' ||
    str === 'false' ||
    str === 'null'
  ) {
    return '"' + str.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n') + '"';
  }
  return str;
}

export function serializeFrontmatter(data, body = '') {
  const orderedKeys = [
    ...CANONICAL_KEYS.filter((k) => Object.prototype.hasOwnProperty.call(data, k) && data[k] !== undefined),
    ...Object.keys(data)
      .filter((k) => !CANONICAL_KEYS.includes(k) && data[k] !== undefined)
      .sort()
  ];
  const lines = ['---'];
  for (const key of orderedKeys) {
    lines.push(`${key}: ${formatYamlValue(data[key])}`);
  }
  lines.push('---', '');
  const cleanBody = String(body ?? '').replace(/^\n+/, '');
  return lines.join('\n') + cleanBody + (cleanBody.endsWith('\n') || cleanBody === '' ? '' : '\n');
}

export function extractSummary(body) {
  const lines = String(body ?? '').replace(/\r\n/g, '\n').split('\n');
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (/^>\s*\[!summary\]/i.test(trimmed)) {
      const rest = trimmed.replace(/^>\s*\[!summary\]\s*/i, '').trim();
      const collected = [];
      if (rest) collected.push(rest);
      for (let j = i + 1; j < lines.length; j++) {
        const nextLine = lines[j].trim();
        if (!nextLine.startsWith('>')) break;
        const stripped = nextLine.replace(/^>\s?/, '').trim();
        if (stripped) collected.push(stripped);
      }
      if (collected.length > 0) return collected.join(' ');
    }
  }
  for (const line of lines) {
    const t = line.trim();
    if (!t || t.startsWith('#') || t.startsWith('>') || t.startsWith('|') || t.startsWith('```') || t.startsWith('- ')) {
      continue;
    }
    return t;
  }
  return '';
}

export function extractBoundaries(body) {
  const sections = {
    available: [],
    writeGated: [],
    unsupported: [],
    pitfalls: []
  };
  const lines = String(body ?? '').replace(/\r\n/g, '\n').split('\n');
  let bucket = null;
  let inCode = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('```')) {
      inCode = !inCode;
      continue;
    }
    if (inCode) continue;

    const headingMatch = trimmed.match(/^#{2,4}\s+(.*)$/);
    if (headingMatch) {
      const title = headingMatch[1];
      if (/不支持|不可用|盲区|限制|边界外/.test(title)) {
        bucket = 'unsupported';
      } else if (/写操作|门禁|需确认|写入/.test(title)) {
        bucket = 'writeGated';
      } else if (/坑点|陷阱|排障|注意|风控|故障/.test(title)) {
        bucket = 'pitfalls';
      } else if (/已验证|可用|只读能力|核心能力|支持/.test(title)) {
        bucket = 'available';
      } else {
        bucket = null;
      }
      continue;
    }

    if (bucket) {
      const itemMatch = trimmed.match(/^[-*]\s+(.*)$/);
      if (itemMatch) {
        sections[bucket].push(itemMatch[1].trim());
      }
    }
  }

  return sections;
}

export function parseSourceFile(filePath, { archived = false } = {}) {
  const raw = fs.readFileSync(filePath, 'utf8');
  const { data, body } = parseFrontmatter(raw);
  const stem = path.basename(filePath, '.md');
  const titleMatch = body.match(/^#\s+(.+)$/m);
  const slug = String(data.slug || stem);
  const status = String(data.status || (archived ? 'archived' : 'active'));

  return {
    id: String(data.id || slug.toUpperCase()),
    slug,
    name: String(data.name || (titleMatch ? titleMatch[1].trim() : slug)),
    domain: String(data.domain || 'general'),
    adapter: String(data.adapter || 'cli'),
    auth: String(data.auth || 'none'),
    ops: String(data.ops || 'read'),
    channel: String(data.channel || 'bot-isolated'),
    version: String(data.version || ''),
    skill_version: String(data.skill_version || ''),
    status,
    bin_path: String(data.bin_path || ''),
    venv_path: String(data.venv_path || ''),
    skill_path: String(data.skill_path || ''),
    repo: String(data.repo || ''),
    created_at: String(data.created_at || ''),
    updated_at: String(data.updated_at || ''),
    cred_path: String(data.cred_path || ''),
    archived: Boolean(archived || status === 'archived'),
    summary: extractSummary(body),
    boundaries: extractBoundaries(body),
    frontmatter: data,
    body,
    raw,
    filePath
  };
}

function compareSources(a, b) {
  const na = /^SRC-(\d+)$/i.exec(a.id);
  const nb = /^SRC-(\d+)$/i.exec(b.id);
  if (na && nb) return Number(na[1]) - Number(nb[1]);
  return a.id.localeCompare(b.id) || a.slug.localeCompare(b.slug);
}

function readSourcesFromFolder(folder, archived = false) {
  if (!fs.existsSync(folder)) return [];
  const entries = fs.readdirSync(folder, { withFileTypes: true });
  const cards = [];
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith('.md')) continue;
    cards.push(parseSourceFile(path.join(folder, entry.name), { archived }));
  }
  cards.sort(compareSources);
  return cards;
}

export function listBlueprints(kitDir = DEFAULT_KIT_DIR) {
  const bpDir = path.join(kitDir, 'blueprints');
  return readSourcesFromFolder(bpDir, false).map((card) => ({
    ...card,
    isBlueprint: true
  }));
}

export function getBlueprint(kitDir = DEFAULT_KIT_DIR, idOrSlug) {
  if (!idOrSlug) return null;
  const key = String(idOrSlug).trim().toLowerCase();
  const blueprints = listBlueprints(kitDir);
  return (
    blueprints.find(
      (b) => b.slug.toLowerCase() === key || b.id.toLowerCase() === key || b.name.toLowerCase() === key
    ) || null
  );
}

export function listSources(dir, filters = {}) {
  const root = resolveSourcesDir(dir);
  const active = readSourcesFromFolder(path.join(root, 'sources'), false);
  const archived = filters.includeArchived ? readSourcesFromFolder(path.join(root, '_archived'), true) : [];
  let items = [...active, ...archived];

  const eq = (field, target) => {
    if (!target) return true;
    return String(field || '').toLowerCase() === String(target).trim().toLowerCase();
  };

  if (filters.domain) {
    items = items.filter((item) => eq(item.domain, filters.domain));
  }
  if (filters.adapter) {
    items = items.filter((item) => eq(item.adapter, filters.adapter));
  }
  if (filters.auth) {
    items = items.filter((item) => eq(item.auth, filters.auth));
  }
  if (filters.ops) {
    const qOps = String(filters.ops).trim().toLowerCase();
    items = items.filter((item) => String(item.ops || '').toLowerCase().includes(qOps));
  }
  if (filters.status) {
    items = items.filter((item) => eq(item.status, filters.status));
  }
  if (filters.query) {
    const q = String(filters.query).trim().toLowerCase();
    items = items.filter((item) => {
      const hay = [
        item.id,
        item.slug,
        item.name,
        item.domain,
        item.adapter,
        item.auth,
        item.ops,
        item.summary,
        item.body
      ]
        .join('\n')
        .toLowerCase();
      return hay.includes(q);
    });
  }

  items.sort(compareSources);
  return items;
}

export function getSource(dir, idOrSlug) {
  if (!idOrSlug) return null;
  const key = String(idOrSlug).trim().toLowerCase();
  const all = listSources(dir, { includeArchived: true });
  return (
    all.find(
      (item) =>
        item.id.toLowerCase() === key ||
        item.slug.toLowerCase() === key ||
        path.basename(item.filePath, '.md').toLowerCase() === key
    ) || null
  );
}

function escapeCell(value) {
  return String(value ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ').trim();
}

export function rebuildIndex(dir) {
  const root = resolveSourcesDir(dir);
  const sources = listSources(root, { includeArchived: false });
  const archived = readSourcesFromFolder(path.join(root, '_archived'), true);
  const now = new Date().toISOString().slice(0, 10);

  const lines = [
    '# External Sources Index（外源检索总索引）',
    '',
    '> [!note] 自动生成索引：只读入口，主对话仅查阅本文件，具体执行统一委托 `外源管理` Bot 或隔离只读子 Agent。',
    '',
    `- 更新日期：${now}`,
    `- 已纳管活跃源：${sources.length}`,
    `- 已归档源：${archived.length}`,
    '',
    '## 4D 源清单',
    '',
    '| ID | 名称 | Slug | 领域 (domain) | 接入 (adapter) | 鉴权 (auth) | 权限 (ops) | 状态 | 摘要 |',
    '| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |'
  ];

  if (sources.length === 0) {
    lines.push('| - | （暂无已纳管源，可参考 `kit/blueprints/` 或向 `外源管理` 提案接入） | - | - | - | - | - | - | - |');
  } else {
    for (const src of sources) {
      lines.push(
        `| ${escapeCell(src.id)} | ${escapeCell(src.name)} | \`${escapeCell(src.slug)}\` | ${escapeCell(src.domain)} | ${escapeCell(src.adapter)} | ${escapeCell(src.auth)} | ${escapeCell(src.ops)} | ${escapeCell(src.status)} | ${escapeCell(src.summary)} |`
      );
    }
  }

  lines.push(
    '',
    '## 路由与治理约定',
    '',
    '- 完整治理准则见同目录 `POLICY.md`。',
    '- 跨 Agent 咨询请附四要素简报（需求目的、目标对象/关键词、期望产出格式、时效/范围约束），仅限只读代查。',
    '- 任何写操作或账号鉴权必须由主人在 `外源管理` Bot 对话中显式确认。',
    ''
  );

  const indexPath = path.join(root, 'INDEX.md');
  fs.mkdirSync(root, { recursive: true });
  fs.writeFileSync(indexPath, lines.join('\n'), 'utf8');
  return { indexPath, count: sources.length, archivedCount: archived.length };
}

function runGit(dir, args) {
  return execFileSync('git', args, {
    cwd: dir,
    encoding: 'utf8',
    timeout: 5000,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: process.env.GIT_AUTHOR_NAME || 'Source-Hub',
      GIT_AUTHOR_EMAIL: process.env.GIT_AUTHOR_EMAIL || 'source-hub@local.invalid',
      GIT_COMMITTER_NAME: process.env.GIT_COMMITTER_NAME || 'Source-Hub',
      GIT_COMMITTER_EMAIL: process.env.GIT_COMMITTER_EMAIL || 'source-hub@local.invalid'
    }
  });
}

export function initStoreIfNeeded(dir, kitDir = DEFAULT_KIT_DIR, { seedBlueprints = false } = {}) {
  const root = resolveSourcesDir(dir);
  const sourcesDir = path.join(root, 'sources');
  const skillsDir = path.join(root, 'skills');
  const inboxDir = path.join(root, '_inbox');
  const archivedDir = path.join(root, '_archived');

  const existedBefore = fs.existsSync(root);
  fs.mkdirSync(sourcesDir, { recursive: true });
  fs.mkdirSync(skillsDir, { recursive: true });
  fs.mkdirSync(inboxDir, { recursive: true });
  fs.mkdirSync(archivedDir, { recursive: true });

  let createdAny = false;
  let seededBlueprints = 0;

  const gitignorePath = path.join(root, '.gitignore');
  if (!fs.existsSync(gitignorePath)) {
    fs.writeFileSync(gitignorePath, DEFAULT_STORE_GITIGNORE, 'utf8');
    createdAny = true;
  }

  const policyPath = path.join(root, 'POLICY.md');
  if (!fs.existsSync(policyPath)) {
    const kitPolicy = path.join(kitDir, 'POLICY.md');
    if (fs.existsSync(kitPolicy)) {
      fs.copyFileSync(kitPolicy, policyPath);
    } else {
      fs.writeFileSync(
        policyPath,
        '# Source-Hub Policy\n\n- Keep per-source CLI skills and credentials isolated.\n',
        'utf8'
      );
    }
    createdAny = true;
  }

  if (seedBlueprints) {
    const existingCards = fs
      .readdirSync(sourcesDir)
      .filter((name) => name.endsWith('.md'));
    if (existingCards.length === 0) {
      const bpDir = path.join(kitDir, 'blueprints');
      if (fs.existsSync(bpDir)) {
        for (const name of fs.readdirSync(bpDir)) {
          if (!name.endsWith('.md')) continue;
          const dest = path.join(sourcesDir, name);
          if (!fs.existsSync(dest)) {
            fs.copyFileSync(path.join(bpDir, name), dest);
            seededBlueprints += 1;
            createdAny = true;
          }
        }
      }
    }
  }

  const indexPath = path.join(root, 'INDEX.md');
  if (!fs.existsSync(indexPath)) {
    rebuildIndex(root);
    createdAny = true;
  }

  let gitInitialized = false;
  if (!fs.existsSync(path.join(root, '.git'))) {
    try {
      try {
        runGit(root, ['init', '-b', 'main']);
      } catch {
        runGit(root, ['init']);
        try {
          runGit(root, ['symbolic-ref', 'HEAD', 'refs/heads/main']);
        } catch {
          // ignore on older git
        }
      }
      runGit(root, ['add', '.gitignore', 'POLICY.md', 'INDEX.md', 'sources']);
      const status = runGit(root, ['status', '--porcelain']).trim();
      if (status) {
        runGit(root, ['commit', '-m', 'chore: initialize Source-Hub store']);
      }
      gitInitialized = true;
    } catch {
      gitInitialized = false;
    }
  }

  return {
    dir: root,
    initialized: !existedBefore || createdAny || gitInitialized,
    seededBlueprints,
    gitInitialized
  };
}

export function getHistory(dir, limit = 15) {
  const root = resolveSourcesDir(dir);
  if (!fs.existsSync(path.join(root, '.git'))) {
    return { available: false, commits: [] };
  }
  const safeLimit = Math.max(1, Math.min(100, Number(limit) || 15));
  try {
    const out = runGit(root, [
      'log',
      '-n',
      String(safeLimit),
      '--pretty=format:%H%x1f%h%x1f%aI%x1f%an%x1f%s'
    ]).trim();
    if (!out) return { available: true, commits: [] };
    const commits = out.split('\n').map((line) => {
      const [hash, shortHash, date, author, subject] = line.split('\x1f');
      return { hash, shortHash, date, author, subject };
    });
    return { available: true, commits };
  } catch {
    return { available: false, commits: [] };
  }
}

export function getCommitDiff(dir, hash = 'HEAD') {
  const root = resolveSourcesDir(dir);
  const safeHash = String(hash || 'HEAD').trim();
  if (!/^[A-Za-z0-9_.~^/]{1,64}$/.test(safeHash) || safeHash.startsWith('-')) {
    return { ok: false, hash: safeHash, diff: '', error: 'Invalid commit reference' };
  }
  if (!fs.existsSync(path.join(root, '.git'))) {
    return { ok: false, hash: safeHash, diff: '', error: 'Git repository not initialized' };
  }
  try {
    const raw = runGit(root, ['show', '--stat', '--patch', '--max-count=1', safeHash]);
    const truncated = raw.length > 65536;
    return {
      ok: true,
      hash: safeHash,
      diff: truncated ? raw.slice(0, 65536) + '\n... (truncated)' : raw,
      truncated
    };
  } catch (err) {
    return {
      ok: false,
      hash: safeHash,
      diff: '',
      error: err instanceof Error ? err.message : String(err)
    };
  }
}

function countBy(items, key) {
  const counts = {};
  for (const item of items) {
    const val = String(item[key] || 'unknown');
    counts[val] = (counts[val] || 0) + 1;
  }
  return counts;
}

export function getSnapshot(dir, kitDir = DEFAULT_KIT_DIR) {
  const root = resolveSourcesDir(dir);
  const exists = fs.existsSync(root);
  const cards = exists ? listSources(root, { includeArchived: false }) : [];
  const archived = exists ? readSourcesFromFolder(path.join(root, '_archived'), true) : [];
  const inboxDir = path.join(root, '_inbox');
  let inboxCount = 0;
  if (fs.existsSync(inboxDir)) {
    inboxCount = fs
      .readdirSync(inboxDir, { withFileTypes: true })
      .filter((e) => e.isFile() && !e.name.startsWith('.')).length;
  }
  const history = exists ? getHistory(root, 15) : { available: false, commits: [] };
  const blueprints = listBlueprints(kitDir);

  return {
    sourcesDir: collapseHome(root),
    resolvedSourcesDir: root,
    exists,
    hasPolicy: fs.existsSync(path.join(root, 'POLICY.md')),
    hasIndex: fs.existsSync(path.join(root, 'INDEX.md')),
    cards: cards.map(({ raw: _raw, ...rest }) => rest),
    archived: archived.map(({ raw: _raw, ...rest }) => rest),
    inboxCount,
    dimensions: {
      domain: countBy(cards, 'domain'),
      adapter: countBy(cards, 'adapter'),
      auth: countBy(cards, 'auth'),
      ops: countBy(cards, 'ops'),
      status: countBy(cards, 'status')
    },
    history,
    canUndo: history.commits.length > 1,
    blueprintCount: blueprints.length,
    updatedAt: new Date().toISOString()
  };
}

export function sendToSourceBot({ botName = '外源管理', message, sourcesDir, orcaBin } = {}) {
  const text = String(message ?? '').trim();
  if (!text) {
    return { delivered: false, mode: 'error', reason: 'Message is empty' };
  }
  const safeBotName = String(botName || '外源管理').trim();
  const cli = orcaBin || process.env.ORCA_CLI_COMMAND || 'orca';

  try {
    const rawChats = execFileSync(cli, ['bot', 'chats', '--bot', safeBotName, '--json'], {
      encoding: 'utf8',
      timeout: 4500,
      stdio: ['ignore', 'pipe', 'pipe']
    });
    const parsed = JSON.parse(rawChats);
    const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.chats) ? parsed.chats : [];
    const target = list[0];
    const chatId = target?.chatId || target?.id || target?.sessionId;
    if (chatId) {
      execFileSync(cli, ['agent', 'send', '--chat', String(chatId), text], {
        encoding: 'utf8',
        timeout: 4500,
        stdio: ['ignore', 'pipe', 'pipe']
      });
      return {
        delivered: true,
        mode: 'orca_bot',
        botName: safeBotName,
        chatId: String(chatId)
      };
    }
  } catch {
    // Fall through cleanly to local _inbox fallback
  }

  const root = resolveSourcesDir(sourcesDir);
  const inboxDir = path.join(root, '_inbox');
  fs.mkdirSync(inboxDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const fileName = `${stamp}_proposal.md`;
  const inboxPath = path.join(inboxDir, fileName);
  const content = [
    '---',
    `bot: "${safeBotName.replace(/"/g, '\\"')}"`,
    `created_at: "${new Date().toISOString()}"`,
    'mode: "inbox_fallback"',
    'status: "pending"',
    '---',
    '',
    '# 外源咨询 / 新源提案草稿',
    '',
    text,
    ''
  ].join('\n');
  fs.writeFileSync(inboxPath, content, 'utf8');

  return {
    delivered: true,
    mode: 'inbox_fallback',
    botName: safeBotName,
    inboxPath: collapseHome(inboxPath),
    resolvedInboxPath: inboxPath,
    reason: 'Orca Bot 通道暂不可达，已自动降级落盘至 _inbox/ 待治理。'
  };
}
