export interface SourceBoundaries {
  available: string[];
  writeGated: string[];
  unsupported: string[];
  pitfalls: string[];
}

export interface SourceCard {
  id: string;
  slug: string;
  name: string;
  domain: string;
  adapter: string;
  auth: string;
  ops: string;
  channel: string;
  version: string;
  skill_version: string;
  status: string;
  bin_path: string;
  venv_path: string;
  skill_path: string;
  repo: string;
  created_at: string;
  updated_at: string;
  cred_path: string;
  archived: boolean;
  summary: string;
  boundaries: SourceBoundaries;
  body: string;
  raw?: string;
  filePath?: string;
  isBlueprint?: boolean;
}

export interface GitCommit {
  hash: string;
  shortHash: string;
  date: string;
  author: string;
  subject: string;
}

export interface GitHistory {
  available: boolean;
  commits: GitCommit[];
}

export interface GitDiffResult {
  ok: boolean;
  hash: string;
  diff: string;
  truncated?: boolean;
  error?: string;
}

export interface SourceSnapshot {
  sourcesDir: string;
  resolvedSourcesDir: string;
  exists: boolean;
  hasPolicy: boolean;
  hasIndex: boolean;
  cards: SourceCard[];
  archived: SourceCard[];
  inboxCount: number;
  dimensions: {
    domain: Record<string, number>;
    adapter: Record<string, number>;
    auth: Record<string, number>;
    ops: Record<string, number>;
    status: Record<string, number>;
  };
  history: GitHistory;
  canUndo: boolean;
  blueprintCount: number;
  updatedAt: string;
}

export interface RouteCandidate {
  kind?: 'source' | 'blueprint' | 'web_search';
  id: string;
  slug: string;
  name: string;
  domain: string;
  adapter: string;
  auth: string;
  ops: string;
  status: string;
  grade: string;
  score: number;
  friction: number;
  matchedKeywords: string[];
  caveats: string[];
  rationale: string;
}

export interface RouteResult {
  demand: string;
  webSearchSufficient: boolean;
  existingEvaluation: RouteCandidate[];
  recommendation: {
    primary: RouteCandidate | null;
    alternatives: RouteCandidate[];
  };
  nextStep: string;
}

export interface HealthItem {
  id: string;
  slug: string;
  name: string;
  adapter: string;
  auth: string;
  declaredVersion: string;
  status: 'healthy' | 'warn' | 'error';
  bin: {
    configured: boolean;
    ok: boolean;
    resolved: string;
    message: string;
  };
  skill: {
    configured: boolean;
    ok: boolean;
    resolved: string;
    message: string;
  };
  credential: {
    applicable: boolean;
    exists: boolean | null;
    modeOk: boolean;
    mode: string | null;
    path: string;
    keychainPopupRisk: boolean;
    message: string;
  };
  versionProbe: {
    probed: boolean;
    skipped: boolean;
    ok?: boolean;
    reason?: string;
    version: string;
    error?: string;
  };
  issues: string[];
}

export interface HealthReport {
  sourcesDir: string;
  botSkillsDir: string;
  botSkillsDirExists: boolean;
  summary: {
    total: number;
    healthy: number;
    warn: number;
    error: number;
    isolationOk: boolean;
    leakCount: number;
  };
  isolation: {
    ok: boolean;
    scannedDirs: { dir: string; exists: boolean; entries: number }[];
    leaks: { dir: string; entry: string; reason: string }[];
  };
  items: HealthItem[];
  checkedAt: string;
}

export interface AuditFinding {
  file: string;
  line: number;
  rule: string;
  message: string;
}

export interface AuditReport {
  ok: boolean;
  scannedFiles: number;
  errors: AuditFinding[];
  warnings: AuditFinding[];
}

export interface BlueprintsResponse {
  count: number;
  blueprints: SourceCard[];
  selected?: SourceCard | null;
}

export interface SendToBotResult {
  delivered: boolean;
  mode: 'orca_bot' | 'inbox_fallback' | 'error';
  botName?: string;
  chatId?: string;
  inboxPath?: string;
  resolvedInboxPath?: string;
  reason?: string;
}

export interface SettingsStatus {
  sourcesDir: string;
  configuredSourcesDir: string;
  botName: string;
  exists: boolean;
  readOnlyDashboard: true;
}

declare module 'orca' {
  interface PluginRequests {
    'source.snapshot': { input?: { dir?: string }; output: SourceSnapshot };
    'source.get': { input: { idOrSlug: string; dir?: string }; output: SourceCard | null };
    'source.route': { input: { demand: string; dir?: string }; output: RouteResult };
    'source.health': {
      input?: {
        dir?: string;
        probeVersion?: boolean;
        globalSkillDirs?: string[];
        credPathOverrides?: Record<string, string>;
      };
      output: HealthReport;
    };
    'source.audit': { input?: { targetDir?: string }; output: AuditReport };
    'source.blueprints': { input?: { slug?: string }; output: BlueprintsResponse };
    'source.history': { input?: { dir?: string; limit?: number }; output: GitHistory };
    'source.diff': { input?: { dir?: string; hash?: string }; output: GitDiffResult };
    'source.sendToBot': {
      input: { message: string; botName?: string; dir?: string };
      output: SendToBotResult;
    };
    'source.settingsStatus': { input?: { dir?: string }; output: SettingsStatus };
  }

  interface PluginPanelEvents {
    'source.updated': {
      sourcesDir: string;
      activeCount: number;
      updatedAt: string;
    };
  }
}
