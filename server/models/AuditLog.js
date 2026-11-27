const mongoose = require('mongoose');
const { getNextSequence, syncSequence } = require('../db');

const auditLogSchema = new mongoose.Schema(
  {
    id: {
      type: Number,
      unique: true
    },
    timestamp: {
      type: Date,
      default: Date.now
    },
    user: {
      type: String,
      required: true
    },
    department: {
      type: String,
      required: true
    },
    ip: {
      type: String,
      default: '127.0.0.1'
    },
    env: {
      type: String,
      default: 'Server'
    },
    action: {
      type: String,
      required: true
    },
    details: {
      type: String,
      default: ''
    }
  },
  {
    versionKey: false
  }
);

auditLogSchema.pre('save', async function assignAuditId() {
  if (this.id === undefined || this.id === null) {
    this.id = await getNextSequence('AuditLog');
  } else if (this.isNew) {
    await syncSequence('AuditLog', this.id);
  }
});

module.exports = mongoose.models.AuditLog || mongoose.model('AuditLog', auditLogSchema);
