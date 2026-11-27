const express = require('express');
const jwt = require('jsonwebtoken');
const router = express.Router();

const Event = require('../models/Event');
const Department = require('../models/Department');
const Registration = require('../models/Registration');
const AuditLog = require('../models/AuditLog');
const Notification = require('../models/Notification');
const { getJwtSecret, authenticateToken, requireSuperAdmin, requireDeptAdminOrSuperAdmin } = require('../middleware/auth');
const { findByIdOrNumericId, resolveDepartment, escapeRegex } = require('../utils/resolveDocument');

function serializeValue(val) {
  if (val === undefined || val === null || val === '') return null;
  return typeof val === 'object' ? JSON.stringify(val) : String(val);
}

// GET /api/events - List events with filtering & search
router.get('/', async (req, res) => {
  try {
    const {
      search,
      department_id,
      department,
      academic_year,
      category,
      status,
      month,
      date,
      limit,
      sort
    } = req.query;

    const token = req.headers.authorization && req.headers.authorization.split(' ')[1];
    const jwtSecret = getJwtSecret();
    let viewer = null;
    if (token && jwtSecret) {
      try {
        viewer = jwt.verify(token, jwtSecret);
      } catch {
        viewer = null;
      }
    }

    const filter = {};

    if (viewer && viewer.role === 'super_admin') {
      if (status) filter.status = status;
    } else if (viewer && viewer.role === 'dept_admin') {
      filter.department_id = viewer.department_id;
      if (status) filter.status = status;
    } else {
      filter.status = 'Published';
    }

    if ((department_id || department) && (!viewer || viewer.role === 'super_admin')) {
      const deptDoc = await resolveDepartment(Department, department, department_id);
      if (deptDoc) {
        filter.department = deptDoc._id;
      } else if (department_id && /^\d+$/.test(String(department_id))) {
        filter.department_id = Number(department_id);
      } else {
        return res.json([]);
      }
    }

    if (academic_year) filter.academic_year = academic_year;
    if (category) filter.category = category;
    if (date) filter.event_date = date;

    if (month) {
      const paddedMonth = escapeRegex(String(month).padStart(2, '0'));
      filter.event_date = { $regex: `-${paddedMonth}-` };
    }

    if (search && search.trim() !== '') {
      const regex = new RegExp(escapeRegex(search.trim()), 'i');
      filter.$or = [
        { title: regex },
        { description: regex },
        { venue: regex },
        { faculty_coordinator: regex },
        { student_coordinator: regex }
      ];
    }

    const sortOption = sort === 'date_asc' ? { event_date: 1 } : { event_date: -1 };
    let query = Event.find(filter)
      .populate('department', 'id code name')
      .sort(sortOption);

    if (limit) {
      const parsedLimit = parseInt(limit, 10);
      if (!Number.isNaN(parsedLimit) && parsedLimit > 0) {
        query = query.limit(parsedLimit);
      }
    }

    const events = await query.lean();
    const eventIds = events.map(e => e._id);
    const regCounts = eventIds.length
      ? await Registration.aggregate([
          { $match: { event: { $in: eventIds } } },
          { $group: { _id: '$event', count: { $sum: 1 } } }
        ])
      : [];

    const regCountMap = new Map(regCounts.map(item => [String(item._id), item.count]));

    const formatted = events.map(e => ({
      ...e,
      date: e.date || e.event_date,
      registration_count: regCountMap.get(String(e._id)) || 0
    }));

    res.json(formatted);
  } catch (error) {
    console.error('Error fetching events:', error);
    res.status(500).json({ error: 'Failed to retrieve events.' });
  }
});

// GET /api/events/latest - Get latest uploaded events
router.get('/latest', async (req, res) => {
  try {
    const latestEvents = await Event.find({ status: 'Published' })
      .populate('department', 'id code name')
      .sort({ created_at: -1 })
      .limit(6)
      .lean();

    res.json(latestEvents);
  } catch (error) {
    console.error('Error fetching latest events:', error);
    res.status(500).json({ error: 'Failed to retrieve latest events.' });
  }
});

