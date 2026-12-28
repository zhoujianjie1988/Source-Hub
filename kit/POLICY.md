# Source-Hub Governance Policy（外源治理策略层）

> [!summary] 本策略文件定义外部信息源的物理隔离、4D 分类、双栏路由、读写门禁、薄档案纪律与 Git 快照准则。它是可演进策略层，所有变更经由本地 Git 留痕并支持一键回滚。

## 1. 双通道物理隔离原则（Hard Boundary）

1. **CLI 单源 Skill 隔离**：
   - 全局技能目录（`~/.agents/skills/`、`~/.gemini/config/skills/`）**仅允许**挂载轻量总路由 Skill：`source-advisor`。
   - 所有单源 CLI Skill（如 `douyin-open-cli`、`xiaohongshu-cli`、`deepxiv`、`zhihu-cli`、`bilibili-cli`、`github-cli` 等）**严禁**安装到全局技能目录，统一隔离存放于 `~/.orca/sources/skills/`，仅由专属治理 Bot（默认 `外源管理`）或隔离只读子 Agent 按需装载。
2. **第三方平台 MCP 隔离**：
   - 任何持有平台登录态、Cookie 或 API Key 的第三方 MCP Server，严禁直接挂到全局主对话；仅允许通过 `orca bot tools add` 挂载到 `外源管理` Bot。
   - 本插件自带的 `source_hub` 本地治理 MCP **零第三方凭据、严格只读**，仅用于元数据检索、需求路由、健康巡检与隐私审计。
3. **凭据零明文与 `0600` 纪律**：
   - 严禁在对话日志、Markdown 档案、代码仓库或简报中回显 Cookie、Token、Secret 或个人账号隐私。
   - 本地凭据文件（如 `~/.xiaohongshu-cli/cookies.json`、`~/.bilibili-cli/credential.json`、`~/.env`）必须设置权限 `0600`；健康巡检只检查元数据与权限位，**永不读取文件内容**。

## 2. 4D 源分类标准（Four-Dimensional Taxonomy）

每张源档案卡片（`sources/<slug>.md`）必须具备标准化 YAML Frontmatter，并清晰标注四个核心维度：

| 维度 | 字段 | 常见枚举值 |
| :--- | :--- | :--- |
| 领域 | `domain` | `video` / `social` / `academic` / `qa` / `code` / `news` / `finance` / `general` |
| 接入方式 | `adapter` | `cli` / `mcp` / `api` / `skill` |
| 鉴权模式 | `auth` | `none` / `free-token` / `oauth-keyring` / `keychain` / `cookie-file` / `qr-oauth` |
| 操作权限 | `ops` | `read` / `read+write-gated` |

## 3. 双栏需求路由协议（Two-Column Routing Protocol）

当收到外部信息检索或新源接入诉求时，必须按两栏结构输出评估：

1. **第一栏：现有已纳管源适配评估**
   - 逐一评估当前 `INDEX.md` 中已纳管源，给出 4D 概览、适配评级（`✅ 直接可用` / `⚠️ 可用但有盲区` / `❌ 不对口`）与简明边界理由。
2. **第二栏：主推荐与备选方案**
   - 先判断是否属于一次性轻量通用查询：若是，直接建议复用宿主内置 Web Search，不盲目新增外源。
   - 否则给出 `1 个主推荐 + 最多 2 个备选`，优先顺序：已纳管活跃源 > 开箱蓝图（优先零鉴权 / 低风控 / 抗反爬方案）> 内置 Web Search 兜底。

## 4. 只读代查 vs 确认写门禁

- **跨 Agent 只读代查**：其他业务 Agent 仅允许向 `外源管理` Bot 发起只读检索委托，且必须携带 **四要素简报**：
  1. 需求目的（为什么查）
  2. 目标对象 / 关键词（查什么）
  3. 期望产出格式（摘要 / 要点列表 / 表格 / 原文片段）
  4. 时效与范围约束（时间窗口、条数上限、过滤条件）
- **写操作与账号鉴权门禁**：凡涉及登录扫码、刷新凭据、点赞、收藏、发帖、评论、上传知识库、提交 Issue/PR 等写操作，**严禁**由跨 Agent 自动触发，必须由主人在 `外源管理` Bot 对话中显式确认后方可执行。

## 5. 实测优先与薄档案纪律

- **实测优先（Verified-First）**：源档案中写入的每一条「已验证可用」「不支持盲区」「已知坑点」都必须经过真实执行验证，严禁把未验证的 README 宣传语写进可用清单。
- **薄档案（Thin-Card）**：每张源卡聚焦 4D 元数据、精简核心命令、实测边界与避坑指南，严禁把大段原始抓取 JSON、个人收藏清单或账号信息写入档案。

## 6. Git 快照与可逆治理

- `~/.orca/sources/` 独立初始化为本地 Git 仓库（`main` 分支），与 Obsidian Vault 物理分离。
- 每次新增源、更新版本/边界或归档旧源均自动重建 `INDEX.md` 并形成清晰 Git Commit，支持通过看板随时查看历史 Diff 并在需要时安全回退。
