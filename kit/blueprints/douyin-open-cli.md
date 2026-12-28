---
id: SRC-001
slug: douyin-open-cli
name: 抖音开放平台 CLI
domain: video
adapter: cli
auth: qr-oauth
ops: read
channel: bot-isolated
version: v1.0.12
skill_version: v1.0.12
status: active
bin_path: ~/.local/bin/douyin-open-cli
venv_path: ""
skill_path: ~/.orca/sources/skills/douyin-open-cli
repo: https://github.com/bytedance/douyin-open-cli
created_at: 2026-01-01
updated_at: 2026-12-28
---

# 抖音开放平台 CLI（douyin-open-cli）

> [!summary] 官方开放平台 CLI（v1.0.12），支持本人已授权抖音账号的公开视频列表、个人收藏及本人视频口播/文本解析，采用非阻塞扫码授权；已移除全站搜索命令组，不适用于全网检索他人视频。

## 已验证可用能力（只读）

- `douyin-open-cli auth login --begin` 与 `--complete`：非阻塞二段式二维码 OAuth 授权，避免交互阻塞子进程。
- `douyin-open-cli user favorites`：拉取本人账号收藏视频列表（注意返回时间戳为微秒 µs）。
- `douyin-open-cli video list`：拉取本人公开视频列表（注意返回时间戳为毫秒 ms）。
- `douyin-open-cli video text` / `douyin-open-cli video parse`：对本人视频提取口播文本与结构化元数据。

## 写操作 / 门禁边界

- 本源当前定位为 `read` 只读治理；账号扫码授权（`auth login`）仅允许主人在 `外源管理` Bot 对话中直接触发，严禁跨 Agent 自动拉起授权。

## 不支持 / 已知盲区

- `v1.0.12` 已移除 `search` 命令组，**不支持全站关键词搜索**抖音视频或达人。
- 访问他人收藏列表或未授权私密视频会稳定返回 `err_no=28001007`，仅限本人已授权范围。
- 不支持批量采集全网评论区或热门趋势榜。

## 已知坑点与排障

- **时间戳单位陷阱**：`user favorites` 返回的时间字段单位为微秒（µs），而 `video list` 为毫秒（ms），转换日期前须先按位数归一（16 位除 1000，13 位直接转）。
- **严禁 `--debug-unsafe`**：排障时禁止附加 `--debug-unsafe`，避免在终端或日志中泄漏 OAuth Token 与请求头。
- **隔离安装**：二进制与 Skill 仅存放于用户隔离目录及 `~/.orca/sources/skills/douyin-open-cli`，禁止同步到全局技能目录。
