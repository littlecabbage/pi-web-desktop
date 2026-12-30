# macOS 版 Pi Web Desktop

[English](./macos-app.md)

> **首个正式版 0.26.0 尚未发布。** 试用前先核对 [nightly](https://github.com/littlecabbage/pi-web-desktop/releases/tag/nightly) 的附件。若找不到下方列出的 DMG，可以[从源码运行浏览器版](./README.zh-CN.md#快速开始)。正式版链接发布后生效。

## 在 Apple 芯片 Mac 上安装

Tauri 独立应用仅适用于 **Apple 芯片（arm64）、macOS 13.5 或更高版本**。在「苹果菜单 → 关于本机 → 芯片」中确认机型。应用自带本地服务和 Node.js 运行环境。如需在浏览器中使用，请参阅 [CLI 与源码运行说明](./README.zh-CN.md#快速开始)。

1. 从旧版切换时，请[先保存草稿和旧应用](#迁移更新与回退)。新旧应用可能都叫 `Pi Web Desktop.app`。
2. 在选定版本的附件中下载 `Pi-Web-Desktop-macos-arm64.dmg`。[正式版 DMG](https://github.com/littlecabbage/pi-web-desktop/releases/latest/download/Pi-Web-Desktop-macos-arm64.dmg) 仅在正式版标记为 **Latest** 后可用。
3. 打开 DMG，将 `Pi Web Desktop.app` 拖入「应用程序」，推出磁盘映像，再从「应用程序」启动。

应用**仅使用临时签名（ad hoc），没有 Developer ID 签名，未经 Apple 公证**。若 macOS 拦截，请先核对仓库、版本和文件，再决定是否前往「系统设置 → 隐私与安全性 → 仍要打开」。来源不明或提示文件损坏时不要绕过警告。

## 使用独立窗口

- 应用在 `127.0.0.1` 启动自己的服务，打开 Tauri 独立窗口，不会自动打开浏览器。⌘W 隐藏窗口，点击 Dock 图标恢复。⌘Q 退出并停止应用自己的服务，请先结束任务。
- 网页没有内置登录验证，能访问该服务的人可以在这台 Mac 上执行命令。如需从其他设备访问，请单独运行 CLI 并按[远程访问说明](./README.zh-CN.md#远程访问)限制访问权限。

## 迁移、更新与回退

- **从浏览器切换**：结束任务，关闭旧版登录自启，停止旧服务（上游 CLI 用 `pi-web stop`）。让**新 CLI 在旧地址运行**，用原浏览器的同一用户配置打开旧地址。通过「设置 → 常规 → 迁移浏览器数据」导出 JSON，妥善保管，再到新桌面窗口导入。如果目标端容量已满，可[腾出空间后用同一文件重试](./README.zh-CN.md#从-pi-web-迁移与回退)。
- **从早期 nightly 独立窗口升级**时，应用标识的变化可能让新版无法读取旧窗口的数据。请在替换应用前用旧窗口导出 JSON，退出旧应用后在新窗口导入。若旧版没有导出选项，请先手动保存草稿和机器配置。
- **从 0.25.x 独立窗口版切换**：旧版没有导出入口，浏览器打开相同地址也无法读取旧窗口的独立存储。切换前请复制未发送的草稿，记下机器配置，并把旧应用备份到其他文件夹。旧版的 Bundle ID 为 `io.github.littlecabbage.pi-web.desktop`，新版为 `io.github.littlecabbage.pi-web-desktop`。
- **共用数据**：安全备份 `~/.pi/agent`（或 `PI_CODING_AGENT_DIR`）。Pi Web Desktop 沿用 pi 会话，不要让两个服务同时修改同一会话。更换应用或端口后，请单独核对偏好和草稿。
- **更新或回退**：先退出应用，再用新版 DMG 中的应用替换，或重新打开保留的旧版。卸载只移除应用，保留共用的 pi 目录。另见[发布清单](./release.md)和[桌面端构建说明](../desktop/README.md)。
