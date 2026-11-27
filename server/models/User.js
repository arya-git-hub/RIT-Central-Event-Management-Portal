const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { getNextSequence, syncSequence } = require('../db');

const userSchema = new mongoose.Schema(
  {
    id: {
      type: Number,
      unique: true
    },
    username: {
      type: String,
      required: [true, 'Username is required.'],
      unique: true,
      trim: true
    },
    password: {
      type: String,
      required: [true, 'Password is required.']
    },
    full_name: {
      type: String,
      required: [true, 'Full name is required.'],
      trim: true
    },
    role: {
      type: String,
      enum: ['super_admin', 'dept_admin'],
      default: 'dept_admin'
    },
    department: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Department',
      default: null
    },
    department_id: {
      type: Number,
      default: null
    }
  },
  {
    timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
    versionKey: false
  }
);

userSchema.pre('save', async function hashAndAssignId() {
  if (this.id === undefined || this.id === null) {
    this.id = await getNextSequence('User');
  } else if (this.isNew) {
    await syncSequence('User', this.id);
  }

  if (this.isModified('password') && !/^\$2[aby]\$\d{2}\$/.test(this.password)) {
    this.password = await bcrypt.hash(this.password, 10);
  }
});

userSchema.methods.comparePassword = function comparePassword(candidatePassword) {
  return bcrypt.compare(candidatePassword, this.password);
};

module.exports = mongoose.models.User || mongoose.model('User', userSchema);
