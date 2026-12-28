# Changelog

All notable changes to **Source-Hub** are documented in this file.

## [1.0.0] - 2026-12-28

### Added
- **Multi-Host Plugin Packaging**: Full `orca-plugin.json` (manifestVersion 2, `trusted-worker` + HTML dashboard panel), `.claude-plugin/plugin.json`, `.codex-plugin/plugin.json`, `.mcp.json`, and zero-dependency `package.json`.
- **Core Governance Engine (`src/core/`)**:
  - `store.mjs`: Zero-overwrite cold-start initialization, 4D source frontmatter parser/serializer, index rebuilder, Git history & commit diff reader, blueprint catalog, and `外源管理` Bot relay with `_inbox/` fallback.
  - `router.mjs`: POLICY-compliant two-column demand router (existing sources capability matrix + primary/alternatives recommendation + built-in web search sufficiency check).
  - `health.mjs`: Read-only reachability, skill path, global skill isolation leak detector, credential `0600` permission audit (zero content reads), and safe version prober avoiding macOS Keychain popup traps.
  - `audit.mjs`: Recursive privacy & secret scanner blocking hardcoded OS home paths, tokens, cookies, private keys, and sensitive credential files.
  - `renderer.mjs`: Zero-CDN progressive HTML card renderer (`index`, `detail`, `route`, `health`, `audit`) with full HTML escaping.
- **Orca Read-Only Dashboard (`src/`)**: Typed protocol (`protocol.ts`), trusted worker (`worker.ts`), and 4-tab responsive HTML/TS dashboard (`panel.html`, `panel/main.ts`) covering 4D Source Catalog, Demand Routing Simulator, Health & Privacy Audit, and 6-Source Blueprint Library with Git history viewer and Bot consultation composer.
- **CLI & Local Governance MCP (`bin/source-hub.mjs`, `mcp/`)**: Full CLI (`list`, `get`, `route`, `health`, `audit`, `blueprints`, `init`, `history`, `render`) and dual-framing (`Content-Length` + `NDJSON`) zero-dependency MCP server exposing 7 read-only governance tools.
- **Desensitized Kit & Dual-Mode Skill (`kit/`, `bot/`, `skills/`, `scripts/`)**: Complete `POLICY.md`, 6 field-verified desensitized blueprints (`douyin-open-cli`, `xiaohongshu-cli`, `deepxiv`, `zhihu-cli`, `github-cli`, `bilibili-cli`), `bot/SOUL.md`, dual-mode `skills/source-advisor/SKILL.md`, and safe dry-run-capable setup scripts.
