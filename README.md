## v2.30.0 — Lean settings

- Remove advanced manual API controls for system prompts, generation parameters, structured output, manual Function Calling, and arbitrary JSON injection.
- Keep model-aware reasoning, automatic routing, compatibility tuning, and agent runtime controls managed internally.
- Simplify the settings panel and ignore obsolete saved advanced preferences.

## v2.29.0 — Kotoha routing controls

- Add per-conversation Auto routing policies: Balanced (existing Orbit routing), Fast (simple text requests only), and Precise (prefer stronger reasoning models).
- Keep specialist routing, file/media processing, and their required tools intact; Fast never bypasses specialist or attachment workflows.
- Persist the selected policy with each conversation and expose it only while Kotoha Auto is selected.

## v2.28.0 — Search audit and reliability hardening

- Fix Jina Search site-scoped Wikipedia discovery, image-result URL normalization, and key-scoped cache isolation for Search and Reader.
- Preserve valid empty-search results in short-lived caches; do not retry early when a provider requests a longer Retry-After delay.
- Replace arbitrary string slicing of tool JSON with a bounded serializer that always returns valid JSON.
- Remove the unused legacy MediaWiki and DuckDuckGo search implementation from the browser research client. OpenAlex and Crossref remain bibliographic enrichment only after Jina academic discovery.
- Add regression coverage for API-key cache isolation, site filters, image metadata, cancellation, long Retry-After handling, and compact result serialization.


- Make Jina Search the mandatory first and primary search engine for Web, news, images, academic discovery, and Wikipedia discovery; use Jina Reader for page-body retrieval.
- Remove automatic search-provider and Cloudflare Worker fallbacks. Missing keys, authentication/permission failures, rate limits, CORS errors, and network failures remain visible as Jina errors instead of being silently replaced by another engine.
- Run OpenAlex and Crossref only after a successful Jina academic search, as bibliographic metadata enrichment. A metadata-provider failure preserves Jina results and is reported as a warning.
- Route Wikipedia lookup through Jina Search with a language-specific domain scope, then retrieve the selected article through Jina Reader. Do not silently use MediaWiki or Worker search.
- Add regression tests for provider priority, call ordering, error visibility, partial enrichment, and Wikipedia Reader use.


- Add bounded 15-second Jina request timeouts, one transient retry with Retry-After support, 1 MiB response limits, short-lived result caching, and a valid empty-results response.
- Add Jina search types for web/news/images and clearer diagnostics while keeping Pages-to-Jina direct requests and the user-provided browser API key.
- Interleave OpenAlex and Crossref results before DOI/title deduplication so unique Crossref papers are not crowded out. Add a browser-side Crossref request queue and short-lived result cache to reduce rate-limit bursts.
- Only fall back to Worker search for transient network/CORS or temporary upstream errors; do not hide authentication, validation, or other permanent errors.
- Fix search-vs-URL-reading intent priority and cap fallback query text to the provider's 400-character limit.
- Remove the legacy invalid redirect setting and reject unexpected redirects explicitly.

## v2.25.0 — Pages-direct API transport

- Move OpenAlex + Crossref academic search and Wikipedia search to a browser-side client. Wikipedia requests include the anonymous MediaWiki CORS parameter.
- Keep Jina Search and Reader direct from GitHub Pages. Weather/geocoding already run directly from the browser.
- Prefer direct browser requests to NVIDIA Hosted API for model discovery and chat completions. Use the existing Worker only as a fallback when browser fetch is blocked at the network/CORS layer; HTTP/API errors remain visible.
- Attempt direct NVCF asset creation and signed upload, then fall back to the existing Worker upload route only on browser network/CORS failure.
- Add direct-search and direct-first/fallback regression tests. Actual provider CORS still requires a browser check with the user's own API credentials.

## v2.24.0 — User-supplied Jina API key and direct search

- Add a dedicated Jina API Key field in Settings. Users provide their own key; it is saved only in this browser's LocalStorage and sent directly to Jina in the Authorization header.
- Route general Web search and page reading from GitHub Pages directly to Jina Search and Jina Reader. These tools require the Jina key; ordinary NVIDIA NIM chat does not.
- Keep the Cloudflare Worker as the NVIDIA API compatibility fallback; academic and Wikipedia search now run directly from the browser.
- Use manual redirect handling and reject unexpected redirects in the remaining Worker search requests; add regression tests.

## v2.22.0 — Full Canvas workspace

- Add side-by-side live preview and source editing, plus a format selector for HTML, Markdown, and code.
- Keep multiple local Canvas drafts in IndexedDB with a recent-drafts switcher; persist the current draft before changing documents or closing the workspace.
- Make exports consistent with the latest editor contents and continue to offer downloads when local draft storage is unavailable.
- Add automatic preview refresh for split mode, smarter indentation shortcuts, and clearer save-state feedback.
- Refresh an AI-generated Canvas as streaming content arrives without overwriting local unsaved edits.

## v2.21.0 — Agent reliability and recovery

- Add a shared verified-tool execution boundary with elapsed-time measurement and explicit failure categories.
- Retry transient failures at most once, and only for read-only/idempotent tools. Never automatically repeat Canvas mutations, Python execution, or artifact creation after an ambiguous failure.
- Redact bearer credentials and NVIDIA API keys from tool error summaries before they enter execution logs.
- Add deterministic mocked end-to-end workflows for research, attachments, data analysis, artifacts, and Canvas, plus schema checks for all 22 advertised tools.
- Include tool execution durations and retry eligibility in the orchestration activity log.

## v2.20.0 — Per-tool operating intelligence

- Add a dedicated operating guide to every advertised tool, including when to use it, when not to use it, argument construction, execution order, result verification, and common misuse.
- Enrich each tool's model-facing description with its own guidance while preserving the original JSON parameter schema.
- Add task-specific cross-tool workflows for research, web, papers, Wikipedia, attachments, PDFs, spreadsheets, Canvas, Python, statistics, math, JavaScript, JSON, text analysis, time, units, and artifact generation.
- Generate guidance only for tools actually available to the current task, avoiding references to unavailable functions.
- Add regression tests ensuring the advertised tool catalog and per-tool guidance remain in sync.

## v2.19.9 — Cross-tool orchestration overhaul

- Make tool execution cancellation-aware: Stop now cancels queued calls before they start, while active workers receive the same abort signal.
- Serialize shared resources across tool types: Canvas read/update/Canvas-Python calls share a Canvas lock, and all Python execution shares a Python lock; independent web and analysis tasks remain parallel.
- Enforce per-tool limits across all classified task categories and send explicit feedback when a requested tool call was not executed because of a budget.
- Replace the oversized generic tool-agent prompt with a compact task-aware contract covering tool choice, parallel vs dependent work, evidence, untrusted tool output, recovery, and honest completion.
- Paginate large Canvas reads and strengthen tool argument validation for ranges, package allowlists, timeouts, output formats, payload sizes, and cross-field constraints.
- Add regression tests for tool-catalog consistency, cancellation, resource locks, argument validation, and execution policy.

## v2.19.7 — Readable welcome layout

