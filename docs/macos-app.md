# Pi WB Desktop for macOS

[简体中文](./macos-app.zh-CN.md)

> **0.26.0 is not yet released.** These instructions are for use after publication.

## Choose one app

**Desktop** runs the local service in its own Tauri window. It includes the runtime and does not require the menu bar app, a separate Node installation or a browser. **Menu** is the transitional launcher for people who prefer to work in their default browser.

Use macOS 13.5 or later. In **Apple menu → About This Mac**, check for an Apple chip or an Intel processor. Check [GitHub Releases](https://github.com/littlecabbage/pi-wb-desktop/releases) first: the links below work only once the corresponding ZIPs have been published.

| Edition | Apple silicon | Intel |
| --- | --- | --- |
| `Pi WB Desktop.app` · Tauri | [arm64](https://github.com/littlecabbage/pi-wb-desktop/releases/latest/download/Pi-WB-Desktop-macos-arm64.zip) | [x64](https://github.com/littlecabbage/pi-wb-desktop/releases/latest/download/Pi-WB-Desktop-macos-x64.zip) |
| `Pi WB Menu.app` · transitional | [arm64](https://github.com/littlecabbage/pi-wb-desktop/releases/latest/download/Pi-WB-Menu-macos-arm64.zip) | [x64](https://github.com/littlecabbage/pi-wb-desktop/releases/latest/download/Pi-WB-Menu-macos-x64.zip) |

Unzip your choice, drag the app into **Applications**, then open it. If macOS blocks it, verify the source and the release's signing notes before considering **System Settings → Privacy & Security → Open Anyway**. Do not bypass a warning for an unexpected or damaged download.

## Using the apps

- **Desktop** (`io.github.littlecabbage.pi-wb-desktop`): the service listens on loopback only. Closing the window with ⌘W hides it; click the Dock icon to return. ⌘Q quits and stops its service. Finish tasks first.
- **Menu** (`io.github.littlecabbage.pi-wb-menu`): use the menu bar icon to reopen the page, inspect the server log, change the port or quit. Closing the tab does not stop the server. The default port, 30141, is also the CLI default.
- For access from other devices, see [remote access](../README.md#remote-access). A password does not encrypt HTTP. Do not expose the agent to the public internet.

## Switch, update or roll back

For browser data across origins, the old app cannot export. Stop it, then open the **new version at the old address** in the original browser profile. Export via **Settings → General → Transfer browser data** and import at the new address using the same settings page.

Keep the previous app and a private backup of pi's data. Finish tasks, disable the old login item and quit Pi Web (or use `pi-web stop` for the old CLI). Install the new app separately. Both editions use pi's existing `~/.pi/agent` or `PI_CODING_AGENT_DIR`. Never edit a session in two services at once.

Sign in again if needed. Browser drafts, site preferences and launcher settings are not part of pi's session files; do not assume they move to a different app or port. Check remote access and login items separately.

To update, quit and replace the **same edition** with its published ZIP. To roll back, quit the new app and reopen the saved version. To uninstall, remove only the app; keep the shared pi directory. See [CLI migration](../README.md#migrating-from-pi-web-and-rolling-back) and the [release checklist](./release.md).
