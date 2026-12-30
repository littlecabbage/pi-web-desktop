# Windows 版 Pi Web Desktop

[English](./windows-app.md)

> **首个正式版 0.26.0 尚未发布。** 试用前先核对 [nightly](https://github.com/littlecabbage/pi-web-desktop/releases/tag/nightly) 的附件。若找不到下方列出的 `Setup.exe` 安装器，可以[从源码运行浏览器版](./README.zh-CN.md#快速开始)。正式版链接发布后生效。

## 安装

在 Windows 10 或 11 的「设置 → 系统 → 系统信息 → 系统类型」中查看架构，从选定版本的附件中下载一个对应的安装器。从 Pi Web 升级时，请[先备份数据并停止旧服务](#迁移更新与回退)。

| 系统类型 | 安装器 | 正式发布后下载 |
| --- | --- | --- |
| x64（Intel 或 AMD） | `Pi-Web-Desktop-windows-x64-Setup.exe` | [x64](https://github.com/littlecabbage/pi-web-desktop/releases/latest/download/Pi-Web-Desktop-windows-x64-Setup.exe) |
| Arm64 | `Pi-Web-Desktop-windows-arm64-Setup.exe` | [Arm64](https://github.com/littlecabbage/pi-web-desktop/releases/latest/download/Pi-Web-Desktop-windows-arm64-Setup.exe) |

1. 安装器**未签名**，SmartScreen 可能提示发布者未知。请先核对仓库、版本和文件；来源不明时不要继续。
2. 运行对应架构的 `Setup.exe`，按安装向导操作。从「开始」菜单打开 **Pi Web Desktop**。安装后的应用（`Pi Web Desktop.exe`）会启动自己的本地服务并打开 Tauri 独立窗口，无需另装 Node.js 或打开浏览器。
3. 需要运行 Shell 命令时，安装 [Git for Windows](https://git-scm.com/download/win) 获取 Git Bash，或在「设置 → 常规」中选择 PowerShell。

## 关闭、恢复与退出

- **关闭窗口**只会隐藏到系统托盘，服务继续运行。再次启动 Pi Web Desktop 会恢复原窗口，不会启动第二个实例。
- **退出应用**前请先结束任务，再从托盘图标菜单选择「退出」，停止应用和本地服务。下次启动优先使用上次的端口，若已被占用则自动换用其他端口。

应用只监听 `127.0.0.1`。网页没有内置登录验证，能访问服务的人可以在这台电脑上执行命令。如需使用浏览器或从其他设备访问，请参阅 [CLI 使用说明](./README.zh-CN.md#快速开始)和[远程访问](./README.zh-CN.md#远程访问)。

## 迁移、更新与回退

- 结束任务，关闭旧版登录自启，退出 Pi Web（上游 CLI 用 `pi-web stop`）。保留旧应用或安装包，安全备份 pi 数据。应用与 Windows 上的 pi CLI 共用 `%USERPROFILE%\.pi\agent` 或 `PI_CODING_AGENT_DIR`，与 WSL 环境并不自动互通。不要让两个服务同时修改同一会话。
- 桌面窗口单独保存草稿和偏好。旧浏览器版无法导出时，让**新 CLI 在旧地址运行**，用原浏览器配置打开旧地址，通过「设置 → 常规 → 迁移浏览器数据」导出 JSON。请妥善保管文件，再到桌面窗口导入。另见[迁移与重试说明](./README.zh-CN.md#从-pi-web-迁移与回退)。
- 更新时先结束任务、退出 Pi Web Desktop，再运行对应架构的新版安装器。卸载请使用「设置 → 应用」，保留共用的 pi 目录。回退时先退出新版，再恢复保留的旧版。请重新核对快捷方式和自启项。另见[发布清单](./release.md)。