- Keep welcome headings at 28px or larger, body copy at 12px or larger, and quick-start labels at 12px; avoid shrinking essential text on short screens.
- On constrained viewports, reduce spacing and hide secondary labels or descriptions before reducing text size.
- Keep welcome-only scrolling disabled while preserving normal scroll behavior for long assistant responses.
- Synchronize package, visible app, static asset, and Python Worker cache versions; add regression checks for readable typography.

## v2.19.6 — Welcome screen fits without scrolling

- Mark the empty welcome state separately so it can use a fixed, non-scrollable viewport while normal chat responses retain their own scroll area.
- Adapt welcome typography, spacing, and quick-start cards to available height and width, including short screens and mobile keyboard viewport changes.
- Track VisualViewport resize events and keep the application shell within the visible viewport.

## v2.19.5 — Centered welcome greeting

- Center the welcome title, assistant message, fallback status, and date/time as one compact intro block while leaving quick-start cards aligned to the workspace column.
- Tune spacing and text sizing for mobile without changing the message feed or composer layout.
- Synchronize application and Python Worker cache versions with the package release and add welcome-layout regression coverage.

## v2.19.4 — Sidebar collapsed by default

- Start with the navigation sidebar closed on desktop and mobile; keep the initial button state and accessible label synchronized.
- Preserve the closed state when crossing the mobile/desktop breakpoint, without closing the sidebar during ordinary resizes within the same layout.
- Keep the Canvas three-column layout working while the sidebar is collapsed.
- Synchronize local asset URLs and the Python Worker cache key with package version 2.19.4; add sidebar regression coverage.

## v2.19.3 — Centered single-viewport chat

- Keep the application shell and composer within one viewport so the page itself does not scroll.
- Center the conversation column horizontally and center the empty-chat welcome surface vertically in the available space.
- Keep long conversation history scrollable only inside the message feed, preserving access to earlier messages without moving the header or composer.
- Synchronize the package, visible version, static asset URLs, and Python Worker cache key to 2.19.3; add layout regression coverage.

## v2.19.2 — Icon-only Tools menu

- Replace text labels in the composer Tools menu with compact pictogram-only controls for continuous execution, URL attachment, and answer-summary settings.
- Keep accessible names, keyboard focus indicators, and hover/tap tooltips so icon-only controls remain understandable.
- Arrange the controls in one compact horizontal group and synchronize app, asset, and Worker cache versions to 2.19.2.

## v2.19.1 — Tools menu overflow fix

- Keep the composer Tools menu within narrow viewports by correcting its minimum width and available horizontal space.
- Limit the menu height on short screens and allow its contents to scroll internally without moving or clipping the chat composer.
- Prevent the continuous-execution control and its request-rate label from exceeding the menu row width.
- Synchronize package, visible app, local asset, and Python Worker cache versions to 2.19.1; add responsive overflow regression checks.

## v2.19.0 — UX and interface redesign

- Rebuild the empty-chat welcome area as clear, descriptive quick-start cards for Canvas, file analysis, Web research, and Python analysis.
- Keep a useful welcome message visible while the optional generated greeting refreshes in the background instead of showing a loading placeholder.
- Replace the ambiguous model-count label in the top bar with clear connection states: connected, checking, unavailable, and disconnected. Keep detailed model counts in the accessible tooltip.
- Add a helpful empty state to conversation history.
- Hide the disabled reasoning selector in Kotoha automatic mode, where reasoning is selected automatically; keep it available for manually selected models.
- Improve the composer, focus states, target sizes, settings navigation, and mobile input sizing for clearer hierarchy and more reliable touch interaction.
- Correct a malformed CSS newline in the Tools menu rule and synchronize app/Python Worker cache versions to 2.19.0.

## v2.18.0 — Orbit naming system

- Unify the visible model and specialist names around astronomy, celestial objects, and orbital terminology.
- Rename specialist display labels to Kotoha Orbit (orchestration), Kepler (math and logic), Nova (research), and Nebula (development).
- Rename engine labels to Kotoha Pulsar, Spark, Echo, Lumen, and Zenith; give individually selectable models the Comet and Quasar labels.
- Keep NVIDIA NIM model IDs, internal profile IDs, routing keys, persisted conversation identifiers, and API request payloads unchanged. Only user-facing labels and explanatory text change.
- Synchronize package version, visible version badge, and static asset cache keys to 2.18.0; update regression tests for the naming contract.

## v2.17.1 — Security & maintenance audit

- Restrict Python user-code imports to approved scientific and standard-library modules, remove dynamic execution built-ins from the user namespace, and confine the built-in file opener to the in-memory `/workspace` directory. This is defense-in-depth, not a hardened security boundary.
- Validate custom API base URLs: HTTPS is required except for loopback development addresses; URL credentials, query strings and fragments are rejected before saving settings.
- Forward only the NVIDIA proxy headers required by the upstream API, keeping cookies, browser metadata and arbitrary custom headers at the Worker edge.
- Synchronize the independently cached Python Worker with the application version and update JSZip to 3.10.2.
- Add weekly Dependabot updates for npm dependencies and GitHub Actions, plus regression tests for the security and release invariants.

**Security notes:** NVIDIA API keys are retained in this browser profile's localStorage for convenience. Do not save a key on a shared or untrusted browser profile. Python runs client-side in a browser Worker; the added restrictions are defense-in-depth and must not be treated as a security boundary for untrusted code.

## v2.17.0 — Canvas workspace usability

- Separate opening the existing Canvas workspace from creating a blank new Canvas. The composer button reopens the in-memory workspace or restores the last locally saved draft after a reload.
- Make the Canvas title editable and autosave title changes together with source changes.
- Add an explicit New Canvas control beside the Preview / Code tabs and correct the tablist grouping semantics.
- Clarify that the save action downloads a file while draft autosave is stored locally. Add a Canvas-wide Ctrl/Cmd+S shortcut and best-effort autosave flush when the page is hidden or unloaded.
- Serialize overlapping draft saves and only mark the editor clean when the exact saved snapshot is still current.

## v2.16.0 — Easier workspace actions

- Replace generic welcome prompts with direct actions for creating a Canvas, attaching a file for analysis, starting web research, and Python analysis.
- Move continuous execution and secondary composer settings into a clearly labeled Tools menu, keeping the main composer focused on Canvas, files, and send.
- Add an AI handoff action inside Canvas. It closes the workspace, prepares a cross-tool instruction in chat, and focuses the prompt so the user can add the desired change.
- Add Ctrl/Cmd+S to save the active Canvas and synchronize the visible version label with the package and cache versions.


- チャット入力欄から新しいCanvasを作成し、HTML / Markdown / ソースコードを編集・プレビューできます。
- ローカルのHTML・Markdown・テキスト・主要なソースファイルをCanvasへ読み込み、編集後にダウンロードできます（最大2 MiB）。
- 編集内容はブラウザ内IndexedDBへ自動保存し、次回Canvasを開いたときに下書きを復元します。保存ボタンは下書き保存とファイルダウンロードを行います。
- Nemotron AutoにCanvas読み取り・更新・Canvas上のPython実行ツールを追加。検索・添付文書の読取・数学計算・Python・成果物生成と組み合わせ、調査から実装・検証まで一連の作業を行えます。CanvasがHTMLのときはPythonとして誤実行しないよう形式を検査します。
- HTMLプレビューは既存のsandbox iframeで実行し、外部ネットワーク・親ページDOM・ブラウザ保存領域へのアクセスを禁止します。

