const mongoose = require('mongoose');
const { getNextSequence, syncSequence } = require('../db');

const registrationSchema = new mongoose.Schema(
  {
    id: {
      type: Number,
      unique: true
    },
    event: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Event',
      required: true
    },
    event_id: {
      type: Number,
      required: true
    },
    name: {
      type: String,
      required: true,
      trim: true
    },
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true
    },
    department: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Department',
      default: null
    },
    department_id: {
      type: Number,
      required: true
    },
    ticket_id: {
      type: String,
      required: true,
      unique: true
    },
    paid: {
      type: Boolean,
      default: false
    },
    tx_id: {
      type: String,
      default: null
    },
    checked_in: {
      type: Boolean,
      default: false
    }
  },
  {
    timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
    versionKey: false
  }
);

registrationSchema.pre('save', async function assignRegId() {
  if (this.id === undefined || this.id === null) {
    this.id = await getNextSequence('Registration');
  } else if (this.isNew) {
    await syncSequence('Registration', this.id);
  }
});

module.exports = mongoose.models.Registration || mongoose.model('Registration', registrationSchema);
