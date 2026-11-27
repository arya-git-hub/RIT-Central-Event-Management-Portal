const mongoose = require('mongoose');
const { getNextSequence, syncSequence } = require('../db');

const notificationSchema = new mongoose.Schema(
  {
    id: {
      type: Number,
      unique: true
    },
    title: {
      type: String,
      required: true,
      trim: true
    },
    message: {
      type: String,
      required: true,
      trim: true
    },
    role_target: {
      type: String,
      default: 'all'
    },
    department_id: {
      type: Number,
      default: null
    },
    is_read: {
      type: Boolean,
      default: false
    }
  },
  {
    timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
    versionKey: false
  }
);

notificationSchema.pre('save', async function assignNotifId() {
  if (this.id === undefined || this.id === null) {
    this.id = await getNextSequence('Notification');
  } else if (this.isNew) {
    await syncSequence('Notification', this.id);
  }
});

module.exports = mongoose.models.Notification || mongoose.model('Notification', notificationSchema);