// GET /api/events/:id - Event details + increment view counter
router.get('/:id', async (req, res) => {
  try {
    const event = await findByIdOrNumericId(Event, req.params.id);
    if (!event) {
      return res.status(404).json({ error: 'Event not found.' });
    }

    await event.populate('department');
    const regCount = await Registration.countDocuments({ event: event._id });

    Event.updateOne({ _id: event._id }, { $inc: { views: 1 } })
      .catch(err => console.error('Failed to increment views:', err));

    const obj = event.toObject();
    res.json({
      ...obj,
      date: obj.date || obj.event_date,
      views: (obj.views || 0) + 1,
      registration_count: regCount
    });
  } catch (error) {
    console.error('Error retrieving event details:', error);
    res.status(500).json({ error: 'Failed to retrieve event details.' });
  }
});

// POST /api/events - Create new event (Coordinator or Super Admin)
router.post('/', authenticateToken, requireDeptAdminOrSuperAdmin, async (req, res) => {
  try {
    const {
      title,
      description,
      department,
      department_id,
      academic_year,
      category,
      fees,
      date,
      event_date,
      event_time,
      venue,
      registration_deadline,
      registration_link,
      payment_qr,
      faculty_coordinator,
      student_coordinator,
      contact_1,
      contact_2,
      contact_3,
      poster_image,
      brochure_url,
      video_url,
      rules,
      eligibility,
      schedule,
      sponsors,
      winners,
      faqs,
      status
    } = req.body;

    const resolvedDate = event_date || date;
    const deptDoc = await resolveDepartment(Department, department, department_id);

    if (!title || !deptDoc || !resolvedDate || !venue) {
      return res.status(400).json({
        error: 'Missing required event parameters (title, valid department, date, and venue are required).'
      });
    }

    if (req.user.role !== 'super_admin' && req.user.department_id !== deptDoc.id) {
      return res.status(403).json({ error: 'You can only create events for your assigned department.' });
    }

    const newEvent = await Event.create({
      title: title.trim(),
      description: description ? description.trim() : '',
      department: deptDoc._id,
      department_id: deptDoc.id,
      academic_year: academic_year ? academic_year.trim() : `${new Date().getFullYear()}-${new Date().getFullYear() + 1}`,
      category: category || 'Technical',
      fees: fees ? fees.trim() : 'Free',
      date: resolvedDate,
      event_date: resolvedDate,
      event_time: event_time || '10:00',
      venue: venue.trim(),
      registration_deadline: registration_deadline || resolvedDate,
      registration_link: registration_link ? registration_link.trim() : null,
      payment_qr: payment_qr ? payment_qr.trim() : null,
      faculty_coordinator: faculty_coordinator ? faculty_coordinator.trim() : null,
      student_coordinator: student_coordinator ? student_coordinator.trim() : null,
      contact_1: contact_1 ? contact_1.trim() : null,
      contact_2: contact_2 ? contact_2.trim() : null,
      contact_3: contact_3 ? contact_3.trim() : null,
      poster_image: poster_image || 'https://images.unsplash.com/photo-1540575467063-178a50c2df87?w=800',
      brochure_url: brochure_url ? brochure_url.trim() : null,
      video_url: video_url ? video_url.trim() : null,
      rules: serializeValue(rules),
      eligibility: eligibility ? eligibility.trim() : null,
      schedule: serializeValue(schedule),
      sponsors: serializeValue(sponsors),
      winners: serializeValue(winners),
      faqs: serializeValue(faqs),
      status: req.user.role === 'super_admin' ? (status || 'Published') : 'Pending Approval'
    });

    await newEvent.populate('department');

    await AuditLog.create({
      user: req.user.username,
      department: deptDoc.code,
      ip: req.ip || '127.0.0.1',
      env: req.headers['user-agent'] || 'Server',
      action: 'Event Created',
      details: `Created event '${newEvent.title}' (Status: ${newEvent.status})`
    });

    if (newEvent.status === 'Pending Approval') {
      await Notification.create({
        title: 'New Event Approval Request',
        message: `${deptDoc.code} submitted '${newEvent.title}' for publication approval.`,
        role_target: 'super_admin'
      });
    }

    res.status(201).json(newEvent);
  } catch (error) {
    console.error('Error creating event:', error);
    res.status(500).json({ error: error.message || 'Failed to create event record.' });
  }
});

