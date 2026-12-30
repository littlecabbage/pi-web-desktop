# Pi Web Desktop for Windows

[简体中文](./windows-app.zh-CN.md)

> **The first stable release (0.26.0) is still pending.** Check the [nightly](https://github.com/littlecabbage/pi-web-desktop/releases/tag/nightly) assets for the `Setup.exe` installer listed below. If it is missing, [run the browser version from source](../README.md#quick-start). Stable links work after publication.

## Install

On Windows 10 or 11, check **Settings → System → About → System type**. Download one installer from the release you chose. If upgrading from Pi Web, [back up your data and stop the old service first](#switch-update-or-roll-back).

| System type | Installer | Stable download after release |
| --- | --- | --- |
| x64 (Intel or AMD) | `Pi-Web-Desktop-windows-x64-Setup.exe` | [x64](https://github.com/littlecabbage/pi-web-desktop/releases/latest/download/Pi-Web-Desktop-windows-x64-Setup.exe) |
| Arm64 | `Pi-Web-Desktop-windows-arm64-Setup.exe` | [Arm64](https://github.com/littlecabbage/pi-web-desktop/releases/latest/download/Pi-Web-Desktop-windows-arm64-Setup.exe) |

1. The installers are **unsigned**. SmartScreen may warn about an unknown publisher. Verify the repository, release and file before running it. If in doubt, stop.
2. Run the matching `Setup.exe` and follow the installer. Open **Pi Web Desktop** from Start. The installed app (`Pi Web Desktop.exe`) starts its own local service and opens a standalone Tauri window. No separate Node.js installation or browser tab is needed.
3. For shell commands, install [Git for Windows](https://git-scm.com/download/win) for Git Bash or choose PowerShell in **Settings → General**.

## Close, reopen or quit

- **Close** hides the window in the system tray. The service keeps running. Launch Pi Web Desktop again to restore the same window, not a second instance.
- **Quit** from the tray icon's menu stops the app and its service. Finish tasks first. On the next start the app tries its previous port and picks another if it is busy.

The app listens only on `127.0.0.1`. There is no built-in web login. Anyone who can reach the service can run commands on this PC. To use a browser or another device, see [CLI setup](../README.md#quick-start) and [remote access](../README.md#remote-access).

## Switch, update or roll back

- Finish tasks, disable the old startup entry and quit Pi Web (`pi-web stop` for the upstream CLI). Keep the old app or installer and a private backup of pi's data. The Windows app and pi CLI share `%USERPROFILE%\.pi\agent` or `PI_CODING_AGENT_DIR`. WSL has its own installation. Never edit the same session from two services at once.
- The desktop window has separate storage for drafts and preferences. The old browser app cannot export them. Run the **new CLI at the old address**, open it in the original browser profile and export JSON via **Settings → General → Transfer browser data**. Keep it private and import it in the desktop window. See [migration and retries](../README.md#migrating-from-pi-web-and-rolling-back).
- To update, finish tasks, quit Pi Web Desktop and run the newer installer for your architecture. To uninstall, use **Settings → Apps** and keep the shared pi directory. To roll back, stop the new version before restoring the saved one. Recheck shortcuts and startup entries. See the [release checklist](./release.md).
