#!/usr/bin/env node
import path from 'node:path';
import {
  DEFAULT_KIT_DIR,
  getBlueprint,
  getHistory,
  getSnapshot,
  getSource,
  initStoreIfNeeded,
  listBlueprints,
  listSources,
  resolveSourcesDir
} from '../src/core/store.mjs';
import { routeDemand } from '../src/core/router.mjs';
import { checkHealth } from '../src/core/health.mjs';
import { runPrivacyAudit } from '../src/core/audit.mjs';
import { renderSourceCard } from '../src/core/renderer.mjs';

function printHelp() {
  console.log(`Source-Hub CLI (v1.0.0)
Zero-dependency External Information Source Governance & Routing CLI

Usage:
  source-hub <command> [args] [options]

Commands:
  list                     List managed sources with 4D filters
  get <id|slug>            Show full details for one managed source
  route <demand...>        Evaluate existing sources and recommend routing
  health                   Run read-only health & global isolation check
  audit [dir]              Run recursive privacy & credential leak audit (exits 1 on errors)
  blueprints [slug]        List all 6 desensitized blueprints or inspect one
  init [dir]               Zero-overwrite cold-start initialize a Source-Hub store
  history                  Show Git commit history of the Source-Hub store
  render                   Render a self-contained HTML card (index|detail|route|health|audit)

Options:
  --dir <path>             Override sources directory (default: ~/.orca/sources)
  --json                   Output machine-readable JSON
  --domain <val>           Filter by domain (list)
  --adapter <val>          Filter by adapter (list)
  --auth <val>             Filter by auth mode (list)
  --ops <val>              Filter by ops permission (list)
  --status <val>           Filter by status (list)
  --query <text>           Keyword filter (list)
  --include-archived       Include archived sources (list)
  --seed-blueprints        Copy kit blueprints into empty sources/ during init
  --probe-version          Run safe --version probe during health check
  --limit <n>              Commit limit for history (default: 15)
  --mode <name>            Render mode: index|detail|route|health|audit
  --id <id|slug>           Source id/slug for render --mode detail
  --demand <text>          Demand text for render --mode route
  -h, --help               Show this help message
`);
}

function parseCliArgs(argv) {
  const positionals = [];
  const flags = {
    dir: '',
    json: false,
    help: false,
    domain: '',
    adapter: '',
    auth: '',
    ops: '',
    status: '',
    query: '',
    includeArchived: false,
    seedBlueprints: false,
    probeVersion: false,
    limit: 15,
    mode: 'index',
    id: '',
    demand: ''
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '-h' || arg === '--help') flags.help = true;
    else if (arg === '--json') flags.json = true;
    else if (arg === '--include-archived') flags.includeArchived = true;
    else if (arg === '--seed-blueprints') flags.seedBlueprints = true;
    else if (arg === '--probe-version') flags.probeVersion = true;
    else if (arg === '--dir' && argv[i + 1]) flags.dir = argv[++i];
    else if (arg === '--domain' && argv[i + 1]) flags.domain = argv[++i];
    else if (arg === '--adapter' && argv[i + 1]) flags.adapter = argv[++i];
    else if (arg === '--auth' && argv[i + 1]) flags.auth = argv[++i];
    else if (arg === '--ops' && argv[i + 1]) flags.ops = argv[++i];
    else if (arg === '--status' && argv[i + 1]) flags.status = argv[++i];
    else if (arg === '--query' && argv[i + 1]) flags.query = argv[++i];
    else if (arg === '--limit' && argv[i + 1]) flags.limit = Number(argv[++i]) || 15;
    else if (arg === '--mode' && argv[i + 1]) flags.mode = argv[++i];
    else if (arg === '--id' && argv[i + 1]) flags.id = argv[++i];
    else if (arg === '--demand' && argv[i + 1]) flags.demand = argv[++i];
    else positionals.push(arg);
  }
  return { command: positionals[0] || '', rest: positionals.slice(1), flags };
}

function formatTable(items) {
  if (items.length === 0) return '(empty)';
  return items
    .map(
      (s) =>
        `${s.id}\t${s.slug}\t[${s.domain}/${s.adapter}/${s.auth}/${s.ops}]\t(${s.status})\t${s.name}`
    )
    .join('\n');
}

