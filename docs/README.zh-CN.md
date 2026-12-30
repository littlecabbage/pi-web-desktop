# Pi Web Desktop

[English](../README.md) | [日本語](./README.ja.md) | [Русский](./README.ru.md)

Pi Web Desktop 是 [pi 编程智能体](https://github.com/earendil-works/pi)的本地工作区，可在桌面窗口或浏览器中使用。你可以继续在终端里开始的会话，打开文件查看 Git 差异，用内置终端跑测试，再回到对话继续写草稿。

[littlecabbage/pi-web-desktop](https://github.com/littlecabbage/pi-web-desktop) 是源自 [agegr/pi-web](https://github.com/agegr/pi-web) 的独立开源项目，保留原始 [MIT 许可声明](../LICENSE)，独立管理版本和发布。请在本项目的 [Issues](https://github.com/littlecabbage/pi-web-desktop/issues) 反馈问题或提出建议。

**首个正式版 0.26.0 尚未发布。** [从源码运行](#快速开始) · [变更记录](../CHANGELOG.md) · [安全反馈](../SECURITY.md) · [GitHub Releases](https://github.com/littlecabbage/pi-web-desktop/releases)

![Pi Web Desktop 首页展示最近项目、会话和本机侧栏](./screenshot2.png)

## 功能

Apple 芯片 Mac 和 Windows 桌面版均自带本地服务，在独立的 Tauri 窗口中打开工作区。如需在浏览器中使用，请选择 CLI。

- **首页**：置顶常用项目，从项目卡片继续最近的会话，搜索所有会话，或打开新的项目文件夹。
- **多机器**：在「设置 → 远程机器」中添加可信的 Pi Web Desktop 服务地址。你可以从侧栏查看连接状态，在新标签页打开远端工作区。若远端允许嵌入，也可在当前窗口打开。会话仍保存在各自的机器上。
- **中央文件标签页**：在桌面布局中，点击右侧文件树或 Git 面板中的文件，即可在中央的「会话」标签旁查看文件或差异。同一项目可共用一组文件标签，也可选择「绑定会话」，让每个会话保留各自的标签。
- **可停靠终端**：在同一目录打开多个终端，停靠到工作区底部或右侧。移动或隐藏终端不会中断正在运行的命令。
- **提示词优化**：在输入框中选择「快速优化」精简措辞，或用「深度优化」细化目标与约束。模型只收到草稿文本，不含附件或聊天记录。优化后不会自动发送消息。
- **自定义会话标题模型**：在「设置 → 个性化功能」中单独选择生成标题的模型。点击「生成标题」时，应用会把对话摘录发给所选模型，不会切换聊天模型。

### 会话、文件与设置

- **会话工作区**：按项目查找、继续、重命名、导出和删除对话，并查看运行状态、上下文占用、花费和压缩信息。
- **两种分支方式**：**新会话**会从较早的消息创建独立会话文件；**从此处编辑**会在当前会话内创建分支。
- **引用其他会话**：在输入框输入 `#`，选一个对话，就能把它的（有长度上限的）记录作为历史上下文带进你的消息。
- **项目文件工具**：浏览和上传文件、查看 Git Diff，并预览源码、Markdown、图片、音频、PDF 和 DOCX；文件变化后会自动刷新。
- **Git worktree**：从侧边栏切换 checkout，同时把同一仓库不同 worktree 的会话归在一起。
- **网页配置**：无需离开 Pi Web Desktop，即可管理 Provider 登录和 API Key、模型、模型测试、插件包及技能。
- **英文、简体中文、繁体中文、韩文、俄文和阿拉伯文界面**：Pi Web Desktop 首次打开时跟随浏览器语言，也可在「设置 → 常规 → 语言」中切换语言。

## 快速开始

**从源码运行**需要 Git、Node.js 22.19.0 或更高版本和 npm。以下命令启动浏览器版，不会启动打包好的桌面应用。

> **升级前请检查监听地址和反向代理。** 网页和 API **没有内置身份验证**。若之前依赖网页密码，请先将服务限制在本机回环地址，并为[远程访问](#远程访问)配置独立的访问控制，再启动新版。模型提供商和 MCP 的登录流程保持不变。

```bash
git clone --branch main https://github.com/littlecabbage/pi-web-desktop.git
cd pi-web-desktop
npm ci
npm run dev
```

在浏览器打开 [http://127.0.0.1:30141](http://127.0.0.1:30141)，从「首页」打开项目或继续已有会话。如果 pi 还没有可用模型，请在「设置 → 模型」中配置提供商。在终端按 `Ctrl+C` 可停止开发服务器。

要试用主线版本，请在 [GitHub Releases](https://github.com/littlecabbage/pi-web-desktop/releases) 查看 **nightly** 预发布版。合入 `main` 并通过 Desktop 构建后，`nightly` 会自动更新，不影响 **Latest**。

- **桌面版**：参阅 [Mac DMG](./macos-app.zh-CN.md) 或 [Windows 安装器](./windows-app.zh-CN.md) 指南。
- **浏览器版**：从同一版本下载 `pi-web-desktop.tgz`。准备好 Node.js 22.19.0 或更高版本，在下载目录执行 `npm install -g ./pi-web-desktop.tgz`，再运行 `pi-web-desktop`。

<details>
<summary>桌面版下载与 CLI 安装（正式发布后可用）</summary>

下列链接和命令仅在正式版标记为 **Latest** 后生效。单独推送标签不会发布。维护者须在 `main` 上[手动运行 Desktop](./release.md)（`workflow_dispatch`），在 `tag` 填入已指向 `main` 最新提交的 `vX.Y.Z` 标签，在 `confirm_sha` 填入该提交的完整 SHA。该提交的 CI 必须通过。

### 桌面版

| | 下载 | 系统要求 |
| --- | --- | --- |
| **Mac · Tauri** | [Apple 芯片 · DMG](https://github.com/littlecabbage/pi-web-desktop/releases/latest/download/Pi-Web-Desktop-macos-arm64.dmg) | macOS 13.5 或更高 |
| **Windows · Tauri** | [x64 安装器](https://github.com/littlecabbage/pi-web-desktop/releases/latest/download/Pi-Web-Desktop-windows-x64-Setup.exe) · [Arm64 安装器](https://github.com/littlecabbage/pi-web-desktop/releases/latest/download/Pi-Web-Desktop-windows-arm64-Setup.exe) | Windows 10 或 11 |

- **[Mac](./macos-app.zh-CN.md)**：打开 DMG，将 `Pi Web Desktop.app` 拖入「应用程序」。应用使用临时签名，未经 Apple 公证。
- **[Windows](./windows-app.zh-CN.md)**：核对来源，运行对应架构的 `Setup.exe` 安装器，再从「开始」菜单启动 Pi Web Desktop（`Pi Web Desktop.exe`）。安装器未签名，可能触发 SmartScreen 提示。

### 从 GitHub Releases 安装 CLI

需要 Node.js 22.19.0 或更高版本。用 npm 安装已发布的压缩包，不要求本项目已上架 npm。

```bash
npm install -g https://github.com/littlecabbage/pi-web-desktop/releases/latest/download/pi-web-desktop.tgz
pi-web-desktop
```

如果只想试用，可以用 `npx` 启动同一版本，无需全局安装。

```bash
npx https://github.com/littlecabbage/pi-web-desktop/releases/latest/download/pi-web-desktop.tgz
```

如果没有自动打开浏览器，请访问 [http://127.0.0.1:30141](http://127.0.0.1:30141)。

#### 管理全局安装的 Pi Web Desktop

```bash
pi-web-desktop version          # 打印已安装的版本
pi-web-desktop status           # 列出正在运行的服务
pi-web-desktop stop [--port N]  # 停止正在运行的服务
pi-web-desktop open [--port N]  # 在浏览器中打开正在运行的服务
pi-web-desktop update --check   # 检查 GitHub 上是否有新的正式版
```

更新前先结束任务，运行 `pi-web-desktop stop`，再执行 `pi-web-desktop update`。卸载用 `npm uninstall -g @littlecabbage/pi-web-desktop`。只有维护者另外手动发布了所需 npm 版本，才能按包名运行 `npm install -g @littlecabbage/pi-web-desktop`。

</details>

### 从 Pi Web 迁移与回退

1. 保留旧应用或安装包。结束任务，关闭旧版登录自启并退出；旧 CLI 用 `pi-web stop` 停止。切换前安全备份 pi 数据目录。
2. 在同一账户下沿用 `~/.pi/agent`（或 `PI_CODING_AGENT_DIR`），无需导入会话。不要让两个服务同时写同一会话。换端口或切到 Tauri 后，浏览器草稿和偏好可能不会带过去。
3. 新 CLI 在数据目录下单独记录自己的进程。回退时退出新应用或执行 `pi-web-desktop stop`，再用原配置打开旧应用或运行 `pi-web`。保留共用的 pi 数据。

**跨源迁移浏览器数据**

1. 旧应用没有导出功能。停止旧服务后，让**新版在旧地址运行**（协议、主机名和端口都保持不变），用原浏览器的同一用户配置打开旧地址。
2. 在「设置 → 常规 → 迁移浏览器数据」中导出 JSON。文件包含明文草稿、机器列表、首页状态和会话标题模型选择，不含 pi 会话文件或登录凭据，请妥善保管。
3. 在目标浏览器或桌面窗口打开新地址，从同一设置页导入文件，再重新加载页面。只导入可信文件。

导入时按地址合并机器列表，不覆盖本地已有的机器配置、草稿和设置。如果草稿或机器列表达到容量上限，请在目标端的对应列表中腾出空间，再用**同一份文件**重试。只会补入上次因容量不足未能导入的条目。

如果旧版已把某次导入标为完成，就无法判断当时漏掉了哪些条目。请先核对目标端数据，再决定是否重新导出。新导出的文件可能带回你已经清除的草稿。

## 配置

CLI 优先使用命令行参数，其次是 `PI_WEB_DESKTOP_*`，最后才读取上游兼容变量 `PI_WEB_*`。pi 自身的 `PI_CODING_AGENT_DIR` 保持不变。

**监听地址**：CLI 只接受旧变量 `PI_WEB_HOSTNAME` 中的回环地址。若旧值为非回环地址（如 `0.0.0.0`），CLI 会发出警告并回退到 `127.0.0.1`。只有显式设置 `PI_WEB_DESKTOP_HOSTNAME` 或使用 `--hostname`（`-H`）才能让 CLI 监听非回环地址。两种方式都不会启用网页认证，详见[远程访问](#远程访问)。

| 参数或环境变量 | 用途 | 默认值 |
| --- | --- | --- |
| `--help`、`-h` | 打印启动选项并退出 | — |
| `--port <端口>`、`-p <端口>`、`PI_WEB_DESKTOP_PORT` 或 `PORT` | 服务端口 | `30141` |
| `--hostname <主机>`、`-H <主机>` 或 `PI_WEB_DESKTOP_HOSTNAME` | 监听主机名 | `127.0.0.1` |
| `--no-open` 或 `PI_WEB_DESKTOP_NO_OPEN=1` | 不自动打开浏览器 | 自动打开 |
| `PI_WEB_DESKTOP_APP_NAME` | 安装后的 PWA 名称 | `Pi Web Desktop` |
| `PI_WEB_DESKTOP_SKIP_VERSION_CHECK=1` | 关闭 Pi Web Desktop 的更新检查 | 未设置 |
| `PI_WEB_DESKTOP_ALLOWED_HOSTS` | Pi Web Desktop 还接受的主机名，例如反向代理的主机名，用逗号分隔 | 未设置 |
| `PI_WEB_DESKTOP_FRAME_ANCESTORS` | 允许用 iframe 嵌入 Pi Web Desktop 的来源，用逗号分隔 | 仅限同源 |
| `PI_WEB_DESKTOP_WORKTREE_BASE_SUFFIX` | 新建 worktree 所在文件夹名的后缀 | `-worktrees` |
| `PI_WEB_DESKTOP_IDLE_TIMEOUT_MS` | 会话空闲多少毫秒后关闭；`0` 表示不关闭 | `600000`（10 分钟） |
| `PI_WEB_DESKTOP_SHUTDOWN_DEADLINE_MS` | 留给扩展处理 `session_shutdown` 的毫秒数 | `5000`（5 秒） |
| `PI_CODEMODE_MAX_WORKERS` | 所有会话合计可同时运行的 codemode 脚本数；每个脚本最多用 256 MB | `8` |

例如：

```bash
pi-web-desktop -p 8080 --no-open
PI_WEB_DESKTOP_APP_NAME='工作 Pi' pi-web-desktop
```

### 远程访问

任何能连到服务的人都可以在你的电脑上执行命令。**请勿直接将服务暴露到公网。** 桌面端只监听本机回环地址。建议 CLI 保持默认的 `127.0.0.1`，只允许受信任的用户访问。

使用 [SSH 隧道](https://man.openbsd.org/ssh.1#L)时，先在服务器上运行 `pi-web-desktop --no-open --hostname 127.0.0.1 --port 30141`。在客户端将 `user@server` 替换为实际的 SSH 用户名和主机地址，执行以下命令。

```bash
ssh -N -o ExitOnForwardFailure=yes -L 127.0.0.1:40141:127.0.0.1:30141 user@server
```

保持隧道运行，在客户端打开 <http://127.0.0.1:40141>。也可使用 [Tailscale Serve 并限制访问权限](./docker.md#from-a-phone-or-another-computer)。若反向代理转发自定义主机名，请把它加入 `PI_WEB_DESKTOP_ALLOWED_HOSTS`。该设置只校验主机名，用户访问权限需单独配置。

明文 HTTP 下浏览器最多只开六个连接，同时开着很多会话、终端或预览时请求会排队；见 [Serving Pi Web Desktop over HTTP/2](./http2.md)。

### Docker

可用 [Docker Compose 在本地构建](./docker.md)。GHCR 镜像由维护者按需手动发布，不保证每个版本都有。

### HTTP 代理

模型请求会走 `HTTP_PROXY`、`HTTPS_PROXY` 和 `NO_PROXY` 里的代理。

macOS 或 Linux：

```bash
HTTP_PROXY=http://127.0.0.1:7890 \
HTTPS_PROXY=http://127.0.0.1:7890 \
NO_PROXY=localhost,127.0.0.1 \
pi-web-desktop
```

Windows PowerShell：

```powershell
$env:HTTP_PROXY = "http://127.0.0.1:7890"
$env:HTTPS_PROXY = "http://127.0.0.1:7890"
$env:NO_PROXY = "localhost,127.0.0.1"
pi-web-desktop
```

## 注意事项

- **和 pi 共用**：Pi Web Desktop 使用 pi 的 `~/.pi/agent`（或 `PI_CODING_AGENT_DIR`），两者共用会话、模型、设置和模型提供商凭据。要共用会话，就把 Pi Web Desktop 运行在 pi 所在的地方：同一台机器、容器或 WSL。
- **文件访问**：文件浏览器只显示 Pi Web Desktop 已知的项目文件夹，不能浏览整个磁盘。
- **Git worktree**：见 [Pi Web Desktop 里的 Worktree](./worktrees.zh-CN.md)。
- **扩展的网页卡片**：pi 扩展可以把它的工具调用和命令画成聊天里或侧边标签页里的卡片，在 pi CLI 里仍是原来的 TUI。装上两个示例，再开一个新会话，它会提示你试什么：

  ```bash
  pi install npm:@agegr/pi-ask-user
  pi install npm:@agegr/pi-tic-tac-toe
  ```

  `/ask-user-demo` 让 agent 用卡片问你几道选择题；`/tic-tac-toe` 打开一个和 agent 对弈的棋盘。自己写一个：见 [Integration Hooks](./integrations.md#web-cards-for-extension-tools-and-commands)。
- **pi 插件**：为 pi CLI 写的插件可以直接用。怎么安装、显示在哪里、和终端有什么区别，见 [在 Pi Web Desktop 里使用 pi 插件](./extensions.zh-CN.md)。
- **集成接口**：嵌入 Pi Web Desktop 的应用可以替换会话行的右键菜单，服务端的 pi 扩展可以让会话不因空闲被关闭；见 [Integration Hooks](./integrations.md)。

## 开发

按[快速开始](#快速开始)从源码运行。在仓库根目录执行以下常用检查：

```bash
npm test
node_modules/.bin/tsc --noEmit
npm run lint
```

日常开发时不要运行 `next build` 或 `npm run build`。它们会写入 `.next/`，可能干扰开发服务器；仅在发布流程中执行构建。

开始做新功能之前，请先阅读[参与贡献](./CONTRIBUTING.zh-CN.md)，了解哪些改动在范围内以及提交 PR 前的检查项。

贡献者文档：[国际化](./i18n.md)和[发布流程](./release.md)。

## 仓库结构

```text
app/             Next.js 界面和 API 路由
components/      React 界面组件
features/        首页、多机器、文件标签页等桌面功能
hooks/           客户端状态和交互 hooks
lib/             会话、智能体、模型、文件、Git 和安全逻辑
public/          静态资源和 PWA 文件
bin/             npm CLI 入口及启动参数解析
desktop/         macOS 和 Windows 独立应用（Tauri）
packaging/       运行环境打包与分发检查
docs/            用户和贡献者文档
site/            静态官网（手动部署 Pages）
```

开发说明和 `docs/agents/` 下的专题笔记见 [AGENTS.md](../AGENTS.md)。

## 许可证

[MIT](../LICENSE)
