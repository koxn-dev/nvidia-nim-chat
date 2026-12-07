import test from "node:test";
import assert from "node:assert/strict";
import "../nvcf.js";

const { getAssetReferences, serializeAssetMessages } = globalThis.NimNvcf;
const one = "123e4567-e89b-12d3-a456-426614174000";
const two = "123e4567-e89b-12d3-a456-426614174001";

test("collects unique NVCF asset IDs from all messages", () => {
  const messages = [
    { role: "user", content: [
      { type: "text", text: "describe" },
      { type: "image_url", image_url: { url: `data:image/jpeg;asset_id,${one}` } }
    ] },
    { role: "user", content: [
      { type: "image_url", image_url: { url: `data:image/png;asset_id,${one}` } },
      { type: "image_url", image_url: { url: `data:image/png;asset_id,${two}` } }
    ] }
  ];
  assert.equal(getAssetReferences(messages), `${one},${two}`);
});

test("serializes asset-bearing user content using documented HTML media tags", () => {
  const messages = [{
    role: "user",
    content: [
      { type: "text", text: "What is in this?" },
      { type: "image_url", image_url: { url: `data:image/jpeg;asset_id,${one}` } },
      { type: "image_url", image_url: { url: "data:image/jpeg;base64,abc" } },
      { type: "video_url", video_url: { url: "https://example.com/v.mp4?x=1&y=2" } }
    ]
  }];
  const result = serializeAssetMessages(messages);
  const expected = [
    "What is in this?",
    `<img src="data:image/jpeg;asset_id,${one}" />`,
    '<img src="data:image/jpeg;base64,abc" />',
    '<video src="https://example.com/v.mp4?x=1&amp;y=2"></video>'
  ].join("\n");
  assert.equal(result[0].content, expected);
});

test("leaves messages without NVCF assets unchanged", () => {
  const message = { role: "user", content: [
    { type: "text", text: "hi" },
    { type: "image_url", image_url: { url: "data:image/jpeg;base64,abc" } }
  ] };
  assert.equal(getAssetReferences([message]), "");
  assert.equal(serializeAssetMessages([message])[0], message);
});

test("rejects asset reference headers exceeding NVIDIA's 370 character limit", () => {
  const messages = Array.from({ length: 11 }, (_, index) => ({
    role: "user",
    content: [{ type: "image_url", image_url: { url:
      `data:image/jpeg;asset_id,123e4567-e89b-12d3-a456-4266141740${index.toString(16).padStart(2, "0")}` } }]
  }));
  assert.throws(() => getAssetReferences(messages), /多すぎます/);
});
