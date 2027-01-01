# Web 前端开发与模块归属

跨模块依赖见[职责表](architecture/boundaries.md)。独立启停的功能按[可选组件规范](development/components.md)接入。

从 [main.tsx](../apps/web/src/main.tsx) 进入应用。它负责挂载 React、语言提供器、返回栈和 PWA。[AppShell](../apps/web/src/app/AppShell.tsx) 组合导航、面板与业务界面。新增功能时，先找出谁持有状态，谁读取它，以及关闭页面后谁负责释放资源。

## 代码放在哪里

下表的路径相对 `apps/web/src/`。一个功能通常有一个状态所有者和一个或多个视图。只有跨业务协调才需要改动 `apps/web/src/app/`。

| 模块 | 负责的行为 | 修改入口 |
| --- | --- | --- |
| `app` | 首次恢复、地址、面板组合、通知、工具栏 | `bootstrap/useWorkspaceRestore.ts`、`navigation/useSessionNavigation.ts`、`layout/ChatWorkspace.tsx` |
| `sessions` | 会话目录、读写、运行状态、命令、队列、扩展协议、断线恢复 | `catalog/useSessionCatalog.ts`、`useAgentSession.ts`、`stream/useSessionEventStream.ts` |
| `chat` | 输入、补全、附件、消息、工具、侧聊与扩展交互 | `composer/ChatInput.tsx`、`ChatWindow.tsx`、`transcript/Transcript.tsx`、`messages/MessageView.tsx` |
| `workspace` | 文件、项目、Git、侧栏、终端、标签页及面板尺寸 | `sidebar/SessionSidebar.tsx`、`files/explorer/useFileExplorer.ts`、`tabs/useWorkspaceTabs.ts` |
| `models` | 选项、供应商标识、上下文窗口与首次引导 | `selector/`、`providers/`、`context/`、`onboarding/` |
| `settings` | 模型、MCP、安全、外观和功能配置的编辑、校验、保存 | `SettingsPanel.tsx`、`models/useModelsConfig.ts`、`mcp/useMcpConfig.ts`、`security/useProjectTrust.ts` |
| `content` | Markdown、图表、高亮、差异、文件链接 | 通过参数传入文本与打开目标的回调，不自行读取当前项目或会话 |
| `debug` | 诊断事件、筛选、只读展示 | `DebugPanel.tsx`、`state/` |
| `component-host` | 本地组件目录、加载、启停、错误和释放 | `ComponentHost.tsx` 与生成的清单 |
| `client`、`platform`、`storage`、`hooks` | 请求和缓存、浏览器适配、存储与迁移、通用 React 行为 | 选择已有能力。带有业务生命周期的 Hook 放回对应业务目录 |

## 依赖规则

- `main.tsx` 引入应用。`app` 可以协调各业务。`chat`、`workspace`、`settings` 可以使用 `sessions`、`models`、`content` 和 `component-host`，三者之间不直接导入。文件预览与聊天共享的 Markdown 放入 `content`，模型配置和输入框共用的选择器放入 `models`。
- `debug` 可读取 `sessions` 和 `content`。`sessions`、`models`、`content`、`component-host` 各自独立。所有模块都能使用四个基础目录和允许的共享包。基础目录只能依赖基础能力和共享包。类型导入、延迟加载和普通导入遵循相同方向。
- 新增目录前先检查 [边界规则](../tests/module-boundaries.test.mjs)。禁止使用 `lib`、`common` 或 `utils` 收纳缺少归属的代码。不要用转发文件绕开约束。包间数据协议放在 `packages/contracts/src/`，不依赖浏览器的会话内容转换放在 `packages/session-content/src/`。
- 请求使用 `packages/component-sdk/src/client.ts`。需要复用的传输、取消、缓存和解析逻辑放在 `client`。特定业务的校验与提交留在业务目录。避免给一个普通请求增加仅转发参数的包装层。

## 状态与生命周期

### 会话切换和发送

