# Design principles for Pi Web Desktop

A developer starts a task in pi, checks a change in the browser, then returns to the same project on the desktop. They should be able to tell which machine will run a command, what work is still pending and how to get back to their conversation.

Use these questions when [proposing a feature](./CONTRIBUTING.md#proposing-a-feature) or reviewing a change. The [architecture decisions](./docs/adr/README.md) explain how earlier choices were made.

## Can the user keep working in context?

- Keep the current machine, project and session clear. A remote connection failure must leave local projects available. Never redirect a command to a different machine to recover from a connection error.
- Let a file or diff stay visible while the user switches chats in a project. Keep drafts with their owners. Returning from a preview should restore the original location and keyboard focus.
- Show each fact once, close to the work it describes. Keep persistent preferences in Settings and common actions beside the item they affect. Add a switch only when both choices are common.
- On small screens, give one panel the available space and provide a clear way back. Test with the keyboard open, long paths and translated labels.

**Review exercise.** Start a draft, inspect a diff, switch sessions and return. Check the draft, selected file, scroll position and focus. Repeat with [Home](./components/home/web/DESIGN.zh-CN.md) disabled.

## Who controls the data and the action?

- Show which content will leave the machine before a new model action runs. Draft rewriting sends the text the user asks to revise. Attachments and chat history stay out of that request. Generating a title can send a conversation excerpt to a separately selected model.
- A user can review or undo a rewrite before sending. A late reply must never replace a newer draft or a title the user edited by hand.
- Check project access and file versions on the server before writing. If another process changed a file, retain the user's edits and explain how to resolve the conflict. See [in-place text editing](./docs/adr/0009-in-place-text-editing.md).
- After an interrupted send, recover the session state before offering a retry. A lost response can mean the command already ran. Never repeat a write just because the connection closed.

**Review exercise.** Edit a file externally while a draft is open. Disconnect during a send. Check what survived, what ran and which action the user can safely take next. Use an [isolated profile](./docs/development/getting-started.md) and synthetic data.

## Which layer owns the behavior?

| If the change affects… | Put it here |
| --- | --- |
| A command or tool shared with pi CLI | Use the public pi SDK or a [pi extension](./docs/extensions.md). Preserve session files, prompt semantics and the meaning of `ctx.ui.*` and `extension_ui_request`. |
| Rendering an extension request | Use the web client and compare behavior with pi's TUI. For web cards, follow the existing event protocol in [ADR 0008](./docs/adr/0008-web-plugins.md). |
| A session, a file or a process | Keep application rules in Core, pi SDK access in the runtime, HTTP checks in the server and service ownership in the CLI. Follow the [dependency boundaries](./docs/architecture/boundaries.md). |
| A feature that can be switched off | Use an [optional component](./docs/development/components.md) with declared capabilities. Cancel work and release subscriptions on disable. Keep sessions, the composer, files and settings usable with an empty catalog. |
| A window or platform affordance | Keep native integration in Tauri. The browser and desktop share the workspace and local service. |

**Review exercise.** Disable the component during an active request. Check that a late result cannot affect another project. Start the browser client without launching the desktop app.

## Can people see and operate the change?

- For design work, locate the original Figma file, page and frame. Reuse the existing components and interactions, and link the reviewed frame or prototype. Screenshots document the running product. Keep the editable design in Figma.
- Start with [shared controls](./packages/ui/src/ui/), [theme colors](./apps/web/src/styles/themes.css) and [layout tokens](./apps/web/src/styles/tokens.css). Reserve status colors for their existing meanings. Pair color with text or an icon.
- Check keyboard navigation, visible focus, Escape and focus return. Pressing Enter to confirm an IME composition must leave the draft unsent. Test light, dark and high-contrast themes, right-to-left layout and a narrow viewport.
- Keep typing and cancellation responsive while output streams. Load expensive previews on demand. For changes to startup or session switching, record comparable before and after measurements using the [web performance checks](./docs/web-architecture.md).

**Before review**, include the user task, the affected platforms, a failure or recovery case and the evidence you checked. See the [coding guide](./docs/development/coding.md), [test guide](./tests/ADDING_TESTS.md) and [pull request checklist](./CONTRIBUTING.md#before-you-open-a-pull-request).
