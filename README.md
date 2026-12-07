# NIM Studio

**Current app version: `v1.5.0`**.

GitHub PagesのフロントエンドとCloudflare Workerの軽量プロキシで動く、NVIDIA NIM専用チャットクライアントです。フロントエンドに専用バックエンドやビルド工程は不要です。

## 主な機能

- NVIDIA NIMの `GET /v1/models` からモデル一覧を取得。メインのモデル選択欄には、チャット応答まで成功確認したモデルだけを表示
- 未確認モデルは設定画面から1モデルずつ短いテストリクエストで確認。一括テストによる不要なAPI消費を避けます
- Cloudflare Worker経由でNVIDIA Hosted API CatalogのOpenAI互換 `GET /v1/models` と `POST /v1/chat/completions` を利用
- ストリーミング／通常応答の切り替え、生成の中断
- System Prompt、Temperature、Top P、最大トークン、候補数、Penalty、Seed、Stop sequences
- 対応モデルでの Reasoning Effort、Log probabilities
- JSON Object／JSON Schemaによる構造化出力
- Function Calling。ツール定義をJSONで渡し、モデルからの呼び出し要求と引数を表示。実行結果は利用者が入力して返す（コードの自動実行はしない）
- 任意形式の元ファイルをブラウザIndexedDBへ保持し、会話からダウンロード。1ファイル25MB、1メッセージ最大8ファイル
- AIが小さなバイナリ成果物をBase64コードブロックで返した場合、元の拡張子でバイナリ保存
- PDF、DOCX、XLSX/XLS、PPTX、ZIP、テキスト系ファイルのブラウザ内テキスト抽出
- 画像はモデル入力用に圧縮。未対応バイナリも元ファイルを保管し、モデルにはファイル情報のみ通知
- チャット画面で会話ごとのReasoning Effortを変更。モデルの公式仕様に応じて effort enum／reasoning budget／thinking toggle を切り替え
- 必要に応じて利用者向けの「考え方の要点」を回答に追加。APIが別途返す推論サマリーは折りたたみ表示し、非公開の内部推論ログは画面に表示しない
- モデルが対応する場合に画像URL・動画URL・音声URL形式のマルチモーダル入力
- APIが返したときだけUsageやReasoning Summaryを表示。トークン数をローカル推定して実測値のように見せない
- モデル一覧に対応パラメータ情報がある場合はそれを利用。情報がない場合は不明として扱い、APIが任意パラメータを明示的に拒否した場合のみ、そのパラメータを外して再試行
- 会話履歴の保存、削除、JSONエクスポート／インポート、回答再生成
- Markdown表示（見出し、段落、太字・斜体、取り消し線、リスト、タスクリスト、引用、リンク、画像、表、コードブロック）
- コードブロックごとのコピー操作。Markdown内のHTMLは実行せず、リンクURLも許可したスキームに制限
- モデル固有パラメータをJSONで追加指定（例：モデル固有の `chat_template_kwargs`）

## 接続アーキテクチャ

ブラウザからNVIDIA Hosted APIへ直接接続すると、ブラウザのCORS制限で失敗する場合があるため、Cloudflare Workerを経由します。

- フロントエンドの既定API Base URL: `https://nim-studio-proxy.study-eval-demo.workers.dev/v1`
- Workerの上流接続先は `https://integrate.api.nvidia.com` に固定し、`/v1/models` と `/v1/chat/completions` だけを中継します。
- GitHub PagesのOriginとローカル開発用Originだけを許可します。別のドメインで公開する場合は `worker/index.js` の `ALLOWED_ORIGINS` にそのOriginを追加してWorkerを再デプロイしてください。
- NVIDIA APIキーはブラウザからHTTPSでWorkerへ送られ、WorkerからNVIDIAへ転送されます。Workerのコードではキーやリクエスト本文を保存・ログ出力しません。
- APIキー自体は従来どおりブラウザのLocalStorageに保存され、暗号化はされません。共有端末では使用後に削除してください。
- Workerは汎用URLプロキシではなく、上記2つのAPIパスとBearer認証だけを受け付けます。
- IP単位のCloudflare Rate Limitingを適用します。チャットは1分あたり30回、モデル一覧は1分あたり60回です。これはCloudflare拠点単位の緩やかな制限であり、厳密な全世界共通カウンターではありません。
- チャットPOSTの本文は最大8 MiBまでです。
- 元ファイルはブラウザIndexedDBに保存し、NVIDIA APIへ任意バイナリを直接送信しません。抽出テキストと対応画像のみ推論APIへ送信します。添付本体は同じブラウザ内に保存され、JSON会話エクスポートには含まれません。

### Workerの再デプロイ

