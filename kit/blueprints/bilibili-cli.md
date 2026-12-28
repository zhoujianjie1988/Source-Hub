---
id: SRC-006
slug: bilibili-cli
name: 哔哩哔哩 CLI（bili）
domain: video
adapter: cli
auth: cookie-file
ops: read
channel: bot-isolated
version: v0.6.2
skill_version: v0.6.2
status: active
bin_path: ~/.orca/sources/venvs/bili/bin/bili
venv_path: ~/.orca/sources/venvs/bili
skill_path: ~/.orca/sources/skills/bilibili-cli
repo: https://github.com/jackwener/bilibili-cli
created_at: 2026-01-01
updated_at: 2026-12-28
---

# 哔哩哔哩 CLI（bilibili-cli）

> [!summary] 社区开源 B 站 CLI（jackwener/bilibili-cli v0.6.2，Apache-2.0），隔离 venv 安装；免登录即可查热门/排行/搜索/视频基础信息，配置本地 Cookie 凭据后解锁字幕、AI 总结、收藏夹与动态流。

## 已验证可用能力（只读）

- **免登录能力**：`bili hot`（热门）、`bili rank`（分区排行）、`bili search --type video "<query>"`（视频检索）、`bili video <bvid>`（视频元数据与简介）。
- **Cookie 解锁能力**：`bili video <bvid> --subtitle`（字幕提取）、`bili video <bvid> --ai`（官方 AI 总结）、`bili favorites`（收藏夹）、`bili feed`（关注动态）。

## 写操作 / 门禁边界

- 本源在 Source-Hub 中默认按只读（`read`）治理；如需刷新 `~/.bilibili-cli/credential.json`，须由主人亲自操作并设置 `chmod 600`。

## 不支持 / 已知盲区

- 未配置有效凭据时，无法拉取视频字幕（`--subtitle`）、AI 总结（`--ai`）及个人收藏夹/动态流。
- 音频转写依赖可选扩展 `[audio]` 与 PyAV，默认轻量 venv 不自带本地 ASR 模型。

## 已知坑点与排障

- **macOS Keychain 弹窗陷阱**：当 `~/.bilibili-cli/credential.json` 不存在时，运行 `bili status` 或 `bili whoami` 会触发 `browser_cookie3` 扫描本地浏览器并弹出 macOS Keychain 密码框。健康巡检必须先判断凭据文件存在性再决定是否探测！
- **macOS Edge Dev Cookie 路径陷阱**：Edge Dev 的 Cookie 路径为 `~/Library/Application Support/Microsoft Edge Dev/Default/Network/Cookies`，自动抓取工具常因默认路径差异失效。
- **搜索结果空 `bvid` 推广卡片**：执行 `bili search --type video` 时返回结果可能夹杂付费课程或推广卡片（其 `bvid` 为空字符串），消费结果前必须过滤空 `bvid` 条目。
- **风控限频与凭据安全**：高频并发请求会触发 `HTTP 412` 风控拦截，务必串行限频；`~/.bilibili-cli/credential.json` 须保持 `0600`，严禁在任何输出中回显 `SESSDATA` 或 `bili_jct` 值。
