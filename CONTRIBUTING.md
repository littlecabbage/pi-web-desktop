# Contributing to Pi Web Desktop

[中文](./docs/CONTRIBUTING.zh-CN.md)

Pi Web Desktop is an independent desktop and browser interface for the [pi coding agent](https://github.com/earendil-works/pi), derived from [agegr/pi-web](https://github.com/agegr/pi-web). File [issues](https://github.com/littlecabbage/pi-web-desktop/issues) here and target pull requests at `littlecabbage/pi-web-desktop:main`, not the original project. When adapting upstream work, link the source commit, describe local changes and preserve attribution and the [MIT notice](./LICENSE).

For a security concern, [request a private channel](./SECURITY.md) before sharing details. See the [changelog](./CHANGELOG.md) for work on the independent project.

## What Pi Web Desktop is for

- **A local workspace for pi.** Help people return to projects from Home, switch machines, and move between a conversation, central file tabs and a docked terminal. Keep the phone layout usable with a single full-screen panel.
- **Desktop and browser integration.** Distinguish the standalone Tauri apps for Apple silicon Macs and Windows x64/Arm64 from the browser interface started by `pi-web-desktop`. Remote use requires access controls outside the app.
- **Compatibility with pi.** Share the SDK, session format and extensions with the CLI. An optional rewrite of a draft before sending and a model choice for session titles belong to the client. Keep pi's own prompt expansion, tools and session semantics intact. Use pi's TUI (`@earendil-works/pi-tui`) as the reference for extension requests.

## Out of scope

- **Changes to what pi itself does.** This covers the system prompt, tool behavior, prompt template expansion, retries, compaction, and what gets written to session files. Propose these upstream in pi.
- **Features that could be a pi extension.** Examples are scheduled messages, custom commands and new providers. An extension works in pi and in Pi Web Desktop.
- **Pi Web Desktop-only configuration or extension API.** This means new config files only Pi Web Desktop reads, new `ctx.ui.*` options or `extension_ui_request` fields, and new meanings for existing fields. The web client decides how to display what pi's protocol already expresses. The one exception is an extension's web card, for a tool or for a command's `ctx.ui.custom()`: two `pi-web/v1/*` messages on pi's event bus, which the pi CLI ignores ([ADR 0008](docs/adr/0008-web-plugins.md)). A field Pi Web Desktop's server sets on an event for its own page, which no extension sets or reads (`webCard`), is display, not extension API.
- **IDE or Git client features.** This covers an editor beyond in-place text editing ([ADR 0009](docs/adr/0009-in-place-text-editing.md)), creating files, copying, batch operations on several files, commit history and a second diff view. The file viewer edits one existing text file at a time in a plain textarea, and the file tree's management stops at New folder, Rename, Move (drag) and Delete. Anything more is left to the agent or to your own editor.
- **New subsystems or operating modes.** Examples are schedulers, long-running background agents, UI slots beyond an extension's web card ([ADR 0008](docs/adr/0008-web-plugins.md)), a second "lite" mode, and arbitrary split-pane layout builders. Improvements to the existing file tabs and terminal dock are welcome.
- **Visual customization beyond the built-in themes.** That rules out custom themes, skins, chat backgrounds and extra accent colors. Appearance is one of the built-in themes (Light, Mist, Rose, Sand, Lilac, Dark, Pine, Slate, Dusk, Ember, high contrast light or dark, Zenburn, or following the system), plus a few typography settings.
- **New session management workflows.** Discuss changes beyond the existing Home and sidebar actions in an issue first.
- **Patching pi's private methods or internal state.** These change without notice between pi releases. Ask upstream for an API instead.

## What gets merged easily

- Bug fixes that include reproduction steps on `main` and fix the cause, not the symptom.
- Small UX improvements that need no new setting, especially ones that match pi's TUI.
- Better rendering of what pi already produces: tool output, Markdown, extension UI.
- Fixes for mobile, PWA, Windows and older Safari.
- Performance work with before-and-after measurements.

## UI rules

- Show each fact once, in the place where pi produces it.
- One good default beats a setting. Add a switch only when both choices are common.
- Keep the top bar and the composer quiet. Configuration belongs in Settings.
- Use the existing theme tokens in `app/globals.css`. Do not add new colors.

## Before you open a pull request

- **For a feature, open an issue first** that describes the use case. A quick answer on whether it fits can save you from building it.
- **Keep it to one change per pull request.** Split unrelated fixes into separate ones.
- **For a bug fix**, give steps on `main`, the OS, architecture and entry point. Add a regression test and report what you actually ran. Redact credentials, paths and session content.
- **Run the checks:** `npm test`, `node_modules/.bin/tsc --noEmit`, and `npm run lint`. Do not run `next build` during development (see [AGENTS.md](./AGENTS.md)).
- **Translate new UI text.** Add each key to [every built-in language package](./docs/i18n.md#adding-or-changing-ui-text) with the same placeholders as in English.
- **Read the relevant topic notes.** [AGENTS.md](./AGENTS.md) maps each area of the code to a note in `docs/agents/`. Read the notes for every file you change.
- **Avoid new runtime dependencies.** If one is needed, say why.

Successful Desktop builds after merges to `main` automatically update the `nightly` prerelease. Pushing a tag alone does not publish. Stable releases require passing CI and a manual Desktop run on `main` (`workflow_dispatch`): `tag` must already point to the head of `main`, and `confirm_sha` must match its full commit SHA. For installer changes, check the [release checklist](./docs/release.md), update the linked guides and report untested platforms. Leave the archived demo untouched.
