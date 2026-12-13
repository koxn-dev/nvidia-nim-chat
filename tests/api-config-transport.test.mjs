import test from "node:test";
import assert from "node:assert/strict";
import "../api-config.js";

const config = globalThis.NimApiConfig;

test("default NVIDIA API calls prefer direct Pages-to-NVIDIA fetch", async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    return Response.json({ data: [] });
  };
  const result = await config.fetchWithFallback("models", { headers: { Authorization: "Bearer test" } }, config.DEFAULT_API_BASE, fetchImpl);
  assert.equal(result.transport, "direct");
  assert.equal(result.response.status, 200);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, config.DIRECT_API_BASE + "/models");
  assert.equal(calls[0].init.mode, "cors");
  assert.equal(calls[0].init.credentials, "omit");
});

test("CORS/network TypeError falls back to the configured Worker endpoint", async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    if (calls.length === 1) throw new TypeError("Failed to fetch");
    return Response.json({ data: [] });
  };
  const result = await config.fetchWithFallback("models", {}, config.DEFAULT_API_BASE, fetchImpl);
  assert.equal(result.transport, "worker-fallback");
  assert.equal(result.response.status, 200);
  assert.equal(calls.length, 2);
  assert.equal(calls[1].url, config.DEFAULT_API_BASE + "/models");
});

test("HTTP/API errors remain visible and do not silently change transports", async () => {
  const calls = [];
  const fetchImpl = async url => {
    calls.push(url);
    return Response.json({ error: "unauthorized" }, { status: 401 });
  };
  const result = await config.fetchWithFallback("models", {}, config.DEFAULT_API_BASE, fetchImpl);
  assert.equal(result.transport, "direct");
  assert.equal(result.response.status, 401);
  assert.equal(calls.length, 1);
});

test("aborted direct requests are never retried through Worker", async () => {
  const controller = new AbortController();
  controller.abort();
  let calls = 0;
  const fetchImpl = async () => {
    calls++;
    const error = new Error("aborted");
    error.name = "AbortError";
    throw error;
  };
  await assert.rejects(() => config.fetchWithFallback("models", { signal: controller.signal }, config.DEFAULT_API_BASE, fetchImpl), /aborted/);
  assert.equal(calls, 1);
});

test("custom API Base URL bypasses the NVIDIA default direct endpoint", async () => {
  const calls = [];
  const customBase = "https://api.example.com/v1";
  const fetchImpl = async url => {
    calls.push(url);
    return Response.json({ data: [] });
  };
  const result = await config.fetchWithFallback("models", {}, customBase, fetchImpl);
  assert.equal(result.transport, "custom");
  assert.deepEqual(calls, [customBase + "/models"]);
});
