# pi 运行时

[服务组合层](../../apps/server/src/services/agent/)把请求交给 Core 和 [pi 适配器](../../runtime/pi/src/)。服务负责 API 与资源生命周期，适配器按 pi SDK 的约定持有真实会话、工具、扩展和模型状态。

## 一次会话的生命周期

1. [注册表](../../runtime/pi/src/sessions/registry.ts)协调同一会话的启动与销毁。并发打开共享启动过程。正在关闭的实例在完成清理前仍可能写会话文件，不能与替代实例并行接管。
2. [启动流程](../../runtime/pi/src/sessions/start.ts)和 [AgentSession 包装器](../../runtime/pi/src/sessions/agent-session-wrapper.ts)建立 SDK 资源。扩展可能在启动过程中等待用户答复，保留这段时间内读取状态、连接事件和答复的通路。
3. 普通命令、排队、压缩和中止走[命令策略](../../runtime/pi/src/sessions/command-policy.ts)。断开一条 SSE 订阅不会自动终止任务。结果未知时由页面核实历史与运行状态，不自动重发。
4. 读取、分支和侧聊遵循 SDK 日志格式和现有写入协调。重写时保留记录关系、叶子、工具结果及必要元数据。详见[会话](../agents/sessions.md)和[侧聊](../agents/side-sessions.md)。

## 适配范围

| 子模块 | 维护入口 |
| --- | --- |
| `runtime/pi/src/models/` | [供应商、模型选择和认证](../agents/models.md) |
| `runtime/pi/src/tools/` | [工具策略](../agents/tools.md)、[子代理](../agents/subagents.md)及技能加载 |
| `runtime/pi/src/mcp/` | [会话内 MCP 主机](../agents/mcp-runtime.md)，配置展示与显式执行分开 |
| `runtime/pi/src/extensions/` | pi 扩展 UI 和[网页卡片](../agents/web-plugins.md) |

[SDK 依赖检查](../../tests/pi-packages.test.mjs)保护固定版本和模块身份。使用隔离的代理目录验证启动中交互、中止、关闭和重连。真实模型或平台验证须单列范围。
