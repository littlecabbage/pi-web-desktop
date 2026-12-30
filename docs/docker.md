# Running Pi Web Desktop in Docker

Compose builds the browser service from this checkout and publishes it on `127.0.0.1:30141`. The image runs as the unprivileged `node` user and includes Bash, Git and OpenSSH.

**Before upgrading**, check your port mappings, proxy and Docker network. The service no longer checks a web password. If you relied on one, remove the old password settings and restrict access before starting this version. Anyone who can connect can execute commands in the container and modify mounted files.

## Start with Compose

The defaults work without an `.env` file. To override them, copy `.env.example` to `.env` next to `compose.yaml`. Use `PI_WEB_DESKTOP_*` for new settings. The port, allowed hosts and frame ancestors still accept the corresponding upstream `PI_WEB_*` names as fallbacks.

Keep the published port on host loopback. With Docker Engine versions before 28.0.0, other machines on the same network segment may still reach ports published to localhost. Upgrade Docker before relying on this restriction. See [Docker port publishing](https://docs.docker.com/engine/network/port-publishing/).

```sh
docker compose config --quiet
# Create the workspace before starting the service.
mkdir -p workspace
docker compose up --build -d
```

Open <http://127.0.0.1:30141>. To use another local port, set `PI_WEB_DESKTOP_PORT` in `.env`. The application still listens on `30141` inside the container.

With a Compose provider, Podman can use `podman compose up --build -d`. To build just the image, use `podman build -t pi-web-desktop .`.

## From a phone or another computer

Keep the host port on loopback. Use an [SSH tunnel](../README.md#remote-access) or [Tailscale Serve](https://tailscale.com/docs/features/tailscale-serve). Before enabling Serve on the Docker host, restrict access to the HTTPS endpoint in your tailnet policy. Every user or device allowed to reach it gets full access to the app.

1. Set the host's Tailscale name in `.env`, then run `docker compose up -d` again:

   ```dotenv
   PI_WEB_DESKTOP_ALLOWED_HOSTS=nas.your-tailnet.ts.net
   ```

2. Serve the published port:

   ```sh
   tailscale serve --bg 30141
   ```

   If your tailnet has no HTTPS certificates yet, enable them first ([how](https://tailscale.com/kb/1153/enabling-https)). Machine names with a certificate are listed in a public log.

3. Open `https://nas.your-tailnet.ts.net` on an authorized device. Verify that an unauthorized device cannot reach it.

If you use a different [HTTPS proxy](http2.md#remote-access), configure it to authenticate users and restrict access to all pages and APIs.

## Persistent and injected volumes

Upgrading from Pi Web? Back up both named volumes and stop the old Compose service first. Keep the same Compose project name (`docker compose -p <old-project> up --build -d`) and workspace paths to reuse the volumes after renaming the checkout. Do not use `down -v`. For rollback, stop the new service before restarting the old one with the same project name.

`compose.yaml` uses these mounts:

| Container path | Compose example | Why it is used |
| --- | --- | --- |
| `/home/node/.pi/agent` | Named volume `pi-agent-data` | **The primary persistent data mount.** This is Pi's default agent directory because the image sets `HOME=/home/node`. It holds sessions/transcripts, model and provider configuration/credentials, extensions and packages, MCP settings/auth, and Pi Web Desktop's own agent-scoped state. It must be writable. |
| `/home/node/pi-cwd` | Named volume `pi-cwd-data` | Persists the default new-session directories (`~/pi-cwd/YYYYMMDD`) and files created there. |
| `/workspace` | Bind mount from `WORKSPACE_DIR` | Project files the agent should browse, edit, and run commands in. It must be writable for normal coding use. |

The named agent volume is initialized automatically and persists across container recreation. To use an existing host Pi agent directory instead, replace the `pi-agent-data` entry with a bind mount, for example:

```yaml
      - ${HOME}/.pi/agent:/home/node/.pi/agent
```

That bind mount is read/write because Pi Web Desktop updates settings, credentials, session data, and other files there. Ensure the container's `node` user can write to the host directory. Do not mount the host agent directory read-only. It contains sensitive provider credentials and grants Pi Web Desktop access to them.

Other useful optional mounts, depending on your setup:

- `~/.agents/skills` to `/home/node/.agents/skills` (read-only if skills are only consumed; read/write if you install/manage global skills in the container).
- `~/.ssh` to `/home/node/.ssh` when the agent should clone private repositories over SSH.
- A host project folder to the same absolute path inside the container.
- Additional project directories to their corresponding container paths if sessions/worktrees use them.

Project-local configuration such as `.pi/` and `.agents/` is already included when its project directory is bind-mounted. If you use the default new-session folder (`/home/node/pi-cwd/YYYYMMDD`), mount a separate persistent volume there too, or select a mounted workspace as the session cwd.

### Reopening existing sessions

Session records contain the absolute working-directory path used when they were created. Mounting a host project at `/workspace` does **not** make an old session recorded as `/home/alice/src/project` resolve to `/workspace`. To resume old sessions with their working directories intact, mount each needed host directory at that same absolute path inside the container and retain the same path between runs. Set both `WORKSPACE_DIR` and `WORKSPACE_CONTAINER_DIR` in `.env` to identical absolute paths for a single workspace, for example:

```dotenv
WORKSPACE_DIR=/home/alice/src/project
WORKSPACE_CONTAINER_DIR=/home/alice/src/project
```

The paths that existed on the host when the sessions were created must be mounted into the container. Paths are not rewritten when sessions are imported.

For Podman on SELinux hosts, bind mounts may need a `:Z` label suffix. Rootless Podman/Docker bind mounts also need permissions that let UID 1000 (the image's `node` user) access the files; adjust host ownership or use your engine's user-namespace mapping as appropriate.

### Cloning over SSH

The image ships `ssh`, `ssh-keygen`, `ssh-keyscan` and `ssh-add`, so `git clone git@…` works once the container has a key and the server's host key. To use a key you already have, mount its directory — read-only is enough, but then add the host keys on the host first, because ssh cannot write `known_hosts` there:

```yaml
      - ${HOME}/.ssh:/home/node/.ssh:ro
```

To create one in the container instead, use the terminal; a writable `~/.ssh` is needed, so mount it read/write or generate the key in a mounted folder and point `GIT_SSH_COMMAND` at it:

```sh
mkdir -p ~/.ssh && chmod 700 ~/.ssh
ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519 -N '' -C 'pi-web-desktop'
```

Add the public key to the Git host, and record its host key so the first clone does not stop at an interactive confirmation the agent cannot answer:

```sh
ssh-keyscan github.com >> ~/.ssh/known_hosts
```

SSH refuses a key that other users can read, so a bind-mounted `~/.ssh` must be owned by UID 1000 (the image's `node` user) with mode `700` on the directory and `600` on the private key. Never bake a private key into the image.

## Environment variables

The Compose file explicitly sets the following:

| Variable | Container value / requirement | Purpose |
| --- | --- | --- |
| `PORT` | `30141` | Internal HTTP port. Keep the Compose container port in sync if you change it. |
| `PI_WEB_DESKTOP_HOSTNAME` | `0.0.0.0` | Required for access through the container network; Pi Web Desktop's normal non-container default is loopback-only. |
| `PI_WEB_DESKTOP_NO_OPEN` | `1` | Prevents attempts to open a browser in the container. |
| `PI_CODING_AGENT_DIR` | `/home/node/.pi/agent` | Explicitly points Pi and Pi Web Desktop at the persistent agent mount; normally this defaults to `$HOME/.pi/agent`. |
| `PI_WEB_DESKTOP_ALLOWED_HOSTS` | Optional, empty by default | Comma-separated, exact proxy/custom hostnames. Set this when a reverse proxy forwards a hostname not otherwise accepted by Pi Web Desktop. |
| `PI_WEB_DESKTOP_FRAME_ANCESTORS` | Optional, empty by default | Comma-separated CSP sources of other origins allowed to embed Pi Web Desktop in an iframe, for example `https://portal.example`. Unset, only Pi Web Desktop's own origin may frame it. |
| `PI_WEB_DESKTOP_SKIP_VERSION_CHECK` | `1` | Disables the Pi Web Desktop update check in this deployment. |

There are no model API keys required to start the web server. Configure provider credentials in the Models panel or persist an existing Pi agent directory. Provider API requests still require network access unless using a local provider.

Pass other supported variables through the service's `environment:` section. Compose uses `.env` for interpolation; adding a variable there alone does not pass it into the container. See [Docker's environment variable documentation](https://docs.docker.com/compose/how-tos/environment-variables/set-environment-variables/). For example, add this entry alongside the existing environment entries in `compose.yaml`:

```yaml
      PI_WEB_DESKTOP_APP_NAME: ${PI_WEB_DESKTOP_APP_NAME:-Pi Web Desktop}
```

Then set `PI_WEB_DESKTOP_APP_NAME=Work Pi` in `.env` and run `docker compose up -d` to recreate the service with the updated environment. `docker compose restart` retains the container's existing environment. Apply the same explicit mapping for the optional variables below:

- `PI_WEB_DESKTOP_APP_NAME`: PWA manifest name.
- `PI_WEB_DESKTOP_IDLE_TIMEOUT_MS`, `PI_WEB_DESKTOP_SHUTDOWN_DEADLINE_MS`, `PI_WEB_DESKTOP_MCP_IDLE_MS`: session/MCP lifecycle timings.
- `PI_CODEMODE_MAX_WORKERS`: Pi code-mode worker limit.
- `HTTP_PROXY`, `HTTPS_PROXY`, `NO_PROXY`: outbound proxy configuration.
- `PI_OFFLINE`: disable online model-catalog, plugin and Pi Web Desktop update checks.
- `PI_WEB_DESKTOP_DISABLE_MCP`: disable MCP integration.
- `PI_WEB_DESKTOP_PUSH_SUBJECT`: optional Web Push VAPID subject.
- `GITHUB_TOKEN` or `GH_TOKEN`: optional GitHub API token used by skill update checks; `SKILLS_API_URL` overrides the skills service base URL.
- `PI_WEB_DESKTOP_PERF`, `PI_WEB_DESKTOP_SSE_BACKLOG_LIMIT_BYTES`: performance diagnostics / SSE backpressure tuning.
- `PI_WEB_DESKTOP_WORKTREE_BASE_SUFFIX`: suffix of the folder Pi Web Desktop creates worktrees in; see [worktrees.md](worktrees.md).

See [Configuration](../README.md#configuration) for CLI defaults. The image supplies `PI_WEB_DESKTOP_HOSTNAME` and `PI_WEB_DESKTOP_NO_OPEN`; override those exact names to change the container defaults. Never bake passwords or provider tokens into the image.

## Security notes

Never expose the service directly to the internet. Containers on the same Docker network can reach the internal port, so keep untrusted containers off that network. Only trusted users should have access to the host. `PI_WEB_DESKTOP_ALLOWED_HOSTS` checks the forwarded hostname and grants no protection against unauthorized users.

The mounted workspace is writable by the agent. Only mount directories you intend Pi Web Desktop to access. Keep the writable agent directory and provider credentials private.

## Optional GHCR image

A version tag or GitHub Release does **not** publish a container image. Only use GHCR if a maintainer has separately published the desired tag under `ghcr.io/littlecabbage/pi-web-desktop`. After verifying the tag, replace the service's `build:` block with the following and set `PI_WEB_DESKTOP_IMAGE_TAG` in `.env`:

```yaml
    image: ghcr.io/littlecabbage/pi-web-desktop:${PI_WEB_DESKTOP_IMAGE_TAG:?Set a verified image tag}
```
