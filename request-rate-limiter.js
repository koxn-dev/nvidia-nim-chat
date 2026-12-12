'use strict';
(function (root) {
  const WINDOW_MS = 60_000;
  const MAX_PER_MINUTE = 40;

  function normalizeLimit(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return MAX_PER_MINUTE;
    return Math.max(1, Math.min(MAX_PER_MINUTE, Math.floor(number)));
  }

  function abortError() {
    const error = new Error('リクエスト上限の待機中に停止されました');
    error.name = 'AbortError';
    return error;
  }

  function wait(ms, signal) {
    return new Promise((resolve, reject) => {
      if (signal && signal.aborted) {
        reject(abortError());
        return;
      }
      let timer;
      const cleanup = () => {
        if (signal) signal.removeEventListener('abort', onAbort);
      };
      const onAbort = () => {
        clearTimeout(timer);
        cleanup();
        reject(abortError());
      };
      timer = setTimeout(() => {
        cleanup();
        resolve();
      }, ms);
      if (signal) signal.addEventListener('abort', onAbort, { once: true });
    });
  }

  function create(limit, options = {}) {
    const max = normalizeLimit(limit);
    const windowMs = Number.isFinite(options.windowMs) && options.windowMs > 0
      ? Math.floor(options.windowMs)
      : WINDOW_MS;
    const now = typeof options.now === 'function' ? options.now : Date.now;
    const sleep = typeof options.sleep === 'function' ? options.sleep : wait;
    let requests = [];

    async function acquire(signal, onWait) {
      while (true) {
        if (signal && signal.aborted) throw abortError();
        const current = now();
        requests = requests.filter((timestamp) => current - timestamp < windowMs);
        if (requests.length < max) {
          requests.push(current);
          return { limit: max, used: requests.length, remaining: max - requests.length };
        }
        const waitMs = Math.max(1, windowMs - (current - requests[0]));
        if (typeof onWait === 'function') onWait(waitMs);
        await sleep(waitMs, signal);
      }
    }

    function stats() {
      const current = now();
      requests = requests.filter((timestamp) => current - timestamp < windowMs);
      return { limit: max, used: requests.length, remaining: Math.max(0, max - requests.length), windowMs };
    }

    return Object.freeze({ acquire, stats, limit: max, windowMs });
  }

  root.NimRequestRateLimiter = Object.freeze({
    create,
    normalizeLimit,
    MAX_PER_MINUTE,
    WINDOW_MS
  });
})(globalThis);
