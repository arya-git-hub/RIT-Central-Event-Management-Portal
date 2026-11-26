const { rateLimit } = require('express-rate-limit');

function createRateLimiter({ windowMs, limit, errorMessage }) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    handler(_req, res) {
      res.status(429).json({ error: errorMessage });
    }
  });
}

const apiRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  errorMessage: 'Too many requests. Please try again later.'
});

const loginRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  errorMessage: 'Too many login attempts. Please try again later.'
});

module.exports = { apiRateLimiter, loginRateLimiter, createRateLimiter };
