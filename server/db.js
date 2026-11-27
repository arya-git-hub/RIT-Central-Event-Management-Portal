const path = require('path');
const dotenv = require('dotenv');
const mongoose = require('mongoose');

// Load .env from project root first, then server/.env if present
dotenv.config();
dotenv.config({ path: path.join(__dirname, '.env') });

function getMongoUri() {
  const rawUri = process.env.MONGODB_URI;
  const cleaned = rawUri
    ? rawUri.trim().replace(/^(["'])(.*)\1$/, '$2').trim()
    : '';

  if (!cleaned) {
    throw new Error('MONGODB_URI is not configured in environment variables.');
  }

  let parsed;
  try {
    parsed = new URL(cleaned);
  } catch {
    throw new Error(
      'Invalid MONGODB_URI. Set a valid mongodb:// or mongodb+srv:// connection string and URL-encode reserved characters in credentials.'
    );
  }

  if (!['mongodb:', 'mongodb+srv:'].includes(parsed.protocol) || !parsed.hostname) {
    throw new Error('Invalid MONGODB_URI protocol or hostname.');
  }

  if (!parsed.pathname || parsed.pathname === '/') {
    parsed.pathname = '/rit_central_event_portal';
  }

  return parsed.toString();
}

// Reuse cached connection across Vercel serverless invocations
let cached = global.__mongooseCache;
if (!cached) {
  cached = global.__mongooseCache = { conn: null, promise: null };
}

async function connectDB() {
  if (cached.conn && mongoose.connection.readyState === 1) {
    return cached.conn;
  }

  const uri = getMongoUri();

  if (!cached.promise) {
    cached.promise = mongoose
      .connect(uri, {
        bufferCommands: false,
        serverSelectionTimeoutMS: 10000
      })
      .then((mongooseInstance) => mongooseInstance);
  }

  try {
    cached.conn = await cached.promise;
  } catch (error) {
    cached.promise = null;
    throw error;
  }

  return cached.conn;
}

const counterSchema = new mongoose.Schema(
  {
    _id: { type: String, required: true },
    value: { type: Number, default: 0 }
  },
  { versionKey: false }
);

const Counter = mongoose.models.Counter || mongoose.model('Counter', counterSchema);

async function getNextSequence(modelName) {
  const counter = await Counter.findOneAndUpdate(
    { _id: modelName },
    { $inc: { value: 1 } },
    { upsert: true, new: true }
  );
  return counter.value;
}

async function syncSequence(modelName, id) {
  if (typeof id !== 'number' || Number.isNaN(id)) return;
  await Counter.findOneAndUpdate(
    { _id: modelName },
    { $max: { value: id } },
    { upsert: true }
  );
}

module.exports = {
  connectDB,
  getMongoUri,
  getNextSequence,
  syncSequence,
  mongoose
};
