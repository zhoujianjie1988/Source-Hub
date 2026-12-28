---
name: source-advisor
description: 仅当任务明确需要从特定外部垂直检索源（如抖音、小红书、B站、知乎、GitHub、DeepXiv 等 `~/.orca/sources/INDEX.md` 中已纳管渠道）补充一手参考信息，或评估是否应纳管新外部信息源时触发；支持 Orca 内「外源管理」Bot 隔离代查与跨宿主只读子 Agent 双模式，零污染主对话上下文。
---

# source-advisor（外源总路由 Skill）

> [!important] 本 Skill 是全局技能目录（`~/.agents/skills/`、`~/.gemini/config/skills/`）中**唯一允许**挂载的外源入口。严禁将任何单源 CLI Skill 安装到全局目录，保持双通道物理隔离。

## 触发与跳过条件

- **触发**：任务明确需要垂直平台一手数据（论文预印本、代码仓库/Issue、社区问答、图文笔记、视频字幕/收藏等），或需要评估/规划新增外部信息源。
- **跳过**：普通一次性常识查询、公开官网事实核查，直接使用内置 Web Search，无需调用本 Skill。

## 执行步骤

### 第 1 步：只读查阅索引与路由
1. 只读查看 `~/.orca/sources/INDEX.md`（或调用 `source_hub` MCP 的 `source_list` / `source_route` 工具，或运行 `source-hub route "<需求>"`）。
2. 核对目标渠道是否已纳管、当前状态是否 `active`，以及是否存在实测盲区（如 `douyin-open-cli` 无全站搜索、`xiaohongshu-cli` 严禁高并发）。

### 第 2 步：双模式隔离执行（按运行环境自动选择）

#### 模式 A：Orca 环境（首选 — 委托 `外源管理` Bot 隔离代查）
当运行在 Orca 且 `orca` CLI 可用时，**不要在主对话中直接加载单源 Skill 或运行带凭据的第三方命令**：
1. 整理 **四要素只读简报**：
   - **需求目的**：为什么要查这条外部信息
   - **目标对象 / 关键词**：具体平台、关键词、ID 或链接
   - **期望产出格式**：要点摘要 / 对比表格 / 结构化引用
   - **时效与范围约束**：时间范围、最大条数、排除项
2. 查询 `外源管理` Bot 会话并发送只读代查委托：
   ```sh
   orca bot chats --bot 外源管理 --json
   orca agent send --chat <chatId> "<四要素只读简报>"
   ```
3. 若 `外源管理` Bot 暂不可达且属于**新源接入提案**，可降级写入 `~/.orca/sources/_inbox/<timestamp>_proposal.md` 待治理（只读查询不应反复重试写文件）。

#### 模式 B：非 Orca 宿主（Claude Code / Codex / 独立 CLI — 只读子 Agent 隔离）
当运行在 Claude Code、Codex 或无 Orca Bot 环境时：
1. 派发一个**只读子 Agent**，避免将源档案细节与大段抓取输出污染主对话上下文。
2. 子 Agent 通过 `source_hub` 本地治理 MCP（`source_list` / `source_get` / `source_route` / `source_health`）或 `source-hub` CLI 查阅目标源档案的实测命令、坑点与限频纪律。
3. 子 Agent 严格仅执行只读检索命令，裁剪并脱敏输出后，仅向主对话返回精炼的结构化结论。

## 绝对安全边界

- 跨 Agent 代查**严禁**触发任何平台写操作（点赞、收藏、评论、发帖、上传、建 PR/Issue）或账号登录扫码；如需写操作或刷新凭据，直接提示主人前往 `外源管理` Bot 对话亲自确认。
- 严禁读取或回显任何 Cookie、Token、`.env`、`cookies.json`、`credential.json` 或硬编码宿主用户路径。
