# Pi Web Desktop release checklist

Repository: [littlecabbage/pi-web-desktop](https://github.com/littlecabbage/pi-web-desktop) · branch: `main` · initial independent version: `0.26.0`. **0.26.0 is not yet released.** This is a release plan. Check [published releases](https://github.com/littlecabbage/pi-web-desktop/releases) for actual downloads.

| Event | Result |
| --- | --- |
| PR or merge to `main` | Tests and builds only. CI artifacts are not releases. |
| Maintainer pushes a `v*` tag, e.g. `v0.26.0` | Candidate **draft** for that commit. No automatic publication. |
| Maintainer reviews and publishes the draft | Public GitHub Release. Only promote a verified stable version to **Latest**. |
| Explicit maintainer dispatch | Optional npm, GHCR or Pages publication. None is a side effect of a merge, tag or GitHub Release. |

## Before tagging

1. Choose a reviewed commit on `main`. Check the version in the package and lockfile, desktop metadata and proposed tag. The numeric version must agree; do not derive it from commit counts or reuse a tag.
2. Review CI checks and packaging results. Run `node --test site/site.test.mjs lib/agent-docs.test.mjs` for the download matrix and documentation paths. Production builds belong in clean, isolated environments, never beside a running development server.
3. Prepare English and Chinese release notes: actual changes since the previous release, known limitations, tested platforms, signing/notarization status, [migration and rollback](../README.md#migrating-from-pi-web-and-rolling-back). Credit upstream work and retain the [MIT notice](../LICENSE).

## Verify the draft

Check the repository, tag and target SHA against the reviewed commit. Require these **seven** uploaded files, not outer CI artifact archives or GitHub's generated source links:

| Entry point | Required files |
| --- | --- |
| CLI · `@littlecabbage/pi-wb-desktop` | `pi-wb-desktop.tgz` |
| [macOS Tauri](./macos-app.md) · `Pi Web Desktop.app` | `Pi-Web-Desktop-macos-arm64.zip`, `Pi-Web-Desktop-macos-x64.zip` |
| macOS menu bar (transition) · `Pi WB Menu.app` | `Pi-WB-Menu-macos-arm64.zip`, `Pi-WB-Menu-macos-x64.zip` |
| [Windows tray](./windows-app.md) · `Pi Web Desktop.exe` | `Pi-Web-Desktop-windows-arm64.zip`, `Pi-Web-Desktop-windows-x64.zip` |

- Inspect the tarball in a disposable environment with an isolated home and pi directory. Verify package name/version and `pi-wb` → `bin/pi-web.js`. Install with `npm install -g ./pi-wb-desktop.tgz` and check `pi-wb version`, startup, `status`, `open` and `stop`.
- Check that the CLI defaults to loopback, the desktop launchers stay on loopback and Compose publishes only on `127.0.0.1`. Verify that the home page and a read-only API work without signing in. Include the [remote access precautions](../README.md#remote-access) in the upgrade notes for anyone who relied on the former web password.
- Test an upgrade with a legacy non-loopback `PI_WEB_HOSTNAME`, both with and without an old password. The CLI must warn and bind to `127.0.0.1`. Verify explicit hostname selection separately using a loopback address.
- Import a synthetic browser export into a profile with existing machines and a full draft list. Check that local choices survive and the UI explains skipped items. Free a slot, retry the same file, then delete a successfully imported draft and retry. Only pending items should be added.
- Extract the actual ZIPs. Verify architecture, version and bundle IDs (`io.github.littlecabbage.pi-wb-desktop`, `io.github.littlecabbage.pi-wb-menu`). Check the standalone window without Menu installed. Check that Menu and the Windows tray open the browser. Exercise launch, quit, port conflicts and rollback without live credentials or real sessions. Record what was tested natively versus inspected only.
- Stop on a failed check or missing file. Retry failed jobs only for the same verified commit, or fix the source and prepare a new tag. Never move an existing tag or silently replace published binaries.

## Publish and verify

A maintainer must explicitly publish the reviewed draft. Confirm the release is public, not a draft, and has the seven expected files. Verify the tag-specific downloads; if promoted to **Latest**, also check the [README](../README.md) and site links under `releases/latest/download/`. Update the unreleased notices in all install guides and the site's static fallback once publication is verified. If a regression ships, flag the affected release, direct users to the last verified tag and issue a new patch.

## Optional channels

- **npm**: separately authorize publication of `@littlecabbage/pi-wb-desktop`. Verify the exact version and dist-tag before advertising registry installation. The upstream web-card examples are separate packages.
- **GHCR**: separately publish and verify the intended image tag under `ghcr.io/littlecabbage/pi-web-desktop`. [Compose](./docker.md) builds locally without a registry release.
- **Pages**: manually deploy the static `site/` page with the compiled `site/scene/` bundle, not the archived demo. Check both languages and links after deployment. Once the site is reachable, replace the temporary README link in the repository's About section with the verified Pages URL.
