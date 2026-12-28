---
id: SRC-004
slug: zhihu-cli
name: 知乎官方 CLI
domain: qa
adapter: cli
auth: keychain
ops: read+write-gated
channel: bot-isolated
version: v0.8.0
skill_version: v0.8.1
status: active
bin_path: ~/.local/bin/zhihu
venv_path: ""
skill_path: ~/.orca/sources/skills/zhihu-cli
repo: https://github.com/zhihu/zhihu-cli
created_at: 2026-01-01
updated_at: 2026-12-28
---

# 知乎官方 CLI（zhihu-cli）

> [!summary] 知乎官方命令行工具（CLI v0.8.0 / Skill v0.8.1），采用 manifest + SHA-256 校验隔离安装与 macOS Keychain 零明文凭据托管，支持站内/全网搜索、热榜、问题/回答全文、个人资料、知识库与配额查询。

## 已验证可用能力（只读）

- `zhihu search zhihu "<query>"` / `zhihu search global "<query>"`：检索知乎站内内容或全网聚合结果。
- `zhihu hot`：获取知乎实时热榜议题。
- `zhihu question <id>` 与 `zhihu answer <id>`：拉取问题详情与高赞回答完整正文。
- `zhihu me` / `zhihu knowledge` / `zhihu quota`：查询当前账号状态、知识库条目与接口配额。

## 写操作 / 门禁边界

- `zhihu knowledge upload`、`zhihu http request`（变更类请求）及其他写入/发帖操作均受 **确认门禁** 约束，必须由主人在 `外源管理` Bot 对话中显式确认。
- Web 登录（`zhihu login`）仅限主人触发。

## 不支持 / 已知盲区

- 搜索接口返回的是摘要片段而非完整回答，**摘要不等同于全文**，做深度分析前必须对关键条目追加调用 `zhihu answer <id>`。
- 接口受账号日配额限制，批量拉取前应先用 `zhihu quota` 核查余量。

## 已知坑点与排障

- **安全安装纪律**：严格按官方 manifest 校验 SHA-256 后安装至用户私有目录（如 `~/.local/bin/zhihu`），避免 `sudo` 写入系统目录或污染全局 PATH。
- **单进程登录约束**：`zhihu login` 启动本地 Web 授权流程最长等待 10 分钟，**严禁并发启动多个 login 进程**，否则会产生端口冲突与状态覆盖。
- **零明文存储**：登录态托管于 macOS Keychain，本地不落盘明文 Cookie；健康巡检无需也不应读取 Keychain 明文。
