# Pi Web Desktop

[English](../README.md) | [简体中文](./README.zh-CN.md) | [Русский](./README.ru.md)

[pi coding agent](https://github.com/earendil-works/pi) の CLI で始めたセッションを、デスクトップアプリやブラウザーで再開できます。会話の横で Git の差分を確認し、ファイルを編集して、画面内のターミナルでテストを実行できます。

**[最新の正式版をダウンロード](https://github.com/littlecabbage/pi-web-desktop/releases/latest)** · [クイックスタート](#クイックスタート) · [リモートアクセス](#リモートアクセス) · [ソースから起動](#開発) · [ドキュメント](./README.md)

![Pi Web Desktop のホーム画面に最近のプロジェクト、セッション、ローカルマシンを表示](./screenshot2.png)

*ホーム画面のプロジェクトとセッションはサンプルです。*

## クイックスタート

専用ウィンドウで使う場合はデスクトップ版を、ブラウザーで使う場合は CLI を選びます。開発する場合は[ソースから起動](#開発)してください。

### デスクトップアプリ

| | ダウンロード | 動作環境 |
| --- | --- | --- |
| **Mac · Tauri** | [Apple シリコン · DMG](https://github.com/littlecabbage/pi-web-desktop/releases/latest/download/Pi-Web-Desktop-macos-arm64.dmg) | macOS 13.5 以降 |
| **Windows · Tauri** | [x64 インストーラー](https://github.com/littlecabbage/pi-web-desktop/releases/latest/download/Pi-Web-Desktop-windows-x64-Setup.exe) · [Arm64 インストーラー](https://github.com/littlecabbage/pi-web-desktop/releases/latest/download/Pi-Web-Desktop-windows-arm64-Setup.exe) | Windows 10 または 11 |

デスクトップ版は Node.js を同梱し、ローカルサービスを起動します。[Mac 版](./macos-app.md)はアドホック署名のみで、Apple の公証は受けていません。Windows のインストーラーには管理者の承認が必要です。未署名のため SmartScreen の警告が出る場合があります。ポータブル ZIP と更新方法は [Windows ガイド](./windows-app.md)をご覧ください。

### ブラウザー版（Linux、macOS、Windows）

> **待ち受けは `127.0.0.1` に限定してください。** Web 画面と API には認証機能がありません。接続できる人はファイルを読み、コマンドを実行できます。旧パスワードを使っていた場合は、起動前に[アクセスを制限](#リモートアクセス)してください。

Node.js 22.19.0 以降と npm を用意し、GitHub Releases から安定版の CLI をインストールして起動します。

```bash
npm install -g https://github.com/littlecabbage/pi-web-desktop/releases/latest/download/pi-web-desktop.tgz
pi-web-desktop
```

<details>
<summary>一時的な起動、状態の確認、更新、アンインストール</summary>

グローバルにインストールせずに同じバージョンを試すには、`npx` を使います。

```bash
npx https://github.com/littlecabbage/pi-web-desktop/releases/latest/download/pi-web-desktop.tgz
```

**グローバルにインストールした Pi Web Desktop の管理**

```bash
pi-web-desktop version          # インストール済みのバージョンを表示
pi-web-desktop status           # 実行中のサーバーを一覧表示
pi-web-desktop stop             # 実行中のサーバーを停止
pi-web-desktop open             # 実行中のサーバーをブラウザーで開く
pi-web-desktop update --check   # GitHub で新しい正式版を確認
```

更新するには作業を終えてから `pi-web-desktop stop`、`pi-web-desktop update` の順に実行します。アンインストールは `npm uninstall -g @littlecabbage/pi-web-desktop` です。`npm install -g @littlecabbage/pi-web-desktop` は、必要なバージョンが別途 npm に公開された場合にのみ使えます。

</details>

## セッションを再開して変更を確認する

1. **プロジェクトを開く。** ブラウザー版は <http://127.0.0.1:30141> を開きます。フォルダーを選ぶか、既存のセッションを再開します。pi を初めて使う場合は「設定 → モデル」でプロバイダーに接続します。
2. **作業場所を確認する。** [Git ワークツリー](./worktrees.md)でブランチごとに作業を分けられます。会話の横にファイルや差分を表示できます。同じプロジェクト内で会話を切り替えてもファイルのタブは残ります。
3. **結果を検証する。** [ターミナル](./terminal.md)を下または右に配置してテストを実行します。パネルを隠してもコマンドは実行を続けます。

CLI のセッションを使うには、pi と同じ環境とユーザーでサービスを起動します。WSL の場合は同じ WSL 環境で起動してください。セッション、モデル設定、認証情報の保存先は共通の `~/.pi/agent` または `PI_CODING_AGENT_DIR` です。同じセッションに複数のサービスから同時に書き込まないでください。

<details>
<summary>会話の分岐、ほかのセッションの参照、表示言語の変更</summary>

- 以前のメッセージで **New session** を選ぶと独立したセッションファイルが作成されます。**Edit from here** では現在のセッション内に分岐ができます。
- 入力欄で `#` を入力してセッションを選ぶと、その会話の一部をメッセージに含められます。
- 初回はブラウザーの言語が使われます。**Settings → General → Language** で[表示言語](./i18n.md#current-languages)を変更できます。

</details>

### 必要に応じて有効にできる機能

[オプションのコンポーネント](./development/components.md)をすべて無効にしても、ローカルでの会話、ファイル編集、ターミナル、設定は利用できます。

- **ナビゲーション。** ホームには最大 4 件のプロジェクトを表示できます。よく使うプロジェクトを固定したり、接続先を切り替えたり、以前のやり取りをプレビューしたりできます。セッションは各マシンに残ります。
- **Git 履歴。** 現在のプロジェクトのコミットグラフを確認できます。グラフを無効にしてもファイルの差分は表示できます。
- **モデルを使う操作。** 2 種類の書き換えでモデルに渡すのは下書きの本文だけです。内容を確認してから送信できます。タイトル生成では別のモデルに会話の抜粋を渡せます。チャットのモデルは変わりません。

[pi 拡張機能](./extensions.md)は CLI と設定を共有します。ツールやコマンドの表示には [Web カード](./integrations.md#web-cards-for-extension-tools-and-commands)を利用できます。

## リモートアクセス

プロジェクトがあるマシンでサービスを起動します。待ち受けはループバックに限定し、SSH または Tailscale でアクセスを制限します。ポートをインターネットに直接公開しないでください。

[SSH トンネル](https://man.openbsd.org/ssh.1#L)を使う場合は、サーバーで `pi-web-desktop --no-open --hostname 127.0.0.1 --port 30141` を起動します。クライアントでは `user@server` を実際の SSH 接続先に置き換えて次のコマンドを実行します。

```bash
ssh -N -o ExitOnForwardFailure=yes -L 127.0.0.1:40141:127.0.0.1:30141 user@server
```

トンネルを開いたままクライアントで <http://127.0.0.1:40141> にアクセスします。[Tailscale Serve でアクセスを制限する](./http2.md#tailscale-serve)方法もあります。プロキシが独自のホスト名を転送する場合は、その名前を `PI_WEB_DESKTOP_ALLOWED_HOSTS` に追加してください。この設定で検証するのはホスト名のみです。ユーザーのアクセス権限は別途設定してください。

アクセスを制限したうえで **Settings → Remote machines** にサーバーの URL を追加すると、サイドバーから開けます。

## Pi Web からの移行とロールバック

1. 旧アプリまたはインストーラーを保管します。作業を終え、旧アプリのログイン時の自動起動を無効にして終了します。旧 CLI なら `pi-web stop` を実行します。移行前に pi のデータディレクトリを安全な場所にバックアップしてください。
2. 同じアカウントで `~/.pi/agent`（または `PI_CODING_AGENT_DIR`）を引き続き使えば、セッションのインポートは不要です。複数のサーバープロセスから同じセッションに同時に書き込まないでください。ポートの変更や Tauri への切り替えで、ブラウザーの下書きや設定が引き継がれないことがあります。
3. 新しい CLI はデータディレクトリ内に自身のプロセス情報を個別に記録します。元に戻すには新アプリを終了するか `pi-web-desktop stop` を実行し、以前の設定で旧アプリまたは `pi-web` を起動します。共有の pi データは残してください。

<details>
<summary>別のオリジンへのブラウザーデータの移行</summary>

1. 旧アプリにはエクスポート機能がありません。旧サーバーを停止し、**旧アドレスで新版を起動**します。スキーム、ホスト名、ポートは変えず、元のブラウザープロファイルで開いてください。
2. 「Settings → General → Transfer browser data」で JSON をエクスポートします。平文の下書き、マシンの一覧、ホームの表示状態、タイトル用モデルの選択を含むので、安全に保管してください。pi のセッションファイルやログイン情報は含まれません。
3. 移行先のブラウザーまたはデスクトップウィンドウで新アドレスを開き、同じ設定画面からファイルをインポートして再読み込みします。信頼できるファイルだけをインポートしてください。

マシンの一覧はアドレスを基準に統合され、移行先にあるマシンの登録内容、下書き、設定は上書きされません。下書きやマシンの登録数が上限に達した場合は、移行先の該当する一覧に空きを作り、**同じファイル**をもう一度選んでください。上限のために取り込めなかった項目だけが再度インポートの対象になります。

以前のバージョンでインポートが完了扱いになっている場合、どの項目がスキップされたかは記録されていません。再度エクスポートする前に、移行先の内容を確認してください。新しいファイルを使うと、すでに削除した下書きが復元されることがあります。

</details>

## 設定

CLI ではコマンドラインオプション、`PI_WEB_DESKTOP_*`、上流との互換性のために残した `PI_WEB_*` の順に優先されます。pi 本体の `PI_CODING_AGENT_DIR` はそのまま使います。

<details>
<summary>起動オプション、環境変数、設定例</summary>

**待ち受けアドレス**：CLI が旧変数 `PI_WEB_HOSTNAME` から引き継ぐのはループバックアドレスだけです。`0.0.0.0` など、それ以外の値の場合は警告を表示し、`127.0.0.1` に戻ります。ループバック以外で待ち受けるには `PI_WEB_DESKTOP_HOSTNAME` または `--hostname`（`-H`）で明示的に指定する必要があります。どちらでも Web 認証は有効になりません。[リモートアクセス](#リモートアクセス)を参照してください。

| オプションまたは環境変数 | 用途 | デフォルト |
| --- | --- | --- |
| `--help`、`-h` | 起動オプションを表示して終了 | — |
| `--port <port>`、`-p <port>`、`PI_WEB_DESKTOP_PORT` または `PORT` | サーバーポート | `30141` |
| `--hostname <host>`、`-H <host>`、または `PI_WEB_DESKTOP_HOSTNAME` | バインドするホスト名 | `127.0.0.1` |
| `--no-open` または `PI_WEB_DESKTOP_NO_OPEN=1` | ブラウザーを自動的に開かない | 自動的に開く |
| `PI_WEB_DESKTOP_APP_NAME` | インストールした PWA の名前 | `Pi Web Desktop` |
| `PI_WEB_DESKTOP_SKIP_VERSION_CHECK=1` | Pi Web Desktop の更新チェックを無効化 | 未設定 |
| `PI_WEB_DESKTOP_ALLOWED_HOSTS` | Pi Web Desktop が受け付けるほかのホスト名（リバースプロキシのものなど）、カンマ区切り | 未設定 |
| `PI_WEB_DESKTOP_FRAME_ANCESTORS` | Pi Web Desktop を iframe に埋め込めるオリジン、カンマ区切り | 同一オリジンのみ |
| `PI_WEB_DESKTOP_WORKTREE_BASE_SUFFIX` | 新しい worktree を作成するフォルダ名の末尾 | `-worktrees` |
| `PI_WEB_DESKTOP_IDLE_TIMEOUT_MS` | アイドル状態のセッションを閉じるまでのミリ秒。`0` で閉じない | `600000`（10 分） |
| `PI_WEB_DESKTOP_SHUTDOWN_DEADLINE_MS` | 拡張機能が `session_shutdown` を処理できるミリ秒 | `5000`（5 秒） |
| `PI_CODEMODE_MAX_WORKERS` | すべてのセッションで同時に実行できる codemode スクリプト数。各スクリプトは最大 256 MB | `8` |

```bash
pi-web-desktop -p 8080 --no-open
PI_WEB_DESKTOP_APP_NAME='Work Pi' pi-web-desktop
```

</details>

<details>
<summary>モデルへのリクエスト用のプロキシ</summary>

モデルへのリクエストは `HTTP_PROXY`、`HTTPS_PROXY`、`NO_PROXY` のプロキシを経由します。

macOS または Linux：

```bash
HTTP_PROXY=http://127.0.0.1:7890 \
HTTPS_PROXY=http://127.0.0.1:7890 \
NO_PROXY=localhost,127.0.0.1 \
pi-web-desktop
```

Windows PowerShell：

```powershell
$env:HTTP_PROXY = "http://127.0.0.1:7890"
$env:HTTPS_PROXY = "http://127.0.0.1:7890"
$env:NO_PROXY = "localhost,127.0.0.1"
pi-web-desktop
```

</details>

## 開発

Git、Node.js 22.19.0 以降、npm が必要です。次のコマンドで React の画面と Node サービスを起動します。

```bash
git clone --branch dev-refactor https://github.com/littlecabbage/pi-web-desktop.git
cd pi-web-desktop
npm ci
npm run dev
```

<http://127.0.0.1:30141> を開きます。`Ctrl+C` で開発サーバーを停止し、`npm run build`、`npm start` の順で本番ビルドを確認できます。

| 役割 | ディレクトリ |
| --- | --- |
| React ワークスペースとネイティブウィンドウ | `apps/web/` · `apps/desktop/` |
| CLI、HTTP、イベントストリーム | `apps/cli/` · `apps/server/` |
| アプリケーションロジックと pi SDK 連携 | `core/` · `runtime/pi/` |
| 共有ライブラリとオプション機能 | `packages/` · `components/` |
| テストと配布 | `tests/` · `packaging/` |

PR を出す前に[設計原則](../design-princlple.md)と[貢献ガイド](../CONTRIBUTING.md)を読み、必要に応じて[コミット前チェック](../CONTRIBUTING.md#pre-commit-checks)を設定してください。`npm run typecheck`、`npm run lint`、`npm test` を実行します。

[ドキュメント一覧](./README.md) · [開発ガイド](./development/getting-started.md) · [アーキテクチャ](./architecture/overview.md) · [テスト](../tests/README.md) · [国際化](./i18n.md) · [リリース手順](./release.md)

<details>
<summary>メンテナー向けの正式版リリース手順</summary>

`dev-refactor` の Desktop ビルドが成功すると [nightly 版](https://github.com/littlecabbage/pi-web-desktop/releases/tag/nightly)が更新されます。

タグをプッシュしただけでは公開されません。メンテナーが `dev-refactor` で [Desktop を手動実行](./release.md)（`workflow_dispatch`）し、`tag` に `dev-refactor` の先頭を指す既存の `vX.Y.Z` タグ、`confirm_sha` にそのコミットの完全な SHA を入力します。そのコミットの CI に合格することが公開の条件です。

検証済みのパッケージを npm に公開するには、`main` で **Publish** を別途手動実行します。

</details>

[変更履歴](../CHANGELOG.md) · [脆弱性の報告](../SECURITY.md) · [不具合の報告・機能の提案](https://github.com/littlecabbage/pi-web-desktop/issues) · [GitHub Releases](https://github.com/littlecabbage/pi-web-desktop/releases)

## ライセンス

[Pi Web Desktop](https://github.com/littlecabbage/pi-web-desktop) は [agegr/pi-web](https://github.com/agegr/pi-web) をもとに独自に開発、リリースしており、元の [MIT ライセンス表記](../LICENSE)を維持しています。
