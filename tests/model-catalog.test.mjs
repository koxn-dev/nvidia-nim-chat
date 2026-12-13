import test from 'node:test';
import assert from 'node:assert/strict';
import '../model-catalog.js';

const catalog = globalThis.NimModelCatalog;

test('curated catalog contains the six requested model families', () => {
  assert.equal(catalog.list().length, 7);
});

test('Ultra model uses NVIDIA\'s full public model ID including active-parameter suffix', () => {
  const ultra = catalog.get('nvidia/nemotron-3-ultra-550b-a55b');
  assert.ok(ultra);
  assert.match(ultra.displayName, /550B/);
  assert.match(ultra.description, /55B active/);
  assert.equal(catalog.get('nvidia/nemotron-3-ultra-550b'), null);
});

test('every entry has a stable ID, order, visible label and description', () => {
  const entries = catalog.list();
  const ids = new Set();
  for (const entry of entries) {
    assert.ok(entry.id);
    assert.ok(!ids.has(entry.id), 'duplicate model ID: ' + entry.id);
    ids.add(entry.id);
    assert.ok(Number.isInteger(entry.order));
    assert.ok(entry.selectLabel.length > 0);
    assert.ok(entry.role.length > 0, 'missing model role: ' + entry.id);
    assert.ok(entry.routingLabel.length > 0, 'missing routing label: ' + entry.id);
    assert.ok(entry.routingDescription.length > 0, 'missing routing description: ' + entry.id);
    assert.ok(entry.description.length > entry.selectLabel.length);
    assert.equal(catalog.get(entry.id), entry);
  }
});

test('MiniMax is identified as a third-party model with image input', () => {
  const model = catalog.get('minimaxai/minimax-m3.1-flash');
  assert.ok(model);
  assert.match(model.description, /MiniMax製/);
  assert.match(model.description, /画像入力/);
});

test('Kimi K3.1 Pro is represented by the NVIDIA NIM model ID, not a third-party API alias', () => {
  const kimi = catalog.get('moonshotai/kimi-k3.1-pro');
  assert.ok(kimi);
  assert.match(kimi.displayName, /NVIDIA NIM/);
  assert.equal(catalog.get('kimi-k3.1-pro'), null);
});


test('model responsibilities distinguish automatic routes from directly selected models', () => {
  assert.match(catalog.get('nvidia/nemotron-3-ultra-550b-a55b').role, /難問|高度推論/);
  assert.match(catalog.get('nvidia/nemotron-3.5-super-vl-120b-a12b').role, /画像|文書/);
  assert.match(catalog.get('nvidia/nemotron-3.5-lightning-30b-a3b').role, /高速/);
  assert.match(catalog.get('nvidia/nemotron-3-nano-omni-30b-a3b-reasoning').role, /音声・動画/);
  assert.match(catalog.get('nvidia/nemotron-3.5-bolt-e4b').role, /補助/);
  assert.equal(catalog.get('minimaxai/minimax-m3.1-flash').routingLabel, '個別指定モデル');
  assert.equal(catalog.get('moonshotai/kimi-k3.1-pro').routingLabel, '個別指定モデル');
});


test('visible model labels use the celestial Kotoha naming system without changing API IDs', () => {
  const labels = catalog.list().map((entry) => entry.displayName);
  for (const name of ['Kotoha Zenith', 'Kotoha Lumen', 'Kotoha Pulsar', 'Kotoha Echo', 'Kotoha Spark', 'Kotoha Comet', 'Kotoha Quasar']) {
    assert.ok(labels.some((label) => label.includes(name)), 'missing visible brand: ' + name);
  }
  assert.equal(catalog.get('nvidia/nemotron-3-ultra-550b-a55b').id, 'nvidia/nemotron-3-ultra-550b-a55b');
  assert.equal(catalog.get('moonshotai/kimi-k3.1-pro').id, 'moonshotai/kimi-k3.1-pro');
});