## v2.14.0 — Tool workflow & inline visuals
- Tool orchestration now honors the task classifier's preferred tool model and requested execution budget before generic fallback policies.
- If a mandatory tool task receives no function call, common deterministic actions (time, explicit URL fetch, web/paper/Wikipedia search, attachment listing) are automatically recovered when the tool is allowed.
- Generated images can be embedded in the relevant explanation paragraph with `![caption](artifact:filename.png)`; referenced images are removed from the duplicate trailing artifact list.
- Inline and artifact previews preserve intrinsic aspect ratio, use responsive width/height caps, and remain usable on mobile.

## v2.13.9 — 必須ツール実行の信頼性改善
- 検索・ファイル処理など、タスク分類でツール実行が必須と判定された依頼では、最初のエージェント呼び出しを `tool_choice=required` にして、モデルがツールを呼ばずに終了するのを防止。
- NVIDIA NIMエンドポイントが `required` を拒否した場合は `auto` に安全にフォールバック。
- 必須ツール依頼なのに呼び出しが返らなかった場合は未実行として記録し、実行済みと誤認させない。
- 通常の会話やツール不要の依頼では従来どおり不要なツール呼び出しを強制しない。

## v2.13.8 — Artifact & Canvas workspace
- Python-generated images and other visual artifacts now render as large, clickable previews in chat with an accessible full-size viewer.
- Added isolated HTML preview and text/code preview for generated artifacts; text-based files can open directly in Canvas for editing.
- Canvas now supports expand-to-fullscreen, copy source, Tab indentation, Ctrl/Cmd+Enter preview switching, and Escape to close/collapse.
- Kept generated artifacts local to the browser and retained the existing sandbox restrictions for HTML previews.

## v2.13.7 — リリース整合性アップデート
- アプリのバージョン表示をv2.13.7に統一。
- package.json・HTML内のローカルアセットキャッシュキー・画面上のバージョン表示を同期。
- リリース整合性テストの期待値を更新し、バージョンの不一致を検出。
- v2.13.6のAIツール実行検証機能を維持。機能ロジック・モデルID・APIルーティングに変更なし。

## v2.13.6 — AIツール実行の信頼性強化
- ツールの返却値を実行成功前に検証し、空の結果や明示的な失敗状態を成功として扱わないよう改善。
- JavaScript隔離実行の失敗を例外として返し、AIエージェントが失敗原因を認識して回復判断できるよう変更。
- ツール結果の検証ロジックに回帰テストを追加。
- 既存のモデルID・ルーティング・ユーザー設定・ツール仕様は維持。

## v2.13.5 — Stability & Reliability
- アプリ・依存アセットのキャッシュバージョンを2.13.5へ統一。
- リリース整合性テストを追加し、package.json・HTMLアセット・READMEのバージョン不一致をCIで検出。
- 既存機能の動作ロジックやNVIDIA NIMのモデルID・APIルーティングは変更なし。

## v2.13.4 — Kotohaエンジン名称を独自ブランドに統一
- Lightning / Bolt / Omni / Super VL / Ultra の画面表示を Kotoha Swift / Spark / Echo / Lumen / Apex に変更。
- Orbitの表示を Kotoha Orbit に統一し、Router・Planner・Toolsは役割名として併記。
- NVIDIA NIMの内部モデルID、APIルーティング、利用可能モデル判定は変更せず、表示名のみ変更。

### Kotoha Engine Series
| 表示名 | 担当 |
|---|---|
| Kotoha Orbit | 全体統括・自動ルーティング |
| Kotoha Swift | 高速処理 |
| Kotoha Spark | 軽量処理 |
| Kotoha Echo | 音声・動画 |
| Kotoha Lumen | 画像・視覚 |
| Kotoha Apex | 高度な推論 |

## v2.13.3 — 思考ログを初期状態で折りたたみ
- API提供の推論要約とオート実行の処理過程ログを、初期状態では閉じて表示。
- ユーザーが各ログの見出しをタップ／クリックした場合だけ展開し、再度操作すると閉じる。
- ログの生成・保存・回答本文には変更なし。

## v2.13.2 — オート実行ログのモデル名をKotoha系列に統一
- 思考回路・担当モデル・再試行ログの表示名をKotoha系列に統一。
- ルーティングや実際のNVIDIA NIMモデルID、実行ロジックは変更せず、表示名のみを変更。

## v2.13.2

- サイドバーのKotohaワードマークとCanvasヘッダーの装飾ロゴを削除。画面内のブランドロゴ・マークを非表示にし、操作に必要な機能アイコンは維持。
- 画面幅によって大きくなりすぎていた挨拶・回答本文・見出し・推論ログ・設定・入力欄の文字サイズを再調整。PC・タブレット・スマートフォンで共通の上限を設け、回答本文は読みやすさを保ちながら14〜14.5pxを基準に統一。
- Markdown見出し、コード、表、数式のサイズも個別に制御し、長い回答や大きな画面で見出しだけが過剰に拡大しないよう修正。スマートフォンの入力欄はiOSの自動ズーム防止のため16pxを維持。

## v2.13.0

- ウェルカム画面の挨拶をAI生成に統一。必ず「こんにちは」で始まる短い挨拶を生成し、生成状態・キャッシュ状態を画面に表示。
- 挨拶は3時間キャッシュし、ページ表示中は3時間ごとに自動再生成。非表示タブではAPI呼び出しを保留し、再表示時に期限切れを確認。
- AI生成に失敗した場合やAPIキー未設定時は標準挨拶へフォールバックし、AI生成済みと誤認させない。
- 処理過程・判断ログとAPI提供の推論要約を最初から展開。通常モデルにも判断の要点（前提・確認事実・実施した検証）を簡潔に示すよう指示し、内部思考の逐語表示とは区別。
- 新しいチャット表示でも挨拶・ロゴなしのレイアウトを統一。

## v2.12.2

- チャット開始時のウェルカム領域からロゴアイコンを削除。「今日は何をお手伝いできますか？」の見出しや案内文、入力例は維持。

## v2.12.1

- チャット画面のサイドバーからロゴアイコンを削除。Kotohaの文字表示とナビゲーションは維持。

## v2.12.0

- メイン画面をビューポート内に固定し、ページ全体の縦スクロールを無効化。回答エリアだけを独立したスクロール領域として維持。
- 設定画面の全項目を削除せず、「表示」「接続」「継続実行」「指示」「生成」「出力」「ツール」「モデル固有」「会話データ」の9カテゴリへ再編。カテゴリ切替で設定画面自体の縦スクロールをなくし、キーボード操作にも対応。
- スマートフォン・低い画面高でヘッダー、入力欄、ウェルカム領域を圧縮し、入力欄やCanvas操作が画面外へ押し出されにくいように調整。
- DOM項目の存在、設定カテゴリの構成、スクロール領域の制約を確認する回帰テストを追加。バージョンとキャッシュ識別子を2.12.0へ更新。

## v2.11.1

