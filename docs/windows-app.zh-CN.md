# Windows 版 Pi Web Desktop

[English](./windows-app.md)

> 从 0.25.x 或 0.26.0 预览版切换时，请[备份数据](#迁移更新与回退)后安装最新正式版。

## 安装

在 Windows 10 或 11 的「设置 → 系统 → 系统信息 → 系统类型」中查看架构，从选定版本的附件中下载一个对应的安装器。从 Pi Web 升级时，请[先备份数据并停止旧服务](#迁移更新与回退)。

| 系统类型 | 安装器 | 正式版下载 |
| --- | --- | --- |
| x64（Intel 或 AMD） | `Pi-Web-Desktop-windows-x64-Setup.exe` | [x64](https://github.com/littlecabbage/pi-web-desktop/releases/latest/download/Pi-Web-Desktop-windows-x64-Setup.exe) |
| Arm64 | `Pi-Web-Desktop-windows-arm64-Setup.exe` | [Arm64](https://github.com/littlecabbage/pi-web-desktop/releases/latest/download/Pi-Web-Desktop-windows-arm64-Setup.exe) |

安装时需要管理员授权，默认安装到 `C:\Program Files\Pi Web Desktop`，供所有用户使用。如果旧版安装在 `%LOCALAPPDATA%\Programs` 下，请先退出并卸载旧版，避免出现重复的快捷方式。保留 pi 数据目录。

1. 安装器**未签名**，SmartScreen 可能提示发布者未知。请先核对仓库、版本和文件；来源不明时不要继续。
2. 运行对应架构的 `Setup.exe`，按安装向导操作。从「开始」菜单打开 **Pi Web Desktop**。安装后的应用（`Pi Web Desktop.exe`）会启动自己的本地服务并打开 Tauri 独立窗口，无需另装 Node.js 或打开浏览器。
3. 需要运行 Shell 命令时，安装 [Git for Windows](https://git-scm.com/download/win) 获取 Git Bash，或在「设置 → 常规」中选择 PowerShell。

## 免安装版

若所选版本提供 `Pi-Web-Desktop-windows-x64-Portable.zip` 或 `Pi-Web-Desktop-windows-arm64-Portable.zip`，请核对来源和系统架构，将整个压缩包解压到较短的路径，再运行 `Pi Web Desktop.exe`。保留同目录的 `bootstrap.cjs` 和 `payload`。免安装版需要系统已有 Microsoft Edge WebView2 运行时。

免安装版和安装版共用当前用户的会话、设置和运行目录。切换版本前先从托盘退出。更新时解压到新目录，删除旧目录会保留用户数据。

## 端口转发

若已将可信的远端服务转发到本机，在「设置 → 远程机器」中填写转发地址，例如 `http://localhost:30142`。桌面端的「独立窗口」会在同一应用中打开该地址，再次点击会切回该窗口。关闭它不会停止远端服务。「新标签页」仍使用系统浏览器。

浏览器版的「当前窗口」需要远端允许嵌入。若直接访问成功、嵌入时提示拒绝连接，可选「新标签页」，或在远端启动时将 `PI_WEB_DESKTOP_FRAME_ANCESTORS` 设为可信页面的准确来源（含协议和端口），避免使用通配符。

## 关闭、恢复与退出

- **关闭主窗口**只会隐藏到系统托盘，服务继续运行。再次启动 Pi Web Desktop 会恢复原窗口，不会启动第二个实例。
- **退出应用**前请先结束任务，再从托盘图标菜单选择「退出」，停止应用和本地服务。下次启动优先使用上次的端口，若已被占用则自动换用其他端口。

应用只监听 `127.0.0.1`。网页没有内置登录验证，能访问服务的人可以在这台电脑上执行命令。如需使用浏览器或从其他设备访问，请参阅 [CLI 使用说明](./README.zh-CN.md#快速开始)和[远程访问](./README.zh-CN.md#远程访问)。

## 迁移、更新与回退

- 结束任务，关闭旧版登录自启，退出 Pi Web（上游 CLI 用 `pi-web stop`）。保留旧应用或安装包，安全备份 pi 数据。应用与 Windows 上的 pi CLI 共用 `%USERPROFILE%\.pi\agent` 或 `PI_CODING_AGENT_DIR`，与 WSL 环境并不自动互通。不要让两个服务同时修改同一会话。
- 桌面窗口单独保存草稿和偏好。旧浏览器版无法导出时，让**新 CLI 在旧地址运行**，用原浏览器配置打开旧地址，通过「设置 → 常规 → 迁移浏览器数据」导出 JSON。请妥善保管文件，再到桌面窗口导入。另见[迁移与重试说明](./README.zh-CN.md#从-pi-web-迁移与回退)。
- 更新时先结束任务、退出 Pi Web Desktop，再运行对应架构的新版安装器。卸载请使用「设置 → 应用」，保留共用的 pi 目录。回退时先退出新版，再恢复保留的旧版。请重新核对快捷方式和自启项。另见[发布清单](./release.md)。