// PUT /api/events/:id - Update existing event
router.put('/:id', authenticateToken, requireDeptAdminOrSuperAdmin, async (req, res) => {
  try {
    const existing = await findByIdOrNumericId(Event, req.params.id);
    if (!existing) {
      return res.status(404).json({ error: 'Event not found.' });
    }

    if (req.user.role !== 'super_admin' && req.user.department_id !== existing.department_id) {
      return res.status(403).json({ error: 'You do not have permission to modify events from other departments.' });
    }

    const previousTitle = existing.title;
    const previousStatus = existing.status;
    const {
      title,
      description,
      department,
      department_id,
      academic_year,
      category,
      fees,
      date,
      event_date,
      event_time,
      venue,
      registration_deadline,
      registration_link,
      payment_qr,
      faculty_coordinator,
      student_coordinator,
      contact_1,
      contact_2,
      contact_3,
      poster_image,
      brochure_url,
      video_url,
      rules,
      eligibility,
      schedule,
      sponsors,
      winners,
      faqs,
      status
    } = req.body;

    if (title) existing.title = title.trim();
    if (description !== undefined) existing.description = description.trim();
    if (req.user.role === 'super_admin' && (department || department_id)) {
      const deptDoc = await resolveDepartment(Department, department, department_id);
      if (!deptDoc) {
        return res.status(404).json({ error: 'Target department not found.' });
      }
      existing.department = deptDoc._id;
      existing.department_id = deptDoc.id;
    }
    if (academic_year) existing.academic_year = academic_year.trim();
    if (category) existing.category = category;
    if (fees !== undefined) existing.fees = fees.trim();
    const resolvedDate = event_date || date;
    if (resolvedDate) {
      existing.date = resolvedDate;
      existing.event_date = resolvedDate;
    }
    if (event_time) existing.event_time = event_time;
    if (venue) existing.venue = venue.trim();
    if (registration_deadline) existing.registration_deadline = registration_deadline;
    if (registration_link !== undefined) existing.registration_link = registration_link ? registration_link.trim() : null;
    if (payment_qr !== undefined) existing.payment_qr = payment_qr ? payment_qr.trim() : null;
    if (faculty_coordinator !== undefined) existing.faculty_coordinator = faculty_coordinator ? faculty_coordinator.trim() : null;
    if (student_coordinator !== undefined) existing.student_coordinator = student_coordinator ? student_coordinator.trim() : null;
    if (contact_1 !== undefined) existing.contact_1 = contact_1 ? contact_1.trim() : null;
    if (contact_2 !== undefined) existing.contact_2 = contact_2 ? contact_2.trim() : null;
    if (contact_3 !== undefined) existing.contact_3 = contact_3 ? contact_3.trim() : null;
    if (poster_image) existing.poster_image = poster_image.trim();
    if (brochure_url !== undefined) existing.brochure_url = brochure_url ? brochure_url.trim() : null;
    if (video_url !== undefined) existing.video_url = video_url ? video_url.trim() : null;
    if (rules !== undefined) existing.rules = serializeValue(rules);
    if (eligibility !== undefined) existing.eligibility = eligibility ? eligibility.trim() : null;
    if (schedule !== undefined) existing.schedule = serializeValue(schedule);
    if (sponsors !== undefined) existing.sponsors = serializeValue(sponsors);
    if (winners !== undefined) existing.winners = serializeValue(winners);
    if (faqs !== undefined) existing.faqs = serializeValue(faqs);
    if (status && req.user.role === 'super_admin') existing.status = status;

    const updated = await existing.save();
    await updated.populate('department');

    await AuditLog.create({
      user: req.user.username,
      department: updated.department ? updated.department.code : 'RIT',
      ip: req.ip || '127.0.0.1',
      env: req.headers['user-agent'] || 'Server',
      action: 'Event Updated',
      details: `Updated event '${previousTitle}' -> '${updated.title}' (${previousStatus} -> ${updated.status})`
    });

    res.json(updated);
  } catch (error) {
    console.error('Error updating event:', error);
    res.status(500).json({ error: error.message || 'Failed to update event.' });
  }
});

