const express = require('express');
const router = express.Router();

const Event = require('../models/Event');
const Department = require('../models/Department');
const Registration = require('../models/Registration');
const Notification = require('../models/Notification');
const { authenticateToken, requireDeptAdminOrSuperAdmin } = require('../middleware/auth');
const { findByIdOrNumericId, resolveDepartment } = require('../utils/resolveDocument');

function generateTicketId() {
  const randomNum = Math.floor(100000 + Math.random() * 900000);
  return `RIT-REG-${randomNum}`;
}

// POST /api/registrations - Public participant registration
router.post('/', async (req, res) => {
  try {
    const { event_id, event: eventParam, name, email, department_id, department, tx_id, paid } = req.body;

    if ((!event_id && !eventParam) || !name || !email || (!department_id && !department)) {
      return res.status(400).json({ error: 'Name, email, department, and event selection are required.' });
    }

    const event = await findByIdOrNumericId(Event, eventParam || event_id);
    if (!event) {
      return res.status(404).json({ error: 'Selected event not found.' });
    }
    await event.populate('department');

    const deptDoc = await resolveDepartment(Department, department, department_id);
    if (!deptDoc) {
      return res.status(404).json({ error: 'Selected department not found.' });
    }

    const today = new Date().toISOString().split('T')[0];
    if (event.registration_deadline && today > event.registration_deadline) {
      return res.status(400).json({ error: 'Registration deadline for this event has expired.' });
    }

    const ticket_id = generateTicketId();
    const isPaid = Boolean(paid) || (event.fees === 'Free' || !event.fees);

    const registration = await Registration.create({
      event: event._id,
      event_id: event.id,
      name: name.trim(),
      email: email.trim().toLowerCase(),
      department: deptDoc._id,
      department_id: deptDoc.id,
      ticket_id,
      paid: isPaid,
      tx_id: tx_id ? tx_id.trim() : null,
      checked_in: false
    });

    try {
      await Notification.create({
        title: 'New Event Registration',
        message: `${name.trim()} registered for ${event.title} (Ticket: ${ticket_id})`,
        department_id: event.department_id,
        role_target: 'dept_admin'
      });
    } catch (notifErr) {
      console.warn('Notification failed:', notifErr.message);
    }

    res.status(201).json({
      message: 'Registration successful!',
      registration: {
        id: registration.id,
        _id: registration._id,
        event_id: event.id,
        department_id: deptDoc.id,
        ticketId: registration.ticket_id,
        name: registration.name,
        email: registration.email,
        eventTitle: event.title,
        eventDate: event.event_date,
        eventTime: event.event_time,
        venue: event.venue,
        paid: registration.paid
      }
    });
  } catch (error) {
    console.error('Registration error:', error);
    res.status(500).json({ error: 'Failed to process registration.' });
  }
});

// GET /api/registrations/event/:id - List participants for an event
router.get('/event/:id', authenticateToken, requireDeptAdminOrSuperAdmin, async (req, res) => {
  try {
    const event = await findByIdOrNumericId(Event, req.params.id);
    if (!event) {
      return res.status(404).json({ error: 'Event not found.' });
    }

    if (req.user.role !== 'super_admin' && req.user.department_id !== event.department_id) {
      return res.status(403).json({ error: 'Permission denied.' });
    }

    const registrations = await Registration.find({ event: event._id })
      .sort({ created_at: -1 })
      .lean();

    res.json(registrations);
  } catch (error) {
    console.error('Error fetching registrations:', error);
    res.status(500).json({ error: 'Failed to retrieve registrations.' });
  }
});

// PATCH /api/registrations/:id/checkin - Toggle attendance checked-in status
router.patch('/:id/checkin', authenticateToken, requireDeptAdminOrSuperAdmin, async (req, res) => {
  try {
    const reg = await findByIdOrNumericId(Registration, req.params.id);
    if (!reg) {
      return res.status(404).json({ error: 'Registration record not found.' });
    }

    await reg.populate('event');

    if (req.user.role !== 'super_admin' && req.user.department_id !== reg.event.department_id) {
      return res.status(403).json({ error: 'Permission denied.' });
    }

    reg.checked_in = !reg.checked_in;
    await reg.save();

    res.json({
      message: `Checked-in status updated to ${reg.checked_in}.`,
      checked_in: reg.checked_in
    });
  } catch (error) {
    console.error('Check-in toggle error:', error);
    res.status(500).json({ error: 'Failed to toggle check-in.' });
  }
});

// GET /api/registrations/verify/:query - Search for ticket ID or email to generate Certificate
router.get('/verify/:query', async (req, res) => {
  try {
    const query = decodeURIComponent(req.params.query).trim();

    const registration = await Registration.findOne({
      $or: [
        { ticket_id: query.toUpperCase() },
        { ticket_id: query },
        { email: query.toLowerCase() }
      ]
    }).populate({
      path: 'event',
      populate: { path: 'department' }
    });

    if (!registration || !registration.event) {
      return res.status(404).json({ error: 'No matching registration found for this Ticket ID or Email.' });
    }

    const event = registration.event;
    const dept = event.department || {};

    res.json({
      found: true,
      ticketId: registration.ticket_id,
      studentName: registration.name,
      studentEmail: registration.email,
      eventTitle: event.title,
      eventCategory: event.category,
      academicYear: event.academic_year,
      departmentName: dept.name || 'RIT Department',
      departmentCode: dept.code || 'RIT',
      eventDate: event.event_date,
      facultyCoordinator: event.faculty_coordinator,
      checkedIn: registration.checked_in
    });
  } catch (error) {
    console.error('Verify registration error:', error);
    res.status(500).json({ error: 'Failed to verify certificate eligibility.' });
  }
});

module.exports = router;
