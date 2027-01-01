# 共享包如何选择

先看所属工作区的 `package.json` 中的 `exports`。业务模块通过包名和公共子路径导入。新增跨包依赖时同步检查声明、锁文件、构建入口和浏览器适用性。

| 源码 | 放在这里 | 留在业务模块 |
| --- | --- | --- |
| [contracts](../../packages/contracts/src/) | 请求和响应、事件、设置、模型及组件协议，可共享的校验规则 | 请求调度、文件写入、视图状态 |
| [component-sdk](../../packages/component-sdk/src/) | Web 和服务端接入类型、浏览器请求、共享上下文、受控偏好和兼容读取 | 组件实现、宿主路由和具体设置页 |
| [session-content](../../packages/session-content/src/) | 消息和事件转换、会话标题、ANSI、Web Card 内容格式 | pi 活动会话、磁盘日志和 React 布局 |
| [ui](../../packages/ui/src/) | 控件、图标、设置基础块与样式组合 | 网络、业务导航和可选组件状态 |
| [i18n](../../packages/i18n/src/) | 语言包、格式化、语言检测和加载器 | 语言提供器及设置交互，详见[国际化](../i18n.md) |
| [mcp-import](../../packages/mcp-import/src/) | 粘贴配置的解析与转换 | 信任、授权、真实测试连接和写入 |

浏览器通过 `@pi-web-desktop/component-sdk/client` 发送请求。组件共享 `@pi-web-desktop/component-sdk/i18n` 的语言上下文。控件包使用 React、Base UI 和[包内声明的样式依赖](../../packages/ui/package.json)。避免把产品页面、AppShell 或可选组件实现带进共享包。

## 兼容性检查

1. 确认改动涉及的数据是否跨越浏览器、CLI、pi SDK、导入文件或历史存储。保留已有标识、可选字段及旧值的读取方式。
2. 改契约时同时验证生产方、消费方和现有夹具。优先复用已有数据形状。组件专用渲染信息不能扩展 pi 的 `ctx.ui.*` 选项。
3. 运行涉及包的测试、[边界检查](../../tests/module-boundaries.test.mjs)和根目录类型检查。影响浏览器的依赖还要检查[懒加载与浏览器安全](../../tests/web-boundaries.test.mjs)。
