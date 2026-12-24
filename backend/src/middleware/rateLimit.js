const config = require('../config/env');

/**
 * 整理番号照会API向けレート制限（ブルートフォース対策）
 * IPアドレス単位で一定時間内のリクエスト数を制限し、超過時は 429 Too Many Requests を返却する。
 */
function createRateLimiter(options = {}) {
  const windowMs = options.windowMs || config.publicRateLimitWindowMs;
  const max = options.max || config.publicRateLimitMax;
  const store = new Map();

  // メモリリーク防止のため期限切れエントリを定期掃除
  const cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of store.entries()) {
      if (entry.resetAt <= now) {
        store.delete(key);
      }
    }
  }, Math.max(windowMs, 30000));
  if (cleanupTimer.unref) {
    cleanupTimer.unref();
  }

  return function rateLimitMiddleware(req, res, next) {
    const key = req.ip || req.socket?.remoteAddress || 'unknown';
    const now = Date.now();
    let entry = store.get(key);

    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      store.set(key, entry);
    }

    entry.count += 1;
    const remaining = Math.max(0, max - entry.count);

    res.setHeader('X-RateLimit-Limit', String(max));
    res.setHeader('X-RateLimit-Remaining', String(remaining));
    res.setHeader('X-RateLimit-Reset', String(Math.ceil(entry.resetAt / 1000)));

    if (entry.count > max) {
      const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        error: {
          code: 'TOO_MANY_REQUESTS',
          message: '短時間に多数のリクエストが行われました。しばらく待ってから再度お試しください。',
          retryAfterSeconds: retryAfterSec,
        },
      });
    }

    return next();
  };
}

module.exports = { createRateLimiter };
