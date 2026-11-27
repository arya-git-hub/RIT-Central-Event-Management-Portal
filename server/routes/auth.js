const express = require('express');
const router = express.Router();
const jwt = require('jsonwebtoken');

const User = require('../models/User');
const Department = require('../models/Department');
const AuditLog = require('../models/AuditLog');
const { getJwtSecret, authenticateToken, requireSuperAdmin } = require('../middleware/auth');
const { findByIdOrNumericId, resolveDepartment } = require('../utils/resolveDocument');

function formatUserProfile(user) {
  const dept = user.department && typeof user.department === 'object' ? user.department : null;
  return {
    id: user.id,
    _id: user._id,
    username: user.username,
    fullName: user.full_name,
    role: user.role,
    departmentId: dept ? dept.id : (user.department_id ?? null),
    departmentObjectId: dept ? dept._id : (user.department || null),
    departmentName: dept ? dept.name : null,
    departmentCode: dept ? dept.code : null,
    createdAt: user.created_at
  };
}

// POST /api/auth/login
router.post('/login', async (req, res) => {
  const jwtSecret = getJwtSecret();
  if (!jwtSecret) {
    return res.status(503).json({ error: 'Authentication is unavailable until JWT_SECRET is configured.' });
  }

  try {
    const { username, password } = req.body;
    if (!username || !password) {
      return res.status(400).json({ error: 'Username and password are required.' });
    }

    const user = await User.findOne({ username: username.trim() }).populate('department');
    if (!user) {
      return res.status(401).json({ error: 'Invalid username or password.' });
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      return res.status(401).json({ error: 'Invalid username or password.' });
    }

    const deptId = user.department ? user.department.id : (user.department_id ?? null);
    const token = jwt.sign(
      {
        id: user.id,
        mongoId: user._id.toString(),
        username: user.username,
        role: user.role,
        department_id: deptId,
        department: user.department ? user.department._id.toString() : null
      },
      jwtSecret,
      { expiresIn: '7d' }
    );

    try {
      await AuditLog.create({
        user: user.full_name,
        department: user.department ? user.department.code : (user.role === 'super_admin' ? 'Super Admin' : 'System'),
        ip: req.ip || req.socket?.remoteAddress || '127.0.0.1',
        env: req.headers['user-agent'] || 'Unknown Agent',
        action: 'User Logged In',
        details: `Sign-in authenticated via JWT (Role: ${user.role})`
      });
    } catch (logErr) {
      console.error('Failed to write audit log:', logErr.message);
    }

    res.json({
      message: 'Login successful.',
      token,
      user: formatUserProfile(user)
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Internal server error during authentication.' });
  }
});

// GET /api/auth/me
router.get('/me', authenticateToken, async (req, res) => {
  try {
    const lookupKey = req.user.mongoId || req.user.id;
    const user = await findByIdOrNumericId(User, lookupKey);
    if (!user) {
      return res.status(404).json({ error: 'User profile not found.' });
    }

    await user.populate('department');
    res.json(formatUserProfile(user));
  } catch (error) {
    console.error('Profile fetch error:', error);
    res.status(500).json({ error: 'Failed to retrieve profile.' });
  }
});

// GET /api/auth/users - Super Admin list all admins
router.get('/users', authenticateToken, requireSuperAdmin, async (req, res) => {
  try {
    const users = await User.find()
      .select('-password')
      .populate('department')
      .sort({ id: 1, created_at: 1 });

    res.json(users.map(formatUserProfile));
  } catch (error) {
    console.error('Fetch users error:', error);
    res.status(500).json({ error: 'Failed to fetch users.' });
  }
});

// POST /api/auth/register - Super Admin creates new admin account
router.post('/register', authenticateToken, requireSuperAdmin, async (req, res) => {
  try {
    const { username, password, full_name, role, department_id, department } = req.body;

    if (!username || !password) {
      return res.status(400).json({ error: 'Username and password are required.' });
    }

    const trimmedUsername = username.trim();
    const existing = await User.findOne({ username: trimmedUsername });
    if (existing) {
      return res.status(400).json({ error: 'Username is already taken.' });
    }

    const targetRole = role || 'dept_admin';
    let deptDoc = null;
    if (targetRole !== 'super_admin') {
      deptDoc = await resolveDepartment(Department, department, department_id);
      if ((department || department_id) && !deptDoc) {
        return res.status(404).json({ error: 'Assigned department not found.' });
      }
    }

    const newUser = new User({
      username: trimmedUsername,
      password,
      full_name: (full_name && full_name.trim()) || trimmedUsername,
      role: targetRole,
      department: deptDoc ? deptDoc._id : null,
      department_id: deptDoc ? deptDoc.id : null
    });

    await newUser.save();
    await newUser.populate('department');

    await AuditLog.create({
      user: req.user.username,
      department: 'Super Admin',
      ip: req.ip || '127.0.0.1',
      env: req.headers['user-agent'] || 'Server',
      action: 'Created Admin Account',
      details: `Created coordinator: ${newUser.username} (${newUser.role})`
    });

    res.status(201).json({
      message: 'Admin account created successfully.',
      user: formatUserProfile(newUser)
    });
  } catch (error) {
    console.error('User creation error:', error);
    res.status(500).json({ error: error.message || 'Failed to create user account.' });
  }
});

// PUT /api/auth/users/:id - Update admin details or reset password
router.put('/users/:id', authenticateToken, requireSuperAdmin, async (req, res) => {
  try {
    const user = await findByIdOrNumericId(User, req.params.id);
    if (!user) {
      return res.status(404).json({ error: 'User not found.' });
    }

    const { full_name, password, role, department_id, department } = req.body;
    if (full_name) user.full_name = full_name.trim();
    if (role) user.role = role;

    if (user.role === 'super_admin') {
      user.department = null;
      user.department_id = null;
    } else if (department !== undefined || department_id !== undefined) {
      const deptDoc = await resolveDepartment(Department, department, department_id);
      if ((department || department_id) && !deptDoc) {
        return res.status(404).json({ error: 'Assigned department not found.' });
      }
      user.department = deptDoc ? deptDoc._id : null;
      user.department_id = deptDoc ? deptDoc.id : null;
    }

    if (password && password.trim() !== '') {
      user.password = password.trim();
    }

    await user.save();
    await user.populate('department');

    await AuditLog.create({
      user: req.user.username,
      department: 'Super Admin',
      ip: req.ip || '127.0.0.1',
      env: req.headers['user-agent'] || 'Server',
      action: 'Updated Admin Account',
      details: `Updated user #${user.id} (${user.username})`
    });

    res.json({
      message: 'User updated successfully.',
      user: formatUserProfile(user)
    });
  } catch (error) {
    console.error('Update user error:', error);
    res.status(500).json({ error: 'Failed to update user.' });
  }
});

// DELETE /api/auth/users/:id - Delete admin account
router.delete('/users/:id', authenticateToken, requireSuperAdmin, async (req, res) => {
  try {
    const user = await findByIdOrNumericId(User, req.params.id);
    if (!user) {
      return res.status(404).json({ error: 'User not found.' });
    }

    if (user.username === 'superadmin') {
      return res.status(400).json({ error: 'Cannot delete root Super Administrator account.' });
    }

    if (req.user.username === user.username) {
      return res.status(400).json({ error: 'Cannot delete your own active account.' });
    }

    await user.deleteOne();

    await AuditLog.create({
      user: req.user.username,
      department: 'Super Admin',
      ip: req.ip || '127.0.0.1',
      env: req.headers['user-agent'] || 'Server',
      action: 'Deleted Admin Account',
      details: `Deleted coordinator account '${user.username}'`
    });

    res.json({ message: 'User account removed successfully.' });
  } catch (error) {
    console.error('Delete user error:', error);
    res.status(500).json({ error: 'Failed to delete user.' });
  }
});

module.exports = router;