// PATCH /api/events/:id/status - Approve or Reject event (Super Admin)
router.patch('/:id/status', authenticateToken, requireSuperAdmin, async (req, res) => {
  try {
    const { status, feedback } = req.body;

    if (!status || !['Published', 'Rejected', 'Draft', 'Pending Approval'].includes(status)) {
      return res.status(400).json({ error: 'Valid status required (Published, Rejected, Draft, Pending Approval).' });
    }

    const event = await findByIdOrNumericId(Event, req.params.id);
    if (!event) {
      return res.status(404).json({ error: 'Event not found.' });
    }

    const previousStatus = event.status;
    event.status = status;
    if (status === 'Rejected' && feedback) {
      event.rejection_reason = feedback.trim();
    } else if (status === 'Published') {
      event.rejection_reason = null;
    }

    const updated = await event.save();
    await updated.populate('department');

    await Notification.create({
      title: status === 'Published' ? 'Event Approved & Published' : 'Event Approval Status Update',
      message: status === 'Published'
        ? `Your event '${updated.title}' was approved by Super Admin and is now live!`
        : `Event '${updated.title}' was updated to status '${status}'. Feedback: ${feedback || 'None provided.'}`,
      department_id: updated.department_id,
      role_target: 'dept_admin'
    });

    await AuditLog.create({
      user: req.user.username,
      department: 'Super Admin',
      ip: req.ip || '127.0.0.1',
      env: req.headers['user-agent'] || 'Server',
      action: `Event Status ${status}`,
      details: `${updated.title} status changed from ${previousStatus} to ${status}. Feedback: ${feedback || 'N/A'}`
    });

    res.json({ message: `Event status updated to ${status}.`, event: updated });
  } catch (error) {
    console.error('Error updating event status:', error);
    res.status(500).json({ error: 'Failed to update event status.' });
  }
});

// DELETE /api/events/:id - Delete event
router.delete('/:id', authenticateToken, requireDeptAdminOrSuperAdmin, async (req, res) => {
  try {
    const event = await findByIdOrNumericId(Event, req.params.id);
    if (!event) {
      return res.status(404).json({ error: 'Event not found.' });
    }

    if (req.user.role !== 'super_admin' && req.user.department_id !== event.department_id) {
      return res.status(403).json({ error: 'Permission denied.' });
    }

    await event.populate('department');
    const deptCode = event.department ? event.department.code : 'RIT';

    await Promise.all([
      Registration.deleteMany({ event: event._id }),
      event.deleteOne()
    ]);

    await AuditLog.create({
      user: req.user.username,
      department: deptCode,
      ip: req.ip || '127.0.0.1',
      env: req.headers['user-agent'] || 'Server',
      action: 'Event Deleted',
      details: `Deleted event '${event.title}' permanently`
    });

    res.json({ message: 'Event successfully deleted.' });
  } catch (error) {
    console.error('Error deleting event:', error);
    res.status(500).json({ error: 'Failed to delete event.' });
  }
});

// POST /api/events/:id/download - Track brochure downloads
router.post('/:id/download', async (req, res) => {
  try {
    const event = await findByIdOrNumericId(Event, req.params.id);
    if (!event) {
      return res.status(404).json({ error: 'Event not found.' });
    }
    await Event.updateOne({ _id: event._id }, { $inc: { downloads: 1 } });
    res.json({ message: 'Download tracked.' });
  } catch (error) {
    res.status(500).json({ error: 'Failed to track download.' });
  }
});

module.exports = router;
