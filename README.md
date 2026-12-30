# Pi Web Desktop

[中文文档](./docs/README.zh-CN.md) | [日本語](./docs/README.ja.md) | [Русский](./docs/README.ru.md)

Pi Web Desktop is a local desktop and browser workspace for the [pi coding agent](https://github.com/earendil-works/pi). Resume a session you started in the terminal, review a Git diff and run tests without losing your chat draft.

[littlecabbage/pi-web-desktop](https://github.com/littlecabbage/pi-web-desktop) is an independent open-source project based on [agegr/pi-web](https://github.com/agegr/pi-web). It keeps the original [MIT notice](./LICENSE) and has its own versions and releases. Report bugs and suggest features in [Issues](https://github.com/littlecabbage/pi-web-desktop/issues).

**The first stable release (0.26.0) is still pending.** [Run from source](#quick-start) · [Changelog](./CHANGELOG.md) · [Report a security issue](./SECURITY.md) · [GitHub Releases](https://github.com/littlecabbage/pi-web-desktop/releases)

![Pi Web Desktop Home with recent projects, sessions and the local machine sidebar](./docs/screenshot2.png)

## Features

On Apple silicon Macs and Windows PCs, the standalone app starts its own local service and opens the workspace in a Tauri window. To work in your browser instead, use the CLI.

- **Home**: pin projects, resume recent sessions from project cards, search across sessions or open a new folder.
- **Multiple machines**: add trusted Pi Web Desktop servers in **Settings → Remote machines**. Check reachability in the sidebar and open a server in a new tab or, if it allows embedding, in the current window. Sessions stay on their own machines.
- **Central file tabs**: on desktop, select a file or Git diff in the right sidebar to open it next to the **Session** tab. Share tabs across a project or choose **Follow session** to keep a separate set for each chat.
- **Dockable terminal**: open multiple shells in the same folder. Dock them below the workspace or on the right, or hide the terminal without stopping your commands.
- **Prompt optimization**: in the composer, choose **Quick rewrite** to tighten the wording or **Deep rewrite** to refine goals and constraints. Only the draft text goes to the rewrite model, not attachments or chat history. You decide when to send the message.
- **Custom session title model**: in **Settings → Personalization**, choose a model for **Generate title**. It receives a chat excerpt when you click the command. Your chat model stays the same.

### Sessions, files and settings

- **Session workspace**: browse, resume, rename, export, and delete conversations grouped by project, with running state, context usage, cost, and compaction details.
- **Two ways to branch**: **New session** creates an independent session file from an earlier message; **Edit from here** creates a branch inside the current session.
- **Reference another session**: type `#` in the composer, choose a conversation, and include its bounded transcript as historical context in your message.
- **Project file tools**: browse and upload files, inspect Git diffs, and preview source, Markdown, images, audio, PDFs, and DOCX files with automatic refresh.
- **Git worktrees**: switch checkouts from the sidebar while keeping sessions from the same repository grouped together.
- **Web-based configuration**: manage provider login and API keys, models, model tests, plugin packages, and skills without leaving Pi Web Desktop.
- **English, Simplified Chinese, Traditional Chinese, Korean, Russian, and Arabic UI**: Pi Web Desktop follows the browser language initially. Change it under Settings → General → Language.

## Quick Start

**Run from source** with Git, Node.js 22.19.0 or later and npm. This starts the browser interface, not the packaged desktop app.

> **Before upgrading:** the web interface and API have **no built-in authentication**. Check the listening address and any reverse proxy. If you relied on the old password, restrict the service to loopback and [secure remote access](#remote-access) before starting this version. Model provider and MCP sign-ins are unchanged.

```bash
git clone --branch main https://github.com/littlecabbage/pi-web-desktop.git
cd pi-web-desktop
npm ci
npm run dev
```

Open [http://127.0.0.1:30141](http://127.0.0.1:30141) and choose a project or resume a session from **Home**. If pi has no model configured, connect a provider under **Settings → Models**. Press `Ctrl+C` in the terminal to stop the development server.

To try a build from `main`, look for **nightly** in [GitHub Releases](https://github.com/littlecabbage/pi-web-desktop/releases). Merges to `main` automatically refresh this prerelease after a successful Desktop build, without changing **Latest**.

- **Desktop:** follow the [Mac DMG](./docs/macos-app.md) or [Windows installer](./docs/windows-app.md) guide.
- **Browser:** download `pi-web-desktop.tgz` from the same release. With Node.js 22.19.0 or later, run `npm install -g ./pi-web-desktop.tgz` in the download directory, then `pi-web-desktop`.

<details>
<summary>Stable desktop downloads and CLI installation (only after release)</summary>

The links and commands below require a stable release marked **Latest**. Pushing a tag alone does not publish. A maintainer must [run Desktop manually](./docs/release.md) on `main` (`workflow_dispatch`), setting `tag` to an existing `vX.Y.Z` tag at the head of `main` and `confirm_sha` to that commit's full SHA. CI must pass for that commit.

### Desktop App

| | Download | Requires |
| --- | --- | --- |
| **Mac · Tauri** | [Apple silicon · DMG](https://github.com/littlecabbage/pi-web-desktop/releases/latest/download/Pi-Web-Desktop-macos-arm64.dmg) | macOS 13.5 or later |
| **Windows · Tauri** | [x64 installer](https://github.com/littlecabbage/pi-web-desktop/releases/latest/download/Pi-Web-Desktop-windows-x64-Setup.exe) · [Arm64 installer](https://github.com/littlecabbage/pi-web-desktop/releases/latest/download/Pi-Web-Desktop-windows-arm64-Setup.exe) | Windows 10 or 11 |

- **[Mac](./docs/macos-app.md)**: open the DMG and drag `Pi Web Desktop.app` into Applications. The app is ad-hoc signed, not notarized by Apple.
- **[Windows](./docs/windows-app.md)**: verify the source, run the matching `Setup.exe` installer, then open Pi Web Desktop (`Pi Web Desktop.exe`) from Start. The installers are unsigned and may trigger SmartScreen.

### CLI from GitHub Releases

With Node.js 22.19.0 or newer, install the published tarball using npm. No npm registry release of this package is required.

```bash
npm install -g https://github.com/littlecabbage/pi-web-desktop/releases/latest/download/pi-web-desktop.tgz
pi-web-desktop
```

Use `npx` to try the same release without installing it globally.

```bash
npx https://github.com/littlecabbage/pi-web-desktop/releases/latest/download/pi-web-desktop.tgz
```

If no browser opens, go to [http://127.0.0.1:30141](http://127.0.0.1:30141).

#### Manage a global installation

```bash
pi-web-desktop version          # print the installed version
pi-web-desktop status           # list running servers
pi-web-desktop stop [--port N]  # stop a running server
pi-web-desktop open [--port N]  # open a running server in the browser
pi-web-desktop update --check   # check for a newer stable GitHub release
```

To update, finish active tasks, run `pi-web-desktop stop`, then `pi-web-desktop update`. To uninstall, run `npm uninstall -g @littlecabbage/pi-web-desktop`. Only use `npm install -g @littlecabbage/pi-web-desktop` if a maintainer has separately published the desired version to npm.

</details>

### Migrating from Pi Web and rolling back

1. Keep the previous app or installer. Finish tasks, disable its login item and quit it, or run the old `pi-web stop`. Back up your pi agent directory securely before switching.
2. Use the same account and `~/.pi/agent` (or `PI_CODING_AGENT_DIR`). No session import is necessary. Never write to one session from two servers. Browser drafts and preferences may not follow you to another port or the Tauri window.
3. The new CLI tracks its processes separately under the agent directory. To roll back, quit the new app or run `pi-web-desktop stop`, then reopen the old app or run `pi-web` with its previous settings. Keep the shared pi data.

**Moving browser data across origins**

1. The old app cannot export browser data. Stop it, then run the **new version at the old address** (same scheme, hostname and port). Open it in the original browser profile.
2. Export JSON under **Settings → General → Transfer browser data**. Keep it private: it contains plain-text drafts, machine shortcuts, Home state and the title model choice, not pi session files or sign-in credentials.
3. At the new address in the target browser or desktop window, import the file from the same settings page and reload. Only import trusted files.

Import merges machine lists by address without overwriting local entries, drafts or settings. If you reach the draft or machine limit, make room in the affected list at the destination and import **the same file** again. Only the items that didn't fit are retried.

If an earlier build already marked a transfer complete, it did not record which items were skipped. Check the destination before making a fresh export. A new export can bring back drafts you previously cleared.

## Configuration

CLI flags take precedence over `PI_WEB_DESKTOP_*`. The corresponding upstream `PI_WEB_*` variables are compatibility fallbacks only. Leave pi's own `PI_CODING_AGENT_DIR` unchanged.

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

For example:

```bash
pi-web-desktop -p 8080 --no-open
PI_WEB_DESKTOP_APP_NAME='Work Pi' pi-web-desktop
```

### Remote Access

Anyone who can reach the service can run commands on this computer. **Never expose it directly to the internet.** The desktop apps use loopback. Keep the CLI on `127.0.0.1` and restrict access to trusted users.

For example, run `pi-web-desktop --no-open --hostname 127.0.0.1 --port 30141` on the server. On the client, replace `user@server` with your SSH destination and open an [SSH tunnel](https://man.openbsd.org/ssh.1#L).

```bash
ssh -N -o ExitOnForwardFailure=yes -L 127.0.0.1:40141:127.0.0.1:30141 user@server
```

Open <http://127.0.0.1:40141> on the client while the tunnel is running. Another option is [Tailscale Serve with restricted access](./docs/docker.md#from-a-phone-or-another-computer). If a proxy forwards a custom hostname, add it to `PI_WEB_DESKTOP_ALLOWED_HOSTS`. This setting checks hostnames only. Configure user access separately.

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
pi-web-desktop
```

On Windows PowerShell:

```powershell
$env:HTTP_PROXY = "http://127.0.0.1:7890"
$env:HTTPS_PROXY = "http://127.0.0.1:7890"
$env:NO_PROXY = "localhost,127.0.0.1"
pi-web-desktop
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

Follow [Quick Start](#quick-start) to run from source. From the repository root, run the common checks with:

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
features/        Desktop features such as Home, machines and file tabs
hooks/           Client state and interaction hooks
lib/             Session, agent, model, file, Git, and security logic
public/          Static assets and PWA files
bin/             npm CLI entrypoint and launch option parsing
desktop/         Standalone Tauri app for macOS and Windows
packaging/       Runtime packaging and distribution checks
docs/            User and contributor guides
site/            Static home page (manual Pages deployment)
```

See [AGENTS.md](./AGENTS.md) for the development notes and the topic notes in `docs/agents/`.

## License

[MIT](./LICENSE)
