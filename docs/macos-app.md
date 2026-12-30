# Pi Web Desktop for macOS

[简体中文](./macos-app.zh-CN.md)

> **The first stable release (0.26.0) is still pending.** Check the [nightly](https://github.com/littlecabbage/pi-web-desktop/releases/tag/nightly) assets for the DMG listed below. If it is missing, [run the browser version from source](../README.md#quick-start). Stable links work after publication.

## Install on Apple silicon

The standalone Tauri app requires **Apple silicon (arm64) and macOS 13.5 or later**. Check **Apple menu → About This Mac → Chip**. The app includes its own local service and Node.js runtime. To use a browser instead, see the [CLI and source instructions](../README.md#quick-start).

1. If you're switching from another version, [save your drafts and the old app first](#switch-update-or-roll-back). Both apps may be named `Pi Web Desktop.app`.
2. Download `Pi-Web-Desktop-macos-arm64.dmg` from the release you chose. [Stable DMG](https://github.com/littlecabbage/pi-web-desktop/releases/latest/download/Pi-Web-Desktop-macos-arm64.dmg) requires a release marked **Latest**.
3. Open the DMG, drag `Pi Web Desktop.app` to **Applications**, eject the disk image and open the app from **Applications**.

The app is **ad-hoc signed, not Developer ID signed or notarized by Apple**. Gatekeeper may warn. Check the repository, release and file before deciding whether to use **System Settings → Privacy & Security → Open Anyway**. Do not bypass warnings for damaged or unexpected downloads.

## Use the standalone window

- The app starts its own service on `127.0.0.1` and opens a Tauri window, not a browser tab. ⌘W hides the window; click the Dock icon to return. Finish tasks before pressing ⌘Q, which quits the app and stops its service.
- There is no built-in web login. Anyone who can reach the service can run commands on this Mac. For another device, use a separate CLI instance and follow the [remote access guide](../README.md#remote-access).

## Switch, update or roll back

- **From a browser:** finish tasks, disable the old login item and stop the old service (`pi-web stop` for the upstream CLI). Run the **new CLI at the old address** in the same browser profile. Export JSON via **Settings → General → Transfer browser data**, keep it private, then import it in the new desktop window. If the destination is full, [make space and retry the same file](../README.md#migrating-from-pi-web-and-rolling-back).
- **Upgrading an earlier nightly** can change the app identifier and leave the previous window’s storage behind. Export JSON from the old window before replacing the app, quit it, then import in the new window. If the old build has no export action, save drafts and machine shortcuts manually first.
- **From a 0.25.x standalone window:** the old app has no export action. A browser at the same address cannot read the window's private storage. Copy unsent drafts and note machine shortcuts before switching. Back up the old app in another folder. Its bundle ID was `io.github.littlecabbage.pi-web.desktop`; the new one is `io.github.littlecabbage.pi-web-desktop`.
- **Shared data:** back up `~/.pi/agent` (or `PI_CODING_AGENT_DIR`) securely. Pi Web Desktop reuses pi's sessions. Never edit the same session from two services at once. Check preferences and drafts separately after changing apps or ports.
- **Update or roll back:** quit the app, then replace it from a newer DMG or reopen your saved version. To uninstall, remove only the app, not the shared pi directory. See the [release checklist](./release.md) and [desktop build guide](../desktop/README.md).
