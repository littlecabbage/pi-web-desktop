# Pi Web Desktop

[English](../README.md) | [简体中文](./README.zh-CN.md) | [Русский](./README.ru.md)

[pi コーディングエージェント](https://github.com/earendil-works/pi) 用のローカルデスクトップ・ブラウザー UI です。pi と設定やセッションファイルを共有します。

[littlecabbage/pi-web-desktop](https://github.com/littlecabbage/pi-web-desktop) は [agegr/pi-web](https://github.com/agegr/pi-web) をベースに独立して開発・リリースするオープンソースプロジェクトです。

![Pi Web Desktop のホーム画面に最近のプロジェクト、セッション、ローカルマシンを表示](./screenshot2.png)

## 機能

- **セッションワークスペース**：プロジェクトごとに会話を閲覧、再開、名前変更、エクスポート、削除し、実行状態、コンテキスト使用量、コスト、コンパクション情報を確認できます。
- **2 種類の分岐**：**New session** は以前のメッセージから独立したセッションファイルを作成し、**Edit from here** は現在のセッション内にブランチを作成します。
- **ほかのセッションの参照**：入力欄で `#` を入力して会話を選ぶと、その記録（長さに上限あり）を過去のコンテキストとしてメッセージに含められます。
- **プロジェクトファイルツール**：ファイルの閲覧とアップロード、Git Diff の確認、ソース、Markdown、画像、音声、PDF、DOCX のプレビューに対応し、変更時は自動更新されます。
- **Git worktree**：同じリポジトリのセッションをまとめたまま、サイドバーからチェックアウトを切り替えられます。
- **Web での設定**：Pi Web Desktop を離れずに、Provider のログインと API Key、モデル、モデルテスト、プラグインパッケージ、スキルを管理できます。
- **英語、簡体字中国語、繁体字中国語、韓国語、ロシア語の UI**：初回はブラウザーの言語に従い、設定 → 一般 → 言語から切り替えられます。

## クイックスタート

**更新前に待ち受けアドレスとリバースプロキシを確認してください。** Web 画面のログイン機能は廃止されました。従来のパスワードでアクセスを制限していた場合は、新版の起動前に待ち受けをループバックに限定し、[リモートアクセス](#リモートアクセス)の権限を別途設定してください。モデルプロバイダーと MCP の認証方法は変わりません。

### デスクトップアプリ

**0.26.0 は未リリースです。** まず [GitHub Releases](https://github.com/littlecabbage/pi-web-desktop/releases) を確認してください。以下のリンクとコマンドは、対象ファイルの正式公開後にのみ利用できます。`main` へのマージはテストとビルドのみ、`v*` タグは下書きの作成のみです。公開は手動です。

| | ダウンロード | 動作環境 |
| --- | --- | --- |
| **Mac · Tauri** | [Apple シリコン](https://github.com/littlecabbage/pi-web-desktop/releases/latest/download/Pi-Web-Desktop-macos-arm64.zip) · [Intel](https://github.com/littlecabbage/pi-web-desktop/releases/latest/download/Pi-Web-Desktop-macos-x64.zip) | macOS 13.5 以降 |
| **Mac · メニューバー（移行用）** | [Apple シリコン](https://github.com/littlecabbage/pi-web-desktop/releases/latest/download/Pi-WB-Menu-macos-arm64.zip) · [Intel](https://github.com/littlecabbage/pi-web-desktop/releases/latest/download/Pi-WB-Menu-macos-x64.zip) | macOS 13.5 以降 |
| **Windows · トレイ** | [x64](https://github.com/littlecabbage/pi-web-desktop/releases/latest/download/Pi-Web-Desktop-windows-x64.zip) · [Arm64](https://github.com/littlecabbage/pi-web-desktop/releases/latest/download/Pi-Web-Desktop-windows-arm64.zip) | Windows 10 または 11 |

- **[Mac](./macos-app.md)**：単独の Tauri ウィンドウを使う場合は `Pi Web Desktop.app` を「アプリケーション」に移動します。ブラウザーで使う移行用の `Pi WB Menu.app` は別のアプリです。
- **[Windows](./windows-app.md)**：書き込み可能なフォルダーにすべて展開し、`Pi Web Desktop.exe` を実行します。システムトレイからブラウザーを開きます。

### GitHub Releases から CLI をインストール

Node.js 22.19.0 以降で公開済みのファイルをインストールします。npm レジストリへの公開は任意で、手動です。

```bash
npm install -g https://github.com/littlecabbage/pi-web-desktop/releases/latest/download/pi-wb-desktop.tgz
pi-wb
```

グローバルにインストールせずに同じバージョンを試すには、`npx` を使います。

```bash
npx https://github.com/littlecabbage/pi-web-desktop/releases/latest/download/pi-wb-desktop.tgz
```

ブラウザーが開かない場合は [http://127.0.0.1:30141](http://127.0.0.1:30141) にアクセスしてください。

#### グローバルにインストールした Pi Web Desktop の管理

```bash
pi-wb version          # インストール済みのバージョンを表示
pi-wb status           # 実行中のサーバーを一覧表示
pi-wb stop [--port N]  # 実行中のサーバーを停止
pi-wb open [--port N]  # 実行中のサーバーをブラウザーで開く
```

更新するには `pi-wb stop` を実行し、上記のインストールを繰り返します。削除は `npm uninstall -g @littlecabbage/pi-wb-desktop` です。旧版からの移行前にタスクを終了し、旧アプリを終了するか `pi-web stop` を実行します。pi のデータは共有されます。同じセッションを同時に編集しないでください。元に戻すには新版を終了し、残しておいた旧版を起動します。

ブラウザーのデータを別のオリジンに移す場合、旧アプリにはエクスポート機能がありません。旧サーバーを停止し、元のブラウザープロファイルで旧アドレス（同じスキーム、ホスト、ポート）に新版を開き、Settings → General → Transfer browser data でエクスポートします。その後、新しいアドレスの同じ画面でインポートします。

## 設定

コマンドラインオプションが最優先です。`PI_WB_*` を優先し、未設定の場合は従来の `PI_WEB_*` を使います。

| オプションまたは環境変数 | 用途 | デフォルト |
| --- | --- | --- |
| `--help`、`-h` | 起動オプションを表示して終了 | — |
| `--port <port>`、`-p <port>`、または `PORT` | サーバーポート | `30141` |
| `--hostname <host>`、`-H <host>`、または `PI_WB_HOSTNAME` | バインドするホスト名 | `127.0.0.1` |
| `--no-open` または `PI_WB_NO_OPEN=1` | ブラウザーを自動的に開かない | 自動的に開く |
| `PI_WB_APP_NAME` | インストールした PWA の名前 | `Pi Web Desktop` |
| `PI_WB_SKIP_VERSION_CHECK=1` | Pi Web Desktop の更新チェックを無効化 | 未設定 |
| `PI_WB_ALLOWED_HOSTS` | Pi Web Desktop が受け付けるほかのホスト名（リバースプロキシのものなど）、カンマ区切り | 未設定 |
| `PI_WB_FRAME_ANCESTORS` | Pi Web Desktop を iframe に埋め込めるオリジン、カンマ区切り | 同一オリジンのみ |
| `PI_WB_WORKTREE_BASE_SUFFIX` | 新しい worktree を作成するフォルダ名の末尾 | `-worktrees` |
| `PI_WB_IDLE_TIMEOUT_MS` | アイドル状態のセッションを閉じるまでのミリ秒。`0` で閉じない | `600000`（10 分） |
| `PI_WB_SHUTDOWN_DEADLINE_MS` | 拡張機能が `session_shutdown` を処理できるミリ秒 | `5000`（5 秒） |
| `PI_CODEMODE_MAX_WORKERS` | すべてのセッションで同時に実行できる codemode スクリプト数。各スクリプトは最大 256 MB | `8` |

例：

```bash
pi-wb -p 8080 --no-open
PI_WB_APP_NAME='Work Pi' pi-wb
```

### リモートアクセス

サービスに接続できる人は、このコンピューターでコマンドを実行できます。**インターネットに直接公開しないでください。** デスクトップ版はループバックのみで待ち受けます。CLI でも既定の `127.0.0.1` を維持し、信頼できるユーザーのみに接続を許可してください。

[SSH トンネル](https://man.openbsd.org/ssh.1#L)を使う場合は、サーバーで `pi-wb --no-open --hostname 127.0.0.1 --port 30141` を起動します。クライアントでは `user@server` を実際の SSH 接続先に置き換えて次のコマンドを実行します。

```bash
ssh -N -o ExitOnForwardFailure=yes -L 127.0.0.1:40141:127.0.0.1:30141 user@server
```

トンネルを開いたままクライアントで <http://127.0.0.1:40141> にアクセスします。[Tailscale Serve でアクセスを制限する](./docker.md#from-a-phone-or-another-computer)方法もあります。プロキシが独自のホスト名を転送する場合は、その名前を `PI_WB_ALLOWED_HOSTS` に追加してください。この設定で検証するのはホスト名のみです。ユーザーのアクセス権限は別途設定してください。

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
pi-wb
```

Windows PowerShell：

```powershell
$env:HTTP_PROXY = "http://127.0.0.1:7890"
$env:HTTPS_PROXY = "http://127.0.0.1:7890"
$env:NO_PROXY = "localhost,127.0.0.1"
pi-wb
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

```bash
git clone --branch main https://github.com/littlecabbage/pi-web-desktop.git
cd pi-web-desktop
npm ci
npm run dev
```

開発サーバーは [http://127.0.0.1:30141](http://127.0.0.1:30141) で動作します。一般的なチェックは次のコマンドで実行します：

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
hooks/           クライアントの状態と操作に関する hooks
lib/             セッション、エージェント、モデル、ファイル、Git、セキュリティのロジック
public/          静的アセットと PWA ファイル
bin/             npm CLI エントリポイントと起動オプションの解析
desktop/         macOS の独立ウィンドウ（Tauri）
packaging/       macOS メニューバーと Windows トレイ
docs/            ユーザーおよびコントリビューター向けの個別ガイド
site/            静的サイト（手動公開）
```

開発メモと `docs/agents/` のトピックノートについては [AGENTS.md](../AGENTS.md) を参照してください。

## ライセンス

[MIT](../LICENSE)
