---
id: SRC-002
slug: xiaohongshu-cli
name: 小红书 CLI（xhs）
domain: social
adapter: cli
auth: cookie-file
ops: read+write-gated
channel: bot-isolated
version: v0.6.4
skill_version: v0.6.4
status: active
bin_path: ~/.orca/sources/venvs/xhs/bin/xhs
venv_path: ~/.orca/sources/venvs/xhs
skill_path: ~/.orca/sources/skills/xiaohongshu-cli
repo: https://github.com/jackwener/xiaohongshu-cli
created_at: 2026-01-01
updated_at: 2026-12-28
---

# 小红书 CLI（xiaohongshu-cli）

> [!summary] 社区开源小红书 CLI（jackwener/xiaohongshu-cli v0.6.4），隔离 venv 安装，支持笔记检索、正文/评论读取、推荐流、热榜与收藏查询；写操作受确认门禁管控，须严格串行限频以规避平台风控。

## 已验证可用能力（只读）

- `xhs search <keyword>`：按关键词搜索小红书笔记摘要与互动数据。
- `xhs read <note_id>`：读取指定笔记正文、标签与图文元数据。
- `xhs comments <note_id>`：读取指定笔记的评论列表与热点反馈。
- `xhs feed` / `xhs hot` / `xhs favorites`：查看推荐流、热搜话题与本人收藏夹。

## 写操作 / 门禁边界

- 点赞、收藏、发布评论、关注、发布笔记等全部写操作均处于 **确认门禁** 状态，严禁跨 Agent 自动调用，必须由主人在 `外源管理` Bot 对话中显式确认。
- 凭据导入与刷新（写入 `~/.xiaohongshu-cli/cookies.json` 并执行 `chmod 600`）仅限主人亲自操作。

## 不支持 / 已知盲区

- 凭据有效期约 7 天，过期后无法自动静默续期，需主人重新更新本地 Cookie。
- 上游存在扫码登录异常问题（upstream QR issue #85），在受影响版本中不可依赖内置 QR 登录替代浏览器 Cookie。
- 不支持高并发批量抓取或翻页拉全量数据。

## 已知坑点与排障

- **macOS Keychain 阻塞弹窗陷阱**：当 `~/.xiaohongshu-cli/cookies.json` 缺失时，直接运行 `xhs status` 会触发默认 `--cookie-source auto` 自动扫描浏览器并弹出 macOS Keychain 授权框。巡检前必须先检查凭据文件是否存在！
- **macOS Edge Dev Cookie 路径陷阱**：Edge Dev 的 Cookie 数据库位于 `~/Library/Application Support/Microsoft Edge Dev/Default/Network/Cookies`，其加密密钥对应 Keychain 条目 `Microsoft Edge Safe Storage`，自动化抽取时容易因路径或密钥名不匹配失败。
- **风控与串行限频**：高频或并发请求易触发错误码 `300012` 或 `HTTP 406`，务必串行调用并控制单次检索条数与间隔。
- **凭据权限**：`~/.xiaohongshu-cli/cookies.json` 必须保持 `0600`，且严禁在任何文档/日志中回显 `web_session` 或 `a1` 字段值。
