# 远程机器维护说明

[组件清单](component.json)声明界面和桌面转发能力。[Web 入口](web/index.tsx)在顶层窗口激活，调用 [createMachineSession](web/session.ts) 让侧栏、设置页与延迟显示开关共享同一份状态。嵌入页面不再挂载一套机器栏。

- 本机始终排在首位。远程机器支持增删改、拖动和键盘调整，先预览再保存，取消不能污染已保存顺序。同源标签页需要同步。检查[排序逻辑](web/useMachineOrder.ts)和[机器设置](web/MachineSettings.tsx)。
- [地址与简称校验](../../packages/component-sdk/src/stored-machines.ts)和[连通性检测](web/health.ts)分开。地址可省略协议。格式错误、路径多余、超时和暂时离线应让用户知道能做什么。地址合法时允许保存离线机器。
- `pi-web-desktop:machines:v1` 保存当前列表。旧键通过 [SDK 迁移](../../packages/component-sdk/src/storage-migration.ts)读取。组件未激活时的待导入项由 [pending-machines](../../packages/component-sdk/src/pending-machines.ts)处置。
- 机器切换只改变当前展示。各实例继续独立管理会话、终端、项目与文件。嵌入、独立标签和桌面窗口都要遵循[远程访问要求](../../docs/README.zh-CN.md#远程访问)。组件停用后释放心跳、订阅和转发资源，保留本地工作区。

回归使用 [Chrome 专项](../../tests/e2e/remote-machines.mjs)和[隔离检查](../../tests/remote-machines-boundary.test.mjs)。[原型记录](../../docs/archive/plans/2026-12-28-machine-switching.md)保留早期交互取舍及设计链接。
