import test from "node:test";
import assert from "node:assert/strict";
import "../image-transport.js";

const policy = globalThis.NimImageTransport;

function dataUrlForBytes(byteLength) {
  const encodedLength = Math.ceil(byteLength / 3) * 4;
  return "data:image/jpeg;base64," + "A".repeat(encodedLength);
}

test("Kimi K3.1 Pro uses inline image data and never assumes NVCF asset references", () => {
  assert.equal(policy.supportsNvcfAssetReferences("moonshotai/kimi-k3.1-pro"), false);
  const result = policy.resolve("moonshotai/kimi-k3.1-pro", dataUrlForBytes(300 * 1024));
  assert.equal(result.mode, "inline");
  assert.equal(result.byteLength, 300 * 1024);
});

test("Kimi K2.5 uses inline images up to the documented 180 KiB threshold", () => {
  assert.equal(policy.resolve("moonshotai/kimi-k2.5", dataUrlForBytes(170 * 1024)).mode, "inline");
  assert.equal(policy.resolve("moonshotai/kimi-k2.5", dataUrlForBytes(190 * 1024)).mode, "nvcf-asset");
});

test("unknown models stay on the conservative inline transport path", () => {
  assert.equal(policy.supportsNvcfAssetReferences("some/unknown-model"), false);
  assert.equal(policy.resolve("some/unknown-model", dataUrlForBytes(450 * 1024)).mode, "inline");
  assert.equal(policy.resolve("some/unknown-model", dataUrlForBytes(520 * 1024)).mode, "unavailable");
});

test("base64 data URL byte length is calculated correctly", () => {
  assert.equal(policy.dataUrlByteLength("data:image/jpeg;base64,YWJj"), 3);
  assert.equal(policy.dataUrlByteLength("data:image/jpeg;base64,YWJjZA=="), 4);
  assert.equal(policy.dataUrlByteLength("https://example.com/image.jpg"), null);
});
