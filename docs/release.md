# Pi Web releases

## Automatic GitHub Releases

Merging a PR into `dev-zengzihui` starts [Desktop](https://github.com/littlecabbage/pi-web/actions/workflows/desktop.yml), including for documentation changes. A direct branch push or a PR closed without merging does not publish a release. Platform checks on open PRs and manual platform runs only build artifacts.

1. On a push to `dev-zengzihui`, the read-only source job looks up merged PRs associated with the pushed commit. Only a match on the exact merge SHA, base repository and branch enables the build. The package job checks out that SHA, builds the web app once on Linux with Node.js 24 and runs `npm pack`.
2. The macOS and Windows jobs use the same `pi-web.tgz` and packaging files. Each builds arm64 and x64. The same macOS runner cross-compiles the Tauri launcher for each ZIP and verifies both extracted bundles. It runs Rust tests and a payload smoke test on the native architecture. The Windows runner starts the x64 app and checks its behavior.
3. After both jobs pass, the release job uploads all seven files to a draft and publishes it. Only this job has `contents: write`. It uses the built-in `GITHUB_TOKEN`. The tag it creates does not start the separate npm and GHCR workflow. No npm account or extra token is needed for a merge release.

Find the [latest release](https://github.com/littlecabbage/pi-web/releases/latest) or use the stable links in the [README](../README.md). Each release contains `pi-web.tgz`, `Pi-Web-macos-arm64.zip`, `Pi-Web-macos-x64.zip`, `Pi-Web-Desktop-macos-arm64.zip`, `Pi-Web-Desktop-macos-x64.zip`, `Pi-Web-windows-arm64.zip` and `Pi-Web-windows-x64.zip`.

```bash
npm install -g https://github.com/littlecabbage/pi-web/releases/latest/download/pi-web.tgz
pi-web version
```

### Version and ordering

The build keeps the major and minor numbers in `package.json` and sets the patch number to `git rev-list --first-parent --count HEAD` at the merge commit. For example, a source version of `0.25.0` and a count of `1579` give the tag `v0.25.1579`. The package and both launchers use that same numeric version. The workflow changes the manifests only on the runner. Keep the branch history intact and reserve these tags for automation.

Builds run concurrently. Publication uses a [queue](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#jobsjob_idconcurrency) so a slower, older build can still publish without replacing a newer **Latest** release. A tag that already points at a different commit stops publication.

### Check a run or recover a failed upload

```bash
gh run list --workflow desktop.yml --limit 5
gh release view --json tagName,targetCommitish,isDraft,assets --jq '{tagName,targetCommitish,isDraft,files:[.assets[].name]}'
```

If a runner or upload fails, rerun the failed jobs in the same run with `gh run rerun <run-id> --failed`. A retry can resume a draft for that commit. It leaves an already published release alone. If artifacts have expired, rerun all jobs instead. For a code fix, merge another PR.

The **Artifacts** section also contains `pi-web-npm` and a separate download per platform and architecture. Extract the artifact ZIP to get the actual file. The `desktop-sources` artifact supplies build inputs and stays in Actions.

## Optional manual version tags

The rest of this checklist applies only to an explicit version tag pushed by a maintainer. Skip it for merged PRs. A manual tag must match the version in the committed manifests. Choose an unused version higher than the last published build before promoting it to **Latest**.

Pushing a version tag to this fork builds the following releases.

- npm package: `@littlecabbage/pi-web`, published by GitHub Actions (`.github/workflows/publish.yml`) when a `v*` tag is pushed
- Docker image: `ghcr.io/littlecabbage/pi-web`, tagged `<version>`, `<major>.<minor>` and `latest`, published by the same workflow on the same tag (see [docker.md](./docker.md))
- macOS app: `Pi-Web-macos-arm64.zip` and `Pi-Web-macos-x64.zip`, built by `.github/workflows/macos-app.yml` on the same tag and attached to the GitHub Release (see [packaging/macos/build-app.sh](../packaging/macos/build-app.sh))
- [Standalone macOS app](../desktop/README.md): `Pi-Web-Desktop-macos-arm64.zip` and `Pi-Web-Desktop-macos-x64.zip` (Tauri, ad-hoc signed)
- Windows app: `Pi-Web-windows-x64.zip` and `Pi-Web-windows-arm64.zip`, built and started once by `.github/workflows/windows-app.yml` on the same tag and attached to the GitHub Release (see [packaging/windows/build-app.sh](../packaging/windows/build-app.sh))
- GitHub Release draft with the six desktop ZIPs and `pi-web.tgz` in `littlecabbage/pi-web`

Use this checklist from a clean `dev-zengzihui` checkout.

## 0. One-time Setup: npm Trusted Publishing

First verify that your npm account controls the `@littlecabbage` user or organization scope. The GitHub account alone does not grant access. If the scope differs, update the npm name in both manifests, the native launcher paths, the install commands and the site before building. Keep the GitHub repository URLs pointed at `littlecabbage/pi-web`.

For a new package, enable 2FA and [publish the first version](https://docs.npmjs.com/creating-and-publishing-scoped-public-packages/) once. Download `pi-web-npm` from a successful **Desktop** run for the reviewed merge commit. From a clean directory containing just its extracted `.tgz`, inspect the file list, package name, version and repository before publishing.

```bash
npm login --registry=https://registry.npmjs.org/
npm whoami --registry=https://registry.npmjs.org/
tar -xOzf ./*.tgz package/package.json
npm publish ./*.tgz --access public --dry-run
npm publish ./*.tgz --access public
```

Use a **new** version for the first tag after this manual publication. Check the version inside the tarball first, since a merge build has its own patch number. The tag workflow uses [Trusted Publishing](https://docs.npmjs.com/trusted-publishers/) via OIDC. It needs no npm token in GitHub.

On npmjs.com, open `@littlecabbage/pi-web` → Settings → Trusted Publisher → GitHub Actions and enter:

- Organization or user: `littlecabbage`
- Repository: `pi-web`
- Workflow filename: `publish.yml`
- Environment: leave empty
- Permissions: `npm publish` only. The workflow publishes directly; `npm stage publish` (a staged version that waits for a maintainer's 2FA approval) is not used.

Keep the workflow filename and `package.json` repository URL in sync with this configuration. Restrict who can push release tags in the GitHub repository settings.

## 1. Preflight

```bash
git fetch origin
git status --short --branch
git log --oneline --decorate -5
git rev-list --left-right --count dev-zengzihui...origin/dev-zengzihui
gh auth status
node -e "const p=require('./package.json'); console.log(p.version)"
gh run list --workflow desktop.yml --limit 5
```

Expected:

- `git status` is clean: `npm version` refuses a dirty tree.
- `dev-zengzihui` and `origin/dev-zengzihui` are aligned (`0	0`), and every commit meant for this release is on `origin/dev-zengzihui`. Check the CI results on the merged PR and the Desktop run for that merge.
- GitHub is authenticated as an account that can push and create releases.
- The release workflow builds and publishes. Run the checks separately for any changes made outside a PR.

Nothing is built locally, so a running dev server on 30141 is safe, and a local `.next/server/route-cache/` cannot leak into the package: CI builds from a fresh checkout.

Before bumping, confirm the next version is free (replace `<version>`):

```bash
npm view @littlecabbage/pi-web@<version> version --registry https://registry.npmjs.org/   # expect E404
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

## 3. Push: CI Publishes to npm and GHCR

```bash
git push origin dev-zengzihui "v$(node -p 'require("./package.json").version')"
```

Push only the intended tag. Other local tags may belong to the upstream repository.

The tag starts the Release workflow (`publish.yml`). Its `check-tag` job fails the run at once if the tag is not `v` + the `package.json` version; after it, two jobs run side by side:

- `npm` runs `npm ci`, `npm run build` and `npm publish --access public`. It takes about three minutes.
- `container` builds `linux/amd64` and `linux/arm64` images and pushes them to GHCR. The arm64 half runs under QEMU: the v0.14.1 build took 33 minutes of its 45-minute timeout.

The same tag starts Desktop (`desktop.yml`). It builds the package and both apps, checks the Windows x64 app on the runner and attaches all seven files to a draft. Publish that draft in step 5.

Follow them:

```bash
gh run list --workflow publish.yml --limit 1
gh run list --workflow desktop.yml --limit 1
gh run watch <run-id> --exit-status
```

Notes:

- `gh run watch` can return a non-zero exit while the run is still going (it did on the long container build). Check `gh run view <run-id>` before treating it as a failure.

- A newly published version may take a few minutes to show up. `npm view @littlecabbage/pi-web@<version> version` can return E404 and `npm view @littlecabbage/pi-web version` can show the previous version even though the workflow log printed `+ @littlecabbage/pi-web@<version>`. This is registry propagation, not a failed publish: do not re-run the workflow. Poll the registry until the version appears:

```bash
curl -s https://registry.npmjs.org/@littlecabbage%2Fpi-web/<version> | head -c 80   # JSON once it exists, "version not found" before
npm view @littlecabbage/pi-web dist-tags --registry https://registry.npmjs.org/
npm view @littlecabbage/pi-web versions --json --registry https://registry.npmjs.org/
```

- The package carries a provenance statement linking it to the workflow run; the npm page shows it.

If the workflow fails before `npm publish` succeeds, the version is still free:

- A passing cause (npm or GitHub outage): `gh run rerun <run-id>`.
- A code or config fix: land it on `dev-zengzihui`, then move the tag to the fixed commit and push it again. This is safe only while npm does not have the version (check with the `curl` above):

```bash
git tag -d v<version>
git push origin :refs/tags/v<version>
git tag -a v<version> -m "Release v<version>"
git push origin dev-zengzihui "v$(node -p 'require("./package.json").version')"
```

- An `ENEEDAUTH` or 404 on `npm publish` means the Trusted Publisher entry (step 0) does not match this repository and `publish.yml`.

If the `container` job fails after npm has the version, the tag can no longer move. A passing cause: `gh run rerun <run-id> --failed`, which reruns that job only; image tags are overwritten, so a partial push does no harm. A rerun builds the tagged commit again, so a fix to the Dockerfile or the workflow reaches GHCR only with the next release.

Retry failed Desktop jobs with `gh run rerun <run-id> --failed`. This replaces attachments on a draft only. A fix to `packaging/` reaches the apps with the next release.

### Pushed the tag too early

If the tag went out before the release was ready (a commit still missing, say), cancel the Release run before `npm publish` runs, and the Desktop run with it:

```bash
gh run cancel <run-id>                                                        # Release and Desktop
curl -s https://registry.npmjs.org/@littlecabbage%2Fpi-web/<version> | head -c 80   # still "version not found"
gh release view v<version> --repo littlecabbage/pi-web --json isDraft,assets         # a draft Desktop may have created
```

Once the fix is on `dev-zengzihui`, release the next patch or follow the unpublished-version instructions above.

## 4. Generate Release Notes from Commits

Use the previous release tag as the base. For the first release, use the commit where this fork diverged from upstream.

```bash
git log --oneline --decorate v<previous>..v<version>
git log --format='%h%x09%s%n%b' v<previous>..v<version>
git diff --stat v<previous>..v<version>
```

Write the release notes from those commits, not from memory. Include both Chinese and English sections. Keep commit hashes or PR numbers next to each item when useful.

- Check commands, flags and setting names against `README.md` and the code before writing them down.
- Thank outside contributors by name: `git log --format='%h %an | %s' v<previous>..v<version>` lists authors, and the previous release's notes show the style.
- Open with the install/upgrade command (`npm install -g @littlecabbage/pi-web@latest`), as earlier releases did.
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

- 发布 npm 包 `@littlecabbage/pi-web@<version>`、镜像 `ghcr.io/littlecabbage/pi-web:<version>`，以及 Mac 和 Windows 桌面应用（见下方 Assets）。

## English

Prepared from commits in `v<previous>..v<version>`.

### Added

- ...

### Fixed

- ...

### Improved

- ...

### Internal

- Published npm package `@littlecabbage/pi-web@<version>`, image `ghcr.io/littlecabbage/pi-web:<version>`, and the Mac and Windows desktop apps (see Assets below).
```

## 5. Create or Update the GitHub Release

Wait for Release and Desktop to succeed. Check that the draft contains all six ZIP files and `pi-web.tgz` before publishing it.

```bash
gh release view v<version> --repo littlecabbage/pi-web --json isDraft,assets -q '{draft: .isDraft, assets: [.assets[].name]}'
```

Then add the notes and publish it:

```bash
gh release edit v<version> \
  --repo littlecabbage/pi-web \
  --draft=false \
  --notes-file "$NOTES"
```

The native updaters and README links follow **Latest**. If a newer merge build has already shipped, add `--latest=false` to the command above.

If the release is published and only the notes need updating:

```bash
gh release edit v<version> \
  --repo littlecabbage/pi-web \
  --notes-file "$NOTES"
```

You can avoid a temporary file by passing notes through stdin:

```bash
gh release edit v<version> --repo littlecabbage/pi-web --notes-file - <<'EOF'
## 中文

...

## English

...
EOF
```

## 6. Final Verification

```bash
gh release view v<version> --repo littlecabbage/pi-web
gh run list --workflow publish.yml --limit 1
npm view @littlecabbage/pi-web@<version> version --registry https://registry.npmjs.org/
npm view @littlecabbage/pi-web dist-tags --registry https://registry.npmjs.org/
git status --short --branch
git log --oneline --decorate -3
git ls-remote --tags origin
```

Check that the image can be pulled without signing in:

```bash
T=$(curl -s "https://ghcr.io/token?scope=repository:littlecabbage/pi-web:pull" | node -p 'JSON.parse(require("fs").readFileSync(0)).token')
for tag in <version> <major>.<minor> latest; do
  printf '%s: ' "$tag"
  curl -s -o /dev/null -w '%{http_code}\n' -H "Authorization: Bearer $T" \
    -H 'Accept: application/vnd.oci.image.index.v1+json' \
    "https://ghcr.io/v2/littlecabbage/pi-web/manifests/$tag"
done
```

Check that the desktop download links, which the README and the home page share, resolve:

```bash
for asset in pi-web.tgz Pi-Web-{macos,windows}-{arm64,x64}.zip Pi-Web-Desktop-macos-{arm64,x64}.zip; do
  printf '%s: ' "$asset"
  curl -s -o /dev/null -w '%{http_code}\n' "https://github.com/littlecabbage/pi-web/releases/latest/download/$asset"
done
```

Expected:

- GitHub Release exists and is not a draft unless intentionally published as one.
- The Release run for `v<version>` succeeded, both its `npm` and `container` jobs.
- The macOS App job for `v<version>` succeeded, and the release lists `Pi-Web-macos-arm64.zip` and `Pi-Web-macos-x64.zip`.
- The Windows App job for `v<version>` succeeded, and the release lists `Pi-Web-windows-x64.zip` and `Pi-Web-windows-arm64.zip`.
- npm exact version resolves and `latest` points at it (allow a few minutes, see step 3).
- Every image tag answers `200`.
- All seven download links redirect to their assets.
- `git ls-remote --tags origin` shows no tag you did not mean to publish.
- `dev-zengzihui` is aligned with `origin/dev-zengzihui`.
- `HEAD` points at the release commit and `v<version>` tag.

The web card examples (`@agegr/pi-ask-user`, `@agegr/pi-tic-tac-toe`) are published separately by upstream. They are outside this release.
