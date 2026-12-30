# Pi Web Desktop · macOS

双击 `Pi Web Desktop.app` 后，Tauri 2 在独立的 macOS 窗口中加载 Pi Web Desktop。应用包内含 Node、Next.js 生产构建和 Pi SDK。正常启动不打开浏览器，用户点击外部网页链接时交给 Google Chrome。

## 下载安装

首版尚未发布。发布后可在 [GitHub Releases](https://github.com/littlecabbage/pi-web-desktop/releases) 下载对应架构的独立窗口版（macOS 13.5 及以上）。以下链接在发布后生效。

- [Apple 芯片 · Pi-Web-Desktop-macos-arm64.zip](https://github.com/littlecabbage/pi-web-desktop/releases/latest/download/Pi-Web-Desktop-macos-arm64.zip)
- [Intel · Pi-Web-Desktop-macos-x64.zip](https://github.com/littlecabbage/pi-web-desktop/releases/latest/download/Pi-Web-Desktop-macos-x64.zip)

解压后把 `Pi Web Desktop.app` 拖到「应用程序」。无需安装菜单栏版。安装包采用临时签名，尚未通过 Apple 公证。更新时先结束任务并退出 Desktop，再从同一发布页下载新版本替换。文件名含 `Pi-WB-Menu` 的 macOS 包是菜单栏版。

## 使用

| 操作 | 行为 |
| --- | --- |
| ⌘N | 新建会话，需要先选中项目 |
| ⌘, | 打开设置 |
| ⌘R | 重新加载窗口 |
| ⌘W 或红色关闭按钮 | 隐藏窗口，保留后台服务 |
| 点击 Dock 图标、从菜单栏选择显示或再次启动 | 恢复原窗口 |
| ⌘Q 或从菜单栏退出 | 关闭桌面端和它创建的本地服务，运行中的任务也会结束 |

旧的菜单栏版 `Pi Web.app` 可以保留。桌面版默认读取 Pi 的配置和会话目录，应用的网页存储与 Chrome 分开。不要在两个服务里同时修改同一个会话。从旧版独立窗口切换时，请先按 [Mac 迁移说明](../docs/macos-app.zh-CN.md#迁移更新与回退)保存未发送的草稿。从浏览器迁移草稿、机器列表和标题模型时，先以新版打开原来的地址，在「设置 → 常规 → 迁移浏览器数据」中导出 JSON，再在新窗口同一位置导入。文件含明文草稿，请妥善保管。需要回退时退出 Desktop，打开原版即可。

## 构建

本地构建面向 macOS 13.5 及以上，使用当前 Mac 的架构和本地签名。需要 Rust、Xcode 命令行工具，以及来自可信来源、架构相同的本仓库菜单栏应用 `Pi WB Menu.app`。运行包版本须与 `desktop/src-tauri/Cargo.toml` 一致。更新运行包时同步修改 Cargo 的包版本及锁文件，核对首页、设置入口与快捷键。

在仓库根目录运行以下命令。可以传入解压后的发布包或 `packaging/macos/build-app.sh` 的输出，参数使用绝对路径。

```sh
desktop/build-macos.sh "/Applications/Pi WB Menu.app"
open "desktop/out/Pi Web Desktop.app"
```

脚本校验输入签名、包名、架构和版本，只复用运行包与图标。安装后不依赖源应用、仓库、开发服务器或系统 Node。此流程不会自动包含工作树中未打包的 Web 改动。Developer ID 签名、公证与应用内更新尚未接入。

GitHub Actions 在独立构建目录中调用 `desktop/package-macos.sh`，用本次构建的运行包版本同步 Cargo 清单与锁文件。同一台 Mac 交叉编译两种架构，分别解压最终 ZIP 并校验签名、架构和版本。与构建机同架构的版本还会执行 Rust 测试和 `smoke.mjs`。

## 运行方式与排查

- 首次启动把运行包复制到 `~/Library/Caches/io.github.littlecabbage.pi-wb-desktop/runtime/<payload-id>`，供 Next.js 轮换预览密钥。应用包本身保持只读。
- 只监听回环地址。优先用 `127.0.0.1:30142`，遇到占用依次探测到 `30162`。端口变动会切换网页存储的来源。
- 启动器继承交互式登录 Shell 的工具路径，核对本次启动记录、端口和实际监听进程。首页完整返回后，WebKit 直接打开本地地址。页面没有获得 Tauri 命令权限。
- 本地服务无需登录。同一台电脑上能访问该端口的其他进程也可以调用接口，包括读写文件和使用终端。请仅在可信的本机环境运行。
- 退出时只通知应用自己的启动器，后者负责转发信号并回收 Next.js。如应用异常退出，原有的父进程检测与 IPC 断开处理负责收尾。
- 菜单栏可定位 `~/Library/Logs/io.github.littlecabbage.pi-wb-desktop/server.log`。服务启动失败或异常退出时，可以在提示中重试。退出后可删除对应版本的运行缓存以便下次启动重新复制。

## 验证

```sh
cargo test --manifest-path desktop/src-tauri/Cargo.toml --locked --release
node --test packaging/tauri-macos.test.mjs packaging/exit-with-app.test.mjs lib/pi-web-options.test.mjs lib/pi-web-cli-commands.test.mjs lib/pi-web-node-args.test.mjs lib/process-lifecycle.test.mjs
node desktop/smoke.mjs "/Applications/Pi Web Desktop.app"
codesign --verify --strict "/Applications/Pi Web Desktop.app"
```

集成测试从指定应用复制独立运行包，在临时目录验证直接访问首页、创建空 Pi 会话、SSE、文件列表与读取、终端输入和输出，不发送模型请求。窗口、快捷键、端口冲突、重复启动及退出需要在 macOS 上实测。
