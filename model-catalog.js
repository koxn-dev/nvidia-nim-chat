'use strict';
(function (root) {
  const entries = [
    {
      role: '難問・高度推論・複雑な計画/コーディング',
      routingLabel: '自動振分け対象',
      routingDescription: 'Kotoha自動モードでは、難易度の高い推論・計画・コーディングの主担当。',id: 'nvidia/nemotron-3-ultra-550b-a55b',
      order: 1,
      displayName: 'Kotoha Zenith · Nemotron 3 Ultra 550B',
      selectLabel: 'Kotoha Zenith · 最上位推論',
      description: 'NVIDIAの最上位クラス。550B total / 55B active。複雑な推論、長文脈の分析、コーディング、計画立案、エージェント処理向け。'
    },
    {
      role: '高性能な標準回答・画像/動画/文書理解・ツール連携',
      routingLabel: '自動振分け対象',
      routingDescription: 'Kotoha自動モードでは汎用タスクの主力。画像や文書を含む依頼、ツール連携にも使う。',id: 'nvidia/nemotron-3.5-super-vl-120b-a12b',
      order: 2,
      displayName: 'Kotoha Lumen · Nemotron 3.5 Super VL 120B',
      selectLabel: 'Kotoha Lumen · 画像/動画対応',
      description: '120B total / 12B activeのマルチモーダルモデル。テキスト・画像・動画を入力でき、推論、コーディング、文書理解、ツール利用に対応。'
    },
    {
      role: '高速応答・軽量タスク・軽量エージェント',
      routingLabel: '自動振分け対象',
      routingDescription: 'Kotoha自動モードでは短い質問や軽い処理を高速に担当。',id: 'nvidia/nemotron-3.5-lightning-30b-a3b',
      order: 3,
      displayName: 'Kotoha Pulsar · Nemotron 3.5 Lightning 30B',
      selectLabel: 'Kotoha Pulsar · 高速エージェント',
      description: '30B total / 3B activeのMoEモデル。テキスト中心の高速な処理や、長時間稼働する自律型エージェント、エージェントワークフロー向け。'
    },
    {
      role: '音声・動画の解析（画像・テキストも対応）',
      routingLabel: '音声/動画の自動解析',
      routingDescription: 'Kotoha自動モードでは未解析の音声・動画を先に読み取り、内容をテキスト化・構造化する。',id: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning',
      order: 4,
      displayName: 'Kotoha Echo · Nemotron 3 Nano Omni',
      selectLabel: 'Kotoha Echo · 音声/動画/画像',
      description: '音声・動画・画像・テキストを理解するオムニモーダル推論モデル。OCRや視覚情報を含む入力にも対応。'
    },
    {
      role: '軽量推論・ツール呼び出し（補助担当）',
      routingLabel: '軽量補助モデル',
      routingDescription: '軽量な推論やツール呼び出し向け。標準の最終回答ルートはLightning/Super VL/Ultraを優先する。',id: 'nvidia/nemotron-3.5-bolt-e4b',
      order: 5,
      displayName: 'Kotoha Spark · Nemotron 3.5 Bolt E4B',
      selectLabel: 'Kotoha Spark · Kotoha Spark · 軽量・ツール対応',
      description: 'NVIDIAのコンパクトなテキストモデル。軽量な推論、ツール呼び出し、エージェント型チャットを担当。標準の最終回答ルートでは他のNemotronモデルを優先します。'
    },
    {
      role: 'コーディング・エージェント作業・コンピューター操作',
      routingLabel: '個別指定モデル',
      routingDescription: 'NVIDIA NIM上で個別に選択して使うモデル。Kotoha自動モードの標準振分け対象ではない。',id: 'minimaxai/minimax-m3.1-flash',
      order: 6,
      displayName: 'Kotoha Comet · MiniMax M3.1 Flash',
      selectLabel: 'Kotoha Comet · Kotoha Comet · 画像・エージェント',
      description: 'MiniMax製のマルチモーダルモデル。テキスト・画像入力に対応し、コーディング、エージェントワークフロー、コンピューター操作支援向け。'
    },
    {
      role: '超長文脈（最大100万トークン級）・エージェントコーディング',
      routingLabel: '個別指定モデル',
      routingDescription: 'NVIDIA NIM上で個別に選択して使うモデル。Kotoha自動モードの標準振分け対象ではない。',id: 'moonshotai/kimi-k3.1-pro',
      order: 7,
      displayName: 'Kotoha Quasar · Kimi K3.1 Pro (NVIDIA NIM)',
      selectLabel: 'Kotoha Quasar · 1Mコンテキスト',
      description: 'NVIDIA NIM上で提供されるMoonshot AIのモデル。約100万トークン級の長文脈に対応し、エージェント型コーディング、3Dモデリング、金融分野を得意とする。'
    }
  ].map((entry) => Object.freeze(entry));
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  root.NimModelCatalog = Object.freeze({
    get(id) { return byId.get(String(id || '')) || null; },
    list() { return entries.slice(); }
  });
})(globalThis);
