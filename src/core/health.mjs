import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { collapseHome, expandHome, listSources, resolveSourcesDir } from './store.mjs';

const KNOWN_CREDENTIAL_RULES = {
  'xiaohongshu-cli': {
    defaultPath: '~/.xiaohongshu-cli/cookies.json',
    keychainPopupOnMissingStatus: true,
    safeVersionArgs: ['--version']
  },
  'bilibili-cli': {
    defaultPath: '~/.bilibili-cli/credential.json',
    keychainPopupOnMissingStatus: true,
    safeVersionArgs: ['--version']
  },
  deepxiv: {
    defaultPath: '~/.env',
    envKey: 'DEEPXIV_TOKEN',
    keychainPopupOnMissingStatus: false,
    safeVersionArgs: ['--version']
  },
  'douyin-open-cli': {
    defaultPath: '',
    keychainPopupOnMissingStatus: false,
    safeVersionArgs: ['--version']
  },
  'zhihu-cli': {
    defaultPath: '',
    keychainPopupOnMissingStatus: false,
    safeVersionArgs: ['--version']
  },
  'github-cli': {
    defaultPath: '',
    keychainPopupOnMissingStatus: false,
    safeVersionArgs: ['--version']
  }
};

const KNOWN_SOURCE_SKILL_PATTERNS = [
  'douyin-open-cli',
  'douyin',
  'xiaohongshu-cli',
  'xiaohongshu',
  'xhs',
  'deepxiv',
  'zhihu-cli',
  'zhihu',
  'github-cli',
  'bilibili-cli',
  'bilibili',
  'bili'
];

function findExecutableInPath(binName, envPath) {
  const searchPath = envPath ?? process.env.PATH ?? '';
  const parts = searchPath.split(path.delimiter).filter(Boolean);
  for (const dir of parts) {
    const candidate = path.join(dir, binName);
    try {
      fs.accessSync(candidate, fs.constants.X_OK);
      return candidate;
    } catch {
      // continue
    }
  }
  return null;
}

function checkBinary(binPath, envPath) {
  if (!binPath) {
    return { configured: false, ok: false, resolved: '', message: '未配置 bin_path' };
  }
  const expanded = expandHome(binPath);
  const looksLikePath = expanded.includes(path.sep) || binPath.startsWith('~') || binPath.startsWith('.');
  if (looksLikePath) {
    if (!fs.existsSync(expanded)) {
      return {
        configured: true,
        ok: false,
        resolved: collapseHome(expanded),
        message: `可执行文件不存在：${collapseHome(expanded)}`
      };
    }
    try {
      fs.accessSync(expanded, fs.constants.X_OK);
      return {
        configured: true,
        ok: true,
        resolved: collapseHome(expanded),
        actualPath: expanded,
        message: '可执行文件就绪'
      };
    } catch {
      return {
        configured: true,
        ok: false,
        resolved: collapseHome(expanded),
        message: `文件存在但缺少执行权限：${collapseHome(expanded)}`
      };
    }
  }
  const found = findExecutableInPath(expanded, envPath);
  if (found) {
    return {
      configured: true,
      ok: true,
      resolved: collapseHome(found),
      actualPath: found,
      message: '已在 PATH 中定位可执行文件'
    };
  }
  return {
    configured: true,
    ok: false,
    resolved: binPath,
    message: `未在 PATH 中找到命令：${binPath}`
  };
}

function checkSkillPath(skillPath, rootDir) {
  if (!skillPath) {
    return { configured: false, ok: true, resolved: '', message: '未声明独立 skill_path（可选）' };
  }
  const expanded = skillPath.startsWith('~') || path.isAbsolute(skillPath)
    ? expandHome(skillPath)
    : path.resolve(rootDir, skillPath);
  const exists = fs.existsSync(expanded);
  return {
    configured: true,
    ok: exists,
    resolved: collapseHome(expanded),
    message: exists ? '隔离 Skill 路径存在' : `Skill 路径缺失：${collapseHome(expanded)}`
  };
}

