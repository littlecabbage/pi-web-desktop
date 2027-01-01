# Pi Web Desktop

Pi Web Desktop hosts coding-agent sessions for user-selected projects while keeping the web server's runtime concerns separate from project work.

Use the [architecture overview](docs/architecture/overview.md) to find the module responsible for each operation.

## Language

**Host Runtime Environment**:
The environment of the Node service that handles API requests and serves the React workspace. It also hosts Vite during development.
_Avoid_: Project environment, shell environment

**Project Command Environment**:
The environment presented to a command that Pi Web Desktop runs on behalf of a user-selected project.
_Avoid_: Host environment, inherited environment

**Built-in Project Shell**:
A shell entry point owned and operated by Pi Web Desktop for commands associated with a project.
_Avoid_: Extension shell, arbitrary child process

**Desktop Application Component**:
An optional capability declared by a local `component.json`. The workspace and service can start with an empty catalog. A component may contribute UI and declare a server entry through the component SDK.
_Avoid_: pi plugin, pi extension

**Desktop Shell**:
The Tauri application in `apps/desktop/`. It manages the native window and connects to the same Node service as the browser workspace through the CLI.
_Avoid_: Backend, project shell
