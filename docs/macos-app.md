# Pi Web Desktop for macOS

[简体中文](./macos-app.zh-CN.md)

> **0.26.0 is not yet released.** These instructions are for use after publication.

## Choose one app

**Desktop** runs the local service in its own Tauri window. It includes the runtime and does not require the menu bar app, a separate Node installation or a browser. **Menu** is the transitional launcher for people who prefer to work in their default browser.

Use macOS 13.5 or later. In **Apple menu → About This Mac**, check for an Apple chip or an Intel processor. Check [GitHub Releases](https://github.com/littlecabbage/pi-web-desktop/releases) first: the links below work only once the corresponding ZIPs have been published.

| Edition | Apple silicon | Intel |
| --- | --- | --- |
| `Pi Web Desktop.app` · Tauri | [arm64](https://github.com/littlecabbage/pi-web-desktop/releases/latest/download/Pi-Web-Desktop-macos-arm64.zip) | [x64](https://github.com/littlecabbage/pi-web-desktop/releases/latest/download/Pi-Web-Desktop-macos-x64.zip) |
| `Pi WB Menu.app` · transitional | [arm64](https://github.com/littlecabbage/pi-web-desktop/releases/latest/download/Pi-WB-Menu-macos-arm64.zip) | [x64](https://github.com/littlecabbage/pi-web-desktop/releases/latest/download/Pi-WB-Menu-macos-x64.zip) |

The old 0.25.x fork and this project both use the filename `Pi Web Desktop.app`. If you want to keep the old app for rollback, save it in another folder first. Its bundle ID is `io.github.littlecabbage.pi-web.desktop`. This project keeps `io.github.littlecabbage.pi-wb-desktop` from the previous build.

Unzip your choice, drag the app into **Applications**, then open it. If macOS blocks it, verify the source and the release's signing notes before considering **System Settings → Privacy & Security → Open Anyway**. Do not bypass a warning for an unexpected or damaged download.

## Using the apps

- **Desktop** (`io.github.littlecabbage.pi-wb-desktop`): the service listens on loopback only. Closing the window with ⌘W hides it; click the Dock icon to return. ⌘Q quits and stops its service. Finish tasks first.
- **Menu** (`io.github.littlecabbage.pi-wb-menu`): use the menu bar icon to reopen the page, inspect the server log, change the port or quit. Closing the tab does not stop the server. The default port, 30141, is also the CLI default.
- Both apps listen only on `127.0.0.1`. Menu ignores the old network sharing setting. To reach Menu from another device, follow the [remote access guide](../README.md#remote-access) and restrict Tailscale Serve to trusted devices. Anyone who can reach the page can run commands on this Mac.

## Switch, update or roll back

**Moving from a browser or the menu bar app.** Stop the old service and open the **new version at the old address** in the same browser profile. Export via **Settings → General → Transfer browser data**. Import at the new address or in the new desktop window. If the destination is full, [make space and retry the same file](../README.md#migrating-from-pi-web-and-rolling-back).

**Moving from a 0.25.x standalone window.** The old app has no export action. Opening the same address in a browser does not give it access to the window’s private storage. Copy any unsent drafts you need and record your machine shortcuts before switching. Keep the previous app until you have checked your data.

Keep the previous app and a private backup of pi's data. Finish tasks, disable the old login item and quit Pi Web (or use `pi-web stop` for the old CLI). Install the new app separately. Both editions use pi's existing `~/.pi/agent` or `PI_CODING_AGENT_DIR`. Never edit a session in two services at once.

Browser drafts, site preferences and launcher settings are stored separately from pi's sessions. Check them and your login items after switching apps or ports.

To update, quit and replace the **same edition** with its published ZIP. To roll back, quit the new app and reopen the saved version. To uninstall, remove only the app; keep the shared pi directory. See [CLI migration](../README.md#migrating-from-pi-web-and-rolling-back) and the [release checklist](./release.md).