1. 导航通过 `apps/web/src/app/navigation` 改变选择和地址。初次恢复由 `apps/web/src/app/bootstrap/useWorkspaceRestore.ts` 核对恢复令牌。用户已切换工作区时，丢弃旧读取结果。保留 `sessionKey` 的重新挂载时机，避免重复清空输入。
2. `chat/useChatSession.ts` 使用 [会话接口](../apps/web/src/sessions/useAgentSession.ts)。读取历史用 `history`，运行状态用 `runtime`，流式订阅用 `stream`，发送和中止用 `prompt`。队列、命令、模型、上下文、导航、通知、扩展和卡片各有独立接口。新增操作要明确适用的会话，避免把内部 setter 直接交给视图。
3. `lifecycle` 维护单个会话的生命周期及回调引用。`stream/useSessionEventStream.ts` 管理事件连接和租约。`commands/usePromptCommands.ts` 提交消息。遇到超时、断网或结果未知，先在 `recovery` 和 `stream/useSessionReconciliation.ts` 核实是否已经送达。禁止因重连自动重发结果未知的消息。
4. 历史消息和实时回复分别进入 `chat/transcript/Transcript.tsx` 和 `LiveTurn.tsx`。高频片段由会话级 StreamingStore 批量发布，渲染方通过 `sessions/stream/useStreamingSelector.ts` 订阅所需字段。保留消息键和历史滚动锚点。主会话、侧聊、子代理分别维护自己的订阅。
5. 输入草稿由 `chat/composer/useComposerDraft.ts` 管理，存储键及迁移在 `storage/draft-store.ts`。保护中文组合输入、草稿身份和编辑修订号。异步优化返回前，需确认原编辑器、原草稿和原修订仍有效。

### 文件、设置与可选组件

- 文件变动同时检查 `workspace/files/drafts`、`workspace/tabs` 和 `apps/web/src/app/panels/useFileActions.ts`。移动和重命名要同步更新标签与草稿，外部版本冲突时保留本地未保存内容。终端面板隐藏和会话关闭有不同的释放时机。
- 延迟加载较重的视图时，在 `apps/web/src/app/lazy-panels.ts` 定义入口。模型和 MCP 配置的读取与显式测试、登录、信任和写入分开。读取配置不能启动外部服务。禁止将密钥写入新的浏览器存储。保留原有存储键、迁移顺序和失败回退。
- 可选组件在自己的目录中声明 `component.json`。入口遵循 [组件 SDK](../packages/component-sdk/src/web.ts)。模型选择和主题切换由宿主注入，翻译共用 `packages/component-sdk/src/i18n.ts`。复用展示控件、会话标题和存储接口时直接引用对应共享包。组件不读取 Web 内部文件或其他组件的实现。
- 组件停用时解绑监听器、释放资源、忽略迟到结果。无组件时仍应能启动工作区、选择会话、编辑文件、发送消息和打开设置。Web Card 继续使用 pi 扩展协议，和可选桌面组件分开处理。

## 样式和测试

样式按业务就近维护。全局变量、主题、字体和动效在 `styles`。从 `main.tsx` 核对各样式入口的加载顺序，再看 `styles/globals.css` 和 `settings/settings.css` 内的导入顺序。移动已有规则时保留层级、选择器优先级、媒体查询和相对顺序。检查明暗主题、移动键盘、触屏行高、旧 Safari 和减少动效设置。

按 [测试添加规范](../tests/ADDING_TESTS.md) 为行为补充测试。随模块移动原测试并更新 `tests/fixtures/web-test-moves.json`。通用验证见[开发指南](development/getting-started.md)，浏览器和终端启动命令见 [E2E](../tests/e2e/README.md)。移动模块后在仓库根目录检查依赖、隔离、测试清单和文档。

```sh
node --test tests/module-boundaries.test.mjs tests/web-boundaries.test.mjs tests/remote-machines-boundary.test.mjs tests/inventory.test.mjs tests/agent-docs.test.mjs
```

浏览器验证使用 Google Chrome、独立用户目录和受控模型。修改流式订阅、恢复或装配逻辑时，用两个独立安装包执行[网络及性能专项](../tests/README.md#专项脚本)。同机比较首屏脚本、可输入时间、长会话切换、请求次数和堆内存。首屏 JS 压缩体积增长超过 5% 或会话切换中位数增长超过 10% 时，定位分块或渲染变化后再交付。