- v2.11.0でHTMLから削除済みの \`#welcomeSettings\` に対する古いイベント登録を削除。存在しないDOM要素への \`addEventListener\` 呼び出しによって \`wire()\` が中断し、他のボタンやAPI初期化が停止する不具合を修正。
- DOM IDと \`wire()\` 内のイベント登録先が一致することを検証する回帰テストを追加。
- バージョンと静的アセットのキャッシュ識別子を2.11.1へ更新。

## v2.11.0

- チャット内に埋め込み型のIntelligent UIを追加。回答中の \`<kotoha-widget>\` は完了タグを受信した後だけ、独立したsandbox iframeとして表示。
- iframeは \`allow-scripts\` のみを許可し、\`allow-same-origin\` は付与しない。CSPで外部ネットワーク・外部スクリプト・フォーム送信等を制限し、メッセージ受信は高さ通知だけを許可。
- ウィジェットの高さはResizeObserverと限定されたpostMessageで自動調整。未完了タグは「ウィジェットを生成中...」プレースホルダーとして扱い、コードやDOMとして解釈しない。
- \`<kotoha-canvas type="html|markdown|code">\` に対応する右側Canvas / Artifactsパネルを追加。プレビュー・ソース編集・プレビュー反映・ローカル保存・閉じる操作が可能。
- HTMLプレビューはWidgetと同じsandbox iframe、Markdownは整形表示、Codeは非実行のテキスト表示。スマートフォンではCanvasを全画面スライドパネルとして表示。
- システムプロンプトにWidget / Canvasの使い分け・Axiom/Atlas/Forge向けの生成基準・SVG限定アイコン・外部通信禁止・閉じタグ必須の指示を追加。
- テストにパーサー、ストリーミング保留、コードフェンス除外、Canvas属性、iframe CSP/サンドボックスの検証を追加。バージョンとキャッシュ識別子をv2.11.0へ更新。

## v2.10.1

- モデルセレクタを内容幅に合わせて縮小し、ヘッダーの余白と視線分断を解消。Kotoha選択時に「自動運転」バッジを表示。
- 接続モデル状態は「6 Models」のように集約し、詳細内訳はホバー/フォーカス時のツールチップとアクセシブルラベルへ移動。
- ウェルカム画面の設定CTAはAPIキー未設定時だけ警告バナーとして表示。設定済みなら非表示。
- ウェルカム入力例に「論理を検証」を追加。Axiomは独立選択せず、論理・矛盾検証の依頼から内部自動割当て。
- ウェルカム文から日付・曜日・時刻の重複を排除。既存キャッシュを更新し、時刻のゼロ埋め（HH:mm）をテストで固定。
- 継続実行OFFではRPM表示を隠し、ON時だけ「稼働中・上限 RPM」を表示。
- 補助テキストのコントラストを改善。バージョンとキャッシュ識別子をv2.10.1へ更新。

## v2.9.7

- モデル選択欄を簡素化。Kotoha-Orbit/Axiom/Atlas/Forgeは名前だけを表示し、個別モデルはフォールバック用Nemotron 3.5 Super VL 120Bだけに限定。
- MiniMax、Kimi、Lightning、Ultra、Omni、Boltなどを手動選択・接続テスト用の選択肢から非表示化。自動ルーティング内部では利用可能なNemotronモデルを引き続き使用。
- 設定画面の接続テストもフォールバック用Nemotron 120Bのみを対象に変更。バージョンとキャッシュ識別子をv2.9.7へ更新。


- モデル選択欄に各モデルの「主担当」を明記。Kotohaの4専門モードとNVIDIA NIMの実モデルをグループ分けし、役割・自動振分け上の位置づけを選択肢の説明に追加。
- Ultraは難問推論、Super VLは汎用高性能/画像・文書理解、Lightningは高速軽量処理、Nano Omniは音声・動画解析、Boltは軽量補助、MiniMaxはコーディング/エージェント、Kimiは長文脈/エージェントコーディングとして表示。
- 設定画面の接続テスト用モデル一覧にも担当と利用状態を表示。未登録モデルは役割を推測せず「カタログ未登録」と表示。
- バージョンとキャッシュ識別子をv2.9.6へ更新。


- サイドバーに「履歴に残さないチャット」を追加。一時チャットはメモリ上だけで扱い、履歴・エクスポート・LocalStorageへ保存しない。再読み込みや画面移動で破棄されることを画面にも表示。
- 一時チャットから保存済み会話や通常チャットへ移動する際、入力済みの一時会話を破棄する確認を追加。
- 設定画面の「会話データ」に「履歴をすべて削除」を追加。件数を確認ダイアログに表示し、確認後に保存済み履歴を一括削除。
- 一時チャット中に保存済み履歴を全削除しても、現在の一時チャットは維持する。
- バージョンとキャッシュ識別子をv2.9.5へ更新し、プロファイルのキャッシュ確認テストを整合。

## v2.9.3

- サイドバー下部の「設定・APIキー」「会話をインポート」「会話をエクスポート」を削除し、右上の設定ボタンから開く設定画面に集約。
- 設定画面の下部に「会話データ」セクションを追加。JSON形式のインポート／エクスポートを同じ場所から操作できるように変更。
- インポートした会話は既存履歴へ追加され、APIキーや接続設定は会話エクスポートに含まれないことを明記。
- サイドバーは新しいチャットと会話履歴を中心とした構成に整理。ヘッダーのバージョン表示とキャッシュ識別子をv2.9.2へ更新。

## v2.9.1

- Kotohaの自動実行機能を4つの専門プロファイルに再編。**Kotoha-Orbit**（統括・自動ルーティング）、**Kotoha-Axiom**（論理・数理検証）、**Kotoha-Atlas**（調査・知識探索）、**Kotoha-Forge**（開発・コード生成）を追加。
- モードは会話ごとに保存。回答の表示名とオーケストレーションログにも選択したプロファイル名を表示。
- 各プロファイルは同じNemotron実行基盤を共有し、NVIDIA NIMの実在モデルIDを偽装せず、Math Worker・Python・検索・ファイル生成を依頼内容に応じて使い分ける。
- Axiomは数式タスクをMath Workerへ優先し、前提・定義・証明・反例を分けて検証。Atlasは調査時にWeb・論文・Wikipedia・原文取得を組み合わせ、Forgeは実行・テスト・成果物作成が必要な開発依頼で対応ツールを優先。
- ブラウザーのタブ名を **Kotoha Studio** に変更。製品ブランドと4つの専門プロファイルを区別。

## v2.8.26

- チャット入力欄にNemotron Autoの継続実行ON/OFFトグルを追加。設定画面を開かずに次のリクエストから切り替え可能。
- 現在設定されているNVIDIA NIM APIの毎分リクエスト上限を入力欄の横に表示。
- 実行中のモード変更は受け付けず、停止後に次の依頼へ適用。

## v2.8.25

- Nemotron Autoに継続実行モードを追加。ONにするとツール呼び出しの固定総回数上限を解除し、AIエージェントが完了条件を満たすまで調査・取得・計算・検証を継続。
- NVIDIA NIM Chat Completionsへの実リクエストを60秒の移動窓で毎分1〜40回に制限。上限到達時は自動待機し、既存の停止ボタンで待機中も中断可能。
- 同じ結果や失敗が3ラウンド続く場合の停滞保護、長時間実行時の会話履歴・実行ログ圧縮を追加。
- 継続実行設定とリクエスト上限はブラウザに保存。継続実行は初期状態でOFF。

## v2.8.24

- 回答の生成中、約72msごとにMarkdownとKaTeX数式を再描画。
- 未完了の数式区切りはそのまま保持し、閉じ区切りが届いた段階で数式として組版。
- ストリーミング表示と数式組版の回帰テストを追加。

## v2.8.24

- Worker経由のHTTPS本文取得と安全なリダイレクト検証を追加。
- 論文検索の一時障害を1回再試行し、片方のDBが停止しても部分結果を返す。
- 検索・原文取得の呼び出し回数を制限し、恒久エラーの同一再試行を停止。

# Kotoha

**Current app version: `v2.28.0`**.

Kotoha is the product brand. **Kotoha-Orbit**, **Kotoha-Axiom**, **Kotoha-Atlas**, and **Kotoha-Forge** are specialist profiles powered by the same routing engine and the NVIDIA NIM models available to the configured account; they are not separate model checkpoints.

## Python / Math Workerの起動修正（v2.8.24）
- Pyodide 314.0.8の仕様に合わせ、Python WorkerをES Module Workerへ変更。公式の`pyodide.mjs`から`loadPyodide`を読み込み、旧式`importScripts()`を廃止しました。
- Math WorkerとPython Workerのキャッシュ識別子をアプリバージョンに合わせて更新し、古いWorkerスクリプトや数式バンドルが再利用される問題を修正しました。
- Python Workerのモジュール起動とMath WorkerのキャッシュURLに対する回帰テストを追加しました。


## 数学難問のUltra判定改善（v2.8.24）
- 数学コンテスト・整数問題・数論・複数条件・場合分け・図形証明などを追加評価し、難問はUltra 550Bへ優先ルーティングします。
- 初期120B判定には分類シグナルと利用可能モデル一覧を渡し、難易度スコアが高いタスクをVLへ降格できない保護ルールを維持します。
- UltraがAPI接続のモデル一覧に存在せずVLへフォールバックした場合、オーケストレーションログに理由を表示します。


## 初期モデル振り分けとツール精度の改善（v2.8.24）
- Super VL 120B（思考なし）が最初に依頼内容を評価し、Lightning / Super VL / Ultraから最終担当モデルを選択します。判定失敗時は既存のルールベース分類へ安全にフォールバックします。
- ツールエージェントと数学プランナーも、Super VL 120Bを思考なしで使用する構成を優先します。120Bが利用できない場合のみ利用可能モデルへフォールバックします。
- 難易度判定で最難関と分類されたタスクは、既存の保護ルールによりUltraを維持します。


## ファイル読み取り・生成の強化（v2.8.24）

### 読み取り
- PDFは文字の座標と行位置から行・段落を再構成し、最大4ページずつ処理。文字がないページはスキャン画像・空白ページの可能性として区別し、抽出上限や省略ページを明示します。OCRは未対応です。
- Word（DOCX）は見出し、段落、箇条書き、表を構造化テキストに変換し、変換時の警告も保持します。
- Excelはセル番地、表示値、数式、エラーセル、結合セルを確認可能。必要範囲だけを最大600セル単位で再読込できます。
- PowerPointはスライド単位でテキスト・表を分離し、対応する発表者ノートも読み取ります。
- HTML、RTF、ODT、Jupyter Notebookもテキスト・構造を抽出します。ZIPは個別ファイルの展開サイズ、合計サイズ、圧縮率を検査してから内容を読みます。
- 長い文書は全文を最初からNVIDIAへ送らず、先頭プレビューのみを送信。元ファイルをブラウザ内に保持し、検索・範囲読み取りツールで必要箇所を取り出します。

### 生成
- PDFは段落と表セルの文字を幅に合わせて折り返し、ページ送りとページ番号を追加します。
- Wordは見出し階層、表のヘッダー、罫線、余白を整えて出力します。
- Excelは列幅を内容から調整し、ヘッダー行のフィルター、明示した数式セル、キャッシュ値を出力します。
- CSVはExcelでの日本語表示向けBOMを付け、数式として解釈される可能性がある文字列をテキストとして扱います。
- DOCX / XLSX / PPTXは生成後にZIP CRCと必須内部ファイルを検査し、PDF / PNGもファイル署名を検査してから添付します。

PDFはブラウザ描画をページ画像として配置する方式のため、生成PDF内の文字検索・テキスト選択には引き続き対応しません。


GitHub PagesのフロントエンドとCloudflare Workerの軽量プロキシで動く、NVIDIA NIM専用チャットクライアントです。フロントエンドに専用バックエンドやビルド工程は不要です。

## 処理効率の改善（v2.8.24）

- 通常チャットは直近10ターンを優先し、過去コンテキストは約48,000文字を目安に古いターン単位で整理。現在の依頼と最新ターンはサイズ上限を理由に切り捨てません。
- Nemotron Autoの独立したツール呼び出しは最大4件を並列実行。同一引数の重複呼び出しは同一バッチ内でも1回にまとめ、結果を再利用します。単一Workerで動くPython実行だけは直列化します。
- ストリーミング中のMarkdown再描画間隔を72msに調整し、KaTeXによる数式組版は回答完成後の描画に集約。
- Python / 数学Workerのキャッシュ識別子をアプリのバージョンに統一し、古いWorkerコードが残る可能性を低減。


## Kotoha専門プロファイルの自動実行エンジン（Nemotron Auto） v2.9.1

- Lightning (30B) は短い会話・単純な数値計算に限定。文字式、方程式、関数、文章題はSuper VL (120B)以上で処理
- 証明・漸化式・微分方程式・複数条件の難問はUltra (550B total / 55B active)を優先
- 数式構造化用のプランナーも通常はSuper VL、難問時はUltraを選び、上位モデルが利用可能なのにLightningへ落ちる経路を抑制
- 式の複雑さ、未知数の数、方程式の数、難問・証明の指標を使う数学専用難易度判定を追加

Nemotron Autoは依頼の文脈・複雑さ・添付メディアの解析結果を使って実行経路を再選択します。

- 短い追加入力は直前の依頼と統合し、別の話題は引き継がない
- 複雑度スコアと証明・制約・設計などの信号を使ってLightning / Super VL / Ultraを選択
- 画像はSuper VLで構造化し、不確実な箇所は最大3段階で再確認。音声・動画はOmniで先に解析してから計算・検索経路を判断
- 同じ引数のツール呼び出しは実際の前回結果を再利用し、重複実行を抑制
- ツールエージェントの上限は最大8ラウンド・12呼び出し。完了条件と実行根拠を最終回答へ引き継ぐ

## 主な機能

- NVIDIA NIMの `GET /v1/models` からモデル一覧を取得。メインのモデル選択欄には、チャット応答まで成功確認したモデルだけを表示
- 未確認モデルは設定画面から1モデルずつ短いテストリクエストで確認。一括テストによる不要なAPI消費を避けます
- NVIDIA Hosted API Catalogの `GET /v1/models` と `POST /v1/chat/completions` はGitHub Pagesからの直接接続を優先し、ブラウザーCORSで接続できない場合のみCloudflare Workerへフォールバックする。Web・ニュース・画像・論文・Wikipediaの検索はJina Searchを必ず先に使い、本文取得はJina Readerを使う。OpenAlex／CrossrefはJina Search成功後の書誌情報補完専用とする。
- ストリーミング応答と生成の中断
- Kotoha Autoの処理方針（バランス／高速／高精度）と、会話ごとの思考量設定
- Temperature・Top P・最大出力トークンなどの基本パラメータは内部で自動管理し、モデルの対応情報に合わせて調整
- モデルごとの互換性情報・失敗履歴を使ったパラメータ調整と再試行
- Nemotron Autoはローカル優先の計算経路を採用。簡単な数式・微分積分・方程式などはローカルで式を抽出してMath Workerへ渡し、解釈が難しい依頼だけNIMに式の構造化を依頼します。Math Workerの計算自体はブラウザ内で行います
- Pythonコードはブラウザ内のPyodide Workerで実行。明示されたPythonコードブロックはAIツール選択より先にローカル実行し、自然言語からコードを作る必要がある場合だけNIMがコードを構成します
- Nemotron AutoはMath Worker / Python Worker / AIツールの実行引数と実際の返却値を根拠データとして最終NIMモデルへ引き継ぎます。
- v2.8.6のTask Optimizerは依頼を会話・数学・Python・統計・文書・Web・日時・単位・JSON・文章分析・ファイル生成などに分類し、実行経路・回答モデル・思考量・利用可能ツール・呼び出し予算をまとめて選択します。ツールが不要な通常会話ではツール選択APIを省略し、ローカル計算の成功後は同じ計算ツールを再公開しません。各タスクに必要なツールだけをモデルへ渡し、同一引数の再実行も防止します。回答モデルには、数値・事実の出所を示し、実測結果と解釈を分け、返却値にない結果を作らないよう指示します。AIツールの返却値はコンテキスト上限内で保持し、古い結果を省略した場合はそのことも伝えます。
- PythonはPyodide/WebAssemblyによるブラウザ内Workerで実行。標準ライブラリに加えnumpy / pandas / matplotlib / scipy / sympy / Pillowを必要時に読み込み、複数importの依存関係も検出して/workspaceへ保存した出力ファイルをチャットへ添付
- 生成ファイル: TXT / Markdown / JSON / CSV / HTML / SVG / PNG / PDF / DOCX / XLSX / PPTX。PDF・Word・Excel・PowerPointは実ファイルとして生成し、成果物カードから保存可能
- 表・グラフ・図の作成。チャートはSVG/PNGとして保存でき、PDF・Word・PowerPointへも組み込めます
- 数学エンジンはMath.js / Nerdamerを最大2本のブラウザ内Workerで実行。PythonはPyodide 314.0.8のブラウザ内Workerで実行します。初回はPyodideランタイム・必要パッケージのダウンロードが必要です。Pythonの実行処理はブラウザ内で完結しますが、チャット本文に入力したコードや依頼文は回答生成のためNVIDIA APIへ送信される場合があります。ネットワークAPI・DOM・ブラウザ保存領域・ホストファイルシステムへの直接アクセスを無効化し、実行時間と生成サイズに上限を設け、出力ファイルのみIndexedDBへ保存
- PDF生成はブラウザ描画をページ画像として配置する方式のため、表示・印刷はできますが、生成PDF内の文字検索・テキスト選択には対応しません
- 任意形式の元ファイルをブラウザIndexedDBへ保持し、会話からダウンロード。1ファイル25MB、1メッセージ最大8ファイル
- AIが小さなバイナリ成果物をBase64コードブロックで返した場合、元の拡張子でバイナリ保存
- PDF、DOCX、XLSX/XLS、PPTX、ODT、ZIP、HTML、RTF、Jupyter Notebook、テキスト系ファイルのブラウザ内テキスト抽出
- Excel読込はSheetJSの公式ブラウザESMを使用し、XLS / XLSX / XLSMのシート・セル値・数式を抽出。Excel生成にもSheetJSを使用
- 添付は1メッセージ最大8ファイル・1ファイル25 MiB。画像は対応モデル向けに圧縮し、PDFは最大60ページのテキスト抽出、DOCX / PPTX / ODT / ZIP内テキストも対応。スキャンPDFのOCR、旧形式DOC、未対応バイナリの内容解析は非対応。音声・動画の直接添付は1.5 MiB以下で、超える場合はURL添付を利用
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

## 検索機能（v2.28.0）

- 一般Web・ニュース・画像検索: GitHub PagesからJina Searchへ直接接続します。画像検索は画像URLと元ページURLを分けて保持します。Jina API Keyは設定画面でユーザー自身が入力し、LocalStorageに保存します。
- 論文検索: Jina Searchで候補を先に発見し、OpenAlex／Crossrefは著者・出版年・掲載誌・DOI・被引用数・Open Access URLなどの書誌情報を補完します。出版年の絞り込みも可能です。
- Wikipedia: Jina Searchの専用 `site` パラメータで日本語／英語の記事候補を絞り、Jina Readerで本文を取得します。言語autoは検索語の文字種から選びます。
- Nemotron Autoは依頼内容に応じて検索ツールを選び、必要な原文はfetch_urlで追加取得します。検索結果は候補情報として扱い、重要な結論は複数ソースで照合し、出典URLを最終回答に含めるよう指示します。
- OpenAlex／CrossrefはJina Search成功後に書誌情報の補完としてだけ実行します。片方または両方が失敗してもJinaの検索結果を保持し、補完失敗を警告として返します。
- Jina Search／Readerはタイムアウト・応答サイズ制限・検索語と件数の検証を行います。APIキー・サイト指定ごとにキャッシュを分離し、有効な空結果も短時間キャッシュします。検索経路はJinaに固定し、Worker・DuckDuckGo・Brave・Tavily・MediaWiki APIへの自動フォールバックは行いません。

## 接続アーキテクチャ

GitHub Pagesのブラウザーから外部APIへ直接接続します。NVIDIA APIの互換通信ではCloudflare Workerを予備経路として使いますが、検索はJina Search／Jina Readerに固定し、別検索エンジンやWorkerへフォールバックしません。

- NVIDIA Hosted APIの直接接続先は `https://integrate.api.nvidia.com/v1` です。モデル一覧とChat CompletionsはPagesからの直接通信を先に試し、ブラウザー側のネットワーク/CORSエラー時のみ設定済みWorkerへ切り替えます。401・403・404・429などのHTTP/APIエラーは直接接続の結果として扱い、Workerで隠しません。
- NVCF画像Asset APIと署名付きS3アップロードも直接接続を先に試します。ブラウザーのネットワーク/CORSエラー時のみWorker経由アップロードに切り替えます。署名付きURLはHTTPSかつAmazon AWSホストであることを検証します。
- Jina Search／Reader、OpenAlex、Crossref、Open-Meteoの検索・取得処理はブラウザーから各提供元へ直接接続します。検索の起点はJinaに固定し、OpenAlex／Crossrefは論文書誌情報の補完に限定します。旧Worker検索APIのコードは互換用に残していますが、現行Pagesアプリからは呼び出しません。
- Workerフォールバックは `https://nim-studio-proxy.study-eval-demo.workers.dev/v1` を既定にします。独自のOpenAI互換APIを設定した場合は、その接続先を使用し、NVIDIA標準ホストへの自動切り替えは行いません。
- Workerを使う場合は、GitHub PagesのOriginとローカル開発用Originだけを許可します。別の公開ドメインでは `worker/index.js` の `ALLOWED_ORIGINS` を更新してください。
- NVIDIAおよびJinaのAPIキーはブラウザーのLocalStorageに保存され、暗号化されません。Jina API Keyと検索語・取得対象URLはJinaへGitHub Pagesから直接送信されます。検索はWorkerへフォールバックしません。共有端末では使用後に削除してください。
- 直接接続の成否はブラウザーCORSとAPI権限に依存します。CIは通信構成とフォールバックをモックで検証しますが、実APIへの実ブラウザー通信を保証するものではありません。
- Workerは汎用URLプロキシではなく、上記2つのAPIパスとBearer認証だけを受け付けます。
- Cloudflare Rate Limitingは接続元IP単位とNVIDIA API Key単位の両方で適用します。チャットはNIM_CHAT_LIMIT（1分あたり45回）、モデル一覧はNIM_MODELS_LIMIT（1分あたり12回）、画像AssetアップロードはNIM_ASSET_LIMIT（1分あたり6回）です。NVIDIA API Key単位の制限キーにはSHA-256フィンガープリントを使い、元のキーはレート制限識別子として保存・記録しません。旧Worker検索APIを互換目的で残す環境ではNIM_SEARCH_LIMIT（1分あたり12回）で保護しますが、現行Pagesアプリの検索はこのAPIを使いません。
- チャットPOSTの本文は最大8 MiBまでです。
- 元ファイルはブラウザIndexedDBに保存し、NVIDIA APIへ任意バイナリを直接送信しません。抽出テキストと対応画像のみ推論APIへ送信します。添付本体は同じブラウザ内に保存され、JSON会話エクスポートには含まれません。

