import fs from 'node:fs';
import path from 'node:path';

const SKIP_DIRS = new Set(['.git', 'node_modules', '.orca', 'dist']);

const BINARY_EXTS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.ico',
  '.bmp',
  '.svgz',
  '.zip',
  '.tar',
  '.gz',
  '.tgz',
  '.7z',
  '.pdf',
  '.woff',
  '.woff2',
  '.ttf',
  '.eot',
  '.mp3',
  '.mp4',
  '.mov',
  '.avi',
  '.sqlite',
  '.db'
]);

const SENSITIVE_BASENAMES = new Set([
  'cookies.json',
  'credential.json',
  'credentials.json',
  '.env',
  '.env.local',
  '.env.production',
  '.env.development',
  'id_rsa',
  'id_ed25519'
]);

const SENSITIVE_EXTS = new Set(['.pem', '.key', '.p12', '.pfx']);

// Build detection patterns dynamically so audit.mjs never triggers false positives on itself.
const UNIX_HOME_RE = new RegExp('(?:/' + 'Users|/' + 'home)/([A-Za-z0-9._-]+)/', 'g');
const WIN_HOME_RE = new RegExp('[A-Za-z]:\\\\' + 'Users\\\\([A-Za-z0-9._-]+)\\\\', 'g');

const SECRET_RULES = [
  {
    id: 'github-token',
    label: 'GitHub Token',
    regex: new RegExp('\\b(?:gh' + 'p|gh' + 'o)_[A-Za-z0-9]{20,}\\b', 'g')
  },
  {
    id: 'github-pat',
    label: 'GitHub Fine-Grained PAT',
    regex: new RegExp('\\bgithub_' + 'pat_[A-Za-z0-9_]{20,}\\b', 'g')
  },
  {
    id: 'api-secret-key',
    label: 'API Secret Key (sk-*)',
    regex: new RegExp('\\bsk' + '-[A-Za-z0-9_-]{20,}\\b', 'g')
  },
  {
    id: 'aws-access-key',
    label: 'AWS Access Key ID',
    regex: new RegExp('\\bAK' + 'IA[0-9A-Z]{16}\\b', 'g')
  },
  {
    id: 'private-key-block',
    label: 'Private Key Block',
    regex: new RegExp('BEG' + 'IN [A-Z0-9 ]*PRI' + 'VATE KEY', 'g')
  },
  {
    id: 'cookie-sessdata',
    label: 'Bilibili SESSDATA Cookie',
    regex: new RegExp('\\bSESS' + 'DATA=[^\\s\'"&;]{6,}', 'g')
  },
  {
    id: 'cookie-bilijct',
    label: 'Bilibili bili_jct Cookie',
    regex: new RegExp('\\bbili_' + 'jct=[^\\s\'"&;]{6,}', 'g')
  },
  {
    id: 'cookie-websession',
    label: 'XHS web_session Cookie',
    regex: new RegExp('\\bweb_' + 'session=[^\\s\'"&;]{6,}', 'g')
  },
  {
    id: 'cookie-a1',
    label: 'Platform a1 Session Cookie',
    regex: new RegExp('\\ba' + '1=[A-Za-z0-9]{16,}', 'g')
  }
];

const EMAIL_RE = /\b[A-Za-z0-9._%+-]+@([A-Za-z0-9.-]+\.[A-Za-z]{2,})\b/g;
const SAFE_EMAIL_DOMAINS = new Set([
  'example.com',
  'example.org',
  'example.net',
  'local.invalid',
  'users.noreply.github.com',
  'noreply.github.com'
]);

const PHONE_RE = /(?<!\d)1[3-9]\d{9}(?!\d)/g;

function redact(value) {
  const str = String(value || '');
  if (str.length <= 10) return '[REDACTED]';
  return str.slice(0, 4) + '***' + str.slice(-3);
}

function walkFiles(rootDir, currentDir, out) {
  const entries = fs.readdirSync(currentDir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      walkFiles(rootDir, path.join(currentDir, entry.name), out);
    } else if (entry.isFile()) {
      if (entry.name === '.git') continue;
      const fullPath = path.join(currentDir, entry.name);
      const relPath = path.relative(rootDir, fullPath).split(path.sep).join('/');
      out.push({ fullPath, relPath, baseName: entry.name });
    }
  }
}

