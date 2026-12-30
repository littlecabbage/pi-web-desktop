# Release Checklist

[Release](../.github/workflows/publish.yml) builds Pi Web once on Ubuntu. The [Mac](../packaging/macos/build-app.sh) and [Windows](../packaging/windows/build-app.sh) jobs install native dependencies for their target from the same npm tarball and run in parallel.

| Trigger | Desktop targets | Result |
| --- | --- | --- |
| Push a matching `v*` tag | macOS ARM64 and Windows x64 | Both zips on a GitHub Release, created as a draft if missing |
| Packaging pull request | macOS ARM64 and Windows x64 | Run artifacts |
| Manual run | Selected by `target` | Run artifacts, even on a tag |

### Manual builds

Open **Actions → Release → Run workflow**. Choose `default` for the normal pair, `all` for all four, or one of `macos-arm64`, `macos-x64`, `windows-x64` and `windows-arm64`. Download the corresponding `pi-web-<os>-<arch>` artifact from the run. To build a specific tag from the CLI, select that tag as the ref.

```bash
gh workflow run publish.yml --ref v<version> -f target=macos-x64
gh workflow run publish.yml --ref v<version> -f target=windows-arm64
```

Only a tag push in `agegr/pi-web` publishes `@agegr/pi-web` to npm. For a fork, set `GH_REPO` to the fork's owner and repository before using `gh` and skip npm publishing and registry checks. Use a clean `main` checkout for releases.

## 0. Configure npm Trusted Publishing in the upstream repository

The npm job uses Trusted Publishing (OIDC).

On npmjs.com, open `@agegr/pi-web` → Settings → Trusted Publisher → GitHub Actions and enter:

