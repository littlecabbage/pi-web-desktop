# 参与贡献 Pi Web Desktop

[English](../CONTRIBUTING.md)

Pi Web Desktop 是 [pi 编程智能体](https://github.com/earendil-works/pi)的本地桌面与浏览器界面，源自 [agegr/pi-web](https://github.com/agegr/pi-web)，独立维护。请在[本仓库](https://github.com/littlecabbage/pi-web-desktop/issues)提 issue，PR 目标为 `littlecabbage/pi-web-desktop:main`，不要发到原项目。引入上游改动时附来源提交链接，说明本地修改，保留署名与 [MIT 声明](../LICENSE)。

如需报告安全问题，请先[索取私密联系方式](../SECURITY.md)，再私下提供详情。独立维护后的改动见[变更记录](../CHANGELOG.md)。

## Pi Web Desktop 做什么

- **让本地工作区更好用**。用户可以从首页回到项目，切换机器，在会话、中央文件标签和停靠终端之间切换。手机端保留单个全屏面板的操作方式。
- **做好桌面与浏览器集成**。区分 Apple 芯片 Mac 和 Windows x64/Arm64 的 Tauri 独立应用与 `pi-web-desktop` 启动的浏览器界面。远程访问需要在应用外配置访问控制。
- **保持与 pi 兼容**。与 CLI 共用 SDK、会话格式和扩展。用户在发送前可选择优化草稿，也可以单独选择生成会话标题的模型。这些功能由客户端提供，保持 pi 的提示模板展开、工具行为和会话语义不变。扩展请求的含义以 pi 的 TUI（`@earendil-works/pi-tui`）为准。

## 不在范围内

- **改变 pi 本身的行为**：系统提示词、工具行为、提示模板展开、重试、压缩，以及写进会话文件的内容。请到 pi 上游提出。
- **可以做成 pi 扩展的功能**：比如定时消息、自定义命令、新的 provider。扩展在 pi 和 Pi Web Desktop 里都能用。
- **只有 Pi Web Desktop 认的配置或扩展 API**：只有 Pi Web Desktop 读取的新配置文件；新的 `ctx.ui.*` 选项或 `extension_ui_request` 字段；给现有字段赋予新含义。pi 协议已经表达的东西，怎么显示由网页端自己决定。唯一的例外是扩展的网页卡片（用于工具，或命令里的 `ctx.ui.custom()`）：pi 事件总线上的两条 `pi-web/v1/*` 消息，pi CLI 会忽略它们（[ADR 0008](adr/0008-web-plugins.md)）。Pi Web Desktop 服务端为自己的页面在事件上填写的字段（`webCard`），扩展既不设置也读不到，属于显示，不算扩展 API。
- **IDE 或 Git 客户端功能**：超出[现有文本就地编辑](adr/0009-in-place-text-editing.md)的编辑器功能、新建文件、复制、批量操作、提交历史和第二套 diff 视图。
- **新的子系统或运行模式**：定时调度、长期运行的后台 agent、扩展网页卡片（[ADR 0008](adr/0008-web-plugins.md)）以外的 UI 插槽、第二种“精简”模式、可任意拆分窗格的布局系统。欢迎改进现有的文件标签和终端停靠体验。
- **内置主题之外的视觉定制**：自定义主题、皮肤、聊天背景、额外的强调色。可以选择内置主题或跟随系统，也可以调整少量排版设置。
- **新增会话管理流程**。超出首页和侧栏现有操作的改动，请先开 issue 讨论。
- **修改 pi 的私有方法或内部状态**：这些在 pi 版本之间随时会变。请向上游申请一个 API。

## 容易合并的改动

- 带有在 `main` 上的复现步骤、并修复根因而不是症状的 bug 修复。
- 不需要新增设置项的小体验改进，尤其是与 pi TUI 行为一致的。
- 更好地渲染 pi 已经产出的内容：工具输出、Markdown、扩展界面。
- 手机、PWA、Windows 和旧版 Safari 的适配修复。
- 附带前后对比数据的性能优化。

## 界面规则

- 同一个信息只显示一次，显示在 pi 产生它的位置。
- 一个好的默认值胜过一个设置项。只有两种选择都很常见时才加开关。
- 顶栏和输入框保持简洁，配置项放到设置里。
- 使用 `app/globals.css` 里已有的主题变量，不要新增颜色。

## 提交 PR 之前

- **做新功能前先开 issue**，说明使用场景。先确认是否合适，可以省掉白做的工作。
- **一个 PR 只做一件事**，不相关的修复请分开提交。
- **修复问题时**写明在 `main` 上的复现步骤、系统、架构和启动方式。补回归测试，报告实际运行结果，隐去凭据、个人路径和会话内容。
- **运行检查**：`npm test`、`node_modules/.bin/tsc --noEmit`、`npm run lint`。开发期间不要运行 `next build`（见 [AGENTS.md](../AGENTS.md)）。
- **新增界面文字**要同步到[所有内置语言包](./i18n.md#adding-or-changing-ui-text)，占位符与英文一致。
- **阅读相关的专题笔记**：[AGENTS.md](../AGENTS.md) 列出了代码各部分对应的 `docs/agents/` 笔记，改动哪些文件，就读哪些笔记。
- **尽量不引入新的运行时依赖**；确实需要时请说明理由。

合入 `main` 后，Desktop 构建成功会自动更新 `nightly` 预发布版。单独推送标签不会发布。正式版须在 `main` 上手动运行 Desktop（`workflow_dispatch`），`tag` 填写已指向 `main` 最新提交的版本标签，`confirm_sha` 填写该提交的完整 SHA，且该提交必须通过 CI。修改安装包时请核对[发布清单](./release.md)、同步相关指南，说明哪些平台未测试。不要改动封存的演示项目。
