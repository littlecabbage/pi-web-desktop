# Pi Web Desktop 重构验证记录

> 归档记录。原表保留迁移时的模块名称。当前职责见[依赖边界](../../architecture/boundaries.md)。

2026-12-31，以 `ec152cc0` 为旧版基线。开发与验证使用独立工作树。本文记录本地验证范围，正式发布仍按[发布清单](../../release.md)执行。

> 下表记录当时的目录结构。后续重构已将根目录 `lib/` 的实现迁入所属应用、核心、运行时及共享包，浏览器测试也已迁入 `tests/e2e/`。当前目录职责见[开发说明](../../../AGENTS.md)。

## 交付结构

| 目录 | 职责 |
| --- | --- |
| `apps/web` | React 界面、浏览器交互、Vite 构建和离线入口 |
| `apps/server` | Node HTTP 服务、同源静态资源、请求保护、流式传输和生命周期 |
| `apps/cli`、`bin` | 命令行、版本与旧环境变量兼容、启动和复用 |
| `apps/desktop` | Tauri 窗口、内置 Node 及平台进程管理。Rust 只用于桌面层 |
| `core`、`runtime/pi` | TypeScript 业务规则、核心接口、pi SDK 适配及活动会话 |
| `packages/contracts`、`packages/component-sdk`、`packages/ui` | 跨层契约、可选组件接口、共享界面控件 |
| `components` | 远程机器、提示词优化、AI 自动命名、Git 图、增强首页与桌面圆点导航 |
| `lib` | 仍由多处使用的会话、预览、安全、平台等共享实现，部分模块直接依赖 Node |
| `packaging`、`tests`、`e2e` | 组件装配、可交付包、契约、性能和 Chrome 验证 |

组件在构建时按清单装配，安装后可独立启停。空清单能工作。这里没有引入任意第三方代码热安装，也不更改 pi CLI 的扩展协议。旧版存储键、会话格式、命令名与正式应用标识保留。

## 分阶段证据

| 阶段 | 本地提交 | 主要验证 |
| --- | --- | --- |
| P0、P1 | `7a356785` 至 `aa530ce7` | 保存旧包、接口和测试清单。依次拆出 Git、SDK、目录授权、会话持久化与平台服务 |
| P2 | `2bc55797`、`d91f1086` | 迁移界面目录，建立可空的组件宿主并验证缺失、拒绝访问和故障隔离 |
| P3 | `2170ea34` 至 `badcda94` | 对五个组件逐项迁移，实装纯核心、完整、五种单组件和五种缺一组件的共 12 种配置 |
| P4 | `b5e15d9a` 至 `8c63b844` | 验证请求取消、流重连、项目与文件、终端、模型和扩展。100 MiB 文件上传成功，超限返回 413 |
| P5 | `cafa8eae`、`9bbb075c` | Vite 静态构建和 Node 同源服务。保留原 77 个 API 路径、108 个显式方法组合。新增 `/api/components` 的 GET、HEAD、PUT、POST |
| P6.1 至 P6.3 | `5f46d9a6` 至 `b00eef5e` | 验证独立 CLI、Tauri、容器配置、单实例归属、旧版与新版间的升级和回退 |
| P6.4 | `fa54ec26` | 删除 Next.js 运行依赖和旧转接。重新安装完整与纯核心包，复核测试清单、写锁、离线恢复、缓存隔离和 macOS 包 |

HTTP 层使用 Node 内置 HTTP 和 Fetch 接口。流式请求在进入具体处理器之前不预先解析整个正文。启动器协调桌面与 CLI 复用，实际服务持有数据目录写锁，覆盖直接启动和开发模式。实测包含软链接目录、IPv6 别名、进程异常结束以及恢复。长时间停顿或强制终止后，重新启动可能需等约 10 秒让旧锁失效。

## P6.4 回归

环境为 Apple M1 Pro、macOS ARM64、Node 24.16.0 和 Google Chrome 159。使用临时 HOME、单独的 `PI_CODING_AGENT_DIR`、浏览器资料和本地受控模型。正式用户目录没有参与回退演练。

