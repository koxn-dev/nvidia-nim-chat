# NIM Studio

**Current app version: `v1.0.0`** (displayed in the top bar; update this label when publishing a new version).

GitHub Pagesで動く、NVIDIA NIM向けのブラウザ完結型チャットクライアントです。ビルド工程・アプリ用バックエンドは不要です。

## 主な機能

- `GET /v1/models` からモデル一覧を取得し、モデルを切り替え
- NVIDIA Hosted API CatalogのOpenAI互換 `POST /v1/chat/completions` を利用
- ストリーミング／通常応答の切り替え、生成の中断
- System Prompt、Temperature、Top P、最大トークン、候補数、Penalty、Seed、Stop sequences
- 対応モデルでの Reasoning Effort、Log probabilities
- JSON Object／JSON Schemaによる構造化出力
- Function Calling。ツール定義をJSONで渡し、モデルからの呼び出し要求と引数を表示。実行結果は利用者が入力して返す（コードの自動実行はしない）
- 画像ファイルの添付。モデルが対応する場合に画像URL・動画URL・音声URL形式のマルチモーダル入力
- APIが返したときだけUsageやReasoning Summaryを表示。トークン数をローカル推定して実測値のように見せない
- モデル一覧に対応パラメータ情報がある場合はそれを利用。情報がない場合は不明として扱い、APIが任意パラメータを明示的に拒否した場合のみ、そのパラメータを外して再試行
- 会話履歴の保存、削除、JSONエクスポート／インポート、回答再生成
- モデル固有パラメータをJSONで追加指定（例：モデル固有の `chat_template_kwargs`）

## 対応APIの範囲

このアプリの既定接続先はNVIDIA Hosted API Catalog（`https://integrate.api.nvidia.com/v1`）で、現在の実装対象は `/v1/models` と `/v1/chat/completions` です。

NVIDIA NIMのコンテナ向けAPIリファレンスには、環境や推論エンジンに応じて `/v1/responses`、`/v1/messages`、`/v1/completions`、トークナイズ関連API、メトリクス・ヘルスチェックなども記載されています。ただし、これらはNIMコンテナ側の機能を含み、NVIDIA Hosted API Catalogで全モデル・全アカウントに共通して利用できると確認できたわけではありません。そのため、Hosted APIで利用可能と確認できていない別エンドポイントを、使える前提でUIに追加していません。

また、画像・動画・音声、Reasoning、Function Calling、各生成パラメータはモデルや提供先によって対応状況が異なります。モデル一覧の情報だけでは判定できない場合があるため、最終的には選択モデルの公式ページ・APIエラーが優先されます。

## デプロイ

1. GitHubリポジトリの **Settings → Pages** を開く
2. **Build and deployment → Source** を **GitHub Actions** にする
3. `main` にpushすると、`.github/workflows/pages.yml` がリポジトリのルートをGitHub Pagesへデプロイ

このリポジトリにはActionsワークフローを設定済みです。ビルドコマンドやSecretsの登録は不要です。GitHub Actionsの実行履歴が緑色のSuccessになればデプロイ完了です。

## APIキー・プライバシー

- APIキー、設定、会話履歴はブラウザのLocalStorageに保存されます。LocalStorageは暗号化されません。
- 同じWebサイト上で実行されるJavaScriptは保存されたAPIキーを読み取れます。共有PCや信頼できない端末では使わないでください。
- チャット本文や添付メディアはNVIDIA APIへ送信されます。送信前に内容・利用条件・料金を確認してください。
- APIキーを削除すると、ブラウザに保存したキーは消えます。会話データは別途削除・エクスポートできます。

## ローカルプレビュー

`index.html` を開くか、次を実行します。

```bash
python -m http.server 8000
```

その後 `http://localhost:8000` を開きます。
