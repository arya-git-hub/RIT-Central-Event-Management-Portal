const express = require('express');
const router = express.Router();

const AuditLog = require('../models/AuditLog');
const { authenticateToken, requireSuperAdmin } = require('../middleware/auth');
const { escapeRegex } = require('../utils/resolveDocument');

// GET /api/audit-logs - List logs with search & filtering
router.get('/', authenticateToken, requireSuperAdmin, async (req, res) => {
  try {
    const { search, department, date, limit } = req.query;

    const filter = {};
    if (department && department.trim() !== '') {
      filter.department = department.trim();
    }

    if (date && date.trim() !== '') {
      const start = new Date(`${date.trim()}T00:00:00.000Z`);
      const end = new Date(`${date.trim()}T23:59:59.999Z`);
      if (!Number.isNaN(start.getTime())) {
        filter.timestamp = { $gte: start, $lte: end };
      }
    }

    if (search && search.trim() !== '') {
      const regex = new RegExp(escapeRegex(search.trim()), 'i');
      filter.$or = [
        { user: regex },
        { action: regex },
        { details: regex },
        { ip: regex }
      ];
    }

    const take = limit ? parseInt(limit, 10) : 100;

    const logs = await AuditLog.find(filter)
      .sort({ timestamp: -1 })
      .limit(!Number.isNaN(take) && take > 0 ? take : 100)
      .lean();

    res.json(logs);
  } catch (error) {
    console.error('Audit logs fetch error:', error);
    res.status(500).json({ error: 'Failed to retrieve audit logs.' });
  }
});

// POST /api/audit-logs - Create audit log entry
router.post('/', authenticateToken, async (req, res) => {
  try {
    const { user, department, ip, env, action, details } = req.body;

    const log = await AuditLog.create({
      user: user || req.user.username || 'Anonymous',
      department: department || 'General',
      ip: ip || req.ip || '127.0.0.1',
      env: env || req.headers['user-agent'] || 'Browser Client',
      action: action || 'System Event',
      details: details || ''
    });

    res.status(201).json(log);
  } catch (error) {
    console.error('Audit log create error:', error);
    res.status(500).json({ error: 'Failed to record audit log.' });
  }
});

// DELETE /api/audit-logs - Clear audit logs (Super Admin)
router.delete('/', authenticateToken, requireSuperAdmin, async (req, res) => {
  try {
    await AuditLog.deleteMany({});

    await AuditLog.create({
      user: req.user.username,
      department: 'Super Admin',
      ip: req.ip || '127.0.0.1',
      env: req.headers['user-agent'] || 'Server',
      action: 'Cleared Audit History',
      details: 'Admin purged system activity logs.'
    });

    res.json({ message: 'Audit logs cleared successfully.' });
  } catch (error) {
    console.error('Audit logs clear error:', error);
    res.status(500).json({ error: 'Failed to clear audit logs.' });
  }
});

module.exports = router;