| 验证 | 结果 |
| --- | --- |
| 类型与静态检查 | 根目录和工作区类型检查通过，ESLint 零错误、零警告 |
| 完整源码 | 共 4,996 项，4,993 通过，3 跳过，0 失败 |
| 移除组件源码 | 共 4,895 项，4,892 通过，3 跳过，0 失败 |
| 两组共同跳过 | 两项 Windows 路径测试及一项需要 PowerShell 的测试 |
| Google Chrome | 完整安装包 95 项端到端通过。另测开发热更新、跨源拒绝、手机和桌面宽度、双标签草稿及离线页 |
| 纯核心 | 先从临时副本物理移走 `components/` 和 `apps/desktop/`，离线安装、构建、打包、实装并打开会话。恢复桌面源码后运行包括桌面打包断言的全量单测，组件目录保持缺失。以旧完整清单复跑 CI 的类型检查，生成空清单后通过，相关契约 19/19 |
| 桌面 | Rust release 测试 11/11。两份 ARM64 DMG 均挂载并运行，验证二次启动、端口占用、CLI 与桌面双向复用、流式会话、文件、终端、正常及强制退出 |
| 回退 | 同一来源按旧版 → 新版 → 旧版 → 新版读写，四轮追加均持久化。验证组件数据保留、恢复原端口找回草稿、重复导入和容量提示 |
| 版本切换 | 同源先从另一份 Vite 安装包升级至最终完整包，再从完整包切至纯核心包。每次切换前后断网、重连，原会话和草稿恢复，旧脚本离线不可读，新脚本摘要与安装包一致 |

基线对比使用运行器产生的真实用例及结果。原 4,873 项中的 21 项专门验证旧文件追踪、代理、预渲染密钥、框架裁剪及 Windows 清单复制。对应的新检查必须实际通过。[逐项清单](../../../tests/fixtures/retired-tests.json)和[比较方法](../../../tests/README.md)可复核。P0 和 P3.6 两份基线均未发现无法解释的缺失。P3.6 额外覆盖的四项组件 HTTP 测试已迁至 [apps/server/components.test.mjs](../../../apps/server/components.test.mjs)。

## P6.4 性能与包体

冷启动每版交替测 10 次，记录 CLI 启动至 Chrome 中本地会话输入框确认两个按键的中位数。Chrome 已启动。脚本按独立文件同级 gzip 比较。模型使用受控替身，数据不代表真实模型生成时间。

| 指标 | 旧版 | 最终完整包 | 最终纯核心包 |
| --- | ---: | ---: | ---: |
| 启动至可输入 | 1,257.95 ms | 974.53 ms | 未单独计时 |
| 首次输入前脚本 gzip | 526,223 B | 459,507 B | 未单独计量 |
| CLI tgz | 7,912,703 B | 4,252,119 B | 4,203,687 B |
| macOS ARM64 验证 DMG | 109,009,703 B | 82,512,436 B | 82,555,797 B |

另与切换默认入口时的 Node 候选包对照。首轮与其他构建及浏览器检查并行，冷启动中位数从 1,092.59 ms 增至 1,305.85 ms，超出 200 ms 增量阈值。单独复测为 952.40 ms 和 983.13 ms，增加 30.72 ms。两轮均保留，尚不能确定并发负载的具体影响。

P6 切换阶段另测了 5,000 条消息的历史打开、5,000 会话检索及终端负载。对照旧版，打开 p95 从 18.09 ms 降至 15.49 ms，搜索 p95 从 414.74 ms 降至 385.42 ms，终端压力测试进程树峰值 RSS 从 408.31 MiB 降至 253.41 MiB。这些数据取自切换阶段的候选包。全套 11 项指标在该轮通过。P7 属于按需优化，当前没有复现需要引入新原生依赖的瓶颈。

## P8 主线同步与圆点导航

在 `fa54ec26` 上合入 `origin/main` 从 `ec152cc0` 到 `2496e47b` 的 14 个提交，包含一次合并。保留 Node 服务、Vite、React 和 Tauri 的现有分工。同步首页四个固定项目位、根地址与独立草稿、远程机器窗口模式、文件分栏、变更与 Git 图分离、编辑器字体和配色、侧栏、底栏、输入框统计、图标、Windows 安装规则及发布说明。

桌面圆点导航由 [turn-preview](../../../components/turn-preview/component.json) 提供。宿主只传轮次、当前下标、按需预览和跳转回调。组件内部处理圆点排列、悬停预览和交互，不新增后端路由。用户可以在「设置 → 通用 → 组件」切换 `turn-preview`。关闭或移除后，聊天区收回导航占位。手机端仍可打开目录、按标题跳转。新会话、搜索、历史定位和会话切换由核心负责。

三份安装包均从单独源码副本生成。无导航版在装配前移走 `components/turn-preview/`，纯核心版移走整个 `components/`。每份分别离线安装依赖、编译、打包，再将 tgz 安装到独立目录进行 Google Chrome 验证。

