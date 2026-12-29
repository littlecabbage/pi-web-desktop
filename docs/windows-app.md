# Pi Web Desktop for Windows

[简体中文](./windows-app.zh-CN.md)

The Windows app is a **system tray launcher**. It starts the local service and opens your default browser. It is not the standalone macOS Tauri window.

> **0.26.0 is not yet released.** These instructions are for use after publication.

## Install

1. On Windows 10 or 11, check **Settings → System → About → System type**.
2. Check [GitHub Releases](https://github.com/littlecabbage/pi-web-desktop/releases). Once published, choose [x64](https://github.com/littlecabbage/pi-web-desktop/releases/latest/download/Pi-Web-Desktop-windows-x64.zip) for Intel/AMD or [arm64](https://github.com/littlecabbage/pi-web-desktop/releases/latest/download/Pi-Web-Desktop-windows-arm64.zip) for Arm.
3. **Extract All** into a writable folder under your user account, not Program Files. Keep the runtime alongside `Pi Web Desktop.exe` and run the executable. If SmartScreen warns, check the source and signing notes before proceeding.
4. For shell commands, install [Git for Windows](https://git-scm.com/download/win) for Git Bash or choose PowerShell in Settings → General.

## Using the tray

Click the icon (possibly under **^**) to open the page. Right-click to see the server log, change the port, manage startup or quit. Closing a tab does not stop the server. Port 30141 is also the CLI default.

The tray launcher listens only on `127.0.0.1` and ignores the old network sharing setting. To connect from another device, follow the [remote access guide](../README.md#remote-access) and restrict Tailscale Serve to trusted devices. Anyone who can reach the page can run commands on this PC.

## Switch, update or roll back

For browser data across origins, the old app cannot export. Stop it, then open the **new version at the old address** in the original browser profile. Export via **Settings → General → Transfer browser data** and import at the new address using the same settings page.

- Finish tasks, disable the old startup entry and quit Pi Web from the tray (or run `pi-web stop` for the old CLI). Keep the old folder and a private backup of your pi data.
- Extract each new version into a **separate folder**. The app and the Windows pi CLI share `%USERPROFILE%\.pi\agent` or `PI_CODING_AGENT_DIR`. WSL has its own installation. Never have two servers edit the same session. Check startup settings and update shortcuts.
- To roll back, quit from the new tray menu and launch the saved version. To uninstall, disable startup, quit and remove the extracted folder only. Keep pi's shared directory. See [CLI migration](../README.md#migrating-from-pi-web-and-rolling-back) and the [release checklist](./release.md).
