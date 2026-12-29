# macOS 版 Pi WB Desktop

[English](./macos-app.md)

> **0.26.0 尚未发布。** 下列安装步骤供正式发布后使用。

## 选择一个版本

**Desktop 独立版**用 Tauri 窗口显示本地服务，自带运行环境，不依赖菜单栏版、系统 Node 或浏览器。**Menu 过渡版**保留菜单栏启动器，在默认浏览器中打开。

需要 macOS 13.5 或更高版本。在“苹果菜单 → 关于本机”查看芯片或处理器。请先核对 [GitHub Releases](https://github.com/littlecabbage/pi-wb-desktop/releases)，以下链接仅在对应 ZIP 正式发布后生效。

| 版本 | Apple 芯片 | Intel |
| --- | --- | --- |
| `Pi WB Desktop.app` · Tauri | [arm64](https://github.com/littlecabbage/pi-wb-desktop/releases/latest/download/Pi-WB-Desktop-macos-arm64.zip) | [x64](https://github.com/littlecabbage/pi-wb-desktop/releases/latest/download/Pi-WB-Desktop-macos-x64.zip) |
| `Pi WB Menu.app` · 过渡版 | [arm64](https://github.com/littlecabbage/pi-wb-desktop/releases/latest/download/Pi-WB-Menu-macos-arm64.zip) | [x64](https://github.com/littlecabbage/pi-wb-desktop/releases/latest/download/Pi-WB-Menu-macos-x64.zip) |

解压后将所选应用拖入“应用程序”，再打开。如果 macOS 拦截，请先核对下载来源和该版本的签名说明，再决定是否前往“系统设置 → 隐私与安全性 → 仍要打开”。来源不明或提示损坏时不要绕过警告。

## 使用

- **Desktop**（`io.github.littlecabbage.pi-wb-desktop`）：只监听本机回环地址。⌘W 隐藏窗口，点击 Dock 图标恢复。⌘Q 退出并停止自己的服务，请先结束任务。
- **Menu**（`io.github.littlecabbage.pi-wb-menu`）：从菜单栏重新打开网页、查看服务日志、更改端口或退出。关闭网页不会停止服务。默认端口 30141 与 CLI 相同。
- 需要在其他设备上使用时，参阅[远程访问](./README.zh-CN.md#远程访问)。密码不会加密 HTTP 连接，不要把服务直接暴露到公网。

## 迁移、更新与回退

跨源时，旧应用本身不能导出。先停旧服务，使用原浏览器配置在旧地址打开**新版**，通过「设置 → 常规 → 迁移浏览器数据」导出，再到新地址的同一页面导入。

保留旧应用，安全备份 pi 数据。结束任务，关闭旧版登录自启，退出 Pi Web（旧 CLI 用 `pi-web stop`），再单独安装新版。两版沿用 pi 的 `~/.pi/agent` 或 `PI_CODING_AGENT_DIR`，不要让两个服务同时修改同一会话。

必要时重新登录。浏览器草稿、站点偏好和启动器设置不属于 pi 会话文件，换应用或端口后不一定保留。请单独检查远程访问和登录项。

更新时先退出，再用正式发布的**同一版本类型**的 ZIP 替换应用。回退时退出新版，重新打开保留的旧版。卸载只移除应用，保留共用的 pi 目录。另见 [CLI 迁移](./README.zh-CN.md#从-pi-web-迁移与回退)和[发布清单](./release.md)。
