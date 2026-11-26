import { Transfer } from '../models/Transfer.js';
import { Room } from '../models/Room.js';

export async function getAnalytics(req, res, next) {
  try {
    const days = Math.min(Math.max(Number(req.query.days) || 14, 1), 90);
    const sinceDate = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

    const [summaryAgg, statusAgg, dailyAgg, connectionAgg, activeRoomsCount] = await Promise.all([
      Transfer.aggregate([
        {
          $group: {
            _id: null,
            totalRecords: { $sum: 1 },
            completedFiles: {
              $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] },
            },
            failedFiles: {
              $sum: {
                $cond: [{ $in: ['$status', ['failed', 'interrupted', 'cancelled', 'rejected']] }, 1, 0],
              },
            },
            totalBytesCompleted: {
              $sum: { $cond: [{ $eq: ['$status', 'completed'] }, '$fileSize', 0] },
            },
            avgSpeedBps: {
              $avg: {
                $cond: [
                  { $and: [{ $eq: ['$status', 'completed'] }, { $gt: ['$averageSpeedBps', 0] }] },
                  '$averageSpeedBps',
                  null,
                ],
              },
            },
            verifiedCount: {
              $sum: { $cond: ['$integrityVerified', 1, 0] },
            },
            resumedTransfers: {
              $sum: { $cond: [{ $gt: ['$resumedCount', 0] }, 1, 0] },
            },
          },
        },
      ]),
      Transfer.aggregate([
        {
          $group: {
            _id: '$status',
            count: { $sum: 1 },
            bytes: { $sum: '$fileSize' },
          },
        },
      ]),
      Transfer.aggregate([
        { $match: { startedAt: { $gte: sinceDate } } },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m-%d', date: '$startedAt' } },
            totalFiles: { $sum: 1 },
            completedFiles: {
              $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] },
            },
            failedFiles: {
              $sum: { $cond: [{ $in: ['$status', ['failed', 'interrupted', 'cancelled', 'rejected']] }, 1, 0] },
            },
            totalBytes: {
              $sum: { $cond: [{ $eq: ['$status', 'completed'] }, '$fileSize', 0] },
            },
          },
        },
        { $sort: { _id: 1 } },
      ]),
      Transfer.aggregate([
        {
          $group: {
            _id: '$connectionType',
            count: { $sum: 1 },
            bytes: { $sum: '$fileSize' },
          },
        },
      ]),
      Room.countDocuments({ status: 'active', expiresAt: { $gt: new Date() } }),
    ]);

    const summary = summaryAgg[0] || {
      totalRecords: 0,
      completedFiles: 0,
      failedFiles: 0,
      totalBytesCompleted: 0,
      avgSpeedBps: 0,
      verifiedCount: 0,
      resumedTransfers: 0,
    };

    const successRate =
      summary.totalRecords > 0
        ? Number(((summary.completedFiles / summary.totalRecords) * 100).toFixed(1))
        : 0;

    return res.json({
      success: true,
      summary: {
        totalRecords: summary.totalRecords,
        completedFiles: summary.completedFiles,
        failedFiles: summary.failedFiles,
        totalBytesCompleted: summary.totalBytesCompleted,
        avgSpeedBps: Math.round(summary.avgSpeedBps || 0),
        verifiedCount: summary.verifiedCount,
        resumedTransfers: summary.resumedTransfers,
        successRate,
        activeRoomsCount,
      },
      statusBreakdown: statusAgg.map((item) => ({
        status: item._id,
        count: item.count,
        bytes: item.bytes,
      })),
      dailyActivity: dailyAgg.map((item) => ({
        date: item._id,
        totalFiles: item.totalFiles,
        completedFiles: item.completedFiles,
        failedFiles: item.failedFiles,
        totalMB: Number((item.totalBytes / (1024 * 1024)).toFixed(2)),
      })),
      connectionBreakdown: connectionAgg.map((item) => ({
        connectionType: item._id || 'unknown',
        count: item.count,
        bytes: item.bytes,
      })),
    });
  } catch (err) {
    return next(err);
  }
}