function checkCredentialMeta(source, credPathOverrides = {}) {
  const rule = KNOWN_CREDENTIAL_RULES[source.slug] || null;
  const rawCredPath =
    credPathOverrides[source.slug] ||
    source.cred_path ||
    (rule && rule.defaultPath) ||
    '';

  if (!rawCredPath) {
    const authLower = String(source.auth || 'none').toLowerCase();
    const isKeychain = authLower.includes('keychain') || authLower.includes('keyring');
    return {
      applicable: false,
      exists: isKeychain ? null : true,
      modeOk: true,
      mode: null,
      path: '',
      keychainPopupRisk: false,
      message: isKeychain
        ? '凭据由系统 Keychain/Keyring 托管，无明文落盘文件'
        : '无需本地明文凭据文件'
    };
  }

  const expanded = expandHome(rawCredPath);
  if (!fs.existsSync(expanded)) {
    const hasEnvFallback = Boolean(rule?.envKey && process.env[rule.envKey]);
    return {
      applicable: true,
      exists: hasEnvFallback,
      modeOk: true,
      mode: null,
      path: collapseHome(expanded),
      keychainPopupRisk: Boolean(rule?.keychainPopupOnMissingStatus),
      message: hasEnvFallback
        ? `检测到环境变量 ${rule.envKey}（未读取值）`
        : rule?.keychainPopupOnMissingStatus
          ? `凭据文件未就绪（${collapseHome(expanded)}）；已跳过 status 探测以避免触发 macOS Keychain 弹窗`
          : `凭据文件未找到：${collapseHome(expanded)}`
    };
  }

  // Strictly metadata-only: NEVER read credential file contents!
  const stat = fs.statSync(expanded);
  const perm = stat.mode & 0o777;
  const permOctal = '0' + perm.toString(8).padStart(3, '0');
  const modeOk = process.platform === 'win32' ? true : (perm & 0o077) === 0;
  return {
    applicable: true,
    exists: true,
    modeOk,
    mode: permOctal,
    path: collapseHome(expanded),
    keychainPopupRisk: false,
    message: modeOk
      ? `凭据文件已存在且权限安全（${permOctal}，未读取内容）`
      : `凭据文件权限过宽（当前 ${permOctal}，建议 chmod 600，未读取内容）`
  };
}

function checkGlobalIsolation(globalSkillDirs, sources) {
  const managedTokens = new Set([
    ...KNOWN_SOURCE_SKILL_PATTERNS,
    ...sources.map((s) => String(s.slug || '').toLowerCase()).filter(Boolean)
  ]);
  const leaks = [];
  const scannedDirs = [];

  for (const rawDir of globalSkillDirs) {
    const expanded = expandHome(rawDir);
    if (!expanded || !fs.existsSync(expanded)) {
      scannedDirs.push({ dir: collapseHome(expanded), exists: false, entries: 0 });
      continue;
    }
    const entries = fs.readdirSync(expanded, { withFileTypes: true });
    scannedDirs.push({ dir: collapseHome(expanded), exists: true, entries: entries.length });

    for (const entry of entries) {
      const name = entry.name;
      if (name.startsWith('.')) continue;
      const lower = name.toLowerCase();
      if (lower === 'source-advisor') continue;
      const matched =
        managedTokens.has(lower) ||
        Array.from(managedTokens).some((tok) => tok.length >= 4 && (lower === tok || lower.includes(tok)));
      if (matched) {
        leaks.push({
          dir: collapseHome(expanded),
          entry: name,
          reason: '单源 CLI Skill 泄露至全局目录，违反双通道物理隔离原则（全局仅允许 source-advisor）。'
        });
      }
    }
  }

  return {
    ok: leaks.length === 0,
    scannedDirs,
    leaks
  };
}

