# Pi Web Desktop security

## Reporting a vulnerability

**Share vulnerability details privately.** GitHub private vulnerability reporting is disabled for this repository.

[Open a regular issue](https://github.com/littlecabbage/pi-web-desktop/issues/new?title=Private%20contact%20request&body=Could%20a%20maintainer%20share%20a%20private%20contact%20method%3F) and choose **Open a blank issue** if prompted. The issue is public. A one-sentence request is enough.

> Could a maintainer share a private contact method?

Wait for a maintainer to provide a private channel before sharing any details. Keep vulnerability descriptions, reproduction steps, proof-of-concept code, screenshots and secrets out of public issues and pull requests. Even in private, use sample data instead of real credentials, session files or browser exports.

请用上方的普通 Issue 入口索取私密联系方式，公开内容只需写「请问维护者可以提供私密联系方式吗？」如需选择模板，请选空白 Issue。等维护者提供渠道后再私下沟通。请勿在公开 Issue 或 PR 中贴出漏洞、复现步骤、截图、密钥、会话或导出文件。

## Safe access

The web interface and API have no password check. Anyone who can reach the service can read files and run commands. Keep it on `127.0.0.1` and use an authenticated tunnel for [remote access](./README.md#remote-access). Hostname checks do not authenticate users.

网页和 API 不验证密码。请保持本机监听，勿直接暴露到公网。参见[远程访问](./docs/README.zh-CN.md#远程访问)。
