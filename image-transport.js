'use strict';
(function (root) {
  const ASSET_REFERENCE_MODELS = new Set([
    "moonshotai/kimi-k2.5"
  ]);
  const NVCF_INLINE_LIMIT = 180 * 1024;
  const DEFAULT_INLINE_LIMIT = 480 * 1024;

  function supportsNvcfAssetReferences(modelId) {
    return ASSET_REFERENCE_MODELS.has(String(modelId || "").toLowerCase());
  }

  function inlineLimitForModel(modelId) {
    return supportsNvcfAssetReferences(modelId) ? NVCF_INLINE_LIMIT : DEFAULT_INLINE_LIMIT;
  }

  function dataUrlByteLength(dataUrl) {
    if (typeof dataUrl !== "string") return null;
    const match = /^data:[^,]*;base64,([A-Za-z0-9+/]*={0,2})$/i.exec(dataUrl);
    if (!match) return null;
    const encoded = match[1];
    const padding = encoded.endsWith("==") ? 2 : encoded.endsWith("=") ? 1 : 0;
    return Math.max(0, Math.floor(encoded.length * 3 / 4) - padding);
  }

  function resolve(modelId, dataUrl) {
    const byteLength = dataUrlByteLength(dataUrl);
    const supportsAssets = supportsNvcfAssetReferences(modelId);
    if (supportsAssets && (byteLength === null || byteLength > NVCF_INLINE_LIMIT)) {
      return { mode: "nvcf-asset", byteLength };
    }
    if (byteLength !== null && byteLength <= DEFAULT_INLINE_LIMIT) {
      return { mode: "inline", byteLength };
    }
    return { mode: "unavailable", byteLength };
  }

  root.NimImageTransport = Object.freeze({
    supportsNvcfAssetReferences,
    inlineLimitForModel,
    dataUrlByteLength,
    resolve,
    limits: Object.freeze({
      nvcfInlineBytes: NVCF_INLINE_LIMIT,
      defaultInlineBytes: DEFAULT_INLINE_LIMIT
    })
  });
})(globalThis);
