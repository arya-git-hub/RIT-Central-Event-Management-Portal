const assert = require('node:assert/strict');
const express = require('express');
const { test } = require('node:test');
const { createRateLimiter } = require('../middleware/rateLimit');

test('returns JSON 429 after the configured request limit', async t => {
  const app = express();
  app.use(createRateLimiter({
    windowMs: 60_000,
    limit: 2,
    errorMessage: 'Test limit exceeded.'
  }));
  app.get('/api/test', (_req, res) => res.json({ ok: true }));

  const server = await new Promise(resolve => {
    const listeningServer = app.listen(0, '127.0.0.1', () => resolve(listeningServer));
  });
  t.after(() => new Promise((resolve, reject) => {
    server.close(error => error ? reject(error) : resolve());
  }));

  const url = `http://127.0.0.1:${server.address().port}/api/test`;
  const firstResponse = await fetch(url);
  const secondResponse = await fetch(url);
  const limitedResponse = await fetch(url);

  assert.equal(firstResponse.status, 200);
  assert.equal(secondResponse.status, 200);
  assert.equal(limitedResponse.status, 429);
  assert.deepEqual(await limitedResponse.json(), { error: 'Test limit exceeded.' });
  assert.ok(limitedResponse.headers.has('ratelimit-policy'));
});
