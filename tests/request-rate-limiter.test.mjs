import test from "node:test";
import assert from "node:assert/strict";
import "../request-rate-limiter.js";

const limiterApi = globalThis.NimRequestRateLimiter;

test("request limiter clamps the configured rate to 1..40 per minute", () => {
  assert.equal(limiterApi.normalizeLimit(0), 1);
  assert.equal(limiterApi.normalizeLimit(12.8), 12);
  assert.equal(limiterApi.normalizeLimit(99), 40);
  assert.equal(limiterApi.create(99).limit, 40);
});

test("request limiter allows no more than the configured number in a rolling window", async () => {
  let clock = 1_000;
  const limiter = limiterApi.create(2, {
    now: () => clock,
    windowMs: 60_000,
    sleep: async (ms, signal) => {
      if (signal && signal.aborted) {
        const error = new Error("aborted");
        error.name = "AbortError";
        throw error;
      }
      clock += ms;
    }
  });

  await limiter.acquire();
  await limiter.acquire();
  assert.equal(limiter.stats().used, 2);
  const before = clock;
  await limiter.acquire();
  assert.equal(clock - before, 60_000);
  assert.equal(limiter.stats().used, 1);
});

test("waiting for a request slot can be cancelled", async () => {
  const limiter = limiterApi.create(1, { windowMs: 60_000 });
  await limiter.acquire();
  const controller = new AbortController();
  const pending = limiter.acquire(controller.signal);
  controller.abort();
  await assert.rejects(pending, (error) => error.name === "AbortError");
});
