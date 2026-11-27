const express = require('express');
const router = express.Router();

const Department = require('../models/Department');
const User = require('../models/User');
const Event = require('../models/Event');
const Registration = require('../models/Registration');
const AuditLog = require('../models/AuditLog');
const Notification = require('../models/Notification');
const VisitorStat = require('../models/VisitorStat');
const { authenticateToken, requireSuperAdmin } = require('../middleware/auth');

function serializeField(value) {
  if (value === undefined || value === null) return null;
  return typeof value === 'object' ? JSON.stringify(value) : String(value);
}

// GET /api/backup/export - Export full system snapshot JSON
router.get('/export', authenticateToken, requireSuperAdmin, async (req, res) => {
  try {
    const [departments, users, events, registrations, auditLogs, notifications, visitorStats] = await Promise.all([
      Department.find().lean(),
      User.find().select('-password').lean(),
      Event.find().lean(),
      Registration.find().lean(),
      AuditLog.find().sort({ timestamp: -1 }).limit(500).lean(),
      Notification.find().sort({ created_at: -1 }).limit(100).lean(),
      VisitorStat.find().lean()
    ]);

    const backupData = {
      version: '1.0.0',
      exported_at: new Date().toISOString(),
      exported_by: req.user.username,
      portal: 'RIT Central Event Management Portal',
      data: {
        departments,
        users,
        events,
        registrations,
        auditLogs,
        notifications,
        visitorStats
      }
    };

    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename=RIT_Database_Backup_${new Date().toISOString().split('T')[0]}.json`);
    res.json(backupData);
  } catch (error) {
    console.error('Backup export error:', error);
    res.status(500).json({ error: 'Failed to generate database backup.' });
  }
});

// POST /api/backup/restore - Restore system state from JSON snapshot
router.post('/restore', authenticateToken, requireSuperAdmin, async (req, res) => {
  try {
    const payload = req.body && req.body.data ? req.body.data : req.body;
    if (!payload || !Array.isArray(payload.departments) || !Array.isArray(payload.events)) {
      return res.status(400).json({ error: 'Invalid backup file format.' });
    }

    await Promise.all([
      Registration.deleteMany({}),
      Event.deleteMany({}),
      Department.deleteMany({}),
      Notification.deleteMany({})
    ]);

    const deptIdMap = new Map();
    for (const dept of payload.departments) {
      const created = await Department.create({
        id: dept.id,
        code: dept.code,
        name: dept.name,
        banner_image: dept.banner_image,
        description: dept.description
      });
      deptIdMap.set(created.id, created._id);
    }

    const eventIdMap = new Map();
    for (const ev of payload.events) {
      const deptObjectId = deptIdMap.get(ev.department_id);
      if (!deptObjectId) continue;

      const created = await Event.create({
        id: ev.id,
        title: ev.title,
        description: ev.description,
        department: deptObjectId,
        department_id: ev.department_id,
        academic_year: ev.academic_year,
        category: ev.category,
        fees: ev.fees || 'Free',
        date: ev.date || ev.event_date,
        event_date: ev.event_date || ev.date,
        event_time: ev.event_time || '10:00',
        venue: ev.venue,
        registration_deadline: ev.registration_deadline || ev.event_date || ev.date,
        registration_link: ev.registration_link,
        payment_qr: ev.payment_qr,
        faculty_coordinator: ev.faculty_coordinator,
        student_coordinator: ev.student_coordinator,
        contact_1: ev.contact_1,
        contact_2: ev.contact_2,
        contact_3: ev.contact_3,
        poster_image: ev.poster_image,
        brochure_url: ev.brochure_url,
        video_url: ev.video_url,
        rules: serializeField(ev.rules),
        eligibility: ev.eligibility,
        schedule: serializeField(ev.schedule),
        sponsors: serializeField(ev.sponsors),
        winners: serializeField(ev.winners),
        faqs: serializeField(ev.faqs),
        status: ev.status || 'Published',
        views: ev.views || 0,
        downloads: ev.downloads || 0
      });
      eventIdMap.set(created.id, created._id);
    }

    if (Array.isArray(payload.registrations)) {
      for (const reg of payload.registrations) {
        const eventObjectId = eventIdMap.get(reg.event_id);
        const deptObjectId = deptIdMap.get(reg.department_id) || null;
        if (!eventObjectId) continue;

        await Registration.create({
          id: reg.id,
          event: eventObjectId,
          event_id: reg.event_id,
          name: reg.name,
          email: reg.email,
          department: deptObjectId,
          department_id: reg.department_id,
          ticket_id: reg.ticket_id,
          paid: Boolean(reg.paid),
          tx_id: reg.tx_id,
          checked_in: Boolean(reg.checked_in)
        });
      }
    }

    await AuditLog.create({
      user: req.user.username,
      department: 'Super Admin',
      ip: req.ip || '127.0.0.1',
      env: req.headers['user-agent'] || 'Server',
      action: 'Database Restored',
      details: 'Restored system database from JSON backup file'
    });

    res.json({ message: 'Database state successfully restored from snapshot.' });
  } catch (error) {
    console.error('Restore error:', error);
    res.status(500).json({ error: 'Failed to restore database from backup.' });
  }
});

module.exports = router;
