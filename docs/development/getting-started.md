# 本地开发与验证

新功能和修复以 `dev-refactor` 为开发与 PR 目标。新检出先按[快速开始](../README.zh-CN.md#快速开始)克隆。使用 Git、Node.js 22.19.0 或更新版本、npm。以下命令都从仓库根目录运行。

## 开发环境

```sh
npm ci
lsof -nP -iTCP:30141 -sTCP:LISTEN
```

若已有健康实例，先核对项目和版本并复用。端口空闲时运行 `npm run dev`，在 Google Chrome 打开 `http://127.0.0.1:30141`。页面内容过旧时刷新，再对比服务日志和 `/`、`/api/sessions` 的响应。只停止自己启动的开发进程。

开发脚本先构建 Node 服务，再启动同源 Vite。浏览器模块支持热更新。服务端或组件清单改变后重启开发进程。改过清单时，在单独运行 TypeScript 或测试文件前执行 `npm run components:assemble`。

## 隔离验证

涉及写入、升级、文件或会话测试时使用临时用户目录、测试项目和空闲端口，禁止操作真实用户档案。在独立源码副本完成依赖安装后，可用下面的 POSIX 命令试运行生产构建。

```sh
npm run build
LAB="$(mktemp -d)"
mkdir -p "$LAB/home" "$LAB/agent"
HOME="$LAB/home" PI_CODING_AGENT_DIR="$LAB/agent" node bin/pi-web.js --no-open -H 127.0.0.1 -p 0
```

从启动日志读取实际地址。常规 `npm start` 在默认地址运行已构建 CLI，不自动打开浏览器。不要在正在运行的开发服务旁覆盖生产构建。

## 提交前按影响范围验证

根据[开发改动清单](coding.md)选择检查项。

- 先跑修改模块的用例，再运行 `npm run typecheck`、`npm run lint` 和 `npm test`。参阅[添加测试规范](../../tests/ADDING_TESTS.md)。
- 浏览器和终端改动使用[独立构建与 Chrome 回归](../../tests/e2e/README.md)。组件增删还要验证[空清单与组合](../architecture/boundaries.md#独立构建)。
- 文档变更运行 `node --test tests/agent-docs.test.mjs packaging/distribution.test.mjs`。分支、目录、版本或分发方式变更还要同步检查四份 README 和[发布清单](../release.md)。
- 在 PR 说明中列出实际平台、启动方式、验证结果及未验证范围。不要公开个人路径、会话、凭据或浏览器导出。
