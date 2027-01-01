# 参与贡献 Pi Web Desktop

[English](../CONTRIBUTING.md)

Pi Web Desktop 是 [pi 编程智能体](https://github.com/earendil-works/pi)的本地桌面与浏览器界面，源自 [agegr/pi-web](https://github.com/agegr/pi-web)，独立维护。请在[本仓库](https://github.com/littlecabbage/pi-web-desktop/issues)提 issue，PR 目标为 `littlecabbage/pi-web-desktop:dev-refactor`，不要发到原项目。引入上游改动时附来源提交链接，说明本地修改，保留署名与 [MIT 声明](../LICENSE)。

如需报告安全问题，请先[索取私密联系方式](../SECURITY.md)，再私下提供详情。独立维护后的改动见[变更记录](../CHANGELOG.md)。

## Pi Web Desktop 做什么

- **让本地工作区更好用**。用户可以从首页回到项目，切换机器，在会话、中央文件标签和停靠终端之间切换。手机端保留单个全屏面板的操作方式。
- **做好桌面与浏览器集成**。区分 Apple 芯片 Mac 和 Windows x64/Arm64 的 Tauri 独立应用与 `pi-web-desktop` 启动的浏览器界面。远程访问需要在应用外配置访问控制。
- **保持与 pi 兼容**。与 CLI 共用 SDK、会话格式和扩展。用户在发送前可选择优化草稿，也可以单独选择生成会话标题的模型。这些功能由客户端提供，保持 pi 的提示模板展开、工具行为和会话语义不变。扩展请求的含义以 pi 的 TUI（`@earendil-works/pi-tui`）为准。

## 怎么提新功能

先说清楚用户在 pi 项目里要完成什么、今天怎么做、改完能省下哪些操作。比如，提议从差异视图打开某次提交时，也请说明用户看完后怎么回到当前会话。

- **工作区功能**。文件编辑、Git、会话管理、布局和主题都可以按具体场景讨论。[ADR 0009](adr/0009-in-place-text-editing.md) 记录了现有编辑器的设计。目前一次只能编辑一个已有的文本文件。增加文件操作时，请说明如何限制访问范围、保护未保存的内容。
- **扩展与偏好设置**。如果同一功能在命令行里也有用，例如自定义命令或接入模型服务，优先考虑 pi 扩展。客户端专用设置要说明保存位置和老用户的升级方式。
- **后台任务**。提议新增定时任务或持续运行的功能时，请说明任务在哪台机器上执行、做什么、用户如何授权和停止。

## 与 pi 保持兼容

- 系统提示词、工具、模板展开、重试、压缩和会话文件格式应与命令行兼容。涉及 pi 本身的改动，请到 [pi 仓库](https://github.com/earendil-works/pi) 提出。
- 使用公开的 SDK 接口，不修改 pi 的私有方法或内部状态。
- 保留 `ctx.ui.*` 和 `extension_ui_request` 的字段及含义，显示方式由客户端决定。网页卡片沿用 [ADR 0008](adr/0008-web-plugins.md) 里两种 `pi-web/v1/*` 事件总线消息。服务端添加的 `webCard` 字段只供页面使用，扩展不读写它。

## 容易合并的改动

- 带有在 `dev-refactor` 上的复现步骤、并修复根因而不是症状的 bug 修复。
- 不需要新增设置项的小体验改进，尤其是与 pi TUI 行为一致的。
- 更好地渲染 pi 已经产出的内容：工具输出、Markdown、扩展界面。
- 手机、PWA、Windows 和旧版 Safari 的适配修复。
- 附带前后对比数据的性能优化。

## 设计评审

按[设计原则](../design-princlple.md)检查导航、草稿保护、数据发送范围和 pi 兼容性。涉及界面改动时附上 Figma 原稿画板链接，说明键盘、移动端和主题的验证结果。

## 提交前检查

在仓库根目录执行 `npm ci` 安装依赖。要为本地仓库启用[提交钩子](../.pre-commit-config.yaml)，先安装 [pre-commit](https://pre-commit.com/#installation) 4.4.0 或更高版本（例如 `pipx install pre-commit`），再执行以下命令。

```sh
pre-commit validate-config
pre-commit install
pre-commit run --all-files
```

每次提交时，Git 会检查暂存改动中的空白错误和冲突标记。文档和发布链接测试每次都运行，能发现删除或重命名文件导致的断链。ESLint 使用项目内安装的版本，只检查暂存的 JavaScript 和 TypeScript 文件。这些检查不会自动改写文件。

检查失败时，修复报错并重新暂存，再用 `pre-commit run` 复查。即使传入 `--all-files`，Git 差异检查仍只检查暂存区。可用 `pre-commit uninstall` 移除当前仓库的钩子。提交 PR 前仍需运行下方的全量检查。

## 提交 PR 之前

开发和 PR 的目标分支为 `dev-refactor`。从[开发指南](./development/getting-started.md)开始，按[模块边界](./architecture/boundaries.md)确定修改范围。

- **做新功能前先开 issue**，说明使用场景。先确认是否合适，可以省掉白做的工作。
- **一个 PR 只做一件事**，不相关的修复请分开提交。
- **修复问题时**写明在 `dev-refactor` 上的复现步骤、系统、架构和启动方式。补回归测试，报告实际运行结果，隐去凭据、个人路径和会话内容。
- **运行检查**：`npm test`、`npm run typecheck`、`npm run lint`。
- **新增界面文字**要同步到[所有内置语言包](./i18n.md#adding-or-changing-ui-text)，占位符与英文一致。
- **阅读相关的专题笔记**：[AGENTS.md](../AGENTS.md) 列出了代码各部分对应的 `docs/agents/` 笔记，改动哪些文件，就读哪些笔记。
- **尽量不引入新的运行时依赖**；确实需要时请说明理由。

合入 `dev-refactor` 后，Desktop 构建成功会自动更新 `nightly` 预发布版。单独推送标签不会发布。正式版须在 `dev-refactor` 上手动运行 Desktop（`workflow_dispatch`），`tag` 填写已指向 `dev-refactor` 最新提交的版本标签，`confirm_sha` 填写该提交的完整 SHA，且该提交必须通过 CI。修改安装包时请核对[发布清单](./release.md)、同步相关指南，说明哪些平台未测试。
