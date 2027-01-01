# Pi Web Desktop

[简体中文](./docs/README.zh-CN.md) | [日本語](./docs/README.ja.md) | [Русский](./docs/README.ru.md)

Pick up a [pi coding agent](https://github.com/earendil-works/pi) session where you left it in the CLI. Read the diff beside the conversation, edit a file and run tests in a docked terminal. The desktop app and browser use the same workspace.

**[Latest stable release](https://github.com/littlecabbage/pi-web-desktop/releases/latest)** · [Get started](#quick-start) · [Work remotely](#remote-access) · [Build from source](#development) · [Documentation](./docs/README.md)

![Pi Web Desktop Home with recent projects, sessions and the local machine sidebar](./docs/screenshot2.png)

*Home with sample projects and recent sessions.*

## Quick Start

Install the desktop app for a standalone window or run the CLI to work in a browser. To change the code, [start the development server](#development).

### Desktop App

| | Download | Requires |
| --- | --- | --- |
| **Mac · Tauri** | [Apple silicon · DMG](https://github.com/littlecabbage/pi-web-desktop/releases/latest/download/Pi-Web-Desktop-macos-arm64.dmg) | macOS 13.5 or later |
| **Windows · Tauri** | [x64 installer](https://github.com/littlecabbage/pi-web-desktop/releases/latest/download/Pi-Web-Desktop-windows-x64-Setup.exe) · [Arm64 installer](https://github.com/littlecabbage/pi-web-desktop/releases/latest/download/Pi-Web-Desktop-windows-arm64-Setup.exe) | Windows 10 or 11 |

The desktop app includes Node.js and starts a local service. The [Mac app](./docs/macos-app.md) has an ad hoc signature and no Apple notarization. The unsigned [Windows installer](./docs/windows-app.md) requires administrator approval and may trigger SmartScreen. The Windows guide also covers portable ZIPs.

### Browser on Linux, macOS or Windows

> **Keep the service on `127.0.0.1`.** The web interface and API have no login. Anyone who can connect can read files and run commands. If you relied on a legacy password, [restrict access](#remote-access) before starting.

With Node.js 22.19.0 or later and npm, install the stable CLI from GitHub Releases and start it.

```bash
npm install -g https://github.com/littlecabbage/pi-web-desktop/releases/latest/download/pi-web-desktop.tgz
pi-web-desktop
```

<details>
<summary>Try once, check status, update or uninstall</summary>

Use `npx` to try the same release without installing it globally.

```bash
npx https://github.com/littlecabbage/pi-web-desktop/releases/latest/download/pi-web-desktop.tgz
```

**Manage a global installation**

```bash
pi-web-desktop version          # print the installed version
pi-web-desktop status           # list running servers
pi-web-desktop stop             # stop a running server
pi-web-desktop open             # open a running server in the browser
pi-web-desktop update --check   # check for a newer stable GitHub release
```

To update, finish active tasks, run `pi-web-desktop stop`, then `pi-web-desktop update`. To uninstall, run `npm uninstall -g @littlecabbage/pi-web-desktop`. Only use `npm install -g @littlecabbage/pi-web-desktop` if a maintainer has separately published the desired version to npm.

</details>

## From a session to a tested change

1. **Open a project.** In the browser, go to <http://127.0.0.1:30141>. Choose a folder or resume a session. If this is your first time using pi, connect a provider under **Settings → Models**.
2. **Work in the right checkout.** Pick a [Git worktree](./docs/worktrees.md) to isolate a branch. Open a file or diff beside the chat. File tabs belong to the project, so switching chats keeps them available.
3. **Verify the result.** Run the project's tests in the [terminal](./docs/terminal.md). Dock it on the right or below the editor. Hiding the panel keeps commands running.

To see your CLI sessions, run the service under the same account and in the same environment as pi, including WSL if applicable. Both use `~/.pi/agent` or `PI_CODING_AGENT_DIR` for sessions, models and credentials. Let only one service write to a session at a time.

<details>
<summary>Branch a conversation, reference a session or change the interface language</summary>

- At an earlier message, **New session** creates a separate session file. **Edit from here** creates a branch in the current session.
- Type `#` in the composer to include a limited excerpt from another session as context.
- To override the browser language, choose **Settings → General → Language**. See [available languages](./docs/i18n.md#current-languages).

</details>

### Optional features

Chats, files, the terminal and settings stay available when all six [optional components](./docs/development/components.md) are disabled.

- **Navigation.** Home shows up to four projects. Pin one to keep its place. You can also switch between trusted machines and preview earlier turns. Each machine keeps its own sessions.
- **Git history.** Open the commit graph for the current project. File diffs remain available with the graph disabled.
- **Model actions.** **Quick rewrite** and **Deep rewrite** send only the draft text to the rewrite model. Review the result before sending. Generating a title can send an excerpt to a separate model without changing the chat model.

[pi extensions](./docs/extensions.md) use the same setup as the CLI. An extension can display a tool or command through a [web card](./docs/integrations.md#web-cards-for-extension-tools-and-commands).

## Remote Access

Run the service on the machine that holds the project. Keep it on loopback and grant access through SSH or Tailscale. Never expose the port directly to the internet.

For example, run `pi-web-desktop --no-open --hostname 127.0.0.1 --port 30141` on the server. On the client, replace `user@server` with your SSH destination and open an [SSH tunnel](https://man.openbsd.org/ssh.1#L).

```bash
ssh -N -o ExitOnForwardFailure=yes -L 127.0.0.1:40141:127.0.0.1:30141 user@server
```

Open <http://127.0.0.1:40141> on the client while the tunnel is running. Another option is [Tailscale Serve with restricted access](./docs/http2.md#tailscale-serve). If a proxy forwards a custom hostname, add it to `PI_WEB_DESKTOP_ALLOWED_HOSTS`. This setting checks hostnames only. Configure user access separately.

Once access is restricted, add the server URL under **Settings → Remote machines** to open it from the sidebar.

## Migrating from Pi Web and rolling back

1. Keep the previous app or installer. Finish tasks, disable its login item and quit it, or run the old `pi-web stop`. Back up your pi agent directory securely before switching.
2. Use the same account and `~/.pi/agent` (or `PI_CODING_AGENT_DIR`). No session import is necessary. Never write to one session from two servers. Browser drafts and preferences may not follow you to another port or the Tauri window.
3. The new CLI tracks its processes separately under the agent directory. To roll back, quit the new app or run `pi-web-desktop stop`, then reopen the old app or run `pi-web` with its previous settings. Keep the shared pi data.

<details>
<summary>Moving browser data across origins</summary>

1. The old app cannot export browser data. Stop it, then run the **new version at the old address** (same scheme, hostname and port). Open it in the original browser profile.
2. Export JSON under **Settings → General → Transfer browser data**. Keep it private: it contains plain-text drafts, machine shortcuts, Home state and the title model choice, not pi session files or sign-in credentials.
3. At the new address in the target browser or desktop window, import the file from the same settings page and reload. Only import trusted files.

Import merges machine lists by address without overwriting local entries, drafts or settings. If you reach the draft or machine limit, make room in the affected list at the destination and import **the same file** again. Only the items that didn't fit are retried.

If an earlier build already marked a transfer complete, it did not record which items were skipped. Check the destination before making a fresh export. A new export can bring back drafts you previously cleared.

</details>

## Configuration

CLI flags take precedence over `PI_WEB_DESKTOP_*`. The corresponding upstream `PI_WEB_*` variables are compatibility fallbacks only. Leave pi's own `PI_CODING_AGENT_DIR` unchanged.

<details>
<summary>Options, environment variables and examples</summary>

**Listening address:** the CLI accepts the legacy `PI_WEB_HOSTNAME` only for loopback. For any other value, such as `0.0.0.0`, it warns and falls back to `127.0.0.1`. To listen outside loopback, you must explicitly set `PI_WEB_DESKTOP_HOSTNAME` or pass `--hostname` (`-H`). Neither enables web authentication. See [Remote Access](#remote-access).

| Option or environment variable | Purpose | Default |
| --- | --- | --- |
| `--help`, `-h` | Print startup options and exit | — |
| `--port <port>`, `-p <port>`, `PI_WEB_DESKTOP_PORT` or `PORT` | Server port | `30141` |
| `--hostname <host>`, `-H <host>`, or `PI_WEB_DESKTOP_HOSTNAME` | Bind hostname | `127.0.0.1` |
| `--no-open` or `PI_WEB_DESKTOP_NO_OPEN=1` | Do not open a browser automatically | Browser opens |
| `PI_WEB_DESKTOP_APP_NAME` | Name of the installed PWA | `Pi Web Desktop` |
| `PI_WEB_DESKTOP_SKIP_VERSION_CHECK=1` | Disable Pi Web Desktop update checks | Unset |
| `PI_WEB_DESKTOP_ALLOWED_HOSTS` | Other hostnames Pi Web Desktop answers to, such as a reverse proxy's, comma-separated | Unset |
| `PI_WEB_DESKTOP_FRAME_ANCESTORS` | Origins allowed to embed Pi Web Desktop in an iframe, comma-separated | Same origin only |
| `PI_WEB_DESKTOP_WORKTREE_BASE_SUFFIX` | Suffix of the folder new worktrees are created in | `-worktrees` |
| `PI_WEB_DESKTOP_IDLE_TIMEOUT_MS` | Milliseconds before an idle session closes; `0` keeps it open | `600000` (10 min) |
| `PI_WEB_DESKTOP_SHUTDOWN_DEADLINE_MS` | Milliseconds extensions get to handle `session_shutdown` | `5000` (5 s) |
| `PI_CODEMODE_MAX_WORKERS` | Codemode scripts running at once, across all sessions; each may use up to 256 MB | `8` |

```bash
pi-web-desktop -p 8080 --no-open
PI_WEB_DESKTOP_APP_NAME='Work Pi' pi-web-desktop
```

</details>

<details>
<summary>Proxy for model requests</summary>

Model requests go through the proxy in `HTTP_PROXY`, `HTTPS_PROXY` and `NO_PROXY`.

On macOS or Linux:

```bash
HTTP_PROXY=http://127.0.0.1:7890 \
HTTPS_PROXY=http://127.0.0.1:7890 \
NO_PROXY=localhost,127.0.0.1 \
pi-web-desktop
```

On Windows PowerShell:

```powershell
$env:HTTP_PROXY = "http://127.0.0.1:7890"
$env:HTTPS_PROXY = "http://127.0.0.1:7890"
$env:NO_PROXY = "localhost,127.0.0.1"
pi-web-desktop
```

</details>

## Development

Use Git, Node.js 22.19.0 or later and npm. The development server runs the React workspace and Node service together.

```bash
git clone --branch dev-refactor https://github.com/littlecabbage/pi-web-desktop.git
cd pi-web-desktop
npm ci
npm run dev
```

Open <http://127.0.0.1:30141>. Stop development with `Ctrl+C` before using `npm run build` and `npm start` to check the production build.

| Area | Code |
| --- | --- |
| React workspace and native window | `apps/web/` · `apps/desktop/` |
| CLI, HTTP and event streams | `apps/cli/` · `apps/server/` |
| Application logic and pi SDK adapters | `core/` · `runtime/pi/` |
| Shared libraries and optional features | `packages/` · `components/` |
| Test suites and distribution | `tests/` · `packaging/` |

Read the [design principles](./design-princlple.md) and [contribution guide](./CONTRIBUTING.md). You can enable [pre-commit checks](./CONTRIBUTING.md#pre-commit-checks) locally. Before opening a pull request, run `npm run typecheck`, `npm run lint` and `npm test`.

[Documentation](./docs/README.md) · [Development](./docs/development/getting-started.md) · [Architecture](./docs/architecture/overview.md) · [Tests](./tests/README.md) · [Internationalization](./docs/i18n.md) · [Release process](./docs/release.md)

<details>
<summary>How maintainers publish a stable version</summary>

Successful Desktop builds of `dev-refactor` update the [nightly preview](https://github.com/littlecabbage/pi-web-desktop/releases/tag/nightly).

Pushing a tag alone does not publish. A maintainer must [run Desktop manually](./docs/release.md) on `dev-refactor` (`workflow_dispatch`), setting `tag` to an existing `vX.Y.Z` tag at the head of `dev-refactor` and `confirm_sha` to that commit's full SHA. CI must pass for that commit.

Publishing the verified tarball to npm requires a separate manual run of **Publish** on `main`.

</details>

[Changelog](./CHANGELOG.md) · [Report a security issue](./SECURITY.md) · [Issues](https://github.com/littlecabbage/pi-web-desktop/issues) · [GitHub Releases](https://github.com/littlecabbage/pi-web-desktop/releases)

## License

Pi Web Desktop is independently maintained and released by [littlecabbage/pi-web-desktop](https://github.com/littlecabbage/pi-web-desktop). It builds on [agegr/pi-web](https://github.com/agegr/pi-web) and retains the original [MIT notice](./LICENSE).
