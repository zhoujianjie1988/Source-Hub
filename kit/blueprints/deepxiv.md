---
id: SRC-003
slug: deepxiv
name: DeepXiv 学术文献检索
domain: academic
adapter: cli
auth: free-token
ops: read
channel: bot-isolated
version: v1.2.2
skill_version: v1.2.2
status: active
bin_path: ~/.orca/sources/venvs/deepxiv/bin/deepxiv
venv_path: ~/.orca/sources/venvs/deepxiv
skill_path: ~/.orca/sources/skills/deepxiv
repo: https://github.com/qhjqhj00/deepxiv_sdk
created_at: 2026-01-01
updated_at: 2026-12-28
---

# DeepXiv 学术文献检索（deepxiv-sdk）

> [!summary] 面向预印本与垂直学术文献的渐进式检索 CLI（deepxiv-sdk v1.2.2），覆盖 arXiv / bioRxiv / medRxiv / PMC 及 1stAuthor 15 个垂直学科领域，支持按摘要、头部与指定章节按需拉取以大幅节省上下文 Token。

## 已验证可用能力（只读）

- `deepxiv search "<query>" --date-from YYYY-MM-DD`：跨 arXiv / bioRxiv / medRxiv / PMC 与 1stAuthor 15 个垂直领域执行关键词与日期范围检索。
- `deepxiv paper <id> --brief`：获取论文核心摘要与关键结构概览（低 Token 成本）。
- `deepxiv paper <id> --head`：读取论文标题、作者、引言与目录结构，定位目标章节。
- `deepxiv paper <id> --section "<name>"`：精准拉取指定章节正文，避免整篇 PDF 灌入上下文。

## 写操作 / 门禁边界

- 本源为纯只读学术检索源（`read`），不涉及外部平台写操作。
- 令牌写入 `~/.env` 须保持 `0600` 权限，仅由主人自行配置。

## 不支持 / 已知盲区

- 自动下发的免费令牌调用 `deepxiv ask` 会返回 `403`，需完成官方注册绑定账号后方可使用问答模式。
- 非预印本或未收录商业闭源期刊全文不在本源覆盖范围内。

## 已知坑点与排障

- **渐进式阅读省 Token 纪律**：严禁一上来拉取整篇长文；固定遵循 `search` -> `paper --brief/--head` -> `paper --section <name>` 三段式路径。
- **`trending` 偶发 500 降级**：若 `deepxiv trending` 偶发返回服务端 `500`，立即降级改用 `deepxiv search --date-from <近期日期>` 检索最新论文。
- **凭据防泄露红线**：严禁执行或回显 `deepxiv token` 输出；`~/.env` 文件须设为 `chmod 600`，且严禁提交至任何 Git 仓库。