function probeSafeVersion(source, binCheck, credCheck) {
  const rule = KNOWN_CREDENTIAL_RULES[source.slug];
  if (rule?.keychainPopupOnMissingStatus && !credCheck.exists) {
    return {
      probed: false,
      skipped: true,
      reason: 'credential_missing_skip_keychain_trap',
      version: ''
    };
  }
  if (!binCheck.ok || !binCheck.actualPath) {
    return { probed: false, skipped: true, reason: 'binary_unavailable', version: '' };
  }
  const args = rule?.safeVersionArgs || ['--version'];
  try {
    const out = execFileSync(binCheck.actualPath, args, {
      encoding: 'utf8',
      timeout: 2500,
      stdio: ['ignore', 'pipe', 'pipe']
    }).trim();
    const firstLine = out.split('\n')[0]?.slice(0, 120) || '';
    return { probed: true, skipped: false, ok: true, version: firstLine };
  } catch (err) {
    return {
      probed: true,
      skipped: false,
      ok: false,
      version: '',
      error: err instanceof Error ? err.message.split('\n')[0] : String(err)
    };
  }
}

export function checkHealth(
  dir,
  {
    botSkillsDir,
    globalSkillDirs,
    probeVersion = false,
    envPath,
    credPathOverrides = {}
  } = {}
) {
  const root = resolveSourcesDir(dir);
  const sources = listSources(root, { includeArchived: false });
  const effectiveGlobalDirs = Array.isArray(globalSkillDirs)
    ? globalSkillDirs
    : [
        path.join(os.homedir(), '.agents', 'skills'),
        path.join(os.homedir(), '.gemini', 'config', 'skills')
      ];
  const effectiveBotSkillsDir = botSkillsDir ? expandHome(botSkillsDir) : path.join(root, 'skills');

  const items = sources.map((source) => {
    const binCheck = checkBinary(source.bin_path, envPath);
    const skillCheck = checkSkillPath(source.skill_path, root);
    const credCheck = checkCredentialMeta(source, credPathOverrides);
    const versionCheck = probeVersion
      ? probeSafeVersion(source, binCheck, credCheck)
      : { probed: false, skipped: true, reason: 'probe_disabled', version: '' };

    const issues = [];
    let status = 'healthy';

    if (binCheck.configured && !binCheck.ok) {
      status = 'error';
      issues.push(binCheck.message);
    }
    if (skillCheck.configured && !skillCheck.ok) {
      if (status !== 'error') status = 'warn';
      issues.push(skillCheck.message);
    }
    if (credCheck.applicable && !credCheck.exists) {
      if (status === 'healthy') status = 'warn';
      issues.push(credCheck.message);
    } else if (credCheck.applicable && !credCheck.modeOk) {
      if (status === 'healthy') status = 'warn';
      issues.push(credCheck.message);
    }
    if (versionCheck.probed && !versionCheck.ok) {
      if (status === 'healthy') status = 'warn';
      issues.push(`版本探测失败：${versionCheck.error || 'unknown'}`);
    }

    return {
      id: source.id,
      slug: source.slug,
      name: source.name,
      adapter: source.adapter,
      auth: source.auth,
      declaredVersion: source.version,
      status,
      bin: {
        configured: binCheck.configured,
        ok: binCheck.ok,
        resolved: binCheck.resolved,
        message: binCheck.message
      },
      skill: skillCheck,
      credential: credCheck,
      versionProbe: versionCheck,
      issues
    };
  });

  const isolation = checkGlobalIsolation(effectiveGlobalDirs, sources);
  const summary = {
    total: items.length,
    healthy: items.filter((i) => i.status === 'healthy').length,
    warn: items.filter((i) => i.status === 'warn').length,
    error: items.filter((i) => i.status === 'error').length,
    isolationOk: isolation.ok,
    leakCount: isolation.leaks.length
  };

  return {
    sourcesDir: collapseHome(root),
    botSkillsDir: collapseHome(effectiveBotSkillsDir),
    botSkillsDirExists: fs.existsSync(effectiveBotSkillsDir),
    summary,
    isolation,
    items,
    checkedAt: new Date().toISOString()
  };
}
