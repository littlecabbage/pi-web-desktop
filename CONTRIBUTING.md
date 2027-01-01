# Contributing to Pi Web Desktop

[中文](./docs/CONTRIBUTING.zh-CN.md)

Pi Web Desktop is an independent desktop and browser interface for the [pi coding agent](https://github.com/earendil-works/pi), derived from [agegr/pi-web](https://github.com/agegr/pi-web). File [issues](https://github.com/littlecabbage/pi-web-desktop/issues) here and target pull requests at `littlecabbage/pi-web-desktop:dev-refactor`, not the original project. When adapting upstream work, link the source commit, describe local changes and preserve attribution and the [MIT notice](./LICENSE).

For a security concern, [request a private channel](./SECURITY.md) before sharing details. See the [changelog](./CHANGELOG.md) for work on the independent project.

## What Pi Web Desktop is for

- **A local workspace for pi.** Help people return to projects from Home, switch machines, and move between a conversation, central file tabs and a docked terminal. Keep the phone layout usable with a single full-screen panel.
- **Desktop and browser integration.** Distinguish the standalone Tauri apps for Apple silicon Macs and Windows x64/Arm64 from the browser interface started by `pi-web-desktop`. Remote use requires access controls outside the app.
- **Compatibility with pi.** Share the SDK, session format and extensions with the CLI. An optional rewrite of a draft before sending and a model choice for session titles belong to the client. Keep pi's own prompt expansion, tools and session semantics intact. Use pi's TUI (`@earendil-works/pi-tui`) as the reference for extension requests.

## Proposing a feature

Start with a task a person needs to complete in a pi project. Describe the steps today and show how the change helps. For example, a proposal to open a commit from the diff viewer should explain how the user gets back to the current session.

- **Workspace features.** We review proposals for file editing, Git, session management, layouts and themes based on the task. [ADR 0009](docs/adr/0009-in-place-text-editing.md) describes today's editor. It edits one existing text file at a time. Explain how new file operations would respect project boundaries and protect unsaved work.
- **Extensions and settings.** Prefer a pi extension for behavior that should also work in the CLI, such as a custom command or provider. For a client preference, describe where it lives and how existing installations pick it up.
- **Background work.** For scheduling or long-running tasks, explain what runs, on which machine, how the user grants access and how they stop it.

## Compatibility with pi

- Keep pi's system prompts, tools, template expansion, retries, compaction and session file format compatible with the CLI. Propose changes to pi itself in the [pi repository](https://github.com/earendil-works/pi).
- Use public SDK APIs. Do not patch pi's private methods or internal state.
- Preserve the fields and meanings of `ctx.ui.*` and `extension_ui_request`. Render requests in the client. Web cards use the two existing `pi-web/v1/*` event bus messages described in [ADR 0008](docs/adr/0008-web-plugins.md). The server adds `webCard` for its own page. Extensions never set or read it.

## What gets merged easily

- Bug fixes that include reproduction steps on `dev-refactor` and fix the cause, not the symptom.
- Small UX improvements that need no new setting, especially ones that match pi's TUI.
- Better rendering of what pi already produces: tool output, Markdown, extension UI.
- Fixes for mobile, PWA, Windows and older Safari.
- Performance work with before-and-after measurements.

## Design review

Use the [design principles](./design-princlple.md) to check how the change affects navigation, drafts, data disclosure and pi compatibility. For interface changes, link the original Figma frame and report keyboard, mobile and theme checks.

## Pre-commit checks

Install dependencies with `npm ci` from the repository root. To enable the [local hooks](./.pre-commit-config.yaml), install [pre-commit](https://pre-commit.com/#installation) 4.4.0 or newer (for example, `pipx install pre-commit`), then run these commands in this checkout.

```sh
pre-commit validate-config
pre-commit install
pre-commit run --all-files
```

On each commit, Git checks staged lines for whitespace errors and conflict markers. The documentation and distribution tests also run on renames and deletions. ESLint uses the project's installed version and checks staged JavaScript and TypeScript files. The checks leave fixes to you.

After a failure, fix the reported files, stage your changes and run `pre-commit run` to retry. The diff check always reads the index, even with `--all-files`. Use `pre-commit uninstall` to remove the hook from this checkout. Run the full checks below before opening a pull request.

## Before you open a pull request

Develop against `dev-refactor` and target it for pull requests. Start with [local development](./docs/development/getting-started.md) and check [module ownership](./docs/architecture/boundaries.md).

- **For a feature, open an issue first** that describes the use case. A quick answer on whether it fits can save you from building it.
- **Keep it to one change per pull request.** Split unrelated fixes into separate ones.
- **For a bug fix**, give steps on `dev-refactor`, the OS, architecture and entry point. Add a regression test and report what you actually ran. Redact credentials, paths and session content.
- **Run the checks:** `npm test`, `npm run typecheck`, and `npm run lint`.
- **Translate new UI text.** Add each key to [every built-in language package](./docs/i18n.md#adding-or-changing-ui-text) with the same placeholders as in English.
- **Read the relevant topic notes.** [AGENTS.md](./AGENTS.md) maps each area of the code to a note in `docs/agents/`. Read the notes for every file you change.
- **Avoid new runtime dependencies.** If one is needed, say why.

Successful Desktop builds after merges to `dev-refactor` automatically update the `nightly` prerelease. Pushing a tag alone does not publish. Stable releases require passing CI and a manual Desktop run on `dev-refactor` (`workflow_dispatch`): `tag` must already point to the head of `dev-refactor`, and `confirm_sha` must match its full commit SHA. For installer changes, check the [release checklist](./docs/release.md), update the linked guides and report untested platforms.
