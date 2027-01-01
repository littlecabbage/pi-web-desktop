# CLI、桌面窗口与服务进程

## 谁负责启动和退出

| 入口 | 生命周期 |
| --- | --- |
| [开发入口](../../bin/dev.mjs) | 运行同源的 Vite 工作区和开发服务。服务端或组件清单改动后重启 |
| [命令行](../../bin/pi-web.js) | 处理兼容选项，交给 [CLI](../../apps/cli/src/main.ts) 启动或复用服务 |
| [桌面外壳](../../apps/desktop/src-tauri/src/main.rs) | 管理窗口、托盘及平台事件，通过[启动器](../../apps/desktop/src-tauri/src/server.rs)连接服务 |
| [独立服务](../../apps/server/README.md) | 可脱离桌面直接启动，在生产环境读取同级 Web 构建产物 |

[实例管理](../../apps/cli/src/instance.ts)在代理目录内协调并发启动。版本和配置、实际代理目录、监听地址及请求端口都影响复用。相同版本的空组件包和完整包也可能具有不同构建标识。启动器核对子进程报告的 PID 和实际地址后发布实例记录。不要根据端口可访问就判定所有权。

连接已有服务的窗口退出时不能停止该服务。区分隐藏窗口、退出桌面应用、关闭浏览器和停止服务。状态查询、停止与所有权校验保留现有本机控制通道。测试时覆盖桌面先启动、CLI 先启动、重复启动、端口被占、配置不一致和退出后的重新连接。

## 数据和升级

- pi 会话和配置使用 `PI_CODING_AGENT_DIR`。跨版本保留其原格式。旧命名在 [legacy-identifiers.mjs](../../bin/legacy-identifiers.mjs) 和[兼容变量读取](../../bin/desktop-env.js)集中处理。旧密码变量不会启用登录。
- 浏览器数据按来源隔离。切换协议、主机名、端口或 WebView 配置可能看到另一套草稿和偏好。标签页恢复还要区分当前标签和其他标签。
- [存储迁移](../../packages/component-sdk/src/storage-migration.ts)处理旧键及已迁移标记。[浏览器传输](../../apps/web/src/storage/migration/)需处理容量不足、停用组件、冲突和重复导入。不要因当前值为空就把已清除的数据从旧键找回来。
- 用户操作见[迁移与回退](../README.zh-CN.md#从-pi-web-迁移与回退)。平台构建见[桌面说明](../../apps/desktop/README.md)。发布和回退需用[双版本测试](../../tests/README.md#专项脚本)验证。
