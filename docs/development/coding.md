# 开发改动清单

在[职责表](../architecture/boundaries.md)确定改动位置。按本次改动选择下面的检查，具体命令见[本地开发](getting-started.md)。

| 改动 | 编写代码前 | 验证重点 |
| --- | --- | --- |
| API 或事件 | 跟踪[路由](../../apps/server/src/routes/index.ts)、[共享契约](../../packages/contracts/src/)和读取方。区分输入拒绝、执行失败和结果未知 | 旧客户端仍能读取，取消请求能释放订阅。重连不会重复发送状态未知的写操作 |
| 业务规则或持久化 | 先明确数据所有者、写入顺序和冲突处理。沿用现有锁、版本号与迁移入口 | 旧数据、并发修改、重试、写入失败和服务重启。始终使用临时档案 |
| 页面与交互 | 从 [Web 模块](../web-architecture.md)定位状态所有者。新文案遵循[国际化规范](../i18n.md) | 切换会话或项目后旧响应失效，键盘焦点和草稿正确恢复。兼顾触屏、窄窗口、对比度和减少动效 |
| 组件或扩展 | 区分[本地组件](components.md)、[pi 扩展](../extensions.md)和 [Web Card](../integrations.md)，沿用对应接口 | 缺失、停用或加载失败时，核心操作仍可用。既有 CLI 扩展维持原协议 |
| 模块拆分 | 同步迁移调用方、测试与文档，检查类型引用和动态导入 | [跨包](../../tests/module-boundaries.test.mjs)和 [Web](../../tests/web-boundaries.test.mjs)依赖检查通过，原用例可以追溯 |

## 提交前检查

- [ESLint 规则](../../eslint.config.mjs)包含可访问性、Hook 和兼容性约束。浏览器代码避免正则后行断言，旧版 Safari 在解析时就会报错。构建目标见[浏览器测试](../../apps/web/build-targets.test.mjs)。
- 修复缺陷时按[添加测试规范](../../tests/ADDING_TESTS.md)复现问题并验证修复。迁移、合并或退役用例时保留[基线对照](../../tests/README.md)。
- 在[相应专题](../../AGENTS.md#topic-notes)记录难以从接口看出的限制、故障条件及验证方法。公开行为变化同步更新用户指南，架构决定有变更时注明旧决定的适用范围和替代关系。
- 变更发布渠道、安装器、打包流程或下载入口前先阅读[发布清单](../release.md)。
