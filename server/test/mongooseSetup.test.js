const assert = require('node:assert/strict');
const { test } = require('node:test');

process.env.NODE_ENV = 'test';

const User = require('../models/User');
const Event = require('../models/Event');
const Department = require('../models/Department');
const { getMongoUri } = require('../db');
const { getJwtSecret } = require('../middleware/auth');

test('getMongoUri throws when MONGODB_URI is missing', () => {
  const original = process.env.MONGODB_URI;
  delete process.env.MONGODB_URI;
  try {
    assert.throws(() => getMongoUri(), /MONGODB_URI is not configured/);
  } finally {
    if (original !== undefined) process.env.MONGODB_URI = original;
  }
});

test('getJwtSecret returns null when JWT_SECRET is unset (no hardcoded secret)', () => {
  const original = process.env.JWT_SECRET;
  delete process.env.JWT_SECRET;
  try {
    assert.equal(getJwtSecret(), null);
  } finally {
    if (original !== undefined) process.env.JWT_SECRET = original;
  }
});

test('Mongoose schemas validate Department, User, and Event fields', async () => {
  const dept = new Department({
    id: 1,
    code: 'cse',
    name: 'Computer Science and Engineering'
  });
  await dept.validate();
  assert.equal(dept.code, 'CSE');

  const user = new User({
    id: 1,
    username: 'superadmin',
    password: 'StrongTestPassword123',
    full_name: 'Super Administrator',
    role: 'super_admin'
  });
  await user.validate();

  const event = new Event({
    id: 1,
    title: 'Tech Symposium',
    description: 'Annual department symposium',
    department: dept._id,
    department_id: dept.id,
    date: '2026-10-15',
    venue: 'Main Auditorium',
    status: 'Published'
  });
  await event.validate();
  assert.equal(event.event_date, '2026-10-15');
  assert.equal(event.registration_deadline, '2026-10-15');
});

test('Express app reports 503 JSON on /api/health when MONGODB_URI is not configured', async (t) => {
  const originalEnv = process.env.NODE_ENV;
  const originalUri = process.env.MONGODB_URI;
  const originalJwt = process.env.JWT_SECRET;

  process.env.NODE_ENV = 'test';
  delete process.env.MONGODB_URI;
  delete process.env.JWT_SECRET;

  const app = require('../server');
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });

  t.after(() => {
    process.env.NODE_ENV = originalEnv;
    if (originalUri !== undefined) process.env.MONGODB_URI = originalUri;
    if (originalJwt !== undefined) process.env.JWT_SECRET = originalJwt;
    return new Promise((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const healthRes = await fetch(`${baseUrl}/api/health`);
  assert.equal(healthRes.status, 503);
  const healthBody = await healthRes.json();
  assert.equal(healthBody.status, 'error');
  assert.equal(healthBody.database, 'disconnected');

  const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'superadmin', password: 'test' })
  });
  assert.equal(loginRes.status, 503);
});