function main() {
  const { command, rest, flags } = parseCliArgs(process.argv.slice(2));
  if (flags.help || !command) {
    printHelp();
    process.exit(0);
  }

  const sourcesDir = resolveSourcesDir(flags.dir);

  switch (command) {
    case 'list': {
      const items = listSources(sourcesDir, {
        domain: flags.domain,
        adapter: flags.adapter,
        auth: flags.auth,
        ops: flags.ops,
        status: flags.status,
        query: flags.query,
        includeArchived: flags.includeArchived
      }).map(({ raw: _raw, ...clean }) => clean);
      if (flags.json) {
        console.log(JSON.stringify({ sourcesDir, count: items.length, sources: items }, null, 2));
      } else {
        console.log(formatTable(items));
      }
      return;
    }

    case 'get': {
      const key = rest[0] || flags.id;
      if (!key) {
        console.error('Usage: source-hub get <id|slug>');
        process.exit(1);
      }
      const item = getSource(sourcesDir, key);
      if (!item) {
        console.error(`Source not found: ${key}`);
        process.exit(1);
      }
      if (flags.json) {
        console.log(JSON.stringify(item, null, 2));
      } else {
        console.log(item.raw);
      }
      return;
    }

    case 'route': {
      const demand = rest.join(' ').trim() || flags.demand;
      if (!demand) {
        console.error('Usage: source-hub route <demand>');
        process.exit(1);
      }
      const sources = listSources(sourcesDir, { includeArchived: false });
      const blueprints = listBlueprints(DEFAULT_KIT_DIR);
      const result = routeDemand(demand, { sources, blueprints });
      if (flags.json) {
        console.log(JSON.stringify(result, null, 2));
      } else {
        console.log(`需求: ${result.demand}`);
        console.log(`主推荐: ${result.recommendation.primary?.name} (${result.recommendation.primary?.grade})`);
        console.log(`理由: ${result.recommendation.primary?.rationale}`);
        if (result.recommendation.alternatives.length > 0) {
          console.log('备选:');
          for (const alt of result.recommendation.alternatives) {
            console.log(`  - ${alt.name} [${alt.kind}]: ${alt.rationale}`);
          }
        }
        console.log(`下一步: ${result.nextStep}`);
      }
      return;
    }

    case 'health': {
      const report = checkHealth(sourcesDir, { probeVersion: flags.probeVersion });
      if (flags.json) {
        console.log(JSON.stringify(report, null, 2));
      } else {
        console.log(
          `Health: total=${report.summary.total} healthy=${report.summary.healthy} warn=${report.summary.warn} error=${report.summary.error} isolation=${report.summary.isolationOk ? 'OK' : 'LEAK(' + report.summary.leakCount + ')'}`
        );
        for (const item of report.items) {
          console.log(`- [${item.status}] ${item.id} ${item.slug}: ${item.issues.join('; ') || 'OK'}`);
        }
        for (const leak of report.isolation.leaks) {
          console.log(`! [ISOLATION LEAK] ${leak.dir}/${leak.entry}: ${leak.reason}`);
        }
      }
      return;
    }

    case 'audit': {
      const target = rest[0] || flags.dir || '.';
      const report = runPrivacyAudit(path.resolve(target));
      if (flags.json) {
        console.log(JSON.stringify(report, null, 2));
      } else {
        console.log(
          `Audit ${report.ok ? 'PASS' : 'FAIL'}: scanned=${report.scannedFiles} errors=${report.errors.length} warnings=${report.warnings.length}`
        );
        for (const err of report.errors) {
          console.log(`  [ERROR] ${err.file}${err.line ? ':' + err.line : ''} (${err.rule}) ${err.message}`);
        }
        for (const warn of report.warnings) {
          console.log(`  [WARN]  ${warn.file}${warn.line ? ':' + warn.line : ''} (${warn.rule}) ${warn.message}`);
        }
      }
      process.exit(report.ok ? 0 : 1);
    }

    case 'blueprints': {
      const slug = rest[0];
      if (slug) {
        const bp = getBlueprint(DEFAULT_KIT_DIR, slug);
        if (!bp) {
          console.error(`Blueprint not found: ${slug}`);
          process.exit(1);
        }
        if (flags.json) {
          console.log(JSON.stringify(bp, null, 2));
        } else {
          console.log(bp.raw);
        }
        return;
      }
      const list = listBlueprints(DEFAULT_KIT_DIR).map(({ raw: _raw, ...clean }) => clean);
      if (flags.json) {
        console.log(JSON.stringify({ count: list.length, blueprints: list }, null, 2));
      } else {
        console.log(formatTable(list));
      }
      return;
    }

    case 'init': {
      const targetDir = rest[0] || flags.dir || sourcesDir;
      const res = initStoreIfNeeded(targetDir, DEFAULT_KIT_DIR, {
        seedBlueprints: flags.seedBlueprints
      });
      if (flags.json) {
        console.log(JSON.stringify(res, null, 2));
      } else {
        console.log(
          `Initialized Source-Hub store at ${res.dir} (seededBlueprints=${res.seededBlueprints}, git=${res.gitInitialized})`
        );
      }
      return;
    }

    case 'history': {
      const hist = getHistory(sourcesDir, flags.limit);
      if (flags.json) {
        console.log(JSON.stringify(hist, null, 2));
      } else if (!hist.available || hist.commits.length === 0) {
        console.log('(no git history)');
      } else {
        for (const c of hist.commits) {
          console.log(`${c.shortHash}  ${c.date}  ${c.subject}`);
        }
      }
      return;
    }

    case 'render': {
      const mode = flags.mode || 'index';
      let data = {};
      if (mode === 'detail') {
        const key = flags.id || rest[0];
        data = getSource(sourcesDir, key) || getBlueprint(DEFAULT_KIT_DIR, key) || {};
      } else if (mode === 'route') {
        const demand = flags.demand || rest.join(' ');
        data = routeDemand(demand, {
          sources: listSources(sourcesDir),
          blueprints: listBlueprints(DEFAULT_KIT_DIR)
        });
      } else if (mode === 'health') {
        data = checkHealth(sourcesDir, { probeVersion: flags.probeVersion });
      } else if (mode === 'audit') {
        data = runPrivacyAudit(path.resolve(rest[0] || sourcesDir));
      } else {
        data = getSnapshot(sourcesDir, DEFAULT_KIT_DIR);
      }
      const html = renderSourceCard({ mode, data });
      if (flags.json) {
        console.log(JSON.stringify({ mode, html }, null, 2));
      } else {
        console.log(html);
      }
      return;
    }

    default: {
      console.error(`Unknown command: ${command}`);
      printHelp();
      process.exit(1);
    }
  }
}

main();
