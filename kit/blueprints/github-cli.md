---
id: SRC-005
slug: github-cli
name: GitHub 官方 CLI（gh）
domain: code
adapter: cli
auth: oauth-keyring
ops: read+write-gated
channel: bot-isolated
version: v2.108.0
skill_version: v1.0.0
status: active
bin_path: gh
venv_path: ""
skill_path: ~/.orca/sources/skills/github-cli
repo: https://github.com/cli/cli
created_at: 2026-01-01
updated_at: 2026-12-28
---

# GitHub 官方 CLI（gh）

> [!summary] GitHub 官方命令行工具（v2.108.0），基于系统 Keyring 托管 OAuth 凭据，支持代码/仓库/Issue/PR/Commit 多维检索与只读视图查询，支持 `--json` / `--jq` 精准裁剪返回字段。

## 已验证可用能力（只读）

- `gh search repos` / `gh search code` / `gh search issues` / `gh search prs` / `gh search commits`：跨 GitHub 全站检索开源仓库、代码片段、讨论与提交记录。
- `gh repo view` / `gh issue view` / `gh pr view` / `gh release view`：查看目标仓库、Issue、PR 或 Release 的结构化详情。
- `gh api <endpoint>`（默认 GET）：只读调用 GitHub REST/GraphQL 接口并配合 `--jq` 裁剪字段。

## 写操作 / 门禁边界

- 任何变更类命令（`gh repo create`、`gh issue create`、`gh pr create/merge`、`gh release create`、`gh api -X POST/PATCH/DELETE`）均属于 **写操作门禁**，跨 Agent 严禁调用，仅限主人显式确认后执行。

## 不支持 / 已知盲区

- 私有仓库检索受当前授权账号权限范围限制；超大规模代码搜索受 GitHub Search API 速率上限约束。

## 已知坑点与排障

- **负向限定符 `--` 分隔陷阱**：使用负向过滤条件（例如 `-label:bug`、`-is:draft`）时，必须在参数前加 `--`（如 `gh search issues -- "routing" -label:bug`），否则 CLI 会将其误解析为未知命令行选项。
- **字段裁剪省 Token**：优先使用 `--json <fields> --jq <expr>` 精准提取所需字段，避免整段大 JSON 污染上下文。
- **凭据红线**：**严禁执行或回显 `gh auth token`**，OAuth 令牌始终留在系统 Keyring 中，不得导出为明文或写入文件。
