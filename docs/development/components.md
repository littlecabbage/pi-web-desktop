# 可选组件开发

可选组件是随产品构建的可信本地代码。它们独立于 [pi 扩展](../extensions.zh-CN.md)和 [Web Card](../integrations.md#web-cards-for-extension-tools-and-commands)。组件没有第三方热安装入口。

## 从现有实现选择入口

| ID | 贡献 | 验证重点 |
| --- | --- | --- |
| [home](../../components/home/web/index.tsx) | WorkspaceView | [四个卡位](../../components/home/web/DESIGN.zh-CN.md)、草稿、深链接、未读与禁用 |
| [remote-machines](../../components/remote-machines/web/index.tsx) | Sidebar、设置、桌面转发 | [本机会话独立性与心跳释放](../../components/remote-machines/README.md) |
| [git-graph](../../components/git-graph/web/index.tsx) | GitSection | 项目切换后丢弃旧查询，禁用后保留基础 Git 功能 |
| [prompt-optimization](../../components/prompt-optimization/web/index.tsx) | ComposerAction、个性化设置、rewrite-draft | 草稿修订、撤销与取消 |
| [session-title-model](../../components/session-title-model/web/index.tsx) | SessionTitleAction、个性化设置、session-name | 并发手工改名和会话切换 |
| [turn-preview](../../components/turn-preview/web/index.tsx) | TurnRail | 按需读取预览，保留手机导航和历史定位 |

## 清单和装配

目录名与 [component.json 解析规则](../../packages/contracts/src/components.ts)中的 ID 一致。入口相对组件目录，样式、资源、实现和测试留在该目录。只需要界面的清单可以参考以下示例。

```json
{
  "id": "example-panel",
  "protocol": 1,
  "web": "web/index.tsx",
  "capabilities": ["panel"]
}
```

- `panel` 必选。`tunnel` 只有顶层桌面窗口提供对应能力时才可用。不要假设普通浏览器或嵌入页能打开桌面窗口。
- `call` 和 `endpoint` 互斥，两者均需要单独的 `server` 入口。前者经宿主调用，后者要求唯一的 `endpoint` 名称和已绑定的[宿主路由](../../apps/server/src/component-host/endpoint.ts)。普通面板不能声明服务端入口。
- [装配脚本](../../packaging/components.mjs)生成 Web 和服务端清单。不要手改生成文件或在宿主、共享包、其他组件中直接导入实现。

## 生命周期

1. 从[浏览器 SDK](../../packages/component-sdk/src/web.ts)取得 `WebComponent` 类型。默认导出对象的 `activate` 返回面板或贡献集合。通过宿主传入的属性使用主题切换、模型选择、工作区导航和草稿操作。
2. 让核心工作区先可用。发现失败、加载慢、渲染异常和单个组件停用都不能阻塞它。使用 `signal` 释放定时器、监听和请求。写回前再次检查当前会话、草稿版本和启用状态。
3. 服务端使用[服务 SDK](../../packages/component-sdk/src/server.ts)声明的上下文。由宿主确认协议、组件、能力和启停状态，再校验输入、请求来源及范围。把取消信号传到底层，不从请求体选择服务实现。
4. 保留旧存储键和延迟导入数据。停用后不消费尚未应用的数据，重新启用时按既有迁移规则恢复。

## 验证

运行 `npm run components:assemble` 后执行组件与宿主测试。覆盖启停、重启、迟到结果、失败清理及无组件场景。按[独立运行矩阵](../architecture/boundaries.md#独立构建)构建验证。四个[探针组件](../../tests/fixtures/components/)只用于独立测试包。
