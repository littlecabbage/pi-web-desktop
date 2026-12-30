# Changelog

Pi Web Desktop is an independent open-source project derived from [agegr/pi-web](https://github.com/agegr/pi-web). Session browsing, file previews and Git diffs come from upstream. The [original MIT notice](./LICENSE) is retained.

## Unreleased

The first stable release (0.4.0) is still pending. Successful Desktop builds after merges to `main` update `nightly`. Pushing a tag alone does not publish. [Stable publication](./docs/release.md) requires running Desktop manually on `main` (`workflow_dispatch`) with an existing `tag` at the branch head and its full SHA in `confirm_sha`, plus passing CI on that commit.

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
