const mongoose = require('mongoose');
const { getNextSequence, syncSequence } = require('../db');

const departmentSchema = new mongoose.Schema(
  {
    id: {
      type: Number,
      unique: true
    },
    code: {
      type: String,
      required: [true, 'Department code is required.'],
      unique: true,
      uppercase: true,
      trim: true
    },
    name: {
      type: String,
      required: [true, 'Department name is required.'],
      trim: true
    },
    banner_image: {
      type: String,
      default: 'https://images.unsplash.com/photo-1523050854058-8df90110c9f1?w=1200'
    },
    description: {
      type: String,
      default: 'Academic Department',
      trim: true
    }
  },
  {
    timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
    versionKey: false
  }
);

departmentSchema.pre('save', async function assignDepartmentId() {
  if (this.id === undefined || this.id === null) {
    this.id = await getNextSequence('Department');
  } else if (this.isNew) {
    await syncSequence('Department', this.id);
  }
});

module.exports = mongoose.models.Department || mongoose.model('Department', departmentSchema);
