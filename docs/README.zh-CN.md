# Pi Web Desktop

[English](../README.md) | [日本語](./README.ja.md) | [Русский](./README.ru.md)

在桌面应用或浏览器里接着处理 [pi 编程智能体](https://github.com/earendil-works/pi) 的命令行会话。把 Git 差异放在对话旁边，修改文件，再用停靠终端跑测试。

**[下载最新正式版](https://github.com/littlecabbage/pi-web-desktop/releases/latest)** · [快速开始](#快速开始) · [远程访问](#远程访问) · [从源码运行](#开发) · [文档索引](./README.md)

![Pi Web Desktop 首页展示最近项目、会话和本机侧栏](./screenshot2.png)

*首页中的项目和会话均为示例。*

## 快速开始

桌面版自带运行环境，浏览器版由 CLI 启动。参与开发可直接[从源码启动](#开发)。

### 桌面版

| | 下载 | 系统要求 |
| --- | --- | --- |
| **Mac · Tauri** | [Apple 芯片 · DMG](https://github.com/littlecabbage/pi-web-desktop/releases/latest/download/Pi-Web-Desktop-macos-arm64.dmg) | macOS 13.5 或更高 |
| **Windows · Tauri** | [x64 安装器](https://github.com/littlecabbage/pi-web-desktop/releases/latest/download/Pi-Web-Desktop-windows-x64-Setup.exe) · [Arm64 安装器](https://github.com/littlecabbage/pi-web-desktop/releases/latest/download/Pi-Web-Desktop-windows-arm64-Setup.exe) | Windows 10 或 11 |

桌面版自带 Node.js，启动时会运行本地服务。[Mac 版](./macos-app.zh-CN.md)使用临时签名，未经 Apple 公证。[Windows 安装器](./windows-app.zh-CN.md)需要管理员授权，因未签名可能触发 SmartScreen。Windows 指南也提供了便携 ZIP 的使用方法。

### 在 Linux、macOS 或 Windows 上使用浏览器版

> **让服务只监听 `127.0.0.1`。** 网页和 API 都没有内置登录验证，能连接服务的人可以读取文件和执行命令。旧版密码已失效，升级前请先[限制访问](#远程访问)。

先安装 Node.js 22.19.0 或更高版本和 npm，再从 GitHub Releases 安装稳定版 CLI 并启动。

```bash
npm install -g https://github.com/littlecabbage/pi-web-desktop/releases/latest/download/pi-web-desktop.tgz
pi-web-desktop
```

<details>
<summary>临时试用、查看状态、更新与卸载</summary>

如果只想试用，可以用 `npx` 启动同一版本，无需全局安装。

```bash
npx https://github.com/littlecabbage/pi-web-desktop/releases/latest/download/pi-web-desktop.tgz
```

**管理全局安装的 Pi Web Desktop**

```bash
pi-web-desktop version          # 打印已安装的版本
pi-web-desktop status           # 列出正在运行的服务
pi-web-desktop stop             # 停止正在运行的服务
pi-web-desktop open             # 在浏览器中打开正在运行的服务
pi-web-desktop update --check   # 检查 GitHub 上是否有新的正式版
```

更新前先结束任务，运行 `pi-web-desktop stop`，再执行 `pi-web-desktop update`。卸载用 `npm uninstall -g @littlecabbage/pi-web-desktop`。只有维护者另外手动发布了所需 npm 版本，才能按包名运行 `npm install -g @littlecabbage/pi-web-desktop`。

</details>

## 继续会话、检查文件和运行测试

1. **打开项目**。浏览器版访问 <http://127.0.0.1:30141>。选择文件夹或继续已有会话。首次使用 pi 时，在「设置 → 模型」连接提供商。
2. **确认工作目录**。可以用 [Git 工作树](./worktrees.zh-CN.md)隔离分支，在会话旁打开文件或差异。文件标签按项目共享，切换同一项目中的会话时可以接着看。
3. **验证结果**。在[终端](./terminal.md)里运行项目测试。终端可以停靠在下方或右侧，隐藏面板后命令继续运行。

要继续命令行里的会话，请在运行 pi 的同一环境、同一用户下启动服务。如果用的是 WSL，就在对应的 WSL 环境里启动。两者共用 `~/.pi/agent` 或 `PI_CODING_AGENT_DIR` 中的会话、模型配置和凭据。同一时间只让一个服务写入同一会话。

<details>
<summary>创建会话分支、引用其他会话和切换界面语言</summary>

- 从较早的消息选择「新会话」会创建独立的会话文件。「从此处编辑」会在当前会话里创建分支。
- 在输入框里键入 `#` 并选择会话，可以把一段有长度限制的历史记录加到当前消息中。
- 初始界面语言跟随浏览器。可在「设置 → 常规 → 语言」中切换[界面语言](./i18n.md#current-languages)。

</details>

### 可按需启用的功能

即使关闭全部[可选组件](./development/components.md)，仍能在本地对话、编辑文件、运行命令和修改设置。仓库随附的六个组件分为三组。

- **导航**。在首页固定常用项目，最多显示四张项目卡片。可从侧栏切换受信任的机器，也可在长对话中预览之前的轮次。会话留在各自的机器上。
- **Git 历史**。查看当前项目的提交图。关闭提交图后，仍可查看文件差异。
- **模型操作**。「快速优化」和「深度优化」只向模型发送草稿文字，附件和聊天记录不会随之发送。确认改写结果后再自行发送。生成会话标题可单独选模型，执行时会发送对话摘录，聊天模型保持不变。

[pi 扩展](./extensions.zh-CN.md)沿用 CLI 的配置。扩展可以通过 [Web Card](./integrations.md#web-cards-for-extension-tools-and-commands) 在界面里展示工具和命令。

## 远程访问

在项目所在机器上运行服务，保持本机回环监听，通过 SSH 或 Tailscale 控制访问。请勿把服务端口直接暴露到公网。

使用 [SSH 隧道](https://man.openbsd.org/ssh.1#L)时，先在服务器上运行 `pi-web-desktop --no-open --hostname 127.0.0.1 --port 30141`。在客户端将 `user@server` 替换为实际的 SSH 用户名和主机地址，执行以下命令。

```bash
ssh -N -o ExitOnForwardFailure=yes -L 127.0.0.1:40141:127.0.0.1:30141 user@server
```

保持隧道运行，在客户端打开 <http://127.0.0.1:40141>。也可使用 [Tailscale Serve 并限制访问权限](./http2.md#tailscale-serve)。若反向代理转发自定义主机名，请把它加入 `PI_WEB_DESKTOP_ALLOWED_HOSTS`。该设置只校验主机名，用户访问权限需单独配置。

限制好访问权限后，可在「设置 → 远程机器」添加服务地址，从侧栏打开远程工作区。

## 从 Pi Web 迁移与回退

1. 保留旧应用或安装包。结束任务，关闭旧版登录自启并退出；旧 CLI 用 `pi-web stop` 停止。切换前安全备份 pi 数据目录。
2. 在同一账户下沿用 `~/.pi/agent`（或 `PI_CODING_AGENT_DIR`），无需导入会话。不要让两个服务同时写同一会话。换端口或切到 Tauri 后，浏览器草稿和偏好可能不会带过去。
3. 新 CLI 在数据目录下单独记录自己的进程。回退时退出新应用或执行 `pi-web-desktop stop`，再用原配置打开旧应用或运行 `pi-web`。保留共用的 pi 数据。

<details>
<summary>跨源迁移浏览器数据</summary>

1. 旧应用没有导出功能。停止旧服务后，让**新版在旧地址运行**（协议、主机名和端口都保持不变），用原浏览器的同一用户配置打开旧地址。
2. 在「设置 → 常规 → 迁移浏览器数据」中导出 JSON。文件包含明文草稿、机器列表、首页状态和会话标题模型选择，不含 pi 会话文件或登录凭据，请妥善保管。
3. 在目标浏览器或桌面窗口打开新地址，从同一设置页导入文件，再重新加载页面。只导入可信文件。

导入时按地址合并机器列表，不覆盖本地已有的机器配置、草稿和设置。如果草稿或机器列表达到容量上限，请在目标端的对应列表中腾出空间，再用**同一份文件**重试。只会补入上次因容量不足未能导入的条目。

如果旧版已把某次导入标为完成，就无法判断当时漏掉了哪些条目。请先核对目标端数据，再决定是否重新导出。新导出的文件可能带回你已经清除的草稿。

</details>

## 配置

CLI 优先使用命令行参数，其次是 `PI_WEB_DESKTOP_*`，最后才读取上游兼容变量 `PI_WEB_*`。pi 自身的 `PI_CODING_AGENT_DIR` 保持不变。

<details>
<summary>启动选项、环境变量与示例</summary>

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

```bash
pi-web-desktop -p 8080 --no-open
PI_WEB_DESKTOP_APP_NAME='工作 Pi' pi-web-desktop
```

</details>

<details>
<summary>为模型请求配置代理</summary>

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

</details>

## 开发

使用 Git、Node.js 22.19.0 或更高版本和 npm。以下命令会同时启动 React 工作区与 Node 服务。

```bash
git clone --branch dev-refactor https://github.com/littlecabbage/pi-web-desktop.git
cd pi-web-desktop
npm ci
npm run dev
```

打开 <http://127.0.0.1:30141>。用 `Ctrl+C` 停止开发服务后，依次运行 `npm run build` 和 `npm start` 验证生产构建。

| 职责 | 目录 |
| --- | --- |
| React 工作区与原生窗口 | `apps/web/` · `apps/desktop/` |
| CLI、HTTP 与事件流 | `apps/cli/` · `apps/server/` |
| 业务逻辑与 pi SDK 适配 | `core/` · `runtime/pi/` |
| 共享包与可选功能 | `packages/` · `components/` |
| 测试与打包发布 | `tests/` · `packaging/` |

提交 PR 前请先看[设计原则](../design-princlple.md)和[贡献指南](./CONTRIBUTING.zh-CN.md)，按需启用[提交前检查](./CONTRIBUTING.zh-CN.md#提交前检查)，并运行 `npm run typecheck`、`npm run lint` 和 `npm test`。

[文档索引](./README.md) · [开发指南](./development/getting-started.md) · [架构与边界](./architecture/overview.md) · [测试](../tests/README.md) · [国际化](./i18n.md) · [发布流程](./release.md)

<details>
<summary>维护者如何发布正式版</summary>

`dev-refactor` 的 Desktop 构建成功后会更新 [nightly 预览版](https://github.com/littlecabbage/pi-web-desktop/releases/tag/nightly)。

单独推送标签不会发布。维护者须在 `dev-refactor` 上[手动运行 Desktop](./release.md)（`workflow_dispatch`），在 `tag` 填入已指向 `dev-refactor` 最新提交的 `vX.Y.Z` 标签，在 `confirm_sha` 填入该提交的完整 SHA。该提交的 CI 必须通过。

将已验证的压缩包发布到 npm，需要在 `main` 上另行手动运行 **Publish**。

</details>

[变更记录](../CHANGELOG.md) · [安全反馈](../SECURITY.md) · [问题与建议](https://github.com/littlecabbage/pi-web-desktop/issues) · [GitHub Releases](https://github.com/littlecabbage/pi-web-desktop/releases)

## 许可证

[Pi Web Desktop](https://github.com/littlecabbage/pi-web-desktop) 源自 [agegr/pi-web](https://github.com/agegr/pi-web)，由本项目独立维护和发布，保留原始 [MIT 许可声明](../LICENSE)。
