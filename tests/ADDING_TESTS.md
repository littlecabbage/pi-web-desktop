# 如何添加测试

先写下一句话，说明什么操作会触发问题，用户或调用方应该看到什么结果。搜索已有用例和相关模块，确认新测试能发现哪一种尚未被发现的回归。

## 1. 选择测试位置

| 验证目标 | 放在哪里 | 如何执行 |
| --- | --- | --- |
| 函数、组件或单个模块的行为 | 跟源码放在一起，命名为 `*.test.mjs` | `node --experimental-strip-types --test <文件路径>` |
| SDK、文件系统、RPC 等真实协作 | 靠近被测模块，沿用 `*.integration.test.mjs` | 同上，根目录的 `npm test` 也会执行 |
| 跨模块边界、API、打包或构建契约 | `tests/`、`tests/contracts/` 或相关的 `packaging/` | 常规回归使用 `*.test.mjs`，需要特定构建的脚本单独运行 |
| 浏览器行为、刷新、焦点、导航、移动端布局 | `tests/e2e/`，常规用例从 [run.mjs](./e2e/run.mjs) 导入并调用 | 先构建，再运行 `npm run test:e2e`。真实终端另跑 `npm run test:terminal` |
| 两版性能对比 | `tests/performance/` | 按 [专项脚本说明](./README.md#专项脚本) 准备独立安装包 |

新增顶层目录时，检查根目录 [package.json](../package.json) 的 `scripts.test` 是否选中它。用 `node --test tests/inventory.test.mjs` 核对。浏览器和性能脚本使用普通 `.mjs` 文件，文件放进目录后还需要接入入口或记录独立运行方式。

## 2. 写能发现回归的断言

- 标题写出触发条件和预期结果，保持同一文件内的名称唯一。修复缺陷时先在旧实现复现，确认失败原因，再验证修复。
- 调用实际产品入口，模拟外部依赖。断言返回值、持久化数据、事件、可见控件或实际请求。回调内的异常可能被产品捕获，先记录调用，再从测试外层检查参数和次数。
- 检查元素消失前先确认对应界面已加载。检查源码或样式时，先确认扫描范围确实包含目标文件或规则。架构边界和构建兼容性适合做静态检查。
- 输入和预期完全一致时合并用例。仅输入不同的场景可以参数化，每个场景保留可定位的名称。不同模块、平台或执行层能发现不同故障时，保留各自的覆盖。

例如，在 `apps/web/src/workspace/sidebar/` 下验证展开侧栏后会话和重复参数仍然保留。这个示例可在该目录作为独立测试运行，加入仓库前先对照[现有侧栏测试](../apps/web/src/app/AppShell.sidebar-breakpoint.test.mjs)。

```js
import assert from "node:assert/strict";
import test from "node:test";
import { sidebarSearchQuery } from "./sidebar-open.ts";

test("opening the sidebar preserves the session and repeated query values", () => {
  const query = sidebarSearchQuery("session=a&tag=x&sidebar=collapsed&tag=y", true);
  const params = new URLSearchParams(query);
  assert.equal(params.get("session"), "a");
  assert.deepEqual(params.getAll("tag"), ["x", "y"]);
  assert.equal(params.has("sidebar"), false);
});
```

## 3. 隔离数据并清理资源

- 每个用例独立创建可变数据。公共构造函数放在 [helpers/](./helpers/)，固定样本放在 [fixtures/](./fixtures/)。只有一个文件使用的构造函数可以留在该文件。
- 文件操作用 [temporaryDirectory(t, prefix)](./helpers/environment.mjs)。需要固定代理目录时，在导入会缓存路径的服务前调用 `await isolatedAgentDirectory(prefix)`。它会在整个测试文件结束后恢复环境，勿在并发用例中反复切换。
- 仅用临时用户目录、测试仓库、回环地址和独立端口。避免真实模型请求、凭据和用户会话。组件样本只装入隔离构建。修改组件清单后先运行 `npm run components:assemble`。
- 用 `t.after` 或 `finally` 关闭进程、连接、定时器和浏览器，恢复环境与模拟对象。优先等待可观察的事件，轮询同步条件可用 [waitFor 或 waitForTurn](./helpers/async.mjs)。超时必须使测试失败。
- 平台或外部工具确实缺失时，使用带原因的 `t.skip(...)` 并结束该用例。避免静默返回、空的异常捕获或遗留 `.only`。

## 4. 验证与交接

从仓库根目录使用 Node.js 22.19.0 或更新版本。新检出先运行 `npm ci`。先执行刚改的文件，再检查完整测试集。

```sh
node --experimental-strip-types --test apps/web/src/hooks/useViewportHeight.test.mjs
node --test tests/inventory.test.mjs
npm run lint
npm run typecheck
npm test
```

影响浏览器、终端或发布包时验证对应的构建。使用 Google Chrome，运行前检查 `E2E_BASE_URL` 和 `E2E_SERVER_DIR`，避免连到其他开发实例。详细配置见 [E2E 启动说明](./e2e/README.md#compare-launchers)。

```sh
npm run build
PI_WEB_DESKTOP_E2E_BROWSER_CHANNEL=chrome npm run test:e2e
PI_WEB_DESKTOP_E2E_BROWSER_CHANNEL=chrome npm run test:terminal
```

测试迁移、改名或合并时，按[运行结果对比方法](./README.md#对比实际执行的测试)记录前后清单。新增用例无需改写历史基线。

| 变更 | 需要维护的记录 |
| --- | --- |
| 基线测试文件迁移 | [web-test-moves.json](./fixtures/web-test-moves.json) 中追加从当前路径到新路径的映射。保留此前的每一步迁移，避免跳过中间版本 |
| 同一行为改名 | [renamed-tests.json](./fixtures/renamed-tests.json) 中的目标路径和新旧名称 |
| 退役或合并 | [retired-tests.json](./fixtures/retired-tests.json) 中的原因、旧用例名和必须通过的替代用例。跨文件承接时写 `replacementFile`，原文件仍保留时加 `partial: true` |

交接时列出验证命令、通过和跳过数量、跳过原因、未运行的专项。确认没有意外丢失的用例或缺失的替代检查。性能短测与完整基准分别报告。