- Organization or user: `agegr`
- Repository: `pi-web`
- Workflow filename: `publish.yml`
- Environment: leave empty
- Permissions: `npm publish` only. The workflow publishes directly; `npm stage publish` (a staged version that waits for a maintainer's 2FA approval) is not used.

Renaming the workflow file breaks publishing until this entry is updated. Settings → Publishing access is set to "Require two-factor authentication and disallow bypass 2fa tokens": Trusted Publishing is not a token and keeps working, and a manual `npm publish` still works with a 2FA prompt.

## 1. Preflight

```bash
git fetch origin
git status --short --branch
git log --oneline --decorate -5
git rev-list --left-right --count main...origin/main
gh auth status
node -e "const p=require('./package.json'); console.log(p.version)"
gh run list --branch main --workflow ci.yml --limit 1
```

Expected:

- `git status` is clean: `npm version` refuses a dirty tree.
- `main` and `origin/main` are aligned (`0	0`), and every commit meant for this release is on `origin/main`. A commit merged only locally has had no CI run: push `main` first and wait for CI.
- GitHub is authenticated as an account that can push and create releases.
- CI on the commit you are releasing passed. The Release workflow has separate desktop checks. It relies on CI for lint, type checks and the full test suite.

Nothing is built locally, so a running dev server on 30141 is safe, and a local `.next/server/route-cache/` cannot leak into the package: CI builds from a fresh checkout.

Before bumping, confirm the next version is free (replace `<version>`):

```bash
npm view @agegr/pi-web@<version> version --registry https://registry.npmjs.org/   # expect E404
git ls-remote --tags origin v<version>                                            # expect empty
```

## 2. Bump, Commit and Tag

Patch release:

```bash
npm run release
```

The release script runs:

```bash
npm version patch -m "Release v%s"
```

It bumps `package.json` and `package-lock.json`, commits them as `Release v<version>`, and creates the annotated tag `v<version>`. Nothing leaves your machine yet.

For a minor (or major) release, name the bump yourself:

```bash
npm version minor -m "Release v%s"
```

Choosing the bump: look at `git log --oneline v<previous>..HEAD`. A batch of `feat:` commits (new UI, new commands, new settings) is a minor; only fixes and small adjustments is a patch. Decide before pushing, since a published version cannot be reused.

Check the result before pushing:

```bash
git show --stat HEAD
git tag --points-at HEAD
```

## 3. Push the release tag

```bash
git push origin main v<version>
gh run list --workflow publish.yml --event push --limit 1
gh run watch <run-id> --exit-status
```

Push only the intended tag. A checkout may contain tags from other forks. The workflow checks the tag against `package.json` before installing dependencies.

The web job restores npm and Next.js build caches seeded by CI on `main`. It uploads `pi-web.tgz` as `web-package`. The macOS job verifies the app signature after extracting the zip. Windows x64 tests the packaged launcher, update check, LAN access, login and shutdown. Once both jobs pass, the release job attaches both zips in one upload.

The same push to `main` also redeploys the home page and the demo (`site-pages.yml`), since the release commit changes `package.json`.

### Retry a failed release

Use `gh run rerun <run-id> --failed` for transient failures. The upload replaces same-named zips. Keep the release in draft until both assets are present. A rerun uses the tagged commit, so fixes to the workflow or packaging scripts need a new release.

Upstream publishes the same tarball in parallel with the desktop jobs. Never move a tag after publishing to npm. Allow a few minutes for the registry to catch up before retrying an apparent npm failure. Check the job log and registry first.

```bash
npm view @agegr/pi-web@<version> version --registry https://registry.npmjs.org/
npm view @agegr/pi-web dist-tags --registry https://registry.npmjs.org/
```

For `ENEEDAUTH` or a 404 during publication, verify the trusted publisher settings in step 0.

## 4. Generate Release Notes from Commits

Use the previous release tag as the base.

```bash
git log --oneline --decorate v<previous>..v<version>
git log --format='%h%x09%s%n%b' v<previous>..v<version>
git diff --stat v<previous>..v<version>
```

Write the release notes from those commits, not from memory. Include both Chinese and English sections. Keep commit hashes or PR numbers next to each item when useful.

- Check commands, flags and setting names against `README.md` and the code before writing them down.
- Thank outside contributors by name: `git log --format='%h %an | %s' v<previous>..v<version>` lists authors, and the previous release's notes show the style.
- Open with the install/upgrade command (`npm install -g @agegr/pi-web@latest`), as earlier releases did.
- Write the notes to a file outside the repo (for example `NOTES=$(mktemp)`), or pass them through stdin as shown below. A `release-notes.md` in the repo root is an untracked file in the next release's `git status`.

Suggested structure:

```markdown
## 中文

基于 `v<previous>..v<version>` 的提交整理。

### 新增

- ...

### 修复

- ...

### 改进

- ...

### 内部调整

- 发布 macOS ARM64 和 Windows x64 桌面应用，见下方 Assets。

## English

Prepared from commits in `v<previous>..v<version>`.

### Added

- ...

### Fixed

- ...

### Improved

- ...

### Internal

- Published the macOS ARM64 and Windows x64 apps (see Assets below).
```

## 5. Create or Update the GitHub Release

Wait for the Release workflow to succeed. Check that the draft contains `Pi-Web-macos-arm64.zip` and `Pi-Web-windows-x64.zip`.

```bash
gh release view v<version> --json isDraft,assets -q '{draft: .isDraft, assets: [.assets[].name]}'
gh release edit v<version> --draft=false --notes-file "$NOTES"
```

Publishing makes the assets visible under `releases/latest/download`. Manual builds leave existing release assets untouched. Use `gh release edit v<version> --notes-file "$NOTES"` for later edits to the notes.

## 6. Final Verification

```bash
gh release view v<version>
gh run list --workflow publish.yml --event push --limit 1
git status --short --branch
git log --oneline --decorate -3
git ls-remote --tags origin
```

Check that the release is published, both desktop links in the README and on the home page work, the tag points to the release commit and `main` matches `origin/main`. For the upstream release, verify the exact npm version and the `latest` dist-tag using the commands in step 3.

The home page (https://agegr.github.io/pi-web/) links “What's new in `v<version>`” above its title.

## Example Packages

The two web card examples are published to npm from their folders, so a user who installed Pi Web from npm can try them with one `pi install`: `@agegr/pi-ask-user` (`examples/pi-ask-user`) and `@agegr/pi-tic-tac-toe` (`examples/pi-tic-tac-toe`). They are not part of a Pi Web release and have their own versions. Publish one by hand, with npm's 2FA prompt, only when its folder changed since its last version.

```bash
cd examples/pi-ask-user          # or examples/pi-tic-tac-toe
npm view @agegr/pi-ask-user version --registry https://registry.npmjs.org/   # the last published version (E404 before the first)
npm version patch --no-git-tag-version                                         # not for the first publish, which is 0.1.0
npm pack --dry-run                                                             # the files: extension, TUI, first-run hint, web card, README
npm publish
```

Commit the version bump on `main` with the change it publishes. Check it from a scratch agent dir, which leaves your own pi setup alone:

```bash
PI_CODING_AGENT_DIR=$(mktemp -d) pi install npm:@agegr/pi-ask-user
```
