const express = require('express');
const router = express.Router();

const Department = require('../models/Department');
const Event = require('../models/Event');
const Registration = require('../models/Registration');
const VisitorStat = require('../models/VisitorStat');

// GET /api/analytics/overview - Overall KPIs
router.get('/overview', async (req, res) => {
  try {
    const today = new Date().toISOString().split('T')[0];

    const [
      totalDepts,
      totalEvents,
      upcomingEvents,
      completedEvents,
      totalRegistrations,
      eventsAgg
    ] = await Promise.all([
      Department.countDocuments(),
      Event.countDocuments({ status: 'Published' }),
      Event.countDocuments({ status: 'Published', event_date: { $gte: today } }),
      Event.countDocuments({ status: 'Published', event_date: { $lt: today } }),
      Registration.countDocuments(),
      Event.aggregate([
        {
          $group: {
            _id: null,
            totalViews: { $sum: '$views' },
            totalDownloads: { $sum: '$downloads' }
          }
        }
      ])
    ]);

    const sums = eventsAgg[0] || { totalViews: 0, totalDownloads: 0 };

    res.json({
      totalDepartments: totalDepts,
      totalEvents,
      upcomingEvents,
      completedEvents,
      totalParticipants: totalRegistrations,
      totalViews: sums.totalViews || 0,
      totalDownloads: sums.totalDownloads || 0
    });
  } catch (error) {
    console.error('Analytics overview error:', error);
    res.status(500).json({ error: 'Failed to generate analytics overview.' });
  }
});

// GET /api/analytics/charts - Chart datasets
router.get('/charts', async (req, res) => {
  try {
    const [departments, eventCountsByDept, allEvents, popularEvents] = await Promise.all([
      Department.find().select('_id code name').lean(),
      Event.aggregate([{ $group: { _id: '$department', count: { $sum: 1 } } }]),
      Event.find().select('academic_year event_date views title').lean(),
      Event.find({ status: 'Published' })
        .select('title views downloads')
        .sort({ views: -1 })
        .limit(5)
        .lean()
    ]);

    const countMap = new Map(eventCountsByDept.map(item => [String(item._id), item.count]));
    const deptDistribution = departments.map(d => ({
      code: d.code,
      name: d.name,
      count: countMap.get(String(d._id)) || 0
    }));

    const yearCounts = {};
    const monthKeys = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const monthCounts = Object.fromEntries(monthKeys.map(k => [k, 0]));

    allEvents.forEach(e => {
      if (e.academic_year) {
        yearCounts[e.academic_year] = (yearCounts[e.academic_year] || 0) + 1;
      }
      if (e.event_date) {
        const monthNum = parseInt(e.event_date.split('-')[1], 10) - 1;
        if (monthNum >= 0 && monthNum < 12) {
          monthCounts[monthKeys[monthNum]]++;
        }
      }
    });

    res.json({
      departments: deptDistribution,
      years: yearCounts,
      months: monthCounts,
      popular: popularEvents
    });
  } catch (error) {
    console.error('Charts analytics error:', error);
    res.status(500).json({ error: 'Failed to generate charts analytics.' });
  }
});

// GET /api/analytics/visitors - Visitor and traffic sources analytics from MongoDB
router.get('/visitors', async (req, res) => {
  try {
    const visitorData = await VisitorStat.find()
      .sort({ date: 1 })
      .limit(14)
      .lean();

    const trafficTotals = {
      'Campus Wi-Fi (Students & Staff)': visitorData.reduce((acc, v) => acc + (v.campus_wifi || 0), 0),
      'Social Media & WhatsApp': visitorData.reduce((acc, v) => acc + (v.social_media || 0), 0),
      'Google Search': visitorData.reduce((acc, v) => acc + (v.google_search || 0), 0),
      'Direct URL': visitorData.reduce((acc, v) => acc + (v.direct_traffic || 0), 0),
      'Campus Poster QR Scans': visitorData.reduce((acc, v) => acc + (v.qr_code_scans || 0), 0)
    };

    res.json({
      daily: visitorData,
      trafficSources: trafficTotals,
      totalVisitorsMonth: visitorData.reduce((acc, v) => acc + (v.daily_visitors || 0), 0)
    });
  } catch (error) {
    console.error('Visitor analytics error:', error);
    res.status(500).json({ error: 'Failed to retrieve visitor stats.' });
  }
});

module.exports = router;
