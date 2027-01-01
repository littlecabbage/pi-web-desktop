# Pi Web Desktop 回归基线

新增或调整用例请先读[添加测试规范](./ADDING_TESTS.md)。常规浏览器测试见 [E2E 启动说明](./e2e/README.md)，需要安装包或多套构建的检查见[专项脚本](#专项脚本)。

`fixtures/p0-inventory.json` 固定了 `ec152cc0` 的 API 路径和显式方法、独立 PWA 清单、公共资源路径和各目录的测试文件数。根目录的 `npm test` 会检查新增的 `*.test.mjs` 是否被选中。旧版独立示例包的测试文件只保留在 P0 历史清单中。当前仓库的所有测试文件都必须纳入根测试命令。

[模块边界检查](./module-boundaries.test.mjs)同时检查静态导入、动态导入和类型引用。迁移模块后运行 `node --test tests/module-boundaries.test.mjs tests/web-boundaries.test.mjs`。对照历史用例时，报告器会沿着 [迁移记录](./fixtures/web-test-moves.json) 逐次解析路径，直到找到当前测试文件。

## 文档回归

在完整源码根目录执行 `node --test tests/agent-docs.test.mjs packaging/distribution.test.mjs`。两套测试已纳入 `npm test` 和 CI。

- [文档检查](agent-docs.test.mjs)从[导航](../docs/README.md)核对本地 Markdown 链接、图片、标题锚点、专题与 ADR 入口。当前指南的仓库路径用行内代码或相对链接标注。目录和通配符应能匹配实际内容。构建输出对照根包分发清单，临时结果目录无需预先生成。
- 可执行命令放在行内代码或 Shell 代码块中。脚本名对照根包的 `scripts`。示例源码用对应语言的代码块。历史决策、归档和变更记录保留本地链接检查，允许其引用当时的命令和路径。
- 对照工作流检查分支，对照版本与包清单检查变更记录、模块入口及不同语言的指南。[分发检查](../packaging/distribution.test.mjs)另核对安装与发布入口。外部链接可达性、翻译含义和操作是否能在目标平台运行需单独验证。

## 重建旧版样本

在装好依赖的项目根目录运行以下命令。生产构建只在临时副本中进行。保留生成的包、提交号和两份用例记录，便于逐项对照。

```sh
REPO="$PWD"
LAB="$(mktemp -d)"
BASE="$(node -p "require('./tests/fixtures/p0-inventory.json').commit")"
mkdir -p "$LAB/base" "$LAB/build-home" "$LAB/build-agent" "$LAB/packages"
git archive "$BASE" | tar -x -C "$LAB/base"
printf '%s\n' "$BASE" > "$LAB/packages/commit"
(
  cd "$LAB/base" || exit 1
  npm ci || exit 1
  export HOME="$LAB/build-home" PI_CODING_AGENT_DIR="$LAB/build-agent"
  export NEXT_TELEMETRY_DISABLED=1
  npm run build && npm pack --pack-destination "$LAB/packages"
)
git show 7a356785:tests/inventory.mjs > "$LAB/base/p0-inventory.mjs"
node "$LAB/base/p0-inventory.mjs" "$LAB/base" "$BASE" > "$LAB/inventory.json"
diff -u tests/fixtures/p0-inventory.json "$LAB/inventory.json"
```

## 对比实际执行的测试

两版使用同一台机器和同一 Node 版本。在上一步的终端中运行，分别检查每次 `npm test` 的退出码。报告器记录运行期生成的用例，按文件、用例名和重复次数核对。新增用例以及原失败或跳过项转为通过均可接受。原有通过项被跳过会报错。

`fixtures/web-test-moves.json` 记录文件移动，`renamed-tests.json` 逐项记录名称变化。`retired-tests.json` 列出合并或退役的断言、原因和替代检查。跨文件承接时，`replacementFile` 指向新检查所在的文件。原文件还保留其他测试时加 `partial: true`。比较器只允许每条旧断言退出一次，并要求对应的新检查实际执行且通过。报告分别列出退出数、意外丢失数和缺失的替代检查数。独立核心构建缺少可选组件测试，需与完整构建分开统计。

```sh
record_pi_tests() (
  cd "$1" || exit 1
  export HOME="$LAB/$2-home" PI_CODING_AGENT_DIR="$LAB/$2-agent"
  mkdir -p "$HOME" "$PI_CODING_AGENT_DIR"
  export NODE_OPTIONS="--test-reporter=spec --test-reporter-destination=stdout --test-reporter=\"$REPO/tests/inventory-reporter.mjs\" --test-reporter-destination=\"$LAB/$2.jsonl\""
  npm test
)
record_pi_tests "$LAB/base" baseline &&
  record_pi_tests "$REPO" candidate &&
  node tests/inventory-reporter.mjs "$LAB/baseline.jsonl" "$LAB/candidate.jsonl"
```

在临时目录中删除一条记录，确认比较器能定位丢失的用例并以状态码 1 退出。

```sh
sed '1d' "$LAB/baseline.jsonl" > "$LAB/missing.jsonl"
node tests/inventory-reporter.mjs "$LAB/baseline.jsonl" "$LAB/missing.jsonl"
```

## 使用同一套 Chrome 脚本

按 [E2E 启动说明](./e2e/README.md#compare-launchers) 选择构建目录、指定的本机地址或安装包。固定脚本和测试数据，只更换目标。每次运行结束后保存 `test-results/e2e/`，避免下一次运行覆盖截图和日志。

```sh
export PI_WEB_DESKTOP_E2E_BROWSER_CHANNEL=chrome
E2E_SERVER_DIR="$LAB/base" npm run test:e2e
```

## 专项脚本

以下命令从仓库根目录运行。将 `$OUT` 设为本次独立的测试报告目录。表中的 `$CLI` 和 `$BASE` 分别指向本次和对照版安装后的包目录，目录内应有 `bin/pi-web.js`。`$SERVICE` 指向包含 `server.mjs`、`package.json` 和运行依赖的独立服务目录 `apps/server/dist`。部署该目录时保留同级应用的 `apps/web/dist`，服务会相对自身查找它。

| 命令 | 独立验证内容 |
| --- | --- |
| `node tests/contracts/p4-2-compare.mjs "$CLI" "$SERVICE"` | 启动异常、HTTP 契约、Git 和请求取消 |
| `node tests/contracts/p4-3-compare.mjs "$CLI" "$SERVICE" --smoke` | 文件权限、编辑、工作树和下载取消 |
| `node tests/contracts/p4-4-compare.mjs "$CLI" "$SERVICE"` | 本地模拟模型、真实 SDK 会话、分支、事件流和终端 |
| `node tests/contracts/p5-1-compare.mjs "$BASE" apps/web/dist --vite-baseline --smoke` | 对比已安装的 Vite 版本和新构建，覆盖首屏、字体、草稿、编辑和 PWA。对照 P3.5 时去掉 `--vite-baseline` |
| `node tests/e2e/upgrade.mjs "$BASE" "$CLI" "$OUT/upgrade" "$NO_COMPONENTS_CLI"` | 同源交替升级和回退、会话及草稿迁移。最后一个参数为可选的无组件安装包 |
| `node tests/e2e/service-worker.mjs "$BASE" "$CLI" "$OUT/offline"` | 两个不同构建的离线缓存、恢复联网与草稿 |
| `node tests/e2e/client-network.mjs "$CLI"` | 断网、流恢复、重复执行与草稿保护 |
| `node tests/e2e/component-host.mjs "$PROBE_CLI"` | 只包含 [4 个探针组件](./fixtures/components/) 的独立测试包，验证加载、报错、等待和释放 |
| `node tests/e2e/git-graph.mjs --present "$CLI"` | Git 图、历史和切换项目 |
| `node tests/e2e/home-workspace.mjs "$CLI"` | 首页项目固定、会话恢复、草稿和未读标记 |
| `E2E_SERVER_DIR="$CLI" node tests/e2e/pdf-page-fragment.mjs` | 在同一 PDF 的指定页、普通链接和指定页之间切换 |
| `node tests/e2e/platform-services.mjs "$BASE" "$CLI" --smoke` | MCP 列表和扩展交互 |
| `node tests/e2e/remote-machines.mjs "$CLI"` | 远程组件启停、本地工作区、心跳和监听器释放 |
| `node tests/performance/web-ready.mjs "$BASE" "$CLI" "$OUT/ready"` | 10 轮启动至可输入、已请求脚本的 gzip 大小 |
| `node tests/performance/web-switch.mjs "$BASE" "$CLI" "$OUT/switch"` | 300 轮长会话、两次预热后切换 30 次、中文组合输入、帧延迟、堆内存、请求数和 24 个流式片段。调用次数通过 Chrome 的 V8 函数覆盖率采集，聊天容器改名时同步调整定位字符串 |
| `node tests/performance/browser-client.mjs "$BASE" "$CLI" --smoke` | 客户端请求、响应时间和内存 |
| `node tests/performance/session-stream.mjs "$BASE" "$CLI" 8` | 双订阅者、消息顺序与慢读。省略秒数时运行 60 秒并检查积压 |
| `node tests/performance/session-terminal.mjs "$CLI" "$SERVICE" --smoke` | 会话、终端流与内存压力 |

探针组件只在单独的临时源码副本中组装。该副本的 `components/` 只放 `tests/fixtures/components/` 下的四个子目录，执行 `npm run components:assemble`、构建、打包并安装。将 `$PROBE_CLI` 指向这个包，保持正常发布包的组件清单不变。

短测适合确认脚本和功能是否可用。正式比较性能时去掉 `--smoke` 和短时参数，在相同机器和环境中单独运行，记录两个构建的版本和样本。
