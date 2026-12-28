# Source-Hub（外源管理工作台）

**Source-Hub v1.0.0** 是一个 **零运行时外部依赖、本地优先** 的外部信息源治理与路由插件，原生支持 **Orca 插件工作台**，同时兼容 **Claude Code / Codex 插件** 与独立 CLI / MCP 接入。

它帮助你把分散在各个垂直平台（论文、代码仓库、问答社区、图文笔记、短视频等）的 CLI/MCP 检索渠道，收敛为 **可审计、物理隔离、按实测边界路由、支持 Git 快照回滚** 的统一外源库（默认位于 `~/.orca/sources/`，与 Obsidian Vault 彻底分离）。

---

## 核心架构与双通道物理隔离

Source-Hub 遵循 **双通道物理隔离** 原则，彻底避免第三方平台凭据与大段原始抓取结果污染日常对话上下文：

```text
日常业务对话（主 Agent）
  ├── 全局技能目录仅挂载 1 个轻量路由 Skill：source-advisor
  ├── 本地治理 MCP：source_hub（零第三方凭据、只读索引/路由/巡检/审计）
  └── 仅按需发起「四要素只读委托」
          │
          ▼
「外源管理」专属 Bot（或非 Orca 环境下的隔离只读子 Agent）
  ├── 通道 1：单源 CLI Skill 物理隔离目录 ~/.orca/sources/skills/<slug>
  │           + 隔离 venv ~/.orca/sources/venvs/<slug>
  ├── 通道 2：第三方带凭据 MCP 仅通过 `orca bot tools add` 挂载至本 Bot
  └── 本地外源知识库 ~/.orca/sources/（POLICY.md / INDEX.md / sources/*.md / Git）
```

### 治理 MCP（`source_hub`） vs 第三方平台 MCP

| 类型 | 挂载位置 | 是否持有第三方凭据 | 权限边界 |
| :--- | :--- | :--- | :--- |
| **`source_hub` 本地治理 MCP**（本插件内置） | 可安全挂载到 Orca / Claude Code / Codex | **零凭据**（绝不读取 Cookie/Token 内容） | 严格只读：列表、查卡、需求路由、健康巡检、隐私审计、蓝图查询、HTML 卡片渲染 |
| **第三方平台 MCP**（如带 Cookie/API Key 的抓取服务） | **仅允许**通过 `orca bot tools add` 挂在 `外源管理` Bot | 持有平台凭据 | 物理隔离在治理 Bot 内，写操作受主人确认门禁保护 |

---

## 内置 6 个开箱脱敏蓝图（`kit/blueprints/`）

所有蓝图均完成深度脱敏（统一使用 `~/` 路径、零个人账号/收藏/凭据）并保留一手实测边界与避坑指南：

| ID | 名称 | Slug | 领域 | 接入 | 鉴权 | 权限 | 关键实测边界与坑点 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `SRC-001` | 抖音开放平台 CLI | `douyin-open-cli` | `video` | `cli` | `qr-oauth` | `read` | v1.0.12 已移除 `search`；他人收藏返回 `err_no=28001007`；收藏 µs vs 视频列表 ms 时间戳陷阱；禁用 `--debug-unsafe` |
| `SRC-002` | 小红书 CLI（xhs） | `xiaohongshu-cli` | `social` | `cli` | `cookie-file` | `read+write-gated` | `cookies.json` `0600` 7 天 TTL；缺失凭据盲调 `xhs status` 会触发 macOS Keychain 弹窗；串行限频防 `300012`/`HTTP 406` |
| `SRC-003` | DeepXiv 学术文献检索 | `deepxiv` | `academic` | `cli` | `free-token` | `read` | 渐进式 `search -> paper --brief/--head -> --section` 省 Token；`ask` 免费令牌 403；`trending` 500 降级 `search --date-from` |
| `SRC-004` | 知乎官方 CLI | `zhihu-cli` | `qa` | `cli` | `keychain` | `read+write-gated` | manifest + SHA-256 隔离安装；单进程 Web 登录（禁并发）；Keychain 零明文；搜索摘要不等同全文 |
| `SRC-005` | GitHub 官方 CLI（gh） | `github-cli` | `code` | `cli` | `oauth-keyring` | `read+write-gated` | 负向限定符前必须加 `--`；优先 `--json`/`--jq` 裁剪；严禁运行/回显 `gh auth token` |
| `SRC-006` | 哔哩哔哩 CLI（bili） | `bilibili-cli` | `video` | `cli` | `cookie-file` | `read` | 免登录查热门/排行/搜索，Cookie 解锁字幕/AI总结；缺失凭据禁盲调 `status`/`whoami`；过滤空 `bvid` 推广卡；限频防 412 |

