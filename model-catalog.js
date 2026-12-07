'use strict';
(function (root) {
  const entries = [
    {
      id: 'nvidia/nemotron-3-ultra-550b-a55b',
      order: 1,
      displayName: 'Nemotron 3 Ultra 550B (55B active)',
      selectLabel: 'Nemotron 3 Ultra 550B · 最上位推論',
      description: 'NVIDIAの最上位クラス。550B total / 55B active。複雑な推論、長文脈の分析、コーディング、計画立案、エージェント処理向け。'
    },
    {
      id: 'nvidia/nemotron-3.5-super-vl-120b-a12b',
      order: 2,
      displayName: 'Nemotron 3.5 Super VL 120B-A12B',
      selectLabel: 'Nemotron 3.5 Super VL 120B · 画像/動画対応',
      description: '120B total / 12B activeのマルチモーダルモデル。テキスト・画像・動画を入力でき、推論、コーディング、文書理解、ツール利用に対応。'
    },
    {
      id: 'nvidia/nemotron-3.5-lightning-30b-a3b',
      order: 3,
      displayName: 'Nemotron 3.5 Lightning 30B-A3B',
      selectLabel: 'Nemotron 3.5 Lightning 30B · 高速エージェント',
      description: '30B total / 3B activeのMoEモデル。テキスト中心の高速な処理や、長時間稼働する自律型エージェント、エージェントワークフロー向け。'
    },
    {
      id: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning',
      order: 4,
      displayName: 'Nemotron 3 Nano Omni 30B-A3B Reasoning',
      selectLabel: 'Nemotron 3 Nano Omni 30B · 音声/動画/画像',
      description: '音声・動画・画像・テキストを理解するオムニモーダル推論モデル。OCRや視覚情報を含む入力にも対応。'
    },
    {
      id: 'nvidia/nemotron-3.5-bolt-e4b',
      order: 5,
      displayName: 'Nemotron 3.5 Bolt E4B',
      selectLabel: 'Nemotron 3.5 Bolt E4B · 軽量・ツール対応',
      description: '小型テキストモデル。公開モデルカードではカスタマイズ・追加学習が主な用途。Autoでは軽い一問一答の高速候補に限定し、失敗時はSuper VLへフォールバック。'
    },
    {
      id: 'minimaxai/minimax-m3.1-flash',
      order: 6,
      displayName: 'MiniMax M3.1 Flash',
      selectLabel: 'MiniMax M3.1 Flash · 画像・エージェント',
      description: 'MiniMax製のサードパーティモデル。テキスト・画像入力に対応し、コーディング、エージェントワークフロー、コンピューター操作支援向け。428B total / 23B active。'
    },
    {
      id: 'moonshotai/kimi-k3.1-pro',
      order: 7,
      displayName: 'Kimi K3.1 Pro · NVIDIA NIM',
      selectLabel: 'Kimi K3.1 Pro · 1Mコンテキスト',
      description: 'NVIDIA NIM上で提供されるMoonshot AIのマルチモーダルモデル。API一覧に表示され、実際の推論リクエストが成功した場合にのみ利用可能モデルとして選択できます。'
    }
  ].map((entry) => Object.freeze(entry));
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  root.NimModelCatalog = Object.freeze({
    get(id) { return byId.get(String(id || '')) || null; },
    list() { return entries.slice(); }
  });
})(globalThis);
