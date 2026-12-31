# Pi Web Desktop 回归基线

`fixtures/p0-inventory.json` 固定了 `ec152cc0` 的 API 路径和显式方法、独立 PWA 清单、公共资源路径和各目录的测试文件数。根目录的 `npm test` 会检查新增的 `*.test.mjs` 是否被选中。示例包 `examples/pi-buddy` 有独立的打包步骤和测试命令，单列在清单中。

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

`fixtures/web-test-moves.json` 记录文件移动，`renamed-tests.json` 逐项记录名称变化。`retired-tests.json` 明列随框架移除的 21 条旧断言及其替代检查。比较器只允许每条旧断言退出一次，并要求对应的新检查实际执行且通过。报告分别列出退出数、意外丢失数和缺失的替代检查数。独立核心构建缺少可选组件测试，需与完整构建分开统计。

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

按 [E2E 启动说明](../e2e/README.md#compare-launchers) 选择构建目录、指定的本机地址或安装包。固定脚本和测试数据，只更换目标。每次运行结束后保存 `test-results/e2e/`，避免下一次运行覆盖截图和日志。

```sh
export PI_WEB_DESKTOP_E2E_BROWSER_CHANNEL=chrome
E2E_SERVER_DIR="$LAB/base" E2E_SERVER_MODE=start npm run test:e2e
```

测试迁移按原路径和新路径一一登记到 `fixtures/web-test-moves.json`。对照时只替换清单中明确登记的旧路径，仍检查测试名、重复次数和结果。所有新路径必须被测试命令选中，原文件必须已移除。
