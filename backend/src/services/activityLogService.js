import { ActivityLog } from '../models/ActivityLog.js';

export async function listActivityLogs({
  actorId,
  entity,
  action,
  from,
  to,
  page,
  limit
}) {
  const filter = {};
  if (actorId) {
    filter['actor.id'] = actorId;
  }
  if (entity) {
    filter.entity = entity;
  }
  if (action) {
    filter.action = action;
  }
  if (from || to) {
    filter.createdAt = {};
    if (from) {
      filter.createdAt.$gte = new Date(from);
    }
    if (to) {
      const end = new Date(to);
      end.setUTCHours(23, 59, 59, 999);
      filter.createdAt.$lte = end;
    }
  }

  const skip = (page - 1) * limit;
  const [items, total] = await Promise.all([
    ActivityLog.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    ActivityLog.countDocuments(filter)
  ]);

  return {
    items: items.map((item) => item.toJSON()),
    page,
    limit,
    total
  };
}
