# Changelog

Pi Web Desktop is an independent open-source project derived from [agegr/pi-web](https://github.com/agegr/pi-web). Session browsing, file previews and Git diffs come from upstream. The [original MIT notice](./LICENSE) is retained.

## Unreleased

- Web code now groups session state, UI and shared rendering by responsibility. Optional components use the SDK. Browser tests live under `tests/e2e/`.
- The standalone site, demonstration projects and container distribution have been removed. The Node CLI and browser service still support Linux. Existing pi extensions and Web Cards keep their protocol.
- 前端按业务拆分，可选组件改用 SDK。移除独立官网、演示项目和容器分发，保留 Linux 命令行与浏览器服务、pi 扩展和网页卡片。

## [1.1.0](https://github.com/littlecabbage/pi-web-desktop/tree/v1.1.0) · 2027-01-01

- React and Vite serve the workspace through the same Node service as the API. The CLI and Tauri app can share a compatible service.
- Home, remote machines, Git history, prompt rewriting, session names and the desktop turn rail can be switched independently. Home shows up to four projects with stable pinned positions.
- The Windows installer requires administrator privileges and installs under Program Files. The composer stays aligned when opening file previews or changing layout.
- 浏览器与桌面共用兼容的 Node 服务。首页、远程机器、Git 历史、提示词优化、会话命名及桌面回合导航可独立启停。首页最多显示四个项目。Windows 安装器需要管理员权限，安装到 Program Files。

## [1.0.0](https://github.com/littlecabbage/pi-web-desktop/releases/tag/v1.0.0) · 2026-12-31

Windows 现在提供 x64 和 Arm64 免安装包。请完整解压 ZIP 后运行，切换安装版与免安装版前请先从托盘退出。参见[Windows 指南](./docs/windows-app.zh-CN.md)。

- Windows users can choose an installer or a portable ZIP for x64 and Arm64. Extract the entire ZIP before starting the app. Both builds use the same user data.
- Windows restarts now use fresh runtime files when an installed preview manifest is locked. Relaunching restores the existing window.
- Open a machine forwarded to a loopback address in its own desktop window. Selecting it again focuses that window.
- Adjust the interface font size, chat width and paired themes in Appearance & theme. New profiles use the same 740 px chat width as Reset.
- Browse the read-only Git graph and preview Markdown beside its source. Home cards and narrow sidebars handle long names and pointer movement more reliably.

## [0.4.0](https://github.com/littlecabbage/pi-web-desktop/releases/tag/v0.4.0) · 2026-12-30

Pi Web Desktop’s first stable release. If you have preview 0.25.x or 0.26.0, back up your data and install 0.4.0 manually. The update check skips lower version numbers.

**升级前请检查访问权限。** 网页和 API 已取消密码验证。CLI 不再沿用 `PI_WEB_HOSTNAME` 中的非回环地址。导入时如容量不足，腾出空间后可用原文件重试。见[中文指南](./docs/README.zh-CN.md)。

### Changes in this release

- **Removed password checks from the web interface and API.** Keep the service on loopback and [secure remote access](./README.md#remote-access) before upgrading. Provider and MCP sign-ins are unchanged.
- Added standalone Tauri windows for [Apple silicon Macs](./docs/macos-app.md) (DMG, ad-hoc signed app without Apple notarization) and [Windows x64 and Arm64](./docs/windows-app.md) (unsigned installers). Use the CLI for the browser interface.
- Refreshed the workspace, project cards and chat composer. Added the Fjord theme and paired light and dark palettes. Saved font sizes and chat widths still apply.
- Added Home for pinned projects and recent sessions, plus a sidebar for switching machines.
- On desktop, files open in central tabs. The terminal docks below the workspace or on the right.
- Added separate model choices for session titles, Quick rewrite and Deep rewrite.
- Added **Settings → General → Transfer browser data** for text drafts, saved machines, Home state and the title model. Keep the JSON private. Existing pi sessions need no import.

### Upgrade notes

- The package is `@littlecabbage/pi-web-desktop`, the command is `pi-web-desktop` and the release tarball is `pi-web-desktop.tgz`. Use `PI_WEB_DESKTOP_*` for new settings. The upstream `PI_WEB_*` names are compatibility fallbacks. Keep `PI_CODING_AGENT_DIR` and [back up shared data before switching](./README.md#migrating-from-pi-web-and-rolling-back).
- The CLI accepts only loopback addresses from the legacy `PI_WEB_HOSTNAME`. For other values it warns and falls back to `127.0.0.1`. An explicit `--hostname` or `PI_WEB_DESKTOP_HOSTNAME` takes precedence.
- Browser data imports merge machines by address and keep existing local entries, drafts and settings. If an import hits a capacity limit, it reports skipped items. Make room and retry the same file to import only pending items, without restoring drafts you already imported and cleared.
