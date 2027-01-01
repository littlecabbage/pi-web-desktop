# 系统架构

Pi Web Desktop 在用户选择的项目中管理 pi 会话。浏览器和 Tauri 复用同一套 Web 界面和 Node 服务。安装桌面端、启用可选组件都不是启动核心工作区的前提。

```text
浏览器或 Tauri 窗口 → Web 工作区 → HTTP / SSE → Node 服务
                       ↓                         ├─ Core 业务服务
                  浏览器组件宿主                 ├─ pi 运行时 → pi SDK
                                                 └─ 服务端组件宿主

桌面启动器或命令行 → CLI → 启动或复用 Node 服务
```

图中展示运行时协作。源码允许的导入方向见[依赖边界](boundaries.md)。

## 从一次操作追踪实现

| 用户操作 | 调用链 | 状态归属 |
| --- | --- | --- |
| 打开工作区 | [CLI 与桌面端](cli-desktop.md) → [服务入口](../../apps/server/src/create-app.ts) → [React 挂载](../../apps/web/src/main.tsx) | CLI 协调实例，服务管理请求，页面管理地址和视图 |
| 发送或中止 | [Web 会话](../../apps/web/src/sessions/useAgentSession.ts) → [Agent 路由](../../apps/server/src/routes/agent/) → [命令分发](../../core/src/agent/sessions.ts) → [pi 运行时](runtime.md) | 活动会话由运行时持有，页面订阅事件并处理恢复 |
| 打开或编辑文件 | [文件视图](../../apps/web/src/workspace/files/) → [文件路由](../../apps/server/src/routes/files/) → [Core 文件操作](../../core/src/files/operations.ts) | 编辑草稿在浏览器，访问范围、版本核对和磁盘写入在服务端 |
| 调整侧栏 | [偏好与目录](../../apps/web/src/sessions/) → [会话路由](../../apps/server/src/routes/sessions/) → [状态存储](../../core/src/storage/session-ui-state.ts) | 置顶与归档共享，标签页导航和部分显示偏好留在浏览器 |
| 启用组件 | [装配脚本](../../packaging/components.mjs)生成清单 → Web 和服务端宿主按声明加载 | 组件拥有自己的短期资源，宿主管理启停与授权 |

## 选择修改位置

- 修改视图和交互先看 [Web 规范](../web-architecture.md)。发起请求沿用组件 SDK，网络传输与具体页面状态分开。
- 修改公共 API 先看 [HTTP 服务](../../apps/server/README.md)和[共享包](packages.md)。路由校验输入，由服务组合 [Core](core.md) 和 SDK 适配器。
- 新能力若需单独启停，按[可选组件规范](../development/components.md)接入。pi CLI 扩展及其 Web Card 另走[集成协议](../integrations.md)。
- 变更持久化、兼容标识或外部行为前，查阅[术语](../../CONTEXT.md)、[历史决策](../adr/README.md)和[迁移约束](cli-desktop.md#数据和升级)。
