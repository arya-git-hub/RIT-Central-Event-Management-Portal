const express = require('express');
const router = express.Router();

const Department = require('../models/Department');
const Event = require('../models/Event');
const User = require('../models/User');
const Registration = require('../models/Registration');
const AuditLog = require('../models/AuditLog');
const { authenticateToken, requireSuperAdmin } = require('../middleware/auth');
const { findByIdOrNumericId } = require('../utils/resolveDocument');

// GET /api/departments - List all departments with event count
router.get('/', async (req, res) => {
  try {
    const [departments, eventCounts] = await Promise.all([
      Department.find().sort({ id: 1, created_at: 1 }).lean(),
      Event.aggregate([
        { $group: { _id: '$department', count: { $sum: 1 } } }
      ])
    ]);

    const countMap = new Map(eventCounts.map(item => [String(item._id), item.count]));

    const formatted = departments.map(d => ({
      id: d.id,
      _id: d._id,
      code: d.code,
      name: d.name,
      banner_image: d.banner_image,
      description: d.description,
      events_count: countMap.get(String(d._id)) || 0
    }));

    res.json(formatted);
  } catch (error) {
    console.error('Error fetching departments:', error);
    res.status(500).json({ error: 'Failed to retrieve departments list.' });
  }
});

// GET /api/departments/:id - Get single department details
router.get('/:id', async (req, res) => {
  try {
    const department = await findByIdOrNumericId(Department, req.params.id);
    if (!department) {
      return res.status(404).json({ error: 'Department not found.' });
    }

    const [events, users] = await Promise.all([
      Event.find({ department: department._id, status: 'Published' })
        .sort({ event_date: -1 })
        .lean(),
      User.find({ department: department._id })
        .select('id full_name username role')
        .lean()
    ]);

    res.json({
      ...department.toObject(),
      events,
      users
    });
  } catch (error) {
    console.error('Error fetching department:', error);
    res.status(500).json({ error: 'Failed to fetch department.' });
  }
});

// POST /api/departments - Create department (Super Admin)
router.post('/', authenticateToken, requireSuperAdmin, async (req, res) => {
  try {
    const { code, name, banner_image, description } = req.body;
    if (!code || !name) {
      return res.status(400).json({ error: 'Department code and title are required.' });
    }

    const upperCode = code.trim().toUpperCase();
    const existing = await Department.findOne({ code: upperCode });
    if (existing) {
      return res.status(400).json({ error: `Department code '${upperCode}' already exists.` });
    }

    const dept = await Department.create({
      code: upperCode,
      name: name.trim(),
      banner_image: banner_image ? banner_image.trim() : 'https://images.unsplash.com/photo-1523050854058-8df90110c9f1?w=1200',
      description: description ? description.trim() : 'Academic Department'
    });

    await AuditLog.create({
      user: req.user.username,
      department: 'Super Admin',
      ip: req.ip || '127.0.0.1',
      env: req.headers['user-agent'] || 'Server',
      action: 'Created Department',
      details: `Created branch ${dept.code} (${dept.name})`
    });

    res.status(201).json(dept);
  } catch (error) {
    console.error('Department creation error:', error);
    res.status(500).json({ error: 'Failed to create department.' });
  }
});

// PUT /api/departments/:id - Update department (Super Admin)
router.put('/:id', authenticateToken, requireSuperAdmin, async (req, res) => {
  try {
    const dept = await findByIdOrNumericId(Department, req.params.id);
    if (!dept) {
      return res.status(404).json({ error: 'Department not found.' });
    }

    const { code, name, banner_image, description } = req.body;
    if (code) {
      const upperCode = code.trim().toUpperCase();
      if (upperCode !== dept.code) {
        const dup = await Department.findOne({ code: upperCode });
        if (dup) {
          return res.status(400).json({ error: `Department code '${upperCode}' already exists.` });
        }
        dept.code = upperCode;
      }
    }
    if (name) dept.name = name.trim();
    if (banner_image) dept.banner_image = banner_image.trim();
    if (description !== undefined) dept.description = description.trim();

    const updated = await dept.save();

    await AuditLog.create({
      user: req.user.username,
      department: 'Super Admin',
      ip: req.ip || '127.0.0.1',
      env: req.headers['user-agent'] || 'Server',
      action: 'Updated Department',
      details: `Modified branch info for ${updated.code}`
    });

    res.json(updated);
  } catch (error) {
    console.error('Department update error:', error);
    res.status(500).json({ error: 'Failed to update department.' });
  }
});

// DELETE /api/departments/:id - Delete department (Super Admin)
router.delete('/:id', authenticateToken, requireSuperAdmin, async (req, res) => {
  try {
    const dept = await findByIdOrNumericId(Department, req.params.id);
    if (!dept) {
      return res.status(404).json({ error: 'Department not found.' });
    }

    const deptEvents = await Event.find({ department: dept._id }).select('_id');
    const eventObjectIds = deptEvents.map(e => e._id);

    await Promise.all([
      Registration.deleteMany({ $or: [{ event: { $in: eventObjectIds } }, { department: dept._id }] }),
      Event.deleteMany({ department: dept._id }),
      User.updateMany({ department: dept._id }, { $set: { department: null, department_id: null } }),
      dept.deleteOne()
    ]);

    await AuditLog.create({
      user: req.user.username,
      department: 'Super Admin',
      ip: req.ip || '127.0.0.1',
      env: req.headers['user-agent'] || 'Server',
      action: 'Deleted Department',
      details: `Deleted department record '${dept.code}' and associated entries`
    });

    res.json({ message: 'Department successfully deleted.' });
  } catch (error) {
    console.error('Department delete error:', error);
    res.status(500).json({ error: 'Failed to delete department.' });
  }
});

module.exports = router;