| 安装包 | 组件数 | Web 构建标识 | 资源与交互 |
| --- | ---: | --- | --- |
| 完整版 | 6 | `fb0842be40731523eaf8` | 圆点代码和样式独立加载。验证密集圆点、预览卡、翻页、关闭、刷新与重新启用 |
| 无导航版 | 5 | `00bb5243107f80e577e1` | 没有导航脚本、样式、开关或空白，Git 图等其他组件正常 |
| 纯核心版 | 0 | `0b5e8da42371596603d7` | 无组件也能启动，远程机器探测与 Git 图历史请求均为零 |

- 三份实装包均通过会话深链、手动改名、保存文件、新建、发送、停止、手机目录、搜索和切换会话测试。模型使用本地受控替身。远程独立窗口路径通过模拟桌面桥验证。
- 类型检查与 ESLint 通过。完整源码 5,019 通过，纯核心源码 4,900 通过，均零失败，各跳过两项 Windows 路径测试及一项 PowerShell 测试。对照 P6.4 两组用例，均无未解释缺失。
- 完整版 Google Chrome 159 端到端全部 95 项通过，Tauri 发布模式测试 11/11 通过。Windows 安装权限、路径和旧版迁移已做脚本检查，未在 Windows 实机运行安装器。
- 离线验证覆盖 P6.4 升级到 P8、完整版切到无导航版或纯核心版、无导航版切到纯核心版。成功轮次中原会话与草稿恢复，旧脚本不再可离线读取。从完整版切到无导航版时，两轮在等待新版 Service Worker 接管时超时。增加失败状态记录后，原 20 秒时限下连续复测 6 轮通过，尚未确认前两次超时原因。

## 复核及未覆盖范围

在独立检出目录运行下列命令。安装包应从组装出的目录生成，完整步骤见[发布清单](../../release.md)。执行真实交互时使用单独的配置目录。

```sh
npm ci
npm run typecheck
npm run lint
npm test
npm run build
node tests/contracts/p5-1-build.mjs apps/web/dist
node apps/web/dev-check.mjs
cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml --locked --release
```

将下列变量指向各自已经安装的包根目录，FULL、NO_RAIL、CORE 分别为完整版、无导航版、纯核心版。OLD 使用旧版样本，PREVIOUS_WEB 使用另一份构建哈希不同的 Vite 版。测试脚本会在临时目录创建样本数据。

```sh
PI_WEB_DESKTOP_E2E_BROWSER_CHANNEL=chrome E2E_SERVER_DIR="$FULL" npm run test:e2e
node tests/contracts/p6-1-cli.mjs "$FULL" test-results/cli
node tests/contracts/p6-4-writer.mjs "$FULL"
node tests/e2e/core-workspace.mjs "$CORE" test-results/core
node tests/e2e/core-workspace.mjs "$FULL" test-results/full --components=git-graph,home,prompt-optimization,remote-machines,session-title-model,turn-preview
node tests/e2e/core-workspace.mjs "$NO_RAIL" test-results/norail --components=git-graph,home,prompt-optimization,remote-machines,session-title-model
node tests/e2e/turn-preview.mjs "$FULL" test-results/turn-full
node tests/e2e/turn-preview.mjs "$NO_RAIL" test-results/turn-norail --absent
node tests/e2e/turn-preview.mjs "$CORE" test-results/turn-core --absent
node tests/e2e/upgrade.mjs "$OLD" "$FULL" test-results/upgrade "$CORE"
node tests/e2e/service-worker.mjs "$PREVIOUS_WEB" "$FULL" test-results/offline
node tests/e2e/service-worker.mjs "$FULL" "$NO_RAIL" test-results/offline
node tests/performance/web-ready.mjs "$OLD" "$FULL" test-results/ready
```

本机证据在工作树的 `test-results/` 下，日志、合成数据截图和验证包不提交。桌面验证包使用临时标识 `io.github.littlecabbage.pi-web-desktop-p62v` 和本地临时签名，避免影响已运行的正式应用。

- Windows x64、ARM64 的安装版、便携版、原生退出和升级未实机验证。
- Linux 保留 Node.js CLI 与 Web 服务。使用同一份 CLI 包验证无桌面环境下的启动和退出。
- macOS 未覆盖正式安装、卸载、原生升级回退和从点击应用图标开始的冷启动及峰值内存。桌面计时不能用 CLI 至 Chrome 的数据替代。
- 未执行发布工作流，未验证同一发布提交的六项线上产物。合并及发布前按平台补齐验证。
