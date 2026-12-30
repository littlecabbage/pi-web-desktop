# Pi Web Desktop

[English](../README.md) | [简体中文](./README.zh-CN.md) | [Русский](./README.ru.md)

Pi Web Desktop は、デスクトップやブラウザーで使える [pi コーディングエージェント](https://github.com/earendil-works/pi) 用のローカルワークスペースです。ターミナルで始めたセッションを再開し、チャットの下書きを残したまま Git の差分を確認したり、テストを実行したりできます。

[littlecabbage/pi-web-desktop](https://github.com/littlecabbage/pi-web-desktop) は [agegr/pi-web](https://github.com/agegr/pi-web) をベースにした独立したオープンソースプロジェクトです。元の [MIT ライセンス表記](../LICENSE)を維持し、バージョン管理とリリースは独自に行っています。不具合の報告や機能の提案は本プロジェクトの [Issues](https://github.com/littlecabbage/pi-web-desktop/issues) にお寄せください。

**最初の正式版 0.26.0 はまだリリースされていません。** [ソースから起動する](#クイックスタート) · [変更履歴](../CHANGELOG.md) · [脆弱性の報告](../SECURITY.md) · [GitHub Releases](https://github.com/littlecabbage/pi-web-desktop/releases)

![Pi Web Desktop のホーム画面に最近のプロジェクト、セッション、ローカルマシンを表示](./screenshot2.png)

## 機能

Apple シリコン搭載の Mac と Windows PC では、スタンドアロンアプリがローカルサービスを起動し、専用の Tauri ウィンドウにワークスペースを表示します。ブラウザーで使う場合は CLI を選んでください。

- **ホーム**：よく使うプロジェクトをピン留めし、カードから最近のセッションを再開できます。全セッションの検索や新しいフォルダーの選択もできます。
- **複数のマシン**：「Settings → Remote machines」で信頼できる Pi Web Desktop サーバーを追加します。サイドバーで接続状態を確認し、新しいタブで開けます。接続先が埋め込みを許可していれば、同じウィンドウでも開けます。セッションは各マシンに残ります。
- **中央のファイルタブ**：デスクトップでは、右側のサイドバーで選んだファイルや Git の差分が中央の「Session」タブの隣に開きます。タブはプロジェクト内で共有でき、「Follow session」を選ぶとセッションごとに分けられます。
- **ドッキング可能なターミナル**：同じフォルダーで複数のシェルを開けます。作業領域の下や右に移動しても、非表示にしても、実行中のコマンドは止まりません。
- **プロンプトの最適化**：入力欄の「Quick rewrite」で表現を簡潔にし、「Deep rewrite」で目的や制約を明確にできます。モデルに渡すのは下書きのテキストだけで、添付ファイルや会話履歴は含みません。メッセージは自動送信されません。
- **セッションタイトル用のモデル**：「Settings → Personalization」でタイトル生成専用のモデルを選べます。「Generate title」をクリックすると、選んだモデルに会話の抜粋が送られます。チャットのモデルは変わりません。

### セッション、ファイル、設定

- **セッションワークスペース**：プロジェクトごとに会話を閲覧、再開、名前変更、エクスポート、削除し、実行状態、コンテキスト使用量、コスト、コンパクション情報を確認できます。
- **2 種類の分岐**：**New session** は以前のメッセージから独立したセッションファイルを作成し、**Edit from here** は現在のセッション内にブランチを作成します。
- **ほかのセッションの参照**：入力欄で `#` を入力して会話を選ぶと、その記録（長さに上限あり）を過去のコンテキストとしてメッセージに含められます。
- **プロジェクトファイルツール**：ファイルの閲覧とアップロード、Git Diff の確認、ソース、Markdown、画像、音声、PDF、DOCX のプレビューに対応し、変更時は自動更新されます。
- **Git worktree**：同じリポジトリのセッションをまとめたまま、サイドバーからチェックアウトを切り替えられます。
- **Web での設定**：Pi Web Desktop を離れずに、Provider のログインと API Key、モデル、モデルテスト、プラグインパッケージ、スキルを管理できます。
- **英語、簡体字中国語、繁体字中国語、韓国語、ロシア語、アラビア語の UI**：初回はブラウザーの言語に従い、「Settings → General → Language」から切り替えられます。

## クイックスタート

**ソースから起動する**には Git、Node.js 22.19.0 以降、npm が必要です。以下の手順で起動するのはブラウザー版で、パッケージ版のデスクトップアプリではありません。

> **更新前に待ち受けアドレスとリバースプロキシを確認してください。** Web 画面と API には**認証機能がありません**。従来のパスワードでアクセスを制限していた場合は、新版の起動前に待ち受けをループバックに限定し、[リモートアクセス](#リモートアクセス)の権限を別途設定してください。モデルプロバイダーと MCP の認証方法は変わりません。

```bash
git clone --branch main https://github.com/littlecabbage/pi-web-desktop.git
cd pi-web-desktop
npm ci
npm run dev
```

ブラウザーで [http://127.0.0.1:30141](http://127.0.0.1:30141) を開き、「Home」からプロジェクトを選ぶか、セッションを再開します。pi で使えるモデルがまだない場合は「Settings → Models」でプロバイダーを設定します。開発サーバーを停止するにはターミナルで `Ctrl+C` を押します。

`main` のビルドを試すには、[GitHub Releases](https://github.com/littlecabbage/pi-web-desktop/releases) の **nightly** をご確認ください。`main` へのマージ後に Desktop のビルドが成功すると、このプレリリースが自動更新されます。**Latest** は変わりません。

- **デスクトップ版**：[Mac 用 DMG](./macos-app.md) または [Windows 用インストーラー](./windows-app.md) のガイドをご覧ください。
- **ブラウザー版**：同じリリースから `pi-web-desktop.tgz` をダウンロードします。Node.js 22.19.0 以降を用意し、ダウンロード先で `npm install -g ./pi-web-desktop.tgz`、`pi-web-desktop` の順に実行してください。

<details>
<summary>デスクトップ版のダウンロードと CLI のインストール（正式リリース後のみ）</summary>

以下のリンクとコマンドは **Latest** が付いた正式版でのみ使えます。タグをプッシュしただけでは公開されません。メンテナーが `main` で [Desktop を手動実行](./release.md)（`workflow_dispatch`）し、`tag` に `main` の先頭を指す既存の `vX.Y.Z` タグ、`confirm_sha` にそのコミットの完全な SHA を入力します。そのコミットの CI に合格することが公開の条件です。

### デスクトップアプリ

| | ダウンロード | 動作環境 |
| --- | --- | --- |
| **Mac · Tauri** | [Apple シリコン · DMG](https://github.com/littlecabbage/pi-web-desktop/releases/latest/download/Pi-Web-Desktop-macos-arm64.dmg) | macOS 13.5 以降 |
| **Windows · Tauri** | [x64 インストーラー](https://github.com/littlecabbage/pi-web-desktop/releases/latest/download/Pi-Web-Desktop-windows-x64-Setup.exe) · [Arm64 インストーラー](https://github.com/littlecabbage/pi-web-desktop/releases/latest/download/Pi-Web-Desktop-windows-arm64-Setup.exe) | Windows 10 または 11 |

- **[Mac](./macos-app.md)**：DMG を開き、`Pi Web Desktop.app` を「アプリケーション」にドラッグします。アプリはアドホック署名のみで、Apple の公証は受けていません。
- **[Windows](./windows-app.md)**：配布元を確認してから、対応する `Setup.exe` を実行し、スタートメニューから Pi Web Desktop（`Pi Web Desktop.exe`）を開きます。インストーラーは未署名のため、SmartScreen の警告が出ることがあります。

### GitHub Releases から CLI をインストール

Node.js 22.19.0 以降で公開済みのファイルをインストールします。npm レジストリへの公開は任意で、手動です。

```bash
npm install -g https://github.com/littlecabbage/pi-web-desktop/releases/latest/download/pi-web-desktop.tgz
pi-web-desktop
```

グローバルにインストールせずに同じバージョンを試すには、`npx` を使います。

```bash
npx https://github.com/littlecabbage/pi-web-desktop/releases/latest/download/pi-web-desktop.tgz
```

ブラウザーが開かない場合は [http://127.0.0.1:30141](http://127.0.0.1:30141) にアクセスしてください。

#### グローバルにインストールした Pi Web Desktop の管理

```bash
pi-web-desktop version          # インストール済みのバージョンを表示
pi-web-desktop status           # 実行中のサーバーを一覧表示
pi-web-desktop stop [--port N]  # 実行中のサーバーを停止
pi-web-desktop open [--port N]  # 実行中のサーバーをブラウザーで開く
pi-web-desktop update --check   # GitHub で新しい正式版を確認
```

更新するには作業を終えてから `pi-web-desktop stop`、`pi-web-desktop update` の順に実行します。アンインストールは `npm uninstall -g @littlecabbage/pi-web-desktop` です。`npm install -g @littlecabbage/pi-web-desktop` は、必要なバージョンが別途 npm に公開された場合にのみ使えます。

</details>

### Pi Web からの移行とロールバック

1. 旧アプリまたはインストーラーを保管します。作業を終え、旧アプリのログイン時の自動起動を無効にして終了します。旧 CLI なら `pi-web stop` を実行します。移行前に pi のデータディレクトリを安全な場所にバックアップしてください。
2. 同じアカウントで `~/.pi/agent`（または `PI_CODING_AGENT_DIR`）を引き続き使えば、セッションのインポートは不要です。複数のサーバープロセスから同じセッションに同時に書き込まないでください。ポートの変更や Tauri への切り替えで、ブラウザーの下書きや設定が引き継がれないことがあります。
3. 新しい CLI はデータディレクトリ内に自身のプロセス情報を個別に記録します。元に戻すには新アプリを終了するか `pi-web-desktop stop` を実行し、以前の設定で旧アプリまたは `pi-web` を起動します。共有の pi データは残してください。

**別のオリジンへのブラウザーデータの移行**

1. 旧アプリにはエクスポート機能がありません。旧サーバーを停止し、**旧アドレスで新版を起動**します。スキーム、ホスト名、ポートは変えず、元のブラウザープロファイルで開いてください。
2. 「Settings → General → Transfer browser data」で JSON をエクスポートします。平文の下書き、マシンの一覧、ホームの表示状態、タイトル用モデルの選択を含むので、安全に保管してください。pi のセッションファイルやログイン情報は含まれません。
3. 移行先のブラウザーまたはデスクトップウィンドウで新アドレスを開き、同じ設定画面からファイルをインポートして再読み込みします。信頼できるファイルだけをインポートしてください。

マシンの一覧はアドレスを基準に統合され、移行先にあるマシンの登録内容、下書き、設定は上書きされません。下書きやマシンの登録数が上限に達した場合は、移行先の該当する一覧に空きを作り、**同じファイル**をもう一度選んでください。上限のために取り込めなかった項目だけが再度インポートの対象になります。

以前のバージョンでインポートが完了扱いになっている場合、どの項目がスキップされたかは記録されていません。再度エクスポートする前に、移行先の内容を確認してください。新しいファイルを使うと、すでに削除した下書きが復元されることがあります。

## 設定

CLI ではコマンドラインオプション、`PI_WEB_DESKTOP_*`、上流との互換性のために残した `PI_WEB_*` の順に優先されます。pi 本体の `PI_CODING_AGENT_DIR` はそのまま使います。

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

例：

```bash
pi-web-desktop -p 8080 --no-open
PI_WEB_DESKTOP_APP_NAME='Work Pi' pi-web-desktop
```

### リモートアクセス

サービスに接続できる人は、このコンピューターでコマンドを実行できます。**インターネットに直接公開しないでください。** デスクトップ版はループバックのみで待ち受けます。CLI でも既定の `127.0.0.1` を維持し、信頼できるユーザーのみに接続を許可してください。

[SSH トンネル](https://man.openbsd.org/ssh.1#L)を使う場合は、サーバーで `pi-web-desktop --no-open --hostname 127.0.0.1 --port 30141` を起動します。クライアントでは `user@server` を実際の SSH 接続先に置き換えて次のコマンドを実行します。

```bash
ssh -N -o ExitOnForwardFailure=yes -L 127.0.0.1:40141:127.0.0.1:30141 user@server
```

トンネルを開いたままクライアントで <http://127.0.0.1:40141> にアクセスします。[Tailscale Serve でアクセスを制限する](./docker.md#from-a-phone-or-another-computer)方法もあります。プロキシが独自のホスト名を転送する場合は、その名前を `PI_WEB_DESKTOP_ALLOWED_HOSTS` に追加してください。この設定で検証するのはホスト名のみです。ユーザーのアクセス権限は別途設定してください。

平文 HTTP ではブラウザーの接続は 6 本までなので、チャット、ターミナル、プレビューを多数開くとリクエストが待たされます。[Serving Pi Web Desktop over HTTP/2](./http2.md) を参照してください。

### Docker

[Docker Compose でローカルビルド](./docker.md)が可能です。GHCR への公開は任意で、手動です。

### HTTP プロキシ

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

## 注意事項

- **pi と共有**：Pi Web Desktop は pi の `~/.pi/agent`（または `PI_CODING_AGENT_DIR`）を使うので、セッション、モデル、設定、プロバイダーの認証情報は両方で同じです。セッションを共有するには、pi と同じ場所（同じマシン、コンテナー、WSL）で Pi Web Desktop を実行してください。
- **ファイルアクセス**：ファイルブラウザーに表示されるのは Pi Web Desktop が知っているプロジェクトフォルダーだけで、ディスク全体ではありません。
- **Git worktree**：[Worktrees in Pi Web Desktop](./worktrees.md) を参照してください。
- **拡張機能の Web カード**：pi 拡張機能はツール呼び出しやコマンドを、チャット内やサイドのタブにカードとして描けます。pi CLI では従来どおり TUI です。2 つの例をインストールして新しいセッションを開くと、何を試せばよいか表示されます：

  ```bash
  pi install npm:@agegr/pi-ask-user
  pi install npm:@agegr/pi-tic-tac-toe
  ```

  `/ask-user-demo` ではエージェントがカードで選択式の質問をし、`/tic-tac-toe` ではエージェントと対戦する盤面が開きます。自作するには [Integration Hooks](./integrations.md#web-cards-for-extension-tools-and-commands) を参照してください。
- **pi プラグイン**：pi CLI 向けのプラグインはそのまま使えます。インストール方法、表示される場所、ターミナルとの違いは [Using pi Plugins in Pi Web Desktop](./extensions.md) を参照してください。
- **連携フック**：Pi Web Desktop を組み込むアプリはセッション行のコンテキストメニューを置き換えられ、サーバー側の pi 拡張機能はセッションのアイドル終了を防げます。[Integration Hooks](./integrations.md) を参照してください。

## 開発

[クイックスタート](#クイックスタート)の手順でソースから起動します。リポジトリのルートで次のチェックを実行できます：

```bash
npm test
node_modules/.bin/tsc --noEmit
npm run lint
```

通常の開発中は `next build` または `npm run build` を実行しないでください。`.next/` に書き込まれ、開発サーバーに影響する可能性があります。ビルドはリリース作業時にのみ実行してください。

新機能に取りかかる前に、[Contributing](../CONTRIBUTING.md) で対象範囲とプルリクエスト前のチェック項目を確認してください。

コントリビューター向けガイド：[Internationalization](./i18n.md) と [Release process](./release.md)。

## リポジトリ構成

```text
app/             Next.js UI と API ルート
components/      React UI コンポーネント
features/        ホーム、複数マシン、ファイルタブなどのデスクトップ機能
hooks/           クライアントの状態と操作に関する hooks
lib/             セッション、エージェント、モデル、ファイル、Git、セキュリティのロジック
public/          静的アセットと PWA ファイル
bin/             npm CLI エントリポイントと起動オプションの解析
desktop/         macOS と Windows のスタンドアロンアプリ（Tauri）
packaging/       ランタイムのパッケージ化と配布の検証
docs/            ユーザーおよびコントリビューター向けの個別ガイド
site/            静的サイト（手動公開）
```

開発メモと `docs/agents/` のトピックノートについては [AGENTS.md](../AGENTS.md) を参照してください。

## ライセンス

[MIT](../LICENSE)
