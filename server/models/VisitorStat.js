const mongoose = require('mongoose');
const { getNextSequence, syncSequence } = require('../db');

const visitorStatSchema = new mongoose.Schema(
  {
    id: {
      type: Number,
      unique: true
    },
    date: {
      type: String,
      required: true,
      unique: true
    },
    daily_visitors: { type: Number, default: 0 },
    direct_traffic: { type: Number, default: 0 },
    campus_wifi: { type: Number, default: 0 },
    social_media: { type: Number, default: 0 },
    google_search: { type: Number, default: 0 },
    qr_code_scans: { type: Number, default: 0 }
  },
  {
    versionKey: false
  }
);

visitorStatSchema.pre('save', async function assignStatId() {
  if (this.id === undefined || this.id === null) {
    this.id = await getNextSequence('VisitorStat');
  } else if (this.isNew) {
    await syncSequence('VisitorStat', this.id);
  }
});

module.exports = mongoose.models.VisitorStat || mongoose.model('VisitorStat', visitorStatSchema);
