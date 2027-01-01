# Pi Web Desktop 文档导航

[English](../README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [Русский](README.ru.md)

## 使用与安装

| 任务 | 入口 |
| --- | --- |
| 运行浏览器版、安装 CLI、迁移与回退 | [快速开始](README.zh-CN.md#快速开始) · [迁移](README.zh-CN.md#从-pi-web-迁移与回退) |
| 安装桌面版 | [macOS](macos-app.zh-CN.md) · [Windows](windows-app.zh-CN.md) |
| 在另一台机器上工作 | [远程访问](README.zh-CN.md#远程访问) · [HTTP/2 和 Tailscale](http2.md) · [机器栏](../components/remote-machines/README.md) |
| 管理项目、终端和扩展 | [工作树](worktrees.zh-CN.md) · [终端](terminal.md) · [pi 扩展](extensions.zh-CN.md) · [Web Card 协议](integrations.md) |
| 检查版本或报告安全问题 | [变更记录](../CHANGELOG.md) · [安全说明](../SECURITY.md) |

## 开发与维护

- 初次参与先看[贡献范围](CONTRIBUTING.zh-CN.md)、[设计原则](../design-princlple.md)、[改动清单](development/coding.md)、[本地启动](development/getting-started.md)和[项目术语](../CONTEXT.md)。
- 确定改动位置时查[整体架构](architecture/overview.md)、[依赖边界](architecture/boundaries.md)和[开发专题索引](../AGENTS.md#topic-notes)。
- 修改界面时查 [Web 模块规范](web-architecture.md)、[首页行为](../components/home/web/DESIGN.zh-CN.md)、[国际化](i18n.md)、[文件图标来源](../public/icons/catppuccin/README.md)和[可选组件开发](development/components.md)。
- 修改服务时查 [HTTP 路由](../apps/server/README.md)、[Core](architecture/core.md)、[pi 运行时](architecture/runtime.md)、[共享包](architecture/packages.md)和[进程生命周期](architecture/cli-desktop.md)。
- 验证改动时查[提交前检查](CONTRIBUTING.zh-CN.md#提交前检查)、[添加测试](../tests/ADDING_TESTS.md)、[基线与专项检查](../tests/README.md)和 [Chrome 端到端测试](../tests/e2e/README.md)。
- 打包前阅读[桌面构建](../apps/desktop/README.md)和[发布清单](release.md)。PR 的提交要求见[模板](../.github/pull_request_template.md)。

## 决策与历史

[架构决策索引](adr/README.md)解释约束的由来。[归档目录](archive/README.md)保留旧方案和当时的验证证据。旧目录名、统计和命令以各自记录的基线为准。

新增指南时在这里或所属主题下建立入口。命令、配置和协议各自保留一处完整说明。修改业务时同时检查相应译本、代码示例和验证步骤。
