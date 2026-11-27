const mongoose = require('mongoose');
const { getNextSequence, syncSequence } = require('../db');

const eventSchema = new mongoose.Schema(
  {
    id: {
      type: Number,
      unique: true
    },
    title: {
      type: String,
      required: [true, 'Event title is required.'],
      trim: true
    },
    description: {
      type: String,
      default: '',
      trim: true
    },
    department: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Department',
      required: [true, 'Department is required.']
    },
    department_id: {
      type: Number,
      required: true
    },
    academic_year: {
      type: String,
      default: () => {
        const y = new Date().getFullYear();
        return `${y}-${y + 1}`;
      },
      trim: true
    },
    category: {
      type: String,
      default: 'Technical',
      trim: true
    },
    date: {
      type: String,
      required: [true, 'Event date is required.']
    },
    event_date: {
      type: String,
      required: [true, 'Event date is required.']
    },
    event_time: {
      type: String,
      default: '10:00'
    },
    venue: {
      type: String,
      required: [true, 'Event venue is required.'],
      trim: true
    },
    registration_deadline: {
      type: String
    },
    registration_link: {
      type: String,
      default: null
    },
    payment_qr: {
      type: String,
      default: null
    },
    fees: {
      type: String,
      default: 'Free'
    },
    faculty_coordinator: {
      type: String,
      default: null
    },
    student_coordinator: {
      type: String,
      default: null
    },
    contact_1: {
      type: String,
      default: null
    },
    contact_2: {
      type: String,
      default: null
    },
    contact_3: {
      type: String,
      default: null
    },
    poster_image: {
      type: String,
      default: 'https://images.unsplash.com/photo-1540575467063-178a50c2df87?w=800'
    },
    brochure_url: {
      type: String,
      default: null
    },
    video_url: {
      type: String,
      default: null
    },
    rules: {
      type: String,
      default: null
    },
    eligibility: {
      type: String,
      default: null
    },
    schedule: {
      type: String,
      default: null
    },
    sponsors: {
      type: String,
      default: null
    },
    winners: {
      type: String,
      default: null
    },
    faqs: {
      type: String,
      default: null
    },
    status: {
      type: String,
      enum: ['Draft', 'Pending Approval', 'Published', 'Rejected'],
      default: 'Published'
    },
    rejection_reason: {
      type: String,
      default: null
    },
    views: {
      type: Number,
      default: 0
    },
    downloads: {
      type: Number,
      default: 0
    }
  },
  {
    timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
    versionKey: false
  }
);

eventSchema.pre('validate', function syncDateFields() {
  if (!this.event_date && this.date) {
    this.event_date = this.date;
  } else if (!this.date && this.event_date) {
    this.date = this.event_date;
  }
  if (!this.registration_deadline && this.event_date) {
    this.registration_deadline = this.event_date;
  }
});

eventSchema.pre('save', async function assignEventId() {
  if (this.id === undefined || this.id === null) {
    this.id = await getNextSequence('Event');
  } else if (this.isNew) {
    await syncSequence('Event', this.id);
  }
});

module.exports = mongoose.models.Event || mongoose.model('Event', eventSchema);
