# Changelog

Pi Web Desktop is an independent open-source project derived from [agegr/pi-web](https://github.com/agegr/pi-web). Session browsing, file previews and Git diffs come from upstream. The [original MIT notice](./LICENSE) is retained.

## Unreleased

**升级前请检查访问权限。** 网页和 API 已取消密码验证。CLI 不再沿用 `PI_WEB_HOSTNAME` 中的非回环地址。导入时如容量不足，腾出空间后可用原文件重试。见[中文指南](./docs/README.zh-CN.md)。

### What differs from upstream

- **Removed password checks from the web interface and API.** Keep the service on loopback and [secure remote access](./README.md#remote-access) before upgrading. Provider and MCP sign-ins are unchanged.
- Added a standalone macOS window using Tauri. The macOS menu bar and Windows tray launchers still open a browser.
- Added Home for pinned projects and recent sessions, plus a sidebar for switching machines.
- On desktop, files open in central tabs. The terminal docks below the workspace or on the right.
- Added separate model choices for session titles, Quick rewrite and Deep rewrite.
- Added **Settings → General → Transfer browser data** for text drafts, saved machines, Home state and the title model. Keep the JSON private. Existing pi sessions need no import.

### Upgrade notes

- The CLI accepts only loopback addresses from the legacy `PI_WEB_HOSTNAME`. For other values it warns and falls back to `127.0.0.1`. An explicit `--hostname` or `PI_WB_HOSTNAME` takes precedence.
- Browser data imports merge machines by address and keep existing local entries, drafts and settings. If an import hits a capacity limit, it reports skipped items. Make room and retry the same file to import only pending items, without restoring drafts you already imported and cleared.