CloudflareにログインしたWrangler環境で、リポジトリのルートから実行します。

```bash
npx wrangler deploy
```

## 対応APIの範囲

このアプリの既定接続先はCloudflare Worker（`https://nim-studio-proxy.study-eval-demo.workers.dev/v1`）です。Workerの上流APIはNVIDIA Hosted API Catalog（`https://integrate.api.nvidia.com/v1`）で、実装対象は `/v1/models` と `/v1/chat/completions` です。

NVIDIA NIMのコンテナ向けAPIリファレンスには、環境や推論エンジンに応じて `/v1/responses`、`/v1/messages`、`/v1/completions`、トークナイズ関連API、メトリクス・ヘルスチェックなども記載されています。ただし、これらはNIMコンテナ側の機能を含み、NVIDIA Hosted API Catalogで全モデル・全アカウントに共通して利用できると確認できたわけではありません。そのため、Hosted APIで利用可能と確認できていない別エンドポイントを、使える前提でUIに追加していません。

また、画像・動画・音声、Reasoning、Function Calling、各生成パラメータはモデルや提供先によって対応状況が異なります。モデル一覧の情報だけでは判定できない場合があるため、最終的には選択モデルの公式ページ・APIエラーが優先されます。

## デプロイ

1. GitHubリポジトリの **Settings → Pages** を開く
2. **Build and deployment → Source** を **GitHub Actions** にする
3. `main` にpushすると、`.github/workflows/pages.yml` がリポジトリのルートをGitHub Pagesへデプロイ

このリポジトリにはActionsワークフローを設定済みです。ビルドコマンドやSecretsの登録は不要です。GitHub Actionsの実行履歴が緑色のSuccessになればデプロイ完了です。

## APIキー・プライバシー

- APIキー、設定、会話履歴はブラウザのLocalStorageに保存されます。LocalStorageは暗号化されません。APIキーはHTTPSでWorkerへ送られ、WorkerからNVIDIAへ転送されます。Workerはキーを保存・ログ出力しません。
- 同じWebサイト上で実行されるJavaScriptは保存されたAPIキーを読み取れます。共有PCや信頼できない端末では使わないでください。
- チャット本文や添付メディアはNVIDIA APIへ送信されます。送信前に内容・利用条件・料金を確認してください。
- APIキーを削除すると、ブラウザに保存したキーは消えます。会話データは別途削除・エクスポートできます。

## テスト

Node.js 22以降でWorkerのユニットテストを実行できます。

```bash
npm test
```

## ローカルプレビュー

WorkerのCORS設定に合わせ、`file://`で直接開かず、次のHTTPサーバーを実行してください。

```bash
python -m http.server 8000
```

その後 `http://localhost:8000` を開きます。


## 画像ファイルの直接送信（v1.5.0）

PNG/JPEG画像は、NVIDIA NIMの画像入力に対応するモデルで利用できます。小さい画像は従来どおりインライン画像として送信し、一定サイズを超える画像はCloudflare Worker経由でNVCF Asset APIへアップロードし、返されたAsset IDをChat Completionsの `NVCF-INPUT-ASSET-REFERENCES` ヘッダーと、公式形式の `<img src="data:image/jpeg;asset_id,{asset_id}" />` 文字列で渡します。ブラウザーから署名付きS3 URLへ直接接続せず、Workerがアップロードを中継します。

- 直接アップロード対象: PNG/JPEG（1ファイル最大25 MiB）
- アップロード回数制限: 1 IPあたり10回/分
- APIキーにはNVCF Asset APIで必要な `invoke_function` 権限が必要です。
- PDF・Word・Excel・PowerPointなどは従来どおりブラウザー内でテキスト抽出し、抽出できない形式は元ファイルをローカルに保持します。NVCF Asset APIは任意のOfficeファイルをAIが読めるようにする汎用機能ではありません。
- NVCF Assetの利用可否はモデル・エンドポイントの対応形式に依存します。会話に含まれるAsset画像参照が増えすぎると、NVIDIA側ヘッダー上限により送信できない場合があります。


## 数式・Markdown表示（v1.5.0）

- KaTeX 0.19.1によるLaTeX数式の組版表示
- インライン数式: $x^2$ または \(x^2\)
- 別行数式: $$ ... $$ または \[ ... \]
- コードブロック・インラインコード内の数式記号は変換しません。
- 数式レンダラーを読み込めない環境では、元のLaTeX表記をそのまま表示します。
- MarkdownのHTML無効化、リンクスキーム制限、コード内のエスケープ処理は維持しています。
- KaTeXはjsDelivr CDNから読み込みます。CDNへの接続がブロックされている環境では数式の組版表示のみ利用できません。
