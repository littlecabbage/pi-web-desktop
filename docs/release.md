# Pi Web Desktop release checklist

Repository: [littlecabbage/pi-web-desktop](https://github.com/littlecabbage/pi-web-desktop) · branch: `main`. Check [GitHub Releases](https://github.com/littlecabbage/pi-web-desktop/releases) for published builds.

| Event | Result |
| --- | --- |
| Pull request targeting `main` | Checks only. No publication. |
| Push to `main`, including a merge | A successful Desktop build of the current head automatically updates the rolling `nightly` prerelease. It never becomes **Latest**. |
| Push a version tag (`vX.Y.Z`) | **No publication.** The tag identifies a candidate; it does not trigger a stable release. |
| Manually run **Desktop** on `main` (`workflow_dispatch`) | Only a matching `tag` and `confirm_sha`, passing CI for that commit and a complete successful build can publish a stable release as **Latest**. |
| Manually run **Publish** or **Site** | Optional npm, GHCR or Pages publication. None is a side effect of a merge, tag or GitHub Release. |

Keep version tags protected. Only `nightly` may move. Repository rules must allow the workflow to update that prerelease and tag. If `main` advances, do not publish an older build as the current nightly.

## Review the candidate

1. Choose the reviewed head of `main`. Record its full commit SHA. Check that `package.json`, `package-lock.json`, desktop metadata, Cargo manifest and lockfile agree on a version newer than any existing stable release or draft.
2. Open the [Desktop run](https://github.com/littlecabbage/pi-web-desktop/actions/workflows/desktop.yml) for that exact commit and check both CI jobs, `checks` and `e2e`. Run `node --test site/site.test.mjs lib/agent-docs.test.mjs` for download links, translations and documentation paths. Production builds belong in clean, isolated environments, never beside a running development server.
3. Prepare English and Chinese notes covering changes, limitations, tested platforms, signing, [migration and rollback](../README.md#migrating-from-pi-web-and-rolling-back). Credit [agegr/pi-web](https://github.com/agegr/pi-web) and retain the [MIT notice](../LICENSE).

Use the same commit for the CLI, native shell and container. Build the CLI with `npm run build` followed by `npm run package:cli -- ./cli-package` and `npm pack --silent ./cli-package`. Check `bin/pi-web.js`, `apps/cli/dist/main.mjs`, `apps/server/dist/server.mjs` and `apps/web/dist/index.html` in the archive. The desktop package uses this archive unchanged. The Linux image assembles the same runtime from source without desktop files.

## Verify the six release assets

Check the SHA on `nightly` before testing. If it has moved, inspect the [Desktop workflow artifacts](https://github.com/littlecabbage/pi-web-desktop/actions/workflows/desktop.yml) for the reviewed commit. Both release channels publish **only these six files**. Each Windows artifact contains two files.

| CI artifact | Release asset | Entry point |
| --- | --- | --- |
| `pi-web-desktop-npm` | `pi-web-desktop.tgz` | `@littlecabbage/pi-web-desktop` → `pi-web-desktop` |
| `pi-web-desktop-macos-arm64` | `Pi-Web-Desktop-macos-arm64.dmg` | [macOS Tauri](./macos-app.md) · Apple silicon only · `Pi Web Desktop.app` |
| `pi-web-desktop-windows-x64` | `Pi-Web-Desktop-windows-x64-Setup.exe` | [Windows Tauri](./windows-app.md) · x64 · `Pi Web Desktop.exe` |
| `pi-web-desktop-windows-arm64` | `Pi-Web-Desktop-windows-arm64-Setup.exe` | [Windows Tauri](./windows-app.md) · Arm64 · `Pi Web Desktop.exe` |
| `pi-web-desktop-windows-x64` | `Pi-Web-Desktop-windows-x64-Portable.zip` | Extract and run `Pi Web Desktop.exe` on x64 |
| `pi-web-desktop-windows-arm64` | `Pi-Web-Desktop-windows-arm64-Portable.zip` | Extract and run `Pi Web Desktop.exe` on Arm64 |

`desktop-sources` is a shared **CI input**, never a release asset. It carries `package.json`, `package-lock.json`, `apps/desktop/`, `packaging/` and the icons (`public/icons/icon-192.png` and `public/icons/icon-512.png`). Both platform builds must use it and `pi-web-desktop-npm` from the same run, not a registry package or a moving branch. See [desktop build instructions](../apps/desktop/README.md).

- **CLI:** inspect the tarball's package name, version and `bin` entry in a disposable environment with an isolated home and `PI_CODING_AGENT_DIR`. Install with `npm install -g ./pi-web-desktop.tgz`. Check `pi-web-desktop version`, startup, `status`, `open` and `stop`.
- **Desktop:** install the actual DMG and both Windows installers. Extract each portable ZIP into a clean directory on its target architecture. Check launch, second launch and quit with WebView2 installed. Verify that extraction creates no Start menu shortcut or uninstaller. Verify architecture, version and product name `Pi Web Desktop`, Tauri identifier `io.github.littlecabbage.pi-web-desktop`, and Rust package and binary `pi-web-desktop`. Check that each opens its own Tauri window without a separate Node installation. Test quit, port conflicts, update, uninstall and rollback without live credentials or real sessions. Start the CLI and desktop in both orders against one isolated agent directory. Check that there is one listening server and that quitting a connecting window leaves the original CLI running. Record native tests separately from static inspection.
- **Signing:** the macOS app is ad-hoc signed, not Developer ID signed or notarized by Apple. The Windows installers are unsigned; SmartScreen may warn. Verify the files and describe the actual status in the notes.
- **Access:** confirm CLI and desktop loopback defaults and Compose host publishing on `127.0.0.1`. Verify the home page and a read-only API without signing in. Test a legacy non-loopback `PI_WEB_HOSTNAME` with and without an old password: the CLI must warn and fall back to `127.0.0.1`. Check precedence of CLI flags over `PI_WEB_DESKTOP_*` and the upstream `PI_WEB_*` aliases. Include [remote access precautions](../README.md#remote-access) for upgrades.
- **Migration:** import a synthetic browser export into a profile with existing machines and a full draft list. Check that local choices survive and skipped items are explained. Free a slot, retry the same file, then delete an imported draft and retry. Only pending items should be added.

## Publish a stable release manually

1. After review, create a protected lightweight `vX.Y.Z` tag matching the package version at the current head of `main`. Verify the remote tag resolves to that exact commit. The workflow's `commits/tags/$TAG` lookup can return HTTP 422 for annotated tags. **Pushing the tag alone does not publish.** Never move or reuse a version tag.
2. Wait for successful CI on that SHA. Open [Actions → Desktop → Run workflow](https://github.com/littlecabbage/pi-web-desktop/actions/workflows/desktop.yml). Select **`main`** as the workflow branch, not the tag. Supply both `workflow_dispatch` inputs:
   - `tag`: the **existing** version tag, for example `v0.4.0`.
   - `confirm_sha`: the full 40-character commit SHA of the reviewed `main` head, identical to the commit the tag points to.
3. Stop if `main`, the tag, the SHA, the package version or CI no longer agree, or any required file or build check is missing. Recheck the candidate before retrying. Do not bypass the checks with a manual upload.
4. After the workflow succeeds, confirm **Latest** points to the expected tag and SHA with exactly the six assets above. Verify tag-specific downloads and `releases/latest/download/` links in all guides and on the site. Update the unreleased notices, including the site's static fallback, only after verifying publication. If a regression ships, flag the affected release, direct users to the last verified tag and issue a new patch.

## Optional channels

- **npm and GHCR:** run [Publish](https://github.com/littlecabbage/pi-web-desktop/actions/workflows/publish.yml) manually from `main` with the latest stable tag, once per registry. Never use `nightly`. Verify the version and dist-tag of `@littlecabbage/pi-web-desktop` before advertising registry installation. The upstream web-card examples are separate packages. Verify the image tag under `ghcr.io/littlecabbage/pi-web-desktop`; [Compose](./docker.md) also builds locally.
- **Pages:** run [Site](https://github.com/littlecabbage/pi-web-desktop/actions/workflows/site-pages.yml) manually on `main`. Publish only `site/` with the compiled `site/scene/` bundle, not the archived demo. Check both languages, links and the fallback when no complete stable release is available. Use the Pages URL in the repository's About section only after verifying deployment.

## Upgrade and rollback

Keep the last verified CLI tarball or desktop installer and its checksum before changing versions. Stop the owning instance with `pi-web-desktop stop` or quit the desktop owner. Preserve the agent directory and the original browser origin. Run the new version on the same hostname and port. When the port is occupied, identify its owner before reconnecting. Another port has a separate browser store.

To roll back, quit the new instance, reinstall the saved package and reconnect at the original address. Keep the same `PI_CODING_AGENT_DIR`. Verify a prior session, pinned and archived items, and an unsent draft. To move to a different origin, export the browser data from the original origin and import it into the new one. The import can be retried without restoring drafts already consumed.

Run `node e2e/upgrade.mjs` with the isolated installed package directories described in its header before promoting a release.
