import path from 'node:path';
import {
  DEFAULT_KIT_DIR,
  getBlueprint,
  getSnapshot,
  getSource,
  listBlueprints,
  listSources,
  resolveSourcesDir
} from '../src/core/store.mjs';
import { routeDemand } from '../src/core/router.mjs';
import { checkHealth } from '../src/core/health.mjs';
import { runPrivacyAudit } from '../src/core/audit.mjs';
import { renderSourceCard } from '../src/core/renderer.mjs';

export const TOOL_DEFINITIONS = [
  {
    name: 'source_list',
    description:
      'Read-only list of managed external information sources with 4D taxonomy filters (domain, adapter, auth, ops, status, query). Holds zero third-party credentials.',
    inputSchema: {
      type: 'object',
      properties: {
        dir: { type: 'string', description: 'Optional override for sources directory (defaults to ~/.orca/sources)' },
        domain: { type: 'string' },
        adapter: { type: 'string' },
        auth: { type: 'string' },
        ops: { type: 'string' },
        status: { type: 'string' },
        query: { type: 'string' },
        includeArchived: { type: 'boolean' }
      }
    }
  },
  {
    name: 'source_get',
    description: 'Read-only detail lookup of a single managed source card by id or slug, including verified boundaries and pitfalls.',
    inputSchema: {
      type: 'object',
      required: ['idOrSlug'],
      properties: {
        idOrSlug: { type: 'string', description: 'Source ID (e.g. SRC-001) or slug (e.g. deepxiv)' },
        dir: { type: 'string' }
      }
    }
  },
  {
    name: 'source_route',
    description:
      'Run the POLICY two-column demand router against existing managed sources and the 6 desensitized blueprints.',
    inputSchema: {
      type: 'object',
      required: ['demand'],
      properties: {
        demand: { type: 'string', description: 'User information need or research demand' },
        dir: { type: 'string' }
      }
    }
  },
  {
    name: 'source_health',
    description:
      'Run read-only health check: binary reachability, skill paths, global skill isolation audit, and metadata-only credential permission checks (never reads secret contents).',
    inputSchema: {
      type: 'object',
      properties: {
        dir: { type: 'string' },
        probeVersion: { type: 'boolean', description: 'Safely probe --version on available binaries (skips Keychain-trapping status commands)' }
      }
    }
  },
  {
    name: 'source_audit',
    description:
      'Run recursive privacy and credential leak audit checking for hardcoded home paths, tokens, cookies, private keys, and sensitive filenames.',
    inputSchema: {
      type: 'object',
      properties: {
        targetDir: { type: 'string', description: 'Directory to audit (defaults to resolved sourcesDir)' }
      }
    }
  },
  {
    name: 'source_blueprints',
    description: 'List all 6 desensitized out-of-the-box source blueprints or fetch one blueprint by slug.',
    inputSchema: {
      type: 'object',
      properties: {
        slug: { type: 'string', description: 'Optional blueprint slug to inspect in full' }
      }
    }
  },
  {
    name: 'source_render_card',
    description: 'Render a zero-CDN progressive HTML card for index, detail, route, health, or audit views.',
    inputSchema: {
      type: 'object',
      required: ['mode'],
      properties: {
        mode: {
          type: 'string',
          enum: ['index', 'detail', 'route', 'health', 'audit']
        },
        dir: { type: 'string' },
        idOrSlug: { type: 'string' },
        demand: { type: 'string' },
        targetDir: { type: 'string' }
      }
    }
  }
];

function jsonToolResult(payload, isError = false) {
  return {
    content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
    isError
  };
}

export async function executeTool(name, args = {}) {
  const input = args && typeof args === 'object' ? args : {};
  const dir = resolveSourcesDir(input.dir);

  switch (name) {
    case 'source_list': {
      const sources = listSources(dir, {
        domain: input.domain,
        adapter: input.adapter,
        auth: input.auth,
        ops: input.ops,
        status: input.status,
        query: input.query,
        includeArchived: Boolean(input.includeArchived)
      }).map(({ raw: _raw, ...clean }) => clean);
      return jsonToolResult({ count: sources.length, sources });
    }

    case 'source_get': {
      if (!input.idOrSlug) {
        return jsonToolResult({ error: 'idOrSlug is required' }, true);
      }
      const item = getSource(dir, input.idOrSlug);
      if (!item) {
        return jsonToolResult({ error: `Source not found: ${input.idOrSlug}` }, true);
      }
      return jsonToolResult(item);
    }

    case 'source_route': {
      if (!input.demand) {
        return jsonToolResult({ error: 'demand is required' }, true);
      }
      const result = routeDemand(input.demand, {
        sources: listSources(dir, { includeArchived: false }),
        blueprints: listBlueprints(DEFAULT_KIT_DIR)
      });
      return jsonToolResult(result);
    }

    case 'source_health': {
      const report = checkHealth(dir, {
        probeVersion: Boolean(input.probeVersion)
      });
      return jsonToolResult(report);
    }

    case 'source_audit': {
      const target = input.targetDir ? path.resolve(input.targetDir) : dir;
      const report = runPrivacyAudit(target);
      return jsonToolResult(report);
    }

    case 'source_blueprints': {
      if (input.slug) {
        const bp = getBlueprint(DEFAULT_KIT_DIR, input.slug);
        if (!bp) {
          return jsonToolResult({ error: `Blueprint not found: ${input.slug}` }, true);
        }
        return jsonToolResult(bp);
      }
      const blueprints = listBlueprints(DEFAULT_KIT_DIR).map(({ raw: _raw, ...clean }) => clean);
      return jsonToolResult({ count: blueprints.length, blueprints });
    }

    case 'source_render_card': {
      const mode = input.mode || 'index';
      let data = {};
      if (mode === 'detail') {
        data =
          getSource(dir, input.idOrSlug) ||
          getBlueprint(DEFAULT_KIT_DIR, input.idOrSlug) ||
          {};
      } else if (mode === 'route') {
        data = routeDemand(input.demand || '', {
          sources: listSources(dir, { includeArchived: false }),
          blueprints: listBlueprints(DEFAULT_KIT_DIR)
        });
      } else if (mode === 'health') {
        data = checkHealth(dir);
      } else if (mode === 'audit') {
        data = runPrivacyAudit(input.targetDir ? path.resolve(input.targetDir) : dir);
      } else {
        data = getSnapshot(dir, DEFAULT_KIT_DIR);
      }
      const html = renderSourceCard({ mode, data });
      return {
        content: [{ type: 'text', text: html }],
        isError: false
      };
    }

    default:
      return jsonToolResult({ error: `Unknown tool: ${name}` }, true);
  }
}
