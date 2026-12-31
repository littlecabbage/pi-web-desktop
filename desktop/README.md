# Pi Web Desktop · macOS 与 Windows

Pi Web Desktop 使用 Tauri 2 独立窗口。应用自带 Node.js、Next.js 生产构建和 pi SDK，正常启动不打开浏览器，不依赖开发服务器或系统 Node.js。浏览器版由 `@littlecabbage/pi-web-desktop` 提供的 `pi-web-desktop` 命令启动。

## 下载安装

请从[最新正式版](https://github.com/littlecabbage/pi-web-desktop/releases/latest)下载与系统架构匹配的安装包。[nightly 预览版](https://github.com/littlecabbage/pi-web-desktop/releases/tag/nightly)随 `main` 成功构建而更新。若当前使用 0.25.x 或 0.26.0 预览版，请先备份数据，再手动安装 0.4.0。

| 平台 | 安装文件 | 安装方式 |
| --- | --- | --- |
| [macOS 13.5 及以上，仅 Apple 芯片](../docs/macos-app.zh-CN.md) | `Pi-Web-Desktop-macos-arm64.dmg` | 打开 DMG，将 `Pi Web Desktop.app` 拖入「应用程序」。应用使用临时签名，未经 Apple 公证。 |
| [Windows 10/11 x64](../docs/windows-app.zh-CN.md) | `Pi-Web-Desktop-windows-x64-Setup.exe` | 运行安装器，从「开始」菜单启动 Pi Web Desktop（`Pi Web Desktop.exe`）。 |
| [Windows 10/11 Arm64](../docs/windows-app.zh-CN.md) | `Pi-Web-Desktop-windows-arm64-Setup.exe` | 安装方式同上。两种 Windows 安装器均未签名，可能触发 SmartScreen 提示。 |

桌面端和 pi CLI 共用 `~/.pi/agent`（或 `PI_CODING_AGENT_DIR`）。不要在两个服务里同时修改同一个会话。窗口和浏览器的草稿、机器列表等数据分开保存。升级前请阅读[迁移与回退](../docs/README.zh-CN.md#从-pi-web-迁移与回退)；从旧版独立窗口切换时，请先按 [Mac 迁移说明](../docs/macos-app.zh-CN.md#迁移更新与回退)保存未发送的草稿。

## 构建

- 应用显示名称与安装后的可执行文件名为 `Pi Web Desktop`（Windows 带 `.exe`）。Tauri 标识为 `io.github.littlecabbage.pi-web-desktop`，Rust 包名和二进制目标均为 `pi-web-desktop`。
- 桌面端打包使用同一次构建的 CLI 压缩包 `pi-web-desktop.tgz`。核对 npm 包、锁文件、Cargo 清单和锁文件的版本。CI 输入和各平台产物见[发布清单](../docs/release.md)。

### macOS arm64

在 Apple 芯片 Mac 上准备 Rust、Xcode 命令行工具和对应版本的 `pi-web-desktop.tgz`。将压缩包放在仓库根目录，在该目录按目标选一条命令：

```sh
# 只构建 Pi Web Desktop.app
PI_WEB_DESKTOP_TARBALL=./pi-web-desktop.tgz bash desktop/build-macos.sh

# 构建发布用的 DMG
PI_WEB_DESKTOP_TARBALL=./pi-web-desktop.tgz bash desktop/package-macos.sh
```

打包使用指定压缩包里的 Web 运行环境，不会自动包含工作树中未打包的 Web 改动。请勿在运行开发服务器的工作树里构建生产包。临时签名可用于检查完整性，不代表 Developer ID 签名或 Apple 公证。

### Windows x64 与 arm64

Windows 构建为两种架构分别生成安装器和免安装 ZIP。免安装版需系统已有 WebView2，使用方法见 [Windows 说明](../docs/windows-app.zh-CN.md#免安装版)。测试时在对应架构的 Windows 环境中执行安装、启动、退出、更新和卸载，核对已安装的 `Pi Web Desktop.exe`。交叉编译或静态检查不能替代实机验证。

## 运行方式与验证

- 服务只监听回环地址，网页和 API 没有内置登录验证。同机能访问该端口的进程也能调用文件和终端接口，请仅在可信环境运行。
- macOS 上 ⌘N 新建会话（先选项目），⌘, 打开设置，⌘R 重新加载，⌘W 隐藏窗口，点击 Dock 图标恢复。⌘Q 停止应用自己的服务，请先结束任务。
- 通过本机回环地址访问端口转发的远程机器时，「独立窗口」在同一个应用进程中打开远端，保留本机主窗口。再次选择同一地址会恢复对应窗口。
- Windows 每次启动都会在 `%LOCALAPPDATA%\io.github.littlecabbage.pi-web-desktop\next` 下创建独立运行目录。两份预览密钥文件只写入该目录。下次启动会清理已退出进程的旧目录。可从托盘菜单打开运行日志。
- 首次启动时，macOS 将运行包复制到 `~/Library/Caches/io.github.littlecabbage.pi-web-desktop/runtime/<payload-id>`，供 Next.js 轮换预览密钥，应用包本身保持只读。启动失败时检查 `~/Library/Logs/io.github.littlecabbage.pi-web-desktop/server.log`。切换端口会改变网页存储的来源。

```sh
cargo test --manifest-path desktop/src-tauri/Cargo.toml --locked --release
# macOS：检查从最终 DMG 安装的应用
codesign --verify --strict "/Applications/Pi Web Desktop.app"
node desktop/smoke.mjs "/Applications/Pi Web Desktop.app"
```

在隔离的测试环境中检查首页、会话、SSE、文件读取和终端输入输出。手动验证窗口、端口冲突、重复启动及退出后的进程回收。记录实测平台和未覆盖项。