### Workerの利用枠と再デプロイ

Workers Freeはアカウント全体で1日100,000リクエスト、1リクエストあたりCPU時間10msが上限です。Workerから外部APIへ送るサブリクエストは、別のWorkerリクエストとしてカウントされません。NIM Studioは計算・Python・ファイル解析をブラウザ側で実行し、Workerは外部APIの中継に限定します。Free枠を超えるとその日のWorker利用に影響するため、各ルートにも短時間のレート制限を設けています。最新条件は[Cloudflare Workers limits](https://developers.cloudflare.com/workers/platform/limits/)を確認してください。

## Workerの再デプロイ

CloudflareにログインしたWrangler環境で、リポジトリのルートから実行します。

```bash
npx wrangler deploy
```

## 対応APIの範囲

NVIDIAの既定接続はGitHub Pagesからの直接接続を優先します。モデル一覧とChat CompletionsのブラウザーCORS接続が失敗した場合に限り、Cloudflare Worker（`https://nim-studio-proxy.study-eval-demo.workers.dev/v1`）をフォールバックとして使用します。

NVIDIA NIMのコンテナ向けAPIリファレンスには、環境や推論エンジンに応じて `/v1/responses`、`/v1/messages`、`/v1/completions`、トークナイズ関連API、メトリクス・ヘルスチェックなども記載されています。ただし、これらはNIMコンテナ側の機能を含み、NVIDIA Hosted API Catalogで全モデル・全アカウントに共通して利用できると確認できたわけではありません。そのため、Hosted APIで利用可能と確認できていない別エンドポイントを、使える前提でUIに追加していません。

また、画像・動画・音声、Reasoning、Function Calling、各生成パラメータはモデルや提供先によって対応状況が異なります。モデル一覧の情報だけでは判定できない場合があるため、最終的には選択モデルの公式ページ・APIエラーが優先されます。

## デプロイ

1. GitHubリポジトリの **Settings → Pages** を開く
2. **Build and deployment → Source** を **GitHub Actions** にする
3. `main` にpushすると、`.github/workflows/pages.yml` がリポジトリのルートをGitHub Pagesへデプロイ

このリポジトリにはActionsワークフローを設定済みです。ビルドコマンドやSecretsの登録は不要です。GitHub Actionsの実行履歴が緑色のSuccessになればデプロイ完了です。

## APIキー・プライバシー

- WorkerのAPI呼び出しは接続元IPとAPI Keyフィンガープリントの両方で制限します。Workerが返す429には制限対象を示すヘッダーを付け、フロントエンドはWorker側の429をNVIDIA側の429と誤認して別キーへローテーションしません。
- この仕組みはAPI Key単位の利用制限であり、人間のユーザーを識別するログイン・認可システムではありません。Origin制限やCORSもユーザー認証の代替ではありません。人単位のログイン制御が必要な場合はCloudflare Access等のIdP連携を別途有効化する必要があります。

- APIキー、設定、会話履歴はブラウザのLocalStorageに保存されます。LocalStorageは暗号化されません。APIキーはHTTPSでWorkerへ送られ、WorkerからNVIDIAへ転送されます。Workerはキーを永続保存・ログ出力しません。レート制限ではSHA-256フィンガープリントだけを識別子として使います。
- 同じWebサイト上で実行されるJavaScriptは保存されたAPIキーを読み取れます。共有PCや信頼できない端末では使わないでください。
- チャット本文や添付メディアはNVIDIA APIへ送信されます。送信前に内容・利用条件・料金を確認してください。
- APIキー削除ボタンはメインキー・追加キー（最大3本）をすべて消去し、旧バージョンの設定キーも削除します。会話データは別途削除・エクスポートできます。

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


## 画像ファイルの送信（v1.5.1）

画像の送信方式はモデルの公式API仕様に合わせて選択します。

- **Kimi K3.1 Pro**: `image_url` のBase64データURIで送信します。NVCF Asset IDヘッダーはこのモデルのAPI仕様に記載されていないため使用しません。
- **Kimi K2.5**: 180 KiB以下はBase64で直接送信し、それを超える画像はNVCF Asset APIと `NVCF-INPUT-ASSET-REFERENCES` で送信します。
- その他のモデル: 公式仕様でAsset参照対応が確認できていないため、圧縮したBase64画像を使用します。
- 直接アップロードはPNG/JPEG、最大25 MiB。WorkerはContent-Lengthの有無に依存せず実データ量を検証します。
- 画像圧縮は画質・解像度を段階的に調整します。モデルへ送信できなかった場合は、添付欄に理由を表示します。
- Asset APIを利用する場合は、APIキーに `invoke_function` 権限が必要です。

PDF・Word・Excel・PowerPointなどは従来どおりブラウザー内でテキスト抽出し、抽出できない形式は元ファイルをローカルに保持します。

## 数式・Markdown表示（v1.5.1）

- KaTeX 0.19.1によるLaTeX数式の組版表示
- インライン数式: $x^2$ または \(x^2\)
- 別行数式: $$ ... $$ または \[ ... \]
- コードブロック・インラインコード内の数式記号は変換しません。
- 数式レンダラーを読み込めない環境では、元のLaTeX表記をそのまま表示します。
- MarkdownのHTML無効化、リンクスキーム制限、コード内のエスケープ処理は維持しています。
- KaTeXはjsDelivr CDNから読み込みます。CDNへの接続がブロックされている環境では数式の組版表示のみ利用できません。


## Nemotron Auto基盤（v2.1.0）

Nemotron Autoは、Omni・Super VL・Ultraの必須3モデルがNVIDIA NIMの `/v1/models` に存在するときに利用できます。Lightningは高速回答・司令塔の優先モデル、Boltは任意の予備モデルです。Lightningがない場合はSuper VLが司令塔を代行します。

| 役割 | NIMモデルID |
|---|---|
| 高速回答・優先司令塔 | `nvidia/nemotron-3.5-lightning-30b-a3b` |
| 任意の予備モデル | `nvidia/nemotron-3.5-bolt-e4b` |
| マルチモーダル一次解析 | `nvidia/nemotron-3-nano-omni-30b-a3b-reasoning` |
| 高精細ビジョン | `nvidia/nemotron-3.5-super-vl-120b-a12b` |
| 最終統合 | `nvidia/nemotron-3-ultra-550b-a55b` |

- 画像付きの依頼ではSuper VLで一次解析します。低信頼度・判読上の問題・複数画像などのときだけ、Super VLで最大2回追加確認します。音声・動画はOmniで処理します。画像カルテはテキストとして通常フローへ引き継ぎます。
- 画像専用フェーズは最大3ステップ、通常の推論フェーズは別枠で最大5ステップです。画像がなければ従来どおり最大5ステップ。画像がある場合は最大8ステップとなります。
- 画像の読み取りに不確実性が残る場合は未確定箇所を履歴へ明示し、最終回答で推測による補完を避けます。
- タスク分類に応じて、軽い一問一答はLightning（思考オフ）、中程度の説明・分析・数学・コード処理はSuper VL、複雑な証明・複数条件・長文・詳細設計はUltraを標準担当にします。通常の質問では不要な司令塔呼び出しを省略し、計算・時刻・URL取得・コード実行などツール利用が必要な場合だけLightningを司令塔として呼び出します。
- Lightningが使えない場合はSuper VLが司令塔を代行します。Boltは任意扱いで、なくてもAutoを利用できます。ツール要求は重複実行を防ぎ、最大3回に制限します。
- Lightning（利用不可時はSuper VL）がJSONでツール利用など次のアクションを選択します。通常の文章タスクは分類結果から担当モデルへ直接送信し、無駄なモデル往復を減らします。最終回答だけストリーミングします。
- Ultraの最終回答は高思考・大きめの出力枠から開始し、`finish_reason=length` または空回答の場合はUltraの思考量を下げて再試行し、それでも失敗したらSuper VLへ引き継ぎます。SSEの終了理由も記録します。会話履歴には長さ制限を設け、長文で入力枠を使い切らないようにします。
- 数式ツールでは日本語の依頼文と数式を分離し、`expr`には式だけを渡します。日本語が残る入力は誤って計算せず、式を特定できないエラーとして返します。
- 思考量はモデル別の公式パラメータに合わせます。Lightningは `chat_template_kwargs.enable_thinking` と `reasoning_budget`、Bolt/Omniはthinking toggle、Super VLとUltraはそれぞれの公式 `reasoning_effort` enumを使用します。
- 画像はSuper VL、音声・動画はOmniにだけ渡します。解析完了後は元のマルチモーダルpayloadを再送せず、解析結果のテキストを通常担当モデルへ引き継ぎます。
- `tool:calc` はMath.js 15.3.0とNerdamer 2.1.0を組み合わせた計算エンジンです。重いライブラリはメインスレッドへ読み込まず、Web Worker内でのみ初期化して画面描画と計算を分離します。Math.jsは式パーサー、標準数学関数、複素数、分数、BigNumber、行列、配列、単位換算、統計計算を担当し、Nerdamerは記号簡約・展開・因数分解・微分・積分・方程式・連立方程式・極限を担当します。
- 数値積分は適応型Gauss–Kronrod 7/15法。推定誤差・関数評価回数・分割区間数を返します。数値微分は5点中心差分とRichardson外挿を使用します。
- 計算モードはdecimal / exact（分数優先）/ high_precision（64桁BigNumber）。BigNumberモードはライブラリが対応する算術演算を中心に使用し、超越関数まで一律に64桁保証するものではありません。
- JSON指示に加え、`sin(pi/2)`、`integrate(x^2,x)`、`d/dx (x^3)`、簡単なLaTeX分数・平方根などの自由形式入力も受け付けます。記号計算で解けないときは未対応エラーとして返し、架空の式を作りません。
- 計算はWeb Workerで実行します。式の長さ・AST要素数・結果サイズ・積分評価回数・区間数・総和の項数・実行時間に上限を設けます。JavaScriptの`eval`やユーザーコード実行は計算機能に使用しません。
- `tool:time` はブラウザ日時、`tool:fetch_url` はJina Reader、`search_web` はJina Search、`search_papers` はJina SearchにOpenAlex／Crossrefの書誌補完を加えた経路、`search_wikipedia` はJina Search→Jina Readerの経路です。Jina検索で認証・CORS・通信エラーが起きても他エンジンやWorkerへ自動フォールバックしません。NVIDIA推論のWorkerフォールバックとは独立しています。
- `tool:js_eval` はネットワーク・DOM・ストレージAPIを制限したiframe/Worker環境で短時間だけ実行します。ただし、完全なセキュリティ境界を保証する汎用サンドボックスではなく、実行環境に依存します。
- ローカル音声・動画は小さいファイルをdata URLとしてOmniへ渡しますが、Hosted APIでの受け付け可否はモデル・エンドポイントによって異なるため未保証です。HTTPSメディアURLも利用できます。
- Autoと通常チャットの両方に処理過程・判断ログを表示します。使用モデル、思考量、処理段階、フォールバック理由、ツール結果を確認できます。非公開の内部思考の逐語的な内容は取得・表示しません。
- Autoは複数モデルを複数回呼び出すため、通常の単一モデルチャットより応答時間とAPI利用量が増える場合があります。


## v2.1.0: Nemotron Auto高速化

- Lightningを`low`固定の統合プランナーとして1回だけ呼び出し、最終ルート・思考量・`calc_tasks`を同時に決定します。
- 数式タスクはJSONフィールドで分離し、Worker側で日本語・全角文字・未対応LaTeX・関数定義式を事前検証します。不正タスクは再試行せず、最終推論モデルへ引き継ぎます。
- 独立した計算タスクは最大4つのWeb Workerで並列実行します。`calc_tasks: []`ならWorkerを起動しません。
- 通常の数学・コード・分析はSuper VLを標準にし、厳密な一般項の証明など最難関タスクに限りUltraを使用します。計算結果が得られた場合は最終回答の思考量を1段階下げます。
- Ultraの最終回答が空、または出力上限に達した場合は思考量を調整して再試行し、それでも失敗すればSuper VLへ引き継ぎます。
- APIキーは最大4本までブラウザに保存でき、NVIDIA API由来の429時は次のキーへ切り替えます。Cloudflare Worker側のIP単位レート制限は160回/分に設定し、Worker側429はAPIキーを回転せず別のエラーとして扱います。これはNVIDIA側のRPM枠を増やすものではなく、キーごとの利用上限・組織全体の制限に従います。
