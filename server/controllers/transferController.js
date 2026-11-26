import { Transfer } from '../models/Transfer.js';
import { sanitizeDeviceName, sanitizeFilename } from '../utils/sanitize.js';

export async function recordTransferMetadata(req, res, next) {
  try {
    const data = req.validatedBody;
    const sanitized = {
      ...data,
      fileName: sanitizeFilename(data.fileName),
      senderDevice: sanitizeDeviceName(data.senderDevice),
      receiverDevice: sanitizeDeviceName(data.receiverDevice),
      completedAt:
        data.completedAt ||
        (['completed', 'failed', 'cancelled', 'rejected'].includes(data.status)
          ? new Date()
          : null),
    };

    const transfer = await Transfer.findOneAndUpdate(
      { transferId: sanitized.transferId, receiverPeerId: sanitized.receiverPeerId },
      { $set: sanitized },
      { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
    );

    return res.status(201).json({
      success: true,
      transfer,
    });
  } catch (err) {
    return next(err);
  }
}

export async function listTransfers(req, res, next) {
  try {
    const { status, roomId, search, limit = '100', page = '1' } = req.query;
    const parsedLimit = Math.min(Math.max(Number(limit) || 100, 1), 250);
    const parsedPage = Math.max(Number(page) || 1, 1);

    const filter = {};
    if (status && status !== 'all') {
      filter.status = String(status);
    }
    if (roomId) {
      filter.roomId = String(roomId).toUpperCase().trim();
    }
    if (search && String(search).trim()) {
      const escaped = String(search)
        .trim()
        .replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escaped, 'i');
      filter.$or = [{ fileName: regex }, { senderDevice: regex }, { receiverDevice: regex }, { roomId: regex }];
    }

    const [transfers, total] = await Promise.all([
      Transfer.find(filter)
        .sort({ startedAt: -1, createdAt: -1 })
        .skip((parsedPage - 1) * parsedLimit)
        .limit(parsedLimit)
        .lean(),
      Transfer.countDocuments(filter),
    ]);

    return res.json({
      success: true,
      transfers,
      pagination: {
        total,
        page: parsedPage,
        limit: parsedLimit,
        pages: Math.ceil(total / parsedLimit) || 1,
      },
    });
  } catch (err) {
    return next(err);
  }
}

export async function deleteTransferRecord(req, res, next) {
  try {
    const deleted = await Transfer.findByIdAndDelete(req.params.id);
    if (!deleted) {
      return res.status(404).json({ success: false, error: 'Transfer record not found.' });
    }
    return res.json({ success: true, message: 'Transfer record deleted.' });
  } catch (err) {
    return next(err);
  }
}

export async function clearTransfers(req, res, next) {
  try {
    const result = await Transfer.deleteMany({});
    return res.json({
      success: true,
      deletedCount: result.deletedCount,
    });
  } catch (err) {
    return next(err);
  }
}
