# 历史方案与验收记录

这些材料用于追溯当时的基线、变更理由、测试范围和限制。旧路径、构建命令、平台支持和测试数量只描述对应阶段。当前开发请查[架构](../architecture/overview.md)和[验证方法](../../tests/README.md)。

| 记录 | 对照范围 |
| --- | --- |
| [多机切换原型](plans/2026-12-28-machine-switching.md) | 初版边界、设计稿、交互取舍与原验收清单 |
| [运行时与组件迁移](verification/runtime.zh-CN.md) | 以 `ec152cc0` 为基线，记录 Node 服务、Vite、组件拆分与交付验证 |
| [Web 模块化](verification/web.md) | 以 `3622fc42` 和当时本地改动为基线，记录模块、安装组合、性能与覆盖对比 |

旧引用中的 `docs/plans/2026-12-28-machine-switching.md`、`docs/refactor-verification.zh-CN.md` 和 `docs/web-refactor-validation.md` 按上表顺序迁入归档。

长期有效的架构决定按编号保留在 [ADR](../adr/README.md)。新验证记录应注明基线、运行环境、实际运行项目与未覆盖范围。
