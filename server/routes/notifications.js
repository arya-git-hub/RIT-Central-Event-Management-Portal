const express = require('express');
const router = express.Router();

const Notification = require('../models/Notification');
const { findByIdOrNumericId } = require('../utils/resolveDocument');

// GET /api/notifications - Get notifications
router.get('/', async (req, res) => {
  try {
    const { role, department_id } = req.query;

    const conditions = [{ role_target: 'all' }, { role_target: null }];
    if (role) {
      conditions.push({ role_target: role });
    }
    if (department_id && /^\d+$/.test(String(department_id))) {
      conditions.push({ department_id: Number(department_id) });
    }

    const notifications = await Notification.find({ $or: conditions })
      .sort({ created_at: -1 })
      .limit(20)
      .lean();

    res.json(notifications);
  } catch (error) {
    console.error('Notifications fetch error:', error);
    res.status(500).json({ error: 'Failed to retrieve notifications.' });
  }
});

// PATCH /api/notifications/:id/read - Mark notification as read
router.patch('/:id/read', async (req, res) => {
  try {
    const notif = await findByIdOrNumericId(Notification, req.params.id);
    if (!notif) {
      return res.status(404).json({ error: 'Notification not found.' });
    }
    notif.is_read = true;
    await notif.save();
    res.json(notif);
  } catch (error) {
    res.status(500).json({ error: 'Failed to mark notification as read.' });
  }
});

// POST /api/notifications/read-all - Mark all as read
router.post('/read-all', async (req, res) => {
  try {
    const { department_id } = req.body;
    const filter = {};
    if (department_id) filter.department_id = Number(department_id);

    await Notification.updateMany(filter, { $set: { is_read: true } });
    res.json({ message: 'All notifications marked as read.' });
  } catch (error) {
    res.status(500).json({ error: 'Failed to mark notifications as read.' });
  }
});

// POST /api/notifications - Create notification
router.post('/', async (req, res) => {
  try {
    const { title, message, role_target, department_id } = req.body;
    if (!title || !message) {
      return res.status(400).json({ error: 'Title and message are required.' });
    }

    const notif = await Notification.create({
      title: title.trim(),
      message: message.trim(),
      role_target: role_target || 'all',
      department_id: department_id ? Number(department_id) : null
    });

    res.status(201).json(notif);
  } catch (error) {
    res.status(500).json({ error: 'Failed to send notification.' });
  }
});

module.exports = router;