---

## 快速上手

### 1. 环境要求
- Node.js `>= 20`（零外部 npm 依赖，无需 `npm install`）
- Orca `>= 1.4.291`（使用 Orca 插件工作台时）

### 2. 在 Orca 中加载插件工作台
```sh
# 校验并开发加载插件
orca plugin types .
orca plugin validate .
orca plugin dev load .
```
- 工作台面板严格 **只读**（查看或刷新绝不覆盖用户现有的 `POLICY.md`、`INDEX.md` 或 `sources/*.md`）。
- 面板包含四大视图：**已纳管源（4D 视图）**、**需求路由模拟器**、**健康巡检 & 脱敏审计**、**开箱蓝图库（6 源）**，并附带 **Git 历史/Diff 弹窗** 与底部 **`外源管理` Bot 提案直通栏**。

### 3. 独立初始化本地外源库与绑定治理组件
```sh
# 冷启动初始化 ~/.orca/sources（零覆写；追加 --seed-blueprints 可在空库中导入 6 个蓝图）
node bin/source-hub.mjs init --seed-blueprints

# 预览并安装全局唯一的源路由 Skill（source-advisor），拒绝安装任何单源 Skill 到全局
node scripts/install-advisor-skill.mjs --dry-run
node scripts/install-advisor-skill.mjs --target both

# 预览并将脱敏 Bot 人设绑定到「外源管理」Bot（覆写前自动生成时间戳 .bak 备份）
node scripts/setup-bot.mjs --dry-run
node scripts/setup-bot.mjs --bot-name 外源管理
```

### 4. 在 Claude Code / Codex 中使用
- **Claude Code**：仓库根目录内置 `.claude-plugin/plugin.json`，自动暴露 `skills/source-advisor` 与 `source_hub` 本地治理 MCP。
- **Codex**：仓库根目录内置 `.codex-plugin/plugin.json` 与 `.mcp.json`，自动提供只读路由 Skill 与 7 个治理 MCP 工具。
- 在无 Orca Bot 的宿主中，`source-advisor` 会自动切换至 **模式 B（只读子 Agent 隔离）**，由子 Agent 查源并仅返回脱敏摘要。

### 5. CLI 常用命令
```sh
node bin/source-hub.mjs list --domain video --json
node bin/source-hub.mjs get deepxiv
node bin/source-hub.mjs route "查找最新 arXiv 多智能体论文并精读方法章节"
node bin/source-hub.mjs health
node bin/source-hub.mjs blueprints
node bin/source-hub.mjs history
node bin/source-hub.mjs render --mode index
```

---

## 隐私与凭据脱敏审计门禁（`audit`）

发布或提交任何外源库/插件变更前，运行内置递归审计命令：

```sh
node bin/source-hub.mjs audit .
```

若发现以下任意阻断项，命令立即返回退出码 `1`：
- 硬编码宿主路径（UNIX 或 Windows 个人用户目录绝对路径，要求统一使用 `~/`）
- 疑似明文 Token / Key / Private Key 块 / 平台 Cookie（如 GitHub PAT、`sk-*`、`AKIA*`、`SESSDATA`、`bili_jct`、`web_session`、`a1` 等）
- 敏感凭据文件（`cookies.json`、`credential.json`、`.env*`、`*.pem`、`*.key`、`id_rsa`）

---

## 本地测试与插件验证

```sh
npm test
npm run audit
orca plugin validate .
orca plugin check .
orca plugin test .
```

## License

MIT © 2026 [zhoujianjie1988](https://github.com/zhoujianjie1988/Source-Hub)
