# Pi Web Desktop

[中文文档](./docs/README.zh-CN.md) | [日本語](./docs/README.ja.md) | [Русский](./docs/README.ru.md)

Pi Web Desktop is a local desktop and browser interface for the [pi coding agent](https://github.com/earendil-works/pi). Resume the same sessions you use in the terminal, inspect files and diffs, and configure models and extensions.

[littlecabbage/pi-web-desktop](https://github.com/littlecabbage/pi-web-desktop) is an independent open-source project based on Pi Web by [agegr/pi-web](https://github.com/agegr/pi-web). It has its own issue tracker, versions and releases. The original [MIT notice](./LICENSE) is retained.

![Pi Web Desktop Home with recent projects, sessions and the local machine sidebar](./docs/screenshot2.png)

## Features

- **Session workspace**: browse, resume, rename, export, and delete conversations grouped by project, with running state, context usage, cost, and compaction details.
- **Two ways to branch**: **New session** creates an independent session file from an earlier message; **Edit from here** creates a branch inside the current session.
- **Reference another session**: type `#` in the composer, choose a conversation, and include its bounded transcript as historical context in your message.
- **Project file tools**: browse and upload files, inspect Git diffs, and preview source, Markdown, images, audio, PDFs, and DOCX files with automatic refresh.
- **Git worktrees**: switch checkouts from the sidebar while keeping sessions from the same repository grouped together.
- **Web-based configuration**: manage provider login and API keys, models, model tests, plugin packages, and skills without leaving Pi Web Desktop.
- **English, Simplified Chinese, Traditional Chinese, Korean, Russian, and Arabic UI**: Pi Web Desktop follows the browser language initially. Change it under Settings → General → Language.

## Quick Start

**Before upgrading**, check your listening address and any reverse proxy. The web interface no longer checks a password. If you relied on the old password, restrict the service to loopback and [secure remote access](#remote-access) before starting this version. Model provider and MCP sign-ins are unchanged.

### Desktop App

**0.26.0 is not yet released.** To try it today, [run from source](#development) with Node.js 22.19.0 or later. Check [GitHub Releases](https://github.com/littlecabbage/pi-web-desktop/releases) first. The links and commands below work **only after** a maintainer publishes a release with these files. Merges to `main` only test and build; a `v*` tag prepares a draft, not a public release.

| | Download | Requires |
| --- | --- | --- |
| **Mac · Tauri** | [Apple silicon](https://github.com/littlecabbage/pi-web-desktop/releases/latest/download/Pi-Web-Desktop-macos-arm64.zip) · [Intel](https://github.com/littlecabbage/pi-web-desktop/releases/latest/download/Pi-Web-Desktop-macos-x64.zip) | macOS 13.5 or later |
| **Mac · Menu (transition)** | [Apple silicon](https://github.com/littlecabbage/pi-web-desktop/releases/latest/download/Pi-WB-Menu-macos-arm64.zip) · [Intel](https://github.com/littlecabbage/pi-web-desktop/releases/latest/download/Pi-WB-Menu-macos-x64.zip) | macOS 13.5 or later |
| **Windows · tray** | [x64](https://github.com/littlecabbage/pi-web-desktop/releases/latest/download/Pi-Web-Desktop-windows-x64.zip) · [Arm64](https://github.com/littlecabbage/pi-web-desktop/releases/latest/download/Pi-Web-Desktop-windows-arm64.zip) | Windows 10 or 11 |

- **[Mac](./docs/macos-app.md)**: choose one ZIP. Drag `Pi Web Desktop.app` into Applications for a standalone Tauri window. The separate `Pi WB Menu.app` opens a browser from the menu bar; Desktop does not need it.
- **[Windows](./docs/windows-app.md)**: extract the entire ZIP to a writable folder and run `Pi Web Desktop.exe`. The tray launcher opens your browser, not a Tauri window.

### CLI from GitHub Releases

With Node.js 22.19.0 or newer, install the published tarball using npm. No npm registry release of this package is required.

```bash
npm install -g https://github.com/littlecabbage/pi-web-desktop/releases/latest/download/pi-wb-desktop.tgz
pi-wb
```

Use `npx` to try the same release without installing it globally.

```bash
npx https://github.com/littlecabbage/pi-web-desktop/releases/latest/download/pi-wb-desktop.tgz
```

If no browser opens, go to [http://127.0.0.1:30141](http://127.0.0.1:30141).

#### Manage a global installation

```bash
pi-wb version          # print the installed version
pi-wb status           # list running servers
pi-wb stop [--port N]  # stop a running server
pi-wb open [--port N]  # open a running server in the browser
```

To update, finish active tasks, run `pi-wb stop` and repeat the install command. To uninstall, run `npm uninstall -g @littlecabbage/pi-wb-desktop`. Only use `npm install -g @littlecabbage/pi-wb-desktop` if a maintainer has separately published the desired version to npm.

### Migrating from Pi Web and rolling back

1. Keep the previous app or installer. Finish tasks, disable its login item and quit it, or run the old `pi-web stop`. Back up your pi agent directory securely before switching.
2. Use the same account and `~/.pi/agent` (or `PI_CODING_AGENT_DIR`). No session import is necessary. Never write to one session from two servers. Browser drafts and preferences may not follow you to another port or the Tauri window.
3. The new launcher tracks processes in `pi-wb-run` under the agent directory. To roll back, quit the new app or run `pi-wb stop`, then reopen the old app or run `pi-web` with its previous settings. Keep the shared pi data.

**Moving browser data across origins:** The old app cannot export it. After stopping the old server, run the **new version at the old address** (same scheme, hostname and port) and open it in the original browser profile. Under **Settings → General → Transfer browser data**, export the data. Then open the new address in the target browser or desktop window and import the file from the same settings page. Keep the export private. This is separate from pi session files.

## Configuration

Command-line flags take precedence. Use `PI_WB_*` for new configurations; the corresponding `PI_WEB_*` variables are fallbacks.

| Option or environment variable | Purpose | Default |
| --- | --- | --- |
| `--help`, `-h` | Print startup options and exit | — |
| `--port <port>`, `-p <port>`, or `PORT` | Server port | `30141` |
| `--hostname <host>`, `-H <host>`, or `PI_WB_HOSTNAME` | Bind hostname | `127.0.0.1` |
| `--no-open` or `PI_WB_NO_OPEN=1` | Do not open a browser automatically | Browser opens |
| `PI_WB_APP_NAME` | Name of the installed PWA | `Pi Web Desktop` |
| `PI_WB_SKIP_VERSION_CHECK=1` | Disable Pi Web Desktop update checks | Unset |
| `PI_WB_ALLOWED_HOSTS` | Other hostnames Pi Web Desktop answers to, such as a reverse proxy's, comma-separated | Unset |
| `PI_WB_FRAME_ANCESTORS` | Origins allowed to embed Pi Web Desktop in an iframe, comma-separated | Same origin only |
| `PI_WB_WORKTREE_BASE_SUFFIX` | Suffix of the folder new worktrees are created in | `-worktrees` |
| `PI_WB_IDLE_TIMEOUT_MS` | Milliseconds before an idle session closes; `0` keeps it open | `600000` (10 min) |
| `PI_WB_SHUTDOWN_DEADLINE_MS` | Milliseconds extensions get to handle `session_shutdown` | `5000` (5 s) |
| `PI_CODEMODE_MAX_WORKERS` | Codemode scripts running at once, across all sessions; each may use up to 256 MB | `8` |

For example:

```bash
pi-wb -p 8080 --no-open
PI_WB_APP_NAME='Work Pi' pi-wb
```

### Remote Access

Anyone who can reach the service can run commands on this computer. **Never expose it directly to the internet.** The desktop launchers use loopback. Keep the CLI on `127.0.0.1` and restrict access to trusted users.

For example, run `pi-wb --no-open --hostname 127.0.0.1 --port 30141` on the server. On the client, replace `user@server` with your SSH destination and open an [SSH tunnel](https://man.openbsd.org/ssh.1#L).

```bash
ssh -N -o ExitOnForwardFailure=yes -L 127.0.0.1:40141:127.0.0.1:30141 user@server
```

Open <http://127.0.0.1:40141> on the client while the tunnel is running. Another option is [Tailscale Serve with restricted access](./docs/docker.md#from-a-phone-or-another-computer). If a proxy forwards a custom hostname, add it to `PI_WB_ALLOWED_HOSTS`. This setting checks hostnames only. Configure user access separately.

Over plain HTTP the browser opens at most six connections, so many open chats, terminals or previews make requests wait; see [Serving Pi Web Desktop over HTTP/2](./docs/http2.md).

### Docker

[Build locally with Docker Compose](./docs/docker.md). GHCR images are optional and published manually, not on every release.

### HTTP Proxy

Model requests go through the proxy in `HTTP_PROXY`, `HTTPS_PROXY` and `NO_PROXY`.

On macOS or Linux:

```bash
HTTP_PROXY=http://127.0.0.1:7890 \
HTTPS_PROXY=http://127.0.0.1:7890 \
NO_PROXY=localhost,127.0.0.1 \
pi-wb
```

On Windows PowerShell:

```powershell
$env:HTTP_PROXY = "http://127.0.0.1:7890"
$env:HTTPS_PROXY = "http://127.0.0.1:7890"
$env:NO_PROXY = "localhost,127.0.0.1"
pi-wb
```

## Notes

- **Shared with pi**: Pi Web Desktop uses pi's `~/.pi/agent` (or `PI_CODING_AGENT_DIR`), so sessions, models, settings and provider credentials are the same in both. To share sessions, run Pi Web Desktop where pi runs: the same machine, container or WSL.
- **File access**: the file browser shows only the project folders Pi Web Desktop knows about, not the whole disk.
- **Git worktrees**: see [Worktrees in Pi Web Desktop](./docs/worktrees.md).
- **Web cards for extensions**: a pi extension can draw its tool calls and commands as cards in the chat or a side tab, and keeps its TUI in the pi CLI. Try the two examples, then start a new session; it tells you what to run:

  ```bash
  pi install npm:@agegr/pi-ask-user
  pi install npm:@agegr/pi-tic-tac-toe
  ```

  `/ask-user-demo` has the agent ask you multiple-choice questions in a card; `/tic-tac-toe` opens a board you play against the agent. Writing your own: [Integration Hooks](./docs/integrations.md#web-cards-for-extension-tools-and-commands).
- **pi plugins**: plugins written for the pi CLI work as they are. How to install them, where they show up, and what differs from the terminal: [Using pi Plugins in Pi Web Desktop](./docs/extensions.md).
- **Integration hooks**: apps that embed Pi Web Desktop can replace the session row's context menu, and server-side pi extensions can keep a session from idle shutdown; see [Integration Hooks](./docs/integrations.md).

## Development

```bash
git clone --branch main https://github.com/littlecabbage/pi-web-desktop.git
cd pi-web-desktop
npm ci
npm run dev
```

The development server runs at [http://127.0.0.1:30141](http://127.0.0.1:30141). Run the common checks with:

```bash
npm test
node_modules/.bin/tsc --noEmit
npm run lint
```

Do not run `next build` or `npm run build` during normal development. It writes to `.next/` and can interfere with the development server; leave builds for release work.

Before starting on a feature, read [Contributing](./CONTRIBUTING.md) for what is in scope and the pull request checklist.

Contributor guides: [Internationalization](./docs/i18n.md) and [Release process](./docs/release.md).

## Repository Layout

```text
app/             Next.js UI and API routes
components/      React UI components
hooks/           Client state and interaction hooks
lib/             Session, agent, model, file, Git, and security logic
public/          Static assets and PWA files
bin/             npm CLI entrypoint and launch option parsing
desktop/         Standalone macOS window (Tauri)
packaging/       macOS menu bar and Windows tray launchers
docs/            User and contributor guides
site/            Static home page (manual Pages deployment)
```

See [AGENTS.md](./AGENTS.md) for the development notes and the topic notes in `docs/agents/`.

## License

[MIT](./LICENSE)