export function runPrivacyAudit(targetDir = '.') {
  const root = path.resolve(targetDir);
  const errors = [];
  const warnings = [];
  let scannedFiles = 0;

  if (!fs.existsSync(root)) {
    return {
      ok: false,
      targetDir: root,
      scannedFiles: 0,
      errors: [{ file: '.', line: 0, rule: 'missing-target', message: '目标目录不存在' }],
      warnings: []
    };
  }

  const files = [];
  const stat = fs.statSync(root);
  if (stat.isFile()) {
    files.push({ fullPath: root, relPath: path.basename(root), baseName: path.basename(root) });
  } else {
    walkFiles(root, root, files);
  }

  for (const { fullPath, relPath, baseName } of files) {
    const ext = path.extname(baseName).toLowerCase();
    if (SENSITIVE_BASENAMES.has(baseName.toLowerCase()) || SENSITIVE_EXTS.has(ext)) {
      errors.push({
        file: relPath,
        line: 0,
        rule: 'sensitive-filename',
        message: `禁止存在或提交敏感凭据文件：${baseName}`
      });
      continue;
    }

    if (BINARY_EXTS.has(ext)) continue;

    let fileStat;
    try {
      fileStat = fs.statSync(fullPath);
    } catch {
      continue;
    }
    if (fileStat.size > 2 * 1024 * 1024) continue;

    let content;
    try {
      content = fs.readFileSync(fullPath, 'utf8');
    } catch {
      continue;
    }
    if (content.includes('\u0000')) continue;
    scannedFiles += 1;

    const lines = content.replace(/\r\n/g, '\n').split('\n');
    for (let i = 0; i < lines.length; i++) {
      const lineNo = i + 1;
      const line = lines[i];

      UNIX_HOME_RE.lastIndex = 0;
      let m;
      while ((m = UNIX_HOME_RE.exec(line)) !== null) {
        errors.push({
          file: relPath,
          line: lineNo,
          rule: 'hardcoded-home-path',
          message: `检测到硬编码系统宿主路径，请改用 ~/ 写法（${redact(m[0])}）`
        });
      }

      WIN_HOME_RE.lastIndex = 0;
      while ((m = WIN_HOME_RE.exec(line)) !== null) {
        errors.push({
          file: relPath,
          line: lineNo,
          rule: 'hardcoded-home-path',
          message: `检测到硬编码 Windows 用户目录路径，请改用 ~/ 写法（${redact(m[0])}）`
        });
      }

      for (const rule of SECRET_RULES) {
        rule.regex.lastIndex = 0;
        while ((m = rule.regex.exec(line)) !== null) {
          errors.push({
            file: relPath,
            line: lineNo,
            rule: rule.id,
            message: `检测到疑似敏感凭据（${rule.label}）：${redact(m[0])}`
          });
        }
      }

      EMAIL_RE.lastIndex = 0;
      while ((m = EMAIL_RE.exec(line)) !== null) {
        const domain = String(m[1] || '').toLowerCase();
        if (!SAFE_EMAIL_DOMAINS.has(domain)) {
          warnings.push({
            file: relPath,
            line: lineNo,
            rule: 'personal-email',
            message: `检测到疑似个人邮箱（@${domain}），请确认是否为公开脱敏信息`
          });
        }
      }

      PHONE_RE.lastIndex = 0;
      while ((m = PHONE_RE.exec(line)) !== null) {
        warnings.push({
          file: relPath,
          line: lineNo,
          rule: 'phone-number',
          message: `检测到疑似手机号片段（${redact(m[0])}），请确认非真实个人号码`
        });
      }

      if (line.length > 4000 && /^\s*[\[{].*"[^"]+"\s*:/.test(line)) {
        warnings.push({
          file: relPath,
          line: lineNo,
          rule: 'oversized-inline-json',
          message: `单行超长 JSON 文本（${line.length} 字符），疑似夹带原始抓取数据`
        });
      }
    }
  }

  return {
    ok: errors.length === 0,
    scannedFiles,
    errors,
    warnings
  };
}
