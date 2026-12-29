# Windows 版 Pi Web Desktop

[English](./windows-app.md)

Windows 版是**系统托盘启动器**，启动本地服务后打开默认浏览器，不是 macOS 的 Tauri 独立窗口。

> **0.26.0 尚未发布。** 下列安装步骤供正式发布后使用。

## 安装

1. 在 Windows 10 或 11 的“设置 → 系统 → 系统信息 → 系统类型”查看架构。
2. 先核对 [GitHub Releases](https://github.com/littlecabbage/pi-web-desktop/releases)。对应附件正式发布后，Intel/AMD 电脑选 [x64](https://github.com/littlecabbage/pi-web-desktop/releases/latest/download/Pi-Web-Desktop-windows-x64.zip)，Arm 电脑选 [arm64](https://github.com/littlecabbage/pi-web-desktop/releases/latest/download/Pi-Web-Desktop-windows-arm64.zip)。
3. 选择“全部解压缩”，放入用户目录下可写的文件夹，不要放在 Program Files。保留同目录的运行环境，运行 `Pi Web Desktop.exe`。如遇 SmartScreen 警告，请先核对来源和签名说明。
4. 需要运行 Shell 命令时，安装 [Git for Windows](https://git-scm.com/download/win) 获取 Git Bash，或在“设置 → 常规”中选择 PowerShell。

## 托盘操作

单击托盘图标（可能在 **^** 下）打开网页。右键可查看服务日志、修改端口、管理登录自启或退出。关闭网页不会停止服务。默认端口 30141 与 CLI 相同。

托盘启动器只监听 `127.0.0.1`，会忽略旧版的网络共享设置。如需从其他设备访问，请参阅[远程访问](./README.zh-CN.md#远程访问)，将 Tailscale Serve 的访问范围限制在受信任的设备。能打开页面的人可以在这台电脑上执行命令。

## 迁移、更新与回退

跨源时，旧应用本身不能导出。先停旧服务，使用原浏览器配置在旧地址打开**新版**，通过「设置 → 常规 → 迁移浏览器数据」导出，再到新地址的同一页面导入。

- 结束任务，关闭旧版登录自启，从托盘退出 Pi Web（旧 CLI 用 `pi-web stop`）。保留旧目录，安全备份 pi 数据。
- 每次更新都解压到**独立文件夹**。应用与 Windows 上的 pi CLI 共用 `%USERPROFILE%\.pi\agent` 或 `PI_CODING_AGENT_DIR`，与 WSL 环境并不自动互通。不要让两个服务同时修改同一会话。请检查自启设置并更新快捷方式。
- 回退时从新版托盘菜单退出，再启动保留的旧版。卸载时关闭自启并退出，只移除解压目录，保留共用的 pi 目录。另见 [CLI 迁移](./README.zh-CN.md#从-pi-web-迁移与回退)和[发布清单](./release.md)。
